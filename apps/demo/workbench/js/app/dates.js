/**
 * 工作台纯日期工具。
 *
 * 无 DOM、无 store 依赖，供 app.js 与后续 js/app/ 部件共用。
 * 兼容旧存档的 day → date 推导也放在这里，避免散落。
 */
(function () {
  'use strict';

  // 演示周：2026-11-09（周一）～ 2026-11-15（周日），演示日 11-12（周四）
  var DEMO_ISO = '2026-11-12';
  var ANCHOR_ISO = '2026-11-09';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return isNaN(d.getTime()) ? null : d;
  }

  function isoOf(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDaysISO(iso, n) {
    var d = parseISO(iso) || parseISO(DEMO_ISO);
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  // 周一为 0 … 周日为 6
  function weekdayOfISO(iso) {
    var d = parseISO(iso);
    return d ? (d.getDay() + 6) % 7 : 3;
  }

  function daysBetweenISO(fromISO, toISO) {
    var a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  // 兼容旧存档：没有 date 的块按演示周 day 推导
  function blockDate(b) {
    if (b?.itemTiming) return b.date || '';
    if (b && b.date && parseISO(b.date)) return b.date;
    var day = b && typeof b.day === 'number' ? b.day : 3;
    return addDaysISO(ANCHOR_ISO, day);
  }

  function dateLabel(iso) {
    var d = parseISO(iso);
    if (!d) return iso;
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  const dates = {
    DEMO_ISO: DEMO_ISO,
    ANCHOR_ISO: ANCHOR_ISO,
    pad2: pad2,
    parseISO: parseISO,
    isoOf: isoOf,
    addDaysISO: addDaysISO,
    weekdayOfISO: weekdayOfISO,
    daysBetweenISO: daysBetweenISO,
    blockDate: blockDate,
    dateLabel: dateLabel,
  };
  if (typeof module === 'object' && module.exports) module.exports = dates;
  else window.JWAppDates = dates;
})();
