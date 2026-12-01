(function () {
  'use strict';

  // 功能管理：功能卡开关/删除、插件市场下载与门禁状态。
  function install(api) {
    var $ = api.$;

    /* ---------- 功能管理：卡片操作 + 插件市场 ---------- */

    var marketLoading = {};
    var marketTimers = {};

    function discardMarketDownloads() {
      Object.keys(marketTimers).forEach(function (id) {
        clearTimeout(marketTimers[id]);
        delete marketTimers[id];
        delete marketLoading[id];
      });
    }

    function featureCardId(card) {
      var nameEl = card.querySelector('.feat-name');
      if (!nameEl) return null;
      var name = nameEl.textContent.trim();
      var found = null;
      api.FEATURE_ORDER.forEach(function (id) {
        if (api.FEATURE_MAP[id].name === name) found = id;
      });
      return found;
    }

    function updateFeatureGroupNotes(host) {
      var groups = host.querySelectorAll('#feature-groups > .panel');
      Array.prototype.forEach.call(groups, function (panel) {
        var cards = Array.prototype.slice.call(panel.querySelectorAll('.feat-card'));
        if (!cards.length) return;
        var note = panel.querySelector('.panel-head .note');
        if (!note) return;
        var visible = cards.filter(function (c) { return !c.hidden; });
        if (!visible.length) { note.textContent = '0 项'; return; }
        var on = visible.filter(function (card) {
          var id = card.dataset.featCard;
          return !id || (api.featureOn(id) && api.installStage(id) === 'opened');
        }).length;
        note.textContent = visible.length + ' 项 · ' + (on === visible.length ? '全开' : on + ' 项已开');
      });
    }

    function renderMarket(cards) {
      var list = document.getElementById('market-list');
      if (!list) return;
      var ids = api.FEATURE_ORDER.filter(function (id) { return api.installStage(id) === 'not-downloaded'; });
      var count = document.getElementById('market-count');
      if (count) count.textContent = ids.length + ' 项';

      if (!ids.length) {
        list.innerHTML = '<p class="market-empty">都下载好了。<br>删除的功能会回到这里。</p>';
        return;
      }

      list.innerHTML = ids.map(function (id) {
        var card = cards[id];
        var ico = card ? card.querySelector('.feat-ico') : null;
        var descEl = card ? card.querySelector('.feat-desc') : null;
        var color = card ? card.style.getPropertyValue('--c').trim() : '';
        var loading = !!marketLoading[id];
        return '<div class="market-row"' + (color ? ' style="--c:' + color + '"' : '') + '>' +
          '<span class="feat-ico market-ico">' + (ico ? ico.innerHTML : '') + '</span>' +
          '<div class="market-body">' +
            '<p class="market-name">' + api.esc(api.FEATURE_MAP[id].name) + '</p>' +
            '<p class="market-desc">' + api.esc(descEl ? descEl.textContent.trim() : '按需下载后使用。') + '</p>' +
          '</div>' +
          '<button class="btn btn-primary btn-sm" type="button" data-feature-download="' + id + '"' +
            (loading ? ' disabled' : '') + '>' + (loading ? '下载中…' : '下载') + '</button>' +
        '</div>';
      }).join('');
    }

    function renderFeatureManager() {
      var host = document.querySelector('[data-view="plugins"]');
      if (!host) return;
      var cards = {};

      Array.prototype.forEach.call(host.querySelectorAll('.feat-card'), function (card) {
        var id = featureCardId(card);
        if (!id) return;
        cards[id] = card;
        card.dataset.featCard = id;
        card.classList.add('is-managed');

        var stage = api.installStage(id);
        var on = api.featureOn(id);
        card.hidden = stage === 'not-downloaded';

        var actions = card.querySelector('.feat-actions');
        if (!actions) {
          var head = card.querySelector('.feat-head');
          var placeholder = head.querySelector('.switch, .plugin-state');
          if (placeholder) placeholder.remove();
          actions = document.createElement('div');
          actions.className = 'feat-actions';
          var feature = api.FEATURE_MAP[id];
          var disabled = feature.locked ? ' disabled' : '';
          var deleteLabel = feature.locked ? '功能管理不可删除' : '删除' + feature.name;
          actions.innerHTML =
            '<button class="feat-trash" type="button" data-feature-delete="' + id + '" aria-label="' + deleteLabel +
              '" title="' + deleteLabel + '"' + disabled + '>' +
              '<svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>' +
            '<button class="switch feat-toggle" type="button" role="switch" data-feature-toggle="' + id +
              '" aria-label="' + feature.name + '"' + disabled + '></button>';
          head.appendChild(actions);
        }
        var toggle = actions.querySelector('[data-feature-toggle]');
        var enabled = on && stage === 'opened';
        toggle.setAttribute('aria-checked', String(enabled));
        toggle.title = toggle.disabled ? '功能管理始终开启' : (enabled ? '关闭' : '打开') + api.FEATURE_MAP[id].name;
      });

      updateFeatureGroupNotes(host);
      renderMarket(cards);
    }

    // 功能卡：打开 / 关闭 / 删除
    document.addEventListener('click', function (e) {
      var openBtn = e.target.closest('[data-feature-toggle]');
      if (openBtn) {
        e.preventDefault();
        e.stopPropagation();
        var openId = openBtn.dataset.featureToggle;
        if (!api.FEATURE_MAP[openId] || api.FEATURE_MAP[openId].locked) return;
        var isOpen = api.featureOn(openId) && api.installStage(openId) === 'opened';
        if (isOpen) {
          api.setFeature(openId, false);
          renderFeatureManager();
          api.showToast('已关闭：' + api.FEATURE_MAP[openId].name);
          return;
        }
        if (api.installStage(openId) !== 'opened') api.setInstallStage(openId, 'opened');
        api.setFeature(openId, true);
        renderFeatureManager();
        api.showToast('已打开：' + api.FEATURE_MAP[openId].name);
        return;
      }

      var delBtn = e.target.closest('[data-feature-delete]');
      if (delBtn) {
        e.preventDefault();
        e.stopPropagation();
        var delId = delBtn.dataset.featureDelete;
        if (!api.FEATURE_MAP[delId] || api.FEATURE_MAP[delId].locked) return;
        var prevStage = api.installStage(delId);
        var prevOn = api.featureOn(delId);
        var delName = api.FEATURE_MAP[delId].name;
        api.setFeature(delId, false);
        api.setInstallStage(delId, 'not-downloaded');
        renderFeatureManager();
        api.pushUndo('已删除：' + delName, function () {
          api.setInstallStage(delId, prevStage);
          api.setFeature(delId, prevOn);
          renderFeatureManager();
        });
        api.showToast('已删除：' + delName + '，可从插件市场重新下载');
        return;
      }

      var dlBtn = e.target.closest('[data-feature-download]');
      if (dlBtn) {
        e.preventDefault();
        var dlId = dlBtn.dataset.featureDownload;
        if (!api.FEATURE_MAP[dlId] || marketLoading[dlId]) return;
        marketLoading[dlId] = true;
        renderFeatureManager();
        marketTimers[dlId] = setTimeout(function () {
          delete marketLoading[dlId];
          delete marketTimers[dlId];
          api.setInstallStage(dlId, 'downloaded');
          api.showToast(api.FEATURE_MAP[dlId].name + '已下载，可用开关启用');
        }, 650);
        return;
      }

      var resetBtn = e.target.closest('[data-feature-reset]');
      if (resetBtn) {
        e.preventDefault();
        discardMarketDownloads();
        api.store.features = api.defaultFeatures();
        api.store.installs = {};
        api.persist(true);
        api.applyFeatures();
        api.applyInstalls();
        renderFeatureManager();
        api.refreshCourseConsumers();
        api.showToast('已恢复默认：番茄钟待下载，文献清单待打开');
      }
    });

    // 点开关（工具与管理中始终可用的项）
    document.addEventListener('click', function (e) {
      var sw = e.target.closest('.switch[data-feature]');
      if (!sw) return;
      e.preventDefault();
      e.stopPropagation();
      var id = sw.dataset.feature;
      var next = !api.featureOn(id);
      api.setFeature(id, next);
      sw.setAttribute('aria-checked', next ? 'true' : 'false');
      api.showToast((next ? '已开启：' : '已关闭：') + api.FEATURE_MAP[id].name);
    }, true);

    // 门禁页的下载 / 打开
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-install]');
      if (!btn) return;
      e.preventDefault();
      var id = btn.dataset.install;
      if (!api.FEATURE_MAP[id]) return;
      var stage = api.installStage(id);
      var next = stage === 'not-downloaded' ? 'downloaded' : 'opened';
      api.setInstallStage(id, next);
      var name = api.FEATURE_MAP[id].name;
      api.showToast(next === 'downloaded' ? name + '已下载，尚未打开' : name + '已打开');
    });



    return {
      renderMarket: renderMarket,
      renderFeatureManager: renderFeatureManager,
      discardMarketDownloads: discardMarketDownloads,
    };
  }

  window.JWAppFeatureManager = { install: install };
})();
