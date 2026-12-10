/**
 * 物品与期限视图（从 app.js 迁出）。
 *
 * 记录渲染、表单、详情与完成动作留在模块内；
 * 命令层通过 app.js 的同名导出调用 prepare/find/save/complete。
 */
(function () {
  'use strict';

  function create(api) {
    var BELONGING_KINDS = [['borrow', '借还'], ['warranty', '保修'], ['expire', '到期']];

    function belongingRecords() {
      return api.store.standalone.belongings || [];
    }

    function findBelonging(id) {
      return belongingRecords().find(function (item) { return item.id === id; });
    }

    function dueBelongings() {
      if (!api.featureOn('belongings') || api.installStage('belongings') !== 'opened') return [];
      return belongingRecords().filter(function (item) {
        return item.status !== 'done' && api.isValidISODate(item.dueDate) && item.dueDate <= api.DEMO_ISO;
      }).sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); });
    }

    function belongingStatus(item) {
      if (item.status === 'done') return (item.resolvedOn ? api.dateLabel(item.resolvedOn) + ' · ' : '') +
        (item.itemKind === 'borrow' ? '已归还' : '已处理');
      if (!api.isValidISODate(item.dueDate)) return '未设置日期';
      var offset = api.daysBetweenISO(api.DEMO_ISO, item.dueDate);
      return offset < 0 ? '已逾期 ' + Math.abs(offset) + ' 天' :
        (offset === 0 ? (item.itemKind === 'borrow' ? '今天归还' : '今天到期') :
          api.dateLabel(item.dueDate) + (item.itemKind === 'borrow' ? ' 归还' : ' 到期'));
    }

    function belongingAction(item) {
      if (item.status === 'done') return '';
      var action = item.itemKind === 'borrow' ? '已归还' : '标记已处理';
      return '<button class="btn btn-ghost btn-sm" type="button" data-belonging-finish="' + api.esc(item.id) +
        '" aria-label="' + api.esc(action + '：' + item.name) + '">' + action + '</button>';
    }

    function belongingRow(item) {
      var object = api.OBJECTS[item.objectId];
      var overdue = item.status !== 'done' && api.isValidISODate(item.dueDate) && item.dueDate < api.DEMO_ISO;
      return '<div class="row is-clickable" data-belonging-open="' + api.esc(item.id) + '" data-belong="' +
        api.esc(item.objectId || '') + '" style="--c:' + api.esc(api.itemColor(item)) + '">' +
        '<i class="row-line"></i><div class="row-body"><button class="row-title belonging-title" type="button">' +
        api.esc(item.name) + '</button><p class="row-meta"><span' + (overdue ? ' class="over"' : '') + '>' + api.esc(belongingStatus(item)) + '</span>' +
        (object ? '<span class="tag colored">' + api.esc(object.name) + '</span>' : '') +
        '</p></div><div class="row-side">' + belongingAction(item) + '</div></div>';
    }

    function renderBelongings() {
      var open = api.$('#belonging-active');
      var history = api.$('#belonging-history');
      var due = api.$('#belonging-due');
      if (!open || !history) return;
      var items = belongingRecords();
      var active = items.filter(function (item) { return item.status !== 'done'; })
        .sort(function (a, b) { return (a.dueDate || '').localeCompare(b.dueDate || ''); });
      var done = items.filter(function (item) { return item.status === 'done'; })
        .sort(function (a, b) { return (b.resolvedOn || '').localeCompare(a.resolvedOn || ''); });
      open.innerHTML = active.map(belongingRow).join('') || '<p class="edit-hint">还没有进行中的物品记录。</p>';
      if (due) due.innerHTML = dueBelongings().map(belongingRow).join('') || '<p class="edit-hint">到期或逾期的记录会出现在这里，也会进入「今天」的待办。</p>';
      history.innerHTML = done.map(belongingRow).join('') || '<p class="edit-hint">归还或处理后的物品会保存在这里。</p>';
      api.$('#belonging-count').textContent = active.length + ' 件';
      api.$('#belonging-summary').textContent = dueBelongings().length + ' 件到期或逾期';
      api.applyScope();
    }

    function openBelongingForm(item) {
      var original = item && JSON.stringify(item);
      api.closeEditor();
      api.openFormDrawer(item ? '编辑物品' : '记录物品', item ? belongingStatus(item) : '借还只需要物品名称和归还日期',
        '<form class="edit-form" id="belonging-form">' +
          '<div class="edit-field"><label for="b-name">物品名称</label>' +
            '<input id="b-name" type="text" maxlength="40" required placeholder="例如：摄影社三脚架"></div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="b-kind">类型</label><select id="b-kind">' +
              BELONGING_KINDS.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="edit-field"><label for="b-date">归还日期</label>' +
              '<input id="b-date" type="date" required></div>' +
          '</div>' +
          '<details class="belonging-options"><summary>补充对象或地点</summary>' +
          api.objectPicker('b-object', '关联对象（可选）', item ? item.objectId || '' : api.activeObj) +
            '<div class="edit-field"><label for="b-place">交接地点（可选）</label>' +
            '<input id="b-place" type="text" maxlength="40" placeholder="例如：摄影社器材柜"></div></details>' +
          '<p class="edit-error" id="b-error" role="alert" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="belonging-form" data-belonging-save>保存记录</button>'
      );
      var form = api.$('#belonging-form');
      if (item) {
        api.$('#b-name').value = item.name;
        api.$('#b-kind').value = BELONGING_KINDS.some(entry => entry[0] === item.itemKind) ? item.itemKind : 'borrow';
        api.$('#b-date').value = item.dueDate || '';
        api.$('#b-place').value = item.location || '';
        form.querySelector('details').open = Boolean(item.objectId || item.location);
        api.$('label[for="b-date"]').textContent = api.$('#b-kind').value === 'borrow' ? '归还日期' : '到期日期';
      }
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        try {
          var fields = prepareBelonging(api.$('#b-name').value, api.$('#b-date').value,
            api.$('#b-kind').value, api.$('#b-object').value, api.$('#b-place').value);
          if (item) {
            var { status, ...changes } = fields;
            changes.objectId = fields.objectId;
            api.mutateRecord('belongings', item.id, { patch: changes, expected: original }, '已更新物品：' + fields.name, 8000);
          } else saveBelonging(fields);
          api.closeEditor();
          api.showToast((item ? '已更新物品：' : '已记录物品：') + fields.name);
        } catch (error) {
          api.$('#b-error').textContent = error.message;
          api.$('#b-error').hidden = false;
        }
      });
      api.$('#b-name').focus();
    }

    function openBelongingDetail(item) {
      api.closeEditor();
      var object = api.OBJECTS[item.objectId];
      api.openFormDrawer(item.name, belongingStatus(item), '<div class="edit-form">' +
        '<div class="edit-field"><span class="field-label">日期</span><p class="field-value">' +
        api.esc(item.dueDate || '未设置') + '</p></div>' +
        (object ? '<div class="edit-field"><span class="field-label">关联对象</span><p class="field-value">' + api.esc(object.name) + '</p></div>' : '') +
        (item.location ? '<div class="edit-field"><span class="field-label">交接地点</span><p class="field-value">' + api.esc(item.location) + '</p></div>' : '') +
        '</div>', '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-edit-belonging>编辑</button>' + belongingAction(item));
      api.$('[data-edit-belonging]').addEventListener('click', function () { openBelongingForm(item); });
    }

    function prepareBelonging(name, dueDate, kind, objectId, location) {
      name = String(name || '').trim();
      location = String(location || '').trim();
      if (!name || name.length > 40) throw Error('请填写 1 至 40 字的物品名称。');
      if (!api.isValidISODate(dueDate)) throw Error('请选择有效的归还或到期日期。');
      if (!BELONGING_KINDS.some(function (entry) { return entry[0] === kind; })) throw Error('请选择物品类型。');
      if (objectId && !Object.prototype.hasOwnProperty.call(api.OBJECTS, objectId)) throw Error('没有这个对象：' + objectId);
      if (location.length > 40) throw Error('交接地点最多 40 字。');
      var record = { name: name, itemKind: kind, dueDate: dueDate, location: location, status: 'active' };
      if (objectId) record.objectId = objectId;
      return record;
    }

    function saveBelonging(record) {
      var id = 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      return api.mutateRecord('belongings', id, { create: Object.assign({ id: id }, record) },
        '已记录物品：' + record.name, 8000);
    }

    function completeBelonging(item, expected) {
      if (!item || item.status === 'done') throw Error('物品不存在或已处理，请重新查询。');
      var label = (item.itemKind === 'borrow' ? '已归还：' : '已处理：') + item.name;
      api.mutateRecord('belongings', item.id, { patch: { status: 'done', resolvedOn: api.DEMO_ISO }, expected: expected }, label, 8000);
      return label;
    }

    function finishBelonging(id) {
      var label;
      try {
        label = completeBelonging(findBelonging(id));
      } catch (error) { api.showToast(error.message); return; }
      if (api.drawer.classList.contains('is-open')) api.closeEditor();
      api.showToast(label);
    }

    document.addEventListener('click', function (e) {
      var button = e.target.closest('[data-new-belonging], [data-belonging-finish]');
      if (button) {
        if (button.dataset.belongingFinish) finishBelonging(button.dataset.belongingFinish);
        else openBelongingForm();
        return;
      }
      var row = e.target.closest('[data-belonging-open]');
      if (!row) return;
      var item = findBelonging(row.dataset.belongingOpen);
      if (item) openBelongingDetail(item);
    });

    document.addEventListener('change', function (e) {
      if (e.target.id === 'b-kind') api.$('label[for="b-date"]').textContent = e.target.value === 'borrow' ? '归还日期' : '到期日期';
    });

    return {
      renderBelongings: renderBelongings,
      belongingRecords: belongingRecords,
      belongingRow: belongingRow,
      dueBelongings: dueBelongings,
      findBelonging: findBelonging,
      openBelongingDetail: openBelongingDetail,
      openBelongingForm: openBelongingForm,
      prepareBelonging: prepareBelonging,
      saveBelonging: saveBelonging,
      completeBelonging: completeBelonging,
      belongingStatus: belongingStatus,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.belongings = create;
})();
