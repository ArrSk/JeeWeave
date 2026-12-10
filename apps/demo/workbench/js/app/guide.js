(function () {
  'use strict';

  var noticeId = 'homework-demo-original';
  var homeworkId = 'homework-' + noticeId;
  var aiExample = '明天下午 2 点到图书馆 302 开组会，记得带实验记录本；后天下午 6 点前把会议纪要发给老师。';

  function install(api) {
    var guide = api.$('#guide');
    var guidePages = api.$$('[data-guide-step]', guide);
    var aiStep = guidePages.length - 1;
    var guideOpener;
    var exampleResult = guide.querySelector('[data-guide-ai-result]');
    api.$('[data-guide-ai-example]').textContent = aiExample;
    var MAIN_STEPS = 5;
    var originalDue = '2026-11-13';
    var exampleDate = '2026-11-11';
    var guideStep = 0;
    var panel = api.$('#experience');

    function showGuide(step) {
      if (guide.hidden) guideOpener = document.activeElement;
      guideStep = step === aiStep ? aiStep : 0;
      renderGuideStep();
      guide.hidden = false;
      (guide.querySelector('[data-guide-next]:not([hidden])') || exampleResult).focus();
    }

    function hideGuide() {
      guide.hidden = true;
      if (guideOpener?.getClientRects().length) guideOpener.focus();
    }

    function renderGuideStep() {
      guidePages.forEach(function (page, index) { page.hidden = index !== guideStep; });
      guide.querySelector('[role="dialog"]').setAttribute('aria-labelledby', guidePages[guideStep].querySelector('h2').id);
      api.$$('.guide-dots i', guide).forEach(function (dot, index) {
        dot.classList.toggle('on', index === guideStep);
      });
      var intro = guideStep === 0;
      var ai = guideStep === aiStep;
      var signedIn = api.signedIn();
      guide.querySelector('[data-guide-ai-jump]').hidden = !intro;
      guide.querySelector('[data-guide-prev]').hidden = intro;
      var next = guide.querySelector('[data-guide-next]');
      next.hidden = ai && !exampleResult.hidden;
      next.textContent = ai ? '查看整理结果' : '下一步';
      var real = guide.querySelector('[data-guide-ai-real]');
      real.hidden = !ai || !api.canSignIn();
      real.textContent = signedIn ? '体验真实 AI' : '注册或登录后体验';
      guide.querySelector('[data-guide-ai-account]').textContent = '这一条演示使用固定结果，无需登录，也不消耗整理次数。';
    }

    function startTrial() {
      hideGuide();
      if (api.requireAccount(function () { api.openTrial(aiExample); })) api.openTrial(aiExample);
    }

    document.addEventListener('click', function (event) {
      if (event.target.closest('[data-guide-ai-real]')) {
        startTrial();
        return;
      }
      if (guide.hidden) return;
      if (event.target.closest('[data-guide-skip]')) hideGuide();
      else if (event.target.closest('[data-guide-ai-jump]')) showGuide(aiStep);
      else if (event.target.closest('[data-guide-next]')) {
        if (guideStep === aiStep) {
          exampleResult.hidden = false;
          renderGuideStep();
          exampleResult.focus();
        } else {
          guideStep++;
          renderGuideStep();
        }
      } else if (event.target.closest('[data-guide-prev]') && guideStep > 0) {
        guideStep--;
        renderGuideStep();
        guide.querySelector('[data-guide-next]').focus();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (guide.hidden) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        hideGuide();
      }
      if (event.key !== 'Tab') return;
      var controls = api.$$('button, a[href]', guide).filter(function (item) {
        return !item.disabled && item.getClientRects().length;
      });
      var first = controls[0];
      var last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }, true);

    function openNotice() {
      api.$('[data-inbox-item="' + noticeId + '"]')?.click();
    }

    function openSchedule() {
      var item = api.findBlock(homeworkId);
      if (!item) return;
      api.openHomeworkForm('schedule', null, item);
      if (!item.execution) {
        api.$('#homework-date').value = exampleDate;
        api.$('#homework-start').value = '19:00';
        api.$('#homework-end').value = '20:00';
      }
    }

    function slotLabel(slot) {
      return slot ? api.dateLabel(slot.date) + ' ' + api.fmtTime(slot.start) + '–' + api.fmtTime(slot.end) : '尚未安排';
    }

    function dueLabel(item) {
      return item ? api.dateLabel(item.date) + (item.allDayDeadline ? '' : ' ' + api.fmtTime(item.start)) : '未设置';
    }

    function visible(selector) {
      return api.$$(selector).find(function (element) { return element.getClientRects().length > 0; });
    }

    function count(key, match) {
      return function () { return api.readState().standalone[key].filter(match || Boolean).length; };
    }

    function changeCount(read) {
      return { measure: read, check: function (before) { return before !== read(); } };
    }

    function route() {
      var homework = function () { return api.findBlock(homeworkId); };
      var drawerOpen = function () { return api.$('#drawer').classList.contains('is-open'); };
      var drawerForm = '#drawer.is-open #homework-form';
      var calendarDate = function () { return '#cal-grid [data-cal-day="' + homework()?.execution?.date + '"]'; };
      var calendarTarget = function () {
        var day = visible(calendarDate());
        if (!visible('#cal-grid')) return '[data-cal-view="month"]';
        if (!day) return '[data-cal-step]';
        return day.classList.contains('is-selected') ? '[data-cal-details]' : calendarDate();
      };

      function filterState(before) {
        var scope = document.body.dataset.scope;
        if (scope === 'english') before.selected = true;
        else if (!scope && before.selected) before.cleared = true;
        return scope;
      }

      function filterTarget(before) {
        var scope = filterState(before);
        if (scope === 'english' && !before.cleared) return '#scope-bar [data-clear-obj]';
        if (!before.selected || (scope && !before.cleared)) {
          return visible('#obj-sheet.is-open [data-sheet-obj="english"]') ? '#obj-sheet.is-open [data-sheet-obj="english"]' :
            visible('#objs-capsule') ? '#objs-capsule' : '[data-obj="english"]';
        }
        return '#today-todos [data-task-open="' + homeworkId + '"]';
      }

      return [
        { title: '课程与作业 · 核对原通知', view: 'inbox', label: '打开原通知', open: openNotice,
          hint: '在原通知右下角点「整理收件」。如果已关闭通知，先点上方「打开原通知」。',
          target: '[data-to-item], [form="homework-form"]',
          pending: function () {
            if (api.$(drawerForm)) return '已打开整理表单。核对名称「大学英语写作提纲」、课程「大学英语」及截止 11 月 13 日，再点右下角「确认保存」。';
            if (api.$('#drawer.is-open [data-to-item="' + noticeId + '"]')) {
              return '已打开英语课群原通知。点右下角「整理收件」。';
            }
          },
          check: function () { return !!homework(); },
          success: function () { return '作业已保存。原通知 → 「' + homework().title + '」，截止 ' + dueLabel(homework()) + '。下方仍可回查原通知。'; },
          nextLabel: '去安排时间' },
        { title: '课程与作业 · 排执行时间', view: 'tasks', label: '安排时间', open: openSchedule,
          hint: '点上方「安排时间」，打开刚保存的写作提纲的排时段表单。',
          target: '[form="homework-form"]',
          pending: function () {
            if (!api.$(drawerForm) || !api.$('#homework-start')) return '';
            var date = api.$('#homework-date').value;
            var start = api.$('#homework-start').value;
            var end = api.$('#homework-end').value;
            return '已打开安排表单。把「哪天做」设为 11 月 11 日、开始设为 19:00、结束设为 20:00。' +
              (date && start && end ? '当前填写 ' + date + ' ' + start + '–' + end + '。' : '') + '核对后点右下角「保存时段」。';
          },
          measure: function () { return JSON.stringify(homework()?.execution || null); },
          check: function (before) { return Boolean(homework()?.execution) && JSON.stringify(homework().execution) !== before; },
          success: function (before) { return '执行时段 ' + slotLabel(JSON.parse(before)) + ' → ' + slotLabel(homework().execution) +
            '。截止仍为 ' + dueLabel(homework()) + '。'; },
          nextLabel: '到日历核对' },
        { title: '课程与作业 · 在日历核对', view: 'calendar', target: calendarTarget,
          hint: '在日历选择安排写作提纲的日期。',
          pending: function () {
            var slot = homework()?.execution;
            if (!slot) return '请先安排作业时段，或跳过本步。';
            var target = calendarTarget();
            if (target === '[data-cal-view="month"]') return '先点日历上方「月」，再选 ' + api.dateLabel(slot.date) + '。';
            if (target === '[data-cal-step]') return '用日历上方「上一月」或「下一月」找到 ' + api.dateLabel(slot.date) + '。';
            if (target === '[data-cal-details]') return '已选 ' + api.dateLabel(slot.date) + '。点当天摘要旁「查看详情」，核对 ' +
              slotLabel(slot) + ' 的写作提纲。';
            return '点月历里蓝框标出的「' + api.dateLabel(slot.date) + '」，再点当天摘要旁「查看详情」。';
          },
          check: function () { return drawerOpen() && !!api.$('#drawer-body [data-cal-open="' + homeworkId + '"]'); },
          success: function () { return '已在日历找到同一份作业。「' + homework().title + '」执行时段为 ' + slotLabel(homework().execution) +
            '，截止仍为 ' + dueLabel(homework()) + '。'; },
          calendarSummary: true, nextLabel: '去今天试对象聚焦' },
        { title: '课程与作业 · 聚焦对象再改期', view: 'today',
          hint: '请在对象栏点「大学英语」。窄屏先点「全部」，再选「大学英语」。',
          target: function (before) {
            if (api.$('#drawer.is-open [data-homework-confirm]')) return '[data-homework-confirm]';
            if (api.$(drawerForm)) return '[form="homework-form"]';
            if (drawerOpen()) return '[data-homework-edit="' + homeworkId + '"]';
            return filterTarget(before);
          },
          pending: function (before) {
            var scope = filterState(before);
            if (!before.selected) {
              return visible('#obj-sheet.is-open') ? '对象列表已打开。请点「大学英语」，看今天的记录有什么变化。' :
                '在对象栏点击「大学英语」。窄屏先点「全部」胶囊，再选「大学英语」。';
            }
            if (!before.cleared && scope === 'english') return '全部 → 聚焦大学英语。相关记录已高亮，其他记录已淡化。点「恢复全部」。';
            if (!before.cleared) return '请点「恢复全部」，再聚焦大学英语。';
            if (api.$('#drawer.is-open [data-homework-confirm]')) return '已打开改期预览。核对原截止和新截止，然后点右下角「确认改期」。';
            if (api.$(drawerForm)) return '已打开改期表单。把截止日期改为 11 月 15 日，点右下角「核对改期」。';
            if (api.$('#drawer.is-open [data-homework-edit="' + homeworkId + '"]')) {
              return '已打开同一份写作提纲。点右下角「改截止」。';
            }
            if (drawerOpen()) return '请先关闭当前详情，在「今日待办」打开「大学英语写作提纲」。';
            return '聚焦大学英语 → 全部，其他记录已恢复原样。请在「今日待办」点「大学英语写作提纲」。';
          },
          measure: function () { return { date: homework()?.date, due: dueLabel(homework()), selected: false, cleared: false }; },
          check: function (before) { filterState(before); return before.cleared && !!homework() && homework().date !== before.date; },
          success: function (before) { return '截止 ' + before.due + ' → ' + dueLabel(homework()) + '。执行时段仍为 ' + slotLabel(homework().execution) + '。'; },
          nextLabel: '去试撤销' },
        { title: '课程与作业 · 撤销改期', view: 'today',
          label: '撤销改期', open: function () { api.undoHomeworkDue(homeworkId); },
          hint: '点上方「撤销改期」，然后核对截止是否恢复。已排好的执行时段继续保留。',
          measure: function () { return { date: homework()?.date, due: dueLabel(homework()) }; },
          check: function (before) { return !!before.date && before.date !== originalDue && homework()?.date === originalDue; },
          success: function (before) { return '已撤销改期。截止 ' + before.due + ' → ' + dueLabel(homework()) + '，执行时段仍为 ' +
            slotLabel(homework().execution) + '。'; } },
        { title: '课程与备考 · 查看课表', view: 'courses',
          hint: '从周视图切到「日视图」或「总览」，看看每天的课次。',
          event: '[data-course-view="day"], [data-course-view="overview"]', success: '已切换课表视图。可选「倒排复习」看看课表怎样参与安排。' },
        { title: '课程与备考 · 倒排复习', view: 'exam',
          hint: '点「预览倒排」，核对安排后确认写入复习段。',
          check: function () { return api.readState().blocks.some(function (b) { return b.planSource === 'exam-plan'; }); },
          success: '复习段已写入，并和课程、作业共用日历。' },
        { title: '课程与备考 · 轻复盘', view: 'review',
          hint: '切到「本周」，点「整理成随记」，核对草稿并保存。',
          ...changeCount(count('notes')), success: '复盘已存为随记，下一步可以回查。' },
        { title: '课程与备考 · 回查随记', view: 'notes',
          hint: '打开随记列表中刚才生成的复盘随记。',
          event: '[data-note-open]', verify: drawerOpen, success: '已打开随记，可查看整理后的复盘。' },
        { title: '项目协作 · 打开竞赛对象', view: 'objects',
          hint: '打开「结构设计竞赛」，查看阶段和关联的资料。',
          check: function () { return drawerOpen() && !!api.$('[data-object-detail="contest"]'); },
          success: '已到达项目详情，可从这里追溯人员和资料。' },
        { title: '项目协作 · 查找联系人', view: 'members', scope: 'contest',
          hint: '打开高亮的竞赛联系人，查看联系方式及关联对象。',
          event: '[data-member-open][data-belong~="contest"]', verify: drawerOpen, success: '已打开和竞赛项目关联的联系人。' },
        { title: '项目协作 · 按格式找附件', view: 'files', scope: 'contest',
          hint: '可先按格式筛选，再打开高亮的竞赛附件查看归属。',
          event: '[data-file-open][data-belong~="contest"]', verify: drawerOpen, success: '已沿着同一项目找到附件。' },
        { title: '项目协作 · 复用办事模板', view: 'templates',
          hint: '点一张办事模板的「编辑」，查看可复用的步骤。',
          event: '[data-edit-template]', verify: drawerOpen, success: '模板编辑器已打开。' },
        { title: '项目协作 · 处理一条待办', view: 'tasks',
          hint: '在事项里勾选任意一条示例待办。',
          ...changeCount(function () { return api.readState().blocks.filter(function (b) { return b.done; }).length; }),
          success: '事项完成状态已更新。' },
        { title: '日常管理 · 记录一笔费用', view: 'costs',
          hint: '点「记一笔」，填一笔示例支出并保存。',
          ...changeCount(count('costs')), success: '费用已保存，可在消费分析查看。' },
        { title: '日常管理 · 查看消费分析', view: 'expense-analysis',
          hint: '切换周或年视图，查看不同周期的统计。',
          event: '[data-expense-period="week"], [data-expense-period="year"]', success: '分析已切换到所选周期。' },
        { title: '日常管理 · 处理借还到期', view: 'belongings',
          hint: '在「进行中」选择一件物品，点「已归还」或「已处理」。',
          ...changeCount(count('belongings', function (b) { return b.status === 'done'; })), success: '记录已移到历史。' },
        { title: '工作台工具 · 搜索跨页记录', view: 'today', label: '打开搜索', open: function () { api.$('#open-palette').click(); },
          hint: '打开搜索，试着输入「大学英语」，查看匹配的记录。',
          event: '#palette-input', input: true, verify: function () {
            return api.$('#palette-input').value.includes('大学英语') && api.$('#palette-list').textContent.includes('大学英语');
          }, success: '已在搜索面板找到大学英语相关结果。' },
        { title: '工作台工具 · 查看功能全貌', view: 'map',
          hint: '点「说明」，查看功能栏、命令面板和对象等入口怎么切换。',
          event: '#map-help-button', success: '已到达切换方式说明。' },
        { title: '工作台工具 · 从社区获取番茄钟', view: 'community',
          hint: '在社区的插件区打开「番茄钟」详情，再点下载图标。',
          check: function () { return ['downloaded', 'opened'].includes(api.readState().installs?.focus); },
          success: '番茄钟已安装，可选「启动番茄钟」试用计时。' },
        { title: '工作台工具 · 启动番茄钟', view: 'focus',
          hint: '如有提示，先点「打开」，再点「开始」。',
          check: function () { return api.$('[data-focus-toggle]').textContent.trim() === '暂停'; },
          success: '专注计时已启动。' },
        { title: '工作台工具 · 收藏一篇文献', view: 'refman',
          hint: '进入文献清单，点「添加文献」，填写示例标题并确认。',
          ...changeCount(function () { return api.readState().tools.references.length; }),
          success: '文献已添加。' },
        { title: '工作台设置 · 编辑本机资料', view: 'settings-account',
          hint: '登录后点「编辑资料」，修改显示名称或头像配色并保存。以访客身份体验时可跳过此步。',
          measure: function () { return api.readState().localProfile || {}; },
          check: function (before) {
            var profile = api.readState().localProfile;
            return api.signedIn() && ((profile?.name || '同学') !== (before.name || '同学') ||
              (profile?.color || 'teal') !== (before.color || 'teal'));
          },
          success: '示例资料已保存。可在「数据管理」导出工作区备份。' },
        { title: '收件整理 · 查看网页或照片原文', view: 'inbox',
          hint: '打开赛前说明会或备用存储卡的示例收件，核对原文和来源。可以继续试着整理为日程或提醒。',
          event: '[data-inbox-item="practice-inbox-web"], [data-inbox-item="practice-inbox-photo"]',
          verify: drawerOpen, success: '已打开示例原文。' },
        { title: '课程与备考 · 安排待安排课程', view: 'courses',
          hint: '在课表下方的「待安排课程」点「安排」，填写星期和节次后保存。',
          measure: function () { return api.readState().unplacedCourses.length; },
          check: function (before) { return api.readState().unplacedCourses.length < before; },
          success: '课程已进入课表，并可在对象页查看。' },
        { title: '课程与备考 · 自定义课表显示', view: 'courses',
          hint: '打开「课表设置 → 课表显示」，切换一项，例如教室或周末。',
          measure: function () { return JSON.stringify(api.readState().courseConfig.display || {}); },
          check: function (before) { return JSON.stringify(api.readState().courseConfig.display || {}) !== before; },
          success: '显示偏好已保存，返回课表可核对变化。' },
        { title: '日历 · 切换周或日视图', view: 'calendar',
          hint: '点「周」或「日」，查看课程、日程和截止事项怎样出现在同一张日历上。',
          event: '[data-cal-view="week"], [data-cal-view="day"]',
          verify: function () { return !!visible('[data-cal-view]:not([data-cal-view="month"])[aria-selected="true"]'); },
          success: '已切换到指定的日历视图。' },
        { title: '项目协作 · 推进竞赛阶段', view: 'objects',
          hint: '打开「结构设计竞赛」，在项目详情选择另一个阶段。',
          measure: function () { return api.readState().stages.contest; },
          check: function (before) { return api.readState().stages.contest !== before; },
          success: '项目的当前阶段已更新。' },
      ];
    }

    function startExperience() {
      var steps = route();
      var progress = panel.querySelector('[data-experience-progress]');
      var title = panel.querySelector('#experience-title');
      var hint = panel.querySelector('[data-experience-hint]');
      var open = panel.querySelector('[data-experience-open]');
      var next = panel.querySelector('[data-experience-next]');
      var nextHome = next.parentElement;
      var menu = panel.querySelector('.experience-menu');
      var skip = panel.querySelector('[data-experience-skip]');
      var explore = panel.querySelector('[data-experience-explore]');
      var choicesPanel = api.$('#experience-choices');
      var browse = panel.querySelector('[data-experience-browse]');
      var topics = panel.querySelector('[data-experience-topics]');
      var topic = api.$('#experience-topic');
      var index = 0;
      var completed = new Set();
      var episode = 0;
      var lastTopic = MAIN_STEPS - 1;
      var complete = false;
      var resultFrame = 0;
      var matchedEvent = false;
      var baseline;
      var feedback = document.createElement('p');
      feedback.className = 'experience-feedback';
      feedback.setAttribute('role', 'status');
      feedback.setAttribute('aria-atomic', 'true');
      var calendarResult = document.createElement('p');
      calendarResult.className = 'experience-feedback';
      calendarResult.setAttribute('data-result', '');

      function paint(message) {
        var step = steps[index];
        if (hint.textContent !== message) hint.textContent = message;
        panel.toggleAttribute('data-complete', complete);
        next.disabled = !complete;
        var drawer = api.$('#drawer.is-open');
        var body = drawer?.querySelector('#drawer-body');
        var summary = step?.calendarSummary && visible('#cal-side-title')?.parentElement;
        open.hidden = complete || !step?.open || (step.open === openSchedule && Boolean(api.$('#drawer.is-open #homework-start')));
        open.textContent = step?.label || '';
        document.querySelectorAll('[data-experience-target]').forEach(function (target) {
          target.removeAttribute('data-experience-target');
        });
        if (step && index < MAIN_STEPS) {
          var home = api.$('#scope-bar');
          var host = body || summary?.parentElement || home.parentElement;
          if (feedback.parentElement !== host) {
            if (body) body.prepend(feedback);
            else (summary || home).after(feedback);
          }
          if (feedback.textContent !== message) feedback.textContent = message;
          feedback.toggleAttribute('data-result', complete);
          hint.setAttribute('aria-live', 'off');
        } else {
          feedback.remove();
          hint.setAttribute('aria-live', 'polite');
        }
        if (complete && summary && body) {
          if (calendarResult.textContent !== message) calendarResult.textContent = message;
          if (calendarResult.previousElementSibling !== summary) summary.after(calendarResult);
        } else calendarResult.remove();
        if (!complete && step?.target) {
          var selector = typeof step.target === 'function' ? step.target(baseline) : step.target;
          (drawer?.querySelector(selector) || visible(selector))?.setAttribute('data-experience-target', '');
        }
        var foot = complete && index < MAIN_STEPS && drawer?.querySelector('.drawer-foot');
        next.toggleAttribute('data-experience-local-next', Boolean(foot));
        if (foot && next.parentElement !== foot) foot.appendChild(next);
        else if (!foot && next.parentElement !== nextHome) open.after(next);
      }

      function recordResult() {
        if (complete || !steps[index]) return;
        complete = true;
        completed.add(index);
        var result = steps[index].success;
        paint(typeof result === 'function' ? result(baseline) : result);
      }

      function checkResult() {
        var step = steps[index];
        if (!step) return;
        if (!complete && step.check?.(baseline)) recordResult();
        else {
          var result = step.success;
          var error = index < MAIN_STEPS && api.$('#drawer.is-open #homework-error:not([hidden]), #drawer.is-open #homework-confirm-error:not([hidden])');
          paint(complete ? (typeof result === 'function' ? result(baseline) : result) :
            error?.textContent || step.pending?.(baseline) || step.hint);
        }
      }

      function enter() {
        episode += 1;
        cancelAnimationFrame(resultFrame);
        resultFrame = 0;
        matchedEvent = false;
        var step = steps[index];
        complete = false;
        menu.open = false;
        api.closePanels();
        explore.hidden = Boolean(step);
        choicesPanel.hidden = true;
        browse.setAttribute('aria-expanded', 'false');
        next.hidden = !step;
        skip.hidden = !step;
        topics.hidden = !step || index < MAIN_STEPS;
        if (!step) {
          var mainDone = steps.slice(0, MAIN_STEPS).filter(function (_, i) { return completed.has(i); }).length;
          progress.textContent = '关键体验 ' + mainDone + ' / ' + MAIN_STEPS + ' · 全部 ' + completed.size + ' / ' + steps.length;
          title.textContent = mainDone === MAIN_STEPS ? '关键体验已完成' : '关键路线已结束';
          topic.replaceChildren();
          steps.slice(MAIN_STEPS).forEach(function (entry, offset) {
            var id = MAIN_STEPS + offset;
            var option = new Option(entry.title + (completed.has(id) ? '（已完成）' : ''), id);
            topic.add(option);
          });
          var choices = Array.from(topic.options);
          var first = choices.find(function (option) { return Number(option.value) > lastTopic && !completed.has(Number(option.value)); });
          topic.value = (first || choices.find(function (option) { return !completed.has(Number(option.value)); }) || choices[0]).value;
          paint('可以按兴趣选一个功能继续，也可以回到工作台。');
          return;
        }
        var scope = document.body.dataset.scope;
        api.go(step.view);
        if (scope !== step.scope) {
          if (step.scope) api.setObject(step.scope);
          else if (scope) api.setObject(scope);
        }
        baseline = step.measure?.();
        progress.textContent = index < MAIN_STEPS ? '关键体验 ' + (index + 1) + ' / ' + MAIN_STEPS : '自选体验';
        title.textContent = step.title;
        next.textContent = step.nextLabel || (index < MAIN_STEPS - 1 ? '下一步' : '选择后续体验');
        if (index < MAIN_STEPS) checkResult();
        else paint(step.hint);
      }

      function observe(event) {
        var current = episode;
        var step = steps[index];
        var matches = step?.event && event.target.closest(step.event) && (!!step.input === (event.type === 'input'));
        if (!step || (!matches && !step.check && !step.target)) return;
        matchedEvent ||= Boolean(matches);
        if (resultFrame) return;
        resultFrame = requestAnimationFrame(function () {
          resultFrame = 0;
          var matched = matchedEvent;
          matchedEvent = false;
          if (current !== episode) return;
          checkResult();
          if (!complete && matched && (!step.verify || step.verify())) recordResult();
        });
      }

      document.body.classList.add('is-experience');
      panel.hidden = false;
      var start = api.$('[data-experience-start]');
      if (start) start.hidden = true;
      var barSize = new ResizeObserver(function () {
        document.body.style.setProperty('--experience-height', panel.offsetHeight + 'px');
      });
      barSize.observe(panel);
      api.onChange(checkResult);
      document.addEventListener('click', observe, true);
      document.addEventListener('input', observe);
      document.addEventListener('change', observe);
      document.addEventListener('submit', observe);
      function advance(openNext) {
        var openScheduleNext = openNext && complete && index === 0;
        if (index >= MAIN_STEPS) lastTopic = index;
        index = index < MAIN_STEPS - 1 ? index + 1 : -1;
        enter();
        if (openScheduleNext) {
          openSchedule();
          checkResult();
          api.$('#homework-date')?.focus();
        } else title.focus();
      }

      next.addEventListener('click', function () { if (complete) advance(true); });
      panel.addEventListener('click', function (event) {
        if (event.target.closest('[data-experience-restart]')) location.replace('?experience=1&walkthrough=1');
        else if (event.target.closest('[data-experience-open]')) {
          steps[index]?.open?.();
          checkResult();
        } else if (event.target.closest('[data-experience-topic]')) {
          index = Number(topic.value);
          enter();
          title.focus();
        } else if (event.target.closest('[data-experience-browse]')) {
          choicesPanel.hidden = !choicesPanel.hidden;
          browse.setAttribute('aria-expanded', String(!choicesPanel.hidden));
          if (!choicesPanel.hidden) topic.focus();
        } else if (event.target.closest('[data-experience-topics], [data-experience-skip]')) advance(false);
      });
      enter();
      openNotice();
      checkResult();
    }

    return {
      showGuide: function () { showGuide(); },
      hideGuide: hideGuide,
      showAiGuide: function () { showGuide(aiStep); },
      autoStart: startExperience,
    };
  }

  window.JWAppGuide = { install: install, homeworkId: homeworkId, aiExample: aiExample };
})();
