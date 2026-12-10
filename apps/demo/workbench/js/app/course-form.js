(function () {
  'use strict';

  // 课程新建与周次选择表单；课表编辑复用这里的周次控件。
  function install(api) {
    var $ = api.$;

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

    function openNewCourse(preset) {
      preset = preset || {};
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = preset.id ? '安排课程' : '添加课程';
      if (drawerSub) drawerSub.textContent = '按周重复的课，添加到课表';

      courseColorPick = 'auto';
      var startN = preset.start || 1;
      var endN = preset.end || Math.min(startN + 1, api.PERIODS.length);
      var weekRange = /^(\d+)(?:\s*[-–—至]\s*(\d+))?\s*周?$/.exec((preset.weekText || '').trim());
      var presetWeeks = weekRange ? { weekFrom: Number(weekRange[1]), weekTo: Number(weekRange[2] || weekRange[1]) } : null;

      drawerBody.innerHTML =
        '<form class="edit-form" id="course-form">' +
          /* 课程名 */
          '<div class="edit-field"><label for="cname">课程名 <span class="text-danger" >*</span></label>' +
            '<input id="cname" type="text" maxlength="30" placeholder="如：高等数学 A（I）" value="' + api.esc(preset.title || '') + '"></div>' +
          /* 教师 + 教室 */
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="cteacher">教师</label>' +
              '<input id="cteacher" type="text" maxlength="20" placeholder="选填" value="' + api.esc(preset.teacher || '') + '"></div>' +
            '<div class="edit-field"><label for="croom">教室</label>' +
              '<input id="croom" type="text" maxlength="30" placeholder="选填，如：教西 101" value="' + api.esc(preset.room || '') + '"></div>' +
          '</div>' +
          /* 星期 */
          '<div class="edit-field"><label for="cday">星期</label>' +
            '<select id="cday" required>' + (preset.id ? '<option value="" disabled selected>请选择星期</option>' : '') + api.WEEKDAYS.map(function (w, i) {
              return '<option value="' + i + '"' + (preset.day === i ? ' selected' : '') + '>' + w + '</option>';
            }).join('') + '</select></div>' +
          /* 节次：两个下拉并排 */
          '<div class="edit-field"><label>节次</label>' +
            '<div class="period-pick">' +
              '<select id="cstart" required aria-label="起始节">' + (preset.id ? '<option value="" disabled selected>起始节</option>' : '') + api.PERIODS.map(function (p) {
                return '<option value="' + p.n + '"' + (!preset.id && startN === p.n ? ' selected' : '') + '>第 ' + p.n + ' 节</option>';
              }).join('') + '</select>' +
              '<span class="period-sep">至</span>' +
              '<select id="cend" required aria-label="结束节">' + (preset.id ? '<option value="" disabled selected>结束节</option>' : '') + api.PERIODS.map(function (p) {
                return '<option value="' + p.n + '"' + (!preset.id && endN === p.n ? ' selected' : '') + '>第 ' + p.n + ' 节</option>';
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
          (preset.raw ? '<p class="edit-hint">原文：' + api.esc(preset.raw) + '</p>' : '') +
          courseWeeksFields(presetWeeks) +
          '<p class="edit-error" id="course-error" role="alert" hidden></p>' +
        '</form>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-course-save' +
          (preset.id ? ' data-unplaced-id="' + api.esc(preset.id) + '"' : '') + '>保存课程</button>';
      }

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      updateWeekCount();
      setTimeout(function () { var t = api.$('#cname'); if (t) t.focus(); }, 130);
    }

    function courseWeeksFields(course) {
      var selected = course ? api.courseWeeks(course) : null;
      return '<div class="edit-field"><span class="field-label" id="course-weeks-label">周次</span>' +
        '<div class="week-modes" role="group" aria-label="周次快捷选择">' +
        [['all', '全周'], ['odd', '单周'], ['even', '双周']].map(function (mode) {
          return '<button type="button" class="week-mode" data-week-mode="' + mode[0] + '">' + mode[1] + '</button>';
        }).join('') + '</div>' +
        '<span class="week-count" id="week-count" aria-live="polite"></span>' +
        '<div class="week-grid" id="week-grid" role="group" aria-labelledby="course-weeks-label">' +
        Array.from({ length: api.courseTermWeeks() }, function (_, i) {
          var week = i + 1;
          return '<button type="button" class="week-chip' + (!selected || selected.includes(week) ? ' is-on' : '') +
            '" data-week="' + week + '" aria-label="第 ' + week + ' 周">' + week + '</button>';
        }).join('') + '</div></div>';
    }

    function updateWeekCount() {
      resetCourseConfirmation();
      var chips = Array.from(document.querySelectorAll('#week-grid [data-week]'));
      var on = selectedCourseWeeks();
      var el = document.getElementById('week-count');
      if (el) el.textContent = '已选 ' + on.length + ' / ' + chips.length + ' 周';
      chips.forEach(function (chip) {
        chip.setAttribute('aria-pressed', String(chip.classList.contains('is-on')));
      });
      document.querySelectorAll('[data-week-mode]').forEach(function (button) {
        var match = chips.every(function (chip) {
          return chip.classList.contains('is-on') === weekInMode(Number(chip.dataset.week), button.dataset.weekMode);
        });
        button.classList.toggle('is-on', match);
        button.setAttribute('aria-pressed', String(match));
      });
    }

    function weekInMode(week, mode) {
      return mode === 'all' || week % 2 === (mode === 'odd' ? 1 : 0);
    }

    function selectedCourseWeeks() {
      return Array.from(document.querySelectorAll('#week-grid [data-week].is-on'), function (chip) {
        return Number(chip.dataset.week);
      });
    }

    function resetCourseConfirmation() {
      var button = document.querySelector('[data-course-confirmation]');
      if (!button) return;
      delete button.dataset.courseConfirmation;
      button.textContent = button.hasAttribute('data-course-save') ? '保存课程' : '保存';
      document.querySelector('#course-error, #ec-error').hidden = true;
    }

    document.addEventListener('input', function (e) {
      if (e.target.closest('#course-form, #course-edit-form')) resetCourseConfirmation();
    });

    function saveCourseRecord(course, original, button, error) {
      if (!course.weeks.length) {
        error.textContent = '请至少选一周上课。';
        error.hidden = false;
        return false;
      }
      var conflicts = api.store.courses.filter(function (other) {
        return other.id !== course.id && other.day === course.day &&
          course.start <= other.end && other.start <= course.end &&
          api.courseWeeks(other).some(function (week) { return course.weeks.includes(week); });
      });
      var signature = JSON.stringify([course, conflicts]);
      if (conflicts.length && button.dataset.courseConfirmation !== signature) {
        error.textContent = '与「' + conflicts.map(function (other) { return other.name; }).join('」「') +
          '」的上课周次和节次重叠。可调整时间，或确认仍然保存。';
        error.hidden = false;
        button.dataset.courseConfirmation = signature;
        button.textContent = '确认仍然保存';
        return false;
      }
      course.weekFrom = course.weeks[0];
      course.weekTo = course.weeks[course.weeks.length - 1];
      var unplacedId = button.dataset.unplacedId;
      var link = api.courseObjectLink(course, original);
      var keys = ['courses', 'objects'];
      if (unplacedId) keys.push('unplacedCourses');
      if (!api.commit(keys, function () {
        api.store.courses = original ? api.store.courses.map(function (item) {
          return item.id === course.id ? course : item;
        }) : api.store.courses.concat(course);
        api.writeCourseObjectLink(link);
        if (unplacedId) api.store.unplacedCourses = api.store.unplacedCourses.filter(function (item) {
          return item.id !== unplacedId;
        });
      })) {
        error.textContent = api.lastSaveError || '课程保存失败，请重试。';
        error.hidden = false;
        return false;
      }
      api.refreshCourseObjects();
      api.renderCourses();
      api.refreshCourseConsumers();
      return true;
    }

    function commandWeeks(text) {
      var count = api.courseTermWeeks();
      if (!text) return Array.from({ length: count }, (_, i) => i + 1);
      var weeks = new Set();
      text.split(/[,，]/).forEach(function (part) {
        var range = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
        var first = Number(range?.[1]);
        var last = Number(range?.[2] || range?.[1]);
        if (!range || first < 1 || last < first || last > count) throw Error('周次请输入 1 至 ' + count + ' 内的数字或范围，例如 1-8,10。');
        for (var week = first; week <= last; week++) weeks.add(week);
      });
      return [...weeks].sort((a, b) => a - b);
    }

    function prepareCourse(args) {
      var name = args.name.trim();
      var { day, start, end } = args;
      var teacher = (args.teacher || '').trim(), room = (args.room || '').trim();
      var color = args.color && args.color !== 'auto' ? args.color : 'course';
      if (!name || name.length > 30 || teacher.length > 20 || room.length > 30) throw Error('请核对课程名称、教师和教室的长度。');
      if (!Number.isInteger(day) || day < 1 || day > 7 || !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > api.PERIODS.length) throw Error('请输入星期 1–7 和有效的起止节次。');
      if (!COURSE_SWATCHES.some(swatch => swatch.key === color)) throw Error('课程颜色无效。');
      return { name, day: day - 1, start, end, teacher, room, color, weeks: commandWeeks(args.weeks) };
    }

    function saveNewCourse(fields) {
      var course = { ...fields, id: 'c-' + crypto.randomUUID() };
      var status = {};
      if (!saveCourseRecord(course, null, { dataset: {} }, status)) throw Error(status.textContent + ' 可打开表单核对后保存。');
      return course;
    }

    /* 颜色 / 周次 / 逐周的交互 */
    document.addEventListener('click', function (e) {
      var col = e.target.closest('[data-color-pick]');
      if (col) {
        resetCourseConfirmation();
        courseColorPick = col.dataset.colorPick;
        document.querySelectorAll('[data-color-pick]').forEach(function (b) {
          b.classList.toggle('is-on', b.dataset.colorPick === courseColorPick);
        });
        return;
      }

      var wm = e.target.closest('[data-week-mode]');
      if (wm) {
        document.querySelectorAll('#week-grid [data-week]').forEach(function (chip) {
          chip.classList.toggle('is-on', weekInMode(Number(chip.dataset.week), wm.dataset.weekMode));
        });
        updateWeekCount();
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
      var place = e.target.closest('[data-place-course]');
      if (place) {
        var unplaced = (api.store.unplacedCourses || []).find(function (item) { return item.id === place.dataset.placeCourse; });
        if (unplaced) openNewCourse(unplaced);
        return;
      }
      var save = e.target.closest('[data-course-save]');
      if (!save) return;

      var nameEl = api.$('#cname');
      var errEl = api.$('#course-error');
      var name = (nameEl.value || '').trim();
      if (!name) {
        if (errEl) { errEl.textContent = '课程名称不能为空'; errEl.hidden = false; }
        nameEl.focus();
        return;
      }

      var day = api.$('#cday').value;
      var s = Number(api.$('#cstart').value);
      var en = Number(api.$('#cend').value);
      if (day === '' || !s || !en) {
        errEl.textContent = '请选择星期、起始节和结束节。';
        errEl.hidden = false;
        return;
      }
      if (en < s) {
        if (errEl) { errEl.textContent = '结束节不能早于起始节'; errEl.hidden = false; }
        return;
      }

      var course = {
        id: save.dataset.courseId || (save.dataset.courseId = 'c-' + Date.now().toString(36)),
        name: name.slice(0, 30),
        teacher: (api.$('#cteacher').value || '').trim(),
        room: (api.$('#croom').value || '').trim(),
        day: Number(day),
        start: s,
        end: en,
        weeks: selectedCourseWeeks(),
        color: (courseColorPick && courseColorPick !== 'auto') ? courseColorPick : 'course'
      };

      if (!saveCourseRecord(course, null, save, errEl)) return;
      api.closeEditor();
      api.showToast('已添加课程：' + name.slice(0, 14));
    });


    return {
      openNewCourse: openNewCourse,
      courseWeeksFields: courseWeeksFields,
      updateWeekCount: updateWeekCount,
      selectedCourseWeeks: selectedCourseWeeks,
      saveCourseRecord: saveCourseRecord,
      prepareCourse: prepareCourse,
      saveNewCourse: saveNewCourse,
      commandWeeks: commandWeeks,
    };
  }

  window.JWAppCourseForm = { install: install };
})();
