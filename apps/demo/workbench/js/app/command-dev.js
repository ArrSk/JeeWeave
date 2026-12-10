(function () {
  'use strict';

  const fields = {
    'edit-form': ['items', { title: 'edit-title', place: 'edit-place', remark: 'edit-remark', kind: 'edit-kind', date: 'edit-date', start: 'edit-start', end: 'edit-end' }],
    'inbox-form': ['inbox', { text: 'inbox-text', source: 'inbox-source', object: 'inbox-object', remark: 'inbox-remark' }],
    'note-form': ['notes', { title: 'note-title', body: 'note-body', object: 'note-object' }],
    'cost-form': ['costs', { title: 'cost-title', amount: 'cost-amount', category: 'cost-cat', date: 'cost-date', time: 'cost-time', object: 'cost-object', remark: 'cost-remark' }],
    'member-form': ['contacts', { name: 'm-name', kind: 'm-kind' }],
    'belonging-form': ['belongings', { name: 'b-name', kind: 'b-kind', due: 'b-date', object: 'b-object', place: 'b-place' }],
    'template-form': ['templates', { name: 't-name', steps: 't-steps', object: 'template-object' }],
    'object-form': ['objects', { name: 'obj-name', kind: 'obj-kind', stages: 'obj-stages' }],
    'course-form': ['courses', { name: 'cname', day: 'cday', start: 'cstart', end: 'cend', teacher: 'cteacher', room: 'croom' }],
    'exam-form': ['exam', { title: 'exam-title', date: 'exam-date', object: 'exam-object', cap: 'exam-cap', scope: 'exam-scope' }],
    'reference-form': ['refman', { title: 'r-title', source: 'r-source', year: 'r-year', object: 'r-object' }],
    'file-index-form': ['files', { name: 'index-name', type: 'index-type', size: 'index-size', object: 'index-object' }]
  };

  function prepareForm(id, args, knownObjects, courseWeeks) {
    const group = id.split('.')[0];
    const values = { ...args };
    let weeks;
    if (group === 'courses') {
      if (values.day !== undefined) {
        if (!Number.isInteger(values.day) || values.day < 1 || values.day > 7) throw Error('星期请选择 1 至 7。');
        values.day--;
      }
      if (values.weeks !== undefined) weeks = courseWeeks(values.weeks);
    }
    if (group === 'items' && values.due) {
      if (values.kind && values.kind !== 'deadline' || values.date && values.date !== values.due) throw Error('--due 需要截止类型，且不能与 --date 冲突。');
      Object.assign(values, { kind: 'deadline', date: values.due });
    }
    if (group === 'items' && values.kind === 'deadline' && !Object.hasOwn(values, 'start')) values.start = '';
    let objects;
    if (Object.hasOwn(values, 'objects')) {
      objects = Array.from(new Set(values.objects.split(/[,，]/).map(id => id.trim()).filter(Boolean)));
      if (objects.length > 2 || objects.some(id => !Object.hasOwn(knownObjects, id))) throw Error('请选择最多两个已有对象。');
    }
    if (values.object && !Object.hasOwn(knownObjects, values.object)) throw Error('所属对象不存在。');
    let methods;
    if (Object.hasOwn(values, 'methods')) {
      if (Object.hasOwn(values, 'contact')) throw Error('请使用 --contact 或 --methods 其中一种。');
      try { methods = JSON.parse(values.methods); } catch (error) { throw Error('--methods 需要 JSON 数组。'); }
      if (!Array.isArray(methods) || methods.length > 8 || methods.some(method => typeof method?.kind !== 'string' || typeof method?.value !== 'string')) throw Error('最多填写 8 条包含 kind 和 value 的联系方式。');
    } else if (Object.hasOwn(values, 'contact')) {
      methods = [{ kind: '其他', value: values.contact }];
    }
    if (values.remind !== undefined && (!Number.isInteger(values.remind) || values.remind < 0 || values.remind > 525600)) throw Error('提醒须为 0 到 525600 分钟。');
    return () => {
      const form = document.querySelector('#drawer-body form');
      const config = fields[form?.id];
      if (config?.[0] !== group) throw Error('没有打开对应的新建表单。');
      function set(control, value) {
        control.value = value;
        const disclosure = control.closest('details');
        if (value && disclosure) disclosure.open = true;
        control.dispatchEvent(new Event('input', { bubbles: true }));
        control.dispatchEvent(new Event('change', { bubbles: true }));
      }
      Object.entries(config[1]).forEach(([key, control]) => {
        if (Object.hasOwn(values, key)) set(document.getElementById(control), values[key]);
      });
      if (group === 'courses') {
        if (weeks) Array.from(form.querySelectorAll('[data-week]')).forEach(chip => {
          if (chip.classList.contains('is-on') !== weeks.includes(Number(chip.dataset.week))) chip.click();
        });
        if (values.color) form.querySelector('[data-color-pick="' + CSS.escape(values.color) + '"]')?.click();
      }
      if (group === 'objects' && values.color) form.querySelector('[name="obj-color"][value="' + CSS.escape(values.color) + '"]')?.click();
      if (objects) {
        const chips = Array.from(form.querySelectorAll('[data-obj-chip]'));
        chips.filter(chip => chip.classList.contains('is-on') && !objects.includes(chip.dataset.objChip)).forEach(chip => chip.click());
        chips.filter(chip => !chip.classList.contains('is-on') && objects.includes(chip.dataset.objChip)).forEach(chip => chip.click());
      }
      if (methods) {
        methods.forEach((method, index) => {
          if (index) form.querySelector('[data-contact-add]').click();
          const row = form.querySelectorAll('[data-contact-row]')[index];
          set(row.querySelector('select'), method.kind);
          set(row.querySelector('input'), method.value);
        });
      }
      if (values.remind !== undefined) {
        const select = form.querySelector('#edit-remind');
        const direct = Array.from(select.options).some(option => option.value === String(values.remind));
        set(select, direct ? String(values.remind) : 'custom');
        if (!direct) {
          set(form.querySelector('#edit-remind-unit'), '1');
          set(form.querySelector('#edit-remind-amount'), values.remind);
        }
      }
      form.querySelector('input, textarea, select')?.focus();
    };
  }

  function install(api) {
    const $ = selector => document.querySelector(selector);
    const toggle = $('#command-dev-toggle');
    const unlimited = $('#internal-unlimited');
    let authenticated = false;
    const enabled = () => authenticated && toggle.checked;
    const dialog = $('#command-dev-dialog');
    const preview = $('#command-dev-preview');
    const output = $('#command-dev-text');
    const search = $('#command-dev-search');
    const drawer = $('#drawer');
    const body = $('#drawer-body');
    const recent = [];
    const original = new WeakMap();
    const value = id => document.getElementById(id)?.value;
    const objects = form => Array.from(form.querySelectorAll('[data-obj-chip].is-on'), button => button.dataset.objChip).join(',');

    function currentDraft() {
      const form = body.querySelector('form');
      if (!form) return null;
      if (form.id === 'homework-form' && form.dataset.commandMode !== 'create') {
        const id = value('homework-target') || form.dataset.commandRecord;
        const date = value('homework-date');
        const args = form.dataset.commandMode === 'schedule'
          ? { id, on: date, from: value('homework-start'), until: value('homework-end') }
          : { id, date, start: value('notice-time') };
        return { command: window.JWCommands.format('items.update', args), form };
      }
      const config = fields[form.id];
      if (!config) return { command: '', form };
      const [group, controls] = config;
      const args = Object.fromEntries(Object.entries(controls).map(([key, id]) => [key, value(id)?.trim()]));
      if (group === 'items') {
        args.objects = objects(form);
        args.remind = api.readAdvanceReminder('edit');
        if (args.kind === 'deadline') delete args.end;
      }
      if (group === 'contacts') {
        args.objects = objects(form);
        args.methods = JSON.stringify(Array.from(form.querySelectorAll('[data-contact-row]'), row => ({
          kind: row.querySelector('select').value, value: row.querySelector('input').value.trim()
        })).filter(method => method.value));
      }
      if (group === 'courses') {
        args.day = Number(args.day) + 1;
        args.weeks = Array.from(form.querySelectorAll('[data-week].is-on'), chip => chip.dataset.week).join(',');
        args.color = form.querySelector('[data-color-pick].is-on')?.dataset.colorPick;
      }
      if (group === 'objects') args.color = form.querySelector('[name="obj-color"]:checked')?.value;
      const id = form.dataset.commandRecord;
      if (id) {
        if (!api.hostCommands.describe(group + '.update')) return { command: '', form };
        if (!original.has(form)) original.set(form, Object.assign({}, args));
        const before = original.get(form);
        Object.keys(args).forEach(key => { if (args[key] === before[key]) delete args[key]; });
        if (!Object.keys(args).length) return { command: '', form, unchanged: true };
      }
      return { command: window.JWCommands.format(group + (id ? '.update' : '.new'), id ? { id, ...args } : args), form };
    }

    function paintPreview() {
      const draft = enabled() && drawer.classList.contains('is-open') ? currentDraft() : null;
      preview.hidden = !draft;
      output.textContent = preview.hidden ? '' : draft.command || (draft.unchanged ? '修改字段后显示命令。' : '此表单尚未注册可执行命令。');
    }

    function element(tag, text) {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    }

    function paintCatalog() {
      const term = search.value.trim().toLowerCase();
      const specs = new Map(api.hostCommands.list().map(entry => [entry.id, entry]));
      const entries = new Map(api.buildCommands().filter(entry => entry.kind !== 'record').map(entry => [entry.id, entry]));
      const rows = [];
      entries.forEach((entry, id) => {
        const params = specs.get(id)?.params || [];
        const short = params.map(param => '--' + param.name + ' / -' + param.short + '　' + param.label + (param.required ? '（必填）' : ''));
        if (![id, entry.name, ...short].some(text => text.toLowerCase().includes(term))) return;
        const row = document.createElement('details');
        row.append(element('summary', entry.name + ' · /' + id + (entry.available ? '' : ' · 所属功能未开启')));
        if (short.length) {
          const list = document.createElement('ul');
          short.forEach(text => list.append(element('li', text)));
          row.append(list);
        } else row.append(element('p', '无参数'));
        rows.push(row);
      });
      $('#command-dev-catalog').replaceChildren(...(rows.length ? rows : [element('p', '没有匹配的命令。')]));
      $('#command-dev-recent').replaceChildren(...(recent.length ? recent : ['还没有记录操作。']).map(text => element('li', text)));
    }

    function remember(description) {
      if (!enabled() || !description) return;
      recent.unshift(description);
      recent.length = Math.min(recent.length, 15);
      if (dialog.open) paintCatalog();
    }

    const newButtons = [
      ['[data-quick-add]', '/items.new'], ['[data-new-inbox]', '/inbox.new'],
      ['[data-new-note]', '/notes.new'], ['[data-new-cost]', '/costs.new'], ['[data-new-member]', '/contacts.new'],
      ['[data-new-belonging]', '/belongings.new'], ['[data-belonging-finish]', '/belongings.update'], ['[data-toggle-block]', '/items.update'],
      ['[data-new-template]', '/templates.new'], ['[data-new-course]', '/courses.new'], ['[data-new-object]', '/objects.new'],
      ['[data-exam-new]', '/exam.new'], ['[data-new-ref]', '/refman.new'], ['[data-new-file]', '/files.new']
    ];
    const saves = '[data-create-block], [data-save-block], [data-inbox-save], [data-note-save], [data-cost-save], [data-member-save], [data-homework-confirm], [data-belonging-save]';
    document.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !enabled()) return;
      if (button.matches('[data-command-dev-open]')) {
        paintCatalog();
        dialog.showModal();
        search.focus();
        return;
      }
      if (dialog.contains(button)) return;
      const label = button.getAttribute('aria-label') || button.textContent.trim();
      const known = newButtons.find(([selector]) => button.matches(selector));
      if (known) remember(label + ' · ' + known[1]);
      else if (button.matches('[data-community-detail]')) remember(label + ' · ' + window.JWCommands.format('community.open', { id: button.dataset.communityDetail }));
      else if (button.matches('[data-community-apply]')) remember(label + ' · ' + window.JWCommands.format('community.apply', { id: button.dataset.communityApply }));
      else if (button.dataset.communityCommand) remember(label + ' · ' + button.dataset.communityCommand);
      else if (button.matches('[data-feature-toggle], [data-feature-delete], [data-feature-restore], [data-install]')) remember(label + ' · /plugins.update');
      else if (button.matches(saves)) {
        const draft = currentDraft();
        if (draft?.command) remember(label + ' · ' + draft.command.split(' ')[0]);
      } else {
        const entry = button.dataset.nav ? api.buildCommands().find(command => command.route === button.dataset.nav) : null;
        if (entry || button.dataset.commandId) remember(label + ' · /' + (entry?.id || button.dataset.commandId));
        else if (label && button.closest('.view, #drawer') && !button.matches('[data-obj-chip]')) remember(label + ' · 无已映射命令');
      }
      queueMicrotask(paintPreview);
    }, true);
    document.addEventListener('submit', event => {
      if (!enabled() || !body.contains(event.target) || event.submitter?.matches(saves)) return;
      const draft = currentDraft();
      if (draft?.command) remember('提交表单 · ' + draft.command.split(' ')[0]);
    }, true);
    body.addEventListener('input', paintPreview);
    body.addEventListener('change', paintPreview);
    new MutationObserver(paintPreview).observe(body, { childList: true, subtree: true });
    new MutationObserver(paintPreview).observe(drawer, { attributes: true, attributeFilter: ['class'] });
    search.addEventListener('input', paintCatalog);

    function setEnabled() {
      const active = enabled();
      if (!active) {
        unlimited.checked = false;
        if (dialog.open) dialog.close();
        recent.length = 0;
      }
      document.querySelectorAll('[data-command-dev-open], [data-internal-only]').forEach(node => { node.hidden = !active; });
      unlimited.disabled = !active;
      api.onAccessChanged(active, active && unlimited.checked);
      paintPreview();
    }

    function setAuthorized(next) {
      authenticated = next;
      toggle.checked = false;
      toggle.disabled = !next;
      $('#internal-dev-settings').hidden = !next;
      setEnabled();
    }
    toggle.addEventListener('change', setEnabled);
    unlimited.addEventListener('change', () => api.onAccessChanged(enabled(), enabled() && unlimited.checked));
    setAuthorized(false);
    return setAuthorized;
  }

  window.JWAppCommandDev = { install: install, prepareForm: prepareForm };
})();
