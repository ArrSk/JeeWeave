/**
 * 对象页视图（从 app.js 迁出）。
 *
 * 分类筛选状态留在模块内；卡片、详情抽屉和阶段切换经 api 取数据与抽屉能力，
 * 对象栏（renderObjectRail）仍由 app.js 管理。
 */
(function () {
  'use strict';

  function create(api) {
    var objectKindFilter = 'all';
    function stageIndex(id, stages) {
      var index = Number(api.store.stages[id]);
      return Number.isInteger(index) ? Math.max(0, Math.min(index, stages.length - 1)) : 0;
    }

    function renderObjects() {
      var host = api.$('[data-view="objects"] .grid-cards');
      if (!host) return;

      var ids = Object.keys(api.OBJECTS);
      var kindOfId = function (id) {
        return (api.store.objects[id] && api.store.objects[id].kind) || '其他';
      };
      var kinds = [];
      ids.forEach(function (id) {
        var k = kindOfId(id);
        if (kinds.indexOf(k) < 0) kinds.push(k);
      });
      var kindOrder = ['课程', '项目', '社团', '账目'];
      kinds.sort(function (a, b) {
        var ia = kindOrder.indexOf(a), ib = kindOrder.indexOf(b);
        if (ia < 0) ia = kindOrder.length;
        if (ib < 0) ib = kindOrder.length;
        return ia - ib || a.localeCompare(b);
      });
      if (objectKindFilter !== 'all' && kinds.indexOf(objectKindFilter) < 0) objectKindFilter = 'all';

      var chipsHost = api.$('[data-view="objects"] .chips');
      if (chipsHost) {
        var chipHtml = '<button class="chip" role="tab" data-obj-kind="all"' +
          ' aria-selected="' + (objectKindFilter === 'all') + '">全部 <span class="n">' + ids.length + '</span></button>';
        kinds.forEach(function (k) {
          var n = ids.filter(function (id) { return kindOfId(id) === k; }).length;
          chipHtml += '<button class="chip" role="tab" data-obj-kind="' + api.esc(k) + '"' +
            ' aria-selected="' + (objectKindFilter === k) + '">' + api.esc(k) + ' <span class="n">' + n + '</span></button>';
        });
        chipsHost.innerHTML = chipHtml;
      }

      var shownIds = objectKindFilter === 'all'
        ? ids
        : ids.filter(function (id) { return kindOfId(id) === objectKindFilter; });

      if (!shownIds.length) {
        host.innerHTML = '<div class="empty-note empty-note-grid" >' +
          '这个分类下还没有对象。</div>';
        api.applyScope();
        return;
      }

      host.innerHTML = shownIds.map(function (id) {
        var o = api.OBJECTS[id];
        var meta = api.store.objects[id] || {};
        var stages = meta.stages || [];
        var stageIdx = stageIndex(id, stages);

        // 关联记录数
        var blockCount = api.store.blocks.filter(function (b) { return api.belongsToObject(b, id); }).length;
        var noteCount = api.store.standalone.notes.filter(function (n) { return n.objectId === id; }).length;
        var costCount = api.store.standalone.costs.filter(function (c) { return c.objectId === id; }).length;
        var doneCount = api.store.blocks.filter(function (b) { return api.belongsToObject(b, id) && b.done; }).length;

        // 阶段条
        var segs = '';
        if (stages.length) {
          for (var i = 0; i < stages.length; i++) {
            segs += '<span class="stage-seg' + (i < stageIdx ? ' done' : (i === stageIdx ? ' now' : '')) + '"></span>';
          }
        }

        var footParts = [];
        if (blockCount) footParts.push('<b>' + blockCount + '</b><span>安排</span>');
        if (doneCount) footParts.push('<b>' + doneCount + '</b><span>已完成</span>');
        if (noteCount) footParts.push('<b>' + noteCount + '</b><span>随记</span>');
        if (costCount) footParts.push('<b>' + costCount + '</b><span>账目</span>');
        var examHere = api.examRecords().filter(function (exam) {
          return exam.objectId === id && exam.date >= api.DEMO_ISO;
        }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })[0];
        if (examHere) footParts.push('<b>' + api.daysBetweenISO(api.DEMO_ISO, examHere.date) + '</b><span>天考试</span>');
        if (!footParts.length) footParts.push('<span>还没有相关内容</span>');

        return '<article class="panel obj-card" style="--c:' + o.color + '" data-object-open="' + api.esc(id) + '" data-belong="' + api.esc(id) + '">' +
          '<div class="obj-top">' +
            '<span class="obj-dot"></span>' +
            '<span class="obj-name">' + api.esc(o.name) + '</span>' +
            '<span class="obj-kind">' + api.esc(o.kind) + '</span>' +
          '</div>' +
          (stages.length
            ? '<div class="obj-stage-summary"><p>当前阶段：' + api.esc(stages[stageIdx]) +
              '</p><span>' + (stageIdx + 1) + ' / ' + stages.length + '</span></div>' +
              '<div class="obj-stages" aria-hidden="true">' + segs + '</div>'
            : '<p class="obj-desc">共 ' + (blockCount + noteCount + costCount) + ' 条相关内容</p>') +
          '<div class="obj-foot">' + footParts.map(function (part) { return '<span>' + part + '</span>'; }).join('') + '</div>' +
        '</article>';
      }).join('');

      var sub = document.querySelector('[data-view="objects"] .pagehead-sub');
      if (sub) {
        var withContent = ids.filter(function (id) {
          return api.store.blocks.some(function (b) { return b.objectId === id; }) ||
                 api.store.standalone.notes.some(function (n) { return n.objectId === id; });
        }).length;
        sub.innerHTML = '<span>' + ids.length + ' 个对象</span><i class="sep-dot"></i>' +
          '<span>' + withContent + ' 个有记录</span>';
      }

      api.applyScope();
    }

    // 对象分类：只筛对象卡，不改变对象浮窗的淡化筛选
    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-obj-kind]');
      if (!chip) return;
      e.preventDefault();
      objectKindFilter = chip.dataset.objKind;
      renderObjects();
    });

    // 点对象卡片
    document.addEventListener('click', function (e) {
      var card = e.target.closest('[data-object-open]');
      if (!card) return;
      e.preventDefault();
      e.stopPropagation();
      openObjectDetail(card.dataset.objectOpen);
    }, true);

    function openObjectDetail(id) {
      var meta = api.store.objects[id];
      if (!meta) return;
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = meta.name;
      if (drawerSub) drawerSub.textContent = meta.kind;

      var stages = meta.stages || [];
      var stageIdx = stageIndex(id, stages);

      var html = '<div class="edit-form object-detail" data-object-detail="' + api.esc(id) + '">';

      if (stages.length) {
        html += '<div class="edit-field"><span class="field-label" id="object-stage-title">阶段</span><ol class="stage-list" aria-labelledby="object-stage-title">';
        stages.forEach(function (s, i) {
          var cls = i < stageIdx ? 'done' : (i === stageIdx ? 'now' : '');
          html += '<li><button type="button" class="stage-row ' + cls + '" data-stage-set="' + api.esc(id) + ':' + i + '"' +
            (i === stageIdx ? ' aria-current="step"' : '') + '><span class="dot" aria-hidden="true"></span>' +
            '<span class="nm">' + api.esc(s) + '</span><span class="when">' +
            (i < stageIdx ? '已完成' : (i === stageIdx ? '当前' : '待开始')) + '</span></button></li>';
        });
        html += '</ol><p class="edit-hint">选择一项可设为当前阶段。</p></div>';
      }

      // 关联安排
      var blocks = api.store.blocks.filter(function (b) { return api.belongsToObject(b, id); })
        .sort(function (a, b) { return api.blockDate(a).localeCompare(api.blockDate(b)) || a.start - b.start; });
      var notes = api.store.standalone.notes.filter(function (n) { return n.objectId === id; });
      var costs = api.store.standalone.costs.filter(function (c) { return c.objectId === id; });

      html += '<div class="edit-field"><label>相关安排（' + blocks.length + '）</label>';
      html += blocks.length
        ? blocks.map(function (b) {
            return '<div class="row is-clickable" data-task-open="' + api.esc(b.id) + '" style="--c:' + meta.color + '"><i class="row-line"></i>' +
              '<div class="row-body"><p class="row-title">' + api.esc(b.title) + '</p>' +
              '<p class="row-meta"><span>' + api.esc(api.dateLabel(api.blockDate(b)) + ' ' + api.WEEKDAYS[api.weekdayOfISO(api.blockDate(b))]) + '</span>' +
              '<i class="sep-dot"></i><span>' + api.esc(api.blockTimeLabel(b)) + '</span>' +
              (b.done ? '<i class="sep-dot"></i><span>已完成</span>' : '') + '</p></div></div>';
          }).join('')
        : '<p class="edit-hint">还没有挂到这个对象的安排。</p>';
      html += '</div>';

      var exams = api.examRecords().filter(function (exam) { return exam.objectId === id; })
        .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
      if (exams.length) {
        html += '<div class="edit-field"><span class="field-label">备考（' + exams.length + '）</span>' +
          exams.map(function (exam) {
            var left = api.daysBetweenISO(api.DEMO_ISO, exam.date);
            return '<div class="row is-clickable" data-exam-open="' + api.esc(exam.id) + '">' +
              '<i class="row-line" style="--c:' + meta.color + '"></i>' +
              '<div class="row-body"><p class="row-title">' + api.esc(exam.title) + '</p>' +
                '<p class="row-meta"><span>' + api.esc(api.dateLabel(exam.date)) + '</span><i class="sep-dot"></i>' +
                '<span>' + (left >= 0 ? '距考试 ' + left + ' 天' : '已结束') + '</span></p></div>' +
            '</div>';
          }).join('') + '</div>';
      }

      if (notes.length) {
        html += '<div class="edit-field"><label>随记（' + notes.length + '）</label>' +
          notes.map(function (n) {
            return '<div class="row"><i class="row-line" style="--c:' + meta.color + '"></i>' +
              '<div class="row-body"><p class="row-title">' + api.esc(n.title) + '</p></div></div>';
          }).join('') + '</div>';
      }

      if (costs.length) {
        var total = costs.reduce(function (s, c) { return s + c.amount; }, 0);
        html += '<div class="edit-field"><label>账目（' + costs.length + '）</label>' +
          '<p class="field-value">合计 ' + (total >= 0 ? '+' : '−') + '¥' + Math.abs(total).toFixed(2) + '</p></div>';
      }

      if (api.featureOn('members')) {
        var contacts = api.store.standalone.members.filter(function (member) {
          return api.itemObjectIds(member).includes(id);
        });
        if (contacts.length) html += '<div class="edit-field"><span class="field-label">联系人（' + contacts.length + '）</span>' +
          '<div class="obj-multi">' + contacts.map(function (member) {
            return '<button type="button" class="btn btn-ghost btn-sm" data-member-open="' + api.esc(member.id) + '">' +
              api.esc(member.name) + '</button>';
          }).join('') + '</div></div>';
      }

      if (api.featureOn('belongings')) {
        var belongings = api.belongingRecords().filter(function (item) { return item.objectId === id; });
        if (belongings.length) html += '<div class="edit-field"><span class="field-label">物品与期限</span>' +
          belongings.map(api.belongingRow).join('') + '</div>';
      }

      html += '</div>';
      drawerBody.innerHTML = html;

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<button class="btn btn-ghost btn-sm text-danger" type="button" data-object-delete="' +
          api.esc(id) + '">删除对象</button><span class="spacer"></span>' +
          (meta.kind === '项目' ? '<button type="button" class="btn btn-ghost btn-sm" data-edit-stages="' + api.esc(id) + '">编辑阶段</button>' : '') +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>';
      }
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      drawerBody.scrollTop = 0;
    }

    // 点阶段切换进度
    document.addEventListener('click', function (e) {
      var remove = e.target.closest('[data-object-delete]');
      if (remove) {
        var id = remove.dataset.objectDelete;
        var object = api.store.objects[id];
        if (!object) return;
        api.openFormDrawer('删除对象', object.name,
          '<div class="edit-form"><p>删除「' + api.esc(object.name) + '」后，关联记录会保留，并解除与此对象的关联。</p>' +
          '<p class="edit-error" role="alert" hidden></p></div>',
          '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-object-delete-cancel>取消</button>' +
          '<button class="btn btn-ghost btn-sm text-danger" type="button" data-object-delete-confirm>确认删除</button>');
        var cancel = api.$('[data-object-delete-cancel]', api.drawer);
        cancel.addEventListener('click', function () { openObjectDetail(id); });
        cancel.focus();
        api.$('[data-object-delete-confirm]', api.drawer).addEventListener('click', function () {
          if (api.deleteObject(id)) return;
          var error = api.$('.edit-error', api.drawer);
          error.textContent = api.lastSaveError || '此对象已变化，请重新打开对象详情。';
          error.hidden = false;
        });
        return;
      }
      var row = e.target.closest('[data-stage-set]');
      if (!row) return;
      var key = row.dataset.stageSet;
      var separator = key.lastIndexOf(':');
      var objId = key.slice(0, separator), idx = Number(key.slice(separator + 1));
      var stage = api.store.objects[objId]?.stages?.[idx];
      if (!stage || row.hasAttribute('aria-current')) return;
      if (!api.commit('stages', function () { api.store.stages[objId] = idx; })) return;
      renderObjects();
      api.renderObjectRail();
      openObjectDetail(objId);
      api.$('[data-stage-set="' + CSS.escape(key) + '"]').focus({ preventScroll: true });
      api.showToast('已切换到「' + stage + '」');
    });

    return {
      renderObjects: renderObjects,
      openObjectDetail: openObjectDetail,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.objects = create;
})();
