(function () {
  'use strict';

  // 多对象勾选：最多两个、单选模式与写回。
  function install(api) {
    var $ = api.$;

    /* ============================================================
       30. 多对象挂载（决定 #3：一条记录可挂 2 个）
       ============================================================ */

    function objCheckboxes(selected, ids, objects) {
      objects = objects || api.OBJECTS;
      return (ids || Object.keys(objects)).map(function (id) {
        var on = selected && selected.indexOf(id) >= 0;
        return '<button type="button" class="obj-chip' + (on ? ' is-on' : '') + '" data-obj-chip="' + api.esc(id) +
          '" aria-pressed="' + Boolean(on) + '" style="--c:' + api.esc(objects[id].color) + '">' +
          '<span class="oc-dot"></span>' +
          '<span class="oc-txt">' + api.esc(objects[id].name) + '</span>' +
        '</button>';
      }).join('');
    }

    function readObjChecks() {
      var host = api.$('#edit-objects');
      if (!host) return [];
      return Array.prototype.slice.call(host.querySelectorAll('.obj-chip.is-on'))
        .map(function (el) { return el.dataset.objChip; });
    }

    // 点击切换，超过 2 个时拒绝
    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-obj-chip]');
      if (!chip) return;
      e.preventDefault();
      var host = chip.parentElement;
      var onCount = host.querySelectorAll('.obj-chip.is-on').length;
      var isOn = chip.classList.contains('is-on');

      if (host.dataset.objectSingle) {
        var select = document.getElementById(host.dataset.objectSingle);
        select.value = isOn ? '' : chip.dataset.objChip;
        syncObjectPicker(select);
        return;
      }
      if (!isOn && onCount >= 2) {
        api.showToast('最多挂 2 个对象，先取消一个');
        return;
      }
      chip.classList.toggle('is-on');
      if (chip.hasAttribute('aria-pressed')) chip.setAttribute('aria-pressed', String(!isOn));
    });

    function syncObjectPicker(select) {
      var group = select.nextElementSibling;
      group.querySelectorAll('[data-obj-chip]').forEach(function (button) {
        var on = button.dataset.objChip === select.value;
        button.classList.toggle('is-on', on);
        button.setAttribute('aria-pressed', String(on));
      });
    }

    document.addEventListener('change', function (event) {
      var select = event.target;
      if (select.nextElementSibling?.dataset.objectSingle === select.id) syncObjectPicker(select);
    });

    /* 写回：把勾选结果落到 block.objectIds，并同步 objectId（兼容旧读取） */
    function applyObjChecks(block) {
      var ids = readObjChecks();
      if (ids.length) {
        block.objectIds = ids;
        block.objectId = ids[0];     // 主归属
      } else {
        delete block.objectIds;
        delete block.objectId;
      }
    }


    return {
      objCheckboxes: objCheckboxes,
      readObjChecks: readObjChecks,
      applyObjChecks: applyObjChecks,
    };
  }

  window.JWAppObjectChips = { install: install };
})();
