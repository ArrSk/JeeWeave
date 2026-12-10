/**
 * 收件箱与作业整理（从 app.js 迁出）。
 *
 * 收件列表、原文抽屉、整理/改期/安排时段与确认流程留在模块内；
 * 作业草稿状态由 app.js 持有，功能开关读取 app.js 的公开能力。
 */
(function () {
  'use strict';

  function create(api) {
    var helpKey = 'jeeweave.inbox-help.seen';
    var helpVisible = !api.practice;
    if (helpVisible) {
      try { helpVisible = localStorage.getItem(helpKey) !== '1'; } catch { /* Keep the local hint usable. */ }
    }

    function renderHelp() {
      var available = api.store.inbox.length > 0 && !api.practice;
      api.$('#inbox-help').hidden = !available || !helpVisible;
      api.$('[data-inbox-help]').hidden = !available;
      api.$('[data-inbox-help]').setAttribute('aria-expanded', String(helpVisible));
      api.$('[data-inbox-help]').setAttribute('aria-controls', 'inbox-help');
    }

    function showHelp(visible) {
      helpVisible = visible;
      if (!visible) {
        try { localStorage.setItem(helpKey, '1'); } catch { /* Dismissed for this session. */ }
      }
      renderHelp();
    }

    function noticeById(id) {
      return api.store.inbox.find(function (entry) { return entry.id === id; });
    }

    function homeworkById(id) {
      return api.store.blocks.find(function (block) { return block.id === id && block.sourceNoticeId && !block.noticeKind; });
    }

    function noticeItemLabel(block) {
      if (block.createdBy === 'assistant-text' && block.kind === 'deadline') return '截止事项';
      return block.noticeKind ? (block.kind === 'deadline' ? '提醒' : '日程') : '作业';
    }

    function suggestNoticeKind(entry) {
      if (entry.id === 'homework-demo-original') return 'homework';
      if (/\d{1,2}[:：]\d{2}\s*[-–—～~至到]\s*\d{1,2}[:：]\d{2}/.test(entry.text)) return 'schedule';
      if (/截止|到期|提醒|记得|前\s*(?:提交|交|归还)/.test(entry.text)) return 'reminder';
      if (/会议|开会|面试|上课/.test(entry.text) && /\d{1,2}[:：]\d{2}/.test(entry.text)) return 'schedule';
      return '';
    }

    function homeworkForNotice(id) {
      return api.store.blocks.find(function (block) {
        return block.sourceNoticeId === id || (block.rescheduleNoticeIds || []).indexOf(id) !== -1;
      });
    }

    function pendingInboxCount() {
      return api.store.inbox.filter(function (entry) { return !homeworkForNotice(entry.id); }).length;
    }

    function noticeQuote(entry, label) {
      if (!entry) return '';
      return '<div class="edit-field"><span class="field-label">' + label + '</span>' +
        '<div class="field-box">' + api.esc(entry.text) + '</div>' +
        (entry.meta ? '<p class="edit-hint">' + api.esc(entry.meta) + '</p>' : '') + '</div>';
    }

    // 每次调用只提交一个意图，撤销也只反转这个意图写入的字段。
    function runHomeworkCommand(command) {
      var current = homeworkById(command.id);
      var notice = command.noticeId && noticeById(command.noticeId);
      if (command.expectedNotice !== undefined) {
        if (!api.assistantCanCreateHomework()) throw Error('功能已关闭，请重新打开后再整理。');
        if (!notice || JSON.stringify(notice) !== command.expectedNotice) throw Error('原通知已变化，请重新打开草稿。');
        if (homeworkForNotice(notice.id)) throw Error('这条通知已有关联，请在收件箱查看原记录。');
      }
      if (command.noticeId && (!notice || homeworkForNotice(command.noticeId))) return null;
      var changed, fields, label;
      var course;
      if (command.type === 'create') {
        var kind = command.noticeKind;
        course = kind === 'homework' && api.homeworkCourseChoices()[command.objectId];
        if (!notice || !api.isValidISODate(command.date) || !command.title ||
            ['homework', 'schedule', 'reminder'].indexOf(kind) < 0 ||
            (kind === 'homework' && !course)) return null;
        if (kind === 'schedule' && (!Number.isInteger(command.start) || !Number.isInteger(command.end) ||
            command.start < 0 || command.end >= 1440 || command.end <= command.start)) return null;
        if (kind !== 'schedule' && command.start !== null &&
            (!Number.isInteger(command.start) || command.start < 0 || command.start >= 1440)) return null;
        var allDay = kind !== 'schedule' && command.start === null;
        changed = {
          id: (kind === 'homework' ? 'homework-' : 'notice-') + notice.id,
          kind: kind === 'schedule' ? 'life' : 'deadline', title: command.title,
          date: command.date, day: api.weekdayOfISO(command.date),
          start: allDay ? 1439 : command.start, end: kind === 'schedule' ? command.end : (allDay ? 1439 : command.start),
          sourceNoticeId: notice.id, done: false
        };
        if (allDay) changed.allDayDeadline = true;
        if (!allDay && command.remindBefore > 0) {
          changed.remindBefore = command.remindBefore;
          changed.alarm = true;
        }
        if (course || (command.objectId && api.OBJECTS[command.objectId])) changed.objectId = command.objectId;
        if (kind !== 'homework') changed.noticeKind = kind;
        if (api.store.blocks.some(function (b) { return b.id === changed.id; })) return null;
        label = '已保存' + noticeItemLabel(changed) + '：';
      } else {
        if (!current) return null;
        if (command.type === 'deadline') {
          var oldTime = current.allDayDeadline ? null : current.start;
          if (!api.isValidISODate(command.date) ||
              (command.start !== null && (!Number.isInteger(command.start) || command.start < 0 || command.start >= 1440)) ||
              (command.date === current.date && command.start === oldTime)) return null;
          fields = { date: command.date, day: api.weekdayOfISO(command.date) };
          if (command.start !== oldTime) {
            fields.allDayDeadline = command.start === null;
            fields.start = fields.end = command.start === null ? 1439 : command.start;
            if (command.start === null) fields.remindBefore = fields.alarm = undefined;
          }
          if (notice) fields.rescheduleNoticeIds = (current.rescheduleNoticeIds || []).concat(notice.id);
          label = '已改截止：';
        } else if (command.type === 'schedule') {
          var execution = command.execution;
          if (!execution || !api.isValidISODate(execution.date) ||
              !Number.isInteger(execution.start) || !Number.isInteger(execution.end) ||
              execution.start < 0 || execution.end >= 1440 || execution.end <= execution.start) return null;
          fields = { execution: execution };
          label = '已安排时间：';
        } else return null;
      }
      var record = current || changed;
      var change = current ? { patch: fields, expected: command.expected } : { create: changed, courseId: course && course.courseId };
      return api.mutateRecord('blocks', record.id, change, label + record.title, 8000);
    }

    function homeworkFooter(action, submit) {
      return '<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-close-edit>取消</button>' +
        '<button type="' + (submit ? 'submit' : 'button') + '" class="btn btn-primary btn-sm" ' +
        (submit ? 'form="homework-form"' : 'data-homework-confirm') + '>' + action + '</button>';
    }

    function openHomeworkForm(type, notice, target, assistant) {
      var candidates = [];
      if (type === 'deadline' && !target) {
        candidates = api.store.blocks.filter(function (b) { return b.sourceNoticeId && !b.done; });
        if (!candidates.length) {
          api.showToast('先从原通知记下作业，再回来改期');
          return;
        }
        if (notice.objectId) candidates.sort(function (a, b) {
          return Number(b.objectId === notice.objectId) - Number(a.objectId === notice.objectId);
        });
      }
      api.closeEditor();
      api.setHomeworkFlow({ type: type, noticeId: notice && notice.id, target: target || null,
        assistant: !!assistant, expectedNotice: assistant ? JSON.stringify(notice) : undefined });
      var date = target ? target.date : '';
      var body = '<form class="edit-form" id="homework-form" data-command-mode="' + type + '" data-command-record="' + api.esc(target?.id || '') + '">' + noticeQuote(notice, type === 'deadline' ? '改期通知' : '原通知');
      if (type === 'create') {
        var sample = notice.id === 'homework-demo-original';
        var suggestedDate = (notice.text.match(/\b\d{4}-\d{2}-\d{2}\b/) || [])[0];
        var times = (notice.text.match(/\d{1,2}[:：]\d{2}/g) || []).map(function (time) {
          var minutes = api.readTime(time.replace('：', ':'), -1);
          return minutes >= 0 && minutes < 1440 ? api.fmtTime(minutes) : '';
        });
        date = assistant ? assistant.date : (sample ? '2026-11-13' : (api.isValidISODate(suggestedDate) ? suggestedDate : ''));
        var suggested = assistant ? 'homework' : suggestNoticeKind(notice);
        body += '<div class="edit-field"><label for="notice-kind">整理成什么</label><select id="notice-kind" required>' +
          '<option value="" disabled' + (suggested ? '' : ' selected') + '>请选择整理类型</option>' +
          [['schedule', '日程'], ['reminder', '提醒'], ['homework', '作业']].map(function (pair) {
            return '<option value="' + pair[0] + '"' + (pair[0] === suggested ? ' selected' : '') + '>' + pair[1] + '</option>';
          }).join('') + '</select></div>' +
          '<div class="edit-field"><label for="homework-title">名称</label>' +
          '<input id="homework-title" maxlength="80" required value="' + api.esc(sample ? '大学英语写作提纲' : notice.text.slice(0, 80)) + '"></div>' +
          api.objectPicker('homework-course', '关联对象（选填）', assistant ? assistant.objectId : notice.objectId) +
          '<div class="edit-row2" id="notice-schedule" hidden>' +
          '<div class="edit-field"><label for="notice-start">开始时间</label><input id="notice-start" type="time" value="' +
          (suggested === 'schedule' ? times[0] || '' : '') + '"></div>' +
          '<div class="edit-field"><label for="notice-end">结束时间</label><input id="notice-end" type="time" value="' +
          (suggested === 'schedule' ? times[1] || '' : '') + '"></div></div>';
      } else if (!target) {
        if (notice.id === 'homework-demo-reschedule') date = '2026-11-15';
        body += '<div class="edit-field"><label for="homework-target">要改哪条作业</label>' +
          '<select id="homework-target" required><option value="">请选择原作业</option>' +
          candidates.map(function (b) {
            return '<option value="' + api.esc(b.id) + '">' + api.esc(b.title + ' · ' +
              (api.objNameOf(b.objectId) || '无归属') + ' · ' + api.dateLabel(b.date) + ' 截止') + '</option>';
          }).join('') + '</select></div>';
      }
      if (type === 'schedule') {
        var slot = target.execution;
        date = slot ? slot.date : api.DEMO_ISO;
        body += '<div class="edit-row2"><div class="edit-field"><label for="homework-start">开始</label>' +
          '<input id="homework-start" type="time" required value="' + (slot ? api.fmtTime(slot.start) : '') + '"></div>' +
          '<div class="edit-field"><label for="homework-end">结束</label>' +
          '<input id="homework-end" type="time" required value="' + (slot ? api.fmtTime(slot.end) : '') + '"></div></div>';
      }
      if (type !== 'schedule') {
        var time = assistant ? assistant.time : target && !target.allDayDeadline ? api.fmtTime(target.start) :
          (type === 'create' && suggested === 'reminder' && times.length === 1 ? times[0] : '');
        body += '<div class="edit-field" id="notice-deadline"><label for="notice-time">截止时间（选填）</label>' +
          '<input id="notice-time" type="time" value="' + time + '"><p class="edit-hint">留空则只记录截止日期。</p></div>';
      }
      body += '<div class="edit-field"><label for="homework-date">' +
        (type === 'schedule' ? '哪天做' : '截止日期') + '</label><input id="homework-date" type="date" required value="' +
        api.esc(date) + '"></div>' + (type === 'create' ? api.advanceReminderFields('notice', 0) : '') +
        '<p class="edit-error" id="homework-error" role="alert" hidden></p></form>';
      api.openFormDrawer(assistant ? '从群通知记作业' : (type === 'create' ? '整理收件' : (type === 'deadline' ? '改截止' : '安排作业时间')),
        type === 'schedule' ? '只改执行时段，截止日期照旧' : (type === 'deadline' ? '核对原作业，再确认新的截止' : '保存后仍可回查原通知'),
        body, homeworkFooter(type === 'deadline' ? '核对改期' : (type === 'create' ? '确认保存' : '保存时段'), true));
      if (type === 'create') {
        syncNoticeFields();
        if (assistant) api.$('#notice-kind').disabled = true;
      }
    }

    function syncNoticeFields() {
      var kind = api.$('#notice-kind').value;
      var schedule = kind === 'schedule';
      api.$('#notice-schedule').hidden = !schedule;
      api.$('#notice-deadline').hidden = schedule || !kind;
      api.$('#notice-start').required = schedule;
      api.$('#notice-end').required = schedule;
      api.$('label[for="homework-date"]').textContent = schedule ? '日程日期' : '截止日期';
      var object = api.$('#homework-course');
      var selected = object.value;
      var coursesOnly = kind === 'homework';
      api.$('#homework-course-label').textContent = coursesOnly ? '所属课程（必选）' : '关联对象（选填）';
      var choices = coursesOnly ? api.homeworkCourseChoices() : api.OBJECTS;
      object.innerHTML = api.objSelectOptions(selected, null, choices);
      object.nextElementSibling.innerHTML = api.objCheckboxes([object.value], null, choices);
      api.syncAdvanceReminder('notice');
    }

    document.addEventListener('change', function (e) {
      if (e.target.id === 'notice-kind') syncNoticeFields();
      if (e.target.id === 'homework-target') {
        var target = homeworkById(e.target.value);
        api.$('#notice-time').value = target && !target.allDayDeadline ? api.fmtTime(target.start) : '';
      }
    });

    function openHomeworkDetail(block) {
      api.closeEditor();
      var slot = block.execution;
      var body = '<div class="edit-form">' +
        '<div class="edit-field"><span class="field-label">截止</span><p class="field-value">' +
        api.esc(block.date + (block.allDayDeadline ? '' : ' ' + api.fmtTime(block.start)) + ' · ' +
          (api.objNameOf(block.objectId) || '未关联课程')) + '</p></div>' +
        '<div class="edit-field"><span class="field-label">执行时段</span><p class="field-value">' +
        (slot ? api.esc(slot.date + ' · ' + api.fmtTime(slot.start) + '–' + api.fmtTime(slot.end)) : '尚未安排') + '</p></div>' +
        (block.remindBefore > 0 ? '<p class="edit-hint">' + api.esc(api.advanceReminderLabel(block.remindBefore)) + '</p>' : '') +
        noticeQuote(noticeById(block.sourceNoticeId), '原通知') +
        (helpVisible ? '<p class="edit-hint">可以在所属课程下找到这份作业。点下方「安排时间」可单独排执行时段。</p>' : '') +
        (block.rescheduleNoticeIds || []).map(function (id) {
          return noticeQuote(noticeById(id), '改期通知');
        }).join('') + '</div>';
      api.openFormDrawer(block.title, '作业 · ' + (block.done ? '已完成' : '待完成'), body,
        '<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-close-edit>关闭</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-homework-schedule="' + api.esc(block.id) + '">' +
        (slot ? '调整时段' : '安排时间') + '</button>' +
        '<button type="button" class="btn btn-primary btn-sm" data-homework-edit="' + api.esc(block.id) + '">改截止</button>');
    }

    function finishHomework(command, errorBox) {
      var block;
      try {
        block = runHomeworkCommand(command);
        if (!block) throw Error(api.lastSaveError || '记录未保存，请重新核对');
      } catch (error) {
        if (errorBox) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
        } else api.showToast(error.message);
        return;
      }
      if (api.homeworkFlow && api.homeworkFlow.assistant) api.restoreAssistantView();
      api.openEditor(block.id);
      api.showToast(command.type === 'create' ? '已保存' + noticeItemLabel(block) : (command.type === 'deadline' ? '已改截止' : '已安排时间'));
    }

    document.addEventListener('submit', function (e) {
      if (e.target.id !== 'homework-form' || !api.homeworkFlow) return;
      e.preventDefault();
      var flow = api.homeworkFlow;
      var date = api.$('#homework-date').value;
      var target = flow.target || homeworkById(api.$('#homework-target') && api.$('#homework-target').value);
      var error = api.$('#homework-error');
      var command = { type: flow.type, noticeId: flow.noticeId, date: date, expectedNotice: flow.expectedNotice };
      var timeInput = api.$('#notice-time');
      if (timeInput) command.start = timeInput.value ? api.readTime(timeInput.value, -1) : null;
      var problem = '';
      if (!api.isValidISODate(date)) problem = '请选择有效日期';
      else if (flow.type === 'create') {
        command.noticeKind = api.$('#notice-kind').value;
        command.title = api.$('#homework-title').value.trim();
        command.objectId = api.$('#homework-course').value;
        if (!command.title || !command.noticeKind) problem = '请填写名称并选择类型';
        else if (command.noticeKind === 'homework' && !command.objectId) problem = '请选择课程';
        else if (command.noticeKind === 'schedule') {
          command.start = api.readTime(api.$('#notice-start').value, -1);
          command.end = api.readTime(api.$('#notice-end').value, -1);
          if (command.start < 0 || command.end <= command.start) problem = '结束时间要晚于开始时间';
        }
        command.remindBefore = api.readAdvanceReminder('notice');
        if (command.remindBefore === null) problem = '请输入有效的提前提醒时间';
      } else if (!target) problem = '请选择要修改的作业';
      else if (flow.type === 'schedule') {
        command.execution = { date: date, start: api.readTime(api.$('#homework-start').value, -1), end: api.readTime(api.$('#homework-end').value, -1) };
        if (command.execution.start < 0 || command.execution.end <= command.execution.start) problem = '结束时间要晚于开始时间';
      } else if (date === target.date && command.start === (target.allDayDeadline ? null : target.start)) {
        problem = '新截止与原截止相同';
      }
      if (problem) {
        error.textContent = problem;
        error.hidden = false;
        return;
      }
      if (target) {
        command.id = target.id;
        command.expected = JSON.stringify(target);
      }
      if (flow.type !== 'deadline') { finishHomework(command, error); return; }
      api.setHomeworkFlow({ command: command, assistant: flow.assistant });
      api.openFormDrawer('确认修改截止', target.title + ' · ' + (api.objNameOf(target.objectId) || '未关联课程'),
        '<div class="edit-form"><div class="field-box">' +
        api.esc(target.date + (target.allDayDeadline ? '' : ' ' + api.fmtTime(target.start)) + ' → ' +
          date + (command.start === null ? '' : ' ' + api.fmtTime(command.start))) + '</div>' +
        '<p class="edit-hint">执行时段和原通知照旧。</p>' +
        '<p id="homework-confirm-error" class="edit-error" role="alert" hidden></p></div>', homeworkFooter('确认改期', false));
    });

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-inbox-help]')) { showHelp(!helpVisible); return; }
      if (e.target.closest('[data-inbox-help-dismiss]')) { showHelp(false); api.$('[data-inbox-help]').focus(); return; }
      var button = e.target.closest('[data-to-item], [data-homework-reschedule], [data-homework-edit], [data-homework-schedule], [data-homework-confirm]');
      if (!button) return;
      if (button.hasAttribute('data-homework-confirm')) {
        if (api.homeworkFlow && api.homeworkFlow.command) {
          finishHomework(api.homeworkFlow.command, api.$('#homework-confirm-error'));
        }
        return;
      }
      var entry = noticeById(button.dataset.toItem || button.dataset.homeworkReschedule);
      if (entry) {
        openHomeworkForm(button.dataset.toItem ? 'create' : 'deadline', entry, null);
        return;
      }
      var target = homeworkById(button.dataset.homeworkEdit || button.dataset.homeworkSchedule);
      if (target) openHomeworkForm(button.dataset.homeworkEdit ? 'deadline' : 'schedule', null, target);
    });

    function renderInbox() {
      var host = api.$('#inbox-body');
      if (!host) return;

      var list = api.store.inbox;
      api.$('#inbox-layout').toggleAttribute('data-empty', !list.length);
      api.$('#inbox-empty').hidden = Boolean(list.length);
      host.hidden = !list.length;
      renderHelp();
      var counts = Object.create(null);
      list.forEach(function (item) {
        var key = Object.hasOwn(api.SOURCE_META, item.source) ? item.source : 'note';
        counts[key] = (counts[key] || 0) + 1;
      });
      api.$('#inbox-source-total').textContent = '全部收件 · ' + list.length + ' 条';
      api.$('#inbox-sources').innerHTML = Object.entries(counts).sort(function (a, b) { return b[1] - a[1]; })
        .map(function (entry) {
          var meta = api.SOURCE_META[entry[0]];
          return '<div class="cat-row" style="--c:' + meta.color + '"><i></i><span class="nm">' + meta.label +
            '</span><span class="amt">' + entry[1] + '</span><span class="pct">' +
            Math.round(entry[1] * 100 / list.length) + '%</span></div>';
        }).join('') || '<p class="edit-hint">还没有收件。</p>';
      var cnt = api.$('#inbox-count');
      if (cnt) cnt.textContent = pendingInboxCount() + ' 条待关联';
      api.syncNavBadges();

      if (!list.length) {
        host.replaceChildren();
        api.applyScope();
        return;
      }

      host.innerHTML = list.map(function (item) {
        var src = api.SOURCE_META[item.source] || api.SOURCE_META.note;
        var linked = homeworkForNotice(item.id);
        var objName = item.objectId && api.OBJECTS[item.objectId] ? api.OBJECTS[item.objectId].name : '';
        return '<div class="row is-clickable" data-inbox-item="' + api.esc(item.id) + '" data-belong="' + api.esc(item.objectId || '') + '" style="--c:' + src.color + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body">' +
            '<p class="row-title">' + api.esc(item.text) + '</p>' +
            (item.meta ? '<p class="row-desc">' + api.esc(item.meta) + '</p>' : '') +
            '<p class="row-meta">' +
              '<span class="tag">' + src.label + '</span>' +
              (objName ? '<span class="tag colored" style="--c:' + api.OBJECTS[item.objectId].color + '">' + api.esc(objName) + '</span>' : '') +
              (linked ? '<span class="tag">已关联' + noticeItemLabel(linked) + '</span>' : '') +
            '</p>' +
          '</div>' +
        '</div>';
      }).join('');

      api.applyScope();
    }

    // 点收件条目：显示原文
    document.addEventListener('click', function (e) {
      var item = e.target.closest('[data-inbox-item]');
      if (!item) return;
      var id = item.dataset.inboxItem;
      var entry = api.store.inbox.filter(function (x) { return x.id === id; })[0];
      if (!entry) return;
      var src = api.SOURCE_META[entry.source] || api.SOURCE_META.note;
      openRawDrawer(entry, src);
    });

    function openRawDrawer(entry, src) {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = entry.text;
      if (drawerSub) drawerSub.textContent = '收件 · ' + src.label;

      var linked = homeworkForNotice(entry.id);
      var fromModel = api.store.blocks.filter(function (record) {
        return record.createdBy === 'assistant-text' && record.sourceNoticeId === entry.id;
      });
      drawerBody.innerHTML =
        '<div class="edit-form"' + (entry.source === 'chat' ? ' data-assistant-source="' + api.esc(entry.id) + '"' : '') + '>' +
          '<div class="edit-field">' +
            '<label>原文</label>' +
            '<div class="field-box field-box-note" >' +
              api.esc(entry.text) +
            '</div>' +
          '</div>' +
          (entry.meta ? '<div class="edit-field"><label>来源</label><p class="edit-hint">' + api.esc(entry.meta) + '</p></div>' : '') +
          (fromModel.length ? '<div class="edit-field"><span class="field-label">从这条原文整理出的事项</span>' +
            fromModel.map(function (record) {
              return '<button class="btn btn-ghost btn-sm" type="button" data-task-open="' + api.esc(record.id) + '">' +
                api.esc(record.title) + '</button>';
            }).join('') + '</div>' : helpVisible ? '<p class="edit-hint">' +
            (linked ? '这条原文已经整理，点下方按钮查看对应记录。' :
              '核对原文后，点下方「整理收件」选择作业、日程或提醒。') + '</p>' : '') +
        '</div>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML =
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>' +
          (fromModel.length ? '' : linked
            ? '<button class="btn btn-primary btn-sm" type="button" data-task-open="' + api.esc(linked.id) + '">查看' + noticeItemLabel(linked) + '</button>'
            : '<button class="btn btn-ghost btn-sm" type="button" data-homework-reschedule="' + api.esc(entry.id) + '">用作改期</button>' +
              '<button class="btn btn-primary btn-sm" type="button" data-to-item="' + api.esc(entry.id) + '">整理收件</button>');
      }

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
    }

    return {
      renderInbox: renderInbox,
      openRawDrawer: openRawDrawer,
      pendingInboxCount: pendingInboxCount,
      homeworkForNotice: homeworkForNotice,
      noticeItemLabel: noticeItemLabel,
      openHomeworkForm: openHomeworkForm,
      openHomeworkDetail: openHomeworkDetail,
      noticeById: noticeById,
      noticeQuote: noticeQuote,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.inbox = create;
})();
