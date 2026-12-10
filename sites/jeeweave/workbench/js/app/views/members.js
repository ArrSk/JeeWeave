/**
 * 联系人视图（从 app.js 迁出）。
 *
 * 编辑抽屉、字段校验、列表与详情都留在模块内；
 * 联系人命令通过 app.js 的同名导出调用 prepare/find/create/update。
 */
(function () {
  'use strict';

  function create(api) {
    var MEMBER_KINDS = ['老师', '同学', '队长', '社长', '其他'];
    var CONTACT_KINDS = ['手机', '邮箱', '微信', 'QQ', '其他'];

    function memberMethods(member) {
      if (!member) return [];
      if (Array.isArray(member.contacts)) return member.contacts;
      return member.contact ? [{ kind: '其他', value: member.contact }] : [];
    }

    function contactMethodRow(method, index) {
      var firstId = index === 0 ? ' id="m-contact"' : '';
      return '<div class="contact-method" data-contact-row><select aria-label="联系方式类型">' +
        CONTACT_KINDS.map(function (kind) {
          return '<option' + (kind === method.kind ? ' selected' : '') + '>' + kind + '</option>';
        }).join('') + '</select><input' + firstId + ' type="text" maxlength="100" aria-label="联系方式内容" value="' +
        api.esc(method.value || '') + '"><button class="btn btn-ghost btn-sm" type="button" data-contact-remove>移除</button></div>';
    }

    function normalizeMemberMethods(methods) {
      var values = methods.map(function (method) {
        return { kind: method.kind, value: method.value.trim() };
      }).filter(function (method) { return method.value; });
      if (values.length > 8) throw Error('最多填写 8 种联系方式。');
      if (values.some(function (method) { return !CONTACT_KINDS.includes(method.kind) || method.value.length > 100; })) {
        throw Error('请选择有效类型，每条联系方式最多 100 字。');
      }
      return values;
    }

    function findMember(id) {
      return api.store.standalone.members.find(function (member) { return member.id === id; });
    }

    function validateMemberObjects(ids) {
      if (!ids) return;
      if (ids.length > 2) throw Error('最多关联 2 个对象。');
      ids.forEach(function (id) {
        if (!Object.prototype.hasOwnProperty.call(api.OBJECTS, id)) throw Error('没有这个对象：' + id);
      });
    }

    function prepareMemberFields(member, input) {
      var fields = {};
      ['name', 'kind'].forEach(function (key) {
        if (!(key in input)) return;
        var value = input[key].trim();
        if (!member || (member[key] || '') !== value) fields[key] = value;
      });
      if ('name' in fields && (!fields.name || fields.name.length > 20)) throw Error('请填写 1 到 20 字的姓名。');
      if ('kind' in fields && !MEMBER_KINDS.includes(fields.kind)) {
        throw Error('类别可选：' + MEMBER_KINDS.join('、'));
      }
      if ('contacts' in input) {
        var methods = normalizeMemberMethods(input.contacts);
        if (JSON.stringify(memberMethods(member)) !== JSON.stringify(methods)) {
          fields.contact = methods.length ? methods[0].value : '';
          if ((member && Array.isArray(member.contacts)) || methods.length > 1 ||
              methods.some(function (method) { return method.kind !== '其他' || method.value.length > 40; })) {
            fields.contacts = methods;
          }
        }
      } else if ('contact' in input) {
        var value = input.contact.trim();
        if (value.length > 40) throw Error('联系方式最多 40 字。');
        if (!member || (member.contact || '') !== value) {
          fields.contact = value;
          if (member && Array.isArray(member.contacts)) {
            var next = memberMethods(member).slice();
            if (value) next[0] = { kind: next.length ? next[0].kind : '其他', value: value };
            else next.shift();
            fields.contacts = normalizeMemberMethods(next);
            fields.contact = fields.contacts.length ? fields.contacts[0].value : '';
          }
        }
      }
      if ('objectIds' in input) {
        var ids = Array.from(new Set(input.objectIds));
        validateMemberObjects(ids);
        if (!member || JSON.stringify(api.itemObjectIds(member)) !== JSON.stringify(ids)) {
          fields.objectIds = ids;
          fields.objectId = ids[0] || '';
        }
      }
      return fields;
    }

    function createMember(fields) {
      validateMemberObjects(fields.objectIds);
      var id = 'm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      return api.mutateRecord('members', id, { create: Object.assign({ id: id }, fields) },
        '已添加联系人：' + fields.name, 8000);
    }

    function updateMember(member, fields, expected) {
      validateMemberObjects(fields.objectIds);
      return api.mutateRecord('members', member.id, { patch: fields, expected: expected },
        '已修改联系人：' + (fields.name || member.name), 8000);
    }

    function openMemberEditor(member, origin) {
      var ids = member ? api.itemObjectIds(member) : [];
      var kind = member ? member.kind || '' : '老师';
      var kinds = MEMBER_KINDS.includes(kind) ? MEMBER_KINDS : [kind].concat(MEMBER_KINDS);
      var expected = member && JSON.stringify(member);
      var methods = memberMethods(member);
      api.openFormDrawer(member ? '编辑联系人' : '添加联系人', '',
        '<form class="edit-form" id="member-form" data-command-record="' + api.esc(member?.id || '') + '">' +
          '<div class="edit-field"><label for="m-name">姓名</label>' +
            '<input id="m-name" type="text" maxlength="20" required placeholder="例如：王建国" value="' +
              api.esc(member ? member.name : '') + '"></div>' +
            '<div class="edit-field"><label for="m-kind">类别</label><select id="m-kind">' +
              kinds.map(function (value) {
                return '<option value="' + api.esc(value) + '"' + (value === kind ? ' selected' : '') + '>' +
                  api.esc(value || '未分类') + '</option>';
              }).join('') + '</select></div>' +
          '<div class="edit-field"><span class="field-label" id="contact-method-label">联系方式（选填）</span>' +
            '<div id="contact-methods" role="group" aria-labelledby="contact-method-label">' +
              (methods.length ? methods : [{ kind: '其他', value: '' }]).map(contactMethodRow).join('') + '</div>' +
            '<button class="btn btn-ghost btn-sm" type="button" data-contact-add>添加联系方式</button></div>' +
          '<div class="edit-field"><span class="field-label" id="member-objects-label">关联对象（最多 2 个）</span>' +
            '<div class="obj-multi" id="edit-objects" role="group" aria-labelledby="member-objects-label">' +
              api.objCheckboxes(ids) + '</div></div>' +
          '<p class="edit-error" id="m-error" role="alert" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" ' + (origin ? 'data-contact-cancel' : 'data-close-edit') + '>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="member-form" data-member-save>' +
          (member ? '保存' : '添加') + '</button>'
      );
      var form = api.$('#member-form');
      if (!form) return;
      if (origin) api.$('[data-contact-cancel]').addEventListener('click', function () { openMemberDetail(member.id, origin); });
      form.addEventListener('click', function (event) {
        var list = api.$('#contact-methods');
        if (event.target.closest('[data-contact-add]')) {
          if (list.children.length >= 8) { api.showToast('最多填写 8 种联系方式'); return; }
          list.insertAdjacentHTML('beforeend', contactMethodRow({ kind: '手机', value: '' }, list.children.length));
          list.lastElementChild.querySelector('select').focus();
        }
        var remove = event.target.closest('[data-contact-remove]');
        if (remove) {
          var row = remove.closest('[data-contact-row]');
          var next = row.nextElementSibling || row.previousElementSibling;
          row.remove();
          (next ? next.querySelector('select') : api.$('[data-contact-add]')).focus();
        }
      });
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var input = { name: api.$('#m-name').value, kind: api.$('#m-kind').value,
          contacts: Array.from(form.querySelectorAll('[data-contact-row]'), function (row) {
            return { kind: row.querySelector('select').value, value: row.querySelector('input').value };
          }) };
        var selected = api.readObjChecks();
        var visibleIds = ids.filter(function (id) { return Object.prototype.hasOwnProperty.call(api.OBJECTS, id); });
        if (!member || selected.length !== visibleIds.length ||
            selected.some(function (id) { return !visibleIds.includes(id); })) input.objectIds = selected;
        try {
          var fields = prepareMemberFields(member, input);
          if (!member) createMember(fields);
          else if (Object.keys(fields).length) updateMember(member, fields, expected);
        } catch (error) {
          var errorBox = api.$('#m-error');
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          return;
        }
        if (origin) openMemberDetail(member.id, origin);
        else api.closeEditor();
        api.showToast(member ? '已保存联系人' : '已添加联系人：' + input.name.trim());
      });
      api.$('#m-name').focus();
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-new-member]')) {
        e.preventDefault();
        openMemberEditor(null);
        return;
      }
      var edit = e.target.closest('[data-member-edit]');
      if (!edit) return;
      var member = findMember(edit.dataset.memberEdit);
      if (member) openMemberEditor(member, edit.returnOrigin);
    });

    function renderMembers() {
      var host = api.$('#members-list');
      if (!host) return;
      var all = api.store.standalone.members || [];
      if (!all.length) {
        host.innerHTML = '<div class="empty-note empty-note-lg">还没有联系人。点右上角「添加」。</div>';
      } else {
        host.innerHTML = all.map(function (m) {
          var ids = api.itemObjectIds(m);
          var color = api.itemColor(m);
          var objText = ids.map(api.objNameOf).filter(Boolean).join(' · ') || '未关联对象';
          return '<div class="row is-clickable" data-member-open="' + api.esc(m.id) + '" data-belong="' + api.esc(ids.join(' ')) + '">' +
            '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-users"/></svg></div>' +
            '<div class="row-body"><p class="row-title">' + api.esc(m.name) +
              (m.kind ? ' <span class="tag">' + api.esc(m.kind) + '</span>' : '') + '</p>' +
              '<p class="row-meta"><span>' + api.esc(objText) + '</span>' +
              (memberMethods(m).length ? '<i class="sep-dot"></i><span>' + api.esc(memberMethods(m)[0].value) +
                (memberMethods(m).length > 1 ? ' · ' + memberMethods(m).length + ' 种方式' : '') + '</span>' : '') + '</p></div>' +
            (ids.length > 1 ? '<div class="row-side"><b>' + ids.length + ' 个对象</b></div>' : '') +
          '</div>';
        }).join('');
      }

      var multi = all.filter(function (m) { return api.itemObjectIds(m).length > 1; }).length;
      var sub = api.$('#members-sub');
      if (sub) sub.innerHTML = '<span>' + all.length + ' 位</span><i class="sep-dot"></i>' +
        '<span>' + multi + ' 位同时属于多个对象</span>';
      api.applyScope();
    }

    function openMemberDetail(id, origin) {
      var m = findMember(id);
      if (!m) return;
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      var ids = api.itemObjectIds(m);
      if (drawerTitle) drawerTitle.textContent = m.name;
      if (drawerSub) drawerSub.textContent = (m.kind || '联系人') + (ids.length ? ' · ' + ids.map(api.objNameOf).join(' / ') : '');

      drawerBody.innerHTML = '<div class="edit-form">' +
        '<div class="edit-field"><label>联系方式</label>' +
          (memberMethods(m).length ? '<ul class="contact-detail-list">' + memberMethods(m).map(function (method) {
            return '<li><span>' + api.esc(method.kind) + '</span><b>' + api.esc(method.value) + '</b></li>';
          }).join('') + '</ul>' : '<p class="field-value">还没有填写</p>') + '</div>' +
        '<div class="edit-field"><label>关联对象</label>' +
          '<p class="field-value">' + (ids.length ? api.esc(ids.map(api.objNameOf).join(' · ')) : '未关联') + '</p></div>' +
        '<p class="edit-hint">课程、竞赛等对象下的联系人会在这里统一出现。</p>' +
      '</div>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<span class="spacer"></span>' +
          (origin ? '<button class="btn btn-ghost btn-sm" type="button" data-return-object="' + api.esc(origin.id) +
            '" data-return-member="' + api.esc(id) + '" data-return-scroll="' + origin.scroll + '">返回对象</button>'
            : '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>') +
          '<button class="btn btn-primary btn-sm" type="button" data-member-edit="' + api.esc(m.id) + '">编辑</button>';
        foot.querySelector('[data-member-edit]').returnOrigin = origin;
      }
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      drawerBody.scrollTop = 0;
      if (origin) api.$('[data-return-object]').focus();
    }

    document.addEventListener('click', function (e) {
      var back = e.target.closest('[data-return-object]');
      if (back) {
        var body = api.$('#drawer-body');
        api.openObjectDetail(back.dataset.returnObject);
        body.scrollTop = Number(back.dataset.returnScroll) || 0;
        var source = body.querySelector('[data-member-open="' + CSS.escape(back.dataset.returnMember || '') + '"]');
        if (source) source.focus({ preventScroll: true });
        return;
      }
      var card = e.target.closest('[data-member-open]');
      if (!card) return;
      e.preventDefault();
      var object = card.closest('[data-object-detail]');
      var origin = object ? { id: object.dataset.objectDetail, scroll: api.$('#drawer-body').scrollTop } : null;
      openMemberDetail(card.dataset.memberOpen, origin);
    });

    return {
      renderMembers: renderMembers,
      findMember: findMember,
      memberMethods: memberMethods,
      openMemberDetail: openMemberDetail,
      openMemberEditor: openMemberEditor,
      prepareMemberFields: prepareMemberFields,
      createMember: createMember,
      updateMember: updateMember,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.members = create;
})();
