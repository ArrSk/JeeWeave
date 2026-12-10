/**
 * 日历视图（从 app.js 迁出）。
 *
 * 月/周/日切换、选中日期和翻页状态留在模块内；
 * 数据聚合、对象颜色和打开记录仍经 api 取 app.js 的公共能力。
 */
(function () {
  'use strict';

  function create(api) {
    var CAL_MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
    var CAL_DOW = ['一','二','三','四','五','六','日'];

    var calSelectedISO = api.DEMO_ISO;   // 日历当前选中的日期（月/周/日视图共用）

    // 演示日 2026-11-12
    var DEMO_YEAR = 2026, DEMO_MONTH = 10; // 0-based，10 = 11月

    var calViewMode = 'month';   // month | week | day

    function renderCalendar() {
      var host = api.$('#cal-grid');
      if (!host) return;

      // 日视图本身已经展示当天安排，侧栏只在月视图保留：
      // 「当日日程」和「本月节点」在周 / 日视图下重复且占掉宽度
      var monthOnly = calViewMode === 'month';
      var aside = document.getElementById('cal-aside');
      var layout = document.getElementById('cal-layout');
      if (aside) aside.hidden = !monthOnly;
      if (layout) layout.classList.toggle('is-single', !monthOnly);

      var selected = api.parseISO(calSelectedISO) || api.parseISO(api.DEMO_ISO);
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
      api.calendarBlocks().forEach(function (b) {
        var key = api.blockDate(b);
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

        var iso = api.isoOf(new Date(cell.year, cell.month, cell.num));
        var isToday = iso === api.DEMO_ISO;
        // 按开始时间排序，避免新建的晚时段被「+N」折叠掉
        var evs = (byDate[iso] || []).slice().sort(function (a, b) { return a.start - b.start; });

        html += '<button type="button" class="cal-day' + (isToday ? ' is-today' : '') + (iso === calSelectedISO ? ' is-selected' : '') +
          '" data-cal-day="' + iso + '" aria-pressed="' + (iso === calSelectedISO) + '" aria-label="' + iso + '，' + evs.length + ' 条安排">';
        html += '<span class="cal-num">' + cell.num + '</span>';

        if (evs.length) {
          // 每格最多显示 3 条，超出折叠为 +N（原为 2 条，导致新建的排在第 3 位看不到）
          var cap = 3;
          html += '<span class="cal-evs">';
          evs.slice(0, cap).forEach(function (e) {
            var color = e.objectId && api.OBJECTS[e.objectId] ? api.OBJECTS[e.objectId].color
                      : (api.KIND_META[e.kind] || api.KIND_META.life).color;
            html += '<span class="cal-ev" data-belong="' + api.esc(api.itemObjectIds(e).join(' ')) + '" style="--c:' + color + '">' +
              (e.done ? calendarDoneMark(true) : '') + api.esc(e.title.slice(0, 6)) + '</span>';
          });
          if (evs.length > cap) {
            var foldedBelong = evs.slice(cap).map(function (e) { return api.itemObjectIds(e).join(' '); })
              .filter(Boolean).join(' ');
            html += '<span class="cal-ev" data-belong="' + api.esc(foldedBelong) + '" style="--c:var(--ink-4)">+' +
              (evs.length - cap) + '</span>';
          }
          html += '</span>';
        }

        html += '</button>';
      });

      host.innerHTML = html;

      // 标题随视图变化；翻页统一由顶部两个箭头负责
      var mon = api.$('#cal-month');
      if (mon) {
        if (calViewMode === 'week') {
          var monday = api.addDaysISO(calSelectedISO, -api.weekdayOfISO(calSelectedISO));
          var sunday = api.addDaysISO(monday, 6);
          var md = api.parseISO(monday), sd = api.parseISO(sunday);
          mon.innerHTML = (md.getMonth() + 1) + ' 月 ' + md.getDate() + '–' +
            (sd.getMonth() === md.getMonth() ? sd.getDate() : (sd.getMonth() + 1) + '/' + sd.getDate()) +
            ' 日<span>第 ' + weekNoOfISO(calSelectedISO) + ' 周</span>';
        } else if (calViewMode === 'day') {
          var dd = api.parseISO(calSelectedISO);
          mon.innerHTML = dd.getFullYear() + ' 年 ' + (dd.getMonth() + 1) + ' 月 ' + dd.getDate() +
            ' 日<span>' + api.WEEKDAYS[api.weekdayOfISO(calSelectedISO)] + '</span>';
        } else {
          var sel = api.parseISO(calSelectedISO);
          var anchor = sel.getMonth() === month ? calSelectedISO : api.isoOf(new Date(year, month, 1));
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

      var sum = api.$('#cal-summary');
      if (sum) {
        var total = 0, deadlines = 0;
        cells.forEach(function (c) {
          if (c.out) return;
          var k = api.isoOf(new Date(c.year, c.month, c.num));
          var list = byDate[k] || [];
          total += list.length;
          list.forEach(function (e) { if (e.kind === 'deadline') deadlines++; });
        });
        sum.innerHTML = '<span>' + (month + 1) + ' 月</span><i class="sep-dot"></i>' +
          '<span>' + total + ' 条安排</span><i class="sep-dot"></i>' +
          '<span>' + deadlines + ' 个截止</span>';
      }

      renderCalendarSide(year, month);
      api.applyScope();
    }

    function renderCalendarSide(year, month) {
      var d = api.parseISO(calSelectedISO) || api.parseISO(api.DEMO_ISO);
      var title = api.$('#cal-side-title');
      if (title) title.textContent = (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + api.WEEKDAYS[api.weekdayOfISO(calSelectedISO)];

      var host = api.$('#cal-side-list');
      if (host) {
        var list = api.calendarBlocksOnDate(calSelectedISO).sort(function (a, b) { return a.start - b.start; });
        host.innerHTML = list.length ? list.map(function (b) {
          var ids = api.itemObjectIds(b);
          return '<div class="row is-clickable" data-task-open="' + api.esc(b.id) + '"' +
            ' data-belong="' + api.esc(ids.join(' ')) + '" style="--c:' + api.itemColor(b) + '">' +
            '<i class="row-line"></i><div class="row-body"><p class="row-title' + (b.done ? ' is-done' : '') + '">' +
            api.esc(b.title) + '</p><p class="row-meta"><span>' + api.esc(api.blockTimeLabel(b)) + '</span>' +
            (b.place ? '<i class="sep-dot"></i><span>' + api.esc(b.place) + '</span>' : '') +
            '</p></div></div>';
        }).join('') : '<p class="edit-hint pad-8-12" >这一天没有安排。</p>';
      }

      var nodes = api.$('#cal-month-nodes');
      if (nodes) {
        var prefix = year + '-' + api.pad2(month + 1);
        var monthBlocks = api.store.blocks.filter(function (b) { return api.blockDate(b).indexOf(prefix) === 0; })
          .sort(function (a, b) { return api.blockDate(a).localeCompare(api.blockDate(b)) || a.start - b.start; });
        var deadlines = monthBlocks.filter(function (b) { return b.kind === 'deadline'; });
        var shown = (deadlines.length ? deadlines : monthBlocks).slice(0, 5);
        nodes.innerHTML = shown.length ? shown.map(function (b) {
          var ids = api.itemObjectIds(b);
          return '<div class="row is-clickable" data-task-open="' + api.esc(b.id) + '"' +
            ' data-belong="' + api.esc(ids.join(' ')) + '" style="--c:' + api.itemColor(b) + '">' +
            '<i class="row-line"></i><div class="row-body"><p class="row-title">' + api.esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + api.esc(api.dateLabel(api.blockDate(b)) + ' · ' + api.blockTimeLabel(b)) + '</span>' +
            (ids.length ? '<i class="sep-dot"></i><span>' + api.esc(ids.map(api.objNameOf).join(' · ')) + '</span>' : '') +
            '</p></div></div>';
        }).join('') : '<p class="edit-hint pad-8-12" >这个月没有节点。</p>';
      }
    }

    // 上一页 / 下一页：按当前视图（月 / 周 / 日）推进同一个选中日期
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-view="calendar"] [data-cal-step]');
      if (!btn) return;
      e.preventDefault();
      var dir = parseInt(btn.dataset.calStep, 10) || 1;
      var d = api.parseISO(calSelectedISO) || api.parseISO(api.DEMO_ISO);

      if (calViewMode === 'month') {
        var day = d.getDate();
        d.setDate(1);
        d.setMonth(d.getMonth() + dir);
        var maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        d.setDate(Math.min(day, maxDay));
        calSelectedISO = api.isoOf(d);
      } else if (calViewMode === 'week') {
        calSelectedISO = api.addDaysISO(calSelectedISO, dir * 7);
      } else {
        calSelectedISO = api.addDaysISO(calSelectedISO, dir);
      }
      renderCalendar();
    });

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-cal-details]')) {
        openDayPanel(calSelectedISO);
        return;
      }
      var today = e.target.closest('[data-cal-today]');
      var day = e.target.closest('#cal-grid [data-cal-day]');
      if (!today && !day) return;
      calSelectedISO = today ? api.DEMO_ISO : day.dataset.calDay;
      renderCalendar();
      if (day) api.$('#cal-grid .is-selected').focus({ preventScroll: true });
    });

    function openDayPanel(iso) {
      var d = api.parseISO(iso);
      if (!d) return;
      calSelectedISO = iso;
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      var blocks = api.calendarBlocksOnDate(iso).sort(function (a, b) { return a.start - b.start; });

      if (drawerTitle) drawerTitle.textContent = (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + api.WEEKDAYS[api.weekdayOfISO(iso)];
      if (drawerSub) drawerSub.textContent = blocks.length ? blocks.length + ' 条安排' : '没有安排';

      if (!blocks.length) {
        drawerBody.innerHTML = '<div class="edit-form"><p class="edit-hint">这一天还没有安排。可以回到「今天」记一条。</p></div>';
      } else {
        drawerBody.innerHTML = '<div class="edit-form">' + blocks.map(function (b) {
          var color = b.objectId && api.OBJECTS[b.objectId] ? api.OBJECTS[b.objectId].color
                    : (api.KIND_META[b.kind] || api.KIND_META.life).color;
          return '<div class="row is-clickable" data-cal-open="' + api.esc(b.id) + '" data-belong="' + api.esc(api.itemObjectIds(b).join(' ')) + '" style="--c:' + color + '">' +
            '<i class="row-line"></i>' +
            '<div class="row-body">' +
              '<p class="row-title">' + api.esc(b.title) + (b.done ? calendarDoneMark(false) : '') + '</p>' +
              '<p class="row-meta"><span>' + api.esc(api.blockTimeLabel(b)) + '</span>' +
                (b.place ? '<i class="sep-dot"></i><span>' + api.esc(b.place) + '</span>' : '') +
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

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      renderCalendar();
      api.applyScope();
    }

    // 从日历里打开某条记录
    document.addEventListener('click', function (e) {
      var row = e.target.closest('[data-cal-open]');
      if (!row) return;
      api.openEditor(row.dataset.calOpen);
    });

    function calendarDoneMark(compact) {
      return '<span class="cal-done"' + (compact ? ' role="img" aria-label="已完成" title="已完成"' : '') + '>' +
        '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-check"/></svg>' +
        (compact ? '' : '<span>已完成</span>') + '</span>';
    }

    function weekNoOfISO(iso) {
      var diff = api.daysBetweenISO(api.ANCHOR_ISO, iso);
      return 11 + Math.floor(diff / 7);
    }

    function calDayItems(iso) {
      var dayIdx = api.weekdayOfISO(iso);
      var weekNo = weekNoOfISO(iso);

      var classes = api.coursesForAggregation().filter(function (c) {
        return c.day === dayIdx && api.courseInWeek(c, weekNo);
      }).sort(function (a, b) { return a.start - b.start; });

      var blocks = api.calendarBlocksOnDate(iso).sort(function (a, b) { return a.start - b.start; });

      var linkedCourses = new Set(blocks.map(function (b) { return b.courseId; }));

      var items = [];
      classes.forEach(function (c) {
        if (linkedCourses.has(c.id)) return;
        var pStart = api.PERIODS[(c.start || 1) - 1];
        var pEnd = api.PERIODS[Math.min((c.end || c.start || 1) - 1, api.PERIODS.length - 1)];
        if (!pStart) return;
        var end = pEnd ? pEnd.end : pStart.end;
        items.push({
          courseRefId: c.id,
          start: pStart.start, end: end,
          title: c.name,
          sub: [c.room, c.teacher].filter(Boolean).join(' · '),
          color: api.COURSE_COLOR[c.color] || '#5b6ee8',
          kind: 'course',
          done: api.courseHasEnded(iso, end),
          belong: api.courseBelong(c)
        });
      });
      blocks.forEach(function (b) {
        items.push({
          refId: b.id,
          start: b.start, end: b.end, timeLabel: b.kind === 'deadline' || b.itemTiming ? api.blockTimeLabel(b) : api.fmtTime(b.start),
          title: b.title,
          sub: b.place || '',
          color: b.objectId && api.OBJECTS[b.objectId] ? api.OBJECTS[b.objectId].color : '#8a93a6',
          kind: 'block',
          done: b.done,
          belong: api.itemObjectIds(b).join(' ')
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
            (it.refId ? ' data-cal-open="' + api.esc(it.refId) + '"' : '') +
            ' data-belong="' + api.esc(it.belong || '') + '" style="--c:' + it.color + '">' +
            '<span class="cal-dv-time">' + api.esc(it.timeLabel || api.fmtTime(it.start)) + '</span>' +
            '<div class="cal-dv-body">' +
              '<b>' + api.esc(it.title) + (it.done ? calendarDoneMark(false) : '') + '</b>' +
              (it.sub ? '<span>' + api.esc(it.sub) + '</span>' : '') +
            '</div>' +
          '</div>';
        });
        html += '</div>';
      }

      host.innerHTML = html;
      api.applyScope();
    }

    function renderCalWeekView() {
      var host = document.getElementById('cal-weekview');
      if (!host) return;

      var dow = ['一', '二', '三', '四', '五', '六', '日'];
      var monday = api.addDaysISO(calSelectedISO, -api.weekdayOfISO(calSelectedISO));
      var html = '<div class="cw-grid">';
      for (var i = 0; i < 7; i++) {
        var iso = api.addDaysISO(monday, i);
        var d = api.parseISO(iso);
        var items = calDayItems(iso);
        html += '<div class="cw-col' + (iso === api.DEMO_ISO ? ' is-today' : '') + '">' +
          '<div class="cw-head"><b>周' + dow[i] + '</b><span>' + (d.getMonth() + 1) + '/' + d.getDate() + '</span></div>' +
          '<div class="cw-body">';
        if (!items.length) {
          html += '<div class="cw-empty">没有安排</div>';
        } else {
          items.forEach(function (it) {
            html += '<div class="cw-item' + (it.refId ? ' is-clickable' : '') + '"' +
              (it.refId ? ' data-cal-open="' + api.esc(it.refId) + '"' : '') +
              ' data-belong="' + api.esc(it.belong || '') + '" style="--c:' + it.color + '">' +
              '<b>' + api.esc(it.title) + (it.done ? calendarDoneMark(false) : '') + '</b>' +
              '<span>' + api.esc(it.timeLabel || api.fmtTime(it.start)) + (it.sub ? ' · ' + api.esc(it.sub) : '') + '</span>' +
            '</div>';
          });
        }
        html += '</div></div>';
      }
      html += '</div>';
      host.innerHTML = html;
      api.applyScope();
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

    return {
      renderCalendar: renderCalendar,
      openDayPanel: openDayPanel,
      calDayItems: calDayItems,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.calendar = create;
})();
