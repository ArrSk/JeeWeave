(function () {
  'use strict';

  // 写入命令：只登记改动最确定、影响面最小的几条。
  // 每条都「查得到 -> 先预览 -> 确认才写 -> 失败整体回滚 -> 进撤销栈」。
  function install(api) {
    api.hostCommands.register('items.reschedule', {
      owner: 'tasks',
      label: '修改事项截止',
      risk: 'normal',
      params: [
        { name: 'id', type: 'id', required: true, label: '事项编号' },
        { name: 'due', type: 'date', required: true, label: '新截止日期' }
      ],
      prepare: function (args) {
        var block = api.findBlock(args.id);
        if (!block) throw Error('找不到这条事项，请先搜索确认。');
        if (block.kind !== 'deadline') throw Error('这条记录是日程，没有独立截止。请先打开原记录调整时段。');
        var currentDate = api.blockDate(block);
        var clock = block.allDayDeadline ? '' : ' ' + api.fmtTime(block.start);
        var before = currentDate + clock;
        var after = args.due + clock;
        if (currentDate === args.due) throw Error('新截止与原截止相同。');
        return {
          args: args,
          expected: JSON.stringify(block),
          before: before,
          after: after,
          summary: '把「' + api.blockTitle(block) + '」的截止从 ' + before + ' 改到 ' + after,
          preview: { before: before, after: after, title: api.blockTitle(block) }
        };
      },
      commit: function (draft) {
        var block = api.findBlock(draft.args.id);
        if (!block) throw Error('原记录已不存在，本次未写入。');
        api.mutateRecord('blocks', block.id, {
          patch: { date: draft.args.due, day: api.weekdayOfISO(draft.args.due) }, expected: draft.expected
        }, '改截止：' + api.blockTitle(block).slice(0, 12));
        return { id: block.id, before: draft.before, after: draft.after };
      }
    });

    api.hostCommands.register('items.done', {
      owner: 'tasks',
      label: '标记事项完成',
      risk: 'normal',
      params: [
        { name: 'id', type: 'id', required: true, label: '事项编号' },
        { name: 'done', type: 'boolean', label: '完成还是恢复', fallback: true }
      ],
      prepare: function (args) {
        var block = api.findBlock(args.id);
        if (!block) throw Error('找不到这条事项，请先搜索确认。');
        if (!!block.done === !!args.done) throw Error(args.done ? '这条事项已经是完成状态。' : '这条事项本来就没完成。');
        return {
          args: args,
          expected: JSON.stringify(block),
          summary: (args.done ? '标记完成：' : '恢复未完成：') + api.blockTitle(block),
          preview: { title: api.blockTitle(block), done: !!args.done }
        };
      },
      commit: function (draft) {
        var block = api.findBlock(draft.args.id);
        if (!block) throw Error('原记录已不存在，本次未写入。');
        var next = api.mutateRecord('blocks', block.id, { patch: { done: !!draft.args.done }, expected: draft.expected },
          (draft.args.done ? '已完成：' : '已恢复：') + api.blockTitle(block).slice(0, 12));
        return { id: block.id, done: next.done };
      }
    });

    api.hostCommands.register('items.schedule', {
      owner: 'tasks',
      label: '给事项安排时段',
      risk: 'normal',
      params: [
        { name: 'id', type: 'id', required: true, label: '事项编号' },
        { name: 'date', type: 'date', required: true, label: '执行日期' },
        { name: 'start', type: 'time', required: true, label: '开始时间' },
        { name: 'end', type: 'time', required: true, label: '结束时间' }
      ],
      prepare: function (args) {
        var block = api.findBlock(args.id);
        if (!block) throw Error('找不到这条事项，请先搜索确认。');
        // 归一成分钟后比较，避免 '9:00' 与 '10:00' 的字符串比较给出错误结论。
        var startAt = api.readTime(args.start, -1), endAt = api.readTime(args.end, -1);
        if (startAt < 0 || endAt < 0) throw Error('时间格式无效，请写成 HH:MM。');
        if (endAt <= startAt) throw Error('结束时间要晚于开始时间。');
        var when = args.date + ' ' + api.fmtTime(startAt) + '–' + api.fmtTime(endAt);
        return {
          args: args,
          expected: JSON.stringify(block),
          startAt: startAt,
          endAt: endAt,
          summary: '给「' + api.blockTitle(block) + '」安排 ' + when,
          preview: { title: api.blockTitle(block), when: when }
        };
      },
      commit: function (draft) {
        var block = api.findBlock(draft.args.id);
        if (!block) throw Error('原记录已不存在，本次未写入。');
        var next = api.mutateRecord('blocks', block.id, { expected: draft.expected,
          patch: { execution: { date: draft.args.date, start: draft.startAt, end: draft.endAt } }
        }, '安排时段：' + api.blockTitle(block).slice(0, 12), 8000);
        return { id: block.id, execution: next.execution };
      }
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

    api.hostCommands.register('inbox.find', {
      owner: 'inbox',
      label: '查找群通知',
      params: [{ name: 'text', label: '原文关键词' }, { name: 'id', type: 'id', label: '通知编号' }],
      query: function (args) {
        var term = (args.text || '').trim().toLowerCase();
        return api.store.inbox.filter(function (entry) {
          return entry.source === 'chat' && (!args.id || entry.id === args.id) &&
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

    api.hostCommands.register('belongings.borrow', {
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
      params: [{ name: 'text', required: true, label: '标题或正文关键词' }],
      query: function (args) {
        var term = args.text.trim().toLowerCase();
        if (!term) throw Error('请填写标题或正文关键词。');
        return api.store.standalone.notes.filter(function (note) {
          return [note.title, note.body].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
          });
        }).slice(0, 14).map(function (note) {
          return { id: note.id, title: note.title, date: note.date, object: api.objNameOf(note.objectId) };
        });
      }
    });

    var noteCommandFields = [
      { name: 'title', label: '标题' },
      { name: 'body', label: '正文' },
      { name: 'object', type: 'id', label: '关联对象编号' }
    ];

    api.hostCommands.register('notes.create', {
      owner: 'notes',
      label: '新建并保存随记',
      risk: 'normal',
      params: [Object.assign({ required: true }, noteCommandFields[0])].concat(noteCommandFields.slice(1)),
      prepare: function (args) {
        if (!args.title.trim()) throw Error('请填写随记标题。');
        var fields = api.prepareNoteFields(null, { title: args.title, body: args.body, objectId: args.object });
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
      { name: 'object', type: 'id', label: '关联对象编号' }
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

    api.hostCommands.register('costs.create', {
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
          '日期和时间': fields.date + (fields.time ? ' ' + fields.time : ''), '关联对象': costPreviewValue('objectId', fields.objectId)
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
      { name: 'contact', label: '联系方式' },
      { name: 'objects', label: '对象编号，用逗号隔开' }
    ];

    function contactCommandInput(args) {
      var input = {};
      ['name', 'kind', 'contact'].forEach(function (key) {
        if (key in args) input[key] = args[key];
      });
      if ('objects' in args) {
        input.objectIds = args.objects.trim() ? args.objects.split(/[,，]/).map(function (id) { return id.trim(); }) : [];
      }
      return input;
    }

    function contactObjectsLabel(ids) {
      return ids.map(function (id) { return api.objNameOf(id) || id; }).join('、') || '（无关联）';
    }

    api.hostCommands.register('contacts.create', {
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

  window.JWAppCommands = { install: install };
})();
