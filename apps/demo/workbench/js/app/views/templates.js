/**
 * 办事模板视图（从 app.js 迁出）。
 *
 * 内置模板、已存记录的合并、列表渲染与编辑抽屉留在模块内；
 * 模板触发按钮的点击监听仍在 app.js，通过同名导出调用。
 */
(function () {
  'use strict';

  function create(api) {
    var BUILTIN_TEMPLATES = [
      { id: 'tpl-errand', name: '办事：材料、办理、结果', objectId: 'contest', steps: ['核对需要的材料', '确认地点与办理时间', '完成办理', '确认受理结果'] },
      { id: 'tpl-outing', name: '出门：物品、地址、出发', objectId: 'life', steps: ['确认地址与时间', '核对证件、钥匙与物品', '出发前最后检查'] },
      { id: 'tpl-lending', name: '借还：物品、交接、确认', objectId: 'club', steps: ['核对物品与借还对象', '完成交接', '确认对方收到'] }
    ];

    function templateRecords() {
      var saved = (Array.isArray(api.store.taskTemplates) ? api.store.taskTemplates : []).filter(function (record) {
        return record && typeof record.id === 'string' && typeof record.name === 'string' && Array.isArray(record.steps);
      });
      var defaults = BUILTIN_TEMPLATES.map(function (example) {
        var template = Object.assign({}, example, saved.find(function (record) { return record.id === example.id; }));
        if (!Object.hasOwn(api.OBJECTS, template.objectId)) template.objectId = '';
        return template;
      });
      var rewards = api.welcomeTemplates?.() || [];
      return defaults.concat([...saved, ...rewards.filter(record => !saved.some(item => item.id === record.id))].filter(function (record) {
        return !BUILTIN_TEMPLATES.some(function (example) { return example.id === record.id; });
      }));
    }

    function renderTemplates() {
      var host = api.$('#template-list');
      host.innerHTML = templateRecords().map(function (template) {
        var object = api.OBJECTS[template.objectId];
        return '<section class="panel template-card" data-template-card="' + api.esc(template.id) +
          '" data-belong="' + api.esc(template.objectId || '') + '" style="--c:' + api.esc(object ? object.color : 'var(--accent)') + '">' +
          '<div class="panel-head"><span class="object-tone-icon"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-note"/></svg></span>' +
          '<div class="template-heading"><h2>' + api.esc(template.name) + '</h2>' +
          (object ? '<span class="theme-object-name">' + api.esc(object.name) + '</span>' : '') + '</div><span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-apply-template="' + api.esc(template.id) + '">应用</button>' +
          '<button class="btn btn-quiet btn-sm" type="button" data-edit-template="' + api.esc(template.id) + '">编辑</button></div>' +
          '<ol class="template-steps panel-body">' + (template.steps || []).map(function (step) {
            return '<li>' + api.esc(step) + '</li>';
          }).join('') + '</ol></section>';
      }).join('');
      api.applyScope();
      if (api.$('[data-view="templates"][data-active]')) api.renderScope();
    }

    function prepareTemplate(name, stepsText, objectId) {
      name = name.trim();
      var steps = stepsText.split(/\r?\n/).map(function (step) { return step.trim(); }).filter(Boolean);
      if (!name || name.length > 30 || !steps.length) throw Error('请填写 1 至 30 字的模板名称和至少一个步骤。');
      if (objectId && !Object.hasOwn(api.OBJECTS, objectId)) throw Error('关联对象不存在。');
      return { name: name, steps: steps, objectId: objectId || '' };
    }

    function saveTemplate(fields, template) {
      if (fields.objectId && !Object.hasOwn(api.OBJECTS, fields.objectId)) throw Error('关联对象不存在。');
      var saved = Array.isArray(api.store.taskTemplates) ? api.store.taskTemplates : [];
      var record = Object.assign({}, template, fields, { id: template?.id || 'tpl-' + crypto.randomUUID() });
      if (!api.commit('taskTemplates', function () {
        api.store.taskTemplates = saved.some(function (item) { return item && item.id === record.id; })
          ? saved.map(function (item) { return item && item.id === record.id ? record : item; }) : saved.concat(record);
      })) throw Error(api.lastSaveError || '模板保存失败。');
      renderTemplates();
      return record;
    }

    function openTemplateEditor(template) {
      api.openFormDrawer(template ? '编辑办事模板' : '新建办事模板', '',
        '<form class="edit-form" id="template-form" data-command-record="' + api.esc(template?.id || '') + '">' +
        '<div class="edit-field"><label for="t-name">模板名称</label><input id="t-name" maxlength="30" required value="' +
        api.esc(template ? template.name : '') + '"></div>' +
        '<div class="edit-field"><label for="t-steps">步骤（按顺序每行一步）</label>' +
        '<textarea id="t-steps" rows="6" required>' +
        api.esc(template ? (template.steps || []).join('\n') : '') + '</textarea></div>' +
        api.objectPicker('template-object', '关联对象（可选）', template ? template.objectId : api.activeObj) +
        '<p class="edit-error" id="t-error" role="alert" hidden></p></form>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="template-form">' + (template ? '保存' : '创建') + '</button>');
      api.$('#template-form').addEventListener('submit', function (event) {
        event.preventDefault();
        var record;
        try {
          record = saveTemplate(prepareTemplate(api.$('#t-name').value, api.$('#t-steps').value, api.$('#template-object').value), template);
        } catch (error) {
          api.$('#t-error').textContent = error.message;
          api.$('#t-error').hidden = false;
          return;
        }
        api.closeEditor();
        var edit = api.$('[data-edit-template="' + CSS.escape(record.id) + '"]');
        if (edit) edit.focus();
        api.showToast(template ? '已保存模板' : '已创建模板');
      });
      api.$('#t-name').focus();
    }

    return {
      renderTemplates: renderTemplates,
      openTemplateEditor: openTemplateEditor,
      templateRecords: templateRecords,
      prepareTemplate: prepareTemplate,
      saveTemplate: saveTemplate,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.templates = create;
})();
