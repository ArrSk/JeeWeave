(function () {
  'use strict';

  // 对象栏、作用域筛选、手机浮胶囊与对象选择面板。
  function install(api) {
    var objsPanel = api.$('#objs');
    var objsList = api.$('#objs-list');
    var scopeBar = api.$('#scope-bar');

    function renderScope() {
      if (!api.activeObj) { scopeBar.innerHTML = ''; return; }
      var o = api.OBJECTS[api.activeObj];
      var view = document.querySelector('[data-view][data-active]');
      var visible = function (sel) {
        return view ? Array.prototype.filter.call(view.querySelectorAll(sel), function (n) {
          // 侧栏的「按对象 / 最近到期」只是主列表的摘要，不重复计数
          return n.getClientRects().length > 0 && !n.closest('aside.stack');
        }) : [];
      };
      var targets = visible('[data-belong]');
      var focused = visible('[data-belong].is-focused');
      var countTxt = targets.length
        ? (focused.length > 0 ? '当前页 ' + focused.length + ' 条相关记录' : '当前页没有相关记录') +
          (focused.length < targets.length ? ' · 其他记录已淡化' : '')
        : '';

      scopeBar.innerHTML =
        '<div class="scope-bar" style="--c:' + api.esc(o.color) + '">' +
          '<span class="s-dot"></span>' +
          '<span class="s-txt">聚焦 <b>' + api.esc(o.name) + '</b>' +
            ' <span class="s-count">' + api.esc(o.kind + (countTxt ? ' · ' + countTxt : '')) + '</span>' +
          '</span>' +
          '<button class="s-clear" type="button" data-clear-obj>' +
            '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-close"/></svg>恢复全部' +
          '</button>' +
        '</div>';
    }

    function applyScope() {
      if (api.activeObj && api.OBJECTS[api.activeObj]) document.body.style.setProperty('--scope-color', api.OBJECTS[api.activeObj].color);
      else document.body.style.removeProperty('--scope-color');
      api.$$('[data-belong]').forEach(function (n) {
        n.classList.remove('is-dimmed', 'is-focused', 'scope-target');
        if (!api.activeObj) return;
        n.classList.add('scope-target');
        // 支持一条记录挂多个对象（空格分隔）
        var ids = String(n.dataset.belong || '').split(/\s+/).filter(Boolean);
        n.classList.add(ids.indexOf(api.activeObj) >= 0 ? 'is-focused' : 'is-dimmed');
      });
    }

    function setObject(key) {
      api.activeObj = (api.activeObj === key) ? null : key;
      reflectObjectScope();

      // 顺序很重要：先重渲染（会重建 DOM），再应用筛选样式，
      // 否则新生成的节点没有 is-dimmed/is-focused。
      api.renderToday();
      applyScope();
      renderScope();
      syncTrigger();
      if (posInitialized && !window.matchMedia('(min-width: 1001px)').matches) {
        pos = userMoved ? viewportClamp(pos.x, pos.y) : defaultPos();
        applyPos();
      }
      renderObjectRail();
    }

    function reflectObjectScope() {
      document.body.classList.toggle('has-scope', !!api.activeObj);
      if (api.activeObj) document.body.dataset.scope = api.activeObj;
      else delete document.body.dataset.scope;
    }

    /* ---------- 手机浮胶囊：同步显示 ---------- */
    var capsule = api.$('#objs-capsule');
    var capsuleName = api.$('#objs-capsule-name');
    var objsX = api.$('#objs-x');

    function syncTrigger() {
      if (!capsule) return;
      if (api.activeObj) {
        var o = api.OBJECTS[api.activeObj];
        objsPanel.classList.add('is-scoped');
        objsPanel.style.setProperty('--c', o.color);
        capsuleName.textContent = o.name;
      } else {
        objsPanel.classList.remove('is-scoped');
        objsPanel.style.removeProperty('--c');
        capsuleName.textContent = '全部';
      }
    }

    /* ---------- 手机：拖动胶囊 ---------- */
    var dragState = null;
    var pos = { x: 0, y: 0 };
    var hasMoved = false;
    var lastPointerUpAt = 0;
    var captured = false;

    function viewportClamp(x, y) {
      var rect = capsule.getBoundingClientRect();
      var w = rect.width, h = rect.height;
      var maxX = window.innerWidth - w - 8;
      var maxY = window.innerHeight - h - 8;
      return {
        x: Math.min(Math.max(x, 8), Math.max(8, maxX)),
        y: Math.min(Math.max(y, 8), Math.max(8, maxY))
      };
    }

    function applyPos() {
      objsPanel.style.setProperty('--x', pos.x + 'px');
      objsPanel.style.setProperty('--y', pos.y + 'px');
    }

    function defaultPos() {
      // 默认停靠右下角，避开底部安全区。
      // 首次渲染时 getBoundingClientRect 可能为 0，用固定值兜底。
      var rect = capsule.getBoundingClientRect();
      var w = rect.width > 20 ? rect.width : 120;
      var h = rect.height > 10 ? rect.height : 38;
      return viewportClamp(
        window.innerWidth - w - 16,
        window.innerHeight - h - 88
      );
    }

    if (capsule) {
      /* ============================================================
         胶囊交互：拖动 + 点击
         ============================================================
         关键修复（2026-11-25）：
           · pointerup 改到 document 上监听 —— 原来只绑在胶囊上，
             按下后鼠标稍微移出胶囊边界，抬起事件就丢了，
             导致"拖动可以、点击没反应"
           · 阈值 10px，轻点不会被判成拖动
           · 轻点即打开，不依赖 click 事件
         ============================================================ */

      var DRAG_THRESHOLD = 10;
      var pointerDownAt = 0;

      capsule.addEventListener('pointerdown', function (e) {
        if (e.target.closest('#objs-x')) return;
        if (window.matchMedia('(min-width: 1001px)').matches) return;
        if (dragState) return;   // 已有进行中的拖动

        hasMoved = false;
        captured = false;
        pointerDownAt = Date.now();
        dragState = {
          startX: e.clientX, startY: e.clientY,
          originX: pos.x, originY: pos.y,
          id: e.pointerId
        };
      });

      // 移动：窗口级监听（拖动中可能移出胶囊）
      document.addEventListener('pointermove', function (e) {
        if (!dragState) return;
        var dx = e.clientX - dragState.startX;
        var dy = e.clientY - dragState.startY;

        if (!hasMoved) {
          if (Math.abs(dx) <= DRAG_THRESHOLD && Math.abs(dy) <= DRAG_THRESHOLD) return;
          hasMoved = true;
          userMoved = true;
          objsPanel.classList.add('is-dragging');
          if (!captured) {
            try { capsule.setPointerCapture(dragState.id); captured = true; } catch (error) { console.error('胶囊指针捕获失败', error); }
          }
        }

        var next = viewportClamp(dragState.originX + dx, dragState.originY + dy);
        pos = next;
        applyPos();
      }, { passive: true });

      // 抬起：窗口级监听 —— 这是关键，保证一定能收到
      document.addEventListener('pointerup', function (e) {
        if (!dragState) return;
        finishPointer();
      });

      document.addEventListener('pointercancel', function () {
        if (!dragState) return;
        objsPanel.classList.remove('is-dragging');
        dragState = null;
        hasMoved = false;
        captured = false;
      });

      function finishPointer() {
        var moved = hasMoved;
        var held = Date.now() - pointerDownAt;

        objsPanel.classList.remove('is-dragging');
        if (captured && dragState) {
          try { capsule.releasePointerCapture(dragState.id); } catch (error) { console.error('胶囊释放指针失败', error); }
        }
        captured = false;
        dragState = null;
        hasMoved = false;
        lastPointerUpAt = Date.now();

        // 没拖动 → 打开抽屉（不论按了多久）
        if (!moved) openSheet();
      }

      // 键盘
      capsule.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSheet();
        }
      });

      // 兜底：click 也能打开（如果 pointer 链路完全失效）
      capsule.addEventListener('click', function (e) {
        if (e.target.closest('#objs-x')) return;
        if (window.matchMedia('(min-width: 1001px)').matches) return;
        if (Date.now() - lastPointerUpAt < 500) return;
        if (!document.getElementById('obj-sheet')) return;
        openSheet();
      });
    }

    if (objsX) {
      objsX.addEventListener('click', function (e) {
        e.stopPropagation();
        if (api.activeObj) setObject(api.activeObj);   // 传当前值 = 取消
      });
    }

    /* ---------- 手机：对象选择面板 ---------- */
    var sheet = api.$('#obj-sheet');
    var sheetBackdrop = api.$('#obj-sheet-backdrop');
    var sheetGrid = api.$('#obj-sheet-grid');
    var sheetCount = api.$('#obj-sheet-count');

    function renderSheet() {
      if (!sheetGrid) return;
      var html = '';

      // 第一格：不进任何对象（默认状态）
      html += '<button class="obj-tile is-all' + (api.activeObj ? '' : ' is-active') + '" type="button" data-sheet-obj="">' +
        '<span class="oc-name">不进任何对象</span>' +
        '<span class="oc-n ml-auto" >' + (api.activeObj ? '点此退出' : '当前') + '</span>' +
        '</button>';

      Object.keys(api.OBJECTS).forEach(function (key) {
        var o = api.OBJECTS[key];
        html += '<button class="obj-tile' + (api.activeObj === key ? ' is-active' : '') + '" type="button" data-sheet-obj="' + key + '" style="--c:' + o.color + '">' +
          '<span class="oc-top"><span class="oc-dot"></span><span class="oc-kind">' + api.esc(o.kind) + '</span></span>' +
          '<span class="oc-name">' + api.esc(o.name) + '</span>' +
          '<span class="oc-n">' + o.count + ' 条待办</span>' +
          '</button>';
      });

      sheetGrid.innerHTML = html;
      if (sheetCount) sheetCount.textContent = Object.keys(api.OBJECTS).length + ' 个';
    }

    function openSheet() {
      if (window.matchMedia('(min-width: 1001px)').matches) return;
      api.closePanelsExcept('sheet');
      renderSheet();
      sheet.classList.add('is-open');
      sheetBackdrop.classList.add('is-open');
      if (capsule) capsule.setAttribute('aria-expanded', 'true');
    }

    function closeSheet() {
      sheet.classList.remove('is-open');
      sheetBackdrop.classList.remove('is-open');
      if (capsule) capsule.setAttribute('aria-expanded', 'false');
    }

    if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeSheet);
    var sheetClose = api.$('#obj-sheet-close');
    if (sheetClose) sheetClose.addEventListener('click', closeSheet);
    var sheetDone = api.$('#obj-sheet-done');
    if (sheetDone) sheetDone.addEventListener('click', closeSheet);

    if (sheetGrid) {
      sheetGrid.addEventListener('click', function (e) {
        var card = e.target.closest('[data-sheet-obj]');
        if (!card) return;
        var key = card.dataset.sheetObj;
        if (!key) {
          // 「不进任何对象」：有筛选就退出，没有就保持
          if (api.activeObj) setObject(api.activeObj);
        } else if (key === api.activeObj) {
          // 再点一次同一个 = 退出该对象
          setObject(key);
        } else {
          api.activeObj = null;          // 先清空，确保切换生效
          setObject(key);
        }
        renderSheet();
        setTimeout(closeSheet, 140);
      });
    }

    if (objsList) {
      objsList.addEventListener('click', function (e) {
        var item = e.target.closest('[data-obj]');
        if (item) setObject(item.dataset.obj);
      });
    }

    var objsClear = api.$('#objs-clear');
    if (objsClear) objsClear.addEventListener('click', function () { setObject(api.activeObj); });

    scopeBar.addEventListener('click', function (e) {
      if (e.target.closest('[data-clear-obj]')) setObject(api.activeObj);
    });

    // 收起 / 展开
    var objsCollapse = api.$('#objs-collapse');
    if (objsCollapse) {
      objsCollapse.addEventListener('click', function () {
        var collapsed = objsPanel.classList.toggle('is-collapsed');
        objsCollapse.setAttribute('aria-label', collapsed ? '展开对象栏' : '收起对象栏');
        objsCollapse.querySelector('use').setAttribute('href', collapsed ? '#i-chev-right' : '#i-chev-left');
      });
    }

    // 重新绑定 data-nav（原来绑在 document 上，go 被替换后仍走新实现）
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-nav]');
      if (t) renderScope();
    });

    // Esc 关闭对象抽屉
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheet.classList.contains('is-open')) {
        closeSheet();
        e.stopPropagation();
      }
    }, true);

    // 是否已经摆过默认位置（用户手动拖过后就不再自动摆）
    var posInitialized = false;
    var userMoved = false;

    // 转屏 / 跨断点：重新夹取胶囊位置
    window.addEventListener('resize', function () {
      syncTrigger();
      renderSheet();
      if (window.matchMedia('(min-width: 1001px)').matches) return;

      if (!posInitialized || !userMoved) {
        // 从未定位过，或用户没手动拖过：回到默认右下角
        pos = defaultPos();
        posInitialized = true;
      } else {
        pos = viewportClamp(pos.x, pos.y);
      }
      applyPos();
    });


    function renderObjectRail() {
      if (!objsList) return;
      var ids = Object.keys(api.OBJECTS);
      objsList.innerHTML = ids.map(function (id) {
        var o = api.OBJECTS[id];
        var n = api.objectTodoCount(id);
        return '<button class="obj-item' + (api.activeObj === id ? ' is-active' : '') + '"' +
          ' type="button" data-obj="' + api.esc(id) + '" style="--c:' + o.color + '">' +
          '<span class="o-dot"></span>' +
          '<span class="o-nm">' + api.esc(o.name) + '</span>' +
          '<span class="o-n">' + n + '</span>' +
        '</button>';
      }).join('');

      var cnt = api.$('#objs-count');
      if (cnt) cnt.textContent = ids.length;
    }

    // 手机：把胶囊放到默认位置（右下角）
    // 用双 rAF 确保布局完成后再测量，否则 rect 可能为 0
    function placeDefault() {
      if (!capsule) return;
      if (window.matchMedia('(min-width: 1001px)').matches) return;
      pos = defaultPos();
      posInitialized = true;
      applyPos();
    }

    if (!window.matchMedia('(min-width: 1001px)').matches) {
      requestAnimationFrame(function () {
        requestAnimationFrame(placeDefault);
      });
    }

    // 兜底：页面完全加载后再确认一次
    window.addEventListener('load', function () {
      setTimeout(placeDefault, 60);
    });

    return {
      renderObjectRail: renderObjectRail,
      renderScope: renderScope,
      renderSheet: renderSheet,
      applyScope: applyScope,
      syncTrigger: syncTrigger,
      reflectObjectScope: reflectObjectScope,
      setObject: setObject,
      openSheet: openSheet,
      closeSheet: closeSheet,
    };
  }

  window.JWAppObjectRail = { install: install };
})();
