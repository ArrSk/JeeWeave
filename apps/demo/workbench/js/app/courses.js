/**
 * 工作台纯课程周计算。
 *
 * 不读 store、不碰 DOM；store 相关的 courseTermWeeks 仍留在 app.js。
 */
(function () {
  'use strict';

  function courseWeeks(course) {
    if (Array.isArray(course.weeks)) return course.weeks;
    var first = Math.max(1, Number(course.weekFrom) || 1);
    var last = Math.min(30, Number(course.weekTo) || 16);
    return Array.from({ length: Math.max(0, last - first + 1) }, function (_, i) {
      return first + i;
    });
  }

  function courseInWeek(course, week) {
    return courseWeeks(course).includes(week);
  }

  function groupCourseLanes(courses) {
    var ordered = courses.map(function (c) {
      return { c: c, start: Math.max(1, c.start || 1), end: Math.max(c.start || 1, c.end || 1) };
    }).sort(function (a, b) { return a.start - b.start || a.end - b.end; });

    var groups = [];
    ordered.forEach(function (item) {
      var g = groups[groups.length - 1];
      if (!g || item.start > g.end) {
        g = { start: item.start, end: item.end, lanes: [], items: [] };
        groups.push(g);
      }
      var lane = -1;
      for (var i = 0; i < g.lanes.length; i++) {
        if (g.lanes[i] < item.start) { lane = i; break; }
      }
      if (lane < 0) lane = g.lanes.length;
      g.lanes[lane] = item.end;
      g.end = Math.max(g.end, item.end);
      item.lane = lane;
      g.items.push(item);
    });

    return groups.map(function (g) {
      g.laneCount = g.lanes.length;
      return g;
    });
  }

  window.JWAppCourses = {
    courseWeeks: courseWeeks,
    courseInWeek: courseInWeek,
    groupCourseLanes: groupCourseLanes,
  };
})();