/* 几微工作台 · 插件：文献清单 */
(function () {
  'use strict';

  function mount(api) {
    var q = function (selector) { return document.querySelector(selector); };
    var filter = 'all';

    function records() { return api.getStore().tools?.references || []; }
    function isRead(record) { return record.status === 'done' || record.status === 'read'; }

    function render() {
      var all = records();
      var read = all.filter(isRead).length;
      q('#refman-summary').textContent = all.length + ' 篇 · ' + (all.length - read) + ' 篇待读';
      var counts = { all: all.length, todo: all.length - read, done: read };
      q('#refman-filters').querySelectorAll('[data-ref-filter]').forEach(function (button) {
        button.setAttribute('aria-selected', String(button.dataset.refFilter === filter));
        button.querySelector('.n').textContent = counts[button.dataset.refFilter];
      });
      var shown = all.filter(record => filter === 'all' || (filter === 'done') === isRead(record));
      q('#refman-list').innerHTML = shown.length ? shown.map(function (record) {
        return '<div class="row" data-belong="' + api.esc(record.objectId || '') + '"><div class="row-icon">' +
          '<svg class="icon icon-sm" aria-hidden="true"><use href="#i-book"/></svg></div>' +
          '<div class="row-body"><p class="row-title">' + api.esc(record.title) + '</p><p class="row-meta">' +
          api.esc([record.source, record.year, api.objNameOf(record.objectId), isRead(record) ? '已读' : '待读'].filter(Boolean).join(' · ')) +
          '</p></div><button class="btn btn-ghost btn-sm" type="button" data-ref-open="' + api.esc(record.id) + '">详情</button></div>';
      }).join('') : '<p class="empty-note">这个状态下还没有文献。</p>';
      var groups = new Map();
      all.forEach(record => { if (record.objectId) groups.set(record.objectId, (groups.get(record.objectId) || 0) + 1); });
      q('#refman-objects').innerHTML = groups.size ? [...groups].map(([id, count]) =>
        '<div class="row" data-belong="' + api.esc(id) + '"><div class="row-body"><p class="row-title">' +
        api.esc(api.objNameOf(id) || '对象已移除') + '</p><p class="row-meta">' + count + ' 篇</p></div></div>'
      ).join('') : '<p class="empty-note">还没有关联对象的文献。</p>';
      api.applyScope();
    }

    function prepare(args) {
      var title = args.title.trim();
      var source = (args.source || '').trim();
      var year = (args.year || '').trim();
      var objectId = args.object || '';
      if (!title || title.length > 80 || source.length > 60) throw Error('标题须为 1 至 80 字，来源最多 60 字。');
      if (year && !/^\d{4}$/.test(year)) throw Error('年份请填写四位数字。');
      if (objectId && !api.hasObject(objectId)) throw Error('关联对象不存在。');
      return { title, source, year, objectId, status: 'todo' };
    }

    function save(fields) {
      if (fields.objectId && !api.hasObject(fields.objectId)) throw Error('关联对象不存在。');
      var record = { ...fields, id: 'ref-' + crypto.randomUUID() };
      var store = api.getStore();
      if (!api.commit('tools', function () {
        store.tools = { ...store.tools, references: (store.tools?.references || []).concat(record) };
      })) throw Error('文献保存失败，请重试。');
      if (filter === 'done') filter = 'all';
      render();
      return record;
    }

    function openNew() {
      api.openFormDrawer('添加文献', '',
        '<form class="edit-form" id="reference-form">' +
          '<div class="edit-field"><label for="r-title">标题</label>' +
            '<input id="r-title" type="text" maxlength="80" placeholder="文献标题"></div>' +
          '<div class="edit-row2"><div class="edit-field"><label for="r-source">来源</label>' +
            '<input id="r-source" type="text" maxlength="60" placeholder="期刊 / 出版社"></div>' +
          '<div class="edit-field"><label for="r-year">年份</label>' +
            '<input id="r-year" type="text" maxlength="4" placeholder="2025"></div></div>' +
          api.objectPicker('r-object', '关联对象', '') +
          '<p class="edit-error" id="r-error" role="alert" hidden></p></form>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="reference-form" data-ref-save>添加</button>');
      q('#reference-form').addEventListener('submit', function (event) {
        event.preventDefault();
        try {
          save(prepare({ title: q('#r-title').value, source: q('#r-source').value, year: q('#r-year').value, object: q('#r-object').value }));
          api.closeEditor();
          api.toast('已添加文献');
        } catch (error) {
          var message = q('#r-error');
          message.textContent = error.message;
          message.hidden = false;
        }
      });
      q('#r-title').focus();
    }

    document.addEventListener('click', function (event) {
      var tab = event.target.closest('[data-ref-filter]');
      if (tab) { filter = tab.dataset.refFilter; render(); return; }
      var detail = event.target.closest('[data-ref-open]');
      if (detail) {
        var record = records().find(item => item.id === detail.dataset.refOpen);
        if (!record) return;
        api.openFormDrawer(record.title, isRead(record) ? '已读' : '待读', '<div class="edit-form"><dl>' +
          [['来源', record.source], ['年份', record.year], ['关联对象', api.objNameOf(record.objectId)]].map(([label, value]) =>
            '<dt>' + label + '</dt><dd>' + api.esc(value || '未填写') + '</dd>').join('') + '</dl></div>',
          '<span class="spacer"></span><button class="btn btn-ghost btn-sm" data-close-edit type="button">关闭</button>');
        return;
      }
      if (!event.target.closest('[data-new-ref]')) return;
      event.preventDefault();
      openNew();
    });
    return { openNew, prepare, save, render };
  }

  window.JWPlugins = window.JWPlugins || {};
  window.JWPlugins.refman = { mount };
})();
