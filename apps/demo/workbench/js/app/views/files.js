/**
 * 附件视图（第一阶段从 app.js 迁出）。
 *
 * 只通过 create(api) 拿公开能力，不直接访问闭包内的 store / DOM 变量。
 */
(function () {
  'use strict';

  function create(api) {
    var filter = 'all';

    function renderFiles() {
      var host = api.$('#files-list');
      var all = api.store.standalone.files || [];

      var counts = { all: all.length };
      all.forEach(function (f) {
        var k = api.fileFormatOf(f);
        counts[k] = (counts[k] || 0) + 1;
      });
      var filters = api.$('#file-filters');
      if (filters) filters.innerHTML = ['all'].concat(api.FILE_FORMATS).map(function (format) {
        return '<button type="button" class="chip" role="tab" aria-selected="' + (filter === format) +
          '" data-file-filter="' + format + '">' + (format === 'all' ? '全部' : format) +
          ' <span class="n" data-file-count="' + format + '">' + (counts[format] || 0) + '</span></button>';
      }).join('');

      if (host) {
        var list = all.filter(function (f) {
          return filter === 'all' || api.fileFormatOf(f) === filter;
        });
        host.innerHTML = list.length ? list.map(function (f) {
          var fmt = api.fileFormatOf(f);
          var color = api.FILE_FORMAT_COLORS[fmt] || '#8a93a6';
          var ids = api.itemObjectIds(f);
          var objText = ids.map(api.objNameOf).filter(Boolean).join(' · ');
          return '<div class="row is-clickable" data-file-open="' + api.esc(f.id) + '" data-belong="' + api.esc(ids.join(' ')) + '" style="--c:' + color + '">' +
            '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-file"/></svg></div>' +
            '<div class="row-body"><p class="row-title">' + api.esc(f.name) + '</p>' +
              '<p class="row-meta"><span>' + api.esc(fmt) + '</span>' +
                (api.fileSizeText(f.size) ? '<i class="sep-dot"></i><span>' + api.esc(api.fileSizeText(f.size)) + '</span>' : '') +
                (f.addedAt ? '<i class="sep-dot"></i><span>' + api.esc(api.fileDateText(f.addedAt)) + '</span>' : '') +
                (objText ? '<i class="sep-dot"></i><span>' + api.esc(objText) + '</span>' : '') +
              '</p></div>' +
          '</div>';
        }).join('') : '<div class="empty-note empty-note-lg">这个格式下还没有文件。</div>';
      }

      var fmtHost = api.$('#file-formats');
      if (fmtHost) {
        fmtHost.innerHTML = api.FILE_FORMATS.filter(function (k) { return counts[k]; }).map(function (k) {
          var pct = Math.round(counts[k] / Math.max(1, all.length) * 100);
          return '<div class="cat-row" style="--c:' + (api.FILE_FORMAT_COLORS[k] || '#8a93a6') + '">' +
            '<i></i><span class="nm">' + k + '</span><span class="amt">' + counts[k] +
            '</span><span class="pct">' + pct + '%</span></div>';
        }).join('') || '<p class="edit-hint">还没有文件。</p>';
      }

      var sub = api.$('#files-sub');
      if (sub) sub.innerHTML = '<span>' + all.length + ' 条索引</span><i class="sep-dot"></i><span>仅保存文件名、格式及关联</span>';
      api.applyScope();
    }

    function openFileDetail(id) {
      var f = (api.store.standalone.files || []).filter(function (x) { return x.id === id; })[0];
      if (!f) return;
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      var fmt = api.fileFormatOf(f);
      var ids = api.itemObjectIds(f);
      if (drawerTitle) drawerTitle.textContent = f.name;
      if (drawerSub) drawerSub.textContent = fmt + (api.fileSizeText(f.size) ? ' · ' + api.fileSizeText(f.size) : '');

      drawerBody.innerHTML = '<div class="edit-form">' +
        '<div class="edit-field"><label>格式</label><p class="field-value">' + api.esc(fmt) + '</p></div>' +
        '<div class="edit-field"><label>加入时间</label><p class="field-value">' +
          api.esc(f.addedAt ? (api.dateLabel(f.addedAt) + ' · ' + api.WEEKDAYS[api.weekdayOfISO(f.addedAt)]) : '未记录') + '</p></div>' +
        '<div class="edit-field"><span class="field-label" id="file-objects-label">关联对象（最多 2 个）</span>' +
          '<div class="obj-multi" id="edit-objects" role="group" aria-labelledby="file-objects-label">' +
            api.objCheckboxes(ids) + '</div></div>' +
        '<p class="edit-hint">可以取消全部选择，解除附件与对象的关联。</p>' +
        '<p class="edit-hint">示例站点不保存真实文件内容，只保留索引信息。</p>' +
      '</div>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<button class="btn btn-ghost btn-sm" type="button" data-file-delete="' + api.esc(f.id) + '">移除</button>' +
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-file-save-objects="' + api.esc(f.id) + '">保存关联</button>';
      }
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
    }

    return {
      renderFiles: renderFiles,
      openFileDetail: openFileDetail,
      getFilter: function () { return filter; },
      setFilter: function (value) { filter = value || 'all'; },
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.files = create;
})();
