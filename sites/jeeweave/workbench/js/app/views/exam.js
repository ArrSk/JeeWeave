/**
 * 备考视图（从 app.js 迁出）。
 *
 * 考试列表、倒排预览、写入、编辑表单与复习段都留在模块内；
 * 复习段仍写入 store.blocks，app.js 通过同名导出读取考试与重绘。
 */
(function () {
  'use strict';

  function create(api) {
    var examSelected = null;
    var examDraft = null;
    var editingExamId = null;

    function examRecords() {
      return Array.isArray(api.store.exams) ? api.store.exams : [];
    }

    function findExam(id) {
      return examRecords().filter(function (exam) { return exam.id === id; })[0] || null;
    }

    function examPlanBlocks(examId) {
      return api.store.blocks.filter(function (b) {
        return isExamSession(b) && b.examId === examId;
      });
    }

    function isExamSession(block) {
      return Boolean(block && block.examId && (block.planSource === 'exam-plan' || block.planSource === 'exam-manual'));
    }

    function replacesExamSession(block, examId) {
      return block.planSource === 'exam-plan' && block.examId === examId && !block.done;
    }

    function examDoneScopes(examId) {
      var ids = [];
      examPlanBlocks(examId).forEach(function (b) {
        if (b.done && b.scopeId && ids.indexOf(b.scopeId) < 0) ids.push(b.scopeId);
      });
      return ids;
    }

    function examColor(exam) {
      return exam && exam.objectId && api.OBJECTS[exam.objectId]
        ? api.OBJECTS[exam.objectId].color
        : api.KIND_META.exam.color;
    }

    // 课表里今天到考试前实际会上的课：倒排要避开这些时段
    function examCourseBusy(examDate) {
      var busy = [];
      var courses = api.coursesForAggregation();
      var span = Math.max(0, api.daysBetweenISO(api.DEMO_ISO, examDate));
      for (var d = 0; d < span; d++) {
        var iso = api.addDaysISO(api.DEMO_ISO, d);
        var day = api.weekdayOfISO(iso);
        var week = 11 + Math.floor(api.daysBetweenISO(api.ANCHOR_ISO, iso) / 7);
        courses.forEach(function (c) {
          if (c.day !== day) return;
          if (!api.courseInWeek(c, week)) return;
          var ps = api.PERIODS[(c.start || 1) - 1];
          var pe = api.PERIODS[Math.min((c.end || c.start || 1) - 1, api.PERIODS.length - 1)];
          if (!ps || !pe) return;
          busy.push({ date: iso, start: ps.start, end: pe.end, kind: 'course' });
        });
      }
      return busy;
    }

    function examBusy(examId) {
      var busy = examCourseBusy((findExam(examId) || {}).date);
      api.store.blocks.forEach(function (b) {
        if (replacesExamSession(b, examId)) return;
        if (b.kind === 'deadline') return;                                  // 截止不是执行时段
        busy.push({ date: api.blockDate(b), start: b.start, end: b.end, kind: b.kind });
      });
      return busy;
    }

    function buildExamPlan(exam) {
      if (!api.examPlan) return { ok: false, error: '排程模块未加载。', sessions: [], missing: [], warnings: [] };
      return api.examPlan.planExam({
        exam: exam,
        todayISO: api.DEMO_ISO,
        nowMin: api.NOW_MIN,
        busy: examBusy(exam.id),
        coveredScopes: examDoneScopes(exam.id),
        reservedReviewMin: examPlanBlocks(exam.id).reduce(function (minutes, block) {
          if (replacesExamSession(block, exam.id)) return minutes;
          var date = api.blockDate(block);
          minutes[date] = (minutes[date] || 0) + Math.max(0, block.end - block.start);
          return minutes;
        }, Object.create(null))
      });
    }

    function renderExamBanner() {
      var host = api.$('#exam-banner');
      if (!host) return;
      var upcoming = examRecords().filter(function (exam) { return exam.date >= api.DEMO_ISO; })
        .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
      var exam = upcoming[0];
      if (!exam) { host.hidden = true; host.innerHTML = ''; return; }

      var left = api.daysBetweenISO(api.DEMO_ISO, exam.date);
      var todaySession = examPlanBlocks(exam.id).filter(function (b) {
        return api.blockDate(b) === api.DEMO_ISO && !b.done;
      }).sort(function (a, b) { return a.start - b.start; })[0];
      var tail = todaySession
        ? '今天 ' + api.fmtTime(todaySession.start) + ' 复习 ' + todaySession.title.replace(/^复习 · /, '')
        : '今天还没有排复习段';

      host.innerHTML = '<button class="exam-strip" type="button" data-exam-open="' + api.esc(exam.id) + '" style="--c:' + examColor(exam) + '">' +
        '<span class="es-day"><b>' + left + '</b><i>天</i></span>' +
        '<span class="es-body"><b>距《' + api.esc(exam.title) + '》考试</b><span>' + api.esc(tail) + '</span></span>' +
        '<span class="es-more">查看倒排</span>' +
      '</button>';
      host.hidden = false;
    }

    function renderExam() {
      renderExamBanner();
      var host = api.$('#exam-list');
      if (!host) return;

      var exams = examRecords().slice().sort(function (a, b) {
        return String(a.date).localeCompare(String(b.date));
      });
      if (examSelected && !findExam(examSelected)) examSelected = null;
      if (!examSelected && exams.length) examSelected = exams[0].id;

      host.innerHTML = exams.length ? exams.map(function (exam) {
        var left = api.daysBetweenISO(api.DEMO_ISO, exam.date);
        var planBlocks = examPlanBlocks(exam.id);
        var done = planBlocks.filter(function (b) { return b.done; }).length;
        var meta = [api.dateLabel(exam.date) + ' ' + api.WEEKDAYS[api.weekdayOfISO(exam.date)]];
        meta.push(left >= 0 ? '距考试 ' + left + ' 天' : '已结束');
        if (planBlocks.length) meta.push('已写 ' + planBlocks.length + ' 段 · 完成 ' + done);

        return '<div class="row is-clickable exam-row' + (exam.id === examSelected ? ' is-selected' : '') + '"' +
          ' data-exam-open="' + api.esc(exam.id) + '" data-belong="' + api.esc(exam.objectId || '') + '"' +
          ' style="--c:' + examColor(exam) + '">' +
          '<i class="row-line"></i>' +
          '<div class="row-body"><p class="row-title">' + api.esc(exam.title) + '</p>' +
            '<p class="row-meta">' + meta.map(function (text) { return '<span>' + api.esc(text) + '</span>'; }).join('<i class="sep-dot"></i>') + '</p>' +
          '</div>' +
          '<div class="row-side"><b>' + (left >= 0 ? left + ' 天' : '—') + '</b></div>' +
        '</div>';
      }).join('') : '<p class="edit-hint">还没有考试。加一场后，倒排会从今天开始找空档。</p>';

      var summary = api.$('#exam-summary');
      if (summary) {
        var nearest = exams.filter(function (exam) { return exam.date >= api.DEMO_ISO; })[0];
        summary.textContent = exams.length
          ? exams.length + ' 场考试' + (nearest ? ' · 最近 ' + api.daysBetweenISO(api.DEMO_ISO, nearest.date) + ' 天后' : '')
          : '还没有考试';
      }

      renderExamDetail(findExam(examSelected));
      api.applyScope();
    }

    function renderExamDetail(exam) {
      var host = api.$('#exam-detail');
      var note = api.$('#exam-detail-note');
      if (!host) return;
      if (!exam) {
        host.innerHTML = '<p class="edit-hint">选一场考试查看倒排。</p>';
        if (note) note.textContent = '';
        return;
      }

      var color = examColor(exam);
      var left = api.daysBetweenISO(api.DEMO_ISO, exam.date);
      var blocks = examPlanBlocks(exam.id).sort(function (a, b) {
        return api.blockDate(a).localeCompare(api.blockDate(b)) || a.start - b.start;
      });
      var done = blocks.filter(function (b) { return b.done; }).length;
      var draft = examDraft && examDraft.examId === exam.id ? examDraft.result : null;
      var object = api.OBJECTS[exam.objectId];

      var html = '<div class="exam-hero" style="--c:' + color + '">' +
        '<p class="exam-big"><b>' + (left >= 0 ? left : 0) + '</b><span>' + (left >= 0 ? '天后考试' : '考试已结束') + '</span></p>' +
        '<p class="exam-when">' + api.esc(exam.date + ' ' + api.WEEKDAYS[api.weekdayOfISO(exam.date)] + (object ? ' · ' + object.name : '')) + '</p>' +
        '<div class="pg-row"><div class="pg-top"><span class="pg-name">复习进度</span>' +
          '<span class="pg-val">' + done + ' / ' + blocks.length + ' 段</span></div>' +
          '<div class="pg-track"><div class="pg-fill" style="--c:' + color + ';--w:' +
            (blocks.length ? Math.round(done / blocks.length * 100) : 0) + '%"></div></div></div>' +
      '</div>';

      if (exam.scope && exam.scope.length) {
        html += '<div class="exam-scopes">' + exam.scope.map(function (item) {
          var mine = blocks.filter(function (b) { return b.scopeId === item.id; });
          var isDone = mine.some(function (b) { return b.done; });
          var label = item.label + (isDone ? ' · 已完成' : (mine.length ? ' · 已排' : ' · 未排'));
          return '<span class="tag' + (isDone ? ' colored' : '') + '" style="--c:' + color + '">' + api.esc(label) + '</span>';
        }).join('') + '</div>';
      }

      if (draft) {
        html += '<p class="exam-draft-note">预览：将写入 ' + draft.sessions.length + ' 段，共 ' + draft.plannedMin +
          ' 分钟。确认后才出现在今天和日历。</p>';
        html += '<div class="exam-planlist">' + draft.sessions.map(function (s) {
          return '<div class="row"><div class="row-body">' +
            '<p class="row-title">' + api.esc(api.dateLabel(s.date) + ' ' + api.WEEKDAYS[api.weekdayOfISO(s.date)] + ' · ' + api.fmtTime(s.start) + '–' + api.fmtTime(s.end)) + '</p>' +
            '<p class="row-meta"><span class="tag">' + api.esc(s.stage) + '</span><span>' + api.esc(s.scopeLabel) + '</span></p>' +
          '</div></div>';
        }).join('') + '</div>';
        (draft.warnings || []).forEach(function (text) {
          html += '<p class="exam-warn">' + api.esc(text) + '</p>';
        });
        html += '<div class="exam-actions">' +
          '<button class="btn btn-primary btn-sm" type="button" data-exam-write>写入 ' + draft.sessions.length + ' 段复习</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-exam-discard>放弃预览</button>' +
        '</div>';
      } else {
        html += '<div class="exam-actions">' +
          '<button class="btn btn-primary btn-sm" type="button" data-exam-plan' + (left <= 0 ? ' disabled' : '') + '>' +
            (blocks.some(function (b) { return b.planSource === 'exam-plan'; }) ? '重排剩余' : '生成计划') + '</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-exam-add-session' + (left <= 0 ? ' disabled' : '') + '>添加复习段</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-exam-edit>编辑考试</button>' +
        '</div>';
      }

      html += '<div class="exam-planlist">' +
        '<p class="edit-hint">' + (blocks.length
          ? '已写入的复习段。点圆圈标记完成，点名称编辑。'
          : '这些是普通安排：写入后会出现在今天、日历、事项和对象里。') + '</p>' +
        (blocks.length ? blocks.map(function (b) {
          var stage = b.planStage || '手动安排';
          return '<div class="row is-clickable' + (b.done ? ' is-done' : '') + '" data-task-open="' + api.esc(b.id) + '"' +
            ' data-belong="' + api.esc(b.objectId || '') + '" style="--c:' + color + '">' +
            '<button type="button" class="exam-session-toggle" data-task-toggle="' + api.esc(b.id) +
            '" aria-label="' + (b.done ? '恢复未完成：' : '标记完成：') + api.esc(b.title) + '">' +
            '<span class="check' + (b.done ? ' is-done' : '') + '" aria-hidden="true"></span></button>' +
            '<div class="row-body"><p class="row-title' + (b.done ? ' is-done' : '') + '">' + api.esc(b.title) + '</p>' +
              '<p class="row-meta"><span>' + api.esc(api.dateLabel(api.blockDate(b)) + ' ' + api.WEEKDAYS[api.weekdayOfISO(api.blockDate(b))]) + '</span>' +
              '<i class="sep-dot"></i><span>' + api.esc(api.blockTimeLabel(b)) + '</span>' +
              '<span class="tag">' + api.esc(stage) + '</span></p></div>' +
          '</div>';
        }).join('') : '<p class="edit-hint">还没写入复习段。</p>') +
      '</div>';

      host.innerHTML = html;
      if (note) note.textContent = left >= 0 ? '倒排 · ' + left + ' 天' : '已结束';
    }

    function previewExamPlan() {
      var exam = findExam(examSelected);
      if (!exam) return;
      var result = buildExamPlan(exam);
      if (!result.ok) { api.showToast(result.error || '暂时排不出计划'); return; }
      if (!result.sessions.length) {
        api.showToast(examDoneScopes(exam.id).length >= (exam.scope || []).length
          ? '复习段都已完成，暂时不需要重排'
          : '考试前没有符合每日上限的复习空档');
        return;
      }
      examDraft = { examId: exam.id, result: result };
      renderExam();
    }

    function writeExamDraft() {
      var exam = findExam(examSelected);
      var draft = examDraft;
      if (!exam || !draft || draft.examId !== exam.id) return;

      var result = draft.result;
      if (JSON.stringify(result) !== JSON.stringify(buildExamPlan(exam))) {
        examDraft = null;
        renderExam();
        api.showToast('安排已有变化，请重新生成预览。');
        return;
      }
      var replaced = examPlanBlocks(exam.id).filter(function (b) { return replacesExamSession(b, exam.id); });
      var previous = api.clone(replaced);
      var replacedIds = replaced.map(function (b) { return b.id; });
      var madeIds = [];
      var snapshots = [];

      var saved = api.commit('blocks', function () {
        api.store.blocks = api.store.blocks.filter(function (b) { return replacedIds.indexOf(b.id) < 0; });
        result.sessions.forEach(function (s) {
          var block = {
            id: 'blk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            date: s.date,
            day: api.weekdayOfISO(s.date),
            start: s.start,
            end: s.end,
            title: '复习 · ' + s.scopeLabel,
            place: exam.title + ' · ' + s.stage,
            kind: 'exam',
            done: false,
            examId: exam.id,
            scopeId: s.scopeId,
            planStage: s.stage,
            planSource: 'exam-plan'
          };
          if (exam.objectId) block.objectId = exam.objectId;
          api.store.blocks.push(block);
          madeIds.push(block.id);
          snapshots.push(JSON.stringify(block));
        });
      });
      if (!saved) { api.showToast(api.lastSaveError || '保存失败，本次未写入'); return; }

      api.pushUndo('已写入备考计划：' + exam.title.slice(0, 10), function () {
        var current = api.store.blocks;
        var conflict = madeIds.some(function (id, i) {
          var block = current.filter(function (b) { return b.id === id; })[0];
          return !block || JSON.stringify(block) !== snapshots[i];
        });
        if (conflict) throw Error('生成的复习段已有改动');
        if (!api.commit('blocks', function () {
          api.store.blocks = current.filter(function (b) { return madeIds.indexOf(b.id) < 0; }).concat(previous);
        })) throw Error('保存失败');
      }, 9000, 'blocks');

      examDraft = null;
      api.emitChange('blocks');
      renderExam();
      api.showToast('已写入 ' + result.sessions.length + ' 段复习，共 ' + result.plannedMin + ' 分钟');
    }

    function openExamForm(exam) {
      api.closeEditor();
      editingExamId = exam ? exam.id : null;
      var cap = exam ? (exam.dailyCapMin || 90) : 90;
      var scopeText = exam && exam.scope
        ? exam.scope.map(function (item) { return item.label + (item.weight > 1 ? ':' + item.weight : ''); }).join('\n')
        : '';

      api.openFormDrawer(exam ? '编辑考试' : '加一场考试',
        '考试日是锚点，复习段从今天倒排',
        '<form class="edit-form" id="exam-form" data-command-record="' + api.esc(exam?.id || '') + '">' +
          '<div class="edit-field"><label for="exam-title">考试名称</label>' +
            '<input id="exam-title" type="text" maxlength="40" required placeholder="例如：材料力学 期末考试" value="' + api.esc(exam ? exam.title : '') + '"></div>' +
          '<div class="edit-field"><label for="exam-date">考试日期</label>' +
            '<input id="exam-date" type="date" required value="' + api.esc(exam ? exam.date : api.addDaysISO(api.DEMO_ISO, 14)) + '"></div>' +
          api.objectPicker('exam-object', '关联对象', exam ? exam.objectId : api.activeObj) +
          '<div class="edit-field"><label for="exam-cap">每天最多复习（分钟）</label>' +
            '<input id="exam-cap" type="number" min="1" max="1440" step="1" required value="' + api.esc(cap) + '">' +
            '<div class="week-modes" role="group" aria-label="复习时长快捷选项">' +
              [45, 90, 135].map(function (min) {
                return '<button class="week-mode" type="button" data-exam-cap="' + min + '">' + min + ' 分钟</button>';
              }).join('') + '</div></div>' +
          '<div class="edit-field"><label for="exam-scope">复习范围（选填）</label>' +
            '<textarea id="exam-scope" rows="5" placeholder="弯曲应力:3&#10;组合变形:2&#10;往年卷">' + api.esc(scopeText) + '</textarea>' +
            '<p class="edit-hint">生成计划需要至少一个范围。每行写一个，重要范围可写「名称:2」。</p></div>' +
          '<p class="edit-hint">只排复习时段，不生成教学内容。改日期后点「重排剩余」，已完成的段保留。</p>' +
          '<p class="edit-error" id="exam-error" hidden></p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="exam-form">保存考试</button>'
      );
    }

    function parseExamScope(text) {
      return String(text || '').split(/\n+/).map(function (line) {
        var raw = line.trim();
        if (!raw) return null;
        var match = /^(.+?)\s*[:：]\s*(\d+)$/.exec(raw);
        var label = (match ? match[1] : raw).trim().slice(0, 24);
        if (!label) return null;
        return { label: label, weight: Math.max(1, Math.min(3, match ? parseInt(match[2], 10) : 1)) };
      }).filter(Boolean);
    }

    function prepareExam(args) {
      var title = args.title.trim();
      var date = args.date;
      var objectId = args.object || '';
      var dailyCapMin = args.cap ?? 90;
      if (!title || title.length > 40) throw Error('请填写 1 至 40 字的考试名称。');
      if (!date || !api.parseISO(date)) throw Error('请选择考试日期。');
      if (date <= api.DEMO_ISO) throw Error('考试日期要晚于演示今天（' + api.DEMO_ISO + '）。');
      if (!Number.isInteger(dailyCapMin) || dailyCapMin < 1 || dailyCapMin > 1440) throw Error('请输入 1 至 1440 分钟的整数。');
      if (objectId && !Object.hasOwn(api.OBJECTS, objectId)) throw Error('关联对象不存在。');
      return { title, date, objectId, dailyCapMin, lines: parseExamScope(args.scope) };
    }

    function saveExam(fields, existing) {
      var { title, date, objectId, dailyCapMin, lines } = fields;
      if (objectId && !Object.hasOwn(api.OBJECTS, objectId)) throw Error('关联对象不存在。');
      var scope = lines.map(function (line, i) {
        var old = existing && existing.scope
          ? existing.scope.filter(function (item) { return item.label === line.label; })[0]
          : null;
        return { id: old ? old.id : 'sc-' + i + '-' + Date.now().toString(36), label: line.label, weight: line.weight };
      });
      var exam = {
        id: existing ? existing.id : 'ex-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        title: title.slice(0, 40),
        date: date,
        dailyCapMin: dailyCapMin,
        scope: scope
      };
      if (objectId) exam.objectId = objectId;

      var saved = api.commit('exams', function () {
        api.store.exams = existing
          ? api.store.exams.map(function (item) { return item.id === existing.id ? exam : item; })
          : (api.store.exams || []).concat(exam);
      });
      if (!saved) throw Error(api.lastSaveError || '保存失败，本次未写入');

      examSelected = exam.id;
      examDraft = null;
      renderExam();
      return exam;
    }

    function saveExamForm() {
      var existing = findExam(editingExamId);
      try {
        var exam = saveExam(prepareExam({ title: api.$('#exam-title').value, date: api.$('#exam-date').value,
          object: api.$('#exam-object').value, cap: api.$('#exam-cap').valueAsNumber, scope: api.$('#exam-scope').value }), existing);
        api.closeEditor();
        api.showToast(existing ? '考试已更新' : '已加入考试：' + exam.title.slice(0, 12));
      } catch (error) {
        var message = api.$('#exam-error');
        message.textContent = error.message;
        message.hidden = false;
      }
    }

    function deleteExam() {
      var exam = findExam(editingExamId);
      if (!exam) return;
      var previous = api.clone(api.store.exams);
      var saved = api.commit('exams', function () {
        api.store.exams = api.store.exams.filter(function (item) { return item.id !== exam.id; });
      });
      if (!saved) { api.showToast(api.lastSaveError || '保存失败，本次未删除'); return; }

      api.pushUndo('已删除考试：' + exam.title.slice(0, 10), function () {
        if (!api.commit('exams', function () { api.store.exams = previous; })) throw Error('保存失败');
      }, 8000, 'exams');

      if (examSelected === exam.id) examSelected = null;
      examDraft = null;
      api.closeEditor();
      renderExam();
      api.emitChange('exams');
      api.showToast('考试已删除，已写入的复习段保留');
    }

    function openExamSessionForm(exam) {
      if (!exam || exam.date <= api.DEMO_ISO) return;
      api.openFormDrawer('添加复习段', exam.title,
        '<form class="edit-form" id="exam-session-form" data-exam-id="' + api.esc(exam.id) + '">' +
          '<div class="edit-field"><label for="exam-session-title">复习内容</label>' +
            '<input id="exam-session-title" maxlength="80" required placeholder="例如：整理错题"></div>' +
          api.editWhenFieldsHtml({ date: api.DEMO_ISO, kind: 'exam', lockKind: true, start: '', end: '', remindBefore: 0 }) +
          '<p class="edit-error" id="exam-session-error" role="alert" hidden></p></form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="exam-session-form">保存复习段</button>');
      api.syncAdvanceReminder('edit');
      api.$('#exam-session-title').focus();
    }

    function saveExamSession(form) {
      var exam = findExam(form.dataset.examId);
      var title = api.$('#exam-session-title').value.trim();
      var when = api.readEditWhen();
      var error = api.$('#exam-session-error');
      var problem = api.editWhenError(when);
      if (!exam) problem = '这场考试已不存在。';
      else if (!title) problem = '请填写复习内容。';
      else if (!problem && (when.date < api.DEMO_ISO || when.date >= exam.date)) problem = '请选择从今天到考试前一天的日期。';
      if (problem) {
        error.textContent = problem;
        error.hidden = false;
        return;
      }
      var record = {
        id: 'blk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        title: title,
        date: when.date,
        day: api.weekdayOfISO(when.date),
        start: when.start,
        end: when.end,
        kind: 'exam',
        done: false,
        examId: exam.id,
        planSource: 'exam-manual'
      };
      if (exam.objectId) record.objectId = exam.objectId;
      if (when.remindBefore) {
        record.remindBefore = when.remindBefore;
        record.alarm = true;
      }
      try {
        api.mutateRecord('blocks', record.id, { create: record }, '添加复习段：' + title.slice(0, 12), 8000);
      } catch (failure) {
        error.textContent = failure.message;
        error.hidden = false;
        return;
      }
      api.closeEditor();
      api.showToast('已添加复习段');
    }

    function openExam(id) {
      examSelected = id;
      examDraft = null;
      if (api.drawer && api.drawer.classList.contains('is-open')) api.closeEditor();
      renderExam();
      api.go('exam');
    }

    document.addEventListener('click', function (e) {
      var open = e.target.closest('[data-exam-open]');
      if (open) {
        openExam(open.dataset.examOpen);
        return;
      }
      if (e.target.closest('[data-exam-new]')) { openExamForm(null); return; }
      if (e.target.closest('[data-exam-edit]')) { openExamForm(findExam(examSelected)); return; }
      if (e.target.closest('[data-exam-add-session]')) { openExamSessionForm(findExam(examSelected)); return; }
      var cap = e.target.closest('[data-exam-cap]');
      if (cap) { api.$('#exam-cap').value = cap.dataset.examCap; return; }
      if (e.target.closest('[data-exam-plan]')) { previewExamPlan(); return; }
      if (e.target.closest('[data-exam-write]')) { writeExamDraft(); return; }
      if (e.target.closest('[data-exam-discard]')) { examDraft = null; renderExam(); return; }
      if (e.target.closest('[data-exam-delete]')) { deleteExam(); return; }
    });

    document.addEventListener('submit', function (e) {
      if (e.target.id === 'exam-session-form') {
        e.preventDefault();
        saveExamSession(e.target);
        return;
      }
      if (e.target.id !== 'exam-form') return;
      e.preventDefault();
      saveExamForm();
    });

    return {
      examRecords: examRecords,
      findExam: findExam,
      openExam: openExam,
      openExamForm: openExamForm,
      prepareExam: prepareExam,
      saveExam: saveExam,
      isExamSession: isExamSession,
      renderExam: renderExam,
      resetDraft: function () { examDraft = null; },
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.exam = create;
})();
