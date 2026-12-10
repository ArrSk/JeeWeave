/**
 * 本地账户视图（从 app.js 迁出）。
 *
 * 资料读取、账户按钮和编辑抽屉留在模块内。
 */
(function () {
  'use strict';

  function create(api) {
    var PROFILE_COLORS = { teal: '松青', blue: '海蓝', amber: '琥珀' };
    var DEFAULT_NAME = '同学';
    var deviceName = api.$('#account-device-name');
    var deviceState = api.$('#account-device-state');
    var deviceButton = api.$('#account-device-edit');
    const signIn = api.$('#account-signin');
    const signUp = api.$('#account-signup');
    const signOut = api.$('#account-signout');
    const editProfile = api.$('#local-profile-action');
    const sessionKey = 'jeeweave.preview.session';
    const accountService = document.body.dataset.service === 'live' ||
      (location.hostname === '127.0.0.1' && location.protocol === 'http:');
    let account = null;
    let expiryTimer;
    const contacts = {
      phone: { label: '手机号', type: 'tel', example: '19900000000',
        mask: value => /^1\d{10}$/.test(value) ? value.slice(0, 3) + '••••' + value.slice(-4) : '',
        error: '请输入 11 位示例手机号。' },
      email: { label: '邮箱', type: 'email', example: 'demo@example.com',
        mask: value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value[0] + '•••@' + value.split('@')[1][0] + '•••' : '',
        error: '请输入形如 demo@example.com 的示例邮箱。' },
    };
    Object.entries(contacts).forEach(([key, contact]) => {
      const button = api.$('[data-bind-contact="' + key + '"]');
      button.addEventListener('click', () => openContact(key, contact, button));
    });

    function showAuthForm(register, resume, emailValue) {
      const action = register ? '注册' : '登录';
      const formId = 'account-auth-form';
      api.openFormDrawer(action, resume ? '注册或登录后即可继续。' : '',
        '<form class="edit-form" id="' + formId + '">'
        + '<div class="edit-field"><label for="account-auth-email">邮箱</label><input id="account-auth-email" type="email" maxlength="120" autocomplete="username" required></div>'
        + '<div class="edit-field"><label for="account-auth-password">密码</label><input id="account-auth-password" type="password" minlength="8" maxlength="128" autocomplete="'
        + (register ? 'new-password' : 'current-password') + '" required></div>'
        + (register ? '<div class="edit-field"><label for="account-auth-confirm">确认密码</label><input id="account-auth-confirm" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></div>' : '')
        + '<p class="edit-error" id="account-auth-error" role="alert" hidden></p></form>',
        '<button class="btn btn-ghost btn-sm" id="account-switch-auth" type="button">' +
        (register ? '已有账号，登录' : '注册账号') + '</button><span class="spacer"></span>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="' + formId + '">' + action + (resume ? '并继续' : '') + '</button>');
      const form = api.$('#' + formId);
      const email = api.$('#account-auth-email');
      const password = api.$('#account-auth-password');
      const confirmation = api.$('#account-auth-confirm');
      const error = api.$('#account-auth-error');
      const submit = api.$('[form="' + formId + '"]');
      email.value = emailValue || '';
      email.focus();
      api.$('#account-switch-auth').addEventListener('click', () => showAuthForm(!register, resume, email.value));
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        error.hidden = true;
        if (confirmation && password.value !== confirmation.value) {
          error.textContent = '两次输入的密码不一致。';
          error.hidden = false;
          confirmation.focus();
          return;
        }
        submit.disabled = true;
        const payload = JSON.stringify({ email: email.value.trim(), password: password.value });
        password.value = '';
        if (confirmation) confirmation.value = '';
        try {
          if (!accountService) {
            throw Error('当前站点尚未接入账户服务。');
          }
          const endpoint = '/__jeeweave/accounts/' + (register ? 'register' : 'login');
          const response = await fetch(endpoint, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
          });
          const result = await response.json().catch(() => null);
          if (!response.ok || typeof result?.email !== 'string' || typeof result.developer !== 'boolean' ||
              !/^jw_[\w-]+$/.test(result.userId || '') || !/^[\w-]{43}$/.test(result.session || '')) {
            throw Error(result?.error || '账户服务暂不可用。');
          }
          if (!form.isConnected || !api.$('#drawer').classList.contains('is-open')) return;
          api.closeEditor();
          await acceptAccount(result);
          if (account !== result) return;
          if (resume) resume();
          else (signOut.getClientRects().length ? signOut : api.$('#account-button')).focus();
          api.showToast(register ? '账户已创建并登录' : '已登录');
        } catch (failure) {
          error.textContent = failure instanceof TypeError ? '无法连接账户服务。' : failure.message;
          error.hidden = false;
          if (form.isConnected) password.focus();
        } finally {
          submit.disabled = false;
        }
      });
    }

    async function acceptAccount(result) {
      clearTimeout(expiryTimer);
      account = result;
      try { sessionStorage.setItem(sessionKey, result.session); } catch {}
      if (Number.isFinite(result.expires)) {
        const now = Number.isFinite(result.serverTime) ? result.serverTime : Date.now();
        expiryTimer = setTimeout(() => endAccount(false), Math.max(0, result.expires - now));
      }
      await api.onAccountChanged(account);
      if (account === result) renderAuth();
    }

    async function restoreSession() {
      let token;
      try { token = sessionStorage.getItem(sessionKey); } catch { return; }
      if (!token || !accountService) return;
      try {
        const response = await fetch('/__jeeweave/accounts/session', {
          method: 'POST', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
        });
        if (response.ok) {
          const result = await response.json();
          if (!account) await acceptAccount(result);
        }
        else if (response.status === 401) sessionStorage.removeItem(sessionKey);
      } catch {}
    }

    function renderAuth() {
      const status = api.$('#account-signin-status');
      status.hidden = !account;
      status.textContent = account ? '已登录' : '';
      const email = api.$('#account-signin-email');
      email.hidden = !account;
      email.textContent = account?.email || '';
      signIn.hidden = Boolean(account);
      signUp.hidden = Boolean(account);
      signOut.hidden = !account;
      editProfile.hidden = !account;
      editProfile.disabled = !account;
      api.$('#local-account-settings').hidden = !account;
      api.$('.account-plan-link').hidden = !account;
      api.$('#member-account-summary').hidden = !account;
      api.$('#guest-membership-actions').hidden = Boolean(account);
    }

    signIn.addEventListener('click', () => showAuthForm(false));
    signUp.addEventListener('click', () => showAuthForm(true));
    function endAccount(focus) {
      api.closeEditor();
      clearTimeout(expiryTimer);
      const session = account?.session;
      account = null;
      try { sessionStorage.removeItem(sessionKey); } catch {}
      renderAuth();
      api.onAccountChanged(null);
      if (focus) signIn.focus();
      if (session) fetch('/__jeeweave/accounts/logout', {
        method: 'POST', headers: { Authorization: 'Bearer ' + session }, cache: 'no-store',
      }).catch(() => {});
    }
    signOut.addEventListener('click', () => endAccount(true));

    function localProfile() {
      var profile = api.store.localProfile || {};
      return {
        name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 24) : DEFAULT_NAME,
        color: Object.prototype.hasOwnProperty.call(PROFILE_COLORS, profile.color) ? profile.color : 'teal',
        signedIn: Boolean(account)
      };
    }

    function workspaceDescription() {
      return api.practice ? '本次体验内有效，重新开始会重置。' : '资料保存在当前浏览器，可随工作区备份。';
    }

    function profileInitial(name) {
      return Array.from(name)[0].toLocaleUpperCase();
    }

    function contactStatus(key) {
      const value = api.store.localProfile?.demoContacts?.[key];
      const pattern = key === 'phone' ? /^1\d{2}••••\d{4}$/ : /^\S•••@\S•••$/u;
      return typeof value === 'string' && pattern.test(value) ? value : '';
    }

    function openContact(key, contact, button) {
      if (!api.internal.enabled || !localProfile().signedIn) return;
      const action = (contactStatus(key) ? '换绑' : '绑定') + contact.label;
      api.openFormDrawer(action, '本机绑定演示',
        '<form class="edit-form" id="demo-contact-form" novalidate><div class="edit-field">'
        + '<label for="demo-contact-value">示例' + contact.label + '</label><input id="demo-contact-value" type="' + contact.type
        + '" maxlength="120" autocomplete="off" value="' + contact.example + '" aria-describedby="demo-contact-hint" required></div>'
        + '<p class="edit-hint" id="demo-contact-hint">可直接用示例体验。演示仅保存脱敏结果，无短信或邮件发送。</p>'
        + '<p class="edit-error" id="demo-contact-error" role="alert" hidden></p></form>',
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button><span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="submit" form="demo-contact-form">模拟' + action + '</button>');
      const field = api.$('#demo-contact-value');
      field.focus();
      api.$('#demo-contact-form').addEventListener('submit', event => {
        event.preventDefault();
        if (!api.internal.enabled) return;
        const masked = contact.mask(field.value.trim());
        if (!masked || !api.commit('localProfile', () => {
          const profile = api.store.localProfile;
          api.store.localProfile = { ...profile, demoContacts: { ...profile.demoContacts, [key]: masked } };
        })) {
          const error = api.$('#demo-contact-error');
          error.textContent = masked ? (api.lastSaveError || '绑定保存失败，请重试。') : contact.error;
          error.hidden = false;
          if (!masked) field.focus();
          return;
        }
        renderLocalProfile();
        api.closeEditor();
        button.focus();
        api.showToast(contact.label + '已模拟绑定');
      });
    }

    function browserName() {
      const ua = navigator.userAgent;
      if (/Edg\//.test(ua)) return 'Microsoft Edge';
      if (/Firefox\//.test(ua)) return 'Firefox';
      if (/Chrome\//.test(ua)) return 'Chrome';
      if (/Safari\//.test(ua)) return 'Safari';
      return '此浏览器';
    }

    function renderDevice() {
      deviceName.textContent = typeof api.store.deviceLabel === 'string' && api.store.deviceLabel.trim()
        ? api.store.deviceLabel.trim().slice(0, 24) : browserName();
      deviceState.textContent = '当前设备 · ' + (api.practice ? '独立示例工作区' : '数据保存在此浏览器');
    }

    deviceButton.addEventListener('click', function () {
      api.openFormDrawer('重命名当前设备', browserName(),
        '<form class="edit-form" id="device-label-form"><div class="edit-field">'
        + '<label for="device-label">设备名称</label><input id="device-label" maxlength="24" value="'
        + api.esc(typeof api.store.deviceLabel === 'string' ? api.store.deviceLabel : '')
        + '" placeholder="' + api.esc(browserName()) + '"></div><p class="edit-hint">留空可恢复浏览器名称。</p>'
        + '<p class="edit-error" id="device-label-error" role="alert" hidden></p></form>',
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button><span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="submit" form="device-label-form">保存</button>');
      const field = api.$('#device-label');
      field.focus();
      api.$('#device-label-form').addEventListener('submit', function (event) {
        event.preventDefault();
        const label = field.value.trim();
        if (!api.commit('deviceLabel', function () {
          if (label) api.store.deviceLabel = label;
          else delete api.store.deviceLabel;
        })) {
          const error = api.$('#device-label-error');
          error.textContent = api.lastSaveError || '设备名称保存失败。';
          error.hidden = false;
          return;
        }
        renderDevice();
        api.closeEditor();
        deviceButton.focus();
        api.showToast('已更新当前设备名称');
      });
    });

    function renderLocalProfile() {
      var profile = localProfile();
      var button = api.$('#account-button');
      button.dataset.profileColor = profile.color;
      button.classList.toggle('is-signed-in', profile.signedIn);
      button.querySelector('.avatar-initial').textContent = profileInitial(profile.name);
      button.title = profile.signedIn ? profile.name + ' · 账号设置' : '登录或注册';
      button.setAttribute('aria-label', button.title);
      api.$('#local-profile-name').textContent = profile.signedIn ? profile.name : '待注册';
      api.$('#local-profile-status').textContent = workspaceDescription();
      const summaryAvatar = api.$('#settings-profile-avatar');
      summaryAvatar.dataset.profileColor = profile.color;
      summaryAvatar.textContent = profileInitial(profile.name);
      Object.entries(contacts).forEach(([key, contact]) => {
        const value = contactStatus(key);
        api.$('#account-' + key + '-status').textContent = value ? value + ' · 已绑定（演示）' : '未绑定';
        api.$('[data-bind-contact="' + key + '"]').textContent = (value ? '换绑' : '绑定') + contact.label;
      });
      renderDevice();
      renderAuth();
    }

    function openLocalAccount() {
      if (!account) return;
      const editingAccount = account;
      var profile = localProfile();
      if (!profile.signedIn) {
        renderLocalProfile();
        return;
      }
      var avatar = api.esc(profileInitial(profile.name));
      var identity = '<header class="account-identity">' +
        '<div class="profile-preview" id="profile-preview" aria-hidden="true" data-profile-color="' + profile.color + '">' + avatar + '</div>' +
        '<div><p class="account-name" id="account-name">' + api.esc(profile.name) + '</p>' +
        '<p class="account-status">本机资料</p></div></header>';
      var details = '<form class="account-section edit-form" id="local-account-form" aria-labelledby="account-profile-title">' +
          '<h3 id="account-profile-title">个人资料</h3><div class="account-fields">' +
          '<div class="edit-field"><label for="profile-name">显示名称</label><input id="profile-name" maxlength="24" required value="' +
          api.esc(profile.name) + '"></div><div class="edit-field"><label for="profile-color">头像配色</label><select id="profile-color">' +
          Object.keys(PROFILE_COLORS).map(function (color) {
            return '<option value="' + color + '"' + (profile.color === color ? ' selected' : '') + '>' + PROFILE_COLORS[color] + '</option>';
          }).join('') + '</select></div></div><p class="edit-error" id="profile-error" role="alert" hidden></p></form>';
      var workspace = '<section class="account-section" aria-labelledby="account-workspace-title">' +
        '<h3 id="account-workspace-title">' + (api.practice ? '示例工作区' : '本机工作区') + '</h3>' +
        '<p>' + workspaceDescription() + '</p>' +
        '<div class="account-links">' +
        accountLink('download', '导出备份', '下载当前工作区的 JSON 文件', 'backup') +
        accountLink('settings', '管理工作区数据', '查看备份恢复和数据选项', 'settings') +
        '</div></section>';
      var footer = '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button><span class="spacer"></span>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="local-account-form">保存资料</button>';
      api.openFormDrawer('编辑资料', '', '<div class="account-manager">' + identity + details + workspace + '</div>', footer);
      var heading = api.$('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();

      api.$('#profile-color').addEventListener('change', function (event) {
        api.$('#profile-preview').dataset.profileColor = event.target.value;
      });
      api.$('#profile-name').addEventListener('input', function (event) {
        var name = event.target.value.trim() || DEFAULT_NAME;
        api.$('#account-name').textContent = name;
        api.$('#profile-preview').textContent = profileInitial(name);
      });
      api.$('#local-account-form').addEventListener('submit', function (event) {
        event.preventDefault();
        if (account !== editingAccount) return;
        var name = api.$('#profile-name').value.trim();
        var color = api.$('#profile-color').value;
        if (!name || !api.commit('localProfile', function () { api.store.localProfile = { ...api.store.localProfile, name: name, color: color }; })) {
          api.$('#profile-error').textContent = name ? (api.lastSaveError || '资料保存失败。') : '请填写显示名称。';
          api.$('#profile-error').hidden = false;
          return;
        }
        renderLocalProfile();
        api.closeEditor();
        const settingsEdit = api.$('[data-view="settings"][data-active] #local-profile-action');
        (settingsEdit || api.$('#account-button')).focus();
        api.showToast('已保存本地资料');
      });
    }

    function accountLink(icon, title, description, action) {
      return '<button type="button" class="account-link" data-account-' + action + '>' +
        '<svg class="icon" aria-hidden="true"><use href="#i-' + icon + '"/></svg>' +
        '<span><strong>' + title + '</strong><small>' + description + '</small></span>' +
        '<svg class="icon account-link-arrow" aria-hidden="true"><use href="#i-arrow"/></svg></button>';
    }

    return {
      requestAccount: resume => showAuthForm(true, resume),
      canSignIn: () => accountService,
      restoreSession: restoreSession,
      session: () => account?.session || '',
      localProfile: localProfile,
      renderLocalProfile: renderLocalProfile,
      openLocalAccount: openLocalAccount,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.profile = create;
})();
