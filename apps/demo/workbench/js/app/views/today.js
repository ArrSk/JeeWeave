/**
 * 今天视图（从 app.js 迁出）。
 *
 * 时间线与摘要只负责渲染；聚合口、对象淡化与待办渲染仍由 app.js / tasks.js 提供。
 */
(function () {
  'use strict';

  function create(api) {
    function segmentOf(start) {
      if (start < 12 * 60) return '上午';
      if (start < 18 * 60) return '下午';
      return '晚上';
    }

    function renderToday() {
      var host = api.$('#timeline-body');
      if (!host) return;

      // 决定 #11：今天页不认识具体数据源，只问聚合口要条目。
      var week = api.weekOfToday();
      var blocks = api.collectToday(api.TODAY_INDEX, week);
      var date = api.todayISO().split('-').map(Number);
      api.$('#today-date').textContent = date[1] + ' 月 ' + date[2] + ' 日 星期' + '一二三四五六日'[api.TODAY_INDEX];
      api.$('#today-week').textContent = week > 0 ? '第 ' + week + ' 周' : '学期未开始';

      // 决定 #1：对象是「滤镜」不是「开关」——
      // 全部渲染，由 applyScope 淡化不相关项，而不是把它们藏起来。
      var visible = blocks;

      if (!visible.length) {
        host.innerHTML =
          '<div class="empty-note" >' +
          (api.activeObj ? '这个对象今天没有安排' : '今天还没有安排') +
          '</div>';
        updateTodaySummary(blocks);
        api.renderTodos();
        api.applyScope();
        return;
      }

      var html = '';
      var currentSeg = null;

      visible.forEach(function (b) {
        var seg = segmentOf(b.start);
        if (seg !== currentSeg) {
          if (currentSeg !== null) html += '</ul>';
          html += '<div class="tl-group">' + seg + '</div>';

          // 下午段插入"现在"线
          if (seg === '下午' && b.start <= api.NOW_MIN) {
            html += '<div class="now-line"><i></i>现在 ' + api.fmtTime(api.NOW_MIN) + '</div>';
          }
          html += '<ul class="tl-list">';
          currentSeg = seg;
        }

        var k = api.KIND_META[b.type || b.kind] || api.KIND_META.life;
        var blockId = b.refId || b.id || '';
        var primaryObj = (b.objectIds && b.objectIds[0]) || null;
        var color = primaryObj && api.OBJECTS[primaryObj] ? api.OBJECTS[primaryObj].color : k.color;
        var isNow = !b.done && b.start <= api.NOW_MIN && b.end >= api.NOW_MIN;
        var belongAttr = (b.objectIds || []).join(' ');
        var isCourse = b.type === 'course';
        var checkClass = 'tl-check' + (b.done ? ' is-done' : '');
        var checkIcon = b.done ? '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-check"/></svg>' : '';
        var check = isCourse
          ? '<span class="' + checkClass + '" role="img" aria-label="' + (b.done ? '课程已结束' : '课程未结束') + '">' + checkIcon + '</span>'
          : '<button class="' + checkClass + '" type="button" data-toggle-block="' + api.esc(blockId) + '"' +
            ' aria-label="' + (b.done ? '标记未完成' : '标记完成') + '" aria-pressed="' + !!b.done + '">' + checkIcon + '</button>';

        html += '<li class="tl-item" style="--c:' + color + '" data-block="' + api.esc(blockId) + '">' +
          '<div class="tl-time">' + api.fmtTime(b.start) + '<span>' + api.fmtTime(b.end) + '</span></div>' +
          '<div class="tl-rail"><i></i></div>' +
          '<article class="tl-card' + (isNow ? ' is-now' : '') + (b.done ? ' is-done' : '') + '"' +
            ' data-open-drawer="task" data-belong="' + api.esc(belongAttr) + '"' +
            ' data-source="' + api.esc(b.source || 'blocks') + '">' +
            '<div class="tl-top">' +
              check +
              '<span class="tl-kind">' + (b.source === 'courses' ? '课表' : k.label) + '</span>' +
              '<h3 class="tl-title">' + api.esc(b.title) + '</h3>' +
              '<div class="tl-flag">' +
                (isNow ? '<b>进行中</b>' : (b.done ? '<b>已完成</b>' : (b.alarm ? '<b class="warn">待提醒</b>' : ''))) +
              '</div>' +
            '</div>' +
            (b.place ? '<p class="tl-meta"><span>' + api.esc(b.place) + '</span></p>' : '') +
          '</article>' +
        '</li>';
      });

      if (currentSeg !== null) html += '</ul>';

      // 已完成折叠
      var doneCount = blocks.filter(function (b) { return b.done; }).length;
      if (doneCount > 0) {
        html += '<button class="done-fold" type="button" data-toggle-done>' +
          '<svg class="icon icon-xs rotate-90" aria-hidden="true" ><use href="#i-chev-down"/></svg>' +
          '已完成 ' + doneCount + ' 件</button>';
      }

      host.innerHTML = html;
      updateTodaySummary(blocks);
      api.renderTodos();
      api.applyScope();
    }

    function updateTodaySummary(all) {
      var note = api.$('#tl-note');
      if (note) {
        note.textContent = api.activeObj && api.OBJECTS[api.activeObj]
          ? '聚焦 ' + api.OBJECTS[api.activeObj].name
          : '按时间排列';
      }
      var sum = api.$('#today-summary') || api.$('[data-today-summary]');
      if (sum) {
        var done = all.filter(function (b) { return b.done; }).length;
        sum.textContent = all.length + ' 件安排 · ' + done + ' 件已完成';
      }
    }

    return {
      renderToday: renderToday,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.today = create;
})();
