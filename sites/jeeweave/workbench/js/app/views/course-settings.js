/**
 * 课表设置抽屉（从 app.js 迁出）。
 *
 * 五个子页与操作按钮留在模块内；打开入口经 app.js 的同名导出和课表视图调用。
 */
(function () {
  'use strict';

  function create(api) {
    var csTab = 'manage';   // manage | io | batch | periods | display

    var CS_TABS = [
      { id: 'manage',  label: '课表管理' },
      { id: 'io',      label: '导入' },
      { id: 'batch',   label: '批量编辑' },
      { id: 'periods', label: '作息时间' },
      { id: 'display', label: '课表显示' }
    ];

    function open(tab) {
      csTab = tab || 'manage';
      renderCourseSettings();
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
    }

    function renderCourseSettings() {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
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
      var all = api.store.courseTables || [{ id: 'default', name: (api.store.courseConfig && api.store.courseConfig.name) || '2026 秋季学期' }];
      var activeId = api.store.activeCourseTableId || 'default';
      var cfg = api.store.courseConfig || {};

      var opts = all.map(function (t) {
        return '<option value="' + api.esc(t.id) + '"' + (activeId === t.id ? ' selected' : '') + '>' + api.esc(t.name) + '</option>';
      }).join('');

      return '<div class="edit-form">' +
        '<div class="edit-field"><label for="cs-current">当前课表</label>' +
          '<div class="row-flex" >' +
            '<select class="flex-1" id="cs-current" >' + opts + '</select>' +
            '<button class="btn btn-ghost btn-sm" type="button" data-cs-new-table>＋ 新建课表</button>' +
          '</div>' +
        '</div>' +
        '<div class="edit-field"><label for="cs-name">课表名称</label>' +
          '<input id="cs-name" type="text" maxlength="30" value="' + api.esc(cfg.name || '2026 秋季学期') + '"></div>' +
        '<div class="edit-row2">' +
          '<div class="edit-field"><label for="cs-start">开学日（第 1 周周一）</label>' +
            '<input id="cs-start" type="date" value="' + api.esc(cfg.start || '2026-11-09') + '"></div>' +
          '<div class="edit-field"><label for="cs-weeks">总周数</label>' +
            '<input id="cs-weeks" type="number" min="1" max="30" value="' + (cfg.weeks || 16) + '"></div>' +
        '</div>' +
        '<div class="row-flex mt-4" >' +
          '<button class="btn btn-primary btn-sm" type="button" data-cs-save>保存课表信息</button>' +
          '<span class="spacer flex-1" ></span>' +
          '<button class="btn btn-ghost btn-sm text-danger" type="button" data-cs-delete-table >删除课表</button>' +
        '</div>' +
        '<p class="edit-hint">删除课表会同时删掉其中的 ' + api.store.courses.length + ' 门课程，不可撤销。</p>' +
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
      if (!api.store.courses.length) {
        return '<div class="edit-form"><p class="edit-hint">还没有课程。</p></div>';
      }
      var rows = api.store.courses.map(function (c) {
        return '<label class="cs-batch-row">' +
          '<input type="checkbox" data-batch-course="' + api.esc(c.id) + '">' +
          '<span class="cs-batch-name">' + api.esc(c.name) + '</span>' +
          '<span class="cs-batch-meta">' + api.WEEKDAYS[c.day] + ' · 第 ' + c.start + '-' + c.end + ' 节</span>' +
        '</label>';
      }).join('');

      return '<div class="edit-form">' +
        '<div class="edit-field"><label>选择课程（可多选）</label>' +
          '<div class="cs-batch-list" id="cs-batch-list">' + rows + '</div>' +
        '</div>' +
        '<div class="edit-row2">' +
          batchWeekField('from', '开始周') +
          batchWeekField('to', '结束周') +
        '</div>' +
        '<p class="edit-hint">留空的一端保持原值，原范围内未选中的周次保持不变。</p>' +
        '<div><button class="btn btn-primary btn-sm" type="button" data-cs-batch-apply>应用</button></div>' +
      '</div>';
    }

    function batchWeekField(key, label) {
      return '<div class="edit-field"><label for="cs-batch-' + key + '">' + label + '</label>' +
        '<input id="cs-batch-' + key + '" type="number" min="1" max="' + api.courseTermWeeks() +
        '" placeholder="留空不改"></div>';
    }

    /* ---------- 子页 4：作息时间 ---------- */
    function csPanePeriods() {
      var rows = api.PERIODS.map(function (p) {
        return '<div class="cs-period-row">' +
          '<span class="cs-period-n">第 ' + p.n + ' 节</span>' +
          '<input type="time" aria-label="第 ' + p.n + ' 节开始时间" value="' + api.fmtTime(p.start) + '" data-pstart="' + p.n + '">' +
          '<input type="time" aria-label="第 ' + p.n + ' 节结束时间" value="' + api.fmtTime(p.end) + '" data-pend="' + p.n + '">' +
        '</div>';
      }).join('');

      return '<div class="edit-form">' +
        '<p class="edit-hint">每节课的起止时间。修改后课表与今天的时间线同步更新。</p>' +
        '<div class="cs-period-head"><span>节次</span><span>开始</span><span>结束</span></div>' +
        '<div class="cs-period-list">' + rows + '</div>' +
        '<button class="btn btn-primary btn-sm mt-8" type="button" data-cs-save-periods >保存作息</button>' +
      '</div>';
    }

    /* ---------- 子页 5：课表显示 ---------- */
    function csPaneDisplay() {
      var d = (api.store.courseConfig && api.store.courseConfig.display) || {};
      function sw(key, label, desc) {
        var on = d[key] !== false;
        return '<div class="cs-switch-row">' +
          '<div><b>' + label + '</b><small>' + desc + '</small></div>' +
          '<button type="button" class="switch" role="switch" aria-label="' + label + '" aria-checked="' + (on ? 'true' : 'false') + '" data-cs-display="' + key + '"></button>' +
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
        var cfg = api.store.courseConfig || {};
        cfg.name = (api.$('#cs-name') && api.$('#cs-name').value || '').trim() || '课表';
        cfg.start = api.$('#cs-start') ? api.$('#cs-start').value : '2026-11-09';
        cfg.weeks = parseInt(api.$('#cs-weeks').value, 10) || 16;
        api.store.courseConfig = cfg;
        api.persist(true);
        api.renderCourses();
        api.showToast('课表信息已保存');
        return;
      }

      if (e.target.closest('[data-cs-new-table]')) {
        api.store.courseTables = api.store.courseTables || [];
        var n = api.store.courseTables.length + 1;
        api.store.courseTables.push({ id: 'ct-' + Date.now().toString(36), name: '课表 ' + n });
        api.persist(true);
        renderCourseSettings();
        api.showToast('已新建课表 ' + n);
        return;
      }

      if (e.target.closest('[data-cs-delete-table]')) {
        if (api.store.courses.length) {
          api.showToast('请先删除或转移课表里的 ' + api.store.courses.length + ' 门课程');
          return;
        }
        api.showToast('课表为空，不会删除');
        return;
      }

      if (e.target.closest('[data-cs-batch-apply]')) {
        var checked = Array.prototype.slice.call(document.querySelectorAll('[data-batch-course]:checked'))
          .map(function (c) { return c.dataset.batchCourse; });
        if (!checked.length) { api.showToast('先勾选课程'); return; }
        var fromInput = api.$('#cs-batch-from');
        var toInput = api.$('#cs-batch-to');
        if (!fromInput.reportValidity() || !toInput.reportValidity()) return;
        var from = fromInput.valueAsNumber;
        var to = toInput.valueAsNumber;
        if (isNaN(from) && isNaN(to)) { api.showToast('请填写开始周或结束周'); return; }
        var updates = [];
        for (var course of api.store.courses) {
          if (!checked.includes(course.id)) continue;
          var weeks = api.courseWeeks(course);
          var first = Math.min(...weeks);
          var last = Math.max(...weeks);
          var start = isNaN(from) ? first : from;
          var end = isNaN(to) ? last : to;
          var nextWeeks = [];
          for (var week = start; week <= end; week++) {
            if (week < first || week > last || weeks.includes(week)) nextWeeks.push(week);
          }
          if (!nextWeeks.length) { api.showToast('「' + course.name + '」在所填范围内没有有效周次'); return; }
          updates.push({ course: course, weeks: nextWeeks });
        }
        if (!api.commit('courses', function () {
          updates.forEach(function (update) {
            update.course.weeks = update.weeks;
            update.course.weekFrom = update.weeks[0];
            update.course.weekTo = update.weeks.at(-1);
          });
        })) return;
        api.renderCourses();
        api.refreshCourseConsumers();
        api.showToast('已更新 ' + updates.length + ' 条课程安排');
        return;
      }

      if (e.target.closest('[data-cs-save-periods]')) {
        var periods = api.PERIODS.map(function (p) {
          return { n: p.n,
            start: api.readTime(api.$('[data-pstart="' + p.n + '"]').value, -1),
            end: api.readTime(api.$('[data-pend="' + p.n + '"]').value, -1) };
        });
        var invalid = periods.findIndex(function (p, i) {
          return p.start < 0 || p.start >= p.end || (i > 0 && p.start < periods[i - 1].end);
        });
        if (invalid !== -1) {
          var period = periods[invalid];
          api.showToast('第 ' + period.n + ' 节' + (period.start < 0 || period.start >= period.end
            ? '的开始时间必须早于结束时间' : '的开始时间不能早于上一节的结束时间'));
          api.$('[data-pstart="' + period.n + '"]').focus();
          return;
        }
        if (!api.commit('courseConfig', function () {
          api.store.courseConfig.periods = periods;
        })) return;
        api.syncCoursePeriods();
        api.renderCourses();
        api.refreshCourseConsumers();
        api.showToast('作息已保存');
        return;
      }

      var disp = e.target.closest('[data-cs-display]');
      if (disp) {
        var key = disp.dataset.csDisplay;
        var cfg2 = api.store.courseConfig || {};
        var next = cfg2.display?.[key] === false;
        if (!api.commit('courseConfig', function () {
          api.store.courseConfig = Object.assign(cfg2, {
            display: Object.assign({}, cfg2.display, { [key]: next })
          });
        })) return;
        disp.setAttribute('aria-checked', String(next));
        api.renderCourses();
        return;
      }
    });

    return {
      open: open,
      render: renderCourseSettings,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.courseSettings = create;
})();
