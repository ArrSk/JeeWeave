(function () {
  'use strict';

  // 随记与账目的新建入口；编辑状态仍由 app.js 持有。
  function install(api) {
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-new-note]')) { e.preventDefault(); api.openNoteEditor(null); return; }
      if (e.target.closest('[data-new-cost]')) { e.preventDefault(); api.openCostEditor(); }
    });
  }

  window.JWAppQuickOpeners = { install: install };
})();