(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ============================================================
     0. 数据层 · 与参赛版兼容的工作区
     ============================================================
     契约：
       · 存储键沿用原版 jeeweave.concept.workspace.v1
       · 结构沿用原版 state（blocks / separate / inbox / objects / courses …）
       · 只读写本层，渲染函数从 store 读取，不直接碰 localStorage
       · 保存失败不静默吞掉，走 toast 提示
       · 首次打开用原版同一份示例数据，视觉上与 concept/ 一致
     ============================================================ */

  var STORE_KEY = 'jeeweave.concept.workspace.v1';

  // 共享工具、示例数据、插件接口分别来自 js/core.js、js/seed.js 与各插件
  var core = window.JWCore;
  var seed = window.JWSeed;
  var esc = core.esc;
  var fmtTime = core.fmtTime;
  var readTime = core.readTime;
  var PERIODS = core.PERIODS;
  var WEEKDAYS = core.WEEKDAYS;
  var COURSE_COLOR = core.COURSE_COLOR;
  var SCHEMA = seed.schema;
  var OBJECT_META = seed.objectMeta;
  function emptyState() { return seed.emptyState(); }

  /* ---------- 日期 ---------- */
  // 演示周：2026-11-09（周一）～ 2026-11-15（周日），演示日 11-12（周四）
  var DEMO_ISO = '2026-11-12';
  var ANCHOR_ISO = '2026-11-09';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return isNaN(d.getTime()) ? null : d;
  }

  function isoOf(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDaysISO(iso, n) {
    var d = parseISO(iso) || parseISO(DEMO_ISO);
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  // 周一为 0 … 周日为 6
  function weekdayOfISO(iso) {
    var d = parseISO(iso);
    return d ? (d.getDay() + 6) % 7 : 3;
  }

  function daysBetweenISO(fromISO, toISO) {
    var a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  // 兼容旧存档：没有 date 的块按演示周 day 推导
  function blockDate(b) {
    if (b && b.date && parseISO(b.date)) return b.date;
    var day = b && typeof b.day === 'number' ? b.day : 3;
    return addDaysISO(ANCHOR_ISO, day);
  }

  function dateLabel(iso) {
    var d = parseISO(iso);
    if (!d) return iso;
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  /* ---------- 读写 ---------- */
  var store = emptyState();
  var saveTimer = null;
  var lastSaveError = null;

  function validate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.blocks)) return null;
    if (!raw.standalone || typeof raw.standalone !== 'object') return null;
    if (!Array.isArray(raw.inbox)) return null;
    return raw;
  }

  function load() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
    } catch (e) {
      lastSaveError = '无法读取本机存储';
      return false;
    }
    if (!raw) return false;

    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { return false; }

    var valid = validate(parsed);
    if (!valid) {
      // 损坏的存档不覆盖，留给用户手动恢复
      lastSaveError = '本机存档格式无法识别，已保留原文件';
      return false;
    }

    // 合并到默认结构，兼容旧版缺字段
    var prevSchema = typeof parsed.schema === 'number' ? parsed.schema : 0;
    var base = emptyState();
    store = Object.assign(base, valid);
    if (!store.standalone) store.standalone = base.standalone;
    // 旧存档的联系人/附件为空时补上示例（没有删除入口，空数组视为未初始化）
    if (prevSchema < 2) {
      if (!Array.isArray(store.standalone.members) || !store.standalone.members.length) {
        store.standalone.members = core.clone(seed.members);
      }
      if (!Array.isArray(store.standalone.files) || !store.standalone.files.length) {
        store.standalone.files = core.clone(seed.files);
      }
    }
    store.schema = SCHEMA;
    // 确保对象表是最新的（旧存档可能缺新对象）
    store.objects = Object.assign({}, OBJECT_META, valid.objects || {});
    // 旧存档只有 day，没有具体日期：按演示周补齐
    store.blocks.forEach(function (b) {
      if (!b.date || !parseISO(b.date)) b.date = blockDate(b);
      if (typeof b.day !== 'number') b.day = weekdayOfISO(b.date);
    });
    // 旧示例里有 2026-11-8 这类不补零日期：date input 和字符串比较都要求完整 ISO
    ['notes', 'costs'].forEach(function (key) {
      (store.standalone[key] || []).forEach(function (item) {
        if (item.date && parseISO(item.date)) item.date = isoOf(parseISO(item.date));
      });
    });
    (store.standalone.files || []).forEach(function (f) {
      if (f.addedAt && parseISO(f.addedAt)) f.addedAt = isoOf(parseISO(f.addedAt));
    });
    return true;
  }

  function persist(immediate) {
    clearTimeout(saveTimer);
    var doSave = function () {
      store.updatedAt = Date.now();
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
        lastSaveError = null;
        return true;
      } catch (e) {
        lastSaveError = '保存失败：本机存储可能已满或不可写';
        if (typeof showToast === 'function') showToast(lastSaveError);
        return false;
      }
    };
    if (immediate) return doSave();
    saveTimer = setTimeout(doSave, 260);
    return true;
  }

  function resetToDemo() {
    store = emptyState();
    persist(true);
    return store;
  }

  /* ---------- 派生查询 ---------- */
  // 某天的块（按具体日期；旧数据由 blockDate 兜底）
  function blocksOnDate(iso) {
    return store.blocks.filter(function (b) { return blockDate(b) === iso; });
  }

  function blocksOfDay(dayIndex) {
    return blocksOnDate(addDaysISO(ANCHOR_ISO, dayIndex));
  }

  // 今天（演示日为周四 2026-11-12）
  function todayBlocks() {
    return blocksOnDate(DEMO_ISO).sort(function (a, b) { return a.start - b.start; });
  }

  // 按对象筛选
  function belongsToObject(item, objectId) {
    if (!objectId) return true;
    var ids = [];
    if (item.objectId) ids.push(item.objectId);
    if (Array.isArray(item.objectIds)) ids = ids.concat(item.objectIds);
    return ids.indexOf(objectId) >= 0;
  }

  // 某对象的待办数
  function objectTodoCount(objectId) {
    var n = 0;
    store.blocks.forEach(function (b) { if (!b.done && belongsToObject(b, objectId)) n++; });
    store.inbox.forEach(function (i) { if (belongsToObject(i, objectId)) n++; });
    return n;
  }


  // 新增一条块，返回 id
  function addBlock(data) {
    var id = 'blk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    var date = data.date && parseISO(data.date)
      ? data.date
      : (typeof data.day === 'number' ? addDaysISO(ANCHOR_ISO, data.day) : DEMO_ISO);
    var block = {
      id: id,
      date: date,
      day: weekdayOfISO(date),
      start: typeof data.start === 'number' ? data.start : 600,
      end: typeof data.end === 'number' ? data.end : 660,
      title: (data.title || '未命名').slice(0, 80),
      place: (data.place || '').slice(0, 80),
      kind: data.kind || 'life',
      done: false
    };
    if (typeof data.remindBefore === 'number' && data.remindBefore > 0) {
      block.remindBefore = data.remindBefore;
      block.alarm = true;
    }
    if (data.objectIds && data.objectIds.length) {
      block.objectIds = data.objectIds.slice(0, 2);
      block.objectId = block.objectIds[0];
    } else if (data.objectId) block.objectId = data.objectId;
    // objectId 为空字符串时表示"明确无归属"，不写字段即可
    store.blocks.push(block);
    persist();
    return block;
  }

  function toggleBlockDone(id) {
    var b = store.blocks.filter(function (x) { return x.id === id; })[0];
    if (!b) return false;
    b.done = !b.done;
    persist();
    return b.done;
  }

  // 收件 → 事项
  function inboxToItem(inboxId, objectId) {
    var idx = -1;
    for (var i = 0; i < store.inbox.length; i++) {
      if (store.inbox[i].id === inboxId) { idx = i; break; }
    }
    if (idx < 0) return null;
    var entry = store.inbox[idx];

    // 时间要排到当天已有安排之后，避免和现有条目重叠
    var dayBlocks = blocksOnDate(DEMO_ISO);
    var maxEnd = 0;
    dayBlocks.forEach(function (b) { if (b.end > maxEnd) maxEnd = b.end; });
    var start = Math.min(Math.ceil((maxEnd || 9 * 60) / 30) * 30, 22 * 60 + 30);

    var block = addBlock({
      title: entry.text.slice(0, 40),
      place: entry.meta || '',
      kind: 'life',
      date: DEMO_ISO,
      start: start,
      end: start + 60,
      objectId: objectId || entry.objectId || ''
    });
    store.inbox.splice(idx, 1);
    persist(true);
    return block;
  }

  // 数据变更后通知渲染层
  var listeners = [];
  function onChange(fn) { listeners.push(fn); }
  function emitChange(reason) {
    listeners.forEach(function (fn) { try { fn(reason); } catch (e) {} });
  }

  /* ---------- 启动：加载或初始化 ---------- */
  var loadedFromDisk = load();
  if (!loadedFromDisk) persist(true);

  /* ============================================================
     1. 视图切换（功能栏 / 面包屑 / 命令面板 / 对象联动 / 全貌卡）
     ============================================================ */
  var VIEW_TITLES = {
    today: '今天', inbox: '收件箱', tasks: '事项', review: '轻复盘', templates: '办事模板',
    courses: '课表', calendar: '日历', objects: '对象', notes: '随记', costs: '费用',
    'expense-analysis': '消费分析', members: '联系人', files: '附件', belongings: '物品与期限',
    focus: '番茄钟', refman: '文献清单', map: '功能全貌', plugins: '功能管理',
    settings: '设置'
  };

  // 旧入口保留跳转：账号并入设置，切换方式并入功能全貌
  var VIEW_ALIAS = { account: 'settings', flows: 'map' };
  function canonicalView(name) { return VIEW_ALIAS[name] || name; }

  var views = $$('[data-view]');
  var rail = $('#rail');
  var crumbNow = $('#crumb-now');

  // 浮层互斥：同一时间只保留一个。
  // 手机（≤860）上框、左功能栏、右抽屉、对象面板、助手互斥；
  // 电脑上搜索框与右侧抽屉 / 助手互斥，打开新的自动收起旧的。
  function isNarrowLayout() {
    return window.matchMedia('(max-width: 860px)').matches;
  }

  function closePanelsExcept(except) {
    if (except !== 'palette' && palette && palette.classList.contains('is-open')) closePalette();
    if (except !== 'drawer' && drawer && drawer.classList.contains('is-open')) closeDrawer();
    if (except !== 'dock' && dock && dock.classList.contains('is-open')) toggleDock(false);
    if (except !== 'sheet' && sheet && sheet.classList.contains('is-open')) closeSheet();
    if (isNarrowLayout() && except !== 'rail' && rail && rail.classList.contains('is-open')) {
      rail.classList.remove('is-open');
    }
  }

  function go(name, opts) {
    name = canonicalView(name);
    if (!VIEW_TITLES[name]) return;
    views.forEach(function (v) {
      if (v.dataset.view === name) v.setAttribute('data-active', '');
      else v.removeAttribute('data-active');
    });

    // 功能栏高亮
    $$('.rail-item[data-nav]').forEach(function (b) {
      if (b.dataset.nav === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });

    crumbNow.textContent = VIEW_TITLES[name];

    // 滚动回顶
    var scroller = $('#main-scroll');
    if (scroller) scroller.scrollTop = 0;

    // 窄屏切页后收起功能栏
    if (window.matchMedia('(max-width: 860px)').matches) rail.classList.remove('is-open');

    if (!opts || !opts.silent) history.replaceState(null, '', '#' + name);
  }

  // 功能栏 + 面包屑 + 全貌卡 + 联动标签，统一走 data-nav
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('[data-nav]');
    if (!trigger) return;
    e.preventDefault();
    var target = trigger.dataset.nav;
    if (FEATURE_MAP[target]) {
      var stage = installStage(target);
      var gateView = target === 'focus' || target === 'refman';
      // 已删除或尚未打开的功能不再进入空白页；门禁页仍可直达
      if (!featureOn(target) || (!gateView && stage !== 'opened')) {
        showToast(FEATURE_MAP[target].name + '尚未打开，已切换到功能管理');
        go('plugins');
        return;
      }
    }
    go(target);
  });

  window.addEventListener('hashchange', function () {
    var name = canonicalView(location.hash.replace('#', ''));
    if (VIEW_TITLES[name]) go(name, { silent: true });
  });

  // 初始视图
  var initial = canonicalView(location.hash.replace('#', ''));
  go(VIEW_TITLES[initial] ? initial : 'today', { silent: true });

  /* ============================================================
     2. 功能栏分组折叠
     ============================================================ */
  $$('.rail-head').forEach(function (head) {
    head.addEventListener('click', function () {
      var open = head.getAttribute('aria-expanded') === 'true';
      head.setAttribute('aria-expanded', String(!open));
      var items = head.nextElementSibling;
      if (items) items.hidden = open;
    });
  });

  /* ============================================================
     3. 窄屏功能栏抽屉
     ============================================================ */
  var railToggle = $('#rail-toggle');
  if (railToggle) {
    railToggle.addEventListener('click', function () {
      if (!rail.classList.contains('is-open')) closePanelsExcept('rail');
      rail.classList.toggle('is-open');
    });
  }
  document.addEventListener('click', function (e) {
    if (window.matchMedia('(max-width: 860px)').matches &&
        rail.classList.contains('is-open') &&
        !rail.contains(e.target) &&
        !railToggle.contains(e.target)) {
      rail.classList.remove('is-open');
    }
  });

  /* ============================================================
     4. 主题
     ============================================================ */
  var themeBtn = $('#btn-theme');
  var themeIcon = $('#theme-icon');

  function setTheme(next) {
    document.body.dataset.theme = next;
    themeIcon.innerHTML = '<use href="' + (next === 'light' ? '#i-moon' : '#i-sun') + '"/>';
    $$('#theme-seg [data-set-theme]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.setTheme === next));
    });
    try { localStorage.setItem('jw-demo-theme', next); } catch (err) {}
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      setTheme(document.body.dataset.theme === 'light' ? 'dark' : 'light');
    });
  }
  $$('#theme-seg [data-set-theme]').forEach(function (b) {
    b.addEventListener('click', function () { setTheme(b.dataset.setTheme); });
  });

  var storedTheme = null;
  try { storedTheme = localStorage.getItem('jw-demo-theme'); } catch (err) {}
  if (storedTheme === 'dark' || storedTheme === 'light') setTheme(storedTheme);

  /* ============================================================
     5. 分段控件（纯视觉）
     ============================================================ */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.seg-btn[role="tab"]');
    if (!btn) return;
    var seg = btn.parentElement;
    $$('.seg-btn', seg).forEach(function (o) { o.setAttribute('aria-selected', 'false'); });
    btn.setAttribute('aria-selected', 'true');
  });

  /* ============================================================
     6. 胶囊筛选（纯视觉）
     ============================================================ */
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip[role="tab"]');
    if (!chip) return;
    var group = chip.parentElement;
    $$('.chip', group).forEach(function (o) { o.setAttribute('aria-selected', 'false'); });
    chip.setAttribute('aria-selected', 'true');
  });

  /* ============================================================
     7. 开关（纯视觉）
     ============================================================ */
  document.addEventListener('click', function (e) {
    var sw = e.target.closest('.switch');
    if (!sw) return;
    e.stopPropagation();
    sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true'));
  });

  /* ============================================================
     8. Toast
     ============================================================ */
  var toast = $('#toast');
  var toastTimer = null;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 1900);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-toast]');
    if (t) showToast(t.dataset.toast);
  });

  /* ============================================================
     9. 命令面板
     ============================================================ */
  var scrim = $('#scrim');
  var palette = $('#palette');
  var palInput = $('#palette-input');
  var palList = $('#palette-list');

  /* ============================================================
     命令层：界面上的每个动作在底层都是一条命令
     ============================================================
     分层（设计决定 #9）：
       · 数据命令 —— 真的写数据，可撤销，AI 可调用
       · 视图命令 —— 只改变看哪里，不写数据，不进撤销栈
     命令表在每次打开面板时重建，反映当前真实状态。
     ============================================================ */

  var UI_CONST = {
    childTypes: { sim: {contentType: 'ui', version: 24, requiresApproval: false} }
  };

  // 界面操作 → 命令（只用于面板展示与执行）
  function buildCommands() {
    var list = [];

    /* ---------- 数据命令 ---------- */
    list.push({
      group: '数据命令',
      id: 'item.create',
      name: '新建事项',
      hint: '回车后输入标题',
      icon: 'i-plus',
      kind: 'data',
      action: function () { focusCapture(); }
    });

    list.push({
      group: '数据命令',
      id: 'item.createInObject',
      name: '新建事项并挂到对象',
      hint: activeObj ? (OBJECTS[activeObj] ? OBJECTS[activeObj].name : '未选') : '先选对象',
      icon: 'i-object',
      kind: 'data',
      disabled: !activeObj,
      action: function () { focusCapture(); showToast('新事项会挂到「' + OBJECTS[activeObj].name + '」'); }
    });

    list.push({
      group: '数据命令',
      id: 'object.switch',
      name: activeObj ? ('退出筛选：' + OBJECTS[activeObj].name) : '切换对象',
      hint: activeObj ? '回到全部' : '在左栏点选',
      icon: 'i-object',
      kind: 'data',
      action: function () {
        if (activeObj) setObject(activeObj);
        else showToast('在左侧对象栏点选一个对象');
      }
    });

    list.push({
      group: '数据命令',
      id: 'note.create',
      name: '新建随记',
      hint: '',
      icon: 'i-note',
      kind: 'data',
      action: function () { openNoteEditor(null); }
    });

    list.push({
      group: '数据命令',
      id: 'cost.create',
      name: '记一笔',
      hint: '',
      icon: 'i-cost',
      kind: 'data',
      action: function () { openCostEditor(); }
    });

    // 收件 → 事项（有收件时才出现）
    if (store.inbox.length) {
      list.push({
        group: '数据命令',
        id: 'inbox.convertFirst',
        name: '收件转事项',
        hint: store.inbox.length + ' 条待处理',
        icon: 'i-inbox',
        kind: 'data',
        action: function () {
          var first = store.inbox[0];
          if (!first) return;
          var blk = inboxToItem(first.id);
          if (!blk) return;
          renderInbox(); renderToday(); renderObjectRail(); syncNavBadges();
          showToast('已转为事项：' + blk.title.slice(0, 14));
        }
      });
    }

    // 已完成复位
    var doneCount = store.blocks.filter(function (b) { return b.done; }).length;
    if (doneCount) {
      list.push({
        group: '数据命令',
        id: 'item.clearDone',
        name: '取消全部完成标记',
        hint: doneCount + ' 条',
        icon: 'i-check',
        kind: 'data',
        action: function () {
          store.blocks.forEach(function (b) { b.done = false; });
          persist(true);
          renderToday(); applyScope(); syncNavBadges();
          showToast('已取消 ' + doneCount + ' 条完成标记');
        }
      });
    }

    /* ---------- 视图命令（不写数据） ---------- */
    var VIEW_CMDS = [
      ['today', '今天', 'i-today'],
      ['inbox', '收件箱', 'i-inbox'],
      ['tasks', '事项', 'i-task'],
      ['courses', '课表', 'i-course'],
      ['calendar', '日历', 'i-cal'],
      ['objects', '对象', 'i-object'],
      ['notes', '随记', 'i-note'],
      ['costs', '费用', 'i-cost'],
      ['map', '功能全貌', 'i-map'],
      ['settings', '设置', 'i-settings']
    ];

    VIEW_CMDS.forEach(function (v) {
      list.push({
        group: '视图命令',
        id: 'view.' + v[0],
        name: '去' + v[1],
        hint: '',
        icon: v[2],
        kind: 'view',
        action: function () { go(v[0]); }
      });
    });

    /* ---------- 主题（视图，不写业务数据） ---------- */
    list.push({
      group: '视图命令',
      id: 'theme.toggle',
      name: '切换深浅主题',
      hint: document.body.dataset.theme === 'light' ? '当前浅色' : '当前深色',
      icon: 'i-moon',
      kind: 'view',
      action: function () { setTheme(document.body.dataset.theme === 'light' ? 'dark' : 'light'); }
    });

    /* ---------- 记录（搜索真实条目） ---------- */
    var records = [];

    // 今天的安排
    todayBlocks().forEach(function (b) {
      records.push({
        group: '记录',
        id: 'item.open',
        name: b.title,
        hint: fmtTime(b.start) + '–' + fmtTime(b.end) + (b.done ? ' · 已完成' : ''),
        icon: 'i-task',
        kind: 'view',
        action: function () { openEditor(b.id); }
      });
    });

    // 收件
    store.inbox.forEach(function (it) {
      records.push({
        group: '记录',
        id: 'inbox.open',
        name: it.text.slice(0, 24),
        hint: '收件 · ' + (SOURCE_META[it.source] ? SOURCE_META[it.source].label : ''),
        icon: 'i-inbox',
        kind: 'view',
        action: function () { openRawDrawer(it, SOURCE_META[it.source] || SOURCE_META.note); }
      });
    });

    // 随记
    store.standalone.notes.forEach(function (n) {
      records.push({
        group: '记录',
        id: 'note.open',
        name: n.title,
        hint: '随记 · ' + (n.date || '').slice(5).replace('-', '/'),
        icon: 'i-note',
        kind: 'view',
        action: function () { openNoteEditor(n.id); }
      });
    });

    // 对象
    Object.keys(OBJECTS).forEach(function (id) {
      records.push({
        group: '记录',
        id: 'object.open',
        name: OBJECTS[id].name,
        hint: '对象 · ' + OBJECTS[id].kind,
        icon: 'i-object',
        kind: 'view',
        action: function () { openObjectDetail(id); }
      });
    });

    return list.concat(records);
  }

  var COMMANDS = [];
  var activeIndex = 0;
  var filtered = [];

  function focusCapture() {
    var inp = $('#capture-input');
    if (!inp) return;
    go('today');
    setTimeout(function () { inp.focus(); }, 120);
  }

  var filtered = COMMANDS.slice();

  function renderPalette(q) {
    var raw = String(q || '');
    var isCommandMode = raw.charAt(0) === '/';
    var query = (isCommandMode ? raw.slice(1) : raw).trim().toLowerCase();

    if (isCommandMode) {
      // 命令模式：只匹配命令（数据 + 视图），不列记录
      var cmdOnly = COMMANDS.filter(function (c) {
        return c.group === '数据命令' || c.group === '视图命令';
      });
      filtered = query
        ? cmdOnly.filter(function (c) {
            return (c.id || '').toLowerCase().indexOf(query) >= 0 ||
                   c.name.toLowerCase().indexOf(query) >= 0;
          })
        : cmdOnly;
    } else {
      // 搜索模式：命令与记录一起搜，名称、提示和命令 id 都能命中
      filtered = query
        ? COMMANDS.filter(function (c) {
            return c.name.toLowerCase().indexOf(query) >= 0 ||
                   (c.hint || '').toLowerCase().indexOf(query) >= 0 ||
                   (c.id || '').toLowerCase().indexOf(query) >= 0;
          })
        : COMMANDS.slice();
    }

    if (!filtered.length) {
      var shown = String(q).replace(/</g, '&lt;');
      palList.innerHTML = isCommandMode
        ? '<div class="palette-empty">没有匹配的命令「' + shown + '」。<br>可用的如 <code>/item.create</code>、<code>/view.today</code></div>'
        : '<div class="palette-empty">没有找到「' + shown + '」。<br>开头加 <kbd>/</kbd> 可以输入命令。</div>';
      return;
    }

    var html = '';
    var lastGroup = null;
    filtered.forEach(function (c, i) {
      if (c.group !== lastGroup) {
        html += '<div class="palette-group">' + c.group + '</div>';
        lastGroup = c.group;
      }
      html += '<button class="palette-item' + (i === activeIndex ? ' is-active' : '') +
        (c.disabled ? ' is-disabled' : '') + '" type="button" data-cmd="' + i + '" data-group="' + c.group + '">' +
        '<svg class="icon icon-sm" aria-hidden="true"><use href="#' + c.icon + '"/></svg>' +
        '<span class="nm">' + esc(c.name) + '</span>' +
        (c.hint ? '<span class="hint">' + esc(c.hint) + '</span>' : '') +
        (c.id && c.group !== '记录' ? '<code class="cmd-id">/' + esc(c.id) + '</code>' : '') +
        '</button>';
    });
    palList.innerHTML = html;
  }

  // mode: 'search'（默认，纯搜索记录）| 'command'（命令模式，输入带 /）
  function openPalette(mode) {
    closePanelsExcept('palette');
    COMMANDS = buildCommands();
    scrim.classList.add('is-open');
    palette.classList.add('is-open');
    palette.dataset.mode = mode === 'command' ? 'command' : 'search';

    if (mode === 'command') {
      palInput.value = '/';
      activeIndex = 0;
      renderPalette('/');
    } else {
      palInput.value = '';
      activeIndex = 0;
      renderPalette('');
    }

    // 占位提示随模式变化
    palInput.placeholder = mode === 'command'
      ? '输入命令，例如 /item.create'
      : '搜索事项、随记、对象…  输入 / 切换命令';

    setTimeout(function () {
      palInput.focus();
      // 命令模式下把光标放到 / 后面
      if (mode === 'command') {
        try { palInput.setSelectionRange(1, 1); } catch (err) {}
      }
    }, 40);
  }

  function closePalette() {
    scrim.classList.remove('is-open');
    palette.classList.remove('is-open');
  }

  function runCommand(idx) {
    var c = filtered[idx];
    if (!c) return;
    if (c.disabled) { showToast(c.name + '：' + (c.hint || '当前不可用')); return; }
    closePalette();
    // 数据命令与视图命令共用同一执行入口，区别只在是否写数据
    if (typeof c.action === 'function') {
      try { c.action(); }
      catch (err) { showToast('执行失败：' + c.name); }
    }
    // 执行后重建命令表，让提示（如条数）反映最新状态
    COMMANDS = buildCommands();
  }

  var paletteOpener = $('#open-palette');
  if (paletteOpener) paletteOpener.addEventListener('click', openPalette);
  var navSearch = $('#nav-search');
  if (navSearch) navSearch.addEventListener('click', openPalette);
  var flowPalette = $('#flow-open-palette');
  if (flowPalette) flowPalette.addEventListener('click', openPalette);
  if (scrim) scrim.addEventListener('click', closePalette);

  if (palInput) {
    palInput.addEventListener('input', function () {
      activeIndex = 0;
      renderPalette(palInput.value);
    });
    palInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIndex = Math.min(activeIndex + 1, filtered.length - 1);
        renderPalette(palInput.value);
        scrollActive();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIndex = Math.max(activeIndex - 1, 0);
        renderPalette(palInput.value);
        scrollActive();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runCommand(activeIndex);
      }
    });
  }

  function scrollActive() {
    var el = palList.querySelector('.is-active');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  if (palList) {
    palList.addEventListener('click', function (e) {
      var item = e.target.closest('[data-cmd]');
      if (item) runCommand(Number(item.dataset.cmd));
    });
  }

  /* ============================================================
     10. 详情抽屉
     ============================================================ */
  var drawer = $('#drawer');
  var drawerTitle = $('#drawer-title');
  var drawerSub = $('#drawer-sub');
  var drawerBody = $('#drawer-body');

  var DRAWERS = {
    task: {
      title: '节点板选型对比表',
      sub: '事项 · 结构建模',
      body:
        '<div class="field"><span class="field-label">截止</span><p class="field-value">今天 · 21:00 前</p></div>' +
        '<div class="field"><span class="field-label">来源</span>' +
          '<div class="field-box">原文来自收件箱：「三种节点的受力、加工成本和重量列出来」，11/8 组内讨论时提到。</div>' +
        '</div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">结构设计竞赛</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>' +
        '<div class="field"><span class="field-label">检查项</span>' +
          '<div class="stage-list">' +
            '<div class="stage-row done"><span class="dot"></span><span class="nm">列出三种节点</span></div>' +
            '<div class="stage-row done"><span class="dot"></span><span class="nm">算受力与重量</span></div>' +
            '<div class="stage-row now"><span class="dot"></span><span class="nm">补加工成本</span><span class="when">进行中</span></div>' +
          '</div>' +
        '</div>'
    },
    course: {
      title: '材料力学 · 第 12 讲',
      sub: '课程 · 第 11 周 周二 08:00–09:40',
      body:
        '<div class="field"><span class="field-label">地点</span><p class="field-value">实验楼 A302</p></div>' +
        '<div class="field"><span class="field-label">教师</span><p class="field-value">王建国</p></div>' +
        '<div class="field"><span class="field-label">本节内容</span><p class="field-value quiet">弯扭组合变形。第 12 讲的三个典型例题是期中重点。</p></div>' +
        '<div class="field"><span class="field-label">相关事项</span>' +
          '<div class="stage-list">' +
            '<div class="stage-row"><span class="dot"></span><span class="nm">第 12 讲复习</span><span class="when">11/15</span></div>' +
            '<div class="stage-row"><span class="dot"></span><span class="nm">借阅的教材归还</span><span class="when">逾期 1 天</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">材料力学</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>'
    },
    inbox: {
      title: '报名表打印后周五 12:00 前交给班长',
      sub: '收件 · 群消息 · 今天 09:14',
      body:
        '<div class="field"><span class="field-label">原文</span>' +
          '<div class="field-box">@所有人 结构设计竞赛报名表打印出来，周五中午前交到班长那。纸质版，别交电子版。</div>' +
        '</div>' +
        '<div class="field"><span class="field-label">已识别</span><p class="field-value">截止：本周五 12:00 · 动作：打印 + 交给班长</p></div>' +
        '<div class="field"><span class="field-label">待确认</span><p class="field-value quiet">「班长」是哪位？联系人里有两位班长，先留空。</p></div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">结构设计竞赛</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>'
    },
    object: {
      title: '结构设计竞赛',
      sub: '对象 · 项目 · 12/06 比赛',
      body:
        '<div class="field"><span class="field-label">阶段</span>' +
          '<div class="stage-list">' +
            '<div class="stage-row done"><span class="dot"></span><span class="nm">报名</span><span class="when">完成</span></div>' +
            '<div class="stage-row done"><span class="dot"></span><span class="nm">组队</span><span class="when">完成</span></div>' +
            '<div class="stage-row now"><span class="dot"></span><span class="nm">设计</span><span class="when">本周</span></div>' +
            '<div class="stage-row"><span class="dot"></span><span class="nm">备赛</span><span class="when">12 月</span></div>' +
            '<div class="stage-row"><span class="dot"></span><span class="nm">比赛</span><span class="when">12/06</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="field"><span class="field-label">相关记录</span><p class="field-value quiet">2 件事项 · 3 篇随记 · 5 篇文献 · 2 个附件</p></div>' +
        '<div class="field"><span class="field-label">联系人</span><p class="field-value">李思远（队长）· 王建国（指导老师）</p></div>'
    },
    cost: {
      title: '专业书三本',
      sub: '账目 · 学习 · 今天 15:20',
      body:
        '<div class="field"><span class="field-label">金额</span><p class="field-value" style="font-size:18px;font-weight:600;letter-spacing:-.02em">−¥168.00</p></div>' +
        '<div class="field"><span class="field-label">类别</span><p class="field-value">学习</p></div>' +
        '<div class="field"><span class="field-label">备注</span><p class="field-value quiet">材料力学、理论力学、结构力学各一本。</p></div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">材料力学</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>'
    },
    member: {
      title: '王建国',
      sub: '联系人 · 老师',
      body:
        '<div class="field"><span class="field-label">联系方式</span><p class="field-value">138****2210</p></div>' +
        '<div class="field"><span class="field-label">关联对象</span><p class="field-value">材料力学 · 结构设计竞赛</p></div>' +
        '<div class="field"><span class="field-label">最近联系</span><p class="field-value quiet">今天 16:00 约见，地点待定。</p></div>'
    },
    file: {
      title: '节点板对比表.xlsx',
      sub: '附件 · 表格 · 38 KB · 今天',
      body:
        '<div class="field"><span class="field-label">预览</span><div class="field-box">表格预览占位：三行节点方案，列为「受力 / 重量 / 加工成本」。</div></div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">结构设计竞赛</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>'
    },
    belonging: {
      title: '借入移动硬盘',
      sub: '物品 · 借还 · 明天到期',
      body:
        '<div class="field"><span class="field-label">期限</span><p class="field-value">11/11 · 明天</p></div>' +
        '<div class="field"><span class="field-label">存放</span><p class="field-value">摄影社器材柜</p></div>' +
        '<div class="field"><span class="field-label">备注</span><p class="field-value quiet">归还前核对线材，缺一根 USB-C 线。</p></div>' +
        '<div class="field"><span class="field-label">处理步骤</span>' +
          '<div class="stage-list">' +
            '<div class="stage-row done"><span class="dot"></span><span class="nm">核对物品与借还对象</span></div>' +
            '<div class="stage-row now"><span class="dot"></span><span class="nm">完成交接</span><span class="when">今天</span></div>' +
            '<div class="stage-row"><span class="dot"></span><span class="nm">确认对方收到</span></div>' +
          '</div>' +
        '</div>'
    },
    ref: {
      title: '薄壁构件的屈曲与节点设计',
      sub: '文献 · 待读',
      body:
        '<div class="field"><span class="field-label">来源</span><p class="field-value">结构工程学报 · 2025 · 第 12 期</p></div>' +
        '<div class="field"><span class="field-label">笔记</span><div class="field-box">第 3 节对比了铝合金和钢的节点成本，结论和我的对比表方向一致，可以直接引用数据。</div></div>' +
        '<div class="field"><span class="field-label">关联对象</span>' +
          '<button class="link-row" type="button" data-nav="objects"><span class="nm">结构设计竞赛</span><svg class="icon icon-xs arrow" aria-hidden="true"><use href="#i-chev-right"/></svg></button>' +
        '</div>'
    }
  };

  function openDrawer(kind, overrideTitle) {
    closePanelsExcept('drawer');
    var d = DRAWERS[kind] || DRAWERS.task;
    drawerTitle.textContent = overrideTitle || d.title;
    drawerSub.textContent = d.sub;
    drawerBody.innerHTML = d.body;
    drawer.classList.add('is-open');
    drawerBody.scrollTop = 0;
  }

  function closeDrawer() {
    drawer.classList.remove('is-open');
  }

  // 通用详情：只处理「不在今天时间线里」的 data-open-drawer
  // 时间线里的卡片由 openEditor 接管（见下方写操作区）
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('[data-open-drawer]');
    if (!trigger) return;
    // 时间线卡片交给编辑器；勾选按钮完全忽略
    if (trigger.closest('#timeline-body')) return;
    if (e.target.closest('[data-toggle-block]')) return;
    openDrawer(trigger.dataset.openDrawer);
  });

  var drawerClose = $('#drawer-close');
  if (drawerClose) drawerClose.addEventListener('click', closeDrawer);

  /* ============================================================
     11. 助手停靠
     ============================================================ */
  var dock = $('#dock');

  function toggleDock(force) {
    var open = typeof force === 'boolean' ? force : !dock.classList.contains('is-open');
    if (open) closePanelsExcept('dock');
    dock.classList.toggle('is-open', open);
    var btn = $('#btn-assistant');
    if (btn) btn.classList.toggle('is-on', open);
  }

  var assistantBtn = $('#btn-assistant');
  if (assistantBtn) assistantBtn.addEventListener('click', function () { toggleDock(); });
  var navAssistant = $('#nav-assistant');
  if (navAssistant) navAssistant.addEventListener('click', function () { toggleDock(true); });
  var flowDock = $('#flow-open-dock');
  if (flowDock) flowDock.addEventListener('click', function () { toggleDock(true); });
  var dockClose = $('#dock-close');
  if (dockClose) dockClose.addEventListener('click', function () { toggleDock(false); });

  /* ============================================================
     12. 键盘：Esc / / / N
     ============================================================ */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (palette.classList.contains('is-open')) { closePalette(); return; }
      if (drawer.classList.contains('is-open')) { closeDrawer(); return; }
      if (rail.classList.contains('is-open')) { rail.classList.remove('is-open'); return; }
      if (dock.classList.contains('is-open')) { toggleDock(false); return; }
    }

    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

    // Enter：打开搜索面板
    if (e.key === 'Enter' && !typing && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      var palOpen = palette && palette.classList.contains('is-open');
      if (!palOpen) {
        e.preventDefault();
        openPalette('search');
        return;
      }
    }

    // /：打开面板；列表里命令与记录同列，继续输入 / 才切到命令模式
    if (e.key === '/' && !typing) {
      e.preventDefault();
      openPalette('search');
    }

    if ((e.key === 'n' || e.key === 'N') && !typing && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      showToast('新建事项（示例）');
    }

    if (e.key === 'Escape' && dock.classList.contains('is-open') === false && drawer.classList.contains('is-open') === false) {
      // no-op
    }
  });

  /* ============================================================
     13. 助手输入框自动撑高
     ============================================================ */
  $$('.dock-input textarea').forEach(function (ta) {
    ta.addEventListener('input', function () {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 90) + 'px';
    });
  });

  /* ============================================================
     14. 全貌页的工具卡快捷入口
     ============================================================ */
  var featSearch = $('#feat-search');
  if (featSearch) featSearch.addEventListener('click', openPalette);
  var featAssistant = $('#feat-assistant');
  if (featAssistant) featAssistant.addEventListener('click', function () { toggleDock(true); });

  /* ============================================================
     15. 详情抽屉里的联动按钮（跳到别的页面时顺手关掉抽屉）
     ============================================================ */
  drawerBody.addEventListener('click', function (e) {
    if (e.target.closest('[data-nav]')) closeDrawer();
  });

  /* ============================================================
     16. 对象栏：常驻上下文选择器
     契约：选中对象 = 给当前页加一层筛选，不是跳页。
          正文顶部出现作用域条，随时可清除。
     ============================================================ */
  // 对象表：名称/颜色/类别来自 store.objects，条数实时算
  var OBJECTS = {};
  (function buildObjects() {
    Object.keys(store.objects).forEach(function (id) {
      var m = store.objects[id];
      OBJECTS[id] = {
        name: m.name,
        color: m.color,
        kind: m.kind,
        get count() { return objectTodoCount(id); }
      };
    });
  })();

  var objsPanel = $('#objs');
  var objsList = $('#objs-list');
  var scopeBar = $('#scope-bar');
  var activeObj = null;

  /* ============================================================
     今天页：从 store 真实渲染
     ============================================================ */

  var KIND_META = {
    course:   { label: '课程', color: '#5b6ee8' },
    project:  { label: '竞赛', color: '#e0952a' },
    club:     { label: '社团', color: '#22a3ad' },
    life:     { label: '日常', color: '#28a06a' },
    deadline: { label: '截止', color: '#e0596f' }
  };

  function kindOf(block) {
    return KIND_META[block.type || block.kind] || KIND_META.life;
  }

  // 课表模板本身不存对象 id；同名对象存在时按名称关联，用于筛选淡化
  function objectIdForName(name) {
    var ids = Object.keys(OBJECTS);
    for (var i = 0; i < ids.length; i++) {
      if (OBJECTS[ids[i]].name === name) return ids[i];
    }
    return '';
  }


  // 演示日的"现在"（14:32）
  var NOW_MIN = 14 * 60 + 32;

  function segmentOf(start) {
    if (start < 12 * 60) return '上午';
    if (start < 18 * 60) return '下午';
    return '晚上';
  }

  function renderToday() {
    var host = $('#timeline-body');
    if (!host) return;

    // 决定 #11：今天页不认识具体数据源，只问聚合口要条目。
    // 当前演示周为第 11 周，演示日为周四（day 3）。
    var blocks = collectToday(3, 11 + courseWeekOffset);

    // 决定 #1：对象是「滤镜」不是「开关」——
    // 全部渲染，由 applyScope 淡化不相关项，而不是把它们藏起来。
    var visible = blocks;

    if (!visible.length) {
      host.innerHTML =
        '<div style="padding:32px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        (activeObj ? '这个对象今天没有安排' : '今天还没有安排') +
        '</div>';
      updateTodaySummary(blocks, visible);
      renderTodayTodos();
      return;
    }

    var html = '';
    var currentSeg = null;

    visible.forEach(function (b) {
      var seg = segmentOf(b.start);
      if (seg !== currentSeg) {
        if (currentSeg !== null) html += '</ul>';
        html += '<div class="tl-group">' + seg + '</div>';

        // 下午段插入"现在"线
        if (seg === '下午' && b.start <= NOW_MIN) {
          html += '<div class="now-line"><i></i>现在 ' + fmtTime(NOW_MIN) + '</div>';
        }
        html += '<ul class="tl-list">';
        currentSeg = seg;
      }

      var k = kindOf(b);
      var blockId = b.refId || b.id || '';
      var primaryObj = (b.objectIds && b.objectIds[0]) || null;
      var color = primaryObj && OBJECTS[primaryObj] ? OBJECTS[primaryObj].color : k.color;
      var isNow = !b.done && b.start <= NOW_MIN && b.end >= NOW_MIN;
      var belongAttr = (b.objectIds || []).join(' ');

      html += '<li class="tl-item" style="--c:' + color + '" data-block="' + esc(blockId) + '">' +
        '<div class="tl-time">' + fmtTime(b.start) + '<span>' + fmtTime(b.end) + '</span></div>' +
        '<div class="tl-rail"><i></i></div>' +
        '<article class="tl-card' + (isNow ? ' is-now' : '') + (b.done ? ' is-done' : '') + '"' +
          ' data-open-drawer="task" data-belong="' + esc(belongAttr) + '"' +
          ' data-source="' + esc(b.source || 'blocks') + '">' +
          '<div class="tl-top">' +
            '<button class="tl-check' + (b.done ? ' is-done' : '') + '" type="button"' +
              ' data-toggle-block="' + esc(blockId) + '"' +
              ' aria-label="' + (b.done ? '标记未完成' : '标记完成') + '"' +
              ' aria-pressed="' + (b.done ? 'true' : 'false') + '">' +
              (b.done ? '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-check"/></svg>' : '') +
            '</button>' +
            '<span class="tl-kind">' + (b.source === 'courses' ? '课表' : (b.source === 'belongings' ? '期限' : k.label)) + '</span>' +
            '<h3 class="tl-title">' + esc(b.title) + '</h3>' +
            '<div class="tl-flag">' +
              (isNow ? '<b>进行中</b>' : (b.done ? '<b>已完成</b>' : (b.alarm ? '<b class="warn">待提醒</b>' : ''))) +
            '</div>' +
          '</div>' +
          (b.place ? '<p class="tl-meta"><span>' + esc(b.place) + '</span></p>' : '') +
        '</article>' +
      '</li>';
    });

    if (currentSeg !== null) html += '</ul>';

    // 已完成折叠
    var doneCount = blocks.filter(function (b) { return b.done; }).length;
    if (doneCount > 0) {
      html += '<button class="done-fold" type="button" data-toggle-done>' +
        '<svg class="icon icon-xs" aria-hidden="true" style="transform:rotate(-90deg)"><use href="#i-chev-down"/></svg>' +
        '已完成 ' + doneCount + ' 件</button>';
    }

    host.innerHTML = html;
    updateTodaySummary(blocks, visible);
    renderTodayTodos();
    applyScope();
  }

  function updateTodaySummary(all, visible) {
    var note = $('#tl-note');
    if (note) {
      note.textContent = activeObj
        ? '只看 ' + (OBJECTS[activeObj] ? OBJECTS[activeObj].name : '') + ' · ' + visible.length + ' 条'
        : '按时间排列';
    }
    var sum = $('#today-summary') || $('[data-today-summary]');
    if (sum) {
      var done = all.filter(function (b) { return b.done; }).length;
      sum.textContent = all.length + ' 件安排 · ' + done + ' 件已完成';
    }
  }

  
  function renderScope() {
    if (!activeObj) { scopeBar.innerHTML = ''; return; }
    var o = OBJECTS[activeObj];
    var view = document.querySelector('[data-view][data-active]');
    var visible = function (sel) {
      return view ? Array.prototype.filter.call(view.querySelectorAll(sel), function (n) {
        // 侧栏的「按对象 / 最近到期」只是主列表的摘要，不重复计数
        return n.getClientRects().length > 0 && !n.closest('aside.stack');
      }) : [];
    };
    var targets = visible('[data-belong]');
    var focused = visible('[data-belong].is-focused');
    var countTxt = targets.length
      ? (focused.length > 0 ? '当前页 ' + focused.length + ' 条' : '当前页没有相关记录')
      : '';

    scopeBar.innerHTML =
      '<div class="scope-bar" style="--c:' + o.color + '">' +
        '<span class="s-dot"></span>' +
        '<span class="s-txt">只看 <b>' + o.name + '</b>' +
          ' <span class="s-count">' + o.kind + (countTxt ? ' · ' + countTxt : '') + '</span>' +
        '</span>' +
        '<span class="spacer"></span>' +
        '<button class="s-clear" type="button" data-clear-obj>' +
          '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-close"/></svg>清除筛选' +
        '</button>' +
      '</div>';
  }

  function applyScope() {
    $$('[data-belong]').forEach(function (n) {
      n.classList.remove('is-dimmed', 'is-focused', 'scope-target');
      if (!activeObj) return;
      n.classList.add('scope-target');
      // 支持一条记录挂多个对象（空格分隔）
      var ids = String(n.dataset.belong || '').split(/\s+/).filter(Boolean);
      n.classList.add(ids.indexOf(activeObj) >= 0 ? 'is-focused' : 'is-dimmed');
    });
  }

  function setObject(key) {
    activeObj = (activeObj === key) ? null : key;

    $$('.obj-item', objsList).forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.obj === activeObj);
    });

    document.body.classList.toggle('has-scope', !!activeObj);
    if (activeObj) document.body.dataset.scope = activeObj;
    else delete document.body.dataset.scope;

    // 顺序很重要：先重渲染（会重建 DOM），再应用筛选样式，
    // 否则新生成的节点没有 is-dimmed/is-focused。
    renderToday();
    applyScope();
    renderScope();
    syncTrigger();
    renderObjectRail();

    if (activeObj) showToast('已筛选：' + OBJECTS[activeObj].name);
  }

  /* ---------- 手机浮胶囊：同步显示 ---------- */
  var capsule = $('#objs-capsule');
  var capsuleName = $('#objs-capsule-name');
  var objsX = $('#objs-x');

  function syncTrigger() {
    if (!capsule) return;
    if (activeObj) {
      var o = OBJECTS[activeObj];
      objsPanel.classList.add('is-scoped');
      objsPanel.style.setProperty('--c', o.color);
      capsuleName.textContent = o.name;
    } else {
      objsPanel.classList.remove('is-scoped');
      objsPanel.style.removeProperty('--c');
      capsuleName.textContent = '全部';
    }
  }

  /* ---------- 手机：拖动胶囊 ---------- */
  var dragState = null;
  var pos = { x: 0, y: 0 };
  var hasMoved = false;
  var lastPointerUpAt = 0;
  var captured = false;

  function viewportClamp(x, y) {
    var rect = capsule.getBoundingClientRect();
    var w = rect.width, h = rect.height;
    var maxX = window.innerWidth - w - 8;
    var maxY = window.innerHeight - h - 8;
    return {
      x: Math.min(Math.max(x, 8), Math.max(8, maxX)),
      y: Math.min(Math.max(y, 8), Math.max(8, maxY))
    };
  }

  function applyPos() {
    objsPanel.style.setProperty('--x', pos.x + 'px');
    objsPanel.style.setProperty('--y', pos.y + 'px');
  }

  function defaultPos() {
    // 默认停靠右下角，避开底部安全区。
    // 首次渲染时 getBoundingClientRect 可能为 0，用固定值兜底。
    var rect = capsule.getBoundingClientRect();
    var w = rect.width > 20 ? rect.width : 120;
    var h = rect.height > 10 ? rect.height : 38;
    return viewportClamp(
      window.innerWidth - w - 16,
      window.innerHeight - h - 88
    );
  }

  if (capsule) {
    /* ============================================================
       胶囊交互：拖动 + 点击
       ============================================================
       关键修复（2026-11-25）：
         · pointerup 改到 document 上监听 —— 原来只绑在胶囊上，
           按下后鼠标稍微移出胶囊边界，抬起事件就丢了，
           导致"拖动可以、点击没反应"
         · 阈值 10px，轻点不会被判成拖动
         · 轻点即打开，不依赖 click 事件
       ============================================================ */

    var DRAG_THRESHOLD = 10;
    var pointerDownAt = 0;

    capsule.addEventListener('pointerdown', function (e) {
      if (e.target.closest('#objs-x')) return;
      if (window.matchMedia('(min-width: 1001px)').matches) return;
      if (dragState) return;   // 已有进行中的拖动

      hasMoved = false;
      captured = false;
      pointerDownAt = Date.now();
      dragState = {
        startX: e.clientX, startY: e.clientY,
        originX: pos.x, originY: pos.y,
        id: e.pointerId
      };
    });

    // 移动：窗口级监听（拖动中可能移出胶囊）
    document.addEventListener('pointermove', function (e) {
      if (!dragState) return;
      var dx = e.clientX - dragState.startX;
      var dy = e.clientY - dragState.startY;

      if (!hasMoved) {
        if (Math.abs(dx) <= DRAG_THRESHOLD && Math.abs(dy) <= DRAG_THRESHOLD) return;
        hasMoved = true;
        userMoved = true;
        objsPanel.classList.add('is-dragging');
        if (!captured) {
          try { capsule.setPointerCapture(dragState.id); captured = true; } catch (err) {}
        }
      }

      var next = viewportClamp(dragState.originX + dx, dragState.originY + dy);
      pos = next;
      applyPos();
    }, { passive: true });

    // 抬起：窗口级监听 —— 这是关键，保证一定能收到
    document.addEventListener('pointerup', function (e) {
      if (!dragState) return;
      finishPointer();
    });

    document.addEventListener('pointercancel', function () {
      if (!dragState) return;
      objsPanel.classList.remove('is-dragging');
      dragState = null;
      hasMoved = false;
      captured = false;
    });

    function finishPointer() {
      var moved = hasMoved;
      var held = Date.now() - pointerDownAt;

      objsPanel.classList.remove('is-dragging');
      if (captured && dragState) {
        try { capsule.releasePointerCapture(dragState.id); } catch (err) {}
      }
      captured = false;
      dragState = null;
      hasMoved = false;
      lastPointerUpAt = Date.now();

      // 没拖动 → 打开抽屉（不论按了多久）
      if (!moved) openSheet();
    }

    // 键盘
    capsule.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openSheet();
      }
    });

    // 兜底：click 也能打开（如果 pointer 链路完全失效）
    capsule.addEventListener('click', function (e) {
      if (e.target.closest('#objs-x')) return;
      if (window.matchMedia('(min-width: 1001px)').matches) return;
      if (Date.now() - lastPointerUpAt < 500) return;
      if (!document.getElementById('obj-sheet')) return;
      openSheet();
    });
  }

  if (objsX) {
    objsX.addEventListener('click', function (e) {
      e.stopPropagation();
      if (activeObj) setObject(activeObj);   // 传当前值 = 取消
    });
  }

  /* ---------- 手机：对象选择面板 ---------- */
  var sheet = $('#obj-sheet');
  var sheetBackdrop = $('#obj-sheet-backdrop');
  var sheetGrid = $('#obj-sheet-grid');
  var sheetCount = $('#obj-sheet-count');

  function renderSheet() {
    if (!sheetGrid) return;
    var html = '';

    // 第一格：不进任何对象（默认状态）
    html += '<button class="obj-card is-all' + (activeObj ? '' : ' is-active') + '" type="button" data-sheet-obj="">' +
      '<span class="oc-name">不进任何对象</span>' +
      '<span class="oc-n" style="margin-left:auto">' + (activeObj ? '点此退出' : '当前') + '</span>' +
      '</button>';

    Object.keys(OBJECTS).forEach(function (key) {
      var o = OBJECTS[key];
      html += '<button class="obj-card' + (activeObj === key ? ' is-active' : '') + '" type="button" data-sheet-obj="' + key + '" style="--c:' + o.color + '">' +
        '<span class="oc-top"><span class="oc-dot"></span><span class="oc-kind">' + o.kind + '</span></span>' +
        '<span class="oc-name">' + o.name + '</span>' +
        '<span class="oc-n">' + o.count + ' 条待办</span>' +
        '</button>';
    });

    sheetGrid.innerHTML = html;
    if (sheetCount) sheetCount.textContent = Object.keys(OBJECTS).length + ' 个';
  }

  function openSheet() {
    if (window.matchMedia('(min-width: 1001px)').matches) return;
    closePanelsExcept('sheet');
    renderSheet();
    sheet.classList.add('is-open');
    sheetBackdrop.classList.add('is-open');
    if (capsule) capsule.setAttribute('aria-expanded', 'true');
  }

  function closeSheet() {
    sheet.classList.remove('is-open');
    sheetBackdrop.classList.remove('is-open');
    if (capsule) capsule.setAttribute('aria-expanded', 'false');
  }

  if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeSheet);
  var sheetClose = $('#obj-sheet-close');
  if (sheetClose) sheetClose.addEventListener('click', closeSheet);
  var sheetDone = $('#obj-sheet-done');
  if (sheetDone) sheetDone.addEventListener('click', closeSheet);

  if (sheetGrid) {
    sheetGrid.addEventListener('click', function (e) {
      var card = e.target.closest('[data-sheet-obj]');
      if (!card) return;
      var key = card.dataset.sheetObj;
      if (!key) {
        // 「不进任何对象」：有筛选就退出，没有就保持
        if (activeObj) setObject(activeObj);
      } else if (key === activeObj) {
        // 再点一次同一个 = 退出该对象
        setObject(key);
      } else {
        activeObj = null;          // 先清空，确保切换生效
        setObject(key);
      }
      renderSheet();
      setTimeout(closeSheet, 140);
    });
  }

  if (objsList) {
    objsList.addEventListener('click', function (e) {
      var item = e.target.closest('[data-obj]');
      if (item) setObject(item.dataset.obj);
    });
  }

  var objsClear = $('#objs-clear');
  if (objsClear) objsClear.addEventListener('click', function () { setObject(activeObj); });

  scopeBar.addEventListener('click', function (e) {
    if (e.target.closest('[data-clear-obj]')) setObject(activeObj);
  });

  // 收起 / 展开
  var objsCollapse = $('#objs-collapse');
  if (objsCollapse) {
    objsCollapse.addEventListener('click', function () {
      var collapsed = objsPanel.classList.toggle('is-collapsed');
      objsCollapse.setAttribute('aria-label', collapsed ? '展开对象栏' : '收起对象栏');
      objsCollapse.querySelector('use').setAttribute('href', collapsed ? '#i-chev-right' : '#i-chev-left');
    });
  }

  // 切页后更新作用域条的计数与筛选
  var _go = go;
  go = function (name, opts) {
    _go(name, opts);
    if (name === 'today') renderToday();
    if (name === 'inbox') renderInbox();
    if (name === 'courses') renderCourses();
    if (name === 'calendar') renderCalendar();
    if (name === 'objects') renderObjects();
    if (name === 'notes') renderNotes();
    if (name === 'costs') renderCosts();
    if (name === 'expense-analysis') renderExpenseAnalysis();
    if (name === 'tasks') renderTasks();
    if (name === 'review') renderReview();
    if (name === 'members') renderMembers();
    if (name === 'files') renderFiles();
    applyScope();
    renderScope();
    syncNavBadges();
  };
  // 重新绑定 data-nav（原来绑在 document 上，go 被替换后仍走新实现）
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-nav]');
    if (t) renderScope();
  });

  // Esc 关闭对象抽屉
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheet.classList.contains('is-open')) {
      closeSheet();
      e.stopPropagation();
    }
  }, true);

  // 是否已经摆过默认位置（用户手动拖过后就不再自动摆）
  var posInitialized = false;
  var userMoved = false;

  // 转屏 / 跨断点：重新夹取胶囊位置
  window.addEventListener('resize', function () {
    syncTrigger();
    renderSheet();
    if (window.matchMedia('(min-width: 1001px)').matches) return;

    if (!posInitialized || !userMoved) {
      // 从未定位过，或用户没手动拖过：回到默认右下角
      pos = defaultPos();
      posInitialized = true;
    } else {
      pos = viewportClamp(pos.x, pos.y);
    }
    applyPos();
  });

  /* ============================================================
     19. 收件箱：从 store.inbox 渲染，可转成事项
     ============================================================ */

  var SOURCE_META = {
    chat:  { label: '群消息', color: '#e0596f' },
    email: { label: '邮件',   color: '#9a6bf0' },
    voice: { label: '语音',   color: '#22a3ad' },
    web:   { label: '网页',   color: '#e0952a' },
    photo: { label: '拍照',   color: '#28a06a' },
    note:  { label: '收件',   color: '#5b6ee8' }
  };

  /* ============================================================
     18. 课表：从 store.courses 生成真实网格
     ============================================================ */



  var TODAY_INDEX = 3;
  var courseWeekOffset = 0;

  function courseWeekDates() {
    var start = addDaysISO(ANCHOR_ISO, courseWeekOffset * 7);
    return WEEKDAYS.map(function (_, i) { return dateLabel(addDaysISO(start, i)); });
  }

  /* ---------- 重叠课程分道（移植桌面端思路） ---------- */
  function groupCourseLanes(courses) {
    var ordered = courses.map(function (c) {
      return { c: c, start: Math.max(1, c.start || 1), end: Math.max(c.start || 1, c.end || 1) };
    }).sort(function (a, b) { return a.start - b.start || a.end - b.end; });

    var groups = [];
    ordered.forEach(function (item) {
      var g = groups[groups.length - 1];
      if (!g || item.start > g.end) {
        g = { start: item.start, end: item.end, lanes: [], items: [] };
        groups.push(g);
      }
      var lane = -1;
      for (var i = 0; i < g.lanes.length; i++) {
        if (g.lanes[i] < item.start) { lane = i; break; }
      }
      if (lane < 0) lane = g.lanes.length;
      g.lanes[lane] = item.end;
      g.end = Math.max(g.end, item.end);
      item.lane = lane;
      g.items.push(item);
    });

    return groups.map(function (g) {
      g.laneCount = g.lanes.length;
      return g;
    });
  }

  /* ---------- 课表：周视图 ---------- */
  var courseViewMode = 'week';   // 'week' | 'day' | 'overview'

  function renderCourses() {
    var week = 11 + courseWeekOffset;
    var weekDates = courseWeekDates();

    var active = store.courses.filter(function (c) {
      return week >= (c.weekFrom || 1) && week <= (c.weekTo || 16);
    });

    /* ---------- 表头 ---------- */
    var head = document.getElementById('course-grid-head');
    if (head) {
      var cols = '52px repeat(7, minmax(0, 1fr))';
      head.style.gridTemplateColumns = cols;
      var hh = '<div>节次</div>';
      for (var d = 0; d < 7; d++) {
        var isToday = (courseWeekOffset === 0 && d === TODAY_INDEX);
        var isWeekend = d >= 5;
        hh += '<div class="' + (isToday ? 'ch-today ' : '') + (isWeekend ? 'ch-weekend' : '') + '">' +
          WEEKDAYS[d].replace('周', '周') + (isToday ? ' · 今天' : '') +
          '<span class="ch-sub">' + weekDates[d] + '</span></div>';
      }
      head.innerHTML = hh;
    }

    /* ---------- 内容 ---------- */
    var host = document.getElementById('tt-grid');
    if (host) {
      host.style.gridTemplateColumns = '52px repeat(7, minmax(0, 1fr))';

      // 按天分组，算出每天的分道分组
      var byDay = {};
      active.forEach(function (c) {
        (byDay[c.day] = byDay[c.day] || []).push(c);
      });
      var groupsByDay = {};
      Object.keys(byDay).forEach(function (d) {
        groupsByDay[d] = groupCourseLanes(byDay[d]);
      });

      // 建立「天:节」→ 课程卡 的映射
      var placed = {};
      Object.keys(groupsByDay).forEach(function (d) {
        groupsByDay[d].forEach(function (g) {
          g.items.forEach(function (it) {
            var key = d + ':' + it.start;
            placed[key] = {
              course: it.c,
              span: it.end - it.start + 1,
              lane: it.lane,
              laneCount: g.laneCount
            };
          });
        });
      });

      var html = '';
      var covered = {};

      PERIODS.forEach(function (p, rowIdx) {
        var row = rowIdx + 2;   // 第 1 行是表头（但我们用独立表头，所以从 1 开始）
        row = rowIdx + 1;

        // 节次列
        html += '<div class="cg-period" style="grid-row:' + row + ';grid-column:1">' +
          '<b>' + p.n + '</b>' +
          '<span>' + fmtTime(p.start) + '</span>' +
          '<span>' + fmtTime(p.end) + '</span>' +
        '</div>';

        for (var d = 0; d < 7; d++) {
          if (covered[d + ':' + p.n]) continue;

          var isTodayCol = (courseWeekOffset === 0 && d === TODAY_INDEX);
          var isWeekendCol = d >= 5;
          var cellCls = 'cg-cell' + (d === 0 ? ' is-first' : '') +
            (isTodayCol ? ' is-today' : '') + (isWeekendCol ? ' is-weekend' : '');

          var hit = placed[d + ':' + p.n];
          if (hit) {
            for (var k = 1; k < hit.span; k++) covered[d + ':' + (p.n + k)] = true;

            var color = COURSE_COLOR[hit.course.color] || '#5b6ee8';
            var laneW = 100 / hit.laneCount;
            var leftPct = laneW * hit.lane;

            var isNow = (courseWeekOffset === 0 && d === TODAY_INDEX &&
                         NOW_MIN >= p.start && NOW_MIN <= PERIODS[Math.min(p.n + hit.span - 2, PERIODS.length - 1)].end);

            html += '<div class="' + cellCls + '" style="grid-row:' + row + ' / span ' + hit.span +
              ';grid-column:' + (d + 2) + '">' +
              '<div class="cg-course' + (isNow ? ' is-now' : '') + '" style="--c:' + color +
                ';left:' + leftPct + '%;width:calc(' + laneW + '% - 6px)"' +
                ' data-course="' + esc(hit.course.id) + '"' +
                ' data-belong="' + esc(objectIdForName(hit.course.name)) + '">' +
                '<b>' + esc(hit.course.name) + '</b>' +
                (hit.course.teacher ? '<span class="cg-meta">教师：' + esc(hit.course.teacher) + '</span>' : '') +
                (hit.course.room ? '<span class="cg-meta is-room">' + esc(hit.course.room) + '</span>' : '') +
                '<span class="cg-meta">节次：第 ' + hit.course.start + '-' + hit.course.end + ' 节</span>' +
              '</div>' +
            '</div>';
          } else {
            html += '<div class="' + cellCls + ' is-empty" style="grid-row:' + row +
              ';grid-column:' + (d + 2) + '" data-add-day="' + d + '" data-add-period="' + p.n + '"></div>';
          }
        }
      });

      host.innerHTML = html;
    }

    /* ---------- 头部信息 ---------- */
    var nameEl = document.getElementById('course-name');
    if (nameEl) nameEl.textContent = (store.courseConfig && store.courseConfig.name) || '课表';

    var metaEl = document.getElementById('course-meta');
    if (metaEl) {
      var names = {};
      active.forEach(function (c) { names[c.name] = true; });
      metaEl.textContent = '共 ' + ((store.courseConfig && store.courseConfig.weeks) || 16) +
        ' 周 · ' + Object.keys(names).length + ' 门课程';
    }

    var weekEl = document.getElementById('course-week');
    if (weekEl) weekEl.textContent = '第 ' + week + ' 周';

    var noteEl = document.getElementById('course-week-note');
    if (noteEl) {
      var isCurrentWeek = courseWeekOffset === 0;
      noteEl.textContent = isCurrentWeek ? '正在查看本周' : '回到本周';
      noteEl.classList.toggle('is-linked', !isCurrentWeek);
      if (isCurrentWeek) {
        noteEl.removeAttribute('data-week-now');
        noteEl.removeAttribute('role');
        noteEl.removeAttribute('tabindex');
      } else {
        noteEl.setAttribute('data-week-now', '1');
        noteEl.setAttribute('role', 'button');
        noteEl.setAttribute('tabindex', '0');
      }
    }

    var statsEl = document.getElementById('course-stats');
    if (statsEl) {
      var uniq = {};
      active.forEach(function (c) { uniq[c.name] = true; });
      statsEl.textContent = active.length + ' 次课 · 共 ' + Object.keys(uniq).length + ' 门课程';
    }

    var pickEl = document.querySelector('.course-week-pick');
    if (pickEl) pickEl.innerHTML = '第 ' + week + ' 周<svg class="icon icon-xs" aria-hidden="true"><use href="#i-chev-down"/></svg>';

    renderCourseDayView();
    renderUnplaced();
    renderCourseOverview();
    applyCourseView();
    syncTimetableScroll();
    applyScope();
  }

  /* ---------- 表头与内容横向滚动同步 ---------- */
  function syncTimetableScroll() {
    var head = document.getElementById('course-grid-head');
    var scroll = document.querySelector('.course-grid-scroll');
    if (!head || !scroll) return;
    if (head.dataset.scrollBound) return;
    head.dataset.scrollBound = '1';
    scroll.addEventListener('scroll', function () {
      head.scrollLeft = scroll.scrollLeft;
    }, { passive: true });
  }

  /* ---------- 视图切换 ---------- */
  function applyCourseView() {
    var overview = document.getElementById('course-overview');
    var weekWrap = document.getElementById('course-week-wrap');
    var dayWrap = document.getElementById('course-day-wrap');
    if (!weekWrap || !dayWrap) return;

    var mode = courseViewMode;
    if (overview) overview.hidden = mode !== 'overview';
    weekWrap.hidden = mode !== 'week';
    dayWrap.hidden = mode !== 'day';

    if (mode === 'overview') renderCourseOverview();

    document.querySelectorAll('[data-course-view]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.courseView === courseViewMode));
    });

    // 切到日视图时重建内容（隐藏状态下 innerHTML 仍可写，但尺寸为 0，
    // 某些浏览器会跳过布局；显式再渲染一次最稳妥）
    if (mode === 'day') {
      try { renderCourseDayView(); } catch (e) {}
    }
  }

  document.addEventListener('click', function (e) {
    var v = e.target.closest('[data-course-view]');
    if (!v) return;
    courseViewMode = v.dataset.courseView;
    applyCourseView();
  });

  /* ---------- 待安排课程 ---------- */
  function renderUnplaced() {
    var box = document.getElementById('course-unplaced');
    var list = document.getElementById('unplaced-list');
    var cnt = document.getElementById('unplaced-count');
    if (!box || !list) return;

    var unplaced = (store.unplacedCourses || []);
    if (!unplaced.length) { box.hidden = true; return; }

    box.hidden = false;
    if (cnt) cnt.textContent = unplaced.length;
    list.innerHTML = unplaced.map(function (c) {
      return '<div class="row">' +
        '<i class="row-line" style="--c:var(--line-strong)"></i>' +
        '<div class="row-body">' +
          '<p class="row-title">' + esc(c.title) + '</p>' +
          '<p class="row-meta"><span>周次：' + esc(c.weekText || '待定') + ' · 星期与节次待定</span></p>' +
          (c.raw ? '<p class="row-desc">原文：' + esc(c.raw) + '</p>' : '') +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ---------- 点空白格添加课程 ---------- */
  document.addEventListener('click', function (e) {
    var cell = e.target.closest('.cg-cell[data-add-day]');
    if (!cell) return;
    e.preventDefault();
    openNewCourse({
      day: parseInt(cell.dataset.addDay, 10),
      start: parseInt(cell.dataset.addPeriod, 10)
    });
  });

  /* ---------- 翻周 ---------- */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-week-now]')) {
      courseWeekOffset = 0;
      renderCourses();
      return;
    }
    if (e.target.closest('[data-week-prev]')) {
      courseWeekOffset = Math.max(-10, courseWeekOffset - 1);
      renderCourses();
      return;
    }
    if (e.target.closest('[data-week-next]')) {
      courseWeekOffset = Math.min(5, courseWeekOffset + 1);
      renderCourses();
      return;
    }
    if (e.target.closest('[data-course-settings]')) {
      e.preventDefault();
      openCourseSettings();
    }
  });

  /* ---------- 窄屏：单日视图 ---------- */
  var courseDayIndex = 3;   // 默认今天（周四）

  function renderCourseDayView() {
    var picker = document.getElementById('tt-daypicker');
    var single = document.getElementById('tt-single');
    if (!picker || !single) return;

    var week = 11 + courseWeekOffset;
    var weekDates = courseWeekDates();

    // 日期选择
    picker.innerHTML = WEEKDAYS.map(function (w, i) {
      var isOn = i === courseDayIndex;
      var isToday = courseWeekOffset === 0 && i === TODAY_INDEX;
      return '<button type="button" class="' + (isOn ? 'is-on ' : '') + (isToday ? 'is-today' : '') +
        '" data-course-day="' + i + '"><b>' + w.replace('周', '') + '</b><span>' +
        weekDates[i].split('/')[1] + '</span></button>';
    }).join('');

    // 当天课程
    var todays = store.courses.filter(function (c) {
      if (c.day !== courseDayIndex) return false;
      if (week < (c.weekFrom || 1) || week > (c.weekTo || 16)) return false;
      return true;
    }).sort(function (a, b) { return a.start - b.start; });

    if (!todays.length) {
      single.innerHTML = '<div class="tt-single-empty">' + WEEKDAYS[courseDayIndex] + '没有课</div>';
      applyScope();
      return;
    }

    var byStart = {};
    todays.forEach(function (c) { byStart[c.start] = c; });
    var covered = {};

    var html = '';
    PERIODS.forEach(function (p) {
      if (covered[p.n]) return;
      var c = byStart[p.n];

      if (!c) {
        html += '<div class="tt-single-row is-empty">' +
          '<div class="tt-single-time"><b>' + fmtTime(p.start) + '</b>' + fmtTime(p.end) + '</div>' +
          '<div class="tt-single-body"></div></div>';
        return;
      }

      var span = Math.max(1, (c.end || p.n) - (c.start || p.n) + 1);
      for (var k = 1; k < span; k++) covered[p.n + k] = true;

      var color = COURSE_COLOR[c.color] || '#5b6ee8';
      var endP = PERIODS[Math.min(p.n + span - 2, PERIODS.length - 1)];
      var isNow = (courseWeekOffset === 0 && courseDayIndex === TODAY_INDEX &&
                   NOW_MIN >= p.start && NOW_MIN <= endP.end);

      html += '<div class="tt-single-row">' +
        '<div class="tt-single-time"><b>' + fmtTime(p.start) + '</b>' + fmtTime(endP.end) + '</div>' +
        '<div class="tt-single-body">' +
          '<div class="tt-single-course' + (isNow ? ' is-now' : '') + '" style="--c:' + color + '"' +
            ' data-course="' + esc(c.id) + '" data-belong="' + esc(objectIdForName(c.name)) + '">' +
            '<b>' + esc(c.name) + '</b>' +
            (c.room || c.teacher ? '<span>' + esc([c.room, c.teacher].filter(Boolean).join(' · ')) + '</span>' : '') +
          '</div>' +
        '</div></div>';
    });

    single.innerHTML = html;
    applyScope();
  }

  // 点日期切换
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-course-day]');
    if (!btn) return;
    courseDayIndex = parseInt(btn.dataset.courseDay, 10);
    renderCourseDayView();
  });

  function updateCourseSummary() {
    var week = 11 + courseWeekOffset;
    var active = store.courses.filter(function (c) {
      return week >= (c.weekFrom || 1) && week <= (c.weekTo || 16);
    });
    var names = {};
    active.forEach(function (c) { names[c.name] = true; });

    var sub = document.querySelector('[data-view="courses"] .pagehead-sub');
    if (sub) {
      sub.innerHTML = '<span>' + esc(store.courseConfig.name || '2026 秋季学期') + '</span>' +
        '<i class="sep-dot"></i><span class="pill">第 ' + week + ' 周</span>' +
        '<i class="sep-dot"></i><span>' + Object.keys(names).length + ' 门课 · 每周 ' + active.length + ' 节</span>';
    }

    var label = document.querySelector('[data-view="courses"] .tt-week .label');
    if (label) label.textContent = '第 ' + week + ' 周';
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-view="courses"] .tt-week .icon-btn');
    if (!btn) return;
    var isPrev = btn.getAttribute('aria-label') === '上一周';
    courseWeekOffset += isPrev ? -1 : 1;
    courseWeekOffset = Math.max(-10, Math.min(5, courseWeekOffset));
    renderCourses();
  });

  document.addEventListener('click', function (e) {
    var block = e.target.closest('[data-course]');
    if (!block) return;
    e.preventDefault();
    e.stopPropagation();
    openCourseEditor(block.dataset.course);
  }, true);

  function openCourseEditor(courseId) {
    var c = store.courses.filter(function (x) { return x.id === courseId; })[0];
    if (!c) return;

    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = c.name;
    if (drawerSub) drawerSub.textContent = '课程 · ' + WEEKDAYS[c.day] + ' 第 ' + c.start + '–' + c.end + ' 节';

    drawerBody.innerHTML =
      '<div class="edit-form">' +
        '<div class="edit-field"><label>课程名称</label><p class="field-value">' + esc(c.name) + '</p></div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label>教师</label><p class="field-value">' + esc(c.teacher || '—') + '</p></div>' +
          '<div class="edit-field"><label>地点</label><p class="field-value">' + esc(c.room || '—') + '</p></div>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label>星期</label><p class="field-value">' + WEEKDAYS[c.day] + '</p></div>' +
          '<div class="edit-field"><label>节次</label><p class="field-value">第 ' + c.start + '–' + c.end + ' 节</p></div>' +
        '</div>' +
        '<div class="edit-field"><label>周次范围</label><p class="field-value">第 ' + (c.weekFrom || 1) + '–' + (c.weekTo || 16) + ' 周</p></div>' +
        '<p class="edit-hint">这门课的作业和安排可以在「事项」里看到，并挂到对应对象下。</p>' +
      '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  /* ============================================================
     19. 日历：从 store.blocks 派生当月
     ============================================================ */

  var CAL_MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
  var CAL_DOW = ['一','二','三','四','五','六','日'];

  var calSelectedISO = DEMO_ISO;   // 日历当前选中的日期（月/周/日视图共用）

  // 演示日 2026-11-12
  var DEMO_YEAR = 2026, DEMO_MONTH = 10; // 0-based，10 = 11月
  var DEMO_DAY = 12;

  function renderCalendar() {
    var host = $('#cal-grid');
    if (!host) return;

    // 日视图本身已经展示当天安排，侧栏只在月视图保留：
    // 「当日日程」和「本月节点」在周 / 日视图下重复且占掉宽度
    var monthOnly = calViewMode === 'month';
    var aside = document.getElementById('cal-aside');
    var layout = document.getElementById('cal-layout');
    if (aside) aside.hidden = !monthOnly;
    if (layout) layout.classList.toggle('is-single', !monthOnly);

    var selected = parseISO(calSelectedISO) || parseISO(DEMO_ISO);
    var base = new Date(selected.getFullYear(), selected.getMonth(), 1);
    var year = base.getFullYear();
    var month = base.getMonth();

    // 表头
    var html = CAL_DOW.map(function (d) {
      return '<div class="cal-dow">' + d + '</div>';
    }).join('');

    // 当月第一天是周几（周一为 0）
    var firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var prevDays = new Date(year, month, 0).getDate();

    // 把 blocks 按日期归组（统一用 ISO 日期，跨月也能对上）
    var byDate = {};
    store.blocks.forEach(function (b) {
      var key = blockDate(b);
      (byDate[key] = byDate[key] || []).push(b);
    });

    var cells = [];
    // 上月补格
    for (var p = firstDow - 1; p >= 0; p--) {
      cells.push({ out: true, num: prevDays - p });
    }
    // 本月
    for (var d = 1; d <= daysInMonth; d++) {
      cells.push({ out: false, num: d, year: year, month: month });
    }
    // 补满一行（末行不足 7 格）以保持高度稳定
    var nextNum = 1;
    while (cells.length % 7 !== 0 || cells.length < 35) {
      cells.push({ out: true, num: nextNum++ });
    }

    cells.forEach(function (cell) {
      if (cell.out) {
        html += '<div class="cal-day out"><span class="cal-num">' + cell.num + '</span></div>';
        return;
      }

      var iso = isoOf(new Date(cell.year, cell.month, cell.num));
      var isToday = iso === DEMO_ISO;
      // 按开始时间排序，避免新建的晚时段被「+N」折叠掉
      var evs = (byDate[iso] || []).slice().sort(function (a, b) { return a.start - b.start; });

      html += '<div class="cal-day' + (isToday ? ' is-today' : '') + (iso === calSelectedISO ? ' is-selected' : '') + '" data-cal-day="' + iso + '">';
      html += '<span class="cal-num">' + cell.num + '</span>';

      if (evs.length) {
        // 每格最多显示 3 条，超出折叠为 +N（原为 2 条，导致新建的排在第 3 位看不到）
        var cap = 3;
        html += '<div class="cal-evs">';
        evs.slice(0, cap).forEach(function (e) {
          var color = e.objectId && OBJECTS[e.objectId] ? OBJECTS[e.objectId].color
                    : (KIND_META[e.kind] || KIND_META.life).color;
          html += '<span class="cal-ev" data-belong="' + esc(e.objectId || '') + '" style="--c:' + color + '">' +
            esc(e.title.slice(0, 6)) + '</span>';
        });
        if (evs.length > cap) {
          var foldedBelong = evs.slice(cap).map(function (e) { return e.objectId || ''; })
            .filter(Boolean).join(' ');
          html += '<span class="cal-ev" data-belong="' + esc(foldedBelong) + '" style="--c:var(--ink-4)">+' +
            (evs.length - cap) + '</span>';
        }
        html += '</div>';
      }

      html += '</div>';
    });

    host.innerHTML = html;

    // 标题随视图变化；翻页统一由顶部两个箭头负责
    var mon = $('#cal-month');
    if (mon) {
      if (calViewMode === 'week') {
        var monday = addDaysISO(calSelectedISO, -weekdayOfISO(calSelectedISO));
        var sunday = addDaysISO(monday, 6);
        var md = parseISO(monday), sd = parseISO(sunday);
        mon.innerHTML = (md.getMonth() + 1) + ' 月 ' + md.getDate() + '–' +
          (sd.getMonth() === md.getMonth() ? sd.getDate() : (sd.getMonth() + 1) + '/' + sd.getDate()) +
          ' 日<span>第 ' + weekNoOfISO(calSelectedISO) + ' 周</span>';
      } else if (calViewMode === 'day') {
        var dd = parseISO(calSelectedISO);
        mon.innerHTML = dd.getFullYear() + ' 年 ' + (dd.getMonth() + 1) + ' 月 ' + dd.getDate() +
          ' 日<span>' + WEEKDAYS[weekdayOfISO(calSelectedISO)] + '</span>';
      } else {
        var sel = parseISO(calSelectedISO);
        var anchor = sel.getMonth() === month ? calSelectedISO : isoOf(new Date(year, month, 1));
        mon.innerHTML = year + ' 年 ' + (month + 1) + ' 月<span>第 ' + weekNoOfISO(anchor) + ' 周</span>';
      }
    }

    var prevBtn = document.querySelector('[data-view="calendar"] [data-cal-step="-1"]');
    var nextBtn = document.querySelector('[data-view="calendar"] [data-cal-step="1"]');
    var prevLabel = calViewMode === 'month' ? '上一月' : (calViewMode === 'week' ? '上一周' : '前一天');
    var nextLabel = calViewMode === 'month' ? '下一月' : (calViewMode === 'week' ? '下一周' : '后一天');
    if (prevBtn) prevBtn.setAttribute('aria-label', prevLabel);
    if (nextBtn) nextBtn.setAttribute('aria-label', nextLabel);

    renderCalDayView();

    var sum = $('#cal-summary');
    if (sum) {
      var total = 0, deadlines = 0;
      cells.forEach(function (c) {
        if (c.out) return;
        var k = isoOf(new Date(c.year, c.month, c.num));
        var list = byDate[k] || [];
        total += list.length;
        list.forEach(function (e) { if (e.kind === 'deadline') deadlines++; });
      });
      sum.innerHTML = '<span>' + (month + 1) + ' 月</span><i class="sep-dot"></i>' +
        '<span>' + total + ' 条安排</span><i class="sep-dot"></i>' +
        '<span>' + deadlines + ' 个截止</span>';
    }

    renderCalendarSide(year, month);
    applyScope();
  }

  function renderCalendarSide(year, month) {
    var d = parseISO(calSelectedISO) || parseISO(DEMO_ISO);
    var title = $('#cal-side-title');
    if (title) title.textContent = (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + WEEKDAYS[weekdayOfISO(calSelectedISO)];

    var host = $('#cal-side-list');
    if (host) {
      var list = blocksOnDate(calSelectedISO).sort(function (a, b) { return a.start - b.start; });
      host.innerHTML = list.length ? list.map(function (b) {
        var ids = itemObjectIds(b);
        return '<div class="row is-clickable" data-task-open="' + esc(b.id) + '"' +
          ' data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
          '<i class="row-line"></i><div class="row-body"><p class="row-title' + (b.done ? ' is-done' : '') + '">' +
          esc(b.title) + '</p><p class="row-meta"><span>' + fmtTime(b.start) + '–' + fmtTime(b.end) + '</span>' +
          (b.place ? '<i class="sep-dot"></i><span>' + esc(b.place) + '</span>' : '') +
          '</p></div></div>';
      }).join('') : '<p class="edit-hint" style="padding:8px 12px">这一天没有安排。</p>';
    }

    var nodes = $('#cal-month-nodes');
    if (nodes) {
      var prefix = year + '-' + pad2(month + 1);
      var monthBlocks = store.blocks.filter(function (b) { return blockDate(b).indexOf(prefix) === 0; })
        .sort(function (a, b) { return blockDate(a).localeCompare(blockDate(b)) || a.start - b.start; });
      var deadlines = monthBlocks.filter(function (b) { return b.kind === 'deadline'; });
      var shown = (deadlines.length ? deadlines : monthBlocks).slice(0, 5);
      nodes.innerHTML = shown.length ? shown.map(function (b) {
        var ids = itemObjectIds(b);
        return '<div class="row is-clickable" data-task-open="' + esc(b.id) + '"' +
          ' data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
          '<i class="row-line"></i><div class="row-body"><p class="row-title">' + esc(b.title) + '</p>' +
          '<p class="row-meta"><span>' + esc(dateLabel(blockDate(b)) + ' ' + fmtTime(b.start)) + '</span>' +
          (ids.length ? '<i class="sep-dot"></i><span>' + esc(ids.map(objNameOf).join(' · ')) + '</span>' : '') +
          '</p></div></div>';
      }).join('') : '<p class="edit-hint" style="padding:8px 12px">这个月没有节点。</p>';
    }
  }

  // 上一页 / 下一页：按当前视图（月 / 周 / 日）推进同一个选中日期
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-view="calendar"] [data-cal-step]');
    if (!btn) return;
    e.preventDefault();
    var dir = parseInt(btn.dataset.calStep, 10) || 1;
    var d = parseISO(calSelectedISO) || parseISO(DEMO_ISO);

    if (calViewMode === 'month') {
      var day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
      var maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, maxDay));
      calSelectedISO = isoOf(d);
    } else if (calViewMode === 'week') {
      calSelectedISO = addDaysISO(calSelectedISO, dir * 7);
    } else {
      calSelectedISO = addDaysISO(calSelectedISO, dir);
    }
    renderCalendar();
  });

  // 点日期：显示当天安排
  document.addEventListener('click', function (e) {
    var day = e.target.closest('#cal-grid [data-cal-day]');
    if (!day) return;
    openDayPanel(day.dataset.calDay);
  });

  function openDayPanel(iso) {
    var d = parseISO(iso);
    if (!d) return;
    calSelectedISO = iso;
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    var blocks = blocksOnDate(iso).sort(function (a, b) { return a.start - b.start; });

    if (drawerTitle) drawerTitle.textContent = (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + WEEKDAYS[weekdayOfISO(iso)];
    if (drawerSub) drawerSub.textContent = blocks.length ? blocks.length + ' 条安排' : '没有安排';

    if (!blocks.length) {
      drawerBody.innerHTML = '<div class="edit-form"><p class="edit-hint">这一天还没有安排。可以回到「今天」记一条。</p></div>';
    } else {
      drawerBody.innerHTML = '<div class="edit-form">' + blocks.map(function (b) {
        var color = b.objectId && OBJECTS[b.objectId] ? OBJECTS[b.objectId].color
                  : (KIND_META[b.kind] || KIND_META.life).color;
        return '<div class="row is-clickable" data-cal-open="' + esc(b.id) + '" data-belong="' + esc(b.objectId || (b.objectIds || []).join(' ')) + '" style="--c:' + color + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body">' +
            '<p class="row-title' + (b.done ? ' is-done' : '') + '">' + esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + fmtTime(b.start) + '–' + fmtTime(b.end) + '</span>' +
              (b.place ? '<i class="sep-dot"></i><span>' + esc(b.place) + '</span>' : '') +
            '</p>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    renderCalendar();
    applyScope();
  }

  // 从日历里打开某条记录
  document.addEventListener('click', function (e) {
    var row = e.target.closest('[data-cal-open]');
    if (!row) return;
    var id = row.dataset.calOpen;
    if (drawer) drawer.classList.remove('is-open');
    setTimeout(function () { openEditor(id); }, 200);
  });

  /* ============================================================
     20. 对象页：阶段进度 + 关联记录数
     ============================================================ */

  var objectKindFilter = 'all';

  function renderObjects() {
    var host = $('[data-view="objects"] .grid-cards');
    if (!host) return;

    var ids = Object.keys(OBJECTS);
    var kindOfId = function (id) {
      return (store.objects[id] && store.objects[id].kind) || '其他';
    };
    var kinds = [];
    ids.forEach(function (id) {
      var k = kindOfId(id);
      if (kinds.indexOf(k) < 0) kinds.push(k);
    });
    var kindOrder = ['课程', '项目', '社团', '账目'];
    kinds.sort(function (a, b) {
      var ia = kindOrder.indexOf(a), ib = kindOrder.indexOf(b);
      if (ia < 0) ia = kindOrder.length;
      if (ib < 0) ib = kindOrder.length;
      return ia - ib || a.localeCompare(b);
    });
    if (objectKindFilter !== 'all' && kinds.indexOf(objectKindFilter) < 0) objectKindFilter = 'all';

    var chipsHost = $('[data-view="objects"] .chips');
    if (chipsHost) {
      var chipHtml = '<button class="chip" role="tab" data-obj-kind="all"' +
        ' aria-selected="' + (objectKindFilter === 'all') + '">全部 <span class="n">' + ids.length + '</span></button>';
      kinds.forEach(function (k) {
        var n = ids.filter(function (id) { return kindOfId(id) === k; }).length;
        chipHtml += '<button class="chip" role="tab" data-obj-kind="' + esc(k) + '"' +
          ' aria-selected="' + (objectKindFilter === k) + '">' + esc(k) + ' <span class="n">' + n + '</span></button>';
      });
      chipsHost.innerHTML = chipHtml;
    }

    var shownIds = objectKindFilter === 'all'
      ? ids
      : ids.filter(function (id) { return kindOfId(id) === objectKindFilter; });

    if (!shownIds.length) {
      host.innerHTML = '<div style="grid-column:1/-1;padding:32px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        '这个分类下还没有对象。</div>';
      applyScope();
      return;
    }

    host.innerHTML = shownIds.map(function (id) {
      var o = OBJECTS[id];
      var meta = store.objects[id] || {};
      var stages = meta.stages || [];
      var stageIdx = store.stages[id] || 0;

      // 关联记录数
      var blockCount = store.blocks.filter(function (b) { return belongsToObject(b, id); }).length;
      var noteCount = store.standalone.notes.filter(function (n) { return n.objectId === id; }).length;
      var costCount = store.standalone.costs.filter(function (c) { return c.objectId === id; }).length;
      var doneCount = store.blocks.filter(function (b) { return belongsToObject(b, id) && b.done; }).length;

      // 阶段条
      var segs = '';
      if (stages.length) {
        for (var i = 0; i < stages.length; i++) {
          segs += '<span class="stage-seg' + (i < stageIdx ? ' done' : (i === stageIdx ? ' now' : '')) + '"></span>';
        }
      }

      var footParts = [];
      if (stages.length) footParts.push('<b>' + Math.min(stageIdx + 1, stages.length) + ' / ' + stages.length + '</b><span>阶段</span>');
      if (blockCount) footParts.push('<b>' + blockCount + '</b><span>安排</span>');
      if (doneCount) footParts.push('<b>' + doneCount + '</b><span>已完成</span>');
      if (noteCount) footParts.push('<b>' + noteCount + '</b><span>随记</span>');
      if (costCount) footParts.push('<b>' + costCount + '</b><span>账目</span>');
      if (!footParts.length) footParts.push('<span>还没有相关内容</span>');

      return '<article class="panel obj-card" style="--c:' + o.color + '" data-object-open="' + esc(id) + '" data-belong="' + esc(id) + '">' +
        '<div class="obj-top">' +
          '<span class="obj-dot"></span>' +
          '<span class="obj-name">' + esc(o.name) + '</span>' +
          '<span class="obj-kind">' + esc(o.kind) + '</span>' +
        '</div>' +
        '<p class="obj-desc">' + (stages.length
          ? '当前阶段：' + esc(stages[Math.min(stageIdx, stages.length - 1)])
          : '共 ' + (blockCount + noteCount + costCount) + ' 条相关内容') + '</p>' +
        (segs ? '<div class="obj-stages">' + segs + '</div>' : '') +
        '<div class="obj-foot">' + footParts.join('<i class="sep-dot"></i>') + '</div>' +
      '</article>';
    }).join('');

    var sub = document.querySelector('[data-view="objects"] .pagehead-sub');
    if (sub) {
      var withContent = ids.filter(function (id) {
        return store.blocks.some(function (b) { return b.objectId === id; }) ||
               store.standalone.notes.some(function (n) { return n.objectId === id; });
      }).length;
      sub.innerHTML = '<span>' + ids.length + ' 个对象</span><i class="sep-dot"></i>' +
        '<span>' + withContent + ' 个有记录</span>';
    }

    applyScope();
  }

  // 对象分类：只筛对象卡，不改变对象浮窗的淡化筛选
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-obj-kind]');
    if (!chip) return;
    e.preventDefault();
    objectKindFilter = chip.dataset.objKind;
    renderObjects();
  });

  // 点对象卡片
  document.addEventListener('click', function (e) {
    var card = e.target.closest('[data-object-open]');
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    openObjectDetail(card.dataset.objectOpen);
  }, true);

  function openObjectDetail(id) {
    var meta = store.objects[id];
    if (!meta) return;
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = meta.name;
    if (drawerSub) drawerSub.textContent = meta.kind;

    var stages = meta.stages || [];
    var stageIdx = store.stages[id] || 0;

    var html = '<div class="edit-form">';

    if (stages.length) {
      html += '<div class="edit-field"><label>阶段</label><div class="stage-list">';
      stages.forEach(function (s, i) {
        var cls = i < stageIdx ? 'done' : (i === stageIdx ? 'now' : '');
        html += '<div class="stage-row ' + cls + '" data-stage-set="' + esc(id) + ':' + i + '">' +
          '<span class="dot"></span><span class="nm">' + esc(s) + '</span>' +
          (i === stageIdx ? '<span class="when">当前</span>' : '') +
        '</div>';
      });
      html += '</div><p class="edit-hint">点任意阶段可以把它设为当前进度。</p></div>';
    }

    // 关联安排
    var blocks = store.blocks.filter(function (b) { return belongsToObject(b, id); })
      .sort(function (a, b) { return blockDate(a).localeCompare(blockDate(b)) || a.start - b.start; });
    var notes = store.standalone.notes.filter(function (n) { return n.objectId === id; });
    var costs = store.standalone.costs.filter(function (c) { return c.objectId === id; });

    html += '<div class="edit-field"><label>相关安排（' + blocks.length + '）</label>';
    html += blocks.length
      ? blocks.map(function (b) {
          return '<div class="row" style="--c:' + meta.color + '"><i class="row-line"></i>' +
            '<div class="row-body"><p class="row-title">' + esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + esc(dateLabel(blockDate(b)) + ' ' + WEEKDAYS[weekdayOfISO(blockDate(b))]) + '</span>' +
            '<i class="sep-dot"></i><span>' + fmtTime(b.start) + '–' + fmtTime(b.end) + '</span>' +
            (b.done ? '<i class="sep-dot"></i><span>已完成</span>' : '') + '</p></div></div>';
        }).join('')
      : '<p class="edit-hint">还没有挂到这个对象的安排。</p>';
    html += '</div>';

    if (notes.length) {
      html += '<div class="edit-field"><label>随记（' + notes.length + '）</label>' +
        notes.map(function (n) {
          return '<div class="row"><i class="row-line" style="--c:' + meta.color + '"></i>' +
            '<div class="row-body"><p class="row-title">' + esc(n.title) + '</p></div></div>';
        }).join('') + '</div>';
    }

    if (costs.length) {
      var total = costs.reduce(function (s, c) { return s + c.amount; }, 0);
      html += '<div class="edit-field"><label>账目（' + costs.length + '）</label>' +
        '<p class="field-value">合计 ' + (total >= 0 ? '+' : '−') + '¥' + Math.abs(total).toFixed(2) + '</p></div>';
    }

    html += '</div>';
    drawerBody.innerHTML = html;

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  // 点阶段切换进度
  document.addEventListener('click', function (e) {
    var row = e.target.closest('[data-stage-set]');
    if (!row) return;
    var parts = row.dataset.stageSet.split(':');
    var objId = parts[0], idx = parseInt(parts[1], 10);
    store.stages[objId] = idx;
    persist(true);
    renderObjects();
    renderObjectRail();
    openObjectDetail(objId);
    showToast('已切换到「' + (store.objects[objId].stages[idx]) + '」');
  });

  /* ============================================================
     21. 随记：新建、编辑、保存
     ============================================================ */

  function renderNotes() {
    var host = $('[data-view="notes"] .stack');
    if (!host) return;

    var notes = store.standalone.notes.slice().sort(function (a, b) {
      return (b.date || '').localeCompare(a.date || '');
    });

    if (!notes.length) {
      host.innerHTML = '<section class="panel"><div class="panel-body" style="padding:32px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        '还没有随记。点右上角「新建随记」写第一条。</div></section>';
    } else {
      host.innerHTML = notes.map(function (n) {
        var objName = n.objectId && OBJECTS[n.objectId] ? OBJECTS[n.objectId].name : '';
        var color = n.objectId && OBJECTS[n.objectId] ? OBJECTS[n.objectId].color : 'var(--line-strong)';
        return '<section class="panel" data-note-open="' + esc(n.id) + '" data-belong="' + esc(n.objectId || '') + '" style="cursor:pointer">' +
          '<div class="panel-head"><h2>' + esc(n.title) + '</h2>' +
            '<span class="spacer"></span>' +
            '<span class="note">' + esc((n.date || '').slice(5).replace('-', '/')) + ' ' + esc(n.time || '') + '</span>' +
          '</div>' +
          '<div class="panel-body">' +
            '<p class="row-desc" style="font-size:12.5px;line-height:1.65">' + esc(n.body) + '</p>' +
            (objName ? '<div class="row-meta" style="margin-top:10px"><span class="tag colored" style="--c:' + color + '">' + esc(objName) + '</span></div>' : '') +
          '</div>' +
        '</section>';
      }).join('');
    }

    var sub = document.querySelector('[data-view="notes"] .pagehead-sub');
    if (sub) {
      var linked = notes.filter(function (n) { return n.objectId; }).length;
      sub.innerHTML = '<span>' + notes.length + ' 篇</span><i class="sep-dot"></i>' +
        '<span>' + linked + ' 篇关联了对象</span>';
    }

    applyScope();
  }

  document.addEventListener('click', function (e) {
    var card = e.target.closest('[data-note-open]');
    if (!card) return;
    openNoteEditor(card.dataset.noteOpen);
  });

  function openNoteEditor(noteId) {
    var isNew = !noteId;
    var n = isNew ? { id: '', title: '', body: '', objectId: '' } :
      store.standalone.notes.filter(function (x) { return x.id === noteId; })[0];
    if (!n) return;

    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = isNew ? '新建随记' : '编辑随记';
    if (drawerSub) drawerSub.textContent = isNew ? '写下来，之后可以挂到某个对象' : '';

    var objOptions = '<option value="">不关联对象</option>' + Object.keys(OBJECTS).map(function (id) {
      return '<option value="' + esc(id) + '"' + (n.objectId === id ? ' selected' : '') + '>' + esc(OBJECTS[id].name) + '</option>';
    }).join('');

    drawerBody.innerHTML =
      '<form class="edit-form" id="note-form">' +
        '<div class="edit-field"><label for="note-title">标题</label>' +
          '<input id="note-title" type="text" maxlength="60" value="' + esc(n.title) + '" placeholder="一句话概括"></div>' +
        '<div class="edit-field"><label for="note-body">内容</label>' +
          '<textarea id="note-body" rows="8" maxlength="2000" placeholder="想记什么…">' + esc(n.body) + '</textarea></div>' +
        '<div class="edit-field"><label for="note-object">关联对象</label>' +
          '<select id="note-object">' + objOptions + '</select></div>' +
        '<p class="edit-error" id="note-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML =
        (isNew ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-note-delete="' + esc(noteId) + '">删除</button>') +
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-note-save="' + esc(noteId || '') + '">保存</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    setTimeout(function () { var t = $('#note-title'); if (t) t.focus(); }, 120);
  }

  document.addEventListener('click', function (e) {
    var save = e.target.closest('[data-note-save]');
    if (save) { saveNote(save.dataset.noteSave); return; }

    var del = e.target.closest('[data-note-delete]');
    if (!del) return;
    var delId = del.dataset.noteDelete;
    if (!delId) return;
    store.standalone.notes = store.standalone.notes.filter(function (x) { return x.id !== delId; });
    persist(true);
    renderNotes();
    renderObjects();
    closeEditor();
    showToast('已删除随记');
  });

  var noteEditingId = null;
  function saveNote(id) {
    var titleEl = $('#note-title');
    var bodyEl = $('#note-body');
    var objEl = $('#note-object');
    var errEl = $('#note-error');
    if (!titleEl || !bodyEl) return;

    var title = (titleEl.value || '').trim();
    var body = (bodyEl.value || '').trim();
    if (!title && !body) {
      if (errEl) { errEl.textContent = '标题或内容至少写一项'; errEl.hidden = false; }
      titleEl.focus();
      return;
    }

    var now = new Date();
    var dateStr = '2026-11-12';
    var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

    if (id) {
      var n = store.standalone.notes.filter(function (x) { return x.id === id; })[0];
      if (n) {
        n.title = title || (body.slice(0, 20));
        n.body = body;
        n.objectId = objEl.value || '';
      }
    } else {
      store.standalone.notes.push({
        id: 'n-' + Date.now().toString(36),
        title: title || body.slice(0, 20),
        body: body,
        objectId: objEl.value || '',
        date: dateStr,
        time: timeStr
      });
    }

    persist(true);
    renderNotes();
    renderObjects();
    closeEditor();
    showToast('已保存');
  }

  /* ============================================================
     22. 费用：记账、汇总、分类
     ============================================================ */

  function renderCosts() {
    var host = $('[data-view="costs"] .panel .panel-body.tight');

    var list = store.standalone.costs.slice().sort(function (a, b) {
      return (b.date || '').localeCompare(a.date || '');
    });

    var total = list.reduce(function (s, c) { return s + c.amount; }, 0);
    var spend = list.filter(function (c) { return c.amount < 0; })
                    .reduce(function (s, c) { return s + Math.abs(c.amount); }, 0);

    if (host) {
      if (!list.length) {
        host.innerHTML = '<div style="padding:30px 12px;text-align:center;font-size:12.5px;color:var(--ink-4)">还没有账目。点右上角「记一笔」。</div>';
      } else {
        host.innerHTML = list.map(function (c) {
        var color = c.amount < 0 ? '#5b6ee8' : '#28a06a';
        var objName = c.objectId && OBJECTS[c.objectId] ? OBJECTS[c.objectId].name : '';
        return '<div class="row is-clickable" data-cost-open="' + esc(c.id) + '" data-belong="' + esc(c.objectId || '') + '" style="--c:' + color + '">' +
          '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm"><use href="#i-cost"/></svg></div>' +
          '<div class="row-body">' +
            '<p class="row-title">' + esc(c.title) + '</p>' +
            '<p class="row-meta"><span>' + esc(c.category || '其他') + '</span>' +
              '<i class="sep-dot"></i><span>' + esc((c.date || '').slice(5).replace('-', '/')) + '</span>' +
              (objName ? '<i class="sep-dot"></i><span>' + esc(objName) + '</span>' : '') +
            '</p>' +
          '</div>' +
          '<div class="row-side"><b style="color:' + (c.amount >= 0 ? 'var(--ok)' : 'inherit') + '">' +
            (c.amount >= 0 ? '+' : '−') + '¥' + Math.abs(c.amount).toFixed(2) + '</b></div>' +
        '</div>';
        }).join('');
      }
    }

    // 摘要
    var sub = document.querySelector('[data-view="costs"] .pagehead-sub');
    if (sub) {
      sub.innerHTML = '<span>11 月</span><i class="sep-dot"></i>' +
        '<span>支出 ¥' + spend.toFixed(2) + '</span><i class="sep-dot"></i>' +
        '<span>结余 ' + (total >= 0 ? '+' : '−') + '¥' + Math.abs(total).toFixed(2) + '</span>';
    }

    // 侧栏概况
    var statRow = document.querySelector('[data-view="costs"] .stat-row');
    if (statRow) {
      var vals = statRow.querySelectorAll('.stat-value');
      if (vals[0]) vals[0].innerHTML = spend.toFixed(0) + '<small>元</small>';
      if (vals[1]) vals[1].innerHTML = (total >= 0 ? '+' : '') + total.toFixed(0) + '<small>元</small>';
    }

    // 分类占比
    var catList = document.querySelector('[data-view="costs"] .cat-list');
    if (catList && spend > 0) {
      var byCat = {};
      list.forEach(function (c) {
        if (c.amount >= 0) return;
        byCat[c.category || '其他'] = (byCat[c.category || '其他'] || 0) + Math.abs(c.amount);
      });
      var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
      var palette = ['#28a06a', '#5b6ee8', '#22a3ad', '#e0952a', '#9a6bf0'];
      catList.innerHTML = cats.map(function (k, i) {
        var pct = Math.round(byCat[k] / spend * 100);
        return '<div class="cat-row" style="--c:' + palette[i % palette.length] + '">' +
          '<i></i><span class="nm">' + esc(k) + '</span>' +
          '<span class="amt">¥' + byCat[k].toFixed(0) + '</span>' +
          '<span class="pct">' + pct + '%</span></div>';
      }).join('');
    }

    applyScope();
  }

  /* ---------- 消费分析：周 / 月 / 年 ---------- */
  var expensePeriod = 'month';
  var EXPENSE_PALETTE = ['#28a06a', '#5b6ee8', '#22a3ad', '#e0952a', '#9a6bf0', '#c1495e'];

  function monthRangeOf(d) {
    var y = d.getFullYear(), m = d.getMonth();
    return { from: y + '-' + pad2(m + 1) + '-01', to: isoOf(new Date(y, m + 1, 0)) };
  }

  function expenseRangeOf(mode) {
    var today = parseISO(DEMO_ISO) || new Date();
    if (mode === 'week') {
      var from = addDaysISO(DEMO_ISO, -TODAY_INDEX);
      return { from: from, to: addDaysISO(from, 6) };
    }
    if (mode === 'month') return monthRangeOf(today);
    var y = today.getFullYear();
    return { from: y + '-01-01', to: y + '-12-31' };
  }

  function expenseSum(costs, from, to) {
    return costs.reduce(function (sum, c) {
      if (c.amount >= 0) return sum;
      if (!c.date || c.date < from || c.date > to) return sum;
      return sum + Math.abs(c.amount);
    }, 0);
  }

  function expenseBuckets(costs, mode, range) {
    var n = mode === 'week' ? 7 : mode === 'month' ? Math.ceil(30 / 7) : 12;
    var labels = [];
    var values = [];
    for (var i = 0; i < n; i++) {
      if (mode === 'week') labels.push(WEEKDAYS[i].replace('周', ''));
      else if (mode === 'month') labels.push('W' + (i + 1));
      else labels.push(String(i + 1));
      values.push(0);
    }
    costs.forEach(function (c) {
      if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
      var idx;
      if (mode === 'week') idx = weekdayOfISO(c.date);
      else if (mode === 'month') idx = Math.floor((parseISO(c.date).getDate() - 1) / 7);
      else idx = parseISO(c.date).getMonth();
      if (idx >= 0 && idx < n) values[idx] += Math.abs(c.amount);
    });
    return { labels: labels, values: values };
  }

  function renderExpenseAnalysis() {
    var stats = document.getElementById('expense-stats');
    if (!stats) return;

    var costs = (store.standalone && store.standalone.costs) || [];
    var range = expenseRangeOf(expensePeriod);
    var spend = expenseSum(costs, range.from, range.to);

    var prevRange;
    if (expensePeriod === 'week') {
      prevRange = { from: addDaysISO(range.from, -7), to: addDaysISO(range.from, -1) };
    } else if (expensePeriod === 'month') {
      var d = parseISO(DEMO_ISO);
      prevRange = monthRangeOf(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    } else {
      var y = (parseISO(DEMO_ISO) || new Date()).getFullYear() - 1;
      prevRange = { from: y + '-01-01', to: y + '-12-31' };
    }
    var prevSpend = expenseSum(costs, prevRange.from, prevRange.to);

    var elapsedDays = expensePeriod === 'week' ? TODAY_INDEX + 1
      : expensePeriod === 'month' ? (parseISO(DEMO_ISO) || new Date()).getDate()
      : Math.max(1, daysBetweenISO((parseISO(DEMO_ISO) || new Date()).getFullYear() + '-01-01', DEMO_ISO) + 1);
    var dailyAvg = spend / Math.max(1, elapsedDays);

    var monthlyBudget = parseFloat(store.budget) || 2500;
    var budget = expensePeriod === 'week' ? monthlyBudget / 4.3
      : expensePeriod === 'month' ? monthlyBudget
      : monthlyBudget * 12;
    var usedPct = budget > 0 ? Math.round(spend / budget * 100) : 0;

    var deltaHtml;
    if (!prevSpend) {
      deltaHtml = spend > 0 ? '<p class="stat-delta">上一周期没有支出</p>' : '<p class="stat-delta">这个周期还没有支出</p>';
    } else {
      var diff = Math.round((spend - prevSpend) / prevSpend * 100);
      var word = expensePeriod === 'week' ? '比上周' : expensePeriod === 'month' ? '比上月' : '比去年';
      deltaHtml = '<p class="stat-delta ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '') + '">' +
        word + (diff > 0 ? '多 ' : diff < 0 ? '少 ' : '持平') + (diff === 0 ? '' : Math.abs(diff) + '%') + '</p>';
    }

    var labelTotal = expensePeriod === 'week' ? '本周总支出' : expensePeriod === 'month' ? '本月总支出' : '今年总支出';
    var labelAvg = expensePeriod === 'year' ? '日均支出' : '日均支出';
    var remaining = budget - spend;
    stats.innerHTML =
      '<div class="stat"><p class="stat-label">' + labelTotal + '</p><p class="stat-value">' +
        Math.round(spend).toLocaleString('zh-CN') + '<small>元</small></p>' + deltaHtml + '</div>' +
      '<div class="stat"><p class="stat-label">' + labelAvg + '</p><p class="stat-value">' +
        dailyAvg.toFixed(1) + '<small>元</small></p><p class="stat-delta">已过 ' + elapsedDays + ' 天</p></div>' +
      '<div class="stat"><p class="stat-label">预算使用</p><p class="stat-value">' +
        usedPct + '<small>%</small></p><p class="stat-delta' + (remaining < 0 ? ' up' : '') + '">' +
        (remaining >= 0 ? '还剩 ¥' + Math.round(remaining).toLocaleString('zh-CN')
                        : '超支 ¥' + Math.round(-remaining).toLocaleString('zh-CN')) + '</p></div>';

    var titleEl = document.getElementById('expense-trend-title');
    if (titleEl) {
      titleEl.textContent = expensePeriod === 'week' ? '本周每天的支出'
        : expensePeriod === 'month' ? '本月每周支出' : '今年每月支出';
    }

    var barsEl = document.getElementById('expense-bars');
    if (barsEl) {
      var buckets = expenseBuckets(costs, expensePeriod, range);
      var max = Math.max.apply(null, buckets.values.concat([0]));
      barsEl.innerHTML = '<div class="bars">' + buckets.values.map(function (v, i) {
        var h = max > 0 ? Math.max(v > 0 ? 6 : 0, Math.round(v / max * 100)) : 0;
        var peak = max > 0 && v === max ? ' is-peak' : '';
        return '<div class="bar' + peak + '"><div class="bar-fill" style="--h:' + h + '%"></div>' +
          '<span class="bar-label">' + buckets.labels[i] + '</span></div>';
      }).join('') + '</div>';
    }

    var catEl = document.getElementById('expense-cats');
    if (catEl) {
      var byCat = {};
      costs.forEach(function (c) {
        if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
        var k = c.category || '其他';
        byCat[k] = (byCat[k] || 0) + Math.abs(c.amount);
      });
      var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
      if (!cats.length) {
        catEl.innerHTML = '<p class="row-desc">这个周期还没有支出记录。</p>';
      } else {
        catEl.innerHTML = '<div class="cat-list">' + cats.map(function (k, i) {
          var pct = spend > 0 ? Math.round(byCat[k] / spend * 100) : 0;
          return '<div class="cat-row" style="--c:' + EXPENSE_PALETTE[i % EXPENSE_PALETTE.length] + '">' +
            '<i></i><span class="nm">' + esc(k) + '</span>' +
            '<span class="amt">¥' + Math.round(byCat[k]).toLocaleString('zh-CN') + '</span>' +
            '<span class="pct">' + pct + '%</span></div>';
        }).join('') + '</div>';
      }
    }

    var noteEl = document.getElementById('expense-note');
    if (noteEl) {
      var topCat = '';
      if (spend > 0) {
        var byCat2 = {};
        costs.forEach(function (c) {
          if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
          var k = c.category || '其他';
          byCat2[k] = (byCat2[k] || 0) + Math.abs(c.amount);
        });
        topCat = Object.keys(byCat2).sort(function (a, b) { return byCat2[b] - byCat2[a]; })[0] || '';
      }
      noteEl.textContent = topCat
        ? '这个周期「' + topCat + '」花得最多，占 ' + Math.round(byCat2[topCat] / spend * 100) + '%。点上方切换周 / 月 / 年查看。'
        : '这个周期还没有支出。记一笔后，这里会提示花得最多的类别。';
    }

    var seg = document.getElementById('expense-seg');
    if (seg) {
      seg.querySelectorAll('[data-expense-period]').forEach(function (b) {
        b.setAttribute('aria-selected', String(b.dataset.expensePeriod === expensePeriod));
      });
    }
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-expense-period]');
    if (!btn) return;
    expensePeriod = btn.dataset.expensePeriod;
    renderExpenseAnalysis();
  });
  var editingCostId = null;

  function openCostEditor(cost) {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    editingCostId = cost ? cost.id : null;
    if (drawerTitle) drawerTitle.textContent = cost ? '编辑账目' : '记一笔';
    if (drawerSub) drawerSub.textContent = '支出填正数，收入也填正数并在类型里选「收入」';

    var objOptions = '<option value="">不关联对象</option>' + Object.keys(OBJECTS).map(function (id) {
      return '<option value="' + esc(id) + '"' + (cost && cost.objectId === id ? ' selected' : '') + '>' + esc(OBJECTS[id].name) + '</option>';
    }).join('');

    var cats = ['餐饮', '学习', '器材', '竞赛', '日用', '交通', '收入', '其他'];
    var catValue = cost ? cost.category : '餐饮';

    drawerBody.innerHTML =
      '<form class="edit-form" id="cost-form">' +
        '<div class="edit-field"><label for="cost-title">名称</label>' +
          '<input id="cost-title" type="text" maxlength="40" placeholder="例如：食堂午餐" value="' + esc(cost ? cost.title : '') + '"></div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="cost-amount">金额</label>' +
            '<input id="cost-amount" type="number" step="0.01" min="0" placeholder="0.00" value="' +
              (cost ? Math.abs(cost.amount).toFixed(2) : '') + '"></div>' +
          '<div class="edit-field"><label for="cost-cat">类型</label>' +
            '<select id="cost-cat">' + cats.map(function (c) {
              return '<option value="' + c + '"' + (catValue === c ? ' selected' : '') + '>' + c + '</option>';
            }).join('') + '</select></div>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="cost-date">日期</label>' +
            '<input id="cost-date" type="date" value="' + esc(cost ? (cost.date || DEMO_ISO) : DEMO_ISO) + '"></div>' +
          '<div class="edit-field"><label for="cost-time">时间</label>' +
            '<input id="cost-time" type="time" value="' + esc(cost && cost.time ? cost.time : fmtTime(NOW_MIN)) + '"></div>' +
        '</div>' +
        '<div class="edit-field"><label for="cost-object">关联对象</label>' +
          '<select id="cost-object">' + objOptions + '</select></div>' +
        '<p class="edit-error" id="cost-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = (cost
          ? '<button class="btn btn-ghost btn-sm" type="button" data-cost-delete>删除</button>'
          : '') +
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-cost-save>' + (cost ? '保存' : '记下') + '</button>';
    }
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    setTimeout(function () { var t = $('#cost-title'); if (t) t.focus(); }, 120);
  }

  document.addEventListener('click', function (e) {
    var row = e.target.closest('[data-cost-open]');
    if (!row) return;
    var cost = store.standalone.costs.filter(function (c) { return c.id === row.dataset.costOpen; })[0];
    if (cost) openCostEditor(cost);
  });

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-cost-save]')) return;
    var titleEl = $('#cost-title');
    var amtEl = $('#cost-amount');
    var catEl = $('#cost-cat');
    var objEl = $('#cost-object');
    var dateEl = $('#cost-date');
    var timeEl = $('#cost-time');
    var errEl = $('#cost-error');

    var title = (titleEl.value || '').trim();
    var amt = parseFloat(amtEl.value);
    if (!title) { errEl.textContent = '请填名称'; errEl.hidden = false; titleEl.focus(); return; }
    if (!isFinite(amt) || amt === 0) { errEl.textContent = '金额要大于 0'; errEl.hidden = false; amtEl.focus(); return; }

    var cat = catEl.value;
    var signed = (cat === '收入') ? Math.abs(amt) : -Math.abs(amt);
    var date = dateEl.value && parseISO(dateEl.value) ? dateEl.value : DEMO_ISO;

    var cost = editingCostId
      ? store.standalone.costs.filter(function (c) { return c.id === editingCostId; })[0]
      : null;
    if (cost) {
      cost.title = title;
      cost.amount = signed;
      cost.category = cat;
      cost.objectId = objEl.value || '';
      cost.date = date;
      cost.time = timeEl.value || fmtTime(NOW_MIN);
    } else {
      store.standalone.costs.push({
        id: 'cost-' + Date.now().toString(36),
        title: title,
        amount: signed,
        category: cat,
        objectId: objEl.value || '',
        date: date,
        time: timeEl.value || fmtTime(NOW_MIN)
      });
    }

    persist(true);
    renderCosts();
    renderExpenseAnalysis();
    renderObjects();
    closeEditor();
    showToast(cost ? '已保存账目' : '已记账：' + title);
  });

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-cost-delete]') || !editingCostId) return;
    store.standalone.costs = store.standalone.costs.filter(function (c) { return c.id !== editingCostId; });
    persist(true);
    closeEditor();
    renderCosts();
    renderExpenseAnalysis();
    renderObjects();
    showToast('已删除账目');
  });

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-note]')) { e.preventDefault(); openNoteEditor(null); return; }
    if (e.target.closest('[data-new-cost]')) { e.preventDefault(); openCostEditor(); return; }
    if (e.target.closest('[data-new-object]')) { e.preventDefault(); showToast('新建对象将在后续版本接入'); return; }
  });

  /* ---------- 导航角标统一同步 ---------- */
  function syncNavBadges() {
    var inboxBadge = document.getElementById('nav-inbox-count');
    if (inboxBadge) {
      var n = store.inbox.length;
      inboxBadge.textContent = n;
      inboxBadge.hidden = n === 0;
    }
    var noteBadge = document.getElementById('nav-notes-count');
    if (noteBadge) {
      var m = store.standalone.notes.length;
      noteBadge.textContent = m;
      noteBadge.hidden = m === 0;
    }
    var taskBadge = document.getElementById('nav-tasks-count');
    if (taskBadge) {
      var total = todayBlocks().length + store.inbox.length;
      taskBadge.textContent = total;
      taskBadge.hidden = total === 0;
    }
    var todayBadge = document.querySelector('.rail-item[data-nav="today"] .badge');
    if (todayBadge) {
      var t = todayBlocks().filter(function (b) { return !b.done; }).length;
      todayBadge.textContent = t;
      todayBadge.hidden = t === 0;
    }
  }

  /* ============================================================
     23. 首次引导（只出现一次）
     ============================================================ */

  var GUIDE_KEY = 'jeeweave.guide.seen';
  var guideStep = 0;
  var GUIDE_TOTAL = 3;

  function guideSeen() {
    try { return localStorage.getItem(GUIDE_KEY) === '1'; } catch (e) { return true; }
  }

  function markGuideSeen() {
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) {}
  }

  function showGuide() {
    var el = $('#guide');
    if (!el) return;
    guideStep = 0;
    renderGuideStep();
    el.hidden = false;
    var btn = el.querySelector('[data-guide-next]');
    if (btn) btn.focus();
  }

  function hideGuide() {
    var el = $('#guide');
    if (el) el.hidden = true;
    markGuideSeen();
  }

  function renderGuideStep() {
    var el = $('#guide');
    if (!el) return;
    $$('[data-guide-step]', el).forEach(function (s, i) {
      s.hidden = i !== guideStep;
    });
    $$('.guide-dots i', el).forEach(function (d, i) {
      d.classList.toggle('on', i === guideStep);
    });
    var prev = el.querySelector('[data-guide-prev]');
    var next = el.querySelector('[data-guide-next]');
    if (prev) prev.hidden = guideStep === 0;
    if (next) next.textContent = guideStep === GUIDE_TOTAL - 1 ? '开始使用' : '下一步';
  }

  document.addEventListener('click', function (e) {
    var el = $('#guide');
    if (!el || el.hidden) return;

    if (e.target.closest('[data-guide-next]')) {
      if (guideStep < GUIDE_TOTAL - 1) { guideStep++; renderGuideStep(); }
      else { hideGuide(); showToast('准备好了，先记一句试试'); var i = $('#capture-input'); if (i) i.focus(); }
      return;
    }
    if (e.target.closest('[data-guide-prev]')) {
      if (guideStep > 0) { guideStep--; renderGuideStep(); }
      return;
    }
    if (e.target.closest('[data-guide-skip]')) {
      hideGuide();
      return;
    }
  });

  // Esc 跳过
  document.addEventListener('keydown', function (e) {
    var el = $('#guide');
    if (e.key === 'Escape' && el && !el.hidden) hideGuide();
  }, true);

  /* ============================================================
     24. 备份 / 恢复 / 导出
     ============================================================ */

  function exportJSON() {
    var payload = {
      app: 'jeeweave',
      kind: 'workspace',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: store
    };
    var text = JSON.stringify(payload, null, 2);
    // 下载是「尽力而为」：离屏或被拦截时不影响返回值
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'jeeweave-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      if (typeof a.click === 'function') a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('已导出备份文件');
    } catch (err) {
      showToast('下载被拦截，备份内容已生成');
    }
    return payload;
  }

  function validateBackup(raw) {
    if (!raw || typeof raw !== 'object') return { ok: false, reason: '文件内容不是有效的 JSON 对象' };
    var data = raw.data || raw;
    if (!Array.isArray(data.blocks)) return { ok: false, reason: '缺少 blocks 字段，可能不是几微的备份' };
    if (!data.standalone || typeof data.standalone !== 'object') return { ok: false, reason: '缺少 standalone 字段' };
    if (!Array.isArray(data.inbox)) return { ok: false, reason: '缺少 inbox 字段' };
    return {
      ok: true,
      data: data,
      summary: {
        blocks: data.blocks.length,
        inbox: data.inbox.length,
        courses: (data.courses || []).length,
        notes: (data.standalone.notes || []).length,
        costs: (data.standalone.costs || []).length
      }
    };
  }

  function importBackup(text) {
    var parsed;
    try { parsed = JSON.parse(text); }
    catch (e) { return { ok: false, reason: 'JSON 解析失败' }; }

    var v = validateBackup(parsed);
    if (!v.ok) return v;

    // 保留当前数据，供失败时回滚
    var snapshot = JSON.stringify(store);
    try {
      var base = emptyState();
      store = Object.assign(base, v.data);
      store.schema = SCHEMA;
      store.objects = Object.assign({}, OBJECT_META, v.data.objects || {});
      persist(true);
    } catch (e) {
      try { store = JSON.parse(snapshot); } catch (e2) {}
      return { ok: false, reason: '写入失败，已保留原数据' };
    }

    // 全量重渲染
    renderToday(); renderInbox(); renderCourses(); renderCalendar();
    renderObjects(); renderNotes(); renderCosts(); renderObjectRail();
    applyScope(); syncNavBadges();
    return { ok: true, summary: v.summary };
  }

  function resetWorkspace() {
    store = emptyState();
    persist(true);
    renderToday(); renderInbox(); renderCourses(); renderCalendar();
    renderObjects(); renderNotes(); renderCosts(); renderObjectRail();
    applyScope(); syncNavBadges();
    showToast('已恢复为示例数据');
  }

  // 设置页按钮
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-show-guide]')) {
      e.preventDefault();
      showGuide();
      return;
    }
    if (e.target.closest('[data-export-json]')) {
      e.preventDefault();
      exportJSON();
      return;
    }
    if (e.target.closest('[data-import-json]')) {
      e.preventDefault();
      var picker = $('#backup-input');
      if (picker) picker.click();
      return;
    }
    if (e.target.closest('[data-reset-workspace]')) {
      e.preventDefault();
      openResetConfirm();
      return;
    }
  });

  // 导入文件
  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || input.id !== 'backup-input') return;
    var file = input.files && input.files[0];
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function () {
      var result = importBackup(String(reader.result || ''));
      if (result.ok) {
        showToast('已恢复：' + result.summary.blocks + ' 条安排、' +
          result.summary.notes + ' 篇随记、' + result.summary.costs + ' 条账目');
      } else {
        showToast('恢复失败：' + result.reason);
      }
      input.value = '';
    };
    reader.onerror = function () { showToast('读取文件失败'); input.value = ''; };
    reader.readAsText(file);
  });

  function openResetConfirm() {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '清空并恢复示例？';
    if (drawerSub) drawerSub.textContent = '这一步不可撤销';

    drawerBody.innerHTML =
      '<div class="edit-form">' +
        '<p class="edit-hint">当前所有安排、收件、随记和账目都会被删掉，换成最初的示例数据。</p>' +
        '<p class="edit-hint"><b>建议先导出一份备份。</b></p>' +
      '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML =
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn btn-primary btn-sm" type="button" data-reset-confirm>确认清空</button>';
    }
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-reset-confirm]')) return;
    closeEditor();
    resetWorkspace();
  });

  /* ============================================================
     25. 收进来：新增一条收件
     ============================================================ */

  var SOURCE_OPTIONS = [
    ['chat', '群消息'], ['email', '邮件'], ['web', '网页'],
    ['voice', '语音'], ['photo', '拍照'], ['note', '其他']
  ];

  function openNewInbox() {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '收进来';
    if (drawerSub) drawerSub.textContent = '先接住原文，之后再决定归到哪';

    var srcOptions = SOURCE_OPTIONS.map(function (s) {
      return '<option value="' + s[0] + '">' + s[1] + '</option>';
    }).join('');

    var objOptions = '<option value="">不关联对象</option>' + Object.keys(OBJECTS).map(function (id) {
      return '<option value="' + esc(id) + '">' + esc(OBJECTS[id].name) + '</option>';
    }).join('');

    drawerBody.innerHTML =
      '<form class="edit-form" id="inbox-form">' +
        '<div class="edit-field">' +
          '<label for="inbox-text">原文</label>' +
          '<textarea id="inbox-text" rows="4" maxlength="400" placeholder="粘贴一段群消息、邮件或网页摘录…"></textarea>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="inbox-source">来源</label>' +
            '<select id="inbox-source">' + srcOptions + '</select></div>' +
          '<div class="edit-field"><label for="inbox-object">关联对象</label>' +
            '<select id="inbox-object">' + objOptions + '</select></div>' +
        '</div>' +
        '<p class="edit-hint">收件不会自动变成事项。你在收件箱里核对原文后，再点「转成事项」。</p>' +
        '<p class="edit-error" id="inbox-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-inbox-save>收进来</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    setTimeout(function () { var t = $('#inbox-text'); if (t) t.focus(); }, 130);
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-inbox]')) {
      e.preventDefault();
      openNewInbox();
      return;
    }
    if (!e.target.closest('[data-inbox-save]')) return;

    var textEl = $('#inbox-text');
    var srcEl = $('#inbox-source');
    var objEl = $('#inbox-object');
    var errEl = $('#inbox-error');

    var text = (textEl.value || '').trim();
    if (!text) {
      if (errEl) { errEl.textContent = '原文不能为空'; errEl.hidden = false; }
      textEl.focus();
      return;
    }

    store.inbox.unshift({
      id: 'ib-' + Date.now().toString(36),
      source: srcEl.value || 'note',
      text: text.slice(0, 400),
      meta: '手动收进 · 今天',
      type: 'task',
      objectId: objEl.value || ''
    });
    persist(true);
    renderInbox();
    syncNavBadges();
    closeEditor();
    showToast('已收进收件箱');
  });

  /* ============================================================
     26. 新建对象
     ============================================================ */

  var OBJECT_KINDS = ['项目', '课程', '社团', '账目', '主题'];
  var OBJECT_COLORS = ['#e0952a', '#5b6ee8', '#22a3ad', '#9a6bf0', '#28a06a', '#c1495e', '#7b61c9', '#0f8b8d'];

  function openNewObject() {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '新建对象';
    if (drawerSub) drawerSub.textContent = '对象是给一组事情共享的背景';

    drawerBody.innerHTML =
      '<form class="edit-form" id="object-form">' +
        '<div class="edit-field"><label for="obj-name">名称</label>' +
          '<input id="obj-name" type="text" maxlength="30" placeholder="例如：毕业设计"></div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="obj-kind">类别</label>' +
            '<select id="obj-kind">' + OBJECT_KINDS.map(function (k) {
              return '<option value="' + k + '">' + k + '</option>';
            }).join('') + '</select></div>' +
          '<div class="edit-field"><label for="obj-color">颜色</label>' +
            '<select id="obj-color">' + OBJECT_COLORS.map(function (c, i) {
              return '<option value="' + c + '">色 ' + (i + 1) + '</option>';
            }).join('') + '</select></div>' +
        '</div>' +
        '<p class="edit-hint">新建后它会出现在左侧对象栏，可以随时挂载记录。</p>' +
        '<p class="edit-error" id="obj-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-object-save>创建</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    setTimeout(function () { var t = $('#obj-name'); if (t) t.focus(); }, 130);
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-object]')) { e.preventDefault(); openNewObject(); return; }
    if (!e.target.closest('[data-object-save]')) return;

    var nameEl = $('#obj-name');
    var kindEl = $('#obj-kind');
    var colorEl = $('#obj-color');
    var errEl = $('#obj-error');

    var name = (nameEl.value || '').trim();
    if (!name) {
      if (errEl) { errEl.textContent = '名称不能为空'; errEl.hidden = false; }
      nameEl.focus();
      return;
    }

    var id = 'obj-' + Date.now().toString(36);
    store.objects[id] = { name: name.slice(0, 30), kind: kindEl.value || '项目', color: colorEl.value, stages: [] };
    store.stages[id] = 0;
    persist(true);

    // 重建 OBJECTS
    rebuildObjects();
    renderObjectRail();
    renderObjects();
    renderToday();
    applyScope();
    syncNavBadges();
    closeEditor();
    showToast('已创建对象：' + name.slice(0, 14));
  });

  // 重建对象表（新建对象后调用）
  function rebuildObjects() {
    Object.keys(OBJECTS).forEach(function (k) { delete OBJECTS[k]; });
    Object.keys(store.objects).forEach(function (id) {
      var m = store.objects[id];
      OBJECTS[id] = {
        name: m.name,
        color: m.color,
        kind: m.kind,
        get count() { return objectTodoCount(id); }
      };
    });
  }

  /* ============================================================
     27. 添加课程
     ============================================================ */

  var COURSE_COLOR_KEYS = [
    ['course', '蓝'], ['math', '棕'], ['english', '紫'], ['physics', '青'], ['lab', '绿']
  ];

  /* 课程颜色：8 个圆块，与截图一致 */
  var COURSE_SWATCHES = [
    { key: 'auto',    label: '自动', color: '#7b8494' },
    { key: 'lab',     label: '绿',   color: '#28a06a' },
    { key: 'course',  label: '蓝',   color: '#5b6ee8' },
    { key: 'math',    label: '黄',   color: '#c9a227' },
    { key: 'deadline',label: '红',   color: '#d05a6e' },
    { key: 'english', label: '紫',   color: '#9a6bf0' },
    { key: 'project', label: '橙',   color: '#e0952a' },
    { key: 'physics', label: '青',   color: '#22a3ad' }
  ];

  var courseColorPick = 'auto';
  var courseWeekMode = 'all';
  var courseCustomWeeks = '';

  function openNewCourse(preset) {
    preset = preset || {};
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '添加课程';
    if (drawerSub) drawerSub.textContent = '按周重复的课，添加到课表';

    courseColorPick = 'auto';
    courseWeekMode = 'all';
    courseCustomWeeks = '';

    var startN = preset.start || 1;
    var endN = preset.end || Math.min(startN + 1, 10);

    drawerBody.innerHTML =
      '<form class="edit-form" id="course-form">' +
        /* 课程名 */
        '<div class="edit-field"><label for="cname">课程名 <span style="color:var(--danger)">*</span></label>' +
          '<input id="cname" type="text" maxlength="30" placeholder="如：高等数学 A（I）"></div>' +
        /* 教师 + 教室 */
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="cteacher">教师</label>' +
            '<input id="cteacher" type="text" maxlength="20" placeholder="选填"></div>' +
          '<div class="edit-field"><label for="croom">教室</label>' +
            '<input id="croom" type="text" maxlength="30" placeholder="选填，如：教西 101"></div>' +
        '</div>' +
        /* 星期 */
        '<div class="edit-field"><label for="cday">星期</label>' +
          '<select id="cday">' + WEEKDAYS.map(function (w, i) {
            return '<option value="' + i + '"' + (preset.day === i ? ' selected' : '') + '>' + w + '</option>';
          }).join('') + '</select></div>' +
        /* 节次：两个下拉并排 */
        '<div class="edit-field"><label>节次</label>' +
          '<div class="period-pick">' +
            '<select id="cstart">' + PERIODS.map(function (p) {
              return '<option value="' + p.n + '"' + (startN === p.n ? ' selected' : '') + '>第 ' + p.n + ' 节</option>';
            }).join('') + '</select>' +
            '<span class="period-sep">至</span>' +
            '<select id="cend">' + PERIODS.map(function (p) {
              return '<option value="' + p.n + '"' + (endN === p.n ? ' selected' : '') + '>第 ' + p.n + ' 节</option>';
            }).join('') + '</select>' +
          '</div></div>' +
        /* 颜色圆块 */
        '<div class="edit-field"><label>颜色</label>' +
          '<div class="color-picks" id="color-picks">' +
            COURSE_SWATCHES.map(function (sw) {
              return '<button type="button" class="color-pick' + (sw.key === 'auto' ? ' is-on' : '') +
                '" data-color-pick="' + sw.key + '" style="--c:' + sw.color + '"' +
                ' title="' + sw.label + '">' +
                '<span>' + sw.label + '</span></button>';
            }).join('') +
          '</div></div>' +
        /* 周次模式 */
        '<div class="edit-field"><label>周次</label>' +
          '<div class="week-modes" id="week-modes">' +
            '<button type="button" class="week-mode is-on" data-week-mode="all">全周</button>' +
            '<button type="button" class="week-mode" data-week-mode="odd">单周</button>' +
            '<button type="button" class="week-mode" data-week-mode="even">双周</button>' +
          '</div></div>' +
        /* 自定义 */
        '<div class="edit-field"><label for="ccustom">自定义</label>' +
          '<input id="ccustom" type="text" maxlength="40" placeholder="如 1-16、1-16单；留空表示每周"></div>' +
        /* 逐周选择 */
        '<div class="edit-field"><label>逐周选择（点击加入或取消）<span class="week-count" id="week-count"></span></label>' +
          '<div class="week-grid" id="week-grid">' +
            Array.from({ length: 16 }, function (_, i) {
              return '<button type="button" class="week-chip is-on" data-week="' + (i + 1) + '">' + (i + 1) + '</button>';
            }).join('') +
          '</div></div>' +
        '<p class="edit-error" id="course-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-course-save>保存课程</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    updateWeekCount();
    setTimeout(function () { var t = $('#cname'); if (t) t.focus(); }, 130);
  }

  function updateWeekCount() {
    var on = document.querySelectorAll('#week-grid .week-chip.is-on').length;
    var el = document.getElementById('week-count');
    if (el) el.textContent = '已选 ' + on + ' / 16 周';
  }

  /* 颜色 / 周次 / 逐周的交互 */
  document.addEventListener('click', function (e) {
    var col = e.target.closest('[data-color-pick]');
    if (col) {
      courseColorPick = col.dataset.colorPick;
      document.querySelectorAll('[data-color-pick]').forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.colorPick === courseColorPick);
      });
      return;
    }

    var wm = e.target.closest('[data-week-mode]');
    if (wm) {
      courseWeekMode = wm.dataset.weekMode;
      document.querySelectorAll('[data-week-mode]').forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.weekMode === courseWeekMode);
      });
      return;
    }

    var wc = e.target.closest('[data-week]');
    if (wc) {
      wc.classList.toggle('is-on');
      updateWeekCount();
    }
  });

 document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-course]')) { e.preventDefault(); openNewCourse(); return; }
    if (!e.target.closest('[data-course-save]')) return;

    var nameEl = $('#cname');
    var errEl = $('#course-error');
    var name = (nameEl.value || '').trim();
    if (!name) {
      if (errEl) { errEl.textContent = '课程名称不能为空'; errEl.hidden = false; }
      nameEl.focus();
      return;
    }

    var s = parseInt($('#cstart').value, 10) || 1;
    var en = parseInt($('#cend').value, 10) || s;
    if (en < s) {
      if (errEl) { errEl.textContent = '结束节不能早于起始节'; errEl.hidden = false; }
      return;
    }

    // 周次：从逐周选择计算范围
    var onWeeks = Array.prototype.slice.call(document.querySelectorAll('#week-grid .week-chip.is-on'))
      .map(function (b) { return parseInt(b.dataset.week, 10); })
      .filter(function (n) { return !isNaN(n); })
      .sort(function (a, b) { return a - b; });
    var weekFrom = onWeeks.length ? onWeeks[0] : 1;
    var weekTo = onWeeks.length ? onWeeks[onWeeks.length - 1] : 16;

    store.courses.push({
      id: 'c-' + Date.now().toString(36),
      name: name.slice(0, 30),
      teacher: ($('#cteacher').value || '').trim(),
      room: ($('#croom').value || '').trim(),
      day: parseInt($('#cday').value, 10) || 0,
      start: s,
      end: en,
      weekFrom: weekFrom,
      weekTo: weekTo,
      weekMode: courseWeekMode,
      color: (courseColorPick && courseColorPick !== 'auto') ? courseColorPick : 'course'
    });

    persist(true);
    renderCourses();
    closeEditor();
    showToast('已添加课程：' + name.slice(0, 14));
  });

  /* ============================================================
     28. 其余功能的真实实现
     ============================================================ */

  /* ---------- 通用：下载文本文件 ---------- */
  function downloadText(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a);
      if (typeof a.click === 'function') a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 通用：抽屉表单骨架 ---------- */
  function openFormDrawer(title, sub, bodyHTML, footHTML) {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return false;
    if (drawerTitle) drawerTitle.textContent = title;
    if (drawerSub) drawerSub.textContent = sub || '';
    drawerBody.innerHTML = bodyHTML;
    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) foot.innerHTML = footHTML;
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    return true;
  }

  function objSelectOptions(selected) {
    return '<option value="">不关联对象</option>' + Object.keys(OBJECTS).map(function (id) {
      return '<option value="' + esc(id) + '"' + (selected === id ? ' selected' : '') + '>' +
        esc(OBJECTS[id].name) + '</option>';
    }).join('');
  }

  /* ========== 课表：导入 CSV ========== */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-import-courses]')) {
      e.preventDefault();
      openFormDrawer('导入课表',
        '粘贴 CSV：名称,教师,地点,星期(1-7),起始节,结束节',
        '<form class="edit-form" id="csv-form">' +
          '<div class="edit-field"><label for="csv-text">CSV 内容</label>' +
            '<textarea id="csv-text" rows="8" placeholder="材料力学,王老师,实验楼A302,1,3,4\n大学英语,周老师,教二311,2,3,4"></textarea></div>' +
          '<p class="edit-hint">每行一门课，逗号分隔。星期用 1–7 表示周一到周日。</p>' +
          '<p class="edit-error" id="csv-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-csv-save>导入</button>'
      );
      return;
    }

    if (!e.target.closest('[data-csv-save]')) return;
    var text = ($('#csv-text') && $('#csv-text').value || '').trim();
    var errEl = $('#csv-error');
    if (!text) {
      if (errEl) { errEl.textContent = '内容不能为空'; errEl.hidden = false; }
      return;
    }

    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
    var added = 0, bad = [];
    lines.forEach(function (line, i) {
      var cols = line.split(',').map(function (c) { return c.trim(); });
      if (cols.length < 6) { bad.push(i + 1); return; }
      var day = parseInt(cols[3], 10) - 1;
      var s = parseInt(cols[4], 10);
      var en = parseInt(cols[5], 10);
      if (isNaN(day) || day < 0 || day > 6 || isNaN(s) || isNaN(en) || en < s) { bad.push(i + 1); return; }
      store.courses.push({
        id: 'c-' + Date.now().toString(36) + '-' + i,
        name: cols[0].slice(0, 30),
        teacher: cols[1] || '',
        room: cols[2] || '',
        day: day, start: s, end: en,
        weekFrom: 1, weekTo: 16,
        color: 'course'
      });
      added++;
    });

    if (added) { persist(true); renderCourses(); }
    closeEditor();
    showToast(added ? ('已导入 ' + added + ' 门课' + (bad.length ? '，' + bad.length + ' 行跳过' : '')) : '没有可导入的行');
  });

  /* ========== 费用：导入 CSV ========== */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-import-costs]')) {
      e.preventDefault();
      openFormDrawer('导入账单',
        '粘贴 CSV：名称,金额,类别（金额为负数表示支出）',
        '<form class="edit-form" id="costcsv-form">' +
          '<div class="edit-field"><label for="costcsv-text">CSV 内容</label>' +
            '<textarea id="costcsv-text" rows="8" placeholder="食堂午餐,-14.50,餐饮\n兼职收入,800,收入"></textarea></div>' +
          '<p class="edit-hint">每行一条，逗号分隔。支出写负数，收入写正数。</p>' +
          '<p class="edit-error" id="costcsv-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-costcsv-save>导入</button>'
      );
      return;
    }

    if (!e.target.closest('[data-costcsv-save]')) return;
    var text = ($('#costcsv-text') && $('#costcsv-text').value || '').trim();
    var errEl = $('#costcsv-error');
    if (!text) {
      if (errEl) { errEl.textContent = '内容不能为空'; errEl.hidden = false; }
      return;
    }

    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
    var added = 0, bad = 0;
    lines.forEach(function (line, i) {
      var cols = line.split(',').map(function (c) { return c.trim(); });
      if (cols.length < 3) { bad++; return; }
      var amt = parseFloat(cols[1]);
      if (!isFinite(amt) || amt === 0) { bad++; return; }
      store.standalone.costs.push({
        id: 'cost-' + Date.now().toString(36) + '-' + i,
        title: cols[0].slice(0, 40),
        amount: amt,
        category: cols[2] || '其他',
        objectId: '',
        date: '2026-11-12',
        time: '12:00'
      });
      added++;
    });

    if (added) { persist(true); renderCosts(); renderObjects(); }
    closeEditor();
    showToast(added ? ('已导入 ' + added + ' 条账目' + (bad ? '，' + bad + ' 行跳过' : '')) : '没有可导入的行');
  });

  /* ========== 预算设置 ========== */
  function openBudgetForm() {
    var cur = store.budget || 2500;
    openFormDrawer('设置月预算', '用于计算预算使用比例',
      '<form class="edit-form">' +
        '<div class="edit-field"><label for="budget-input">每月预算（元）</label>' +
          '<input id="budget-input" type="number" min="0" step="100" value="' + cur + '"></div>' +
        '<p class="edit-hint">只影响显示，不会限制你记账。</p>' +
      '</form>',
      '<span class="spacer"></span>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
      '<button class="btn btn-primary btn-sm" type="button" data-budget-save>保存</button>'
    );
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-set-budget]')) { e.preventDefault(); openBudgetForm(); return; }
    if (!e.target.closest('[data-budget-save]')) return;
    var v = parseFloat($('#budget-input').value);
    if (!isFinite(v) || v < 0) { showToast('请输入有效金额'); return; }
    store.budget = v;
    persist(true);
    renderCosts();
    renderExpenseAnalysis();
    closeEditor();
    showToast('预算已设为 ¥' + v.toFixed(0));
  });

  /* ========== 联系人：添加 ========== */
  var MEMBER_KINDS = ['老师', '同学', '队长', '社长', '其他'];

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-member]')) {
      e.preventDefault();
      openFormDrawer('添加联系人', '',
        '<form class="edit-form">' +
          '<div class="edit-field"><label for="m-name">姓名</label>' +
            '<input id="m-name" type="text" maxlength="20" placeholder="例如：王建国"></div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="m-kind">类别</label><select id="m-kind">' +
              MEMBER_KINDS.map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="edit-field"><label for="m-contact">联系方式</label>' +
              '<input id="m-contact" type="text" maxlength="40" placeholder="手机或邮箱"></div>' +
          '</div>' +
          '<div class="edit-field"><label for="m-object">关联对象</label>' +
            '<select id="m-object">' + objSelectOptions('') + '</select></div>' +
          '<p class="edit-error" id="m-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-member-save>添加</button>'
      );
      return;
    }

    if (!e.target.closest('[data-member-save]')) return;
    var name = ($('#m-name').value || '').trim();
    if (!name) {
      var errEl = $('#m-error');
      if (errEl) { errEl.textContent = '姓名不能为空'; errEl.hidden = false; }
      return;
    }
    store.standalone.members.push({
      id: 'm-' + Date.now().toString(36),
      name: name.slice(0, 20),
      kind: $('#m-kind').value,
      contact: ($('#m-contact').value || '').trim(),
      objectId: $('#m-object').value || ''
    });
    persist(true);
    closeEditor();
    renderMembers();
    showToast('已添加联系人：' + name);
  });

  /* ========== 附件：加入文件 ========== */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-file]')) {
      e.preventDefault();
      var picker = $('#file-input');
      if (picker) picker.click();
      else showToast('浏览器不支持选择文件');
      return;
    }
  });

  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || input.id !== 'file-input') return;
    var files = input.files ? Array.prototype.slice.call(input.files) : [];
    if (!files.length) return;

    files.forEach(function (f) {
      store.standalone.files.push({
        id: 'f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name: f.name,
        size: f.size,
        type: f.type || '未知',
        objectId: '',
        addedAt: '2026-11-12'
      });
    });
    persist(true);
    input.value = '';
    renderFiles();
    showToast('已加入 ' + files.length + ' 个文件');
  });

  /* ========== 联系人 / 附件：从 store 渲染 ========== */

  function itemObjectIds(item) {
    if (Array.isArray(item.objectIds) && item.objectIds.length) return item.objectIds;
    return item.objectId ? [item.objectId] : [];
  }

  function itemColor(item) {
    var ids = itemObjectIds(item);
    return ids[0] && OBJECTS[ids[0]] ? OBJECTS[ids[0]].color : '#8a93a6';
  }

  function objNameOf(id) {
    return OBJECTS[id] ? OBJECTS[id].name : '';
  }

  function renderMembers() {
    var host = $('#members-list');
    if (!host) return;
    var list = store.standalone.members || [];

    if (!list.length) {
      host.innerHTML = '<div style="padding:34px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        '还没有联系人。点右上角「添加」。</div>';
    } else {
      host.innerHTML = list.map(function (m) {
        var ids = itemObjectIds(m);
        var color = itemColor(m);
        var objText = ids.map(objNameOf).filter(Boolean).join(' · ') || '未关联对象';
        return '<div class="row is-clickable" data-member-open="' + esc(m.id) + '" data-belong="' + esc(ids.join(' ')) + '">' +
          '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-users"/></svg></div>' +
          '<div class="row-body"><p class="row-title">' + esc(m.name) +
            (m.kind ? ' <span class="tag">' + esc(m.kind) + '</span>' : '') + '</p>' +
            '<p class="row-meta"><span>' + esc(objText) + '</span>' +
            (m.contact ? '<i class="sep-dot"></i><span>' + esc(m.contact) + '</span>' : '') + '</p></div>' +
          (ids.length > 1 ? '<div class="row-side"><b>' + ids.length + ' 个对象</b></div>' : '') +
        '</div>';
      }).join('');
    }

    var multi = list.filter(function (m) { return itemObjectIds(m).length > 1; }).length;
    var sub = $('#members-sub');
    if (sub) sub.innerHTML = '<span>' + list.length + ' 位</span><i class="sep-dot"></i>' +
      '<span>' + multi + ' 位同时属于多个对象</span>';
    applyScope();
  }

  function openMemberDetail(id) {
    var m = (store.standalone.members || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    var ids = itemObjectIds(m);
    if (drawerTitle) drawerTitle.textContent = m.name;
    if (drawerSub) drawerSub.textContent = (m.kind || '联系人') + (ids.length ? ' · ' + ids.map(objNameOf).join(' / ') : '');

    drawerBody.innerHTML = '<div class="edit-form">' +
      '<div class="edit-field"><label>联系方式</label>' +
        '<p class="field-value">' + (m.contact ? esc(m.contact) : '还没有填写') + '</p></div>' +
      '<div class="edit-field"><label>关联对象</label>' +
        '<p class="field-value">' + (ids.length ? esc(ids.map(objNameOf).join(' · ')) : '未关联') + '</p></div>' +
      '<p class="edit-hint">课程、竞赛等对象下的联系人会在这里统一出现。</p>' +
    '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  document.addEventListener('click', function (e) {
    var card = e.target.closest('[data-member-open]');
    if (!card) return;
    e.preventDefault();
    openMemberDetail(card.dataset.memberOpen);
  });

  var fileFormatFilter = 'all';
  var FILE_FORMAT_COLORS = { 'PDF': '#e0596f', '图片': '#22a3ad', '表格': '#e0952a', '文档': '#5b6ee8' };

  function fileFormatOf(f) {
    if (f.format) return f.format;
    var name = (f.name || '').toLowerCase();
    if (/\.(png|jpe?g|gif|webp|svg)$/.test(name)) return '图片';
    if (/\.pdf$/.test(name)) return 'PDF';
    if (/\.(xlsx?|csv)$/.test(name)) return '表格';
    if (/\.(docx?|txt|md)$/.test(name)) return '文档';
    return '其他';
  }

  function fileSizeText(size) {
    if (typeof size === 'string') return size;
    if (typeof size !== 'number') return '';
    if (size >= 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(size / 1024)) + ' KB';
  }

  function fileDateText(iso) {
    return iso === DEMO_ISO ? '今天' : dateLabel(iso);
  }

  function renderFiles() {
    var host = $('#files-list');
    var all = store.standalone.files || [];

    var counts = { all: all.length };
    all.forEach(function (f) {
      var k = fileFormatOf(f);
      counts[k] = (counts[k] || 0) + 1;
    });
    Object.keys(counts).forEach(function (k) {
      var el = document.querySelector('[data-file-count="' + k + '"]');
      if (el) el.textContent = counts[k];
    });

    if (fileFormatFilter !== 'all' && !counts[fileFormatFilter]) fileFormatFilter = 'all';

    if (host) {
      var list = all.filter(function (f) {
        return fileFormatFilter === 'all' || fileFormatOf(f) === fileFormatFilter;
      });
      host.innerHTML = list.length ? list.map(function (f) {
        var fmt = fileFormatOf(f);
        var color = FILE_FORMAT_COLORS[fmt] || '#8a93a6';
        var ids = itemObjectIds(f);
        var objText = ids.map(objNameOf).filter(Boolean).join(' · ');
        return '<div class="row is-clickable" data-file-open="' + esc(f.id) + '" data-belong="' + esc(ids.join(' ')) + '" style="--c:' + color + '">' +
          '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-file"/></svg></div>' +
          '<div class="row-body"><p class="row-title">' + esc(f.name) + '</p>' +
            '<p class="row-meta"><span>' + esc(fmt) + '</span>' +
              (fileSizeText(f.size) ? '<i class="sep-dot"></i><span>' + esc(fileSizeText(f.size)) + '</span>' : '') +
              (f.addedAt ? '<i class="sep-dot"></i><span>' + esc(fileDateText(f.addedAt)) + '</span>' : '') +
              (objText ? '<i class="sep-dot"></i><span>' + esc(objText) + '</span>' : '') +
            '</p></div>' +
        '</div>';
      }).join('') : '<div style="padding:34px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        '这个格式下还没有文件。</div>';
    }

    var fmtHost = $('#file-formats');
    if (fmtHost) {
      var order = ['PDF', '图片', '表格', '文档', '其他'];
      fmtHost.innerHTML = order.filter(function (k) { return counts[k]; }).map(function (k) {
        var pct = Math.round(counts[k] / Math.max(1, all.length) * 100);
        return '<div class="cat-row" style="--c:' + (FILE_FORMAT_COLORS[k] || '#8a93a6') + '">' +
          '<i></i><span class="nm">' + k + '</span><span class="amt">' + counts[k] +
          '</span><span class="pct">' + pct + '%</span></div>';
      }).join('') || '<p class="edit-hint">还没有文件。</p>';
    }

    var sub = $('#files-sub');
    if (sub) sub.innerHTML = '<span>' + all.length + ' 个文件</span><i class="sep-dot"></i><span>按对象和格式查找</span>';
    applyScope();
  }

  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-file-filter]');
    if (!chip) return;
    e.preventDefault();
    fileFormatFilter = chip.dataset.fileFilter;
    document.querySelectorAll('[data-file-filter]').forEach(function (c) {
      c.setAttribute('aria-selected', String(c.dataset.fileFilter === fileFormatFilter));
    });
    renderFiles();
  });

  function openFileDetail(id) {
    var f = (store.standalone.files || []).filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    var fmt = fileFormatOf(f);
    var ids = itemObjectIds(f);
    if (drawerTitle) drawerTitle.textContent = f.name;
    if (drawerSub) drawerSub.textContent = fmt + (fileSizeText(f.size) ? ' · ' + fileSizeText(f.size) : '');

    drawerBody.innerHTML = '<div class="edit-form">' +
      '<div class="edit-field"><label>格式</label><p class="field-value">' + esc(fmt) + '</p></div>' +
      '<div class="edit-field"><label>加入时间</label><p class="field-value">' +
        esc(f.addedAt ? (dateLabel(f.addedAt) + ' · ' + WEEKDAYS[weekdayOfISO(f.addedAt)]) : '未记录') + '</p></div>' +
      '<div class="edit-field"><label>关联对象</label><p class="field-value">' +
        (ids.length ? esc(ids.map(objNameOf).join(' · ')) : '未关联') + '</p></div>' +
      '<p class="edit-hint">示例站点不保存真实文件内容，只保留索引信息。</p>' +
    '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<button class="btn btn-ghost btn-sm" type="button" data-file-delete="' + esc(f.id) + '">移除</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  document.addEventListener('click', function (e) {
    var row = e.target.closest('[data-file-open]');
    if (row) {
      e.preventDefault();
      openFileDetail(row.dataset.fileOpen);
      return;
    }
    var del = e.target.closest('[data-file-delete]');
    if (!del) return;
    e.preventDefault();
    store.standalone.files = (store.standalone.files || []).filter(function (f) { return f.id !== del.dataset.fileDelete; });
    persist(true);
    closeEditor();
    renderFiles();
    showToast('已移除文件');
  });

  /* ========== 物品与期限 ========== */
  var BELONGING_KINDS = [['borrow', '借还'], ['warranty', '保修'], ['expire', '到期']];

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-belonging]')) {
      e.preventDefault();
      openFormDrawer('记录物品', '跟踪借还、保修或到期',
        '<form class="edit-form">' +
          '<div class="edit-field"><label for="b-name">物品名称</label>' +
            '<input id="b-name" type="text" maxlength="40" placeholder="例如：借入移动硬盘"></div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="b-kind">类型</label><select id="b-kind">' +
              BELONGING_KINDS.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="edit-field"><label for="b-date">期限</label>' +
              '<input id="b-date" type="date" value="2026-11-20"></div>' +
          '</div>' +
          '<div class="edit-field"><label for="b-place">存放地点</label>' +
            '<input id="b-place" type="text" maxlength="40" placeholder="例如：摄影社器材柜"></div>' +
          '<p class="edit-error" id="b-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-belonging-save>记录</button>'
      );
      return;
    }

    if (!e.target.closest('[data-belonging-save]')) return;
    var name = ($('#b-name').value || '').trim();
    if (!name) {
      var errEl = $('#b-error');
      if (errEl) { errEl.textContent = '物品名称不能为空'; errEl.hidden = false; }
      return;
    }
    store.standalone.belongings.push({
      id: 'b-' + Date.now().toString(36),
      name: name.slice(0, 40),
      itemKind: $('#b-kind').value,
      dueDate: $('#b-date').value || '2026-11-20',
      location: ($('#b-place').value || '').trim(),
      status: 'active'
    });
    persist(true);
    closeEditor();
    showToast('已记录物品：' + name);
  });

  /* ========== 番茄钟与文献清单：见 js/plugins/ ========== */

  /* ========== 办事模板 ========== */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-new-template]')) {
      e.preventDefault();
      openFormDrawer('新建办事模板', '把常做的一串步骤存下来',
        '<form class="edit-form">' +
          '<div class="edit-field"><label for="t-name">模板名称</label>' +
            '<input id="t-name" type="text" maxlength="30" placeholder="例如：报销流程"></div>' +
          '<div class="edit-field"><label for="t-steps">步骤（每行一步）</label>' +
            '<textarea id="t-steps" rows="5" placeholder="收集发票\n填写报销单\n交财务处"></textarea></div>' +
          '<p class="edit-error" id="t-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-template-save>创建</button>'
      );
      return;
    }

    if (e.target.closest('[data-edit-template]')) {
      e.preventDefault();
      showToast('模板编辑将在后续版本接入');
      return;
    }

    if (!e.target.closest('[data-template-save]')) return;
    var name = ($('#t-name').value || '').trim();
    var stepsText = ($('#t-steps').value || '').trim();
    if (!name) {
      var errEl = $('#t-error');
      if (errEl) { errEl.textContent = '模板名称不能为空'; errEl.hidden = false; }
      return;
    }
    var steps = stepsText.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    store.taskTemplates = store.taskTemplates || [];
    store.taskTemplates.push({
      id: 'tpl-' + Date.now().toString(36),
      name: name.slice(0, 30),
      steps: steps.length ? steps : ['第一步']
    });
    persist(true);
    closeEditor();
    showToast('已创建模板：' + name);
  });

  /* ========== 轻复盘：存入随记 ========== */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-review-to-note]')) return;
    e.preventDefault();
    var today = todayBlocks();
    var done = today.filter(function (b) { return b.done; }).length;
    var left = today.length - done;
    store.standalone.notes.push({
      id: 'n-' + Date.now().toString(36),
      title: '今日复盘 · ' + (new Date().getMonth() + 1) + '/' + new Date().getDate(),
      body: '今天完成 ' + done + ' 件，还剩 ' + left + ' 件。\n\n' +
            today.filter(function (b) { return !b.done; }).map(function (b) {
              return '· ' + b.title;
            }).join('\n'),
      objectId: '',
      date: '2026-11-12',
      time: String(new Date().getHours()).padStart(2, '0') + ':' + String(new Date().getMinutes()).padStart(2, '0')
    });
    persist(true);
    renderNotes();
    showToast('已存入随记');
  });

  /* ========== 轻复盘：今天 / 本周切换 ========== */
  function applyReviewView(mode) {
    $$('[data-review-body]').forEach(function (b) {
      b.hidden = b.dataset.reviewBody !== mode;
    });
    $$('[data-review-view]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.reviewView === mode));
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-review-view]');
    if (!b) return;
    e.preventDefault();
    applyReviewView(b.dataset.reviewView);
  });


  /* ========== 账号：退出（本地） ========== */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-account-logout]')) return;
    e.preventDefault();
    showToast('本地演示账号，无需真正的登录/退出');
  });

  /* ========== 安装提示 ========== */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-install-help]')) return;
    e.preventDefault();
    showToast('浏览器地址栏右侧或菜单里可以「安装 / 添加到主屏幕」');
  });

  /* ============================================================
     29. 课表编辑 / 删除 / 导出
     ============================================================ */

  // 覆盖原来的课程详情：改成可编辑
  var editingCourseId = null;

  function openCourseEditorV2(courseId) {
    var c = store.courses.filter(function (x) { return x.id === courseId; })[0];
    if (!c) return;
    editingCourseId = courseId;

    openFormDrawer(c.name, '课程 · ' + WEEKDAYS[c.day] + ' 第 ' + c.start + '–' + c.end + ' 节',
      '<form class="edit-form" id="course-edit-form">' +
        '<div class="edit-field"><label for="ec-name">课程名称</label>' +
          '<input id="ec-name" type="text" maxlength="30" value="' + esc(c.name) + '"></div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="ec-teacher">教师</label>' +
            '<input id="ec-teacher" type="text" maxlength="20" value="' + esc(c.teacher || '') + '"></div>' +
          '<div class="edit-field"><label for="ec-room">地点</label>' +
            '<input id="ec-room" type="text" maxlength="30" value="' + esc(c.room || '') + '"></div>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="ec-day">星期</label>' +
            '<select id="ec-day">' + WEEKDAYS.map(function (w, i) {
              return '<option value="' + i + '"' + (c.day === i ? ' selected' : '') + '>' + w + '</option>';
            }).join('') + '</select></div>' +
          '<div class="edit-field"><label for="ec-color">颜色</label>' +
            '<select id="ec-color">' + Object.keys(COURSE_COLOR).map(function (k) {
              return '<option value="' + k + '"' + (c.color === k ? ' selected' : '') + '>' + k + '</option>';
            }).join('') + '</select></div>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="ec-start">起始节</label>' +
            '<input id="ec-start" type="number" min="1" max="10" value="' + c.start + '"></div>' +
          '<div class="edit-field"><label for="ec-end">结束节</label>' +
            '<input id="ec-end" type="number" min="1" max="10" value="' + c.end + '"></div>' +
        '</div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="ec-wf">起始周</label>' +
            '<input id="ec-wf" type="number" min="1" max="30" value="' + (c.weekFrom || 1) + '"></div>' +
          '<div class="edit-field"><label for="ec-wt">结束周</label>' +
            '<input id="ec-wt" type="number" min="1" max="30" value="' + (c.weekTo || 16) + '"></div>' +
        '</div>' +
        '<p class="edit-error" id="ec-error" hidden></p>' +
      '</form>',
      '<button class="btn btn-ghost btn-sm" type="button" data-course-delete="' + esc(courseId) + '">删除</button>' +
      '<span class="spacer"></span>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
      '<button class="btn btn-primary btn-sm" type="button" data-course-update>保存</button>'
    );
  }

  // 拦截原来的课程详情，改为编辑器
  document.addEventListener('click', function (e) {
    var block = e.target.closest('[data-course]');
    if (!block) return;
    e.preventDefault();
    e.stopPropagation();
    openCourseEditorV2(block.dataset.course);
  }, true);

  document.addEventListener('click', function (e) {
    // 保存课程
    if (e.target.closest('[data-course-update]')) {
      if (!editingCourseId) return;
      var c = store.courses.filter(function (x) { return x.id === editingCourseId; })[0];
      if (!c) return;

      var name = ($('#ec-name').value || '').trim();
      var errEl = $('#ec-error');
      if (!name) {
        if (errEl) { errEl.textContent = '课程名称不能为空'; errEl.hidden = false; }
        return;
      }
      var s = parseInt($('#ec-start').value, 10) || 1;
      var en = parseInt($('#ec-end').value, 10) || s;
      if (en < s) {
        if (errEl) { errEl.textContent = '结束节不能早于起始节'; errEl.hidden = false; }
        return;
      }

      c.name = name.slice(0, 30);
      c.teacher = ($('#ec-teacher').value || '').trim();
      c.room = ($('#ec-room').value || '').trim();
      c.day = parseInt($('#ec-day').value, 10) || 0;
      c.start = s;
      c.end = en;
      c.weekFrom = parseInt($('#ec-wf').value, 10) || 1;
      c.weekTo = parseInt($('#ec-wt').value, 10) || 16;
      c.color = $('#ec-color').value || 'course';

      persist(true);
      renderCourses();
      closeEditor();
      showToast('课程已更新');
      return;
    }

    // 删除课程
    var del = e.target.closest('[data-course-delete]');
    if (del) {
      var id = del.dataset.courseDelete;
      store.courses = store.courses.filter(function (x) { return x.id !== id; });
      persist(true);
      renderCourses();
      closeEditor();
      showToast('课程已删除');
    }
  });

  /* ============================================================
     30. 多对象挂载（决定 #3：一条记录可挂 2 个）
     ============================================================ */

  function objCheckboxes(selected) {
    return Object.keys(OBJECTS).map(function (id) {
      var on = selected && selected.indexOf(id) >= 0;
      return '<label class="obj-chip' + (on ? ' is-on' : '') + '" data-obj-chip="' + esc(id) + '">' +
        '<span class="oc-dot" style="--c:' + OBJECTS[id].color + '"></span>' +
        '<span class="oc-txt">' + esc(OBJECTS[id].name) + '</span>' +
      '</label>';
    }).join('');
  }

  function readObjChecks() {
    var host = $('#edit-objects');
    if (!host) return [];
    return Array.prototype.slice.call(host.querySelectorAll('.obj-chip.is-on'))
      .map(function (el) { return el.dataset.objChip; });
  }

  // 点击切换，超过 2 个时拒绝
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-obj-chip]');
    if (!chip) return;
    e.preventDefault();
    var host = chip.parentElement;
    var onCount = host.querySelectorAll('.obj-chip.is-on').length;
    var isOn = chip.classList.contains('is-on');

    if (!isOn && onCount >= 2) {
      showToast('最多挂 2 个对象，先取消一个');
      return;
    }
    chip.classList.toggle('is-on');
  });

  /* 写回：把勾选结果落到 block.objectIds，并同步 objectId（兼容旧读取） */
  function applyObjChecks(block) {
    var ids = readObjChecks();
    if (ids.length) {
      block.objectIds = ids;
      block.objectId = ids[0];     // 主归属
    } else {
      delete block.objectIds;
      delete block.objectId;
    }
  }

  /* ============================================================
     31. 撤销栈（决定 #9：只有写数据的命令进栈）
     ============================================================ */

  var undoStack = [];
  var UNDO_LIMIT = 20;

  // 记录一次可撤销的动作：{ label, undo: fn }
  function pushUndo(label, undoFn) {
    undoStack.push({ label: label, undo: undoFn, at: Date.now() });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    paintUndoHint();
  }

  function canUndo() { return undoStack.length > 0; }

  function doUndo() {
    if (!undoStack.length) { showToast('没有可撤销的操作'); return; }
    var item = undoStack.pop();
    try { item.undo(); } catch (e) { showToast('撤销失败'); return; }
    // 撤销后全量重渲染
    renderToday(); renderInbox(); renderCourses(); renderCalendar();
    renderObjects(); renderNotes(); renderCosts(); renderObjectRail();
    applyScope(); syncNavBadges();
    paintUndoHint();
    showToast('已撤销：' + item.label);
  }

  var undoHintTimer = null;

  function paintUndoHint() {
    var el = document.getElementById('undo-hint');
    if (!el) return;

    clearTimeout(undoHintTimer);

    if (!canUndo()) { el.hidden = true; return; }

    el.hidden = false;
    el.querySelector('b').textContent = undoStack[undoStack.length - 1].label;

    // 2 秒后自动隐去（不挡内容，也不强迫用户处理）
    undoHintTimer = setTimeout(function () {
      el.hidden = true;
    }, 2000);
  }

  // Ctrl/Cmd + Z 撤销（只在真正可编辑的文本框中让给编辑器）
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    var el = document.activeElement;
    var tag = el ? el.tagName : '';
    var isTextField = (tag === 'TEXTAREA') ||
                      (tag === 'INPUT' && /^(text|search|email|url|tel|password|number)$/i.test(el.type || 'text'));
    // 编辑器打开时也让给编辑器
    if (isTextField && el.value && el.value.length > 0) return;
    if (document.getElementById('drawer') && document.getElementById('drawer').classList.contains('is-open') &&
        document.querySelector('#drawer input, #drawer textarea')) {
      if (isTextField) return;
    }
    e.preventDefault();
    doUndo();
  });

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-undo]')) {
      e.preventDefault();
      doUndo();
    }
  });

  /* ---------- 把写操作包装成可撤销 ---------- */
  // 创建
  var _addBlock = addBlock;
  addBlock = function (data) {
    var before = store.blocks.length;
    var block = _addBlock(data);
    pushUndo('新建：' + block.title.slice(0, 12), function () {
      store.blocks = store.blocks.filter(function (b) { return b.id !== block.id; });
      persist(true);
    });
    return block;
  };

  // 删除
  var _deleteBlock = deleteBlock;
  deleteBlock = function () {
    var id = editingId;
    var removed = store.blocks.filter(function (b) { return b.id === id; })[0];
    _deleteBlock();
    if (removed) {
      pushUndo('删除：' + removed.title.slice(0, 12), function () {
        store.blocks.push(removed);
        persist(true);
      });
    }
  };

  // 完成状态切换
  var _toggleBlockDone = toggleBlockDone;
  toggleBlockDone = function (id) {
    var was = store.blocks.filter(function (b) { return b.id === id; })[0];
    var before = was ? was.done : null;
    var now = _toggleBlockDone(id);
    if (before !== null) {
      pushUndo((now ? '已完成：' : '已恢复：') + (was && was.title ? was.title.slice(0, 12) : ''), function () {
        var b = store.blocks.filter(function (x) { return x.id === id; })[0];
        if (b) { b.done = before; persist(true); }
      });
    }
    return now;
  };

  // 收件转事项
  var _inboxToItem = inboxToItem;
  inboxToItem = function (inboxId, objectId) {
    var snapshot = JSON.parse(JSON.stringify(store.inbox));
    var snapshotBlocks = store.blocks.length;
    var block = _inboxToItem(inboxId, objectId);
    if (block) {
      pushUndo('收件转事项：' + block.title.slice(0, 10), function () {
        store.inbox = snapshot;
        store.blocks = store.blocks.filter(function (b) { return b.id !== block.id; });
        persist(true);
      });
    }
    return block;
  };

  /* ============================================================
     32. 功能开关（决定 #10：关闭即不显示，不提示「已关闭」）
     ============================================================ */

  // 功能定义：id → 影响的导航项与视图
  var FEATURE_MAP = {
    today:     { name: '今天',       nav: 'today' },
    inbox:     { name: '收件箱',     nav: 'inbox' },
    tasks:     { name: '事项',       nav: 'tasks' },
    review:    { name: '轻复盘',     nav: 'review' },
    templates: { name: '办事模板',   nav: 'templates' },
    courses:   { name: '课表',       nav: 'courses' },
    calendar:  { name: '日历',       nav: 'calendar' },
    objects:   { name: '对象',       nav: 'objects' },
    notes:     { name: '随记',       nav: 'notes' },
    costs:     { name: '费用',       nav: 'costs' },
    'expense-analysis': { name: '消费分析', nav: 'expense-analysis' },
    members:   { name: '联系人',     nav: 'members' },
    files:     { name: '附件',       nav: 'files' },
    belongings:{ name: '物品与期限', nav: 'belongings' },
    focus:     { name: '番茄钟',     nav: 'focus' },
    refman:    { name: '文献清单',   nav: 'refman' }
  };

  var FEATURE_ORDER = Object.keys(FEATURE_MAP);

  // 所有默认开启
  function defaultFeatures() {
    var o = {};
    FEATURE_ORDER.forEach(function (k) { o[k] = true; });
    return o;
  }

  function featureOn(id) {
    if (!store.features) store.features = defaultFeatures();
    return store.features[id] !== false;
  }

  function setFeature(id, on) {
    if (!store.features) store.features = defaultFeatures();
    store.features[id] = !!on;
    persist(true);
    applyFeatures();
  }

  // 应用：隐藏导航项 + 视图；如果当前页被关，跳走
  function applyFeatures() {
    var current = (document.querySelector('[data-view][data-active]') || {}).dataset;
    var currentView = current && current.view;

    FEATURE_ORDER.forEach(function (id) {
      var stage = installStage(id);
      var navOn = featureOn(id) && stage === 'opened';
      var navBtn = document.querySelector('.rail-item[data-nav="' + FEATURE_MAP[id].nav + '"]');
      if (navBtn) navBtn.hidden = !navOn;

      var view = document.querySelector('[data-view="' + FEATURE_MAP[id].nav + '"]');
      if (view) {
        // 番茄钟 / 文献清单未打开时保留门禁页；关闭或删除后整页收起
        var gateView = id === 'focus' || id === 'refman';
        view.hidden = gateView ? !featureOn(id) : !navOn;
      }
    });

    // 帮助页、管理页与设置始终可见
    ['map', 'plugins', 'settings'].forEach(function (v) {
      var view = document.querySelector('[data-view="' + v + '"]');
      if (view) view.hidden = false;
    });

    // 当前页被关掉 → 跳到第一个还开着的
    if (currentView && FEATURE_MAP[currentView] && !featureOn(currentView)) {
      var fallback = FEATURE_ORDER.filter(function (id) {
        return featureOn(id) && installStage(id) === 'opened';
      })[0];
      if (fallback) { try { go(FEATURE_MAP[fallback].nav); } catch (e) {} }
    }
  }

  /* ============================================================
     32b. 安装阶段：未下载 → 已下载未打开 → 已打开
     ============================================================ */

  var INSTALL_DEFAULT = { focus: 'not-downloaded', refman: 'downloaded' };
  var INSTALL_LABEL = { 'not-downloaded': '未下载', downloaded: '未打开', opened: '' };

  function installStage(id) {
    if (!store.installs) store.installs = {};
    return store.installs[id] || INSTALL_DEFAULT[id] || 'opened';
  }

  function setInstallStage(id, stage) {
    if (!store.installs) store.installs = {};
    store.installs[id] = stage;
    persist(true);
    applyFeatures();
    applyInstalls();
    renderFeatureManager();
  }

  function applyInstalls() {
    ['focus', 'refman'].forEach(function (id) {
      var stage = installStage(id);
      var name = FEATURE_MAP[id].name;
      var gate = document.getElementById('gate-' + id);
      var live = document.getElementById('live-' + id);
      if (gate) gate.hidden = stage === 'opened';
      if (live) live.hidden = stage !== 'opened';

      // 未打开的功能不出现在功能栏；入口留在功能全貌/功能管理里
      var railItem = document.querySelector('#rail-nav .rail-item[data-nav="' + id + '"]');
      if (railItem) railItem.hidden = stage !== 'opened';

      var badge = document.querySelector('[data-state-badge="' + id + '"]');
      if (badge) {
        badge.textContent = INSTALL_LABEL[stage];
        badge.hidden = !INSTALL_LABEL[stage];
      }

      if (!gate || stage === 'opened') return;
      var title = gate.querySelector('[data-gate-title]');
      var desc = gate.querySelector('[data-gate-desc]');
      var action = gate.querySelector('[data-gate-action]');
      if (stage === 'not-downloaded') {
        if (title) title.textContent = name + '尚未下载';
        if (desc) desc.textContent = '按需下载，下载后才会出现在工具组里；其他功能不受影响。';
        if (action) action.textContent = '下载';
      } else {
        if (title) title.textContent = name + '已下载';
        if (desc) desc.textContent = '还没有打开过。打开后在这一页继续使用。';
        if (action) action.textContent = '打开';
      }
    });
  }

  /* ---------- 功能管理：卡片操作 + 插件市场 ---------- */

  var marketLoading = {};
  var marketTimers = {};

  function featureCardId(card) {
    var nameEl = card.querySelector('.feat-name');
    if (!nameEl) return null;
    var name = nameEl.textContent.trim();
    var found = null;
    FEATURE_ORDER.forEach(function (id) {
      if (FEATURE_MAP[id].name === name) found = id;
    });
    return found;
  }

  function updateFeatureGroupNotes(host) {
    var groups = host.querySelectorAll('#feature-groups > .panel');
    Array.prototype.forEach.call(groups, function (panel) {
      var cards = Array.prototype.slice.call(panel.querySelectorAll('.feat-card'));
      if (!cards.length) return;
      var note = panel.querySelector('.panel-head .note');
      if (!note) return;
      var visible = cards.filter(function (c) { return !c.hidden; });
      if (!visible.length) { note.textContent = '0 项'; return; }
      var on = visible.filter(function (card) {
        var id = card.dataset.featCard;
        return !id || (featureOn(id) && installStage(id) === 'opened');
      }).length;
      note.textContent = visible.length + ' 项 · ' + (on === visible.length ? '全开' : on + ' 项已开');
    });
  }

  function renderMarket(cards) {
    var list = document.getElementById('market-list');
    if (!list) return;
    var ids = FEATURE_ORDER.filter(function (id) { return installStage(id) === 'not-downloaded'; });
    var count = document.getElementById('market-count');
    if (count) count.textContent = ids.length + ' 项';

    if (!ids.length) {
      list.innerHTML = '<p class="market-empty">都下载好了。<br>删除的功能会回到这里。</p>';
      return;
    }

    list.innerHTML = ids.map(function (id) {
      var card = cards[id];
      var ico = card ? card.querySelector('.feat-ico') : null;
      var descEl = card ? card.querySelector('.feat-desc') : null;
      var color = card ? card.style.getPropertyValue('--c').trim() : '';
      var loading = !!marketLoading[id];
      return '<div class="market-row"' + (color ? ' style="--c:' + color + '"' : '') + '>' +
        '<span class="feat-ico market-ico">' + (ico ? ico.innerHTML : '') + '</span>' +
        '<div class="market-body">' +
          '<p class="market-name">' + esc(FEATURE_MAP[id].name) + '</p>' +
          '<p class="market-desc">' + esc(descEl ? descEl.textContent.trim() : '按需下载后使用。') + '</p>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm" type="button" data-feature-download="' + id + '"' +
          (loading ? ' disabled' : '') + '>' + (loading ? '下载中…' : '下载') + '</button>' +
      '</div>';
    }).join('');
  }

  function renderFeatureManager() {
    var host = document.querySelector('[data-view="plugins"]');
    if (!host) return;
    var cards = {};

    Array.prototype.forEach.call(host.querySelectorAll('.feat-card'), function (card) {
      var id = featureCardId(card);
      if (!id) return;
      cards[id] = card;
      card.dataset.featCard = id;
      card.classList.add('is-managed');

      var sw = card.querySelector('.switch');
      if (sw) sw.hidden = true;

      var stage = installStage(id);
      var on = featureOn(id);
      card.hidden = stage === 'not-downloaded';

      var pill = card.querySelector('[data-plugin-state="' + id + '"]');
      if (pill) {
        var label = stage === 'downloaded' ? '未打开' : (!on ? '已关闭' : '');
        pill.textContent = label;
        pill.hidden = !label;
      }

      var actions = card.querySelector('.feat-actions');
      if (!actions) {
        actions = document.createElement('div');
        actions.className = 'feat-actions';
        var head = card.querySelector('.feat-head');
        if (head) head.insertAdjacentElement('afterend', actions);
      }
      var openLabel = (on && stage === 'opened') ? '关闭' : '打开';
      actions.innerHTML =
        '<button class="feat-act is-primary" type="button" data-feature-open="' + id + '">' + openLabel + '</button>' +
        '<button class="feat-act is-danger" type="button" data-feature-delete="' + id + '">删除</button>';
    });

    updateFeatureGroupNotes(host);
    renderMarket(cards);
  }

  // 功能卡：打开 / 关闭 / 删除
  document.addEventListener('click', function (e) {
    var openBtn = e.target.closest('[data-feature-open]');
    if (openBtn) {
      e.preventDefault();
      e.stopPropagation();
      var openId = openBtn.dataset.featureOpen;
      if (!FEATURE_MAP[openId]) return;
      var isOpen = featureOn(openId) && installStage(openId) === 'opened';
      if (isOpen) {
        setFeature(openId, false);
        renderFeatureManager();
        showToast('已关闭：' + FEATURE_MAP[openId].name);
        return;
      }
      setInstallStage(openId, 'opened');
      setFeature(openId, true);
      renderFeatureManager();
      showToast('已打开：' + FEATURE_MAP[openId].name);
      if (FEATURE_MAP[openId].nav) go(FEATURE_MAP[openId].nav);
      return;
    }

    var delBtn = e.target.closest('[data-feature-delete]');
    if (delBtn) {
      e.preventDefault();
      e.stopPropagation();
      var delId = delBtn.dataset.featureDelete;
      if (!FEATURE_MAP[delId]) return;
      var prevStage = installStage(delId);
      var prevOn = featureOn(delId);
      var delName = FEATURE_MAP[delId].name;
      setFeature(delId, false);
      setInstallStage(delId, 'not-downloaded');
      renderFeatureManager();
      pushUndo('已删除：' + delName, function () {
        setInstallStage(delId, prevStage);
        setFeature(delId, prevOn);
        renderFeatureManager();
      });
      showToast('已删除：' + delName + '，可从插件市场重新下载');
      return;
    }

    var dlBtn = e.target.closest('[data-feature-download]');
    if (dlBtn) {
      e.preventDefault();
      var dlId = dlBtn.dataset.featureDownload;
      if (!FEATURE_MAP[dlId] || marketLoading[dlId]) return;
      marketLoading[dlId] = true;
      renderFeatureManager();
      marketTimers[dlId] = setTimeout(function () {
        delete marketLoading[dlId];
        delete marketTimers[dlId];
        setInstallStage(dlId, 'downloaded');
        showToast(FEATURE_MAP[dlId].name + '已下载，点「打开」启用');
      }, 650);
      return;
    }

    var resetBtn = e.target.closest('[data-feature-reset]');
    if (resetBtn) {
      e.preventDefault();
      Object.keys(marketTimers).forEach(function (id) {
        clearTimeout(marketTimers[id]);
        delete marketTimers[id];
        delete marketLoading[id];
      });
      store.features = defaultFeatures();
      store.installs = {};
      persist(true);
      applyFeatures();
      applyInstalls();
      renderFeatureManager();
      showToast('已恢复默认：番茄钟待下载，文献清单待打开');
    }
  });

  // 点开关（工具与管理中始终可用的项）
  document.addEventListener('click', function (e) {
    var sw = e.target.closest('.switch[data-feature]');
    if (!sw) return;
    e.preventDefault();
    e.stopPropagation();
    var id = sw.dataset.feature;
    var next = !featureOn(id);
    setFeature(id, next);
    sw.setAttribute('aria-checked', next ? 'true' : 'false');
    showToast((next ? '已开启：' : '已关闭：') + FEATURE_MAP[id].name);
  }, true);

  // 门禁页的下载 / 打开
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-install]');
    if (!btn) return;
    e.preventDefault();
    var id = btn.dataset.install;
    if (!FEATURE_MAP[id]) return;
    var stage = installStage(id);
    var next = stage === 'not-downloaded' ? 'downloaded' : 'opened';
    setInstallStage(id, next);
    var name = FEATURE_MAP[id].name;
    showToast(next === 'downloaded' ? name + '已下载，尚未打开' : name + '已打开');
  });

  /* ============================================================
     33. 今天聚合口（决定 #11：今天不认识具体插件，只认汇总）
     ============================================================
     各数据源声明「我能往时间线交条目」，基座负责合并排序。
     加新数据源不用改 renderToday。
     ============================================================ */

  // 汇总提供者注册表
  var TODAY_SOURCES = [];

  function registerTodaySource(spec) {
    // spec: { id, label, color, provide(dayIndex, week) → entries[] }
    TODAY_SOURCES.push(spec);
  }

  // 内置源 1：事项/安排
  registerTodaySource({
    id: 'blocks',
    label: '安排',
    provide: function (dayIndex) {
      var iso = addDaysISO(ANCHOR_ISO, dayIndex);
      return blocksOnDate(iso)
        .map(function (b) {
          return {
            kind: 'block',
            refId: b.id,
            start: b.start,
            end: b.end,
            title: b.title,
            place: b.place || '',
            done: !!b.done,
            alarm: !!b.alarm,
            type: b.kind || 'life',
            objectIds: b.objectIds || (b.objectId ? [b.objectId] : []),
            source: 'blocks'
          };
        });
    }
  });

  // 内置源 2：课表（只补充「当天有课但没在 blocks 里」的，避免重复）
  registerTodaySource({
    id: 'courses',
    label: '课表',
    provide: function (dayIndex, week) {
      var existing = {};
      var iso = addDaysISO(ANCHOR_ISO, dayIndex);
      store.blocks.forEach(function (b) {
        if (blockDate(b) === iso) existing[(b.title || '').trim()] = true;
      });

      return store.courses
        .filter(function (c) {
          if (c.day !== dayIndex) return false;
          if (week < (c.weekFrom || 1) || week > (c.weekTo || 16)) return false;
          return !existing[(c.name || '').trim()];   // 已有同名安排则不重复
        })
        .map(function (c) {
          var pStart = PERIODS[(c.start || 1) - 1];
          var pEnd = PERIODS[Math.min((c.end || c.start || 1) - 1, PERIODS.length - 1)];
          return {
            kind: 'course',
            refId: c.id,
            start: pStart ? pStart.start : 8 * 60,
            end: pEnd ? pEnd.end : 9 * 60,
            title: c.name,
            place: [c.room, c.teacher].filter(Boolean).join(' · '),
            done: false,
            type: 'course',
            objectIds: [],
            source: 'courses'
          };
        });
    }
  });

  // 内置源 3：物品期限（当天到期的）
  registerTodaySource({
    id: 'belongings',
    label: '物品',
    provide: function (dayIndex) {
      // 物品期限按当天日期匹配
      var iso = addDaysISO(ANCHOR_ISO, dayIndex);
      return (store.standalone.belongings || [])
        .filter(function (b) { return b.status !== 'done' && b.dueDate === iso; })
        .map(function (b) {
          return {
            kind: 'belonging',
            refId: b.id,
            start: 22 * 60,     // 到期类放在当天最后
            end: 22 * 60 + 30,
            title: b.name,
            place: b.location || '',
            done: false,
            type: 'deadline',
            objectIds: [],
            source: 'belongings'
          };
        });
    }
  });

  /**
   * 汇总：问所有源要条目 → 合并 → 排序。
   * 关键：renderToday 只调用这个函数，不认识具体源。
   */
  function collectToday(dayIndex, week) {
    var merged = [];
    TODAY_SOURCES.forEach(function (src) {
      var items = [];
      try {
        items = src.provide(dayIndex, week) || [];
      } catch (e) {
        // 单个源失败不影响其他源
        items = [];
      }
      items.forEach(function (it) {
        it.sourceLabel = src.label;
        merged.push(it);
      });
    });

    merged.sort(function (a, b) {
      if (a.start !== b.start) return a.start - b.start;
      return (a.title || '').localeCompare(b.title || '');
    });

    return merged;
  }

  /* ============================================================
     34. 事项页：从 store.blocks 渲染 + 真实筛选
     ============================================================ */

  var taskFilter = 'all';

  function taskDueInfo(b) {
    // 以演示日 2026-11-12 作为"今天"，按具体日期计算
    var iso = blockDate(b);
    var offset = daysBetweenISO(DEMO_ISO, iso);
    var d = parseISO(iso);
    var weekEnd = addDaysISO(ANCHOR_ISO, 6);   // 本周日 11-15

    return {
      dueDate: iso,
      dueDay: d ? d.getDate() : DEMO_DAY,
      isToday: offset === 0,
      isPast: offset < 0 && !b.done,
      isThisWeek: offset >= 0 && iso <= weekEnd,
      dayOffset: offset
    };
  }

  function taskMatchesFilter(b, filter) {
    var info = taskDueInfo(b);
    if (filter === 'done') return !!b.done;
    if (b.done && filter !== 'all') return false;

    if (filter === 'all') return true;
    if (filter === 'today') return info.isToday;
    if (filter === 'week') return info.isThisWeek;
    if (filter === 'overdue') return info.isPast;
    return true;
  }

  function renderTasks() {
    var host = document.getElementById('tasks-list');
    if (!host) return;

    // 事项来源：store.blocks 里未完成的 + 已完成的
    var all = store.blocks.slice().sort(function (a, b) {
      return blockDate(a).localeCompare(blockDate(b)) || (a.start - b.start);
    });

    // 更新计数
    var counts = {
      all: all.length,
      today: all.filter(function (b) { return taskMatchesFilter(b, 'today'); }).length,
      week: all.filter(function (b) { return taskMatchesFilter(b, 'week'); }).length,
      overdue: all.filter(function (b) { return taskMatchesFilter(b, 'overdue'); }).length,
      done: all.filter(function (b) { return taskMatchesFilter(b, 'done'); }).length
    };
    Object.keys(counts).forEach(function (k) {
      var el = document.querySelector('[data-count="' + k + '"]');
      if (el) el.textContent = counts[k];
    });

    // 筛选后的列表
    var list = all.filter(function (b) { return taskMatchesFilter(b, taskFilter); });

    if (!list.length) {
      host.innerHTML = '<div style="padding:34px 16px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        (taskFilter === 'all' ? '还没有事项。点右上角「新建事项」。' : '这个筛选下没有事项') +
      '</div>';
      renderUpcoming();
      return;
    }

    host.innerHTML = list.map(function (b) {
      var info = taskDueInfo(b);
      var color = b.objectId && OBJECTS[b.objectId] ? OBJECTS[b.objectId].color : '#8a93a6';
      var kindMeta = (typeof KIND_META !== 'undefined' && KIND_META[b.kind]) || { label: '日常' };

      // 到期显示
      var dueTxt = '', dueCls = '';
      if (info.isPast) { dueTxt = '逾期 ' + Math.abs(info.dayOffset) + ' 天'; dueCls = 'over'; }
      else if (info.isToday) { dueTxt = '今天'; dueCls = 'soon'; }
      else if (info.dayOffset === 1) { dueTxt = '明天'; dueCls = 'soon'; }
      else { dueTxt = dateLabel(info.dueDate); }

      // 对象标签
      var objIds = b.objectIds || (b.objectId ? [b.objectId] : []);
      var objTags = objIds.map(function (id) {
        if (!OBJECTS[id]) return '';
        return '<span class="tag colored" style="--c:' + OBJECTS[id].color + '">' + esc(OBJECTS[id].name) + '</span>';
      }).join('');

      return '<div class="row is-clickable' + (b.done ? ' is-done' : '') + '"' +
        ' data-task-open="' + esc(b.id) + '" data-belong="' + esc(objIds.join(' ')) + '" style="--c:' + color + '">' +
        '<span class="check' + (b.done ? ' is-done' : '') + '" data-task-toggle="' + esc(b.id) + '"></span>' +
        '<div class="row-body">' +
          '<p class="row-title' + (b.done ? ' is-done' : '') + '">' + esc(b.title) + '</p>' +
          (b.place ? '<p class="row-desc">' + esc(b.place) + '</p>' : '') +
          '<p class="row-meta">' +
            '<span class="tag">' + kindMeta.label + '</span>' +
            objTags +
            (info.isPast ? '<span class="tag" style="color:var(--danger)">逾期</span>' : '') +
          '</p>' +
        '</div>' +
        '<div class="row-side"><b class="' + dueCls + '">' + dueTxt + '</b></div>' +
      '</div>';
    }).join('');

    // 摘要
    var sub = document.querySelector('[data-view="tasks"] .pagehead-sub');
    if (sub) {
      var overdue = counts.overdue;
      var dueSoon = all.filter(function (b) { return !b.done && taskDueInfo(b).isToday; }).length;
      sub.innerHTML = '<span>' + counts.all + ' 件事</span>' +
        '<i class="sep-dot"></i><span>' + dueSoon + ' 件今天</span>' +
        (overdue ? '<i class="sep-dot"></i><span class="pill danger">' + overdue + ' 件已逾期</span>' : '');
    }

    renderUpcoming();
    applyScope();
  }

  /* 侧栏与轻复盘：同样从 store.blocks 生成，点开各自的真实记录 */
  function dueTag(b) {
    var info = taskDueInfo(b);
    if (b.done) return '已完成';
    if (info.isPast) return '逾期 ' + Math.abs(info.dayOffset) + ' 天';
    if (info.isToday) return '今天';
    if (info.dayOffset === 1) return '明天';
    return dateLabel(info.dueDate);
  }

  function renderTodayTodos() {
    var host = $('#today-todos');
    if (!host) return;
    var list = todayBlocks().slice().sort(function (a, b) {
      return (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.start - b.start;
    });
    if (!list.length) {
      host.innerHTML = '<div style="padding:18px 12px;text-align:center;font-size:12px;color:var(--ink-4)">今天还没有待办。</div>';
      return;
    }
    host.innerHTML = list.map(function (b) {
      var ids = itemObjectIds(b);
      var meta = [dueTag(b)].concat(ids.map(objNameOf).filter(Boolean)).join(' · ');
      return '<div class="row is-clickable' + (b.done ? ' is-done' : '') + '"' +
        ' data-task-open="' + esc(b.id) + '" data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
        '<span class="check' + (b.done ? ' is-done' : '') + '" data-task-toggle="' + esc(b.id) + '"></span>' +
        '<div class="row-body"><p class="row-title' + (b.done ? ' is-done' : '') + '">' + esc(b.title) + '</p>' +
          '<p class="row-meta"><span>' + esc(meta) + '</span></p></div>' +
      '</div>';
    }).join('');
  }

  function renderUpcoming() {
    var host = $('#tasks-due-list');
    if (!host) return;
    var list = store.blocks.filter(function (b) { return !b.done; })
      .sort(function (a, b) { return blockDate(a).localeCompare(blockDate(b)) || a.start - b.start; })
      .slice(0, 4);
    host.innerHTML = list.length ? list.map(function (b) {
      var ids = itemObjectIds(b);
      return '<div class="row is-clickable" data-task-open="' + esc(b.id) + '"' +
        ' data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
        '<i class="row-line"></i>' +
        '<div class="row-body"><p class="row-title">' + esc(b.title) + '</p>' +
          '<p class="row-meta"><span>' + esc(dueTag(b)) + '</span>' +
          (ids.length ? '<i class="sep-dot"></i><span>' + esc(ids.map(objNameOf).join(' · ')) + '</span>' : '') +
          '</p></div>' +
      '</div>';
    }).join('') : '<p class="edit-hint">没有待办。</p>';
  }

  function renderReview() {
    var weekEnd = addDaysISO(ANCHOR_ISO, 6);
    var overdue = store.blocks.filter(function (b) { return !b.done && taskDueInfo(b).isPast; })
      .sort(function (a, b) { return blockDate(a).localeCompare(blockDate(b)); });
    var follow = overdue.length ? overdue : store.blocks.filter(function (b) {
      return !b.done && blockDate(b) === DEMO_ISO;
    });

    var followHost = $('#review-followup');
    if (followHost) {
      followHost.innerHTML = follow.length ? follow.slice(0, 4).map(function (b) {
        var ids = itemObjectIds(b);
        return '<div class="row is-clickable" data-task-open="' + esc(b.id) + '"' +
          ' data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body"><p class="row-title">' + esc(b.title) + '</p>' +
            (b.place ? '<p class="row-desc">' + esc(b.place) + '</p>' : '') +
            '<p class="row-meta"><span class="tag">' + esc(dueTag(b)) + '</span></p></div>' +
          '<div class="row-side"><b>' + (taskDueInfo(b).isPast ? '顺延' : '今天') + '</b></div>' +
        '</div>';
      }).join('') : '<p class="edit-hint">今天没有需要跟进的条目。</p>';
    }
    var followCount = $('#review-followup-count');
    if (followCount) followCount.textContent = follow.length;

    var remain = store.blocks.filter(function (b) {
      var iso = blockDate(b);
      return !b.done && iso > DEMO_ISO && iso <= weekEnd;
    }).sort(function (a, b) { return blockDate(a).localeCompare(blockDate(b)) || a.start - b.start; });

    var remainHost = $('#review-remaining');
    if (remainHost) {
      remainHost.innerHTML = remain.length ? remain.map(function (b) {
        var ids = itemObjectIds(b);
        var left = daysBetweenISO(DEMO_ISO, blockDate(b));
        return '<div class="row is-clickable" data-task-open="' + esc(b.id) + '"' +
          ' data-belong="' + esc(ids.join(' ')) + '" style="--c:' + itemColor(b) + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body"><p class="row-title">' + esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + esc(dateLabel(blockDate(b)) + ' ' + WEEKDAYS[weekdayOfISO(blockDate(b))]) +
            '</span><i class="sep-dot"></i><span>还剩 ' + left + ' 天</span></p></div>' +
        '</div>';
      }).join('') : '<p class="edit-hint">这周剩下的日程已经清空。</p>';
    }
  }

  /* 事项增删改后统一刷新所有读同一份数据的位置 */
  function refreshAfterBlockChange() {
    renderToday();
    renderTasks();
    renderReview();
    renderCalendar();
    renderObjects();
    renderObjectRail();
    syncNavBadges();
    applyScope();
  }

  /* 筛选点击：真过滤 */
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-task-filter]');
    if (!chip) return;
    e.preventDefault();
    taskFilter = chip.dataset.taskFilter;
    document.querySelectorAll('[data-task-filter]').forEach(function (c) {
      c.setAttribute('aria-selected', String(c.dataset.taskFilter === taskFilter));
    });
    renderTasks();
  });

  /* 点事项 → 编辑器 */
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-task-toggle]');
    if (toggle) {
      e.preventDefault();
      e.stopPropagation();
      var id = toggle.dataset.taskToggle;
      toggleBlockDone(id);
      refreshAfterBlockChange();
      return;
    }

    var row = e.target.closest('[data-task-open]');
    if (!row) return;
    e.preventDefault();
    openEditor(row.dataset.taskOpen);
  });

  /* ============================================================
     35. 课表设置（5 个子页，按用户截图）
     ============================================================ */

  var csTab = 'manage';   // manage | io | batch | periods | display

  var CS_TABS = [
    { id: 'manage',  label: '课表管理' },
    { id: 'io',      label: '导入' },
    { id: 'batch',   label: '批量编辑' },
    { id: 'periods', label: '作息时间' },
    { id: 'display', label: '课表显示' }
  ];

  function openCourseSettings(tab) {
    csTab = tab || 'manage';
    renderCourseSettings();
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  function renderCourseSettings() {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '课表设置';
    if (drawerSub) drawerSub.textContent = '管理当前课表和课程资料';

    var tabsHtml = CS_TABS.map(function (t) {
      return '<button type="button" class="cs-tab' + (csTab === t.id ? ' is-on' : '') +
        '" data-cs-tab="' + t.id + '">' + t.label + '</button>';
    }).join('');

    var body = '';
    if (csTab === 'manage') body = csPaneManage();
    else if (csTab === 'io') body = csPaneIO();
    else if (csTab === 'batch') body = csPaneBatch();
    else if (csTab === 'periods') body = csPanePeriods();
    else body = csPaneDisplay();

    drawerBody.innerHTML = '<div class="cs-tabs">' + tabsHtml + '</div><div class="cs-pane">' + body + '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML = '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    }
  }

  /* ---------- 子页 1：课表管理 ---------- */
  function csPaneManage() {
    var all = store.courseTables || [{ id: 'default', name: (store.courseConfig && store.courseConfig.name) || '2026 秋季学期' }];
    var activeId = store.activeCourseTableId || 'default';
    var cfg = store.courseConfig || {};

    var opts = all.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (activeId === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>';
    }).join('');

    return '<div class="edit-form">' +
      '<div class="edit-field"><label for="cs-current">当前课表</label>' +
        '<div style="display:flex;gap:7px">' +
          '<select id="cs-current" style="flex:1">' + opts + '</select>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-cs-new-table>＋ 新建课表</button>' +
        '</div>' +
      '</div>' +
      '<div class="edit-field"><label for="cs-name">课表名称</label>' +
        '<input id="cs-name" type="text" maxlength="30" value="' + esc(cfg.name || '2026 秋季学期') + '"></div>' +
      '<div class="edit-row2">' +
        '<div class="edit-field"><label for="cs-start">开学日（第 1 周周一）</label>' +
          '<input id="cs-start" type="date" value="' + esc(cfg.start || '2026-11-09') + '"></div>' +
        '<div class="edit-field"><label for="cs-weeks">总周数</label>' +
          '<input id="cs-weeks" type="number" min="1" max="30" value="' + (cfg.weeks || 16) + '"></div>' +
      '</div>' +
      '<div style="display:flex;gap:7px;margin-top:4px">' +
        '<button class="btn btn-primary btn-sm" type="button" data-cs-save>保存课表信息</button>' +
        '<span class="spacer" style="flex:1"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-cs-delete-table style="color:var(--danger)">删除课表</button>' +
      '</div>' +
      '<p class="edit-hint">删除课表会同时删掉其中的 ' + store.courses.length + ' 门课程，不可撤销。</p>' +
    '</div>';
  }

  /* ---------- 子页 2：导入 ---------- */
  function csPaneIO() {
    return '<div class="edit-form">' +
      '<div class="cs-io-row">' +
        '<div><b>导入 CSV</b><small>粘贴文本，每行一门课</small></div>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-import-courses>导入</button>' +
      '</div>' +
      '<p class="edit-hint">导出统一放在「设置 → 本机数据」；这里只负责导入。</p>' +
      '<p class="edit-hint">网页版无法直接访问学校教务系统。如需自动导入，请用旧版参赛页的教务链路。</p>' +
    '</div>';
  }

  /* ---------- 子页 3：批量编辑 ---------- */
  function csPaneBatch() {
    if (!store.courses.length) {
      return '<div class="edit-form"><p class="edit-hint">还没有课程。</p></div>';
    }
    var rows = store.courses.map(function (c) {
      return '<label class="cs-batch-row">' +
        '<input type="checkbox" data-batch-course="' + esc(c.id) + '">' +
        '<span class="cs-batch-name">' + esc(c.name) + '</span>' +
        '<span class="cs-batch-meta">' + WEEKDAYS[c.day] + ' · 第 ' + c.start + '-' + c.end + ' 节</span>' +
      '</label>';
    }).join('');

    return '<div class="edit-form">' +
      '<div class="edit-field"><label>选择课程（可多选）</label>' +
        '<div class="cs-batch-list" id="cs-batch-list">' + rows + '</div>' +
      '</div>' +
      '<div class="edit-row2">' +
        '<div class="edit-field"><label for="cs-batch-week">改到第几周开始</label>' +
          '<input id="cs-batch-week" type="number" min="1" max="30" placeholder="留空不改"></div>' +
        '<div class="edit-field"><label>操作</label>' +
          '<button class="btn btn-primary btn-sm" type="button" data-cs-batch-apply style="width:100%">应用</button></div>' +
      '</div>' +
      '<p class="edit-hint">批量编辑目前支持统一调整起始周。更多操作后续接入。</p>' +
    '</div>';
  }

  /* ---------- 子页 4：作息时间 ---------- */
  function csPanePeriods() {
    var rows = PERIODS.map(function (p) {
      return '<div class="cs-period-row">' +
        '<span class="cs-period-n">第 ' + p.n + ' 节</span>' +
        '<input type="time" value="' + fmtTime(p.start) + '" data-pstart="' + p.n + '">' +
        '<input type="time" value="' + fmtTime(p.end) + '" data-pend="' + p.n + '">' +
      '</div>';
    }).join('');

    return '<div class="edit-form">' +
      '<p class="edit-hint">每节课的起止时间。修改后课表与今天的时间线同步更新。</p>' +
      '<div class="cs-period-head"><span>节次</span><span>开始</span><span>结束</span></div>' +
      '<div class="cs-period-list">' + rows + '</div>' +
      '<button class="btn btn-primary btn-sm" type="button" data-cs-save-periods style="margin-top:8px">保存作息</button>' +
    '</div>';
  }

  /* ---------- 子页 5：课表显示 ---------- */
  function csPaneDisplay() {
    var d = (store.courseConfig && store.courseConfig.display) || {};
    function sw(key, label, desc) {
      var on = d[key] !== false;
      return '<div class="cs-switch-row">' +
        '<div><b>' + label + '</b><small>' + desc + '</small></div>' +
        '<span class="switch" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" data-cs-display="' + key + '"></span>' +
      '</div>';
    }
    return '<div class="edit-form">' +
      sw('teacher', '显示教师', '课程卡里显示教师姓名') +
      sw('room', '显示教室', '课程卡里显示上课地点') +
      sw('weeks', '显示周次', '课程卡里显示周次范围') +
      sw('weekend', '显示周末', '关闭后周六周日两列隐藏') +
      sw('todayHighlight', '高亮今天', '今天整列淡色背景') +
      '<p class="edit-hint">这些开关只影响显示，不改动课程数据。</p>' +
    '</div>';
  }

  /* ---------- 交互 ---------- */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-cs-tab]');
    if (tab) { csTab = tab.dataset.csTab; renderCourseSettings(); return; }

    if (e.target.closest('[data-cs-save]')) {
      var cfg = store.courseConfig || {};
      cfg.name = ($('#cs-name') && $('#cs-name').value || '').trim() || '课表';
      cfg.start = $('#cs-start') ? $('#cs-start').value : '2026-11-09';
      cfg.weeks = parseInt($('#cs-weeks').value, 10) || 16;
      store.courseConfig = cfg;
      persist(true);
      renderCourses();
      showToast('课表信息已保存');
      return;
    }

    if (e.target.closest('[data-cs-new-table]')) {
      store.courseTables = store.courseTables || [];
      var n = store.courseTables.length + 1;
      store.courseTables.push({ id: 'ct-' + Date.now().toString(36), name: '课表 ' + n });
      persist(true);
      renderCourseSettings();
      showToast('已新建课表 ' + n);
      return;
    }

    if (e.target.closest('[data-cs-delete-table]')) {
      if (store.courses.length) {
        showToast('请先删除或转移课表里的 ' + store.courses.length + ' 门课程');
        return;
      }
      showToast('课表为空，不会删除');
      return;
    }

    if (e.target.closest('[data-cs-batch-apply]')) {
      var checked = Array.prototype.slice.call(document.querySelectorAll('[data-batch-course]:checked'))
        .map(function (c) { return c.dataset.batchCourse; });
      if (!checked.length) { showToast('先勾选课程'); return; }
      var weekVal = parseInt($('#cs-batch-week').value, 10);
      if (!isNaN(weekVal)) {
        store.courses.forEach(function (c) {
          if (checked.indexOf(c.id) >= 0) c.weekFrom = weekVal;
        });
        persist(true);
        renderCourses();
        showToast('已更新 ' + checked.length + ' 门课程');
      } else {
        showToast('填写要改成的起始周');
      }
      return;
    }

    if (e.target.closest('[data-cs-save-periods]')) {
      document.querySelectorAll('[data-pstart]').forEach(function (inp) {
        var n = parseInt(inp.dataset.pstart, 10);
        var p = PERIODS[n - 1];
        if (!p) return;
        var v = readTime(inp.value, p.start);
        p.start = v;
        var endEl = document.querySelector('[data-pend="' + n + '"]');
        if (endEl) p.end = readTime(endEl.value, p.end);
      });
      persist(true);
      renderCourses();
      renderToday();
      showToast('作息已保存');
      return;
    }

    var disp = e.target.closest('[data-cs-display]');
    if (disp) {
      var key = disp.dataset.csDisplay;
      var cfg2 = store.courseConfig || {};
      cfg2.display = cfg2.display || {};
      var next = cfg2.display[key] === false;
      cfg2.display[key] = next;
      store.courseConfig = cfg2;
      persist(true);
      disp.setAttribute('aria-checked', String(next));
      renderCourses();
      return;
    }
  });

  /* ============================================================
     36. 课表总览：汇总展示（学习桌面版）
     ============================================================
     内容：本周统计 / 今天的课 / 各天分布 / 周次进度
     ============================================================ */

  function renderCourseOverview() {
    var host = document.getElementById('course-overview');
    if (!host) return;

    var week = 11 + courseWeekOffset;
    var cfg = store.courseConfig || {};
    var totalWeeks = cfg.weeks || 16;

    var active = store.courses.filter(function (c) {
      return week >= (c.weekFrom || 1) && week <= (c.weekTo || 16);
    });

    // 统计
    var names = {};
    active.forEach(function (c) { names[c.name] = true; });
    var subjectCount = Object.keys(names).length;
    var totalPeriods = active.reduce(function (sum, c) {
      return sum + Math.max(1, (c.end || 1) - (c.start || 1) + 1);
    }, 0);

    // 今天的课
    var todays = active.filter(function (c) { return c.day === TODAY_INDEX; })
      .sort(function (a, b) { return a.start - b.start; });

    // 每天的课程数
    var byDay = [];
    for (var d = 0; d < 7; d++) {
      byDay.push(active.filter(function (c) { return c.day === d; }).length);
    }
    var maxDay = Math.max.apply(null, byDay.concat([1]));

    var html = '';

    /* ---------- 卡片 1：本周统计 ---------- */
    html += '<section class="co-card">' +
      '<div class="co-card-head"><h3>本周概览</h3><span class="co-week-tag">第 ' + week + ' / ' + totalWeeks + ' 周</span></div>' +
      '<div class="co-stats">' +
        '<div class="co-stat"><b>' + active.length + '</b><span>节次</span></div>' +
        '<div class="co-stat"><b>' + subjectCount + '</b><span>门课程</span></div>' +
        '<div class="co-stat"><b>' + totalPeriods + '</b><span>课时</span></div>' +
        '<div class="co-stat"><b>' + todays.length + '</b><span>今天</span></div>' +
      '</div>' +
      '<div class="co-progress">' +
        '<div class="co-progress-label"><span>学期进度</span><span>' + week + ' / ' + totalWeeks + ' 周</span></div>' +
        '<div class="co-progress-track"><div class="co-progress-fill" style="width:' +
          Math.min(100, Math.round(week / totalWeeks * 100)) + '%"></div></div>' +
      '</div>' +
    '</section>';

    /* ---------- 卡片 2：今天的课 ---------- */
    html += '<section class="co-card">' +
      '<div class="co-card-head"><h3>今天的课</h3>' +
        '<button class="co-more" type="button" data-course-view="day">看日视图</button></div>';
    if (!todays.length) {
      html += '<p class="co-empty">' + WEEKDAYS[TODAY_INDEX] + '没有课</p>';
    } else {
      html += '<div class="co-today-list">';
      todays.forEach(function (c) {
        var color = COURSE_COLOR[c.color] || '#5b6ee8';
        var pStart = PERIODS[(c.start || 1) - 1];
        var pEnd = PERIODS[Math.min((c.end || c.start || 1) - 1, PERIODS.length - 1)];
        var isNow = NOW_MIN >= (pStart ? pStart.start : 0) && NOW_MIN <= (pEnd ? pEnd.end : 0);
        html += '<div class="co-today-row' + (isNow ? ' is-now' : '') + '" style="--c:' + color + '"' +
          ' data-course="' + esc(c.id) + '" data-belong="' + esc(objectIdForName(c.name)) + '">' +
          '<span class="co-today-time">' + (pStart ? fmtTime(pStart.start) : '') + '</span>' +
          '<div class="co-today-body">' +
            '<b>' + esc(c.name) + '</b>' +
            '<span>' + esc([c.room, c.teacher].filter(Boolean).join(' · ') || '—') + '</span>' +
          '</div>' +
          (isNow ? '<span class="co-now-tag">进行中</span>' : '') +
        '</div>';
      });
      html += '</div>';
    }
    html += '</section>';

    /* ---------- 卡片 3：一周分布 ---------- */
    html += '<section class="co-card">' +
      '<div class="co-card-head"><h3>一周分布</h3>' +
        '<button class="co-more" type="button" data-course-view="week">看周视图</button></div>' +
      '<div class="co-dist">';
    for (var i = 0; i < 7; i++) {
      var pct = Math.round(byDay[i] / maxDay * 100);
      var isToday = i === TODAY_INDEX;
      html += '<div class="co-dist-row">' +
        '<span class="co-dist-day' + (isToday ? ' is-today' : '') + '">' + WEEKDAYS[i].replace('周', '') + '</span>' +
        '<div class="co-dist-track"><div class="co-dist-fill' + (isToday ? ' is-today' : '') +
          '" style="width:' + pct + '%"></div></div>' +
        '<span class="co-dist-n">' + byDay[i] + '</span>' +
      '</div>';
    }
    html += '</div></section>';

    /* ---------- 卡片 4：全部课程 ---------- */
    html += '<section class="co-card">' +
      '<div class="co-card-head"><h3>全部课程</h3><span class="co-count">' + subjectCount + ' 门</span></div>' +
      '<div class="co-course-list">';
    var seen = {};
    store.courses.forEach(function (c) {
      if (seen[c.name]) return;
      seen[c.name] = true;
      var color = COURSE_COLOR[c.color] || '#5b6ee8';
      var sessions = store.courses.filter(function (x) { return x.name === c.name; });
      var days = sessions.map(function (s) { return WEEKDAYS[s.day].replace('周', ''); });
      html += '<div class="co-course-row" data-belong="' + esc(objectIdForName(c.name)) + '" style="--c:' + color + '">' +
        '<span class="co-course-dot"></span>' +
        '<span class="co-course-name">' + esc(c.name) + '</span>' +
        '<span class="co-course-days">' + days.join(' · ') + '</span>' +
      '</div>';
    });
    html += '</div></section>';

    host.innerHTML = html;
    applyScope();
  }

  /* ============================================================
     37. 日历日视图
     ============================================================ */

  var calViewMode = 'month';   // month | week | day

  function weekNoOfISO(iso) {
    var diff = daysBetweenISO(ANCHOR_ISO, iso);
    return 11 + Math.floor(diff / 7);
  }

  function calDayItems(iso) {
    var dayIdx = weekdayOfISO(iso);
    var weekNo = weekNoOfISO(iso);

    var classes = store.courses.filter(function (c) {
      return c.day === dayIdx && weekNo >= (c.weekFrom || 1) && weekNo <= (c.weekTo || 16);
    }).sort(function (a, b) { return a.start - b.start; });

    var blocks = blocksOnDate(iso).sort(function (a, b) { return a.start - b.start; });

    // 同一天同一门课已经作为课次出现在事项里，只保留信息更全的那条
    var blockTitles = {};
    blocks.forEach(function (b) { blockTitles[b.title] = true; });

    var items = [];
    classes.forEach(function (c) {
      if (blockTitles[c.name]) return;
      var pStart = PERIODS[(c.start || 1) - 1];
      var pEnd = PERIODS[Math.min((c.end || c.start || 1) - 1, PERIODS.length - 1)];
      if (!pStart) return;
      items.push({
        start: pStart.start, end: pEnd ? pEnd.end : pStart.end,
        title: c.name,
        sub: [c.room, c.teacher].filter(Boolean).join(' · '),
        color: COURSE_COLOR[c.color] || '#5b6ee8',
        kind: 'course',
        belong: objectIdForName(c.name)
      });
    });
    blocks.forEach(function (b) {
      items.push({
        refId: b.id,
        start: b.start, end: b.end,
        title: b.title,
        sub: b.place || '',
        color: b.objectId && OBJECTS[b.objectId] ? OBJECTS[b.objectId].color : '#8a93a6',
        kind: 'block',
        done: b.done,
        belong: b.objectId || (b.objectIds || []).join(' ')
      });
    });
    items.sort(function (a, b) { return a.start - b.start; });
    return items;
  }

  function renderCalDayView() {
    var host = document.getElementById('cal-dayview');
    var weekHost = document.getElementById('cal-weekview');
    var grid = document.getElementById('cal-grid');
    if (!host) return;

    if (grid) grid.hidden = calViewMode !== 'month';
    host.hidden = calViewMode !== 'day';
    if (weekHost) weekHost.hidden = calViewMode !== 'week';
    if (calViewMode === 'week') { renderCalWeekView(); return; }
    if (calViewMode !== 'day') return;

    var items = calDayItems(calSelectedISO);

    var html = '<div class="cal-dayview-head">' +
      '<b>当天安排</b>' +
      '<span class="spacer"></span>' +
      '<span class="note">用上方箭头切换日期</span>' +
    '</div>';

    if (!items.length) {
      html += '<div class="cal-dv-empty">这一天没有安排</div>';
    } else {
      html += '<div class="cal-dayview-list">';
      items.forEach(function (it) {
        html += '<div class="cal-dayview-row' + (it.refId ? ' is-clickable' : '') + '"' +
          (it.refId ? ' data-cal-open="' + esc(it.refId) + '"' : '') +
          ' data-belong="' + esc(it.belong || '') + '" style="--c:' + it.color + '">' +
          '<span class="cal-dv-time">' + fmtTime(it.start) + '</span>' +
          '<div class="cal-dv-body">' +
            '<b>' + esc(it.title) + (it.done ? ' （已完成）' : '') + '</b>' +
            (it.sub ? '<span>' + esc(it.sub) + '</span>' : '') +
          '</div>' +
        '</div>';
      });
      html += '</div>';
    }

    host.innerHTML = html;
    applyScope();
  }

  function renderCalWeekView() {
    var host = document.getElementById('cal-weekview');
    if (!host) return;

    var dow = ['一', '二', '三', '四', '五', '六', '日'];
    var monday = addDaysISO(calSelectedISO, -weekdayOfISO(calSelectedISO));
    var html = '<div class="cw-grid">';
    for (var i = 0; i < 7; i++) {
      var iso = addDaysISO(monday, i);
      var d = parseISO(iso);
      var items = calDayItems(iso);
      html += '<div class="cw-col' + (iso === DEMO_ISO ? ' is-today' : '') + '">' +
        '<div class="cw-head"><b>周' + dow[i] + '</b><span>' + (d.getMonth() + 1) + '/' + d.getDate() + '</span></div>' +
        '<div class="cw-body">';
      if (!items.length) {
        html += '<div class="cw-empty">没有安排</div>';
      } else {
        items.forEach(function (it) {
          html += '<div class="cw-item' + (it.refId ? ' is-clickable' : '') + '"' +
            (it.refId ? ' data-cal-open="' + esc(it.refId) + '"' : '') +
            ' data-belong="' + esc(it.belong || '') + '" style="--c:' + it.color + '">' +
            '<b>' + esc(it.title) + (it.done ? '（已完成）' : '') + '</b>' +
            '<span>' + fmtTime(it.start) + (it.sub ? ' · ' + esc(it.sub) : '') + '</span>' +
          '</div>';
        });
      }
      html += '</div></div>';
    }
    html += '</div>';
    host.innerHTML = html;
    applyScope();
  }

  /* 视图切换 */
  document.addEventListener('click', function (e) {
    var v = e.target.closest('[data-cal-view]');
    if (!v) return;
    calViewMode = v.dataset.calView;
    document.querySelectorAll('[data-cal-view]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.calView === calViewMode));
    });
    renderCalendar();
    return;
  });

  function renderInbox() {
    var host = $('#inbox-body');
    if (!host) return;

    var list = store.inbox;
    var cnt = $('#inbox-count');
    if (cnt) cnt.textContent = list.length;

    // 导航栏角标也要同步，否则转走一条后侧栏还显示旧数字
    var navBadge = document.querySelector('.rail-item[data-nav="inbox"] .badge');
    if (navBadge) {
      navBadge.textContent = list.length;
      navBadge.hidden = list.length === 0;
      syncNavBadges();
    }

    if (!list.length) {
      host.innerHTML =
        '<div style="padding:30px 12px;text-align:center;font-size:12.5px;color:var(--ink-4)">' +
        '收件箱空了。新记的东西会先进这里，整理后才成为事项。' +
        '</div>';
      applyScope();
      return;
    }

    host.innerHTML = list.map(function (item) {
      var src = SOURCE_META[item.source] || SOURCE_META.note;
      var objName = item.objectId && OBJECTS[item.objectId] ? OBJECTS[item.objectId].name : '';
      return '<div class="row is-clickable" data-inbox-item="' + esc(item.id) + '" data-belong="' + esc(item.objectId || '') + '" style="--c:' + src.color + '">' +
        '<i class="row-line"></i>' +
        '<div class="row-body">' +
          '<p class="row-title">' + esc(item.text) + '</p>' +
          (item.meta ? '<p class="row-desc">' + esc(item.meta) + '</p>' : '') +
          '<p class="row-meta">' +
            '<span class="tag">' + src.label + '</span>' +
            (objName ? '<span class="tag colored" style="--c:' + OBJECTS[item.objectId].color + '">' + esc(objName) + '</span>' : '') +
          '</p>' +
        '</div>' +
        '<div class="row-side">' +
          '<button class="btn btn-ghost btn-sm" type="button" data-to-item="' + esc(item.id) + '">转成事项</button>' +
        '</div>' +
      '</div>';
    }).join('');

    applyScope();
  }

  // 转成事项
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-to-item]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var id = btn.dataset.toItem;
    var block = inboxToItem(id);
    if (!block) return;
    renderInbox();
    renderToday();
    applyScope();
    renderObjectRail();
    showToast('已转为事项：' + block.title.slice(0, 14));
    highlightBlock(block.id);
  });

  // 点收件条目：显示原文
  document.addEventListener('click', function (e) {
    var item = e.target.closest('[data-inbox-item]');
    if (!item) return;
    var id = item.dataset.inboxItem;
    var entry = store.inbox.filter(function (x) { return x.id === id; })[0];
    if (!entry) return;
    var src = SOURCE_META[entry.source] || SOURCE_META.note;
    openRawDrawer(entry, src);
  });

  function openRawDrawer(entry, src) {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = entry.text;
    if (drawerSub) drawerSub.textContent = '收件 · ' + src.label;

    drawerBody.innerHTML =
      '<div class="edit-form">' +
        '<div class="edit-field">' +
          '<label>原文</label>' +
          '<div class="field-box" style="background:var(--surface-2);border:1px solid var(--line-soft);padding:10px 12px;border-radius:var(--r-sm);font-size:12.5px;color:var(--ink-2);line-height:1.6">' +
            esc(entry.text) +
          '</div>' +
        '</div>' +
        (entry.meta ? '<div class="edit-field"><label>来源</label><p class="edit-hint">' + esc(entry.meta) + '</p></div>' : '') +
        '<p class="edit-hint">转成事项后会从收件箱移走，并出现在今天的时间线上。原文仍然保留在这条事项里。</p>' +
      '</div>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML =
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-to-item="' + esc(entry.id) + '">转成事项</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }

  /* ============================================================
     20. 对象栏：从 store 渲染
     ============================================================ */

  function renderObjectRail() {
    if (!objsList) return;
    var ids = Object.keys(OBJECTS);
    objsList.innerHTML = ids.map(function (id) {
      var o = OBJECTS[id];
      var n = objectTodoCount(id);
      return '<button class="obj-item' + (activeObj === id ? ' is-active' : '') + '"' +
        ' type="button" data-obj="' + esc(id) + '" style="--c:' + o.color + '">' +
        '<span class="o-dot"></span>' +
        '<span class="o-nm">' + esc(o.name) + '</span>' +
        '<span class="o-n">' + n + '</span>' +
      '</button>';
    }).join('');

    var cnt = $('#objs-count');
    if (cnt) cnt.textContent = ids.length;
  }

  // 插件挂载：插件只拿到公开 API，不直接读写工作区内部变量
  var JW_API = {
    toast: showToast,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    objectOptions: objSelectOptions,
    getStore: function () { return store; },
    persist: persist
  };
  window.JW = JW_API;
  (window.JWPlugins ? Object.keys(window.JWPlugins) : []).forEach(function (name) {
    try { window.JWPlugins[name].mount(JW_API); } catch (err) { /* 单个插件失败不影响工作台 */ }
  });

  // 初始化
  syncTrigger();
  renderSheet();
  renderToday();
  renderInbox();
  renderCourses();
  renderCalendar();
  renderObjects();
  renderNotes();
  renderCosts();
  renderExpenseAnalysis();
  renderTasks();
  renderReview();
  renderMembers();
  renderFiles();
  renderObjectRail();
  syncNavBadges();
  applyScope();

  // 功能开关（决定 #10）
  if (!store.features) store.features = defaultFeatures();
  applyFeatures();
  renderFeatureManager();
  applyInstalls();

  // 命令表首次构建（打开面板时也会重建）
  COMMANDS = buildCommands();

  /* ---------- 诊断出口：仅供开发/测试调用，不参与界面 ---------- */
  // 这些原本在闭包内，挂出来便于自动化验证与问题排查。
  window.jeeWeave = {
    exportJSON: exportJSON,
    importBackup: importBackup,
    validateBackup: validateBackup,
    resetWorkspace: resetWorkspace,
    showGuide: showGuide,
    getState: function () { return JSON.parse(JSON.stringify(store)); },
    getCommands: function () { return buildCommands().map(function (c) {
      return { id: c.id, name: c.name, group: c.group, kind: c.kind, disabled: !!c.disabled };
    }); }
  };

  // 首次引导：只在没看过时出现，且不阻塞页面渲染
  if (!guideSeen()) {
    setTimeout(showGuide, 420);
  }

  /* ============================================================
     17. 录入：让数据层真的能写入
     ============================================================ */

  /* 新建事项：打开空白表单（与编辑共用同一套字段） */
  var REMIND_OPTIONS = [
    [0, '不提醒'],
    [10, '提前 10 分钟'],
    [30, '提前 30 分钟'],
    [60, '提前 1 小时'],
    [1440, '提前 1 天']
  ];

  function kindOptionsHtml(selected) {
    return [
      ['life', '日常'], ['course', '课程'], ['project', '竞赛'], ['club', '社团'], ['deadline', '截止']
    ].map(function (k) {
      return '<option value="' + k[0] + '"' + (selected === k[0] ? ' selected' : '') + '>' + k[1] + '</option>';
    }).join('');
  }

  function remindOptionsHtml(selected) {
    return REMIND_OPTIONS.map(function (r) {
      return '<option value="' + r[0] + '"' + (Number(selected) === r[0] ? ' selected' : '') + '>' + r[1] + '</option>';
    }).join('');
  }

  function editWhenFieldsHtml(o) {
    var isDeadline = o.kind === 'deadline';
    return '<div class="edit-row2">' +
        '<div class="edit-field"><label for="edit-date">日期</label>' +
          '<input id="edit-date" name="date" type="date" value="' + esc(o.date) + '" required></div>' +
        '<div class="edit-field"><label for="edit-kind">类型</label>' +
          '<select id="edit-kind" name="kind">' + kindOptionsHtml(o.kind) + '</select></div>' +
      '</div>' +
      '<div class="edit-row2">' +
        '<div class="edit-field"><label for="edit-start" id="edit-start-label">' +
          (isDeadline ? '截止时间' : '开始') + '</label>' +
          '<input id="edit-start" name="start" type="time" value="' + esc(o.start) + '" required></div>' +
        '<div class="edit-field" id="edit-end-field" style="' + (isDeadline ? 'display:none' : '') + '">' +
          '<label for="edit-end">结束</label>' +
          '<input id="edit-end" name="end" type="time" value="' + esc(o.end) + '" required></div>' +
      '</div>' +
      '<div class="edit-field"><label for="edit-remind">提前提醒</label>' +
        '<select id="edit-remind" name="remind">' + remindOptionsHtml(o.remindBefore) + '</select></div>';
  }

  function syncEditKind() {
    var kindEl = $('#edit-kind');
    if (!kindEl) return;
    var isDeadline = kindEl.value === 'deadline';
    var label = $('#edit-start-label');
    if (label) label.textContent = isDeadline ? '截止时间' : '开始';
    var endField = $('#edit-end-field');
    if (endField) endField.style.display = isDeadline ? 'none' : '';
  }

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'edit-kind') syncEditKind();
  });

  function readEditWhen() {
    var dateEl = $('#edit-date');
    var startEl = $('#edit-start');
    var endEl = $('#edit-end');
    var kindEl = $('#edit-kind');
    var remindEl = $('#edit-remind');

    var date = dateEl && dateEl.value && parseISO(dateEl.value) ? dateEl.value : DEMO_ISO;
    var start = readTime(startEl && startEl.value, estimateStart());
    var kind = kindEl ? kindEl.value : 'life';
    var end = kind === 'deadline'
      ? start + 30
      : readTime(endEl && endEl.value, start + 60);

    return {
      date: date,
      start: start,
      end: end,
      kind: kind,
      remindBefore: remindEl ? parseInt(remindEl.value, 10) || 0 : 0
    };
  }

  function openNewItem(objectId) {
    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '新建事项';
    if (drawerSub) drawerSub.textContent = '先记下来，归属之后可以再改';

    // 默认时间：排在当天最后一个之后
    var startMin = estimateStart();

    drawerBody.innerHTML =
      '<form class="edit-form" id="edit-form">' +
        '<div class="edit-field">' +
          '<label for="edit-title">事项名称</label>' +
          '<input id="edit-title" name="title" type="text" maxlength="80" placeholder="例如：周五交报告" required autofocus>' +
        '</div>' +
        '<div class="edit-field">' +
          '<label for="edit-place">地点 / 说明</label>' +
          '<input id="edit-place" name="place" type="text" maxlength="80" placeholder="可选">' +
        '</div>' +
        editWhenFieldsHtml({
          date: DEMO_ISO,
          kind: 'life',
          start: fmtTime(startMin),
          end: fmtTime(startMin + 60),
          remindBefore: 0
        }) +
        '<div class="edit-field"><label>所属对象（最多 2 个）</label>' +
          '<div class="obj-multi" id="edit-objects">' + objCheckboxes(objectId ? [objectId] : []) + '</div></div>' +
        '<p class="edit-hint">所属对象可以留空。留空就是一条独立记录，之后随时能归到某件事下面。</p>' +
        '<p class="edit-error" id="edit-error" hidden></p>' +
      '</form>';

    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML =
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-create-block>创建</button>';
    }

    editingId = null;   // 新建模式：没有正在编辑的记录
    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
    setTimeout(function () { var t = $('#edit-title'); if (t) t.focus(); }, 130);
  }

  /* 创建：读表单 → addBlock → 重渲染 */
  function createBlockFromForm() {
    var titleEl = $('#edit-title');
    var placeEl = $('#edit-place');
    var errEl = $('#edit-error');
    if (!titleEl) return;

    var title = (titleEl.value || '').trim();
    if (!title) {
      if (errEl) { errEl.textContent = '标题不能为空'; errEl.hidden = false; }
      titleEl.focus();
      return;
    }

    var when = readEditWhen();
    if (when.end <= when.start && when.kind !== 'deadline') {
      if (errEl) { errEl.textContent = '结束时间要晚于开始时间'; errEl.hidden = false; }
      var endEl = $('#edit-end');
      if (endEl) endEl.focus();
      return;
    }

    var block = addBlock({
      title: title,
      place: (placeEl && placeEl.value || '').trim(),
      date: when.date,
      start: when.start,
      end: when.end,
      kind: when.kind,
      remindBefore: when.remindBefore
    });
    applyObjChecks(block);

    refreshAfterBlockChange();
    closeEditor();
    showToast('已创建：' + title.slice(0, 16));
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-create-block]')) { createBlockFromForm(); return; }

    var t = e.target.closest('[data-quick-add]');
    if (!t) return;
    e.preventDefault();
    // 若当前有对象筛选，新事项默认挂到该对象
    openNewItem(activeObj || null);
  });

  /* ---------- 录入：回车即存，默认无对象 ---------- */
  var captureForm = $('#capture-form');
  var captureInput = $('#capture-input');
  var captureResult = $('#capture-result');
  var captureResultText = $('#capture-result-text');
  var captureLastId = null;

  function showCaptureResult(block) {
    captureLastId = block.id;
    if (!captureResult || !captureResultText) return;
    captureResultText.textContent = '已记到 ' + dateLabel(blockDate(block)) + ' ' +
      WEEKDAYS[weekdayOfISO(blockDate(block))] + ' ' + fmtTime(block.start) + '–' + fmtTime(block.end);
    captureResult.hidden = false;
  }

  function hideCaptureResult() {
    captureLastId = null;
    if (captureResult) captureResult.hidden = true;
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-capture-edit]')) {
      if (captureLastId) openEditor(captureLastId);
      return;
    }
    if (e.target.closest('[data-capture-undo]')) {
      if (!captureLastId) return;
      store.blocks = store.blocks.filter(function (b) { return b.id !== captureLastId; });
      persist(true);
      hideCaptureResult();
      refreshAfterBlockChange();
      showToast('已撤销这条记录');
    }
  });

  if (captureForm) {
    captureForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var title = (captureInput.value || '').trim();
      if (!title) { captureInput.focus(); return; }

      // 关键：默认不属于任何对象（设计决定 #2 先记后理）
      var start = estimateStart();
      var block = addBlock({
        title: title,
        date: DEMO_ISO,          // 先落在今天，结果条里可以调整
        start: start,
        end: start + 60,
        kind: 'life'
        // 不带 objectId
      });

      captureInput.value = '';
      refreshAfterBlockChange();
      showCaptureResult(block);
      highlightBlock(block.id);
      captureInput.focus();
    });
  }

  // 估算新条目时间：优先排在当天最后一个条目之后，避免重叠；
  // 若已排到 22:00 之后，改找当天第一个空档（>= 8:00）。
  function estimateStart() {
    var list = todayBlocks();
    if (!list.length) return 9 * 60;

    var maxEnd = 0;
    list.forEach(function (b) { if (b.end > maxEnd) maxEnd = b.end; });
    var next = Math.ceil(maxEnd / 30) * 30;

    // 还能塞下一个整段（至少 30 分钟）
    if (next <= 21 * 60 + 30) return next;

    // 否则找空档：按开始时间扫一遍
    var sorted = list.slice().sort(function (a, b) { return a.start - b.start; });
    var cursor = 8 * 60;
    for (var i = 0; i < sorted.length; i++) {
      var b = sorted[i];
      if (b.start - cursor >= 30) return cursor;
      if (b.end > cursor) cursor = b.end;
    }
    return 20 * 60; // 都不行就给个默认晚时段
  }

  // 新建后短暂高亮，让用户看见"存进去了"
  function highlightBlock(id) {
    var el = document.querySelector('[data-block="' + id + '"] .tl-card');
    if (!el) return;
    el.classList.add('is-new');
    setTimeout(function () { el.classList.remove('is-new'); }, 1500);
  }

  /* ---------- 编辑：点卡片打开表单 ---------- */
  var editingId = null;

  function openEditor(blockId) {
    var block = store.blocks.filter(function (b) { return b.id === blockId; })[0];
    if (!block) return;
    editingId = blockId;

    var drawerTitle = $('#drawer-title');
    var drawerSub = $('#drawer-sub');
    var drawerBody = $('#drawer-body');
    if (!drawerBody) return;

    if (drawerTitle) drawerTitle.textContent = '编辑事项';
    if (drawerSub) drawerSub.textContent = '改完点保存，原记录 ID 不变';

    // 时间用 HH:MM，转成 input[type=time] 可用的值
    var startStr = fmtTime(block.start);
    var endStr = fmtTime(block.end);
    var objIds = Array.isArray(block.objectIds) ? block.objectIds.slice()
      : (block.objectId ? [block.objectId] : []);

    drawerBody.innerHTML =
      '<form class="edit-form" id="edit-form">' +
        '<div class="edit-field">' +
          '<label for="edit-title">事项名称</label>' +
          '<input id="edit-title" name="title" type="text" maxlength="80" value="' + esc(block.title) + '" required>' +
        '</div>' +
        '<div class="edit-field">' +
          '<label for="edit-place">地点 / 说明</label>' +
          '<input id="edit-place" name="place" type="text" maxlength="80" value="' + esc(block.place || '') + '">' +
        '</div>' +
        editWhenFieldsHtml({
          date: blockDate(block),
          kind: block.kind || 'life',
          start: startStr,
          end: endStr,
          remindBefore: block.remindBefore || 0
        }) +
        '<div class="edit-field"><label>所属对象（最多 2 个）</label>' +
          '<div class="obj-multi" id="edit-objects">' + objCheckboxes(objIds) + '</div></div>' +
        '<p class="edit-hint">所属对象可以留空。留空就是一条独立记录，之后随时能归到某件事下面。</p>' +
        '<p class="edit-error" id="edit-error" hidden></p>' +
      '</form>';

    // 底部按钮换成"保存 / 删除"
    var foot = drawerBody.parentElement.querySelector('.drawer-foot');
    if (foot) {
      foot.innerHTML =
        '<button class="btn btn-ghost btn-sm" type="button" data-delete-block>删除</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-save-block>保存</button>';
    }

    closePanelsExcept('drawer');
    drawer.classList.add('is-open');
  }



  function saveEditor() {
    if (!editingId) return;
    var block = store.blocks.filter(function (b) { return b.id === editingId; })[0];
    if (!block) return;

    var titleEl = $('#edit-title');
    var placeEl = $('#edit-place');
    var errEl = $('#edit-error');

    var title = (titleEl.value || '').trim();
    if (!title) {
      errEl.textContent = '标题不能为空';
      errEl.hidden = false;
      titleEl.focus();
      return;
    }

    var when = readEditWhen();
    if (when.end <= when.start && when.kind !== 'deadline') {
      errEl.textContent = '结束时间要晚于开始时间';
      errEl.hidden = false;
      var endEl = $('#edit-end');
      if (endEl) endEl.focus();
      return;
    }

    // 保留原 id
    block.title = title.slice(0, 80);
    block.place = (placeEl.value || '').trim().slice(0, 80);
    block.date = when.date;
    block.day = weekdayOfISO(when.date);
    block.start = when.start;
    block.end = when.end;
    block.kind = when.kind;
    if (when.remindBefore > 0) {
      block.remindBefore = when.remindBefore;
      block.alarm = true;
    } else {
      delete block.remindBefore;
      delete block.alarm;
    }
    applyObjChecks(block);

    persist(true);
    closeEditor();
    refreshAfterBlockChange();
    showToast('已保存');
  }

  function deleteBlock() {
    if (!editingId) return;
    var idx = -1;
    for (var i = 0; i < store.blocks.length; i++) {
      if (store.blocks[i].id === editingId) { idx = i; break; }
    }
    if (idx < 0) return;
    var removed = store.blocks[idx];
    store.blocks.splice(idx, 1);
    persist(true);
    closeEditor();
    refreshAfterBlockChange();
    showToast('已删除「' + removed.title.slice(0, 12) + '」');
  }

  function closeEditor() {
    editingId = null;
    editingCostId = null;
    if (drawer) drawer.classList.remove('is-open');
    // 恢复抽屉底部的默认按钮
    var foot = drawer ? drawer.querySelector('.drawer-foot') : null;
    if (foot) {
      foot.innerHTML =
        '<button class="btn btn-ghost btn-sm" type="button">稍后</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn btn-primary btn-sm" type="button">完成</button>';
    }
  }

  // 卡片点击 → 打开编辑器（拦截原来的示例抽屉）
  // 卡片点击 → 打开编辑器（拦截原来的示例抽屉）
  // 注意：勾选按钮和折叠按钮不算「打开卡片」，必须在捕获阶段放行，
  //       否则 stopPropagation 会让它们的处理函数收不到事件。
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-toggle-block]')) return;
    if (e.target.closest('[data-toggle-done]')) return;

    // 来自课表的条目：点开课程详情
    var courseCard = e.target.closest('#timeline-body [data-source="courses"]');
    if (courseCard) {
      var li2 = courseCard.closest('[data-block]');
      if (li2) {
        e.preventDefault();
        e.stopPropagation();
        openCourseEditorV2(li2.dataset.block);
        return;
      }
    }

    var card = e.target.closest('#timeline-body [data-open-drawer]');
    if (!card) return;
    var li = card.closest('[data-block]');
    if (!li) return;
    e.preventDefault();
    e.stopPropagation();
    openEditor(li.dataset.block);
  }, true);

  // 编辑器按钮
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-save-block]')) { saveEditor(); return; }
    if (e.target.closest('[data-delete-block]')) { deleteBlock(); return; }
    if (e.target.closest('[data-close-edit]')) { closeEditor(); return; }
  });

  // 编辑器里回车保存
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && editingId && (e.target.id || '').indexOf('edit-') === 0) {
      if (e.target.tagName === 'TEXTAREA') return;
      e.preventDefault();
      saveEditor();
    }
  });

  /* ---------- 勾选完成 ---------- */
  document.addEventListener('click', function (e) {
    var fold = e.target.closest('[data-toggle-done]');
    if (fold) {
      $$('.tl-card.is-done').forEach(function (c) {
        var li = c.closest('.tl-item');
        if (li) li.hidden = !li.hidden;
      });
      return;
    }

    var check = e.target.closest('[data-toggle-block]');
    if (check) {
      e.preventDefault();
      e.stopPropagation();
      var id = check.dataset.toggleBlock;
      var nowDone = toggleBlockDone(id);
      refreshAfterBlockChange();
      showToast(nowDone ? '已完成' : '已恢复');
    }
  });

  // 手机：把胶囊放到默认位置（右下角）
  // 用双 rAF 确保布局完成后再测量，否则 rect 可能为 0
  function placeDefault() {
    if (!capsule) return;
    if (window.matchMedia('(min-width: 1001px)').matches) return;
    pos = defaultPos();
    posInitialized = true;
    applyPos();
  }

  if (!window.matchMedia('(min-width: 1001px)').matches) {
    requestAnimationFrame(function () {
      requestAnimationFrame(placeDefault);
    });
  }

  // 兜底：页面完全加载后再确认一次
  window.addEventListener('load', function () {
    setTimeout(placeDefault, 60);
  });
})();
