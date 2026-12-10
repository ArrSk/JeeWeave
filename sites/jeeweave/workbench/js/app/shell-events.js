(function () {
  'use strict';

  // 视图壳里的独立交互：功能栏折叠、主题入口、纯视觉控件、快捷入口与抽屉跳转。
  function install(api) {
    var $ = api.$;
    var $$ = api.$$;
    var rail = $('#rail');
    var railToggle = $('#rail-toggle');
    var themeBtn = $('#btn-theme');
    var drawerBody = $('#drawer-body');

    $$('.rail-head').forEach(function (head) {
      head.addEventListener('click', function () {
        var open = head.getAttribute('aria-expanded') === 'true';
        head.setAttribute('aria-expanded', String(!open));
        var items = head.nextElementSibling;
        if (items) items.hidden = open;
      });
    });

    if (railToggle) {
      railToggle.addEventListener('click', function () {
        if (!rail.classList.contains('is-open')) api.closePanelsExcept('rail');
        rail.classList.toggle('is-open');
      });
    }
    document.addEventListener('click', function (e) {
      if (window.matchMedia('(max-width: 860px)').matches &&
          rail.classList.contains('is-open') &&
          !rail.contains(e.target) &&
          !railToggle.contains(e.target)) {
        rail.classList.remove('is-open');
      }
    });

    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        api.setTheme(document.body.dataset.theme === 'light' ? 'dark' : 'light');
      });
    }
    $$('#theme-seg [data-set-theme]').forEach(function (b) {
      b.addEventListener('click', function () { api.setTheme(b.dataset.setTheme); });
    });

    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-toast]');
      if (t) api.showToast(t.dataset.toast);
    });

    $$('.dock-input textarea').forEach(function (ta) {
      ta.addEventListener('input', function () {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 90) + 'px';
      });
    });

    var featSearch = $('#feat-search');
    if (featSearch) featSearch.addEventListener('click', api.openPalette);
    var featAssistant = $('#feat-assistant');
    if (featAssistant) featAssistant.addEventListener('click', function () { api.toggleDock(true); });

    if (drawerBody) {
      drawerBody.addEventListener('click', function (e) {
        if (e.target.closest('[data-nav]')) api.closeDrawer();
      });
    }
  }

  window.JWAppShellEvents = { install: install };
})();