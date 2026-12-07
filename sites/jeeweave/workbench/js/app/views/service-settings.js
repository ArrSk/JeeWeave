(function () {
  'use strict';

  function create(api) {
    const modelForm = api.$('#model-settings-form');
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
    let watchaSelected = false;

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

    function model() {
      const member = api.isMember();
      const saved = api.store.serviceConfig?.model || {};
      const provider = ['none', 'local', 'deepseek', 'openai'].includes(saved.provider) || (saved.provider === 'member' && member)
        ? saved.provider : member ? 'member' : 'none';
      const host = usableHost(saved.host) || usableHost(defaultHost);
      const remote = Object.hasOwn(remoteNames, provider);
      const name = /^[\w.:/-]{1,100}$/.test(saved.name || '') ? saved.name : defaultModel[provider] || '';
      const relay = localRelay ? '/__jeeweave/model' : safeRelay(saved.relay);
      const ready = remote && !!relay && (!localRelay || sessionKeys.has(provider));
      if (api.watchaReady() && (watchaSelected || (!ready && (!api.practice || provider !== 'local')))) return {
        provider: 'watcha', host: '', hostName: 'DeepSeek', remote: true, name: 'AI 整理次数包',
        relay: '/__jeeweave/watcha/draft', ready: true, revision,
      };
      return { provider, host: host?.value || '', hostName: remote ? remoteNames[provider] : host?.textContent || '', remote, name, relay, revision,
        ready: provider === 'local' ? !!host : ready };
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
      api.$('#model-host-field').hidden = modelProvider.value !== 'local';
      const remote = Object.hasOwn(remoteNames, modelProvider.value);
      api.$('#model-remote-fields').hidden = !remote;
      api.$('#model-key-field').hidden = !localRelay;
      api.$('#model-relay-field').hidden = localRelay;
      modelName.required = remote;
      modelName.disabled = !remote;
      relayInput.required = remote && !localRelay;
      relayInput.disabled = !remote || localRelay;
      keyInput.disabled = !remote || !localRelay;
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
      const watchaOption = modelProvider.querySelector('[value="watcha"]');
      watchaOption.hidden = !api.watchaReady();
      watchaOption.disabled = watchaOption.hidden;
      api.$('#model-settings-status').textContent = selectedModel.ready
        ? (selectedModel.remote ? selectedModel.hostName + ' · ' + selectedModel.name + ' · 可发起请求' : '已配置浏览器本机模型 · ' + selectedModel.hostName)
        : selectedModel.provider === 'member'
          ? '已选择会员默认模型，当前没有可用的会员 AI 次数。'
          : selectedModel.remote ? '请为当前会话设置 API Key，或在公开站点配置自有网关。' : '助手模型未配置，请选择一个模型服务。';
    }

    function render() {
      const selectedModel = model();
      const selectedSync = sync();
      modelProvider.querySelector('[value="member"]').disabled = !api.isMember();
      refreshModelAvailability();
      syncProvider.querySelector('[value="member"]').disabled = !api.isMember();
      modelProvider.value = selectedModel.provider;
      modelHost.value = selectedModel.host;
      modelName.value = selectedModel.name;
      relayInput.value = selectedModel.remote && !localRelay ? selectedModel.relay : '';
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
      api.onChanged();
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
      if (!binding || api.practice) return;
      if (writing) { queued = true; return; }
      const target = binding;
      writing = true;
      let stream;
      try {
        const before = await target.handle.getFile();
        if (target !== binding || target.provider !== sync().provider) return;
        if (before.lastModified !== target.modified || before.size !== target.size) {
          disconnectBackup();
          cloudMessage = '备份文件在别处发生变化。请核对后重新选择保存位置。';
          return;
        }
        stream = await target.handle.createWritable();
        if (target !== binding || target.provider !== sync().provider) return;
        await stream.write(api.backupText());
        if (target !== binding) return;
        await stream.close();
        stream = undefined;
        const saved = await target.handle.getFile();
        if (target !== binding) return;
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
      const provider = sync().provider;
      if (!window.showSaveFilePicker) { api.exportJSON(); return; }
      chooseBackup.disabled = true;
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: 'jeeweave-backup.json', types: [{ description: '几微 JSON 备份', accept: { 'application/json': ['.json'] } }] });
        const file = await handle.getFile();
        if (sync().provider !== provider || provider === 'local') return;
        disconnectBackup();
        binding = { handle, provider, modified: file.lastModified, size: file.size };
        await writeBackup();
      } catch (error) {
        if (error.name !== 'AbortError') cloudMessage = '无法选择备份文件，可使用下方「导出 JSON」。';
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
    clearKey.addEventListener('click', () => {
      sessionKeys.delete(model().provider);
      keyInput.value = '';
      revision++;
      render();
      api.onChanged();
    });
    syncProvider.addEventListener('change', syncFields);
    modelForm.addEventListener('submit', event => {
      event.preventDefault();
      if (modelProvider.value === 'watcha') {
        if (api.watchaReady()) selectWatcha(true);
        return;
      }
      if (modelProvider.value === 'member' && !api.isMember()) return;
      if (modelProvider.value === 'local' && !usableHost(modelHost.value)) return;
      const provider = modelProvider.value;
      const name = modelName.value.trim();
      const key = keyInput.value.trim();
      const relay = safeRelay(relayInput.value.trim());
      modelError.hidden = true;
      if (Object.hasOwn(remoteNames, provider)) {
        const error = !/^[\w.:/-]{1,100}$/.test(name) ? '请填写有效的模型 ID。'
          : localRelay && (key ? !/^[!-~]{1,512}$/.test(key) : !sessionKeys.has(provider)) ? '请填写有效的 API Key。'
            : !localRelay && !relay ? '请填写自有 HTTPS 网关地址。' : '';
        if (error) { modelError.textContent = error; modelError.hidden = false; return; }
      }
      if (!save('model', { provider, host: modelHost.value, name: Object.hasOwn(remoteNames, provider) ? name : '', relay: localRelay ? '' : relay })) return;
      watchaSelected = false;
      if (localRelay && key && Object.hasOwn(remoteNames, provider)) sessionKeys.set(provider, key);
      keyInput.value = '';
      revision++;
      render();
      api.onChanged();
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

    function selectWatcha(enabled) {
      watchaSelected = enabled;
      revision++;
      render();
      api.onChanged();
    }

    async function requestModel(messages, signal, mode) {
      const config = model();
      if (config.provider === 'watcha') return api.watchaDraft(messages[1].content, mode, signal);
      if (!config.remote || !config.ready) throw Error('请先保存模型配置。');
      const headers = { 'Content-Type': 'application/json' };
      if (localRelay) headers.Authorization = 'Bearer ' + sessionKeys.get(config.provider);
      let response;
      try {
        response = await fetch(config.relay, { method: 'POST', headers, signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
          body: JSON.stringify({ ...(localRelay ? { provider: config.provider } : {}), model: config.name, messages, stream: false }) });
      } catch (error) {
        if (signal.aborted) throw error;
        throw Error('无法连接模型接口。请检查网络或网关的跨域设置。');
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(localRelay && typeof data.error === 'string' ? data.error : '模型接口返回错误（' + response.status + '）。');
      const content = localRelay ? data.content : data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw Error('模型没有返回可用内容。');
      return content.slice(0, 8000);
    }

    function syncStatus() {
      const config = sync();
      const name = config.provider === 'local' ? '仅保存在本机' : storageNames[config.provider] || config.otherName || '其他云端服务';
      return { ...config, name, connected: binding?.provider === config.provider };
    }

    return { render, refreshModelAvailability, model, syncStatus, requestModel, scheduleBackup, selectWatcha, usingWatcha: () => watchaSelected };
  }

  window.JWAppServiceSettings = { create };
})();
