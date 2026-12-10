(function () {
  'use strict';

  // 撤销的键盘与按钮入口；撤销栈仍由 app.js 持有。
  function install(api) {
    document.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      var el = document.activeElement;
      var tag = el ? el.tagName : '';
      var isTextField = (tag === 'TEXTAREA') ||
                        (tag === 'INPUT' && /^(text|search|email|url|tel|password|number)$/i.test(el.type || 'text'));
      if (isTextField && el.value && el.value.length > 0) return;
      if (document.getElementById('drawer') && document.getElementById('drawer').classList.contains('is-open') &&
          document.querySelector('#drawer input, #drawer textarea')) {
        if (isTextField) return;
      }
      e.preventDefault();
      api.doUndo();
    });

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-undo]')) {
        e.preventDefault();
        api.doUndo();
      }
    });
  }

  window.JWAppUndoEvents = { install: install };
})();