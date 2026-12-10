(function () {
  'use strict';

  function create(api) {
    const modelForm = api.$('#model-settings-form');
    const modelMode = api.$('#model-mode');
    const modelProvider = api.$('#model-provider');
    const modelHost = api.$('#assistant-model-host');
    const syncForm = api.$('#sync-settings-form');
    const syncProvider = api.$('#sync-provider');
    const realtime = api.$('#sync-realtime');
    const otherName = api.$('#sync-other-name');
    const storageNames = { member: '几微官方云', icloud: 'iCloud Drive', baidu: '百度网盘', onedrive: 'OneDrive' };
    const defaultHost = modelHost.value;
    const remoteNames = { deepseek: 'DeepSeek', openai: 'GPT' };
    const defaultModel = { deepseek: 'deepseek-flash', openai: 'gpt-4o-mini' };
    const localRelay = location.protocol === 'http:' && location.hostname === '127.0.0.1';
    const live = document.body.dataset.service === 'live';
    const modelName = api.$('#model-remote-name');
    const keyInput = api.$('#model-api-key');
    const relayInput = api.$('#model-relay-url');
    const clearKey = api.$('#model-clear-key');
    const modelError = api.$('#model-settings-error');
    const cloudActions = api.$('#cloud-backup-actions');
    const cloudStatus = api.$('#cloud-backup-status');
    const chooseBackup = api.$('#cloud-backup-choose');
    const saveBackup = api.$('#cloud-backup-save');
    const detachBackup = api.$('#cloud-backup-detach');
    const sessionKeys = new Map();
    let revision = 0;
    let binding;
    let timer;
    let writing = false;
    let queued = false;
    let cloudMessage = '';

    function safeRelay(value) {
      if (typeof value !== 'string' || value.length > 300) return '';
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search ? url.href : '';
      } catch { return ''; }
    }

    function usableHost(value) {
      return Array.from(modelHost.options).find(option => option.value === value && !option.disabled);
    }

    function model(useBuiltin = false) {
      const saved = api.store.serviceConfig?.model || {};
      const personal = Object.hasOwn(remoteNames, saved.provider);
      const mode = useBuiltin ? 'builtin' : saved.mode || (personal ? 'custom' : 'builtin');
      const provider = personal ? saved.provider : 'deepseek';
      const host = usableHost(saved.host) || usableHost(defaultHost);
      const name = /^[\w.:/-]{1,100}$/.test(saved.name || '') ? saved.name : defaultModel[provider] || '';
      const integrated = localRelay || (live && sessionKeys.has(provider));
      const relay = integrated ? '/__jeeweave/model' : safeRelay(saved.relay);
      const ready = !!relay && (!integrated || (sessionKeys.has(provider) && (!live || api.session())));
      if (!useBuiltin && !saved.mode && api.practice && saved.provider === 'local') return {
        provider: 'local', host: host?.value || '', hostName: host?.textContent || '', remote: false, ready: Boolean(host), revision,
      };
      if (mode === 'builtin') return {
        provider: 'watcha', host: '', hostName: '官方 AI', remote: true, name: '官方 AI',
        relay: '/__jeeweave/watcha/draft', ready: api.watchaReady(), unavailable: api.watchaUnavailable(), revision,
      };
      return { provider, host: '', hostName: remoteNames[provider], remote: true, name, relay, revision, ready };
    }

    function sync() {
      const member = api.isMember();
      const saved = api.store.serviceConfig?.sync || {};
      const provider = ['local', 'icloud', 'baidu', 'onedrive', 'other'].includes(saved.provider) || (saved.provider === 'member' && member)
        ? saved.provider : member ? 'member' : 'local';
      return {
        provider,
        realtime: provider !== 'local' && saved.realtime === true,
        otherName: typeof saved.otherName === 'string' ? saved.otherName.slice(0, 40) : '',
      };
    }

    function modelFields() {
      const remote = modelMode.value === 'custom';
      api.$('#model-remote-fields').hidden = !remote;
      api.$('#model-key-field').hidden = !(localRelay || live);
      api.$('#model-relay-field').hidden = localRelay;
      modelName.required = remote;
      modelName.disabled = !remote;
      relayInput.required = remote && !localRelay && !live;
      relayInput.disabled = !remote || localRelay;
      keyInput.disabled = !remote || !(localRelay || live);
      keyInput.placeholder = sessionKeys.has(modelProvider.value) ? '当前会话已设置，留空沿用' : '';
      clearKey.hidden = !remote || !sessionKeys.has(modelProvider.value);
    }

    function syncFields() {
      const custom = syncProvider.value === 'other';
      api.$('#sync-other-field').hidden = !custom;
      otherName.required = custom;
      otherName.disabled = !custom;
      realtime.disabled = syncProvider.value === 'local';
    }

    function refreshModelAvailability() {
      const selectedModel = model();
      api.$('#model-settings-status').textContent = selectedModel.provider === 'watcha'
        ? (selectedModel.unavailable ? '官方 AI 暂不可用，已有次数会保留。'
          : localRelay || live ? '官方 AI 优先使用注册赠礼的免费整理次数。可在「套餐与铢」查看余额。' : '当前站点尚未接入官方 AI。')
        : selectedModel.ready
        ? (selectedModel.remote ? selectedModel.hostName + ' · ' + selectedModel.name + ' · 可发起请求' : '已配置浏览器本机模型 · ' + selectedModel.hostName)
        : selectedModel.remote ? '请为当前会话设置 API Key，或在公开站点配置自有网关。' : '助手模型未配置，请选择一个模型服务。';
    }

    function render() {
      const selectedModel = model();
      const selectedSync = sync();
      const saved = api.store.serviceConfig?.model || {};
      const personal = Object.hasOwn(remoteNames, saved.provider);
      refreshModelAvailability();
      syncProvider.querySelector('[value="member"]').disabled = !api.isMember();
      modelMode.value = saved.mode || (personal ? 'custom' : 'builtin');
      modelProvider.value = personal ? saved.provider : 'deepseek';
      modelName.value = personal && saved.name ? saved.name : defaultModel[modelProvider.value];
      relayInput.value = localRelay ? '' : safeRelay(saved.relay);
      syncProvider.value = selectedSync.provider;
      realtime.checked = selectedSync.realtime;
      otherName.value = selectedSync.otherName;
      modelFields();
      syncFields();
      const name = selectedSync.provider === 'other' ? selectedSync.otherName || '其他服务' : storageNames[selectedSync.provider];
      api.$('#sync-settings-status').textContent = selectedSync.provider === 'local'
        ? '当前资料仅保存在这个浏览器。'
        : name + ' · ' + (selectedSync.provider === 'member' ? '官方云尚未接通，可选择已有网盘目录。' : '通过同步文件夹保存备份。');
      if (binding && binding.provider !== selectedSync.provider) disconnectBackup();
      renderBackup();
    }

    function save(key, value) {
      if (!api.commit('serviceConfig', () => {
        api.store.serviceConfig = { ...api.store.serviceConfig, [key]: value };
      })) return false;
      render();
      api.onChanged(key);
      api.showToast(key === 'model' ? '已保存模型配置' : '已保存同步偏好');
      return true;
    }

    function renderBackup() {
      const config = sync();
      cloudActions.hidden = config.provider === 'local';
      detachBackup.hidden = !binding;
      saveBackup.disabled = !binding || writing;
      cloudStatus.textContent = cloudMessage || (binding ? '已连接 ' + binding.handle.name + ' · ' + (config.realtime ? '自动更新开启' : '手动保存') : '选择云盘同步文件夹中的 JSON 备份位置。');
    }

    function disconnectBackup() {
      clearTimeout(timer);
      queued = false;
      binding = undefined;
      cloudMessage = '';
      renderBackup();
    }

    async function writeBackup() {
      if (!binding || api.practice || binding.session !== api.session()) return;
      if (writing) { queued = true; return; }
      const target = binding;
      const current = () => target === binding && target.session === api.session() && target.provider === sync().provider;
      writing = true;
      let stream;
      try {
        const before = await target.handle.getFile();
        if (!current()) return;
        if (before.lastModified !== target.modified || before.size !== target.size) {
          disconnectBackup();
          cloudMessage = '备份文件在别处发生变化。请核对后重新选择保存位置。';
          return;
        }
        stream = await target.handle.createWritable();
        if (!current()) return;
        await stream.write(api.backupText());
        if (!current()) return;
        await stream.close();
        stream = undefined;
        const saved = await target.handle.getFile();
        if (!current()) return;
        Object.assign(target, { modified: saved.lastModified, size: saved.size });
        cloudMessage = '已更新 ' + saved.name + ' · ' + new Date().toLocaleTimeString('zh-CN');
      } catch {
        if (target === binding) {
          disconnectBackup();
          cloudMessage = '无法写入备份文件，请检查网盘目录权限并重新连接。';
        }
      } finally {
        if (stream) await stream.abort().catch(() => {});
        writing = false;
        if (queued) { queued = false; scheduleBackup(); }
        renderBackup();
      }
    }

    function scheduleBackup() {
      if (!binding || !sync().realtime || api.practice) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (sync().realtime) writeBackup(); }, 500);
    }

    chooseBackup.addEventListener('click', async () => {
      if (api.practice) { cloudMessage = '请退出示例工作区后连接备份文件。'; renderBackup(); return; }
      const session = api.session();
      if (!session) { cloudMessage = '登录后可以连接备份文件。'; renderBackup(); return; }
      const provider = sync().provider;
      if (!window.showSaveFilePicker) { api.exportJSON(); return; }
      chooseBackup.disabled = true;
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: 'jeeweave-backup.json', types: [{ description: '几微 JSON 备份', accept: { 'application/json': ['.json'] } }] });
        const file = await handle.getFile();
        if (session !== api.session() || sync().provider !== provider || provider === 'local') return;
        disconnectBackup();
        binding = { handle, provider, session, modified: file.lastModified, size: file.size };
        await writeBackup();
      } catch (error) {
        if (session === api.session() && error.name !== 'AbortError') cloudMessage = '无法选择备份文件，可使用下方「导出 JSON」。';
      } finally {
        chooseBackup.disabled = false;
        renderBackup();
      }
    });
    saveBackup.addEventListener('click', writeBackup);
    detachBackup.addEventListener('click', disconnectBackup);

    modelProvider.addEventListener('change', () => {
      modelName.value = modelProvider.value === model().provider ? model().name : defaultModel[modelProvider.value] || '';
      keyInput.value = '';
      modelError.hidden = true;
      modelFields();
    });
    modelMode.addEventListener('change', () => {
      modelError.hidden = true;
      modelFields();
    });
    clearKey.addEventListener('click', () => {
      sessionKeys.delete(modelProvider.value);
      keyInput.value = '';
      revision++;
      render();
      api.onChanged('model');
    });
    syncProvider.addEventListener('change', syncFields);
    modelForm.addEventListener('submit', event => {
      event.preventDefault();
      if (modelMode.value === 'builtin') {
        save('model', { ...api.store.serviceConfig?.model, mode: 'builtin' });
        return;
      }
      const provider = modelProvider.value;
      const name = modelName.value.trim();
      const key = keyInput.value.trim();
      const relay = safeRelay(relayInput.value.trim());
      modelError.hidden = true;
      if (Object.hasOwn(remoteNames, provider)) {
        const error = !/^[\w.:/-]{1,100}$/.test(name) ? '请填写有效的模型 ID。'
          : (localRelay || live) && key && !/^[!-~]{1,512}$/.test(key) ? '请填写有效的 API Key。'
            : !(relay || ((localRelay || live) && (key || sessionKeys.has(provider)))) ? '请填写 API Key 或自有 HTTPS 网关地址。' : '';
        if (error) { modelError.textContent = error; modelError.hidden = false; return; }
      }
      if (!save('model', { mode: 'custom', provider, name, relay: localRelay ? '' : relay })) return;
      if ((localRelay || live) && key && Object.hasOwn(remoteNames, provider)) sessionKeys.set(provider, key);
      keyInput.value = '';
      revision++;
      render();
      api.onChanged('model');
    });
    syncForm.addEventListener('submit', event => {
      event.preventDefault();
      const provider = syncProvider.value;
      if (provider === 'member' && !api.isMember()) return;
      const label = otherName.value.trim();
      if (provider === 'other' && !label) {
        otherName.setCustomValidity('请填写服务名称。');
        otherName.reportValidity();
        return;
      }
      save('sync', { provider, realtime: provider !== 'local' && realtime.checked, otherName: provider === 'other' ? label : '' });
    });
    otherName.addEventListener('input', () => otherName.setCustomValidity(''));

    function resetModelSession() {
      sessionKeys.clear();
      keyInput.value = '';
      revision++;
      render();
      api.onChanged();
    }

    async function requestModel(messages, signal, mode, useBuiltin = false) {
      const config = model(useBuiltin);
      if (config.provider === 'watcha') return api.watchaDraft(messages[1].content, mode, signal);
      if (!config.remote || !config.ready) throw Error('请先保存模型配置。');
      const headers = { 'Content-Type': 'application/json' };
      const integrated = config.relay === '/__jeeweave/model';
      if (integrated) {
        headers.Authorization = 'Bearer ' + (live ? api.session() : sessionKeys.get(config.provider));
        if (live) headers['X-Model-API-Key'] = sessionKeys.get(config.provider);
      }
      let response;
      try {
        response = await fetch(config.relay, { method: 'POST', headers, signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
          body: JSON.stringify({ ...(integrated ? { provider: config.provider } : {}), model: config.name, messages, stream: false }) });
      } catch (error) {
        if (signal.aborted) throw error;
        throw Error('无法连接模型接口。请检查网络或网关的跨域设置。');
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(integrated && typeof data.error === 'string' ? data.error : '模型接口返回错误（' + response.status + '）。');
      const content = integrated ? data.content : data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw Error('模型没有返回可用内容。');
      return content.slice(0, 8000);
    }

    function syncStatus() {
      const config = sync();
      const name = config.provider === 'local' ? '仅保存在本机' : storageNames[config.provider] || config.otherName || '其他云端服务';
      return { ...config, name, connected: binding?.provider === config.provider };
    }

    return { render, refreshModelAvailability, model, syncStatus, requestModel, scheduleBackup, resetModelSession, disconnectBackup };
  }

  window.JWAppServiceSettings = { create };
})();
