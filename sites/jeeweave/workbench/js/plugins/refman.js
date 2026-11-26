/* 几微工作台 · 插件：文献清单
   添加文献写 store.tools.references，再通过 api.persist 提交。
   表单与抽屉复用工作台公开接口，不复制存储。 */
(function () {
  'use strict';

  function q(sel) { return document.querySelector(sel); }

  function mount(api) {
    document.addEventListener('click', function (e) {
      var store = api.getStore();

      if (e.target.closest('[data-new-ref]')) {
        e.preventDefault();
        store.tools = store.tools || { references: [] };
        store.tools.references = store.tools.references || [];
        api.openFormDrawer('添加文献', '',
          '<form class="edit-form">' +
            '<div class="edit-field"><label for="r-title">标题</label>' +
              '<input id="r-title" type="text" maxlength="80" placeholder="文献标题"></div>' +
            '<div class="edit-row2">' +
              '<div class="edit-field"><label for="r-source">来源</label>' +
                '<input id="r-source" type="text" maxlength="60" placeholder="期刊 / 出版社"></div>' +
              '<div class="edit-field"><label for="r-year">年份</label>' +
                '<input id="r-year" type="text" maxlength="4" placeholder="2025"></div>' +
            '</div>' +
            '<div class="edit-field"><label for="r-object">关联对象</label>' +
              '<select id="r-object">' + api.objectOptions('') + '</select></div>' +
            '<p class="edit-error" id="r-error" hidden></p>' +
          '</form>',
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-ref-save>添加</button>'
        );
        return;
      }

      if (!e.target.closest('[data-ref-save]')) return;
      var title = (q('#r-title').value || '').trim();
      if (!title) {
        var errEl = q('#r-error');
        if (errEl) { errEl.textContent = '标题不能为空'; errEl.hidden = false; }
        return;
      }
      store.tools = store.tools || { references: [] };
      store.tools.references = store.tools.references || [];
      store.tools.references.push({
        id: 'ref-' + Date.now().toString(36),
        title: title,
        source: (q('#r-source').value || '').trim(),
        year: (q('#r-year').value || '').trim(),
        objectId: q('#r-object').value || '',
        status: 'todo'
      });
      api.persist(true);
      api.closeEditor();
      api.toast('已添加文献');
    });
  }

  window.JWPlugins = window.JWPlugins || {};
  window.JWPlugins.refman = { mount: mount };
})();
