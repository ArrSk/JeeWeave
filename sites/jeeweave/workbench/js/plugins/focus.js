/* 几微工作台 · 插件：番茄钟
   只做计时与按钮反馈；通过 mount(api) 拿到 toast，不读写工作区存储。 */
(function () {
  'use strict';

  var TOTAL = 25 * 60;
  var timer = null;
  var remain = TOTAL;
  var running = false;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(sec) { return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60); }

  function paint() {
    var t = document.querySelector('.focus-time');
    var lbl = document.querySelector('.focus-label');
    var dial = document.querySelector('.focus-dial');
    if (t) t.textContent = fmtClock(remain);
    if (lbl) lbl.textContent = running ? '进行中' : '剩余 · 共 25 分钟';
    if (dial) {
      var p = Math.max(0, Math.min(100, Math.round((TOTAL - remain) / TOTAL * 100)));
      dial.style.setProperty('--p', p);
    }
    var btn = document.querySelector('[data-focus-toggle]');
    if (btn) btn.textContent = running ? '暂停' : '开始';
  }

  function mount(api) {
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-focus-toggle]')) {
        e.preventDefault();
        if (running) {
          clearInterval(timer);
          running = false;
          paint();
          api.toast('已暂停');
          return;
        }
        running = true;
        paint();
        timer = setInterval(function () {
          remain--;
          if (remain <= 0) {
            clearInterval(timer);
            running = false;
            remain = TOTAL;
            paint();
            api.toast('专注结束，休息一下');
            return;
          }
          paint();
        }, 1000);
        return;
      }

      if (e.target.closest('[data-focus-reset]')) {
        e.preventDefault();
        clearInterval(timer);
        running = false;
        remain = TOTAL;
        paint();
        api.toast('已重置');
      }
    });
  }

  window.JWPlugins = window.JWPlugins || {};
  window.JWPlugins.focus = { mount: mount, status: function () { return { remaining: fmtClock(remain), running: running }; } };
})();
