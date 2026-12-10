/**
 * 筛选、今天待办与轻复盘视图（从 app.js 迁出）。
 *
 * 事项筛选状态由本模块持有；复盘范围仍由 app.js 提供。
 * 数据写入和导航仍在 app.js，模块只负责渲染。
 */
(function () {
  'use strict';

  function reviewData(api, mode) {
    var from = mode === 'week' ? api.ANCHOR_ISO : api.DEMO_ISO;
    var to = mode === 'week' ? api.addDaysISO(api.ANCHOR_ISO, 6) : api.DEMO_ISO;
    var records = api.store.blocks.slice().sort(function (a, b) {
      return api.blockDate(a).localeCompare(api.blockDate(b)) || a.start - b.start;
    });
    return {
      from: from, to: to,
      done: records.filter(function (item) {
        var date = item.reviewCompletedOn || api.blockDate(item);
        return item.done && date >= from && date <= to;
      }),
      pending: records.filter(function (item) {
        return !item.done && (item.reviewFollowOn || api.blockDate(item)) <= to;
      }),
      deferred: records.filter(function (item) {
        return !item.done && api.blockDate(item) <= to && item.reviewFollowOn && item.reviewFollowOn > to;
      })
    };
  }

  function reviewNoteDraft(api, mode) {
    var data = reviewData(api, mode);
    var pending = data.pending.concat(data.deferred);
    var body = '统计范围 ' + data.from + (data.from === data.to ? '' : ' 至 ' + data.to) +
      '\n已完成 ' + data.done.length + ' 件 · 待跟进 ' + data.pending.length +
      ' 件 · 已安排后续跟进 ' + data.deferred.length + ' 件';
    if (pending.length) body += '\n\n后续事项\n' + pending.map(function (item) {
      return '・' + item.title + (item.reviewFollowOn ? '（跟进 ' + item.reviewFollowOn + '）' : '');
    }).join('\n');
    return {
      title: (mode === 'week' ? '本周复盘 · ' : '今日复盘 · ') + api.dateLabel(data.to),
      body: body.length > 2000 ? body.slice(0, 1975) + '\n…其余事项可在轻复盘查看。' : body,
      objectId: ''
    };
  }

  function create(api) {
    const readReview = mode => reviewData(api, mode);
    const draftReviewNote = () => reviewNoteDraft(api, api.reviewMode);
    var taskFilter = 'all';

    function taskDueInfo(b) {
      var iso = api.blockDate(b);
      var deadline = b.itemTiming ? b.itemTiming.deadlineDate : b.kind === 'deadline' ? iso : '';
      var timing = b.itemTiming;
      var offset = iso ? api.daysBetweenISO(api.DEMO_ISO, iso) : null;
      var d = api.parseISO(iso);
      var weekEnd = api.addDaysISO(api.ANCHOR_ISO, 6);

      return {
        dueDate: iso,
        dueDay: d ? d.getDate() : api.DEMO_DAY,
        isToday: offset === 0,
        isPast: Boolean(deadline && deadline < api.DEMO_ISO && !b.done),
        isThisWeek: offset !== null && offset >= 0 && iso <= weekEnd,
        pending: Boolean(timing && !timing.date && !timing.deadlineDate),
        dayOffset: offset
      };
    }

    function taskMatchesFilter(b, filter) {
      var info = taskDueInfo(b);
      if (filter === 'done') return !!b.done;
      if (b.done && filter !== 'all') return false;

      if (filter === 'all') return true;
      if (filter === 'today') return info.isToday;
      if (filter === 'week') return info.isThisWeek;
      if (filter === 'pending') return info.pending;
      if (filter === 'overdue') return info.isPast;
      return true;
    }

    function taskRecords() {
      return api.store.blocks.filter(function (block) { return block.kind !== 'course'; });
    }

    function renderTasks() {
      var host = document.getElementById('tasks-list');
      if (!host) return;

      var all = taskRecords().sort(function (a, b) {
        return api.blockDate(a).localeCompare(api.blockDate(b)) || (a.start - b.start);
      });

      // 更新计数
      var counts = {
        all: all.length,
        pending: all.filter(function (b) { return taskMatchesFilter(b, 'pending'); }).length,
        today: all.filter(function (b) { return taskMatchesFilter(b, 'today'); }).length,
        week: all.filter(function (b) { return taskMatchesFilter(b, 'week'); }).length,
        overdue: all.filter(function (b) { return taskMatchesFilter(b, 'overdue'); }).length,
        done: all.filter(function (b) { return taskMatchesFilter(b, 'done'); }).length
      };
      Object.keys(counts).forEach(function (k) {
        var el = document.querySelector('[data-count="' + k + '"]');
        if (el) el.textContent = counts[k];
      });

      // 筛选后的列表
      var list = all.filter(function (b) { return taskMatchesFilter(b, taskFilter); });

      if (!list.length) {
        host.innerHTML = '<div class="empty-note empty-note-lg" >' +
          (taskFilter === 'all' ? '还没有事项。点右上角「新建事项」。' : '这个筛选下没有事项') +
        '</div>';
      } else {
        host.innerHTML = list.map(taskRow).join('');
      }

      function taskRow(b) {
        var info = taskDueInfo(b);
        var color = b.objectId && api.OBJECTS[b.objectId] ? api.OBJECTS[b.objectId].color : '#8a93a6';
        var kindMeta = api.KIND_META?.[b.itemTiming ? b.category : b.kind];
        var timing = b.itemTiming;

        // 到期显示
        var dueTxt = '', dueCls = '';
        if (timing) {
          var cutoff = [timing.deadlineDate && api.dateLabel(timing.deadlineDate), timing.deadlineTime].filter(Boolean).join(' ');
          var planned = [timing.date && api.dateLabel(timing.date),
            [timing.start, timing.end].filter(Boolean).join('–') || timing.timeNote].filter(Boolean).join(' ');
          dueTxt = [cutoff && cutoff + ' 截止', planned && planned + ' 安排'].filter(Boolean).join(' · ') || '待安排';
          if (info.isPast) dueCls = 'over';
        } else if (info.isPast) { dueTxt = '逾期 ' + Math.abs(info.dayOffset) + ' 天'; dueCls = 'over'; }
        else if (info.isToday) { dueTxt = '今天'; dueCls = 'soon'; }
        else if (info.dayOffset === 1) { dueTxt = '明天'; dueCls = 'soon'; }
        else { dueTxt = api.dateLabel(info.dueDate); }

        // 对象标签
        var objIds = b.objectIds || (b.objectId ? [b.objectId] : []);
        var objTags = objIds.map(function (id) {
          if (!api.OBJECTS[id]) return '';
          return '<span class="tag colored" style="--c:' + api.OBJECTS[id].color + '">' + api.esc(api.OBJECTS[id].name) + '</span>';
        }).join('');

        return '<div class="row is-clickable' + (b.done ? ' is-done' : '') + '"' +
          ' data-task-open="' + api.esc(b.id) + '" data-belong="' + api.esc(objIds.join(' ')) + '" style="--c:' + color + '">' +
          '<span class="check' + (b.done ? ' is-done' : '') + '" data-task-toggle="' + api.esc(b.id) + '"></span>' +
          '<div class="row-body">' +
            '<p class="row-title' + (b.done ? ' is-done' : '') + '">' + api.esc(b.title) + '</p>' +
            (b.place ? '<p class="row-desc">' + api.esc(b.place) + '</p>' : '') +
            '<p class="row-meta">' +
              (kindMeta ? '<span class="tag">' + kindMeta.label + '</span>' : '') +
              objTags +
              (info.isPast ? '<span class="tag text-danger" >逾期</span>' : '') +
            '</p>' +
          '</div>' +
          '<div class="row-side"><b class="' + dueCls + '">' + api.esc(dueTxt) + '</b></div>' +
        '</div>';
      }

      // 摘要
      var sub = document.querySelector('[data-view="tasks"] .pagehead-sub');
      if (sub) {
        var overdue = counts.overdue;
        var dueSoon = all.filter(function (b) { return !b.done && taskDueInfo(b).isToday; }).length;
        sub.innerHTML = '<span>' + counts.all + ' 件事</span>' +
          '<i class="sep-dot"></i><span>' + dueSoon + ' 件今天</span>' +
          (overdue ? '<i class="sep-dot"></i><span class="pill danger">' + overdue + ' 件已逾期</span>' : '');
      }

      renderUpcoming();
      api.applyScope();
    }

    /* 侧栏与轻复盘：同样从 store.blocks 生成，点开各自的真实记录 */
    function dueTag(b) {
      var info = taskDueInfo(b);
      if (b.done) return '已完成';
      if (info.pending) return '待安排';
      if (info.isPast) return '逾期 ' + Math.abs(info.dayOffset) + ' 天';
      if (info.isToday) return '今天';
      if (info.dayOffset === 1) return '明天';
      return api.dateLabel(info.dueDate);
    }

    function renderTodayTodos() {
      var host = api.$('#today-todos');
      if (!host) return;
      var list = api.todayBlocks().filter(function (b) {
        return b.kind === 'deadline' && (!b.execution || b.execution.date !== api.DEMO_ISO);
      }).sort(function (a, b) {
        return (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.start - b.start;
      });
      var practiceHomework = api.practiceHomework;
      if (practiceHomework && !list.some(function (b) { return b.id === practiceHomework.id; })) {
        list.push(practiceHomework);
      }
      var belongings = api.dueBelongings();
      if (!list.length && !belongings.length) {
        host.innerHTML = '<div class="empty-note empty-note-xs" >今天还没有待办。</div>';
        return;
      }
      host.innerHTML = list.map(function (b) {
        var ids = api.itemObjectIds(b);
        var cutoff = b.done ? '已完成' : (b.allDayDeadline ? '当天截止' : api.fmtTime(b.start) + ' 前');
        if (b === practiceHomework && !b.done && b.date !== api.DEMO_ISO) cutoff = api.dateLabel(b.date) + ' 截止';
        var tags = ids.filter(function (id) { return !!api.OBJECTS[id]; }).map(function (id) {
          var object = api.OBJECTS[id];
          return '<span class="tag colored" style="--c:' + api.esc(object.color) + '">' + api.esc(object.name) + '</span>';
        }).join('');
        return '<div class="row is-clickable' + (b.done ? ' is-done' : '') + '"' +
          ' data-task-open="' + api.esc(b.id) + '" data-belong="' + api.esc(ids.join(' ')) + '" style="--c:' + api.itemColor(b) + '">' +
          '<button type="button" class="check' + (b.done ? ' is-done' : '') + '" data-task-toggle="' + api.esc(b.id) + '"' +
            ' aria-label="' + (b.done ? '标记未完成' : '标记完成') + '" aria-pressed="' + !!b.done + '">' +
            (b.done ? '<svg class="icon icon-xs" aria-hidden="true"><use href="#i-check"/></svg>' : '') + '</button>' +
          '<div class="row-body"><p class="row-title' + (b.done ? ' is-done' : '') + '">' + api.esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + cutoff + '</span>' + tags + '</p></div>' +
        '</div>';
      }).join('') + belongings.map(api.belongingRow).join('');
    }

    function renderUpcoming() {
      var host = api.$('#tasks-due-list');
      if (!host) return;
      var list = taskRecords().filter(function (b) { return !b.done && !taskDueInfo(b).pending; })
        .sort(function (a, b) { return api.blockDate(a).localeCompare(api.blockDate(b)) || a.start - b.start; })
        .slice(0, 4);
      host.innerHTML = list.length ? list.map(function (b) {
        var ids = api.itemObjectIds(b);
        return '<div class="row is-clickable" data-task-open="' + api.esc(b.id) + '"' +
          ' data-belong="' + api.esc(ids.join(' ')) + '" style="--c:' + api.itemColor(b) + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body"><p class="row-title">' + api.esc(b.title) + '</p>' +
            '<p class="row-meta"><span>' + api.esc(dueTag(b)) + '</span>' +
            (ids.length ? '<i class="sep-dot"></i><span>' + api.esc(ids.map(api.objNameOf).join(' · ')) + '</span>' : '') +
            '</p></div>' +
        '</div>';
      }).join('') : '<p class="edit-hint">没有待办。</p>';
    }

    function reviewRow(item) {
      var ids = api.itemObjectIds(item);
      var date = api.blockDate(item);
      var available = api.featureOn('tasks');
      var dateHint = date ? (item.kind === 'deadline' ? '截止 ' : '安排 ') + api.dateLabel(date) : '待安排';
      if (item.reviewFollowOn) dateHint += ' · 跟进 ' + api.dateLabel(item.reviewFollowOn);
      var status = item.done ? ['done', '已完成'] : taskDueInfo(item).isPast ? ['late', '已过期'] : null;
      return '<div class="row review-row' + (item.done ? ' is-done' : '') + '" data-belong="' + api.esc(ids.join(' ')) +
        '" style="--c:' + api.esc(api.itemColor(item)) + '"><i class="review-object-mark" aria-hidden="true"></i>' +
        '<div class="row-body"><button type="button" class="row-title review-item-title' + (item.done ? ' is-done' : '') +
        '" data-task-open="' + api.esc(item.id) + '"' + (available ? '' : ' disabled') + '>' + api.esc(item.title) + '</button>' +
        '<p class="row-meta"><span>' + api.esc(dateHint) + '</span>' +
        ids.filter(function (id) { return !!api.OBJECTS[id]; }).map(function (id) {
          return '<span class="tag colored" style="--c:' + api.esc(api.OBJECTS[id].color) + '">' + api.esc(api.objNameOf(id)) + '</span>';
        }).join('') + (status ? '<span class="review-status ' + status[0] + '">' + status[1] + '</span>' : '') + '</p></div>' +
        (available ? '<div class="review-row-actions">' +
          (item.done ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-review-follow="' + api.esc(item.id) + '">跟进日期</button>') +
          '<button class="btn btn-quiet btn-sm" type="button" data-review-toggle="' + api.esc(item.id) + '">' +
          (item.done ? '恢复' : '完成') + '</button></div>' : '') + '</div>';
    }

    function renderReview() {
      ['day', 'week'].forEach(function (mode) {
        var daily = mode === 'day';
        var data = readReview(mode);
        var list = api.$(daily ? '#review-followup' : '#review-remaining');
        list.innerHTML = data.pending.length ? data.pending.map(reviewRow).join('') :
          '<p class="edit-hint">当前没有需要跟进的事项。</p>';
        if (daily) api.$('#review-followup-count').textContent = data.pending.length;
        var summary = api.$(daily ? '#review-day-summary' : '#review-week-summary');
        summary.innerHTML = '<p class="review-range">' + api.esc(data.from + (daily ? '' : ' 至 ' + data.to)) + '</p>' +
          '<dl class="review-counts"><div style="--c:var(--ok)"><dt>已完成</dt><dd>' + data.done.length + '</dd></div>' +
          '<div style="--c:var(--warn)"><dt>待跟进</dt><dd>' + data.pending.length + '</dd></div>' +
          '<div style="--c:var(--accent)"><dt>稍后跟进</dt><dd>' + data.deferred.length + '</dd></div></dl>' +
          (data.done.length ? '<h3>已完成事项</h3>' + data.done.map(reviewRow).join('') : '') +
          (data.deferred.length ? '<h3>已安排后续跟进</h3>' + data.deferred.map(reviewRow).join('') : '');
      });
      api.applyScope();
      if (api.$('[data-view="review"][data-active]')) api.renderScope();
    }

    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-task-filter]');
      if (!chip) return;
      e.preventDefault();
      taskFilter = chip.dataset.taskFilter;
      document.querySelectorAll('[role="tab"][data-task-filter]').forEach(function (c) {
        c.setAttribute('aria-selected', String(c.dataset.taskFilter === taskFilter));
      });
      renderTasks();
    });

    return {
      renderTasks: renderTasks,
      taskRecords: taskRecords,
      renderTodayTodos: renderTodayTodos,
      renderReview: renderReview,
      reviewData: readReview,
      reviewNoteDraft: draftReviewNote,
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { reviewData, reviewNoteDraft };
    return;
  }
  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.tasks = create;
})();
