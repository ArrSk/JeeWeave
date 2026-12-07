/**
 * 随记视图（第二阶段从 app.js 迁出）。
 *
 * 通过 create(api) 拿 store、提交/撤销、抽屉与对象能力；
 * 命令层继续复用导出的同名函数。
 */
(function () {
  'use strict';

  function create(api) {
    function renderNotes() {
      var host = api.$('[data-view="notes"] .stack');
      if (!host) return;

      var notes = api.store.standalone.notes.slice().sort(function (a, b) {
        return (b.date || '').localeCompare(a.date || '');
      });

      if (!notes.length) {
        host.innerHTML = '<section class="panel"><div class="panel-body empty-note" >' +
          '还没有随记。点右上角「新建随记」写第一条。</div></section>';
      } else {
        host.innerHTML = notes.map(function (n) {
          var obj = n.objectId ? api.OBJECTS[n.objectId] : null;
          var objName = obj ? obj.name : '';
          var color = obj ? obj.color : 'var(--line-strong)';
          return '<section class="panel cursor-pointer" data-note-open="' + api.esc(n.id) + '" data-belong="' + api.esc(n.objectId || '') + '" >' +
            '<div class="panel-head"><h2>' + api.esc(n.title) + '</h2>' +
              '<span class="spacer"></span>' +
              '<span class="note">' + api.esc((n.date || '').slice(5).replace('-', '/')) + ' ' + api.esc(n.time || '') + '</span>' +
            '</div>' +
            '<div class="panel-body">' +
              '<p class="row-desc text-note" >' + api.esc(n.body) + '</p>' +
              (objName ? '<div class="row-meta mt-10" ><span class="tag colored" style="--c:' + color + '">' + api.esc(objName) + '</span></div>' : '') +
            '</div>' +
          '</section>';
        }).join('');
      }

      var sub = api.$('[data-view="notes"] .pagehead-sub');
      if (sub) {
        var linked = notes.filter(function (n) { return n.objectId; }).length;
        sub.innerHTML = '<span>' + notes.length + ' 篇</span><i class="sep-dot"></i>' +
          '<span>' + linked + ' 篇关联了对象</span>';
      }

      api.applyScope();
    }

    function openNoteEditor(noteId, draft) {
      var isNew = !noteId;
      var n = isNew ? Object.assign({ id: '', title: '', body: '', objectId: '' }, draft) : findNote(noteId);
      if (!n) return;

      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = isNew ? '新建随记' : '编辑随记';
      if (drawerSub) drawerSub.textContent = isNew ? '写下来，之后可以挂到某个对象' : '';

      drawerBody.innerHTML =
        '<form class="edit-form" id="note-form" data-command-record="' + api.esc(n.id) + '">' +
          '<div class="edit-field"><label for="note-title">标题</label>' +
            '<input id="note-title" type="text" maxlength="60" value="' + api.esc(n.title) + '" placeholder="一句话概括"></div>' +
          '<div class="edit-field"><label for="note-body">内容</label>' +
            '<textarea id="note-body" rows="8" maxlength="2000" placeholder="想记什么…">' + api.esc(n.body) + '</textarea></div>' +
          api.objectPicker('note-object', '关联对象', n.objectId) +
          '<p class="edit-error" id="note-error" hidden></p>' +
        '</form>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML =
          (isNew ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-note-delete="' + api.esc(noteId) + '">删除</button>') +
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-note-save="' + api.esc(noteId || '') + '">保存</button>';
      }

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      setTimeout(function () { var t = api.$('#note-title'); if (t) t.focus(); }, 120);
    }

    function findNote(id) {
      return api.store.standalone.notes.find(function (note) { return note.id === id; });
    }

    function prepareNoteFields(current, input) {
      var desired = {
        title: current && current.title || '',
        body: current && current.body || '',
        objectId: current && current.objectId || ''
      };
      var fields = Object.keys(input);
      if (!fields.length) throw Error('请至少指定标题、正文或关联对象中的一项。');
      fields.forEach(function (field) { desired[field] = String(input[field] || '').trim(); });
      if (!desired.title && !desired.body) throw Error('标题或内容至少写一项。');
      if (!desired.title) {
        desired.title = desired.body.slice(0, 20);
        if (fields.indexOf('title') < 0) fields.push('title');
      }
      var change = {};
      fields.forEach(function (field) {
        if (!current || current[field] !== desired[field]) change[field] = desired[field];
      });
      if ((change.title || '').length > 60 || (change.body || '').length > 2000) {
        throw Error('标题最多 60 字，内容最多 2000 字。');
      }
      validateNoteObject(change.objectId);
      return change;
    }

    function validateNoteObject(id) {
      if (id && !Object.prototype.hasOwnProperty.call(api.OBJECTS, id)) throw Error('没有这个对象：' + id);
    }

    function buildNote(fields) {
      validateNoteObject(fields.objectId);
      var now = new Date();
      var id = 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      return Object.assign({ id: id, title: '', body: '', objectId: '', date: api.DEMO_ISO,
        time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') }, fields);
    }

    function createNote(fields) {
      var record = buildNote(fields);
      return api.mutateRecord('notes', record.id, { create: record }, '已新建随记：' + record.title, 8000);
    }

    function updateNote(id, fields, expected) {
      var note = findNote(id);
      if (!note) throw Error('找不到原随记，请重新查询。');
      if (!Object.keys(fields).length) return note;
      validateNoteObject(fields.objectId);
      return api.mutateRecord('notes', id, { patch: fields, expected: expected },
        '已修改随记：' + (fields.title || note.title), 8000);
    }

    function saveNote(id) {
      var titleEl = api.$('#note-title');
      var bodyEl = api.$('#note-body');
      var objEl = api.$('#note-object');
      var errEl = api.$('#note-error');
      if (!titleEl || !bodyEl) return;

      try {
        var note = id ? findNote(id) : null;
        if (id && !note) throw Error('找不到原随记，请重新查询。');
        var fields = prepareNoteFields(note, { title: titleEl.value, body: bodyEl.value, objectId: objEl.value });
        if (id) updateNote(id, fields);
        else createNote(fields);
      } catch (error) {
        if (errEl) { errEl.textContent = error.message; errEl.hidden = false; }
        return;
      }
      api.closeEditor();
      api.showToast(id ? '已保存修改' : '已保存');
    }

    document.addEventListener('click', function (e) {
      var card = e.target.closest('[data-note-open]');
      if (!card) return;
      openNoteEditor(card.dataset.noteOpen);
    });

    document.addEventListener('click', function (e) {
      var save = e.target.closest('[data-note-save]');
      if (save) { saveNote(save.dataset.noteSave); return; }

      var del = e.target.closest('[data-note-delete]');
      if (!del) return;
      var delId = del.dataset.noteDelete;
      if (!delId) return;
      var removed = api.store.standalone.notes.filter(function (x) { return x.id === delId; })[0];
      if (!removed) return;
      if (!api.commit('standalone', function () {
        api.store.standalone.notes = api.store.standalone.notes.filter(function (x) { return x.id !== delId; });
      })) return;
      renderNotes();
      api.renderObjects();
      api.closeEditor();
      api.pushUndo('删除随记：' + (removed.title || '').slice(0, 12), function () {
        if (!api.commit('standalone', function () { api.store.standalone.notes.push(removed); })) throw Error('保存失败');
        renderNotes();
        api.renderObjects();
      });
      api.showToast('已删除随记');
    });

    return {
      renderNotes: renderNotes,
      openNoteEditor: openNoteEditor,
      findNote: findNote,
      prepareNoteFields: prepareNoteFields,
      buildNote: buildNote,
      createNote: createNote,
      updateNote: updateNote,
      saveNote: saveNote,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.notes = create;
})();
