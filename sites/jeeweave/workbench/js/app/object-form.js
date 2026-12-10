(function () {
  'use strict';

  // 新建对象与编辑阶段表单。
  function install(api) {
    var $ = api.$;

    /* ============================================================
       26. 新建对象
       ============================================================ */

    var OBJECT_KINDS = ['项目', '课程', '社团', '账目', '主题'];
    var OBJECT_COLORS = [['#e0952a', '橙色'], ['#5b6ee8', '蓝色'], ['#22a3ad', '青色'], ['#9a6bf0', '浅紫色'],
      ['#28a06a', '绿色'], ['#c1495e', '玫红色'], ['#7b61c9', '深紫色'], ['#0f8b8d', '蓝绿色']];

    function objectStageField(stages) {
      return '<div class="edit-field" id="obj-stage-field"><label for="obj-stages">项目阶段（选填）</label>' +
        '<textarea id="obj-stages" rows="4" maxlength="560" placeholder="按顺序每行填一个阶段">' +
        api.esc((stages || []).join('\n')) + '</textarea></div>';
    }

    function readObjectStages(text = api.$('#obj-stages').value) {
      var stages = text.split(/\r?\n/).map(function (stage) { return stage.trim(); }).filter(Boolean);
      if (stages.length > 12 || stages.some(function (stage) { return stage.length > 40; })) {
        throw Error('最多添加 12 个阶段，每个阶段最多 40 字。');
      }
      if (new Set(stages).size !== stages.length) throw Error('请给各阶段使用不同的名称。');
      return stages;
    }

    function prepareObject(args) {
      var name = args.name.trim();
      var kind = args.kind || OBJECT_KINDS[0];
      var color = args.color || OBJECT_COLORS[0][0];
      if (!name || name.length > 30) throw Error('请填写 1 至 30 字的对象名称。');
      if (!OBJECT_KINDS.includes(kind) || !OBJECT_COLORS.some(entry => entry[0] === color)) throw Error('请选择有效的对象类别和颜色。');
      if (kind !== '项目' && args.stages?.trim()) throw Error('只有项目可以填写阶段。');
      return { name, kind, color, stages: readObjectStages(args.stages || '') };
    }

    function saveObject(fields) {
      var id = 'obj-' + crypto.randomUUID();
      if (!api.commit(['objects', 'stages'], function () {
        api.store.objects[id] = fields;
        api.store.stages[id] = 0;
      })) throw Error(api.lastSaveError || '对象保存失败。');
      api.rebuildObjects();
      api.renderObjectRail();
      api.renderObjects();
      api.renderToday();
      api.applyScope();
      api.syncNavBadges();
      return { id, ...fields };
    }

    function openNewObject() {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = '新建对象';
      if (drawerSub) drawerSub.textContent = '对象是给一组事情共享的背景';

      drawerBody.innerHTML =
        '<form class="edit-form" id="object-form">' +
          '<div class="edit-field"><label for="obj-name">名称</label>' +
            '<input id="obj-name" type="text" maxlength="30" placeholder="例如：毕业设计"></div>' +
            '<div class="edit-field"><label for="obj-kind">类别</label>' +
              '<select id="obj-kind">' + OBJECT_KINDS.map(function (k) {
                return '<option value="' + k + '">' + k + '</option>';
              }).join('') + '</select></div>' +
          '<div class="edit-field"><span class="field-label" id="obj-color-label">颜色</span>' +
            '<div class="obj-multi" role="group" aria-labelledby="obj-color-label">' + OBJECT_COLORS.map(function (entry, i) {
              return '<label class="object-color-choice"><input type="radio" name="obj-color" value="' + entry[0] + '"' +
                (i === 0 ? ' checked' : '') + '><span class="obj-chip"><span class="oc-dot" style="--c:' + entry[0] + '"></span>' +
                entry[1] + '</span></label>';
            }).join('') + '</div></div>' +
          objectStageField([]) +
          '<p class="edit-error" id="obj-error" hidden></p>' +
        '</form>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-object-save>创建</button>';
      }

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      setTimeout(function () { var t = api.$('#obj-name'); if (t) t.focus(); }, 130);
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-new-object]')) { e.preventDefault(); openNewObject(); return; }
      if (!e.target.closest('[data-object-save]')) return;

      var nameEl = api.$('#obj-name');
      var kindEl = api.$('#obj-kind');
      var colorEl = api.$('#object-form [name="obj-color"]:checked');
      var errEl = api.$('#obj-error');

      var name = (nameEl.value || '').trim();
      if (!name) {
        if (errEl) { errEl.textContent = '名称不能为空'; errEl.hidden = false; }
        nameEl.focus();
        return;
      }

      try {
        saveObject(prepareObject({ name, kind: kindEl.value, color: colorEl.value,
          stages: kindEl.value === '项目' ? api.$('#obj-stages').value : '' }));
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        return;
      }

      api.closeEditor();
      api.showToast('已创建对象：' + name.slice(0, 14));
    });

    document.addEventListener('change', function (event) {
      if (event.target.id === 'obj-kind') api.$('#obj-stage-field').hidden = event.target.value !== '项目';
    });

    document.addEventListener('click', function (event) {
      var edit = event.target.closest('[data-edit-stages]');
      if (!edit) return;
      var id = edit.dataset.editStages;
      var object = api.store.objects[id];
      if (!object) return;
      var stages = object.stages || [];
      var oldIndex = api.store.stages[id] || 0;
      api.openFormDrawer('编辑阶段', object.name,
        '<form class="edit-form" id="object-stages-form">' + objectStageField(stages) +
        '<p class="edit-error" role="alert" hidden></p></form>',
        '<button class="btn btn-ghost btn-sm" type="button" data-return-object="' + api.esc(id) + '">返回对象</button>' +
        '<span class="spacer"></span><button class="btn btn-primary btn-sm" type="submit" form="object-stages-form">保存阶段</button>');
      api.$('#object-stages-form').addEventListener('submit', function (e) {
        e.preventDefault();
        try {
          var next = readObjectStages();
          var active = next.indexOf(stages[oldIndex]);
          if (!api.commit(['objects', 'stages'], function () {
            api.store.objects[id].stages = next;
            api.store.stages[id] = active < 0 ? Math.max(0, Math.min(oldIndex, next.length - 1)) : active;
          })) throw Error(api.lastSaveError || '阶段保存失败。');
          api.rebuildObjects();
          api.renderObjects();
          api.renderObjectRail();
          api.openObjectDetail(id);
          api.showToast('已保存阶段');
        } catch (error) {
          var message = e.target.querySelector('.edit-error');
          message.textContent = error.message;
          message.hidden = false;
        }
      });
      api.$('#obj-stages').focus();
    });


    return {
      openNewObject: openNewObject,
      prepareObject: prepareObject,
      saveObject: saveObject,
    };
  }

  window.JWAppObjectForm = { install: install };
})();
