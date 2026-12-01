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

    function localProfile() {
      var profile = api.store.localProfile || {};
      return {
        name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 24) : DEFAULT_NAME,
        color: Object.prototype.hasOwnProperty.call(PROFILE_COLORS, profile.color) ? profile.color : 'teal',
        signedIn: profile.signedIn === true
      };
    }

    function workspaceDescription() {
      return api.practice ? '本次体验内有效，重新开始会重置。' : '资料保存在当前浏览器，可随工作区备份。';
    }

    function profileInitial(name) {
      return Array.from(name)[0].toLocaleUpperCase();
    }

    function renderLocalProfile() {
      var profile = localProfile();
      var button = api.$('#account-button');
      button.dataset.profileColor = profile.color;
      button.classList.toggle('is-signed-in', profile.signedIn);
      button.querySelector('.avatar-initial').textContent = profileInitial(profile.name);
      button.title = profile.signedIn ? profile.name + ' · 账户管理' : '账户管理';
      button.setAttribute('aria-label', button.title);
      api.$('#local-profile-name').textContent = profile.signedIn ? profile.name : '访客';
      api.$('#local-profile-status').textContent = profile.signedIn ? workspaceDescription() : '可使用示例身份体验资料设置';
    }

    function openLocalAccount() {
      var profile = localProfile();
      var avatar = profile.signedIn ? api.esc(profileInitial(profile.name))
        : '<svg class="icon"><use href="#i-user-circle"/></svg>';
      var identity = '<header class="account-identity">' +
        '<div class="profile-preview" id="profile-preview" aria-hidden="true" data-profile-color="' + profile.color + '">' + avatar + '</div>' +
        '<div><p class="account-name" id="account-name">' + (profile.signedIn ? api.esc(profile.name) : '访客') + '</p>' +
        '<p class="account-status">' + (profile.signedIn ? '示例身份已启用' : '访客模式') + '</p></div></header>';
      var details = profile.signedIn
        ? '<form class="account-section edit-form" id="local-account-form" aria-labelledby="account-profile-title">' +
          '<h3 id="account-profile-title">个人资料</h3><div class="account-fields">' +
          '<div class="edit-field"><label for="profile-name">显示名称</label><input id="profile-name" maxlength="24" required value="' +
          api.esc(profile.name) + '"></div><div class="edit-field"><label for="profile-color">头像配色</label><select id="profile-color">' +
          Object.keys(PROFILE_COLORS).map(function (color) {
            return '<option value="' + color + '"' + (profile.color === color ? ' selected' : '') + '>' + PROFILE_COLORS[color] + '</option>';
          }).join('') + '</select></div></div><p class="edit-error" id="profile-error" role="alert" hidden></p></form>'
        : '<section class="account-section"><h3>示例身份</h3>' +
          '<p>启用后可试用显示名称和头像配色。使用示例身份无需手机号或密码。</p></section>';
      var workspace = '<section class="account-section" aria-labelledby="account-workspace-title">' +
        '<h3 id="account-workspace-title">' + (api.practice ? '示例工作区' : '本机工作区') + '</h3>' +
        '<p>' + workspaceDescription() + '</p>' +
        '<div class="account-links">' +
        accountLink('download', '导出备份', '下载当前工作区的 JSON 文件', 'backup') +
        accountLink('settings', '管理工作区数据', '查看备份恢复和数据选项', 'settings') +
        '</div></section>';
      var footer = profile.signedIn
        ? '<button class="btn btn-ghost btn-sm" type="button" data-account-logout>退出示例身份</button><span class="spacer"></span>' +
          '<button class="btn btn-primary btn-sm" type="submit" form="local-account-form">保存资料</button>'
        : '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-account-login>启用示例身份</button>';
      api.openFormDrawer('账户管理', '', '<div class="account-manager">' + identity + details + workspace + '</div>', footer);
      var heading = api.$('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();
      if (!profile.signedIn) return;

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
        var name = api.$('#profile-name').value.trim();
        var color = api.$('#profile-color').value;
        if (!name || !api.commit('localProfile', function () { api.store.localProfile = { name: name, color: color, signedIn: true }; })) {
          api.$('#profile-error').textContent = name ? (api.lastSaveError || '资料保存失败。') : '请填写显示名称。';
          api.$('#profile-error').hidden = false;
          return;
        }
        renderLocalProfile();
        api.closeEditor();
        api.$('#account-button').focus();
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
      localProfile: localProfile,
      renderLocalProfile: renderLocalProfile,
      openLocalAccount: openLocalAccount,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.profile = create;
})();
