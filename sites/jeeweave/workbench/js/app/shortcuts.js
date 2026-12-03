(function () {
  'use strict';

  // 全局快捷键：Esc 关闭浮层、Enter 搜索、/ 命令模式、N 快速录入。
  function install(api) {
    var $ = api.$;
    var palette = $('#palette');
    var drawer = $('#drawer');
    var rail = $('#rail');
    var dock = $('#dock');

    /* ============================================================
       12. 键盘：Esc / / / N
       ============================================================ */
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || $('#registration').open) return;
      if (e.key === 'Escape') {
        if (palette.classList.contains('is-open')) { api.closePalette(); return; }
        if (drawer.classList.contains('is-open')) { api.closeDrawer(); return; }
        if (rail.classList.contains('is-open')) { rail.classList.remove('is-open'); return; }
        if (dock.classList.contains('is-open')) { api.toggleDock(false); return; }
      }

      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

      // Enter：打开搜索面板
      var localAction = document.activeElement.closest('.feat-actions, #dock, #drawer button, #capture-form, [data-task-toggle], #map-help-button, ' +
        '[data-view="belongings"], [data-view="community"], [data-view="settings"], [data-view="plans"], [data-belonging-open], [data-belonging-finish], [data-belonging-save]');
      if (e.key === 'Enter' && !typing && !localAction &&
          !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        var palOpen = palette && palette.classList.contains('is-open');
        if (!palOpen) {
          e.preventDefault();
          api.openPalette('search');
          return;
        }
      }

      // /：直接进命令模式；搜索仍是默认入口（Enter 或点搜索框）
      if (e.key === '/' && !typing) {
        e.preventDefault();
        api.openPalette('command');
      }

      if ((e.key === 'n' || e.key === 'N') && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (!api.featureOn('tasks')) { api.showToast('「事项」功能已关闭，请先在功能管理里开启'); return; }
        api.focusCapture();
      }

      if (e.key === 'Escape' && dock.classList.contains('is-open') === false && drawer.classList.contains('is-open') === false) {
        // no-op
      }
    });


  }

  window.JWAppShortcuts = { install: install };
})();
