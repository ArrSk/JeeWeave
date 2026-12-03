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
    const storageNames = { member: '几微官方云', icloud: 'iCloud', baidu: '百度网盘' };
    const defaultHost = modelHost.value;

    function usableHost(value) {
      return Array.from(modelHost.options).find(option => option.value === value && !option.disabled);
    }

    function model() {
      const member = api.isMember();
      const saved = api.store.serviceConfig?.model || {};
      const provider = ['none', 'local'].includes(saved.provider) || (saved.provider === 'member' && member)
        ? saved.provider : member ? 'member' : 'none';
      const host = usableHost(saved.host) || usableHost(defaultHost);
      return { provider, host: host?.value || '', hostName: host?.textContent || '', ready: provider === 'local' && !!host };
    }

    function sync() {
      const member = api.isMember();
      const saved = api.store.serviceConfig?.sync || {};
      const provider = ['local', 'icloud', 'baidu', 'other'].includes(saved.provider) || (saved.provider === 'member' && member)
        ? saved.provider : member ? 'member' : 'local';
      return {
        provider,
        realtime: provider !== 'local' && saved.realtime === true,
        otherName: typeof saved.otherName === 'string' ? saved.otherName.slice(0, 40) : '',
      };
    }

    function modelFields() {
      api.$('#model-host-field').hidden = modelProvider.value !== 'local';
    }

    function syncFields() {
      const custom = syncProvider.value === 'other';
      api.$('#sync-other-field').hidden = !custom;
      otherName.required = custom;
      otherName.disabled = !custom;
      realtime.disabled = syncProvider.value === 'local';
    }

    function render() {
      const selectedModel = model();
      const selectedSync = sync();
      modelProvider.querySelector('[value="member"]').disabled = !api.isMember();
      syncProvider.querySelector('[value="member"]').disabled = !api.isMember();
      modelProvider.value = selectedModel.provider;
      modelHost.value = selectedModel.host;
      syncProvider.value = selectedSync.provider;
      realtime.checked = selectedSync.realtime;
      otherName.value = selectedSync.otherName;
      modelFields();
      syncFields();
      api.$('#model-settings-status').textContent = selectedModel.ready
        ? '已配置浏览器本机模型 · ' + selectedModel.hostName
        : selectedModel.provider === 'member'
          ? '已选择会员默认模型。官方 AI 尚未接通，可改用本机模型。'
          : '助手模型未配置，请选择一个模型服务。';
      const name = selectedSync.provider === 'other' ? selectedSync.otherName || '其他服务' : storageNames[selectedSync.provider];
      api.$('#sync-settings-status').textContent = selectedSync.provider === 'local'
        ? '当前资料仅保存在这个浏览器。'
        : name + ' · 未连接。实时同步偏好已设为' + (selectedSync.realtime ? '开启。' : '关闭。');
    }

    function save(key, value) {
      if (!api.commit('serviceConfig', () => {
        api.store.serviceConfig = { ...api.store.serviceConfig, [key]: value };
      })) return;
      render();
      api.onChanged();
      api.showToast(key === 'model' ? '已保存模型配置' : '已保存同步偏好');
    }

    modelProvider.addEventListener('change', modelFields);
    syncProvider.addEventListener('change', syncFields);
    modelForm.addEventListener('submit', event => {
      event.preventDefault();
      if (modelProvider.value === 'member' && !api.isMember()) return;
      if (modelProvider.value === 'local' && !usableHost(modelHost.value)) return;
      save('model', { provider: modelProvider.value, host: modelHost.value });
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
    return { render, model };
  }

  window.JWAppServiceSettings = { create };
})();
