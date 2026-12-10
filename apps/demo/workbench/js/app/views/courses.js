/**
 * 课表视图（从 app.js 迁出）。
 *
 * 周视图、日视图、待安排与总览共用内部的周偏移/视图模式/选中星期；
 * 数据与公共能力经 api 注入，课程周计算仍在 js/app/courses.js。
 */
(function () {
  'use strict';

  function create(api) {
    var courseWeekOffset = 0;
    var courseViewMode = 'week';   // 'week' | 'day' | 'overview'
    var courseDayIndex = 3;        // 默认今天（周四）

    function courseWeekDates() {
      var start = api.addDaysISO(api.termAnchor(), (api.currentCourseWeek() + courseWeekOffset - 1) * 7);
      return api.WEEKDAYS.map(function (_, i) { return api.dateLabel(api.addDaysISO(start, i)); });
    }

    function courseWeekIsToday() {
      const current = api.currentCourseWeek();
      const start = api.addDaysISO(api.termAnchor(), (current + courseWeekOffset - 1) * 7);
      return api.todayISO() >= start && api.todayISO() <= api.addDaysISO(start, 6);
    }

    function courseDisplay() {
      return api.store.courseConfig?.display || {};
    }

    function courseMetadata(course, display) {
      var metadata = [];
      if (display.teacher !== false && course.teacher) metadata.push({ text: '教师：' + course.teacher });
      if (display.room !== false && course.room) metadata.push({ text: course.room, room: true });
      if (display.weeks !== false) {
        var ranges = [];
        var weeks = [...new Set(api.courseWeeks(course))].sort(function (a, b) { return a - b; });
        weeks.forEach(function (week) {
          var range = ranges.at(-1);
          if (range && range[1] === week - 1) range[1] = week;
          else ranges.push([week, week]);
        });
        if (ranges.length) metadata.push({ text: '周次：' + ranges.map(function (range) {
          return range[0] === range[1] ? range[0] : range.join('–');
        }).join('、') });
      }
      return metadata.map(function (item) {
        return '<span class="cg-meta' + (item.room ? ' is-room' : '') + '">' + api.esc(item.text) + '</span>';
      }).join('');
    }

    function renderCourses() {
      var week = api.currentCourseWeek() + courseWeekOffset;
      var weekDates = courseWeekDates();
      var display = courseDisplay();
      var dayCount = display.weekend === false ? 5 : 7;
      var grid = document.getElementById('course-week-wrap');
      if (grid) grid.style.setProperty('--course-days', dayCount);

      var active = api.store.courses.filter(function (c) {
        return api.courseInWeek(c, week);
      });

      /* ---------- 表头 ---------- */
      var head = document.getElementById('course-grid-head');
      if (head) {
        var hh = '<div>节次</div>';
        for (var d = 0; d < dayCount; d++) {
          var isToday = (courseWeekIsToday() && d === api.TODAY_INDEX);
          var isWeekend = d >= 5;
          hh += '<div class="' + (isToday && display.todayHighlight !== false ? 'ch-today ' : '') + (isWeekend ? 'ch-weekend' : '') + '"' +
            (isToday ? ' aria-current="date"' : '') + '>' +
            api.WEEKDAYS[d] + (isToday ? '<span class="ch-today-label"> · 今天</span>' : '') +
            '<span class="ch-sub">' + weekDates[d] + '</span></div>';
        }
        head.innerHTML = hh;
      }

      /* ---------- 内容 ---------- */
      var host = document.getElementById('tt-grid');
      if (host) {
        // 按天分组，算出每天的分道分组
        var byDay = {};
        active.forEach(function (c) {
          (byDay[c.day] = byDay[c.day] || []).push(c);
        });
        var groupsByDay = {};
        Object.keys(byDay).forEach(function (d) {
          groupsByDay[d] = api.groupCourseLanes(byDay[d]);
        });

        // 每个连续重叠区占同一个网格位置，课程在区内按节次和分道摆放。
        var placed = {};
        Object.keys(groupsByDay).forEach(function (d) {
          groupsByDay[d].forEach(function (g) {
            placed[d + ':' + g.start] = g;
          });
        });

        var html = '';
        var covered = {};

        api.PERIODS.forEach(function (p, rowIdx) {
          var row = rowIdx + 1;

          // 节次列
          html += '<div class="cg-period" style="grid-row:' + row + ';grid-column:1">' +
            '<b>' + p.n + '</b>' +
            '<span>' + api.fmtTime(p.start) + '</span>' +
            '<span>' + api.fmtTime(p.end) + '</span>' +
          '</div>';

          for (var d = 0; d < dayCount; d++) {
            if (covered[d + ':' + p.n]) continue;

            var isTodayCol = display.todayHighlight !== false && courseWeekIsToday() && d === api.TODAY_INDEX;
            var isWeekendCol = d >= 5;
            var cellCls = 'cg-cell' + (d === 0 ? ' is-first' : '') +
              (isTodayCol ? ' is-today' : '') + (isWeekendCol ? ' is-weekend' : '');

            var hit = placed[d + ':' + p.n];
            if (hit) {
              var span = Math.min(hit.end, api.PERIODS.length) - hit.start + 1;
              for (var k = 1; k < span; k++) covered[d + ':' + (p.n + k)] = true;
              html += '<div class="' + cellCls + ' cg-group" style="grid-row:' + row + ' / span ' + span +
                ';grid-column:' + (d + 2) + ';grid-template-columns:repeat(' + hit.laneCount + ',minmax(0,1fr))">';
              hit.items.forEach(function (item) {
                var c = item.c;
                var last = Math.min(item.end, api.PERIODS.length);
                var color = api.COURSE_COLOR[c.color] || '#5b6ee8';
                var isNow = courseWeekIsToday() && d === api.TODAY_INDEX &&
                  api.NOW_MIN >= api.PERIODS[item.start - 1].start && api.NOW_MIN < api.PERIODS[last - 1].end;
                html += '<div class="cg-course-slot" style="grid-row:' + (item.start - hit.start + 1) + ' / span ' +
                  (last - item.start + 1) + ';grid-column:' + (item.lane + 1) + '">' +
                  '<button type="button" class="cg-course' + (isNow ? ' is-now' : '') + '" style="--c:' + color + '"' +
                  ' data-course="' + api.esc(c.id) + '" data-belong="' + api.esc(api.courseBelong(c)) + '">' +
                  '<b>' + api.esc(c.name) + '</b>' +
                  courseMetadata(c, display) +
                  '<span class="cg-meta">节次：第 ' + c.start + '-' + c.end + ' 节</span></button></div>';
              });
              html += '</div>';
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
      if (nameEl) nameEl.textContent = (api.store.courseConfig && api.store.courseConfig.name) || '课表';

      var metaEl = document.getElementById('course-meta');
      if (metaEl) {
        var names = {};
        active.forEach(function (c) { names[c.name] = true; });
        metaEl.textContent = '共 ' + ((api.store.courseConfig && api.store.courseConfig.weeks) || 16) +
          ' 周 · ' + Object.keys(names).length + ' 门课程';
      }

      var weekEl = document.getElementById('course-week');
      if (weekEl) weekEl.textContent = '第 ' + week + ' 周';

      var noteEl = document.getElementById('course-week-note');
      if (noteEl) {
        var isCurrentWeek = courseWeekIsToday();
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
      if (pickEl) pickEl.innerHTML = Array.from({ length: api.courseTermWeeks() }, function (_, i) {
        return '<option value="' + (i + 1) + '"' + (i + 1 === week ? ' selected' : '') + '>第 ' + (i + 1) + ' 周</option>';
      }).join('');
      api.$('[data-week-prev]').disabled = week <= 1;
      api.$('[data-week-next]').disabled = week >= api.courseTermWeeks();

      renderCourseDayView();
      renderUnplaced();
      renderCourseOverview();
      applyCourseView();
      syncTimetableScroll();
      api.applyScope();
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
        try { renderCourseDayView(); } catch (error) { console.error('课程日视图渲染失败', error); }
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

      var unplaced = (api.store.unplacedCourses || []);
      if (!unplaced.length) { box.hidden = true; return; }

      box.hidden = false;
      if (cnt) cnt.textContent = unplaced.length;
      list.innerHTML = unplaced.map(function (c) {
        return '<div class="row">' +
          '<i class="row-line" style="--c:var(--line-strong)"></i>' +
          '<div class="row-body">' +
            '<p class="row-title">' + api.esc(c.title) + '</p>' +
            '<p class="row-meta"><span>周次：' + api.esc(c.weekText || '待定') + ' · 星期与节次待定</span></p>' +
            (c.raw ? '<p class="row-desc">原文：' + api.esc(c.raw) + '</p>' : '') +
          '</div><button type="button" class="btn btn-ghost btn-sm" data-place-course="' + api.esc(c.id) +
          '" aria-label="安排课程：' + api.esc(c.title) + '">排课</button>' +
        '</div>';
      }).join('');
    }

    /* ---------- 点空白格添加课程 ---------- */
    document.addEventListener('click', function (e) {
      var cell = e.target.closest('.cg-cell[data-add-day]');
      if (!cell) return;
      e.preventDefault();
      api.openNewCourse({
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
        courseWeekOffset = Math.max(1 - api.currentCourseWeek(), courseWeekOffset - 1);
        renderCourses();
        return;
      }
      if (e.target.closest('[data-week-next]')) {
        courseWeekOffset = Math.min(api.courseTermWeeks() - api.currentCourseWeek(), courseWeekOffset + 1);
        renderCourses();
        return;
      }
      if (e.target.closest('[data-course-settings]')) {
        e.preventDefault();
        api.openCourseSettings();
      }
    });

    /* ---------- 窄屏：单日视图 ---------- */
    document.addEventListener('change', function (e) {
      if (!e.target.matches('[data-week-pick]')) return;
      courseWeekOffset = Number(e.target.value) - api.currentCourseWeek();
      renderCourses();
    });

    function renderCourseDayView() {
      var picker = document.getElementById('tt-daypicker');
      var single = document.getElementById('tt-single');
      if (!picker || !single) return;

      var week = api.currentCourseWeek() + courseWeekOffset;
      var weekDates = courseWeekDates();
      var display = courseDisplay();
      var dayCount = display.weekend === false ? 5 : 7;
      if (courseDayIndex >= dayCount) courseDayIndex = Math.min(api.TODAY_INDEX, dayCount - 1);

      // 日期选择
      picker.innerHTML = api.WEEKDAYS.slice(0, dayCount).map(function (w, i) {
        var isOn = i === courseDayIndex;
        var isToday = display.todayHighlight !== false && courseWeekIsToday() && i === api.TODAY_INDEX;
        return '<button type="button" class="' + (isOn ? 'is-on ' : '') + (isToday ? 'is-today' : '') +
          '" data-course-day="' + i + '"><b>' + w.replace('周', '') + '</b><span>' +
          weekDates[i].split('/')[1] + '</span></button>';
      }).join('');

      // 当天课程
      var todays = api.store.courses.filter(function (c) {
        if (c.day !== courseDayIndex) return false;
        return api.courseInWeek(c, week);
      }).sort(function (a, b) { return a.start - b.start; });

      var byStart = {};
      todays.forEach(function (c) { (byStart[c.start] ||= []).push(c); });
      var covered = {};

      var html = '';
      api.PERIODS.forEach(function (p) {
        var starting = byStart[p.n];

        if (!starting) {
          if (covered[p.n]) return;
          html += '<div class="tt-single-row is-empty">' +
            '<div class="tt-single-time"><b>' + api.fmtTime(p.start) + '</b>' + api.fmtTime(p.end) + '</div></div>';
          return;
        }

        starting.forEach(function (c) {
          var span = Math.max(1, (c.end || p.n) - (c.start || p.n) + 1);
          for (var k = 1; k < span; k++) covered[p.n + k] = true;

          var color = api.COURSE_COLOR[c.color] || '#5b6ee8';
          var endP = api.PERIODS[Math.min(p.n + span - 2, api.PERIODS.length - 1)];
          var isNow = courseWeekIsToday() && courseDayIndex === api.TODAY_INDEX &&
            api.NOW_MIN >= p.start && api.NOW_MIN < endP.end;

          html += '<div class="tt-single-row">' +
            '<div class="tt-single-time"><b>' + api.fmtTime(p.start) + '</b>' + api.fmtTime(endP.end) + '</div>' +
            '<div class="tt-single-body">' +
              '<button type="button" class="tt-single-course' + (isNow ? ' is-now' : '') + '" style="--c:' + color + '"' +
                ' data-course="' + api.esc(c.id) + '" data-belong="' + api.esc(api.courseBelong(c)) + '">' +
                '<b>' + api.esc(c.name) + '</b>' +
                courseMetadata(c, display) +
              '</button></div></div>';
        });
      });

      single.innerHTML = html;
      api.applyScope();
    }

    // 点日期切换
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-course-day]');
      if (!btn) return;
      courseDayIndex = parseInt(btn.dataset.courseDay, 10);
      renderCourseDayView();
    });

    function updateCourseSummary() {
      var week = api.currentCourseWeek() + courseWeekOffset;
      var active = api.store.courses.filter(function (c) {
        return api.courseInWeek(c, week);
      });
      var names = {};
      active.forEach(function (c) { names[c.name] = true; });

      var sub = document.querySelector('[data-view="courses"] .pagehead-sub');
      if (sub) {
        sub.innerHTML = '<span>' + api.esc(api.store.courseConfig.name || '我的学期') + '</span>' +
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
      courseWeekOffset = Math.max(1 - api.currentCourseWeek(), Math.min(api.courseTermWeeks() - api.currentCourseWeek(), courseWeekOffset));
      renderCourses();
    });

    /* ---------- 课表总览：汇总展示（学习桌面版） ---------- */
    function renderCourseOverview() {
      var host = document.getElementById('course-overview');
      if (!host) return;

      var week = api.currentCourseWeek() + courseWeekOffset;
      var cfg = api.store.courseConfig || {};
      var display = courseDisplay();
      var totalWeeks = cfg.weeks || 16;

      var active = api.store.courses.filter(function (c) {
        return api.courseInWeek(c, week);
      });

      // 统计
      var names = {};
      active.forEach(function (c) { names[c.name] = true; });
      var subjectCount = Object.keys(names).length;
      var totalPeriods = active.reduce(function (sum, c) {
        return sum + Math.max(1, (c.end || 1) - (c.start || 1) + 1);
      }, 0);

      // 今天的课
      var todays = active.filter(function (c) { return c.day === api.TODAY_INDEX; })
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
        html += '<p class="co-empty">' + api.WEEKDAYS[api.TODAY_INDEX] + '没有课</p>';
      } else {
        html += '<div class="co-today-list">';
        todays.forEach(function (c) {
          var color = api.COURSE_COLOR[c.color] || '#5b6ee8';
          var pStart = api.PERIODS[(c.start || 1) - 1];
          var pEnd = api.PERIODS[Math.min((c.end || c.start || 1) - 1, api.PERIODS.length - 1)];
          var isNow = api.NOW_MIN >= (pStart ? pStart.start : 0) && api.NOW_MIN <= (pEnd ? pEnd.end : 0);
          html += '<div class="co-today-row' + (isNow ? ' is-now' : '') + '" style="--c:' + color + '"' +
            ' data-course="' + api.esc(c.id) + '" data-belong="' + api.esc(api.courseBelong(c)) + '">' +
            '<span class="co-today-time">' + (pStart ? api.fmtTime(pStart.start) : '') + '</span>' +
            '<div class="co-today-body">' +
              '<b>' + api.esc(c.name) + '</b>' +
              courseMetadata(c, display) +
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
      for (var i = 0; i < (display.weekend === false ? 5 : 7); i++) {
        var pct = Math.round(byDay[i] / maxDay * 100);
        var isToday = display.todayHighlight !== false && i === api.TODAY_INDEX;
        html += '<div class="co-dist-row">' +
          '<span class="co-dist-day' + (isToday ? ' is-today' : '') + '">' + api.WEEKDAYS[i].replace('周', '') + '</span>' +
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
      api.store.courses.forEach(function (c) {
        if (seen[c.name]) return;
        seen[c.name] = true;
        var color = api.COURSE_COLOR[c.color] || '#5b6ee8';
        var sessions = api.store.courses.filter(function (x) { return x.name === c.name; });
        var days = sessions.map(function (s) { return api.WEEKDAYS[s.day].replace('周', ''); });
        html += '<div class="co-course-row" data-belong="' + api.esc(api.courseBelong(c)) + '" style="--c:' + color + '">' +
          '<span class="co-course-dot"></span>' +
          '<span class="co-course-name">' + api.esc(c.name) + '</span>' +
          '<span class="co-course-days">' + days.join(' · ') + '</span>' +
        '</div>';
      });
      html += '</div></section>';

      host.innerHTML = html;
      api.applyScope();
    }

    return {
      renderCourses: renderCourses,
      resetDate: function () { courseWeekOffset = 0; courseDayIndex = api.TODAY_INDEX; },
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.courses = create;
})();
