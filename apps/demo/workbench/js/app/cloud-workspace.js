(function () {
  'use strict';
  function install(api) {
    const panel = api.$('#workspace-cloud-panel');
    const enabled = api.$('#workspace-cloud-enabled');
    const refresh = api.$('#workspace-cloud-refresh');
    const status = api.$('#workspace-cloud-status');
    const choices = api.$('#workspace-cloud-conflicts');
    const resolveButton = api.$('#workspace-cloud-resolve');
    const { equal, merge, valid } = window.JWWorkspaceSync;
    const labels = {
      blocks: '事项与安排', standalone: '工作区记录', inbox: '收件', courses: '课表',
      courseConfig: '学期与作息', exams: '备考', objects: '对象', features: '功能设置',
      taskTemplates: '模板', stages: '对象进度',
    };
    let session;
    let key;
    let settings;
    let conflicts = [];
    let busy = false;
    let flow = 0;
    let timer;
    let upload;
    let message = '';
    let lastConflict;

    function render() {
      panel.hidden = !api.available();
      enabled.disabled = !session;
      enabled.checked = !!settings?.enabled;
      refresh.disabled = !enabled.checked || busy || !!conflicts.length;
      status.textContent = message || '在此浏览器开启后，几微会同步工作区。';
    }

    function saveSettings(next) {
      settings = next;
      try {
        localStorage.setItem(key, JSON.stringify(settings));
        return true;
      } catch { return false; }
    }

    function schedule(delay = 700) {
      clearTimeout(timer);
      if (settings?.enabled && !conflicts.length && !document.hidden) timer = setTimeout(synchronize, delay);
    }

    function changeAccount() {
      flow++;
      upload?.abort();
      clearTimeout(timer);
      session = api.available() ? api.session() : '';
      settings = null;
      key = session ? 'jw-workspace-sync:' + api.owner() : '';
      if (key) {
        try { settings = JSON.parse(localStorage.getItem(key)); } catch { /* use defaults */ }
      }
      busy = false;
      conflicts = [];
      lastConflict = null;
      choices.replaceChildren();
      choices.hidden = resolveButton.hidden = true;
      message = session ? '' : '登录后可以开启工作区同步。';
      render();
      schedule(0);
    }

    async function request(body, token, signal) {
      const response = await fetch('/__jeeweave/workspace', {
        method: 'POST', signal, cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 409) throw Error(data.error || '无法连接工作区同步服务。');
      if (!Number.isSafeInteger(data.version) || (data.workspace !== null && !valid(data.workspace))) {
        throw Error('云端工作区格式无效，已保留本机记录。');
      }
      return data;
    }

    function showConflicts(found) {
      conflicts = found;
      choices.replaceChildren(...found.map(({ id, path, title, here, there }) => {
        const row = document.createElement('div');
        row.className = 'edit-field';
        const label = document.createElement('label');
        label.className = 'edit-field';
        const text = document.createElement('span');
        text.textContent = (labels[path[0]] || '工作区') + (title ? ' · ' + title : path.length > 1 ? ' · ' + path.slice(1).join(' / ') : '');
        const select = document.createElement('select');
        select.dataset.conflict = id;
        for (const [value, name] of [['', '选择要保留的版本'], ['local', '保留本机版本'], ['remote', '保留云端版本']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = name;
          select.append(option);
        }
        label.append(text, select);
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = '查看两端内容';
        details.append(summary);
        for (const [name, value] of [['本机', here], ['云端', there]]) {
          const heading = document.createElement('strong');
          heading.textContent = name;
          const content = document.createElement('pre');
          content.className = 'workspace-version-preview';
          const preview = value === undefined ? '记录不存在或已删除' : JSON.stringify(value, null, 2);
          content.textContent = preview.length > 2400 ? preview.slice(0, 2400) + '…' : preview;
          details.append(heading, content);
        }
        row.append(label, details);
        return row;
      }));
      choices.hidden = resolveButton.hidden = !found.length;
      if (found.length) message = '有记录在两端不同，请选择要保留的版本。';
    }

    async function synchronize(resolution) {
      if (!session || !settings?.enabled || busy || !api.canApply()) return;
      const currentFlow = flow;
      const token = session;
      const controller = new AbortController();
      const current = () => flow === currentFlow && session === api.session() && settings?.enabled;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
      upload = controller;
      busy = true;
      message = '正在同步工作区…';
      render();
      let retry;
      try {
        const remote = await request({ action: 'read' }, token, signal);
        if (!current()) return;
        const local = api.snapshot();
        const prior = settings.base;
        const signatures = { local, remote };
        const selected = resolution && equal(resolution.signatures, signatures) ? resolution.values : undefined;
        const merged = !remote.workspace ? { data: local, conflicts: [] }
          : !prior && api.empty(local) ? { data: remote.workspace, conflicts: [] }
          : merge(prior, local, remote.workspace, selected);
        showConflicts(merged.conflicts);
        lastConflict = merged.conflicts.length ? signatures : null;
        if (merged.conflicts.length) return;
        if (!api.canApply()) { retry = true; return; }
        const saved = equal(merged.data, remote.workspace) ? remote
          : await request({ action: 'write', version: remote.version, workspace: merged.data }, token, signal);
        if (!current()) return;
        if (saved.conflict) {
          message = '另一设备刚更新了工作区，正在重新核对。';
          retry = true;
          return;
        }
        if (!equal(api.snapshot(), local) || !api.canApply()) {
          saveSettings({ enabled: true, base: local });
          message = '本机还有新改动，正在重新核对。';
          retry = true;
          return;
        }
        if (!equal(merged.data, local) && !api.apply(merged.data)) throw Error('无法保存到此浏览器，原有工作区已保留。');
        message = saveSettings({ enabled: true, base: api.snapshot() }) ? '工作区已同步。'
          : '已同步，浏览器空间不足，重新打开后可能需要核对版本。';
      } catch (error) {
        if (current()) message = error.name === 'TimeoutError' ? '同步超时。可稍后重试。' : error.message;
      } finally {
        if (current()) {
          busy = false;
          upload = null;
          render();
          if (retry) schedule();
        }
      }
    }
    enabled.addEventListener('change', () => {
      flow++;
      upload?.abort();
      busy = false;
      showConflicts([]);
      message = enabled.checked ? '等待同步。' : '此浏览器已关闭工作区同步。';
      saveSettings({ ...settings, enabled: enabled.checked });
      render();
      schedule(0);
    });
    refresh.addEventListener('click', () => synchronize());
    resolveButton.addEventListener('click', () => {
      const selects = [...choices.querySelectorAll('[data-conflict]')];
      const missing = selects.find(select => !select.value);
      if (missing) { missing.focus(); return; }
      synchronize({ signatures: lastConflict, values: Object.fromEntries(selects.map(select => [select.dataset.conflict, select.value])) });
    });
    window.addEventListener('focus', () => schedule(0));
    window.addEventListener('storage', event => {
      if (!key || (event.key !== key && event.key !== null)) return;
      let next;
      try { next = JSON.parse(event.newValue); } catch { return; }
      if (!!next?.enabled !== !!settings?.enabled) changeAccount();
    });
    document.addEventListener('visibilitychange', () => schedule(0));
    setInterval(() => schedule(0), 30000);
    return { changeAccount, schedule };
  }
  window.JWCloudWorkspace = { install };
})();
