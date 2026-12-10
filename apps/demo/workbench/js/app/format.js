/**
 * 工作台纯展示与聚合工具。
 *
 * 只依赖 JWCore、JWAppDates 和入参，不读写 store / DOM，供 app.js 与后续部件共用。
 */
(function () {
  'use strict';

  var commonJS = typeof module === 'object' && module.exports;
  var core = commonJS ? require('../core.js') : window.JWCore;
  var dates = commonJS ? require('./dates.js') : window.JWAppDates;
  var fmtTime = core.fmtTime;
  var WEEKDAYS = core.WEEKDAYS;
  var pad2 = dates.pad2;
  var parseISO = dates.parseISO;
  var isoOf = dates.isoOf;
  var addDaysISO = dates.addDaysISO;
  var weekdayOfISO = dates.weekdayOfISO;
  var dateLabel = dates.dateLabel;
  var DEMO_ISO = dates.DEMO_ISO;

  var TODAY_INDEX = 3;
  var FILE_FORMAT_COLORS = { '图片': '#22a3ad', 'PDF': '#e0596f', '表格': '#e0952a', '文档': '#5b6ee8', '其他': '#8a93a6' };
  var FILE_FORMATS = Object.keys(FILE_FORMAT_COLORS);

  function blockTimeLabel(block) {
    if (block.itemTiming) {
      if (!block.projectedExecution && block.kind === 'deadline') {
        return block.itemTiming.deadlineTime ? block.itemTiming.deadlineTime + ' 截止' : '当天截止';
      }
      return [block.itemTiming.start, block.itemTiming.end].filter(Boolean).join('–') ||
        block.itemTiming.timeNote || '时间待定';
    }
    if (block.kind !== 'deadline') return fmtTime(block.start) + '–' + fmtTime(block.end);
    return block.allDayDeadline ? '当天截止' : fmtTime(block.start) + ' 截止';
  }

  function monthRangeOf(d) {
    var y = d.getFullYear(), m = d.getMonth();
    return { from: y + '-' + pad2(m + 1) + '-01', to: isoOf(new Date(y, m + 1, 0)) };
  }

  function expenseRangeOf(mode, offset, todayISO = DEMO_ISO) {
    var today = parseISO(todayISO);
    if (mode === 'week') {
      var from = addDaysISO(todayISO, -weekdayOfISO(todayISO) + offset * 7);
      return { from: from, to: addDaysISO(from, 6) };
    }
    if (mode === 'month') return monthRangeOf(new Date(today.getFullYear(), today.getMonth() + offset, 1));
    var y = today.getFullYear() + offset;
    return { from: y + '-01-01', to: y + '-12-31' };
  }

  function expenseSum(costs, from, to) {
    return costs.reduce(function (sum, c) {
      if (c.amount >= 0) return sum;
      if (!c.date || c.date < from || c.date > to) return sum;
      return sum + Math.round(Math.abs(c.amount) * 100);
    }, 0) / 100;
  }

  function expenseSummary(costs, period, offset, today, savedBudget) {
    const range = expenseRangeOf(period, offset, today);
    const previous = expenseRangeOf(period, offset - 1, today);
    const spend = expenseSum(costs, range.from, range.to);
    const prevSpend = expenseSum(costs, previous.from, previous.to);
    const elapsedDays = dates.daysBetweenISO(range.from, offset === 0 ? today : range.to) + 1;
    const dailyAvg = spend / Math.max(1, elapsedDays);
    const parsedBudget = parseFloat(savedBudget);
    const monthlyBudget = Number.isFinite(parsedBudget) ? parsedBudget : 2500;
    const budget = period === 'week' ? monthlyBudget / 4.3 : period === 'month' ? monthlyBudget : monthlyBudget * 12;
    const usedPct = budget > 0 ? Math.round(spend / budget * 100) : 0;
    const byCategory = new Map();
    for (const cost of costs) {
      if (cost.amount >= 0 || !cost.date || cost.date < range.from || cost.date > range.to) continue;
      const category = cost.category || '其他';
      byCategory.set(category, (byCategory.get(category) || 0) + Math.abs(cost.amount));
    }
    const categories = [...byCategory].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({
      name, amount, percent: spend > 0 ? Math.round(amount / spend * 100) : 0,
    }));
    return { range, spend, prevSpend, elapsedDays, dailyAvg, budget, usedPct, categories };
  }

  function expenseBuckets(costs, mode, range) {
    var n = mode === 'week' ? 7 : mode === 'month' ? Math.ceil(parseISO(range.to).getDate() / 7) : 12;
    var labels = [];
    var values = [];
    for (var i = 0; i < n; i++) {
      if (mode === 'week') labels.push(WEEKDAYS[i].replace('周', ''));
      else if (mode === 'month') labels.push('W' + (i + 1));
      else labels.push(String(i + 1));
      values.push(0);
    }
    costs.forEach(function (c) {
      if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
      var idx;
      if (mode === 'week') idx = weekdayOfISO(c.date);
      else if (mode === 'month') idx = Math.floor((parseISO(c.date).getDate() - 1) / 7);
      else idx = parseISO(c.date).getMonth();
      if (idx >= 0 && idx < n) values[idx] += Math.round(Math.abs(c.amount) * 100);
    });
    return { labels: labels, values: values.map(function (value) { return value / 100; }) };
  }

  function fileFormatOf(f) {
    if (FILE_FORMATS.includes(f.format)) return f.format;
    var name = (f.name || '').toLowerCase();
    if (/\.(png|jpe?g|gif|webp|svg|avif|bmp|heic|tiff?)$/.test(name)) return '图片';
    if (/\.pdf$/.test(name)) return 'PDF';
    if (/\.(xlsx?|csv|tsv|ods)$/.test(name)) return '表格';
    if (/\.(docx?|txt|md|odt|rtf)$/.test(name)) return '文档';
    return '其他';
  }

  function fileSizeText(size) {
    if (typeof size === 'string') return size;
    if (typeof size !== 'number') return '';
    if (size >= 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(size / 1024)) + ' KB';
  }

  function fileDateText(iso) {
    return iso === DEMO_ISO ? '今天' : dateLabel(iso);
  }

  function costAmountLabel(amount) {
    return (amount >= 0 ? '+' : '−') + '¥' + Math.abs(amount).toFixed(2);
  }

  const format = {
    TODAY_INDEX: TODAY_INDEX,
    FILE_FORMAT_COLORS: FILE_FORMAT_COLORS,
    FILE_FORMATS: FILE_FORMATS,
    blockTimeLabel: blockTimeLabel,
    monthRangeOf: monthRangeOf,
    expenseRangeOf: expenseRangeOf,
    expenseSum: expenseSum,
    expenseSummary: expenseSummary,
    expenseBuckets: expenseBuckets,
    fileFormatOf: fileFormatOf,
    fileSizeText: fileSizeText,
    fileDateText: fileDateText,
    costAmountLabel: costAmountLabel,
  };
  if (commonJS) module.exports = format;
  else window.JWAppFormat = format;
})();
