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
    const sample = $('[data-assistant-sample]');
    const quota = $('#assistant-free-calls');
    const viewActions = new Set(['community.open', 'community.apply', 'objects.filter', 'objects.clear']);
    let last = [];
    let pending = [];
    let selected = null;
    let request = null;
    let saving = false;
    let needsReview = false;
    let completedBeforeReview = [];
    let trial = false;
    let trialSaved = false;
    let contextVersion = 0;
    let opener = null;
    let source = '';
    let originView = '';
    let modelRevision = '';
    let awaitingAnswer = false;
    let latestInput = '';
    let clarification = null;
    let questionChoices = [];
    const namedQueries = { notes: ['notes.find', 'text'], items: ['items.find', 'title'],
      costs: ['costs.find', 'text'], contacts: ['contacts.find', 'text'] };

    function assistantAvailable() {
      return api.featureOn('assistant') && api.installStage('assistant') === 'opened';
    }

    function refreshConfiguration() {
      const model = api.model(trial);
      const ready = model.ready && model.remote;
      const revision = [model.provider, model.revision, model.relay, model.name].join(':');
      if (request && modelRevision && modelRevision !== revision) {
        request.abort();
        request = null;
        status.textContent = '模型已切换。原文和草稿已保留。';
        render();
      }
      modelRevision = revision;
      const focusInput = ready && configuration.contains(document.activeElement);
      configuration.hidden = ready;
      $('#assistant-model-settings').hidden = !ready;
      const checking = api.checkingAssistantModel();
      const exhausted = api.freeCalls() === 0 && model.provider === 'watcha';
      configuration.querySelector('b').textContent = model.unavailable ? '官方 AI 暂不可用'
        : checking ? '正在检查可用模型' : exhausted ? '免费整理次数已用完' : '请配置远程模型';
      $('#assistant-configuration-status').textContent = model.unavailable ? '已有次数会保留。也可以切换到个人模型。'
        : checking ? '正在查询当前账号的 AI 次数。' :
        exhausted ? '可在套餐与铢中查看可用权益，或配置个人 API。' : '可配置个人 API，或登录后使用账号内可用的 AI 次数。';
      send.disabled = !ready || Boolean(request);
      form.hidden = !ready;
      form.parentElement.hidden = !ready;
      const calls = api.freeCalls();
      const memberCalls = api.memberCalls();
      quota.textContent = model.provider === 'watcha' ? [
        calls == null ? '' : '免费整理剩余 ' + calls + ' 次',
        memberCalls == null ? '' : '会员本期剩余 ' + memberCalls + ' 次',
      ].filter(Boolean).join(' · ') : '';
      quota.hidden = !quota.textContent;
      $('#assistant-entry').hidden = !ready;
      $('#assistant-entry > b').textContent = trial ? '用官方 AI 整理示例' : '用一句话新建、查找或修改';
      $('[data-assistant-mode]').hidden = true;
      const personal = api.personalWorkspace();
      sample.hidden = !personal;
      dock.querySelectorAll('[data-assistant-example]').forEach(button => { button.hidden = personal; });
      section.hidden = !status.textContent && !review.hasChildNodes();
      input.placeholder = '输入事项，或粘贴一段通知';
      input.maxLength = 1000;
      input.setAttribute('aria-label', '助手请求');
      if (focusInput) input.focus();
    }

    function restoreOrigin() {
      if (originView && !document.querySelector('[data-view="' + CSS.escape(originView) + '"][data-active]')) api.go(originView);
    }

    function toggleDock(force) {
      const open = typeof force === 'boolean' ? force : !dock.classList.contains('is-open');
      if (open && !assistantAvailable()) return;
      if (open && !dock.classList.contains('is-open')) {
        opener = document.activeElement;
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
      const restoreFocus = !open && dock.contains(document.activeElement);
      dock.inert = !open;
      dock.classList.toggle('is-open', open);
      $('#btn-assistant').classList.toggle('is-on', open);
      $('#btn-assistant').setAttribute('aria-expanded', String(open));
      if (open) api.ensureAssistantModel(trial);
      refreshConfiguration();
      if (open) {
        render();
        (form.hidden ? configuration.querySelector('button') : input).focus();
      }
      if (restoreFocus) (opener?.isConnected ? opener : $('#btn-assistant')).focus();
    }

    function dispose(steps) {
      steps.forEach(step => { if (step.pack) host.discard(step.pack.ticket); });
    }

    function resetTextDraft() {
      contextVersion++;
      saving = false;
      needsReview = false;
      completedBeforeReview = [];
      trial = false;
      trialSaved = false;
      request?.abort();
      request = null;
      dispose(pending);
      pending = [];
      last = [];
      selected = null;
      source = '';
      awaitingAnswer = false;
      latestInput = '';
      clarification = null;
      questionChoices = [];
      input.value = '';
      review.replaceChildren();
      status.textContent = '';
      refreshConfiguration();
    }

    function catalog() {
      return host.list().filter(entry => entry.available && !viewActions.has(entry.id)).map(entry => ({
        name: entry.id, kind: entry.kind, label: entry.label,
        args: entry.params.filter(param => param.name !== 'direct' && param.name !== 'sourceText')
          .map(param => [param.name, param.type, param.required, param.values || null, param.label]),
      }));
    }

    function group(name) {
      return name.split('.')[0];
    }

    function reference(step) {
      const args = Object.fromEntries(Object.entries(step.args || {})
        .filter(([key]) => key !== 'body' && key !== 'sourceText')
        .map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 160) : value]));
      return { id: step.id, group: group(step.command), title: step.title, command: step.command, saved: Boolean(step.id), args };
    }

    function queryReferences(steps) {
      return steps.flatMap(step => step.results ? step.results.map(row => ({
        command: step.command, id: row.id, title: row.title || row.name || row.label,
      })) : [step]).slice(0, 15);
    }

    function explicitRecords(text) {
      const match = /^(?:请\s*)?(?:帮我\s*)?(?:把|将)\s*[「“"]([^」”"\n]+)[」”"]/.exec(text);
      if (!match || /[；;\n]|，\s*(?:再|并|同时|把|将)/.test(text)) return [];
      const name = match[1].trim().toLowerCase();
      if (!name) return [];
      return Object.entries(namedQueries).flatMap(([recordGroup, [command, key]]) => {
        if (!host.describe(command)?.available) return [];
        return host.query(command, { [key]: match[1].trim(), ...(recordGroup === 'notes' ? { exactTitle: true } : {}) })
          .filter(row => typeof row.id === 'string' && String(row.title || row.name || '').trim().toLowerCase() === name)
          .map(row => ({ ...row, group: recordGroup, title: row.title || row.name }));
      });
    }

    function context(text, named) {
      return { text, date: api.assistantDate(), commands: catalog(),
        last: last.map((step, index) => ({ ...reference(step), row: index + 1 })), selected,
        previous: source.slice(0, 800),
        clarification: clarification && { ...clarification, candidates: questionChoices.map(({ title, group, date, excerpt }, index) =>
          ({ choice: index + 1, title, group, date, excerpt })).slice(0, 15) },
        named: named.map(({ group, title }) => ({ group, title })).slice(0, 15) };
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
      if (step.target?.choice) return { ...step, target: requireTarget(step.command, questionChoices[step.target.choice - 1]) };
      if (step.target?.row) return { ...step, target: requireTarget(step.command, last[step.target.row - 1] && reference(last[step.target.row - 1])) };
      return step;
    }

    function appendRecordLine(line, title, detail) {
      line.classList.add('assistant-record');
      const name = document.createElement('strong');
      name.textContent = title;
      line.append(name);
      if (detail) {
        const summary = document.createElement('span');
        summary.textContent = detail;
        line.append(summary);
      }
    }

    function render() {
      section.hidden = !status.textContent && !latestInput && !source && !pending.length && !questionChoices.length;
      review.replaceChildren();
      function renderSource(label, value) {
        if (!value) return;
        const details = document.createElement('details');
        const heading = document.createElement('summary');
        heading.textContent = label;
        const text = document.createElement('p');
        text.className = 'assistant-text-source';
        text.textContent = value;
        details.append(heading, text);
        review.append(details);
      }
      renderSource('本次发送', latestInput);
      if (source && source !== latestInput) renderSource('预览对应原文', source);
      const originals = [...new Set(pending.map(step => step.source))].filter(text => text && text !== latestInput && text !== source);
      originals.forEach(text => renderSource('草稿最初原文', text));
      questionChoices.forEach((record, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-ghost btn-sm';
        button.dataset.assistantAnswer = String(index);
        appendRecordLine(button, record.title, [record.date, record.excerpt || '编号 ' + record.id.slice(-8)].filter(Boolean).join(' · '));
        review.append(button);
      });
      const onlyQueries = pending.length > 0 && pending.every(step => step.results);
      let queryIndex = 0;
      pending.forEach((step, index) => {
        const row = document.createElement('fieldset');
        row.className = 'assistant-text-row';
        const legend = document.createElement('legend');
        legend.textContent = (onlyQueries ? '' : (index + 1) + ' · ') + host.describe(step.command).label;
        row.append(legend);
        if (step.candidates || step.results) {
          const records = onlyQueries ? step.results.slice(0, 15 - queryIndex) : step.candidates || step.results;
          if (!records.length) row.append(document.createTextNode(step.results?.length ? '本批最多显示前 15 条结果。' : '没有找到匹配记录。'));
          records.forEach((record, recordIndex) => {
            const title = record.title || record.label || record.name || record.id || '记录';
            const detail = [record.deadline || record.date, record.object, record.place, record.status,
              record.category, typeof record.amount === 'number' ? record.amount + ' 元' : record.amount,
              record.excerpt, step.candidates && !record.excerpt && record.id ? '编号 ' + record.id.slice(-8) : '']
              .filter(Boolean).join(' · ');
            const line = document.createElement(step.candidates ? 'button' : 'p');
            appendRecordLine(line, (onlyQueries ? (++queryIndex) + ' · ' : '') + title, detail);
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
      if (trialSaved) {
        const viewItems = document.createElement('button');
        viewItems.type = 'button';
        viewItems.className = 'btn btn-primary btn-sm';
        viewItems.dataset.assistantTrialItems = '';
        viewItems.textContent = '查看事项';
        review.append(viewItems);
      }
      if (!pending.some(step => step.pack) || pending.some(step => step.candidates)) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary btn-sm';
      button.disabled = Boolean(request || saving);
      if (awaitingAnswer) {
        button.dataset.assistantResume = '';
        button.textContent = '返回上一份预览';
      } else if (needsReview) {
        button.dataset.assistantRetry = '';
        button.textContent = '重新核对未写入项';
      } else {
        button.dataset.assistantApply = '';
        button.textContent = '确认写入';
      }
      review.append(button);
    }

    function installPlan(plan, text, named) {
      if (plan.kind === 'question') {
        awaitingAnswer = true;
        clarification = { request: clarification?.request || text, question: plan.message };
        if (named.length > 1) questionChoices = named.slice(0, 15);
        status.textContent = plan.message;
        return;
      }
      const planSource = clarification?.request || text;
      const draftEdits = plan.steps.filter(step => step.target?.row && !last[step.target.row - 1]?.id);
      const next = draftEdits.length ? pending.map(step => ({ ...step, pack: null })) : [];
      const edited = new Set();
      if (named.length > 1 && plan.steps.some(step => step.command.endsWith('.new')) && plan.steps.length === 1) {
        installPlan({ kind: 'question', message: '找到同名记录，请选择要修改的那条。' }, text, named);
        return;
      }
      for (const step of plan.steps) {
        const exact = named.filter(row => row.group === group(step.command));
        const existingWrite = host.describe(step.command)?.params.some(param => param.name === 'id');
        if (plan.steps.length === 1 && existingWrite && exact.length > 1) {
          next.push({ ...step, target: null, candidates: exact, source: planSource });
        } else if (draftEdits.includes(step)) {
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
          next.push(bindStep({ ...step, source: planSource }));
        }
      }
      if (next.length > 6) throw Error('一次最多预览六步，请拆成两次请求。');
      try { next.forEach(prepare); }
      catch (error) { dispose(next); throw error; }
      dispose(pending);
      pending = next;
      needsReview = false;
      completedBeforeReview = [];
      awaitingAnswer = false;
      clarification = null;
      questionChoices = [];
      last = pending.every(step => step.results) ? queryReferences(pending) : pending;
      source = planSource;
      if (input.value.trim() === text) input.value = '';
      status.textContent = next.some(step => step.candidates) ? '找到多条记录，请选择要修改的那条。' :
        next.some(step => step.pack) ? '核对修改后再确认写入。' : '查找结果已返回。';
    }

    async function submit(explicitText, chosen) {
      const text = (explicitText ?? input.value).trim();
      if (!text || request || saving || !assistantAvailable() || !api.model(trial).remote || !api.model(trial).ready) return;
      const controller = new AbortController();
      request = controller;
      trialSaved = false;
      latestInput = text;
      status.textContent = '正在理解请求…';
      refreshConfiguration();
      render();
      const timeout = setTimeout(() => controller.abort(), 55_000);
      try {
        const named = chosen ? [] : explicitRecords(text);
        const data = context(text, named);
        if (chosen) data.selected = chosen;
        const content = await api.requestModel([
          { role: 'system', content: protocol.instructions },
          { role: 'user', content: JSON.stringify(data) },
        ], controller.signal, 'commands', trial);
        if (request === controller && !controller.signal.aborted) {
          const plan = protocol.parse(content, data.commands);
          if (chosen && plan.kind === 'plan') {
            if (plan.steps.length !== 1 || group(plan.steps[0].command) !== chosen.group ||
                !host.describe(plan.steps[0].command)?.params.some(param => param.name === 'id')) {
              throw Error('模型返回的修改与选中的记录不一致，请重新说明。');
            }
            selected = chosen;
            plan.steps[0].target = { selected: true };
          }
          installPlan(plan, text, named);
        }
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

    review.addEventListener('click', async function (event) {
      if (request || saving) return;
      if (event.target.closest('[data-assistant-trial-items]')) {
        toggleDock(false);
        api.go('tasks');
        api.$('[data-view="tasks"] h1')?.focus();
        return;
      }
      const answer = event.target.closest('[data-assistant-answer]');
      if (answer && clarification) {
        const row = questionChoices[Number(answer.dataset.assistantAnswer)];
        if (row) submit(clarification.request, { id: row.id, group: row.group, title: row.title });
        return;
      }
      if (event.target.closest('[data-assistant-resume]')) {
        awaitingAnswer = false;
        clarification = null;
        questionChoices = [];
        status.textContent = '已返回上一份预览。核对后再确认写入。';
        render();
        return;
      }
      if (event.target.closest('[data-assistant-retry]')) {
        const next = pending.map(step => ({ ...step, pack: null }));
        try {
          next.forEach(prepare);
          pending = next;
          needsReview = false;
          status.textContent = '已重新生成预览，请核对后确认写入。';
        } catch (error) {
          dispose(next);
          status.textContent = error.message;
        }
        render();
        review.querySelector('[data-assistant-apply], [data-assistant-retry]')?.focus();
        return;
      }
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
      if (awaitingAnswer || needsReview || !event.target.closest('[data-assistant-apply]') || pending.some(step => step.candidates)) return;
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
      const written = [];
      const version = contextVersion;
      const batch = pending;
      saving = true;
      event.target.closest('[data-assistant-apply]').disabled = true;
      for (const step of batch) {
        if (!step.pack) continue;
        try {
          let result = host.confirm(step.pack.ticket);
          if (result instanceof Promise) result = await result;
          if (version !== contextVersion) return;
          if (result === false) throw Error('操作未保存。');
          step.id = typeof result?.id === 'string' ? result.id : step.target?.id;
          step.pack = null;
          written.push(step);
        } catch (error) {
          if (version !== contextVersion) return;
          saving = false;
          pending = batch.slice(batch.indexOf(step)).filter(entry => entry.pack);
          dispose(pending);
          completedBeforeReview.push(...written);
          last = queryReferences(completedBeforeReview);
          needsReview = true;
          const count = completedBeforeReview.length;
          status.textContent = (count ? '已写入 ' + count + ' 项。其余未执行。' : '') + error.message;
          render();
          review.querySelector('[data-assistant-retry]')?.focus();
          return;
        }
      }
      saving = false;
      pending = [];
      last = queryReferences(completedBeforeReview.concat(batch));
      const count = completedBeforeReview.length + written.length;
      completedBeforeReview = [];
      trialSaved = trial && batch.some(step => step.command === 'items.new');
      if (trialSaved) trial = false;
      status.textContent = '已写入 ' + count + ' 项。可继续修改刚才的记录。';
      refreshConfiguration();
      render();
      if (trialSaved) review.querySelector('[data-assistant-trial-items]')?.focus();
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
    sample.addEventListener('click', () => {
      if (input.value.trim()) {
        status.textContent = '已保留正在输入的文字。清空输入后可填入示例。';
        render();
      } else {
        input.value = examplePrompt(api.exampleNotice);
      }
      input.focus();
    });
    $('#dock-close').addEventListener('click', () => toggleDock(false));
    configuration.querySelector('[data-nav]').addEventListener('click', () => toggleDock(false));
    $('#assistant-model-settings').addEventListener('click', () => toggleDock(false));

    function examplePrompt(example) { return '请把这条通知整理成事项：' + example; }

    function openTrial(example) {
      if (!input.value.trim() && !request && !pending.length && !saving) {
        input.value = examplePrompt(example);
        trial = true;
        trialSaved = false;
      }
      toggleDock(true);
    }

    return { toggleDock, openTrial, assistantAvailable, resetTextDraft,
      refreshConfiguration, restoreOrigin,
      useSavedModel: () => { trial = false; trialSaved = false; refreshConfiguration(); },
      assistantCanCreateHomework: () => assistantAvailable() && api.featureOn('inbox') && api.featureOn('tasks'),
      clearAssistantDraft: resetTextDraft };
  }

  window.JWAppCommandAssistant = { install };
})();
