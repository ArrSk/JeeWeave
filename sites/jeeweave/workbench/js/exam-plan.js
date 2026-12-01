/* 几微工作台 · 备考倒排
   纯函数：给定考试日、今天、已有的忙碌时段与复习范围，排出可写的复习段。
   不碰 DOM、不碰存储；浏览器通过 window.JWExamPlan 读取，node --test 可直接 require。

   规则：
   - 每段 45 分钟，默认每天最多 2 段（90 分钟）；都是普通安排，写进今天/日历/事项。
   - 先补权重高的范围，最后两天留给整套模拟与查漏。
   - 只在当天已有的课、安排之外找空档，优先 19:00 起的晚上时段。
   - 排不下的范围不制造假记录，返回 missing 供界面提示缺口。
*/
(function (root) {
  'use strict';

  var SESSION_MIN = 45;
  var DAY_END = 22 * 60;
  var DAY_BUSY_LIMIT = 600;      // 当天已有安排超过 10 小时就不再硬塞
  var TODAY_LEAD_MIN = 10;       // 演示日"现在"之后至少留 10 分钟准备

  // 偏好从晚到早：晚上两节、傍晚两节、下午两节、上午两节
  var START_CANDIDATES = [1140, 1195, 1245, 960, 1015, 840, 895, 600, 655, 480, 535];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return isNaN(d.getTime()) ? null : d;
  }

  function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  function addDays(iso, n) {
    var d = parseISO(iso);
    if (!d) return iso;
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  function daysBetween(fromISO, toISO) {
    var a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  function weekdayOf(iso) {
    var d = parseISO(iso);
    return d ? (d.getDay() + 6) % 7 : 0;
  }

  function intervalsOn(busy, iso) {
    return (busy || []).filter(function (item) {
      return item && item.date === iso && typeof item.start === 'number' && typeof item.end === 'number';
    }).map(function (item) { return { start: item.start, end: item.end }; })
      .sort(function (a, b) { return a.start - b.start; });
  }

  // 合并重叠区间，得到当天真正被占用的分钟数
  function mergedMinutes(list) {
    var total = 0, curStart = -1, curEnd = -1;
    list.forEach(function (item) {
      if (curStart < 0) { curStart = item.start; curEnd = item.end; return; }
      if (item.start <= curEnd) { curEnd = Math.max(curEnd, item.end); return; }
      total += Math.max(0, curEnd - curStart);
      curStart = item.start; curEnd = item.end;
    });
    if (curStart >= 0) total += Math.max(0, curEnd - curStart);
    return total;
  }

  function overlaps(start, end, list) {
    return list.some(function (item) { return start < item.end && end > item.start; });
  }

  function freeSlots(iso, todayISO, nowMin, occupied, sessionMin) {
    var list = intervalsOn(occupied, iso);
    var out = [];
    START_CANDIDATES.forEach(function (start) {
      var end = start + sessionMin;
      if (end > DAY_END) return;
      if (iso === todayISO && start < nowMin + TODAY_LEAD_MIN) return;
      if (overlaps(start, end, list)) return;
      out.push({ start: start, end: end });
    });
    return out;
  }

  function failed(message) {
    return {
      ok: false, error: message, sessions: [], missing: [], warnings: [],
      skipped: [], plannedMin: 0, coverage: { total: 0, covered: 0 }
    };
  }

  /*
    planExam({
      exam: { id, title, date, dailyCapMin, scope: [{id,label,weight}] },
      todayISO, nowMin,
      busy: [{date,start,end,kind}],
      coveredScopes: ['s1']   // 已完成复习段覆盖的范围，重排时跳过
    })
  */
  function planExam(opts) {
    opts = opts || {};
    var exam = opts.exam || {};
    var todayISO = opts.todayISO;
    var today = parseISO(todayISO);
    var examDay = parseISO(exam.date);
    if (!today || !examDay) return failed('考试日期不完整。');

    var span = daysBetween(todayISO, exam.date);
    if (span <= 0) return failed('考试日期要晚于今天，才能倒排。');

    var dailyCap = Number(exam.dailyCapMin) || 90;
    if (!Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > 1440) return failed('每日复习上限须为 1 至 1440 分钟。');
    var sessionMin = Math.min(SESSION_MIN, dailyCap);
    var reservedReviewMin = opts.reservedReviewMin || {};
    function slotsOn(iso) {
      return Math.max(0, Math.floor((dailyCap - (reservedReviewMin[iso] || 0)) / sessionMin));
    }
    var busy = opts.busy || [];
    var nowMin = typeof opts.nowMin === 'number' ? opts.nowMin : 0;
    var covered = (opts.coveredScopes || []).filter(Boolean);

    var skipped = [];
    var usable = [];
    for (var d = 0; d < span; d++) {
      var iso = addDays(todayISO, d);
      var used = mergedMinutes(intervalsOn(busy, iso));
      if (used >= DAY_BUSY_LIMIT) {
        skipped.push({ date: iso, reason: '当天已经有 ' + Math.round(used / 60) + ' 小时安排' });
        continue;
      }
      usable.push({ date: iso, busyMin: used, weekday: weekdayOf(iso) });
    }

    var warnings = [];
    if (!usable.length) return failed('考试前没有还能安排的完整日子。');

    var scope = (exam.scope || []).filter(function (item) {
      return item && item.label;
    }).map(function (item) {
      return { id: item.id || item.label, label: item.label, weight: Math.max(1, Number(item.weight) || 1) };
    });

    if (!scope.length) return failed('请先在「编辑考试」填写复习范围。');

    var scopeQueue = scope.filter(function (item) { return covered.indexOf(item.id) < 0; })
      .sort(function (a, b) { return b.weight - a.weight || a.label.localeCompare(b.label); })
      .map(function (item) {
        return { scopeId: item.id, scopeLabel: item.label, stage: item.weight >= 2 ? '弱项' : '推进' };
      });

    var reviews = [];
    if (span >= 3 && covered.indexOf('__mock') < 0) {
      reviews.push({ scopeId: '__mock', scopeLabel: '整套模拟', stage: '模拟' });
    }
    if (covered.indexOf('__check') < 0) {
      reviews.push({ scopeId: '__check', scopeLabel: '查漏补缺', stage: '查漏' });
    }

    var capacity = usable.reduce(function (total, day) { return total + slotsOn(day.date); }, 0);
    var scopeCap = Math.max(0, capacity - reviews.length);
    var missing = scopeQueue.slice(scopeCap).map(function (item) { return item.scopeLabel; });
    var planned = scopeQueue.slice(0, scopeCap);
    var plannedReviews = reviews.slice(0, Math.max(0, capacity - planned.length));

    if (missing.length) {
      warnings.push('还有 ' + missing.length + ' 个范围没排进去：' + missing.join('、') + '。');
    }
    if (span === 1) warnings.push('距考试只剩 1 天，只安排了考前的查漏。');
    if (skipped.length) warnings.push(skipped.length + ' 天因为已有安排太满被跳过。');

    var occupied = busy.map(function (item) {
      return { date: item.date, start: item.start, end: item.end };
    });
    var sessions = [];
    var perDate = {};

    function usedOn(iso) { return perDate[iso] || 0; }

    function take(dateIso) {
      if (!dateIso) return null;
      if (usedOn(dateIso) >= slotsOn(dateIso)) return null;
      var slots = freeSlots(dateIso, todayISO, nowMin, occupied, sessionMin);
      if (!slots.length) return null;
      var slot = slots[0];
      occupied.push({ date: dateIso, start: slot.start, end: slot.end });
      perDate[dateIso] = usedOn(dateIso) + 1;
      return slot;
    }

    // 倒序找日期：优先指定日，再往前找还有空位的日子
    function takeFrom(preferredISO) {
      var startIdx = -1;
      for (var i = 0; i < usable.length; i++) {
        if (usable[i].date === preferredISO) { startIdx = i; break; }
      }
      if (startIdx < 0) startIdx = usable.length - 1;
      for (var j = startIdx; j >= 0; j--) {
        var slot = take(usable[j].date);
        if (slot) return { date: usable[j].date, slot: slot };
      }
      for (var k = startIdx + 1; k < usable.length; k++) {
        var later = take(usable[k].date);
        if (later) return { date: usable[k].date, slot: later };
      }
      return null;
    }

    function pushSession(item, dateIso, slot) {
      sessions.push({
        date: dateIso,
        start: slot.start,
        end: slot.end,
        scopeId: item.scopeId,
        scopeLabel: item.scopeLabel,
        stage: item.stage
      });
    }

    // 先定最后两天：查漏在考前 1 天，模拟在考前 2 天
    plannedReviews.forEach(function (item) {
      var preferred = item.stage === '查漏' ? addDays(exam.date, -1) :
        (item.stage === '模拟' ? addDays(exam.date, -2) : addDays(exam.date, -1));
      var picked = takeFrom(preferred);
      if (picked) pushSession(item, picked.date, picked.slot);
      else missing.push(item.scopeLabel);
    });

    // 范围复习从今天/明天开始，弱项优先；天数够时一天只排一段
    var scopePerDate = {};
    planned.forEach(function (item) {
      var picked = null;
      for (var i = 0; i < usable.length && !picked; i++) {
        var date = usable[i].date;
        if ((scopePerDate[date] || 0) >= 1) continue;
        var slot = take(date);
        if (slot) {
          scopePerDate[date] = (scopePerDate[date] || 0) + 1;
          picked = { date: date, slot: slot };
        }
      }
      for (var j = 0; j < usable.length && !picked; j++) {
        var extra = take(usable[j].date);
        if (extra) picked = { date: usable[j].date, slot: extra };
      }
      if (picked) pushSession(item, picked.date, picked.slot);
      else missing.push(item.scopeLabel);
    });

    sessions.sort(function (a, b) {
      return a.date.localeCompare(b.date) || a.start - b.start;
    });

    return {
      ok: true,
      examId: exam.id || '',
      title: exam.title || '',
      examDate: exam.date,
      todayISO: todayISO,
      sessions: sessions,
      missing: missing,
      warnings: warnings,
      skipped: skipped,
      plannedMin: sessions.length * sessionMin,
      coverage: {
        total: scope.length,
        covered: scope.filter(function (item) { return covered.indexOf(item.id) >= 0; }).length +
          sessions.filter(function (s) {
            return scope.some(function (item) { return item.id === s.scopeId; });
          }).length
      }
    };
  }

  function countdown(todayISO, examDate) {
    var diff = daysBetween(todayISO, examDate);
    return diff;
  }

  var api = {
    SESSION_MIN: SESSION_MIN,
    planExam: planExam,
    countdown: countdown,
    addDays: addDays,
    weekdayOf: weekdayOf
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JWExamPlan = api;
})(typeof window !== 'undefined' ? window : globalThis);