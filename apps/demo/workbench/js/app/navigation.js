(function () {
  'use strict';

  // 顶部导航、哈希路由、分段/胶囊/开关的纯视觉状态。
  function install(api) {
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest('[data-nav]');
      if (!trigger) return;
      e.preventDefault();
      var target = trigger.dataset.nav;
      if (api.FEATURE_MAP[target]) {
        var stage = api.installStage(target);
        var gateView = target === 'focus' || target === 'refman';
        if (!api.featureOn(target) || (!gateView && stage !== 'opened')) {
          api.showToast(api.FEATURE_MAP[target].name + '尚未打开，已切换到功能管理');
          api.go('plugins');
          return;
        }
      }
      api.go(target);
    });

    window.addEventListener('hashchange', function () {
      var name = api.canonicalView(location.hash.slice(1) || 'today');
      if (api.VIEW_TITLES[name]) api.go(name, { silent: true });
    });

    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.seg-btn[role="tab"]');
      if (!btn) return;
      var seg = btn.parentElement;
      api.$$('.seg-btn', seg).forEach(function (o) { o.setAttribute('aria-selected', 'false'); });
      btn.setAttribute('aria-selected', 'true');
    });

    document.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip[role="tab"]');
      if (!chip) return;
      var group = chip.parentElement;
      api.$$('.chip', group).forEach(function (o) { o.setAttribute('aria-selected', 'false'); });
      chip.setAttribute('aria-selected', 'true');
    });

    document.addEventListener('click', function (e) {
      var sw = e.target.closest('.switch:not([data-feature-toggle])');
      if (!sw) return;
      e.stopPropagation();
      sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true'));
    });
  }

  window.JWAppNavEvents = { install: install };
})();