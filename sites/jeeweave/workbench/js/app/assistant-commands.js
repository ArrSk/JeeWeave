(function () {
  'use strict';

  function install(api) {
    const $ = api.$;
    const protocol = window.JWAssistantPlan;
    const host = api.hostCommands;
    const dock = $('#dock');
    const form = $('#assistant-form');
    const input = $('#assistant-input');
    const send = form.querySelector('button');
    const section = $('#assistant-text');
    const review = $('#assistant-text-review');
    const status = $('#assistant-text-status');
    const configuration = $('#assistant-configuration');
    const viewActions = new Set(['community.open', 'community.apply', 'objects.filter', 'objects.clear']);
    let last = [];
    let pending = [];
    let selected = null;
    let request = null;
    let source = '';
    let originView = '';
    let modelRevision = '';

    function assistantAvailable() {
      return api.featureOn('assistant') && api.installStage('assistant') === 'opened';
    }

    function refreshConfiguration() {
      const model = api.model();
      const ready = model.ready && model.remote;
      const revision = [model.provider, model.revision, model.relay, model.name].join(':');
      if (request && modelRevision && modelRevision !== revision) {
        request.abort();
        request = null;
        status.textContent = '模型已切换。原文和草稿已保留。';
        render();
      }
      modelRevision = revision;
      configuration.hidden = ready;
      const checking = api.checkingAssistantModel();
      configuration.querySelector('b').textContent = checking ? '正在检查可用模型' : '请配置远程模型';
      $('#assistant-configuration-status').textContent = checking ? '正在查询当前账号的 AI 次数。' :
        '可配置个人 API，或登录后使用账号内可用的 AI 次数。';
      send.disabled = !ready || Boolean(request);
      form.hidden = !ready;
      $('#assistant-entry').hidden = !ready;
      $('#assistant-entry > b').textContent = '用一句话新建、查找或修改';
      $('[data-assistant-mode]').hidden = true;
      if (ready) section.hidden = false;
      input.placeholder = '例如：把刚才的随记改名，再记一笔 35 元打印费';
      input.maxLength = 1000;
      input.setAttribute('aria-label', '助手请求');
    }

    function restoreOrigin() {
      if (originView && !document.querySelector('[data-view="' + CSS.escape(originView) + '"][data-active]')) api.go(originView);
    }

    function toggleDock(force) {
      const open = typeof force === 'boolean' ? force : !dock.classList.contains('is-open');
      if (open && !assistantAvailable()) return;
      if (open && !dock.classList.contains('is-open')) {
        const active = document.querySelector('[data-view][data-active]');
        originView = active?.dataset.view || '';
        selected = api.selectedAssistantRecord(originView);
        api.closePanelsExcept('dock');
      }
      if (!open && request) {
        request.abort();
        request = null;
        status.textContent = '已停止本次请求。';
      }
      dock.inert = !open;
      dock.classList.toggle('is-open', open);
      $('#btn-assistant').classList.toggle('is-on', open);
      if (open) api.ensureAssistantModel();
      refreshConfiguration();
      if (open) render();
    }

    function dispose(steps) {
      steps.forEach(step => { if (step.pack) host.discard(step.pack.ticket); });
    }

    function resetTextDraft() {
      request?.abort();
      request = null;
      dispose(pending);
      pending = [];
      last = [];
      selected = null;
      source = '';
      input.value = '';
      review.replaceChildren();
      status.textContent = '';
      refreshConfiguration();
    }

    function catalog() {
      return host.list().filter(entry => entry.available && !viewActions.has(entry.id)).map(entry => ({
        name: entry.id, kind: entry.kind, label: entry.label,
        args: entry.params.filter(param => param.name !== 'direct' && param.name !== 'sourceText')
          .map(param => [param.name, param.type, param.required, param.values || undefined]),
      }));
    }

    function group(name) {
      return name.split('.')[0];
    }

    function reference(step) {
      const args = Object.fromEntries(Object.entries(step.args || {})
        .filter(([key]) => key !== 'body' && key !== 'sourceText')
        .map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 160) : value]));
      return { id: step.id, group: group(step.command), title: step.title, command: step.command, saved: Boolean(step.id),
        ...(step.id ? {} : { args }) };
    }

    function queryReferences(steps) {
      return steps.flatMap(step => step.results ? step.results.slice(0, 6).map(row => ({
        command: step.command, id: row.id, title: row.title || row.name || row.label,
      })) : [step]).slice(0, 6);
    }

    function context(text) {
      return { text, date: api.DEMO_ISO, commands: catalog(), last: last.map(reference), selected };
    }

    function requireTarget(command, target) {
      if (!target?.id || target.group !== group(command)) throw Error('要修改的记录还未确定。请选中记录，或补充它的名称。');
      return target;
    }

    function prepare(step) {
      const entry = host.describe(step.command);
      if (entry.kind === 'query') {
        const rows = host.query(step.command, step.args);
        step.results = (Array.isArray(rows) ? rows : rows ? [rows] : []).slice(0, 15);
        return;
      }
      if (step.candidates) return;
      const args = { ...step.args };
      if (step.target) args.id = requireTarget(step.command, step.target).id;
      if (step.command === 'items.new' && step.source) args.sourceText = step.source;
      step.pack = host.prepare(step.command, args);
      step.title = args.title || step.target?.title || step.pack.preview?.['标题'] || entry.label;
    }

    function bindStep(step) {
      if (step.target?.lookup) {
        if (group(step.command) !== group(step.target.lookup)) throw Error('查询功能和要修改的记录类型不一致。');
        const rows = host.query(step.target.lookup, step.target.args);
        const candidates = Array.isArray(rows) ? rows.filter(row => typeof row.id === 'string' && row.id).slice(0, 15) : [];
        if (!candidates.length) throw Error('没有找到匹配记录。请补充名称，或先打开该记录。');
        const refs = candidates.map(row => ({ ...row, group: group(step.command), title: row.title || row.label || row.name || row.id }));
        return refs.length === 1 ? { ...step, target: refs[0] } : { ...step, target: null, candidates: refs };
      }
      if (step.target?.selected) return { ...step, target: requireTarget(step.command, selected) };
      if (step.target?.row) return { ...step, target: requireTarget(step.command, last[step.target.row - 1] && reference(last[step.target.row - 1])) };
      return step;
    }

    function render() {
      section.hidden = false;
      review.replaceChildren();
      if (source) {
        const details = document.createElement('details');
        const heading = document.createElement('summary');
        heading.textContent = '本次原文';
        const text = document.createElement('p');
        text.className = 'assistant-text-source';
        text.textContent = source;
        details.append(heading, text);
        review.append(details);
      }
      pending.forEach((step, index) => {
        const row = document.createElement('fieldset');
        row.className = 'assistant-text-row';
        const legend = document.createElement('legend');
        legend.textContent = host.describe(step.command).label;
        row.append(legend);
        if (step.candidates || step.results) {
          const records = step.candidates || step.results;
          if (!records.length) row.append(document.createTextNode('没有找到匹配记录。'));
          records.forEach((record, recordIndex) => {
            const label = [record.title || record.label || record.name || record.id,
              record.deadline || record.date, record.object, record.place, record.status,
              record.category, typeof record.amount === 'number' ? record.amount + ' 元' : record.amount,
              record.excerpt, step.candidates && !record.excerpt && record.id ? '编号 ' + record.id.slice(-8) : '']
              .filter(Boolean).join(' · ');
            const line = document.createElement(step.candidates ? 'button' : 'p');
            line.textContent = label || '记录';
            if (step.candidates) {
              line.type = 'button';
              line.className = 'btn btn-ghost btn-sm';
              line.dataset.assistantChoose = index + ':' + recordIndex;
            }
            row.append(line);
          });
        } else {
          const fields = step.pack?.preview || {};
          Object.entries(fields).forEach(([key, value]) => {
            if (key === '截止' && fields.before !== undefined ||
                step.command.startsWith('items.') && ('截止' in fields || '安排' in fields) &&
                ['日期', '开始', '结束', '全天截止'].includes(key)) return;
            const label = { title: '事项', before: '原截止', after: '新截止', when: '时段', done: '完成状态' }[key] || key;
            const line = document.createElement('p');
            line.textContent = label + '：' + String(value ?? '空');
            row.append(line);
          });
        }
        review.append(row);
      });
      if (!pending.some(step => step.pack) || pending.some(step => step.candidates)) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary btn-sm';
      button.dataset.assistantApply = '';
      button.disabled = Boolean(request);
      button.textContent = '确认写入';
      review.append(button);
    }

    function installPlan(plan, text) {
      if (plan.kind === 'question') {
        status.textContent = plan.message;
        return;
      }
      const draftEdits = plan.steps.filter(step => step.target?.row && !last[step.target.row - 1]?.id);
      const next = draftEdits.length ? pending.map(step => ({ ...step, pack: null })) : [];
      const edited = new Set();
      for (const step of plan.steps) {
        if (draftEdits.includes(step)) {
          const index = step.target.row - 1;
          const original = last[index];
          if (!original || original !== pending[index] || original.command !== step.command || edited.has(index)) {
            throw Error('找不到要继续修改的草稿，请指定具体记录。');
          }
          edited.add(index);
          const args = { ...original.args, ...step.args };
          for (const [operation, field, separator] of [['appendRemark', 'remark', '；'], ['appendBody', 'body', '\n']]) {
            if (!Object.hasOwn(step.args, operation)) continue;
            args[field] = [args[field], step.args[operation]].filter(Boolean).join(separator);
            delete args[operation];
          }
          next[index] = { ...original, args, pack: null };
        } else {
          next.push(bindStep({ ...step, source: text }));
        }
      }
      if (next.length > 6) throw Error('一次最多预览六步，请拆成两次请求。');
      try { next.forEach(prepare); }
      catch (error) { dispose(next); throw error; }
      dispose(pending);
      pending = next;
      last = pending.every(step => step.results) ? queryReferences(pending) : pending;
      source = text;
      input.value = '';
      status.textContent = next.some(step => step.candidates) ? '找到多条记录，请选择要修改的那条。' :
        next.some(step => step.pack) ? '核对修改后再确认写入。' : '查找结果已返回。';
    }

    async function submit() {
      const text = input.value.trim();
      if (!text || request || !assistantAvailable() || !api.model().remote || !api.model().ready) return;
      const controller = new AbortController();
      request = controller;
      refreshConfiguration();
      render();
      status.textContent = '正在理解请求…';
      const timeout = setTimeout(() => controller.abort(), 55_000);
      try {
        const data = context(text);
        const content = await api.requestModel([
          { role: 'system', content: protocol.instructions },
          { role: 'user', content: JSON.stringify(data) },
        ], controller.signal, 'commands');
        if (request === controller && !controller.signal.aborted) installPlan(protocol.parse(content, data.commands), text);
      } catch (error) {
        if (request === controller) status.textContent = controller.signal.aborted ? '模型响应超时。原文和草稿已保留。' :
          error instanceof SyntaxError ? '模型返回的格式无法读取。原文和草稿已保留。' : error.message;
      } finally {
        clearTimeout(timeout);
        if (request === controller) {
          request = null;
          refreshConfiguration();
          render();
        }
      }
    }

    review.addEventListener('click', function (event) {
      if (request) return;
      const choice = event.target.closest('[data-assistant-choose]');
      if (choice) {
        const [stepIndex, candidateIndex] = choice.dataset.assistantChoose.split(':').map(Number);
        const step = pending[stepIndex];
        const next = { ...step, target: step.candidates[candidateIndex], candidates: null };
        try {
          prepare(next);
          pending[stepIndex] = next;
          status.textContent = pending.some(entry => entry.candidates) ? '请继续选择目标。' : '核对修改后再确认写入。';
        } catch (error) { status.textContent = error.message; }
        render();
        return;
      }
      if (!event.target.closest('[data-assistant-apply]') || pending.some(step => step.candidates)) return;
      const newDraft = pending.every(step => !step.target && !step.candidates);
      const resume = newDraft ? pending.map(({ pack, ...step }) => step) : null;
      const originalSource = source;
      if (!api.requireWorkspaceAccount(resume && function () {
        try {
          resume.forEach(prepare);
          pending = resume;
          last = pending;
          source = originalSource;
          toggleDock(true);
          status.textContent = '核对修改后再确认写入。';
          render();
        } catch (error) {
          dispose(resume);
          status.textContent = error.message;
        }
      })) return;
      let count = 0;
      const batch = pending;
      for (const step of batch) {
        if (!step.pack) continue;
        try {
          const result = host.confirm(step.pack.ticket);
          step.id = typeof result?.id === 'string' ? result.id : step.target?.id;
          step.pack = null;
          count++;
        } catch (error) {
          dispose(batch);
          batch.forEach(entry => { entry.pack = null; });
          pending = [];
          last = batch.filter(entry => entry.id);
          status.textContent = (count ? '已写入 ' + count + ' 项。其余未执行。' : '') + error.message + ' 请重新发送未完成的请求。';
          render();
          return;
        }
      }
      pending = [];
      last = queryReferences(batch);
      status.textContent = '已写入 ' + count + ' 项。可继续修改刚才的记录。';
      render();
    });

    form.addEventListener('submit', event => { event.preventDefault(); submit(); });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      form.requestSubmit();
    });
    dock.querySelectorAll('[data-assistant-example]').forEach(button => button.addEventListener('click', () => {
      input.value = button.dataset.assistantExample;
      input.focus();
    }));
    $('#dock-close').addEventListener('click', () => toggleDock(false));
    configuration.querySelector('[data-nav]').addEventListener('click', () => toggleDock(false));

    return { toggleDock, assistantAvailable, resetTextDraft,
      refreshConfiguration, restoreOrigin,
      assistantCanCreateHomework: () => assistantAvailable() && api.featureOn('inbox') && api.featureOn('tasks'),
      clearAssistantDraft: resetTextDraft };
  }

  window.JWAppCommandAssistant = { install };
})();
