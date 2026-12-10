/* ============================================================
   几微参赛版 · 新外壳开关
   ============================================================
   作用：切换 body[data-shell="v2"]，不改任何业务逻辑。
   默认：读取 localStorage，没有记录则关闭（保持原样）。
   回退：删掉这一行 <script> 即完全恢复原版；
         或点右下角的胶囊切换，或运行 window.jeeWeaveShell('off')。

   这个文件只做三件事：
     1. 开关 shell-v2.css 的作用域
     2. 在窄屏给功能栏加开合
     3. 记住用户的选择
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'jeeweave.shell.v2';
  var body = document.body;

  function current() {
    return body.dataset.shell === 'v2' ? 'v2' : 'classic';
  }

  function apply(mode) {
    if (mode === 'v2') body.dataset.shell = 'v2';
    else delete body.dataset.shell;

    try { localStorage.setItem(KEY, mode); } catch (e) {}

    var chip = document.getElementById('shell-toggle');
    if (chip) {
      chip.textContent = mode === 'v2' ? '新版' : '旧版';
      chip.setAttribute('aria-label', mode === 'v2' ? '当前是新版外壳，点击回到旧版' : '当前是旧版外壳，点击试新版');
      chip.dataset.mode = mode;
    }
  }

  function toggle() {
    apply(current() === 'v2' ? 'classic' : 'v2');
  }

  /* 对外暴露，便于测试与诊断 */
  window.jeeWeaveShell = function (mode) {
    if (mode === 'v2' || mode === 'classic') apply(mode);
    return current();
  };

  /* ---------- 初始化：读偏好 ---------- */
  // URL 参数优先，便于分享和对比：?shell=v2 / ?shell=classic
  var param = null;
  try {
    param = new URLSearchParams(location.search).get('shell');
  } catch (e) {}

  if (param === 'v2' || param === 'classic') {
    apply(param);
  } else {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    // 默认保持旧版；只有明确存过 v2 才启用
    if (saved === 'v2') body.dataset.shell = 'v2';
  }

  /* ---------- 右下角切换胶囊 ---------- */
  function mountChip() {
    if (document.getElementById('shell-toggle')) return;
    var chip = document.createElement('button');
    chip.id = 'shell-toggle';
    chip.type = 'button';
    chip.className = 'shell-toggle';
    chip.addEventListener('click', toggle);
    document.body.appendChild(chip);
    apply(current());
  }

  /* ---------- 窄屏功能栏开合 ---------- */
  function mountRailToggle() {
    var rail = document.querySelector('.fn-rail');
    if (!rail) return;

    document.addEventListener('click', function (e) {
      var opener = e.target.closest('[data-shell-rail-open]');
      if (opener) {
        rail.classList.toggle('is-open');
        return;
      }
      if (body.dataset.shell !== 'v2') return;
      if (window.matchMedia('(min-width: 1024px)').matches) return;
      if (rail.classList.contains('is-open') && !rail.contains(e.target)) {
        rail.classList.remove('is-open');
      }
    });

    // 窄屏时，点功能项后自动收起
    rail.addEventListener('click', function (e) {
      if (body.dataset.shell !== 'v2') return;
      if (!window.matchMedia('(max-width: 1023px)').matches) return;
      if (e.target.closest('[data-view],[data-collection],[data-extension]')) {
        rail.classList.remove('is-open');
      }
    });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && rail.classList.contains('is-open')) {
        rail.classList.remove('is-open');
      }
    });
  }

  function boot() {
    mountChip();
    mountRailToggle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
