import { installDesktopExperience } from './src/ui/design-experience.mjs';
import { installDesignInputs } from './src/ui/design-inputs.mjs';
import { designIcon } from './src/ui/design-icons.mjs';
import {createAssistantActions,mountAssistantPlugin} from './src/plugins/assistant-plugin.mjs';
import {mountReminderPlugin} from './src/plugins/reminder-plugin.mjs';
import { projectCourseOccurrences, courseTimes, courseOccurs } from '../../shared/packages/features/courses/course-occurrences.mjs';
import { createCourseTools } from './src/ui/course-tools-ui.mjs';
import { applyReading, normalizeReading, readingKey, createReadingUI } from './src/features/notes/reading.mjs';
// Desktop mainline: course capture/import and the independent local workbench.
import * as calendar from '../../shared/packages/core/src/semester-calendar.mjs';
import { createWorkbenchServices } from './src/shell/workbench-services.mjs';
import { emptyCourseTable, defaultCourseSchedule } from './src/features/courses/course-service.mjs';
import { createPageMotion } from './src/ui/page-motion.mjs';
import { createPlanningUI } from './src/ui/planning-ui.mjs';
import { describeItem, describeExecutionSlot, completionDatesOnDate } from './src/features/tasks/planning.mjs';
import { createWorkspaceStorage, readWorkspaceBackup } from './src/workspace/workspace-format.mjs';
import { applyAppearance, readAppearance, courseColors } from './src/ui/appearance.mjs';
import { createAppearanceUI } from './src/ui/appearance-ui.mjs';
import { createDesktopDesign } from './src/ui/desktop-design.mjs';
import { createSkeletonRuntime } from './src/shell/skeleton-runtime.mjs';
import { createSkeletonUI } from './src/ui/skeleton-ui.mjs';
import { skeletonKey } from './src/shell/skeleton.mjs';
import { loomDestinations } from './src/shell/loom/loom-catalog.mjs';
import { createScheduleEditor } from './src/ui/schedule-ui.mjs';
import { readModules, isModuleEnabled, isModuleAvailable } from './src/plugins/modules.mjs';
import { createModulesUI } from './src/ui/modules-ui.mjs';
import { createCourseOverlay } from './src/features/courses/course-overlay.mjs';
import { paletteForCourse } from './src/features/courses/course-colors.mjs';
import { groupCourseIntervals } from './src/features/courses/course-layout.mjs';
import { createCourseFormControls } from './src/features/courses/course-editor.mjs';
import { createCalendarUI } from './src/ui/calendar-ui.mjs';
import { createChatMonitorUI } from './src/ui/chat-monitor-ui.mjs';
import { createObjectUI } from './src/ui/object-view-ui.mjs';
import { escapeHtml } from './src/ui/ui-text.mjs';
import { createWorkbenchHost } from './src/shell/workbench-host.mjs';
import { createJournalFeature } from './src/features/notes/journal-feature.mjs';
import { createSearchUI } from './src/ui/search-ui.mjs';
(async () => {
  let workspace;
  try { workspace = await createWorkspaceStorage(localStorage, window.jeeWeaveDesktop); }
  catch (error) {
    document.querySelector('.main').replaceChildren();
    const message = document.createElement('p'); message.className = 'desktop-form-error'; message.setAttribute('role', 'alert');
    message.textContent = `无法载入本地数据：${error.message} 原文件未覆盖。请保留 data 文件夹后重试，必要时使用 workspace.previous.json 恢复。`;
    document.querySelector('.main').append(message); return;
  }
  let modulePreferences = readModules(workspace.storage);
  const enabled = id => isModuleAvailable(id) && isModuleEnabled(modulePreferences, id);
  const host = createWorkbenchHost({ enabled, onError: error => feedback(error.message, 'error') });
  const runtime = createWorkbenchServices({host,workspace,bridge:window.jeeWeaveDesktop,enabled,onError:error=>feedback(error.message,'error')});
  const workspaceApi = host.client('workspace'), storage = workspaceApi.preferenceStorage();
  const courseService = host.client('courses');
  const bind = id => runtime.bindings(id);
  const listen = (target,...args) => {
    if (!target) return;
    const owner = target.closest?.('[data-workbench-owner]')?.dataset.workbenchOwner || 'workspace';
    return bind(owner).listen(target,...args);
  };
  let journalFeature;
  const subviewMotion = createPageMotion(undefined, 'desktop-subview-change');
  let developerMode = workspaceApi.developerMode();
  applyAppearance(readAppearance(storage), document.documentElement);
  applyReading(normalizeReading(JSON.parse(storage.getItem(readingKey)||'null')), document.documentElement);
  const main = document.querySelector('.main');
  const sidebar = document.querySelector('.sidebar');
  const navGroupFor = id => document.querySelector(`[data-nav-group="${id}"]`);
  const addNav = (id, title, icon, group = 'record') => {
    const existing = document.querySelector(`.nav [data-view="${id}"]`);
    if (existing) return existing;
    const target = navGroupFor(group)?.querySelector('.nav');
    if (!target) return null;
    const button = document.createElement('button');
    button.dataset.view = id;
    button.title = title; button.setAttribute('aria-label', title);
    const mark = document.createElement('span'); mark.className = 'nav-icon'; mark.textContent = icon;
    const label = document.createElement('span'); label.className = 'desktop-nav-label'; label.textContent = title;
    button.append(mark, label); target.append(button);
    return button;
  };
  addNav('objects', '对象视图 Beta', '', 'record'); addNav('calendar', '日历', '', 'now'); addNav('settings', '设置', '⚙', 'system');
  addNav('web-capture', '网页采集', '', 'record');
  if (isModuleAvailable('chat-monitor')) addNav('chat-monitor', '群消息', '', 'help');
  const icon = designIcon;
  const groupNames = { now: '此刻', record: '记录', help: '助手', system: '系统', more: '新装' };
  const updateNavEdges = () => {
    const horizontal = ['top', 'dock', 'island'].includes(document.documentElement.dataset.workspaceLayout);
    if (!horizontal) { sidebar.classList.remove('is-nav-back', 'is-nav-more'); return; }
    const left = sidebar.scrollLeft;
    sidebar.classList.toggle('is-nav-back', left > 2);
    sidebar.classList.toggle('is-nav-more', sidebar.scrollWidth - sidebar.clientWidth - left > 2);
  };
  // 工作台也读同一份插件目录：组、线色和后装页都由注册状态生成，新增插件不必再改侧栏。
  function syncNav() {
    const entries = loomDestinations(modulePreferences, host.inventory());
    const more = navGroupFor('more')?.querySelector('.nav');
    for (const entry of entries) {
      let button = document.querySelector(`.nav [data-view="${CSS.escape(entry.id)}"]`);
      if (!button && entry.group === 'more') {
        button = addNav(entry.id, entry.name, '', 'more');
        if (button) { button.dataset.pluginPage = ''; button.querySelector('.nav-icon').innerHTML = designIcon('tasks'); }
      }
      if (!button) continue;
      const groupNav = navGroupFor(entry.group)?.querySelector('.nav');
      if (groupNav && button.parentElement !== groupNav) groupNav.append(button);
      if (entry.plugin) {
        let dot = button.querySelector('.nav-thread');
        if (!dot) { dot = document.createElement('span'); dot.className = 'nav-thread'; dot.setAttribute('aria-hidden', 'true'); button.prepend(dot); }
        dot.style.setProperty('--thread', `var(${entry.thread})`);
      } else button.querySelector('.nav-thread')?.remove();
    }
    if (more) {
      const extra = entries.filter(entry => entry.group === 'more');
      for (const button of [...more.querySelectorAll('[data-view]')]) {
        if (!extra.some(entry => entry.id === button.dataset.view)) button.remove();
      }
    }
    for (const id of ['home', 'now', 'record', 'help', 'system', 'more']) {
      const group = navGroupFor(id); if (!group) continue;
      const visible = [...group.querySelectorAll('[data-view]')].filter(button => !button.hidden);
      group.hidden = visible.length === 0;
      if (id === 'home') continue;
      const label = group.querySelector('.nav-title'); if (!label) continue;
      const count = document.createElement('span'); count.className = 'nav-count'; count.textContent = String(visible.length);
      label.replaceChildren(document.createTextNode(groupNames[id]), count);
    }
    updateNavEdges();
  }
  listen(sidebar, 'scroll', updateNavEdges, { passive: true });
  listen(sidebar, 'wheel', event => {
    if (!['top', 'dock', 'island'].includes(document.documentElement.dataset.workspaceLayout)) return;
    if (sidebar.scrollWidth <= sidebar.clientWidth + 1) return;
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const before = sidebar.scrollLeft;
    sidebar.scrollLeft += event.deltaY;
    if (sidebar.scrollLeft !== before) event.preventDefault();
  }, { passive: false });
  const navResize = new ResizeObserver(updateNavEdges); navResize.observe(sidebar);
  bind('workspace').onStop(() => navResize.disconnect());
  listen(window, 'resize', updateNavEdges);
  const searchUI = createSearchUI({ host, bindings: bind('workspace'), openRecord: ref => host.client('records').open(ref), feedback: (...args) => feedback(...args) });
  const sidebarTools = document.createElement('div'); sidebarTools.className = 'desktop-sidebar-tools';
  const toolIcon = path => `<svg class="desktop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">${path}</svg>`;
  sidebarTools.innerHTML = `<button type="button" id="desktop-sidebar-toggle" aria-label="收起侧栏" aria-expanded="true" title="收起 / 展开侧栏">${toolIcon('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>')}</button><button type="button" id="desktop-search-open" title="查找与整理（Ctrl+K）">${toolIcon('<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>')}<span class="desktop-nav-label">查找与整理</span><kbd>Ctrl K</kbd></button>`;
  document.querySelector('.brand').after(sidebarTools);
  listen(sidebarTools.querySelector('#desktop-search-open'), 'click', searchUI.open);
  // 侧栏收起沿 Qoder 的做法：整条滑出左边直到关闭，不再缩成图标栏；左侧留一枚展开签。
  const sidebarToggle = sidebarTools.querySelector('#desktop-sidebar-toggle');
  const sidebarReopen = document.createElement('button');
  sidebarReopen.type = 'button'; sidebarReopen.id = 'desktop-sidebar-open'; sidebarReopen.className = 'sidebar-reopen';
  sidebarReopen.setAttribute('aria-label', '展开侧栏'); sidebarReopen.title = '展开侧栏';
  sidebarReopen.innerHTML = toolIcon('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path d="m13 9 3 3-3 3"/>');
  main.prepend(sidebarReopen);
  const setSidebarClosed = closed => {
    document.querySelector('.shell').classList.toggle('is-sidebar-closed', closed);
    sidebar.inert = closed;
    sidebarToggle.setAttribute('aria-expanded', String(!closed)); sidebarToggle.setAttribute('aria-label', closed ? '展开侧栏' : '收起侧栏');
    (closed ? sidebarReopen : sidebarToggle).focus({ preventScroll: true });
  };
  listen(sidebarToggle, 'click', () => setSidebarClosed(!document.querySelector('.shell').classList.contains('is-sidebar-closed')));
  listen(sidebarReopen, 'click', () => setSidebarClosed(false));
  document.querySelectorAll('.nav [data-view] .nav-icon').forEach(mark => { mark.innerHTML = icon(mark.parentElement.dataset.view === 'overview' ? 'home' : mark.parentElement.dataset.view); });
  document.querySelectorAll('.nav [data-view]').forEach(button => { button.title = button.textContent.trim(); button.setAttribute('aria-label', button.textContent.trim()); for (const node of [...button.childNodes]) if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) { const label = document.createElement('span'); label.className = 'desktop-nav-label'; node.replaceWith(label); label.textContent = node.textContent; } });
  const dayNames = ['一', '二', '三', '四', '五', '六', '日'];

  const coursePanel = document.createElement('section');
  coursePanel.className = 'desktop-course-panel';
  coursePanel.hidden = true;
  coursePanel.innerHTML = `
    <div class="intro desktop-page-head"><div><h1>课程表</h1></div></div>
    <header class="desktop-course-page-head">
      <div class="desktop-course-heading"><button id="desktop-manage-timetable" type="button" title="管理和切换课表"><span id="desktop-timetable-name"></span><span aria-hidden="true">⌄</span></button><p id="desktop-course-summary"></p></div>
      <div class="desktop-course-actions"><div><button id="desktop-add-course" type="button" class="secondary icon-button" aria-label="添加课程" title="添加课程">${icon('plus')}</button><button id="desktop-open-course-settings" type="button" class="secondary" aria-expanded="false" aria-controls="desktop-course-settings">${icon('settings')}课表设置</button></div><small id="desktop-week-dates"></small></div>
    </header>
    <div id="desktop-course-notice" class="desktop-course-notice" hidden><span class="desktop-notice-dot" aria-hidden="true"></span><p id="desktop-course-feedback" role="status" aria-live="polite" aria-atomic="true"></p><button type="button" id="desktop-dismiss-notice" class="icon-button" aria-label="关闭操作提示">${icon('close')}</button></div>
    <section class="panel desktop-timetable-panel">
      <h2 id="desktop-timetable-title" class="sr-only">本周课表</h2>
      <div class="desktop-timetable-controls"><div class="desktop-view-switch"><button type="button" class="active" aria-pressed="true" data-course-view="week">周视图</button><button type="button" aria-pressed="false" data-course-view="day">日视图</button></div><label id="desktop-course-day-label" hidden>星期<select id="desktop-course-day">${dayNames.map((day, index) => `<option value="${index + 1}">周${day}</option>`).join('')}</select></label><span class="desktop-timetable-hint">点星期查看单日 · 点空白格添加课程</span><div class="desktop-week-options"><span id="desktop-timetable-count">暂无课程</span><label><span class="sr-only">查看周次</span><select id="desktop-course-week" aria-label="查看周次"></select></label><button id="desktop-load-demo" type="button" class="secondary">载入示例课表</button></div></div>
      <div id="desktop-timetable-empty" class="empty"><strong id="desktop-empty-title">这张课表还没有课程</strong><p id="desktop-empty-copy">导入教务课表或 CSV，或手动添加第一门课程。</p><div class="desktop-empty-actions"><button id="desktop-empty-import" type="button" class="primary">${icon('download')}导入课程</button><button id="desktop-empty-add" type="button" class="secondary">${icon('plus')}手动添加</button></div></div>
      <div id="desktop-timetable-scroll" class="desktop-timetable-scroll" hidden>
        <div id="desktop-timetable" class="desktop-timetable"></div>
      </div>
      <details id="desktop-unplaced-courses" class="desktop-unplaced-courses" hidden><summary id="desktop-unplaced-count">待安排课程</summary><p class="desktop-section-copy">学校未提供星期和节次，按原文保留，不计入每周网格。</p><div id="desktop-unplaced-list" class="desktop-list"></div></details>
    </section>
    <form id="desktop-course-editor" class="panel desktop-course-editor" hidden>
      <div class="panel-head"><h2 id="desktop-course-editor-title">添加课程</h2><button id="desktop-close-editor" type="button" class="icon-button" aria-label="关闭课程编辑">${icon('close')}</button></div>
      <div class="desktop-course-form-grid"><label>课程名称<input name="title" required placeholder="例如：高等数学" /></label><label>教师<input name="teacher" placeholder="可选" /></label><label>地点<input name="location" placeholder="可选" /></label><label>星期<select name="weekday">${dayNames.map((day, index) => `<option value="${index + 1}">周${day}</option>`).join('')}</select></label><label>开始节次<input name="periodStart" type="number" min="1" max="20" value="1" required /></label><label>结束节次<input name="periodEnd" type="number" min="1" max="20" value="2" required /></label><label class="wide">周次<input name="weeksText" placeholder="例如 1-16 或 1-16单" /></label></div>
      <div class="desktop-course-editor-actions"><button type="button" class="secondary" id="desktop-adjust-course" hidden>调整 / 停课这一次</button><button id="desktop-delete-course" type="button" class="secondary danger-button" hidden>删除课程</button><button id="desktop-cancel-course" type="button" class="secondary">取消</button><button type="submit" class="primary">保存课程</button></div>
    </form>
    <section id="desktop-course-settings" class="panel desktop-course-settings" hidden>
      <div class="panel-head"><div><h2 id="desktop-course-settings-title">课表设置</h2><p>管理当前课表和课程资料</p></div><button id="desktop-close-course-settings" type="button" class="icon-button" aria-label="收起课表设置" title="收起课表设置">${icon('close')}</button></div>
      <div class="desktop-settings-tabs" role="tablist" aria-label="课表设置分类">
        <button id="desktop-tab-semester" type="button" role="tab" data-settings-tab="semester" aria-selected="true" aria-controls="desktop-settings-semester">课表管理</button>
        <button id="desktop-open-import" type="button" role="tab" data-settings-tab="import" aria-selected="false" aria-expanded="false" aria-controls="desktop-course-import" tabindex="-1">导入 / 导出</button>
        <button id="desktop-open-batch" type="button" role="tab" data-settings-tab="batch" aria-selected="false" aria-expanded="false" aria-controls="desktop-course-batch" tabindex="-1">批量编辑</button>
        <button id="desktop-tab-schedule" type="button" role="tab" data-settings-tab="schedule" aria-selected="false" aria-controls="desktop-settings-schedule" tabindex="-1">作息时间</button>
        <button id="desktop-tab-display" type="button" role="tab" data-settings-tab="display" aria-selected="false" aria-controls="desktop-settings-display" tabindex="-1">课表显示</button>
      </div>
      <section id="desktop-settings-semester" class="desktop-settings-pane" role="tabpanel" aria-labelledby="desktop-tab-semester" data-settings-pane="semester">
        <div class="desktop-semester-switch"><label>当前课表<select id="desktop-semester-select"></select></label><button id="desktop-new-semester" type="button" class="secondary">${icon('plus')}新建课表</button></div>
        <form id="desktop-new-semester-form" class="desktop-settings-form desktop-inline-form" hidden><label>新课表名称<input name="name" required maxlength="60" /></label><label>第 1 周周一<input name="startDate" type="date" required /></label><label>总周数<input name="totalWeeks" type="number" min="1" max="30" value="20" required /></label><div class="desktop-form-actions"><button id="desktop-cancel-new-semester" type="button" class="secondary">取消</button><button type="submit" class="primary">创建课表</button></div></form>
        <form id="desktop-semester-form" class="desktop-settings-form"><label>课表名称<input name="name" placeholder="例如：2026 春季学期" /></label><label>开学日（第 1 周周一）<input name="startDate" type="date" /></label><label>总周数<input name="totalWeeks" type="number" min="1" max="30" /></label><div class="desktop-form-actions"><button type="submit" class="primary">保存课表信息</button></div></form>
        <div class="desktop-danger-zone"><span>删除当前课表及其中的课程</span><button id="desktop-delete-semester" type="button" class="secondary danger-button">删除课表</button></div>
        <div id="desktop-delete-semester-confirm" class="desktop-delete-confirm" hidden><p id="desktop-delete-semester-copy"></p><div class="desktop-form-actions"><button id="desktop-cancel-delete-semester" type="button" class="secondary">取消</button><button id="desktop-confirm-delete-semester" type="button" class="primary danger-button">确认删除课表和课程</button></div></div>
      </section>
      <section id="desktop-settings-schedule" class="desktop-settings-pane desktop-period-settings" role="tabpanel" aria-labelledby="desktop-tab-schedule" data-settings-pane="schedule" hidden><div class="desktop-section-head"><div><h3>作息时间</h3><p>独立保存到当前课表</p></div><button id="desktop-reset-schedule" type="button" class="secondary">恢复默认 12 节</button></div><div id="desktop-period-list"></div><div class="desktop-form-actions"><button id="desktop-save-schedule" type="button" class="primary">保存作息时间</button></div></section>
      <section id="desktop-settings-display" class="desktop-settings-pane" role="tabpanel" aria-labelledby="desktop-tab-display" data-settings-pane="display" hidden></section>
    </section>
    <section id="desktop-course-batch" class="desktop-settings-pane desktop-course-batch" role="tabpanel" aria-labelledby="desktop-open-batch" data-settings-pane="batch" hidden>
      <div class="desktop-section-head"><h3>批量编辑课程</h3></div>
      <p class="desktop-course-settings-note">批量修改名称、教师、地点、星期、起止节次和周次；保存全部时一次写入，取消不修改。</p>
      <div id="desktop-batch-list" class="desktop-batch-list"></div>
      <div class="desktop-form-actions"><button id="desktop-save-batch" type="button" class="primary">保存批量修改</button></div>
    </section>
    <section id="desktop-course-import" class="desktop-settings-pane desktop-course-import" role="tabpanel" aria-labelledby="desktop-open-import" data-settings-pane="import" hidden>
      <div class="desktop-school-import">
      <div class="desktop-section-head"><div><h3>从教务系统导入</h3><p>默认：南邮（南京邮电大学） · WebVPN 登录后读取课表</p></div></div>
      <ol class="desktop-import-steps"><li>登录 WebVPN</li><li>进入教务系统，查询课表</li><li>回到几微，抓取并导入</li></ol>
      <div class="course-toolbar"><button id="desktop-open-portal" type="button" class="secondary">${icon('login')}打开 WebVPN 登录</button><button id="desktop-capture-course" type="button" class="primary">${icon('download')}抓取并导入</button></div>
      <details class="desktop-portal-address"><summary>更换教务地址</summary><label>登录入口<input id="desktop-portal-url" value="https://vpn.njupt.edu.cn:8443/http/webvpn85b2e3dcbef5577474e4a553381b9cce/user-login/?service=B60EAE060CDD93DC0476DA6768632F86" aria-label="教务系统网址" placeholder="WebVPN 身份认证或教务系统网址" /></label></details>
      <p id="desktop-course-message" class="desktop-course-message">请在教务窗口完成必要的 VPN 和身份认证登录，再打开个人课表列表视图。</p>
      <p class="desktop-section-copy">导入后请在“作息时间”核对本校上课时间，并在“课表管理”核对第 1 周周一；这些信息不会根据课程节次自动推算。</p>
      </div><p id="desktop-school-import-disabled" class="desktop-section-copy" hidden>教务导入已关闭，可在插件管理中开启；CSV 导入仍可使用。</p>
      <div class="desktop-file-transfer"><div><h3>课程文件</h3><p>CSV / ICS 先预览再导入；ICS 按实际课次导出，包含单次调整结果。</p></div><div class="desktop-button-row"><button id="desktop-import-csv" type="button" class="secondary">${icon('upload')}导入 CSV / ICS</button><button id="desktop-export-ics" type="button" class="secondary">导出到日历（ICS）</button><button id="desktop-export-csv" type="button" class="secondary">${icon('download')}导出 CSV</button></div><input id="desktop-csv-file" type="file" accept=".csv,.ics,text/csv,text/calendar" hidden /></div>
      <div id="desktop-course-result" class="desktop-course-result" hidden>
        <div class="panel-head"><h2>本次解析</h2><span id="desktop-course-count"></span></div>
        <div id="desktop-course-list" class="desktop-course-list"></div>
        <details id="desktop-original-source" class="desktop-original-source" hidden>
          <summary>查看原始课表页面</summary>
          <iframe id="desktop-original-frame" title="原始课表页面" sandbox></iframe>
        </details>
        <details id="desktop-debug-source" class="desktop-debug-source" hidden>
          <summary>调试：查看原始抓取文本</summary>
          <pre id="desktop-debug-text"></pre>
        </details>
      </div>
    </section>`;
  main.append(coursePanel);
  // 弹层公共化后课表设置与课程表单会被搬进 main 上的 dialog，页面内查不到时退回整个文档再找一次。
  const courseNode = sel => coursePanel.querySelector(sel) || document.querySelector(sel);
  // 经纬下旧课表页整页隐藏，只有真正可见的入口才配当回焦目标；否则交给弹层记住点击处。
  const visibleNode = node => node?.getClientRects().length ? node : undefined;

  const todayPanel = document.createElement('section');
  todayPanel.className = 'desktop-page-panel';
  todayPanel.hidden = true;
  todayPanel.innerHTML = `<div class="intro desktop-page-head"><div><h1 style="font-size:24px">今天</h1><p>先看今天的课程、截止和执行安排，其余事项按需查看。</p></div><button type="button" class="secondary" id="desktop-today-other-open" aria-haspopup="dialog" aria-expanded="false">其他待处理事项</button></div><section class="panel"><div class="panel-head"><h2 id="desktop-today-date">今天</h2><span id="desktop-today-count"></span></div><div id="desktop-today-list" class="desktop-list"></div></section>`;
  const plansPanel = document.createElement('section');
  plansPanel.className = 'desktop-page-panel';
  plansPanel.hidden = true;
  const settingsPanel = document.createElement('section');
  settingsPanel.className = 'desktop-page-panel';
  settingsPanel.hidden = true;
  settingsPanel.innerHTML = `<div class="intro desktop-page-head"><div><h1 style="font-size:24px">设置</h1><p>管理桌面端的外观和本地数据。</p></div></div><section class="panel desktop-settings-panel"><section class="desktop-settings-section"><h2>数据迁移与备份</h2><p>换版本或换电脑：在旧版导出迁移包，到新版选择导入。原文与业务资料一起转移；旧版 JSON 和 data 文件夹也可读取。</p><p id="desktop-data-path" class="desktop-data-path"></p><div class="desktop-button-row"><button id="desktop-open-data-folder" type="button" class="secondary">打开数据文件夹</button><button id="desktop-export-data" type="button" class="secondary">导出迁移包</button><button id="desktop-import-data" type="button" class="secondary">导入迁移包 / JSON</button><input id="desktop-data-file" type="file" accept=".json,application/json" hidden /></div><p>新版迁移包包含课程、事项、笔记、对象、设置、原文及提醒。登录状态和API密钥需在设备上单独配置；旧客户端可能无法读取新版包。</p><div id="desktop-restore-preview" class="desktop-restore-preview" hidden><p id="desktop-restore-summary"></p><p>确认后替换当前业务数据；桌面端会先单独备份，网页版请提前导出迁移包。取消不会修改资料。</p><div class="desktop-button-row"><button id="desktop-cancel-restore" type="button" class="secondary">取消</button><button id="desktop-confirm-restore" type="button" class="primary">备份当前数据并导入</button></div></div></section><section class="desktop-settings-section"><h2>开发者模式</h2><label class="desktop-developer-toggle"><input id="desktop-developer-mode" type="checkbox" aria-describedby="desktop-developer-copy" /><span>启用开发者模式</span></label><p id="desktop-developer-copy">开启后在这里显示示例导入与清空数据，并可查看教务抓取原文。关闭只隐藏入口，不会删除已导入的示例。</p></section></section>`;
  main.append(todayPanel, plansPanel, settingsPanel);
  const pluginsPanel = document.createElement('section'); pluginsPanel.className = 'desktop-page-panel'; pluginsPanel.hidden = true; main.append(pluginsPanel);

  const webCapture = document.querySelector('.capture-panel');
  webCapture.className = 'desktop-page-panel capture-panel';
  webCapture.innerHTML = `
    <div class="intro desktop-page-head"><div><h1 style="font-size:24px">网页采集</h1><p>读取公开网页，整理重点，并把确认后的行动加入待办。</p></div></div>
    <section class="panel desktop-web-entry"><form id="desktop-web-form" class="collect-box"><label class="sr-only" for="collect-url">公开网页地址</label><input id="collect-url" type="url" required placeholder="粘贴通知或文章的网址，例如 https://example.com" /><button id="collect-submit" type="submit" class="primary">${icon('download')}抓取并整理</button></form><p class="desktop-web-hint">公开静态网页 · 在本机整理 · 原文单独保存</p><p id="collect-status" class="desktop-web-status" role="status" aria-live="polite"></p></section>
    <div class="desktop-web-workspace"><aside class="panel desktop-web-history"><div class="panel-head"><h2>已采集网页</h2><span id="desktop-web-total"></span></div><div id="desktop-web-history"></div></aside>
    <section id="collect-result" class="panel desktop-web-detail" hidden><div class="panel-head"><div><h2 id="collect-title"></h2><p id="collect-source"></p></div><span id="desktop-web-example" class="tag" hidden>示例</span></div>
      <div class="desktop-web-body"><section><h3>重点信息</h3><ul id="collect-highlights" class="desktop-web-highlights"></ul></section><section><div class="desktop-section-head"><h3>行动草稿</h3><span>本地规则识别，确认后加入待办</span></div><div id="collect-drafts"></div></section>
      <details class="desktop-web-original"><summary>查看原文与来源链接</summary><pre id="collect-preview"></pre><div id="collect-links"></div><p id="collect-path"></p><button id="collect-folder" type="button" class="secondary">打开原文保存目录</button></details></div>
    </section><section id="desktop-web-empty" class="panel empty"><strong>把网页整理成下一步</strong><p>粘贴公开网页地址，或导入示例查看重点、草稿和确认流程。</p></section></div>`;
  const overviewPanel = document.querySelector('#view-overview');
  overviewPanel.className = 'desktop-page-panel';
  overviewPanel.innerHTML = `<div class="intro desktop-page-head"><div><h1 style="font-size:24px">总览</h1><p>查看本地内容，继续整理待确认的网页行动。</p></div></div><div class="grid"><section class="panel"><div class="panel-head"><h2>待确认的网页行动</h2><button type="button" class="secondary" data-view="web-capture">继续整理</button></div><div id="desktop-overview-drafts" class="desktop-list"></div></section><section class="panel"><div class="panel-head"><h2>本地工作区</h2></div><div id="desktop-overview-summary" class="desktop-list"></div></section></div>`;
  coursePanel.dataset.workbenchOwner='courses'; todayPanel.dataset.workbenchOwner='today'; plansPanel.dataset.workbenchOwner='items'; settingsPanel.dataset.workbenchOwner='settings'; pluginsPanel.dataset.workbenchOwner='plugins'; webCapture.dataset.workbenchOwner='web-capture';
  courseNode('.desktop-school-import').dataset.workbenchOwner='course-import';
  const planningUI = createPlanningUI({ bindings:bind('items'), plansPanel, items: host.client('items'), enabled, onScheduled:ref=>{todayExpanded.add(JSON.stringify([ref.collection,ref.id]));queueMicrotask(()=>{if(!todayPanel.hidden)todayPanel.querySelector(`[data-today-item="${CSS.escape(ref.id)}"][data-kind="${ref.collection}"] summary`)?.focus();});}, onOpenSource:(ref,options)=>host.client('records').open(ref,options), feedback: (...args) => feedback(...args), onChange: () => { renderToday(); renderOverview(); calendarUI.refresh(); objectUI.render(); } });
  const { render: renderItems, resetEditors: resetPlanningEditors } = planningUI;
  const calendarPanel = document.createElement('section'); calendarPanel.dataset.workbenchOwner='calendar'; main.append(calendarPanel);
  const calendarUI = createCalendarUI({panel:calendarPanel,bindings:bind('calendar'),calendar:host.client('calendar'),items:host.client('items'),enabled,feedback:(...args)=>feedback(...args),onCourseAdjust:(id,date,table)=>host.run('courses.adjust',id,date,table),onCourseEdit:(id,date,table)=>host.run('courses.edit',id,date,table),onEdit:(kind,id)=>host.run('items.edit',kind,id),onAdd:(kind,date)=>host.run('items.edit',kind,null,date),onChange:()=>{renderItems();renderToday();renderOverview();}});
  const objectPanel=document.createElement('section');objectPanel.dataset.workbenchOwner='objects';main.append(objectPanel);
  const objectUI=createObjectUI({panel:objectPanel,main,objects:host.client('objects'),bindings:bind('objects'),enabled,onViewCalendar:(id,view)=>host.run('calendar.object',id,view),onViewCourseTable:ref=>{courseService.select(ref.containerId);host.navigate('courses');afterSemesterChange();},feedback:(...args)=>feedback(...args),onChange:()=>{renderItems();renderOverview();},onAddItem:id=>host.run('items.edit','task',null,undefined,'deadline',id),onAddNote:id=>host.run('notes.capture',{objectId:id}),onOpenRecord:ref=>host.run('records.open',ref)});  for (const [panel,scope] of [[overviewPanel,'overview'],[todayPanel,'today'],[plansPanel,'items'],[webCapture,'web']]) {
    const button=document.createElement('button'); button.type='button'; button.className='secondary'; button.dataset.loadExample=scope;
    button.id=`desktop-demo-${scope==='items'?'plans':scope}`; button.innerHTML=`${icon('download')}导入示例`;
    const head = panel.querySelector('.intro'), actions = document.createElement('div'); actions.className = 'desktop-page-actions';
    for (const action of [...head.children].filter(element => element.tagName === 'BUTTON')) actions.append(action);
    actions.append(button); head.append(actions);
  }
  courseNode('#desktop-load-demo').dataset.loadExample='courses';
  const sampleSection=document.createElement('section'); sampleSection.className='desktop-example-settings';
  sampleSection.innerHTML=`<h2>功能示例</h2><p>导入独立示例课表，以及计划、待办和网页整理示例。重复导入只补充缺失项，保留已有内容与完成状态。</p><button type="button" id="desktop-load-all-examples" class="secondary" data-load-example="all">${icon('download')}导入全部示例</button>`;
  // 示例导入和清空数据都属于开发者工具，收在开发者模式这一段里，不并列成设置首页的入口。
  const developerSection=settingsPanel.querySelector('#desktop-developer-mode').closest('.desktop-settings-section');
  developerSection.append(sampleSection);
  const resetSection=document.createElement('section');resetSection.className='desktop-settings-section desktop-reset-section';resetSection.hidden=true;
  resetSection.innerHTML='<h2>重置本地数据</h2><p>开发调试时恢复为空白状态，包含真实记录与示例。执行前会保留本地完整备份，应用随后重新启动。</p><button type="button" class="secondary danger-button" id="desktop-open-reset">清空所有数据</button>';
  developerSection.append(resetSection);
  const resetForm=document.createElement('form');resetForm.className='panel desktop-item-editor';resetForm.id='desktop-reset-form';resetForm.hidden=true;
  resetForm.innerHTML='<div class="panel-head"><h2 id="desktop-reset-title">清空所有本地数据</h2><button type="button" class="secondary" data-reset-close>关闭</button></div><div class="desktop-item-fields"><p class="wide desktop-section-copy">此操作会清空课程、待安排记录、事项、笔记及草稿、对象及关联、网页原文、登录状态、设置和缓存。应用会重启，开发者模式也会关闭。</p><p id="desktop-reset-summary" class="wide desktop-section-copy"></p><p class="wide desktop-section-copy">重启时先把旧数据移入 data/backups/before-clear-…/data，历史备份保留。恢复业务记录可使用其中的 workspace.json；恢复整个环境请先关闭应用，再恢复备份文件夹内容。</p><label class="desktop-checkbox-label"><input type="checkbox" id="desktop-reset-ack" required />我确认清空当前数据，并重新启动应用</label></div><p class="desktop-form-error" role="alert" hidden></p><div class="desktop-form-actions"><button type="button" class="secondary" data-reset-close>取消</button><button type="submit" class="primary danger-button" id="desktop-confirm-reset" disabled>备份、清空并重启</button></div>';
  settingsPanel.append(resetForm);
  let resetRevision=null;
  // 弹层挂到 .main：经纬下旧设置面板整段被隐藏，挂在它里面的清空弹层打不开。
  const resetOverlay=createCourseOverlay({bindings:bind('settings'),surface:main,main,panels:[resetForm],id:'desktop-reset-dialog',fitViewport:true,onClose:()=>{resetRevision=null;}});
  listen(resetSection.querySelector('button'),'click',()=>{
    if(!workspaceApi.developerMode()){feedback('请先开启开发者模式。');return;}
    const snapshot=workspaceApi.snapshot(),data=snapshot.data;resetRevision=snapshot.revision;resetForm.reset();resetForm.querySelector('[role=alert]').hidden=true;resetForm.querySelector('[type=submit]').disabled=true;
    resetForm.querySelector('#desktop-reset-summary').textContent=`当前共 ${data.timetables?.tables.length||0} 张课表、${data.tasks.length+data.plans.length} 项事项、${data.objectView?.objects.length||0} 个对象、${data.journal?.entries.length||0} 篇笔记、${data.webCaptures.length} 条网页记录（包括隐藏的示例）。`;
    resetOverlay.show(resetForm,{labelledBy:'desktop-reset-title',focus:resetForm.querySelector('[data-reset-close]')});
  });
  listen(resetForm.querySelector('#desktop-reset-ack'),'change',event=>{resetForm.querySelector('[type=submit]').disabled=!event.target.checked;});
  resetForm.querySelectorAll('[data-reset-close]').forEach(button=>listen(button,'click',()=>resetOverlay.close()));
  listen(resetForm,'submit',async event=>{
    event.preventDefault();const submit=resetForm.querySelector('[type=submit]'),error=resetForm.querySelector('[role=alert]');
    try{
      if(!workspaceApi.developerMode()||!resetForm.querySelector('#desktop-reset-ack').checked)throw Error('请先开启开发者模式并确认清空范围。');
      if(!workspaceApi.canReset())throw Error('此操作需要桌面主程序，请使用 apps/desktop/debug.cmd 启动。');
      submit.disabled=true;submit.setAttribute('aria-busy','true');
      const result=await workspaceApi.reset({confirmation:'清空所有数据',revision:resetRevision});
      if(!result.ok)throw Error(result.message);feedback(`正在重新启动，旧数据将备份至 ${result.backupPath}`,'success');
    }catch(e){error.textContent=e.message;error.hidden=false;submit.disabled=!resetForm.querySelector('#desktop-reset-ack').checked;submit.removeAttribute('aria-busy');}
  });
  const syncDeveloperMode = () => {
    document.querySelectorAll('[data-load-example], [data-chat-example]').forEach(button => { button.hidden = !developerMode; });
    sampleSection.hidden = !developerMode;
    resetSection.hidden = !developerMode;
    if(!developerMode)resetOverlay.close({restoreFocus:false});
    settingsPanel.querySelector('#desktop-developer-mode').checked = developerMode;
    document.querySelector('.brand-mark').title = developerMode ? '几微 · ZWeave · 开发者模式' : '几微 · ZWeave';
    webCapture.querySelector('#desktop-web-empty p').textContent = developerMode ? '粘贴公开网页地址，或导入示例查看重点、草稿和确认流程。' : '粘贴公开网页地址，查看重点、草稿和确认流程。';
    if (!developerMode) { const raw = courseNode('#desktop-debug-source'); raw.hidden = true; raw.open = false; courseNode('#desktop-debug-text').textContent = ''; }
  };
  syncDeveloperMode();
  listen(settingsPanel.querySelector('#desktop-developer-mode'),'change', event => {
    try { workspaceApi.setDeveloperMode(event.target.checked); developerMode = event.target.checked; syncDeveloperMode();afterSemesterChange();renderItems();renderToday();renderOverview();renderWebCollection();calendarUI.refresh();objectUI.render(); host.emit('workspace:changed'); feedback(developerMode ? '开发者模式已开启，示例与导入入口已显示。' : '开发者模式已关闭，示例已隐藏；原示例数据仍保留。', 'success'); }
    catch (error) { syncDeveloperMode(); feedback(error.message, 'error'); }
  });
  const courseImport = courseNode('#desktop-course-import');
  const courseSettings = courseNode('#desktop-course-settings');
  const courseBatch = courseNode('#desktop-course-batch');
  courseSettings.append(courseImport, courseBatch);
  const weekSection = document.createElement('div'); weekSection.className = 'desktop-week-toolbar'; weekSection.setAttribute('aria-label', '课表周次导航');
  weekSection.innerHTML = `<div class="desktop-week-navigation"><button id="desktop-prev-week" type="button" class="icon-button" aria-label="上一周">${icon('left')}</button><button id="desktop-current-week" type="button" class="desktop-week-title" aria-label="回到本周" title="点击回到本周"><strong id="desktop-week-label"></strong><small id="desktop-week-position"></small></button><button id="desktop-next-week" type="button" class="icon-button" aria-label="下一周">${icon('right')}</button></div>`;
  courseNode('.desktop-course-actions').before(weekSection);
  const notice = courseNode('#desktop-course-notice');
  const timetablePanel = courseNode('.desktop-timetable-panel');
  timetablePanel.prepend(courseNode('.desktop-course-page-head'));
  const courseOverlay = createCourseOverlay({ bindings:bind('courses'), surface: main, main, boundsElement: () => document.documentElement.dataset.workspaceSkeleton === 'loom' ? main : timetablePanel, panels: [courseSettings, courseNode('#desktop-course-editor')], onClose: () => { courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', 'false'); } });
  const setCourseSettingsOpen = (open, focus = false) => {
    if (open) notice.hidden = true;
    if (open) courseOverlay.show(courseSettings, { labelledBy: 'desktop-course-settings-title', focus: focus ? courseSettings.querySelector('[role="tab"][aria-selected="true"]') : courseSettings.querySelector('#desktop-close-course-settings'), returnFocus: visibleNode(courseNode('#desktop-open-course-settings')) });
    else if (courseOverlay.activePanel === courseSettings) courseOverlay.close();
    courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', String(open));
  };
  main.append(notice);
  let noticeTimer;
  const setLoomFeedback = text => {
    const status=document.querySelector('.loom-feedback');if(!status)return;
    const surface=status.closest('.loom-surface'),scroll=surface?.scrollTop;
    status.textContent=text;void status.offsetHeight;if(surface)surface.scrollTop=scroll;
  };
  const feedback = (text, tone = 'info') => {
    clearTimeout(noticeTimer);
    notice.hidden = false;
    notice.dataset.tone = tone;
    notice.querySelector('#desktop-course-feedback').textContent = text;
    if (document.documentElement.dataset.workspaceSkeleton === 'loom') {
      setLoomFeedback(text);
    }
    courseOverlay.feedback(text, tone);
    if (tone !== 'error') noticeTimer = setTimeout(() => { notice.hidden = true;const status=document.querySelector('.loom-feedback');if(status?.textContent===text)setLoomFeedback(''); }, 4500);
  };
  listen(notice.querySelector('#desktop-dismiss-notice'),'click', () => { notice.hidden = true; });
  const resetCourseSubpanels = () => {
    if (courseOverlay.activePanel?.id === 'desktop-course-editor') courseOverlay.close({ restoreFocus: false });
    setSettingsPane('semester');
    courseNode('#desktop-course-editor').hidden = true;
    courseNode('#desktop-new-semester-form').hidden = true;
    courseNode('#desktop-delete-semester-confirm').hidden = true;
    courseNode('#desktop-course-result').hidden = true;
    courseNode('#desktop-original-frame').srcdoc = '';
    courseNode('#desktop-debug-text').textContent = '';
  };
  const setSettingsPane = key => {
    courseSettings.parentElement.scrollTop = 0;
    courseOverlay.clearFeedback(); notice.hidden = true;
    courseSettings.querySelectorAll('[data-settings-pane]').forEach(pane => { pane.hidden = pane.dataset.settingsPane !== key; });
    courseSettings.querySelectorAll('[data-settings-tab]').forEach(tab => {
      const selected = tab.dataset.settingsTab === key;
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
      if (tab.hasAttribute('aria-expanded')) tab.setAttribute('aria-expanded', String(selected));
    });
    if (key === 'batch') renderBatchEditor();
    subviewMotion(courseSettings.querySelector(`[data-settings-pane="${key}"]`));
  };
  const setActive = (id) => {
    let active = null;
    document.querySelectorAll('.nav button').forEach(item => {
      item.classList.toggle('active', item.dataset.view === id);
      if (item.dataset.view === id) { item.setAttribute('aria-current', 'page'); active = item; }
      else item.removeAttribute('aria-current');
    });
    if (active && !active.hidden) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const hideBaseViews = () => {
    resetOverlay.close({restoreFocus:false});
    resetPlanningEditors();
    courseTools.close();
    courseOverlay.close({ restoreFocus: false });
    notice.hidden = true;
    courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', 'false');
    document.querySelector('#view-overview')?.classList.add('hidden');
    document.querySelector('#view-detail')?.classList.add('hidden');
    if (webCapture) webCapture.hidden = true;
    coursePanel.hidden = true;
    resetCourseSubpanels();
    setCourseSettingsOpen(false);
    if (courseBatch) courseBatch.hidden = true;
    todayPanel.hidden = true;
    document.querySelectorAll('[data-plugin-page]').forEach(page=>{page.hidden=true;});
    plansPanel.hidden = true;
    settingsPanel.hidden = true;
    pluginsPanel.hidden = true;
    calendarPanel.hidden = true;
    objectPanel.hidden = true; objectUI.hide();
    document.querySelector('.desktop-chat-panel')?.setAttribute('hidden', '');
    journalFeature?.close();
    document.querySelector('#view-journal')?.setAttribute('hidden', '');
  };

  const coursePalette = course => courseColors(paletteForCourse(course), readAppearance(storage));

  const loadSemesters = () => enabled('courses') ? courseService.list() : [];
  const currentSemester = () => enabled('courses') ? courseService.current() : emptyCourseTable();
  const loadCourses = () => currentSemester().courses;
  const timetable = courseNode('#desktop-timetable');
  const timetableScroll = courseNode('#desktop-timetable-scroll');
  const timetableEmpty = courseNode('#desktop-timetable-empty');
  const timetableCount = courseNode('#desktop-timetable-count');
  const courseWeek = courseNode('#desktop-course-week');
  const courseDay = courseNode('#desktop-course-day');
  const courseDayLabel = courseNode('#desktop-course-day-label');
  let courseViewMode = 'week';
  const thisWeek = () => {
    const semester = currentSemester();
    return semester.startDate ? Math.max(1, Math.min(semester.totalWeeks, calendar.currentWeek(semester, calendar.today()))) : 1;
  };
  let selectedWeek = thisWeek();
  let selectedDay = new Date().getDay() || 7;
  const renderWeekControls = () => {
    const semester = currentSemester();
    const all = selectedWeek === 'all';
    const options = `<option value="all">全部周次</option>${Array.from({ length: semester.totalWeeks }, (_, index) => `<option value="${index + 1}">第 ${index + 1} 周</option>`).join('')}`;
    for (const select of [courseWeek]) {
      select.innerHTML = options; select.value = String(selectedWeek);
    }
    const actual = semester.startDate ? calendar.currentWeek(semester, calendar.today()) : null;
    const inTerm = actual !== null && actual >= 1 && actual <= semester.totalWeeks;
    courseNode('#desktop-week-position').textContent = !semester.startDate ? '未设开学日，默认第 1 周' : !inTerm ? `${actual < 1 ? '尚未开学' : '学期已结束'}` : !all && Number(selectedWeek) === actual ? '正在查看本周' : `当前为第 ${actual} 周`;
    courseNode('#desktop-week-dates').textContent = semester.startDate && !all ? `${calendar.dateForWeek(semester, Number(selectedWeek), 1)} — ${calendar.dateForWeek(semester, Number(selectedWeek), 7)}` : '';
    courseNode('#desktop-prev-week').disabled = !all && Number(selectedWeek) <= 1;
    courseNode('#desktop-next-week').disabled = !all && Number(selectedWeek) >= semester.totalWeeks;
    courseNode('#desktop-week-label').textContent = all ? '全部周次' : `第 ${selectedWeek} 周`;
  };
  const renderTimetable = (courses = []) => {
    if (!timetable || !timetableScroll || !timetableEmpty) return;
    const table = currentSemester();
    const weekCourses = selectedWeek === 'all' || !table.startDate
      ? (selectedWeek === 'all' ? courses : courses.filter(course => !(course.weeks || []).length || course.weeks.includes(Number(selectedWeek))))
      : projectCourseOccurrences({ ...table, courses }, { start: calendar.dateForWeek(table,Number(selectedWeek),1), end: calendar.dateForWeek(table,Number(selectedWeek),7) });
    const filteredCourses = courseViewMode === 'day' ? weekCourses.filter(course => Number(course.weekday) === selectedDay) : weekCourses;
    const visibleDays = courseViewMode === 'day' ? [selectedDay] : [1, 2, 3, 4, 5, 6, 7];
    if (!filteredCourses.length) {
      timetableEmpty.hidden = false;
      courseNode('#desktop-empty-title').textContent = courses.length ? (courseViewMode === 'day' ? `周${dayNames[selectedDay - 1]}没有课程` : '这一周没有课程') : '这张课表还没有课程';
      courseNode('#desktop-empty-copy').textContent = courses.length ? '可以切换其他周次，或点击空白格添加课程。' : '导入教务课表或 CSV，或手动添加第一门课程。';
      courseNode('#desktop-empty-import').hidden = courses.length > 0;
      courseNode('#desktop-empty-add').hidden = courses.length > 0;
    }
    const schedule = loadSchedule();
    const maxPeriod = Math.max(schedule.length, ...filteredCourses.map(course => Number(course.periodEnd) || Number(course.periodStart) || 1));
    const semester = currentSemester();
    const headers = visibleDays.map(day => {
      const fullDate = semester.startDate && selectedWeek !== 'all' ? calendar.dateForWeek(semester, Number(selectedWeek), day) : '';
      const isToday = fullDate === calendar.today();
      return `<button type="button" class="desktop-timetable-day${isToday ? ' is-today' : ''}" data-open-day="${day}" title="查看周${dayNames[day - 1]}的课程">周${dayNames[day - 1]}${isToday ? ' · 今天' : ''}<small>${fullDate.slice(5).replace('-', '/')}</small></button>`;
    }).join('');
    const labels = Array.from({ length: maxPeriod }, (_, index) => { const period = schedule.find(item => item.index === index + 1); return `<div class="desktop-timetable-period" style="grid-column:1;grid-row:${index+1}"><span>${index + 1}</span>${period ? `<small>${period.start}<br>${period.end}</small>` : ''}</div>`; }).join('');
    const columns = visibleDays.map((day, dayIndex) => {
      const dayCourses = filteredCourses.filter(course => Number(course.weekday) === day), column = dayIndex + 2;
      const isToday = semester.startDate && selectedWeek !== 'all' && calendar.dateForWeek(semester,Number(selectedWeek),day) === calendar.today();
      const slots = Array.from({ length: maxPeriod }, (_, index) => `<button type="button" class="desktop-timetable-slot${isToday?' is-today-column':''}" style="grid-column:${column};grid-row:${index+1}" data-add-day="${day}" data-add-period="${index + 1}" aria-label="周${dayNames[day - 1]}第 ${index + 1} 节添加课程" title="点击添加课程"><span>添加课程</span></button>`).join('');
      const blocks = groupCourseIntervals(dayCourses).map(group => {
        const cards = group.items.map(({ course, start, end, lane }) => {
          const weeks = course.weekText || (course.weeks || []).join('、') || '每周', palette = coursePalette(course);
          return `<button type="button" class="desktop-timetable-course ${course.status==='cancelled'||course.status==='moved'?'is-course-inactive':''}" data-course-id="${escapeHtml(course.id)}" data-original-date="${escapeHtml(course.originalDate||'')}" data-occurrence-status="${course.status||'normal'}" title="点击编辑课程或调整这一次" style="grid-column:${lane+1};grid-row:${start-group.start+1}/span ${end-start+1};background:${palette.bg};color:${palette.text};--course-thread:${palette.thread}"><strong>${escapeHtml(course.title)}</strong><span class="desktop-course-card-meta"><span>教师：${escapeHtml(course.teacher || '未填写')}</span><span>教室：${escapeHtml(course.location || '未填写')}</span><span>周次：${escapeHtml(weeks)}</span><span>节次：第 ${start}–${end} 节</span>${course.status==='cancelled'?'<span>本次停课 · 点击可恢复</span>':course.status==='moved'?`<span>本次调出 → ${escapeHtml(course.adjustment.target.date)} 第 ${course.adjustment.target.periodStart}–${course.adjustment.target.periodEnd} 节</span>`:course.isMovedIn?`<span>本次调入 · 原 ${escapeHtml(course.originalDate)}</span>`:''}</span></button>`;
        }).join('');
        return `<div class="desktop-course-group" style="grid-column:${column};grid-row:${group.start}/span ${group.end-group.start+1};grid-template-columns:repeat(${group.laneCount},minmax(0,1fr))">${cards}</div>`;
      }).join('');
      return slots + blocks;
    }).join('');
    const widths = visibleDays.map(day=>Math.max(120,...groupCourseIntervals(filteredCourses.filter(c=>Number(c.weekday)===day)).map(group=>group.laneCount*96)));
    const template = '48px '+widths.map(width=>`minmax(${width}px,1fr)`).join(' ');
    timetable.style.minWidth = `${48+widths.reduce((sum,width)=>sum+width,0)}px`;
    timetable.style.setProperty('--day-count',visibleDays.length);
    timetable.innerHTML = `<div class="desktop-timetable-header" style="grid-template-columns:${template}"><div>节次</div>${headers}</div><div class="desktop-timetable-body" style="grid-template-columns:${template};grid-template-rows:repeat(${maxPeriod},minmax(var(--desktop-period-height),auto))">${labels}${columns}</div>`;
    timetableScroll.hidden = courses.length === 0;
    timetablePanel.dataset.empty = String(courses.length === 0);
    timetableEmpty.classList.toggle('is-filter-empty', courses.length > 0);
    courseOverlay.updatePosition();
    timetableEmpty.hidden = filteredCourses.length > 0;
    if (timetableCount) {const markers=filteredCourses.filter(c=>c.status&&c.status!=='normal').length;timetableCount.textContent = selectedWeek==='all'||!semester.startDate ? `${filteredCourses.length} 门课程` : `${filteredCourses.length-markers} 次课${markers?` · ${markers} 个调整标记`:''} · 共 ${courses.length} 门课程`;}
  };
  const renderCourses = (courses = loadCourses()) => {
    renderWeekControls();
    const semester = currentSemester();
    courseNode('#desktop-timetable-name').textContent = semester.name;
    courseNode('#desktop-manage-timetable').title = `${semester.name} · 管理和切换课表`;
    courseNode('#desktop-course-summary').textContent = `共 ${semester.totalWeeks} 周 · ${courses.length} 门课程${semester.startDate ? '' : ' · 未设开学日'}`;
    const unplaced = semester.unplacedCourses || [];
    courseNode('#desktop-unplaced-courses').hidden = !unplaced.length;
    courseNode('#desktop-unplaced-count').textContent = `待安排课程 · ${unplaced.length} 项`;
    courseNode('#desktop-unplaced-list').innerHTML = unplaced.map(course => `<article class="desktop-list-item"><div><strong>${escapeHtml(course.title)}</strong><small>周次：${escapeHtml(course.weekText)} · 星期与节次待定</small><small>原文：${escapeHtml(course.raw)}</small></div></article>`).join('');
    courseNode('#desktop-timetable-title').textContent = selectedWeek === 'all' ? `${semester.name} · 全部周次` : `${semester.name} · 第 ${selectedWeek} 周`;
    renderTimetable(courses);
  };
  const courseTools = createCourseTools({ bindings:bind('courses'), courses:courseService, surface:main, main, getTable:currentSemester, beforeOpen:()=>courseOverlay.close({restoreFocus:false}), onChange:()=>{renderCourses();renderToday();calendarUI.refresh();}, feedback });
  const courseEditor = courseNode('#desktop-course-editor');
  const courseFormControls = createCourseFormControls({ bindings:bind('courses'), form: courseEditor, getTable: currentSemester, storage });
  const courseEditorTitle = courseNode('#desktop-course-editor-title');
  const courseDelete = courseNode('#desktop-delete-course');
  const courseObject=document.createElement('button');courseObject.type='button';courseObject.className='secondary';courseObject.id='desktop-course-open-object';courseObject.hidden=true;courseObject.textContent='查看对象全貌';courseEditor.querySelector('.desktop-course-editor-actions').prepend(courseObject);
  const classWork = document.createElement('section'); classWork.className = 'desktop-class-work'; classWork.hidden = true;
  classWork.innerHTML = '<div class="desktop-section-head"><h3 id="desktop-course-work-title">这次课的事项</h3><button type="button" class="secondary" id="desktop-course-add-work">记录作业 / 事项</button></div><p id="desktop-course-work-date" class="desktop-section-copy"></p><div id="desktop-course-work-list"></div><details id="desktop-course-other-work" hidden><summary></summary><p class="desktop-section-copy">保留各自的原课次、截止和执行安排，点击继续处理原事项。</p><div id="desktop-course-other-work-list"></div></details>';
  courseEditor.querySelector('.desktop-course-editor-actions').before(classWork);
  let editingCourseId = null, editingOriginalDate = '', editingCourseSnapshot;
  const openCourseEditor = (course = null, returnFocus = visibleNode(courseNode('#desktop-add-course')), originalDate = '') => {
    if (!courseEditor) return;
    setCourseSettingsOpen(false);
    courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', 'false');
    editingCourseId = course?.id || null; editingCourseSnapshot=JSON.stringify(currentSemester());
    editingOriginalDate = originalDate || (course?.id && currentSemester().startDate && selectedWeek!=='all' ? calendar.dateForWeek(currentSemester(),Number(selectedWeek),Number(course.weekday)) : '');
    courseNode('#desktop-adjust-course').hidden = !course?.id || !courseOccurs(currentSemester(),course,editingOriginalDate);
    if (courseEditorTitle) courseEditorTitle.textContent = course?.id ? '编辑课程' : '添加课程';
    if (courseDelete) courseDelete.hidden = !course?.id;
    const context=enabled('objects')?host.client('objects').context({collection:'courseEntry',containerId:currentSemester().id,id:course?.id}):null;
    courseObject.dataset.openObject=context?.owner||'';courseObject.hidden=!context?.object;
    classWork.hidden = !course?.id || !enabled('items');
    if (!classWork.hidden) {
      const valid = courseOccurs(currentSemester(), course, editingOriginalDate);
      classWork.querySelector('#desktop-course-add-work').disabled = !valid;
      classWork.querySelector('#desktop-course-work-date').textContent = valid ? `原课次 ${editingOriginalDate} · 作业与上课时间分别保存` : '请先在课表中选择具体教学周，再记录这一次布置的事项。';
      const currentList = classWork.querySelector('#desktop-course-work-list'), other = classWork.querySelector('#desktop-course-other-work');
      currentList.replaceChildren(); other.hidden = true; other.open = false;
      classWork.querySelector('#desktop-course-work-title').textContent = valid ? '这次课的事项' : '本课程的事项';
      try {
        const related = host.client('items').forCourse({ collection: 'courseEntry', containerId: currentSemester().id, id: course.id }, { originalDate: valid ? editingOriginalDate : '' });
        const row = (item, showOrigin = false) => `<button type="button" class="desktop-search-result" data-class-work="${escapeHtml(item.id)}" data-kind="${item.kind}"><strong>${escapeHtml(item.title)}</strong><small>${item.anchor.type === 'weekly' ? '重复安排' : item.done ? '已完成' : '未完成'}${showOrigin ? ` · 原课次 ${escapeHtml(item.courseOrigin.originalDate)}` : ''}<br />${escapeHtml(describeItem(item))}</small>${item.executionSlots?.length ? `<small>${item.executionSlots.map(slot => escapeHtml(describeExecutionSlot(slot))).join('<br />')}</small>` : ''}</button>`;
        currentList.innerHTML = valid ? related.current.map(item => row(item)).join('') || '<p class="desktop-section-copy">这次课尚未关联事项。</p>' : '';
        other.hidden = !related.other.length; other.querySelector('summary').textContent = `${valid ? '其他课次未完成' : '本课程未完成'} · ${related.other.length} 项`;
        other.querySelector('#desktop-course-other-work-list').innerHTML = related.other.map(item => row(item, true)).join('');
        if (!valid && !related.other.length) currentList.innerHTML = '<p class="desktop-section-copy">本课程暂无未完成事项。</p>';
      } catch (error) {
        classWork.querySelector('#desktop-course-add-work').disabled = true;
        currentList.textContent = `事项暂不可用：${error.message} 课程仍可继续编辑。`;
      }
    }
    courseFormControls.load(course);
    const fields = courseEditor.elements;
    courseOverlay.show(courseEditor, { labelledBy: 'desktop-course-editor-title', focus: fields.title, returnFocus });
    notice.hidden = true;
  };
  const closeCourseEditor = (restoreFocus = true) => {
    editingCourseId = null; if (courseEditor) courseEditor.hidden = true;
    if (courseOverlay.activePanel === courseEditor) courseOverlay.close({ restoreFocus: Boolean(restoreFocus) });
  };
  listen(courseNode('#desktop-add-course'),'click', () => openCourseEditor());
  listen(classWork, 'click', event => {
    try {
      const item = event.target.closest('[data-class-work]');
      if (item) {
        const source = host.client('items').get({ collection: item.dataset.kind, id: item.dataset.classWork });
        if (source.courseOrigin?.tableId !== currentSemester().id || source.courseOrigin.courseId !== editingCourseId) throw Error('事项来源已变化，请重新打开课程后查看。');
        host.run('items.edit', item.dataset.kind, item.dataset.classWork); return;
      }
      if (event.target.closest('#desktop-course-add-work')) {
        const course = loadCourses().find(course => course.id === editingCourseId);
        if (!course || !courseOccurs(currentSemester(), course, editingOriginalDate)) throw Error('原课次已变化，请重新选择。');
        const origin = { tableId: currentSemester().id, courseId: course.id, title: course.title, originalDate: editingOriginalDate };
        const owner = enabled('objects') ? host.client('objects').context({ collection: 'courseEntry', containerId: origin.tableId, id: origin.courseId }).owner : '';
        host.run('items.edit', 'task', null, undefined, 'longterm', owner, origin);
      }
    } catch (error) { feedback(error.message, 'error'); }
  });
  listen(courseNode('#desktop-empty-add'),'click', event => openCourseEditor(null, event.currentTarget));
  listen(courseNode('#desktop-close-editor'),'click', closeCourseEditor);
  listen(courseNode('#desktop-cancel-course'),'click', closeCourseEditor);
  listen(coursePanel,'click', (event) => {
    const day = event.target.closest('[data-open-day]');
    if (day) { selectedDay = Number(day.dataset.openDay); setCourseView('day'); return; }
    const slot = event.target.closest('[data-add-day]');
    if (slot) {
      const start = Number(slot.dataset.addPeriod);
      openCourseEditor({ weekday: Number(slot.dataset.addDay), periodStart: start, periodEnd: start, weekText: selectedWeek === 'all' ? '' : String(selectedWeek) }, slot);
      return;
    }
    const block = event.target.closest('[data-course-id]');
    if (!block || !timetable.contains(block)) return;
    const course = loadCourses().find(item => item.id === block.dataset.courseId);
    if (course) openCourseEditor(course, block, block.dataset.originalDate);
  });
  listen(courseEditor,'submit', event => {
    event.preventDefault();
    try {
      const values=courseFormControls.value(),wasEditing=Boolean(editingCourseId);
      courseService.saveCourse(values,{id:editingCourseId,expected:editingCourseSnapshot}); renderCourses(); renderToday(); closeCourseEditor();
      feedback(`已${wasEditing ? '更新' : '添加'}「${values.title}」 · 周${dayNames[values.weekday - 1]}第 ${values.periodStart}–${values.periodEnd} 节。`, 'success');
    } catch (error) { courseFormControls.error(error.message); feedback(error.message, 'error'); }
  });
  listen(courseNode('#desktop-adjust-course'),'click',()=>{try{courseTools.openAdjustment(editingCourseId,editingOriginalDate);}catch(error){feedback(error.message,'error');}});
  listen(courseDelete,'click', () => {
    if (!editingCourseId) return;
    const course = loadCourses().find(item => item.id === editingCourseId);
    if (course && window.confirm(`删除课程“${course.title}”？`)) {
      courseService.deleteCourse(editingCourseId,editingCourseSnapshot); renderCourses(); renderToday(); closeCourseEditor(); feedback(`已删除「${course.title}」。`, 'success');
    }
  });
  const setCourseView = mode => {
    courseViewMode = mode;
    coursePanel.querySelectorAll('[data-course-view]').forEach(item => { const active = item.dataset.courseView === mode; item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active)); });
    if (courseDayLabel) courseDayLabel.hidden = courseViewMode !== 'day';
    courseDay.value = String(selectedDay);
    renderCourses(); subviewMotion(courseNode('.desktop-timetable-panel'));
    feedback(mode === 'day' ? `已切换到周${dayNames[selectedDay - 1]} · 点击“周视图”返回整周。` : '已返回整周课表。');
  };
  coursePanel.querySelectorAll('[data-course-view]').forEach(button => listen(button,'click', () => setCourseView(button.dataset.courseView)));
  listen(courseWeek,'change', () => changeWeek(courseWeek.value === 'all' ? 'all' : Number(courseWeek.value)));
  listen(courseDay,'change', () => { selectedDay = Number(courseDay.value) || 1; setCourseView('day'); });
  if (courseDay) courseDay.value = String(selectedDay);
  const defaultSchedule = defaultCourseSchedule;
  const loadSemester = () => currentSemester();
  const saveSemester = (value,expected) => courseService.update(value,expected);
  const loadSchedule = () => currentSemester().schedule;
  const scheduleEditor = createScheduleEditor({ bindings:bind('courses'), section: courseSettings.querySelector('#desktop-settings-schedule'), getTable: currentSemester, updateTable: (patch,expected) => courseService.update(patch,expected), refreshTimetable: () => {renderCourses();renderToday();}, feedback, defaultSchedule });
  const renderCourseSettings = () => {
    const semester = loadSemester();
    const semesterSelect = courseSettings?.querySelector('#desktop-semester-select');
    if (semesterSelect) { semesterSelect.innerHTML = loadSemesters().map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join(''); semesterSelect.value = semester.id; }
    const form = courseSettings?.querySelector('#desktop-semester-form');
    if (form) { form.dataset.snapshot=JSON.stringify(semester); form.elements.name.value = semester.name || ''; form.elements.startDate.value = semester.startDate || ''; form.elements.totalWeeks.value = semester.totalWeeks || 20; }
    scheduleEditor.refresh();
  };
  const renderBatchEditor = () => {
    const list = courseBatch?.querySelector('#desktop-batch-list');
    if (!list) return;
    const courses = loadCourses();
    list.innerHTML = courses.length ? courses.map(course => `<section class="desktop-batch-course" data-course-id="${escapeHtml(course.id)}"><div class="desktop-item-fields">${[['title','课程名称',course.title],['teacher','教师',course.teacher],['location','地点',course.location],['weekday','星期（1–7）',course.weekday],['periodStart','开始节次',course.periodStart],['periodEnd','结束节次',course.periodEnd],['weekText','周次',course.weekText||(course.weeks||[]).join(',')]].map(([key,label,value])=>`<label>${label}<input data-field="${key}" aria-label="${escapeHtml(course.title)}的${label}" value="${escapeHtml(value||'')}" /></label>`).join('')}</div></section>`).join('') : '<p class="empty">还没有课程可以批量编辑。</p>';
    courseBatch.dataset.snapshot=JSON.stringify(courses);courseBatch.dataset.tableSnapshot=JSON.stringify(currentSemester());
  };
  const todayExpanded = new Set(), todayGroups = new Map([['scheduled', true],['due',true],['pending',true]]);
  const todayOtherPanel = document.createElement('section');
  todayOtherPanel.className = 'panel desktop-item-editor desktop-today-other'; todayOtherPanel.hidden = true;
  todayOtherPanel.innerHTML = '<div class="panel-head"><h2 id="desktop-today-other-title">其他待处理事项</h2><button type="button" class="secondary" data-today-other-close>关闭</button></div><p class="desktop-today-other-copy">这里的事项没有明确安排在今天。按需展开查看，今天有执行时段或截止的事项会显示在主页。</p><div id="desktop-today-other-list" class="desktop-list"></div>';
  const todayOtherButton = todayPanel.querySelector('#desktop-today-other-open');
  const todayOtherOverlay = createCourseOverlay({ surface: main, main, panels: [todayOtherPanel], id: 'desktop-today-other-dialog', fitViewport: true, bindings: bind('today'), onClose: () => todayOtherButton.setAttribute('aria-expanded', 'false') });
  const todayItemHtml = (item, model) => {
    const work = model.work?.find(w=>w.ref.collection===item.kind&&w.ref.id===item.id);
    const ref = JSON.stringify([item.kind, item.id]), open = todayExpanded.has(ref);
    const completionDates = completionDatesOnDate(item, model.date);
    const completeButtons = completionDates.map(date => `<button type="button" class="secondary" data-today-item-complete="${escapeHtml(item.id)}" data-kind="${item.kind}" data-completion-date="${date}" data-render-date="${model.date}">${item.anchor.type === 'weekly' ? date === model.date ? '完成本次' : `完成 ${date} 这次` : '标记完成'}</button>`).join('');
    const arrangements = work?.slots?.length ? `<ul class="desktop-execution-summary">${work.slots.map(slot=>`<li>${escapeHtml(describeExecutionSlot(slot))}</li>`).join('')}</ul>` : '';
    const clock=(work?.slots?.length?describeExecutionSlot(work.slots[0]):describeItem(item)).match(/\d{2}:\d{2}/)?.[0]||'到期';
    return `<article class="desktop-today-item" data-today-item="${escapeHtml(item.id)}" data-kind="${item.kind}"><span class="desktop-today-time">${escapeHtml(clock)}</span><details data-today-detail="${escapeHtml(ref)}" ${open?'open':''}><summary><span class="desktop-list-icon">${icon(item.kind==='task'?'tasks':'plans')}</span><span class="desktop-today-item-title"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(describeItem(item))}</small></span><span class="desktop-today-expand"><span class="when-closed">展开</span><span class="when-open">收起</span></span></summary><div class="desktop-today-item-body">${work?.object?`<button type="button" class="desktop-object-context" data-open-object="${escapeHtml(work.object.id)}">所属：${escapeHtml(work.object.title)}</button>`:''}${arrangements}${item.note?`<p class="desktop-section-copy">${escapeHtml(item.note)}</p>`:''}<div class="desktop-button-row">${completeButtons}<button type="button" class="secondary" data-today-item-schedule="${escapeHtml(item.id)}" data-kind="${item.kind}">安排时间</button><button type="button" class="secondary" data-today-item-edit="${escapeHtml(item.id)}" data-kind="${item.kind}">打开事项</button></div></div></details></article>`;
  };
  const todayGroupHtml = (id, title, items, model) => `<details class="desktop-today-group" data-today-group="${id}" ${todayGroups.get(id)?'open':''}><summary><strong>${title}</strong><span>${items.length} 项</span><span class="desktop-today-expand"><span class="when-closed">展开</span><span class="when-open">收起</span></span></summary>${items.map(item=>todayItemHtml(item,model)).join('')}</details>`;
  const renderToday = () => {
    const list = todayPanel.querySelector('#desktop-today-list');
    const count = todayPanel.querySelector('#desktop-today-count');
    const today=calendar.today(), weekday=calendar.weekdayOf(today);
    const time = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
    if(!enabled('today'))return;
    const model=host.client('today').query(today,time),state=model.courses,courseError=model.errors.courses||'',semester=state.table,courses=state.entries,todayItems=model.scheduledItems;
    const dateTitle = todayPanel.querySelector('#desktop-today-date');
    if (dateTitle) dateTitle.textContent = `今天 · 周${dayNames[weekday - 1]} · ${today}`;
    if (count) count.textContent = `${courseError?'课程暂不可用':`${courses.filter(c=>c.status==='normal').length} 次课`} · ${todayItems.length} 项今日事项`;
    todayOtherButton.hidden = !enabled('items'); todayOtherButton.disabled = !!model.errors.items;
    todayOtherButton.textContent = `未定日期 · ${model.otherGroups.find(group=>group.id==='undated')?.items.length || 0} 项｜其他待处理 · ${model.otherItems.length} 项`;
    todayOtherPanel.querySelector('#desktop-today-other-list').innerHTML = model.otherGroups.filter(group=>group.items.length).map(group=>todayGroupHtml(group.id,group.title,group.items,model)).join('') || '<p class="empty">没有其他待处理事项。</p>';
    if (!list) return;
    const statusHtml = !enabled('courses') ? '' : `<article id="desktop-today-course-state" class="desktop-today-course-state"><strong>${courseError||(!semester?.startDate?'请设置开学日以计算今天的课次':state.ongoing.length?'上课中 · '+escapeHtml(state.ongoing.map(e=>e.title).join('、')):state.next?'下一节 · '+escapeHtml(state.next.title):courses.some(c=>c.status==='normal')?'今天的课程已结束':'今天没有课程')}</strong>${state.ongoing.length?state.ongoing.map(e=>`<small>${escapeHtml(courseTimes(semester,e).start)}–${escapeHtml(courseTimes(semester,e).end)} · ${escapeHtml(e.location||'地点未填')}</small>`).join(''):state.next?`<small>${escapeHtml(courseTimes(semester,state.next).start)}–${escapeHtml(courseTimes(semester,state.next).end)} · ${escapeHtml(state.next.location||'地点未填')}</small>`:''}</article>`;
    const courseHtml = courses.map(course => {const times=courseTimes(semester,course);return `<article class="desktop-list-item ${course.status!=='normal'?'is-course-inactive':''}"><span class="desktop-list-icon">${icon('courses')}</span><div><strong>${escapeHtml(course.title)}${course.status==='cancelled'?' · 本次停课':course.status==='moved'?' · 本次调出':course.isMovedIn?' · 本次调入':''}</strong><small>${times?`${times.start}–${times.end} · `:''}第 ${course.periodStart}–${course.periodEnd} 节 · ${escapeHtml(course.location||'地点未填')} · ${escapeHtml(course.teacher||'教师未填')}</small></div><button class="secondary" type="button" data-today-adjust="${escapeHtml(course.courseId)}" data-today-table="${escapeHtml(semester.id)}" data-original-date="${escapeHtml(course.originalDate)}">调整 / 恢复</button></article>`;}).join('');
    const timed= todayItems.filter(item=>model.work?.find(w=>w.ref.id===item.id&&w.ref.collection===item.kind)?.slots.length||item.anchor.type==='absolute'||item.anchor.startTime),due=todayItems.filter(item=>!timed.includes(item));
    const itemHtml = todayItems.length ? (timed.length?todayGroupHtml('scheduled','有明确时段',timed,model):'')+(due.length?todayGroupHtml('due','今天到期',due,model):'') : enabled('items')&&!model.errors.items?'<p class="empty">今天没有明确安排的事项，其他待处理内容可从右上角查看。</p>':'';
    list.innerHTML = (model.errors.items?'<p class="empty">事项服务暂不可用，请稍后重试。</p>':'') + statusHtml + courseHtml + itemHtml || '<p class="empty">今天没有课程或事项。</p>';
  };
  listen(document,'toggle', event => {
    if (!event.target.closest('#desktop-today-list,#desktop-today-other-list')) return;
    if (event.target.dataset.todayDetail) {
      if (event.target.open) todayExpanded.add(event.target.dataset.todayDetail); else todayExpanded.delete(event.target.dataset.todayDetail);
    }
    if (event.target.dataset.todayGroup) todayGroups.set(event.target.dataset.todayGroup,event.target.open);
  },true);
  const openTodayOther = () => {
    todayGroups.set('undated',true);
    if (!enabled('today')) throw Error('今天功能已关闭，请在插件管理中开启。');
    if (!enabled('items')) throw Error('事项功能已关闭，请在插件管理中开启。');
    renderToday();
    todayOtherOverlay.show(todayOtherPanel,{labelledBy:'desktop-today-other-title',focus:todayOtherPanel.querySelector('[data-today-other-close]'),returnFocus:visibleNode(todayOtherButton)});
    todayOtherButton.setAttribute('aria-expanded','true');
  };
  listen(todayOtherButton,'click',()=>{try{openTodayOther();}catch(error){feedback(error.message,'error');}});
  listen(document,'click',event=>{if(event.target.closest('[data-today-other-close]'))todayOtherOverlay.close();});
  // 今天页改用独立宿主后，纸条落在 .loom-independent 里，不再经过 todayPanel，所以事件挂在文档上。
  listen(document,'click',event=>{const schedule=event.target.closest('[data-today-item-schedule]');if(schedule){try{const ref={collection:schedule.dataset.kind,id:schedule.dataset.todayItemSchedule};host.client('items').get(ref);todayOtherOverlay.close({restoreFocus:false});host.run('items.schedule',ref,{date:calendar.today(),returnFocus:visibleNode(todayOtherButton)});}catch(error){feedback(error.message,'error');}return;}const complete=event.target.closest('[data-today-item-complete]');if(complete){try{
    const day=calendar.today(),ref={collection:complete.dataset.kind,id:complete.dataset.todayItemComplete},item=host.client('items').get(ref);
    if(complete.dataset.renderDate!==day||!completionDatesOnDate(item,day).includes(complete.dataset.completionDate))throw Error('事项安排已变化，请查看刷新后的内容。');
    host.client('items').toggle(ref,complete.dataset.completionDate);
    renderToday();renderItems();renderOverview();calendarUI.refresh();objectUI.render();
    feedback(item.anchor.type==='weekly'?'本次已完成，其他日期的安排保持不变。':'事项已完成，可在事项的“已完成”中恢复。','success');
    const focus=todayOtherOverlay.activePanel?todayOtherPanel.querySelector('[data-today-other-close]'):visibleNode(todayPanel.querySelector('#desktop-today-date'));if(focus){if(!focus.matches('button'))focus.tabIndex=-1;focus.focus();}else queueMicrotask(()=>document.querySelector('.loom-content .loom-today h1')?.focus({preventScroll:true}));
  }catch(error){renderToday();feedback(error.message,'error');}return;}const item=event.target.closest('[data-today-item-edit]');if(item){try{host.run('items.edit',item.dataset.kind,item.dataset.todayItemEdit);}catch(error){feedback(error.message,'error');}return;}const button=event.target.closest('[data-today-adjust]');if(!button)return;try{
    const current=host.client('courses').onDate(calendar.today(),'00:00');
    if(current.table?.id!==button.dataset.todayTable||!current.entries.some(course=>course.courseId===button.dataset.todayAdjust&&course.originalDate===button.dataset.originalDate)){renderToday();throw Error('课次已变化，请查看更新后的今天页面。');}
    host.navigate('courses');courseTools.openAdjustment(button.dataset.todayAdjust,button.dataset.originalDate);
  }catch(error){feedback(error.message,'error');}});
  bind('today').interval(()=>{if(todayPanel.getClientRects().length)renderToday();},30000);
  const appearanceUI = createAppearanceUI({ bindings:bind('settings'), container: settingsPanel.querySelector('.desktop-settings-panel'), storage, feedback, onChange: () => renderCourses() });
  const readingUI = createReadingUI({bindings:bind('settings'),container:settingsPanel.querySelector('.desktop-settings-panel'),courseDisplay:courseNode('#desktop-settings-display'),storage,onChange:()=>{renderCourses();renderToday();calendarUI.refresh();},feedback});
  const desktopDesign = createDesktopDesign({ container: settingsPanel.querySelector('.desktop-settings-panel'), storage, bindings:bind('workspace'), feedback });
  settingsPanel.querySelector('.desktop-layout-settings').dataset.skeletonSection = 'workbench';
  let skeleton, skeletonUI;
  if (window.jeeWeaveDesktop?.platform !== 'android') {
    const skeletonStorage = workspaceApi.preferenceStorage([skeletonKey]);
    // 作业追问只记住“这节课问过没有”，仍走设置白名单，不碰业务集合。
    const homeworkStorage = workspaceApi.preferenceStorage(['jiwei-desktop-homework-v1']);
    skeletonUI = createSkeletonUI({ container: settingsPanel.querySelector('.desktop-settings-panel'), bindings: bind('workspace'), onChange: value => skeleton.select(value), onLayoutChange: value => skeleton.selectLayout(value) });
    skeleton = createSkeletonRuntime({ root: document.documentElement, main, host, getPage: id => pages[id], modules: () => modulePreferences, search: searchUI, storage: skeletonStorage, bindings: bind('workspace'), feedback, homework: homeworkStorage, beforeChange: () => searchUI.close({ restoreFocus: false }), onChange: next => skeletonUI.refresh(next), onWorkbench: focus => { desktopDesign.refresh(); if(focus) skeletonUI.focus(); },
      // 呈现层只读这些值：骨架状态、配色、开发者模式与数据目录，不接触存储实现。
      context: () => ({ skeleton: skeleton?.current?.(), theme: readAppearance(storage).preset, developerMode, dataRoot: workspace.info?.root || '', modules: modulePreferences }) });
    bind('workspace').effect(() => host.on('workspace:changed', () => skeleton.refresh()));
  }
  const syncThemeButtons = () => { appearanceUI.refresh(); readingUI.refresh(); desktopDesign.refresh(); };
  settingsPanel.querySelector('#desktop-data-path').textContent = workspace.info?.root || '请从桌面端启动以使用统一数据文件夹。';
  listen(settingsPanel.querySelector('#desktop-open-data-folder'),'click', async () => {
    try { const result = await workspaceApi.openFolder(); if (!result?.ok) throw new Error(result?.message || '请从桌面端打开数据目录。'); }
    catch (error) { feedback(error.message, 'error'); }
  });
  let restoreCandidate = null, restoreToken = null;
  const restorePreview = settingsPanel.querySelector('#desktop-restore-preview');
  const restoreInput = settingsPanel.querySelector('#desktop-data-file');
  const migrationButtons = ['desktop-export-data','desktop-import-data','desktop-import-folder','desktop-confirm-restore','desktop-cancel-restore'];
  const transferBusy = busy => migrationButtons.forEach(id=>{const button=settingsPanel.querySelector('#'+id);if(button)button.disabled=busy;});
  const previewTransfer = async action => {
    restoreCandidate=null;restoreToken=null;restorePreview.hidden=true;transferBusy(true);
    try {
      journalFeature.leave();
      const result=await workspaceApi.transfer(action);
      if(!result?.ok)throw Error(result?.message||'无法读取迁移资料。');
      if(result.cancelled)return;
      const s=result.summary;restoreToken=result.token;
      settingsPanel.querySelector('#desktop-restore-summary').textContent=`${s.source} · ${s.sourceVersion} → 当前 ${s.targetVersion}\n${s.compatibility} · 数据格式 ${s.dataVersion}\n将导入 ${s.tables} 张课表、${s.items} 项事项、${s.notes} 篇笔记、${s.drafts} 份笔记草稿、${s.objects} 个对象、${s.captures} 条网页记录及 ${s.files} 个原文文件。\n${s.warnings.join('\n')}`;
      if(s.reminders?.included){
        const r=s.reminders;settingsPanel.querySelector('#desktop-restore-summary').textContent+='\n提醒：'+r.total+'条（定时'+r.timed+'、静默'+r.silent+'、长期'+r.attention+'），已处理'+r.archived+'条。';
      }
      restorePreview.hidden=false;
      restorePreview.scrollIntoView({block:'center'});
    }catch(error){feedback(`无法导入：${error.message}`,'error');}finally{transferBusy(false);}
  };
  listen(settingsPanel.querySelector('#desktop-import-data'),'click', () => { if(workspaceApi.canTransfer()){previewTransfer('preview-file');return;}restoreInput.value = ''; restoreInput.click(); });
  const importFolder=document.createElement('button');importFolder.id='desktop-import-folder';importFolder.type='button';importFolder.className='secondary';importFolder.textContent='从旧版文件夹迁移';importFolder.hidden=!workspaceApi.canTransfer();
  settingsPanel.querySelector('#desktop-import-data').after(importFolder);
  listen(importFolder,'click',()=>previewTransfer('preview-folder'));
  listen(restoreInput,'change', async () => {
    restoreCandidate = null; restoreToken = null; restorePreview.hidden = true;
    try {
      const file = restoreInput.files[0]; if (!file) return;
      if (file.size > 32 * 1024 * 1024) throw new Error('文件超过 32 MiB，请检查是否选择了业务数据备份。');
      restoreCandidate = readWorkspaceBackup(JSON.parse(await file.text()), workspaceApi.snapshot());
      const data = restoreCandidate.data;
      settingsPanel.querySelector('#desktop-restore-summary').textContent = `将恢复 ${data.timetables?.tables.length || 0} 张课表、${data.plans.length + data.tasks.length} 项事项、${data.journal?.entries.length || 0} 篇笔记（含回收站）及 ${(data.journal?.draft ? 1 : 0) + (data.journal?.parkedDrafts?.length || 0)} 份草稿、${data.webCaptures.length} 条网页记录，以及设置与历史扩展数据。`;
      restorePreview.hidden = false;
      restorePreview.scrollIntoView({block:'center'});
    } catch (error) { feedback(`无法恢复：${error.message}`, 'error'); }
  });
  listen(settingsPanel.querySelector('#desktop-cancel-restore'),'click', () => { restoreCandidate = null; restoreToken=null;restorePreview.hidden = true;if(workspaceApi.canTransfer())workspaceApi.transfer('cancel').catch(()=>{}); });
  listen(settingsPanel.querySelector('#desktop-confirm-restore'),'click', async () => {
    if (!restoreCandidate && !restoreToken) return;
    transferBusy(true);
    let committed=false,importNotice='',importBackup='';
    try {
      journalFeature.leave();
      if(restoreToken){const result=await workspaceApi.transfer('commit',restoreToken);if(!result?.ok)throw Error(result?.message||'迁移失败。');importNotice=(result.warnings||[]).join(' ');importBackup=result.backup||'';}
      else workspaceApi.restore(restoreCandidate);
      committed=true;
      let note=settingsPanel.querySelector('#desktop-transfer-result');if(!note){note=document.createElement('p');note.id='desktop-transfer-result';note.setAttribute('role','status');restorePreview.before(note);}note.textContent='导入完成。'+(importBackup?'原资料已备份。\n完整备份：'+importBackup:'网页版没有自动备份，替换前导出的迁移包是唯一副本。')+(importNotice?'\n'+importNotice:'');
      restoreCandidate = null; restoreToken=null;restorePreview.hidden = true;
      resetPlanningEditors();
    courseTools.close();
      developerMode = workspaceApi.developerMode(); syncDeveloperMode();
      document.documentElement.dataset.theme = storage.getItem('jiwei-theme') || 'blue'; syncThemeButtons();
      modulePreferences = readModules(storage); syncModules(); modulesUI.refresh();
      chatUI.reset(); chatUI.refresh(); calendarUI.reset();
      afterSemesterChange(); objectUI.hide(); objectUI.render(); renderToday(); renderItems(); renderOverview(); renderWebCollection(); host.emit('workspace:changed');
      feedback('数据已导入'+(importBackup?'，导入前的资料已自动备份':'；网页版未自动备份旧数据')+'。教务登录资料未修改。'+(importNotice?' '+importNotice:''), importNotice?'info':'success');
    } catch (error) { feedback(`${committed?'数据已导入，但界面刷新失败，请重新打开应用':'导入失败'}：${error.message}`, 'error'); }finally{transferBusy(false);}
  });
  listen(settingsPanel.querySelector('#desktop-export-data'),'click', async () => {
    if(workspaceApi.canTransfer()){
      transferBusy(true);
      try{journalFeature.leave();const result=await workspaceApi.transfer('export');if(!result?.ok)throw Error(result?.message||'导出失败。');if(!result.cancelled)feedback(`迁移包已保存到 ${result.path}`,'success');}
      catch(error){feedback(`导出失败：${error.message}`,'error');}finally{transferBusy(false);}return;
    }
    if (workspaceApi.canExport()) {
      try { const result = await workspaceApi.export(); if (!result.ok) throw new Error(result.message); feedback(`已导出到 ${result.path}`, 'success'); }
      catch (error) { feedback(`导出失败：${error.message}`, 'error'); }
      return;
    }
    const payload = workspaceApi.snapshot();
    const anchor = document.createElement('a'); anchor.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })); anchor.download = 'JeeWeave-desktop-data.json'; anchor.click(); URL.revokeObjectURL(anchor.href); feedback('迁移包已下载到浏览器的下载目录。', 'success');
  });
  const renderCapture = (courses, imported, skipped, result) => {
    const resultBox = courseNode('#desktop-course-result');
    const count = courseNode('#desktop-course-count');
    const output = courseNode('#desktop-course-list');
    if (!resultBox || !count || !output) return;
    resultBox.hidden = false;
    const unplaced = result.unplacedCourses || [];
    count.textContent = `识别 ${courses.length} 条 · 新增 ${imported} 条 · 重复 ${skipped} 条${unplaced.length ? ` · 待安排 ${unplaced.length} 项` : ''}`;
    output.innerHTML = courses.map(course => `<div class="desktop-course-row"><strong>${escapeHtml(course.title)}</strong><span>周${course.weekday} · 第 ${course.periodStart}-${course.periodEnd} 节 · ${escapeHtml(course.location || '地点未填')} · ${escapeHtml(course.teacher || '教师未填')} · 周次：${escapeHtml(course.weekText || (course.weeks || []).join('、'))}</span></div>`).join('') + unplaced.map(course => `<div class="desktop-course-row"><strong>${escapeHtml(course.title)}</strong><span>待安排 · 周次：${escapeHtml(course.weekText)} · 原文：${escapeHtml(course.raw)}</span></div>`).join('');
    const original = courseNode('#desktop-original-source');
    const originalFrame = courseNode('#desktop-original-frame');
    if (original && originalFrame) { original.hidden = !result.sourceHtml; originalFrame.srcdoc = result.sourceHtml || ''; }
    const debug = courseNode('#desktop-debug-source');
    const debugText = courseNode('#desktop-debug-text');
    const mode = courseNode('#desktop-crawler-mode');
    if (mode) mode.textContent = result.debug ? '调试模式' : '本地模式';
    if (debug && debugText) { debug.hidden = !(developerMode && result.debug && result.debugText); debug.open = !debug.hidden; debugText.textContent = developerMode && result.debug ? result.debugText || '' : ''; }
  };

  const journalPanel = document.createElement('section'); journalPanel.id = 'view-journal'; journalPanel.className = 'desktop-page-panel desktop-journal-page'; journalPanel.hidden = true; main.append(journalPanel);
  journalFeature = createJournalFeature({ host, storage, panel: journalPanel, main, feedback, markUnsaved: dirty => workspaceApi.markUnsaved(dirty) });
  const quickNote = document.createElement('button'); quickNote.type = 'button'; quickNote.className = 'secondary desktop-quick-note'; quickNote.dataset.command = 'notes.capture'; quickNote.innerHTML = `${icon('notes')}记一笔`;
  document.querySelector('.local-card').append(quickNote);
  const chatPanel = document.createElement('section'); chatPanel.hidden = true; main.append(chatPanel);
  const chatUI = isModuleAvailable('chat-monitor') ? createChatMonitorUI({ panel: chatPanel, storage, bridge: window.jeeWeaveDesktop, feedback, onChange: () => { renderItems(); renderToday(); renderOverview(); } }) : { refresh() {}, hide() {}, reset() {} };
  const modulesUI = createModulesUI({ isDeveloper:()=>workspaceApi.developerMode()&&window.jeeWeaveDesktop?.platform!=='android',diagnostics:()=>runtime.list(),platformDiagnostics:typeof window.jeeWeaveDesktop?.reminders==='function'&&window.jeeWeaveDesktop?.platform!=='android'?()=>window.jeeWeaveDesktop.reminders('reminder-diagnostics'):null,panel: pluginsPanel, storage:workspaceApi.preferenceStorage(['jiwei-desktop-modules-v1']), feedback, beforeChange: (id, on) => { if(id==='notes' && !on)journalFeature.leave(); }, onChange: next => { modulePreferences = next; syncModules(); renderItems(); renderToday(); renderOverview(); renderWebCollection(); chatUI.refresh(); calendarUI.refresh(); } });
  bind('workspace').effect(()=>host.on('workspace:changed',()=>modulesUI.refresh()));
  const syncModules = () => {
    runtime.reconcile(); journalFeature.reconcile(enabled('notes')); quickNote.hidden = !enabled('notes');
    document.querySelectorAll('[data-workbench-owner]').forEach(node=>{node.inert=!enabled(node.dataset.workbenchOwner);});
    // 后装插件注册的页不属于内置模块，开关状态由插件自己维护，这里不再按模块名隐藏。
    document.querySelectorAll('[data-view]').forEach(button => {
      if (button.hasAttribute('data-plugin-page')) { button.hidden = false; return; }
      button.hidden = !enabled(button.dataset.view === 'plans' || button.dataset.view === 'tasks' ? 'items' : button.dataset.view) || ['ledger', 'ai'].includes(button.dataset.view);
    });
    courseNode('.desktop-school-import').hidden = !enabled('course-import');
    courseNode('#desktop-school-import-disabled').hidden = enabled('course-import');
    if (!enabled('course-import')) { courseNode('#desktop-course-result').hidden = true; courseNode('#desktop-original-frame').srcdoc = ''; courseNode('#desktop-debug-text').textContent = ''; }
    syncNav();
    skeleton?.sync();
  };
  const pages={overview:overviewPanel,objects:objectPanel,courses:coursePanel,today:todayPanel,plans:plansPanel,calendar:calendarPanel,settings:settingsPanel,plugins:pluginsPanel,notes:journalPanel,'web-capture':webCapture,'chat-monitor':chatPanel};
  for(const [id,page] of Object.entries(pages)) page.dataset.page=id;
  let currentView='overview';
  const scrollPositions=new Map(), playPageMotion=createPageMotion();
  bind('workspace').onStop(()=>playPageMotion.dispose());
  for (const id of Object.keys(pages)) bind(id==='plans'?'items':id).effect(()=>host.page(id, { owner: id === 'plans' ? 'items' : id, leave: () => { journalFeature.leave(); if(id==='today')todayOtherOverlay.close({restoreFocus:false}); }, enter: () => {
    if(id===currentView) return;
    scrollPositions.set(currentView,main.scrollTop);
    const order=[...document.querySelectorAll('.nav [data-view]')].map(item=>item.dataset.view);
    const direction=order.indexOf(id)>=order.indexOf(currentView)?1:-1;
    playPageMotion.prepare(main,pages[currentView]);
    hideBaseViews();
    const target=pages[id] || document.querySelector('#view-detail');
    skeleton?.beforeShow(id, target);
    target.hidden=false; target.classList.remove('hidden');
    if(id==='courses') renderCourses();
    if(id==='today') renderToday();
    if(id==='plans') renderItems();
    if(id==='calendar') calendarUI.refresh();
    if(id==='objects') objectUI.render();
    if(id==='notes') journalFeature.refresh();
    if(id==='web-capture') renderWebCollection();
    if(id==='overview') renderOverview();
    if(id==='plugins') modulesUI.refresh();
    if(id==='chat-monitor') chatUI.refresh(); else chatUI.hide();
    if (!pages[id]) {
      const title = document.querySelector('#detail-title');
      const copy = document.querySelector('#detail-copy');
      if (title) title.textContent = document.querySelector(`.nav [data-view="${id}"]`)?.textContent.trim() || '工作区';
      if (copy) copy.textContent = document.querySelector(`.nav [data-view="${CSS.escape(id)}"]`)?.hasAttribute('data-plugin-page') ? '这是后装插件注册的页面，内容由插件提供。' : '此功能尚未实现，当前没有可导入的示例。';
    }
    currentView=id; main.dataset.activeView=id;
    skeleton?.afterShow(id, target);
    main.scrollTop=scrollPositions.get(id) || 0;
    setActive(id);
    playPageMotion(target,direction);
  } }));
  listen(document,'submit',event=>{const owner=event.target.closest('[data-workbench-owner]')?.dataset.workbenchOwner;if(owner&&!enabled(owner)){event.preventDefault();event.stopImmediatePropagation();feedback('该功能已关闭，请在插件管理中重新开启。','error');}},{capture:true});
  listen(document,'click', event => {
    const command = event.target.closest('[data-command]');
    if (command) { try { host.run(command.dataset.command); } catch(error) { feedback(error.message, 'error'); } return; }
    const button = event.target.closest('[data-view]'); if (!button) return;
    try { host.navigate(button.dataset.view === 'tasks' ? 'plans' : button.dataset.view); } catch(error) { feedback(error.message, 'error'); }
  });
  listen(document,'keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyM' && !event.isComposing && !document.querySelector('dialog[open]')) {
      event.preventDefault(); try { host.run('notes.capture'); } catch(error) { feedback(error.message, 'error'); }
    }
  });
  listen(courseNode('#desktop-manage-timetable'),'click', () => { renderCourseSettings(); setSettingsPane('semester'); setCourseSettingsOpen(true, true); });

  const settingsTabs = courseSettings.querySelector('[role="tablist"]');
  listen(settingsTabs,'click', event => {
    const tab = event.target.closest('[data-settings-tab]');
    if (tab) setSettingsPane(tab.dataset.settingsTab);
  });
  listen(settingsTabs,'keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...settingsTabs.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(document.activeElement); if (index < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    setSettingsPane(tabs[next].dataset.settingsTab); tabs[next].focus();
  });
  listen(courseNode('#desktop-empty-import'),'click', () => {
    renderCourseSettings(); setSettingsPane('import'); setCourseSettingsOpen(true);
    courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', 'true');
    courseNode('#desktop-open-import').focus();
  });
  listen(courseNode('#desktop-open-course-settings'),'click', () => {
    closeCourseEditor(false);
    const open = courseSettings.hidden;
    if (open) renderCourseSettings();
    setCourseSettingsOpen(open, true);
  });
  listen(courseNode('#desktop-close-course-settings'),'click', () => {
    setCourseSettingsOpen(false);
    courseNode('#desktop-open-course-settings').setAttribute('aria-expanded', 'false');
    courseNode('#desktop-open-course-settings').focus();
  });
  listen(courseSettings,'keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); courseNode('#desktop-close-course-settings').click(); }
  });
  const afterSemesterChange = () => { if(enabled('courses'))courseService.ensureVisibleSelection(); selectedWeek = thisWeek(); editingCourseId = null; resetCourseSubpanels(); renderCourses(); renderCourseSettings(); };
  listen(courseNode('#desktop-semester-select'),'change', event => {
    courseService.select(event.target.value);
    afterSemesterChange(); feedback(`已切换到「${currentSemester().name}」`);
  });
  listen(courseNode('#desktop-new-semester'),'click', () => {
    const form = courseNode('#desktop-new-semester-form'); form.hidden = false;
    form.elements.namedItem('name').value = `课表 ${loadSemesters().length + 1}`;
    form.elements.namedItem('startDate').value = calendar.mondayOf(calendar.today());
    form.elements.namedItem('name').focus();
  });
  const readSemesterForm = form => {
    const name = form.elements.namedItem('name').value.trim();
    const startDate = form.elements.namedItem('startDate').value;
    const totalWeeks = Number(form.elements.namedItem('totalWeeks').value);
    if (!name || !Number.isInteger(totalWeeks) || totalWeeks < 1 || totalWeeks > 30) throw new Error('请填写名称，总周数需为 1–30 的整数。');
    if (startDate && calendar.weekdayOf(startDate) !== 1) throw new Error('开学日请填第 1 周的周一。');
    return { name, startDate, totalWeeks };
  };
  listen(courseNode('#desktop-new-semester-form'),'submit', event => {
    event.preventDefault();
    try { courseService.create(readSemesterForm(event.currentTarget)); afterSemesterChange(); feedback('新课表已创建，作息沿用原课表，课程从空白开始。'); } catch (error) { feedback(error.message); }
  });
  listen(courseNode('#desktop-cancel-new-semester'),'click', () => { courseNode('#desktop-new-semester-form').hidden = true; });
  listen(courseNode('#desktop-delete-semester'),'click', () => {
    if (loadSemesters().length <= 1) { feedback('请先新建另一张课表，再删除当前课表。'); return; }
    courseNode('#desktop-delete-semester-copy').textContent = `确认删除「${currentSemester().name}」及其中 ${loadCourses().length} 门课程？此操作无法撤销。`;
    courseNode('#desktop-delete-semester-confirm').hidden = false;
  });
  listen(courseNode('#desktop-confirm-delete-semester'),'click', () => {
    courseService.remove(currentSemester().id); afterSemesterChange(); feedback('课表已删除，已切换到剩余课表。');
  });
  listen(courseNode('#desktop-cancel-delete-semester'),'click', () => { courseNode('#desktop-delete-semester-confirm').hidden = true; });
  const changeWeek = value => {
    selectedWeek = value === 'all' ? 'all' : Math.max(1, Math.min(currentSemester().totalWeeks, Number(value)));
    renderCourses(); subviewMotion(courseNode('.desktop-timetable-panel'));
    feedback(selectedWeek === 'all' ? '正在查看全部周次，单双周课程会同时显示。' : `已切换到第 ${selectedWeek} 周 · ${courseNode('#desktop-week-dates').textContent || '可在课表设置中填写开学日'}。`);
  };
  for (const prefix of ['desktop']) {
    listen(courseNode(`#${prefix}-prev-week`),'click', () => changeWeek((selectedWeek === 'all' ? thisWeek() : Number(selectedWeek)) - 1));
    listen(courseNode(`#${prefix}-current-week`),'click', () => changeWeek(thisWeek()));
    listen(courseNode(`#${prefix}-next-week`),'click', () => changeWeek((selectedWeek === 'all' ? thisWeek() : Number(selectedWeek)) + 1));
  }
  listen(courseNode('#desktop-save-batch'),'click', () => {
    try {
      const table=currentSemester(),courses=loadCourses();
      if(courseBatch.dataset.snapshot!==JSON.stringify(courses))throw Error('课程已变化，请重新打开批量编辑。');
      const rows=[...courseBatch.querySelectorAll('.desktop-batch-course')].map(row=>{const old=courses.find(c=>c.id===row.dataset.courseId);const fields=Object.fromEntries([...row.querySelectorAll('[data-field]')].map(input=>[input.dataset.field,input.value]));return{id:row.dataset.courseId,fields:{...fields,weeksText:fields.weekText,color:old?.color||''}};});
      courseService.batch(rows,courseBatch.dataset.tableSnapshot); renderCourses(); renderToday(); courseOverlay.close(); feedback('已保存全部课程的批量修改。','success');
    } catch(error) { feedback(error.message,'error'); }
  });
  listen(courseNode('#desktop-semester-form'),'submit', event => {
    event.preventDefault();
    try { saveSemester(readSemesterForm(event.currentTarget),event.currentTarget.dataset.snapshot); if (selectedWeek !== 'all') selectedWeek = Math.min(selectedWeek, currentSemester().totalWeeks); renderCourses(); renderCourseSettings(); feedback('课表信息已保存。'); } catch (error) { feedback(error.message); }
  });
  listen(courseNode('#desktop-import-csv'),'click',()=>courseNode('#desktop-csv-file').click());
  listen(courseNode('#desktop-csv-file'),'change',async event=>{
    const input=event.currentTarget,file=input.files?.[0];if(!file)return;const valid=runtime.ticket('courses'),snapshot=JSON.stringify(currentSemester());
    try {if(file.size>4*1024*1024)throw Error('课程文件超过 4 MiB，请拆分后导入。');const text=await file.text();valid();if(snapshot!==JSON.stringify(currentSemester()))throw Error('读取期间课表已变化，请重新选择文件。');courseTools.previewText(text,file.name);}catch(error){feedback(error.message,'error');}finally{input.value='';}
  });
  const downloadCourseFile=async(name,text,type)=>{
    if(window.jeeWeaveDesktop?.saveTextFile){const result=await window.jeeWeaveDesktop.saveTextFile(name,text,type.split(';')[0]);if(!result?.ok)throw Error(result?.message||'导出失败。');return !result.cancelled;}
    const url=URL.createObjectURL(new Blob([text],{type})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
  };
  listen(courseNode('#desktop-export-csv'),'click',async()=>{try{if(await downloadCourseFile('JeeWeave-courses.csv',courseService.exportFile('csv'),'text/csv;charset=utf-8'))feedback('已导出课程模板 CSV；单次调停课请使用 ICS 或完整业务备份。','success');}catch(error){feedback(error.message,'error');}});
  listen(courseNode('#desktop-export-ics'),'click',async()=>{try{if(await downloadCourseFile('JeeWeave-courses.ics',courseService.exportFile('ics'),'text/calendar;charset=utf-8'))feedback('已导出有效课次 ICS，停课和调出不重复导出。','success');}catch(error){feedback(error.message,'error');}});
  let portalOpenEpoch=0,portalCaptureEpoch=0;
  const urlInput = courseNode('#desktop-portal-url');
  const message = courseNode('#desktop-course-message');
  bind('course-import').effect(()=>host.client('course-import').subscribe(status => {
    if (!enabled('course-import')) return;
    message.textContent = status.message;
    if (status.phase === 'error' || status.phase === 'slow') feedback(status.message, 'error');
  }));
  listen(courseNode('#desktop-open-portal'),'click', async event => {
    if (!enabled('course-import')) { feedback('请先在插件管理中开启教务导入。'); return; }
    const epoch=++portalOpenEpoch; const button = event.currentTarget; button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = '正在打开…';
    try {
      const result = await host.client('course-import').open(urlInput.value.trim());
      if(epoch!==portalOpenEpoch)return;message.textContent = result?.message || '无法打开教务登录页';
    } catch (error) { if(epoch!==portalOpenEpoch)return;message.textContent = `打开失败：${error?.message || error}`; }
    finally { if(epoch===portalOpenEpoch){button.disabled = false; button.removeAttribute('aria-busy'); button.innerHTML = `${icon('login')}打开 WebVPN 登录`; }}
  });
  listen(courseNode('#desktop-capture-course'),'click', async (event) => {
    if (!enabled('course-import')) { feedback('请先在插件管理中开启教务导入。'); return; }
    const epoch=++portalCaptureEpoch; const button = event.currentTarget; button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = '抓取中…'; message.textContent = '正在读取当前教务页面…';
    courseNode('#desktop-course-result').hidden = true;
    courseNode('#desktop-original-frame').srcdoc = '';
    courseNode('#desktop-debug-text').textContent = '';
    const targetSemesterId = currentSemester().id;
    try {
      const {result,expected} = await host.client('course-import').capture();
      if(epoch!==portalCaptureEpoch)return;
      if (!enabled('course-import')) throw new Error('教务导入已关闭，本次读取未写入。');
      if (currentSemester().id !== targetSemesterId) throw new Error('读取期间已切换课表，请重新抓取。');
      if (!result?.ok || !result.text) {
        if (result?.sourceHtml || (result?.debug && result.debugText)) renderCapture([], 0, 0, result);
        throw new Error(result?.message || '没有读取到课表内容');
      }
      renderCapture([], 0, 0, result);
      const {courses,additions,skipped,unplacedCourses,unplacedAdditions,unplacedSkipped,schoolSchedule}=courseService.importCaptured(result,expected);
      renderCourses(); renderCapture(courses, additions.length, skipped, { ...result, unplacedCourses });
      message.textContent = `已向「${currentSemester().name}」导入 ${additions.length} 门课程${skipped ? `，跳过 ${skipped} 门重复课程` : ''}。`;
      if (unplacedCourses.length) message.textContent += `待安排课程新增 ${unplacedAdditions.length} 项${unplacedSkipped ? `，跳过 ${unplacedSkipped} 项重复记录` : ''}，可在课表下方查看。`;
      if (schoolSchedule) message.textContent += '已按南邮官方时间表校正默认作息。';
      message.textContent += '请核对作息时间与第 1 周周一。';
      const lastWeek = Math.max(...courses.flatMap(course => course.weeks));
      if (lastWeek > currentSemester().totalWeeks) message.textContent += `课程包含第 ${lastWeek} 周，请在课表信息中将总周数设为至少 ${lastWeek} 周。`;
      feedback(message.textContent, 'success');
    } catch (error) { if(epoch!==portalCaptureEpoch)return;message.textContent = `抓取失败：${error?.message || error}`; feedback(message.textContent, 'error'); }
    finally { if(epoch===portalCaptureEpoch){button.disabled = false; button.removeAttribute('aria-busy'); button.innerHTML = `${icon('download')}抓取并导入`; }}
  });

  const collectSubmit = document.querySelector('#collect-submit');
  const collectUrl = document.querySelector('#collect-url');
  const collectResult = document.querySelector('#collect-result');
  const collectTitle = document.querySelector('#collect-title');
  const collectPath = document.querySelector('#collect-path');
  const collectPreview = document.querySelector('#collect-preview');
  const collectFolder = document.querySelector('#collect-folder');
  let selectedCaptureId,collectionEpoch=0;
  const draftEdits=new Map();
  const captures=()=>enabled('web-capture')?host.use('web-captures').list():[];
  const renderOverview=()=>{
    const model=host.client('overview').query(),pending=model.captures?.pending||[];
    overviewPanel.querySelector('#desktop-overview-drafts').innerHTML=pending.length?pending.slice(0,6).map(({record,draft})=>`<article class="desktop-list-item"><div><strong>${escapeHtml(draft.title)}</strong><small>${escapeHtml(record.title)} · ${draft.date?escapeHtml(draft.date):'日期待确认'}</small></div><button type="button" class="secondary" data-open-capture="${escapeHtml(record.id)}">整理</button></article>`).join(''):'<p class="empty">没有待确认的网页行动。可以采集网页，或导入示例体验。</p>';
    const itemSummary=model.items;
    const rows=[['课程表',model.errors.courses||`${model.courses?.tables||0} 张课表`,'courses'],['事项',model.errors.items||`${itemSummary?.unfinished||0} 项未完成`,'plans'],...(enabled('notes')?[['笔记',model.errors.notes||`${model.notes?.count||0} 则记录${model.notes?.draft?' · 1 份草稿':''}`,'notes']]:[]),['网页采集',model.errors.captures||`${model.captures?.count||0} 条记录 · ${pending.length} 项待确认`,'web-capture']];
    overviewPanel.querySelector('#desktop-overview-drafts').closest('.panel').hidden = !enabled('web-capture');
    overviewPanel.querySelector('#desktop-overview-summary').innerHTML=rows.filter(([, , view]) => enabled(view==='plans'?'items':view)).map(([name,count,view])=>`<article class="desktop-list-item"><div><strong>${name}</strong><small>${count}</small></div><button type="button" class="secondary" data-view="${view}">查看</button></article>`).join('') || '<p class="empty">暂未开启工作区功能，可在插件管理中选择。</p>';
  };
  const renderWebCollection=()=>{
    const records=captures();
    let selected=records.find(item=>item.id===selectedCaptureId) || records[0];
    selectedCaptureId=selected?.id;
    webCapture.querySelector('#desktop-web-total').textContent=`${records.length} 条`;
    webCapture.querySelector('#desktop-web-history').innerHTML=records.length?records.map(record=>`<button type="button" class="desktop-web-record" data-select-capture="${escapeHtml(record.id)}" aria-pressed="${record.id===selectedCaptureId}"><strong>${escapeHtml(record.title)}</strong><small>${record.example?'虚构示例 · ':''}${record.drafts.filter(d=>d.status==='pending').length} 项待确认</small></button>`).join(''):'<p class="empty">采集的网页会保留在这里。</p>';
    collectResult.hidden=!selected;
    webCapture.querySelector('#desktop-web-empty').hidden=Boolean(selected);
    if(!selected) return;
    collectTitle.textContent=selected.title;
    let objectButton=webCapture.querySelector('#desktop-capture-open-object');
    if(!objectButton){objectButton=document.createElement('button');objectButton.id='desktop-capture-open-object';objectButton.type='button';objectButton.className='desktop-object-context';collectTitle.parentElement.append(objectButton);}
    const object=enabled('objects')?host.client('objects').context({collection:'capture',id:selected.id}).object:null;
    objectButton.hidden=!object||!enabled('objects');objectButton.dataset.openObject=object?.id||'';objectButton.textContent=object?`所属：${object.title} · 查看全貌`:'';
    webCapture.querySelector('#collect-source').textContent=selected.url;
    webCapture.querySelector('#desktop-web-example').hidden=!selected.example;
    webCapture.querySelector('#collect-highlights').innerHTML=selected.highlights.map(text=>`<li>${escapeHtml(text)}</li>`).join('');
    webCapture.querySelector('#collect-drafts').innerHTML=selected.drafts.length?selected.drafts.map(draft=>{
      const fields=draftEdits.get(`${selected.id}/${draft.id}`) || draft;
      return `<form class="desktop-web-draft" data-approve-draft="${escapeHtml(draft.id)}" data-capture="${escapeHtml(selected.id)}"><div class="desktop-draft-fields"><label>待办名称<input name="title" required maxlength="160" value="${escapeHtml(fields.title)}" ${draft.status==='added'?'disabled':''} /></label><label>截止日期<input name="date" type="date" value="${escapeHtml(fields.date)}" ${draft.status==='added'?'disabled':''} /></label><button type="submit" class="secondary" ${draft.status==='added' || !enabled('tasks')?'disabled':''}>${draft.status==='added'?'已加入事项':enabled('tasks')?'确认加入事项':'需先开启事项'}</button></div><blockquote>${escapeHtml(draft.evidence)}</blockquote>${draft.dateInferred?'<p class="desktop-web-hint">原文未写完整日期，已按采集当天推算，请核对。</p>':''}</form>`;
    }).join(''):'<p class="desktop-section-copy">未识别到明确行动。重点与原文已保留，不会自动创建待办。</p>';
    collectPreview.textContent=selected.text;
    collectPath.textContent=selected.directory?`原文保存位置：${selected.directory.startsWith('captures/') && workspace.info?.root ? `${workspace.info.root}/${selected.directory}` : selected.directory}`:'示例保存在本机应用数据中，没有实际访问示例网址。';
    collectFolder.hidden=!selected.directory;
    webCapture.querySelector('#collect-links').innerHTML=(selected.links || []).filter(link=>/^https?:\/\//i.test(link.href)).map(link=>`<p><a href="${escapeHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.text)}</a></p>`).join('');
  };
  listen(document,'click',event=>{
    const context=event.target.closest('[data-open-object]');
    if(context){try{if(!enabled('objects'))throw Error('对象视图已关闭，可在插件管理中开启。');host.run('objects.open',context.dataset.openObject);}catch(error){feedback(error.message,'error');}return;}
    const sample=event.target.closest('[data-load-example]');
    if(sample){
      if (!developerMode) { feedback('请先在设置中开启开发者模式。'); return; }
      try{
        const scope=sample.dataset.loadExample;
        workspaceApi.examples(scope,calendar.today());
        if(['all','overview','today','courses'].includes(scope)) {afterSemesterChange();setCourseSettingsOpen(false);}
        if(scope==='web') selectedCaptureId='demo-web-notice';
        syncDeveloperMode();renderToday();renderItems();renderOverview();renderWebCollection();calendarUI.refresh();objectUI.render();host.emit('workspace:changed');
        feedback(`示例已导入。仅补充缺失项，已有修改与完成状态已保留。${['all','overview','today','courses'].includes(scope)?'课表设置可切回原课表。':''}`,'success');
      }catch(error){feedback(`示例导入失败：${error.message}`,'error');}
    }
    const open=event.target.closest('[data-open-capture]');
    if(open)host.client('records').open({collection:'capture',id:open.dataset.openCapture});
  });
  listen(webCapture,'click',event=>{
    const selected=event.target.closest('[data-select-capture]');
    if(selected){selectedCaptureId=selected.dataset.selectCapture;renderWebCollection();subviewMotion(collectResult);}
  });
  listen(webCapture,'input',event=>{
    const form=event.target.closest('[data-approve-draft]');
    if(form)draftEdits.set(`${form.dataset.capture}/${form.dataset.approveDraft}`,{title:form.elements.title.value,date:form.elements.date.value});
  });
  listen(webCapture,'submit',event=>{
    const form=event.target.closest('[data-approve-draft]');
    if(!form)return;
    event.preventDefault();
    if (!enabled('tasks') || !enabled('web-capture')) { feedback('请先在插件管理中开启网页采集与事项。'); return; }
    try{
      const result=host.use('web-captures').approve(form.dataset.capture,form.dataset.approveDraft,{title:form.elements.title.value,date:form.elements.date.value});
      draftEdits.delete(`${form.dataset.capture}/${form.dataset.approveDraft}`);
      renderWebCollection();renderOverview();
      feedback(result.added?'已加入事项，可在“待办”和“今天”页面查看。':'该行动已在待办中，未重复添加。','success');
    }catch(error){feedback(error.message,'error');}
  });
  listen(webCapture.querySelector('#desktop-web-form'),'submit', async event => {
    event.preventDefault();
    if (!enabled('web-capture')) { feedback('请先在插件管理中开启网页采集。'); return; }
    if(collectSubmit.disabled)return;
    const epoch=++collectionEpoch;collectSubmit.disabled = true; collectSubmit.setAttribute('aria-busy','true'); collectSubmit.textContent = '正在抓取…';
    const status=webCapture.querySelector('#collect-status'); status.textContent='正在读取公开网页并整理重点…';
    try {
      const record=await host.client('web-captures').collect(collectUrl.value.trim(),calendar.today());
      if(epoch!==collectionEpoch)return;selectedCaptureId=record.id;renderWebCollection();renderOverview();
      status.textContent=`已整理 ${record.highlights.length} 条重点、${record.drafts.length} 项行动草稿。确认后才会加入待办。`;
      feedback('网页抓取与整理完成。','success');
    } catch (error) {if(epoch!==collectionEpoch)return;status.textContent=`抓取失败：${error.message}`;feedback(status.textContent,'error');}
    finally { if(epoch===collectionEpoch){collectSubmit.disabled = false;collectSubmit.removeAttribute('aria-busy'); collectSubmit.innerHTML = `${icon('download')}抓取并整理`; }}
  });
  listen(collectFolder,'click',async()=>{try{const result=await host.client('web-captures').openFolder();if(!result?.ok||result.error)throw new Error(result?.error || '无法打开保存目录');}catch(error){feedback(error.message,'error');}});
  host.on('journal:closed', () => renderOverview());
  // Every cross-feature action is registered under its owning feature.
  const refreshAssistantViews=()=>{renderToday();renderItems();renderCourses();renderOverview();calendarUI.refresh();objectUI.render();renderWebCollection();};
  window.jeeWeaveAssistantActions=window.jeeWeaveDesktop?.assistant?value=>host.client('assistant').execute(value):createAssistantActions(host,refreshAssistantViews);
  bind('assistant').effect(()=>host.on('assistant:executed',refreshAssistantViews));
  const commands=(owner,entries)=>bind(owner).effect(()=>{const scope=host.scope(owner);for(const[id,action]of Object.entries(typeof entries==='function'?entries():entries))scope.command(id,action);return()=>scope.dispose();});
  commands('items',{'items.schedule':(ref,options)=>planningUI.openSchedule(ref,options),'items.edit':(kind,id,date,type,objectId,origin)=>{if(!id||main.dataset.activeView!=='calendar')host.navigate('plans');planningUI.openItem(kind,id,date,type,objectId,origin);},'items.open':ref=>host.run('items.edit',ref.collection,ref.id)});
  commands('calendar',{'calendar.object':(id,view='week')=>{host.client('objects').get(id);if(!['day','week','month'].includes(view))throw Error('日历视图无效');host.navigate('calendar');if(document.documentElement.dataset.workspaceSkeleton==='loom')skeleton.scopeCalendar(id,view);else calendarUI.scopeCalendar(id,view);}});
  commands('objects',{'objects.open':id=>{host.client('objects').get(id);host.navigate('objects');if(document.documentElement.dataset.workspaceSkeleton==='loom')objectUI.openIn(id);else objectUI.open(id);},
    // 经纬的对象行只挂公共命令：打开这张对象的全貌，不把详情渲染回已隐藏的工作台面板。
    'objects.edit':id=>{host.navigate('objects');objectUI.edit(id);},
    'objects.sheet':id=>{host.navigate('objects');objectUI.openIn(id);}});
  const openCourse=(ref,options={})=>{const result=host.client('records').inspect(ref);if(result.status!=='found')throw Error('课程已不可用，请重新选择。');courseService.select(ref.containerId);host.navigate('courses');afterSemesterChange();if(options.action==='adjust')courseTools.openAdjustment(ref.id,options.date);else {const course=loadCourses().find(c=>c.id===ref.id);if(course)openCourseEditor(course,undefined,options.date);else feedback('这是待安排课程，请在课表中核对原始信息。');}};
  commands('courses',{'courses.open':openCourse,'courses.edit':(id,date,table)=>openCourse({collection:'courseEntry',containerId:table||currentSemester().id,id},{date}),'courses.adjust':(id,date,table)=>openCourse({collection:'courseEntry',containerId:table||currentSemester().id,id},{date,action:'adjust'})});
  commands('web-capture',{'web-captures.open':ref=>{host.client('web-captures').get(ref.id);selectedCaptureId=ref.id;host.navigate('web-capture');renderWebCollection();}});
  commands('workspace',{'records.open':ref=>host.client('records').open(ref)});
  bind('notes').effect(()=>{journalFeature.reconcile(true);return()=>journalFeature.reconcile(false);});
  bind('items').onStop(()=>resetPlanningEditors());bind('courses').onStop(()=>{courseOverlay.close({force:true,restoreFocus:false});courseTools.close();});bind('objects').onStop(()=>objectUI.hide());
  bind('web-capture').onStop(()=>{collectionEpoch++;collectSubmit.disabled=false;collectSubmit.removeAttribute('aria-busy');collectSubmit.innerHTML=`${icon('download')}抓取并整理`;});
  bind('course-import').onStop(()=>{portalOpenEpoch++;portalCaptureEpoch++;for(const[id,text,mark]of [['desktop-open-portal','打开 WebVPN 登录','login'],['desktop-capture-course','抓取并导入','download']]){const button=courseNode('#'+id);button.disabled=false;button.removeAttribute('aria-busy');button.innerHTML=icon(mark)+text;}});
  bind('workspace').onStop(()=>clearTimeout(noticeTimer));
  // Export user-facing business methods, never storage adapters, callbacks or transaction internals.
  const publicMethods={
    items:['list','get','save','update','addExecution','toggle','setPhase','remove'],
    courses:['list','current','onDate','select','create','remove','saveCourse','deleteCourse'],
    objects:['list','get','detail','save','archive','assign','unassign'],
    journal:['list','get','change'],
    calendar:['preferences','savePreferences','query'],today:['query'],overview:['query'],
    'web-captures':['list','get','collect','openFolder','approve'],
    search:['query'],
    workspace:['export','openFolder']
  };
  const owners={journal:'notes',search:'workspace','web-captures':'web-capture'};
  for(const [service,methods]of Object.entries(publicMethods)){
    const owner=owners[service]||service;
    commands(owner,()=>Object.fromEntries(methods.filter(method=>typeof host.use(service)[method]==='function').map(method=>[service+'.'+method,(...args)=>{
      const api=host.use(service);if(typeof api[method]!=='function')throw Error('此公共操作不可用');
      return api[method](...args);
    }])));
  }
  const uiCommands={
    'settings.open':()=>host.navigate('settings'),'plugins.open':()=>host.navigate('plugins'),
    'courses.settings':()=>{host.navigate('courses');courseNode('#desktop-open-course-settings').click();},
    'courses.import':()=>{host.run('courses.settings');courseNode('#desktop-open-import').click();},
    'courses.batch':()=>{host.run('courses.settings');courseNode('#desktop-open-batch').click();},
    'courses.schedule':()=>{host.run('courses.settings');courseNode('#desktop-tab-schedule').click();},
    'notes.new':()=>{host.navigate('notes');journalFeature.create();},
    'objects.new':()=>{host.navigate('objects');objectUI.create();},
    'plugins.set':(id,value)=>{if(typeof value!=='boolean')throw Error('功能开关必须为true或false');if(id==='notes'&&!value)journalFeature.leave();workspaceApi.setModule(id,value);modulePreferences=workspaceApi.modules();syncModules();modulesUI.refresh();},
    'settings.theme':id=>{const button=[...settingsPanel.querySelectorAll('button[data-theme]')].find(b=>b.dataset.theme===id);if(!button)throw Error('主题不存在，请先在设置查看可选主题');button.click();},
    'workspace.skeleton':value=>{if(!skeleton)throw Error('当前平台不支持切换骨架。');if(!['loom','workbench'].includes(value))throw Error('骨架名称无效。');if(skeleton.current().skeleton===value)return;if(document.querySelector('dialog[open]'))throw Error('请先保存或关闭当前编辑面板，再切换骨架。');skeleton.select(value);},
    'settings.developer':value=>{if(typeof value!=='boolean')throw Error('开发者模式必须是 true 或 false');const input=settingsPanel.querySelector('#desktop-developer-mode');if(input&&input.checked!==value)input.click();},
    // 示例导入与清空数据只在开发者模式里可用；命令只复用同一个入口，不另写一套业务判断。
    'workspace.examples':scope=>{if(!workspaceApi.developerMode())throw Error('请先开启开发者模式。');const button=[...document.querySelectorAll('[data-load-example]')].find(item=>item.dataset.loadExample===scope);if(!button)throw Error('没有这个示例范围。');button.click();},
    'workspace.reset-open':()=>{if(!workspaceApi.developerMode())throw Error('请先开启开发者模式。');resetSection.querySelector('#desktop-open-reset').click();},
    'today.other':()=>openTodayOther(),
    'calendar.open':()=>host.navigate('calendar'),'today.open':()=>host.navigate('today'),'overview.open':()=>host.navigate('overview')
  };
  for(const [name,action]of Object.entries(uiCommands))commands(name.startsWith('notes.')?'notes':name.split('.')[0],{[name]:action});
  if(window.jeeWeaveDesktop?.assistant){
    mountAssistantPlugin({runtime,host,settingsPanel,navigateSettings:()=>host.navigate('settings')});
  }
  if(window.jeeWeaveDesktop?.reminders){
    mountReminderPlugin({runtime,host,todayPanel,navigateReminders:()=>host.navigate('reminders'),registerPage:(page,button)=>{
      pages.reminders=page;page.dataset.page='reminders';page.dataset.pluginPage='';main.append(page);button.dataset.view='reminders';
      const unregister=host.page('reminders',{owner:'reminders',leave:()=>{},enter:()=>{journalFeature.leave();playPageMotion.prepare(main,pages[currentView]);hideBaseViews();skeleton?.beforeShow('reminders',page);page.hidden=false;currentView='reminders';main.dataset.activeView='reminders';skeleton?.afterShow('reminders',page);main.scrollTop=0;setActive('reminders');playPageMotion(page,1);}});
      return()=>{if(host.currentPage==='reminders')host.navigate('overview');skeleton?.removePage(page);unregister();delete pages.reminders;};
    }});
  }
  listen(window,'pagehide',()=>runtime.dispose());
  installDesignInputs({bindings:bind('workspace')});
  installDesktopExperience({host,bindings:bind('workspace'),dust:desktopDesign.dust,feedback,refresh:()=>{if(enabled('items'))renderItems();if(enabled('today'))renderToday();if(enabled('overview'))renderOverview();if(enabled('calendar'))calendarUI.refresh();if(enabled('objects'))objectUI.render();}});
  // 经纬的 #页名 只在最终落页时读一次；放在这里，才不会又被启动时的 overview 覆盖。
  const deepPage=location.hash.replace(/^#/,'');
  syncModules();renderCourses();renderOverview();renderWebCollection();main.dataset.activeView='overview';skeleton?.start();host.navigate(deepPage&&host.inventory().pages.includes(deepPage)?deepPage:'overview');
})();
