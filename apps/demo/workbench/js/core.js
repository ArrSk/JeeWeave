/* 几微工作台 · 共享工具与常量
   纯函数与常量，不依赖 DOM、存储或工作区状态。
   js/app.js 通过 window.JWCore 读取；插件只依赖 window.JW 公开接口。 */
(function () {
  'use strict';

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // 分钟 → HH:MM
  function fmtTime(min) {
    var h = Math.floor(min / 60), m = min % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readTime(str, fallback) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
    if (!m) return fallback;
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (h > 23 || min > 59) return fallback;
    return h * 60 + min;
  }

  var COURSE_COLOR = {
    course:  '#5b6ee8',
    math:    '#8a5d0a',
    english: '#9a6bf0',
    physics: '#22a3ad',
    lab:     '#28a06a'
  };

  var PERIODS = [
    { n: 1,  start: 8 * 60,        end: 8 * 60 + 45 },
    { n: 2,  start: 8 * 60 + 55,   end: 9 * 60 + 40 },
    { n: 3,  start: 10 * 60,       end: 10 * 60 + 45 },
    { n: 4,  start: 10 * 60 + 55,  end: 11 * 60 + 40 },
    { n: 5,  start: 14 * 60,       end: 14 * 60 + 45 },
    { n: 6,  start: 14 * 60 + 55,  end: 15 * 60 + 40 },
    { n: 7,  start: 16 * 60,       end: 16 * 60 + 45 },
    { n: 8,  start: 16 * 60 + 55,  end: 17 * 60 + 40 },
    { n: 9,  start: 19 * 60,       end: 19 * 60 + 45 },
    { n: 10, start: 19 * 60 + 55,  end: 20 * 60 + 40 }
  ];

  var WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const core = {
    clone: clone,
    esc: esc,
    fmtTime: fmtTime,
    readTime: readTime,
    COURSE_COLOR: COURSE_COLOR,
    PERIODS: PERIODS,
    WEEKDAYS: WEEKDAYS
  };
  if (typeof module === 'object' && module.exports) module.exports = core;
  else window.JWCore = core;
})();
