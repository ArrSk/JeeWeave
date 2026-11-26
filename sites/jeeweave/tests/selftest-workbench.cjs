/**
 * 完整交互自测：覆盖引导、命令层、备份、核心写操作、五页面、响应式、边界。
 * 真实 Electron 渲染 + 真实点击/输入，断言计算样式而非只断言 DOM 属性。
 */
const { app, BrowserWindow, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const OUT = path.join(__dirname, '.selftest');
fs.mkdirSync(OUT, { recursive: true });
app.setPath('userData', path.join(OUT, 'profile'));
app.disableHardwareAcceleration();

const LOG = path.join(OUT, 'results.txt');
const pass = [], fail = [], warns = [];
const ok = (n, c, extra) => {
  (c ? pass : fail).push(n);
  fs.appendFileSync(LOG, (c ? 'PASS ' : 'FAIL ') + n + (extra ? '  [' + extra + ']' : '') + '\n');
};
const note = n => { warns.push(n); fs.appendFileSync(LOG, 'WARN ' + n + '\n'); };
const section = n => fs.appendFileSync(LOG, '\n--- ' + n + ' ---\n');

const timer = setTimeout(() => {
  fs.appendFileSync(LOG, '\nTIMEOUT after 300s\n');
  app.exit(2);
}, 300000);

async function main() {
  const ses = session.fromPartition('selftest-' + Date.now());
  const win = new BrowserWindow({
    width: 1440, height: 900, show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, session: ses }
  });

  const consoleErrs = [];
  win.webContents.on('console-message', e => {
    if (e.level === 'error') consoleErrs.push(e.message);
  });
  win.webContents.on('render-process-gone', (_e, d) => note('渲染进程退出: ' + JSON.stringify(d)));

  let runErrors = [];
  const run = async c => {
    try {
      return await win.webContents.executeJavaScript(c);
    } catch (e) {
      const short = String(c).replace(/\s+/g, ' ').slice(0, 120);
      runErrors.push(short);
      const msg = String(e && e.message || e).split('\n')[0];
      fs.appendFileSync(LOG, 'RUNERR ' + short + '  --> ' + msg + '\n');
      return undefined;
    }
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => {
    await wait(280);
    fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG());
  };

  const URL = 'http://127.0.0.1:8794/index.html';
  await win.loadURL(URL);
  await wait(2200);

  // 干净起步
  await run(`localStorage.clear()`);
  await win.reload();
  await wait(2400);

  /* ============================================================
     A. 首次引导
     ============================================================ */
  section('A. 首次引导');

  const g0 = await run(`(() => {
    const g = document.getElementById('guide');
    if (!g) return { missing: true };
    return {
      visible: !g.hidden,
      stepCount: g.querySelectorAll('[data-guide-step]').length,
      dotCount: g.querySelectorAll('.guide-dots i').length,
      activeDot: g.querySelectorAll('.guide-dots i.on').length,
      btnText: g.querySelector('[data-guide-next]').textContent.trim(),
      prevHidden: g.querySelector('[data-guide-prev]').hidden,
      title: g.querySelector('[data-guide-step="0"] h2').textContent.trim()
    };
  })()`);
  ok('引导层存在', !g0.missing);
  ok('首次打开自动显示', g0.visible);
  ok('三步内容', g0.stepCount === 3);
  ok('三个进度点', g0.dotCount === 3);
  ok('只有一个激活点', g0.activeDot === 1);
  ok('首步无「上一步」', g0.prevHidden === true);
  note('首步标题: ' + g0.title);
  await shot('01-guide-step1.png');

  // 逐步前进
  await run(`document.querySelector('[data-guide-next]').click()`);
  await wait(400);
  const g1 = await run(`(() => {
    const g = document.getElementById('guide');
    return {
      step1Visible: !g.querySelector('[data-guide-step="1"]').hidden,
      step0Hidden: g.querySelector('[data-guide-step="0"]').hidden,
      prevVisible: !g.querySelector('[data-guide-prev]').hidden,
      activeIdx: [...g.querySelectorAll('.guide-dots i')].findIndex(d => d.classList.contains('on'))
    };
  })()`);
  ok('第二步内容切换', g1.step1Visible && g1.step0Hidden);
  ok('出现「上一步」', g1.prevVisible);
  ok('进度点跟到第二个', g1.activeIdx === 1);
  await shot('02-guide-step2.png');

  await run(`document.querySelector('[data-guide-next]').click()`);
  await wait(350);
  const g2 = await run(`(() => {
    const g = document.getElementById('guide');
    return {
      step2Visible: !g.querySelector('[data-guide-step="2"]').hidden,
      btnText: g.querySelector('[data-guide-next]').textContent.trim(),
      activeIdx: [...g.querySelectorAll('.guide-dots i')].findIndex(d => d.classList.contains('on'))
    };
  })()`);
  ok('第三步内容切换', g2.step2Visible);
  ok('末步按钮变「开始使用」（' + g2.btnText + '）', g2.btnText.includes('开始'));
  ok('进度点跟到第三个', g2.activeIdx === 2);
  await shot('03-guide-step3.png');

  // 上一步回退
  await run(`document.querySelector('[data-guide-prev]').click()`);
  await wait(300);
  ok('可回退到第二步', (await run(`!document.getElementById('guide').querySelector('[data-guide-step="1"]').hidden`)) === true);
  await run(`document.querySelector('[data-guide-next]').click()`);
  await wait(300);

  // 完成
  await run(`document.querySelector('[data-guide-next]').click()`);
  await wait(600);
  const g3 = await run(`({
    hidden: document.getElementById('guide').hidden,
    seen: localStorage.getItem('jeeweave.guide.seen'),
    focused: document.activeElement && document.activeElement.id
  })`);
  ok('完成后关闭', g3.hidden === true);
  ok('记录已看过', g3.seen === '1');
  ok('光标落到录入框（' + g3.focused + '）', g3.focused === 'capture-input');

  // 刷新不再出现
  await win.reload();
  await wait(2400);
  ok('刷新后不再自动弹引导', (await run(`document.getElementById('guide').hidden`)) === true);

  // 设置页可重看
  await run(`document.querySelector('[data-nav="settings"]').click()`);
  await wait(600);
  await run(`document.querySelector('[data-show-guide]').click()`);
  await wait(500);
  ok('设置页可重看引导', (await run(`!document.getElementById('guide').hidden`)) === true);
  await run(`document.querySelector('[data-guide-skip]').click()`);
  await wait(400);
  ok('可跳过引导', (await run(`document.getElementById('guide').hidden`)) === true);

  /* ============================================================
     B. 命令层
     ============================================================ */
  section('B. 命令层');

  await run(`document.querySelector('[data-nav="today"]').click()`);
  await wait(500);

  // 用 / 打开
  await run(`document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', {key:'/', bubbles:true}))`);
  await wait(500);
  const c1 = await run(`({
    open: document.getElementById('palette').classList.contains('is-open'),
    items: document.querySelectorAll('.palette-item').length,
    groups: [...new Set([...document.querySelectorAll('.palette-group')].map(g=>g.textContent.trim()))],
    withId: document.querySelectorAll('.palette-item .cmd-id').length,
    cmdItems: document.querySelectorAll('.palette-item:not([data-group="记录"])').length,
    disabled: document.querySelectorAll('.palette-item.is-disabled').length
  })`);
  ok('按 / 打开命令面板', c1.open);
  ok('命令项 ' + c1.items + ' 条', c1.items >= 30);
  ok('含「数据命令」组', c1.groups.includes('数据命令'));
  ok('含「视图命令」组', c1.groups.includes('视图命令'));
  ok('含「记录」组', c1.groups.includes('记录'));
  ok('每条带命令 id（' + c1.withId + '）', c1.withId === c1.cmdItems);
  note('禁用命令数: ' + c1.disabled);
  await shot('04-palette.png');

  // 按 id 搜索
  await run(`(() => {
    const i = document.getElementById('palette-input');
    i.value = 'view.cal';
    i.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  await wait(400);
  const c2 = await run(`(() => {
    const items = [...document.querySelectorAll('.palette-item')];
    return { count: items.length, ids: items.map(i => i.querySelector('.cmd-id')?.textContent) };
  })()`);
  ok('按命令 id 搜索命中', c2.count === 1 && String(c2.ids[0] || '').replace(/^\//, '') === 'view.calendar');

  // 执行视图命令
  await run(`document.querySelector('.palette-item').click()`);
  await wait(700);
  ok('视图命令跳转到日历', (await run(`[...document.querySelectorAll('[data-view][data-active]')].map(v=>v.dataset.view).join(',')`)) === 'calendar');

  // 禁用命令给提示
  await run(`document.querySelector('[data-nav="today"]').click()`);
  await wait(400);
  await run(`document.getElementById('open-palette').click()`);
  await wait(500);
  const c3 = await run(`(() => {
    const i = document.getElementById('palette-input');
    i.value = 'item.createInObject';
    i.dispatchEvent(new Event('input', {bubbles:true}));
    const item = document.querySelector('.palette-item');
    if (!item) return { missing: true };
    const disabled = item.classList.contains('is-disabled');
    item.click();
    return { disabled, paletteStillOpen: document.getElementById('palette').classList.contains('is-open') };
  })()`);
  ok('未选对象时该命令禁用', c3.disabled === true);
  ok('点禁用命令不关闭面板', c3.paletteStillOpen === true);
  await run(`document.getElementById('scrim').click()`);
  await wait(300);

  // 选对象后命令文案变化
  await run(`document.querySelector('[data-obj="contest"]').click()`);
  await wait(600);
  await run(`document.getElementById('open-palette').click()`);
  await wait(500);
  const c4 = await run(`(() => {
    const items = [...document.querySelectorAll('.palette-item')];
    const sw = items.find(i => String(i.querySelector('.cmd-id')?.textContent || '').slice(1) === 'object.switch');
    return { text: sw ? sw.querySelector('.nm').textContent : null,
             enabled: sw ? !sw.classList.contains('is-disabled') : null };
  })()`);
  ok('选中对象后命令变「退出筛选」', c4.text && c4.text.includes('退出筛选'));
  ok('该命令变为可用', c4.enabled === true);
  await run(`document.getElementById('scrim').click()`);
  await wait(300);

  // 清除对象筛选
  await run(`document.querySelector('[data-clear-obj]').click()`);
  await wait(500);

  /* ============================================================
     C. 核心写操作（回归）
     ============================================================ */
  section('C. 核心写操作');

  const beforeAdd = await run(`document.querySelectorAll('#timeline-body .tl-item').length`);
  await run(`(() => {
    const i = document.getElementById('capture-input');
    i.value = '自测：周五交报告';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
  })()`);
  await wait(700);
  const a1 = await run(`(() => {
    const items = [...document.querySelectorAll('#timeline-body .tl-item')];
    const t = items.find(i => i.textContent.includes('自测：周五交报告'));
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    const saved = raw.blocks.find(b => b.title === '自测：周五交报告');
    return {
      count: items.length,
      found: !!t,
      belong: t ? t.querySelector('.tl-card').dataset.belong : null,
      saved: !!saved,
      hasObject: saved ? Object.prototype.hasOwnProperty.call(saved, 'objectId') : null,
      inputCleared: document.getElementById('capture-input').value === ''
    };
  })()`);
  ok('新建后条目 +1', a1.count === beforeAdd + 1);
  ok('新条目可见', a1.found);
  ok('新条目默认无对象', a1.belong === '' && a1.hasObject === false);
  ok('已写入存档', a1.saved);
  ok('提交后输入框清空', a1.inputCleared);

  // 空输入不创建
  const e1 = await run(`(() => {
    const i = document.getElementById('capture-input');
    i.value = '   ';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
    return document.querySelectorAll('#timeline-body .tl-item').length;
  })()`);
  ok('空白输入不创建', e1 === beforeAdd + 1);

  // 编辑
  await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('自测：周五交报告'));
    t.querySelector('.tl-title').click();
  })()`);
  await wait(700);
  const ed1 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    title: document.getElementById('drawer-title').textContent,
    hasForm: !!document.getElementById('edit-form'),
    val: document.getElementById('edit-title')?.value
  })`);
  ok('点卡片打开编辑器', ed1.open && ed1.hasForm);
  ok('标题为「编辑事项」', ed1.title === '编辑事项');
  ok('带出原值', ed1.val === '自测：周五交报告');

  await run(`(() => {
    document.getElementById('edit-title').value = '自测：报告已改名';
    document.getElementById('edit-start').value = '13:00';
    document.getElementById('edit-end').value = '14:00';
    const chip = document.querySelector('#edit-objects [data-obj-chip="mechanics"]');
    if (chip && !chip.classList.contains('is-on')) chip.click();
    document.querySelector('[data-save-block]').click();
  })()`);
  await wait(700);
  const ed2 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    const b = raw.blocks.find(x => x.title === '自测：报告已改名');
    return { saved: !!b, time: b ? b.start + '-' + b.end : null, obj: b ? b.objectId : null,
             closed: !document.getElementById('drawer').classList.contains('is-open') };
  })()`);
  ok('编辑已保存', ed2.saved);
  ok('时间更新（' + ed2.time + '）', ed2.time === '780-840');
  ok('对象已挂载（' + ed2.obj + '）', ed2.obj === 'mechanics');
  ok('保存后抽屉关闭', ed2.closed);

  // 校验：空标题
  await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    t.querySelector('.tl-title').click();
  })()`);
  await wait(600);
  await run(`(() => {
    document.getElementById('edit-title').value = '';
    document.querySelector('[data-save-block]').click();
  })()`);
  await wait(500);
  const v1 = await run(`({
    err: (document.getElementById('edit-error')?.textContent || '').trim(),
    hidden: document.getElementById('edit-error')?.hidden,
    open: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('空标题被拦截', v1.err.length > 0 && v1.hidden === false);
  ok('拦截时抽屉不关', v1.open);

  // 校验：时间倒置
  await run(`(() => {
    document.getElementById('edit-title').value = '临时';
    document.getElementById('edit-start').value = '16:00';
    document.getElementById('edit-end').value = '15:00';
    document.querySelector('[data-save-block]').click();
  })()`);
  await wait(500);
  const v2 = await run(`({
    err: (document.getElementById('edit-error')?.textContent || '').trim(),
    open: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('时间倒置被拦截', v2.err.includes('结束'));
  ok('拦截时抽屉仍开', v2.open);

  // 取消不污染
  await run(`document.querySelector('[data-close-edit]').click()`);
  await wait(500);
  ok('取消后数据未被污染', (await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.some(b=>b.title==='自测：报告已改名')`)) === true);

  // 勾选完成
  await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    t.querySelector('[data-toggle-block]').click();
  })()`);
  await wait(700);
  const d1 = await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    const card = t.querySelector('.tl-card');
    const cs = getComputedStyle(t.querySelector('.tl-title'));
    return {
      done: card.classList.contains('is-done'),
      line: cs.textDecorationLine,
      opacity: parseFloat(getComputedStyle(card).opacity),
      drawerOpen: document.getElementById('drawer').classList.contains('is-open'),
      checkSolid: t.querySelector('.tl-check').classList.contains('is-done')
    };
  })()`);
  ok('勾选生效', d1.done === true);
  ok('标题有删除线', d1.line.includes('line-through'));
  ok('已完成卡片变淡（' + d1.opacity + '）', d1.opacity < 0.8);
  ok('勾选不弹抽屉', d1.drawerOpen === false);
  ok('勾选圆变实心', d1.checkSolid === true);

  // 再点恢复
  await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    t.querySelector('[data-toggle-block]').click();
  })()`);
  await wait(600);
  ok('再点恢复未完成', (await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    return t.querySelector('.tl-card').classList.contains('is-done');
  })()`)) === false);

  // 对象筛选：淡化不隐藏
  const f0 = await run(`document.querySelectorAll('#timeline-body .tl-item').length`);
  await run(`document.querySelector('[data-obj="mechanics"]').click()`);
  await wait(700);
  const f1 = await run(`(() => {
    const items = [...document.querySelectorAll('#timeline-body .tl-item')];
    const cards = items.map(i => i.querySelector('.tl-card'));
    const dim = cards.filter(c => c.classList.contains('is-dimmed'));
    const foc = cards.filter(c => c.classList.contains('is-focused'));
    const orphan = cards.find(c => c.dataset.belong === '' && c.classList.contains('is-dimmed'));
    return {
      total: items.length,
      dim: dim.length,
      foc: foc.length,
      orphanFilter: orphan ? getComputedStyle(orphan).filter : null,
      orphanOpacity: orphan ? parseFloat(getComputedStyle(orphan).opacity) : null,
      bar: (document.getElementById('scope-bar').textContent || '').trim().slice(0, 30)
    };
  })()`);
  ok('筛选后条目全部保留（' + f1.total + '）', f1.total === f0);
  ok('无关条目变淡（' + f1.dim + '）', f1.dim > 0);
  ok('相关条目提亮（' + f1.foc + '）', f1.foc > 0);
  ok('无归属条目去色', (f1.orphanFilter || '').includes('grayscale'));
  ok('无归属条目透明度更低（' + f1.orphanOpacity + '）', f1.orphanOpacity <= 0.3);
  note('作用域条: ' + f1.bar);
  await shot('05-filter.png');

  await run(`document.querySelector('[data-clear-obj]').click()`);
  await wait(500);
  ok('清除筛选后恢复', (await run(`document.querySelectorAll('#timeline-body .tl-card.is-dimmed').length`)) === 0);

  // 收件转事项
  await run(`document.querySelector('[data-nav="inbox"]').click()`);
  await wait(600);
  const ir0 = await run(`(() => ({
    dom: document.querySelectorAll('#inbox-body [data-inbox-item]').length,
    badge: document.getElementById('nav-inbox-count')?.textContent
  }))()`);
  await run(`document.querySelector('#inbox-body [data-to-item]').click()`);
  await wait(800);
  const ir1 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    return {
      dom: document.querySelectorAll('#inbox-body [data-inbox-item]').length,
      store: raw.inbox.length,
      badge: document.getElementById('nav-inbox-count')?.textContent,
      badgeHidden: document.getElementById('nav-inbox-count')?.hidden
    };
  })()`);
  ok('收件减少 1 条', ir1.dom === ir0.dom - 1);
  ok('存档同步', ir1.store === ir0.dom - 1);
  ok('角标同步（' + ir1.badge + '）', ir1.badge === String(ir0.dom - 1));
  ok('角标未隐藏', ir1.badgeHidden === false);

  // 收件转完后命令消失
  for (let k = 0; k < 3; k++) {
    await run(`(() => { const b = document.querySelector('#inbox-body [data-to-item]'); if (b) b.click(); })()`);
    await wait(600);
  }
  await wait(400);
  await run(`document.getElementById('open-palette').click()`);
  await wait(500);
  const ir2 = await run(`(() => {
    const ids = [...document.querySelectorAll('.palette-item .cmd-id')].map(c => String(c.textContent).slice(1));
    return { hasConvert: ids.includes('inbox.convertFirst'), inboxCount: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).inbox.length };
  })()`);
  ok('收件清空后该命令消失', ir2.hasConvert === false && ir2.inboxCount === 0);
  await run(`document.getElementById('scrim').click()`);
  await wait(300);

  // 删除
  await run(`document.querySelector('[data-nav="today"]').click()`);
  await wait(500);
  await run(`(() => {
    const t = [...document.querySelectorAll('#timeline-body .tl-item')].find(i => i.textContent.includes('报告已改名'));
    t.querySelector('.tl-title').click();
  })()`);
  await wait(600);
  await run(`document.querySelector('[data-delete-block]').click()`);
  await wait(700);
  const del1 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    return { exists: raw.blocks.some(b => b.title.includes('报告已改名')) };
  })()`);
  ok('删除生效', del1.exists === false);

  /* ============================================================
     D. 五页面
     ============================================================ */
  section('D. 五页面');

  // D1 课表
  await run(`document.querySelector('[data-nav="courses"]').click()`);
  await wait(800);
  const co1 = await run(`(() => {
    const grid = document.getElementById('tt-grid');
    const days = [...document.querySelectorAll('#course-grid-head > div')].slice(1)
      .map(d => d.textContent.trim().slice(0, 2));
    const blocks = [...grid.querySelectorAll('.cg-course')];
    const mathBlock = blocks.find(b => (b.querySelector('b').textContent || '').includes('高等数学'));
    return {
      days, periods: grid.querySelectorAll('.cg-period').length, blocks: blocks.length,
      label: document.getElementById('course-week')?.textContent,
      mathRow: mathBlock ? mathBlock.closest('.cg-cell').style.gridRow : null,
      mathHeight: mathBlock ? Math.round(mathBlock.closest('.cg-cell').getBoundingClientRect().height) : 0
    };
  })()`);
  ok('课表 7 天表头', co1.days.length === 7);
  ok('星期顺序正确', co1.days.join('') === '周一周二周三周四周五周六周日');
  ok('10 个节次行', co1.periods === 10);
  ok('课程块来自数据（' + co1.blocks + '）', co1.blocks === 10);
  ok('周次正确（' + co1.label + '）', co1.label === '第 11 周');
  ok('跨节课程占 2 行（' + co1.mathRow + '）', (co1.mathRow || '').includes('span 2'));
  ok('跨节块高度撑满（' + co1.mathHeight + 'px）', co1.mathHeight > 100);
  await shot('06-courses.png');

  await run(`document.querySelector('[data-week-next]').click()`);
  await wait(600);
  ok('翻到第 12 周', (await run(`document.getElementById('course-week').textContent`)) === '第 12 周');
  await run(`document.querySelector('[data-week-prev]').click()`);
  await wait(500);

  await run(`document.querySelector('#tt-grid .cg-course').click()`);
  await wait(700);
  const co2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    hasTeacher: (document.getElementById('drawer-body').textContent || '').includes('教师'),
    hasWeeks: (document.getElementById('drawer-body').textContent || '').includes('起始周')
  })`);
  ok('点课程块打开详情', co2.open && co2.hasTeacher && co2.hasWeeks);
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await wait(400);

  // D2 日历
  await run(`document.querySelector('[data-nav="calendar"]').click()`);
  await wait(800);
  const ca1 = await run(`(() => {
    const grid = document.getElementById('cal-grid');
    const days = grid.querySelectorAll('.cal-day');
    return {
      cells: days.length, mod7: days.length % 7 === 0,
      todayNum: grid.querySelector('.cal-day.is-today .cal-num')?.textContent,
      events: grid.querySelectorAll('.cal-ev').length,
      month: document.getElementById('cal-month')?.textContent.trim()
    };
  })()`);
  ok('日历格数为 7 倍数（' + ca1.cells + '）', ca1.mod7);
  ok('今天标记 12 号', ca1.todayNum === '12');
  ok('有事件点（' + ca1.events + '）', ca1.events > 0);
  ok('月份标题正确', ca1.month.includes('2026 年 11 月'));
  await shot('07-calendar.png');

  await run(`document.querySelectorAll('[data-view="calendar"] .cal-head .icon-btn')[1].click()`);
  await wait(600);
  ok('翻到下月', (await run(`document.getElementById('cal-month').textContent`)).includes('12 月'));
  await run(`document.querySelectorAll('[data-view="calendar"] .cal-head .icon-btn')[0].click()`);
  await wait(500);

  await run(`document.querySelector('#cal-grid .cal-day.is-today').click()`);
  await wait(700);
  const ca2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    title: document.getElementById('drawer-title').textContent,
    rows: document.querySelectorAll('[data-cal-open]').length
  })`);
  ok('点日期打开当天', ca2.open && ca2.title.includes('11 月 12 日'));
  ok('列出当天条目（' + ca2.rows + '）', ca2.rows > 0);
  await shot('08-daypanel.png');
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await wait(400);

  // D3 对象页
  await run(`document.querySelector('[data-nav="objects"]').click()`);
  await wait(700);
  const ob1 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    const first = cards[0];
    return {
      count: cards.length,
      firstName: first?.querySelector('.obj-name')?.textContent,
      hasStages: first?.querySelectorAll('.stage-seg').length,
      foot: first?.querySelector('.obj-foot')?.textContent.trim()
    };
  })()`);
  ok('对象卡 10 个', ob1.count === 10);
  ok('首卡为结构设计竞赛', ob1.firstName === '结构设计竞赛');
  ok('有阶段进度条（' + ob1.hasStages + ' 段）', ob1.hasStages === 5);
  note('首卡底部: ' + ob1.foot);
  await shot('09-objects.png');

  await run(`document.querySelector('[data-object-open]').click()`);
  await wait(700);
  const ob2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    stages: document.querySelectorAll('[data-stage-set]').length
  })`);
  ok('点对象开详情', ob2.open);
  ok('列出 5 个阶段', ob2.stages === 5);

  await run(`document.querySelectorAll('[data-stage-set]')[3].click()`);
  await wait(700);
  const ob3 = await run(`({
    stage: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).stages.contest,
    drawerReopened: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('阶段可切换（→' + ob3.stage + '）', ob3.stage === 3);
  ok('切换后详情重新打开', ob3.drawerReopened === true);
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await wait(400);

  /* ============================================================
     H4. 对象分类与跨页对象筛选
     ============================================================ */
  section('H4. 对象分类与跨页筛选');
  const oc0 = await run(`(() => {
    const chips = [...document.querySelectorAll('#object-filters [data-obj-kind]')];
    return {
      labels: chips.map(c => c.dataset.objKind),
      counts: chips.map(c => c.querySelector('.n')?.textContent),
      cards: document.querySelectorAll('[data-object-open]').length,
      selected: chips.filter(c => c.getAttribute('aria-selected') === 'true').map(c => c.dataset.objKind)
    };
  })()`);
  ok('对象分类按实际类别生成', oc0.labels.join(',') === 'all,课程,项目,社团,账目');
  ok('对象分类计数来自数据', oc0.counts.join(',') === '10,3,4,2,1');
  ok('默认显示全部对象', oc0.cards === 10 && oc0.selected.join() === 'all');

  await run(`document.querySelector('#object-filters [data-obj-kind="课程"]').click()`);
  await wait(500);
  const oc1 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return {
      n: cards.length,
      kinds: [...new Set(cards.map(c => c.querySelector('.obj-kind')?.textContent))],
      sel: document.querySelector('#object-filters [data-obj-kind="课程"]').getAttribute('aria-selected')
    };
  })()`);
  ok('点课程分类只留课程', oc1.n === 3 && oc1.kinds.length === 1 && oc1.kinds[0] === '课程' && oc1.sel === 'true');
  await shot('09b-object-category.png');

  await run(`document.querySelector('#object-filters [data-obj-kind="社团"]').click()`);
  await wait(500);
  const oc2 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return { n: cards.length, kind: cards[0]?.querySelector('.obj-kind')?.textContent };
  })()`);
  ok('点其他分类立即生效', oc2.n === 2 && oc2.kind === '社团');
  await run(`document.querySelector('#object-filters [data-obj-kind="all"]').click()`);
  await wait(400);

  // 对象浮窗筛选：对象页
  await run(`document.querySelector('[data-obj="contest"]').click()`);
  await wait(700);
  const so0 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return {
      total: cards.length,
      dim: cards.filter(c => c.classList.contains('is-dimmed')).length,
      focus: cards.filter(c => c.classList.contains('is-focused')).length
    };
  })()`);
  ok('对象页浮窗筛选淡化其他对象', so0.total === 10 && so0.dim === 9 && so0.focus === 1);

  // 事项页：数据驱动条目
  await run(`document.querySelector('[data-nav="tasks"]').click()`);
  await wait(700);
  const st0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="tasks"] [data-belong]')];
    const main = [...document.querySelectorAll('#tasks-list [data-belong]')];
    const focus = main.filter(r => r.classList.contains('is-focused')).length;
    const dim = main.filter(r => r.classList.contains('is-dimmed')).length;
    const neutral = rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length;
    const bar = (document.getElementById('scope-bar').textContent || '').replace(/\\s+/g, ' ').trim();
    return { total: rows.length, focus, dim, neutral, bar, barMatch: bar.includes('当前页 ' + focus + ' 条') };
  })()`);
  ok('事项页也参与对象筛选', st0.total > 0 && st0.focus > 0 && st0.dim > 0 && st0.neutral === 0);
  ok('作用域条计数来自当前页', st0.barMatch);
  await shot('09c-tasks-scope.png');

  // 附件：静态条目
  await run(`document.querySelector('[data-nav="files"]').click()`);
  await wait(700);
  const sf0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="files"] [data-belong]')];
    return {
      total: rows.length,
      focus: rows.filter(r => r.classList.contains('is-focused')).length,
      dim: rows.filter(r => r.classList.contains('is-dimmed')).length,
      neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length
    };
  })()`);
  ok('附件页同步淡化（' + sf0.focus + ' 条相关）', sf0.total === 5 && sf0.focus === 2 && sf0.dim === 3 && sf0.neutral === 0);

  // 联系人：静态条目
  await run(`document.querySelector('[data-nav="members"]').click()`);
  await wait(700);
  const sm0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="members"] [data-belong]')];
    return {
      total: rows.length,
      focus: rows.filter(r => r.classList.contains('is-focused')).length,
      dim: rows.filter(r => r.classList.contains('is-dimmed')).length,
      neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length
    };
  })()`);
  ok('联系人页参与筛选（' + sm0.focus + '/' + sm0.total + '）',
    sm0.total > 0 && sm0.focus > 0 && sm0.dim > 0 && sm0.neutral === 0);

  // 随记 / 费用 / 收件箱 / 日历
  await run(`document.querySelector('[data-nav="notes"]').click()`);
  await wait(700);
  const sn0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="notes"] [data-belong]')];
    return { focus: rows.filter(r => r.classList.contains('is-focused')).length,
             neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length };
  })()`);
  ok('随记页参与筛选', sn0.focus > 0 && sn0.neutral === 0);
  await shot('09d-notes-scope.png');

  await run(`document.querySelector('[data-nav="costs"]').click()`);
  await wait(700);
  const sc0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="costs"] [data-belong]')];
    return { focus: rows.filter(r => r.classList.contains('is-focused')).length,
             neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length };
  })()`);
  ok('费用页参与筛选', sc0.focus > 0 && sc0.neutral === 0);

  await run(`document.querySelector('[data-nav="calendar"]').click()`);
  await wait(800);
  const scal = await run(`(() => {
    const evs = [...document.querySelectorAll('[data-view="calendar"] [data-belong]')];
    return { total: evs.length,
             focus: evs.filter(e => e.classList.contains('is-focused')).length,
             neutral: evs.filter(e => !e.classList.contains('is-focused') && !e.classList.contains('is-dimmed')).length };
  })()`);
  ok('日历参与筛选', scal.total > 0 && scal.focus > 0 && scal.neutral === 0);

  // 课表：按同名对象关联
  await run(`document.querySelector('[data-clear-obj]').click()`);
  await wait(500);
  await run(`document.querySelector('[data-obj="mechanics"]').click()`);
  await wait(500);
  await run(`document.querySelector('[data-nav="courses"]').click()`);
  await wait(900);
  const sco = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-view="courses"] [data-belong]')];
    return { total: cards.length,
             focus: cards.filter(c => c.classList.contains('is-focused')).length,
             dim: cards.filter(c => c.classList.contains('is-dimmed')).length,
             neutral: cards.filter(c => !c.classList.contains('is-focused') && !c.classList.contains('is-dimmed')).length };
  })()`);
  ok('课表按同名对象参与筛选', sco.total > 0 && sco.focus > 0 && sco.dim > 0 && sco.neutral === 0);
  await run(`document.querySelector('[data-clear-obj]').click()`);
  await wait(500);

  // D4 随记
  await run(`document.querySelector('[data-nav="notes"]').click()`);
  await wait(700);
  const no0 = await run(`document.querySelectorAll('[data-note-open]').length`);
  ok('随记 4 篇', no0 === 4);
  await shot('10-notes.png');

  await run(`document.querySelector('[data-new-note]').click()`);
  await wait(700);
  const no1 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    title: document.getElementById('drawer-title').textContent,
    hasForm: !!document.getElementById('note-form')
  })`);
  ok('点新建打开表单', no1.open && no1.hasForm);
  ok('标题为「新建随记」', no1.title === '新建随记');

  await run(`(() => {
    document.getElementById('note-title').value = '自测随记';
    document.getElementById('note-body').value = '这是自测内容。';
    document.getElementById('note-object').value = 'club';
    document.querySelector('[data-note-save]').click();
  })()`);
  await wait(700);
  const no2 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    const n = raw.standalone.notes.find(x => x.title === '自测随记');
    return { saved: !!n, obj: n?.objectId, count: document.querySelectorAll('[data-note-open]').length };
  })()`);
  ok('随记已保存', no2.saved);
  ok('关联对象正确', no2.obj === 'club');
  ok('列表增加到 5 篇', no2.count === 5);

  // 空内容校验
  await run(`document.querySelector('[data-new-note]').click()`);
  await wait(600);
  await run(`document.querySelector('[data-note-save]').click()`);
  await wait(500);
  const no3 = await run(`({
    err: (document.getElementById('note-error')?.textContent || '').trim(),
    open: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('空随记被拦截', no3.err.length > 0);
  ok('拦截时抽屉不关', no3.open);
  await run(`document.querySelector('[data-close-edit]').click()`);
  await wait(400);

  // 编辑 + 删除
  await run(`document.querySelector('[data-note-open]').click()`);
  await wait(600);
  const no4 = await run(`({
    hasDelete: !!document.querySelector('[data-note-delete]'),
    val: document.getElementById('note-title')?.value
  })`);
  ok('编辑时带出内容', !!no4.val);
  ok('编辑时有删除按钮', no4.hasDelete);
  await run(`document.querySelector('[data-note-delete]').click()`);
  await wait(700);
  ok('随记删除生效', (await run(`document.querySelectorAll('[data-note-open]').length`)) === 4);

  // D5 费用（先确保抽屉关闭，否则遮罩会挡点击）
  await run(`(() => { const c = document.querySelector('[data-close-edit]'); if (c) c.click(); const d = document.getElementById('drawer'); if (d) d.classList.remove('is-open'); })()`);
  await wait(500);
  await run(`document.querySelector('[data-nav="costs"]').click()`);
  await wait(900);
  await wait(400);
  const cs1 = await run(`(() => {
    const rows = document.querySelectorAll('[data-cost-open]').length;
    const catList = document.querySelector('[data-view="costs"] .cat-list');
    const cats = catList ? catList.querySelectorAll('.cat-row').length : 0;
    const sub = document.querySelector('[data-view="costs"] .pagehead-sub');
    return { rows, cats, sub: sub ? sub.textContent.trim() : '' };
  })()`) || {};
  ok('账目 6 条', cs1.rows === 6);
  ok('分类占比已算（' + cs1.cats + ' 类）', cs1.cats > 0 && cs1.cats <= 8);
  note('费用摘要: ' + (cs1.sub || ''));
  await shot('11-costs.png');

  await run(`document.querySelector('[data-new-cost]').click()`);
  await wait(600);
  await wait(400);
  await run(`(() => {
    if (!document.getElementById('cost-title')) return;
    document.getElementById('cost-title').value = '自测咖啡';
    document.getElementById('cost-amount').value = '25';
    document.getElementById('cost-cat').value = '餐饮';
    document.querySelector('[data-cost-save]').click();
  })()`);
  await wait(700);
  const cs2 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    const c = raw.standalone.costs.find(x => x.title === '自测咖啡');
    return { saved: !!c, amount: c?.amount, rows: document.querySelectorAll('[data-cost-open]').length };
  })()`);
  ok('记账保存', cs2.saved);
  ok('支出记为负数（' + cs2.amount + '）', cs2.amount === -25);
  ok('列表增加到 7 条', cs2.rows === 7);

  // 空金额校验
  await run(`document.querySelector('[data-new-cost]').click()`);
  await wait(600);
  await wait(400);
  await run(`(() => {
    if (!document.getElementById('cost-title')) return;
    document.getElementById('cost-title').value = '无金额';
    document.querySelector('[data-cost-save]').click();
  })()`);
  await wait(500);
  const cs3 = await run(`({
    err: (document.getElementById('cost-error')?.textContent || '').trim(),
    open: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('空金额被拦截', cs3.err.length > 0);
  ok('拦截时抽屉不关', cs3.open);
  await run(`document.querySelector('[data-close-edit]').click()`);
  await wait(400);

  /* ============================================================
     E. 全视图切换 + 角标
     ============================================================ */
  section('E. 全视图切换');

  const views = await run(`[...document.querySelectorAll('[data-view]')].map(v => v.dataset.view)`);
  let navOk = 0, navBad = [];
  for (const v of views) {
    const r = await run(`(() => {
      const b = document.querySelector('[data-nav="${v}"]');
      if (!b) return 'nobtn';
      b.click(); return 'ok';
    })()`);
    await wait(110);
    const vis = await run(`[...document.querySelectorAll('[data-view][data-active]')].map(x => x.dataset.view).join(',')`);
    if (r === 'ok' && vis === v) navOk++; else navBad.push(v + '→' + vis);
  }
  ok('全部 ' + views.length + ' 个视图可切换（' + navOk + '/' + views.length + '）', navOk === views.length);
  if (navBad.length) note('切换异常: ' + navBad.join(', '));

  await run(`document.querySelector('[data-nav="today"]').click()`);
  await wait(600);
  const bg = await run(`(() => {
    const g = id => { const e = document.getElementById(id); return e ? e.textContent + (e.hidden ? '(hidden)' : '') : 'null'; };
    const t = document.querySelector('.rail-item[data-nav="today"] .badge');
    return { inbox: g('nav-inbox-count'), notes: g('nav-notes-count'), tasks: g('nav-tasks-count'), today: t?.textContent };
  })()`);
  ok('收件角标为 0 且隐藏', bg.inbox === '0(hidden)');
  ok('随记角标为 4（' + bg.notes + '）', bg.notes === '4');
  note('角标: ' + JSON.stringify(bg));

  /* ============================================================
     F. 备份 / 恢复 / 导出 / 重置
     ============================================================ */
  section('F. 备份');

  const bk1 = await run(`(() => {
    const p = window.jeeWeave.exportJSON();
    return {
      hasData: !!p.data, version: p.version,
      blocks: p.data.blocks.length,
      notes: p.data.standalone.notes.length,
      costs: p.data.standalone.costs.length
    };
  })()`);
  ok('导出结构正确', bk1.hasData && bk1.version === 1);
  ok('导出含真实数据（' + bk1.blocks + ' 块 / ' + bk1.notes + ' 篇 / ' + bk1.costs + ' 条）',
     bk1.blocks > 0 && bk1.notes > 0 && bk1.costs > 0);

  // 恢复：只保留 3 块
  const bk2 = await run(`(() => {
    const snap = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    const backup = { app: 'jeeweave', version: 1, data: JSON.parse(JSON.stringify(snap)) };
    backup.data.blocks = backup.data.blocks.slice(0, 3);
    backup.data.standalone.notes = [];
    const r = window.jeeWeave.importBackup(JSON.stringify(backup));
    return {
      ok: r.ok, blocks: r.summary?.blocks,
      domItems: document.querySelectorAll('#timeline-body .tl-item').length,
      storeBlocks: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.length,
      notePanels: document.querySelectorAll('[data-note-open]').length
    };
  })()`);
  ok('恢复成功', bk2.ok === true);
  ok('恢复后 3 块', bk2.blocks === 3 && bk2.storeBlocks === 3);
  ok('恢复后界面同步（' + bk2.domItems + ' 条）', bk2.domItems === 3);
  ok('恢复后随记清空', bk2.notePanels === 0);

  // 非法备份
  const bk3 = await run(`(() => {
    const before = localStorage.getItem('jeeweave.concept.workspace.v1');
    const r1 = window.jeeWeave.importBackup('{"foo":"bar"}');
    const r2 = window.jeeWeave.importBackup('不是 JSON');
    const r3 = window.jeeWeave.importBackup('{"data":{"blocks":"not-array"}}');
    return {
      r1ok: r1.ok, r1reason: r1.reason,
      r2ok: r2.ok, r3ok: r3.ok,
      unchanged: before === localStorage.getItem('jeeweave.concept.workspace.v1')
    };
  })()`);
  ok('缺字段的备份被拒', bk3.r1ok === false);
  ok('非 JSON 被拒', bk3.r2ok === false);
  ok('blocks 类型错误被拒', bk3.r3ok === false);
  ok('三次拒绝都没改动数据', bk3.unchanged === true);
  note('拒绝原因示例: ' + bk3.r1reason);

  // 重置
  const bk4 = await run(`(() => {
    window.jeeWeave.resetWorkspace();
    const raw = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'));
    return { blocks: raw.blocks.length, inbox: raw.inbox.length, notes: raw.standalone.notes.length, costs: raw.standalone.costs.length };
  })()`);
  ok('重置回 15 块', bk4.blocks === 15);
  ok('重置回 3 条收件', bk4.inbox === 3);
  ok('重置回 4 篇随记', bk4.notes === 4);
  ok('重置回 6 条账目', bk4.costs === 6);

  /* ============================================================
     G. 响应式 / 手机
     ============================================================ */
  section('G. 响应式');

  win.setSize(1024, 800);
  await wait(700);
  const r1 = await run(`(() => {
    const rail = document.getElementById('rail');
    const objs = document.getElementById('objs');
    return {
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      railPosition: getComputedStyle(rail).position,
      objsPosition: objs ? getComputedStyle(objs).position : null
    };
  })()`);
  ok('1024px 无横向溢出', r1.noOverflow);
  note('1024px: rail=' + r1.railPosition + ', objects=' + r1.objsPosition);

  win.setSize(390, 844);
  await wait(900);
  const r2 = await run(`(() => {
    const cap = document.getElementById('objs-capsule');
    const r = cap ? cap.getBoundingClientRect() : null;
    const input = document.getElementById('capture-input');
    const badge = document.querySelector('.demo-badge');
    return {
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      capInView: r ? (r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) : false,
      capPos: r ? Math.round(r.x) + ',' + Math.round(r.y) : null,
      inputFont: input ? parseFloat(getComputedStyle(input).fontSize) : 0,
      badgeHidden: badge ? getComputedStyle(badge).display === 'none' : true
    };
  })()`);
  ok('390px 无横向溢出', r2.noOverflow);
  ok('对象胶囊在视口内（' + r2.capPos + '）', r2.capInView);
  ok('手机输入框 ≥16px（' + r2.inputFont + '）', r2.inputFont >= 16);
  ok('手机隐藏探索徽标', r2.badgeHidden);
  await shot('12-mobile.png');

  // 手机点胶囊
  await run(`(() => {
    const c = document.getElementById('objs-capsule');
    const r = c.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, pointerType: 'touch', isPrimary: true };
    c.dispatchEvent(new PointerEvent('pointerdown', o));
    c.dispatchEvent(new PointerEvent('pointerup', o));
  })()`);
  await wait(700);
  const r3 = await run(`({
    open: document.getElementById('obj-sheet').classList.contains('is-open'),
    cards: document.querySelectorAll('[data-sheet-obj]').length
  })`);
  ok('手机点胶囊打开抽屉', r3.open === true);
  ok('抽屉 11 个选项（' + r3.cards + '）', r3.cards === 11);
  await shot('13-mobile-sheet.png');

  // 从抽屉选对象
  await run(`document.querySelectorAll('[data-sheet-obj]')[2].click()`);
  await wait(800);
  const r4 = await run(`({
    scoped: document.body.classList.contains('has-scope'),
    capsuleText: document.getElementById('objs-capsule-name')?.textContent
  })`);
  ok('手机选对象后进入筛选', r4.scoped === true);
  note('胶囊显示: ' + r4.capsuleText);

  // 恢复桌面尺寸
  win.setSize(1440, 900);
  await wait(700);

  /* ============================================================
     H. 主题 + 持久化
     ============================================================ */
  section('H. 主题与持久化');

  const t1 = await run(`document.body.dataset.theme`);
  await run(`document.getElementById('btn-theme').click()`);
  await wait(500);
  const t2 = await run(`({
    theme: document.body.dataset.theme,
    bg: getComputedStyle(document.body).backgroundColor
  })`);
  ok('主题可切换 ' + t1 + '→' + t2.theme, t1 !== t2.theme);
  note('深色背景: ' + t2.bg);
  await shot('14-dark.png');
  await run(`document.getElementById('btn-theme').click()`);
  await wait(400);

  // 刷新持久化
  await run(`(() => {
    const i = document.getElementById('capture-input');
    i.value = '持久化验证条目';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
  })()`);
  await wait(700);
  const p1 = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.length`);
  await win.reload();
  await wait(2400);
  const p2 = await run(`({
    blocks: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.length,
    dom: document.querySelectorAll('#timeline-body .tl-item').length,
    hasItem: [...document.querySelectorAll('#timeline-body .tl-item')].some(i => i.textContent.includes('持久化验证条目'))
  })`);
  ok('刷新后数据量一致（' + p2.blocks + '）', p2.blocks === p1);
  ok('刷新后条目可见', p2.hasItem);
  ok('刷新后 DOM 同步（' + p2.dom + '）', p2.dom > 0);

  // 二次刷新不累加
  await win.reload();
  await wait(2200);
  const p3 = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.length`);
  ok('二次刷新不重复累加', p3 === p2.blocks);

  /* ============================================================
     H2. 安装态 / 复盘切换 / 课表默认 / 导出收敛
     ============================================================ */
  section('H2. 插件态与默认视图');

  const i0 = await run(`({
    focusBadge: document.querySelector('[data-state-badge="focus"]')?.textContent,
    focusBadgeHidden: document.querySelector('[data-state-badge="focus"]')?.hidden,
    refBadge: document.querySelector('[data-state-badge="refman"]')?.textContent
  })`);
  ok('番茄钟角标为未下载', i0.focusBadge === '未下载' && i0.focusBadgeHidden === false);
  ok('文献清单角标为未打开', i0.refBadge === '未打开');
  const i0v = await run(`({
    focus: document.querySelector('#rail-nav [data-nav="focus"]').hidden,
    refman: document.querySelector('#rail-nav [data-nav="refman"]').hidden
  })`);
  ok('未打开的功能不进功能栏', i0v.focus === true && i0v.refman === true);

  await run(`document.querySelector('[data-nav="focus"]').click()`);
  await wait(600);
  const i1 = await run(`({
    gate: !document.getElementById('gate-focus').hidden,
    live: document.getElementById('live-focus').hidden,
    title: document.querySelector('#gate-focus [data-gate-title]')?.textContent,
    action: document.querySelector('#gate-focus [data-gate-action]')?.textContent
  })`);
  ok('未下载时显示门禁', i1.gate && i1.live && i1.title.includes('尚未下载') && i1.action === '下载');

  await run(`document.querySelector('#gate-focus [data-gate-action]').click()`);
  await wait(500);
  const i2 = await run(`({
    gate: !document.getElementById('gate-focus').hidden,
    title: document.querySelector('#gate-focus [data-gate-title]')?.textContent,
    action: document.querySelector('#gate-focus [data-gate-action]')?.textContent,
    badge: document.querySelector('[data-state-badge="focus"]')?.textContent,
    stage: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).installs?.focus
  })`);
  ok('下载后停在未打开', i2.gate && i2.title.includes('已下载') && i2.action === '打开');
  ok('下载后角标变未打开', i2.badge === '未打开' && i2.stage === 'downloaded');

  await run(`document.querySelector('#gate-focus [data-gate-action]').click()`);
  await wait(500);
  const i3 = await run(`({
    gate: document.getElementById('gate-focus').hidden,
    live: !document.getElementById('live-focus').hidden,
    badgeHidden: document.querySelector('[data-state-badge="focus"]')?.hidden,
    stage: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).installs?.focus
  })`);
  ok('打开后进入番茄钟', i3.gate && i3.live);
  ok('打开后角标收起', i3.badgeHidden === true && i3.stage === 'opened');
  ok('打开后功能栏出现', (await run(`document.querySelector('#rail-nav [data-nav="focus"]').hidden`)) === false);

  await run(`document.querySelector('[data-nav="refman"]').click()`);
  await wait(600);
  const i4 = await run(`({
    gate: !document.getElementById('gate-refman').hidden,
    title: document.querySelector('#gate-refman [data-gate-title]')?.textContent,
    action: document.querySelector('#gate-refman [data-gate-action]')?.textContent
  })`);
  ok('文献清单默认已下载未打开', i4.gate && i4.title.includes('已下载') && i4.action === '打开');
  await run(`document.querySelector('#gate-refman [data-gate-action]').click()`);
  await wait(500);
  ok('打开后进入文献清单', (await run(`!document.getElementById('live-refman').hidden && document.getElementById('gate-refman').hidden`)) === true);

  // 轻复盘 日/周 真的不同
  await run(`document.querySelector('[data-nav="review"]').click()`);
  await wait(600);
  const rv1 = await run(`({
    day: !document.querySelector('[data-review-body="day"]').hidden,
    week: document.querySelector('[data-review-body="week"]').hidden
  })`);
  await run(`document.querySelector('[data-review-view="week"]').click()`);
  await wait(400);
  const rv2 = await run(`({
    day: document.querySelector('[data-review-body="day"]').hidden,
    week: !document.querySelector('[data-review-body="week"]').hidden,
    sel: document.querySelector('[data-review-view="week"]').getAttribute('aria-selected')
  })`);
  ok('复盘默认本日', rv1.day && rv1.week);
  ok('切到本周内容变化', rv2.day && rv2.week && rv2.sel === 'true');

  // 课表默认周视图
  await run(`document.querySelector('[data-nav="courses"]').click()`);
  await wait(700);
  const cv = await run(`({
    week: !document.getElementById('course-week-wrap').hidden,
    day: document.getElementById('course-day-wrap').hidden,
    sel: document.querySelector('[data-course-view="week"]').getAttribute('aria-selected')
  })`);
  ok('课表默认周视图', cv.week && cv.day && cv.sel === 'true');

  // 导出只在设置里
  const ex = await run(`({
    inSettings: document.querySelectorAll('[data-view="settings"] [data-export-json]').length,
    total: document.querySelectorAll('[data-export-json]').length,
    strayNotes: document.querySelectorAll('[data-export-notes]').length,
    strayCourses: document.querySelectorAll('[data-export-courses]').length
  })`);
  ok('导出入口唯一且在设置', ex.total === 1 && ex.inSettings === 1);
  ok('随记与课表不再有导出键', ex.strayNotes === 0 && ex.strayCourses === 0);

  /* ============================================================
     H3. 管理组还原 / 品牌标识 / 事项筛选按钮
     ============================================================ */
  section('H3. 管理组与品牌');
  const mg = await run(`({
    account: !!document.querySelector('#rail-nav [data-nav="account"]'),
    flows: !!document.querySelector('#rail-nav [data-nav="flows"]'),
    brand: document.querySelector('.brand-mark')?.getAttribute('src') || '',
    tasksFilter: [...document.querySelectorAll('[data-view="tasks"] .pagehead-actions button')].some(b => b.textContent.includes('筛选')),
    chips: document.querySelectorAll('#task-filters [data-task-filter]').length,
    flowCards: document.querySelectorAll('[data-view="map"] .flow-card').length,
    mergeNote: (document.querySelector('[data-view="map"] .merge-note')?.textContent || '').includes('切换方式'),
    settingsAccount: !!document.querySelector('[data-view="settings"] h2') &&
      [...document.querySelectorAll('[data-view="settings"] h2')].some(h => h.textContent.includes('账号与设备'))
  })`);
  ok('账号与切换方式不再单独占导航', mg.account === false && mg.flows === false);
  ok('切换方式并入功能全貌并带说明', mg.flowCards === 6 && mg.mergeNote);
  ok('账号与设备并入设置', mg.settingsAccount);
  ok('品牌标识使用桌面端图标', mg.brand === 'assets/app-icon.svg');
  ok('事项页筛选按钮已移除', mg.tasksFilter === false && mg.chips === 5);

  // 收件箱参与对象筛选（此时重置后的 3 条示例数据仍在）
  await run(`(() => { const c = document.querySelector('[data-clear-obj]'); if (c) c.click(); })()`);
  await wait(400);
  await run(`document.querySelector('[data-obj="contest"]').click()`);
  await wait(500);
  await run(`document.querySelector('[data-nav="inbox"]').click()`);
  await wait(700);
  const si1 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="inbox"] [data-belong]')];
    return { total: rows.length,
             focus: rows.filter(r => r.classList.contains('is-focused')).length,
             dim: rows.filter(r => r.classList.contains('is-dimmed')).length,
             neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length };
  })()`);
  ok('收件箱参与对象筛选', si1.total === 3 && si1.focus === 2 && si1.dim === 1 && si1.neutral === 0);
  await run(`document.querySelector('[data-clear-obj]').click()`);
  await wait(400);

  /* ============================================================
     I. 控制台
     ============================================================ */
  section('I. 控制台');
  ok('无 executeJavaScript 失败（' + runErrors.length + '）', runErrors.length === 0);
  ok('全程无控制台错误（' + consoleErrs.length + '）', consoleErrs.length === 0);
  if (consoleErrs.length) note('错误详情: ' + JSON.stringify(consoleErrs.slice(0, 5)));

  /* ---------- 汇总 ---------- */
  fs.appendFileSync(LOG, '\n========================================\n');
  fs.appendFileSync(LOG, '通过 ' + pass.length + ' / 失败 ' + fail.length + ' / 提示 ' + warns.length + '\n');
  if (fail.length) {
    fs.appendFileSync(LOG, '\n失败项:\n');
    fail.forEach(f => fs.appendFileSync(LOG, '  ✗ ' + f + '\n'));
  }
  fs.appendFileSync(LOG, '========================================\n');

  clearTimeout(timer);
  win.destroy();
  app.exit(fail.length ? 1 : 0);
}

app.whenReady().then(main).catch(e => {
  fs.appendFileSync(LOG, '\nFATAL: ' + (e && e.stack || e) + '\n');
  app.exit(3);
});
