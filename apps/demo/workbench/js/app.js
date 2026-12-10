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
  var workspaceOwner = '';
  var personalWorkspace = false;
  var liveService = document.body.dataset.service === 'live';
  var entryParams = new URLSearchParams(location.search);
  var practice = entryParams.get('experience') === '1';
  var walkthrough = practice && entryParams.get('walkthrough') === '1';
  document.body.toggleAttribute('data-example-workspace', practice);

  // 共享工具、示例数据、插件接口分别来自 js/core.js、js/seed.js 与各插件
  var core = window.JWCore;
  var seed = window.JWSeed;
  var esc = core.esc;
  var fmtTime = core.fmtTime;
  var readTime = core.readTime;
  var PERIODS = core.PERIODS;
  var defaultPeriods = core.clone(PERIODS);
  var WEEKDAYS = core.WEEKDAYS;
  var COURSE_COLOR = core.COURSE_COLOR;
  var SCHEMA = seed.schema;
  var OBJECT_META = seed.objectMeta;
  var examPlan = window.JWExamPlan;
  function emptyState() { return seed.emptyState(practice, personalWorkspace, todayISO()); }

  function storedObjects(data) {
    return Object.assign({}, personalWorkspace || data.objectsComplete === true && data.objects ? {} : OBJECT_META, data.objects || {});
  }

  function removeUnusedExampleObjects(workspace) {
    var related = ['blocks', 'inbox', 'courses', 'exams', 'unplacedCourses', 'taskTemplates',
      'skillApplications', 'archived', 'extraItems', 'alarms'].map(function (key) { return workspace[key]; })
      .concat(Object.values(workspace.standalone), [workspace.tools?.references]);
    var defaultStages = seed.exampleStages;
    Object.entries(OBJECT_META).forEach(function ([id, example]) {
      var object = workspace.objects[id];
      if (!object || Object.keys(object).length !== Object.keys(example).length ||
          Object.keys(example).some(function (key) { return JSON.stringify(object[key]) !== JSON.stringify(example[key]); })) return;
      if (workspace.stages?.[id] !== undefined && workspace.stages[id] !== defaultStages[id]) return;
      if (related.some(function (records) {
        return Array.isArray(records) && records.some(function (record) { return record && belongsToObject(record, id); });
      })) return;
      delete workspace.objects[id];
      if (workspace.stages) delete workspace.stages[id];
    });
  }

  /* ---------- 日期 ---------- */
  // 纯日期工具外移到 js/app/dates.js；保留同名别名，调用点不变。
  var dates = window.JWAppDates;
  var DEMO_ISO = dates.DEMO_ISO;
  var ANCHOR_ISO = dates.ANCHOR_ISO;
  var pad2 = dates.pad2;
  var parseISO = dates.parseISO;
  var isoOf = dates.isoOf;
  var addDaysISO = dates.addDaysISO;
  var weekdayOfISO = dates.weekdayOfISO;
  var daysBetweenISO = dates.daysBetweenISO;
  var blockDate = dates.blockDate;
  var dateLabel = dates.dateLabel;

  // 纯展示/聚合与课程周计算外移到 js/app/；保留同名别名，调用点不变。
  var appFormat = window.JWAppFormat;
  var appCourses = window.JWAppCourses;
  var FILE_FORMAT_COLORS = appFormat.FILE_FORMAT_COLORS;
  var FILE_FORMATS = appFormat.FILE_FORMATS;
  var blockTimeLabel = appFormat.blockTimeLabel;
  var monthRangeOf = appFormat.monthRangeOf;
  var expenseRangeOf = appFormat.expenseRangeOf;
  var expenseSum = appFormat.expenseSum;
  var expenseBuckets = appFormat.expenseBuckets;
  var fileFormatOf = appFormat.fileFormatOf;
  var fileSizeText = appFormat.fileSizeText;
  var fileDateText = appFormat.fileDateText;
  var costAmountLabel = appFormat.costAmountLabel;
  var courseWeeks = appCourses.courseWeeks;
  var courseInWeek = appCourses.courseInWeek;
  var groupCourseLanes = appCourses.groupCourseLanes;

  function todayISO() { return personalWorkspace ? isoOf(new Date()) : DEMO_ISO; }
  function mondayOf(iso) { return addDaysISO(iso, -weekdayOfISO(iso)); }
  function todayAnchor() { return personalWorkspace ? mondayOf(todayISO()) : ANCHOR_ISO; }
  function termAnchor() {
    return personalWorkspace ? mondayOf(store.courseConfig?.start || todayISO()) : addDaysISO(ANCHOR_ISO, -70);
  }
  function courseWeekOf(iso) { return 1 + Math.floor(daysBetweenISO(termAnchor(), iso) / 7); }
  function currentCourseWeek() { return Math.max(1, Math.min(courseTermWeeks(), courseWeekOf(todayISO()))); }
  function nowMinutes() {
    var now = new Date();
    return personalWorkspace ? now.getHours() * 60 + now.getMinutes() : NOW_MIN;
  }
  var costToday = todayISO;

  function validCoursePeriods(periods) {
    return Array.isArray(periods) && periods.length === defaultPeriods.length &&
      periods.every(function (p, i) {
        return p && p.n === i + 1 && Number.isInteger(p.start) && Number.isInteger(p.end) &&
          p.start >= 0 && p.end < 1440 && p.start < p.end &&
          (i === 0 || p.start >= periods[i - 1].end);
      });
  }

  function syncCoursePeriods() {
    var saved = store.courseConfig?.periods;
    PERIODS.splice(0, PERIODS.length, ...core.clone(validCoursePeriods(saved) ? saved : defaultPeriods));
  }

  /* ---------- 读写 ---------- */
  var store = emptyState();
  var saveTimer = null;
  var savedSnapshot;
  var savedSnapshotInvalid = false;
  var canWriteWorkspace = false;
  var releaseWorkspaceLock;
  var workspaceLockGeneration = 0;

  function releaseWorkspaceEdit() {
    workspaceLockGeneration++;
    canWriteWorkspace = false;
    if (releaseWorkspaceLock) releaseWorkspaceLock();
    releaseWorkspaceLock = undefined;
  }

  function takeWorkspaceEdit(key) {
    if (!navigator.locks) return Promise.resolve(false);
    var generation = workspaceLockGeneration;
    return new Promise(function (resolve) {
      navigator.locks.request(key, { ifAvailable: true }, function (lock) {
        if (!lock || generation !== workspaceLockGeneration) {
          resolve(false);
          return;
        }
        return new Promise(function (release) {
          releaseWorkspaceLock = release;
          resolve(true);
        });
      }).catch(function () { resolve(false); });
    });
  }

  function workspaceReadOnlyMessage() {
    return navigator.locks
      ? '当前窗口未取得编辑权限。若工作区已在另一个窗口打开，请关闭原窗口后在这里重新加载。'
      : '当前浏览器不支持工作区编辑锁。本窗口可查看资料，请用支持编辑锁的浏览器继续编辑。';
  }

  function showWorkspaceSaveBlock(message) {
    lastSaveError = message;
    $('#workspace-save-warning-text').textContent = message;
    $('#workspace-save-warning').hidden = false;
  }
  var lastSaveError = null;

  function validate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.blocks)) return null;
    if (!raw.standalone || typeof raw.standalone !== 'object') return null;
    if (!Array.isArray(raw.inbox)) return null;
    return raw;
  }

  function load() {
    if (!workspaceOwner || practice) return false;
    var raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY + ':' + workspaceOwner);
    } catch (e) {
      lastSaveError = '无法读取本机存储';
      return false;
    }
    savedSnapshot = raw;
    if (raw === null) {
      return false;
    }

    var parsed;
    try { parsed = JSON.parse(raw); } catch (error) { parsed = null; }

    var valid = validate(parsed);
    if (!valid) {
      // 损坏的存档不覆盖，留给用户手动恢复
      savedSnapshotInvalid = true;
      lastSaveError = '本机存档格式无法识别，已保留原文件';
      return false;
    }

    // 合并到默认结构，兼容旧版缺字段
    var prevSchema = typeof parsed.schema === 'number' ? parsed.schema : 0;
    var base = emptyState();
    store = Object.assign({}, base, valid, { standalone: Object.assign({}, base.standalone, valid.standalone) });
    // 旧存档的联系人/附件为空时补上示例（没有删除入口，空数组视为未初始化）
    if (!personalWorkspace && prevSchema < 2) {
      if (!Array.isArray(store.standalone.members) || !store.standalone.members.length) {
        store.standalone.members = core.clone(seed.members);
      }
      if (!Array.isArray(store.standalone.files) || !store.standalone.files.length) {
        store.standalone.files = core.clone(seed.files);
      }
    }
    store.schema = SCHEMA;
    store.objects = storedObjects(valid);
    if (personalWorkspace) removeUnusedExampleObjects(store);
    // 旧存档只有 day，没有具体日期：按演示周补齐
    store.blocks.forEach(function (b) {
      if (b.itemTiming) return;
      if (!b.date || !parseISO(b.date)) b.date = blockDate(b);
      if (typeof b.day !== 'number') b.day = weekdayOfISO(b.date);
    });
    var addBelongingExamples = !personalWorkspace && !valid.belongingExamplesSeeded;
    if (addBelongingExamples) {
      if (!Array.isArray(store.standalone.belongings) || !store.standalone.belongings.length) {
        store.standalone.belongings = core.clone(seed.belongings);
      }
      store.belongingExamplesSeeded = true;
    }
    // 只为仍使用完整旧示例日程的工作区补日期样例。
    var addTodayExamples = !personalWorkspace && !valid.todayExamplesSeeded &&
      store.blocks.length === seed.blocks.length &&
      seed.blocks.every(function (example, i) {
        var block = store.blocks[i];
        return blockDate(block) === blockDate(example) &&
          Object.keys(block).every(function (key) { return key === 'date' || key in example; }) &&
          Object.keys(example).every(function (key) { return block[key] === example[key]; });
      });
    if (addTodayExamples) {
      store.blocks = store.blocks.concat(core.clone(seed.todayTodoExamples));
    }
    normalizeStoredDates(store);
    if (addTodayExamples || addBelongingExamples) persist(true);
    return true;
  }

  function normalizeStoredDates(workspace) {
    // 兼容 2026-11-8 一类未补零的日期。
    ['notes', 'costs'].forEach(function (key) {
      (workspace.standalone[key] || []).forEach(function (item) {
        if (item.date && parseISO(item.date)) item.date = isoOf(parseISO(item.date));
      });
    });
    (workspace.standalone.files || []).forEach(function (f) {
      if (f.addedAt && parseISO(f.addedAt)) f.addedAt = isoOf(parseISO(f.addedAt));
    });
  }

  function persist(immediate, replaceInvalid = false) {
    if (!workspaceOwner && !practice) return false;
    objectTodoCache = null;
    clearTimeout(saveTimer);
    var doSave = function () {
      store.updatedAt = Date.now();
      if (practice) {
        lastSaveError = null;
        return true;
      }
      if (!canWriteWorkspace) {
        showWorkspaceSaveBlock(workspaceReadOnlyMessage());
        return false;
      }
      if (savedSnapshot === undefined || (savedSnapshotInvalid && !replaceInvalid)) {
        showWorkspaceSaveBlock(savedSnapshotInvalid
          ? '本机存档格式无法识别。原存档已保留，可从数据管理恢复备份。'
          : '无法读取此工作区，原存档已保留。');
        return false;
      }
      try {
        var key = STORE_KEY + ':' + workspaceOwner;
        if (localStorage.getItem(key) !== savedSnapshot) {
          showWorkspaceSaveBlock('工作区已在其他窗口更新。请保留当前输入，并重新加载后再编辑。');
          return false;
        }
        var data = JSON.stringify(store);
        localStorage.setItem(key, data);
        savedSnapshot = data;
        savedSnapshotInvalid = false;
        $('#workspace-save-warning').hidden = true;
        serviceSettings?.scheduleBackup();
        cloudWorkspace?.schedule();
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

  // 一次业务提交：先改内存，写盘失败就整体回滚，调用方据返回值决定要不要提示成功。
  // keys 是要改的顶层字段（blocks / inbox / standalone / features / installs / objects / courses）。
  function commit(keys, mutate) {
    if (!requireWorkspaceAccount()) return false;
    var list = [].concat(keys);
    var before = {};
    var updatedAt = store.updatedAt;
    list.forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(store, key)) {
        before[key] = store[key] === undefined ? undefined : core.clone(store[key]);
      }
    });
    function rollback() {
      list.forEach(function (key) {
        if (Object.prototype.hasOwnProperty.call(before, key)) store[key] = before[key];
        else delete store[key];
      });
      store.updatedAt = updatedAt;
    }
    try {
      mutate();
      if (persist(true)) return true;
    } catch (error) {
      rollback();
      throw error;
    }
    rollback();
    return false;
  }

  /* ---------- 派生查询 ---------- */
  // 某天的块（按具体日期；旧数据由 blockDate 兜底）
  function blocksOnDate(iso) {
    return store.blocks.filter(function (b) { return blockDate(b) === iso; });
  }

  function blocksOfDay(dayIndex) {
    return blocksOnDate(addDaysISO(todayAnchor(), dayIndex));
  }

  // 今天（演示日为周四 2026-11-12）
  function todayBlocks() {
    return blocksOnDate(todayISO()).sort(function (a, b) { return a.start - b.start; });
  }

  // 按对象筛选
  function belongsToObject(item, objectId) {
    if (!objectId) return true;
    var ids = [];
    if (item.objectId) ids.push(item.objectId);
    if (Array.isArray(item.objectIds)) ids = ids.concat(item.objectIds);
    return ids.indexOf(objectId) >= 0;
  }

  // 某对象的待办数；按一次写入周期缓存，避免对象栏逐个对象全表扫描
  var objectTodoCache = null;
  function objectTodoCount(objectId) {
    if (!objectTodoCache) {
      objectTodoCache = Object.create(null);
      var add = function (item) {
        var ids = [];
        if (item.objectId) ids.push(item.objectId);
        if (Array.isArray(item.objectIds)) ids = ids.concat(item.objectIds);
        ids.forEach(function (id) { objectTodoCache[id] = (objectTodoCache[id] || 0) + 1; });
      };
      store.blocks.forEach(function (b) { if (!b.done) add(b); });
      store.inbox.forEach(add);
    }
    return objectTodoCache[objectId] || 0;
  }


  function buildBlock(data, id) {
    var date = data.date && parseISO(data.date)
      ? data.date
      : (typeof data.day === 'number' ? addDaysISO(todayAnchor(), data.day) : todayISO());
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
    if (data.allDayDeadline) block.allDayDeadline = true;
    if (data.remark) block.remark = data.remark;
    if (typeof data.remindBefore === 'number' && data.remindBefore > 0) {
      block.remindBefore = data.remindBefore;
      block.alarm = true;
    }
    if (data.objectIds && data.objectIds.length) {
      block.objectIds = data.objectIds.slice(0, 2);
      block.objectId = block.objectIds[0];
    } else if (data.objectId) block.objectId = data.objectId;
    // 备考倒排写入的复习段：保留来源，便于重排只替换未完成部分
    if (data.examId) block.examId = data.examId;
    if (data.scopeId) block.scopeId = data.scopeId;
    if (data.planStage) block.planStage = data.planStage;
    if (data.planSource) block.planSource = data.planSource;
    if (data.execution) block.execution = data.execution;
    if (data.skillSource) block.skillSource = data.skillSource;
    if (data.itemTiming) Object.assign(block, itemTimingPatch(data.itemTiming, data.category ?? data.kind));
    if (data.sourceText) block.sourceText = data.sourceText;
    // objectId 为空字符串时表示"明确无归属"，不写字段即可
    return block;
  }

  function itemTimingPatch(input, category) {
    var timing = {};
    ['date', 'deadlineDate', 'start', 'end', 'deadlineTime', 'timeNote'].forEach(function (key) {
      var value = String(input[key] || '').trim();
      if (!value) return;
      if (key === 'timeNote') timing[key] = value.slice(0, 80);
      else if ((key === 'date' || key === 'deadlineDate') ? isValidISODate(value) : readTime(value, -1) >= 0) timing[key] = value;
      else throw Error('请核对日期或时间格式。');
    });
    var start = timing.start ? readTime(timing.start, -1) : null;
    var end = timing.end ? readTime(timing.end, -1) : null;
    if (start != null && end != null && end <= start) throw Error('结束时间要晚于开始时间。');
    var deadline = timing.deadlineDate || timing.deadlineTime;
    var deadlineTime = timing.deadlineTime ? readTime(timing.deadlineTime, -1) : null;
    var date = timing.deadlineDate || timing.date || null;
    return {
      itemTiming: timing,
      category: category && category !== 'deadline' ? category : undefined,
      kind: deadline ? 'deadline' : 'life',
      date: date,
      day: date ? weekdayOfISO(date) : undefined,
      start: deadline ? deadlineTime : start,
      end: deadline ? deadlineTime : end,
      allDayDeadline: Boolean(timing.deadlineDate && deadlineTime == null),
      execution: deadline && timing.date ? { date: timing.date, start: start, end: end } : undefined,
    };
  }

  // 新增一条块，返回 id
  function addBlock(data) {
    var id = 'blk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    var block = buildBlock(data, id);
    return mutateRecord('blocks', id, { create: block }, '新建：' + block.title.slice(0, 12));
  }

  function toggleBlockDone(id) {
    var block = findBlock(id);
    if (!block) throw Error('找不到这条事项。');
    var done = !block.done;
    return mutateRecord('blocks', id, { patch: { done: done }, expected: JSON.stringify(block) },
      (done ? '已完成：' : '已恢复：') + block.title.slice(0, 12)).done;
  }

  function scheduleProjection(block) {
    if (!block.execution) return null;
    return Object.assign({}, block, block.execution, {
      projectedExecution: true,
      kind: 'life', place: (block.skillSource ? '方案执行时段' : '作业执行时段') +
        (block.execution.date === blockDate(block) ? ' · ' + blockTimeLabel(block) : '')
    });
  }

  function courseHasEnded(iso, end) {
    return Number.isFinite(end) && (iso < todayISO() || (iso === todayISO() && end <= nowMinutes()));
  }

  function scheduledCourseMatch(block, iso) {
    if (typeof block.title !== 'string') return null;
    var name = courseNameKey(block.title);
    var weekday = weekdayOfISO(iso);
    var week = courseWeekOf(iso);
    var matches = coursesForAggregation().filter(function (course) {
      return course.day === weekday && typeof course.name === 'string' &&
        courseNameKey(course.name) === name && courseInWeek(course, week);
    });
    if (matches.length === 1) return matches[0];
    return matches.find(function (course) {
      return PERIODS[course.start - 1]?.start === block.start && PERIODS[course.end - 1]?.end === block.end;
    }) || null;
  }

  function calendarBlocks() {
    var blocks = store.blocks.filter(function (block) {
      return !block.itemTiming || (block.kind === 'deadline' ? block.itemTiming.deadlineDate : block.itemTiming.date);
    }).map(function (block) {
      if (block.kind !== 'course') return block;
      var iso = blockDate(block);
      var course = scheduledCourseMatch(block, iso);
      var start = (course && PERIODS[course.start - 1]?.start) ?? block.start;
      var end = (course && PERIODS[course.end - 1]?.end) ?? block.end;
      return Object.assign({}, block, {
        courseId: course?.id, start: start, end: end, done: courseHasEnded(iso, end)
      });
    });
    return blocks.concat(store.blocks.map(scheduleProjection).filter(Boolean));
  }

  function calendarBlocksOnDate(iso) {
    return calendarBlocks().filter(function (b) { return blockDate(b) === iso; });
  }

  function skillBusySlots(iso) {
    var blocks = calendarBlocksOnDate(iso).filter(function (item) {
      return item.kind !== 'deadline' && !item.done && Number.isFinite(item.start) && Number.isFinite(item.end);
    });
    var weekday = weekdayOfISO(iso);
    var week = courseWeekOf(iso);
    var courses = coursesForAggregation().filter(function (item) {
      return item.day === weekday && courseInWeek(item, week);
    }).map(function (item) {
      return { title: item.name, start: PERIODS[item.start - 1]?.start, end: PERIODS[item.end - 1]?.end };
    });
    return blocks.concat(courses);
  }

  // 数据变更后通知渲染层
  var listeners = [];
  function onChange(fn) { listeners.push(fn); }
  function emitChange(reason) {
    listeners.forEach(function (fn) { try { fn(reason); } catch (error) { console.error('工作区监听器执行失败', error); } });
  }

  /* ---------- 启动：加载或初始化 ---------- */
  var loadedFromDisk = load();
  var addedCourseObjects = linkExistingCourses();
  syncCoursePeriods();
  if (!loadedFromDisk || addedCourseObjects) persist(true);

  /* ============================================================
     1. 视图切换（功能栏 / 面包屑 / 命令面板 / 对象联动 / 全貌卡）
     ============================================================ */
  var VIEW_TITLES = {
    today: '今天', inbox: '收件箱', tasks: '事项', review: '轻复盘', templates: '办事模板',
    courses: '课表', calendar: '日历', exam: '备考', objects: '对象', notes: '随记', costs: '费用',
    'expense-analysis': '消费分析', members: '联系人', files: '附件', belongings: '物品与期限',
    focus: '番茄钟', refman: '文献清单', map: '功能全貌', plugins: '功能管理',
    community: '社区', settings: '设置', plans: '订阅套餐',
    'settings-account': '账号', 'settings-membership': '套餐与铢',
    'settings-preferences': '偏好', 'settings-model': '模型配置',
    'settings-data': '数据管理', 'settings-help': '帮助与版本'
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
    var settingsPage = name.startsWith('settings-') ? name.slice('settings-'.length) : 'home';
    var routeName = name;
    if (settingsPage !== 'home') name = 'settings';
    // 目标功能关闭时退回功能管理，并说明原因：命令走这里，不能静默跳转。
    if (FEATURE_MAP && FEATURE_MAP[name] && !featureOn(name)) {
      if (!opts || !opts.silent) showToast('「' + FEATURE_MAP[name].name + '」已关闭，已切换到功能管理');
      name = 'plugins';
      routeName = name;
    }
    var settingsSectionChanged = name === 'settings' &&
      !$('[data-settings-page="' + settingsPage + '"]:not([hidden])');
    if (drawer?.classList.contains('is-open') && (settingsSectionChanged || !views.some(function (view) {
      return view.dataset.view === name && view.hasAttribute('data-active');
    }))) {
      if (drawer.contains(document.activeElement)) document.activeElement.blur();
      closeEditor();
    }
    views.forEach(function (v) {
      if (v.dataset.view === name) v.setAttribute('data-active', '');
      else v.removeAttribute('data-active');
    });

    // 功能栏高亮
    $$('.rail-item[data-nav]').forEach(function (b) {
      if (b.dataset.nav === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });

    crumbNow.textContent = VIEW_TITLES[routeName];
    if (name === 'settings') {
      $$('[data-settings-page]').forEach(function (page) {
        page.hidden = page.dataset.settingsPage !== settingsPage;
      });
      $('#settings-return').hidden = settingsPage === 'home';
      $('#settings-title').textContent = VIEW_TITLES[routeName];
    }

    // 滚动回顶
    var scroller = $('#main-scroll');
    if (scroller) scroller.scrollTop = 0;

    // 窄屏切页后收起功能栏
    if (window.matchMedia('(max-width: 860px)').matches) rail.classList.remove('is-open');

    if (!opts || !opts.silent) {
      var hash = '#' + routeName;
      if (location.hash !== hash) {
        if (practice) history.replaceState(null, '', hash);
        else history.pushState(null, '', hash);
      }
      if (name === 'plans') $('#plans-title').focus({ preventScroll: true });
      if (name === 'settings') $('#settings-title').focus({ preventScroll: true });
    }
  }

  // 导航与纯视觉控件外移到 js/app/navigation.js；安装早于初始视图和视图监听。
  window.JWAppNavEvents.install({
    $$: $$,
    get FEATURE_MAP() { return FEATURE_MAP; },
    get VIEW_TITLES() { return VIEW_TITLES; },
    featureOn: featureOn,
    installStage: installStage,
    showToast: showToast,
    get go() { return go; },
    canonicalView: canonicalView,
  });

  // 初始视图
  var initial = canonicalView(location.hash.replace('#', ''));
  go(VIEW_TITLES[initial] ? initial : 'today', { silent: true });

  /* ============================================================
     2. 功能栏分组折叠
     ============================================================ */
  /* ============================================================
     3. 窄屏功能栏抽屉
     ============================================================ */
  /* ============================================================
     4. 主题
     ============================================================ */

  var themeIcon = $('#theme-icon');

  function setTheme(next) {
    document.body.dataset.theme = next;
    themeIcon.innerHTML = '<use href="' + (next === 'light' ? '#i-moon' : '#i-sun') + '"/>';
    $$('#theme-seg [data-set-theme]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.setTheme === next));
    });
    if (!practice) {
      try { localStorage.setItem('jw-demo-theme', next); } catch (error) { console.error('主题写入失败', error); }
    }
  }

  var storedTheme = null;
  try { storedTheme = localStorage.getItem('jw-demo-theme'); } catch (error) { console.error('主题读取失败', error); }
  if (storedTheme === 'dark' || storedTheme === 'light') setTheme(storedTheme);

  /* ============================================================
     5–7. 分段、胶囊与开关的纯视觉状态由 navigation.js 处理
     ============================================================ */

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

  /* 命令面板逻辑见 js/app/palette.js；这里保留元素引用供浮层互斥与功能入口使用。 */
  var palette = $('#palette');
  var paletteOpener = $('#open-palette');
  var navSearch = $('#nav-search');
  var flowPalette = $('#flow-open-palette');

  // 变更通知在写盘之后发出，各视图仍从权威记录重读。
  onChange(function (collection) {
    if (collection === 'blocks') {
      refreshAfterBlockChange();
      renderInbox();
    } else if (collection === 'belongings') {
      renderBelongings();
      renderToday();
      syncNavBadges();
    } else if (collection === 'notes') {
      renderNotes();
      renderObjects();
      syncNavBadges();
    } else if (collection === 'costs') {
      renderCosts();
      renderExpenseAnalysis();
      renderObjects();
    } else if (collection === 'members') {
      renderMembers();
    } else if (collection === 'exams') {
      renderExam();
    } else if (collection === 'objects') {
      rebuildObjects();
      if (activeObj && !Object.hasOwn(OBJECTS, activeObj)) activeObj = null;
      reflectObjectScope();
      renderWorkspace();
    }
  });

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
        '<div class="field"><span class="field-label">金额</span><p class="field-value display-title" >−¥168.00</p></div>' +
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
    closeEditor();
    closePanelsExcept('drawer');
    var d = DRAWERS[kind] || DRAWERS.task;
    drawerTitle.textContent = overrideTitle || d.title;
    drawerSub.textContent = d.sub;
    drawerBody.innerHTML = d.body;
    drawer.querySelector('.drawer-foot').innerHTML =
      '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
    drawer.classList.add('is-open');
    drawerBody.scrollTop = 0;
  }

  function closeDrawer() {
    discardCommandPreview();
    homeworkFlow = null;
    drawer.classList.remove('is-open');
  }

  // 详情抽屉的打开与关闭外移到 js/app/drawer-events.js。
  window.JWAppDrawerEvents.install({
    $: $,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
  });

  // 助手浮层与入口引用仍由 app.js 持有，供浮层互斥与功能开关使用。
  var dock = $('#dock');
  var assistantBtn = $('#btn-assistant');
  var navAssistant = $('#nav-assistant');
  var flowDock = $('#flow-open-dock');

  /* ============================================================
     13. 助手输入框自动撑高
     ============================================================ */
  /* ============================================================
     14. 全貌页的工具卡快捷入口
     ============================================================ */
  /* ============================================================
     15. 详情抽屉里的联动按钮（跳到别的页面时顺手关掉抽屉）
     ============================================================ */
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

  var activeObj = null;
  var sheet = $('#obj-sheet');

  // 对象栏、作用域筛选、手机胶囊与选择面板外移到 js/app/object-rail.js。
  var objectRailApi = window.JWAppObjectRail.install({
    $: $,
    $$: $$,
    esc: esc,
    OBJECTS: OBJECTS,
    get activeObj() { return activeObj; },
    set activeObj(value) { activeObj = value; },
    objectTodoCount: objectTodoCount,
    closePanelsExcept: closePanelsExcept,
    renderToday: function () { renderToday(); },
  });
  var applyScope = objectRailApi.applyScope;
  var renderScope = objectRailApi.renderScope;
  var syncTrigger = objectRailApi.syncTrigger;
  var setObject = objectRailApi.setObject;
  var reflectObjectScope = objectRailApi.reflectObjectScope;
  var renderObjectRail = objectRailApi.renderObjectRail;
  var renderSheet = objectRailApi.renderSheet;
  var openSheet = objectRailApi.openSheet;
  var closeSheet = objectRailApi.closeSheet;

  // 录入、事项编辑器与时间线交互外移到 js/app/entries.js。
  var entriesApi = window.JWAppEntries.install({
    $: $,
    $$: $$,
    esc: esc,
    get store() { return store; },
    // 新建事项默认挂到当前对象筛选；拆分模块后这里漏传，导致预填静默失效。
    get activeObj() { return activeObj; },
    get DEMO_ISO() { return todayISO(); },
    WEEKDAYS: WEEKDAYS,
    dateLabel: dateLabel,
    fmtTime: fmtTime,
    readTime: readTime,
    blockDate: blockDate,
    weekdayOfISO: weekdayOfISO,
    addDaysISO: addDaysISO,
    isValidISODate: isValidISODate,
    calendarBlocksOnDate: calendarBlocksOnDate,
    addBlock: addBlock,
    mutateRecord: mutateRecord,
    commit: commit,
    showToast: showToast,
    closePanelsExcept: closePanelsExcept,
    discardCommandPreview: function () { return discardCommandPreview.apply(null, arguments); },
    findBlock: findBlock,
    openHomeworkDetail: function () { return openHomeworkDetail.apply(null, arguments); },
    noticeById: function () { return noticeById.apply(null, arguments); },
    noticeQuote: function () { return noticeQuote.apply(null, arguments); },
    findExam: function () { return findExam.apply(null, arguments); },
    isExamSession: function () { return isExamSession.apply(null, arguments); },
    objCheckboxes: objCheckboxes,
    readObjChecks: readObjChecks,
    refreshAfterBlockChange: refreshAfterBlockChange,
    openCourseEditorV2: openCourseEditorV2,
    requireWorkspaceAccount: requireWorkspaceAccount,
    itemTimingPatch: itemTimingPatch,
    get undoStack() { return undoStack; },
    paintUndoHint: paintUndoHint,
    deleteBlock: function () { return deleteBlock.apply(null, arguments); },
    toggleBlockDone: function () { return toggleBlockDone.apply(null, arguments); },
    setEditingCostId: function (value) { editingCostId = value; },
    setHomeworkFlow: function (value) { homeworkFlow = value; },
  });
  var openEditor = entriesApi.openEditor;
  var closeEditor = entriesApi.closeEditor;
  var openNewItem = entriesApi.openNewItem;
  var createBlockFromForm = entriesApi.createBlockFromForm;
  var saveEditor = entriesApi.saveEditor;
  var deleteBlock = entriesApi.deleteBlock;
  var advanceReminderFields = entriesApi.advanceReminderFields;
  var advanceReminderLabel = entriesApi.advanceReminderLabel;
  var readAdvanceReminder = entriesApi.readAdvanceReminder;
  var syncAdvanceReminder = entriesApi.syncAdvanceReminder;
  var editWhenFieldsHtml = entriesApi.editWhenFieldsHtml;
  var readEditWhen = entriesApi.readEditWhen;
  var editWhenError = entriesApi.editWhenError;
  var kindOptionsHtml = entriesApi.kindOptionsHtml;

  /* ============================================================
     今天页：从 store 真实渲染
     ============================================================ */

  var KIND_META = {
    course:   { label: '课程', color: '#5b6ee8' },
    project:  { label: '竞赛', color: '#e0952a' },
    club:     { label: '社团', color: '#22a3ad' },
    life:     { label: '日常', color: '#28a06a' },
    deadline: { label: '截止', color: '#e0596f' },
    exam:     { label: '复习', color: '#b06a2c' }
  };

  function kindOf(block) {
    return KIND_META[block.type || block.kind] || KIND_META.life;
  }

  // 旧课表用名称兼容筛选，新写入的课程优先用稳定对象编号。
  function objectIdForName(name) {
    var ids = Object.keys(OBJECTS);
    for (var i = 0; i < ids.length; i++) {
      if (OBJECTS[ids[i]].name === name) return ids[i];
    }
    return '';
  }


  function courseBelong(course) {
    if (course.objectId === '') return '';
    return course.objectId && OBJECTS[course.objectId] ? course.objectId : objectIdForName(course.name);
  }

  // 演示日的"现在"（14:32）
  var NOW_MIN = 14 * 60 + 32;

  var todayView = window.JWAppViews.today({
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    KIND_META: KIND_META,
    get TODAY_INDEX() { return weekdayOfISO(todayISO()); },
    get NOW_MIN() { return nowMinutes(); },
    fmtTime: fmtTime,
    collectToday: collectToday,
    todayISO: todayISO,
    weekOfToday: function () { return courseWeekOf(todayISO()); },
    get activeObj() { return activeObj; },
    renderTodos: function () { tasksView.renderTodayTodos(); },
    applyScope: applyScope,
  });
  function renderToday() {
    todayView.renderToday();
    renderObjectCounts('today-object-summary', tasksView.taskRecords().filter(function (item) { return !item.done; }), '件');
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
    if (name === 'belongings') renderBelongings();
    if (name === 'refman') mountedPlugins?.refman?.render();
    applyScope();
    renderScope();
    syncNavBadges();
  };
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



  /* ---------- 重叠课程分道（移植桌面端思路，纯计算在 js/app/courses.js） ---------- */
  function courseTermWeeks() {
    var limit = (store.courseConfig && store.courseConfig.weeks) || 16;
    store.courses.forEach(function (course) {
      limit = Math.max(limit, ...courseWeeks(course));
    });
    return Math.min(30, limit);
  }

  var coursesView = window.JWAppViews.courses({
    get store() { return store; },
    $: $,
    esc: esc,
    WEEKDAYS: WEEKDAYS,
    get TODAY_INDEX() { return weekdayOfISO(todayISO()); },
    get NOW_MIN() { return nowMinutes(); },
    PERIODS: PERIODS,
    COURSE_COLOR: COURSE_COLOR,
    fmtTime: fmtTime,
    addDaysISO: addDaysISO,
    ANCHOR_ISO: ANCHOR_ISO,
    dateLabel: dateLabel,
    courseInWeek: courseInWeek,
    courseWeeks: courseWeeks,
    groupCourseLanes: groupCourseLanes,
    courseTermWeeks: courseTermWeeks,
    termAnchor: termAnchor,
    currentCourseWeek: currentCourseWeek,
    todayISO: todayISO,
    courseBelong: courseBelong,
    openNewCourse: openNewCourse,
    openCourseSettings: function (tab) { openCourseSettings(tab); },
    applyScope: applyScope,
  });
  var renderCourses = coursesView.renderCourses;

  /* ============================================================
     19. 日历：从 store.blocks 派生当月
     ============================================================ */

  var calendarView = window.JWAppViews.calendar({
    $: $,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    KIND_META: KIND_META,
    get DEMO_ISO() { return todayISO(); },
    ANCHOR_ISO: ANCHOR_ISO,
    WEEKDAYS: WEEKDAYS,
    parseISO: parseISO,
    isoOf: isoOf,
    pad2: pad2,
    addDaysISO: addDaysISO,
    daysBetweenISO: daysBetweenISO,
    weekdayOfISO: weekdayOfISO,
    blockDate: blockDate,
    dateLabel: dateLabel,
    blockTimeLabel: blockTimeLabel,
    fmtTime: fmtTime,
    calendarBlocks: calendarBlocks,
    courseWeekOf: courseWeekOf,
    calendarBlocksOnDate: calendarBlocksOnDate,
    itemObjectIds: itemObjectIds,
    itemColor: itemColor,
    objNameOf: objNameOf,
    coursesForAggregation: coursesForAggregation,
    courseInWeek: courseInWeek,
    PERIODS: PERIODS,
    COURSE_COLOR: COURSE_COLOR,
    courseBelong: courseBelong,
    courseHasEnded: courseHasEnded,
    applyScope: applyScope,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    openEditor: openCalendarRecord,
  });
  var renderCalendar = calendarView.renderCalendar;

  function openCalendarRecord(id) {
    var block = findBlock(id);
    var course = block?.kind === 'course' && scheduledCourseMatch(block, blockDate(block));
    if (course) openCourseEditorV2(course.id);
    else openEditor(id);
  }

  /* ============================================================
     20. 对象页：阶段进度 + 关联记录数
     ============================================================ */

  var belongingsView;
  var examView;
  var objectsView = window.JWAppViews.objects({
    get store() { return store; },
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    get DEMO_ISO() { return todayISO(); },
    belongsToObject: belongsToObject,
    examRecords: function () { return examView.examRecords(); },
    daysBetweenISO: daysBetweenISO,
    applyScope: applyScope,
    blockDate: blockDate,
    dateLabel: dateLabel,
    WEEKDAYS: WEEKDAYS,
    weekdayOfISO: weekdayOfISO,
    blockTimeLabel: blockTimeLabel,
    featureOn: featureOn,
    itemObjectIds: itemObjectIds,
    belongingRecords: function () { return belongingsView.belongingRecords(); },
    belongingRow: function (item) { return belongingsView.belongingRow(item); },
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    renderObjectRail: renderObjectRail,
    showToast: showToast,
    commit: commit,
    openFormDrawer: openFormDrawer,
    deleteObject: deleteObject,
    get lastSaveError() { return lastSaveError; },
  });
  var renderObjects = objectsView.renderObjects;
  var openObjectDetail = objectsView.openObjectDetail;

  /* ============================================================
     21. 随记：新建、编辑、保存
     ============================================================ */

  var notesView = window.JWAppViews.notes({
    get store() { return store; },
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    get DEMO_ISO() { return todayISO(); },
    objectPicker: objectPicker,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    commit: commit,
    pushUndo: pushUndo,
    mutateRecord: mutateRecord,
    closeEditor: closeEditor,
    showToast: showToast,
    renderObjects: renderObjects,
    applyScope: applyScope,
  });
  function renderNotes() {
    notesView.renderNotes();
    renderObjectCounts('notes-object-summary', store.standalone.notes, '篇');
  }
  var openNoteEditor = notesView.openNoteEditor;
  var findNote = notesView.findNote;
  var prepareNoteFields = notesView.prepareNoteFields;
  var createNote = notesView.createNote;
  var updateNote = notesView.updateNote;
  var saveNote = notesView.saveNote;

  /* ============================================================
     22. 费用：记账、汇总、分类
     ============================================================ */

  var costsView = window.JWAppViews.costs({
    get store() { return store; },
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    costToday: costToday,
    costAmountLabel: costAmountLabel,
    parseISO: parseISO,
    isoOf: isoOf,
    objectPicker: objectPicker,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    get editingCostId() { return editingCostId; },
    set editingCostId(value) { editingCostId = value; },
    commit: commit,
    mutateRecord: mutateRecord,
    pushUndo: pushUndo,
    closeEditor: closeEditor,
    showToast: showToast,
    renderObjects: renderObjects,
    applyScope: applyScope,
    expenseRangeOf: expenseRangeOf,
    expenseSum: expenseSum,
    expenseSummary: appFormat.expenseSummary,
    expenseBuckets: expenseBuckets,
  });
  var renderCosts = costsView.renderCosts;
  var findCost = costsView.findCost;
  var prepareCostFields = costsView.prepareCostFields;
  var createCost = costsView.createCost;
  var updateCost = costsView.updateCost;
  var openCostEditor = costsView.openCostEditor;
  var renderExpenseAnalysis = costsView.renderExpenseAnalysis;

  /* ---------- 消费分析：周 / 月 / 年 ---------- */
  var editingCostId = null;

  // 随记/账目新建入口外移到 js/app/quick-openers.js。
  window.JWAppQuickOpeners.install({
    openNoteEditor: openNoteEditor,
    openCostEditor: openCostEditor,
  });

  /* ---------- 导航角标统一同步 ---------- */
  function syncNavBadges() {
    var inboxBadge = document.getElementById('nav-inbox-count');
    if (inboxBadge) {
      var n = pendingInboxCount();
      inboxBadge.textContent = n;
      inboxBadge.hidden = n === 0;
    }
    var noteBadge = document.getElementById('nav-notes-count');
    var belongingBadge = $('.rail-item[data-nav="belongings"] .badge');
    if (belongingBadge) {
      var pendingBelongings = belongingRecords().filter(function (item) { return item.status !== 'done'; }).length;
      belongingBadge.textContent = pendingBelongings;
      belongingBadge.hidden = pendingBelongings === 0;
    }
    if (noteBadge) {
      var m = store.standalone.notes.length;
      noteBadge.textContent = m;
      noteBadge.hidden = m === 0;
    }
    var taskBadge = document.getElementById('nav-tasks-count');
    if (taskBadge) {
      var total = todayBlocks().filter(function (block) { return block.kind !== 'course'; }).length + store.inbox.length;
      taskBadge.textContent = total;
      taskBadge.hidden = total === 0;
    }
    var todayBadge = document.querySelector('.rail-item[data-nav="today"] .badge');
    if (todayBadge) {
      var t = todayBlocks().filter(function (b) {
        return b.kind === 'course' ? !courseHasEnded(blockDate(b), b.end) : !b.done;
      }).length;
      todayBadge.textContent = t;
      todayBadge.hidden = t === 0;
    }
  }

  /* 首次引导已外移到 js/app/guide.js。 */
  /* ============================================================
     24. 备份 / 恢复 / 导出
     ============================================================ */

  function backupPayload() {
    return {
      app: 'jeeweave',
      kind: 'workspace',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: store
    };
  }

  function exportJSON() {
    var payload = backupPayload();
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
    if (Object.hasOwn(raw, 'data') && Object.hasOwn(raw, 'version') && raw.version !== 1) {
      return { ok: false, reason: '不支持该备份版本' };
    }
    var data = raw.data || raw;
    if (!window.JWWorkspaceSync.safe(data)) return { ok: false, reason: '工作区含有不支持的字段或嵌套层级' };
    if (!Array.isArray(data.blocks)) return { ok: false, reason: '缺少 blocks 字段，可能不是几微的备份' };
    if (!data.standalone || typeof data.standalone !== 'object' || Array.isArray(data.standalone)) {
      return { ok: false, reason: '缺少有效的 standalone 字段' };
    }
    if (!Array.isArray(data.inbox)) return { ok: false, reason: '缺少 inbox 字段' };
    var malformed = ['tasks', 'members', 'files', 'belongings', 'notes', 'costs'].find(function (key) {
      return data.standalone[key] != null && !isRecordList(data.standalone[key]);
    }) || ['blocks', 'inbox', 'courses', 'exams', 'unplacedCourses'].find(function (key) {
      return data[key] != null && !isRecordList(data[key]);
    });
    if (malformed) return { ok: false, reason: '备份中 ' + malformed + ' 的记录格式不正确' };
    if (data.blocks.some(function (block) {
      return typeof block.id !== 'string' || !block.id || typeof block.title !== 'string';
    })) return { ok: false, reason: '备份中有安排缺少编号或标题' };
    if (data.objects != null && (typeof data.objects !== 'object' || Array.isArray(data.objects) ||
        !isRecordList(Object.values(data.objects)))) {
      return { ok: false, reason: '备份中对象的记录格式不正确' };
    }
    if (data.courseConfig?.periods != null && !validCoursePeriods(data.courseConfig.periods)) {
      return { ok: false, reason: '备份中的作息时间无效或重叠' };
    }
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

  function isRecordList(records) {
    return Array.isArray(records) && records.every(function (record) {
      return record && typeof record === 'object' && !Array.isArray(record);
    });
  }

  function importBackup(text) {
    if (!requireWorkspaceAccount()) return { ok: false, reason: '请先注册或登录。' };
    var parsed;
    try { parsed = JSON.parse(text); }
    catch (e) { return { ok: false, reason: 'JSON 解析失败' }; }

    var v = validateBackup(parsed);
    if (!v.ok) return v;

    var next = emptyState();
    var defaultCourseConfig = next.courseConfig;
    Object.assign(next, v.data);
    if (next.localProfile?.registered !== true) next.localProfile = store.localProfile;
    if (store.deviceLabel) next.deviceLabel = store.deviceLabel;
    else delete next.deviceLabel;
    next.schema = SCHEMA;
    next.belongingExamplesSeeded = true;
    next.objects = storedObjects(v.data);
    next.standalone = Object.assign({}, v.data.standalone);
    ['tasks', 'members', 'files', 'belongings', 'notes', 'costs'].forEach(function (key) {
      if (next.standalone[key] == null) next.standalone[key] = [];
    });
    ['courses', 'exams', 'unplacedCourses'].forEach(function (key) {
      if (next[key] == null) next[key] = [];
    });
    next.stages = next.stages || {};
    next.courseConfig = next.courseConfig || defaultCourseConfig;
    normalizeStoredDates(next);
    if (!replaceWorkspace(next)) {
      return { ok: false, reason: lastSaveError || '写入失败，已保留原数据' };
    }
    return { ok: true, summary: v.summary };
  }

  function resetWorkspace() {
    if (!requireWorkspaceAccount()) return false;
    var next = emptyState();
    next.localProfile = store.localProfile;
    if (store.deviceLabel) next.deviceLabel = store.deviceLabel;
    if (store.serviceConfig) next.serviceConfig = store.serviceConfig;
    if (liveService && store.demoMembership) next.demoMembership = store.demoMembership;
    if (!replaceWorkspace(next)) return false;
    showToast(personalWorkspace ? '已清空个人工作区' : '已恢复为示例数据');
    return true;
  }

  function importExamples() {
    if (!personalWorkspace || store.examplesImported) return false;
    var examples = seed.emptyState(false, false);
    var prefix = 'imported-example-';
    var today = todayISO();
    var shift = daysBetweenISO(examples.demoDate, today);
    var next = core.clone(store);

    function addExamples(target, records) {
      records.forEach(function (record) {
        record.id = prefix + record.id;
        if (target.some(function (item) { return item.id === record.id; })) return;
        if (record.objectId) record.objectId = prefix + record.objectId;
        if (record.objectIds) record.objectIds = record.objectIds.map(function (id) { return prefix + id; });
        ['date', 'addedAt', 'dueDate', 'resolvedOn'].forEach(function (field) {
          if (record[field]) record[field] = addDaysISO(record[field], shift);
        });
        target.push(record);
      });
    }

    Object.entries(examples.objects).forEach(function ([id, object]) {
      var key = prefix + id;
      if (Object.hasOwn(next.objects, key)) return;
      next.objects[key] = { ...object, name: object.name + '（示例）' };
      if (Object.hasOwn(examples.stages, id)) next.stages[key] = examples.stages[id];
    });
    examples.blocks.forEach(function (block) {
      block.date = addDaysISO(mondayOf(examples.demoDate), block.day);
      block.day = weekdayOfISO(addDaysISO(block.date, shift));
      delete block.alarm;
    });
    examples.courses.forEach(function (course) {
      var key = Object.keys(examples.objects).find(function (id) {
        return examples.objects[id].kind === '课程' && examples.objects[id].name === course.name;
      }) || 'course-' + course.name;
      if (!Object.hasOwn(next.objects, prefix + key)) {
        next.objects[prefix + key] = { name: course.name + '（示例）', kind: '课程', color: COURSE_COLOR[course.color], stages: [] };
      }
      course.objectId = key;
      course.name += '（示例）';
    });
    ['blocks', 'inbox', 'courses', 'exams', 'unplacedCourses'].forEach(function (key) {
      addExamples(next[key], examples[key]);
    });
    Object.keys(examples.standalone).forEach(function (key) {
      addExamples(next.standalone[key], examples.standalone[key]);
    });
    next.examplesImported = true;
    return replaceWorkspace(next, false);
  }

  function replaceWorkspace(next, replaceInvalid = true) {
    if (!requireWorkspaceAccount()) return false;
    var previous = store;
    store = next;
    linkExistingCourses();
    if (!persist(true, replaceInvalid)) {
      store = previous;
      return false;
    }
    closePanelsExcept();
    syncCoursePeriods();
    discardCommandPreview();
    clearAssistantDraft();
    assistantApi.resetTextDraft();
    examView.resetDraft();
    undoStack.length = 0;
    paintUndoHint();
    Object.keys(FEATURE_MAP).forEach(invalidateOwner);
    rebuildObjects();
    if (activeObj && !Object.prototype.hasOwnProperty.call(OBJECTS, activeObj)) activeObj = null;
    reflectObjectScope();
    renderWorkspace();
    return true;
  }

  // 新建对象与阶段编辑外移到 js/app/object-form.js。
  var objectFormApi = window.JWAppObjectForm.install({
    $: $,
    esc: esc,
    get store() { return store; },
    get drawer() { return drawer; },
    get lastSaveError() { return lastSaveError; },
    closePanelsExcept: closePanelsExcept,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    showToast: showToast,
    commit: commit,
    rebuildObjects: rebuildObjects,
    renderObjectRail: renderObjectRail,
    renderObjects: renderObjects,
    renderToday: renderToday,
    applyScope: applyScope,
    syncNavBadges: syncNavBadges,
    openObjectDetail: openObjectDetail,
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

  function deleteObject(id) {
    if (!Object.hasOwn(store.objects, id)) return false;
    var object = store.objects[id];
    var stage = store.stages[id];
    var recordKeys = ['blocks', 'inbox', 'courses', 'exams', 'unplacedCourses', 'taskTemplates', 'skillApplications', 'archived', 'extraItems', 'alarms'];
    var lists = recordKeys.map(function (key) { return function () { return store[key]; }; });
    Object.keys(store.standalone).forEach(function (key) {
      lists.push(function () { return store.standalone[key]; });
    });
    lists.push(function () { return store.tools?.references; });
    var changes = lists.flatMap(function (getList) {
      var records = getList();
      if (!Array.isArray(records)) return [];
      return records.filter(function (record) { return record && belongsToObject(record, id); }).map(function (record) {
        var original = { objectId: record.objectId, objectIds: record.objectIds };
        var remaining = Array.isArray(record.objectIds) ? record.objectIds.filter(function (value) { return value !== id; }) : undefined;
        return {
          getList: getList, record: record, original: original,
          remaining: { objectId: record.objectId === id ? (remaining?.[0] || '') : record.objectId, objectIds: remaining },
        };
      });
    });
    var keys = ['objects', 'objectsComplete', 'stages', 'standalone', 'tools'].concat(recordKeys);
    function writeLinks(record, values) {
      ['objectId', 'objectIds'].forEach(function (key) {
        if (values[key] === undefined) delete record[key];
        else record[key] = values[key];
      });
    }
    if (!commit(keys, function () {
      delete store.objects[id];
      delete store.stages[id];
      store.objectsComplete = true;
      changes.forEach(function (change) { writeLinks(change.record, change.remaining); });
    })) return false;

    pushUndo('删除对象：' + object.name, function () {
      if (Object.hasOwn(store.objects, id)) throw Error('对象已重新建立');
      if (!commit(keys, function () {
        store.objects[id] = object;
        if (stage !== undefined) store.stages[id] = stage;
        changes.forEach(function (change) {
          var current = change.getList()?.find(function (item) { return item && item.id === change.record.id; });
          if (current && current.objectId === change.remaining.objectId &&
              JSON.stringify(current.objectIds) === JSON.stringify(change.remaining.objectIds)) {
            writeLinks(current, change.original);
          }
        });
      })) throw Error(lastSaveError || '本机存储不可写');
    }, 8000, 'objects');
    closeEditor();
    emitChange('objects');
    showToast('已删除对象「' + object.name + '」，关联记录已保留');
    return true;
  }

  function courseNameKey(name) {
    return name.normalize('NFKC').trim().toLocaleLowerCase();
  }

  function linkExistingCourses() {
    var previous = store.courses;
    if (!Array.isArray(previous)) return false;
    var removedNames = new Set();
    if (store.objectsComplete) {
      Object.keys(OBJECT_META).forEach(function (id) {
        var object = OBJECT_META[id];
        if (object.kind === '课程' && !store.objects[id] &&
            !Object.values(store.objects).some(function (current) {
              return current.kind === '课程' && current.name === object.name;
            })) removedNames.add(courseNameKey(object.name));
      });
    }
    var changed = false;
    previous.forEach(function (original) {
      var course = store.courses.find(function (item) { return item.id === original.id; });
      if (!course || typeof course.name !== 'string' || !course.name.trim() ||
          course.objectId === '' || store.objects[course.objectId]) return;
      if (removedNames.has(courseNameKey(course.name))) {
        course.objectId = '';
        changed = true;
        return;
      }
      writeCourseObjectLink(courseObjectLink(course, course));
      changed = true;
    });
    return changed;
  }

  function courseObjectLink(course, original) {
    function isCourseObject(id) { return Object.hasOwn(store.objects, id) && store.objects[id].kind === '课程'; }
    var name = courseNameKey(original ? original.name : course.name);
    var similar = store.courses.filter(function (item) {
      return item.id !== course.id && typeof item.name === 'string' && courseNameKey(item.name) === name;
    });
    var matchingObjects = Object.keys(store.objects).filter(function (id) {
      return isCourseObject(id) && typeof store.objects[id].name === 'string' && courseNameKey(store.objects[id].name) === name;
    });
    var linkedIds = Array.from(new Set(similar.map(function (item) { return item.objectId; }).filter(isCourseObject)));
    var objectId = (original && isCourseObject(original.objectId) && original.objectId) ||
      (linkedIds.length === 1 && linkedIds[0]) || (matchingObjects.length === 1 && matchingObjects[0]);
    if (!objectId) {
      var first = store.courses.find(function (item) {
      return item.objectId !== '' && !isCourseObject(item.objectId) && (item.id === course.id || similar.includes(item));
      });
      var base = 'course-object-' + (first || course).id;
      objectId = base;
      for (var suffix = 2; store.objects[objectId]; suffix++) objectId = base + '-' + suffix;
    }
    var object = store.objects[objectId] ||
      { name: course.name, kind: '课程', color: COURSE_COLOR[course.color] || COURSE_COLOR.course, stages: [] };
    if (original && original.name !== course.name && object.name === original.name &&
        !similar.length && !store.courses.some(function (item) { return item.id !== course.id && item.objectId === objectId; })) {
      object = Object.assign({}, object, { name: course.name });
    }
    return {
      id: objectId,
      object: object,
      courseIds: similar.filter(function (item) { return item.objectId !== '' && !isCourseObject(item.objectId); })
        .map(function (item) { return item.id; }).concat(course.id)
    };
  }

  function writeCourseObjectLink(link) {
    store.objects[link.id] = link.object;
    store.courses = store.courses.map(function (record) {
      return link.courseIds.includes(record.id) ? Object.assign({}, record, { objectId: link.id }) : record;
    });
  }

  function homeworkCourseChoices() {
    var choices = Object.create(null);
    Object.keys(OBJECTS).forEach(function (id) {
      if (OBJECTS[id].kind === '课程') choices[id] = OBJECTS[id];
    });
    coursesForAggregation().forEach(function (course) {
      var link = courseObjectLink(course, course);
      if (!choices[link.id] || (!course.objectId && !choices[link.id].courseId)) {
        choices[link.id] = Object.assign({ courseId: course.id }, link.object);
      }
    });
    return choices;
  }

  function refreshCourseObjects() {
    rebuildObjects();
    renderObjectRail();
    renderObjects();
  }

  // 课程新建与周次表单外移到 js/app/course-form.js。
  var courseFormApi = window.JWAppCourseForm.install({
    $: $,
    get store() { return store; },
    get drawer() { return drawer; },
    get lastSaveError() { return lastSaveError; },
    closePanelsExcept: closePanelsExcept,
    closeEditor: closeEditor,
    showToast: showToast,
    commit: commit,
    renderCourses: renderCourses,
    refreshCourseConsumers: refreshCourseConsumers,
    refreshCourseObjects: refreshCourseObjects,
    courseObjectLink: courseObjectLink,
    writeCourseObjectLink: writeCourseObjectLink,
    esc: esc,
    PERIODS: PERIODS,
    WEEKDAYS: WEEKDAYS,
    courseWeeks: courseWeeks,
    courseTermWeeks: courseTermWeeks,
  });
  function openNewCourse(preset) { return courseFormApi.openNewCourse(preset); }
  function courseWeeksFields(course) { return courseFormApi.courseWeeksFields(course); }
  function updateWeekCount() { return courseFormApi.updateWeekCount(); }
  function selectedCourseWeeks() { return courseFormApi.selectedCourseWeeks(); }
  function saveCourseRecord(course, original, button, error) {
    return courseFormApi.saveCourseRecord(course, original, button, error);
  }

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

  function objSelectOptions(selected, ids, objects) {
    objects = objects || OBJECTS;
    return '<option value="">不关联对象</option>' + (ids || Object.keys(objects)).map(function (id) {
      return '<option value="' + esc(id) + '"' + (selected === id ? ' selected' : '') + '>' +
        esc(objects[id].name) + '</option>';
    }).join('');
  }

  function objectPicker(id, label, selected) {
    return '<div class="edit-field" id="' + id + '-field"><span class="field-label" id="' + id + '-label">' +
      esc(label) + '</span><select id="' + id + '" hidden>' + objSelectOptions(selected) + '</select>' +
      '<div class="obj-multi" role="group" aria-labelledby="' + id + '-label" data-object-single="' + id + '">' +
      objCheckboxes(selected ? [selected] : []) + '</div></div>';
  }

  /* ========== 联系人：添加与编辑 ========== */
  var membersView = window.JWAppViews.members({
    $: $,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    itemObjectIds: itemObjectIds,
    itemColor: itemColor,
    objNameOf: objNameOf,
    objCheckboxes: objCheckboxes,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    showToast: showToast,
    mutateRecord: mutateRecord,
    applyScope: applyScope,
    readObjChecks: readObjChecks,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    openObjectDetail: openObjectDetail,
  });
  function renderMembers() {
    membersView.renderMembers();
    renderObjectCounts('members-object-summary', store.standalone.members, '位');
  }
  var findMember = membersView.findMember;
  var prepareMemberFields = membersView.prepareMemberFields;
  var createMember = membersView.createMember;
  var updateMember = membersView.updateMember;

  /* ========== 联系人 / 附件：从 store 渲染 ========== */

  function renderObjectCounts(id, records, unit) {
    var counts = new Map();
    (records || []).forEach(function (record) {
      new Set(itemObjectIds(record)).forEach(function (objectId) {
        if (Object.hasOwn(OBJECTS, objectId)) counts.set(objectId, (counts.get(objectId) || 0) + 1);
      });
    });
    $('#' + id).innerHTML = Array.from(counts, function ([objectId, count]) {
      return '<div class="row"><div class="row-body"><p class="row-title">' + esc(OBJECTS[objectId].name) +
        '</p></div><div class="row-side">' + count + ' ' + unit + '</div></div>';
    }).join('') || '<p class="edit-hint">暂无关联对象。</p>';
  }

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

  var filesView = window.JWAppViews.files({
    get store() { return store; },
    $: $,
    esc: esc,
    fileFormatOf: fileFormatOf,
    fileSizeText: fileSizeText,
    fileDateText: fileDateText,
    FILE_FORMATS: FILE_FORMATS,
    FILE_FORMAT_COLORS: FILE_FORMAT_COLORS,
    itemObjectIds: itemObjectIds,
    objNameOf: objNameOf,
    applyScope: applyScope,
    get drawer() { return drawer; },
    closePanelsExcept: closePanelsExcept,
    objCheckboxes: objCheckboxes,
    WEEKDAYS: WEEKDAYS,
    weekdayOfISO: weekdayOfISO,
    dateLabel: dateLabel,
  });
  var renderFiles = filesView.renderFiles;
  var openFileDetail = filesView.openFileDetail;

  /* ========== 物品与期限 ========== */
  belongingsView = window.JWAppViews.belongings({
    $: $,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    get DEMO_ISO() { return todayISO(); },
    dateLabel: dateLabel,
    daysBetweenISO: daysBetweenISO,
    isValidISODate: isValidISODate,
    featureOn: featureOn,
    installStage: installStage,
    itemColor: itemColor,
    objectPicker: objectPicker,
    get activeObj() { return activeObj; },
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    mutateRecord: mutateRecord,
    showToast: showToast,
    applyScope: applyScope,
    get drawer() { return drawer; },
  });
  var renderBelongings = belongingsView.renderBelongings;
  var findBelonging = belongingsView.findBelonging;
  var dueBelongings = belongingsView.dueBelongings;
  var belongingRecords = belongingsView.belongingRecords;
  var belongingRow = belongingsView.belongingRow;
  var prepareBelonging = belongingsView.prepareBelonging;
  var saveBelonging = belongingsView.saveBelonging;
  var completeBelonging = belongingsView.completeBelonging;
  var belongingStatus = belongingsView.belongingStatus;

  /* ========== 番茄钟与文献清单：见 js/plugins/ ========== */

  /* ========== 办事模板 ========== */
  var templatesView = window.JWAppViews.templates({
    $: $,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    objectPicker: objectPicker,
    get activeObj() { return activeObj; },
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    commit: commit,
    get lastSaveError() { return lastSaveError; },
    showToast: showToast,
    applyScope: applyScope,
    renderScope: renderScope,
    welcomeTemplates: function () {
      var ids = watchaView?.wallet()?.acquired || watchaView?.welcome()?.acquired || [];
      return window.JWAppCommunity.templates.filter(entry => ids.includes(entry.id)).map(entry => ({
        id: entry.id, name: entry.name, objectId: '', steps: [...entry.preview]
      }));
    },
  });
  var renderTemplates = templatesView.renderTemplates;
  var openTemplateEditor = templatesView.openTemplateEditor;
  var templateRecords = templatesView.templateRecords;
  var skillApplication = window.JWAppSkillApplication.create({
    $: $, $$: $$, esc: esc, get DEMO_ISO() { return todayISO(); },
    get store() { return store; },
    get activeObj() { return activeObj; },
    get lastSaveError() { return lastSaveError; },
    templateRecords: templateRecords,
    objectPicker: objectPicker,
    isValidISODate: isValidISODate,
    addDaysISO: addDaysISO,
    readTime: readTime,
    fmtTime: fmtTime,
    featureAvailable: function (id) { return featureOn(id) && installStage(id) === 'opened'; },
    skillBusySlots: skillBusySlots,
    buildBlock: buildBlock,
    prepareNoteFields: prepareNoteFields,
    buildNote: notesView.buildNote,
    openFormDrawer: openFormDrawer,
    commit: commit,
    refresh: function () { renderWorkspace(); emitChange('skillApplication'); },
    openResult: function (view, result) {
      closeEditor();
      setObject(result.objectId || null);
      go(view);
      if (view === 'calendar') {
        calendarView.openDayPanel(result.firstDate || result.anchor);
        renderCalendar();
      } else if (view === 'exam') {
        examView.openExam(result.id + '-exam');
      } else if (view === 'notes') {
        var note = store.standalone.notes.find(function (item) {
          return item.skillSource?.applicationId === result.id;
        });
        if (note) openNoteEditor(note.id);
      } else if (view === 'inbox') {
        $('[data-inbox-item="' + CSS.escape(result.id + '-inbox') + '"]')?.click();
      } else if (view === 'tasks') {
        var task = store.blocks.find(function (item) {
          return item.kind === 'deadline' && item.skillSource?.applicationId === result.id;
        });
        if (task) openEditor(task.id);
      }
    },
  });
  var internal = { enabled: false, unlimited: false };
  var demoMembership = window.JWAppDemoMembership.create({
    $: $,
    $$: $$,
    get store() { return store; },
    internal: internal,
    live: liveService && !practice,
    wallet: function () { return watchaView?.wallet(); },
    membershipStatus: function () { return watchaView?.membershipStatus(); },
    checkIn: function () { return watchaView.checkIn(); },
    activePlan: function () { return watchaView?.activePlan(); },
    welcome: function () { return watchaView?.welcome(); },
    redeemWelcome: function (id) { return watchaView.redeemWelcome(id); },
    planSelection: function (tier, simulated) { return watchaView?.selection(tier, simulated) || {}; },
    commit: commit,
    esc: esc,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    go: go,
    templateRecords: templateRecords,
    renderTemplates: renderTemplates,
    showToast: showToast,
    onBalanceChanged: function () { communityView.render(); renderServiceSettings(); },
  });
  var communityView = window.JWAppCommunity.create({
    $: $, esc: esc,
    get store() { return store; },
    internal: internal,
    membership: demoMembership,
    requireWorkspaceAccount: requireWorkspaceAccount,
    templateRecords: templateRecords,
    installStage: installStage,
    setInstallStage: setInstallStage,
    commit: commit,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    go: go,
    showToast: showToast,
    openSkillApplication: skillApplication.open,
    skillDestinations: skillApplication.describe,
  });

  /* ========== 轻复盘 ========== */
  var reviewMode = 'day';
  function applyReviewView(mode) {
    reviewMode = mode;
    $$('[data-review-body]').forEach(function (body) {
      body.hidden = body.dataset.reviewBody !== mode;
    });
    $$('[data-review-view]').forEach(function (button) {
      button.setAttribute('aria-selected', String(button.dataset.reviewView === mode));
    });
    renderReview();
  }

  function openReviewFollowup(block) {
    openFormDrawer('设置跟进日期', block.title,
      '<form class="edit-form" id="review-follow-form"><div class="edit-field"><label for="review-follow-date">下一次跟进</label>' +
      '<input id="review-follow-date" type="date" min="' + todayISO() + '" value="' + esc(block.reviewFollowOn || '') + '"></div>' +
      '<p class="edit-hint">只改变复盘里的跟进日期。留空可清除。</p>' +
      '<p class="edit-error" id="review-follow-error" role="alert" hidden></p></form>',
      '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
      '<button class="btn btn-primary btn-sm" type="submit" form="review-follow-form">保存</button>');
    $('#review-follow-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var date = $('#review-follow-date').value;
      try {
        if (date && (!isValidISODate(date) || date < todayISO())) throw Error('请选择今天或之后的日期。');
        if ((block.reviewFollowOn || '') !== date) mutateRecord('blocks', block.id, {
          patch: { reviewFollowOn: date || undefined }, expected: JSON.stringify(block)
        }, date ? '已设置跟进：' + block.title : '已清除跟进：' + block.title, 8000);
      } catch (error) {
        $('#review-follow-error').textContent = error.message;
        $('#review-follow-error').hidden = false;
        return;
      }
      closeEditor();
    });
  }

  /* ========== 本地账户 ========== */
  var profileView = window.JWAppViews.profile({
    internal: internal,
    $: $,
    esc: esc,
    get store() { return store; },
    practice: practice,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    commit: commit,
    get lastSaveError() { return lastSaveError; },
    showToast: showToast,
    onAccountChanged: async function (account) {
      serviceSettings?.disconnectBackup();
      clearTimeout(saveTimer);
      releaseWorkspaceEdit();
      savedSnapshot = undefined;
      savedSnapshotInvalid = false;
      $('#workspace-save-warning').hidden = true;
      workspaceOwner = account?.userId || '';
      personalWorkspace = Boolean(account && !practice);
      $('#welcome-dialog').close();
      if (!practice) store = emptyState();
      else store.localProfile = { ...store.localProfile, registered: Boolean(account) };
      if (workspaceOwner && !practice) {
        var generation = workspaceLockGeneration;
        var acquired = await takeWorkspaceEdit(STORE_KEY + ':' + workspaceOwner);
        if (generation !== workspaceLockGeneration) return;
        canWriteWorkspace = acquired;
        store.localProfile = { registered: true };
        load();
        if (canWriteWorkspace) persist(true);
        else showWorkspaceSaveBlock(workspaceReadOnlyMessage());
      }
      undoStack.length = 0;
      paintUndoHint();
      objectTodoCache = null;
      assistantApi.resetTextDraft();
      $('#assistant-input').value = '';
      $('#capture-input').value = '';
      $('#capture-input').dispatchEvent(new Event('input'));
      $('#capture-result').hidden = true;
      watchaView.accountChanged();
      renderGiftEntry();
      serviceSettings.resetModelSession();
      internal.liveAdmin = Boolean(liveService && account?.developer);
      setDeveloperAccess(Boolean(account?.developer));
      syncCoursePeriods();
      rebuildObjects();
      setObject(null);
      calendarView.resetDate();
      coursesView.resetDate();
      renderWorkspace();
      cloudWorkspace.changeAccount();
    },
  });
  function requireWorkspaceAccount(resume) {
    if (workspaceOwner || practice) return true;
    lastSaveError = '注册或登录后可以编辑。';
    profileView?.requestAccount(resume);
    return false;
  }
  document.addEventListener('click', function (event) {
    if (workspaceOwner || practice) return;
    var action = event.target.closest('[data-new-inbox], [data-new-course], [data-new-object], [data-new-note], ' +
      '[data-new-cost], [data-new-member], [data-new-file], [data-new-belonging], [data-new-template], ' +
      '[data-new-ref], [data-exam-new], [data-import-costs], [data-import-json]');
    if (!action || action.disabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    requireWorkspaceAccount(function () { if (action.isConnected) action.click(); });
  }, true);
  var localProfile = profileView.localProfile;
  var renderLocalProfile = profileView.renderLocalProfile;
  var openLocalAccount = profileView.openLocalAccount;

  // 课表编辑与删除外移到 js/app/course-editor.js。
  var courseEditorApi = window.JWAppCourseEditor.install({
    $: $,
    esc: esc,
    get store() { return store; },
    get lastSaveError() { return lastSaveError; },
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    showToast: showToast,
    commit: commit,
    renderCourses: renderCourses,
    refreshCourseConsumers: refreshCourseConsumers,
    WEEKDAYS: WEEKDAYS,
    PERIODS: PERIODS,
    COURSE_COLOR: COURSE_COLOR,
    courseWeeksFields: courseWeeksFields,
    updateWeekCount: updateWeekCount,
    selectedCourseWeeks: selectedCourseWeeks,
    saveCourseRecord: saveCourseRecord,
  });
  function openCourseEditorV2(courseId) { return courseEditorApi.openCourseEditorV2(courseId); }

  // 多对象勾选外移到 js/app/object-chips.js。
  var objectChipsApi = window.JWAppObjectChips.install({
    $: $,
    esc: esc,
    get OBJECTS() { return OBJECTS; },
    showToast: showToast,
  });
  function objCheckboxes(selected, ids, objects) { return objectChipsApi.objCheckboxes(selected, ids, objects); }
  function readObjChecks() { return objectChipsApi.readObjChecks(); }
  function applyObjChecks(block) { return objectChipsApi.applyObjChecks(block); }

  /* ============================================================
     31. 撤销栈（决定 #9：只有写数据的命令进栈）
     ============================================================ */

  var undoStack = [];
  var UNDO_LIMIT = 20;

  // 记录一次可撤销的动作：{ label, undo: fn }
  function pushUndo(label, undoFn, visibleFor, collection, target) {
    undoStack.push({ label: label, undo: undoFn, at: Date.now(), visibleFor: visibleFor, collection: collection, target: target });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    paintUndoHint();
  }

  function canUndo() { return undoStack.length > 0; }

  function doUndo() {
    if (!undoStack.length) { showToast('没有可撤销的操作'); return; }
    var item = undoStack[undoStack.length - 1];
    try { item.undo(); } catch (e) { showToast('撤销失败：' + e.message); return; }
    undoStack.pop();
    if (item.collection) {
      if (drawer.classList.contains('is-open')) closeEditor();
      emitChange(item.collection);
    }
    else {
      // 尚未迁移到记录事务的入口沿用原刷新。
      renderToday(); renderInbox(); renderCourses(); renderCalendar(); renderBelongings();
      renderTasks(); renderReview();
      renderObjects(); renderNotes(); renderCosts(); renderExam(); renderObjectRail();
      applyScope(); syncNavBadges();
    }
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

    // 复杂操作留出更多时间核对。
    undoHintTimer = setTimeout(function () {
      el.hidden = true;
    }, undoStack[undoStack.length - 1].visibleFor || 2000);
  }

  // 撤销入口外移到 js/app/undo-events.js。
  window.JWAppUndoEvents.install({ doUndo: doUndo });

  /* ---------- 把写操作包装成可撤销 ---------- */
  // 删除
  var _deleteBlock = deleteBlock;
  deleteBlock = function () {
    var removed = _deleteBlock();
    if (removed) {
      pushUndo('删除：' + removed.title.slice(0, 12), function () {
        if (findBlock(removed.id)) throw Error('原事项已存在。');
        if (!commit('blocks', function () { store.blocks = store.blocks.concat(removed); })) throw Error(lastSaveError || '无法恢复事项。');
      }, 8000, 'blocks');
    }
  };

  /* ============================================================
     31b. 备考：以考试日为锚点，倒排写入普通安排
     ============================================================
     复习段不是另一套数据：它就是 store.blocks 里 kind: 'exam' 的安排，
     因此今天、日历、事项和对象都会直接读到；重排只替换未完成的部分。 */

  examView = window.JWAppViews.exam({
    $: $,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    KIND_META: KIND_META,
    get DEMO_ISO() { return todayISO(); },
    ANCHOR_ISO: ANCHOR_ISO,
    WEEKDAYS: WEEKDAYS,
    parseISO: parseISO,
    addDaysISO: addDaysISO,
    daysBetweenISO: daysBetweenISO,
    weekdayOfISO: weekdayOfISO,
    blockDate: blockDate,
    dateLabel: dateLabel,
    blockTimeLabel: blockTimeLabel,
    fmtTime: fmtTime,
    PERIODS: PERIODS,
    get NOW_MIN() { return nowMinutes(); },
    coursesForAggregation: coursesForAggregation,
    courseInWeek: courseInWeek,
    examPlan: examPlan,
    get activeObj() { return activeObj; },
    objectPicker: objectPicker,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    showToast: showToast,
    commit: commit,
    mutateRecord: mutateRecord,
    pushUndo: pushUndo,
    emitChange: emitChange,
    applyScope: applyScope,
    get lastSaveError() { return lastSaveError; },
    editWhenFieldsHtml: editWhenFieldsHtml,
    syncAdvanceReminder: syncAdvanceReminder,
    readEditWhen: readEditWhen,
    editWhenError: editWhenError,
    go: go,
    courseWeekOf: courseWeekOf,
    get drawer() { return drawer; },
    clone: core.clone,
  });
  var examRecords = examView.examRecords;
  var findExam = examView.findExam;
  var isExamSession = examView.isExamSession;
  var renderExam = examView.renderExam;

  /* ============================================================
     32. 功能开关（决定 #10：关闭即不显示，不提示「已关闭」）
     ============================================================ */

  // 功能定义：id → 影响的导航项与视图
  var featSearch = $('#feat-search');
  var featAssistant = $('#feat-assistant');
  var FEATURE_MAP = {
    today:     { name: '今天',       nav: 'today' },
    inbox:     { name: '收件箱',     nav: 'inbox' },
    tasks:     { name: '事项',       nav: 'tasks' },
    review:    { name: '轻复盘',     nav: 'review' },
    templates: { name: '办事模板',   nav: 'templates' },
    courses:   { name: '课表',       nav: 'courses' },
    calendar:  { name: '日历',       nav: 'calendar' },
    exam:      { name: '备考',       nav: 'exam' },
    objects:   { name: '对象',       nav: 'objects' },
    notes:     { name: '随记',       nav: 'notes' },
    costs:     { name: '费用',       nav: 'costs' },
    'expense-analysis': { name: '消费分析', nav: 'expense-analysis' },
    members:   { name: '联系人',     nav: 'members' },
    files:     { name: '附件',       nav: 'files' },
    belongings:{ name: '物品与期限', nav: 'belongings' },
    focus:     { name: '番茄钟',     nav: 'focus' },
    refman:    { name: '文献清单',   nav: 'refman' },
    search:    { name: '全局搜索', entries: [paletteOpener, navSearch, featSearch, flowPalette], close: closePalette },
    assistant: { name: '助手', entries: [assistantBtn, navAssistant, featAssistant, flowDock,
      $('#watcha-open-model'), $('#model-open-assistant')], close: function () { toggleDock(false); } },
    map:       { name: '功能全貌', nav: 'map' },
    plugins:   { name: '功能管理', nav: 'plugins', locked: true },
    community: { name: '社区', nav: 'community', locked: true },
    settings:  { name: '设置', nav: 'settings' }
  };

  var FEATURE_ORDER = Object.keys(FEATURE_MAP);

  // 所有默认开启
  function defaultFeatures() {
    var o = {};
    FEATURE_ORDER.forEach(function (k) { o[k] = true; });
    return o;
  }

  function featureOn(id) {
    if (FEATURE_MAP[id] && FEATURE_MAP[id].locked) return true;
    if (!store.features) store.features = defaultFeatures();
    return store.features[id] !== false;
  }

  function coursesForAggregation() {
    return featureOn('courses') && installStage('courses') === 'opened' ? store.courses : [];
  }

  function refreshCourseConsumers() {
    examView.resetDraft();
    renderToday();
    renderCalendar();
    renderExam();
  }

  function setFeature(id, on) {
    if (!commit('features', function () { store.features = { ...store.features, [id]: !!on }; })) return false;
    refreshFeatureState(id, on);
    return true;
  }

  function refreshFeatureState(id, on) {
    invalidateOwner(id);
    var pendingFeatureTicket = paletteApi.getPendingTicket();
    if (pendingFeatureTicket && pendingFeatureTicket.owner === id) discardCommandPreview();
    if (id === 'tasks' || id === 'inbox') clearAssistantDraft();
    if (!on && ['assistant', 'inbox', 'tasks'].includes(id)) assistantApi.resetTextDraft();
    applyFeatures();
    if (id === 'belongings') renderToday();
    if (id === 'courses') refreshCourseConsumers();
  }

  function describePlugin(id) {
    var feature = FEATURE_MAP[id];
    if (!feature) throw Error('找不到功能，请先用 /plugins.find 查询。');
    var stage = installStage(id);
    var enabled = featureOn(id);
    return { id: id, title: feature.name, stage: stage, enabled: enabled, locked: !!feature.locked,
      status: feature.locked ? '固定开启' : stage === 'not-downloaded' ? '未获取' : stage === 'downloaded' ? '待开启' : enabled ? '已开启' : '已关闭' };
  }

  function savePluginState(id, stage, enabled) {
    if (!commit(['features', 'installs'], function () {
      store.features = { ...store.features, [id]: enabled };
      store.installs = { ...store.installs, [id]: stage };
    })) throw Error(lastSaveError || '功能状态未保存。');
    refreshFeatureState(id, enabled);
    applyInstalls();
    renderFeatureManager();
    emitChange('installs');
  }

  // 应用：隐藏导航项 + 视图；如果当前页被关，跳走
  function applyFeatures() {
    if (homeworkFlow && homeworkFlow.assistant && !assistantCanCreateHomework()) closeEditor();
    var current = (document.querySelector('[data-view][data-active]') || {}).dataset;
    var currentView = current && current.view;

    FEATURE_ORDER.forEach(function (id) {
      var feature = FEATURE_MAP[id];
      var stage = installStage(id);
      var navOn = featureOn(id) && stage === 'opened';
      if (feature.entries) {
        feature.entries.forEach(function (entry) { if (entry) entry.hidden = !navOn; });
        if (!navOn) {
          feature.close();
          var pendingAssistantTicket = paletteApi.getPendingTicket();
          if (id === 'assistant' && pendingAssistantTicket && pendingAssistantTicket.source === 'assistant') closeEditor();
        }
        return;
      }
      var navBtn = document.querySelector('.rail-item[data-nav="' + feature.nav + '"]');
      if (navBtn) navBtn.hidden = !navOn;

      var view = document.querySelector('[data-view="' + feature.nav + '"]');
      if (view) {
        // 番茄钟 / 文献清单未打开时保留门禁页；关闭或删除后整页收起
        var gateView = id === 'focus' || id === 'refman';
        view.hidden = gateView ? !featureOn(id) : !navOn;
      }
    });

    // 当前页被关掉 → 跳到第一个还开着的
    if (currentView && FEATURE_MAP[currentView] && !featureOn(currentView)) {
      var fallback = FEATURE_ORDER.filter(function (id) {
        return FEATURE_MAP[id].nav && featureOn(id) && installStage(id) === 'opened';
      })[0];
      if (fallback) { try { go(FEATURE_MAP[fallback].nav); } catch (error) { console.error('关闭功能后跳转失败', error); } }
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
    if (!commit('installs', function () {
      store.installs = { ...store.installs, [id]: stage };
    })) return false;
    applyFeatures();
    applyInstalls();
    renderFeatureManager();
    emitChange('installs');
    return true;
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
      if (railItem) railItem.hidden = stage !== 'opened' || !featureOn(id);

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
        if (desc) desc.textContent = '在社区获取插件后，通过功能管理启用。';
        if (action) action.textContent = '去社区获取';
      } else {
        if (title) title.textContent = name + '已下载';
        if (desc) desc.textContent = '还没有打开过。打开后在这一页继续使用。';
        if (action) action.textContent = '打开';
      }
    });
  }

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
      var iso = addDaysISO(todayAnchor(), dayIndex);
      return calendarBlocksOnDate(iso)
        .filter(function (b) { return b.kind !== 'deadline' && Number.isFinite(b.start) && Number.isFinite(b.end); })
        .map(function (b) {
          return {
            kind: 'block',
            refId: b.courseId || b.id,
            start: b.start,
            end: b.end,
            title: b.title,
            place: b.place || '',
            done: !!b.done,
            alarm: !!b.alarm,
            type: b.kind || 'life',
            objectIds: b.objectIds || (b.objectId ? [b.objectId] : []),
            source: b.courseId ? 'courses' : 'blocks'
          };
        });
    }
  });

  // 内置源 2：课表（只补充「当天有课但没在 blocks 里」的，避免重复）
  registerTodaySource({
    id: 'courses',
    label: '课表',
    provide: function (dayIndex, week) {
      var iso = addDaysISO(todayAnchor(), dayIndex);
      var existing = new Set(calendarBlocksOnDate(iso).map(function (b) { return b.courseId; }));

      return coursesForAggregation()
        .filter(function (c) {
          if (c.day !== dayIndex) return false;
          if (!courseInWeek(c, week)) return false;
          return !existing.has(c.id);
        })
        .map(function (c) {
          var pStart = PERIODS[(c.start || 1) - 1];
          var pEnd = PERIODS[Math.min((c.end || c.start || 1) - 1, PERIODS.length - 1)];
          var end = pEnd ? pEnd.end : 9 * 60;
          return {
            kind: 'course',
            refId: c.id,
            start: pStart ? pStart.start : 8 * 60,
            end: end,
            title: c.name,
            place: [c.room, c.teacher].filter(Boolean).join(' · '),
            done: courseHasEnded(iso, end),
            type: 'course',
            objectIds: [courseBelong(c)].filter(Boolean),
            source: 'courses'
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

  var tasksView = window.JWAppViews.tasks({
    get store() { return store; },
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    KIND_META: KIND_META,
    get DEMO_ISO() { return todayISO(); },
    get DEMO_DAY() { return Number(todayISO().slice(-2)); },
    get ANCHOR_ISO() { return todayAnchor(); },
    parseISO: parseISO,
    addDaysISO: addDaysISO,
    daysBetweenISO: daysBetweenISO,
    blockDate: blockDate,
    dateLabel: dateLabel,
    fmtTime: fmtTime,
    todayBlocks: todayBlocks,
    get practiceHomework() {
      return practice ? findBlock(window.JWAppGuide.homeworkId) : null;
    },
    dueBelongings: dueBelongings,
    belongingRow: belongingRow,
    itemObjectIds: itemObjectIds,
    itemColor: itemColor,
    objNameOf: objNameOf,
    featureOn: featureOn,
    applyScope: applyScope,
    renderScope: renderScope,
    get reviewMode() { return reviewMode; },
  });
  function renderTasks() {
    tasksView.renderTasks();
    renderObjectCounts('tasks-object-summary', tasksView.taskRecords(), '件');
  }
  var renderTodayTodos = tasksView.renderTodayTodos;
  var renderReview = tasksView.renderReview;
  var reviewNoteDraft = tasksView.reviewNoteDraft;

  /* 事项增删改后统一刷新所有读同一份数据的位置 */
  function refreshAfterBlockChange() {
    entriesApi.syncCaptureResult();
    renderToday();
    renderTasks();
    renderReview();
    renderCalendar();
    renderObjects();
    renderExam();
    renderObjectRail();
    syncNavBadges();
    applyScope();
  }

  /* ============================================================
     写入命令：只登记改动最确定、影响面最小的几条。
     每条都「查得到 -> 先预览 -> 确认才写 -> 失败整体回滚 -> 进撤销栈」。
     ============================================================ */

  function findBlock(id) {
    return store.blocks.filter(function (b) { return b.id === id; })[0] || null;
  }

  function blockTitle(block) {
    return block && block.title ? block.title : '';
  }

  function mutateRecord(collection, id, change, label, visibleFor) {
    var key = collection === 'blocks' ? 'blocks' : 'standalone';
    function getRecords() {
      return key === 'blocks' ? store.blocks : (store.standalone[collection] || []);
    }
    function writeRecords(records) {
      if (key === 'blocks') store.blocks = records;
      else store.standalone[collection] = records;
    }
    function findRecord() { return getRecords().find(function (record) { return record.id === id; }); }
    function patchRecord(record, fields, values) {
      var result = Object.assign({}, record);
      fields.forEach(function (field) {
        if (values[field] === undefined) delete result[field];
        else result[field] = values[field];
      });
      return result;
    }
    var current = findRecord();
    var creating = !!change.create;
    if (creating ? !!current : !current) throw Error('记录已变化，请重新操作。');
    if (change.expected !== undefined && JSON.stringify(current) !== change.expected) {
      throw Error('原记录在预览后已变化，请重新预览。');
    }
    var before = current && core.clone(current);
    var fields = creating ? [] : Object.keys(change.patch);
    var after = creating ? change.create : patchRecord(current, fields, change.patch);
    var written = core.clone(after);
    var linkedCourse = change.courseId && coursesForAggregation().find(function (course) { return course.id === change.courseId; });
    var link = linkedCourse && courseObjectLink(linkedCourse, linkedCourse);
    if (change.courseId && (!creating || !link || link.id !== after.objectId)) throw Error('课程已变化，请重新选择。');
    if (!commit(link ? [key, 'objects', 'courses'] : key, function () {
      if (link) writeCourseObjectLink(link);
      writeRecords(creating ? getRecords().concat(after) :
        getRecords().map(function (record) { return record.id === id ? after : record; }));
    })) throw Error(lastSaveError || '保存失败，本次未写入');
    if (link) refreshCourseObjects();
    pushUndo(label, function () {
      var latest = findRecord();
      var conflict = !latest || (creating ? JSON.stringify(latest) !== JSON.stringify(written) :
        fields.some(function (field) { return JSON.stringify(latest[field]) !== JSON.stringify(written[field]); }));
      if (conflict) throw Error('本次操作涉及的记录或字段已有变化');
      if (!commit(key, function () {
        writeRecords(creating ? getRecords().filter(function (record) { return record.id !== id; }) :
          getRecords().map(function (record) { return record.id === id ? patchRecord(record, fields, before) : record; }));
      })) throw Error('保存失败');
    }, visibleFor, collection, { id: id, fields: fields });
    emitChange(collection);
    return after;
  }

  /* 点事项 → 编辑器：外移到 js/app/tasks-events.js。 */
  window.JWAppTaskEvents.install({
    findBlock: findBlock,
    isExamSession: isExamSession,
    mutateRecord: mutateRecord,
    showToast: showToast,
    toggleBlockDone: toggleBlockDone,
    openEditor: openEditor,
  });

  /* ============================================================
     35. 课表设置（5 个子页，按用户截图）
     ============================================================ */

  var courseSettingsView = window.JWAppViews.courseSettings({
    $: $,
    esc: esc,
    get store() { return store; },
    PERIODS: PERIODS,
    WEEKDAYS: WEEKDAYS,
    fmtTime: fmtTime,
    readTime: readTime,
    persist: persist,
    commit: commit,
    showToast: showToast,
    get lastSaveError() { return lastSaveError; },
    refreshCourseConsumers: refreshCourseConsumers,
    syncCoursePeriods: syncCoursePeriods,
    renderCourses: function () { coursesView.renderCourses(); },
    renderToday: renderToday,
    courseTermWeeks: courseTermWeeks,
    courseWeeks: courseWeeks,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
  });
  var openCourseSettings = courseSettingsView.open;

  var inboxView = window.JWAppViews.inbox({
    $: $,
    practice: practice,
    esc: esc,
    get store() { return store; },
    OBJECTS: OBJECTS,
    SOURCE_META: SOURCE_META,
    get DEMO_ISO() { return todayISO(); },
    readTime: readTime,
    fmtTime: fmtTime,
    dateLabel: dateLabel,
    weekdayOfISO: weekdayOfISO,
    isValidISODate: isValidISODate,
    objNameOf: objNameOf,
    objSelectOptions: objSelectOptions,
    objCheckboxes: objCheckboxes,
    homeworkCourseChoices: homeworkCourseChoices,
    objectPicker: objectPicker,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    openEditor: openEditor,
    closePanelsExcept: closePanelsExcept,
    get drawer() { return drawer; },
    mutateRecord: mutateRecord,
    persist: persist,
    get lastSaveError() { return lastSaveError; },
    showToast: showToast,
    applyScope: applyScope,
    syncNavBadges: syncNavBadges,
    assistantCanCreateHomework: assistantCanCreateHomework,
    advanceReminderFields: advanceReminderFields,
    advanceReminderLabel: advanceReminderLabel,
    syncAdvanceReminder: syncAdvanceReminder,
    readAdvanceReminder: readAdvanceReminder,
    get homeworkFlow() { return homeworkFlow; },
    setHomeworkFlow: function (value) { homeworkFlow = value; },
    restoreAssistantView: function () { if (assistantApi) assistantApi.restoreOrigin(); },
  });
  var renderInbox = inboxView.renderInbox;
  var openRawDrawer = inboxView.openRawDrawer;
  var pendingInboxCount = inboxView.pendingInboxCount;
  var noticeById = inboxView.noticeById;
  var noticeQuote = inboxView.noticeQuote;
  var homeworkForNotice = inboxView.homeworkForNotice;
  var noticeItemLabel = inboxView.noticeItemLabel;
  var openHomeworkForm = inboxView.openHomeworkForm;
  var openHomeworkDetail = inboxView.openHomeworkDetail;

  /* 作业流程状态与日期校验仍由 app.js 持有，供功能开关和命令复用。 */
  var homeworkFlow = null;
  function isValidISODate(value) {
    var date = /^\d{4}-\d{2}-\d{2}$/.test(value || '') && parseISO(value);
    return date && isoOf(date) === value;
  }

  /* ============================================================
     20. 对象栏：从 store 渲染
     ============================================================ */


  // 插件挂载：插件只拿到公开 API，不直接读写工作区内部变量
  var JW_API = {
    toast: showToast,
    esc: esc,
    objNameOf: objNameOf,
    applyScope: applyScope,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    objectPicker: objectPicker,
    getStore: function () { return store; },
    persist: persist,
    commit: commit,
    hasObject: function (id) { return Object.hasOwn(OBJECTS, id); }
  };
  window.JW = JW_API;
  var mountedPlugins = {};
  (window.JWPlugins ? Object.keys(window.JWPlugins) : []).forEach(function (name) {
    try { mountedPlugins[name] = window.JWPlugins[name].mount(JW_API); } catch (err) { /* 单个插件失败不影响工作台 */ }
  });

  // 导入表单与附件操作外移到 js/app/forms.js。
  var formsApi = window.JWAppForms.install({
    $: $,
    esc: esc,
    hasObject: JW_API.hasObject,
    objectPicker: objectPicker,
    get store() { return store; },
    get activeObj() { return activeObj; },
    get lastSaveError() { return lastSaveError; },
    get DEMO_ISO() { return todayISO(); },
    costToday: costToday,
    linkExistingCourses: linkExistingCourses,
    refreshCourseObjects: refreshCourseObjects,
    refreshCourseConsumers: refreshCourseConsumers,
    periodCount: PERIODS.length,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    showToast: showToast,
    persist: persist,
    commit: commit,
    renderCourses: renderCourses,
    renderCosts: renderCosts,
    renderObjects: renderObjects,
    renderExpenseAnalysis: renderExpenseAnalysis,
    renderFiles: renderFiles,
    fileFormatOf: fileFormatOf,
    fileSizeText: fileSizeText,
    objCheckboxes: objCheckboxes,
    readObjChecks: readObjChecks,
    applyObjChecks: applyObjChecks,
    filesView: filesView,
    openFileDetail: openFileDetail,
  });

  function renderWorkspace() {
    $('#workspace-example').hidden = personalWorkspace;
    $('[data-experience-start]').hidden = practice;
    $('#example-exit').hidden = !practice;
    $('#example-start').hidden = !practice || walkthrough;
    $('#workspace-examples-row').hidden = !personalWorkspace;
    var importButton = $('[data-import-examples]');
    importButton.disabled = Boolean(store.examplesImported);
    importButton.textContent = store.examplesImported ? '已导入' : '导入示例';
    $('#crumb [data-nav="today"]').textContent = personalWorkspace ? '工作台' : '示例工作区';
    const weekStart = todayAnchor();
    const week = courseWeekOf(todayISO());
    $('.workspace .ws-text b').textContent = personalWorkspace ? store.courseConfig.name || '我的学期' : '2026 秋季';
    $('.workspace .ws-text small').textContent = (week > 0 ? '第 ' + week + ' 周 · ' : '') +
      dateLabel(weekStart) + '–' + dateLabel(addDaysISO(weekStart, 6));
    syncTrigger();
    renderSheet();
    renderToday();
    renderInbox();
    renderCourses();
    renderCalendar();
    renderExam();
    renderObjects();
    renderNotes();
    renderCosts();
    renderExpenseAnalysis();
    renderTasks();
    renderReview();
    renderTemplates();
    demoMembership.render();
    renderServiceSettings();
    communityView.render();
    renderLocalProfile();
    renderMembers();
    renderFiles();
    renderBelongings();
    mountedPlugins.refman?.render();
    renderObjectRail();
    syncNavBadges();
    applyFeatures();
    renderFeatureManager();
    applyInstalls();
    applyScope();
    renderScope();
  }

  // 命令面板、命令宿主与写入预览外移到 js/app/palette.js。
  var paletteApi = window.JWAppPalette.install({
    $: $,
    esc: esc,
    featureOn: featureOn,
    installStage: installStage,
    FEATURE_MAP: FEATURE_MAP,
    closePanelsExcept: closePanelsExcept,
    showToast: showToast,
    openFormDrawer: openFormDrawer,
    closeEditor: closeEditor,
    openNoteEditor: openNoteEditor,
    openCostEditor: openCostEditor,
    openNewItem: openNewItem,
    openNewInbox: function () { settingsEvents.openNewInbox(); },
    openMemberEditor: membersView.openMemberEditor,
    openBelongingForm: belongingsView.openBelongingForm,
    openNewCourse: openNewCourse,
    openNewObject: objectFormApi.openNewObject,
    openExamForm: examView.openExamForm,
    openReferenceForm: function () { mountedPlugins.refman.openNew(); },
    openFileIndex: formsApi.openFileIndex,
    courseWeeks: courseFormApi.commandWeeks,
    VIEW_TITLES: VIEW_TITLES,
    openEditor: openEditor,
    openRawDrawer: openRawDrawer,
    openObjectDetail: openObjectDetail,
    OBJECTS: OBJECTS,
    get activeObj() { return activeObj; },
    setObject: setObject,
    get store() { return store; },
    blockDate: blockDate,
    itemObjectIds: itemObjectIds,
    fileFormatOf: fileFormatOf,
    openFileDetail: openFileDetail,
    memberMethods: membersView.memberMethods,
    openMemberDetail: membersView.openMemberDetail,
    belongingRecords: belongingRecords,
    belongingStatus: belongingStatus,
    openBelongingDetail: belongingsView.openBelongingDetail,
    openCourseEditorV2: openCourseEditorV2,
    examRecords: examRecords,
    openExam: examView.openExam,
    templateRecords: templateRecords,
    openTemplateEditor: openTemplateEditor,
    go: go,
    setTheme: setTheme,
    SOURCE_META: SOURCE_META,
    requireWorkspaceAccount: requireWorkspaceAccount,
    restoreAssistantView: function () { if (assistantApi) assistantApi.restoreOrigin(); },
  });
  var hostCommands = paletteApi.hostCommands;
  var openPalette = paletteApi.openPalette;
  var closePalette = paletteApi.closePalette;
  var runSlash = paletteApi.runSlash;
  var focusCapture = paletteApi.focusCapture;
  var openCommandPreview = paletteApi.openCommandPreview;
  var discardCommandPreview = paletteApi.discardCommandPreview;
  var invalidateOwner = paletteApi.invalidateOwner;
  var buildCommands = paletteApi.buildCommands;

  // 功能全貌与功能管理共用卡片目录和状态。
  var featureManagerApi = window.JWAppFeatureManager.install({
    $: $,
    featureOn: featureOn,
    installStage: installStage,
    setFeature: setFeature,
    savePluginState: savePluginState,
    describePlugin: describePlugin,
    hasCommunityPlugin: communityView.hasPlugin,
    openCommunityPlugin: communityView.openPlugin,
    commit: commit,
    invalidateOwner: invalidateOwner,
    FEATURE_MAP: FEATURE_MAP,
    FEATURE_ORDER: FEATURE_ORDER,
    defaultFeatures: defaultFeatures,
    applyFeatures: applyFeatures,
    applyInstalls: applyInstalls,
    refreshViews: renderFeatureManager,
    refreshCourseConsumers: refreshCourseConsumers,
    pushUndo: pushUndo,
    showToast: showToast,
    get store() { return store; },
  });
  function renderFeatureManager() {
    featureManagerApi.renderFeatureManager();
    communityView.render();
  }

  function saveAssistantTextDraft(source, rows, origin) {
    if (!featureOn('inbox') || !featureOn('tasks')) throw Error('请在功能管理中打开收件箱和事项。原文和草稿仍保留。');
    if (typeof source !== 'string' || !source.trim() || source.length > 400 || !Array.isArray(rows) ||
        !rows.length || rows.length > 6) throw Error('请先核对原文和草稿。');
    var sourceId = 'ib-' + crypto.randomUUID();
    var records = rows.map(function (row, index) {
      var title = row.title.trim();
      if (!title || title.length > 80) throw Error('请检查第 ' + (index + 1) + ' 条的名称。');
      if (row.objectId && !Object.hasOwn(store.objects, row.objectId)) throw Error('归属对象已变化，请重新选择。');
      return {
        ...buildBlock({ title: title, itemTiming: row, place: row.place, remark: row.remark, objectId: row.objectId }, sourceId + '-' + index),
        noticeKind: row.deadlineDate ? 'reminder' : 'schedule',
        sourceNoticeId: sourceId, createdBy: 'assistant-text',
      };
    });
    var notice = { id: sourceId, text: source, source: 'note', type: 'task',
      meta: origin === 'quick' ? '助手录入 · 原文' : origin === 'remote' ? '云端模型整理 · 原文' : '本机模型整理 · 原文' };
    if (!commit(['inbox', 'blocks'], function () {
      store.inbox = [notice].concat(store.inbox);
      store.blocks = store.blocks.concat(records);
    })) throw Error(lastSaveError || '保存失败，原文和草稿仍保留。');

    var ids = new Set(records.map(function (record) { return record.id; }));
    var snapshot = JSON.stringify(records);
    pushUndo('助手整理的 ' + records.length + ' 条事项', function () {
      var current = store.blocks.filter(function (record) { return ids.has(record.id); });
      if (JSON.stringify(current) !== snapshot) throw Error('草稿保存后已修改，无法整批撤销。');
      if (!commit(['inbox', 'blocks'], function () {
        store.blocks = store.blocks.filter(function (record) { return !ids.has(record.id); });
        if (!store.blocks.some(function (record) { return record.sourceNoticeId === sourceId; })) {
          store.inbox = store.inbox.filter(function (entry) { return entry.id !== sourceId; });
        }
      })) throw Error(lastSaveError || '撤销失败。');
    }, 8000, 'blocks');
    emitChange('blocks');
    return records;
  }

  var serviceSettings = window.JWAppServiceSettings.create({
    $: $,
    session: function () { return profileView.session(); },
    get store() { return store; },
    isMember: function () { return internal.enabled && demoMembership.isActive(); },
    watchaReady: function () { return !!watchaView?.ready(); },
    watchaUnavailable: function () { return !!watchaView?.modelUnavailable(); },
    watchaDraft: function (text, mode, signal) { return watchaView.draft(text, mode, signal); },
    commit: commit,
    practice: practice,
    backupText: function () { return JSON.stringify(backupPayload(), null, 2); },
    exportJSON: exportJSON,
    showToast: showToast,
    onChanged: function (setting) {
      if (setting === 'model' && assistantApi.useSavedModel) assistantApi.useSavedModel();
      else assistantApi.refreshConfiguration();
    },
  });

  function renderServiceSettings() {
    serviceSettings?.render();
    assistantApi?.refreshConfiguration();
  }

  var cloudWorkspace = window.JWCloudWorkspace.install({
    $: $,
    available: function () { return liveService && !practice; },
    owner: function () { return workspaceOwner; },
    session: function () { return profileView.session(); },
    canApply: function () {
      return canWriteWorkspace && !savedSnapshotInvalid && !drawer.classList.contains('is-open') && !dock.classList.contains('is-open');
    },
    snapshot: function () { return JSON.parse(JSON.stringify(window.JWWorkspaceSync.project(store))); },
    empty: function (data) {
      var baseline = window.JWWorkspaceSync.project(emptyState());
      baseline.features = defaultFeatures();
      return window.JWWorkspaceSync.equal(data, baseline) ||
        window.JWWorkspaceSync.equal(data, { ...baseline, installs: {} });
    },
    apply: function (data) {
      var next = { ...store };
      window.JWWorkspaceSync.fields.forEach(function (key) { delete next[key]; });
      return importBackup(JSON.stringify({ version: 1, data: { ...next, ...data } })).ok;
    },
  });
  cloudWorkspace.changeAccount();

  var watchaView = window.JWAppWatcha.create({
    $: $,
    session: function () { return practice ? '' : profileView.session(); },
    accountId: function () { return workspaceOwner; },
    onWelcomeChanged: function () {
      renderGiftEntry();
      demoMembership.render();
      renderLocalProfile();
      renderTemplates();
      communityView.render();
    },
    onPlanChanged: function () {
      demoMembership.syncMonthlyPoints();
      demoMembership.render();
    },
    onModelChanged: function () {
      serviceSettings.refreshModelAvailability();
      assistantApi?.refreshConfiguration();
    },
  });

  // 助手停靠的解析、选择与入口绑定外移到 js/app/assistant.js。
  var assistantApi = (practice ? window.JWAppAssistant : window.JWAppCommandAssistant).install({
    $: $,
    esc: esc,
    practice: practice,
    model: serviceSettings.model,
    assistantDate: todayISO,
    ensureAssistantModel: function (useBuiltin) {
      var model = serviceSettings.model(useBuiltin);
      if (!model.ready || !model.remote) watchaView.ensureAccess();
    },
    checkingAssistantModel: watchaView.checking,
    freeCalls: function () { return watchaView.welcome()?.calls; },
    memberCalls: function () { return watchaView.activePlan()?.remaining; },
    personalWorkspace: function () { return personalWorkspace; },
    exampleNotice: window.JWAppGuide.aiExample,
    requestModel: serviceSettings.requestModel,
    featureOn: featureOn,
    installStage: installStage,
    closePanelsExcept: closePanelsExcept,
    isValidISODate: isValidISODate,
    pad2: pad2,
    addDaysISO: addDaysISO,
    get DEMO_ISO() { return todayISO(); },
    weekdayOfISO: weekdayOfISO,
    fmtTime: fmtTime,
    readTime: readTime,
    OBJECTS: OBJECTS,
    noticeById: noticeById,
    homeworkForNotice: homeworkForNotice,
    openHomeworkForm: openHomeworkForm,
    openCommandPreview: openCommandPreview,
    objSelectOptions: objSelectOptions,
    saveTextDraft: saveAssistantTextDraft,
    requireWorkspaceAccount: requireWorkspaceAccount,
    hostCommands: hostCommands,
    selectedAssistantRecord: function (view) {
      var noticeId = $('#drawer.is-open [data-assistant-source]')?.dataset.assistantSource;
      if (noticeId) {
        var notice = noticeById(noticeId);
        if (notice) return { group: 'inbox', id: noticeId, text: String(notice.text || '').slice(0, 800) };
      }
      var entry = $('#drawer.is-open [data-command-record]');
      if (!entry) return null;
      var group = { tasks: 'items', today: 'items', calendar: 'items', notes: 'notes',
        costs: 'costs', members: 'contacts', belongings: 'belongings' }[view];
      var id = entry.dataset.commandRecord;
      return group && id ? { group: group, id: id, title: $('#drawer [name="title"]')?.value || $('#drawer-title').textContent } : null;
    },
    get go() { return go; },
  });
  var toggleDock = function (open) {
    assistantApi.toggleDock(open);
  };
  var assistantAvailable = assistantApi.assistantAvailable;
  var assistantCanCreateHomework = assistantApi.assistantCanCreateHomework;
  var clearAssistantDraft = assistantApi.clearAssistantDraft;
  document.addEventListener('click', function (event) {
    if (!event.target.closest('[data-open-assistant]')) return;
    if (!assistantAvailable()) {
      showToast('请先在功能管理中开启助手。');
      return;
    }
    toggleDock(event.target.closest('#btn-assistant') ? undefined : true);
  });

  // 全局快捷键外移到 js/app/shortcuts.js。
  window.JWAppShortcuts.install({
    $: $,
    closePalette: closePalette,
    closeDrawer: closeDrawer,
    toggleDock: toggleDock,
    openPalette: openPalette,
    featureOn: featureOn,
    showToast: showToast,
    focusCapture: focusCapture,
  });

  renderWorkspace();

  // 首次引导的渲染、跳过与自动出现由 js/app/guide.js 负责。
  var guideApi = window.JWAppGuide.install({
    $: $, $$: $$, practice: practice, showToast: showToast,
    signedIn: function () { return Boolean(workspaceOwner); },
    canSignIn: profileView.canSignIn,
    requireAccount: requireWorkspaceAccount,
    openTrial: openRealTrial,
    readState: function () { return store; },
    go: function (view) { go(view); },
    findBlock: findBlock,
    onChange: onChange,
    dateLabel: dateLabel,
    fmtTime: fmtTime,
    setObject: setObject,
    openHomeworkForm: openHomeworkForm,
    undoHomeworkDue: function (id) {
      var last = undoStack[undoStack.length - 1];
      if (last?.collection === 'blocks' && last.target?.id === id && last.target.fields.includes('date')) doUndo();
      else showToast('最近一次操作已变化，请先撤销之后的操作');
    },
    closePanels: closePanelsExcept,
  });
  var showGuide = guideApi.showGuide;
  $('#example-open-notice').addEventListener('click', function () {
    go('inbox');
    $('[data-inbox-item="homework-demo-original"]')?.click();
  });

  // 设置、备份、收件与账户/复盘入口外移到 js/app/settings-events.js。
  var settingsEvents = window.JWAppSettingsEvents.install({
    $: $,
    esc: esc,
    OBJECTS: OBJECTS,
    get store() { return store; },
    get drawer() { return drawer; },
    get reviewMode() { return reviewMode; },
    showGuide: showGuide,
    exportJSON: exportJSON,
    validateBackup: validateBackup,
    importBackup: importBackup,
    importExamples: importExamples,
    workspaceSession: profileView.session,
    openFormDrawer: openFormDrawer,
    resetWorkspace: resetWorkspace,
    personalWorkspace: function () { return personalWorkspace; },
    showToast: showToast,
    closePanelsExcept: closePanelsExcept,
    persist: persist,
    commit: commit,
    get lastSaveError() { return lastSaveError; },
    renderInbox: renderInbox,
    syncNavBadges: syncNavBadges,
    closeEditor: closeEditor,
    objectPicker: objectPicker,
    findBlock: findBlock,
    featureOn: featureOn,
    mutateRecord: mutateRecord,
    applyReviewView: applyReviewView,
    openReviewFollowup: openReviewFollowup,
    openNoteEditor: openNoteEditor,
    openTemplateEditor: openTemplateEditor,
    templateRecords: templateRecords,
    openLocalAccount: openLocalAccount,
    commit: commit,
    go: go,
    reviewNoteDraft: reviewNoteDraft,
    get DEMO_ISO() { return todayISO(); },
  });

  // 视图壳的独立交互外移到 js/app/shell-events.js。
  window.JWAppShellEvents.install({
    $: $,
    $$: $$,
    closePanelsExcept: closePanelsExcept,
    setTheme: setTheme,
    showToast: showToast,
    openPalette: openPalette,
    toggleDock: toggleDock,
    closeDrawer: closeDrawer,
  });

  // 写入命令的注册与预览逻辑外移到 js/app/commands.js。
  window.JWAppCommands.install({
    hostCommands: hostCommands,
    OBJECTS: OBJECTS,
    get DEMO_ISO() { return todayISO(); },
    SOURCE_META: SOURCE_META,
    templates: templatesView,
    courses: courseFormApi,
    objects: objectFormApi,
    exams: examView,
    references: mountedPlugins.refman,
    files: formsApi,
    fileFormatOf: fileFormatOf,
    calendarItems: calendarView.calDayItems,
    reviewData: tasksView.reviewData,
    todayBlocks: todayBlocks,
    focusStatus: window.JWPlugins.focus.status,
    localProfile: localProfile,
    modelConfig: serviceSettings.model,
    syncConfig: serviceSettings.syncStatus,
    community: communityView,
    membershipEntries: demoMembership.getEntries,
    go: go,
    describePlugin: describePlugin,
    listPlugins: function () { return FEATURE_ORDER.map(describePlugin).filter(plugin => !plugin.locked && plugin.stage !== 'not-downloaded'); },
    savePluginState: savePluginState,
    addBlock: addBlock,
    findExam: findExam,
    itemTimingPatch: itemTimingPatch,
    prepareInbox: settingsEvents.prepareInbox,
    saveInbox: settingsEvents.saveInbox,
    get store() { return store; },
    get activeObj() { return activeObj; },
    setObject: setObject,
    findBlock: findBlock,
    blockTitle: blockTitle,
    mutateRecord: mutateRecord,
    blockDate: blockDate,
    weekdayOfISO: weekdayOfISO,
    fmtTime: fmtTime,
    readTime: readTime,
    objNameOf: objNameOf,
    itemObjectIds: itemObjectIds,
    homeworkForNotice: homeworkForNotice,
    noticeItemLabel: noticeItemLabel,
    belongingRecords: belongingRecords,
    belongingStatus: belongingStatus,
    findBelonging: findBelonging,
    prepareBelonging: prepareBelonging,
    saveBelonging: saveBelonging,
    completeBelonging: completeBelonging,
    prepareNoteFields: prepareNoteFields,
    createNote: createNote,
    findNote: findNote,
    updateNote: updateNote,
    prepareCostFields: prepareCostFields,
    createCost: createCost,
    findCost: findCost,
    updateCost: updateCost,
    costAmountLabel: costAmountLabel,
    findMember: findMember,
    prepareMemberFields: prepareMemberFields,
    createMember: createMember,
    updateMember: updateMember,
  });

  // 命令表由 js/app/palette.js 在打开面板时构建。
  var setDeveloperAccess = window.JWAppCommandDev.install({
    hostCommands: hostCommands, buildCommands: buildCommands, readAdvanceReminder: entriesApi.readAdvanceReminder,
    onAccessChanged: function (enabled, unlimited) {
      var accessChanged = internal.enabled !== enabled;
      internal.enabled = enabled;
      internal.unlimited = internal.liveAdmin || unlimited;
      if (accessChanged) {
        closeEditor();
        renderLocalProfile();
      }
      demoMembership.render();
      communityView.render();
      renderServiceSettings();
    },
  });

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
      return { id: c.id, name: c.name, group: c.group, kind: c.kind, available: !!c.available, disabled: !!c.disabled };
    }); },
    // 命令宿主：只给目录与执行入口，不交出 store。助手和插件都走这里。
    commands: {
      list: function () { return hostCommands.list(); },
      describe: function (id) { return hostCommands.describe(id); },
      query: function (id, args) { return hostCommands.query(id, args); },
      prepare: function (id, args) { return hostCommands.prepare(id, args); },
      confirm: function (ticket) { return hostCommands.confirm(ticket); },
      discard: function (ticket) { hostCommands.discard(ticket); }
    }
  };

  function renderGiftEntry() {
    var show = watchaView.claimable();
    $('#welcome-gift').hidden = !show;
    $('#welcome-claim-panel').hidden = !show;
  }

  async function openRealTrial(example) {
    if (practice) {
      location.assign('?');
      return;
    }
    var session = profileView.session();
    await watchaView.ensureWelcome();
    if (!session || session !== profileView.session()) return;
    if (watchaView.claimable()) {
      go('settings-membership');
      $('#welcome-claim').focus();
      return;
    }
    if (!assistantAvailable() || !featureOn('tasks')) {
      go('plugins');
      showToast('开启「助手」和「事项」后，再从新手教程继续。');
      return;
    }
    assistantApi.openTrial(example);
  }

  $('#workspace-reload').addEventListener('click', function () { location.reload(); });
  window.addEventListener('pagehide', function () { releaseWorkspaceEdit(); });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted && workspaceOwner && !practice) showWorkspaceSaveBlock('请重新加载工作区后继续编辑。');
  });

  $('#welcome-claim').addEventListener('click', async function (event) {
    var button = event.currentTarget;
    if (button.disabled || !watchaView.claimable()) return;
    button.disabled = true;
    try {
      if (await watchaView.claimWelcome()) $('#welcome-dialog').showModal();
    } catch (error) {
      showToast(error.message || '赠礼领取失败，请重试。');
    } finally {
      button.disabled = false;
    }
  });
  $('[data-welcome-assistant]').addEventListener('click', function () {
    $('#welcome-dialog').close();
    openRealTrial(window.JWAppGuide.aiExample);
  });
  document.body.removeAttribute('data-example-loading');
  if (walkthrough) guideApi.autoStart();
  if (!practice) {
    var tutorialUrl = new URL(location.href);
    var openAiTutorial = tutorialUrl.searchParams.get('tutorial') === 'ai';
    if (openAiTutorial) {
      tutorialUrl.searchParams.delete('tutorial');
      history.replaceState(history.state, '', tutorialUrl);
    }
    profileView.restoreSession().then(function () {
      if (openAiTutorial) guideApi.showAiGuide();
    });
  }


})();
