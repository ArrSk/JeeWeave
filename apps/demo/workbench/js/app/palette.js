(function () {
  'use strict';

  // 命令面板：命令目录、搜索/命令/帮助三种模式、写入预览与确认。
  function install(api) {
    var $ = api.$;
    var scrim = $('#scrim');
    var palette = $('#palette');
    var palInput = $('#palette-input');
    var palList = $('#palette-list');
    var newEditors = {
      'items.new': function () { api.go('tasks'); api.openNewItem(api.activeObj || null); },
      'inbox.new': function () { api.go('inbox'); api.openNewInbox(); },
      'notes.new': function () { api.go('notes'); api.openNoteEditor(null); },
      'costs.new': function () { api.go('costs'); api.openCostEditor(); },
      'contacts.new': function () { api.go('members'); api.openMemberEditor(null); },
      'belongings.new': function () { api.go('belongings'); api.openBelongingForm(); },
      'templates.new': function () { api.go('templates'); api.openTemplateEditor(null); },
      'objects.new': function () { api.go('objects'); api.openNewObject(); },
      'courses.new': function () { api.go('courses'); api.openNewCourse(); },
      'exam.new': function () { api.go('exam'); api.openExamForm(null); },
      'refman.new': function () { api.go('refman'); api.openReferenceForm(); },
      'files.new': function (prefill) { api.go('files'); if (prefill) api.openFileIndex(); else $('#file-input').click(); }
    };

    /* ============================================================
       9. 命令面板
       ============================================================ */
    /* ============================================================
       命令层：界面上的每个动作在底层都是一条命令
       ============================================================
       分层（设计决定 #9）：
         · 数据命令 —— 真的写数据，可撤销，AI 可调用
         · 视图命令 —— 只改变看哪里，不写数据，不进撤销栈
       命令表在每次打开面板时重建，反映当前真实状态。
       ============================================================ */

    var UI_CONST = {
      childTypes: { sim: {contentType: 'ui', version: 24, requiresApproval: false} }
    };

    // 界面操作 → 命令。
    // 每条命令都带 owner：功能关掉后命令同时消失，面板、/help 和直调走同一套判断。
    // 这里只做“能查到、能判断可用”的目录；真正的写入确认在批 3 接入 prepare/confirm。
    function buildCommands() {
      var list = [];

      function pageOf(id) {
        var feature = api.FEATURE_MAP[id];
        return feature ? feature.nav || null : null;
      }

      // 命令可用的唯一判断：功能开着，且不是“下载了没打开”的状态。
      function usable(owner) {
        if (!owner) return true;
        if (!api.featureOn(owner)) return false;
        var nav = pageOf(owner);
        return !nav || api.installStage(nav) === 'opened';
      }

      function push(entry) {
        entry.available = usable(entry.owner);
        list.push(entry);
      }

      /* ---------- 筛选类（改的是视图状态，不是业务记录） ---------- */
      push({
        group: '筛选', id: 'objects.filter', owner: 'objects',
        name: api.activeObj ? ('退出筛选：' + api.OBJECTS[api.activeObj].name) : '按对象筛选',
        hint: '',
        icon: 'i-object', kind: 'view',
        action: function () {
          if (api.activeObj) api.setObject(api.activeObj);
          else api.showToast('在左侧对象栏点选一个对象，或用 /objects.filter --id <对象id>');
        }
      });

      /* ---------- 视图命令（不写数据） ---------- */
      var VIEW_CMDS = [
        ['today', '今天', 'i-today'],
        ['inbox', '收件箱', 'i-inbox'],
        ['tasks', '事项', 'i-task'],
        ['courses', '课表', 'i-course'],
        ['calendar', '日历', 'i-cal'],
        ['objects', '对象', 'i-object'],
        ['notes', '随记', 'i-note'],
        ['costs', '费用', 'i-cost'],
        ['members', '联系人', 'i-users'],
        ['files', '附件', 'i-file'],
        ['belongings', '物品与期限', 'i-box'],
        ['exam', '备考', 'i-course'],
        ['templates', '办事模板', 'i-task'],
        ['refman', '文献清单', 'i-book'],
        ['map', '功能全貌', 'i-map'],
        ['settings', '设置', 'i-settings']
      ];
      Object.keys(api.VIEW_TITLES).forEach(function (route) {
        if (!VIEW_CMDS.some(function (view) { return view[0] === route; })) VIEW_CMDS.push([route, api.VIEW_TITLES[route], 'i-arrow']);
      });

      VIEW_CMDS.forEach(function (v) {
        push({
          group: '打开', id: 'view.' + (v[0] === 'tasks' ? 'items' : v[0].replace(/-/g, '.')), owner: v[0], route: v[0],
          name: '去' + v[1], hint: '', icon: v[2], kind: 'view',
          action: function () { api.go(v[0]); }
        });
      });

      push({
        group: '打开', id: 'help', owner: null,
        name: '命令帮助', hint: '查看可用命令和用法', icon: 'i-book', kind: 'view',
        action: function () { openPalette('help'); }
      });

      /* ---------- 主题（视图，不写业务数据） ---------- */
      push({
        group: '打开', id: 'theme.toggle', owner: null,
        name: '切换深浅主题',
        hint: document.body.dataset.theme === 'light' ? '当前浅色' : '当前深色',
        icon: 'i-moon', kind: 'view',
        action: function () { api.setTheme(document.body.dataset.theme === 'light' ? 'dark' : 'light'); }
      });

      /* ---------- 记录（搜索真实条目） ---------- */
      var records = [];
      function record(owner, id, name, hint, icon, action, keywords) {
        if (!name || !usable(owner)) return;
        records.push({ group: '记录', id: owner + '.open:' + id, owner: owner, name: name,
          hint: hint, icon: icon, kind: 'record', action: action, keywords: keywords || [], available: true });
      }
      function objectsOf(item) {
        return api.itemObjectIds(item).map(function (id) { return api.OBJECTS[id]?.name; }).filter(Boolean);
      }
      var standalone = api.store.standalone;
      api.store.blocks.forEach(function (b) {
        record('tasks', b.id, b.title, '事项 · ' + api.blockDate(b) + (b.done ? ' · 已完成' : ''),
          'i-task', function () { api.openEditor(b.id); }, [b.place].concat(objectsOf(b)));
      });
      api.store.inbox.forEach(function (it) {
        var source = api.SOURCE_META[it.source] || api.SOURCE_META.note;
        record('inbox', it.id, it.text.slice(0, 36), '收件 · ' + source.label, 'i-inbox',
          function () { api.openRawDrawer(it, source); }, [it.text, it.meta].concat(objectsOf(it)));
      });
      (standalone.notes || []).forEach(function (n) {
        record('notes', n.id, n.title, '随记 · ' + (n.date || ''), 'i-note',
          function () { api.openNoteEditor(n.id); }, [n.body].concat(objectsOf(n)));
      });
      Object.keys(api.OBJECTS).forEach(function (id) {
        var object = api.OBJECTS[id];
        record('objects', id, object.name, '对象 · ' + object.kind, 'i-object', function () { api.openObjectDetail(id); });
      });
      (standalone.files || []).forEach(function (file) {
        record('files', file.id, file.name, '附件 · ' + api.fileFormatOf(file), 'i-file',
          function () { api.openFileDetail(file.id); }, objectsOf(file));
      });
      (standalone.members || []).forEach(function (member) {
        var details = api.memberMethods(member).map(function (method) { return method.value; });
        record('members', member.id, member.name, ['联系人', member.kind, details[0]].filter(Boolean).join(' · '), 'i-users',
          function () { api.openMemberDetail(member.id); }, details.concat(objectsOf(member)));
      });
      api.belongingRecords().forEach(function (item) {
        record('belongings', item.id, item.name, '物品与期限 · ' + api.belongingStatus(item), 'i-box',
          function () { api.openBelongingDetail(item); }, [item.location, item.dueDate].concat(objectsOf(item)));
      });
      (standalone.costs || []).forEach(function (cost) {
        record('costs', cost.id, cost.title, ['费用', cost.category, cost.date].filter(Boolean).join(' · '), 'i-cost',
          function () { api.openCostEditor(cost.id); }, objectsOf(cost));
      });
      api.store.courses.forEach(function (course) {
        record('courses', course.id, course.name, ['课表', course.teacher, course.room].filter(Boolean).join(' · '), 'i-course',
          function () { api.openCourseEditorV2(course.id); }, [course.place].concat(objectsOf(course)));
      });
      api.examRecords().forEach(function (exam) {
        record('exam', exam.id, exam.title, '备考 · ' + exam.date, 'i-course',
          function () { api.openExam(exam.id); }, objectsOf(exam));
      });
      api.templateRecords().forEach(function (template) {
        record('templates', template.id, template.name, '办事模板', 'i-task',
          function () { api.openTemplateEditor(template); }, template.steps.concat(objectsOf(template)));
      });

      // 已注册的写入 / 查询命令：目录来自命令宿主，不再是手写的一张表。
      // 需要参数的命令点一下只填入模板，由用户补完再回车，避免静默用默认值写数据。
      try {
        hostCommands.list().forEach(function (entry) {
          if (entry.id === 'objects.filter') return; // 视图入口与参数调用共用同一命令名。
          var open = newEditors[entry.id];
          var params = entry.params.filter(function (p) { return p.required; });
          var template = '/' + entry.id + params.map(function (p) {
            return ' --' + p.name + ' <' + (p.label || p.type) + '>';
          }).join('');
          push({
            group: entry.kind === 'query' ? '查询' : '写入',
            id: entry.id, owner: entry.owner,
            name: entry.label,
            hint: open ? '打开表单，-d 直接保存' : params.length ? '需要参数' : (entry.kind === 'query' ? '直接返回' : '确认后写入'),
            icon: entry.kind === 'query' ? 'i-search' : 'i-check',
            kind: entry.kind === 'query' ? 'query' : 'write',
            template: params.length ? template : null,
            available: entry.available,
            action: function () {
              if (open) { closePalette(); open(); return; }
              if (params.length) {
                palInput.value = template;
                palette.dataset.mode = 'command';
                renderPalette(template);
                palInput.focus();
                return;
              }
              runSlash('/' + entry.id);
            }
          });
        });
      } catch (error) { /* 目录出错不应让整个面板打不开 */ }

      return list.concat(records);
    }

    /* ============================================================
       命令宿主：查询直接返回，写入先预览再确认。
       协议本体在 js/command-core.js（纯函数，有独立单测），这里只做接线。
       ============================================================ */

    var hostCommands = window.JWCommands.createHost(function (owner) {
      return api.featureOn(owner) && api.installStage(owner) === 'opened';
    });

    // 功能开关变化必须让在途预览失效：否则用户预览后关掉功能，确认时照样会写。
    function invalidateOwner(owner) {
      try { hostCommands.invalidate(owner); } catch (error) { /* 代际递增不会失败，忽略诊断型异常 */ }
      if (pendingTicket && pendingTicket.owner === owner) discardCommandPreview();
    }

    var COMMANDS = [];
    var activeIndex = 0;
    var filtered = [];

    function focusCapture() {
      var inp = $('#capture-input');
      if (!inp) return;
      api.go('today');
      setTimeout(function () { inp.focus(); }, 120);
    }

    var filtered = COMMANDS.slice();

    function renderPalette(q) {
      var raw = String(q || '');
      var isCommandMode = raw.charAt(0) === '/';
      var query = (isCommandMode ? raw.slice(1) : raw).trim().toLowerCase();
      if (query === 'view.tasks') query = 'view.items';
      var showingHelp = palette.dataset.mode === 'help';

      if (isCommandMode) {
        // 命令模式只列命令。可用性来自 buildCommands() 的 available，与 /help 同一套判断，
        // 不再出现“帮助里干净、真正执行时又冒出来”的两套标准。
        var cmdOnly = COMMANDS.filter(function (c) {
          if (c.group === '记录') return false;
          if (!c.available) return false;
          if (!showingHelp) return true;
          return !c.disabled;
        });
        filtered = query
          ? cmdOnly.filter(function (c) {
              return (c.id || '').toLowerCase().indexOf(query) >= 0 ||
                     c.name.toLowerCase().indexOf(query) >= 0;
            })
          : cmdOnly;
      } else {
        // 搜索模式：命令与记录一起搜，名称、提示和命令 id 都能命中
        filtered = query
          ? COMMANDS.filter(function (c) {
              return [c.name, c.hint, c.id].concat(c.keywords || []).some(function (value) {
                return String(value || '').toLowerCase().includes(query);
              });
            }).sort(function (a, b) { return Number(b.kind === 'record') - Number(a.kind === 'record'); })
          : COMMANDS.slice();
      }

      if (!filtered.length) {
        var shown = api.esc(raw);
        palList.innerHTML = isCommandMode
          ? '<div class="palette-empty">没有匹配的命令「' + shown + '」。<br>输入 <code>/help</code> 查看可用命令。</div>'
          : '<div class="palette-empty">没有找到「' + shown + '」。<br>开头加 <kbd>/</kbd> 可以输入命令。</div>';
        return;
      }

      var html = showingHelp
        ? '<div class="palette-empty" role="status"><strong>命令帮助</strong><br>' +
          '输入命令或中文名称，也可以点选下面的命令。只列出当前开启且可用的命令。<br>' +
          '例如 <code>/items.find -t 作业</code>，也可以写 <code>/items.find --title 作业</code>。' +
          '新建默认打开表单，带 -d 直接保存。开关不需要参数值。</div>'
        : '';
      var lastGroup = null;
      filtered.forEach(function (c, i) {
        if (c.group !== lastGroup) {
          html += '<div class="palette-group">' + c.group + '</div>';
          lastGroup = c.group;
        }
        var schema = showingHelp ? hostCommands.describe(c.id) : null;
        var switches = schema?.params.map(function (param) { return '-' + param.short + '/--' + param.name; }).join(' ');
        html += '<button class="palette-item' + (i === activeIndex ? ' is-active' : '') +
          (c.disabled ? ' is-disabled' : '') + '" type="button" data-cmd="' + i + '" data-command-id="' +
          api.esc(c.id || '') + '" data-group="' + c.group + '">' +
          '<svg class="icon icon-sm" aria-hidden="true"><use href="#' + c.icon + '"/></svg>' +
          '<span class="nm">' + api.esc(c.name) + '</span>' +
          ((switches || c.hint) && (showingHelp || c.id !== 'objects.filter') ? '<span class="hint">' + api.esc(switches || c.hint) + '</span>' : '') +
          (c.id && c.group !== '记录' ? '<code class="cmd-id">/' + api.esc(c.id) + '</code>' : '') +
          '</button>';
      });
      palList.innerHTML = html;
    }

    // mode: search（默认）、command（命令）、help（命令使用说明）
    function openPalette(mode) {
      if (!api.featureOn('search')) return;
      api.closePanelsExcept('palette');
      COMMANDS = buildCommands();
      scrim.classList.add('is-open');
      palette.classList.add('is-open');
      var commandMode = mode === 'command' || mode === 'help';
      palette.dataset.mode = commandMode ? mode : 'search';

      if (commandMode) {
        palInput.value = '/';
        activeIndex = 0;
        renderPalette('/');
      } else {
        palInput.value = '';
        activeIndex = 0;
        renderPalette('');
      }

      // 占位提示随模式变化
      palInput.placeholder = mode === 'help'
        ? '命令帮助：只看当前能用的命令'
        : commandMode
          ? '输入命令，例如 /items.find --title 英语'
          : '搜索工作台记录…  输入 / 切换命令';

      setTimeout(function () {
        if (!palette.classList.contains('is-open')) return;
        palInput.focus();
        // 命令模式下把光标放到 / 后面
        if (commandMode) {
          try { palInput.setSelectionRange(1, 1); } catch (error) { console.error('命令面板光标定位失败', error); }
        }
      }, 40);
    }

    function closePalette() {
      if (palette.contains(document.activeElement)) document.activeElement.blur();
      scrim.classList.remove('is-open');
      palette.classList.remove('is-open');
    }

    function runCommand(idx) {
      var c = filtered[idx];
      // 输入框里已经写了完整命令时，按文本执行。这一步必须在“没有选中项”之前，
      // 否则 /items.reschedule --id x --due y 这种带参数的命令会因为搜不到条目而静默失败。
      var raw = palInput ? String(palInput.value || '').trim() : '';
      if (raw.charAt(0) === '/' && raw.indexOf(' ') >= 0) { runSlash(raw); return; }
      if (!c) return;
      if (!c.available) { api.showToast(c.name + '：' + (ownerLabel(c.owner) || '所属') + '功能已关闭'); return; }
      // 先执行、后收起：失败时面板留在原地并显示真实原因。
      if (typeof c.action === 'function') {
        try { c.action(); }
        catch (err) { api.showToast(c.name + '：' + (err && err.message ? err.message : '执行失败')); return; }
      }
      // 命令自己把模板写进输入框：留在面板里等用户补参数。
      if (palInput && palInput.value !== raw) return;
      // 帮助面板由命令自己打开，不能再关掉。
      if (palette.dataset.mode === 'help') return;
      closePalette();
      // 执行后重建命令表，让可用性反映最新状态
      COMMANDS = buildCommands();
    }

    // 手写命令：解析 → 查询直接返回 / 写入先出预览，确认后才落盘。
    function runSlash(text) {
      var parsed;
      try {
        parsed = window.JWCommands.parse(text);
      } catch (error) {
        api.showToast(error.message);
        return;
      }
      var entry = null;
      try { entry = hostCommands.describe(parsed.id); } catch (error) { entry = null; }
      if (!entry) { api.showToast('没有这条命令：' + parsed.id + '，输入 /help 查看可用命令。'); return; }
      if (!entry.available) { api.showToast((ownerLabel(entry.owner) || '所属') + '功能已关闭，这条命令当前不可用。'); return; }

      if (entry.kind === 'write' && !api.requireWorkspaceAccount(newEditors[entry.id] && function () { runSlash(text); })) return;

      if (newEditors[entry.id]) {
        try {
          var newArgs = hostCommands.parameters(entry.id, parsed.args);
          if (newArgs.direct === '') throw Error('直接保存只需带上 -d。');
          if (newArgs.direct) {
            hostCommands.confirm(hostCommands.prepare(entry.id, parsed.args).ticket);
            closePalette();
            api.showToast(entry.label + ' · 已保存');
          } else {
            var fill = window.JWAppCommandDev.prepareForm(entry.id, newArgs, api.OBJECTS, api.courseWeeks);
            closePalette();
            newEditors[entry.id](true);
            fill();
          }
          return;
        } catch (error) { api.showToast(error.message); return; }
      }

      if (entry.kind === 'query') {
        var result;
        try { result = hostCommands.query(parsed.id, parsed.args); }
        catch (error) { api.showToast(error.message); return; }
        closePalette();
        if (!result?.opened) showQueryResult(entry, result);
        COMMANDS = buildCommands();
        return;
      }

      var ticketPack;
      try { ticketPack = hostCommands.prepare(parsed.id, parsed.args); }
      catch (error) { api.showToast(error.message); return; }
      closePalette();
      openCommandPreview(entry, ticketPack, undefined, function () {
        return hostCommands.prepare(parsed.id, parsed.args);
      });
    }

    // 查询结果用同一个抽屉呈现，不另造页面。
    function showQueryResult(entry, result) {
      if (!Array.isArray(result) && result && Object.prototype.hasOwnProperty.call(result, 'object')) {
        api.showToast(result.name ? '已筛选：' + result.name : '已清除筛选');
        return;
      }
      var rows = Array.isArray(result) ? result : [];
      var openAction = {
        'items.find': { attribute: 'data-task-open', label: '打开事项' },
        'today.find': { attribute: 'data-task-open', label: '打开今天的记录' },
        'review.find': { attribute: 'data-task-open', label: '打开事项' },
        'inbox.find': { attribute: 'data-inbox-item', label: '打开原文' },
        'belongings.find': { attribute: 'data-belonging-open', label: '打开物品' },
        'objects.find': { attribute: 'data-object-open', label: '打开对象' },
        'expense.find': { attribute: 'data-cost-open', label: '打开账目' },
        'notes.find': { attribute: 'data-note-open', label: '打开随记' },
        'costs.find': { attribute: 'data-cost-open', label: '打开账目' },
        'contacts.find': { attribute: 'data-member-open', label: '打开联系人' },
        'templates.find': { attribute: 'data-edit-template', label: '打开模板' },
        'files.find': { attribute: 'data-file-open', label: '打开附件' },
        'refman.find': { attribute: 'data-ref-open', label: '打开文献' },
        'community.find': { attribute: 'data-command-community-open', label: '打开详情' }
      }[entry.id];
      var body = !rows.length
        ? '<p class="edit-hint">没有匹配的记录。</p>'
        : '<div class="edit-form">' + rows.map(function (row) {
            return '<div class="edit-field"><span class="field-label">' + api.esc(row.title || row.id) + '</span>' +
              '<p class="field-value">' + api.esc([row.date, row.status || (row.done ? '已完成' : ''), row.object].filter(Boolean).join(' · ') || '—') +
              '</p><p class="edit-hint">编号 <code>' + api.esc(row.id) + '</code></p>' +
              (openAction
                ? '<div><button class="btn btn-ghost btn-sm" type="button" ' + openAction.attribute + '="' +
                  api.esc(row.id) + '">' + openAction.label + '</button></div>'
                : '') + '</div>';
          }).join('') + '</div>';
      api.openFormDrawer(entry.label, '查询结果 · ' + rows.length + ' 条', body,
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>');
    }

    // 写入预览：显示前后差异，确认才写；取消什么也不做。
    var pendingTicket = null;

    function openCommandPreview(entry, pack, source, prepareAgain) {
      discardCommandPreview();
      pendingTicket = { ticket: pack.ticket, owner: entry.owner, source: source };
      var preview = pack.preview || {};
      var lines = Object.keys(preview).map(function (key) {
        var label = { before: '原值', after: '新值', title: '标题', when: '时段', done: '完成' }[key] || key;
        var value = preview[key];
        if (typeof value === 'boolean') value = value ? '是' : '否';
        return '<div class="edit-field"><span class="field-label">' + api.esc(label) + '</span>' +
          '<p class="field-value">' + api.esc(String(value)) + '</p></div>';
      }).join('');
      api.openFormDrawer(entry.label, entry.risk === 'high' ? '需要确认的高影响操作' : '确认后才会写入',
        '<div class="edit-form">' + lines + '<p class="edit-hint">' + api.esc(pack.summary) + '</p>' +
        '<p class="edit-error" role="alert" data-command-error hidden></p></div>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-command-cancel>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-command-confirm>确认写入</button>' +
        (prepareAgain ? '<button class="btn btn-primary btn-sm" type="button" data-command-retry hidden>重新核对</button>' : ''));
      var retry = $('[data-command-retry]');
      if (retry) retry.addEventListener('click', function () {
        try { openCommandPreview(entry, prepareAgain(), source, prepareAgain); }
        catch (error) { showCommandError(error.message); }
      });
      $('[data-command-confirm]').focus();
    }

    function discardCommandPreview() {
      if (!pendingTicket) return;
      hostCommands.discard(pendingTicket.ticket);
      pendingTicket = null;
    }

    function cancelCommandPreview() {
      api.closeEditor();
    }

    function showCommandError(message) {
      var status = $('[data-command-error]');
      status.textContent = message;
      status.hidden = false;
      var confirm = $('[data-command-confirm]');
      confirm.hidden = true;
      var retry = $('[data-command-retry]');
      if (retry) retry.hidden = false;
      (retry || $('[data-command-cancel]')).focus();
    }

    async function confirmCommandPreview() {
      if (!pendingTicket) { api.showToast('这次预览已失效，请重新执行命令。'); api.closeEditor(); return; }
      var ticket = pendingTicket.ticket;
      var source = pendingTicket.source;
      pendingTicket = null;
      var button = $('[data-command-confirm]');
      if (button) button.disabled = true;
      try {
        var result = hostCommands.confirm(ticket);
        if (result instanceof Promise) result = await result;
        if (!button?.isConnected) return;
        if (result === false) { showCommandError('操作未保存。'); return; }
        api.closeEditor();
        if (source === 'assistant' && api.restoreAssistantView) api.restoreAssistantView();
        api.showToast('已写入');
        return result;
      } catch (error) {
        if (!button?.isConnected) return;
        showCommandError(error.message || '写入失败');
      }
    }

    document.addEventListener('click', function (e) {
      var communityResult = e.target.closest('[data-command-community-open]');
      if (communityResult) { runSlash(window.JWCommands.format('community.open', { id: communityResult.dataset.commandCommunityOpen })); return; }
      if (e.target.closest('[data-command-cancel]')) { e.preventDefault(); cancelCommandPreview(); return; }
      if (e.target.closest('[data-command-confirm]')) { e.preventDefault(); confirmCommandPreview(); }
    });

    function ownerLabel(owner) {
      var feature = owner && api.FEATURE_MAP[owner];
      return feature ? '「' + feature.name + '」' : '';
    }

    var paletteOpener = $('#open-palette');
    if (paletteOpener) paletteOpener.addEventListener('click', openPalette);
    var navSearch = $('#nav-search');
    if (navSearch) navSearch.addEventListener('click', openPalette);
    var flowPalette = $('#flow-open-palette');
    if (flowPalette) flowPalette.addEventListener('click', openPalette);
    var mapHelpButton = $('#map-help-button');
    if (mapHelpButton) mapHelpButton.addEventListener('click', function () {
      $('#map-help').scrollIntoView({ block: 'start' });
      $('#map-help-title').focus({ preventScroll: true });
    });
    if (scrim) scrim.addEventListener('click', closePalette);

    if (palInput) {
      palInput.addEventListener('input', function () {
        activeIndex = 0;
        palette.dataset.mode = palInput.value.charAt(0) === '/' ? 'command' : 'search';
        renderPalette(palInput.value);
      });
      palInput.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          activeIndex = Math.min(activeIndex + 1, filtered.length - 1);
          renderPalette(palInput.value);
          scrollActive();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          activeIndex = Math.max(activeIndex - 1, 0);
          renderPalette(palInput.value);
          scrollActive();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          runCommand(activeIndex);
        }
      });
    }

    function scrollActive() {
      var el = palList.querySelector('.is-active');
      if (el) el.scrollIntoView({ block: 'nearest' });
    }

    if (palList) {
      palList.addEventListener('click', function (e) {
        var item = e.target.closest('[data-cmd]');
        if (item) runCommand(Number(item.dataset.cmd));
      });
    }



    return {
      hostCommands: hostCommands,
      buildCommands: buildCommands,
      openPalette: openPalette,
      closePalette: closePalette,
      runSlash: runSlash,
      focusCapture: focusCapture,
      openCommandPreview: openCommandPreview,
      discardCommandPreview: discardCommandPreview,
      invalidateOwner: invalidateOwner,
      getPendingTicket: function () { return pendingTicket; },
    };
  }

  window.JWAppPalette = { install: install };
})();
