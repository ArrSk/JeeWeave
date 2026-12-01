(function () {
  'use strict';

  // 通用详情抽屉的打开与关闭；时间线卡片仍由编辑器接管。
  function install(api) {
    var $ = api.$;

    document.addEventListener('click', function (e) {
      var trigger = e.target.closest('[data-open-drawer]');
      if (!trigger) return;
      if (trigger.closest('#timeline-body')) return;
      if (e.target.closest('[data-toggle-block]')) return;
      api.openDrawer(trigger.dataset.openDrawer);
    });

    var close = $('#drawer-close');
    if (close) close.addEventListener('click', api.closeDrawer);
  }

  window.JWAppDrawerEvents = { install: install };
})();