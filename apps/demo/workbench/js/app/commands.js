(function () {
  'use strict';

  // 写入命令：只登记改动最确定、影响面最小的几条。
  // 每条都「查得到 -> 先预览 -> 确认才写 -> 失败整体回滚 -> 进撤销栈」。
  function install(api) {
    function registerNew(group, spec) {
      var params = spec.params.map(param => param.name === 'date' ? { ...param, short: 'j' } : param);
      api.hostCommands.register(group + '.new', Object.assign({}, spec, { params: params.concat({
        name: 'direct', short: 'd', type: 'boolean', label: '直接保存，省略则打开表单'
      }) }));
      api.hostCommands.register(group + '.create', Object.assign({}, spec, { hidden: true }));
    }
    var itemId = { name: 'id', type: 'id', required: true, label: '事项编号' };
    var itemFields = [
      { name: 'title', label: '标题' }, { name: 'kind', type: 'enum', values: ['life', 'course', 'project', 'club', 'deadline', 'exam'], label: '类型' },
      { name: 'date', type: 'date', label: '日期' }, { name: 'start', type: 'time', label: '开始或截止钟点' },
      { name: 'end', type: 'time', label: '结束' }, { name: 'place', label: '地点' }, { name: 'remark', label: '备注' },
      { name: 'objects', label: '所属对象编号（逗号分隔）' }, { name: 'remind', type: 'number', label: '提前提醒分钟数' }
    ];
    var due = { name: 'due', type: 'date', label: '截止日期' };
    var itemTimingFields = [
      { name: 'deadlineTime', type: 'time', label: '截止钟点' },
      { name: 'on', type: 'date', label: '执行日期' }, { name: 'from', type: 'time', label: '执行开始' },
      { name: 'until', type: 'time', label: '执行结束' }, { name: 'timeNote', label: '模糊时段原话' },
      { name: 'appendRemark', label: '追加备注' }
    ];
    var done = { name: 'done', type: 'boolean', label: '标记完成' };
    var reopen = { name: 'reopen', short: 'z', type: 'boolean', label: '恢复未完成' };

    function itemPatch(args, current) {
      var patch = {};
      ['title', 'place', 'remark'].forEach(function (key) {
        if (!(key in args)) return;
        patch[key] = args[key].trim();
        if (patch[key].length > (key === 'remark' ? 400 : 80)) throw Error('--' + key + ' 内容过长。');
      });
      if ('title' in patch && !patch.title) throw Error('请填写事项标题。');
      if ('appendRemark' in args) {
        patch.remark = [patch.remark ?? current?.remark, args.appendRemark.trim()].filter(Boolean).join('；');
        if (patch.remark.length > 400) throw Error('追加后的备注过长。');
      }
      if (current?.examId && args.kind && args.kind !== 'exam') throw Error('复习段不能改变类型。');
      var kind = args.kind || current?.kind || (args.due ? 'deadline' : 'life');
      if (!current || current.itemTiming) {
        var timing = { ...current?.itemTiming };
        var deadline = Boolean(args.due || kind === 'deadline');
        if ('due' in args) timing.deadlineDate = args.due;
        if ('deadlineTime' in args) timing.deadlineTime = args.deadlineTime;
        if ('date' in args) timing[deadline && !('due' in args) ? 'deadlineDate' : 'date'] = args.date;
        if ('start' in args) timing[deadline ? 'deadlineTime' : 'start'] = args.start;
        if ('end' in args) timing.end = args.end;
        if ('on' in args) timing.date = args.on;
        if ('from' in args) timing.start = args.from;
        if ('until' in args) timing.end = args.until;
        if ('timeNote' in args) timing.timeNote = args.timeNote;
        Object.assign(patch, api.itemTimingPatch(timing, 'kind' in args ? args.kind : current?.category));
      } else {
        if ('kind' in args) patch.kind = kind;
        if ('date' in args && !args.date || 'due' in args && !args.due) throw Error('日期不能为空。');
        if (args.due && (kind !== 'deadline' || args.date && args.date !== args.due)) throw Error('--due 用于截止事项，且不能与 --date 冲突。');
        if (args.date || args.due) {
          patch.date = args.due || args.date;
          patch.day = api.weekdayOfISO(patch.date);
          var exam = current.examId && api.findExam(current.examId);
          if (exam && patch.date !== api.blockDate(current) && patch.date >= exam.date) throw Error('复习段日期须早于考试日。');
        }
        if ('start' in args || 'end' in args || 'kind' in args || 'deadlineTime' in args) {
          var legacyDeadline = kind === 'deadline';
          if ('deadlineTime' in args && !legacyDeadline) throw Error('这条旧记录没有截止时间，请先在事项编辑器设置。');
          var defaultStart = current.allDayDeadline ? -1 : current.start;
          var start = 'deadlineTime' in args || 'start' in args ? api.readTime(args.deadlineTime ?? args.start, -1) : defaultStart;
          var end = 'end' in args ? api.readTime(args.end, -1) : current.end;
          if (!legacyDeadline && (start < 0 || end <= start)) throw Error('请填入有效的起止时间，结束须晚于开始。');
          patch.start = legacyDeadline && start < 0 ? 1439 : start;
          patch.end = legacyDeadline ? Math.min(patch.start + 30, 1439) : end;
          patch.allDayDeadline = legacyDeadline && start < 0 ? true : undefined;
        }
      }
      if ('objects' in args) {
        var ids = [...new Set(args.objects.split(/[,，]/).map(function (id) { return id.trim(); }).filter(Boolean))];
        if (ids.length > 2 || ids.some(function (id) { return !api.OBJECTS[id]; })) throw Error('请选择最多两个已有对象。');
        patch.objectIds = ids.length ? ids : undefined;
        patch.objectId = ids[0];
      }
      if ('remind' in args || patch.allDayDeadline) {
        var minutes = args.remind === '' ? 0 : args.remind ?? 0;
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 525600 ||
            minutes && (patch.itemTiming ? !patch.date || !Number.isFinite(patch.start) :
              patch.allDayDeadline ?? (!('start' in patch) && current?.allDayDeadline))) throw Error('提醒须填写 0 到 525600 分钟，且正数提醒需要具体日期和钟点。');
        patch.remindBefore = minutes || undefined;
        patch.alarm = minutes ? true : undefined;
      }
      return patch;
    }

    function prepareItemUpdate(args) {
      var current = api.findBlock(args.id);
      if (!current) throw Error('找不到这条事项，请先搜索确认。');
      var patch = itemPatch(args, current);
      var after, before, when;
      if (args.due) {
        if (current.itemTiming) {
          before = [current.itemTiming.deadlineDate, current.itemTiming.deadlineTime].filter(Boolean).join(' ') || '未设置';
          after = [patch.itemTiming.deadlineDate, patch.itemTiming.deadlineTime].filter(Boolean).join(' ');
        } else {
          var clock = current.allDayDeadline ? '' : ' ' + api.fmtTime(current.start);
          before = api.blockDate(current) + clock;
          var afterClock = 'start' in patch ? (patch.allDayDeadline ? '' : ' ' + api.fmtTime(patch.start)) : clock;
          after = args.due + afterClock;
        }
      }
      if (!current.itemTiming && ('on' in args || 'from' in args || 'until' in args)) {
        var start = api.readTime(args.from, -1), end = api.readTime(args.until, -1);
        if (!args.on || start < 0 || end <= start) throw Error('执行时段请同时填写 --on、--from 和 --until，结束须晚于开始。');
        patch.execution = { date: args.on, start: start, end: end };
        when = args.on + ' ' + api.fmtTime(start) + '–' + api.fmtTime(end);
      }
      if (current.itemTiming && ('on' in args || 'from' in args || 'until' in args)) {
        when = [patch.itemTiming.date, patch.itemTiming.start, patch.itemTiming.end].filter(Boolean).join(' ') || '（清除）';
      }
      if (args.reopen && 'done' in args) throw Error('请在 --done 和 --reopen 中选择一项。');
      if (args.reopen) patch.done = false;
      else if ('done' in args) {
        if (typeof args.done !== 'boolean') throw Error('--done 请填写 true 或 false。');
        patch.done = args.done;
      }
      var preview = { title: api.blockTitle(current) };
      var labels = { title: '标题', place: '地点', remark: '备注', kind: '类型', category: '分类', date: '日期', start: '开始',
        end: '结束', remindBefore: '提醒分钟', done: '完成状态', objectIds: '所属对象', objectId: '所属对象', allDayDeadline: '全天截止' };
      Object.keys(patch).forEach(function (key) {
        if (JSON.stringify(patch[key]) === JSON.stringify(current[key])) return;
        if (key === 'execution') {
          if (when) preview.when = when;
          return;
        }
        if (key === 'itemTiming') {
          preview['截止'] = [patch.itemTiming.deadlineDate, patch.itemTiming.deadlineTime].filter(Boolean).join(' ') || '无';
          preview['安排'] = [patch.itemTiming.date, patch.itemTiming.start, patch.itemTiming.end, patch.itemTiming.timeNote].filter(Boolean).join(' ') || '待安排';
          return;
        }
        if (!labels[key]) return;
        var value = patch[key];
        if (Number.isFinite(value) && (key === 'start' || key === 'end')) value = api.fmtTime(value);
        if (key === 'objectIds' && value) value = value.map(api.objNameOf).join('、');
        if (key === 'objectId') {
          if (patch.objectIds?.length) return;
          if (value) value = api.objNameOf(value);
        }
        preview[labels[key]] = value ?? '（清除）';
      });
      if (Object.keys(preview).length === 1) throw Error('事项没有变化，请指定要修改的字段。');
      if (before !== undefined) { preview.before = before; preview.after = after; }
      return { id: current.id, expected: JSON.stringify(current), patch: patch, before: before, after: after,
        summary: before !== undefined ? '把「' + api.blockTitle(current) + '」的截止从 ' + before + ' 改到 ' + after
          : when ? '给「' + api.blockTitle(current) + '」安排 ' + when : '修改「' + api.blockTitle(current) + '」',
        preview: preview };
    }

    function commitItemUpdate(draft) {
      var next = api.mutateRecord('blocks', draft.id, { expected: draft.expected, patch: draft.patch }, '修改事项');
      return { id: draft.id, before: draft.before, after: draft.after, execution: next.execution, done: next.done };
    }

    registerNew('items', {
      owner: 'tasks', label: '新建事项', params: [Object.assign({ required: true }, itemFields[0])]
        .concat(itemFields.slice(1), due, itemTimingFields, { name: 'sourceText', label: '录入原文' }),
      prepare: function (args) {
        var fields = itemPatch(args, null);
        if (args.sourceText) fields.sourceText = args.sourceText.slice(0, 1000);
        return { fields: fields, summary: '确认后创建事项。', preview: {
          '标题': fields.title, '分类': fields.category || '无',
          '截止': [fields.itemTiming.deadlineDate, fields.itemTiming.deadlineTime].filter(Boolean).join(' ') || '无',
          '安排': [fields.itemTiming.date, fields.itemTiming.start, fields.itemTiming.end, fields.itemTiming.timeNote].filter(Boolean).join(' ') || '待安排',
          '所属对象': (fields.objectIds || []).map(api.objNameOf).join('、') || '无',
          '地点': fields.place || '无', '备注': fields.remark || '无', '提醒分钟': fields.remindBefore || 0
        } };
      },
      commit: function (draft) { return api.addBlock(draft.fields); }
    });
    api.hostCommands.register('items.update', {
      owner: 'tasks', label: '修改事项',
      params: [itemId].concat(itemFields, due, done, reopen, itemTimingFields),
      prepare: prepareItemUpdate, commit: commitItemUpdate
    });

    [
      ['items.reschedule', '修改事项截止', [itemId, Object.assign({ required: true }, due)], args => args],
      ['items.done', '标记事项完成', [itemId, Object.assign({ fallback: true }, done)], args => args],
      ['items.schedule', '给事项安排时段', [itemId].concat(itemFields.slice(2, 5).map(param => Object.assign({ required: true }, param))),
        args => ({ id: args.id, on: args.date, from: args.start, until: args.end })]
    ].forEach(([id, label, params, translate]) => {
      api.hostCommands.register(id, { owner: 'tasks', label, params, hidden: true,
        prepare: args => prepareItemUpdate(translate(args)), commit: commitItemUpdate });
    });

    api.hostCommands.register('items.find', {
      owner: 'tasks',
      label: '查找事项',
      params: [{ name: 'title', required: true, label: '名称关键词' },
        { name: 'homework', type: 'boolean', label: '仅待完成作业' }],
      query: function (args) {
        var term = String(args.title || '').trim().toLowerCase();
        if (!term) throw Error('请给出要查找的名称。');
        return api.store.blocks
          .filter(function (b) {
            var title = String(b.title || '').toLowerCase();
            if (!args.homework) return title.includes(term);
            if (b.kind !== 'deadline' || b.done || b.noticeKind) return false;
            var course = api.OBJECTS[b.objectId];
            if (!b.sourceNoticeId && (!course || course.kind !== '课程' || !/作业|提纲|报告|习题|作文|论文|练习/.test(title))) {
              return false;
            }
            var courseTerm = term.replace(/(?:课的|的)?作业$/, '').trim();
            return title.includes(term) || (courseTerm !== term && courseTerm &&
              Boolean(course && course.name.toLowerCase().includes(courseTerm)));
          })
          .slice(0, 14)
          .map(function (b) {
            var row = { id: b.id, title: b.title, date: api.blockDate(b), done: !!b.done };
            if (args.homework) {
              row.object = api.objNameOf(b.objectId);
              row.deadline = row.date + (b.allDayDeadline ? '' : ' ' + api.fmtTime(b.start));
            }
            return row;
          });
      }
    });

    registerNew('inbox', {
      owner: 'inbox', label: '收进来', params: [
        { name: 'text', label: '原文', required: true }, { name: 'source', label: '来源', type: 'enum', values: ['chat', 'email', 'web', 'voice', 'photo', 'note'] },
        { name: 'object', label: '所属对象编号', type: 'id' }, { name: 'remark', label: '备注' }
      ],
      prepare: function (args) {
        var fields = api.prepareInbox(args);
        return { fields: fields, summary: '确认后收进收件箱。', preview: {
          '原文': fields.text, '来源': api.SOURCE_META[fields.source].label, '所属对象': api.objNameOf(fields.objectId) || '无', '备注': fields.meta
        } };
      },
      commit: function (draft) { return api.saveInbox(draft.fields); }
    });

    api.hostCommands.register('inbox.find', {
      owner: 'inbox',
      label: '查找收件',
      params: [{ name: 'text', label: '原文关键词' }, { name: 'id', type: 'id', label: '收件编号' },
        { name: 'source', type: 'enum', values: ['chat', 'email', 'web', 'voice', 'photo', 'note'], label: '来源' }],
      query: function (args) {
        var term = (args.text || '').trim().toLowerCase();
        return api.store.inbox.filter(function (entry) {
          return (!args.source || entry.source === args.source) && (!args.id || entry.id === args.id) &&
            (!term || entry.text.toLowerCase().includes(term));
        }).slice(0, 14).map(function (entry) {
          var linked = api.homeworkForNotice(entry.id);
          return { id: entry.id, title: entry.text, object: api.objNameOf(entry.objectId),
            status: [entry.meta, linked ? '已关联' + api.noticeItemLabel(linked) : ''].filter(Boolean).join(' · ') };
        });
      }
    });

    api.hostCommands.register('belongings.find', {
      owner: 'belongings',
      label: '查找物品',
      params: [{ name: 'name', required: true, label: '名称关键词' }],
      query: function (args) {
        var term = args.name.trim().toLowerCase();
        if (!term) throw Error('请填写要查找的名称。');
        return api.belongingRecords().filter(function (item) {
          return String(item.name || '').toLowerCase().indexOf(term) !== -1;
        }).slice(0, 14).map(function (item) {
          return { id: item.id, title: item.name, date: item.dueDate,
            status: api.belongingStatus(item), object: api.objNameOf(item.objectId) };
        });
      }
    });

    var belongingFields = [
      { name: 'name', label: '物品名称' }, { name: 'due', type: 'date', label: '归还或到期日期' },
      { name: 'kind', type: 'enum', values: ['borrow', 'warranty', 'expire'], label: '借还、保修或到期' },
      { name: 'object', type: 'id', label: '对象编号' }, { name: 'place', label: '交接地点' }
    ];
    registerNew('belongings', {
      owner: 'belongings', label: '记录物品',
      params: belongingFields.map(field => ({ ...field, required: field.name === 'name' || field.name === 'due' })),
      prepare: function (args) {
        var record = api.prepareBelonging(args.name, args.due, args.kind || 'borrow', args.object, args.place);
        return { record, summary: '确认后记录「' + record.name + '」。', preview: { '名称': record.name, '日期': record.dueDate, '类型': record.itemKind,
          '对象': api.objNameOf(record.objectId) || '无', '地点': record.location || '无' } };
      },
      commit: draft => api.saveBelonging(draft.record)
    });
    api.hostCommands.register('belongings.update', {
      owner: 'belongings', label: '修改物品或处理状态',
      params: [{ name: 'id', type: 'id', required: true, label: '物品编号' }].concat(belongingFields, done, reopen,
        { name: 'status', short: 's', type: 'enum', values: ['active', 'done'], label: '处理状态' }),
      prepare: function (args) {
        var item = api.findBelonging(args.id);
        if (!item) throw Error('找不到物品，请先查询。');
        var fields = api.prepareBelonging(args.name ?? item.name, args.due ?? item.dueDate, args.kind ?? item.itemKind,
          args.object ?? item.objectId, args.place ?? item.location);
        if ((args.done && args.reopen) || (args.status && (args.done || args.reopen))) throw Error('请选择一个处理状态。');
        fields.status = args.done ? 'done' : args.reopen ? 'active' : args.status ?? item.status;
        fields.resolvedOn = fields.status === 'done' ? item.resolvedOn || api.DEMO_ISO : undefined;
        fields.objectId = fields.objectId || undefined;
        var patch = {};
        Object.keys(fields).forEach(key => { if (item[key] !== fields[key]) patch[key] = fields[key]; });
        if (!Object.keys(patch).length) throw Error('请指定要修改的字段。');
        return { id: item.id, expected: JSON.stringify(item), patch, summary: '确认后更新「' + item.name + '」。',
          preview: { '名称': fields.name, '截止日期': fields.dueDate, '类型': fields.itemKind, '对象': api.objNameOf(fields.objectId) || '无',
            '地点': fields.location || '无', '状态': fields.status === 'done' ? '已处理' : '待处理' } };
      },
      commit: draft => api.mutateRecord('belongings', draft.id, { expected: draft.expected, patch: draft.patch }, '修改物品')
    });

    api.hostCommands.register('belongings.borrow', {
      hidden: true,
      owner: 'belongings',
      label: '登记借入物品',
      risk: 'normal',
      params: [
        { name: 'name', required: true, label: '物品名称' },
        { name: 'due', type: 'date', required: true, label: '归还日期' },
        { name: 'object', type: 'id', label: '对象编号' },
        { name: 'place', label: '交接地点' }
      ],
      prepare: function (args) {
        var record = api.prepareBelonging(args.name, args.due, 'borrow', args.object, args.place);
        var preview = { '物品': record.name, '归还日期': record.dueDate };
        if (record.objectId) preview['关联对象'] = api.objNameOf(record.objectId);
        if (record.location) preview['交接地点'] = record.location;
        return { record: record, summary: '确认后登记一条借还记录。', preview: preview };
      },
      commit: function (draft) {
        var record = draft.record;
        return api.saveBelonging(api.prepareBelonging(record.name, record.dueDate, 'borrow', record.objectId, record.location));
      }
    });

    api.hostCommands.register('belongings.return', {
      hidden: true,
      owner: 'belongings',
      label: '标记物品已归还',
      risk: 'normal',
      params: [{ name: 'id', type: 'id', required: true, label: '物品编号' }],
      prepare: function (args) {
        var item = api.findBelonging(args.id);
        if (!item || item.itemKind !== 'borrow') throw Error('找不到这条借还记录，请先查询物品。');
        if (item.status === 'done') throw Error('这件物品已经归还。');
        return {
          id: item.id, expected: JSON.stringify(item),
          summary: '确认后移入归还历史，并移除这条到期提示。',
          preview: { '物品': item.name, before: api.belongingStatus(item), after: '已归还', '归还日期': api.DEMO_ISO }
        };
      },
      commit: function (draft) {
        api.completeBelonging(api.findBelonging(draft.id), draft.expected);
        return { id: draft.id, status: 'done', resolvedOn: api.DEMO_ISO };
      }
    });

    api.hostCommands.register('notes.find', {
      owner: 'notes',
      label: '查找随记',
      params: [{ name: 'text', required: true, label: '标题或正文关键词' },
        { name: 'exactTitle', type: 'boolean', label: '只匹配完整标题' }],
      query: function (args) {
        var term = args.text.trim().toLowerCase();
        if (!term) throw Error('请填写标题或正文关键词。');
        return api.store.standalone.notes.filter(function (note) {
          if (args.exactTitle) return String(note.title || '').trim().toLowerCase() === term;
          return [note.title, note.body].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
          });
        }).slice(0, 14).map(function (note) {
          return { id: note.id, title: note.title, date: note.date, object: api.objNameOf(note.objectId),
            excerpt: String(note.body || '').replace(/\s+/g, ' ').slice(0, 36) };
        });
      }
    });

    var noteCommandFields = [
      { name: 'title', label: '标题' },
      { name: 'body', label: '正文' },
      { name: 'appendBody', label: '追加正文' },
      { name: 'object', type: 'id', label: '关联对象编号' }
    ];

    registerNew('notes', {
      owner: 'notes',
      label: '新建并保存随记',
      risk: 'normal',
      params: [Object.assign({ required: true }, noteCommandFields[0])].concat(noteCommandFields.slice(1)),
      prepare: function (args) {
        if (!args.title.trim()) throw Error('请填写随记标题。');
        var body = [args.body, args.appendBody].filter(Boolean).join('\n');
        var fields = api.prepareNoteFields(null, { title: args.title, body: body, objectId: args.object });
        var preview = { '标题': fields.title };
        if (fields.body) preview['正文'] = fields.body;
        if (fields.objectId) preview['关联对象'] = api.objNameOf(fields.objectId);
        return { fields: fields, preview: preview, summary: '确认后新建一篇随记。' };
      },
      commit: function (draft) { return api.createNote(draft.fields); }
    });

    api.hostCommands.register('notes.update', {
      owner: 'notes',
      label: '修改随记',
      risk: 'normal',
      params: [{ name: 'id', type: 'id', required: true, label: '随记编号' }].concat(noteCommandFields),
      prepare: function (args) {
        var note = api.findNote(args.id);
        if (!note) throw Error('找不到原随记，请先用 /notes.find 查询。');
        var input = {};
        if ('title' in args) {
          if (!args.title.trim()) throw Error('请填写要改成的新标题。');
          input.title = args.title;
        }
        if ('body' in args) input.body = args.body;
        if ('appendBody' in args) input.body = [input.body ?? note.body, args.appendBody].filter(Boolean).join('\n');
        if ('object' in args) input.objectId = args.object;
        var fields = api.prepareNoteFields(note, input);
        if (!Object.keys(fields).length) throw Error('随记没有变化。');
        var preview = { '随记': note.title || note.id };
        var labels = { title: '标题', body: '正文', objectId: '关联对象' };
        Object.keys(fields).forEach(function (field) {
          var before = field === 'objectId' ? api.objNameOf(note[field]) : note[field];
          var after = field === 'objectId' ? api.objNameOf(fields[field]) : fields[field];
          preview['原' + labels[field]] = before || '（空）';
          preview['新' + labels[field]] = after || '（空）';
        });
        return { id: note.id, fields: fields, expected: JSON.stringify(note),
          preview: preview, summary: '确认后修改这篇随记。' };
      },
      commit: function (draft) { return api.updateNote(draft.id, draft.fields, draft.expected); }
    });

    api.hostCommands.register('costs.find', {
      owner: 'costs',
      label: '查找账目',
      params: [{ name: 'text', required: true, label: '名称或分类关键词' }],
      query: function (args) {
        var term = args.text.trim().toLowerCase();
        if (!term) throw Error('请填写账目名称或分类关键词。');
        return api.store.standalone.costs.filter(function (cost) {
          return [cost.title, cost.category || '其他'].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
          });
        }).sort(function (a, b) {
          return (b.date || '').localeCompare(a.date || '');
        }).slice(0, 14).map(function (cost) {
          return { id: cost.id, title: cost.title, date: cost.date,
            status: api.costAmountLabel(cost.amount) + ' · ' + (cost.category || '其他'),
            object: api.objNameOf(cost.objectId) };
        });
      }
    });

    var costCommandFields = [
      { name: 'title', label: '名称' },
      { name: 'amount', label: '金额' },
      { name: 'category', label: '分类' },
      { name: 'date', type: 'date', label: '日期' },
      { name: 'time', type: 'time', label: '时间' },
      { name: 'object', type: 'id', label: '关联对象编号' }, { name: 'remark', label: '备注' }
    ];

    function costCommandInput(args) {
      var input = {};
      costCommandFields.forEach(function (param) {
        if (param.name in args) input[param.name === 'object' ? 'objectId' : param.name] = args[param.name];
      });
      return input;
    }

    function costPreviewValue(key, value) {
      if (key === 'amount') return api.costAmountLabel(value);
      if (key === 'objectId') return api.objNameOf(value) || '（无关联）';
      return value || '（空）';
    }

    registerNew('costs', {
      owner: 'costs',
      label: '记一笔并保存',
      risk: 'normal',
      params: costCommandFields.map(function (param) {
        return Object.assign({ required: param.name === 'title' || param.name === 'amount' }, param);
      }),
      prepare: function (args) {
        var input = Object.assign({ category: '其他', date: api.DEMO_ISO, objectId: '' },
          costCommandInput(args));
        var fields = api.prepareCostFields(null, input);
        return { fields: fields, summary: '确认后记入一笔账目。', preview: {
          '名称': fields.title, '金额': api.costAmountLabel(fields.amount), '分类': fields.category,
          '日期和时间': fields.date + (fields.time ? ' ' + fields.time : ''), '关联对象': costPreviewValue('objectId', fields.objectId), '备注': fields.remark || '无'
        } };
      },
      commit: function (draft) { return api.createCost(draft.fields); }
    });

    api.hostCommands.register('costs.update', {
      owner: 'costs',
      label: '修改账目',
      risk: 'normal',
      params: [{ name: 'id', type: 'id', required: true, label: '账目编号' }].concat(costCommandFields),
      prepare: function (args) {
        var cost = api.findCost(args.id);
        if (!cost) throw Error('找不到原账目，请先用 /costs.find 查询。');
        var input = costCommandInput(args);
        if (!Object.keys(input).length) throw Error('请指定要修改的名称、金额、分类、日期、时间或关联对象。');
        var fields = api.prepareCostFields(cost, input);
        if (!Object.keys(fields).length) throw Error('账目没有变化。');
        var labels = { title: '名称', amount: '金额', category: '分类', date: '日期', time: '时间', objectId: '关联对象' };
        var preview = { '账目': cost.title || cost.id };
        Object.keys(fields).forEach(function (key) {
          preview[labels[key]] = costPreviewValue(key, cost[key]) + ' → ' + costPreviewValue(key, fields[key]);
        });
        return { id: cost.id, fields: fields, expected: JSON.stringify(cost),
          summary: '确认后修改这笔账目。', preview: preview };
      },
      commit: function (draft) {
        var cost = api.findCost(draft.id);
        if (!cost) throw Error('原账目已不存在，本次未写入。');
        return api.updateCost(cost, draft.fields, draft.expected);
      }
    });

    api.hostCommands.register('contacts.find', {
      owner: 'members',
      label: '查找联系人',
      params: [{ name: 'text', required: true, label: '姓名或类别关键词' }],
      query: function (args) {
        var term = args.text.trim().toLowerCase();
        if (!term) throw Error('请填写姓名或类别关键词。');
        return api.store.standalone.members.filter(function (member) {
          return [member.name, member.kind].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
          });
        }).slice(0, 14).map(function (member) {
          return { id: member.id, title: member.name, status: member.kind,
            object: api.itemObjectIds(member).map(objNameOf).filter(Boolean).join('、') };
        });
      }
    });

    var contactCommandParams = [
      { name: 'name', label: '姓名' },
      { name: 'kind', label: '类别' },
      { name: 'contact', label: '单条联系方式' }, { name: 'methods', label: '多条联系方式（JSON）' },
      { name: 'objects', label: '对象编号，用逗号隔开' }
    ];

    function contactCommandInput(args) {
      var input = {};
      ['name', 'kind', 'contact'].forEach(function (key) {
        if (key in args) input[key] = args[key];
      });
      if ('methods' in args) {
        if ('contact' in args) throw Error('请使用 --contact 或 --methods 其中一种。');
        try { input.contacts = JSON.parse(args.methods); } catch (error) { throw Error('--methods 需要 JSON 数组。'); }
        if (!Array.isArray(input.contacts) || input.contacts.some(method => typeof method?.kind !== 'string' || typeof method?.value !== 'string')) throw Error('--methods 需要包含 kind 和 value 的 JSON 数组。');
      }
      if ('objects' in args) {
        input.objectIds = args.objects.trim() ? args.objects.split(/[,，]/).map(function (id) { return id.trim(); }) : [];
      }
      return input;
    }

    function contactObjectsLabel(ids) {
      return ids.map(function (id) { return api.objNameOf(id) || id; }).join('、') || '（无关联）';
    }

    registerNew('contacts', {
      owner: 'members',
      label: '新增并保存联系人',
      risk: 'normal',
      params: [Object.assign({ required: true }, contactCommandParams[0])].concat(contactCommandParams.slice(1)),
      prepare: function (args) {
        var fields = api.prepareMemberFields(null, Object.assign({ kind: '其他', contact: '', objectIds: [] },
          contactCommandInput(args)));
        var preview = { '姓名': fields.name, '类别': fields.kind, '关联对象': contactObjectsLabel(fields.objectIds) };
        if (fields.contact) preview['联系方式'] = fields.contact;
        return { fields: fields, preview: preview, summary: '确认后新增一位联系人。' };
      },
      commit: function (draft) { return api.createMember(draft.fields); }
    });

    api.hostCommands.register('contacts.update', {
      owner: 'members',
      label: '修改联系人',
      risk: 'normal',
      params: [{ name: 'id', type: 'id', required: true, label: '联系人编号' }].concat(contactCommandParams),
      prepare: function (args) {
        var member = api.findMember(args.id);
        if (!member) throw Error('找不到原联系人，请先用 /contacts.find 查询。');
        var input = contactCommandInput(args);
        if (!Object.keys(input).length) throw Error('请指定要修改的姓名、类别、联系方式或关联对象。');
        var fields = api.prepareMemberFields(member, input);
        if (!Object.keys(fields).length) throw Error('联系人没有变化。');
        var preview = { '联系人': member.name };
        var labels = { name: '姓名', kind: '类别', contact: '联系方式' };
        Object.keys(labels).forEach(function (key) {
          if (key in fields) preview[labels[key]] = (member[key] || '（空）') + ' → ' + (fields[key] || '（空）');
        });
        if (fields.objectIds) {
          preview['关联对象'] = contactObjectsLabel(api.itemObjectIds(member)) + ' → ' + contactObjectsLabel(fields.objectIds);
        }
        return { id: member.id, fields: fields, expected: JSON.stringify(member),
          preview: preview, summary: '确认后修改这位联系人。' };
      },
      commit: function (draft) {
        var member = api.findMember(draft.id);
        if (!member) throw Error('原联系人已不存在，本次未写入。');
        return api.updateMember(member, draft.fields, draft.expected);
      }
    });

    const pluginId = { name: 'id', type: 'id', required: true, label: '功能编号' };
    const communityId = { name: 'id', type: 'id', required: true, label: '社区条目编号' };
    const textFilter = { name: 'text', label: '名称或编号关键词' };

    function selectAction(args, flags, legacy, hint) {
      const selected = flags.filter(flag => args[flag]);
      if (args[legacy]) selected.push(args[legacy]);
      if (selected.length !== 1) throw Error(hint);
      return selected[0];
    }

    api.hostCommands.register('plugins.find', {
      owner: 'plugins', label: '查找功能与安装状态', params: [textFilter],
      query: function (args) {
        const term = (args.text || '').trim().toLocaleLowerCase();
        return api.listPlugins().filter(item => [item.id, item.title].some(value => value.toLocaleLowerCase().includes(term)));
      }
    });
    api.hostCommands.register('plugins.update', {
      owner: 'plugins', label: '下载、开启、关闭或移除功能', params: [pluginId,
        { name: 'enable', short: 'e', type: 'boolean', label: '开启' },
        { name: 'disable', short: 'x', type: 'boolean', label: '关闭' },
        { name: 'download', short: 'g', type: 'boolean', label: '下载' },
        { name: 'remove', short: 'r', type: 'boolean', label: '移除' },
        { name: 'state', short: 's', type: 'enum', values: ['download', 'enable', 'disable', 'remove'], label: '目标状态（兼容）' }],
      prepare: function (args) {
        const action = selectAction(args, ['enable', 'disable', 'download', 'remove'], 'state', '请选择一种功能操作：-e 开启、-x 关闭、-g 下载、-r 移除。');
        const current = api.describePlugin(args.id);
        if (current.locked) throw Error('此功能固定开启。');
        const states = {
          download: ['downloaded', false, '已下载，未打开'], enable: ['opened', true, '已开启'],
          disable: [current.stage, false, '已关闭'], remove: ['not-downloaded', false, '未下载']
        };
        const [stage, enabled, label] = states[action];
        if (action === 'download' && current.stage !== 'not-downloaded') throw Error('该功能已下载。');
        if (action === 'enable' && current.stage === 'not-downloaded') throw Error('请先下载该功能。');
        if (action === 'disable' && current.stage !== 'opened') throw Error('该功能尚未打开。');
        if (stage === current.stage && enabled === current.enabled) throw Error('功能已处于目标状态。');
        return { current, stage, enabled, summary: '确认后更改「' + current.title + '」状态。', preview: {
          '功能': current.title, '原状态': current.status, '新状态': label
        } };
      },
      commit: function (draft) {
        const current = api.describePlugin(draft.current.id);
        if (current.stage !== draft.current.stage || current.enabled !== draft.current.enabled) throw Error('功能状态已变化，请重新预览。');
        api.savePluginState(current.id, draft.stage, draft.enabled);
        return api.describePlugin(current.id);
      }
    });
    api.hostCommands.register('community.find', {
      owner: 'community', label: '查找社区插件与模板', params: [textFilter,
        { name: 'kind', type: 'enum', values: ['all', 'plugins', 'templates', 'owned'], label: '分类' }],
      query: args => api.community.list(args.text, args.kind)
    });
    api.hostCommands.register('community.open', {
      owner: 'community', label: '打开社区条目详情', params: [communityId],
      query: function (args) {
        api.community.describe(args.id);
        api.go('community');
        api.community.open(args.id);
        return { opened: true };
      }
    });
    api.hostCommands.register('community.update', {
      owner: 'community', label: '点赞、取消点赞或获取社区条目', params: [communityId,
        { name: 'like', short: 'l', type: 'boolean', label: '点赞' },
        { name: 'unlike', short: 'u', type: 'boolean', label: '取消点赞' },
        { name: 'acquire', short: 'g', type: 'boolean', label: '获取条目' },
        { name: 'action', short: 'a', type: 'enum', values: ['like', 'unlike', 'acquire'], label: '社区操作（兼容）' }],
      prepare: function (args) {
        const action = selectAction(args, ['like', 'unlike', 'acquire'], 'action', '请选择一种社区操作：-l 点赞、-u 取消点赞、-g 获取。');
        const item = api.community.describe(args.id);
        const balance = api.community.balance();
        const acquire = action === 'acquire';
        if (!acquire && !item.owned) throw Error('请先下载或获取这个条目，再点赞。');
        if (acquire && item.owned || !acquire && item.liked === (action === 'like')) throw Error('此条目已处于目标状态。');
        if (acquire && !api.community.canRedeem(item.price)) throw Error('铢余额不足，需要 ' + item.price + ' 铢。');
        const label = acquire ? '获取' : action === 'like' ? '点赞' : '取消点赞';
        const source = acquire && item.price ? api.community.redemptionSource(item.price) : '';
        return { item, balance, action, source, testing: api.community.testing(), summary: '确认后' + label + '「' + item.title + '」。',
          preview: acquire && item.price ? { '条目': item.title, '操作': label, '花费': item.price + ' 铢', '来源': source, '剩余': balance === Infinity ? '无限测试铢' : balance - item.price + ' 铢' }
            : { '条目': item.title, '操作': label } };
      },
      commit: function (draft) {
        const item = api.community.describe(draft.item.id);
        const stale = draft.action === 'acquire' ? item.owned || item.price !== draft.item.price || item.price && (api.community.balance() !== draft.balance || api.community.redemptionSource(item.price) !== draft.source) : !item.owned || item.liked !== draft.item.liked;
        if (stale || draft.testing !== api.community.testing()) throw Error('社区状态或余额已变化，请重新预览。');
        return api.community.update(item.id, draft.action);
      }
    });
    api.hostCommands.register('community.apply', {
      owner: 'community', label: '打开社区方案应用表单', params: [communityId],
      query: function (args) {
        const item = api.community.describe(args.id);
        if (item.kind !== 'templates' || !item.owned) throw Error('请先获取这个社区方案。');
        api.go('community');
        api.community.apply(args.id);
        return { opened: true };
      }
    });

    const findText = { name: 'text', label: '关键词' };
    const findId = { name: 'id', type: 'id', label: '记录编号' };
    const findDate = { name: 'date', type: 'date', label: '日期' };
    const nameField = { name: 'name', required: true, label: '名称' };
    const titleField = { name: 'title', required: true, label: '标题' };
    const objectField = { name: 'object', type: 'id', label: '关联对象编号' };
    const requiredDate = { ...findDate, required: true };

    function addFind(id, owner, label, collect, extra = []) {
      api.hostCommands.register(id + '.find', { owner, label, params: [findText, findId].concat(extra), query(args) {
        const term = (args.text || '').trim().toLowerCase();
        return collect(args).filter(row => (!args.id || row.id === args.id) && (!args.date || row.date === args.date) &&
          [row.id, row.title, row.status, row.object, ...(row.keywords || [])].some(value => String(value ?? '').toLowerCase().includes(term)))
          .slice(0, 20).map(({ keywords, ...row }) => row);
      } });
    }

    function addNew(group, owner, label, params, prepare, save) {
      registerNew(group, { owner, label, params, prepare(args) {
        const fields = prepare(args);
        return { fields, summary: '确认后保存「' + (fields.title || fields.name) + '」。',
          preview: { '名称': fields.title || fields.name } };
      }, commit: draft => save(draft.fields) });
    }

    addFind('templates', 'templates', '查找办事模板', () => api.templates.templateRecords().map(row => ({
      id: row.id, title: row.name, object: api.objNameOf(row.objectId), keywords: row.steps, status: row.steps.length + ' 项步骤'
    })));
    addNew('templates', 'templates', '新建办事模板', [nameField, { name: 'steps', short: 's', required: true, label: '步骤，每行一步' }, objectField],
      args => api.templates.prepareTemplate(args.name, args.steps, args.object), fields => api.templates.saveTemplate(fields));

    addFind('objects', 'objects', '查找对象', () => Object.entries(api.OBJECTS).map(([id, row]) => ({
      id, title: row.name, status: row.kind, keywords: row.stages || []
    })));
    addNew('objects', 'objects', '新建对象', [nameField, { name: 'kind', type: 'enum', values: ['项目', '课程', '社团', '账目', '主题'], label: '类别' },
      { name: 'color', short: 'c', label: '颜色代码' }, { name: 'stages', short: 's', label: '阶段，每行一个' }],
    args => api.objects.prepareObject(args), fields => api.objects.saveObject(fields));

    addFind('courses', 'courses', '查找课程', () => api.store.courses.map(row => ({ id: row.id, title: row.name,
      status: [row.teacher, row.room].filter(Boolean).join(' · '), object: api.objNameOf(row.objectId)
    })).concat((api.store.unplacedCourses || []).map(row => ({ id: row.id, title: row.title, status: '待安排', keywords: [row.teacher, row.room] }))));
    addNew('courses', 'courses', '添加课程', [nameField,
      { name: 'day', short: 'w', type: 'number', required: true, label: '星期，1 为周一' },
      { name: 'start', type: 'number', required: true, label: '起始节' }, { name: 'end', type: 'number', required: true, label: '结束节' },
      { name: 'teacher', short: 't', label: '教师' }, { name: 'room', short: 'r', label: '教室' },
      { name: 'weeks', short: 'q', label: '周次，例如 1-8,10' }, { name: 'color', short: 'c', label: '颜色代码' }],
    args => api.courses.prepareCourse(args), fields => api.courses.saveNewCourse(fields));

    addFind('exam', 'exam', '查找考试', () => api.exams.examRecords().map(row => ({ id: row.id, title: row.title, date: row.date,
      object: api.objNameOf(row.objectId), keywords: (row.scope || []).map(item => item.label)
    })), [findDate]);
    addNew('exam', 'exam', '添加考试', [titleField, requiredDate, objectField,
      { name: 'cap', short: 'c', type: 'number', label: '每日复习上限（分钟）' }, { name: 'scope', short: 's', label: '复习范围，每行一项' }],
    args => api.exams.prepareExam(args), fields => api.exams.saveExam(fields));

    addFind('refman', 'refman', '查找文献', () => (api.store.tools?.references || []).map(row => ({
      id: row.id, title: row.title, status: [row.source, row.year].filter(Boolean).join(' · '), object: api.objNameOf(row.objectId)
    })));
    addNew('refman', 'refman', '添加文献', [titleField, { name: 'source', label: '来源' }, { name: 'year', short: 'y', label: '出版年份' }, objectField],
      args => api.references.prepare(args), fields => api.references.save(fields));

    addFind('files', 'files', '查找附件索引', () => (api.store.standalone.files || []).map(row => ({
      id: row.id, title: row.name, date: row.addedAt, status: api.fileFormatOf(row), object: api.itemObjectIds(row).map(api.objNameOf).filter(Boolean).join('、')
    })), [findDate]);
    addNew('files', 'files', '加入附件索引', [nameField, { name: 'size', short: 's', type: 'number', label: '大小（字节）' },
      { name: 'type', short: 't', label: '文件格式' }, objectField], args => api.files.prepareFileIndex(args), fields => api.files.saveFileIndex(fields));

    function itemResult(row, date, status) {
      return { id: row.id, title: row.title, date, status: status || (row.done ? '已完成' : '待处理'),
        object: api.itemObjectIds(row).map(api.objNameOf).filter(Boolean).join('、'), keywords: [row.place, row.remark] };
    }
    addFind('today', 'today', '查找今天的事项', () => api.todayBlocks().map(row => itemResult(row, api.DEMO_ISO)));
    addFind('calendar', 'calendar', '查找指定日期的日历安排', args => {
      const date = args.date || api.DEMO_ISO;
      return api.calendarItems(date).map(row => ({ id: row.refId || row.courseRefId, title: row.title, date,
        status: row.timeLabel || api.fmtTime(row.start), keywords: [row.sub] }));
    }, [findDate]);
    addFind('review', 'review', '查找复盘记录', args => {
      const review = api.reviewData(args.scope || 'day');
      return ['done', 'pending', 'deferred'].flatMap(key => review[key].map(row => itemResult(row, api.blockDate(row),
        { done: '已完成', pending: '待跟进', deferred: '稍后跟进' }[key])));
    }, [{ name: 'scope', short: 's', type: 'enum', values: ['day', 'week'], label: '今天或本周' }]);
    addFind('expense', 'expense-analysis', '查找消费分析中的账目', () => (api.store.standalone.costs || []).map(row => ({
      id: row.id, title: row.title, date: row.date, status: [row.category, api.costAmountLabel(row.amount)].filter(Boolean).join(' · '), keywords: [row.remark]
    })), [findDate]);
    addFind('focus', 'focus', '查询当前番茄钟', () => {
      const status = api.focusStatus();
      return [{ id: 'current', title: '当前番茄钟', status: (status.running ? '进行中' : '未运行') + ' · 剩余 ' + status.remaining }];
    });
    addFind('membership', 'settings', '查找铢余额明细', () => api.membershipEntries().map((row, index) => ({
      id: 'ledger-' + (index + 1), title: row.label, date: row.date, status: (row.amount > 0 ? '+' : '') + row.amount + ' 铢'
    })), [findDate]);
    addFind('account', 'settings', '查询本机账号', () => {
      const profile = api.localProfile();
      return profile.signedIn ? [{ id: 'current', title: profile.name, status: '本机资料' }] : [];
    });
    addFind('model', 'settings', '查询助手模型配置', () => {
      const config = api.modelConfig();
      return [{ id: 'current', title: config.hostName || '助手模型', status: config.ready ? '已配置' : '未就绪', keywords: [config.provider, config.name] }];
    });
    addFind('data', 'settings', '查询当前数据保存配置', () => {
      const config = api.syncConfig();
      return [{ id: 'current', title: config.name, status: config.connected ? (config.realtime ? '自动更新' : '手动更新') : '未连接备份文件', keywords: [config.provider] }];
    });

    api.hostCommands.register('objects.filter', {
      owner: 'objects',
      label: '按对象筛选',
      params: [{ name: 'id', type: 'id', required: true, label: '对象 id' }],
      query: function (args) {
        if (!api.OBJECTS[args.id]) throw Error('没有这个对象：' + args.id);
        if (api.activeObj !== args.id) api.setObject(args.id);
        return { object: args.id, name: api.OBJECTS[args.id].name };
      }
    });

    api.hostCommands.register('objects.clear', {
      owner: 'objects',
      label: '清除对象筛选',
      params: [],
      query: function () {
        if (!api.activeObj) return { cleared: false };
        var name = api.OBJECTS[api.activeObj] ? api.OBJECTS[api.activeObj].name : api.activeObj;
        api.setObject(api.activeObj);
        return { cleared: true, name: name };
      }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { install };
  else window.JWAppCommands = { install };
})();
