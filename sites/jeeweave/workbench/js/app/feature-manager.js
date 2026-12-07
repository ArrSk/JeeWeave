(function () {
  'use strict';

  function install(api) {
    var catalog = api.$('#feature-catalog');
    var manager = api.$('#feature-groups');
    var mapCards = [...catalog.querySelectorAll('.feat-card')];
    var manageCards = new Map();

    api.$('#feature-map-count').textContent = mapCards.length + ' 项功能';
    [...catalog.children].forEach(function (panel) {
      panel.querySelector('.panel-head .note').textContent = panel.querySelectorAll('.feat-card').length + ' 项';
      manager.appendChild(panel.cloneNode(true));
    });

    function cardId(card) {
      return card.dataset.nav || card.dataset.tool;
    }

    mapCards.forEach(function (card) {
      var badge = card.querySelector('.plugin-state') || document.createElement('span');
      badge.className = 'pill quiet feat-state';
      card.querySelector('.feat-head').appendChild(badge);
    });

    manager.querySelectorAll('.feat-card').forEach(function (card) {
      var id = cardId(card);
      var feature = api.FEATURE_MAP[id];
      card.removeAttribute('id');
      card.removeAttribute('data-nav');
      card.classList.add('is-managed');
      card.dataset.featCard = id;
      card.querySelector('.plugin-state')?.remove();
      var actions = document.createElement('div');
      actions.className = 'feat-availability';
      var availableInCommunity = api.hasCommunityPlugin(id);
      actions.innerHTML = '<span class="pill quiet" data-feature-status></span>' +
        '<div class="feat-actions">' +
        (feature.locked ? '' :
          (availableInCommunity ?
            '<button class="feat-trash" type="button" data-feature-delete="' + id + '" aria-label="移除' + feature.name + '" title="移除插件"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>' :
            '') +
          '<button class="switch feat-toggle" type="button" role="switch" data-feature-toggle="' + id +
          '" aria-label="' + feature.name + '"></button>' +
          (availableInCommunity ?
            '<button class="btn btn-ghost btn-sm" type="button" data-community-plugin="' + id + '">去社区获取</button>' :
            '<button class="btn btn-ghost btn-sm" type="button" data-feature-restore="' + id + '">恢复</button>')) +
        '</div>';
      card.appendChild(actions);
      manageCards.set(id, card);
    });

    function renderFeatureManager() {
      mapCards.forEach(function (card) {
        var id = cardId(card);
        var feature = api.describePlugin(id);
        var missing = feature.stage === 'not-downloaded';
        var enabled = feature.stage === 'opened' && feature.enabled;
        var badge = card.querySelector('.feat-state');
        badge.textContent = feature.status;
        badge.hidden = enabled;
        var managed = manageCards.get(id);
        managed.querySelector('[data-feature-status]').textContent = feature.status;
        var toggle = managed.querySelector('[data-feature-toggle]');
        if (!toggle) return;
        toggle.hidden = missing;
        toggle.setAttribute('aria-checked', String(enabled));
        toggle.title = (enabled ? '关闭' : '开启') + feature.title;
        var remove = managed.querySelector('[data-feature-delete]');
        if (remove) remove.hidden = missing;
        managed.querySelector('[data-community-plugin], [data-feature-restore]').hidden = !missing;
      });
      [...manager.children].forEach(function (panel) {
        var cards = [...panel.querySelectorAll('.feat-card')];
        var enabled = cards.filter(function (card) {
          var id = card.dataset.featCard;
          return api.featureOn(id) && api.installStage(id) === 'opened';
        }).length;
        panel.querySelector('.panel-head .note').textContent = cards.length + ' 项 · ' + enabled + ' 项已开启';
      });
    }

    function save(id, stage, on, message) {
      try { api.savePluginState(id, stage, on); }
      catch (error) { api.showToast(error.message); return false; }
      api.showToast(message);
      return true;
    }

    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-feature-toggle], [data-feature-delete], [data-feature-restore], [data-community-plugin], [data-feature-reset], [data-install]');
      if (!button) return;
      var data = button.dataset;
      var id = data.featureToggle || data.featureDelete || data.featureRestore || data.communityPlugin || data.install;

      if ('featureReset' in data) {
        if (!api.commit(['features', 'installs'], function () {
          api.store.features = api.defaultFeatures();
          api.store.installs = {};
        })) return;
        api.FEATURE_ORDER.forEach(api.invalidateOwner);
        api.applyFeatures();
        api.applyInstalls();
        api.refreshViews();
        api.refreshCourseConsumers();
        api.showToast('已恢复默认功能状态');
        return;
      }

      var feature = api.describePlugin(id);
      if (feature.locked) return;
      var missing = feature.stage === 'not-downloaded';
      if (data.communityPlugin || (data.install && missing)) {
        api.openCommunityPlugin(id);
        return;
      }
      if (data.featureDelete) {
        if (missing || !api.hasCommunityPlugin(id)) return;
        var label = '已移除：' + feature.title;
        if (!save(id, 'not-downloaded', false, label + '，可从社区重新获取')) return;
        api.pushUndo(label, function () { api.savePluginState(id, feature.stage, feature.enabled); });
        return;
      }
      if (missing && !data.featureRestore) return;
      var on = !(feature.enabled && feature.stage === 'opened');
      save(id, 'opened', on, (on ? '已开启：' : '已关闭：') + feature.title);
    });

    document.addEventListener('click', function (event) {
      var toggle = event.target.closest('.switch[data-feature]');
      if (!toggle) return;
      event.preventDefault();
      event.stopPropagation();
      var id = toggle.dataset.feature;
      var next = !api.featureOn(id);
      if (!api.setFeature(id, next)) return;
      api.refreshViews();
      toggle.setAttribute('aria-checked', String(next));
      api.showToast((next ? '已开启：' : '已关闭：') + api.FEATURE_MAP[id].name);
    }, true);

    return { renderFeatureManager: renderFeatureManager };
  }

  window.JWAppFeatureManager = { install: install };
})();
