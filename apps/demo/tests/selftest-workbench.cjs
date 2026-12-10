/**
 * 完整交互自测：覆盖引导、命令层、备份、核心写操作、五页面、响应式、边界。
 * 真实 Electron 渲染 + 真实点击/输入，断言计算样式而非只断言 DOM 属性。
 */
const { app, BrowserWindow, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const OUT = process.env.JEEWEAVE_SITE_TEST_OUTPUT || path.join(__dirname, '.selftest');
fs.mkdirSync(OUT, { recursive: true });
app.setPath('userData', path.join(OUT, 'profile'));
if (process.env.JEEWEAVE_MODEL_CHECK !== '1') app.disableHardwareAcceleration();

const LOG = path.join(OUT, 'results.txt');
const pass = [], fail = [], warns = [];
const ok = (n, c, extra) => {
  (c ? pass : fail).push(n);
  fs.appendFileSync(LOG, (c ? 'PASS ' : 'FAIL ') + n + (extra ? '  [' + extra + ']' : '') + '\n');
};
const note = n => { warns.push(n); fs.appendFileSync(LOG, 'WARN ' + n + '\n'); };
const section = n => fs.appendFileSync(LOG, '\n--- ' + n + ' ---\n');

// 分段运行：--only=A,D 只跑指定段；--with=F 显式补依赖段。
// 不带参数时行为与原先完全一致。
const args = process.argv.slice(1);
const listArg = flag => {
  const hit = args.find(arg => arg.startsWith(flag + '='));
  if (!hit) return null;
  return hit.slice(flag.length + 1).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
};
const ONLY = listArg('--only');
const WITH = listArg('--with') || [];
const SELECTED = ONLY ? new Set([...ONLY, ...WITH]) : null;
const DEPS = { E: ['C'], H3: ['F'] };
const active = name => !SELECTED || SELECTED.has(name);
if (SELECTED) {
  for (const name of SELECTED) {
    for (const dep of DEPS[name] || []) {
      if (!SELECTED.has(dep)) {
        fs.appendFileSync(LOG, 'PARAM 缺少依赖：--only=' + name + ' 需要 --with=' + dep + '\n');
        console.error('缺少依赖：' + name + ' 需要 ' + dep + '（用 --with=' + dep + ' 显式声明）');
        app.exit(2);
      }
    }
  }
}

const timer = setTimeout(() => {
  fs.appendFileSync(LOG, '\nTIMEOUT after 300s\n');
  app.exit(2);
}, 300000);

async function main() {
  const ses = session.fromPartition('selftest-' + Date.now());
  // 导出备份会真的触发一次浏览器下载。不接管的话 Electron 会弹系统保存对话框，
  // 自测被挂住直到超时（这是站点自测里那个 blob: 下载弹窗的来源）。
  // 这里统一落到本次运行的临时目录，跑完随输出目录一起清理。
  const downloadDir = path.join(OUT, 'downloads');
  fs.mkdirSync(downloadDir, { recursive: true });
  const downloads = [];
  ses.on('will-download', (event, item) => {
    const target = path.join(downloadDir, item.getFilename());
    item.setSavePath(target);
    item.once('done', (_event, state) => {
      downloads.push({ filename: item.getFilename(), state, path: target });
      fs.appendFileSync(LOG, 'DOWNLOAD ' + state + ' ' + item.getFilename() + '\n');
    });
  });
  const win = new BrowserWindow({
    width: 1440, height: 900, show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, session: ses }
  });

  const consoleErrs = [], modelDiagnostics = [];
  win.webContents.on('console-message', e => {
    if (e.level === 'error') consoleErrs.push(e.message);
    if (e.message.includes('本机模型加载失败') || /CORS|ONNX/.test(e.message)) modelDiagnostics.push(e.message);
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
  // 条件等待：轮询到表达式为真即继续，比固定等待快且更稳；超时返回 undefined。
  const waitFor = async (expression, timeout = 2500, interval = 50) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = await run(expression);
      if (value) return value;
      await wait(interval);
    }
    return undefined;
  };
  const shot = async name => {
    if (process.env.JEEWEAVE_SITE_TEST_NO_SCREENSHOTS === '1') return;
    await wait(280);
    fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG());
  };

  const URL = process.env.JEEWEAVE_SITE_TEST_URL || 'http://127.0.0.1:8794/index.html';
  await win.loadURL(URL);
  await wait(2200);

  // 干净起步
  await run(`localStorage.clear()`);
  await win.reload();
  await waitFor(`document.readyState === 'complete' && !!document.getElementById('capture-input')`, 5000, 100);
  if (SELECTED?.has('P')) {
    section('P. 双会话钱包与可选工作区同步');
    const phone = new BrowserWindow({ width: 390, height: 844, show: false,
      webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'cloud-phone-' + Date.now() } });
    const mobile = script => phone.webContents.executeJavaScript(script);
    const until = async (execute, expression) => {
      for (let attempt = 0; attempt < 80; attempt++) {
        if (await execute(expression)) return true;
        await wait(60);
      }
      return false;
    };
    const sign = (execute, register) => execute(`(() => {
      document.querySelector('#account-${register ? 'signup' : 'signin'}').click();
      document.querySelector('#account-auth-email').value = 'sync@example.invalid';
      document.querySelector('#account-auth-password').value = 'fixture-password';
      const confirm = document.querySelector('#account-auth-confirm');
      if (confirm) confirm.value = 'fixture-password';
      document.querySelector('#account-auth-form').requestSubmit();
    })()`);
    const member = `document.querySelector('#demo-member-status').textContent === '标准套餐'`;
    const balance = amount => `document.querySelector('[data-demo-membership-balance]').textContent === '${amount} 铢'`;
    const syncStatus = `document.querySelector('#workspace-cloud-status').textContent === '工作区已同步。'`;
    const openData = `location.hash = 'settings-data'`;
    const turnOn = `document.querySelector('#workspace-cloud-enabled').click(); true`;
    const cloudTask = `jeeWeave.getState().blocks.some(row => row.title === '双设备同步事项')`;
    try {
      await sign(run, true);
      ok('付款权益查询期间显示待查询状态', await until(run,
        `document.querySelector('#demo-member-status').textContent.includes('正在查询')`));
      ok('服务端确认标准套餐并首次发放 150 铢', await until(run, member + ' && ' + balance(150)));
      await run(`document.querySelector('#demo-member-checkin').click(); true`);
      ok('电脑签到发放一次', await until(run, balance(155)));
      await phone.loadURL(URL);
      await mobile(`window.realNow = Date.now; Date.now = () => window.realNow() + 86400000; true`);
      await sign(mobile, false);
      ok('独立手机会话读取同一套餐和铢余额', await until(mobile, member + ' && ' + balance(155)));
      await mobile(`Date.now = window.realNow; true`);
      await run(`jeeWeave.commands.confirm(jeeWeave.commands.prepare('items.new', { title: '双设备同步事项' }).ticket)`);
      await run(openData);
      await mobile(openData);
      ok('两端默认关闭工作区同步', await run(`!document.querySelector('#workspace-cloud-enabled').checked`) &&
        await mobile(`!document.querySelector('#workspace-cloud-enabled').checked && !(${cloudTask})`));
      await run(turnOn);
      const uploaded = await until(run, syncStatus);
      ok('电脑主动开启并上传', uploaded, uploaded ? '' : await run(`document.querySelector('#workspace-cloud-status').textContent`));
      await mobile(turnOn);
      const received = await until(mobile, syncStatus + ' && ' + cloudTask);
      ok('手机主动开启后取得电脑事项', received, received ? '' : await mobile(`document.querySelector('#workspace-cloud-status').textContent`));
      ok('手机同步设置在窄屏没有横向溢出', await mobile(`(() => {
        const panel = document.querySelector('#workspace-cloud-panel');
        return panel.clientWidth > 0 && panel.scrollWidth <= panel.clientWidth + 1;
      })()`));
      ok('本机钱包和模型配置没有进入同步快照', await run(`(() => {
        const key = Object.keys(localStorage).find(name => name.startsWith('jw-workspace-sync:'));
        const value = JSON.parse(localStorage.getItem(key));
        return value.base.blocks.length > 0 && !('demoMembership' in value.base) && !('serviceConfig' in value.base);
      })()`));
      if (received) {
        const rename = title => `(() => {
          const item = jeeWeave.getState().blocks.find(row => row.title === '双设备同步事项');
          jeeWeave.commands.confirm(jeeWeave.commands.prepare('items.update', { id: item.id, title: ${JSON.stringify(title)} }).ticket);
          return true;
        })()`;
        await run(turnOn);
        await mobile(turnOn);
        await run(rename('电脑修改'));
        await mobile(rename('手机修改'));
        await run(turnOn);
        await until(run, syncStatus);
        await mobile(turnOn);
        const conflicted = await until(mobile, `Boolean(document.querySelector('[data-conflict]'))`);
        ok('同一事项发生冲突时保留手机原稿并展示两端内容', conflicted && await mobile(`
          jeeWeave.getState().blocks.some(row => row.title === '手机修改') &&
          document.querySelector('#workspace-cloud-conflicts').textContent.includes('电脑修改')`));
        if (conflicted) {
          await mobile(`document.querySelector('[data-conflict]').value = 'remote';
            document.querySelector('#workspace-cloud-resolve').click(); true`);
          ok('显式保留云端后手机才应用电脑版本', await until(mobile,
            syncStatus + ` && jeeWeave.getState().blocks.some(row => row.title === '电脑修改')`));
        }
      }
      await mobile(`(() => {
        const select = document.querySelector('#sync-provider');
        select.value = 'onedrive';
        select.dispatchEvent(new Event('change'));
        document.querySelector('#sync-settings-form').requestSubmit();
        window.backupWrites = 0;
        window.showSaveFilePicker = () => new Promise(resolve => { window.resolveBackupPicker = resolve; });
        document.querySelector('#cloud-backup-choose').click();
        document.querySelector('#account-signout').click();
        return true;
      })()`);
      await sign(mobile, false);
      await until(mobile, member);
      await mobile(`window.resolveBackupPicker({
        getFile: async () => ({ lastModified: 1, size: 0, name: 'fixture.json' }),
        createWritable: async () => { window.backupWrites++; throw new Error('unexpected write'); }
      }); true`);
      ok('旧会话的网盘文件选择结果在重新登录后失效', await until(mobile, `
        !document.querySelector('#cloud-backup-choose').disabled &&
        document.querySelector('#cloud-backup-save').disabled && window.backupWrites === 0`));
    } finally {
      phone.destroy();
    }
    fs.appendFileSync(LOG, `通过 ${pass.length} / 失败 ${fail.length} / 提示 ${warns.length}\n`);
    app.exit(fail.length ? 1 : 0);
    return;
  }
  if (SELECTED?.has('O') && [...SELECTED].every(name => name === 'O' || name === 'I')) {
    section('O. 访客、账户和可选事项字段');
    const workspacePrefix = 'jeeweave.concept.workspace.v1';
    const sign = async (email, register, alreadyOpen = false) => {
      await run(`(() => {
        if (!${alreadyOpen}) document.querySelector('#account-${register ? 'signup' : 'signin'}').click();
        document.querySelector('#account-auth-email').value = ${JSON.stringify(email)};
        document.querySelector('#account-auth-password').value = 'fixture-password';
        const confirm = document.querySelector('#account-auth-confirm');
        if (confirm) confirm.value = 'fixture-password';
        document.querySelector('#account-auth-form').requestSubmit();
      })()`);
      return waitFor(`!document.querySelector('#account-signout').hidden`);
    };
    ok('访客直接看示例，账号资料隐藏，浏览时不创建工作区', await run(`(() => {
      const state = jeeWeave.getState();
      return state.blocks.length > 0 && !document.querySelector('#workspace-example').hidden && !document.querySelector('#drawer').classList.contains('is-open') &&
        document.querySelector('#local-account-settings').hidden &&
        !Object.keys(localStorage).some(key => key.startsWith('${workspacePrefix}'));
    })()`));
    await run(`document.querySelector('[data-view="tasks"] [data-quick-add]').click()`);
    ok('第一次新建先显示注册，可切到登录', await run(`Boolean(document.querySelector('#account-auth-confirm') && document.querySelector('#account-switch-auth'))`));
    await shot('account-desktop.png');
    ok('注册成功后打开原本要用的新建表单，并加载空工作区', await sign('one@example.invalid', true, true) &&
      await run(`document.querySelector('#edit-title') !== null && jeeWeave.getState().blocks.length === 0`));
    ok('注册后赠礼待领，个人工作区没有示例对象', await waitFor(`!document.querySelector('#welcome-gift').hidden &&
      document.querySelector('#workspace-example').hidden && jeeWeave.getState().courseConfig.start === JWAppDates.isoOf(new Date()) &&
      Object.keys(jeeWeave.getState().objects).length === 0 && !document.querySelector('[data-object-open="contest"]') &&
      document.querySelector('[data-demo-membership-balance]').textContent === '0 铢' &&
      !document.querySelector('#welcome-dialog').open`));
    ok('空个人工作区的侧栏摘要没有访客示例', await run(`(() => {
      const ids = ['today-object-summary','tasks-object-summary','notes-object-summary','members-object-summary'];
      return ids.every(id => document.getElementById(id).textContent.includes('暂无关联对象')) &&
        !document.querySelector('.card-next');
    })()`));
    const claimGift = async () => {
      await waitFor(`!document.querySelector('#welcome-claim-panel').hidden`);
      await run(`document.querySelector('#welcome-claim').click();`);
      return waitFor(`document.querySelector('#welcome-dialog').open &&
        document.querySelector('#welcome-claim-panel').hidden &&
        document.querySelector('[data-demo-membership-balance]').textContent.includes('100')`);
    };
    await run(`document.querySelector('#edit-title').value = '打印报名表';
      document.querySelector('[data-create-block]').click();
      document.querySelector('.rail [data-nav="tasks"]').click();
      document.querySelector('[data-task-filter="pending"]').click();`);
    ok('只填标题可以保存，在待安排可见且没有日期和时间', await run(`(() => {
      const item = jeeWeave.getState().blocks.find(row => row.title === '打印报名表');
      return item?.date === null && Object.keys(item.itemTiming).length === 0 &&
        document.querySelector('#tasks-list').textContent.includes(item.title);
    })()`));
    ok('快捷录入和写入命令都不会自动安排时间', await run(`(() => {
      document.querySelector('#capture-input').value = '快捷录入样例';
      document.querySelector('#capture-form').requestSubmit();
      const { ticket } = jeeWeave.commands.prepare('items.create', { title: '命令样例' });
      jeeWeave.commands.confirm(ticket);
      return ['快捷录入样例', '命令样例'].every(title =>
        jeeWeave.getState().blocks.some(row => row.title === title && row.date === null && row.start === null));
    })()`));
    await run(`document.querySelector('[data-view="tasks"] [data-quick-add]').click();
      document.querySelector('#edit-title').value = '交报告';
      document.querySelector('#edit-deadlineDate').value = '2026-11-13';
      document.querySelector('#edit-date').value = '2026-11-12';
      document.querySelector('#edit-timeNote').value = '晚上';
      document.querySelector('#edit-remark').value = '交 PDF 到群里';`);
    win.setSize(390, 844);
    await shot('item-mobile.png');
    ok('窄屏表单没有横向溢出', await run(`(() => {
      const drawer = document.querySelector('#drawer-body');
      return drawer.clientWidth > 0 && drawer.scrollWidth <= drawer.clientWidth + 1;
    })()`));
    await run(`document.querySelector('[data-create-block]').click()`);
    ok('一个事项分别保存截止、安排和备注', await run(`(() => {
      const item = jeeWeave.getState().blocks.find(row => row.title === '交报告');
      return item?.itemTiming.deadlineDate === '2026-11-13' && item.execution?.date === '2026-11-12' &&
        item.itemTiming.timeNote === '晚上' && item.remark === '交 PDF 到群里';
    })()`));
    await run(`document.querySelector('#welcome-gift [data-nav]').click();`);
    ok('主动领取后才到账并弹出一次', await claimGift());
    await run(`document.querySelector('#welcome-dialog form button').click();`);
    ok('关闭到账弹窗后领取入口收起', await run(`!document.querySelector('#welcome-dialog').open &&
      document.querySelector('#welcome-claim-panel').hidden && document.querySelector('#welcome-gift').hidden`));
    await run(`document.querySelector('#btn-assistant').click()`);
    ok('右上角助手自动发现当前账号可用的 API，无需手动查询次数', await waitFor(`
      document.querySelector('#dock').classList.contains('is-open') && !document.querySelector('#assistant-form').hidden &&
      !document.querySelector('#assistant-form button').disabled`));
    ok('初始助手没有空结果框，个人工作区显示免费额度和可用示例', await run(`document.querySelector('#assistant-text').hidden &&
      !document.querySelector('[data-assistant-sample]').hidden && document.querySelector('#assistant-free-calls').textContent.includes('10')`));
    for (const [navigation, selector] of [
      ['', '#nav-assistant'],
      ['map', '#feat-assistant [data-open-assistant]'],
      ['settings-membership', '#watcha-open-model'],
      ['settings-model', '#model-open-assistant'],
    ]) {
      const opened = await run(`(() => {
        document.querySelector('#dock-close').click();
        if (${Boolean(navigation)}) document.querySelector('[data-nav="${navigation}"]').click();
        const entry = document.querySelector(${JSON.stringify(selector)});
        if (!entry?.getClientRects().length) return false;
        entry.click();
        return document.querySelector('#dock').classList.contains('is-open') &&
          !document.querySelector('#assistant-form').hidden && !document.querySelector('#assistant-form button').disabled;
      })()`);
      ok('入口共享同一个已就绪的助手 ' + selector, opened);
    }
    const sendAssistant = async text => {
      await run(`document.querySelector('#assistant-input').value = ${JSON.stringify(text)};
        document.querySelector('#assistant-form').requestSubmit();`);
      return waitFor(`!document.querySelector('#assistant-form button').disabled &&
        document.querySelector('#assistant-text-status').textContent`);
    };
    const applyAssistant = () => run(`document.querySelector('[data-assistant-apply]').click()`);
    const checkPreview = expression => run(`(() => {
      const rows = [...document.querySelectorAll('#assistant-text-review fieldset')];
      const text = rows.map(row => row.textContent).join('\\n');
      return ${expression};
    })()`);
    await sendAssistant('12月8日晚上写力学实验报告，12月10日17:00前提交。导出 PDF 发到课程群，文件名用学号和姓名，附上原始数据截图。');
    ok('用例一：只预览一条事项，截止、安排和备注分开，确认前不写入', await checkPreview(
      `rows.length === 1 && text.includes('2026-12-08 晚上') && text.includes('2026-12-10 17:00') &&
        text.includes('附上原始数据截图') && !jeeWeave.getState().blocks.some(item => item.title === '写力学实验报告')`));
    ok('首批草稿生成只扣一次免费整理', await run(`document.querySelector('#assistant-free-calls').textContent.includes('9')`));
    await applyAssistant();
    ok('确认后保存时段说明和原文', await run(`jeeWeave.getState().blocks.some(item =>
      item.title === '写力学实验报告' && item.itemTiming.timeNote === '晚上' && item.sourceText.includes('课程群'))`));
    await sendAssistant('12月9日14:00到15:30在图书馆302开组会，带实验记录本。\n12月11日18:00前把修改稿发给导师，邮件附上对比表。\n找师兄确认仪器借用流程，时间还没定。');
    ok('用例二：三项独立预览，短标题和真实地点，未知日期保持待安排', await checkPreview(
      `rows.length === 3 && text.includes('标题：开组会') && text.includes('地点：图书馆302') && text.includes('待安排')`));
    await sendAssistant('12月12日去器材室归还三脚架，具体几点等老师回复。出发前检查快装板和收纳包是否都在。');
    ok('用例三：一条归还事项，地点和准备要求保留，钟点留空', await checkPreview(
      `rows.length === 1 && text.includes('地点：器材室') && text.includes('快装板') && !text.includes('00:00')`));
    await sendAssistant('组会原定12月9日15:00，现改到12月10日19:30，地点仍是综合楼B204。结束时间待定，我负责带投影转接头。');
    ok('用例四：预览使用最终安排，不含被替换的钟点', await checkPreview(
      `rows.length === 1 && text.includes('2026-12-10 19:30') && !text.includes('15:00')`));
    await sendAssistant('12月14日10:00在实验室检查传感器，带备用电池。\n12月16日16:00前交项目预算表，备注里保留发票需要单独整理。');
    await sendAssistant('第二条截止改到12月17日，时间不变，备注加上“附报价单”。');
    ok('用例五：未保存时追问第二条，第一条、旧钟点和旧备注保留', await checkPreview(
      `rows.length === 2 && rows[0].textContent.includes('检查传感器') &&
        rows[1].textContent.includes('2026-12-17 16:00') && rows[1].textContent.includes('发票需要单独整理；附报价单')`));
    await applyAssistant();
    const countBefore = await run(`jeeWeave.getState().blocks.length`);
    await sendAssistant('第二条截止改到12月17日，时间不变，备注加上“附报价单”。再补记一次。');
    ok('提交后继续引用第二条，复用真实记录 ID', await checkPreview(
      `rows.length === 1 && text.includes('交项目预算表') && !!document.querySelector('[data-assistant-apply]')`));
    await applyAssistant();
    ok('连续修改不会新增一份事项', (await run(`jeeWeave.getState().blocks.length`)) === countBefore);
    await run(`for (const body of ['正文甲', '正文乙']) {
      const { ticket } = jeeWeave.commands.prepare('notes.create', { title: '组会速记', body });
      jeeWeave.commands.confirm(ticket);
    }`);
    await sendAssistant('同时改事项和随记：把项目预算表改到12月18日，把组会速记改成组会纪要。');
    ok('跨功能操作遇到同名随记时等待选择，未提前写入', await run(`
      document.querySelectorAll('[data-assistant-choose]').length === 2 &&
      [...document.querySelectorAll('[data-assistant-choose]')].some(node => node.textContent.includes('正文乙')) &&
      [...document.querySelectorAll('[data-assistant-choose]')].some(node => node.textContent.includes('正文甲')) &&
      !document.querySelector('[data-assistant-apply]') &&
      jeeWeave.getState().blocks.find(row => row.title === '交项目预算表').itemTiming.deadlineDate === '2026-12-17'`));
    ok('长候选分行且抽屉无横向溢出', await run(`(() => {
      const body = document.querySelector('.dock-body');
      return body.scrollWidth <= body.clientWidth + 1 && Boolean(document.querySelector('[data-assistant-choose] strong + span'));
    })()`));
    await shot('assistant-commands-mobile.png');
    const fitAssistant = () => run(`(() => {
      const body = document.querySelector('.dock-body');
      const button = document.querySelector('[data-assistant-choose]');
      return button.getClientRects().length > 0 && button.scrollWidth <= button.clientWidth + 1 &&
        body.scrollWidth <= body.clientWidth + 1;
    })()`);
    for (const width of [1280, 1024]) {
      win.setContentSize(width, 820);
      await waitFor(`innerWidth === ${width}`);
      ok('助手候选在 ' + width + ' px 窗口没有横向溢出', await fitAssistant());
    }
    win.webContents.setZoomFactor(2);
    await waitFor('innerWidth <= 512');
    ok('助手候选在 200% 缩放没有横向溢出', await fitAssistant());
    win.webContents.setZoomFactor(1);
    win.setContentSize(390, 844);
    await run(`document.querySelector('[data-assistant-choose]').click()`);
    await applyAssistant();
    ok('跨功能确认修改原事项和选中的随记', await run(`(() => {
      const state = jeeWeave.getState();
      return state.blocks.find(row => row.title === '交项目预算表')?.itemTiming.deadlineDate === '2026-12-18' &&
        state.standalone.notes.filter(row => row.title === '组会纪要').length === 1 &&
        state.standalone.notes.filter(row => row.title === '组会速记').length === 1;
    })()`));
    const invalid = await sendAssistant('模型错误样例');
    ok('无效命令被拒绝并保留输入', invalid?.includes('未扣减') &&
      await run(`document.querySelector('#assistant-input').value === '模型错误样例'`));
    ok('已登记命令的非法字段也在扣减前被拒绝', (await sendAssistant('无效钟点样例'))?.includes('未扣减'));
    await sendAssistant('记一条今天办的自检事项');
    const today = await run(`JWAppDates.isoOf(new Date())`);
    ok('相对日期使用浏览器实际日期', await checkPreview(`rows.length === 1 && text.includes(${JSON.stringify(today)})`));
    ok('模糊请求有明确追问', (await sendAssistant('模糊样例')) === '请说明要改哪一条随记。');
    ok('澄清期间不会误确认上一次草稿', await run(`
      !document.querySelector('[data-assistant-apply]') && Boolean(document.querySelector('[data-assistant-resume]')) &&
      !jeeWeave.getState().blocks.some(item => item.title === '自检事项')`));
    await run(`document.querySelector('[data-assistant-resume]').click()`);
    ok('显式返回后仍可确认原预览', await run(`Boolean(document.querySelector('[data-assistant-apply]'))`));
    await run(`for (let index = 1; index <= 8; index++) {
      const { ticket } = jeeWeave.commands.prepare('notes.create', { title: '自检随记 ' + index });
      jeeWeave.commands.confirm(ticket);
    }`);
    await sendAssistant('查自检随记');
    const seventh = await run(`document.querySelectorAll('#assistant-text-review fieldset p')[6]?.querySelector('strong')?.textContent.split(' · ')[1]`);
    await sendAssistant('把查到的第七条改名');
    ok('第七条查询结果可以继续修改', Boolean(seventh) && await checkPreview(
      `text.includes(${JSON.stringify(seventh)}) && text.includes('第七条已改名')`));
    await run(`for (const body of ['电路组', '力学组']) {
      const { ticket } = jeeWeave.commands.prepare('notes.create', { title: '实验记录', body });
      jeeWeave.commands.confirm(ticket);
    }`);
    await sendAssistant('把「实验记录」改名为「实验复盘」。');
    ok('模型只返回追问时也展示真实同名候选，并显示这一次实际发送的原文', await run(`
      document.querySelectorAll('[data-assistant-answer]').length === 2 &&
      document.querySelector('#assistant-text-review details').textContent.includes('把「实验记录」改名为「实验复盘」。') &&
      !document.querySelector('[data-assistant-apply]')`));
    await sendAssistant('力学组那篇');
    ok('文字回答可以引用上轮真实候选，原请求与本次回复均可核对', await run(`
      Boolean(document.querySelector('[data-assistant-apply]')) &&
      document.querySelector('#assistant-text-review details').textContent.includes('力学组那篇') &&
      [...document.querySelectorAll('#assistant-text-review details')].some(node => node.textContent.includes('把「实验记录」改名为「实验复盘」。'))`));
    await applyAssistant();
    ok('同名随记只修改选中的一篇', await run(`jeeWeave.getState().standalone.notes.some(row => row.body === '力学组' && row.title === '实验复盘') &&
      jeeWeave.getState().standalone.notes.some(row => row.body === '电路组' && row.title === '实验记录')`));
    ok('未下载的番茄钟在功能管理中隐藏', await run(`document.querySelector('[data-feat-card="focus"]').hidden &&
      !document.querySelector('#feature-groups').textContent.includes('项已开启')`));
    ok('社区获取、启用、关闭、移除和撤销同步更新功能管理', await run(`(() => {
      const q = selector => document.querySelector(selector);
      const card = q('[data-feat-card="focus"]');
      const toggle = q('[data-feature-toggle="focus"]');
      jeeWeave.commands.query('community.open', { id: 'focus' });
      q('#community-acquire').click();
      if (card.hidden || toggle.getAttribute('aria-checked') !== 'false') return false;
      q('#community-acquire').click();
      const head = card.querySelector('.feat-head');
      if (!head.contains(toggle) || head.scrollWidth > head.clientWidth + 1) return false;
      toggle.click();
      if (toggle.getAttribute('aria-checked') !== 'true' || !card.querySelector('[data-feature-status]').hidden) return false;
      toggle.click();
      if (card.hidden || toggle.getAttribute('aria-checked') !== 'false') return false;
      q('[data-feature-delete="focus"]').click();
      if (!card.hidden || jeeWeave.commands.query('plugins.find', { text: 'focus' }).length !== 0) return false;
      q('[data-undo]').click();
      return !card.hidden && toggle.getAttribute('aria-checked') === 'false';
    })()`));
    const template = 'tpl-community-competition-demo';
    ok('社区兑换扣除赠礼铢并立即获得模板', await run(`(async () => {
      const ticket = jeeWeave.commands.prepare('community.update', { id: '${template}', acquire: true }).ticket;
      await jeeWeave.commands.confirm(ticket);
      return document.querySelector('[data-demo-membership-balance]').textContent.includes('40') &&
        jeeWeave.commands.query('community.find', { kind: 'owned' }).some(row => row.id === '${template}');
    })()`));
    await run(`(() => {
      const key = Object.keys(localStorage).find(key => key.startsWith('${workspacePrefix}:'));
      const saved = JSON.parse(localStorage.getItem(key));
      saved.schema = 1;
      saved.belongingExamplesSeeded = false;
      delete saved.standalone.members;
      delete saved.standalone.files;
      delete saved.standalone.belongings;
      saved.objects = { contest: JWSeed.objectMeta.contest, club: JWSeed.objectMeta.club,
         lab: { ...JWSeed.objectMeta.lab, name: '我的实验项目' } };
       saved.blocks.find(row => row.title === '打印报名表').objectId = 'club';
       localStorage.setItem(key, JSON.stringify(saved));
    })()`);
    await win.reload();
    ok('刷新后恢复会话并读回事项', await waitFor(`!document.querySelector('#account-signout').hidden &&
      jeeWeave.getState().blocks.some(row => row.title === '打印报名表')`));
    ok('旧个人存档补齐字段时不注入联系人、附件和物品示例', await run(`(() => {
      const { standalone } = jeeWeave.getState();
      return ['members', 'files', 'belongings'].every(key => standalone[key].length === 0);
    })()`));
    ok('旧档清理未使用的示例对象，保留有关联及已修改对象', await run(`(() => {
      const state = jeeWeave.getState();
      return !state.objects.contest && Boolean(state.objects.club) && state.objects.lab.name === '我的实验项目' &&
        !document.querySelector('[data-object-open="contest"]') &&
        state.blocks.find(row => row.title === '打印报名表').objectId === 'club' &&
       document.querySelector('#tasks-object-summary').textContent.includes(state.objects.club.name);
    })()`));
    ok('已处理物品可预填编辑，保存后保留 ID、完成状态和处理日期', await run(`(() => {
      const q = selector => document.querySelector(selector);
      q('[data-view="belongings"] [data-new-belonging]').click();
      q('#b-name').value = '借用设备';
      q('#b-date').value = '2026-12-09';
      q('#b-place').value = '原交接地点';
      q('#belonging-form').requestSubmit();
      const original = jeeWeave.getState().standalone.belongings.find(row => row.name === '借用设备');
      q('[data-belonging-finish="' + original.id + '"]').click();
      const done = jeeWeave.getState().standalone.belongings.find(row => row.id === original.id);
      q('#belonging-history [data-belonging-open="' + original.id + '"] button').click();
      q('[data-edit-belonging]').click();
      if (q('#b-name').value !== original.name || q('#b-date').value !== original.dueDate ||
          q('#b-place').value !== original.location) return false;
      q('#b-name').value = '已归还设备';
      q('#b-place').value = '新交接地点';
      q('#belonging-form').requestSubmit();
      const updated = jeeWeave.getState().standalone.belongings;
      return updated.length === 1 && updated[0].id === original.id && updated[0].status === 'done' &&
        updated[0].resolvedOn === done.resolvedOn && updated[0].location === '新交接地点';
    })()`));
    ok('刷新取回赠礼余额和服务器兑换的模板', await waitFor(`document.querySelector('[data-demo-membership-balance]').textContent.includes('40') &&
      jeeWeave.commands.query('community.find', { kind: 'owned' }).some(row => row.id === '${template}')`));
    const savedModelResult = await run(`(() => {
      const mode = document.querySelector('#model-mode');
      if ([...mode.options].map(option => option.value).join('/') !== 'builtin/custom' ||
          mode.options[0].textContent !== '官方 AI') return false;
      mode.value = 'custom';
      mode.dispatchEvent(new Event('change'));
      const provider = document.querySelector('#model-provider');
      provider.value = 'deepseek';
      provider.dispatchEvent(new Event('change'));
      document.querySelector('#model-api-key').value = 'isolated-personal-key';
      document.querySelector('#model-settings-form').requestSubmit();
      const key = document.querySelector('#model-api-key');
      const saved = jeeWeave.getState().serviceConfig?.model;
      if (!key.placeholder.includes('已设置')) return [document.querySelector('#model-settings-error').textContent,
        document.querySelector('#model-settings-form').checkValidity(), document.querySelector('#toast').textContent,
        document.querySelector('#model-remote-name').value];
      document.querySelector('#model-mode').value = 'builtin';
      document.querySelector('#model-mode').dispatchEvent(new Event('change'));
      document.querySelector('#model-settings-form').requestSubmit();
      if (jeeWeave.getState().serviceConfig?.model?.mode !== 'builtin') return false;
      document.querySelector('#model-mode').value = 'custom';
      document.querySelector('#model-mode').dispatchEvent(new Event('change'));
      document.querySelector('#model-settings-form').requestSubmit();
      return saved?.mode === 'custom' && jeeWeave.getState().serviceConfig?.model?.mode === 'custom' &&
        key.placeholder.includes('已设置');
    })()`);
    ok('个人模型和官方 AI 可以来回切换，保留当前会话 Key', savedModelResult === true, JSON.stringify(savedModelResult));
    await run(`document.querySelector('#account-signout').click()`);
    ok('退出后不显示私有资料和事项', await run(`document.querySelector('#local-account-settings').hidden &&
      !jeeWeave.getState().blocks.some(row => row.title === '打印报名表')`));
    ok('退出后的首页不强制弹教程，访客可以主动打开', await run(`(() => {
      if (!document.querySelector('#guide').hidden) return false;
      document.querySelector('[data-nav="settings"]').click();
      document.querySelector('[data-nav="settings-help"]').click();
      document.querySelector('[data-show-guide]').click();
      return !document.querySelector('#guide').hidden &&
        !document.querySelector('[data-view="today"] [data-show-guide], [data-guide-enter]');
    })()`));
    await run(`document.querySelector('[data-guide-ai-jump]').click();`);
    ok('访客可直达 AI 一节并看到固定示例说明', await run(`(() => {
      const guide = document.querySelector('#guide');
      const page = guide.querySelector('[data-guide-step="3"]');
      const dialog = guide.querySelector('[role="dialog"]');
      return !page.hidden && page.textContent.includes('不消耗整理次数') &&
        page.textContent.includes('会议纪要') && page.querySelector('[data-guide-ai-result]').hidden &&
        dialog.getAttribute('aria-labelledby') === 'guide-title-ai' &&
        dialog.scrollWidth <= dialog.clientWidth + 1;
    })()`));
    ok('只揭示一次固定整理结果，无模型请求和写入', await run(`(() => {
      const drafts = () => performance.getEntriesByType('resource').filter(row => row.name.includes('/watcha/draft')).length;
      const before = drafts();
      const blocks = jeeWeave.getState().blocks.length;
      document.querySelector('[data-guide-next]').click();
      return !document.querySelector('[data-guide-ai-result]').hidden && document.querySelector('[data-guide-next]').hidden &&
        document.querySelector('[data-guide-ai-result]').textContent.includes('18:00') &&
        drafts() === before && jeeWeave.getState().blocks.length === blocks && !document.querySelector('#account-auth-form');
    })()`));
    await run(`document.querySelector('[data-guide-ai-real]').click();`);
    ok('未登录试用进入已有注册抽屉', await run(`Boolean(document.querySelector('#account-auth-confirm'))`));
    ok('新账号没有前一账号的事项', await sign('two@example.invalid', true, true) &&
      await run(`jeeWeave.getState().blocks.length === 0`));
    ok('注册后先到套餐与铢领取，余额仍为零', await waitFor(`!document.querySelector('#welcome-claim-panel').hidden &&
      location.hash === '#settings-membership' && document.querySelector('[data-demo-membership-balance]').textContent === '0 铢'`));
    ok('第二个账号也须主动领取', await claimGift());
    await run(`document.querySelector('[data-welcome-assistant]').click();`);
    ok('领取后打开真实助手，仅预填示例，剩余仍为 10', await waitFor(`document.querySelector('#dock').classList.contains('is-open') &&
      !document.querySelector('#assistant-form button').disabled &&
      document.querySelector('#assistant-input').value.includes('把会议纪要发给老师') &&
      document.querySelector('#assistant-free-calls').textContent.includes('10') &&
      !document.querySelector('[data-assistant-apply]')`));
    await run(`document.querySelector('#assistant-form').requestSubmit();`);
    ok('发送后预览组会和纪要两条草稿，扣一次额度但未保存', await waitFor(`document.querySelectorAll('#assistant-text-review fieldset').length === 2 &&
      document.querySelector('#assistant-text-review').textContent.includes('图书馆 302') &&
      document.querySelector('#assistant-text-review').textContent.includes('18:00') &&
      document.querySelector('#assistant-free-calls').textContent.includes('9') && jeeWeave.getState().blocks.length === 0`));
    await applyAssistant();
    ok('确认后可直接打开事项并查看保存结果', await run(`(() => {
      document.querySelector('[data-assistant-trial-items]').click();
      return location.hash === '#tasks' && jeeWeave.getState().blocks.some(row => row.title === '发会议纪要') &&
        document.querySelector('#assistant-free-calls').textContent.includes('9') &&
        document.activeElement.matches('[data-view="tasks"] h1');
    })()`));
    await run(`document.querySelector('[data-nav="calendar"]').click(); history.back();`);
    ok('浏览器后退回到事项', await waitFor(`location.hash === '#tasks' &&
      document.querySelector('[data-view="tasks"]').hasAttribute('data-active')`));
    await run(`history.forward()`);
    ok('浏览器前进回到日历', await waitFor(`location.hash === '#calendar' &&
      document.querySelector('[data-view="calendar"]').hasAttribute('data-active')`));
    ok('有输入时填入示例保留原文', await run(`(() => {
      const input = document.querySelector('#assistant-input');
      input.value = '还在编辑的内容';
      document.querySelector('[data-assistant-sample]').click();
      return input.value === '还在编辑的内容';
    })()`));
    await sendAssistant('回归两项重试');
    ok('批量写入中途失败时保留未写入项', await run(`(async () => {
      const setItem = Storage.prototype.setItem;
      let writes = 0;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('jeeweave.concept.workspace.v1:') && ++writes === 2) throw Error('模拟保存中断');
        return setItem.call(this, key, value);
      };
      try {
        document.querySelector('[data-assistant-apply]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const titles = jeeWeave.getState().blocks.map(row => row.title);
        return titles.includes('回归先保存') && !titles.includes('回归后保存') &&
          Boolean(document.querySelector('[data-assistant-retry]')) &&
          !document.querySelector('[data-assistant-apply]');
      } finally {
        Storage.prototype.setItem = setItem;
      }
    })()`));
    ok('重新核对只生成剩余草稿，确认后两条各保存一次', await run(`(() => {
      const retry = document.querySelector('[data-assistant-retry]');
      if (!retry) return false;
      retry.click();
      const review = document.querySelector('#assistant-text-review');
      if (review.querySelectorAll('fieldset').length !== 1 || !review.textContent.includes('回归后保存') ||
          jeeWeave.getState().blocks.some(row => row.title === '回归后保存')) return false;
      review.querySelector('[data-assistant-apply]').click();
      const titles = jeeWeave.getState().blocks.map(row => row.title);
      return titles.filter(title => title === '回归先保存').length === 1 &&
        titles.filter(title => title === '回归后保存').length === 1;
    })()`));
    const slash = command => run(`(() => {
      document.querySelector('#open-palette').click();
      const field = document.querySelector('#palette-input');
      field.value = ${JSON.stringify(command)};
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.focus();
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    })()`);
    const retryItem = await run(`jeeWeave.getState().blocks.find(row => row.title === '回归后保存')?.id`);
    await slash('/items.update --id ' + retryItem + ' --title 命令重试结果');
    const failedPreview = await run(`(async () => {
      const confirm = document.querySelector('[data-command-confirm]');
      if (!confirm) return false;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw Error('模拟写盘失败'); };
      try {
        confirm.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const error = document.querySelector('[data-command-error]');
        const retry = document.querySelector('[data-command-retry]');
        return document.querySelector('#drawer').classList.contains('is-open') && !error?.hidden && !retry?.hidden && retry
          ? true : [document.querySelector('#drawer').className, error?.outerHTML, retry?.outerHTML, document.querySelector('#toast').textContent];
      } finally {
        Storage.prototype.setItem = setItem;
      }
    })()`);
    ok('命令保存失败时预览保留并可重新核对', failedPreview === true, JSON.stringify(failedPreview));
    ok('命令重新核对后须再次确认才能保存', await run(`(() => {
      const retry = document.querySelector('[data-command-retry]');
      if (!retry || retry.hidden) return false;
      retry.click();
      const confirm = document.querySelector('[data-command-confirm]');
      if (!confirm || jeeWeave.getState().blocks.some(row => row.title === '命令重试结果')) return false;
      confirm.click();
      return jeeWeave.getState().blocks.some(row => row.title === '命令重试结果');
    })()`));
    await slash('/items.find --title 命令重试结果');
    ok('从查询结果打开匹配的事项', await run(`(() => {
      const open = document.querySelector('#drawer [data-task-open="${retryItem}"]');
      if (!open) return false;
      open.click();
      return document.querySelector('#drawer').classList.contains('is-open') &&
        document.querySelector('#edit-title')?.value === '命令重试结果';
    })()`));
    ok('换号后不会继承上一个账号的个人模型 Key', await run(`(() => {
      const mode = document.querySelector('#model-mode');
      mode.value = 'custom';
      mode.dispatchEvent(new Event('change'));
      const provider = document.querySelector('#model-provider');
      provider.value = 'deepseek';
      provider.dispatchEvent(new Event('change'));
      return !document.querySelector('#model-api-key').placeholder.includes('已设置');
    })()`));
    await run(`document.querySelector('#account-signout').click()`);
    await run(`document.querySelector('[data-nav="settings"]').click();
      document.querySelector('[data-nav="settings-help"]').click();
      document.querySelector('[data-show-guide]').click();
      document.querySelector('[data-guide-next]').click();
      document.querySelector('[data-guide-next]').click();`);
    ok('第三节在教程内查看，未进入示例工作区', await run(`!document.querySelector('[data-guide-step="2"]').hidden &&
      !document.querySelector('[data-example-workspace], [data-guide-enter]')`));
    await run(`document.querySelector('[data-guide-next]').click();
      document.querySelector('[data-guide-ai-real]').click();
      document.querySelector('#account-switch-auth').click();`);
    ok('已有账号从教程切换登录，接着试用并读回原事项', await sign('one@example.invalid', false, true) &&
      await waitFor(`jeeWeave.getState().blocks.some(row => row.title === '打印报名表') &&
      document.querySelector('#assistant-input').value.includes('会议纪要')`));
    ok('页面无执行错误', !runErrors.length && !consoleErrs.length, JSON.stringify(consoleErrs.slice(0, 4)));
    await win.loadURL(URL + '?experience=1');
    ok('独立示例直接显示今天，不启动教程或打开抽屉', await waitFor(`document.body.hasAttribute('data-example-workspace') &&
      document.querySelector('[data-view="today"][data-active]') && document.querySelector('#experience').hidden &&
      document.querySelector('#guide').hidden && !document.querySelector('#drawer.is-open') &&
      jeeWeave.getState().blocks.length > 0 && !jeeWeave.getState().blocks.some(row => row.title === '打印报名表')`));
    ok('独立体验可写入临时事项，个人工作区没有收到这笔写入', await run(`(() => {
      const ticket = jeeWeave.commands.prepare('items.create', { title: '仅体验内存在' }).ticket;
      jeeWeave.commands.confirm(ticket);
      return jeeWeave.getState().blocks.some(row => row.title === '仅体验内存在');
    })()`));
    ok('独立体验点击助手打开右栏，保留当前页面与练习记录', await run(`(() => {
      const button = document.querySelector('#btn-assistant');
      button.focus();
      button.click();
      return location.search === '?experience=1' && button.getAttribute('aria-expanded') === 'true' &&
        !document.querySelector('#dock').inert &&
        document.activeElement.matches('#assistant-practice-guide summary') &&
        !document.querySelector('#assistant-form').getClientRects().length &&
        jeeWeave.getState().blocks.some(row => row.title === '仅体验内存在');
    })()`));
    ok('关闭后可重开右栏，固定演示留在右侧栏', await run(`(() => {
      const button = document.querySelector('#btn-assistant');
      document.querySelector('#dock-close').click();
      if (button.getAttribute('aria-expanded') !== 'false' || document.activeElement !== button) return false;
      button.click();
      document.querySelector('#assistant-practice-guide summary').click();
      return location.search === '?experience=1' && document.querySelector('#guide').hidden &&
        document.querySelector('#assistant-practice-guide').open;
    })()`));
    await win.loadURL(URL + '?tutorial=ai');
    ok('旧教程直达链接独立识别已登录身份', await waitFor(`!document.querySelector('#guide').hidden &&
      !document.querySelector('[data-guide-step="3"]').hidden &&
      document.querySelector('[data-guide-ai-real]').textContent === '体验真实 AI' && !location.search`));
    await run(`document.querySelector('[data-guide-ai-real]').click();`);
    ok('教程可用官方 AI，个人模型偏好保持原值', await waitFor(`!document.querySelector('#assistant-form').hidden &&
      jeeWeave.getState().serviceConfig.model.mode === 'custom'`));
    ok('登录后打开教程可直接继续，且不会覆盖正在输入的文字', await run(`(() => {
      const input = document.querySelector('#assistant-input');
      if (!input.value.includes('会议纪要')) return false;
      input.value = '我正在输入的文字';
      document.querySelector('[data-nav="settings"]').click();
      document.querySelector('[data-nav="settings-help"]').click();
      document.querySelector('[data-show-guide]').click();
      document.querySelector('[data-guide-ai-jump]').click();
      document.querySelector('[data-guide-ai-real]').click();
      return !document.querySelector('#account-auth-form') && input.value === '我正在输入的文字';
    })()`));
    ok('离开体验可继续原个人工作区', await waitFor(`document.querySelector('#workspace-example').hidden &&
      jeeWeave.getState().blocks.some(row => row.title === '打印报名表') &&
      !jeeWeave.getState().blocks.some(row => row.title === '仅体验内存在')`));
    ok('空收件箱有三步指引，填写资料前不显示重复帮助和统计', await run(`(() => {
      document.querySelector('[data-nav="inbox"]').click();
      return !document.querySelector('#inbox-empty').hidden &&
        document.querySelectorAll('#inbox-empty li').length === 3 &&
        document.querySelector('#inbox-layout').hasAttribute('data-empty') &&
        document.querySelector('[data-inbox-help]').hidden;
    })()`));
    win.setContentSize(390, 844);
    ok('手机宽度下收件箱指引正文不横向溢出', await waitFor(`innerWidth === 390 &&
      document.querySelector('#inbox-empty').scrollWidth <= document.querySelector('#inbox-empty').clientWidth &&
      getComputedStyle(document.querySelector('#inbox-layout > aside')).display === 'none'`));
    win.setContentSize(1440, 900);
    ok('示例导入需确认，追加关联记录并保留原事项与学期', await run(`(() => {
      const before = jeeWeave.getState();
      document.querySelector('[data-nav="settings"]').click();
      document.querySelector('[data-nav="settings-data"]').click();
      const button = document.querySelector('[data-import-examples]');
      button.click();
      document.querySelector('#drawer [data-close-edit]').click();
      if (jeeWeave.getState().blocks.length !== before.blocks.length) return false;
      button.click();
      document.querySelector('[data-example-confirm]').click();
      const after = jeeWeave.getState();
      return button.disabled && after.examplesImported &&
        before.blocks.every(record => after.blocks.some(item => JSON.stringify(item) === JSON.stringify(record))) &&
        JSON.stringify(after.courseConfig) === JSON.stringify(before.courseConfig) &&
        after.courses.some(record => record.id.startsWith('imported-example-') && after.objects[record.objectId]) &&
        after.inbox.some(record => record.id.startsWith('imported-example-'));
    })()`));
    const other = new BrowserWindow({ show: false,
       webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, session: ses } });
     const secondary = code => other.webContents.executeJavaScript(code);
     const waitSecondary = async code => {
       for (let attempt = 0; attempt < 50; attempt++) {
         if (await secondary(code)) return true;
         await wait(50);
       }
       return false;
     };
     try {
       await other.loadURL(URL);
       await secondary(`document.querySelector('#account-signin').click();
         document.querySelector('#account-auth-email').value = 'one@example.invalid';
         document.querySelector('#account-auth-password').value = 'fixture-password';
         document.querySelector('#account-auth-form').requestSubmit();`);
       ok('第二窗口可读工作区并提示编辑窗口', await waitSecondary(`!document.querySelector('#workspace-save-warning').hidden &&
         !document.querySelector('#account-signout').hidden`));
       await run(`jeeWeave.commands.confirm(jeeWeave.commands.prepare('items.new', {title:'第一窗口已保存'}).ticket);`);
       ok('第二窗口拒绝覆盖，保留表单文字', await secondary(`(() => {
         document.querySelector('[data-view="tasks"] [data-quick-add]').click();
         document.querySelector('#edit-title').value = '第二窗口草稿';
         document.querySelector('[data-create-block]').click();
         return document.querySelector('#edit-title')?.value === '第二窗口草稿' &&
           !jeeWeave.getState().blocks.some(row => row.title === '第二窗口草稿');
       })()`));
       await run(`document.querySelector('#account-signout').click();`);
       const reloaded = new Promise(resolve => other.webContents.once('did-finish-load', resolve));
       await secondary(`document.querySelector('#workspace-reload').click(); true;`);
       await reloaded;
       ok('原窗口退出后二窗口重载，能读到原记录并继续编辑', await waitSecondary(`
         document.querySelector('#workspace-save-warning').hidden && !document.querySelector('#account-signout').hidden &&
         jeeWeave.getState().blocks.some(row => row.title === '第一窗口已保存')`) &&
         await secondary(`(() => {
           jeeWeave.commands.confirm(jeeWeave.commands.prepare('items.new', {title:'第二窗口已保存'}).ticket);
           return ['第一窗口已保存','第二窗口已保存'].every(title => jeeWeave.getState().blocks.some(row => row.title === title));
         })()`));
       const goodBackup = await secondary('JSON.stringify(jeeWeave.exportJSON())');
       const key = await secondary(`Object.keys(localStorage).find(key => key.startsWith('${workspacePrefix}:') &&
         localStorage.getItem(key).includes('第二窗口已保存'))`);
       await secondary(`localStorage.setItem(${JSON.stringify(key)}, '损坏的隔离存档')`);
       const repairedPage = new Promise(resolve => other.webContents.once('did-finish-load', resolve));
       other.reload();
       await repairedPage;
       ok('损坏存档保留原内容，显式恢复备份后可用', await waitSecondary(`!document.querySelector('#workspace-save-warning').hidden &&
         !document.querySelector('#account-signout').hidden`) && await secondary(`(() => {
           const key = ${JSON.stringify(key)};
           if (localStorage.getItem(key) !== '损坏的隔离存档') return false;
           return jeeWeave.importBackup(${JSON.stringify(goodBackup)}).ok &&
             document.querySelector('#workspace-save-warning').hidden &&
             jeeWeave.getState().blocks.some(row => row.title === '第二窗口已保存');
         })()`));
     } finally {
       other.destroy();
     }
     fs.appendFileSync(LOG, '通过 ' + pass.length + ' / 失败 ' + fail.length + ' / 提示 ' + warns.length + '\n');
    clearTimeout(timer);
    win.destroy();
    app.exit(fail.length ? 1 : 0);
    return;
  }
  const submitAccount = async (mode, email, password) => {
    await run(`(() => {
      document.querySelector('#account-${mode}').click();
      document.querySelector('#account-auth-email').value = ${JSON.stringify(email)};
      document.querySelector('#account-auth-password').value = ${JSON.stringify(password)};
      const confirm = document.querySelector('#account-auth-confirm');
      if (confirm) confirm.value = ${JSON.stringify(password)};
      document.querySelector('#account-auth-form').requestSubmit();
    })()`);
    return waitFor(`!document.querySelector('#account-signout').hidden`);
  };
  const regularEmail = 'workbench-test@example.invalid';
  const regularPassword = 'isolated-test-password';
  const example = await run(`jeeWeave.getState()`);
  if (!await submitAccount('signup', regularEmail, regularPassword)) throw new Error('无法完成测试账户注册');
  if (!await run(`jeeWeave.importBackup(JSON.stringify({ data: ${JSON.stringify(example)} })).ok`)) {
    throw new Error('无法为交互测试导入示例工作区');
  }
  if (active('A')) await run(`jeeWeave.showGuide()`);
  const internalLogin = async () => {
    await submitAccount('signin', process.env.JEEWEAVE_SITE_TEST_INTERNAL_EMAIL, process.env.JEEWEAVE_SITE_TEST_INTERNAL_PASSWORD);
    if (!await waitFor(`!document.querySelector('#internal-dev-settings').hidden`)) {
      throw new Error('测试账户无法登录');
    }
  };
  // 引导层在首屏之后异步显示；先等它的初始状态确定，再决定是断言还是跳过。
  await waitFor(`!!document.getElementById('guide')`, 3000, 50);

  // E 段的角标断言沿用 C 段收件操作后的计数；分段运行时由 --with=C 显式补齐。
  let ir1;

  // 分段运行时 A 可能被跳过；引导层不关会挡住后续点击，这里只做无断言的前置处置。
  if (active('A')) {
    await waitFor(`!document.getElementById('guide').hidden`, 3000, 50);
  } else {
    const boot = await run(`(() => {
      const guide = document.getElementById('guide');
      if (!guide || guide.hidden) return 'none';
      const skip = document.querySelector('[data-guide-skip]');
      if (!skip) return 'missing';
      skip.click();
      return 'skipped';
    })()`);
    await wait(300);
    if (boot === 'missing') throw new Error('--only 模式无法跳过首次引导');
  }

  /* ============================================================
     A. 首次引导
     ============================================================ */
  section('A. 首次引导');
  if (active('A')) {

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
  ok('主动打开显示教程', g0.visible);
  ok('四步内容', g0.stepCount === 4);
  ok('四个进度点', g0.dotCount === 4);
  ok('只有一个激活点', g0.activeDot === 1);
  ok('首步无「上一步」', g0.prevHidden === true);
  ok('教程不跳转到示例', await run(`!document.querySelector('#guide a[href*="experience"]')`));
  note('首步标题: ' + g0.title);
  await shot('01-guide-step1.png');

  // 逐步前进
  await run(`document.querySelector('[data-guide-next]').click()`);
  await waitFor(`!document.getElementById('guide').querySelector('[data-guide-step="1"]').hidden`, 2000, 25);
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
  await waitFor(`!document.getElementById('guide').querySelector('[data-guide-step="2"]').hidden`, 2000, 25);
  const g2 = await run(`(() => {
    const g = document.getElementById('guide');
    return {
      step2Visible: !g.querySelector('[data-guide-step="2"]').hidden,
      btnText: g.querySelector('[data-guide-next]').textContent.trim(),
      activeIdx: [...g.querySelectorAll('.guide-dots i')].findIndex(d => d.classList.contains('on'))
    };
  })()`);
  ok('第三步内容切换', g2.step2Visible);
  ok('第三步可继续到 AI 体验', g2.btnText === '下一步');
  ok('进度点跟到第三个', g2.activeIdx === 2);
  await shot('03-guide-step3.png');

  // 上一步回退
  await run(`document.querySelector('[data-guide-prev]').click()`);
  await waitFor(`!document.getElementById('guide').querySelector('[data-guide-step="1"]').hidden`, 1500, 25);
  ok('可回退到第二步', (await run(`!document.getElementById('guide').querySelector('[data-guide-step="1"]').hidden`)) === true);
  await run(`document.querySelector('[data-guide-next]').click()`);
  await waitFor(`!document.getElementById('guide').querySelector('[data-guide-step="2"]').hidden`, 1500, 25);

  const savedRecords = `(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'));
    const { blocks, inbox, courses, standalone, objects } = JSON.parse(localStorage.getItem(key));
    return JSON.stringify({ blocks, inbox, courses, standalone, objects });
  })()`;
  const workspaceBefore = await run(savedRecords);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click(); true`);
  const submit = () => run(`document.querySelector('#homework-form').requestSubmit(); true`);
  const homework = () => run(`window.jeeWeave.getState().blocks.find(b => b.id === 'homework-homework-demo-original')`);
  const next = async () => {
    await click('[data-experience-next]');
    if (await run(`!document.querySelector('[data-experience-explore]').hidden`)) {
      await click('[data-experience-browse]');
      await click('[data-experience-topic]');
    }
  };
  const openStep = () => click('[data-experience-open]');
  const feedback = message => waitFor(`document.querySelector('[data-experience-hint]').textContent.includes(${JSON.stringify(message)})`);
  // 真实体验使用同一份课业，写入与撤销均由已有业务入口处理。
  await win.loadURL(URL + '?experience=1&walkthrough=1');
  ok('开始体验直接打开原通知', !!await waitFor(`!document.querySelector('#experience').hidden &&
    !!document.querySelector('[data-to-item="homework-demo-original"]')`));
  ok('引导在工作台顶部且暂不可跳到下一步', await run(`
    document.querySelector('#experience').nextElementSibling.classList.contains('shell') &&
    !document.querySelector('#experience').classList.contains('panel') &&
    document.querySelector('[data-experience-next]').disabled`));
  ok('工作台不显示回旧版链接', await run(`!document.querySelector('.demo-badge a')`));
  await click('[data-to-item="homework-demo-original"]');
  ok('点击整理后，表单内立即提示核对并确认', !!await waitFor(`document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('确认保存')`));
  ok('确认前显示课程和周五截止', await run(`document.querySelector('#homework-course').value === 'english' &&
      document.querySelector('#homework-date').value === '2026-11-13'`));
  await submit();
  ok('确认保存作业并保留原通知', (await homework())?.sourceNoticeId === 'homework-demo-original');
  ok('保存后立即反馈并解锁下一步', !!await feedback('作业已保存'));
  ok('保存结果旁只有一个去安排时间入口', !!await waitFor(`!!document.querySelector('#drawer [data-experience-local-next]') &&
    !document.querySelector('#experience [data-experience-next]')`));
  await click('#drawer [data-experience-local-next]');
  ok('继续直接打开安排表单，就地说明日期、钟点和保存按钮', !!await waitFor(`document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('19:00') &&
    document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('保存时段') &&
    document.querySelector('[data-experience-open]').hidden`));
  await submit();
  const scheduled = await homework();
  ok('周三安排并保留周五截止', scheduled?.execution?.date === '2026-11-11' &&
    scheduled.execution.start === 1140 && scheduled.date === '2026-11-13');
  ok('排时段保存后显示初始状态到实际时段，再保留原截止', !!await waitFor(`
    document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('尚未安排 →') &&
    document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('19:00–20:00')`));
  await next();
  ok('日历标出目标日期并等待手动选择', await run(`
    document.querySelector('#cal-grid [data-cal-day="2026-11-11"]').hasAttribute('data-experience-target') &&
    !document.querySelector('#cal-grid [data-cal-day="2026-11-11"]').classList.contains('is-selected')`));
  await click('#cal-grid [data-cal-day="2026-11-11"]');
  ok('点击日历日期在当天摘要旁反馈选择，再指向查看详情', !!await feedback('已选') &&
    await run(`document.querySelector('#cal-aside .experience-feedback')?.textContent.includes('查看详情')`));
  await click('[data-cal-details]');
  ok('能从日历查看同一份作业', await run(`
    !!document.querySelector('[data-view="calendar"][data-active]') &&
    document.querySelector('#drawer-body').textContent.includes('大学英语写作提纲')`));
  ok('日历详情与当天摘要显示同一份作业的执行时间', !!await feedback('同一份作业') &&
    await run(`document.querySelector('#cal-aside .experience-feedback')?.textContent.includes('19:00–20:00')`));
  await next();
  ok('进入筛选步骤时仍为全部，等待用户操作', await run(`!document.body.dataset.scope &&
    document.querySelector('[data-experience-next]').disabled`));
  ok('宽屏直接标出对象栏的大学英语', await run(`
    !!document.querySelector('#objs-list [data-obj="english"][data-experience-target]')`));
  win.setContentSize(390, 844);
  await waitFor(`innerWidth === 390`);
  await click('#objs-capsule');
  ok('窄屏打开对象列表后提示选择课程', !!await feedback('对象列表已打开'));
  await click('#obj-sheet [data-sheet-obj="english"]');
  ok('亲手筛选大学英语后提示变更且实际高亮同一作业', !!await feedback('全部 → 聚焦大学英语') &&
    await run(`document.body.dataset.scope === 'english' &&
      !!document.querySelector('#today-todos [data-task-open="homework-homework-demo-original"].is-focused') &&
      !!document.querySelector('#today-todos .is-dimmed') &&
      document.querySelector('#scope-bar').textContent.includes('其他记录已淡化') &&
      document.querySelector('#scope-bar [data-clear-obj]').textContent === '恢复全部'`));
  await click('#scope-bar [data-clear-obj]');
  ok('清除筛选反馈从大学英语回到全部', !!await feedback('聚焦大学英语 → 全部') && await run(`!document.body.dataset.scope`));
  win.setContentSize(1440, 900);
  await click('#today-todos [data-task-open="homework-homework-demo-original"]');
  await click('[data-homework-edit="homework-homework-demo-original"]');
  ok('点击改截止后就在抽屉里指向日期和核对按钮', !!await waitFor(`document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('核对改期')`));
  await run(`document.querySelector('#homework-date').value = '2026-11-15'; true`);
  await submit();
  ok('核对阶段反馈确认按钮且提交前日期不变', !!await feedback('已打开改期预览') && (await homework())?.date === '2026-11-13');
  await click('[data-homework-confirm]');
  ok('确认改期后就地显示截止前后与保留的执行时段', !!await waitFor(`
    document.querySelector('#drawer-body .experience-feedback')?.textContent.includes(' → ') &&
    document.querySelector('#drawer-body .experience-feedback')?.textContent.includes('19:00–20:00')`));
  const changed = await homework();
  ok('改截止不动执行时段', changed?.date === '2026-11-15' &&
    JSON.stringify(changed.execution) === JSON.stringify(scheduled?.execution));
  await next();
  await openStep();
  ok('撤销后复原截止日期，并反馈前后变化', (await homework())?.date === '2026-11-13' && !!await feedback('已撤销改期') &&
    await run(`document.querySelector('.experience-feedback').textContent.includes(' → ')`));
  await click('[data-experience-next]');
  const options = await run(`[...document.querySelector('#experience-topic').options].map(o => [o.value, o.text])`);
  ok('关键路线完成后可结束并查看自选引导', options.length === 23 && await run(`
    document.querySelector('#experience-title').textContent === '关键体验已完成' &&
    !document.querySelector('[data-experience-explore]').hidden &&
    document.querySelector('#experience-choices').hidden`));
  ok('已有作业练习不提供教程跳转', await run(`!document.querySelector('#experience a[href="?tutorial=ai"]') &&
    !document.querySelector('#dock').classList.contains('is-open')`));
  await click('[data-experience-browse]');
  await run(`(() => { const topic = document.querySelector('#experience-topic'); topic.value = topic.options[topic.options.length - 1].value; })()`);
  await click('[data-experience-topic]');
  ok('可直接选择最后一项功能引导', await run(`document.querySelector('#experience-title').textContent.includes('推进竞赛阶段')`));
  await click('[data-experience-topics]');
  await click('[data-experience-browse]');
  await click('[data-experience-topic]');
  await click('[data-course-view="day"]');
  ok('课表切换后解锁备考', !!await feedback('已切换课表视图'));
  await next();
  await click('[data-exam-plan]');
  ok('倒排预览出现，写入之前路线保持当前步', await run(`!!document.querySelector('[data-exam-write]') &&
    document.querySelector('[data-experience-next]').disabled`));
  await click('[data-exam-write]');
  ok('写入后提示可进入轻复盘', !!await feedback('复习段已写入'));
  await next();
  await click('[data-review-view="week"]');
  await click('[data-review-to-note]');
  await click('[data-note-save]');
  ok('复盘随记写入后解锁回查', !!await feedback('已存为随记'));
  await next();
  await click('[data-view="notes"] [data-note-open]');
  ok('打开真实随记后解锁项目协作', !!await feedback('已打开随记'));
  await next();
  await click('[data-object-open="contest"]');
  ok('项目详情打开后提示关联资料', !!await feedback('项目详情'));
  await next();
  await click('[data-view="members"] [data-member-open="mb1"]');
  ok('跨到联系人后保留竞赛筛选', await run(`document.body.dataset.scope === 'contest'`) &&
    !!await feedback('竞赛项目关联的联系人'));
  await next();
  await click('[data-view="files"] [data-file-open="fd1"]');
  ok('跨到附件后同一项目关联得到验证', !!await feedback('同一项目找到附件'));
  await next();
  await click('[data-view="templates"] [data-edit-template]');
  ok('模板打开后可继续事项', !!await feedback('模板编辑器已打开'));
  await next();
  await click('#tasks-list [data-task-toggle]');
  ok('事项提交后才解锁记录费用', !!await feedback('事项完成状态已更新'));
  await next();
  await click('[data-new-cost]');
  await run(`document.querySelector('#cost-title').value = '示例打印费';
    document.querySelector('#cost-amount').value = '6'; true`);
  await click('[data-cost-save]');
  ok('费用写入后可继续消费分析', !!await feedback('费用已保存'));
  await next();
  await click('[data-expense-period="year"]');
  ok('切换统计周期后继续处理物品', !!await feedback('分析已切换'));
  await next();
  await click('#belonging-active [data-belonging-finish]');
  ok('归还后的记录进入历史', !!await feedback('记录已移到历史'));
  await next();
  await openStep();
  await run(`(() => { const input = document.querySelector('#palette-input'); input.value = '大学英语';
    input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  ok('搜索命中后可继续其他功能', !!await feedback('找到大学英语相关结果'));
  await next();
  await click('#map-help-button');
  ok('功能全貌说明可继续进入社区', !!await feedback('已到达切换方式说明'));
  await next();
  await click('[data-community-detail="focus"]');
  await click('#community-acquire');
  ok('社区获取完成后自动反馈', !!await feedback('番茄钟已安装'));
  await next();
  await click('#gate-focus [data-gate-action]');
  await click('[data-focus-toggle]');
  ok('番茄钟进入实际计时', !!await feedback('专注计时已启动'));
  await next();
  await click('#gate-refman [data-gate-action]');
  await click('[data-new-ref]');
  await run(`document.querySelector('#r-title').value = '节点设计示例'; true`);
  await click('[data-ref-save]');
  ok('文献实际写入体验状态', !!await feedback('文献已添加'));
  ok('文献列表显示刚保存的记录', await run(`document.querySelector('#refman-list').textContent.includes('节点设计示例')`));
  ok('文献详情显示同一条记录', await run(`(() => {
    const row = Array.from(document.querySelectorAll('#refman-list .row'))
      .find(item => item.querySelector('.row-title').textContent === '节点设计示例');
    row?.querySelector('[data-ref-open]').click();
    return document.querySelector('#drawer-title').textContent === '节点设计示例';
  })()`));
  await next();
  await click('#account-button');
  ok('顶栏头像打开与设置共用的账号页', await run(`location.hash === '#settings-account' &&
    !document.querySelector('[data-settings-page="account"]').hidden &&
    document.querySelector('[data-demo-membership-plan]').textContent === '免费套餐' &&
    document.querySelector('.account-plan-link use').getAttribute('href') === '#i-zhu'`));
  await internalLogin();
  await run(`document.querySelector('#command-dev-toggle').click(); location.hash = '#settings-account'`);
  await waitFor(`!document.querySelector('[data-settings-page="account"]').hidden`);
  await click('[data-bind-contact="phone"]');
  await run(`document.querySelector('#demo-contact-value').value = '123'; document.querySelector('#demo-contact-form').requestSubmit()`);
  ok('错误的示例号码不会创建绑定', await run(`!document.querySelector('#demo-contact-error').hidden && !jeeWeave.getState().localProfile.demoContacts`));
  await run(`document.querySelector('#demo-contact-value').value = '19900000000'; document.querySelector('#demo-contact-form').requestSubmit()`);
  await click('[data-bind-contact="email"]');
  await run(`document.querySelector('#demo-contact-form').requestSubmit()`);
  ok('手机和邮箱模拟绑定后仅保留脱敏值', await run(`document.querySelector('#account-phone-status').textContent.includes('199••••0000') &&
    document.querySelector('#account-email-status').textContent.includes('d•••@e•••') &&
    !JSON.stringify(jeeWeave.getState().localProfile).includes('demo@example.com')`));
  await click('#local-profile-action');
  ok('已注册账号可编辑资料、查看工作区及备份', await run(`
    document.querySelector('#account-name').textContent === '同学' &&
    !!document.querySelector('#local-account-form') &&
    document.querySelector('#account-workspace-title').textContent === '示例工作区' &&
    !!document.querySelector('[data-account-backup]') &&
    document.querySelector('[data-experience-next]').disabled`));
  win.setContentSize(390, 844);
  await waitFor('innerWidth === 390');
  ok('390px 账户分区无横向溢出，仍需保存资料才能完成引导', await run(`
    (() => {
      const manager = document.querySelector('.account-manager');
      return manager.scrollWidth <= manager.clientWidth &&
        !!document.querySelector('#local-account-form') &&
        document.querySelector('[data-experience-next]').disabled;
    })()`));
  ok('显示名称和配色立即预览，提交前保持原资料', await run(`
    (() => {
      const name = document.querySelector('#profile-name');
      const color = document.querySelector('#profile-color');
      name.value = '林同学';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      color.value = 'blue';
      color.dispatchEvent(new Event('change', { bubbles: true }));
      const avatar = document.querySelector('#profile-preview');
      return avatar.textContent === '林' && avatar.dataset.profileColor === 'blue' &&
        document.querySelector('#account-name').textContent === '林同学' &&
        (jeeWeave.getState().localProfile.name || '同学') === '同学';
    })()`));
  await shot('account-manager-narrow.png');
  await run(`document.querySelector('#local-account-form').requestSubmit()`);
  ok('资料保存后更新头像并完成账户引导', !!await feedback('示例资料已保存') &&
    await run(`document.querySelector('#account-button .avatar-initial').textContent === '林' &&
      document.querySelector('#local-profile-name').textContent === '林同学' &&
      jeeWeave.getState().localProfile.demoContacts.phone === '199••••0000' &&
      jeeWeave.getState().localProfile.demoContacts.email === 'd•••@e•••'`));
  win.setContentSize(1440, 900);
  await waitFor('innerWidth === 1440');
  await click('#account-button');
  await click('#local-profile-action');
  await shot('account-manager-wide.png');
  ok('账户备份导出包含已保存的示例资料', await run(`(async () => {
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    let blob;
    try {
      URL.createObjectURL = value => { blob = value; return create.call(URL, value); };
      HTMLAnchorElement.prototype.click = () => {};
      document.querySelector('[data-account-backup]').click();
    } finally {
      URL.createObjectURL = create;
      HTMLAnchorElement.prototype.click = click;
    }
    return JSON.parse(await blob.text()).data.localProfile.name === '林同学';
  })()`));
  ok('账户抽屉保留已注册资料和工作区', await run(`
    document.querySelector('#account-name').textContent === '林同学' &&
    jeeWeave.getState().localProfile.registered &&
    jeeWeave.getState().localProfile.name === '林同学' &&
    jeeWeave.getState().blocks.some(block => block.id === 'homework-homework-demo-original')`));
  await click('[data-account-settings]');
  ok('工作区管理打开本机数据区并聚焦备份操作', await run(`
    document.activeElement.matches('#workspace-data-settings [data-export-json]') &&
    !document.querySelector('#drawer').classList.contains('is-open')`));
  await next();
  ok('示例覆盖六种收件来源、五种附件格式、八种费用类别和两个账月', await run(`(() => {
    const data = jeeWeave.getState();
    return new Set(data.inbox.map(x => x.source)).size === 6 &&
      new Set(data.standalone.files.map(x => x.format)).size === 5 &&
      new Set(data.standalone.costs.map(x => x.category)).size === 8 &&
      new Set(data.standalone.costs.map(x => x.date.slice(0, 7))).size === 2 &&
      data.tools.references.some(x => x.id === 'practice-ref-joints');
  })()`));
  await click('[data-inbox-item="practice-inbox-web"]');
  ok('能从自选体验打开网页收件原文', !!await feedback('已打开示例原文'));
  await next();
  await click('[data-place-course="up-2"]');
  await run(`document.querySelector('#cday').value = '6';
    document.querySelector('#cstart').value = document.querySelector('#cend').value = '9'; true`);
  await click('[data-course-save]');
  if (await run(`!!document.querySelector('[data-course-save][data-course-confirmation]')`)) await click('[data-course-save]');
  ok('待安排课程保存后完成体验', !!await feedback('课程已进入课表'));
  await next();
  await click('[data-course-settings]');
  await click('[data-cs-tab="display"]');
  await click('[data-cs-display="room"]');
  ok('课表显示设置写入后完成体验', !!await feedback('显示偏好已保存'));
  await next();
  await click('[data-cal-view="week"]');
  ok('切到日历周视图后完成体验', !!await feedback('已切换到指定的日历视图'));
  await next();
  await click('[data-object-open="contest"]');
  await click('[data-stage-set="contest:3"]');
  ok('竞赛阶段更新后完成体验', !!await feedback('项目的当前阶段已更新'));
  await click('[data-experience-next]');
  ok('走完后统计全部二十八项完成', await run(`
    !document.querySelector('[data-experience-explore]').hidden &&
    document.querySelector('[data-experience-progress]').textContent.includes('28 / 28')`));
  win.setContentSize(390, 844);
  ok('窄屏体验步骤仍在视口内', !!await waitFor(`innerWidth === 390 &&
    document.querySelector('#experience').getBoundingClientRect().right <= innerWidth`));
  win.setContentSize(1440, 900);
  await click('[data-experience-restart]');
  ok('重新开始清空示例进度', !!await waitFor(`location.hash === '#inbox' &&
    !!document.querySelector('[data-to-item="homework-demo-original"]') &&
    !window.jeeWeave.getState().blocks.some(b => b.id === 'homework-homework-demo-original')`));
  await click('#experience a[href="?"]');
  ok('退出回到个人工作区', !!await waitFor(`!location.search && document.querySelector('#experience').hidden`));
  ok('体验写入未进入个人工作区', (await run(savedRecords)) === workspaceBefore);

  // 刷新不再出现
  await win.reload();
  await waitFor(`document.readyState === 'complete' && !!document.getElementById('guide') && document.getElementById('guide').hidden`, 5000, 100);
  ok('刷新后不再自动弹引导', (await run(`document.getElementById('guide').hidden`)) === true);

  // 设置页可重看
  await run(`document.querySelector('[data-nav="settings"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="settings"][data-active]')`, 2000, 25);
  await run(`document.querySelector('[data-nav="settings-help"]').click(); document.querySelector('[data-show-guide]').click()`);
  await waitFor(`!document.getElementById('guide').hidden`, 1500, 25);
  ok('设置页可重看引导', (await run(`!document.getElementById('guide').hidden`)) === true);
  await run(`document.querySelector('[data-guide-skip]').click()`);
  await waitFor(`document.getElementById('guide').hidden === true`, 1500, 25);
  ok('可跳过引导', (await run(`document.getElementById('guide').hidden`)) === true);

  }

  /* ============================================================
     B. 命令层
     ============================================================ */
  section('B. 命令层');
  if (active('B')) {

  ok('未登录时隐藏资料编辑和开发者功能，付费套餐仍可比较', await run(`(() => {
    const q = selector => document.querySelector(selector);
    if (!q('#account-signout').hidden) q('#account-signout').click();
    q('[name="plan-choice"][value="standard"]').click();
    return q('#internal-dev-settings').hidden && q('#command-dev-toggle').disabled &&
      q('#internal-unlimited').disabled && q('.account-settings-group[data-internal-only]').hidden &&
      q('#local-profile-action').hidden && q('#local-profile-action').disabled &&
      q('#plans-member-action').disabled;
  })()`));
  const guestEmail = 'ordinary@example.invalid';
  const guestPassword = 'local-fixture-password';
  ok('普通用户可以注册登录，且没有开发者权限',
    await submitAccount('signup', guestEmail, guestPassword) && await run(`
      document.querySelector('#internal-dev-settings').hidden &&
      document.querySelector('#account-signin-email').textContent === 'ordinary@example.invalid' &&
      !document.querySelector('#local-profile-action').hidden && !document.querySelector('#local-profile-action').disabled`));
  await run(`document.querySelector('#account-signout').click()`);
  ok('注册账户退出后可以使用原密码重新登录',
    await submitAccount('signin', guestEmail, guestPassword) && await run(`document.querySelector('#internal-dev-settings').hidden`));
  await run(`location.hash = '#plans'`);
  await waitFor(`!!document.querySelector('[data-view="plans"][data-active]')`);
  await run(`document.querySelector('[name="plan-choice"][value="standard"]').click();`);
  ok('标准月卡显示平台返回的购买入口', await waitFor(`
    !document.querySelector('#plans-watcha-purchase').hidden &&
    document.querySelector('#plans-watcha-purchase').href === 'https://pay.watcha.cn/fixture/ent_ui_standard'`));
  await run(`document.querySelector('[name="plan-choice"][value="enhanced"]').click();`);
  ok('增强月卡暂未开放新购', await run(`
    document.querySelector('#plans-watcha-purchase').hidden &&
    !document.querySelector('#plans-watcha-purchase').hasAttribute('href')`));
  await run(`location.hash = '#settings-membership'`);
  await waitFor(`!document.querySelector('[data-settings-page="membership"]').hidden`);
  await run(`document.querySelector('#watcha-refresh').click()`);
  ok('爱猹收沙箱次数和购买入口来自服务端', await waitFor(`
    document.querySelector('#watcha-status').textContent.includes('剩余 3 次') &&
    document.querySelector('#watcha-purchase').href === 'https://pay.watcha.cn/sandbox-fixture'`));
  await run(`document.querySelector('#watcha-open-model').click();
    const noticeInput = document.querySelector('#assistant-input');
    noticeInput.value = '整理实验报告提交和组会材料两条通知';
    noticeInput.form.requestSubmit();`);
  ok('助手在发送前说明沙箱扣减规则', await waitFor(`
    !document.querySelector('#assistant-model-consent').hidden &&
    document.querySelector('#assistant-model-consent-detail').textContent.includes('扣 1 次测试额度')`));
  await run(`document.querySelector('[data-assistant-download]').click()`);
  ok('沙箱付款路径在现有助手中交付可核对草稿并更新次数', await waitFor(`
    document.querySelector('#assistant-text-draft input') &&
    document.querySelector('#watcha-status').textContent.includes('剩余 2 次')`, 6000));
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));`);
  await run(`document.querySelector('#account-signout').click()`);
  await internalLogin();
  ok('开发者账户登录后默认关闭开发者模式', await run(`!document.querySelector('#command-dev-toggle').checked &&
    document.querySelector('#internal-unlimited').disabled`));
  await run(`document.querySelector('[data-nav="today"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="today"][data-active]')`, 1500, 25);

  // 用 / 打开
  await run(`document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', {key:'/', bubbles:true}))`);
  await waitFor(`document.getElementById('palette').classList.contains('is-open')`, 1500, 25);
  const c1 = await run(`({
    open: document.getElementById('palette').classList.contains('is-open'),
    items: document.querySelectorAll('.palette-item').length,
    groups: [...new Set([...document.querySelectorAll('.palette-group')].map(g=>g.textContent.trim()))],
    withId: document.querySelectorAll('.palette-item .cmd-id').length,
    cmdItems: document.querySelectorAll('.palette-item:not([data-group="记录"])').length,
    disabled: document.querySelectorAll('.palette-item.is-disabled').length
  })`);
  ok('按 / 打开命令面板', c1.open);
  ok('命令项 ' + c1.items + ' 条', c1.items >= 20);
  ok('含「打开」组', c1.groups.includes('打开'));
  ok('含「写入」组', c1.groups.includes('写入'));
  ok('斜杠模式只列命令', !c1.groups.includes('记录'));
  ok('每条带命令 id（' + c1.withId + '）', c1.withId === c1.cmdItems);
  note('禁用命令数: ' + c1.disabled);
  await shot('04-palette.png');

  // 按 id 搜索
  await run(`(() => {
    const i = document.getElementById('palette-input');
    i.value = 'view.cal';
    i.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  await waitFor(`document.querySelectorAll('.palette-item').length === 1`, 1500, 25);
  const c2 = await run(`(() => {
    const items = [...document.querySelectorAll('.palette-item')];
    return { count: items.length, ids: items.map(i => i.querySelector('.cmd-id')?.textContent) };
  })()`);
  ok('按命令 id 搜索命中', c2.count === 1 && String(c2.ids[0] || '').replace(/^\//, '') === 'view.calendar');

  // 执行视图命令
  await run(`document.querySelector('.palette-item').click()`);
  await waitFor(`[...document.querySelectorAll('[data-view][data-active]')].map(v=>v.dataset.view).join(',') === 'calendar'`, 2000, 25);
  ok('视图命令跳转到日历', (await run(`[...document.querySelectorAll('[data-view][data-active]')].map(v=>v.dataset.view).join(',')`)) === 'calendar');

  // 写入命令必须带参数，点一下只填模板，不静默写数据
  await run(`document.querySelector('[data-nav="today"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="today"][data-active]')`, 1500, 25);
  await run(`document.getElementById('open-palette').click()`);
  await waitFor(`document.getElementById('palette').classList.contains('is-open')`, 1500, 25);
  const c3 = await run(`(() => {
    const i = document.getElementById('palette-input');
    i.value = 'items.update';
    i.dispatchEvent(new Event('input', {bubbles:true}));
    const item = document.querySelector('.palette-item');
    if (!item) return { missing: true };
    const before = localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')));
    item.click();
    return {
      filled: document.getElementById('palette-input').value,
      wrote: localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))) !== before,
      paletteStillOpen: document.getElementById('palette').classList.contains('is-open')
    };
  })()`);
  ok('写入命令点击后填入参数模板', String(c3.filled || '').indexOf('/items.update --id') === 0);
  ok('只填模板不写数据', c3.wrote === false);
  ok('模板填回后面板保持打开', c3.paletteStillOpen === true);
  await run(`document.getElementById('scrim').click()`);
  await waitFor(`!document.getElementById('palette').classList.contains('is-open')`, 1500, 25);

  // 选对象后命令文案变化（筛选命令已改名为 objects.filter）
  await run(`document.querySelector('[data-obj="contest"]').click()`);
  await waitFor(`document.body.classList.contains('has-scope')`, 1500, 25);
  await run(`document.getElementById('open-palette').click()`);
  await waitFor(`document.getElementById('palette').classList.contains('is-open')`, 1500, 25);
  const c4 = await run(`(() => {
    const items = [...document.querySelectorAll('.palette-item')];
    const sw = items.find(i => String(i.querySelector('.cmd-id')?.textContent || '').slice(1) === 'objects.filter');
    return { text: sw ? sw.querySelector('.nm').textContent : null,
             available: sw ? !sw.classList.contains('is-disabled') : null };
  })()`);
  ok('选中对象后命令变「退出筛选」', c4.text && c4.text.includes('退出筛选'));
  ok('该命令在当前状态下可用', c4.available === true);
  await run(`document.querySelector('#rail-nav [data-nav="settings"]').click();
    document.querySelector('[data-nav="settings-preferences"]').click();
    document.querySelector('#command-dev-toggle').click();
    document.activeElement.blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    const field = document.querySelector('#palette-input');
    field.value = '/items.new'; field.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-command-id="items.new"]').click();`);
  ok('裸新建命令进入事项页并打开完整编辑表单', await run(`location.hash === '#tasks' &&
    document.querySelector('#drawer').classList.contains('is-open') && !!document.querySelector('#edit-remark')`));
  await run(`const title = document.querySelector('#edit-title'); title.value = '命令检查';
    title.dispatchEvent(new Event('input', { bubbles: true }));`);
  ok('开发者模式实时反映编辑值', await run(`document.querySelector('#command-dev-text').textContent.includes('--title "命令检查"')`));
  await run(`document.querySelector('#command-dev-preview [data-command-dev-open]').click()`);
  ok('命令弹窗展示短参数和更新命令', await run(`document.querySelector('#command-dev-dialog').open &&
    document.querySelector('#command-dev-catalog').textContent.includes('--title / -t') &&
    document.querySelector('#command-dev-catalog').textContent.includes('/items.update')`));
  await run(`document.querySelector('#command-dev-dialog').close(); document.querySelector('#drawer [data-close-edit]').click();
    document.querySelector('#command-dev-toggle').click();`);
  ok('带短参数的收件命令可预览，取消后原数据不变', await run(`(() => {
    const parsed = JWCommands.parse('/inbox.new -t "示例原文" -s chat -r "示例备注"');
    const host = jeeWeave.commands;
    const pack = host.prepare(parsed.id, parsed.args);
    host.discard(pack.ticket);
    return pack.preview['原文'] === '示例原文' && pack.preview['备注'] === '示例备注' &&
      !jeeWeave.getState().inbox.some(item => item.text === '示例原文');
  })()`));
  ok('新建与修改目录无重复，旧命令仍可执行', await run(`(() => {
    const host = jeeWeave.commands;
    const ids = host.list().map(entry => entry.id);
    return ['items.update', 'notes.new', 'costs.new', 'inbox.new'].every(id => ids.includes(id)) &&
      ['items.reschedule', 'items.schedule', 'notes.create', 'costs.create'].every(id => !ids.includes(id) && !!host.describe(id));
  })()`));
  ok('同一事项预览可同时修改截止、执行时段、标题、备注和对象', await run(`(() => {
    const task = jeeWeave.getState().blocks.find(item => item.kind === 'deadline');
    const host = jeeWeave.commands;
    const pack = host.prepare('items.update', { id: task.id, title: '验证修改标题', remark: '验证备注',
      due: '2026-12-04', on: '2026-12-03', from: '15:00', until: '16:00', objects: 'contest' });
    host.discard(pack.ticket);
    return pack.preview['标题'] === '验证修改标题' && pack.preview['备注'] === '验证备注' &&
      pack.preview.after.startsWith('2026-12-04') && pack.preview.when.includes('15:00') && !!pack.preview['所属对象'];
  })()`));
  ok('六种新建命令默认预填表单且不保存', await run(`(() => {
    window.runTestSlash = text => {
      document.body.tabIndex = -1; document.body.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      const input = document.querySelector('#palette-input'); input.value = text;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    };
    const before = JSON.stringify(jeeWeave.getState());
    const examples = [
      ['/items.new -t 示例 -u 2026-12-06 -o contest -r 备注', '#edit-title'],
      ['/inbox.new -t 示例 -s email -r 备注 -o contest', '#inbox-text'],
      ['/notes.new -t 示例 -b 正文', '#note-title'],
      ['/costs.new -t 示例 -a 12 -j 2026-12-06', '#cost-title'],
      ['/contacts.new -n 示例 -c 123', '#m-name'],
      ['/belongings.new -n 示例 -u 2026-12-06', '#b-name']
    ];
    return examples.every(([command, selector]) => {
      runTestSlash(command);
      const matches = document.querySelector(selector)?.value === '示例' &&
        (selector !== '#cost-title' || document.querySelector('#cost-date').value === '2026-12-06') &&
        (selector !== '#inbox-text' || document.querySelector('#inbox-object').value === 'contest' &&
          !!document.querySelector('[data-object-single="inbox-object"] [data-obj-chip="contest"].is-on')) &&
        (selector !== '#edit-title' || document.querySelector('#edit-date').value === '2026-12-06' &&
          document.querySelector('#edit-remark').value === '备注' && !!document.querySelector('[data-obj-chip="contest"].is-on'));
      document.querySelector('#drawer [data-close-edit]')?.click();
      return matches;
    }) && JSON.stringify(jeeWeave.getState()) === before;
  })()`));
  ok('-d 校验失败无写入，有效命令直接保存且可撤销', await run(`(() => {
    const before = jeeWeave.getState().standalone.notes.length;
    runTestSlash('/notes.new -d -b 缺标题');
    const rejected = jeeWeave.getState().standalone.notes.length === before;
    runTestSlash('/notes.new -t 直接保存验证 -b 正文 -d');
    const saved = jeeWeave.getState().standalone.notes.some(note => note.title === '直接保存验证' && note.body === '正文');
    const noPreview = !document.querySelector('[data-command-confirm]');
    document.querySelector('[data-undo]').click();
    return rejected && saved && noPreview && jeeWeave.getState().standalone.notes.length === before;
  })()`));
  ok('筛选、完成与恢复支持无值开关，互斥状态会被拒绝', await run(`(() => {
    const host = jeeWeave.commands;
    const blocks = jeeWeave.getState().blocks;
    const id = blocks.find(block => !block.done).id;
    const completedId = blocks.find(block => block.done).id;
    const prepare = text => { const parsed = JWCommands.parse(text); return host.prepare(parsed.id, parsed.args); };
    const finish = prepare('/items.update -i ' + id + ' -f');
    const reopen = prepare('/items.update -i ' + completedId + ' -z');
    host.discard(finish.ticket); host.discard(reopen.ticket);
    let rejected = false;
    try { prepare('/items.update -i ' + id + ' -f -z'); } catch (error) { rejected = error.message.includes('选择一项'); }
    const find = JWCommands.parse('/items.find -t 作业 -h');
    return finish.preview['完成状态'] === true && reopen.preview['完成状态'] === false && rejected && Array.isArray(host.query(find.id, find.args));
  })()`));
  ok('功能和社区命令查到真实记录、确认前不改状态，并可打开社区详情', await run(`(() => {
    const host = jeeWeave.commands;
    const plugins = host.query('plugins.find', {});
    const state = plugins.find(plugin => plugin.id === 'review');
    const ticket = host.prepare('plugins.update', { id: state.id, state: 'disable' });
    host.discard(ticket.ticket);
    const item = host.query('community.find', { kind: 'templates' }).find(entry => entry.price === 0);
    let blocked = false;
    try { host.prepare('community.update', { id: item.id, '-l': true }); } catch (error) { blocked = error.message.includes('先下载'); }
    runTestSlash('/community.open -i ' + item.id);
    const icons = document.querySelector('#community-like').disabled && !document.querySelector('#community-like').textContent.trim() &&
      document.querySelector('#community-acquire use').getAttribute('href') === '#i-download';
    document.querySelector('#community-acquire').click();
    const like = host.prepare('community.update', { id: item.id, '-l': true });
    host.discard(like.ticket);
    const untouched = !jeeWeave.getState().communityLikes?.[item.id] && host.query('plugins.find', { text: state.id })[0].stage === state.stage;
    const disabled = host.confirm(host.prepare('plugins.update', { id: state.id, '-x': true }).ticket);
    const enabled = host.confirm(host.prepare('plugins.update', { id: state.id, '-e': true }).ticket);
    const liked = host.confirm(host.prepare('community.update', { id: item.id, '-l': true }).ticket);
    const unliked = host.confirm(host.prepare('community.update', { id: item.id, '-u': true }).ticket);
    runTestSlash('/community.open -i ' + item.id);
    const opened = location.hash === '#community' && document.querySelector('#drawer-title').textContent === item.title;
    document.querySelector('#drawer-close').click();
    delete window.runTestSlash;
    return blocked && icons && opened && untouched && ticket.preview['新状态'] === '已关闭' && enabled.enabled && !disabled.enabled && liked.liked && !unliked.liked;
  })()`));
  await run(`document.getElementById('scrim').click()`);
  await waitFor(`!document.getElementById('palette').classList.contains('is-open')`, 1500, 25);

  // 清除对象筛选
  await run(`document.querySelector('[data-clear-obj]').click()`);
  await waitFor(`!document.body.classList.contains('has-scope')`, 1500, 25);

  ok('事项用 view.items，旧 view.tasks 可继续跳转', await run(`(() => {
    const invoke = value => {
      document.activeElement.blur();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      const input = document.querySelector('#palette-input');
      input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
      const command = document.querySelector('.palette-item')?.dataset.commandId;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return command === 'view.items' && location.hash === '#tasks';
    };
    return invoke('/view.items') && invoke('/view.tasks');
  })()`));

  ok('模板新建预填表单，直接保存后能按步骤和编号查到', await run(`(() => {
    const before = jeeWeave.getState();
    const commands = jeeWeave.commands;
    const invoke = value => {
      document.activeElement.blur();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      const input = document.querySelector('#palette-input');
      input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    };
    const text = '/templates.new -n 命令验证模板 -s ' + JSON.stringify('查验资料' + String.fromCharCode(10) + '核对结果') + ' -o contest';
    try {
      invoke(text);
      const prefilled = location.hash === '#templates' && document.querySelector('#t-name').value === '命令验证模板' &&
        document.querySelector('#t-steps').value.split(String.fromCharCode(10)).length === 2 && document.querySelector('#template-object').value === 'contest';
      document.querySelector('#drawer [data-close-edit]').click();
      const beforeSave = commands.query('templates.find', { text: '命令验证模板' }).length === 0;
      invoke(text + ' -d');
      const record = commands.query('templates.find', { text: '核对结果' }).find(row => row.title === '命令验证模板');
      return prefilled && beforeSave && record && commands.query('templates.find', { id: record.id }).length === 1;
    } finally {
      const result = jeeWeave.importBackup(JSON.stringify(before));
      if (!result.ok) throw Error(result.reason);
    }
  })()`));

  ok('各记录功能可查找，新增表单命令均有直接保存开关', await run(`(() => {
    const host = jeeWeave.commands;
    const groups = ['items', 'inbox', 'notes', 'costs', 'contacts', 'belongings', 'templates', 'objects', 'courses', 'exam', 'refman', 'files',
      'today', 'calendar', 'review', 'expense', 'focus', 'membership', 'account', 'model', 'data', 'community', 'plugins'];
    const extraNew = ['templates', 'objects', 'courses', 'exam', 'refman', 'files'];
    return groups.every(group => !!host.describe(group + '.find')) && extraNew.every(group =>
      host.describe(group + '.new')?.params.some(param => param.name === 'direct' && param.short === 'd')) &&
      Array.isArray(host.query('courses.find', {})) && Array.isArray(host.query('files.find', {})) &&
      Array.isArray(host.query('calendar.find', { date: '2026-11-12' })) && host.query('objects.find', { id: 'contest' }).length === 1;
  })()`));

  ok('课程、对象、考试、文献和附件索引可写入并分别查询', await run(`(() => {
    const before = jeeWeave.getState();
    const host = jeeWeave.commands;
    const write = (id, args) => host.confirm(host.prepare(id, args).ticket);
    try {
      if (!host.describe('refman.new').available) write('plugins.update', { id: 'refman', enable: true });
      const records = [
        ['objects', write('objects.new', { name: '命令验证对象', stages: '准备' })],
        ['courses', write('courses.new', { name: '命令验证课程', day: 7, start: 10, end: 10, weeks: '1' })],
        ['exam', write('exam.new', { title: '命令验证考试', date: '2026-12-25' })],
        ['refman', write('refman.new', { title: '命令验证文献', source: '示例期刊', year: '2026' })],
        ['files', write('files.new', { name: '命令验证附件.pdf', size: 128, type: 'application/pdf' })]
      ];
      return records.every(([group, record]) => host.query(group + '.find', { id: record.id })[0]?.title.startsWith('命令验证'));
    } finally {
      const result = jeeWeave.importBackup(JSON.stringify(before));
      if (!result.ok) throw Error(result.reason);
    }
  })()`));

  await run(`(() => {
    document.querySelector('#rail-nav [data-nav="settings"]').click();
    document.querySelector('[data-nav="settings-model"]').click();
    const provider = document.querySelector('#model-provider');
    provider.value = 'deepseek'; provider.dispatchEvent(new Event('change'));
    document.querySelector('#model-api-key').value = 'fixture-only-model-key';
    document.querySelector('#model-settings-form').requestSubmit();
    window.modelRequests = 0;
    window.restoreModelFetch = window.fetch;
    window.fetch = (url, options) => {
      if (url !== '/__jeeweave/model') return window.restoreModelFetch(url, options);
      window.modelRequests++;
      const data = JSON.parse(options.body);
      return Promise.resolve(new Response(JSON.stringify({ content: data.provider === 'deepseek' && data.messages[1].content.includes('实验')
        ? JSON.stringify(['整理实验笔记', '复习课件']) : '[]' })));
    };
    document.querySelector('#btn-assistant').click();
    document.querySelector('[data-assistant-mode]').click();
    document.querySelector('#assistant-input').value = '整理实验笔记，并且复习课件';
    document.querySelector('#assistant-form').requestSubmit();
  })()`);
  ok('自带 Key 仅存在会话，请确认后才发送模型请求', await run(`window.modelRequests === 0 &&
    !document.querySelector('#assistant-model-consent').hidden &&
    !JSON.stringify(jeeWeave.getState()).includes('fixture-only-model-key') &&
    document.querySelector('#model-provider').value === 'deepseek'`));
  await run(`document.querySelector('[data-assistant-download]').click()`);
  await waitFor(`document.querySelectorAll('[data-text-row]').length === 2`, 2000, 25);
  ok('远程模型结果成为可编辑草稿', await run(`window.modelRequests === 1 &&
    document.querySelector('#assistant-row-0-title').value === '整理实验笔记'`));
  await run(`(() => {
    window.fetch = window.restoreModelFetch;
    delete window.restoreModelFetch;
    document.querySelector('#model-clear-key').click();
    const provider = document.querySelector('#model-provider');
    provider.value = 'none'; provider.dispatchEvent(new Event('change'));
    document.querySelector('#model-settings-form').requestSubmit();
    if (document.querySelector('#dock').classList.contains('is-open')) document.querySelector('#btn-assistant').click();
    document.querySelector('[data-nav="settings"]').click();
    document.querySelector('[data-nav="settings-data"]').click();
    const sync = document.querySelector('#sync-provider');
    sync.value = 'icloud'; sync.dispatchEvent(new Event('change'));
    document.querySelector('#sync-realtime').checked = true;
    document.querySelector('#sync-settings-form').requestSubmit();
    window.mockCloudBackup = { text: '', version: 0, writes: 0 };
    window.filePickerBefore = window.showSaveFilePicker;
    window.showSaveFilePicker = async () => ({ name: 'mock-backup.json',
      getFile: async () => ({ name: 'mock-backup.json', lastModified: mockCloudBackup.version, size: mockCloudBackup.text.length }),
      createWritable: async () => ({ write: async text => { mockCloudBackup.text = text; }, close: async () => { mockCloudBackup.version++; mockCloudBackup.writes++; }, abort: async () => {} })
    });
    document.querySelector('#cloud-backup-choose').click();
  })()`);
  await waitFor(`window.mockCloudBackup.writes === 1`, 2000, 25);
  await run(`(() => { const host = jeeWeave.commands; host.confirm(host.prepare('notes.new', { title: '云盘备份验证' }).ticket); })()`);
  await waitFor(`window.mockCloudBackup.writes === 2`, 2000, 25);
  ok('云盘自动备份在本地提交后更新，且备份没有 API Key', await run(`mockCloudBackup.text.includes('云盘备份验证') && !mockCloudBackup.text.includes('fixture-only-model-key')`));
  await run(`mockCloudBackup.version++; document.querySelector('#cloud-backup-save').click()`);
  await waitFor(`document.querySelector('#cloud-backup-status').textContent.includes('别处发生变化')`, 2000, 25);
  ok('云盘文件在外部更改时停止写入', await run(`mockCloudBackup.writes === 2 && document.querySelector('#cloud-backup-save').disabled`));
  await run(`document.querySelector('[data-undo]').click();
    const sync = document.querySelector('#sync-provider'); sync.value = 'local'; sync.dispatchEvent(new Event('change'));
    document.querySelector('#sync-settings-form').requestSubmit(); window.showSaveFilePicker = window.filePickerBefore;
    delete window.mockCloudBackup; delete window.filePickerBefore;`);

  await run(`location.hash = '#plans'`);
  await waitFor(`!!document.querySelector('[data-view="plans"][data-active]')`, 1500, 25);
  await run(`document.querySelector('#command-dev-toggle').click()`);
  ok('三个套餐显示拟定月费，标准开通实扣为零并发放首月铢', await run(`(() => {
    const q = selector => document.querySelector(selector);
    const before = jeeWeave.getState().demoMembership?.balance || 0;
    const prices = Array.from(document.querySelectorAll('[data-plan-price]'), node => node.textContent);
    q('[name="plan-choice"][value="standard"]').click();
    q('#plans-member-action').click();
    const order = q('#drawer-body').textContent;
    q('#demo-member-confirm').click();
    const balance = q('[data-demo-balance-amount]').textContent;
    q('#drawer-close').click();
    return prices.join() === '¥0,¥9.90/月,¥19.90/月' && order.includes('拟定月费¥9.90/月') &&
      order.includes('实际扣款¥0') && Number(balance) === before + 150 &&
      (jeeWeave.getState().demoMembership?.balance || 0) === before;
  })()`));
  await run(`document.querySelector('#command-dev-toggle').click(); document.querySelector('#command-dev-toggle').click();
    document.querySelector('#internal-unlimited').click()`);
  ok('新增参赛模板可按内容搜索、兑换并在截止日前倒排应用', await run(`(() => {
    const q = selector => document.querySelector(selector);
    const host = jeeWeave.commands;
    const id = 'tpl-community-competition-demo';
    const templates = host.query('community.find', { kind: 'templates' });
    const match = host.query('community.find', { kind: 'templates', text: '未登录窗口' });
    const before = jeeWeave.getState().demoMembership?.balance || 0;
    const order = host.prepare('community.update', { id, '-g': true });
    host.confirm(order.ticket);
    const plan = jeeWeave.getState().taskTemplates.find(entry => entry.id === id);
    host.query('community.apply', { id });
    const anchor = q('#skill-date').value;
    q('#skill-form').requestSubmit();
    const preview = q('#drawer-body').textContent;
    q('#skill-confirm').click();
    const data = jeeWeave.getState();
    const applied = data.skillApplications.find(row => row.templateId === id);
    const blocks = data.blocks.filter(row => row.skillSource?.applicationId === applied.id);
    q('#drawer-close').click();
    return templates.length === 12 && match.some(entry => entry.id === id) && plan.steps.length === 5 &&
      (data.demoMembership?.balance || 0) === before && order.preview['剩余'] === '无限测试铢' &&
      preview.includes('留交付凭据') &&
      applied.anchor === anchor && applied.targets.includes('calendar') &&
      blocks.length === 5 && blocks.every(row => row.date < anchor);
  })()`));
  ok('退出后关闭模拟功能和无限测试铢', await run(`(() => {
    const q = selector => document.querySelector(selector);
    q('#account-signout').click();
    q('[name="plan-choice"][value="standard"]').click();
    return q('#internal-dev-settings').hidden && !q('#command-dev-toggle').checked &&
      q('#internal-unlimited').disabled && !q('#internal-unlimited').checked &&
      q('#local-profile-action').hidden && q('#local-profile-action').disabled &&
      q('#plans-member-action').disabled && !q('[data-demo-balance-amount]').textContent.includes('无限');
  })()`));

  }

  /* ============================================================
     C. 核心写操作（回归）
     ============================================================ */
  section('C. 核心写操作');
  if (active('C')) {

  // E 段的角标断言沿用 C 段收件操作后的计数；分段运行时由 --with=C 显式补齐。
  const beforeAdd = await run(`document.querySelectorAll('#timeline-body .tl-item').length`);
  await run(`(() => {
    const i = document.getElementById('capture-input');
    i.value = '自测：周五交报告';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
  })()`);
  ok('快捷录入默认进入待安排，没有自填日期时段', await run(`jeeWeave.getState().blocks.some(
    row => row.title === '自测：周五交报告' && row.date === null && row.start === null)`));
  await run(`(() => {
    const host = jeeWeave.commands;
    const item = jeeWeave.getState().blocks.find(row => row.title === '自测：周五交报告');
    const on = JWAppDates.isoOf(new Date());
    host.confirm(host.prepare('items.update', {id: item.id, on, from: '10:00', until: '11:00'}).ticket);
  })()`);
  await wait(700);
  const a1 = await run(`(() => {
    const items = [...document.querySelectorAll('#timeline-body .tl-item')];
    const t = items.find(i => i.textContent.includes('自测：周五交报告'));
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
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
  })()`);
  ok('旧记录未设置提醒时，编辑表单默认不提醒', await run(`document.querySelector('#edit-remind').value === '0'`));
  ok('事项保存失败时保留原记录和编辑草稿', await run(`(() => {
    const write = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = () => { throw Error('模拟事项保存失败'); };
      document.querySelector('[data-save-block]').click();
    } finally { Storage.prototype.setItem = write; }
    return document.getElementById('drawer').classList.contains('is-open') &&
      document.getElementById('edit-title').value === '自测：报告已改名' &&
      document.querySelector('#timeline-body').textContent.includes('自测：周五交报告');
  })()`));
  await run(`(() => {
    document.querySelector('[data-save-block]').click();
  })()`);
  await wait(700);
  const ed2 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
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
  ok('取消后数据未被污染', (await run(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).blocks.some(b=>b.title==='自测：报告已改名')`)) === true);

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
  await run(`(() => {
    const h = jeeWeave.commands;
    h.confirm(h.prepare('items.new', {title:'无归属对照安排', on: JWAppDates.isoOf(new Date()),
      from:'11:00', until:'12:00'}).ticket);
  })()`);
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
  ok('无归属条目降透明度且保留正文', f1.orphanOpacity >= 0.7 && f1.orphanOpacity < 0.85);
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
  await run(`document.querySelector('#inbox-body [data-inbox-item]').click()`);
  await run(`document.querySelector('#drawer [data-to-item]').click()`);
  ok('整理类型占位提示及三个正式选项', await run(`(() => {
    const options = [...document.querySelector('#notice-kind').options];
    return options[0].disabled && options[0].textContent === '请选择整理类型' &&
      options.slice(1).map(option => option.value).join(',') === 'schedule,reminder,homework';
  })()`));
  await run(`(() => {
    const kind = document.querySelector('#notice-kind');
    kind.value = 'homework';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#homework-course').value = 'english';
    document.querySelector('#homework-date').value = '2026-11-13';
    document.querySelector('#homework-form').requestSubmit();
  })()`);
  await wait(800);
  ir1 = await run(`(() => {
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
    return {
      dom: document.querySelectorAll('#inbox-body [data-inbox-item]').length,
      store: raw.inbox.length,
      linked: raw.blocks.some(b => b.sourceNoticeId && raw.inbox.some(item => item.id === b.sourceNoticeId)),
      badge: document.getElementById('nav-inbox-count')?.textContent,
      badgeHidden: document.getElementById('nav-inbox-count')?.hidden
    };
  })()`);
  ok('保存作业后原收件仍在', ir1.dom === ir0.dom);
  ok('存档保留作业来源', ir1.store === ir0.dom && ir1.linked);
  ok('待关联角标减少一条（' + ir1.badge + '）', ir1.badge === String(Number(ir0.badge) - 1));
  ok('角标未隐藏', ir1.badgeHidden === false);

  // 搜索命令只打开收件箱，不能隐式转换第一条。
  await run(`document.getElementById('open-palette').click()`);
  await wait(500);
  const ir2 = await run(`(() => {
    const ids = [...document.querySelectorAll('.palette-item .cmd-id')].map(c => String(c.textContent).slice(1));
    return { hasConvert: ids.includes('inbox.convertFirst'), inboxCount: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).inbox.length };
  })()`);
  ok('不再隐式转换第一条收件', ir2.hasConvert === false && ir2.inboxCount === ir0.dom);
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
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
    return { exists: raw.blocks.some(b => b.title.includes('报告已改名')) };
  })()`);
  ok('删除生效', del1.exists === false);

  }

  /* ============================================================
     D. 五页面
     ============================================================ */
  section('D. 五页面');
  if (active('D')) {

  const calendarFixture = await run(`(() => {
    const now = new Date();
    const date = JWAppDates.isoOf(now);
    const label = value => value.getFullYear()+' 年 '+(value.getMonth()+1)+' 月';
    return {date, day: now.getDate(), month:label(now),
      nextMonth:label(new Date(now.getFullYear(), now.getMonth()+1, 1)),
      heading:(now.getMonth()+1)+' 月 '+now.getDate()+' 日'};
  })()`);
  // D1 课表
  await run(`document.querySelector('[data-nav="courses"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="courses"][data-active]') && document.querySelectorAll('#tt-grid .cg-period').length === 10`, 2500, 25);
  const co1 = await run(`(() => {
    const grid = document.getElementById('tt-grid');
    const days = [...document.querySelectorAll('#course-grid-head > div')].slice(1)
      .map(d => d.textContent.trim().slice(0, 2));
    const blocks = [...grid.querySelectorAll('.cg-course')];
    const mathBlock = blocks.find(b => (b.querySelector('b').textContent || '').includes('高等数学'));
    return {
      days, periods: grid.querySelectorAll('.cg-period').length, blocks: blocks.length,
      label: document.getElementById('course-week')?.textContent,
      displayedWeek: Number(document.querySelector('.course-week-pick').value),
      termWeeks: document.querySelector('.course-week-pick').options.length,
      mathRow: mathBlock ? mathBlock.closest('.cg-cell').style.gridRow : null,
      mathHeight: mathBlock ? Math.round(mathBlock.closest('.cg-cell').getBoundingClientRect().height) : 0
    };
  })()`);
  ok('课表 7 天表头', co1.days.length === 7);
  ok('星期顺序正确', co1.days.join('') === '周一周二周三周四周五周六周日');
  ok('10 个节次行', co1.periods === 10);
  ok('课程块来自数据（' + co1.blocks + '）', co1.blocks === 10);
  ok('周次选择与网格标题一致（' + co1.label + '）', co1.label === '第 ' + co1.displayedWeek + ' 周');
  ok('跨节课程占 2 行（' + co1.mathRow + '）', (co1.mathRow || '').includes('span 2'));
  ok('跨节块高度撑满（' + co1.mathHeight + 'px）', co1.mathHeight > 100);
  await shot('06-courses.png');

  const direction = co1.displayedWeek < co1.termWeeks ? 1 : -1;
  await run(`document.querySelector('[data-week-${direction === 1 ? 'next' : 'prev'}]').click()`);
  ok('课表可以翻到相邻周', !!await waitFor(`Number(document.querySelector('.course-week-pick').value) === ${co1.displayedWeek + direction}`));
  await run(`document.querySelector('[data-week-${direction === 1 ? 'prev' : 'next'}]').click()`);
  await waitFor(`Number(document.querySelector('.course-week-pick').value) === ${co1.displayedWeek}`);

  await run(`document.querySelector('#tt-grid .cg-course').click()`);
  await waitFor(`document.getElementById('drawer').classList.contains('is-open') && document.getElementById('drawer-body').textContent.includes('教师')`, 2000, 25);
  const co2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    hasTeacher: (document.getElementById('drawer-body').textContent || '').includes('教师'),
    hasWeeks: document.querySelectorAll('#course-edit-form #week-grid [data-week][aria-pressed="true"]').length > 0
  })`);
  ok('点课程块打开详情', co2.open && co2.hasTeacher && co2.hasWeeks);
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await waitFor(`!document.getElementById('drawer').classList.contains('is-open')`, 1500, 25);

  // D2 日历。先建立当天的安排，避免依赖演示时钟。
  await run(`jeeWeave.commands.confirm(jeeWeave.commands.prepare('items.new', {
    title:'日历当天自测', on: ${JSON.stringify(calendarFixture.date)}, from:'15:00', until:'16:00'
  }).ticket)`);
  await run(`document.querySelector('[data-nav="calendar"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="calendar"][data-active]') && document.querySelectorAll('#cal-grid .cal-day').length > 0`, 2500, 25);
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
  ok('日历标记浏览器当天', Number(ca1.todayNum) === calendarFixture.day);
  ok('有事件点（' + ca1.events + '）', ca1.events > 0);
  ok('月份标题正确', ca1.month.includes(calendarFixture.month));
  const calendarRowsAligned = `() => {
    const days = [...document.querySelectorAll('#cal-grid .cal-day')];
    if (!days.some(day => day.querySelector('.cal-evs'))) return false;
    for (let row = 0; row < days.length; row += 7) {
      const dates = days.slice(row, row + 7).map(day => day.querySelector('.cal-num').getBoundingClientRect());
      if (dates.some(date => !date.height || Math.abs(date.top - dates[0].top) > 0.5)) return false;
    }
    return true;
  }`;
  ok('1440px 月历每周日期对齐，含跨月补位和有安排的日期', await run(`(${calendarRowsAligned})()`));
  await shot('07-calendar.png');
  win.setSize(390, 900);
  ok('390px 月历每周日期对齐', !!await waitFor(`innerWidth === 390 && (${calendarRowsAligned})()`));
  await shot('07-calendar-narrow.png');
  win.setSize(1440, 900);
  await waitFor('innerWidth === 1440');

  await run(`document.querySelectorAll('[data-view="calendar"] .cal-head .icon-btn')[1].click()`);
  await waitFor(`document.getElementById('cal-month').textContent.includes(${JSON.stringify(calendarFixture.nextMonth)})`, 2000, 25);
  ok('翻到下月', (await run(`document.getElementById('cal-month').textContent`)).includes(calendarFixture.nextMonth));
  await run(`document.querySelectorAll('[data-view="calendar"] .cal-head .icon-btn')[0].click()`);
  await waitFor(`document.getElementById('cal-month').textContent.includes(${JSON.stringify(calendarFixture.month)})`, 2000, 25);

  await run(`document.querySelector('#cal-grid .cal-day.is-today').click()`);
  ok('点日期选中当天并更新摘要', await run(`document.querySelector('#cal-side-title').textContent.includes(${JSON.stringify(calendarFixture.heading)}) &&
    !document.getElementById('drawer').classList.contains('is-open')`));
  await run(`document.querySelector('[data-cal-details]').click()`);
  await waitFor(`document.getElementById('drawer').classList.contains('is-open') && document.getElementById('drawer-title').textContent.includes(${JSON.stringify(calendarFixture.heading)})`, 2000, 25);
  const ca2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    title: document.getElementById('drawer-title').textContent,
    rows: document.querySelectorAll('[data-cal-open]').length
  })`);
  ok('查看详情打开当天', ca2.open && ca2.title.includes(calendarFixture.heading));
  ok('列出当天条目（' + ca2.rows + '）', ca2.rows > 0);
  await shot('08-daypanel.png');
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await waitFor(`!document.getElementById('drawer').classList.contains('is-open')`, 1500, 25);

  // D3 对象页
  await run(`document.querySelector('[data-nav="objects"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="objects"][data-active]') && document.querySelectorAll('[data-object-open]').length === 13`, 2500, 25);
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
  ok('对象卡 13 个', ob1.count === 13);
  ok('首卡为结构设计竞赛', ob1.firstName === '结构设计竞赛');
  ok('有阶段进度条（' + ob1.hasStages + ' 段）', ob1.hasStages === 5);
  note('首卡底部: ' + ob1.foot);
  await shot('09-objects.png');

  await run(`document.querySelector('[data-object-open]').click()`);
  await waitFor(`document.getElementById('drawer').classList.contains('is-open') && document.querySelectorAll('[data-stage-set]').length === 5`, 2000, 25);
  const ob2 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    stages: document.querySelectorAll('[data-stage-set]').length
  })`);
  ok('点对象开详情', ob2.open);
  ok('列出 5 个阶段', ob2.stages === 5);

  await run(`document.querySelectorAll('[data-stage-set]')[3].click()`);
  await waitFor(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).stages.contest === 3 && document.getElementById('drawer').classList.contains('is-open')`, 2000, 25);
  const ob3 = await run(`({
    stage: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).stages.contest,
    drawerReopened: document.getElementById('drawer').classList.contains('is-open')
  })`);
  ok('阶段可切换（→' + ob3.stage + '）', ob3.stage === 3);
  ok('切换后详情重新打开', ob3.drawerReopened === true);
  await run(`document.querySelector('[data-close-edit]')?.click()`);
  await waitFor(`!document.getElementById('drawer').classList.contains('is-open')`, 1500, 25);

  }

  /* ============================================================
     H4. 对象分类与跨页对象筛选
     ============================================================ */
  section('H4. 对象分类与跨页筛选');
  if (active('H4')) {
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
  ok('对象分类计数来自数据', oc0.counts.join(',') === '13,6,4,2,1');
  ok('默认显示全部对象', oc0.cards === 13 && oc0.selected.join() === 'all');

  await run(`document.querySelector('#object-filters [data-obj-kind="课程"]').click()`);
  await waitFor(`document.querySelector('#object-filters [data-obj-kind="课程"][aria-selected="true"]') && document.querySelectorAll('[data-object-open]').length === 6`, 1500, 25);
  const oc1 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return {
      n: cards.length,
      kinds: [...new Set(cards.map(c => c.querySelector('.obj-kind')?.textContent))],
      sel: document.querySelector('#object-filters [data-obj-kind="课程"]').getAttribute('aria-selected')
    };
  })()`);
  ok('点课程分类只留课程', oc1.n === 6 && oc1.kinds.length === 1 && oc1.kinds[0] === '课程' && oc1.sel === 'true');
  await shot('09b-object-category.png');

  await run(`document.querySelector('#object-filters [data-obj-kind="社团"]').click()`);
  await waitFor(`document.querySelectorAll('[data-object-open]').length === 2`, 1500, 25);
  const oc2 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return { n: cards.length, kind: cards[0]?.querySelector('.obj-kind')?.textContent };
  })()`);
  ok('点其他分类立即生效', oc2.n === 2 && oc2.kind === '社团');
  await run(`document.querySelector('#object-filters [data-obj-kind="all"]').click()`);
  await waitFor(`document.querySelectorAll('[data-object-open]').length === 13`, 1500, 25);

  // 对象浮窗筛选：对象页
  await run(`document.querySelector('[data-obj="contest"]').click()`);
  await waitFor(`document.body.classList.contains('has-scope') && document.querySelectorAll('[data-object-open].is-focused').length === 1`, 1500, 25);
  const so0 = await run(`(() => {
    const cards = [...document.querySelectorAll('[data-object-open]')];
    return {
      total: cards.length,
      dim: cards.filter(c => c.classList.contains('is-dimmed')).length,
      focus: cards.filter(c => c.classList.contains('is-focused')).length
    };
  })()`);
  ok('对象页浮窗筛选淡化其他对象', so0.total === 13 && so0.dim === 12 && so0.focus === 1);

  // 事项页：数据驱动条目
  await run(`document.querySelector('[data-nav="tasks"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="tasks"][data-active]') && document.querySelectorAll('[data-view="tasks"] [data-belong]').length > 0`, 2000, 25);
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
  await waitFor(`!!document.querySelector('[data-view="files"][data-active]') && document.querySelectorAll('[data-view="files"] [data-belong]').length === 5`, 2000, 25);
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

  // 附件筛选与详情（视图在 js/app/views/files.js）
  await run(`document.querySelector('[data-file-filter="PDF"]').click()`);
  await waitFor(`document.querySelectorAll('[data-view="files"] [data-file-open]').length === 2 && document.querySelector('[data-file-filter="PDF"]').getAttribute('aria-selected') === 'true'`, 1500, 25);
  const ff1 = await run(`({
    rows: document.querySelectorAll('[data-view="files"] [data-file-open]').length,
    selected: document.querySelector('[data-file-filter="PDF"]').getAttribute('aria-selected')
  })`);
  ok('附件按格式筛选', ff1.rows === 2 && ff1.selected === 'true');
  await run(`document.querySelector('[data-file-filter="all"]').click()`);
  await waitFor(`document.querySelectorAll('[data-view="files"] [data-file-open]').length === 5`, 1500, 25);
  await run(`document.querySelector('[data-view="files"] [data-file-open]').click()`);
  await waitFor(`document.getElementById('drawer').classList.contains('is-open')`, 1500, 25);
  const fd1 = await run(`({
    open: document.getElementById('drawer').classList.contains('is-open'),
    title: document.getElementById('drawer-title').textContent,
    chips: document.querySelectorAll('#edit-objects [data-obj-chip]').length
  })`);
  ok('附件详情可打开', fd1.open && !!fd1.title && fd1.chips > 0);
  await run(`document.querySelector('[data-close-edit]').click()`);
  await waitFor(`!document.getElementById('drawer').classList.contains('is-open')`, 1500, 25);

  // 联系人：静态条目
  await run(`document.querySelector('[data-nav="members"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="members"][data-active]') && document.querySelectorAll('[data-view="members"] [data-belong]').length > 0`, 2000, 25);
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
  await waitFor(`!!document.querySelector('[data-view="notes"][data-active]') && document.querySelectorAll('[data-note-open]').length === 4`, 2000, 25);
  const sn0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="notes"] [data-belong]')];
    return { focus: rows.filter(r => r.classList.contains('is-focused')).length,
             neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length };
  })()`);
  ok('随记页参与筛选', sn0.focus > 0 && sn0.neutral === 0);
  await shot('09d-notes-scope.png');

  await run(`document.querySelector('[data-nav="costs"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="costs"][data-active]') && document.querySelectorAll('[data-cost-open]').length === 6`, 2000, 25);
  const sc0 = await run(`(() => {
    const rows = [...document.querySelectorAll('[data-view="costs"] [data-belong]')];
    return { focus: rows.filter(r => r.classList.contains('is-focused')).length,
             neutral: rows.filter(r => !r.classList.contains('is-focused') && !r.classList.contains('is-dimmed')).length };
  })()`);
  ok('费用页参与筛选', sc0.focus > 0 && sc0.neutral === 0);

  await run(`document.querySelector('[data-nav="calendar"]').click()`);
  await waitFor(`!!document.querySelector('[data-view="calendar"][data-active]') && document.querySelectorAll('#cal-grid .cal-day').length > 0`, 2500, 25);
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
  await waitFor(`!!document.querySelector('[data-view="courses"][data-active]') && document.querySelectorAll('#tt-grid .cg-period').length === 10`, 2500, 25);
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
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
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
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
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

  }

  /* ============================================================
     E. 全视图切换 + 角标
     ============================================================ */
  section('E. 全视图切换');
  if (active('E')) {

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
  ok('收件角标只计未关联消息', bg.inbox === ir1.badge);
  ok('随记角标为 4（' + bg.notes + '）', bg.notes === '4');
  note('角标: ' + JSON.stringify(bg));

  }

  /* ============================================================
     F. 备份 / 恢复 / 导出 / 重置
     ============================================================ */
  section('F. 备份');
  if (active('F')) {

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

  // 导出按钮会真的发起下载：确认它静默落盘且内容是合法备份，而不是弹框等人点。
  const download = await new Promise(resolve => {
    const started = Date.now();
    const tick = () => {
      const done = downloads.find(item => item.state === 'completed');
      if (done) return resolve(done);
      if (Date.now() - started > 5000) return resolve(downloads[0] || null);
      setTimeout(tick, 100);
    };
    tick();
  });
  const downloadOk = await (async () => {
    if (!download || download.state !== 'completed') return { ok: false, why: '没有完成的下载' };
    try {
      const payload = JSON.parse(fs.readFileSync(download.path, 'utf8'));
      return { ok: payload.app === 'jeeweave' && !!payload.data, why: download.filename };
    } catch (error) {
      return { ok: false, why: String(error.message).split('\n')[0] };
    }
  })();
  ok('导出备份静默落盘且内容可解析（' + downloadOk.why + '）', downloadOk.ok);

  // 恢复：只保留 3 块
  const chooseBackup = `(() => {
    const data = jeeWeave.getState();
    const date = JWAppDates.isoOf(new Date());
    data.blocks = [9, 12, 15].map(hour => ({id:'restore-'+hour, title:'恢复安排 '+hour,
      kind:'life', date, day: JWAppDates.weekdayOfISO(date), start:hour*60, end:hour*60+30, done:false }));
    data.standalone.notes = [];
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify({ app: 'jeeweave', version: 1, data })], '恢复测试.json'));
    const input = document.querySelector('#backup-input');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`;
  await run(`document.querySelector('.rail [data-nav="settings"]').click()`);
  await run(`document.querySelector('[data-nav="settings-data"]').click()`);
  const previewBackup = async () => {
    await run(chooseBackup);
    return waitFor(`document.querySelector('#drawer.is-open [data-backup-confirm]') &&
      document.querySelector('#drawer-body').textContent.includes('3 条安排')`);
  };
  ok('选文件后先展示预览，备份未写入', !!await previewBackup() &&
    (await run(`jeeWeave.getState().blocks.length`)) === bk1.blocks);
  await run(`document.querySelector('#drawer .drawer-foot [data-close-edit]').click()`);
  ok('取消恢复时原资料保留', (await run(`jeeWeave.getState().blocks.length`)) === bk1.blocks);
  await previewBackup();
  ok('恢复写入失败时原资料保留，可重试', await run(`(() => {
    const write = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = () => { throw Error('测试写入失败'); };
      document.querySelector('[data-backup-confirm]').click();
    } finally { Storage.prototype.setItem = write; }
    return !document.querySelector('[data-backup-error]').hidden && jeeWeave.getState().blocks.length === ${bk1.blocks};
  })()`));
  await run(`document.querySelector('[data-backup-confirm]').click()`);
  const bk2 = await run(`({
    drawerClosed: !document.querySelector('#drawer').classList.contains('is-open'),
    domItems: [...document.querySelectorAll('#timeline-body .tl-item')].filter(row => row.textContent.includes('恢复安排')).length,
    storeBlocks: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).blocks.length,
    notePanels: document.querySelectorAll('[data-note-open]').length
  })`);
  ok('确认恢复成功后关闭预览', bk2.drawerClosed);
  ok('恢复后 3 块', bk2.storeBlocks === 3);
  ok('恢复后界面同步（' + bk2.domItems + ' 条）', bk2.domItems === 3);
  ok('恢复后随记清空', bk2.notePanels === 0);

  // 非法备份
  const bk3 = await run(`(() => {
    const before = localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')));
    const r1 = window.jeeWeave.importBackup('{"foo":"bar"}');
    const r2 = window.jeeWeave.importBackup('不是 JSON');
    const r3 = window.jeeWeave.importBackup('{"data":{"blocks":"not-array"}}');
    const r4 = window.jeeWeave.importBackup('{"blocks":[{}],"inbox":[],"standalone":{}}');
    const r5 = window.jeeWeave.importBackup(JSON.stringify({ version: 2, data: jeeWeave.getState() }));
    return {
      r1ok: r1.ok, r1reason: r1.reason,
      r2ok: r2.ok, r3ok: r3.ok, r4ok: r4.ok, r5ok: r5.ok,
      unchanged: before === localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))
    };
  })()`);
  ok('缺字段的备份被拒', bk3.r1ok === false);
  ok('非 JSON 被拒', bk3.r2ok === false);
  ok('blocks 类型错误被拒', bk3.r3ok === false);
  ok('缺少安排身份和未来版本的备份均被拒，原资料保持原样',
     bk3.r4ok === false && bk3.r5ok === false && bk3.unchanged === true);
  note('拒绝原因示例: ' + bk3.r1reason);

  const handover = await run(`(() => {
    const app = window.jeeWeave;
    const ready = app.getState().blocks[0];
    const toggle = done => app.commands.prepare('items.done', { id: ready.id, done });
    app.commands.confirm(toggle(!ready.done).ticket);
    const staleTicket = toggle(Boolean(ready.done)).ticket;
    const before = app.getState();
    const broken = structuredClone(before);
    broken.standalone.files = [null];
    const invalid = app.importBackup(JSON.stringify(broken));
    const next = structuredClone(before);
    next.objects.auditObject = { name: '恢复对象', kind: '项目', color: '#185faa', stages: [] };
    const today = JWAppDates.isoOf(new Date());
    next.blocks.push({ id: 'audit-dual', date: today, day: JWAppDates.weekdayOfISO(today), kind: 'life',
      title: '双对象日历检查', objectId: 'contest', objectIds: ['contest', 'auditObject'],
      start: 30, end: 60, done: false });
    next.standalone = { costs: [] };
    next.localProfile = { signedIn: true, name: '旧备份账户', color: 'blue' };
    next.taskTemplates = [{ id: 'audit-template', name: '恢复模板', objectId: 'auditObject', steps: ['检查'] }];
    const legacyProfile = app.importBackup(JSON.stringify(next)).ok &&
      app.getState().localProfile.name === before.localProfile.name;
    next.localProfile = { signedIn: true, registered: true, name: '恢复账户', color: 'blue' };
    const imported = app.importBackup(JSON.stringify(next));
    let staleResult = false;
    try { app.commands.confirm(staleTicket); } catch { staleResult = true; }
    const backupState = localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')));
    let resetResult;
    const persisted = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = () => { throw Error('模拟本机写入失败'); };
      resetResult = app.resetWorkspace();
    } finally { Storage.prototype.setItem = persisted; }
    return {
      invalid: !invalid.ok,
      rendered: legacyProfile && imported.ok && !!document.querySelector('.obj-item[data-obj="auditObject"]') &&
        document.querySelector('#local-profile-name').textContent === '恢复账户' &&
        document.querySelector('[data-template-card="audit-template"] .theme-object-name').textContent === '恢复对象' &&
        document.querySelector('#members-sub').textContent.includes('0 位'),
      staleResult: staleResult && document.querySelector('#undo-hint').hidden,
      rollback: resetResult === false && app.getState().objects.auditObject.name === '恢复对象' &&
        localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))) === backupState
    };
  })()`);
  ok('拒绝含空记录的备份', handover.invalid);
  ok('导入后立即刷新对象、账户、模板与旧备份缺省列表', handover.rendered);
  ok('恢复后旧命令票据与撤销失效', handover.staleResult);
  ok('清空写入失败时保留内存与存档', handover.rollback);

  const secondaryScope = await run(`(() => {
    document.querySelector('.rail-item[data-nav="calendar"]').click();
    document.querySelector('[data-cal-view="month"]').click();
    document.querySelector('.obj-item[data-obj="auditObject"]').click();
    const cell = document.querySelector('#cal-grid .cal-day.is-today');
    const month = !!cell.querySelector('[data-belong="contest auditObject"].is-focused');
    cell.click();
    document.querySelector('[data-cal-details]').click();
    const detail = !!document.querySelector('#drawer [data-cal-open="audit-dual"].is-focused');
    document.querySelector('#drawer [data-close-edit]').click();
    document.querySelector('[data-cal-view="day"]').click();
    const day = !!document.querySelector('#cal-dayview [data-cal-open="audit-dual"].is-focused');
    document.querySelector('[data-cal-view="week"]').click();
    const week = !!document.querySelector('#cal-weekview [data-cal-open="audit-dual"].is-focused');
    return { month, detail, day, week };
  })()`);
  ok('月、周、日与日期详情均按第二归属筛选', Object.values(secondaryScope).every(Boolean));

  // 重置
  const bk4 = await run(`(() => {
    window.jeeWeave.resetWorkspace();
    const raw = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:'))));
    return { blocks: raw.blocks.map(b => b.id), inbox: raw.inbox.length, notes: raw.standalone.notes.length, costs: raw.standalone.costs.length };
  })()`);
  ok('重置后的个人工作区没有示例事项', bk4.blocks.length === 0);
  ok('重置后收件清空', bk4.inbox === 0);
  ok('重置后随记清空', bk4.notes === 0);
  ok('重置后账目清空', bk4.costs === 0);
  ok('重置后清除失效对象的筛选', await run(`!document.querySelector('.obj-item[data-obj="auditObject"]') &&
    !document.body.classList.contains('has-scope') && !document.querySelector('.scope-bar')`));

  }

  /* ============================================================
     G. 响应式 / 手机
     ============================================================ */
  section('G. 响应式');
  if (active('G')) {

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
  ok('抽屉 14 个选项（' + r3.cards + '）', r3.cards === 14);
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

  }

  /* ============================================================
     H. 主题 + 持久化
     ============================================================ */
  section('H. 主题与持久化');
  if (active('H')) {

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
  const p1 = await run(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).blocks.length`);
  await win.reload();
  await wait(2400);
  const p2 = await run(`(() => {
    document.querySelector('.rail [data-nav="tasks"]').click();
    document.querySelector('[data-task-filter="pending"]').click();
    const list = document.querySelector('#tasks-list');
    return {
      blocks: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).blocks.length,
      dom: list.children.length,
      hasItem: list.textContent.includes('持久化验证条目')
    };
  })()`);
  ok('刷新后数据量一致（' + p2.blocks + '）', p2.blocks === p1);
  ok('刷新后条目可见', p2.hasItem);
  ok('刷新后 DOM 同步（' + p2.dom + '）', p2.dom > 0);

  // 二次刷新不累加
  await win.reload();
  await wait(2200);
  const p3 = await run(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('jeeweave.concept.workspace.v1:')))).blocks.length`);
  ok('二次刷新不重复累加', p3 === p2.blocks);

  }

  /* ============================================================
     H2. 安装态 / 复盘切换 / 课表默认 / 导出收敛
     ============================================================ */
  section('H2. 插件态与默认视图');
  if (active('H2')) {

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
  ok('未下载时入口指向社区', i1.gate && i1.live && i1.title.includes('尚未下载') && i1.action === '去社区获取');

  await run(`document.querySelector('#gate-focus [data-gate-action]').click()`);
  ok('未获取的插件打开对应社区详情', await run(`location.hash === '#community' &&
    document.querySelector('#drawer-title').textContent === '番茄钟' && !!document.querySelector('#community-acquire svg')`));
  await run(`document.querySelector('#community-acquire').click(); document.querySelector('#community-acquire').click(); true`);
  ok('社区获取后管理卡立即显示待开启', await run(`location.hash === '#plugins' &&
    document.querySelector('[data-feat-card="focus"] [data-feature-status]').textContent === '待开启'`));
  await run(`document.querySelector('#feature-catalog [data-nav="focus"]').click()`);
  await wait(500);
  const i2 = await run(`({
    gate: !document.getElementById('gate-focus').hidden,
    title: document.querySelector('#gate-focus [data-gate-title]')?.textContent,
    action: document.querySelector('#gate-focus [data-gate-action]')?.textContent,
    badge: document.querySelector('[data-state-badge="focus"]')?.textContent,
    stage: jeeWeave.getState().installs?.focus
  })`);
  ok('下载后停在未打开', i2.gate && i2.title.includes('已下载') && i2.action === '打开');
  ok('下载后角标变未打开', i2.badge === '未打开' && i2.stage === 'downloaded');

  await run(`document.querySelector('#gate-focus [data-gate-action]').click()`);
  await wait(500);
  const i3 = await run(`({
    gate: document.getElementById('gate-focus').hidden,
    live: !document.getElementById('live-focus').hidden,
    badgeHidden: document.querySelector('[data-state-badge="focus"]')?.hidden,
    stage: jeeWeave.getState().installs?.focus
  })`);
  ok('打开后进入番茄钟', i3.gate && i3.live);
  ok('打开后角标收起', i3.badgeHidden === true && i3.stage === 'opened');
  ok('打开后功能栏出现', (await run(`document.querySelector('#rail-nav [data-nav="focus"]').hidden`)) === false);
  ok('管理只显示可管理的项目，移除后通过社区重新获取', await run(`(() => {
    const q = (selector) => document.querySelector(selector);
    const map = [...document.querySelectorAll('#feature-catalog .feat-card')].map(card => card.dataset.nav || card.dataset.tool);
    const managed = [...document.querySelectorAll('#feature-groups .feat-card:not([hidden])')].map(card => card.dataset.featCard);
    if (!managed.includes('focus') || !managed.every(id => map.includes(id)) || !map.includes('exam') || !map.includes('community') ||
        q('#market-list') || q('#feature-map-count').textContent !== map.length + ' 项功能' ||
        !q('#feature-catalog [data-nav="focus"] .feat-state').hidden) return false;
    q('.rail-item[data-nav="plugins"]').click();
    q('[data-feature-toggle="focus"]').click();
    if (q('#feature-catalog [data-nav="focus"] .feat-state').textContent !== '已关闭') return false;
    q('[data-feature-delete="focus"]').click();
    if (!q('[data-feat-card="focus"]').hidden) return false;
    jeeWeave.commands.query('community.open', { id: 'focus' });
    q('#community-acquire').click();
    q('#community-acquire').click();
    q('[data-feature-toggle="focus"]').click();
    return q('#feature-catalog [data-nav="focus"] .feat-state').hidden &&
      !q('.rail-item[data-nav="focus"]').hidden;
  })()`));
  win.setContentSize(390, 844);
  await waitFor('innerWidth === 390');
  ok('窄屏功能管理与功能全貌适合视口，插件获取入口仍可见', await run(`(() => {
    const q = selector => document.querySelector(selector);
    const fits = selector => q(selector).scrollWidth <= q(selector).clientWidth + 1;
    const managerFits = fits('[data-view="plugins"]') && fits('#feature-groups') &&
      q('[data-view="plugins"] [data-nav="community"]').getBoundingClientRect().right <= innerWidth;
    q('.rail-item[data-nav="map"]').click();
    return managerFits && fits('[data-view="map"]') && fits('#feature-catalog');
  })()`));
  win.setContentSize(1440, 900);
  await waitFor('innerWidth === 1440');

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

  }

  /* ============================================================
     H3. 管理组还原 / 品牌标识 / 事项筛选按钮
     ============================================================ */
  section('H3. 管理组与品牌');
  if (active('H3')) {
  const mg = await run(`({
    account: !!document.querySelector('#rail-nav [data-nav="account"]'),
    flows: !!document.querySelector('#rail-nav [data-nav="flows"]'),
    brand: document.querySelector('.brand-mark')?.getAttribute('src') || '',
    tasksFilter: [...document.querySelectorAll('[data-view="tasks"] .pagehead-actions button')].some(b => b.textContent.includes('筛选')),
    chips: document.querySelectorAll('#task-filters [data-task-filter]').length,
    flowCards: document.querySelectorAll('[data-view="map"] .flow-card').length,
    mergeNote: (document.querySelector('[data-view="map"] .merge-note')?.textContent || '').includes('切换方式'),
    settingsAccount: !!document.querySelector('[data-settings-page="account"] #local-account-settings') &&
      document.querySelector('[data-settings-page="home"] [data-nav="settings-account"]')?.dataset.nav ===
        document.querySelector('#account-button')?.dataset.nav
  })`);
  ok('账号与切换方式不再单独占导航', mg.account === false && mg.flows === false);
  ok('切换方式并入功能全貌并带说明', mg.flowCards === 6 && mg.mergeNote);
  ok('本地账户并入设置', mg.settingsAccount);
  ok('品牌标识使用桌面端图标', mg.brand === 'assets/app-icon.svg');
  ok('事项页直接提供五个筛选标签', mg.tasksFilter === false && mg.chips === 5);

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

  }

  /* ============================================================
     J. 对象名转义
     ============================================================ */
  section('J. 对象名转义');
  if (active('J')) {

  win.setSize(390, 844);
  await waitFor(`!!document.getElementById('objs-capsule')`, 1500, 25);
  const xssInjected = await run(`(() => {
    const payload = 'XSS<img src=x onerror="window.__xss=1">';
    // 这里只需要一份工作区快照做 XSS 注入，用 getState() 即可；
    // exportJSON() 会真的发起一次浏览器下载，属于无谓副作用。
    const data = window.jeeWeave.getState();
    data.objects['obj-xss'] = { name: payload, kind: '项目', color: '#2e796a', stages: [] };
    data.stages['obj-xss'] = 0;
    const result = window.jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data }));
    return { ok: !!result.ok };
  })()`);
  ok('带标签的对象名可导入', xssInjected.ok === true);
  await run(`document.getElementById('objs-capsule').click()`);
  await waitFor(`document.getElementById('obj-sheet').classList.contains('is-open')`, 2000, 25);
  const xssRendered = await run(`(() => {
    const grid = document.getElementById('obj-sheet-grid');
    const names = [...grid.querySelectorAll('.oc-name')].map(function (node) { return node.textContent; });
    return {
      open: document.getElementById('obj-sheet').classList.contains('is-open'),
      literal: names.some(function (text) { return text.indexOf('<img') >= 0; }),
      images: grid.querySelectorAll('img').length,
      executed: !!window.__xss
    };
  })()`);
  ok('对象抽屉显示原始文本', xssRendered.open && xssRendered.literal && xssRendered.images === 0);
  ok('对象名未执行脚本', xssRendered.executed === false);
  await run(`document.getElementById('obj-sheet-close').click()`);
  win.setSize(1440, 900);
  await waitFor(`document.documentElement.clientWidth > 1000`, 2000, 50);

  }

  /* ============================================================
     K. 11 月 29 日参赛反馈
     ============================================================ */
  section('K. 11 月 29 日参赛反馈');
  if (active('K')) {
    ok('旧课表可直接选作业归属，保存失败整体回滚，重试复用一个对象', await run(`(() => {
      const $ = s => document.querySelector(s);
      const data = JWSeed.emptyState();
      for (const n of [1, 2]) data.courses.push({ id: 'feedback-old-' + n, name: '旧存档课程', day: n, start: 1, end: 1, color: 'course' });
      data.inbox.unshift({ id: 'feedback-notice', text: '交一份反馈练习', type: 'task', source: 'chat' });
      if (!jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data })).ok) return false;
      $('.rail [data-nav="inbox"]').click();
      $('[data-inbox-item="feedback-notice"]').click();
      $('[data-to-item]').click();
      const kind = $('#notice-kind'), placeholderColor = getComputedStyle(kind).color;
      kind.value = 'homework';
      kind.dispatchEvent(new Event('change', { bubbles: true }));
      const options = [...$('#homework-course').options].filter(option => option.text === '旧存档课程');
      if (options.length !== 1 || getComputedStyle(kind).color === placeholderColor) return false;
      $('[data-obj-chip="' + options[0].value + '"]').click();
      $('#homework-date').value = '2026-11-12';
      const original = Storage.prototype.setItem;
      try {
        Storage.prototype.setItem = () => { throw Error('模拟存储失败'); };
        $('#homework-form').requestSubmit();
      } finally { Storage.prototype.setItem = original; }
      const failed = jeeWeave.getState();
      if ($('#homework-error').hidden || failed.objects[options[0].value]?.kind !== '课程' ||
          failed.blocks.some(block => block.sourceNoticeId === 'feedback-notice')) return false;
      $('#homework-form').requestSubmit();
      const saved = jeeWeave.getState();
      const homework = saved.blocks.find(block => block.sourceNoticeId === 'feedback-notice');
      $('[data-close-edit]').click();
      return saved.objects[homework?.objectId]?.kind === '课程' &&
        saved.courses.filter(course => course.name === '旧存档课程').every(course => course.objectId === homework.objectId);
    })()`));
    ok('待安排课程带入原字段，确认后入课表和对象，取消或缺信息时保留', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="courses"]').click();
      $('[data-place-course="up-1"]').click();
      if ($('#cname').value !== '军训' || !$('[data-week="16"].is-on')) return false;
      $('[data-close-edit]').click();
      $('[data-place-course="up-1"]').click();
      $('[data-course-save]').click();
      if ($('#course-error').hidden || !$('[data-place-course="up-1"]')) return false;
      $('#cday').value = '0';
      $('#cstart').value = $('#cend').value = '10';
      $('[data-course-save]').click();
      if ($('[data-course-save][data-course-confirmation]')) $('[data-course-save]').click();
      const saved = jeeWeave.getState();
      const course = saved.courses.find(item => item.name === '军训');
      return saved.objects[course?.objectId]?.name === '军训' && !saved.unplacedCourses.some(item => item.id === 'up-1');
    })()`));
    const taskResult = await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="tasks"]').click();
      if ($('#task-filters [data-task-filter="focus"]') ||
          $('#task-filters [data-task-filter="all"]').getAttribute('aria-selected') !== 'true') return '默认筛选';
      const tasks = jeeWeave.getState().blocks.filter(block => block.kind !== 'course');
      if (document.querySelectorAll('#tasks-list [data-task-open]').length !== tasks.length) return '全部事项数量';
      $('[data-task-filter="today"]').click();
      const toggle = $('#tasks-list [data-task-toggle]');
      const id = toggle.dataset.taskToggle;
      toggle.click();
      if ($('#tasks-list [data-task-open="' + id + '"]')) return '今日完成后仍在列表';
      $('[data-task-filter="done"]').click();
      if (!$('#tasks-list [data-task-open="' + id + '"]')) return '已完成筛选没有记录';
      $('.rail [data-nav="calendar"]').click();
      $('[data-cal-view="month"]').click();
      $('[data-cal-today]').click();
      $('[data-cal-day="2026-11-13"]').click();
      if ($('#drawer').classList.contains('is-open') || !$('#cal-side-title').textContent.includes('13 日')) return '日期选择';
      $('[data-cal-details]').click();
      if (!$('#drawer').classList.contains('is-open')) return '查看日期详情';
      $('[data-close-edit]').click();
      $('[data-cal-step="1"]').click();
      $('[data-cal-today]').click();
      return $('[data-cal-day="2026-11-12"].is-selected') !== null;
    })()`);
    ok('事项默认全部，保留单独筛选及日历显式详情和今天按钮', taskResult === true, taskResult === true ? '' : taskResult);
    win.setSize(390, 844);
    await waitFor(`innerWidth <= 400`);
    ok('窄屏考试日期与对象分行，可保存空范围及 25 分钟上限，随记只纵向调整', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="exam"]').click();
      $('[data-exam-new]').click();
      if ($('#exam-date').getBoundingClientRect().bottom > $('#exam-object-field').getBoundingClientRect().top) return false;
      $('#exam-title').value = '反馈考试';
      $('[data-exam-cap="45"]').click();
      if ($('#exam-cap').value !== '45') return false;
      $('#exam-cap').value = '25';
      $('#exam-form').requestSubmit();
      const exam = jeeWeave.getState().exams.find(item => item.title === '反馈考试');
      if (exam?.dailyCapMin !== 25 || exam.scope.length) return false;
      $('.rail [data-nav="notes"]').click();
      $('[data-note-open]').click();
      const area = $('#note-body');
      const bounds = area.getBoundingClientRect();
      const drawer = $('#drawer').getBoundingClientRect();
      $('[data-close-edit]').click();
      return getComputedStyle(area).resize === 'vertical' && bounds.width <= drawer.width;
    })()`));
    win.setSize(1440, 900);
    await waitFor(`innerWidth > 1000`);
    const costResult = await run(`(() => {
      const $ = s => document.querySelector(s);
      function set(selector, value, event) {
        const field = $(selector);
        field.value = value;
        field.dispatchEvent(new Event(event, { bubbles: true }));
      }
      $('.rail [data-nav="costs"]').click();
      $('#scope-bar [data-clear-obj]')?.click();
      set('#cost-sort', 'amount-desc', 'change');
      const row = $('[data-view="costs"] [data-cost-open]');
      const expense = $('[data-cost-open="c1"]');
      if (row.dataset.costOpen !== 'c5' || !row.querySelector('.cost-amount.is-income')) return '金额排序或收入样式';
      if (getComputedStyle(row.querySelector('.cost-amount')).color === getComputedStyle(row.querySelector('.row-title')).color) return '收入未标绿';
      if (getComputedStyle(expense.querySelector('.cost-amount')).color !== getComputedStyle(expense.querySelector('.row-title')).color) {
        return '支出金额颜色 ' + getComputedStyle(expense.querySelector('.cost-amount')).color;
      }
      set('#cost-sort', 'oldest', 'change');
      return $('[data-view="costs"] [data-cost-open]').dataset.costOpen === 'c5' || '日期排序';
    })()`);
    ok('费用收入绿色、支出维持正文颜色，并可按金额与日期排序', costResult === true, costResult === true ? '' : costResult);
    const searchResult = await run(`(() => {
      const $ = s => document.querySelector(s);
      if ($('#files-search') || $('#members-search') || $('[data-homework-demo]')) return false;
      const input = $('#palette-input');
      const find = (query, id) => {
        $('#open-palette').click();
        input.value = query;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return $('#palette-list [data-command-id="' + id + '"]');
      };
      const member = jeeWeave.getState().standalone.members.find(item => item.contact);
      const task = jeeWeave.getState().blocks.find(item => JWAppDates.blockDate(item) !== JWAppDates.DEMO_ISO);
      for (const [query, id, title] of [
        ['对比表.xlsx', 'files.open:fd1', '节点板对比表.xlsx'],
        [member.contact, 'members.open:' + member.id, member.name],
        ['摄影社器材柜', 'belongings.open:bel-demo-tripod', '三脚架'],
        [task.title, 'tasks.open:' + task.id, null],
        ['兼职收入', 'costs.open:c5', null],
        ['旧存档课程', 'courses.open:feedback-old-1', null],
      ]) {
        const result = find(query, id);
        if (!result) return '未搜索到 ' + id;
        result.click();
        if (!$('#drawer').classList.contains('is-open') || (title && $('#drawer-title').textContent !== title)) return '未打开 ' + id;
        $('#drawer-close').click();
      }
      const exam = find('四级模拟', 'exam.open:ex-english');
      if (!exam) return false;
      exam.click();
      return !!$('[data-view="exam"][data-active]') && !!find('办事：材料', 'templates.open:tpl-errand') &&
        !find('/文件', 'files.open:fd1');
    })()`);
    ok('全局搜索能跨页匹配文件名、联系方式、物品地点、非当天事项及其他记录并打开详情',
      searchResult === true, searchResult === true ? '' : searchResult);
    ok('对象删除有确认，写入失败无变化，成功后记录与其他关联保留，撤销恢复原关联', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="objects"]').click();
      $('[data-obj-kind="all"]').click();
      $('[data-object-open="contest"]').click();
      $('[data-object-delete]').click();
      $('[data-object-delete-cancel]').click();
      if (!jeeWeave.getState().objects.contest) return false;
      $('[data-object-delete]').click();
      const store = Storage.prototype.setItem;
      try {
        Storage.prototype.setItem = () => { throw Error('模拟写盘失败'); };
        $('[data-object-delete-confirm]').click();
      } finally { Storage.prototype.setItem = store; }
      if ($('#drawer-body [role="alert"]').hidden || !jeeWeave.getState().objects.contest) return false;
      $('[data-object-delete-confirm]').click();
      const after = jeeWeave.getState();
      if (after.objects.contest || $('[data-object-open="contest"]') || 'contest' in after.stages ||
          after.standalone.members.find(row => row.id === 'mb1').objectIds.join() !== 'mechanics' ||
          !after.standalone.files.some(row => row.id === 'fd1' && !row.objectIds.includes('contest'))) return false;
      $('#undo-hint [data-undo]').click();
      const restored = jeeWeave.getState();
      return !!restored.objects.contest && restored.stages.contest === 2 &&
        restored.standalone.members.find(row => row.id === 'mb1').objectIds.includes('contest');
    })()`));
    ok('删除正在聚焦的课程对象后课程保留，备份恢复及重新载入均不补回该对象', await run(`(() => {
      const $ = s => document.querySelector(s);
      const courseIds = jeeWeave.getState().courses.map(course => course.id);
      $('[data-obj="mechanics"]').click();
      $('[data-object-open="mechanics"]').click();
      $('[data-object-delete]').click();
      $('[data-object-delete-confirm]').click();
      const data = jeeWeave.getState();
      return !document.body.dataset.scope && !data.objects.mechanics &&
        JSON.stringify(data.courses.map(course => course.id)) === JSON.stringify(courseIds) &&
        !data.courses.some(course => course.objectId === 'mechanics') &&
        jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data })).ok &&
        !jeeWeave.getState().objects.mechanics;
    })()`));
    await win.loadURL(URL);
    ok('重新载入后仍保留对象删除状态', !!await waitFor(`window.jeeWeave && !jeeWeave.getState().objects.mechanics &&
      !document.querySelector('[data-obj="mechanics"]')`));

    const stageResult = await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="objects"]').click();
      const card = $('[data-object-open="contest"]');
      card.click();
      const current = $('.object-detail .stage-row[aria-current="step"]');
      const statuses = [...document.querySelectorAll('.object-detail .stage-row .when')].map(node => node.textContent);
      if (statuses.join() !== '已完成,已完成,当前,待开始,待开始' || current?.tagName !== 'BUTTON') return statuses.join() || '没有阶段状态';
      const stages = jeeWeave.getState().objects.contest.stages;
      const reordered = [stages[2], ...stages.filter((stage, index) => index !== 2)];
      $('[data-edit-stages]').click();
      $('#obj-stages').value = reordered.join(String.fromCharCode(10));
      $('#object-stages-form').requestSubmit();
      if (jeeWeave.getState().stages.contest !== 0) return $('#object-stages-form [role="alert"]')?.textContent || '当前阶段索引';
      if ($('.stage-row[aria-current="step"] .nm')?.textContent !== stages[2]) return '当前阶段名称';
      return $('[data-object-open="contest"] .obj-stage-summary').textContent.includes('1 / 5') || '卡片阶段进度';
    })()`);
    ok('对象阶段按顺序显示状态，编辑后按名称保留当前阶段', stageResult === true, stageResult === true ? '' : stageResult);
    ok('桌面切换功能时关闭详情，打开助手后切换保留面板和文字', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="today"]').click();
      if ($('#drawer').classList.contains('is-open')) return false;
      $('#btn-assistant').click();
      $('#assistant-input').value = '保留的测试输入';
      $('.rail [data-nav="inbox"]').click();
      if (!$('#dock').classList.contains('is-open') || $('#assistant-input').value !== '保留的测试输入') return false;
      $('#dock-close').click();
      $('[data-inbox-item]').click();
      $('.rail [data-nav="inbox"]').click();
      if (!$('#drawer').classList.contains('is-open')) return false;
      location.hash = '#objects';
      return true;
    })()`) && !!await waitFor(`!!document.querySelector('[data-view="objects"][data-active]') &&
      !document.querySelector('#drawer').classList.contains('is-open')`));
    await run(`document.querySelector('.rail [data-nav="today"]').click();
      document.querySelector('#today-todos [data-task-toggle]').click(); true`);
    for (const width of [1440, 390]) {
      win.setContentSize(width, 844);
      await waitFor(`innerWidth === ${width}`);
      ok('今天的勾选框统一对齐标题首行，完成图标居中（' + width + 'px）', await run(`(() => {
        const centered = (control, title, lineHeight) => {
          const box = control.getBoundingClientRect();
          const top = title.getBoundingClientRect().top;
          const icon = control.querySelector('svg');
          if (Math.abs(box.top + box.height / 2 - (top + lineHeight / 2)) > 1) return false;
          if (!icon) return control.getAttribute('aria-pressed') === 'false';
          const mark = icon.getBoundingClientRect();
          return Math.abs(mark.top + mark.height / 2 - box.top - box.height / 2) <= 1 &&
            Math.abs(mark.left + mark.width / 2 - box.left - box.width / 2) <= 1;
        };
        const schedule = [...document.querySelectorAll('#timeline-body .tl-check')];
        const tasks = [...document.querySelectorAll('#today-todos button.check')];
        return schedule.some(control => control.classList.contains('is-done')) &&
          tasks.some(control => control.classList.contains('is-done')) &&
          schedule.every(control => centered(control, control.parentElement.querySelector('.tl-title'), 18)) &&
          tasks.every(control => centered(control, control.parentElement.querySelector('.row-title'), 13 * 1.45));
      })()`));
    }
    win.setContentSize(1440, 900);
  }

  section('L. 普通工作区助手与收件');
  if (active('L')) {
    const source = '周五交英语提纲，下周三晚上复习材料力学。';
    const submitText = input => run(`document.querySelector('#assistant-input').value = ` + JSON.stringify(input) +
      `; document.querySelector('#assistant-form').requestSubmit(); true`);
    await run(`(() => {
      const data = JWSeed.emptyState();
      data.blocks.push({ id: 'model-test-homework', title: '英语写作提纲', objectId: 'english',
        kind: 'deadline', date: '2026-11-13', day: 4, start: 1439, end: 1439, allDayDeadline: true });
      jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data }));
      document.querySelector('#model-provider').value = 'local';
      document.querySelector('#model-settings-form').requestSubmit();
      document.querySelector('.rail [data-nav="inbox"]').click();
      window.realModelWorker = window.Worker;
      window.createdModelWorkers = 0;
      window.Worker = class extends EventTarget {
        constructor() { super(); window.createdModelWorkers++; }
        postMessage(request) {
          let message;
          if (request.text.startsWith('下载失败')) {
            message = { type: 'error', message: '模拟模型下载失败' };
          } else if (request.current) {
            message = { type: 'result', rows: [{ line: '材料力学错题复盘' }] };
          } else {
            message = { type: 'result', rows: [
              { line: '周五交英语提纲' },
              { line: '下周三晚上复习材料力学' },
            ] };
          }
          setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: message })), 0);
        }
        terminate() {}
      };
      document.querySelector('#btn-assistant').click();
    })()`);
    await submitText('把刚才那份英语写作提纲安排到下周三晚上，具体几点我还没定');
    ok('已有作业的日期明确时只追问执行时段', await run(`document.querySelector('#assistant-status').textContent.includes('只需补充起止时间')`));
    await submitText('19:00 到 19:30');
    ok('已保存作业接续补问后进入原事项确认预览', await run(`!!document.querySelector('[data-command-confirm]') &&
      document.querySelector('#drawer-body').textContent.includes('19:00')`));
    await run(`document.querySelector('[data-command-cancel]').click();
      if (!document.querySelector('#dock').classList.contains('is-open')) document.querySelector('#btn-assistant').click(); true`);
    const before = await run(`JSON.stringify(jeeWeave.getState().blocks)`);
    ok('打开助手不启动模型', (await run(`window.createdModelWorkers`)) === 0);
    await submitText('12.8截止提交英语作文作业');
    ok('原句无模型直接生成一条具名截止草稿，留空钟点且尚未保存', await run(`
      window.createdModelWorkers === 0 && document.querySelectorAll('[data-text-row]').length === 1 &&
      document.querySelector('#assistant-row-0-title').value === '提交英语作文作业' &&
      document.querySelector('#assistant-kind-0').value === 'deadline' &&
      document.querySelector('#assistant-row-0-date').value === '2026-12-08' &&
      document.querySelector('#assistant-row-0-start').value === '' &&
      document.querySelector('#assistant-model-consent').hidden &&
      !document.querySelector('[data-assistant-model-edit]').hidden`) &&
      (await run(`JSON.stringify(jeeWeave.getState().blocks)`)) === before);
    await run(`document.querySelector('#assistant-text-draft').requestSubmit(); true`);
    ok('确认后从助手直接打开十二月的截止事项', await run(`(() => {
      const link = document.querySelector('#assistant-text-review [data-task-open]');
      link.click();
      const task = jeeWeave.getState().blocks.find(item => item.id === link.dataset.taskOpen);
      return task.date === '2026-12-08' && task.allDayDeadline && task.kind === 'deadline' &&
        document.querySelector('#edit-title').value === task.title && window.createdModelWorkers === 0;
    })()`));
    await run(`document.querySelector('#undo-hint [data-undo]').click(); document.querySelector('#btn-assistant').click(); true`);
    await submitText('英语作文作业12.8截止');
    ok('日期在标题末尾也可直接识别，未启动模型', await run(`
      document.querySelector('#assistant-row-0-title').value === '英语作文作业' &&
      document.querySelector('#assistant-row-0-date').value === '2026-12-08' && window.createdModelWorkers === 0`));
    await run(`document.querySelector('[data-assistant-text-reset]').click(); true`);
    ok('开始新的整理先确认，原文、日期和名称仍在', await run(`
      !document.querySelector('[data-assistant-reset-confirm]').hidden &&
      document.querySelector('#assistant-row-0-title').value === '英语作文作业' &&
      document.querySelector('#assistant-row-0-date').value === '2026-12-08' &&
      document.querySelector('#assistant-text-review').textContent.includes('英语作文作业12.8截止')`));
    await run(`document.querySelector('[data-assistant-keep]').click(); document.querySelector('#dock-close').click();
      document.querySelector('#btn-assistant').click(); true`);
    ok('保留草稿并关闭重开，仍可继续编辑和保存', await run(`
      document.querySelector('[data-assistant-reset-confirm]').hidden &&
      document.querySelector('#assistant-row-0-title').value === '英语作文作业'`));
    await run(`document.querySelector('[data-assistant-model-edit]').click(); true`);
    await submitText('请把这条写得简洁一点');
    ok('主动选改写后才询问下载，保留现有草稿', await run(`
      !document.querySelector('#assistant-model-consent').hidden && window.createdModelWorkers === 0 &&
      document.querySelector('#assistant-row-0-title').value === '英语作文作业'`));
    await run(`document.querySelector('[data-assistant-text-reset]').click();
      document.querySelector('[data-assistant-discard]').click(); true`);
    ok('明确放弃后才清空草稿与待同意下载', await run(`
      !document.querySelector('#assistant-text-draft') && document.querySelector('#assistant-model-consent').hidden &&
      document.querySelector('#assistant-input').value === '' && window.createdModelWorkers === 0`));
    await submitText(source);
    ok('发送模型文字仅打开同意面板，不启动 Worker', await run(`
      !document.querySelector('#assistant-model-consent').hidden && window.createdModelWorkers === 0`));
    ok('保存新模型源会撤回旧的下载确认', await run(`(() => {
      const host = document.querySelector('#assistant-model-host');
      host.value = host.value === 'mirror' ? 'official' : 'mirror';
      document.querySelector('#model-settings-form').requestSubmit();
      return document.querySelector('#assistant-model-consent').hidden && window.createdModelWorkers === 0;
    })()`));
    await submitText(source);
    ok('重新发送时使用新的已保存模型源', await run(`
      document.querySelector('#assistant-model-consent-detail').textContent.includes(document.querySelector('#assistant-model-host').selectedOptions[0].textContent)
      && !document.querySelector('#assistant-model-consent').hidden && window.createdModelWorkers === 0`));
    await run(`document.querySelector('[data-assistant-decline]').click(); true`);
    ok('暂不下载保留原文且不启动 Worker', await run(`
      document.querySelector('#assistant-model-consent').hidden && window.createdModelWorkers === 0 &&
      document.querySelector('#assistant-text-review').textContent.includes('周五交英语提纲')`));
    await submitText(source);
    await run(`document.querySelector('[data-assistant-download]').click(); true`);
    ok('用户确认后才启动模型 Worker', (await run(`window.createdModelWorkers`)) === 1);
    ok('模型协议生成两条可编辑草稿并指出缺项，尚未写入', !!await waitFor(`
      document.querySelectorAll('[data-text-row]').length === 2 &&
      document.querySelector('#assistant-text-status').textContent.includes('第 2 条缺少开始时间、结束时间')`) &&
      await run(`JSON.stringify(jeeWeave.getState().blocks)`) === before);

    await submitText('19:00 到 19:30');
    ok('只补缺时段并继续上下文', !!await waitFor(`document.querySelector('#assistant-row-1-start')?.value === '19:00' &&
      document.querySelector('#assistant-row-1-end')?.value === '19:30'`));
    await submitText('第二条改到周四');
    ok('指定第二条改日期，第一条和已补时间保留', !!await waitFor(`document.querySelector('#assistant-row-1-date')?.value === '2026-11-19' &&
      document.querySelector('#assistant-row-1-start')?.value === '19:00' &&
      document.querySelector('#assistant-row-0-date')?.value === '2026-11-13'`));
    await submitText('第二条请改写得短一点，侧重错题回顾');
    ok('模型改写指定草稿名称，日期和已补时段不变', !!await waitFor(`document.querySelector('#assistant-row-1-title')?.value === '材料力学错题复盘' &&
      document.querySelector('#assistant-row-1-date')?.value === '2026-11-19' &&
      document.querySelector('#assistant-row-1-start')?.value === '19:00'`));

    const saved = await run(`(() => {
      const submit = () => document.querySelector('#assistant-text-draft').requestSubmit();
      const write = Storage.prototype.setItem;
      try { Storage.prototype.setItem = () => { throw Error('模拟磁盘错误'); }; submit(); }
      finally { Storage.prototype.setItem = write; }
      const failed = jeeWeave.getState();
      if (failed.blocks.some(record => record.createdBy === 'assistant-text') ||
          failed.inbox.some(record => record.meta === '本机模型整理 · 原文') ||
          !document.querySelector('#assistant-text-draft')) return null;
      submit();
      const data = jeeWeave.getState();
      const records = data.blocks.filter(record => record.createdBy === 'assistant-text');
      return { records, notice: data.inbox.find(record => record.id === records[0]?.sourceNoticeId) };
    })()`);
    ok('两条草稿和同一份原文一起保存，写入失败未留下记录', saved?.records.length === 2 &&
      saved.notice?.text === source && saved.records.every(record => record.sourceNoticeId === saved.notice.id));
    await run(`document.querySelector('#dock-close').click()`);
    ok('来源统计随收件变化，原文详情能打开两条事项', !!await run(`(() => {
      const data = jeeWeave.getState();
      const notice = data.inbox.find(record => record.meta === '本机模型整理 · 原文');
      document.querySelector('[data-inbox-item="' + notice.id + '"]').click();
      return document.querySelector('#inbox-source-total').textContent.includes(data.inbox.length + ' 条') &&
        document.querySelectorAll('#drawer-body [data-task-open]').length === 2;
    })()`));
    await run(`document.querySelector('#undo-hint [data-undo]').click()`);
    ok('撤销一起清除事项和助手新增原文', await run(`JSON.stringify(jeeWeave.getState().blocks)`) === before &&
      await run(`!jeeWeave.getState().inbox.some(record => record.meta === '本机模型整理 · 原文')`));

    await run(`document.querySelector('#btn-assistant').click()`);
    await submitText('下载失败时仍保留这句话');
    await run(`document.querySelector('[data-assistant-download]').click(); true`);
    await waitFor(`document.querySelector('#assistant-text-status').textContent.includes('模拟模型下载失败')`);
    await run(`document.querySelector('[data-assistant-manual]').click(); window.Worker = window.realModelWorker; true`);
    ok('模型失败可带着原文打开手动整理', await run(`document.querySelector('#inbox-text')?.value === '下载失败时仍保留这句话'`));
    await run(`document.querySelector('[data-close-edit]').click(); document.querySelector('[data-inbox-help-dismiss]').click();`);
    ok('普通收件指引可关掉并重新打开', await run(`(() => {
      const hint = document.querySelector('#inbox-help');
      if (!hint.hidden) return false;
      document.querySelector('[data-inbox-help]').click();
      return !hint.hidden;
    })()`));
  }

  if (active('M') && process.env.JEEWEAVE_MODEL_CHECK === '1') {
    section('M. 真模型浏览器实测');
    const gpu = await run(`(async () => {
      const adapter = await navigator.gpu?.requestAdapter();
      return adapter ? { shaderF16: adapter.features.has('shader-f16') } : null;
    })()`);
    ok('浏览器可用 WebGPU 半精度', gpu?.shaderF16);
    if (gpu?.shaderF16) {
      await run(`document.querySelector('#model-provider').value = 'local';
        const downloads = document.querySelector('#assistant-model-host');
        if (downloads.querySelector('[value="site"]').disabled) downloads.value = 'mirror';
        document.querySelector('#model-settings-form').requestSubmit();
        document.querySelector('#btn-assistant').click();
        document.querySelector('[data-assistant-mode]').click();
        document.querySelector('#assistant-input').value = '周五交英语提纲，下周三晚上复习材料力学。';
        document.querySelector('#assistant-form').requestSubmit(); true`);
      ok('真模型前先显示独立下载确认', await run(`!document.querySelector('#assistant-model-consent').hidden`));
      await run(`document.querySelector('[data-assistant-download]').click(); true`);
      const began = Date.now();
      await waitFor(`document.querySelectorAll('[data-text-row]').length > 0 ||
        /无法|未能|失败|没给出/.test(document.querySelector('#assistant-text-status').textContent)`, 250000, 1000);
      const result = await run(`({
        status: document.querySelector('#assistant-text-status').textContent,
        titles: [...document.querySelectorAll('[data-text-field="title"]')].map(e => e.value),
        dates: [...document.querySelectorAll('[data-text-field="date"]')].map(e => e.value),
      })`);
      const split = result?.titles.length === 2 && result.titles[0].includes('英语') && /提纲|提要/.test(result.titles[0]) &&
        result.titles[1].includes('材料力学') && result.dates.join(',') === '2026-11-13,2026-11-18' &&
        result.status.includes('第 2 条缺少开始时间、结束时间');
      const cold = Date.now() - began;
      ok('真实推理参与生成两条中文草稿并保留原文日期', split, JSON.stringify(result) + ' ' + cold + 'ms ' + JSON.stringify(modelDiagnostics));
      if (split) {
        await run(`document.querySelector('#assistant-input').value = '第二条改写成简短名称，强调材料力学错题复盘';
          document.querySelector('#assistant-form').requestSubmit(); true`);
        const warmStart = Date.now();
        await waitFor(`!document.querySelector('#assistant-input').disabled`, 40000, 500);
        const edited = await run(`({
          first: document.querySelector('#assistant-row-0-title').value,
          second: document.querySelector('#assistant-row-1-title').value,
          status: document.querySelector('#assistant-text-status').textContent,
        })`);
        const accurate = edited?.second.includes('材料力学错题复盘') && edited.first === result.titles[0];
        const retained = edited?.second === result.titles[1] && edited.first === result.titles[0] &&
          edited.status.includes('原文和现有草稿已保留');
        ok('自由改写保留关键词，或提示后原样保留两条草稿', accurate || retained, JSON.stringify(edited));
        if (!accurate) note('自由改写样例需要人工核对，未采纳的结果已拦截');
        await run(`document.querySelector('#assistant-input').value = '第二条的名称改短一点，只留复习的课程名';
          document.querySelector('#assistant-form').requestSubmit(); true`);
        await waitFor(`!document.querySelector('#assistant-input').disabled`, 30000, 500);
        const shortTitle = await run(`document.querySelector('#assistant-row-1-title').value`);
        const shortened = shortTitle.includes('材料力学') && shortTitle.length < result.titles[1].length;
        if (!shortened) note('模型自主缩写样例尚不稳定');
        console.log('真实模型同源冷启动拆分 ' + cold + 'ms；改写样例保留关键词=' + accurate + '；真实缩写=' + shortened +
          '；未采纳时保留草稿=' + retained + '；两次续轮检测共 ' + (Date.now() - warmStart) + 'ms');
        await run(`document.querySelector('#assistant-input').value = '第二条标题改成：材料力学错题复盘';
          document.querySelector('#assistant-form').requestSubmit(); true`);
        ok('用户指定的新标题只替换第二条，原定日期不变', await run(`
          document.querySelector('#assistant-row-0-title').value`) === result.titles[0] && await run(`
          document.querySelector('#assistant-row-1-title').value === '材料力学错题复盘' &&
          document.querySelector('#assistant-row-1-date').value === '2026-11-18'`));
      }
    }
  }

  if (active('N')) {
    section('N. 11 月 30 日课表与费用反馈');
    await run(`jeeWeave.resetWorkspace()`);
    ok('课程按结束时间自动完成，事项列表和各筛选计数只包含非课程记录', await run(`(() => {
      const $ = s => document.querySelector(s);
      const data = jeeWeave.getState();
      data.courses.push(
        { id: 'n-past-course', name: '上午测试课', day: 3, start: 3, end: 3 },
        { id: 'n-active-course', name: '下午测试课', day: 3, start: 5, end: 5 },
        { id: 'n-future-course', name: '晚上测试课', day: 3, start: 9, end: 9 }
      );
      if (!jeeWeave.importBackup(JSON.stringify({ data })).ok) return false;
      $('.rail [data-nav="today"]').click();
      const card = id => $('[data-block="' + id + '"] .tl-card');
      if (!card('c-mech-thu').classList.contains('is-done') || !card('n-past-course').querySelector('.tl-check.is-done') ||
          !card('n-active-course').classList.contains('is-now') || card('n-future-course').classList.contains('is-done') ||
          card('c-mech-thu').querySelector('[data-toggle-block]') || !card('thu-build-now').querySelector('[data-toggle-block]') ||
          jeeWeave.getState().blocks.find(block => block.id === 'thu-mech').done) return false;
      $('.rail [data-nav="tasks"]').click();
      const nonCourses = data.blocks.filter(block => block.kind !== 'course');
      if (document.querySelectorAll('#tasks-list [data-task-open]').length !== nonCourses.length ||
          Number($('#task-filters [data-count="all"]').textContent) !== nonCourses.length ||
          $('[data-view="tasks"] [data-task-open="thu-mech"]')) return false;
      $('[data-task-filter="done"]').click();
      const completed = nonCourses.filter(block => block.done);
      if (document.querySelectorAll('#tasks-list [data-task-open]').length !== completed.length ||
          Number($('#task-filters [data-count="done"]').textContent) !== completed.length) return false;
      $('.rail [data-nav="calendar"]').click();
      $('[data-cal-view="day"]').click();
      $('[data-cal-today]').click();
      return [...document.querySelectorAll('#cal-dayview .cal-dayview-row')].some(row =>
        row.textContent.includes('上午测试课') && row.querySelector('.cal-done'));
    })()`));
    ok('同名旧示例与课表合并后使用当前课表时间，并打开该课程', await run(`(() => {
      const $ = s => document.querySelector(s);
      const data = jeeWeave.getState();
      const course = data.courses.find(item => item.id === 'c-mech-thu');
      course.start = course.end = 5;
      if (!jeeWeave.importBackup(JSON.stringify({ data })).ok) return false;
      $('.rail [data-nav="today"]').click();
      const row = $('[data-block="c-mech-thu"]');
      if ($('[data-block="thu-mech"]') || !row.querySelector('.tl-card.is-now') ||
          !row.querySelector('.tl-time').textContent.includes('14:45')) return false;
      row.querySelector('.tl-title').click();
      const showsCourse = $('#drawer-title').textContent === '材料力学' && !!$('#course-edit-form');
      $('[data-close-edit]').click();
      return showsCourse;
    })()`));
    await run(`document.querySelector('[data-task-filter="all"]').click(); jeeWeave.resetWorkspace()`);
    win.setContentSize(390, 844);
    ok('窄屏周课表的教室、节次时间和星期表头完整对齐', !!await waitFor(`(() => {
      if (innerWidth !== 390) return false;
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="courses"]').click();
      $('[data-course-view="week"]').click();
      const room = $('.cg-course[data-course="c-mech-thu"] .is-room');
      const rect = room.getBoundingClientRect();
      const card = room.closest('button').getBoundingClientRect();
      const dates = [...document.querySelectorAll('#course-grid-head .ch-sub')];
      return room.textContent === '实验楼 A302' && room.scrollWidth <= room.clientWidth &&
        rect.top > card.top && rect.bottom <= card.bottom &&
        [...document.querySelectorAll('.cg-period span')].every(time => time.scrollWidth <= time.clientWidth) &&
        getComputedStyle($('.ch-today-label')).display === 'none' &&
        dates.every(date => Math.abs(date.getBoundingClientRect().top - dates[0].getBoundingClientRect().top) < 1);
    })()`));
    await shot('30-course-week-narrow.png');
    ok('窄屏日课表能显示完整课程名和三行课程资料', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('[data-course-view="day"]').click();
      $('[data-course-day="5"]').click();
      const button = $('.tt-single-course[data-course="c-lab-sat"]');
      const text = [...button.children];
      const rect = button.getBoundingClientRect();
      const fitted = text.every(item => {
        const bounds = item.getBoundingClientRect();
        return item.scrollWidth <= item.clientWidth && bounds.top > rect.top && bounds.bottom < rect.bottom;
      });
      return text.length === 4 && text[0].textContent === '结构实验' && fitted;
    })()`));
    await shot('30-course-day-narrow.png');
    await run(`document.querySelector('[data-course-view="week"]').click()`);
    win.setContentSize(1440, 900);
    await waitFor('innerWidth === 1440');
    ok('批量课程可读，起止周应用独占一行，更新保留周次中的空档', await run(`(() => {
      const $ = s => document.querySelector(s);
      const data = jeeWeave.getState();
      const course = data.courses.find(c => c.id === 'c-math-mon');
      course.weeks = [2, 4, 5];
      if (!jeeWeave.importBackup(JSON.stringify({ data })).ok) return false;
      $('.rail [data-nav="courses"]').click();
      $('[data-course-settings]').click();
      $('[data-cs-tab="batch"]').click();
      const check = $('[data-batch-course="c-math-mon"]');
      const label = check.parentElement.querySelector('.cs-batch-name');
      const from = $('#cs-batch-from'), to = $('#cs-batch-to'), apply = $('[data-cs-batch-apply]');
      if (label.textContent !== '高等数学' || label.offsetWidth < 45 ||
          apply.getBoundingClientRect().top < to.getBoundingClientRect().bottom) return false;
      check.click();
      from.value = '7'; to.value = '6'; apply.click();
      if (jeeWeave.getState().courses.find(c => c.id === course.id).weeks.join() !== '2,4,5') return false;
      from.value = '1'; to.value = '6'; apply.click();
      return jeeWeave.getState().courses.find(c => c.id === course.id).weeks.join() === '1,2,4,5,6';
    })()`));
    await shot('30-course-batch.png');
    ok('课表设置拒绝超范围周数并在写盘失败时保留原配置', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('[data-cs-tab="manage"]').click();
      const name = $('#cs-name'), weeks = $('#cs-weeks'), save = $('[data-cs-save]');
      const previous = jeeWeave.getState().courseConfig;
      name.value = '自测学期';
      weeks.value = '31';
      save.click();
      if (jeeWeave.getState().courseConfig.name !== previous.name) return false;
      weeks.value = String(previous.weeks);
      const write = Storage.prototype.setItem;
      try { Storage.prototype.setItem = () => { throw Error('模拟存储失败'); }; save.click(); }
      finally { Storage.prototype.setItem = write; }
      if (jeeWeave.getState().courseConfig.name !== previous.name || name.value !== '自测学期') return false;
      save.click();
      return jeeWeave.getState().courseConfig.name === '自测学期';
    })()`));
    ok('拒绝倒置和跨节重叠，写入失败保留旧作息，成功后更新网格', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('[data-cs-tab="periods"]').click();
      const start = $('[data-pstart="1"]'), end = $('[data-pend="1"]'), save = $('[data-cs-save-periods]');
      end.value = '07:59'; save.click();
      if (jeeWeave.getState().courseConfig.periods) return false;
      end.value = '09:00'; save.click();
      if (jeeWeave.getState().courseConfig.periods) return false;
      start.value = '07:50'; end.value = '08:45';
      const original = Storage.prototype.setItem;
      try { Storage.prototype.setItem = () => { throw Error('模拟存储失败'); }; save.click(); }
      finally { Storage.prototype.setItem = original; }
      if (jeeWeave.getState().courseConfig.periods || !$('.cg-period').textContent.includes('08:00')) return false;
      save.click();
      return jeeWeave.getState().courseConfig.periods[0].start === 470 && $('.cg-period').textContent.includes('07:50');
    })()`));
    ok('五项开关修改课表，隐藏周末时周表与日视图只渲染工作日', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('[data-cs-tab="display"]').click();
      const switches = [...document.querySelectorAll('[data-cs-display]')];
      const card = () => $('.cg-course[data-course="c-mech-thu"]');
      if (!card().textContent.includes('教师：王老师') || !card().textContent.includes('周次：1–16')) return false;
      switches.forEach(button => button.click());
      return switches.every(button => button.getAttribute('aria-checked') === 'false') &&
        !/王老师|A302|周次/.test(card().textContent) &&
        !$('.ch-today, .cg-cell.is-today, .cg-course[data-course="c-lab-sat"]') &&
        $('#course-grid-head').children.length === 6 && $('#tt-daypicker').children.length === 5;
    })()`));
    await win.loadURL(URL);
    ok('重新载入后作息、课表显示和课程对象仍保留', !!await waitFor(`window.jeeWeave &&
      document.querySelector('.cg-period')?.textContent.includes('07:50') &&
      document.querySelector('#course-grid-head').children.length === 6 &&
      ['c-math-mon', 'c-math-fri'].every(id => {
        const data = jeeWeave.getState();
        return data.objects[data.courses.find(c => c.id === id).objectId]?.name === '高等数学';
      })`));
    win.setSize(390, 900);
    ok('390px 下隐藏周末后，表头与内容都使用五列日期', !!await waitFor(`(() => {
      if (innerWidth !== 390) return false;
      document.querySelector('.rail [data-nav="courses"]').click();
      const columns = selector => getComputedStyle(document.querySelector(selector)).gridTemplateColumns;
      return columns('#course-grid-head').split(' ').length === 6 && columns('#course-grid-head') === columns('#tt-grid');
    })()`));
    win.setSize(1440, 900);
    ok('待安排课程的提示值颜色和正常选项不同，可选日期和节次', await run(`(() => {
      const $ = s => document.querySelector(s);
      $('.rail [data-nav="courses"]').click();
      $('[data-place-course="up-1"]').click();
      return ['#cday', '#cstart', '#cend'].every(selector => {
        const select = $(selector), placeholder = select.options[0], choice = select.options[1];
        const color = getComputedStyle(select).color;
        if (!placeholder.disabled || getComputedStyle(placeholder).color === getComputedStyle(choice).color) return false;
        select.value = choice.value;
        return getComputedStyle(select).color !== color;
      });
    })()`));
    ok('本月费用按真实记录统计到分，上月、最后一个分桶和无日期账目口径正确', await run(`(() => {
      const $ = s => document.querySelector(s);
      const data = jeeWeave.getState();
      // 账目页与课表、今天、日历一样以示例时钟 DEMO_ISO 为「今天」，这里按同一时钟造数据；
      // 改用真实 new Date() 会与页面统计口径错位（跨月时数据落到另一个月）。
      const today = JWAppDates.parseISO(JWAppDates.DEMO_ISO), year = today.getFullYear(), m = today.getMonth();
      const date = d => JWAppDates.isoOf(d);
      data.standalone.costs = [
        { id: 'n1', amount: -10.25, date: date(new Date(year, m, 3)) },
        { id: 'n2', amount: -20.50, date: date(new Date(year, m + 1, 0)) },
        { id: 'n3', amount: 50, date: date(today) },
        { id: 'n4', amount: -61.50, date: date(new Date(year, m, 0)) },
        { id: 'n5', amount: -999 }
      ].map(row => ({ title: '测试账目', category: '其他', ...row }));
      if (!jeeWeave.importBackup(JSON.stringify({ data })).ok) return false;
      $('.rail [data-nav="costs"]').click();
      const values = [...document.querySelectorAll('[data-view="costs"] .stat-value')].map(node => node.textContent);
      return values.join() === '30.75元,+19.25元' && $('#cost-month-change').textContent === '比上月少 50%' &&
        $('#cost-month-income').textContent === '收入 ¥50.00' &&
        $('#cost-month-bars').lastElementChild.title.endsWith('¥20.50') &&
        $('[data-cost-open="n5"]');
    })()`));
    await shot('30-cost-overview.png');
  }

  section('I. 控制台');
  if (active('I')) {
    ok('无 executeJavaScript 失败（' + runErrors.length + '）', runErrors.length === 0);
    ok('全程无控制台错误（' + consoleErrs.length + '）', consoleErrs.length === 0);
    if (consoleErrs.length) note('错误详情: ' + JSON.stringify(consoleErrs.slice(0, 5)));
  }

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
