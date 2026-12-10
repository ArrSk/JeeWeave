/* 几微工作台 · 插件：番茄钟
   只做计时与按钮反馈；通过 mount(api) 拿到 toast，不读写工作区存储。 */
(function () {
  'use strict';

  var TOTAL = 25 * 60;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(sec) { return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60); }

  function createTimer({ onChange = () => {}, onFinish = () => {}, clock = globalThis } = {}) {
    let timer = null;
    let remaining = TOTAL;
    const status = () => ({ remaining: fmtClock(remaining), running: timer !== null });
    function stop() {
      if (timer !== null) clock.clearInterval(timer);
      timer = null;
    }
    return {
      status,
      start() {
        if (timer !== null) return;
        timer = clock.setInterval(() => {
          remaining -= 1;
          if (remaining === 0) {
            stop();
            remaining = TOTAL;
            onChange();
            onFinish();
            return;
          }
          onChange();
        }, 1000);
        onChange();
      },
      pause() {
        if (timer === null) return;
        stop();
        onChange();
      },
      reset() {
        stop();
        remaining = TOTAL;
        onChange();
      },
      close: stop,
    };
  }

  function paint({ remaining, running }) {
    var t = document.querySelector('.focus-time');
    var lbl = document.querySelector('.focus-label');
    var dial = document.querySelector('.focus-dial');
    if (t) t.textContent = remaining;
    if (lbl) lbl.textContent = running ? '进行中' : '剩余 · 共 25 分钟';
    if (dial) {
      var [minutes, seconds] = remaining.split(':').map(Number);
      var p = Math.round((TOTAL - minutes * 60 - seconds) / TOTAL * 100);
      dial.style.setProperty('--p', p);
    }
    var btn = document.querySelector('[data-focus-toggle]');
    if (btn) btn.textContent = running ? '暂停' : '开始';
  }

  let timer;
  function mount(api) {
    timer = createTimer({ onChange: () => paint(timer.status()), onFinish: () => api.toast('专注结束，休息一下') });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-focus-toggle]')) {
        e.preventDefault();
        if (timer.status().running) {
          timer.pause();
          api.toast('已暂停');
          return;
        }
        timer.start();
        return;
      }

      if (e.target.closest('[data-focus-reset]')) {
        e.preventDefault();
        timer.reset();
        api.toast('已重置');
      }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { createTimer };
  else {
    window.JWPlugins = window.JWPlugins || {};
    window.JWPlugins.focus = { mount, status: () => timer?.status() ?? { remaining: fmtClock(TOTAL), running: false } };
  }
})();
