(function () {
  'use strict';

  // 课表卡片的编辑、保存与删除；周次控件复用 course-form.js。
  function install(api) {
    var $ = api.$;

    /* ============================================================
       29. 课表编辑 / 删除 / 导出
       ============================================================ */

    // 覆盖原来的课程详情：改成可编辑
    var editingCourseId = null;

    function openCourseEditorV2(courseId) {
      var c = api.store.courses.filter(function (x) { return x.id === courseId; })[0];
      if (!c) return;
      editingCourseId = courseId;

      api.openFormDrawer(c.name, '课程 · ' + api.WEEKDAYS[c.day] + ' 第 ' + c.start + '–' + c.end + ' 节',
        '<form class="edit-form" id="course-edit-form">' +
          '<div class="edit-field"><label for="ec-name">课程名称</label>' +
            '<input id="ec-name" type="text" maxlength="30" value="' + api.esc(c.name) + '"></div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="ec-teacher">教师</label>' +
              '<input id="ec-teacher" type="text" maxlength="20" value="' + api.esc(c.teacher || '') + '"></div>' +
            '<div class="edit-field"><label for="ec-room">地点</label>' +
              '<input id="ec-room" type="text" maxlength="30" value="' + api.esc(c.room || '') + '"></div>' +
          '</div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="ec-day">星期</label>' +
              '<select id="ec-day">' + api.WEEKDAYS.map(function (w, i) {
                return '<option value="' + i + '"' + (c.day === i ? ' selected' : '') + '>' + w + '</option>';
              }).join('') + '</select></div>' +
            '<div class="edit-field"><label for="ec-color">颜色</label>' +
              '<select id="ec-color">' + Object.keys(api.COURSE_COLOR).map(function (k) {
                return '<option value="' + k + '"' + (c.color === k ? ' selected' : '') + '>' + k + '</option>';
              }).join('') + '</select></div>' +
          '</div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="ec-start">起始节</label>' +
              '<input id="ec-start" type="number" min="1" max="10" value="' + c.start + '"></div>' +
            '<div class="edit-field"><label for="ec-end">结束节</label>' +
              '<input id="ec-end" type="number" min="1" max="10" value="' + c.end + '"></div>' +
          '</div>' +
          api.courseWeeksFields(c) +
          '<p class="edit-error" id="ec-error" role="alert" hidden></p>' +
        '</form>',
        '<button class="btn btn-ghost btn-sm" type="button" data-course-delete="' + api.esc(courseId) + '">删除</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-course-update>保存</button>'
      );
      api.updateWeekCount();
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
      var save = e.target.closest('[data-course-update]');
      if (save) {
        if (!editingCourseId) return;
        var c = api.store.courses.filter(function (x) { return x.id === editingCourseId; })[0];
        if (!c) return;

        var name = (api.$('#ec-name').value || '').trim();
        var errEl = api.$('#ec-error');
        if (!name) {
          if (errEl) { errEl.textContent = '课程名称不能为空'; errEl.hidden = false; }
          return;
        }
        var s = api.$('#ec-start').valueAsNumber;
        var en = api.$('#ec-end').valueAsNumber;
        if (!Number.isInteger(s) || !Number.isInteger(en) || s < 1 || en > api.PERIODS.length || en < s) {
          if (errEl) { errEl.textContent = '请选择有效的起始节和结束节。'; errEl.hidden = false; }
          return;
        }

        var next = Object.assign({}, c, {
          name: name.slice(0, 30),
          teacher: (api.$('#ec-teacher').value || '').trim(),
          room: (api.$('#ec-room').value || '').trim(),
          day: Number(api.$('#ec-day').value),
          start: s,
          end: en,
          weeks: api.selectedCourseWeeks(),
          color: api.$('#ec-color').value || 'course'
        });
        if (!api.saveCourseRecord(next, c, save, errEl)) return;
        api.closeEditor();
        api.showToast('课程已更新');
        return;
      }

      // 删除课程
      var del = e.target.closest('[data-course-delete]');
      if (del) {
        var id = del.dataset.courseDelete;
        if (!api.commit('courses', function () {
          api.store.courses = api.store.courses.filter(function (x) { return x.id !== id; });
        })) { api.showToast(api.lastSaveError || '删除失败'); return; }
        api.renderCourses();
        api.refreshCourseConsumers();
        api.closeEditor();
        api.showToast('课程已删除');
      }
    });


    return {
      openCourseEditorV2: openCourseEditorV2,
    };
  }

  window.JWAppCourseEditor = { install: install };
})();
