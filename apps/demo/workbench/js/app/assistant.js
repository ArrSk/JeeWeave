(function () {
  'use strict';

  // 助手停靠：示例、输入解析、群通知/作业选择与命令预览入口。
  function install(api) {
    var $ = api.$;
    var drawer = $('#drawer');

    /* ============================================================
       11. 助手停靠
       ============================================================ */
    var dock = $('#dock');
    var assistantForm = $('#assistant-form');
    var assistantInput = $('#assistant-input');
    var assistantResult = $('#assistant-result');
    var assistantStatus = $('#assistant-status');
    var assistantChoices = $('#assistant-choices');
    var assistantDraft = null;
    var pendingSchedule = null;
    var assistantNoticeId = '';
    var originView = '';
    var ASSISTANT_EXAMPLE = '把写作提纲的截止改到周五';
    var DATE_TOKEN = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s*月\s*\d{1,2}\s*[日号]|\d{1,2}[.．]\d{1,2}|(?:本|这|下下|下)?(?:周|星期)[一二三四五六日天]|今天|明天|后天)`;
    var textSection = $('#assistant-text');
    var textReview = $('#assistant-text-review');
    var textStatus = $('#assistant-text-status');
    var textModeButton = $('[data-assistant-mode]');
    var manual = $('[data-assistant-manual]');
    var reset = $('[data-assistant-text-reset]');
    var resetConfirm = $('[data-assistant-reset-confirm]');
    var keepDraft = $('[data-assistant-keep]');
    var modelHint = $('[data-assistant-model-hint]');
    var modelEdit = $('[data-assistant-model-edit]');
    var send = assistantForm.querySelector('[type="submit"]');
    var configuration = $('#assistant-configuration');
    var configurationStatus = $('#assistant-configuration-status');
    var selectedModel = '';
    var remoteController = null;
    var consent = $('#assistant-model-consent');
    var confirmDownload = $('[data-assistant-download]');
    var pendingDownload = null;
    var textOrigin = 'model';
    var textMode = false;
    var modelMode = false;
    var textSource = '';
    var textItems = [];
    var worker = null;
    var job = null;
    var workerTimeout;
    var practicePanel = $('#assistant-practice');
    var practiceGuide = $('#assistant-practice-guide summary');
    var dockOpener;
    if (api.practice) practicePanel.hidden = false;

    function toggleDock(force) {
      var open = typeof force === 'boolean' ? force : !dock.classList.contains('is-open');
      if (open && !assistantAvailable()) return;
      if (open) refreshConfiguration();
      if (open && !dock.classList.contains('is-open')) {
        dockOpener = document.activeElement;
        var active = document.querySelector('[data-view][data-active]');
        originView = active ? active.dataset.view : '';
        var activeNotice = drawer.classList.contains('is-open') && drawer.querySelector('[data-assistant-source]');
        assistantNoticeId = activeNotice ? activeNotice.dataset.assistantSource : '';
        api.closePanelsExcept('dock');
      }
      dock.classList.toggle('is-open', open);
      var restoreFocus = !open && dock.contains(document.activeElement);
      dock.inert = !open;
      if (open) api.ensureAssistantModel();
      if (!open) {
        resetConfirm.hidden = true;
        assistantNoticeId = '';
        pendingSchedule = null;
        if (job) stopModel('已停止生成，原文仍可继续整理。');
        else stopModel();
        clearAssistantDraft();
      }
      var btn = $('#btn-assistant');
      if (btn) {
        btn.classList.toggle('is-on', open);
        btn.setAttribute('aria-expanded', String(open));
      }
      if (open && api.practice) practiceGuide.focus();
      if (restoreFocus) (dockOpener?.getClientRects().length ? dockOpener : btn)?.focus();
    }

    function assistantAvailable() {
      return api.featureOn('assistant') && api.installStage('assistant') === 'opened';
    }

    function canInteract() {
      return assistantAvailable();
    }

    function refreshConfiguration() {
      var model = api.model();
      var signature = [model.provider, model.host, model.name, model.relay, model.revision].join(':');
      if (selectedModel && selectedModel !== signature) stopModel();
      selectedModel = signature;
      configuration.hidden = model.ready;
      configuration.querySelector('b').textContent = '模型尚未配置';
      configurationStatus.textContent = model.provider === 'member'
        ? '会员默认的官方 AI 尚未接通。请在设置切换为浏览器本机模型。'
        : '尚未配置模型。请先到设置保存模型配置。';
      if (!model.ready) configurationStatus.textContent += '你仍可整理简单事项。';
      $('#assistant-entry').hidden = !canInteract();
      assistantForm.hidden = !canInteract();
      textModeButton.hidden = !model.ready;
      if (!textMode) textModeButton.textContent = model.remote ? '用 ' + model.hostName + ' 整理文字' : '用本机模型整理文字';
      modelEdit.textContent = model.remote ? '用 ' + model.hostName + ' 改写' : '用本机模型改写';
      textSection.hidden = !textMode || !model.ready;
      modelEdit.hidden = !model.ready || modelMode || !textItems.length;
      if (!model.ready && textMode) {
        textMode = false;
        modelMode = false;
        textModeButton.setAttribute('aria-pressed', 'false');
        textModeButton.textContent = '用本机模型整理文字';
        assistantInput.placeholder = '例如：12.8截止提交英语作文作业';
      }
      modelBusy(Boolean(job));
    }

    function clearAssistantDraft() {
      assistantDraft = null;
      assistantChoices.replaceChildren();
      assistantStatus.textContent = '';
      assistantResult.hidden = true;
    }

    // 助手写入后回到打开助手的页面；不跟随命令宿主或对象详情的临时跳转。
    function restoreOrigin() {
      if (!originView) return;
      var active = document.querySelector('[data-view][data-active]');
      if (!active || active.dataset.view !== originView) api.go(originView);
    }

    function showAssistantResult(message) {
      clearAssistantDraft();
      assistantResult.hidden = false;
      assistantStatus.textContent = message;
    }

    function parseHomeworkReschedule(text) {
      var input = text.trim().replace(/[。.!！?？]+$/, '').trim();
      var match = input.match(/^(?:请\s*)?(?:帮我\s*)?(?:把\s*)?([^\r\n,，。;；!?！？]+?)(?:的)?\s*(?:截止(?:日期|时间)?\s*(?:改到|改为|调到|调整到|延到|延至|推迟到)|延期到|改期到)\s*(.+)$/);
      if (!match) throw Error('请选择记作业、安排时段或改截止的示例。');
      var target = match[1].trim().replace(/^[「“"]|[」”"]$/g, '');
      var due = resolveAssistantDate(match[2].trim());
      if (due) return { title: target, due: due };
      throw Error('请用明确日期，例如「周五」「下周五」或「2026-11-20」。');
    }

    function readTimeRange(text) {
      return text.match(/^((?:[01]?\d|2[0-3])[:：][0-5]\d)\s*(?:到|至|[-–—~～])\s*((?:[01]?\d|2[0-3])[:：][0-5]\d)$/);
    }

    function parseHomeworkSchedule(text) {
      var match = text.trim().match(/^(?:请\s*)?(?:帮我\s*)?把\s*(.+?)\s*(?:安排在|安排到|排在|排到)\s*(.*?)\s*[。！!]?$/);
      if (!match) return null;
      var timing = match[2].match(/^(.+?)\s*(\d{1,2}[:：]\d{2})\s*(?:到|至|[-–—~～])\s*(\d{1,2}[:：]\d{2})$/);
      var title = match[1].trim().replace(/^[「“"]|[」”"]$/g, '').replace(/^(?:刚才|刚刚)?(?:那份|这份)/, '');
      if (!timing) {
        var day = match[2].match(/^(.*?)(?:早上|上午|中午|下午|傍晚|晚上)(?:[，,。\s].*)?$/);
        var partialDate = resolveAssistantDate((day ? day[1] : match[2]).trim());
        if (!partialDate) throw Error('请给出执行日期、开始和结束时间，例如「周三 19:00–19:30」。');
        return { title: title, command: 'items.schedule', date: partialDate };
      }
      var date = resolveAssistantDate(timing[1].trim());
      if (!date) throw Error('请用明确的执行日期，例如「本周三」或「2026-11-18」。');
      return {
        title: title,
        command: 'items.schedule',
        date: date,
        start: timing[2].replace('：', ':'),
        end: timing[3].replace('：', ':')
      };
    }

    function resolveAssistantDate(value) {
      if (api.isValidISODate(value)) return value;
      var shortDate = value.match(/^(\d{1,2})(?:\s*月\s*|[.．])(\d{1,2})(?:\s*[日号])?$/);
      if (shortDate) {
        var date = api.DEMO_ISO.slice(0, 4) + '-' + api.pad2(Number(shortDate[1])) + '-' + api.pad2(Number(shortDate[2]));
        return api.isValidISODate(date) ? date : '';
      }
      var relative = ['今天', '明天', '后天'].indexOf(value);
      if (relative !== -1) return api.addDaysISO(api.DEMO_ISO, relative);
      var weekday = value.match(/^(本|这|下下|下)?(?:周|星期)([一二三四五六日天])$/);
      if (weekday) {
        var day = '一二三四五六日'.indexOf(weekday[2].replace('天', '日'));
        var offset = day - api.weekdayOfISO(api.DEMO_ISO);
        if (weekday[1] === '下下') offset += 14;
        else if (weekday[1] === '下' || (!weekday[1] && offset < 0)) offset += 7;
        return api.addDaysISO(api.DEMO_ISO, offset);
      }
      return '';
    }

    function parseAssistantIntake(text) {
      var match = text.trim().match(/^(?:请\s*)?(?:帮我\s*)?(?:(?:把|将)\s*)?([^\r\n。；;]+?)\s*(?:记成|整理成|转成)\s*(?:一份|一条)?\s*([^\r\n。；;]*?)作业[。！!]?$/);
      if (!match) return null;
      var target = match[1].trim();
      var contextual = /^(?:这条|这则|该)?(?:群通知|群消息|收件|通知)$/.test(target);
      var textQuery = contextual ? '' : target.replace(/^(?:群通知|群消息|通知)(?:里|中)的/, '')
        .replace(/(?:这条|这则)(?:群通知|群消息|通知)$/, '').trim().replace(/^[「“"]|[」”"]$/g, '');
      return { id: contextual ? assistantNoticeId : '', text: textQuery, course: match[2].trim() };
    }

    function assistantCanCreateHomework() {
      return assistantAvailable() && api.hostCommands.describe('inbox.find').available &&
        api.hostCommands.describe('items.update').available;
    }

    function previewAssistantNotice(row, request) {
      if (!assistantCanCreateHomework()) throw Error('请先在功能管理里打开「收件箱」和「事项」。');
      var notice = api.noticeById(row.id);
      if (!notice || notice.source !== 'chat') throw Error('找不到这条群通知，请重新选择。');
      if (api.homeworkForNotice(notice.id)) throw Error('这条通知已经关联记录，可到收件箱打开原记录。');
      api.openHomeworkForm('create', notice, null, assistantNoticeDefaults(notice, request.course));
      focusAssistantPreview();
    }

    function assistantNoticeDefaults(notice, course) {
      var related = api.OBJECTS[notice.objectId];
      var matching = Object.keys(api.OBJECTS).filter(function (id) {
        return api.OBJECTS[id].kind === '课程' && (course
          ? api.OBJECTS[id].name.toLowerCase().includes(course.toLowerCase())
          : notice.text.includes(api.OBJECTS[id].name));
      });
      var objectId = !course && related && related.kind === '课程' ? notice.objectId : (matching.length === 1 ? matching[0] : '');
      var tokens = notice.text.match(/\d{4}-\d{2}-\d{2}|\d{1,2}\s*月\s*\d{1,2}\s*[日号]|(?:本|这|下)?(?:周|星期)[一二三四五六日天]|今天|明天|后天/g) || [];
      var dates = new Set(tokens.map(resolveAssistantDate));
      var deadlineWording = /截止|(?:日|号|天|[一二三四五六])\s*[）)]?\s*(?:前|提交|交(?:[。！!，,；;\s]|$))|\d{1,2}[:：]\d{2}\s*前/.test(notice.text);
      var due = deadlineWording && dates.size === 1 ? Array.from(dates)[0] : '';
      var times = Array.from(notice.text.matchAll(/(\d{1,2}[:：]\d{2})\s*(?:前|截止)/g));
      var minutes = times.length === 1 && due ? api.readTime(times[0][1].replace('：', ':'), -1) : -1;
      return { objectId: objectId, date: due, time: minutes >= 0 && minutes < 1440 ? api.fmtTime(minutes) : '' };
    }

    function showAssistantChoices(message, rows, choose) {
      showAssistantResult(message);
      assistantDraft = { rows: rows, choose: choose };
      assistantChoices.innerHTML = rows.map(function (row, index) {
        var details = [row.title, row.object, row.deadline, row.status].filter(Boolean).join(' · ');
        if (rows.some(function (other) {
          return other.id !== row.id && other.title === row.title && other.object === row.object &&
            other.deadline === row.deadline && other.status === row.status;
        })) details += ' · ' + row.id;
        return '<button class="btn btn-ghost btn-sm assistant-choice" type="button" data-assistant-choice="' + index + '">' +
          api.esc(details) + '</button>';
      }).join('');
      assistantChoices.scrollIntoView({ block: 'nearest' });
    }

    function findAssistantNotice(request) {
      if (!assistantCanCreateHomework()) throw Error('请先在功能管理里打开「收件箱」和「事项」。');
      var rows = api.hostCommands.query('inbox.find', { id: request.id, text: request.text, source: 'chat' });
      if (!rows.length) throw Error('没有找到这条群通知。试试通知原文里的几个字。');
      function choose(row) { previewAssistantNotice(row, request); }
      if (rows.length === 1 && (request.id || request.text)) choose(rows[0]);
      else showAssistantChoices('请选择要记成作业的群通知。', rows, choose);
    }

    function focusAssistantPreview() {
      var heading = $('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();
    }

    function modelBusy(busy) {
      send.disabled = busy;
      assistantInput.disabled = busy;
      textReview.inert = busy;
      reset.textContent = busy ? '停止生成' : '开始新的整理';
      reset.hidden = !busy && !textSource;
    }

    function clearDownloadRequest() {
      pendingDownload = null;
      consent.hidden = true;
    }

    function stopModel(message) {
      clearDownloadRequest();
      clearTimeout(workerTimeout);
      if (worker) worker.terminate();
      if (remoteController) remoteController.abort();
      remoteController = null;
      worker = null;
      job = null;
      modelBusy(false);
      if (message) textStatus.textContent = message;
    }

    function resetTextDraft(keepModel) {
      clearDownloadRequest();
      resetConfirm.hidden = true;
      if (!keepModel || job) stopModel();
      textOrigin = 'model';
      textSource = '';
      textItems = [];
      if (textMode) assistantInput.value = '';
      textReview.replaceChildren();
      textStatus.textContent = '';
      manual.hidden = true;
      reset.hidden = true;
      modelEdit.hidden = true;
    }

    function setTextMode(active) {
      pendingSchedule = null;
      resetConfirm.hidden = true;
      if (!active) clearDownloadRequest();
      if (!active && job) stopModel('已停止生成，原文仍可继续整理。');
      textMode = active;
      textSection.hidden = !active;
      textModeButton.setAttribute('aria-pressed', String(active));
      var config = api.model();
      textModeButton.textContent = active ? '返回助手命令' : config.remote ? '用 ' + config.hostName + ' 整理文字' : '用本机模型整理文字';
      assistantInput.rows = active ? 3 : 1;
      assistantInput.maxLength = active ? 400 : 160;
      assistantInput.setAttribute('aria-label', active ? '待整理原文或修改要求' : '作业请求');
      modelHint.hidden = !modelMode;
      modelEdit.hidden = modelMode || !textItems.length;
      assistantInput.placeholder = !active ? '例如：12.8截止提交英语作文作业' :
        modelMode ? '粘贴原文，或补充日期、修改指定草稿' : '例如：名称改为英语作文';
      clearAssistantDraft();
      assistantInput.focus();
    }

    function modelItem(input, original) {
      var line = input.line;
      if (original) return Object.assign({}, original, { title: line.slice(0, 80) });
      var sourceLine = typeof input.sourceLine === 'string' ? input.sourceLine : line;
      var candidates = Object.keys(api.OBJECTS).filter(function (id) {
        var name = api.OBJECTS[id].name;
        return sourceLine.includes(name) || (name.startsWith('大学') && sourceLine.includes(name.slice(2)));
      });
      function clock(value) {
        var minutes = value ? api.readTime(value.replace('：', ':'), -1) : -1;
        return minutes >= 0 ? api.fmtTime(minutes) : '';
      }
      var draft = { title: line.slice(0, 80), objectId: candidates.length === 1 ? candidates[0] : '' };
      var notes = [];
      sourceLine.split(/[，,；;。\n]/).map(function (part) { return part.trim(); }).filter(Boolean).forEach(function (part) {
        var cutoff = /截止|到期|交作业|提交|(?:日|号|天|[一二三四五六])\s*(?:前|交(?:报告|材料|申请|文件))|\d{1,2}[:：]\d{2}前/.test(part);
        var dates = [...new Set((part.match(new RegExp(DATE_TOKEN, 'g')) || [])
          .filter(function (date) { return cutoff || !/[.．]/.test(date); }).map(resolveAssistantDate).filter(Boolean))];
        var times = part.match(/\d{1,2}[:：]\d{2}/g) || [];
        if (dates.length > 1 || times.length > (cutoff ? 1 : 2)) { notes.push(part); return; }
        if (cutoff) {
          if (dates[0]) draft.deadlineDate = dates[0];
          if (times[0]) draft.deadlineTime = clock(times[0]);
        } else {
          if (dates[0]) draft.date = dates[0];
          if (times[0]) draft.start = clock(times[0]);
          if (times[1]) draft.end = clock(times[1]);
          var period = part.match(/凌晨|早上|上午|中午|下午|傍晚|晚上|夜间/);
          if (period && !times.length) draft.timeNote = period[0];
        }
        var place = part.match(/(?:地点[：:]|在)([^，,；;。]{1,60}?)(?:开会|讨论|集合|上课|见面|$)/);
        if (place) draft.place = place[1].trim();
        if (/备注|要求|附件|PDF|https?:\/\/|群里|材料/i.test(part) || !dates.length && !times.length && part !== line) notes.push(part);
      });
      if (notes.length) draft.remark = notes.join('；').slice(0, 400);
      return draft;
    }

    function quickDeadline(text) {
      var input = text.trim().replace(/[。！!]+$/, '');
      if (/[\r\n，,；;。！？!?]/.test(input)) return null;
      var start = input.match(new RegExp('^(' + DATE_TOKEN + ')\\s*(?:(\\d{1,2}[:：]\\d{2})\\s*)?(?:截止|前)\\s*[:：]?\\s*(.+)$'));
      var end = !start && (input.match(new RegExp('^(.+?)\\s*(?:截止(?:日期)?|到期)\\s*(?:为|是)?\\s*[:：]?\\s*(' +
        DATE_TOKEN + ')\\s*(?:(\\d{1,2}[:：]\\d{2}))?$')) ||
        input.match(new RegExp('^(.+?)\\s*(' + DATE_TOKEN + ')\\s*(?:(\\d{1,2}[:：]\\d{2})\\s*)?截止$')));
      if (!start && !end) return null;
      var title = (start ? start[3] : end[1]).trim();
      if (!title || /^(?:改到|改为|调到|延期到|延至)|^(?:把|帮我把).+的?$/.test(title)) return null;
      var date = start ? start[1] : end[2];
      var time = start ? start[2] : end[3];
      var draft = modelItem({ line: title, sourceLine: input });
      draft.deadlineDate = resolveAssistantDate(date);
      draft.deadlineTime = time && api.readTime(time.replace('：', ':'), -1) >= 0
        ? api.fmtTime(api.readTime(time.replace('：', ':'), -1)) : '';
      draft.end = '';
      return draft;
    }

    function openQuickDraft(text, item) {
      if (textItems.length || textSource) {
        setTextMode(true);
        textStatus.textContent = '还有未保存的整理。可以先保存，或点「开始新的整理」放弃后再发送。';
        return;
      }
      clearDownloadRequest();
      textOrigin = 'quick';
      modelMode = false;
      textSource = text;
      textItems = [item];
      setTextMode(true);
      assistantInput.value = '';
      renderTextDraft();
      describeTextDraft();
      textReview.querySelector('[data-text-field]').focus();
    }

    function missingTextFields(row) {
      var fields = [];
      if (!row.title) fields.push('名称');
      if (row.start && row.end && row.end <= row.start) fields.push('晚于开始的结束时间');
      return fields;
    }

    function describeTextDraft() {
      var missing = textItems.map(function (row, index) {
        var fields = missingTextFields(row);
        return fields.length ? '第 ' + (index + 1) + ' 条缺少' + fields.join('、') : '';
      }).filter(Boolean);
      textStatus.textContent = missing.length ? missing.join('；') + '。可直接填写，也可在下方补充。' :
        (textOrigin === 'quick' ? '已识别一条事项。' : '已整理 ' + textItems.length + ' 条。') + '核对后保存。';
    }

    function renderTextDraft() {
      manual.hidden = !textSource || (!modelMode && Boolean(textItems.length));
      modelEdit.hidden = modelMode || !textItems.length;
      reset.hidden = !textSource;
      if (!textSource) { textReview.replaceChildren(); return; }
      textReview.innerHTML = '<details><summary>核对原文</summary><p class="assistant-text-source">' + api.esc(textSource) + '</p></details>';
      if (!textItems.length) return;
      textReview.insertAdjacentHTML('beforeend', '<form id="assistant-text-draft" class="edit-form">' +
        textItems.map(function (row, index) {
          function input(name, label, type) {
            var id = 'assistant-row-' + index + '-' + name;
            return '<div class="edit-field"><label for="' + id + '">' + label + '</label><input id="' + id +
              '" data-text-field="' + name + '" type="' + type + '" value="' + api.esc(row[name]) + '"' +
              (name === 'title' ? ' maxlength="80"' : '') + '></div>';
          }
          return '<fieldset class="assistant-text-row" data-text-row="' + index + '"><legend>第 ' + (index + 1) + ' 条</legend>' +
            input('title', '名称', 'text') +
            '<div class="edit-row2">' + input('deadlineDate', '截止日期', 'date') + input('deadlineTime', '截止时间', 'time') + '</div>' +
            '<div class="edit-row2">' + input('date', '安排日期', 'date') + input('timeNote', '时间说明', 'text') + '</div>' +
            '<div class="edit-row2">' + input('start', '开始时间', 'time') + input('end', '结束时间', 'time') + '</div>' +
            input('place', '地点', 'text') + input('remark', '备注', 'text') +
            '<div class="edit-field"><label for="assistant-object-' + index + '">归属对象（选填）</label><select id="assistant-object-' + index +
              '" data-text-field="objectId">' + api.objSelectOptions(row.objectId) + '</select></div>' +
            '<button class="btn btn-quiet btn-sm" type="button" data-text-remove>移除此条</button></fieldset>';
        }).join('') + '<button class="btn btn-primary btn-sm" type="submit">确认保存这 ' + textItems.length + ' 条</button></form>');
    }

    textReview.addEventListener('input', function (event) {
      var control = event.target;
      var row = control.closest('[data-text-row]');
      if (!row || !control.dataset.textField) return;
      clearDownloadRequest();
      resetConfirm.hidden = true;
      textItems[Number(row.dataset.textRow)][control.dataset.textField] = control.value;
      describeTextDraft();
    });

    textReview.addEventListener('click', function (event) {
      var remove = event.target.closest('[data-text-remove]');
      if (!remove) return;
      clearDownloadRequest();
      textItems.splice(Number(remove.closest('[data-text-row]').dataset.textRow), 1);
      renderTextDraft();
      if (textItems.length) {
        describeTextDraft();
        textReview.querySelector('[data-text-field]').focus();
      } else {
        textStatus.textContent = '草稿已移除。可重新生成，或手动整理原文。';
        assistantInput.value = textSource;
        assistantInput.focus();
      }
    });

    textReview.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!assistantAvailable() || job || !textItems.length) return;
      var draft = { source: textSource, items: textItems, origin: textOrigin };
      if (!api.requireWorkspaceAccount(function () {
        textSource = draft.source;
        textItems = draft.items.map(function (row) { return { ...row, objectId: '' }; });
        textOrigin = draft.origin;
        setTextMode(true);
        renderTextDraft();
        describeTextDraft();
      })) return;
      resetConfirm.hidden = true;
      clearDownloadRequest();
      if (textItems.some(function (row) { return missingTextFields(row).length; })) {
        describeTextDraft();
        return;
      }
      try {
        var records = api.saveTextDraft(textSource, textItems, textOrigin);
        resetTextDraft(true);
        assistantInput.value = '';
        textStatus.textContent = '已将 ' + records.length + ' 条草稿保存为事项，可查看记录或撤销保存。';
        textReview.innerHTML = records.map(function (record) {
          return '<button type="button" class="btn btn-ghost btn-sm" data-task-open="' + api.esc(record.id) +
            '">查看事项 · ' + api.esc(record.title) + '</button>';
        }).join('');
        textReview.querySelector('button').focus();
      } catch (error) { textStatus.textContent = error.message; }
    });

    function acceptModelRows(rows, current) {
      if (!Array.isArray(rows) || !rows.length || rows.length > 6 || (current.index !== -1 && rows.length !== 1) ||
          rows.some(function (row) { return typeof row?.line !== 'string' || !row.line.trim(); })) {
        textStatus.textContent = '模型返回的草稿格式有误，可重新生成或手动整理。';
        return;
      }
      if (current.index === -1) textItems = rows.map(function (row) { return modelItem(row); });
      else textItems[current.index] = modelItem(rows[0], textItems[current.index]);
      assistantInput.value = '';
      renderTextDraft();
      describeTextDraft();
    }

    async function beginRemoteModel(text, index) {
      var controller = new AbortController();
      remoteController = controller;
      var current = { index: index };
      job = current;
      modelBusy(true);
      textStatus.textContent = '正在请求 ' + api.model().hostName + '…';
      var messages = index < 0 ? [
        { role: 'system', content: '从用户原文提取待办事项。输出纯 JSON 字符串数组，最多 6 项。每项保留原文中的日期和时间，不添加未知信息；不要输出 Markdown。' },
        { role: 'user', content: text },
      ] : [
        { role: 'system', content: '根据要求改写一条事项标题，输出只含一个标题字符串的 JSON 数组。保留原意，不解释，不输出 Markdown。' },
        { role: 'user', content: '当前标题：' + textItems[index].title + '\n改写要求：' + text },
      ];
      workerTimeout = setTimeout(function () { stopModel('模型响应超时。原文已保留，可重试。'); }, 55_000);
      try {
        var content = await api.requestModel(messages, controller.signal, index < 0 ? 'draft' : 'rewrite');
        if (job !== current) return;
        var lines = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
        if (!Array.isArray(lines) || lines.some(line => typeof line !== 'string' || line.length > 320)) throw Error('模型草稿格式无效，请重试或手动整理。');
        acceptModelRows(lines.map(line => ({ line: line })), current);
      } catch (error) {
        if (job === current) textStatus.textContent = error instanceof SyntaxError ? '模型草稿格式无效，请重试或手动整理。' : error.message;
      } finally {
        if (job === current) {
          clearTimeout(workerTimeout);
          remoteController = null;
          job = null;
          modelBusy(false);
        }
      }
    }

    function beginModel(text, index) {
      if (api.model().remote) { beginRemoteModel(text, index); return; }
      if (!worker) {
        var version = document.querySelector('[data-build-version]')?.textContent.trim();
        var url = new URL('js/app/assistant-model.js', document.baseURI);
        if (version) url.searchParams.set('v', version);
        var activeWorker = new Worker(url, { type: 'module' });
        worker = activeWorker;
        worker.addEventListener('message', function (event) {
          if (worker !== activeWorker || !job) return;
          var message = event.data;
          if (message.type === 'progress') { textStatus.textContent = '正在下载模型 · ' + message.progress + '%'; return; }
          if (message.type === 'generating') { textStatus.textContent = '正在整理文字…'; return; }
          clearTimeout(workerTimeout);
          var current = job;
          job = null;
          modelBusy(false);
          if (message.type === 'error') {
            if (message.loadDetail) {
              console.warn('本机模型加载失败', message.loadDetail);
              stopModel(message.message);
            } else textStatus.textContent = message.message;
            return;
          }
          acceptModelRows(message.rows, current);
        });
        worker.addEventListener('error', function () {
          if (worker === activeWorker) stopModel('本机模型无法启动。可重试或保留原文后手动整理。');
        });
      }
      job = { index: index };
      modelBusy(true);
      textStatus.textContent = '正在准备本机模型…';
      workerTimeout = setTimeout(function () { stopModel('模型响应超时。可重试或改用手动整理。'); }, 8 * 60 * 1000);
      var current = index < 0 ? null : Object.assign({}, textItems[index], {
        object: api.OBJECTS[textItems[index].objectId]?.name || '',
      });
      worker.postMessage({ text: text, current: current, host: api.model().host });
    }

    function editTarget(text) {
      var target = text.match(/第\s*([一二三四五六1-6])\s*条/);
      if (target) return (/^\d$/.test(target[1]) ? Number(target[1]) : '一二三四五六'.indexOf(target[1]) + 1) - 1;
      if (textItems.length === 1) return 0;
      var incomplete = textItems.map(missingTextFields).map(function (fields, index) { return fields.length ? index : -1; })
        .filter(function (index) { return index >= 0; });
      return incomplete.length === 1 ? incomplete[0] : -1;
    }

    function exactTextEdit(text, row) {
      var input = text.replace(/^第\s*[一二三四五六1-6]\s*条\s*/, '');
      var rename = input.match(/^(?:把)?(?:标题|名称)(?:改成|改为|改叫)\s*[:：]?\s*([^\n，,；;]+)$/);
      if (rename && rename[1].trim()) return { title: rename[1].trim().slice(0, 80) };
      var instruction = input.replace(/^(?:改到|改成|改为|调到|安排到|安排在|调整到)\s*/, '').replace(/[。！!]$/, '').trim();
      var range = readTimeRange(instruction);
      if (range) {
        return { start: api.fmtTime(api.readTime(range[1].replace('：', ':'), -1)), end: api.fmtTime(api.readTime(range[2].replace('：', ':'), -1)) };
      }
      var field = row.deadlineDate && !row.date ? 'deadlineDate' : 'date';
      var weekday = instruction.match(/^(?:周|星期)([一二三四五六日天])$/);
      if (weekday && row[field]) {
        var number = '一二三四五六日'.indexOf(weekday[1].replace('天', '日'));
        return { [field]: api.addDaysISO(row[field], number - api.weekdayOfISO(row[field])) };
      }
      var date = resolveAssistantDate(instruction);
      return date ? { [field]: date } : null;
    }

    function submitModelText() {
      if (modelMode && !api.model().ready) return;
      var text = assistantInput.value.trim();
      if (!text || job) return;
      resetConfirm.hidden = true;
      var index = -1;
      if (!textItems.length) {
        var draft = quickDeadline(text);
        if (draft && (!textSource || textSource === text)) {
          textSource = '';
          openQuickDraft(text, draft);
          return;
        }
        if (!modelMode) {
          textStatus.textContent = '可返回助手命令记一条截止事项，或选择用本机模型整理文字。';
          return;
        }
        textSource = text;
        renderTextDraft();
      } else {
        index = editTarget(text);
        if (!textItems[index]) {
          textStatus.textContent = '请说明要改第几条，例如「第二条改到周四」。';
          return;
        }
        var edit = exactTextEdit(text, textItems[index]);
        if (edit) {
          Object.assign(textItems[index], edit);
          assistantInput.value = '';
          renderTextDraft();
          describeTextDraft();
          return;
        }
      }
      if (!modelMode) {
        textStatus.textContent = '可以直接编辑草稿字段，也可以点「用本机模型改写」再发送。';
        return;
      }
      if (index === -1) textOrigin = api.model().remote ? 'remote' : 'model';
      if (worker) { runApprovedModel(text, index); return; }
      pendingDownload = { text: text, index: index, signature: selectedModel };
      showDownloadRequest();
      confirmDownload.focus();
    }

    function showDownloadRequest() {
      var config = api.model();
      confirmDownload.textContent = config.remote ? '确认发送' : '同意并下载';
      $('[data-assistant-decline]').textContent = config.remote ? '暂不发送' : '暂不下载';
      if (config.remote) {
        var target = config.relay.startsWith('https:') ? new URL(config.relay).hostname + '（自有网关）' : config.hostName;
        $('#assistant-model-consent-detail').textContent = '将向 ' + target + ' 发送当前输入。改写时也会发送当前草稿标题。'
          + (config.provider === 'watcha' ? '成功生成有效草稿后扣 1 次测试额度。' : 'API 可能产生费用。');
        consent.hidden = false;
        textStatus.textContent = '请确认是否发送到模型服务。';
        return;
      }
      $('#assistant-model-consent-detail').textContent = '将从「' + api.model().hostName +
        '」加载约 570 MB 的模型。已有缓存时会尝试复用，输入内容留在浏览器里。';
      consent.hidden = false;
      textStatus.textContent = '请确认是否下载模型。';
    }

    function runApprovedModel(text, index) {
      try { beginModel(text, index); }
      catch { stopModel('本机模型无法启动。可重试或保留原文后手动整理。'); }
    }

    confirmDownload.addEventListener('click', function () {
      var request = pendingDownload;
      if (!request || !api.model().ready || request.signature !== selectedModel || !textMode || !assistantAvailable() ||
          !dock.classList.contains('is-open')) return;
      clearDownloadRequest();
      runApprovedModel(request.text, request.index);
      textStatus.tabIndex = -1;
      textStatus.focus();
    });
    $('[data-assistant-decline]').addEventListener('click', function () {
      clearDownloadRequest();
      textStatus.textContent = api.model().remote ? '已取消发送。原文仍在，可以继续编辑。' : '已暂缓下载，原文仍在。可以手动整理，或修改文字再发送。';
      assistantInput.focus();
    });
    assistantInput.addEventListener('input', function () {
      resetConfirm.hidden = true;
      if (pendingDownload) {
        clearDownloadRequest();
        textStatus.textContent = '文字已修改，再点「发送」继续。';
      }
    });

    textModeButton.addEventListener('click', function () {
      if (!api.model().ready) return;
      if (!textMode) modelMode = true;
      setTextMode(!textMode);
      if (textMode) renderTextDraft();
      if (textMode && !textStatus.textContent) {
        textStatus.textContent = '输入原文后点发送。相对日期以工作台 ' + api.DEMO_ISO + ' 为准。';
      }
    });
    modelEdit.addEventListener('click', function () {
      if (!api.model().ready) return;
      modelMode = true;
      setTextMode(true);
      renderTextDraft();
      textStatus.textContent = '输入改写要求后点「发送」。草稿会保留到生成成功。';
    });
    configuration.querySelector('[data-nav]').addEventListener('click', function () { toggleDock(false); });
    reset.addEventListener('click', function () {
      if (job) stopModel('已停止生成，原文仍可继续整理。');
      else if (textSource) {
        clearDownloadRequest();
        resetConfirm.hidden = false;
        keepDraft.focus();
        return;
      }
      assistantInput.focus();
    });
    keepDraft.addEventListener('click', function () {
      resetConfirm.hidden = true;
      if (textItems.length) describeTextDraft();
      else textStatus.textContent = '原文已保留，可继续整理。';
      reset.focus();
    });
    $('[data-assistant-discard]').addEventListener('click', function () {
      resetTextDraft(true);
      if (modelMode) {
        textStatus.textContent = '已放弃上一份草稿。可以输入新的原文。';
        assistantInput.focus();
      } else {
        setTextMode(false);
        showAssistantResult('已放弃上一份草稿。可以记一条新事项。');
      }
    });
    manual.addEventListener('click', function () {
      if (!textSource || !api.featureOn('inbox')) {
        textStatus.textContent = '请先在功能管理中打开收件箱。原文仍保留在助手。';
        return;
      }
      var source = textSource;
      api.go('inbox');
      $('[data-new-inbox]').click();
      $('#inbox-text').value = source;
    });

    function previewExistingItem(request, row) {
      var entry = api.hostCommands.describe('items.update');
      var args = request.command
        ? { id: row.id, on: request.date, from: request.start, until: request.end }
        : { id: row.id, due: request.due };
      api.openCommandPreview(entry, api.hostCommands.prepare(entry.id, args), 'assistant');
      focusAssistantPreview();
    }

    assistantForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!canInteract()) return;
      if (!assistantAvailable() || !dock.classList.contains('is-open')) return;
      if (textMode) { submitModelText(); return; }
      var text = assistantInput.value.trim();
      var draft = quickDeadline(text);
      if (draft) { openQuickDraft(text, draft); return; }
      try {
        if (pendingSchedule) {
          var range = readTimeRange(assistantInput.value.trim());
          if (range) {
            var pending = pendingSchedule;
            previewExistingItem(Object.assign({}, pending.request, {
              start: range[1].replace('：', ':'), end: range[2].replace('：', ':'),
            }), pending.row);
            pendingSchedule = null;
            return;
          }
          if (!/安排|排在|排到|改到|延期到|记成|整理成|转成/.test(assistantInput.value)) {
            showAssistantResult('仍在安排「' + pendingSchedule.row.title + '」。请补充起止时间，例如「19:00 到 19:30」。');
            return;
          }
          pendingSchedule = null;
        }
        var intake = parseAssistantIntake(assistantInput.value);
        if (intake) { findAssistantNotice(intake); return; }
        if (text && !/改到|调到|改为|延期|延至|把.+安排|把.+排到/.test(text)) {
          openQuickDraft(text, modelItem({ line: text, sourceLine: text }));
          return;
        }
        var request = parseHomeworkSchedule(assistantInput.value) || parseHomeworkReschedule(assistantInput.value);
        if (!api.hostCommands.describe('items.find').available) throw Error('请先在功能管理里打开「事项」。');
        var rows = api.hostCommands.query('items.find', { title: request.title, homework: request.command === 'items.schedule' });
        if (!rows.length) throw Error('没有找到这份待完成的作业。试试作业标题里的几个字。');
        function choose(row) {
          if (request.command && !request.start) {
            pendingSchedule = { request: request, row: row };
            assistantInput.value = '';
            showAssistantResult('已找到「' + row.title + '」，安排在 ' + request.date + '。只需补充起止时间。');
            assistantInput.focus();
          } else previewExistingItem(request, row);
        }
        if (rows.length === 1) choose(rows[0]);
        else showAssistantChoices(request.command
          ? '找到多份作业。请选择要安排执行时段的那一份。'
          : '找到多份作业。请选择要改到 ' + request.due + ' 的那一份。', rows, choose);
      } catch (error) { showAssistantResult(error.message); }
    });

    assistantChoices.addEventListener('click', function (event) {
      var choice = event.target.closest('[data-assistant-choice]');
      if (!choice || !assistantDraft || !assistantAvailable() || !dock.classList.contains('is-open')) return;
      try {
        assistantDraft.choose(assistantDraft.rows[Number(choice.dataset.assistantChoice)]);
      } catch (error) { showAssistantResult(error.message); }
    });

    dock.querySelectorAll('[data-assistant-example]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (textMode) setTextMode(false);
        assistantInput.value = button.dataset.assistantExample || ASSISTANT_EXAMPLE;
        assistantInput.dispatchEvent(new Event('input'));
        assistantInput.focus();
        assistantForm.requestSubmit();
      });
    });
    assistantInput.addEventListener('input', clearAssistantDraft);
    assistantInput.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      assistantForm.requestSubmit();
    });

    var dockClose = $('#dock-close');
    if (dockClose) dockClose.addEventListener('click', function () { toggleDock(false); });



    return {
      toggleDock: toggleDock,
      assistantAvailable: assistantAvailable,
      assistantCanCreateHomework: assistantCanCreateHomework,
      clearAssistantDraft: clearAssistantDraft,
      resetTextDraft: resetTextDraft,
      refreshConfiguration: refreshConfiguration,
      restoreOrigin: restoreOrigin,
    };
  }

  window.JWAppAssistant = { install: install };
})();
