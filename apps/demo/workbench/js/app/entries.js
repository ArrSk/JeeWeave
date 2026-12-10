(function () {
  'use strict';

  // 录入、事项编辑器与时间线交互。
  function install(api) {
    var drawer = api.$('#drawer');
    var editingId = null;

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

    function kindOptionsHtml(selected, categoriesOnly) {
      return [
        ['life', '日常'], ['course', '课程'], ['project', '竞赛'], ['club', '社团'], ['deadline', '截止'], ['exam', '复习']
      ].filter(function (k) { return !categoriesOnly || k[0] !== 'deadline'; }).map(function (k) {
        return '<option value="' + k[0] + '"' + (selected === k[0] ? ' selected' : '') + '>' + k[1] + '</option>';
      }).join('');
    }

    function advanceReminderLabel(minutes) {
      if (minutes % 1440 === 0) return '提前 ' + minutes / 1440 + ' 天';
      if (minutes % 60 === 0) return '提前 ' + minutes / 60 + ' 小时';
      return '提前 ' + minutes + ' 分钟';
    }

    function advanceReminderFields(prefix, selected) {
      selected = Number(selected);
      if (!Number.isSafeInteger(selected) || selected < 0) selected = 0;
      var custom = !REMIND_OPTIONS.some(function (r) { return Number(selected) === r[0]; });
      var unit = selected && selected % 1440 === 0 ? 1440 : (selected && selected % 60 === 0 ? 60 : 1);
      var key = prefix + '-remind';
      return '<div class="edit-field"><label for="' + key + '">提前提醒（仅站内记录）</label><select id="' + key + '">' +
        REMIND_OPTIONS.map(function (r) {
          return '<option value="' + r[0] + '"' + (Number(selected) === r[0] ? ' selected' : '') + '>' + r[1] + '</option>';
        }).join('') + '<option value="custom"' + (custom ? ' selected' : '') + '>自定义</option></select>' +
        '<div class="edit-row2" id="' + key + '-custom"' + (custom ? '' : ' hidden') + '>' +
          '<div class="edit-field"><label for="' + key + '-amount">提前多久</label><input type="number" min="1" max="525600" step="1" id="' +
            key + '-amount" value="' + (custom ? selected / unit : '') + '"></div>' +
          '<div class="edit-field"><label for="' + key + '-unit">单位</label><select id="' + key + '-unit">' +
            [[1, '分钟'], [60, '小时'], [1440, '天']].map(function (entry) {
              return '<option value="' + entry[0] + '"' + (entry[0] === unit ? ' selected' : '') + '>' + entry[1] + '</option>';
            }).join('') + '</select></div></div>' +
        '<p class="edit-hint" id="' + key + '-hint" hidden>填入具体钟点后可记录提醒时间。本工作台不会发送系统通知。</p></div>';
    }

    function reminderHasTime(prefix) {
      if (prefix === 'edit' && api.$('#edit-deadlineDate')) {
        return Boolean(api.$('#edit-deadlineDate').value && api.$('#edit-deadlineTime').value ||
          !api.$('#edit-deadlineDate').value && api.$('#edit-date').value && api.$('#edit-start').value);
      }
      if (prefix === 'edit') return !!api.$('#edit-start').value;
      var kind = api.$('#notice-kind').value;
      return !!(kind && api.$(kind === 'schedule' ? '#notice-start' : '#notice-time').value);
    }

    function syncAdvanceReminder(prefix) {
      var key = '#' + prefix + '-remind';
      var select = api.$(key);
      if (!select) return;
      select.disabled = !reminderHasTime(prefix);
      var hint = api.$(key + '-hint');
      api.$(key + '-custom').hidden = select.disabled || select.value !== 'custom';
      hint.hidden = true;
      if (select.disabled) {
        hint.textContent = '填入具体钟点后可记录提醒时间。本工作台不会发送系统通知。';
        hint.hidden = false;
        return;
      }
      var minutes = readAdvanceReminder(prefix);
      var deadline = prefix === 'edit' && api.$('#edit-deadlineDate')?.value;
      var date = deadline || api.$(prefix === 'edit' ? '#edit-date' : '#homework-date').value;
      if (minutes > 0 && api.isValidISODate(date)) {
        var clock = api.$(prefix === 'edit' ? (deadline ? '#edit-deadlineTime' : '#edit-start') :
          (api.$('#notice-kind').value === 'schedule' ? '#notice-start' : '#notice-time')).value;
        var delta = api.readTime(clock, 0) - minutes;
        var day = api.addDaysISO(date, Math.floor(delta / 1440));
        hint.textContent = '站内记录时间（无系统通知）：' + day + ' ' + api.fmtTime((delta % 1440 + 1440) % 1440);
        hint.hidden = false;
      }
    }

    function readAdvanceReminder(prefix) {
      var key = '#' + prefix + '-remind';
      var select = api.$(key);
      if (!select || !reminderHasTime(prefix)) return 0;
      if (select.value !== 'custom') return Number(select.value);
      var minutes = Number(api.$(key + '-amount').value) * Number(api.$(key + '-unit').value);
      return Number.isInteger(minutes) && minutes > 0 && minutes <= 525600 ? minutes : null;
    }

    function editWhenFieldsHtml(o) {
      if (!o.lockKind) {
        function field(name, label, type) {
          return '<div class="edit-field"><label for="edit-' + name + '">' + label + '</label>' +
            '<input id="edit-' + name + '" type="' + type + '" maxlength="80" value="' + api.esc(o[name] || '') + '"></div>';
        }
        return '<div class="edit-row2">' + field('deadlineDate', '截止日期', 'date') +
          field('deadlineTime', '截止时间', 'time') + '</div>' +
          '<div class="edit-row2">' + field('date', '安排日期', 'date') + field('timeNote', '时间说明', 'text') + '</div>' +
          '<div class="edit-row2">' + field('start', '开始时间', 'time') + field('end', '结束时间', 'time') + '</div>' +
          '<div class="edit-field"><label for="edit-category">分类（选填）</label><select id="edit-category">' +
          '<option value="">无分类</option>' + kindOptionsHtml(o.category, true) +
          '</select></div>' + advanceReminderFields('edit', o.remindBefore);
      }
      var isDeadline = o.kind === 'deadline';
      return '<div class="edit-row2 edit-when-meta">' +
          '<div class="edit-field"><label for="edit-date">日期</label>' +
            '<input id="edit-date" name="date" type="date" value="' + api.esc(o.date) + '" required></div>' +
          '<div class="edit-field"><label for="edit-kind">类型</label>' +
            '<select id="edit-kind" name="kind"' + (o.lockKind ? ' disabled' : '') + '>' +
              '<option value="exam">复习</option></select></div>' +
        '</div>' +
        '<div class="edit-row2 edit-when-time">' +
          '<div class="edit-field"><label for="edit-start" id="edit-start-label">' +
            (isDeadline ? '截止时间（选填）' : '开始') + '</label>' +
            '<input id="edit-start" name="start" type="time" value="' + api.esc(o.start) + '"' + (isDeadline ? '' : ' required') + '></div>' +
          '<div class="edit-field" id="edit-end-field"' + (isDeadline ? ' hidden' : '') + '>' +
            '<label for="edit-end">结束</label>' +
            '<input id="edit-end" name="end" type="time" value="' + api.esc(o.end) + '"' + (isDeadline ? '' : ' required') + '></div>' +
        '</div>' +
        advanceReminderFields('edit', o.remindBefore);
    }

    function syncEditKind() {
      var kindEl = api.$('#edit-kind');
      if (!kindEl) return;
      var isDeadline = kindEl.value === 'deadline';
      var label = api.$('#edit-start-label');
      if (label) label.textContent = isDeadline ? '截止时间（选填）' : '开始';
      api.$('#edit-start').required = !isDeadline;
      var endField = api.$('#edit-end-field');
      if (endField) {
        endField.hidden = isDeadline;
        api.$('#edit-end').required = !isDeadline;
      }
      syncAdvanceReminder('edit');
    }

    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'edit-kind') syncEditKind();
    });
    document.addEventListener('input', function (e) {
      if (e.target.matches('#edit-start, #edit-date, #edit-deadlineDate, #edit-deadlineTime, [id^="edit-remind"]')) syncAdvanceReminder('edit');
      if (e.target.matches('#notice-start, #notice-time, #homework-date, [id^="notice-remind"]')) syncAdvanceReminder('notice');
    });

    function readEditWhen() {
      if (api.$('#edit-deadlineDate')) {
        var timing = {};
        ['deadlineDate', 'deadlineTime', 'date', 'start', 'end', 'timeNote'].forEach(function (key) {
          timing[key] = api.$('#edit-' + key).value;
        });
        return { itemTiming: timing, category: api.$('#edit-category').value, remindBefore: readAdvanceReminder('edit') };
      }
      var dateEl = api.$('#edit-date');
      var startEl = api.$('#edit-start');
      var endEl = api.$('#edit-end');
      var kindEl = api.$('#edit-kind');
      var date = dateEl.value;
      var kind = kindEl ? kindEl.value : 'life';
      var allDayDeadline = kind === 'deadline' && !startEl.value;
      var start = allDayDeadline ? 1439 : api.readTime(startEl.value, -1);
      var end = kind === 'deadline'
        ? Math.min(start + 30, 1439)
        : api.readTime(endEl.value, -1);

      return {
        date: date,
        start: start,
        end: end,
        kind: kind,
        allDayDeadline: allDayDeadline,
        remindBefore: readAdvanceReminder('edit')
      };
    }

    function editWhenError(when) {
      if (when.itemTiming) {
        try { api.itemTimingPatch(when.itemTiming, when.category); }
        catch (error) { return error.message; }
        return when.remindBefore === null ? '请输入有效的提前提醒时间' : '';
      }
      if (!api.isValidISODate(when.date)) return '请选择日期';
      if (when.start < 0 || (when.kind !== 'deadline' && when.end <= when.start)) return '结束时间要晚于开始时间';
      if (when.remindBefore === null) return '请输入有效的提前提醒时间';
      return '';
    }

    function openNewItem(objectId, example) {
      if (!api.requireWorkspaceAccount(function () { openNewItem('', example); })) return;
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = '新建事项';
      if (drawerSub) drawerSub.textContent = example ? '复制示例，确认后保存到你的工作区。' : '只需填写事项名称。';

      drawerBody.innerHTML =
        '<form class="edit-form" id="edit-form">' +
          '<div class="edit-field">' +
            '<label for="edit-title">事项名称</label>' +
            '<input id="edit-title" name="title" type="text" maxlength="80" placeholder="例如：整理报告" value="' + api.esc(example?.title || '') + '" required autofocus>' +
          '</div>' +
          '<div class="edit-field">' +
            '<label for="edit-place">地点</label>' +
            '<input id="edit-place" name="place" type="text" maxlength="80" value="' + api.esc(example?.place || '') + '">' +
          '</div>' +
          '<div class="edit-field"><label for="edit-remark">备注</label><textarea id="edit-remark" maxlength="400" rows="2">' +
            api.esc(example?.remark || '') + '</textarea></div>' +
          editWhenFieldsHtml(example ? timingForEditor(example) : {}) +
          '<div class="edit-field"><label>所属对象（最多 2 个）</label>' +
            '<div class="obj-multi" id="edit-objects">' + api.objCheckboxes(objectId ? [objectId] : []) + '</div></div>' +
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
      api.closePanelsExcept('drawer');
      drawer.classList.add('is-open');
      syncAdvanceReminder('edit');
      setTimeout(function () { var t = api.$('#edit-title'); if (t) t.focus(); }, 130);
    }

    /* 创建：读表单 → addBlock → 重渲染 */
    function createBlockFromForm() {
      var titleEl = api.$('#edit-title');
      var placeEl = api.$('#edit-place');
      var errEl = api.$('#edit-error');
      if (!titleEl) return;

      var title = (titleEl.value || '').trim();
      if (!title) {
        if (errEl) { errEl.textContent = '标题不能为空'; errEl.hidden = false; }
        titleEl.focus();
        return;
      }

      var when = readEditWhen();
      var timeError = editWhenError(when);
      if (timeError) {
        if (errEl) { errEl.textContent = timeError; errEl.hidden = false; }
        var endEl = api.$('#edit-end');
        if (endEl) endEl.focus();
        return;
      }

      try {
        api.addBlock({
          title: title,
          place: (placeEl && placeEl.value || '').trim(),
          remark: api.$('#edit-remark').value.trim(),
          date: when.date,
          start: when.start,
          end: when.end,
          kind: when.category || when.kind,
          itemTiming: when.itemTiming,
          allDayDeadline: when.allDayDeadline,
          remindBefore: when.remindBefore,
          objectIds: api.readObjChecks()
        });
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        return;
      }
      closeEditor();
      api.showToast('已创建：' + title.slice(0, 16));
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-create-block]')) { createBlockFromForm(); return; }

      var t = e.target.closest('[data-quick-add]');
      if (!t) return;
      e.preventDefault();
      // 若当前有对象筛选，新事项默认挂到该对象
      openNewItem(api.activeObj || null);
    });

    /* ---------- 录入：回车即存，默认无对象 ---------- */
    var captureForm = api.$('#capture-form');
    var captureInput = api.$('#capture-input');
    var captureResult = api.$('#capture-result');
    var captureResultText = api.$('#capture-result-text');
    var captureError = api.$('#capture-error');
    var captureSubmit = api.$('.capture-submit', captureForm);
    var captureLastId = null;
    var captureUndo = null;

    function showCaptureResult(block) {
      captureLastId = block.id;
      captureUndo = api.undoStack[api.undoStack.length - 1];
      if (!captureResult || !captureResultText) return;
      captureResultText.textContent = '已保存到待安排';
      captureResult.hidden = false;
    }

    function hideCaptureResult() {
      captureLastId = null;
      captureUndo = null;
      if (captureResult) captureResult.hidden = true;
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-capture-edit]')) {
        if (captureLastId) openEditor(captureLastId);
        return;
      }
      if (e.target.closest('[data-capture-undo]')) {
        var index = api.undoStack.indexOf(captureUndo);
        if (!captureLastId || index < 0) { hideCaptureResult(); return; }
        try { captureUndo.undo(); } catch (error) { api.showToast('撤销失败：' + error.message); return; }
        api.undoStack.splice(index, 1);
        api.paintUndoHint();
        hideCaptureResult();
        api.refreshAfterBlockChange();
        api.showToast('已撤销这条记录');
      }
    });

    if (captureForm) {
      function syncCaptureSubmit() { captureSubmit.disabled = !captureInput.value.trim(); }
      captureInput.addEventListener('input', function () {
        syncCaptureSubmit();
        captureError.hidden = true;
      });
      captureInput.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        if (captureInput.value.trim()) captureForm.requestSubmit();
      });
      window.addEventListener('pageshow', syncCaptureSubmit);
      captureForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var title = (captureInput.value || '').trim();
        if (!title) { captureInput.focus(); return; }

        if (!api.requireWorkspaceAccount(function () {
          captureInput.value = title;
          syncCaptureSubmit();
          captureInput.focus();
        })) return;
        var block;
        try {
          block = api.addBlock({ title: title, itemTiming: {} });
        } catch (error) {
          captureError.textContent = error.message;
          captureError.hidden = false;
          return;
        }

        captureInput.value = '';
        captureError.hidden = true;
        syncCaptureSubmit();
        showCaptureResult(block);
        highlightBlock(block.id);
      });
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
      var block = api.store.blocks.filter(function (b) { return b.id === blockId; })[0];
      if (!block) return;
      if (!api.requireWorkspaceAccount(function () { openNewItem('', block); })) return;
      if (block.sourceNoticeId && !block.noticeKind) { api.openHomeworkDetail(block); return; }
      editingId = blockId;

      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = '编辑事项';
      if (drawerSub) drawerSub.textContent = '改完点保存，原记录 ID 不变';

      // 时间用 HH:MM，转成 input[type=time] 可用的值
      var startStr = block.allDayDeadline ? '' : api.fmtTime(block.start);
      var endStr = api.fmtTime(block.end);
      var objIds = Array.isArray(block.objectIds) ? block.objectIds.slice()
        : (block.objectId ? [block.objectId] : []);

      drawerBody.innerHTML =
        '<form class="edit-form" id="edit-form" data-command-record="' + api.esc(block.id) + '">' +
          '<div class="edit-field">' +
            '<label for="edit-title">事项名称</label>' +
            '<input id="edit-title" name="title" type="text" maxlength="80" value="' + api.esc(block.title) + '" required>' +
          '</div>' +
          '<div class="edit-field">' +
            '<label for="edit-place">地点</label>' +
            '<input id="edit-place" name="place" type="text" maxlength="80" value="' + api.esc(block.place || '') + '">' +
          '</div>' +
          '<div class="edit-field"><label for="edit-remark">备注</label><textarea id="edit-remark" maxlength="400" rows="2">' + api.esc(block.remark || '') + '</textarea></div>' +
          editWhenFieldsHtml(!api.isExamSession(block) ? timingForEditor(block) : {
            date: api.blockDate(block),
            kind: api.isExamSession(block) ? 'exam' : (block.kind || 'life'),
            lockKind: api.isExamSession(block),
            start: startStr,
            end: endStr,
            remindBefore: block.remindBefore || 0
          }) +
          '<div class="edit-field"><label>所属对象（最多 2 个）</label>' +
            '<div class="obj-multi" id="edit-objects">' + api.objCheckboxes(objIds) + '</div></div>' +
          '<p class="edit-hint">所属对象可以留空。留空就是一条独立记录，之后随时能归到某件事下面。</p>' +
          api.noticeQuote(api.noticeById(block.sourceNoticeId), '原通知') +
          (block.sourceText ? '<details><summary>助手原文</summary><p class="edit-hint">' + api.esc(block.sourceText) + '</p></details>' : '') +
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

      api.closePanelsExcept('drawer');
      drawer.classList.add('is-open');
      syncAdvanceReminder('edit');
    }

    function timingForEditor(block) {
      if (block.itemTiming) return { ...block.itemTiming, category: block.category, remindBefore: block.remindBefore };
      var deadline = block.kind === 'deadline';
      return {
        category: deadline ? '' : block.kind,
        deadlineDate: deadline ? api.blockDate(block) : '',
        deadlineTime: deadline && !block.allDayDeadline ? api.fmtTime(block.start) : '',
        date: deadline ? block.execution?.date : api.blockDate(block),
        start: deadline ? (block.execution ? api.fmtTime(block.execution.start) : '') : api.fmtTime(block.start),
        end: deadline ? (block.execution ? api.fmtTime(block.execution.end) : '') : api.fmtTime(block.end),
        remindBefore: block.remindBefore
      };
    }



    function saveEditor() {
      if (!editingId) return;
      var block = api.store.blocks.filter(function (b) { return b.id === editingId; })[0];
      if (!block) return;

      var titleEl = api.$('#edit-title');
      var placeEl = api.$('#edit-place');
      var errEl = api.$('#edit-error');

      var title = (titleEl.value || '').trim();
      if (!title) {
        errEl.textContent = '标题不能为空';
        errEl.hidden = false;
        titleEl.focus();
        return;
      }

      var when = readEditWhen();
      var linkedSession = api.isExamSession(block);
      if (linkedSession) {
        when.kind = 'exam';
        when.allDayDeadline = false;
        when.start = api.readTime(api.$('#edit-start').value, -1);
        when.end = api.readTime(api.$('#edit-end').value, -1);
      }
      var timeError = editWhenError(when);
      var exam = linkedSession ? api.findExam(block.examId) : null;
      if (!timeError && exam && when.date !== api.blockDate(block) && when.date >= exam.date) {
        timeError = '复习段日期须早于考试日。';
      }
      if (timeError) {
        errEl.textContent = timeError;
        errEl.hidden = false;
        var endEl = api.$('#edit-end');
        if (endEl) endEl.focus();
        return;
      }

      var patch = {
        title: title.slice(0, 80),
        place: (placeEl.value || '').trim().slice(0, 80),
        remark: api.$('#edit-remark').value.trim() || undefined,
        date: when.date,
        day: api.weekdayOfISO(when.date),
        start: when.start,
        end: when.end,
        kind: when.kind,
        allDayDeadline: when.allDayDeadline || undefined,
        remindBefore: when.remindBefore || undefined,
        alarm: when.remindBefore ? true : undefined,
        objectIds: undefined,
        objectId: undefined
      };
      if (when.itemTiming) Object.assign(patch, api.itemTimingPatch(when.itemTiming, when.category));
      var ids = api.readObjChecks();
      if (ids.length) {
        patch.objectIds = ids;
        patch.objectId = ids[0];
      }
      try {
        api.mutateRecord('blocks', block.id, { patch: patch }, (linkedSession ? '编辑复习段：' : '编辑事项：') + title.slice(0, 12), 8000);
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        return;
      }
      closeEditor();
      api.showToast(linkedSession ? '已保存复习段' : '已保存');
    }

    function deleteBlock() {
      if (!editingId) return;
      var idx = -1;
      for (var i = 0; i < api.store.blocks.length; i++) {
        if (api.store.blocks[i].id === editingId) { idx = i; break; }
      }
      if (idx < 0) return;
      var removed = api.store.blocks[idx];
      if (!api.commit('blocks', function () { api.store.blocks.splice(idx, 1); })) return;
      closeEditor();
      api.refreshAfterBlockChange();
      api.showToast('已删除「' + removed.title.slice(0, 12) + '」');
      return removed;
    }

    function closeEditor() {
      api.discardCommandPreview();
      api.setHomeworkFlow(null);
      editingId = null;
      api.setEditingCostId(null);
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
          api.openCourseEditorV2(li2.dataset.block);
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
      if (e.target.closest('[data-delete-block]')) { api.deleteBlock(); return; }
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
        api.$$('.tl-card.is-done').forEach(function (c) {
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
        try { api.showToast(api.toggleBlockDone(id) ? '已完成' : '已恢复'); }
        catch (error) { api.showToast(error.message); }
      }
    });



    return {
      openEditor: openEditor,
      closeEditor: closeEditor,
      openNewItem: openNewItem,
      createBlockFromForm: createBlockFromForm,
      saveEditor: saveEditor,
      deleteBlock: deleteBlock,
      getEditingId: function () { return editingId; },
      advanceReminderFields: advanceReminderFields,
      advanceReminderLabel: advanceReminderLabel,
      readAdvanceReminder: readAdvanceReminder,
      syncAdvanceReminder: syncAdvanceReminder,
      editWhenFieldsHtml: editWhenFieldsHtml,
      readEditWhen: readEditWhen,
      editWhenError: editWhenError,
      kindOptionsHtml: kindOptionsHtml,
      syncCaptureResult: function () {
        if (captureLastId && !api.findBlock(captureLastId)) hideCaptureResult();
      },
    };
  }

  window.JWAppEntries = { install: install };
})();
