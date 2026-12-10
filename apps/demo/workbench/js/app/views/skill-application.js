(function () {
  'use strict';

  const scenarios = {
    'tpl-community-exam-review': { anchorLabel: '考试日期', before: true, calendar: true, exam: true },
    'tpl-community-reading': { anchorLabel: '开始阅读日期', calendar: true },
    'tpl-community-project': { anchorLabel: '首次讨论日期', calendar: true, inbox: true },
    'tpl-community-weekly': { anchorLabel: '开始复盘日期', inbox: true },
    'tpl-community-literature-matrix': { anchorLabel: '开始检索日期', calendar: true },
    'tpl-community-lab-week': { anchorLabel: '实验周开始日期', calendar: true },
    'tpl-community-presentation': { anchorLabel: '汇报日期', before: true, calendar: true },
    'tpl-community-application-deadline': { anchorLabel: '提交截止日期', before: true, calendar: true },
    'tpl-community-competition-demo': { anchorLabel: '提交截止日期', before: true, calendar: true },
  };
  const destinations = [
    { id: 'tasks', name: '事项', detail: '每个步骤变成可勾选的事项。' },
    { id: 'calendar', name: '日历', detail: '为各步骤分配可调整的执行时段。' },
    { id: 'notes', name: '随记', detail: '保存完整方法与步骤，便于执行时翻阅。' },
    { id: 'inbox', name: '收件箱', detail: '保留一条方案摘要，方便稍后回来继续。' },
    { id: 'exam', name: '备考', detail: '添加考试条目，并把步骤存为复习范围。' },
  ];
  const availableDestinations = id => destinations.filter(target => target.id !== 'exam' || scenarios[id]?.exam);
  const hasDates = targets => targets.some(target => ['tasks', 'calendar', 'exam'].includes(target));

  const asArray = value => Array.isArray(value) ? value : [];

  function createService(api) {
    const find = id => api.templateRecords().find(item => item.id === id);
    const sourceSteps = template => asArray(template.steps)
      .map(step => String(step ?? '').trim()).filter(Boolean);
    const applications = id => asArray(api.store.skillApplications).filter(item => item?.templateId === id);

    function prepare(id, values) {
      const template = find(id);
      if (!template) throw Error('该模板已不可用。');
      const steps = sourceSteps(template);
      if (!steps.length) throw Error('模板没有可应用的步骤，请先编辑。');
      if (!values.targets.length) throw Error('至少选择一个要写入的功能。');
      if (values.targets.some(target => !api.featureAvailable(target))) throw Error('所选功能已关闭，请返回调整。');
      const object = values.objectId ? api.store.objects?.[values.objectId] : null;
      if (values.objectId && !object) throw Error('关联对象已不可用，请返回重选。');
      const dated = hasDates(values.targets);
      if (dated && (!api.isValidISODate(values.date) || values.date < api.DEMO_ISO)) {
        throw Error('请选择演示今天或之后的日期。');
      }
      const scenario = scenarios[id];
      const existing = applications(id).find(item =>
        (item.objectId || '') === values.objectId && item.anchor === values.date);
      if (existing) return { existing };

      const scheduled = values.targets.includes('calendar');
      const start = scheduled ? api.readTime(values.time, -1) : 0;
      const end = scheduled ? start + values.duration : 0;
      if (scheduled && (start < 0 || !Number.isInteger(values.duration) || values.duration < 5
          || values.duration > 180 || end >= 1440)) throw Error('请填写有效时间和 5–180 分钟的时长，时段不可跨日。');
      if (values.targets.includes('exam') && !values.examTitle) throw Error('请填写要加入备考的考试名称。');
      const rows = steps.map((step, index) => {
        const date = dated ? api.addDaysISO(values.date, scenario?.before ? index - steps.length : index) : '';
        return { title: step.slice(0, 80), date, ...(scheduled ? findSlot(date, start, values.duration) : {}) };
      });
      if (dated && rows[0].date < api.DEMO_ISO) throw Error('部分步骤早于演示今天，请把日期往后调整。');
      if (scheduled && values.targets.length === 1 && rows.every(row => !row.slot)) {
        throw Error('当天没有适合的空档。可以缩短时长、改日期，或勾选「事项」先保存待安排步骤。');
      }
      const body = ['来源 · ' + template.name, ...steps.map((step, index) => (index + 1) + '. ' + step)].join('\n');
      const note = values.targets.includes('notes')
        ? api.prepareNoteFields(null, { title: (template.name + ' · 方法与清单').slice(0, 60), body, objectId: values.objectId })
        : null;
      return { title: template.name, objectName: object?.name || '未关联对象', rows, steps, note };
    }

    function findSlot(date, start, duration) {
      const busy = api.skillBusySlots(date);
      const blockedBy = time => busy.find(item => item.start < time + duration && time < item.end);
      const conflict = blockedBy(start);
      const at = time => ({ date, start: time, end: time + duration });
      if (!conflict) return { slot: at(start) };
      // 先找距偏好最近的 15 分钟档，同等距离优先稍晚的时段。
      const candidates = [];
      for (let time = 8 * 60; time + duration <= 23 * 60; time += 15) candidates.push(time);
      candidates.sort((a, b) => Math.abs(a - start) - Math.abs(b - start) || b - a);
      const next = candidates.find(time => !blockedBy(time));
      return { conflict: conflict.title || '已有安排', slot: next === undefined ? null : at(next) };
    }

    function apply(id, values, plan) {
      const applicationId = 'skill-' + crypto.randomUUID();
      const source = { applicationId, templateId: id, title: plan.title, anchor: values.date };
      const { targets, objectId } = values;
      const hasTasks = targets.includes('tasks');
      const hasCalendar = targets.includes('calendar');
      const result = {
        id: applicationId, templateId: id, title: plan.title, anchor: values.date,
        firstDate: plan.rows.find(row => row.slot)?.date || plan.rows[0].date, objectId,
        targets: targets.filter(target => target !== 'calendar' || plan.rows.some(row => row.slot)),
      };
      const keys = ['skillApplications'];
      if (hasTasks || hasCalendar) keys.push('blocks');
      if (plan.note) keys.push('standalone');
      if (targets.includes('inbox')) keys.push('inbox');
      if (targets.includes('exam')) keys.push('exams');
      const saved = api.commit(keys, () => {
        if (hasTasks || hasCalendar) {
          const blocks = plan.rows.flatMap((row, index) => {
            if (!hasTasks && !row.slot) return [];
            return [api.buildBlock({
              title: row.title, date: row.date, objectId, skillSource: source, place: '方案 · ' + plan.title,
              ...(hasTasks ? {
                kind: 'deadline', allDayDeadline: true, start: 0, end: 0,
                execution: row.slot || undefined,
              } : { ...row.slot, kind: 'life' }),
            }, applicationId + '-' + index)];
          });
          api.store.blocks = api.store.blocks.concat(blocks);
        }
        if (plan.note) {
          api.store.standalone.notes = api.store.standalone.notes.concat(api.buildNote({ ...plan.note, skillSource: source }));
        }
        if (targets.includes('inbox')) {
          api.store.inbox = [{
            id: applicationId + '-inbox', source: 'other', type: 'task', objectId, skillSource: source,
            text: (plan.title + '\n' + plan.steps.join('\n')).slice(0, 400), meta: '方案摘要 · 已应用',
          }].concat(api.store.inbox);
        }
        if (targets.includes('exam')) {
          api.store.exams = asArray(api.store.exams).concat({
            id: applicationId + '-exam', title: values.examTitle, date: values.date, objectId,
            dailyCapMin: hasCalendar ? values.duration : 30, skillSource: source,
            scope: plan.rows.map((row, index) => ({ id: applicationId + '-scope-' + index, label: row.title, weight: 1 })),
          });
        }
        api.store.skillApplications = asArray(api.store.skillApplications).concat(result);
      });
      if (!saved) throw Error(api.lastSaveError || '应用未保存，已有数据已保留。');
      api.refresh();
      return result;
    }

    function confirm(id, values, plan) {
      const current = prepare(id, values);
      if (current.existing) return current.existing;
      if (JSON.stringify(current) !== JSON.stringify(plan)) throw Error('方案或对象已变化，请返回重新预览。');
      return apply(id, values, current);
    }

    return { find, sourceSteps, applications, prepare, confirm };
  }

  function create(api) {
    const { find, sourceSteps, applications, prepare, confirm } = createService(api);
    const heading = () => {
      const title = api.$('#drawer-title');
      title.tabIndex = -1;
      title.focus();
    };
    const button = (label, id, primary) => '<button class="btn btn-' + (primary ? 'primary' : 'ghost')
      + ' btn-sm" type="button" id="' + id + '">' + label + '</button>';
    const defaultDate = (template, scenario) =>
      api.addDaysISO(api.DEMO_ISO, scenario.before ? sourceSteps(template).length : 0);
    const objectName = id => api.store.objects?.[id]?.name || '未关联对象';
    function open(id) {
      const template = find(id);
      if (!template) return;
      const scenario = scenarios[id] || { anchorLabel: '开始日期' };
      const defaults = ['tasks', 'notes'];
      if (scenario.calendar) defaults.push('calendar');
      if (scenario.inbox) defaults.push('inbox');
      showSetup(id, {
        objectId: api.activeObj || template.objectId || '',
        date: defaultDate(template, scenario),
        time: '19:00',
        duration: 30,
        targets: defaults.filter(api.featureAvailable),
        examTitle: '',
      });
    }

    function showSetup(id, values) {
      const template = find(id);
      if (!template) return;
      const scenario = scenarios[id] || { anchorLabel: '开始日期' };
      const targets = availableDestinations(id);
      const previous = applications(id).slice(-4).reverse();
      const history = previous.length ? '<section class="account-section"><h3>最近应用</h3><ul class="skill-history">'
        + previous.map((item, index) => '<li><span>' + api.esc(objectName(item.objectId))
          + ' · ' + api.esc(item.anchor || '无排期') + '</span><button class="btn btn-ghost btn-sm" type="button" data-skill-history="'
          + index + '">查看结果</button></li>').join('') + '</ul></section>' : '';
      const optionHTML = targets.map(target => {
        const available = api.featureAvailable(target.id);
        return '<label class="skill-option"><input type="checkbox" name="skill-target" value="' + target.id + '"'
          + (available && values.targets.includes(target.id) ? ' checked' : '') + (available ? '' : ' disabled')
          + '><span><strong>' + target.name + '</strong><small>'
          + (available ? target.detail : '请先在功能管理打开。') + '</small></span></label>';
      }).join('');
      api.openFormDrawer('应用方案', template.name,
        '<form id="skill-form" class="edit-form">' + history
        + '<fieldset class="skill-options"><legend>接入哪些功能</legend>' + optionHTML + '</fieldset>'
        + api.objectPicker('skill-object', '关联对象（可选）', values.objectId)
        + '<div class="edit-field" id="skill-date-fields"><label for="skill-date">' + scenario.anchorLabel
        + '</label><input id="skill-date" type="date" min="' + defaultDate(template, scenario) + '" value="'
        + api.esc(values.date || defaultDate(template, scenario)) + '"><small class="edit-hint">'
        + (scenario.before ? '步骤会排在考试前。' : '步骤从所选日期依次安排。') + '</small></div>'
        + '<div id="skill-time-fields"><div class="account-fields"><div class="edit-field"><label for="skill-time">偏好开始时间</label>'
        + '<input id="skill-time" type="time" value="' + api.esc(values.time) + '"></div>'
        + '<div class="edit-field"><label for="skill-duration">每步分钟数</label>'
        + '<input id="skill-duration" type="number" min="5" max="180" value="' + values.duration + '"></div></div>'
        + '<small class="edit-hint">遇到冲突时，预览会建议当天其他空档。</small></div>'
        + (scenario.exam ? '<div class="edit-field" id="skill-exam-fields"><label for="skill-exam-title">考试名称</label>'
          + '<input id="skill-exam-title" maxlength="40" value="' + api.esc(values.examTitle) + '"></div>' : '')
        + '<p class="edit-error" id="skill-error" role="alert" hidden></p></form>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>'
        + '<button class="btn btn-primary btn-sm" type="submit" form="skill-form">预览写入</button>');
      const form = api.$('#skill-form');
      function selected() {
        return [...form.querySelectorAll('[name="skill-target"]:checked')].map(input => input.value);
      }
      function showFields() {
        const chosen = selected();
        const dated = hasDates(chosen);
        api.$('#skill-date-fields').hidden = !dated;
        api.$('#skill-date').required = dated;
        api.$('#skill-date').disabled = !dated;
        api.$('#skill-time-fields').hidden = !chosen.includes('calendar');
        api.$('#skill-duration').disabled = !chosen.includes('calendar');
        const examFields = api.$('#skill-exam-fields');
        if (examFields) examFields.hidden = !chosen.includes('exam');
      }
      showFields();
      form.addEventListener('change', showFields);
      form.querySelectorAll('[data-skill-history]').forEach(control => {
        control.addEventListener('click', () => showResult(previous[Number(control.dataset.skillHistory)], id, values));
      });
      form.addEventListener('submit', event => {
        event.preventDefault();
        const targets = selected();
        const values = {
          objectId: api.$('#skill-object').value,
          date: hasDates(targets) ? api.$('#skill-date').value : '',
          time: api.$('#skill-time').value,
          duration: api.$('#skill-duration').valueAsNumber || 30,
          targets,
          examTitle: api.$('#skill-exam-title')?.value.trim() || '',
        };
        try {
          const plan = prepare(id, values);
          if (plan.existing) showResult(plan.existing, id, values);
          else showPreview(id, values, plan);
        } catch (error) {
          showError(error.message);
        }
      });
      heading();
    }

    function showPreview(id, values, plan) {
      const { targets } = values;
      const hasTasks = targets.includes('tasks');
      const scheduled = targets.includes('calendar');
      const timedCount = plan.rows.filter(row => row.slot).length;
      const rows = '<ol class="template-steps">' + plan.rows.map((row, index) => {
        const time = row.slot ? ' · ' + api.fmtTime(row.slot.start) + '–' + api.fmtTime(row.slot.end) : '';
        const status = row.conflict ? (row.slot ? '已避开「' + row.conflict + '」'
          : '当天无空档 · ' + (hasTasks ? '保留为待安排事项' : '不写入日历')) : '';
        return '<li>' + api.esc(plan.steps[index])
          + (row.date ? '<small>' + api.esc(row.date + time) + '</small>' : '')
          + (status ? '<small class="skill-adjustment">' + api.esc(status) + '</small>' : '') + '</li>';
      }).join('') + '</ol>';
      const details = [
        hasTasks && '事项 · ' + plan.rows.length + ' 条步骤',
        scheduled && '日历 · ' + timedCount + ' 段执行时段',
        plan.note && '随记 · ' + plan.note.title,
        targets.includes('inbox') && '收件箱 · ' + plan.title + '的方案摘要',
        targets.includes('exam') && '备考 · ' + values.examTitle + '（' + values.date + '）',
      ].filter(Boolean);
      api.openFormDrawer('核对应用预览', plan.title,
        '<div class="account-manager"><section class="account-section"><h3>关联对象</h3><p>' + api.esc(plan.objectName)
        + '</p></section><section class="account-section"><h3>将新增到</h3><ul class="skill-destinations">'
        + details.map(detail => '<li>' + api.esc(detail) + '</li>').join('') + '</ul></section>'
        + '<section class="account-section skill-preview"><h3>' + (hasDates(targets) ? '步骤与日期' : '方法预览') + '</h3>'
        + rows + '</section>'
        + '<p class="edit-hint">只新增个人记录。应用后可在原功能中编辑。</p>'
        + '<p class="edit-error" id="skill-error" role="alert" hidden></p></div>',
        button('返回调整', 'skill-back', false) + '<span class="spacer"></span>' + button('确认应用', 'skill-confirm', true));
      api.$('#skill-back').addEventListener('click', () => showSetup(id, values));
      api.$('#skill-confirm').addEventListener('click', () => {
        try {
          const result = confirm(id, values, plan);
          showResult(result, id, values);
        } catch (error) {
          showError(error.message);
        }
      });
      heading();
    }

    function showResult(result, id, values) {
      const links = destinations.filter(target => asArray(result.targets).includes(target.id) && api.featureAvailable(target.id));
      api.openFormDrawer('方案已应用', result.title,
        '<div class="account-manager"><section class="account-section"><h3>已写入工作台</h3><p>'
        + api.esc(objectName(result.objectId)) + ' · ' + api.esc(result.anchor || '无排期') + '</p>'
        + '<p>从下面打开本次生成的内容。</p>'
        + '<div class="account-overview-actions">'
        + links.map(target => '<button class="btn btn-ghost btn-sm" type="button" data-skill-result="' + target.id + '">打开' + target.name + '</button>').join('')
        + '</div></section></div>',
        button('换日期或对象', 'skill-back', false) + '<span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="button" data-close-edit>完成</button>');
      api.$('#skill-back').addEventListener('click', () => showSetup(id, values));
      api.$$('[data-skill-result]').forEach(button => {
        button.addEventListener('click', () => api.openResult(button.dataset.skillResult, result));
      });
      heading();
    }

    function showError(message) {
      const error = api.$('#skill-error');
      error.textContent = message;
      error.hidden = false;
    }

    api.$('#template-list').addEventListener('click', event => {
      const trigger = event.target.closest('[data-apply-template]');
      if (trigger) open(trigger.dataset.applyTemplate);
    });

    return { open, describe: id => availableDestinations(id).map(target => target.name) };
  }

  if (typeof module === 'object' && module.exports) module.exports = { createService };
  else window.JWAppSkillApplication = { create };
})();
