(() => {
  'use strict'

  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const wait = ms => new Promise(resolve => setTimeout(resolve, reduced ? Math.min(ms, 240) : ms))
  const clone = value => JSON.parse(JSON.stringify(value))
  const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))

  const TODAY = 3
  const H0 = 8 * 60
  const H1 = 22 * 60
  const NOW = 14 * 60 + 32

  const TYPE_LABEL = { task: '事项', note: '笔记', cost: '费用', milestone: '里程碑' }
  const KIND_LABEL = { course: '课程', project: '项目', club: '社团', life: '生活', deadline: '截止', blank: '留白' }
  const SOURCE_LABEL = { chat: '群消息', email: '邮件', web: '网页', voice: '语音', photo: '拍照', note: '收件箱' }
  const SOURCE_CLASS = { chat: 'src-chat', email: 'src-email', web: 'src-web', voice: 'src-voice', photo: 'src-photo', note: 'src-note' }

  const defaultProfile = () => ({
    name: '张同学', email: 'zhang@example.com', school: '南京邮电大学', major: '土木工程',
    grade: '大三', studentId: 'B23040118', phone: '138 0000 2481',
    bio: '把课程、竞赛和随记放在同一个工作台里。'
  })

  const state = {
    view: 'today',
    density: 'comfortable',
    itemsFilter: 'all',
    blocks: [],
    extraItems: [],
    inbox: [],
    courses: [],
    occurrenceEdits: {},
    courseWeek: 0,
    calMode: 'month',
    calCursor: '2026-11-12',
    noteQuery: '',
    noteShow: 'active',
    object: 'contest',
    objTab: 'tasks',
    stages: { contest: 2, mechanics: 2, club: 1, life: 1 },
    share: new Set(),
    archived: new Set(),
    alarms: new Set(),
    captureSource: 'chat',
    typeFilter: 'all',
    extractChecked: new Set(),
    extractEdits: new Map(),
    followPage: true,
    loggedIn: false,
    synced: false,
    syncBusy: false,
    acctMode: 'login',
    acctTab: 'profile',
    acctConfirmDelete: false,
    profile: defaultProfile(),
    acctSwitches: { twoFactor: false, cloudAi: true, classShare: false },
    pendingBackup: null,
    pendingCsv: null,
    plugins: { calendar: true, ledger: false, focus: true, refman: false },
    interfaces: { school: true, mail: true, web: true },
    theme: 'classic',
    switches: { 'cloud-ai': false, 'class-share': false },
    mapStatus: 'all',
    paletteIndex: 0,
    paletteQuery: '',
    assistMode: 'dock',
    floatPos: null,
    overlay: null,
    lastFocus: null
  }

  const initialBlocks = () => [
    { id: 'mon-course', day: 0, start: 600, end: 700, title: '材料力学', place: '实验楼 A302', kind: 'course', done: true },
    { id: 'mon-build', day: 0, start: 1140, end: 1230, title: '结构建模', place: '宿舍', kind: 'project' },
    { id: 'tue-club', day: 1, start: 840, end: 900, title: '摄影社例会', place: '学生活动中心', kind: 'club' },
    { id: 'wed-course', day: 2, start: 510, end: 605, title: '材料力学', place: '实验楼 A302', kind: 'course', done: true },
    { id: 'wed-return', day: 2, start: 960, end: 990, title: '归还社团器材', place: '器材室', kind: 'club' },
    { id: 'thu-course', day: 3, start: 510, end: 605, title: '材料力学', place: '实验楼 A302', kind: 'course', done: true },
    { id: 'thu-sort', day: 3, start: 620, end: 650, title: '整理收件箱', place: '自己留的 30 分钟', kind: 'life', done: true },
    { id: 'thu-build', day: 3, start: 840, end: 940, title: '结构建模', place: '竞赛 · 设计阶段', kind: 'project' },
    { id: 'thu-teacher', day: 3, start: 960, end: 1000, title: '和王老师确认节点板', place: '实验楼 3 层', kind: 'project', alarm: true },
    { id: 'thu-build2', day: 3, start: 1140, end: 1230, title: '结构建模', place: '今晚的主要任务', kind: 'project' },
    { id: 'thu-draft', day: 3, start: 1290, end: 1320, title: '提交报名表草稿', place: '截止前先发一版', kind: 'deadline' },
    { id: 'fri-deadline', day: 4, start: 720, end: 750, title: '交报名表', place: '班长 · 12:00 截止', kind: 'deadline' },
    { id: 'sat-test', day: 5, start: 600, end: 720, title: '加载测试', place: '结构实验室', kind: 'project' },
    { id: 'sun-report', day: 6, start: 1290, end: 1320, title: '实验报告截止', place: '助教邮箱 · 22:00', kind: 'deadline' }
  ]

  const initialInbox = () => [
    { id: 'ib1', source: 'chat', text: '周五 12:00 前把报名表交给班长', meta: '来自「大三结构设计」· 8 分钟前', type: 'task' },
    { id: 'ib2', source: 'email', text: '助教：实验报告可以申请延期到周一', meta: '结构实验 · 今天 09:40', type: 'task' },
    { id: 'ib3', source: 'voice', text: '周五顺路取打印的图纸', meta: '语音转写 · 今天 09:12', type: 'task' }
  ]

  const SOURCES = {
    chat: {
      label: '群消息', time: '8 分钟前', src: 'src-chat',
      text: '周六上午 9 点在结构实验室集合，带电脑、计算器和节点板草稿。',
      meta: '识别到 1 个时间点 · 1 个地点 · 来源已记录',
      items: [
        { text: '周六 09:00 在结构实验室集合', type: 'task', due: '周六 09:00' },
        { text: '带电脑、计算器、节点板草稿', type: 'note', due: '备赛清单' }
      ]
    },
    email: {
      label: '邮件', time: '今天 09:40', src: 'src-email',
      text: '助教：第 12 周实验报告可以申请延期到周一 22:00，需要在周五前发邮件说明原因。',
      meta: '识别到 2 个时间点 · 来源：结构实验课程邮箱',
      items: [
        { text: '周五前发邮件申请实验报告延期', type: 'task', due: '周五前' },
        { text: '周一 22:00 前提交实验报告', type: 'milestone', due: '11/17 22:00' }
      ]
    },
    web: {
      label: '网页', time: '今天 08:15', src: 'src-web',
      text: '竞赛官网更新：提交格式改为 PDF/A，单页不超过 5 MB，12 月 6 日 24:00 截止。',
      meta: '持续关注 1 个页面 · 本次有 2 处变化',
      items: [
        { text: '提交格式改为 PDF/A', type: 'note', due: '参考' },
        { text: '比赛提交截止 12/06 24:00', type: 'milestone', due: '12/06 24:00' }
      ]
    },
    voice: {
      label: '语音', time: '今天 09:12', src: 'src-voice',
      text: '（语音转写）记得周五取打印的图纸，顺便问一下能不能加急。',
      meta: '已转写 12 秒语音 · 原文保留',
      items: [
        { text: '周五取打印的图纸', type: 'task', due: '周五' },
        { text: '问打印店能不能加急', type: 'task', due: '周五' }
      ]
    },
    photo: {
      label: '拍照', time: '昨天 21:30', src: 'src-photo',
      text: '识别到 1 页通知：报名需提交队员名单与学号；材料费 50 元/队。',
      meta: '识别 1 页 · 2 个字段 · 原件保留',
      items: [
        { text: '提交队员名单与学号', type: 'task', due: '报名时' },
        { text: '材料费 50 元/队', type: 'cost', due: '¥50' }
      ]
    }
  }

  const OBJECTS = {
    contest: {
      name: '结构设计竞赛', kicker: '项目 · 进行中', mark: 'mark-project', icon: 'i-diamond',
      chips: [{ label: '关联：材料力学', object: 'mechanics' }, { label: '4 位成员' }, { label: '截止 12/06' }],
      stages: ['报名', '组队', '设计', '备赛', '比赛'],
      stageNotes: [
        '材料已经提交，等学校确认。',
        '4 人已确认，陈同学还在等确认。',
        '还剩 2 天：完成节点板尺寸与加载方案。',
        '12 月 2 日开始，留出 4 个晚上建模。',
        '12 月 6 日 09:00，地点待通知。'
      ],
      tasks: [
        { text: '收集节点板尺寸', meta: '来自邮件 · 同时关联「材料力学」', tag: '课程 + 项目', done: true, when: '11/11' },
        { text: '完成节点板 CAD 初稿', meta: '今天 19:00 · 90 分钟', alarm: 'thu-build2', done: false, when: '今天' },
        { text: '打印 1:5 节点板图', meta: '收件箱中的群消息', tag: '群消息', done: false, when: '周五' },
        { text: '和王老师确认节点板厚度', meta: '今天 16:00 · 课后询问', tag: '闹钟 15:50', tagOn: true, done: false, when: '今天' }
      ],
      notes: [
        {
          kicker: '备赛笔记', src: 'src-amber', meta: '今天 14:32 · 3 处引用', title: '节点板受力笔记',
          body: '顶部加载时节点板先在中部屈曲；厚度每加 1 mm，位移下降约 8%。老师提醒不要只看强度，还要留出加工余量。',
          purposes: ['备赛', '参考'], links: ['材料力学'], attachments: ['节点板.pdf · 1.2 MB', '加载照片 ×3'],
          history: [['v3', '今天 14:32 · 补了加载方式'], ['v2', '周二 21:10 · 改了厚度'], ['v1', '11/02 19:40 · 初稿']]
        },
        {
          kicker: '回顾', src: 'src-teal', meta: '5 条相关笔记', title: '这周关于节点板的记录',
          body: '厚度、加载方式、老师的两条提醒。可以合成一页备赛回顾，下次直接看这一页。', review: true
        }
      ],
      costs: [
        { name: '节点板材料', meta: '今天 · 结构实验室', kind: '材料', amount: 86 },
        { name: '打印 1:5 图纸', meta: '周二 · 打印店', kind: '打印', amount: 12 },
        { name: '报名费', meta: '11/02 · 4 人分摊', kind: '报名', amount: 50 }
      ],
      members: [
        { name: '张同学', meta: '我 · 创建者', perm: '可编辑' },
        { name: '李同学', meta: '负责建模', perm: '可编辑' },
        { name: '王同学', meta: '负责材料', perm: '只读', read: true },
        { name: '陈同学', meta: '还没接受邀请', perm: '待加入', wait: true }
      ],
      files: [
        { name: '竞赛通知.pdf', meta: '来自邮件 · 11/10', size: '320 KB' },
        { name: '节点板.dwg', meta: '本机 · 今天 14:20', size: '1.8 MB' },
        { name: '加载照片 ×3', meta: '拍照整理 · 昨天', image: true, size: '12.4 MB' }
      ]
    },
    mechanics: {
      name: '材料力学', kicker: '课程 · 第 11 周', mark: 'mark-course', icon: 'i-course',
      chips: [{ label: '王老师' }, { label: '实验楼 A302' }, { label: '16 周' }],
      stages: ['第 9 周', '第 10 周', '第 11 周', '第 12 周', '期末'],
      stageNotes: [
        '弯曲变形与刚度。',
        '组合变形，作业已交。',
        '本周有实验报告，周日 22:00 截止。',
        '第 12 周开始复习与演示。',
        '期末复习清单已经生成。'
      ],
      tasks: [
        { text: '完成第 11 周实验报告', meta: '周日 22:00 截止', tag: '截止', done: false, when: '周日' },
        { text: '复习弯曲应力', meta: '今天 20:00 · 40 分钟', done: false, when: '今天' },
        { text: '交实验数据给助教', meta: '已发送 · 昨天', done: true, when: '11/12' }
      ],
      notes: [
        { kicker: '课程笔记', src: 'src-amber', meta: '周二 19:20 · 2 处引用', title: '弯曲应力的三个假设', body: '平面假设、单向受力假设、小变形假设。做题前先确认适用条件，再套公式。', purposes: ['复习'], links: ['第 11 周课次'], attachments: ['第 12 周课件.pdf'], history: [['v2', '今天 10:02 · 补了公式'], ['v1', '周二 19:20 · 初稿']] }
      ],
      costs: [
        { name: '教材', meta: '开学 · 书店', kind: '教材', amount: 68 },
        { name: '打印课件', meta: '周二 · 打印店', kind: '打印', amount: 16 }
      ],
      members: [
        { name: '张同学', meta: '我 · 学生', perm: '可编辑' },
        { name: '王老师', meta: '课程教师', perm: '只读', read: true },
        { name: '助教', meta: '批改实验报告', perm: '只读', read: true }
      ],
      files: [
        { name: '第 12 周课件.pdf', meta: '课程资料 · 今天', size: '2.4 MB' },
        { name: '实验指导.pdf', meta: '课程资料 · 上周', size: '860 KB' }
      ]
    },
    club: {
      name: '摄影社', kicker: '社团 · 进行中', mark: 'mark-club', icon: 'i-users',
      chips: [{ label: '5 位成员' }, { label: '例会周二' }, { label: '本月 2 次外拍' }],
      stages: ['招新', '第一次例会', '外拍', '社团展', '换届'],
      stageNotes: [
        '招新结束，收到 18 份报名。',
        '第一次例会已经开完。',
        '本月准备一次夜景外拍。',
        '社团展在 12 月，主题待定。',
        '下学期换届。'
      ],
      tasks: [
        { text: '整理外拍照片', meta: '周六前 · 选 12 张', done: false, when: '周六' },
        { text: '交社团展方案', meta: '下周三 · 一页纸', done: false, when: '下周三' },
        { text: '归还社团器材', meta: '已归还 · 周三', done: true, when: '11/12' }
      ],
      notes: [
        { kicker: '外拍记录', src: 'src-teal', meta: '上周日 · 6 张照片', title: '夜景外拍参数', body: 'ISO 800、f/2.8、1/30 秒，三脚架固定。下次带快门线，长曝光会更稳。', purposes: ['复盘', '参考'], links: ['摄影社'], attachments: ['照片精选 ×6'] }
      ],
      costs: [
        { name: '冲印照片', meta: '周一 · 冲印店', kind: '冲印', amount: 30 },
        { name: '相机电池', meta: '上周 · 网购', kind: '器材', amount: 45 }
      ],
      members: [
        { name: '张同学', meta: '我 · 成员', perm: '可编辑' },
        { name: '周同学', meta: '社长', perm: '可编辑' },
        { name: '吴同学', meta: '活动记录', perm: '可编辑' }
      ],
      files: [
        { name: '外拍精选.zip', meta: '本机 · 上周日', image: true, size: '48 MB' },
        { name: '社团章程.pdf', meta: '共享 · 9 月', size: '210 KB' }
      ]
    },
    life: {
      name: '生活', kicker: '账目 · 本月', mark: 'mark-life', icon: 'i-receipt',
      chips: [{ label: '本月 8 笔' }, { label: '3 件杂事' }, { label: '本地保存' }],
      stages: ['今天', '本周', '本月', '下月', '学期'],
      stageNotes: [
        '两件杂事，一笔账。',
        '本周预算还剩 120 元。',
        '本月支出比上月少 8%。',
        '下月房租与教材要提前留出。',
        '学期账目可整体导出。'
      ],
      tasks: [
        { text: '取快递', meta: '今天 · 菜鸟驿站', done: true, when: '今天' },
        { text: '记本月账', meta: '周日晚上 · 10 分钟', done: false, when: '周日' },
        { text: '预约体检', meta: '下周一 · 校医院', done: false, when: '下周一' }
      ],
      notes: [
        { kicker: '月度记录', src: 'src-teal', meta: '本月 · 8 笔', title: '这个月的开销', body: '教材和材料费占了大头，外卖比上月少了 4 次。下月把打印费并进项目账。', purposes: ['参考'], links: ['生活'] }
      ],
      costs: [
        { name: '午餐', meta: '今天 · 食堂', kind: '餐饮', amount: 18 },
        { name: '地铁', meta: '今天 · 通勤', kind: '交通', amount: 6 },
        { name: '洗衣', meta: '昨天 · 宿舍楼', kind: '日用', amount: 12 }
      ],
      members: [{ name: '张同学', meta: '只有我', perm: '可编辑' }],
      files: [{ name: '本月账单.csv', meta: '导出 · 今天', size: '8 KB' }]
    }
  }

  const WEEK_START = new Date(2026, 10, 9)
  const DEMO_TODAY = new Date(2026, 10, 12)
  const DAY_LABEL = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

  const PERIODS = [
    { start: 480, end: 525 }, { start: 535, end: 580 },
    { start: 600, end: 645 }, { start: 655, end: 700 },
    { start: 810, end: 855 }, { start: 865, end: 910 },
    { start: 930, end: 975 }, { start: 985, end: 1030 },
    { start: 1110, end: 1155 }, { start: 1165, end: 1210 },
    { start: 1220, end: 1265 }, { start: 1275, end: 1320 }
  ]

  const seedCourses = () => [
    { id: 'c-mech-mon', name: '材料力学', teacher: '王老师', room: '实验楼 A302', day: 0, start: 3, end: 4, weekFrom: 1, weekTo: 16, color: 'course' },
    { id: 'c-mech-wed', name: '材料力学', teacher: '王老师', room: '实验楼 A302', day: 2, start: 1, end: 2, weekFrom: 1, weekTo: 16, color: 'course' },
    { id: 'c-mech-thu', name: '材料力学', teacher: '王老师', room: '实验楼 A302', day: 3, start: 1, end: 2, weekFrom: 1, weekTo: 16, color: 'course' },
    { id: 'c-math-mon', name: '高等数学', teacher: '李老师', room: '教一 204', day: 0, start: 1, end: 2, weekFrom: 1, weekTo: 16, color: 'math' },
    { id: 'c-math-fri', name: '高等数学', teacher: '李老师', room: '教一 204', day: 4, start: 3, end: 4, weekFrom: 1, weekTo: 16, color: 'math' },
    { id: 'c-english-tue', name: '大学英语', teacher: '周老师', room: '教二 311', day: 1, start: 3, end: 4, weekFrom: 1, weekTo: 16, color: 'english' },
    { id: 'c-physics-tue', name: '大学物理', teacher: '陈老师', room: '教三 108', day: 1, start: 5, end: 6, weekFrom: 1, weekTo: 16, color: 'physics' },
    { id: 'c-physics-fri', name: '大学物理', teacher: '陈老师', room: '教三 108', day: 4, start: 1, end: 2, weekFrom: 1, weekTo: 16, color: 'physics' },
    { id: 'c-lab-sat', name: '结构实验', teacher: '刘老师', room: '结构实验室', day: 5, start: 2, end: 4, weekFrom: 2, weekTo: 15, color: 'lab' },
    { id: 'c-pe-fri', name: '体育', teacher: '赵老师', room: '东操场', day: 4, start: 7, end: 8, weekFrom: 1, weekTo: 16, color: 'lab' }
  ]

  const SEED_OBJECTS = clone(OBJECTS)
  const SEED_BLOCKS = initialBlocks()
  const SEED_INBOX = initialInbox()
  const SEED_COURSES = seedCourses()

  const pad2 = value => String(value).padStart(2, '0')
  const dateKey = date => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  const parseDateKey = key => {
    const [year, month, day] = String(key).split('-').map(Number)
    return new Date(year, (month || 1) - 1, day || 1)
  }
  const addDays = (date, amount) => {
    const copy = new Date(date)
    copy.setDate(copy.getDate() + amount)
    return copy
  }
  const startOfWeekDate = date => addDays(date, -((date.getDay() + 6) % 7))
  const weekdayIndex = date => (date.getDay() + 6) % 7
  const weekNumberFor = date => 11 + Math.round((startOfWeekDate(date) - WEEK_START) / 604800000)
  const mdLabel = date => `${date.getMonth() + 1}/${date.getDate()}`
  const fullDateLabel = date => `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${DAY_LABEL[weekdayIndex(date)]}`
  const periodRange = (start, end) => start === end ? `第 ${start} 节` : `第 ${start}–${end} 节`

  const proposalSnapshots = new WeakMap()

  const fmt = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

  // ---------- toast ----------

  function toast(message, action) {
    const region = $('#toast-region')
    const el = document.createElement('div')
    el.className = 'toast'
    const text = document.createElement('span')
    text.textContent = message
    el.append(text)
    let timer
    const remove = () => {
      clearTimeout(timer)
      el.classList.add('is-out')
      setTimeout(() => el.remove(), reduced ? 0 : 220)
    }
    if (action) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'toast-action'
      button.textContent = action.label
      button.addEventListener('click', () => { remove(); action.run() })
      el.append(button)
    }
    region.append(el)
    while (region.children.length > 3) region.firstElementChild.remove()
    timer = setTimeout(remove, action ? 4600 : 2800)
  }

  // ---------- views ----------

  function setView(name) {
    if (!['today', 'items', 'courses', 'calendar', 'objects', 'object', 'map'].includes(name)) return
    state.view = name
    $$('.view[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== name })
    const crumb = { today: '今天', items: '事项', courses: '课程表', calendar: '日历', objects: '对象', object: OBJECTS[state.object].name, map: '地图' }[name]
    $('#crumb-view').textContent = crumb
    $$('.fn-item[data-view], .mnav-item[data-view]').forEach(button => {
      const current = button.dataset.view === name
      if (current) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
      if (button.classList.contains('mnav-item')) button.classList.toggle('is-on', current)
    })
    $$('.obj-item[data-object], .tree-leaf[data-object]').forEach(button => {
      button.classList.toggle('is-active', name === 'object' && button.dataset.object === state.object)
    })
    if (name === 'today') renderToday()
    if (name === 'items') renderItems()
    if (name === 'courses') renderCourses()
    if (name === 'calendar') renderCalendar()
    if (name === 'object' || name === 'objects') renderObject()
    $('#main').scrollTop = 0
    closeAssistant()
    setProjects(false, false)
    closeIntake()
  }

  // ---------- today ----------

  const kindTag = block => (block.kind === 'deadline' ? '截止' : KIND_LABEL[block.kind])

  function tlItem(block) {
    const alarm = block.alarm
      ? `<button class="tl-alarm is-on" type="button" data-alarm="${block.id}" aria-pressed="true" aria-label="关闭闹钟"><svg class="icon icon-sm"><use href="#i-bell"/></svg></button>`
      : `<button class="tl-alarm" type="button" data-alarm="${block.id}" aria-pressed="false" aria-label="设置闹钟"><svg class="icon icon-sm"><use href="#i-bell"/></svg></button>`
    return `<li class="tl-item kind-${block.kind}${block.done ? ' is-done' : ''}">
      <span class="tl-time">${fmt(block.start)}</span>
      <span class="tl-rail"><span class="tl-dot"></span></span>
      <div class="tl-card">
        <div class="tl-main"><b>${esc(block.title)}</b><small>${esc(block.place || kindTag(block))}</small></div>
        <div class="tl-tags">
          <span class="chip chip-xs">${kindTag(block)}</span>
          ${alarm}
          <button class="tl-check" type="button" data-tl-toggle="${block.id}" aria-pressed="${block.done}" aria-label="标记完成"><svg class="icon icon-sm"><use href="#i-check"/></svg></button>
        </div>
      </div>
    </li>`
  }

  function renderToday() {
    const items = state.blocks.filter(block => block.day === TODAY).sort((a, b) => a.start - b.start)
    let html = ''
    let nowPlaced = false
    for (const block of items) {
      if (!nowPlaced && block.start > NOW) {
        html += '<li class="now-line"><time>14:32</time><span class="now-rule"><i></i></span></li>'
        nowPlaced = true
      }
      html += tlItem(block)
    }
    if (!nowPlaced) html += '<li class="now-line"><time>14:32</time><span class="now-rule"><i></i></span></li>'
    $('#today-timeline').innerHTML = html
    $('#nav-today-count').textContent = items.length
    const done = items.filter(block => block.done).length
    const alarms = items.filter(block => block.alarm).length
    $('#today-summary').textContent = `${items.length} 件事 · ${done} 件已完成${alarms ? ` · ${alarms} 个提醒` : ''}`
    $('.today-main').classList.toggle('is-compact', state.density === 'compact')
  }

  // ---------- items ----------

  function itemEntries() {
    const list = []
    state.blocks.forEach(block => {
      if (block.kind === 'course' || block.kind === 'blank') return
      list.push({ ...block, date: addDays(WEEK_START, block.day), type: 'block' })
    })
    state.extraItems.forEach(item => {
      if (item.kind === 'course' || item.kind === 'blank') return
      list.push({ ...item, date: parseDateKey(item.date), type: 'extra' })
    })
    return list.sort((a, b) => a.date - b.date || a.start - b.start)
  }

  function itemRow(item) {
    const time = `${fmt(item.start)}–${fmt(item.end)}`
    return `<li class="task-item items-row${item.done ? ' is-done' : ''}">
      <label class="check"><input type="checkbox" data-item-done="${item.id}" ${item.done ? 'checked' : ''} aria-label="标记完成" /><span></span></label>
      <button class="items-toggle" type="button" data-item-open="${item.id}">
        <span class="task-body"><b>${esc(item.title)}</b><small>${time}${item.place ? ` · ${esc(item.place)}` : ''}</small></span>
        <span class="chip chip-xs">${kindTag(item)}</span>
        ${item.alarm ? '<span class="chip chip-xs is-on">提醒</span>' : ''}
      </button>
    </li>`
  }

  function renderItems() {
    const board = $('#items-board')
    if (!board) return
    const all = itemEntries()
    const open = all.filter(item => !item.done)
    const done = all.filter(item => item.done)
    const shown = state.itemsFilter === 'open' ? open : state.itemsFilter === 'done' ? done : all
    $$('[data-items-filter]').forEach(button => {
      const on = button.dataset.itemsFilter === state.itemsFilter
      button.classList.toggle('is-on', on)
      button.setAttribute('aria-pressed', String(on))
    })
    const count = $('#nav-items-count')
    if (count) count.textContent = open.length
    $('#items-summary').textContent = `${open.length} 件待做 · ${done.length} 件已完成 · 共 ${all.length} 件`
    if (!shown.length) {
      board.innerHTML = `<p class="items-empty">${state.itemsFilter === 'done' ? '还没有完成的事项。' : '这里空了。可以按「新事项」加一条。'}</p>`
      return
    }
    const groups = new Map()
    shown.forEach(item => {
      const key = dateKey(item.date)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(item)
    })
    board.innerHTML = Array.from(groups.entries()).map(([key, entries]) => {
      const date = parseDateKey(key)
      const note = key === dateKey(DEMO_TODAY) ? '今天' : `第 ${weekNumberFor(date)} 周`
      return `<section class="items-group" aria-label="${fullDateLabel(date)}">
        <header class="items-day"><b>${fullDateLabel(date)}</b><span>${note} · ${entries.length} 件</span></header>
        <ul class="task-list">${entries.map(itemRow).join('')}</ul>
      </section>`
    }).join('')
  }

  // ---------- inbox ----------

  const PLAN_SLOTS = [
    { day: TODAY, start: 960, label: '今天 16:00' },
    { day: TODAY, start: 1110, label: '今天 18:30' },
    { day: TODAY, start: 1230, label: '今晚 20:30' }
  ]

  function renderInbox() {
    const list = $('#inbox-list')
    $('#inbox-count').textContent = state.inbox.length
    if (!state.inbox.length) {
      list.innerHTML = '<li class="inbox-empty">收件箱空了。按 ⌘K 再收一条。</li>'
      return
    }
    list.innerHTML = state.inbox.map(item => `<li class="inbox-item" data-inbox-id="${item.id}">
      <span class="src ${SOURCE_CLASS[item.source] || 'src-note'}">${SOURCE_LABEL[item.source] || '信息'}</span>
      <div class="inbox-body"><p>${esc(item.text)}</p><small>${esc(item.meta)} · ${TYPE_LABEL[item.type] || '事项'}</small>${item.originalText ? `<details class="capture-evidence"><summary>原文与整理方式</summary><blockquote>${esc(item.originalText)}</blockquote><small>${item.extraction === 'local-rules' ? '本地规则整理 · 已人工确认' : '示例草稿'}</small></details>` : ''}</div>
      <button class="mini-btn" type="button" data-plan="${item.id}" aria-expanded="false">排进今天</button>
      <div class="plan-choices" data-plan-for="${item.id}" hidden>
        <span>排到</span>
        ${PLAN_SLOTS.map((slot, index) => `<button type="button" data-plan-to="${item.id}:${index}">${slot.label}</button>`).join('')}
      </div>
    </li>`).join('')
  }

  function nextFree(day, start, duration, ignoreId) {
    let cursor = Math.max(start, H0)
    const occupied = state.blocks.filter(block => block.day === day && block.kind !== 'course' && block.kind !== 'blank' && block.id !== ignoreId)
    const date = addDays(WEEK_START, day)
    occupied.push(...entriesForDate(date).filter(entry => entry.type === 'course'))
    while (cursor + duration <= H1) {
      if (!occupied.some(block => cursor < block.end && cursor + duration > block.start)) return cursor
      cursor += 15
    }
    return null
  }

  function planInbox(id, slotIndex) {
    const item = state.inbox.find(entry => entry.id === id)
    if (!item) return
    const slot = PLAN_SLOTS[slotIndex]
    if (!slot) return
    const start = nextFree(slot.day, slot.start, 45)
    if (start === null) { toast('这天没有足够空位，信息仍在收件箱。请换一个时段。'); return }
    const snapshot = snapshotBusiness()
    state.inbox = state.inbox.filter(entry => entry.id !== id)
    state.blocks.push({
      id: `inbox-${id}-${Date.now()}`,
      day: slot.day,
      start,
      end: start + 45,
      title: item.text,
      originalText: item.originalText || '', evidence: item.evidence || '', extraction: item.extraction || '',
      place: '从收件箱排入',
      kind: item.type === 'cost' ? 'life' : 'project'
    })
    renderInbox()
    renderToday()
    renderItems()
    toast(`已排进今天 ${fmt(start)} · 已避开冲突`, { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已撤销排程，信息回到收件箱') } })
  }

  // ---------- object ----------

  function taskTemplate(task, index) {
    const alarm = task.alarm
      ? `<button class="icon-btn alarm-btn${taskOrBlockAlarm(task.alarm) ? ' is-on' : ''}" type="button" data-alarm="${task.alarm}" aria-pressed="${taskOrBlockAlarm(task.alarm)}" aria-label="设置系统闹钟"><svg class="icon icon-sm"><use href="#i-bell"/></svg></button>`
      : ''
    const tag = task.tag ? `<span class="chip chip-xs${task.tagOn ? ' is-on' : ''}">${task.tag}</span>` : ''
    return `<li class="task-item${task.done ? ' is-done' : ''}">
      <label class="check"><input type="checkbox" data-task-index="${index}" ${task.done ? 'checked' : ''} /><span></span></label>
      <div class="task-body"><b>${esc(task.text)}</b><small>${esc(task.meta || '')}</small></div>
      ${alarm}${tag}<time>${task.when || ''}</time>
    </li>`
  }

  function taskOrBlockAlarm(id) {
    const block = state.blocks.find(entry => entry.id === id)
    return block ? Boolean(block.alarm) : state.alarms.has(id)
  }

  function noteTemplate(note, index) {
    if (note.review) {
      return `<article class="note-card review-note">
        <div class="note-head"><span class="src ${note.src}">${note.kicker}</span><span>${note.meta}</span></div>
        <h3>${esc(note.title)}</h3><p>${esc(note.body)}</p>
        <button class="mini-primary" type="button" data-merge-review>合成回顾</button>
      </article>`
    }
    const purposes = (note.purposes || []).map(purpose => `<span class="chip chip-on">用途：${purpose}</span>`).join('')
    const links = (note.links || []).map(link => link === '材料力学'
      ? `<button class="chip chip-link" type="button" data-object="mechanics"><svg class="icon icon-xs"><use href="#i-link"/></svg>${link}</button>`
      : `<button class="chip chip-link" type="button" data-toast="已定位到「${esc(link)}」（演示）。">${link}</button>`).join('')
    const attachments = (note.attachments || []).map((label, offset) => `<span class="attach"><svg class="icon icon-xs"><use href="#${offset && /照片/.test(label) ? 'i-image' : 'i-file'}"/></svg>${esc(label)}</span>`).join('')
    const history = note.history
      ? `<button class="text-btn" type="button" data-note-history aria-expanded="false"><svg class="icon icon-xs"><use href="#i-history"/></svg>历史 ${note.history.length} 版</button>
         <ul class="history-list" hidden>${note.history.map(([version, meta]) => `<li><b>${version}</b><span>${esc(meta)}</span></li>`).join('')}</ul>`
      : ''
    return `<article class="note-card" data-note-card="${index}">
      <div class="note-head"><span class="src ${note.src}">${note.kicker}</span><span>${note.meta}</span><button class="text-btn" type="button" data-note-edit="${index}"><svg class="icon icon-xs"><use href="#i-edit"/></svg>编辑</button></div>
      <h3>${esc(note.title)}</h3><p>${esc(note.body)}</p>
      ${purposes || links ? `<div class="chips">${purposes}${links}</div>` : ''}
      <div class="attach-row">${attachments}${history}</div>
      <form class="note-edit" data-note-edit-form="${index}" hidden>
        <input class="input" name="title" type="text" maxlength="40" value="${esc(note.title)}" aria-label="笔记标题" required />
        <textarea class="input" name="body" maxlength="500" aria-label="笔记正文" required>${esc(note.body)}</textarea>
        <div class="note-edit-foot">
          <button class="mini-btn" type="button" data-note-cancel>取消</button>
          <button class="mini-primary" type="submit">保存为新版本</button>
        </div>
      </form>
    </article>`
  }

  function taskComposer() {
    return `<form class="composer" data-task-form hidden>
      <div class="composer-row">
        <input class="input" name="title" type="text" maxlength="40" placeholder="新事项，比如：买节点板胶水" aria-label="事项名称" required />
        <select class="input" name="when" aria-label="什么时候">
          <option>今天</option><option>周五</option><option>周日</option><option>下周三</option>
        </select>
      </div>
      <div class="composer-foot">
        <label class="composer-check"><input type="checkbox" name="today" checked />同时排进今天</label>
        <div class="composer-actions">
          <button class="mini-primary" type="submit">添加</button>
          <button class="mini-btn" type="button" data-composer-cancel>取消</button>
        </div>
      </div>
    </form>`
  }

  function noteComposer() {
    const link = state.object === 'contest'
      ? '<label class="composer-check"><input type="checkbox" name="link" checked />关联材料力学</label>'
      : `<span class="composer-check">保存在「${esc(OBJECTS[state.object].name)}」</span>`
    return `<form class="composer" data-note-form hidden>
      <div class="composer-row">
        <input class="input" name="title" type="text" maxlength="40" placeholder="笔记标题，比如：节点板加载记录" aria-label="笔记标题" required />
        <select class="input" name="purpose" aria-label="用途">
          <option>备赛</option><option>复习</option><option>参考</option><option>复盘</option>
        </select>
      </div>
      <div class="composer-row">
        <textarea class="input" name="body" maxlength="500" placeholder="记下要点、来源或下次要接上的地方…" aria-label="笔记正文" required></textarea>
      </div>
      <div class="composer-foot">
        ${link}
        <div class="composer-actions">
          <button class="mini-primary" type="submit">保存笔记</button>
          <button class="mini-btn" type="button" data-composer-cancel>取消</button>
        </div>
      </div>
    </form>`
  }

  function panelTasks(obj) {
    const done = obj.tasks.filter(task => task.done).length
    return `<div class="panel-head">
      <div><h2>事项 <small id="obj-progress">${done}/${obj.tasks.length} 完成</small></h2><p>有些事项同时属于课程与项目。</p></div>
      <button class="mini-btn" type="button" data-task-new><svg class="icon icon-sm"><use href="#i-plus"/></svg>新事项</button>
    </div>
    ${taskComposer()}
    <ul class="task-list" id="obj-tasks">${obj.tasks.map(taskTemplate).join('')}</ul>`
  }

  function panelNotes(obj) {
    const visible = obj.notes.map((note, index) => ({ note, index })).filter(({ note }) => !note.review && !note.archived && !note.deleted)
    const hidden = obj.notes.filter(note => !note.review && (note.archived || note.deleted)).length
    return `<div class="panel-head">
      <div><h2>笔记</h2><p>用途、引用、附件和历史都在同一份记录里。${hidden ? `另有 ${hidden} 条在归档或回收站。` : ''}</p></div>
      <div class="panel-head-actions">
        <button class="mini-btn" type="button" data-note-manager><svg class="icon icon-sm"><use href="#i-note"/></svg>管理</button>
        <button class="mini-btn" type="button" data-note-new><svg class="icon icon-sm"><use href="#i-plus"/></svg>新笔记</button>
      </div>
    </div>${noteComposer()}${visible.map(({ note, index }) => noteTemplate(note, index)).join('')}`
  }

  function panelCosts(obj) {
    const total = obj.costs.reduce((sum, cost) => sum + Number(cost.amount), 0)
    return `<div class="panel-head">
      <div><h2>费用</h2><p>记到项目上，也留在生活账里。</p></div>
      <span class="cost-total">合计 <b>¥${total}</b></span>
    </div>
    <ul class="cost-list">${obj.costs.map(cost => `<li>
      <span class="cost-mark">${esc(cost.name.slice(0, 1))}</span>
      <div><b>${esc(cost.name)}</b><small>${esc(cost.meta)}</small></div>
      <span class="cost-kind">${esc(cost.kind)}</span><b class="cost-num">¥${cost.amount}</b>
    </li>`).join('')}</ul>
    <form class="cost-form" data-cost-form>
      <input class="input" name="name" type="text" maxlength="20" placeholder="记一笔，比如：胶水" aria-label="费用名称" required />
      <input class="input input-num" name="amount" type="number" min="1" max="9999" step="1" placeholder="金额" aria-label="金额（元）" required />
      <button class="btn btn-secondary" type="submit">记一笔</button>
    </form>`
  }

  function panelMembers(obj) {
    const shared = state.share.has(state.object)
    return `<div class="panel-head">
      <div><h2>成员</h2><p>共享范围只到事项和课表，不带笔记正文。</p></div>
      <span class="chip${shared ? ' chip-on' : ''}">${shared ? '班级可见' : '仅自己可见'}</span>
    </div>
    <ul class="member-list">${obj.members.map(member => `<li>
      <span class="member-avatar${member.wait ? ' ghost' : member.name === '张同学' ? '' : ' alt'}">${esc(member.name.slice(0, 1))}</span>
      <div><b>${esc(member.name)}</b><small>${esc(member.meta)}</small></div>
      <span class="perm${member.read ? ' perm-read' : ''}${member.wait ? ' perm-wait' : ''}">${member.perm}</span>
    </li>`).join('')}</ul>
    <div class="member-actions">
      <button class="btn btn-secondary" type="button" data-share-toggle aria-pressed="${shared}">${shared ? '关闭班级共享' : '开启班级共享'}</button>
      <button class="btn btn-ghost" type="button" data-toast="邀请链接已生成（演示，未复制）。">邀请成员</button>
    </div>
    <p class="panel-foot">共享名额与权限可以随时撤回；演示不会发送任何邀请。</p>`
  }

  function panelFiles(obj) {
    return `<div class="panel-head">
      <div><h2>文件</h2><p>文件跟着对象走，来源留在旁边。</p></div>
      <button class="mini-btn" type="button" data-file-new><svg class="icon icon-sm"><use href="#i-plus"/></svg>上传</button>
    </div>
    <div class="system-actions"><button class="mini-btn" type="button" data-open="attachments">选择本机附件</button></div>
    <form class="file-form" data-file-form hidden>
      <input class="input" name="name" type="text" maxlength="40" placeholder="文件名，比如：节点板说明.pdf" aria-label="文件名" required />
      <button class="mini-primary" type="submit">加入</button>
      <button class="mini-btn" type="button" data-file-cancel>取消</button>
    </form>
    <ul class="file-list">${obj.files.map((file, index) => `<li>
      <span class="file-icon"><svg class="icon"><use href="#${file.image ? 'i-image' : 'i-file'}"/></svg></span>
      <div><b>${esc(file.name)}</b><small>${esc(file.meta)}</small></div>
      <button class="text-btn" type="button" data-file-open="${index}" aria-expanded="false">打开</button>
      <div class="file-detail" data-file-detail="${index}" hidden><b>来源</b> ${esc(file.meta)} · <b>大小</b> ${esc(file.size || '未记录')}<br /><b>概念演示</b> 不打开或下载真实文件；可以由助手读取摘要。</div>
    </li>`).join('')}</ul>`
  }

  function updateArchiveUI() {
    const archived = state.archived.has(state.object)
    const banner = $('#archive-banner')
    if (banner) banner.hidden = !archived
    const button = $('#obj-archive')
    if (button) {
      button.innerHTML = archived
        ? '<svg class="icon icon-sm"><use href="#i-undo"/></svg><span>恢复</span>'
        : '<svg class="icon icon-sm"><use href="#i-archive"/></svg><span>归档</span>'
      button.setAttribute('aria-pressed', String(archived))
    }
    $$('.object-card').forEach(card => {
      const on = state.archived.has(card.dataset.object)
      card.classList.toggle('is-archived', on)
      let tag = card.querySelector('.archived-tag')
      if (on && !tag) {
        tag = document.createElement('span')
        tag.className = 'archived-tag'
        tag.textContent = '已归档'
        card.querySelector('div')?.append(tag)
      } else if (!on && tag) {
        tag.remove()
      }
    })
  }

  function toggleArchive() {
    const id = state.object
    const obj = OBJECTS[id]
    if (!obj) return
    const next = !state.archived.has(id)
    if (next) state.archived.add(id)
    else state.archived.delete(id)
    updateArchiveUI()
    if (next) {
      toast(`已归档「${obj.name}」`, { label: '撤销', run: () => { state.archived.delete(id); updateArchiveUI() } })
    } else {
      toast(`已恢复「${obj.name}」`)
    }
  }

  function renderStages(obj) {
    const stage = state.stages[state.object] ?? 0
    $('#stages').innerHTML = obj.stages.map((label, index) => {
      const done = index < stage
      const current = index === stage
      return `<button class="stage${done ? ' is-done' : ''}${current ? ' is-current' : ''}" type="button" data-stage="${index}" role="listitem"${current ? ' aria-current="step"' : ''}>
        <span class="stage-no">${done ? '<svg class="icon icon-xs"><use href="#i-check"/></svg>' : index + 1}</span><b>${esc(label)}</b>
      </button>`
    }).join('')
    $('#stage-note').innerHTML = `<b>${esc(obj.stages[stage])}</b> · ${esc(obj.stageNotes[stage])}`
  }

  function renderPanels(obj) {
    const html = {
      tasks: panelTasks(obj),
      notes: panelNotes(obj),
      costs: panelCosts(obj),
      members: panelMembers(obj),
      files: panelFiles(obj)
    }
    Object.entries(html).forEach(([key, content]) => {
      const panel = $(`[data-obj-panel="${key}"]`)
      if (panel) panel.innerHTML = content
    })
    const counts = { tasks: obj.tasks.length, notes: obj.notes.length, costs: obj.costs.length, members: obj.members.length, files: obj.files.length }
    $$('.obj-tab').forEach(tab => {
      const counter = tab.querySelector('span')
      if (counter) counter.textContent = counts[tab.dataset.tab]
    })
    setObjTab(state.objTab)
  }

  function renderObject() {
    const obj = OBJECTS[state.object]
    if (!obj) return
    const mark = $('.obj-top .object-mark')
    mark.className = `object-mark ${obj.mark}`
    mark.innerHTML = `<svg class="icon"><use href="#${obj.icon}"/></svg>`
    $('#obj-title').textContent = obj.name
    $('.obj-heading .date-line').textContent = obj.kicker
    $('.obj-heading .chips').innerHTML = obj.chips.map(chip => chip.object
      ? `<button class="chip chip-link" type="button" data-object="${chip.object}"><svg class="icon icon-xs"><use href="#i-link"/></svg>${esc(chip.label)}</button>`
      : `<span class="chip">${esc(chip.label)}</span>`).join('')
    renderStages(obj)
    renderPanels(obj)
    updateArchiveUI()
    if (state.view === 'object' || state.view === 'objects') {
      $('#crumb-view').textContent = state.view === 'object' ? obj.name : '对象'
    }
  }

  function openObject(id) {
    if (!OBJECTS[id]) return
    state.object = id
    state.objTab = 'tasks'
    renderObject()
    if (state.view === 'object' || state.view === 'objects' || state.view === 'map') {
      setView('object')
    } else {
      setView('object')
    }
  }

  function setObjTab(tab) {
    state.objTab = tab
    $$('#obj-tabs [role="tab"]').forEach(button => {
      const active = button.dataset.tab === tab
      button.classList.toggle('is-on', active)
      button.setAttribute('aria-selected', String(active))
      button.tabIndex = active ? 0 : -1
    })
    $$('[data-obj-panel]').forEach(panel => { panel.hidden = panel.dataset.objPanel !== tab })
  }

  // ---------- assistant ----------

  const chat = () => $('#chat')

  function scrollChat() {
    const node = chat()
    if (node) node.scrollTop = node.scrollHeight
  }

  function addBot(html) {
    const node = chat()
    const message = document.createElement('div')
    message.className = 'msg bot'
    message.innerHTML = html
    node.append(message)
    scrollChat()
    return message
  }

  function addUser(text) {
    const message = document.createElement('div')
    message.className = 'msg user'
    const bubble = document.createElement('p')
    bubble.textContent = text
    message.append(bubble)
    chat().append(message)
    scrollChat()
  }

  function showProposal(kind, intro, changes, check, label, sources = [], target = null) {
    const message = addBot(`<p>${esc(intro)}</p>
      <div class="proposal"${target ? ` data-target-start="${target.start}" data-target-end="${target.end}"` : ''}>
        <p class="proposal-title">改动预览</p>
        <ul class="diff">${changes.map(([from, to]) => `<li><span class="diff-old">${esc(from)}</span><span class="diff-arrow">→</span><span class="diff-new">${esc(to)}</span></li>`).join('')}</ul>
        ${sources.length ? `<details class="proposal-sources"><summary>核对 ${sources.length} 个来源</summary><ul>${sources.map(source => `<li>${esc(source)}</li>`).join('')}</ul></details>` : ''}
        <p class="proposal-check"><svg class="icon icon-xs"><use href="#i-shield"/></svg>${esc(check)}</p>
        <div class="proposal-actions">
          <button class="mini-primary" type="button" data-apply="${kind}">${esc(label)}</button>
          <button class="mini-btn" type="button" data-dismiss>换个说法</button>
        </div>
      </div>`)
    return message
  }

  function parseTargetTime(text) {
    const value = String(text || '')
    const cnMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 }
    const digit = value.match(/(\d{1,2})\s*[:：点]/)
    const cn = value.match(/(十一|十二|十|[一二三四五六七八九])\s*点/)
    let hour = 0
    if (digit) hour = Number(digit[1])
    else if (cn) hour = cnMap[cn[1]] || 0
    if (!hour || hour > 23) return null
    const evening = /晚上|晚|下午/.test(value)
    const morning = /早上|上午/.test(value)
    if (evening && hour < 12) hour += 12
    else if (!morning && hour >= 1 && hour <= 7) hour += 12
    return hour * 60
  }

  function proposeMove(block, wanted, intro) {
    const target = Math.min(Math.max(wanted, H0), H1 - 90)
    if (block.start === target) {
      addBot(`<p>周四的建模已经在 ${fmt(target)} 了。还可以再往后挪，或者换到别的晚上，你想怎么改？</p>`)
      return
    }
    const free = nextFree(block.day, target, 90, block.id)
    if (free === null) { addBot('<p>这天没有连续 90 分钟的空位。原安排未改动，请换一天或缩短时长。</p>'); return }
    const shifted = free !== target
    const sources = [
      shifted ? `时间线：${fmt(target)} 有冲突，已顺延到 ${fmt(free)}` : `时间线：${fmt(free)} 没有冲突`,
      '课程表：周四 16:00 后没有课',
      '竞赛阶段：设计阶段还剩 2 天，今晚需要一段完整时间',
      '截止：报名表需要在周五 12:00 前交'
    ]
    showProposal('move', shifted ? `${intro} ${fmt(target)} 有冲突，改到 ${fmt(free)}。` : intro,
      [[`周四 ${fmt(block.start)} 结构建模`, `周四 ${fmt(free)} 结构建模`]],
      '已核对：课程表 · 竞赛阶段 · 时间线', '应用 1 处改动', sources, { start: free, end: free + 90 })
  }

  function respondMove(text) {
    const block = state.blocks.find(entry => entry.id === 'thu-build2')
    if (!block) return
    const wanted = parseTargetTime(text) ?? 1200
    proposeMove(block, wanted, `我准备把今晚的建模改到 ${fmt(wanted)}。`)
  }

  function respondMoveMore() {
    const block = state.blocks.find(entry => entry.id === 'thu-build2')
    if (!block) return
    proposeMove(block, block.start + 30, '我再把今晚的建模往后推半小时。')
  }

  function respondBlank() {
    const existing = state.blocks.filter(block => block.kind === 'blank')
    if (existing.length >= 2) {
      addBot('<p>今晚已经留了两段空：17:00–18:00 和 20:30–21:30。要不要改成别的时间？</p>')
      return
    }
    showProposal('blank', '我准备在今晚留两段空，不安排事项。', [['今天 17:00–18:00', '留白'], ['今天 20:30–21:30', '留白']], '已核对：当前事项 · 今晚截止',
      '应用 2 处改动', ['时间线：17:00 与 20:30 仍空着', '收件箱：3 条待排，尚未占用这两段', '助手只改这一页，不同步'])
  }

  function respondTeacher() {
    const block = state.blocks.find(entry => entry.id === 'thu-teacher')
    if (!block) return
    if (block.alarm) {
      addBot('<p>周四 16:00 已经有 15:50 的课后提醒了。要不要也加一条周五的补问？</p>')
      return
    }
    showProposal('teacher', '我准备在课后询问前加一个提醒。', [['周四 16:00 确认节点板', '15:50 系统闹钟']], '已核对：今天课表 · 课后安排',
      '应用提醒', ['今天课表：16:00 和王老师确认节点板', '课程表：15:50 下课后', '收件箱：没有重复提醒'])
  }

  function respondTeacherFollowup() {
    if (OBJECTS.contest.tasks.some(task => task.text === '周五补问王老师节点板')) {
      addBot('<p>周五补问已经在「结构设计竞赛」的事项里了。要不要改成别的频率？</p>')
      return
    }
    OBJECTS.contest.tasks.unshift({ text: '周五补问王老师节点板', meta: '周五 · 课后补问', tag: '补问', tagOn: true, done: false, when: '周五' })
    if (state.object === 'contest') renderPanels(OBJECTS.contest)
    addBot(`<p>已把周五补问加到「结构设计竞赛」的事项里。它不会重复占用今天的时间线。</p>
      <div class="chips"><button class="chip chip-link" type="button" data-object="contest">打开竞赛事项</button></div>`)
    toast('已加一条周五补问 · 可在对象里查看')
  }

  function respondDeadline() {
    if (state.blocks.some(entry => entry.id === 'prep-form')) {
      addBot('<p>今晚 18:30 的打印提醒已经在安排里了。周五交之前还想加一步吗？</p>')
      return
    }
    showProposal('deadline', '我准备把「打印报名表」排成今晚的提醒。', [['周五 12:00 截止', '今天 18:30 打印提醒']], '已核对：收件箱 1 条 · 邮件 1 条 · 今晚时间线',
      '应用提醒', ['收件箱：周五 12:00 交报名表', '邮件：班长通知 1 封', '今晚时间线：18:30 还没有被占用'])
  }

  function respondFallback() {
    addBot('<p>我可以改时间、加提醒、留出空白的晚上。也可以先点下面这些句子试试。</p>')
    const chips = document.createElement('div')
    chips.className = 'chips'
    chips.innerHTML = `<button class="chip chip-suggest" type="button" data-assistant-prompt="把周四的建模挪到晚上八点">挪动周四的建模</button>
      <button class="chip chip-suggest" type="button" data-assistant-prompt="今晚留两段空着">留两段空</button>
      <button class="chip chip-suggest" type="button" data-assistant-prompt="下课后提醒我问王老师">加课后提醒</button>`
    chat().append(chips)
    scrollChat()
  }

  function ask(text) {
    const value = String(text || '').trim()
    if (!value) return
    addUser(value)
    $('#ask-input').value = ''
    const typing = addBot('<p class="typing">正在对照课表、阶段和收件箱…</p>')
    setTimeout(() => {
      typing.remove()
      const normalized = value.replace(/\s/g, '')
      if (/再往后|再推|往后挪|半小时/.test(normalized) && /建模/.test(normalized)) respondMoveMore()
      else if (/挪|改到|改一下|换到|调到|改回/.test(normalized) && /建模/.test(normalized)) respondMove(value)
      else if (/留|空着|别排满/.test(normalized)) respondBlank()
      else if (/补问/.test(normalized) && /王老师/.test(normalized)) respondTeacherFollowup()
      else if (/王老师|下课/.test(normalized) && /提醒|问/.test(normalized)) respondTeacher()
      else if (/报名表|打印/.test(normalized) && /提醒|交|截止|打印/.test(normalized)) respondDeadline()
      else respondFallback()
    }, reduced ? 160 : 520)
  }

  function applyProposal(kind, proposal) {
    const snapshot = clone(state.blocks)
    let count = 0
    if (kind === 'move') {
      const block = state.blocks.find(entry => entry.id === 'thu-build2')
      const targetStart = Number(proposal.dataset.targetStart)
      const targetEnd = Number(proposal.dataset.targetEnd)
      if (block && targetStart && block.start !== targetStart) {
        block.start = targetStart
        block.end = targetEnd || targetStart + 90
        block.place = '今晚的主要任务 · 已调整'
        count = 1
      }
    } else if (kind === 'blank') {
      if (!state.blocks.some(block => block.id === 'blank-eve1')) {
        state.blocks.push({ id: 'blank-eve1', day: TODAY, start: 1020, end: 1080, title: '留白', place: '不安排事项', kind: 'blank' })
        count += 1
      }
      if (!state.blocks.some(block => block.id === 'blank-eve2')) {
        state.blocks.push({ id: 'blank-eve2', day: TODAY, start: 1230, end: 1290, title: '留白', place: '不安排事项', kind: 'blank' })
        count += 1
      }
    } else if (kind === 'teacher') {
      const block = state.blocks.find(entry => entry.id === 'thu-teacher')
      if (block && !block.alarm) {
        block.alarm = true
        count = 1
      }
    } else if (kind === 'deadline') {
      if (!state.blocks.some(block => block.id === 'prep-form')) {
        state.blocks.push({ id: 'prep-form', day: TODAY, start: 1110, end: 1140, title: '打印报名表', place: '周五 12:00 前交给班长 · 系统闹钟', kind: 'project', alarm: true })
        count = 1
      }
    }
    if (!count) {
      toast('这几处已经是当前状态，没有新的改动。')
      return
    }
    proposalSnapshots.set(proposal, snapshot)
    proposal.classList.add('is-applied')
    if (!$('.proposal-done', proposal)) {
      const done = document.createElement('div')
      done.className = 'proposal-done'
      done.innerHTML = '<span>已应用，改动可以撤回</span><button type="button" data-undo>撤销</button>'
      proposal.append(done)
    }
    renderToday()
    if (state.view === 'object') renderPanels(OBJECTS[state.object])
    if (kind === 'move') addMoveFollowups()
    if (kind === 'teacher') addTeacherFollowups()
    toast(`已应用 ${count} 处改动`, { label: '撤销', run: () => undoProposal(proposal) })
  }

  function addFollowupMessage(key, html) {
    if ($(`[data-followup-group="${key}"]`, chat())) return
    addBot(`<div data-followup-group="${key}">${html}</div>`)
  }

  function addMoveFollowups() {
    addFollowupMessage('move', `<p>还可以继续改，不用重新说一遍背景。</p>
      <div class="chips">
        <button class="chip chip-suggest" type="button" data-assistant-prompt="把建模再往后挪半小时">再推半小时</button>
        <button class="chip chip-suggest" type="button" data-assistant-prompt="把建模挪回晚上七点">改回 19:00</button>
        <button class="chip chip-suggest" type="button" data-view="today">看今天</button>
      </div>`)
  }

  function addTeacherFollowups() {
    addFollowupMessage('teacher', `<p>课后提醒只响一次。要不要再留一条周五补问？</p>
      <div class="chips">
        <button class="chip chip-suggest" type="button" data-assistant-prompt="周五再补问王老师一次">周五补问一次</button>
        <button class="chip chip-suggest" type="button" data-view="today">看今天</button>
      </div>`)
  }

  function undoProposal(proposal) {
    const snapshot = proposalSnapshots.get(proposal)
    if (!snapshot) return
    state.blocks = clone(snapshot)
    proposalSnapshots.delete(proposal)
    proposal.classList.remove('is-applied')
    $('.proposal-done', proposal)?.remove()
    renderToday()
    if (state.view === 'object') renderPanels(OBJECTS[state.object])
    toast('已恢复改动')
  }

  // ---------- overlays ----------

  function lockOverlay(open, layer) {
    const scrim = $('#scrim')
    scrim.hidden = !open
    document.body.classList.toggle('is-locked', open)
    state.overlay = open ? layer : null
  }

  function openDrawer(name, trigger) {
    const drawer = document.getElementById(`drawer-${name}`)
    if (!drawer) return
    if (state.overlay === drawer && drawer.classList.contains('is-open')) return
    const returnFocus = state.overlay?.contains(trigger || document.activeElement) ? state.lastFocus : trigger || document.activeElement
    closeIntake()
    setProjects(false, false)
    closeAssistant(false)
    closeDrawer(true)
    state.lastFocus = returnFocus
    drawer.hidden = false
    requestAnimationFrame(() => drawer.classList.add('is-open'))
    lockOverlay(true, drawer)
    if (name === 'capture') setSource(state.captureSource)
    if (name === 'plugins') updatePlugins()
    if (name === 'settings') renderSystemSettings()
    if (name === 'attachments') { $('#attachment-object').value = state.object; renderAttachmentList() }
    if (name === 'school') renderSchoolDemo()
    if (name === 'notes') renderNotesManager()
    const focusTarget = name === 'capture' ? drawer.querySelector('[data-source]') : drawer.querySelector('[data-close]')
    setTimeout(() => focusTarget?.focus({ preventScroll: true }), 60)
  }

  function closeDrawer(immediate = false) {
    const drawer = state.overlay?.classList?.contains('drawer') ? state.overlay : $('.drawer.is-open')
    if (!drawer) return
    if (drawer.id === 'drawer-school' && systemDemo.school === 'reading') { systemDemo.schoolRun = (systemDemo.schoolRun || 0) + 1; systemDemo.school = 'guest' }
    drawer.classList.remove('is-open')
    lockOverlay(false)
    const finish = () => { drawer.hidden = true }
    if (immediate || reduced) finish()
    else setTimeout(finish, 220)
    if (state.lastFocus && document.contains(state.lastFocus)) {
      state.lastFocus.focus({ preventScroll: true })
      state.lastFocus = null
    }
  }

  function isAssistantOverlay() {
    return matchMedia('(max-width: 1359px)').matches
  }

  function setAssistantMode(mode) {
    if (!['dock', 'float'].includes(mode)) return
    state.assistMode = mode
    const assist = $('#assistant')
    assist.classList.toggle('is-float', mode === 'float')
    document.body.classList.toggle('assist-float', mode === 'float')
    if (mode === 'dock') {
      assist.classList.remove('is-open')
      document.body.classList.remove('assist-float-open')
      document.body.classList.remove('assist-dock-closed')
      assist.style.removeProperty('left')
      assist.style.removeProperty('top')
      assist.style.removeProperty('right')
      assist.style.removeProperty('bottom')
    } else {
      placeAssistantFloat()
    }
    $$('[data-assist-mode]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.assistMode === mode))
    })
  }

  /** 悬浮助手：有拖动过的位置就沿用，否则回到底部右侧 */
  function placeAssistantFloat(left = null, top = null) {
    const assist = $('#assistant')
    if (!assist) return
    if (left === null || top === null) {
      if (!state.floatPos) return
      left = state.floatPos.left
      top = state.floatPos.top
    }
    const width = assist.offsetWidth || 380
    const height = assist.offsetHeight || 500
    const maxLeft = Math.max(8, window.innerWidth - width - 8)
    const maxTop = Math.max(8, window.innerHeight - height - 8)
    const next = {
      left: Math.min(Math.max(8, left), maxLeft),
      top: Math.min(Math.max(8, top), maxTop)
    }
    state.floatPos = next
    assist.style.left = `${Math.round(next.left)}px`
    assist.style.top = `${Math.round(next.top)}px`
    assist.style.right = 'auto'
    assist.style.bottom = 'auto'
  }

  function openAssistant(mode) {
    const assist = $('#assistant')
    if (mode && !isAssistantOverlay()) setAssistantMode(mode)
    if (isAssistantOverlay()) {
      closeDrawer(true)
      state.lastFocus = document.activeElement
      assist.classList.add('is-open')
      lockOverlay(true, assist)
    } else {
      document.body.classList.remove('assist-dock-closed')
      assist.classList.add('is-open')
      document.body.classList.toggle('assist-float-open', state.assistMode === 'float')
      if (state.assistMode === 'float') placeAssistantFloat()
    }
    setTimeout(() => $('#ask-input').focus({ preventScroll: true }), 60)
  }

  function closeAssistant(restoreFocus = true, collapseDock = false) {
    const assist = $('#assistant')
    const overlay = isAssistantOverlay()
    const open = assist.classList.contains('is-open')
    // 点助手自己的收起按钮：停靠栏整体收回成一枚胶囊，而不只是清空对话
    if (collapseDock && !overlay && state.assistMode === 'dock') {
      document.body.classList.add('assist-dock-closed')
    }
    if (!open) return
    assist.classList.remove('is-open')
    document.body.classList.remove('assist-float-open')
    if (state.overlay === assist) lockOverlay(false)
    if (restoreFocus && state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true })
  }

  function setProjects(open, restoreFocus = true) {
    if (open && isAssistantOverlay()) closeAssistant(false)
    document.body.classList.toggle('proj-open', open)
    $$('[data-toggle-projects]').forEach(button => button.setAttribute('aria-expanded', String(open)))
    $('#projects')?.setAttribute('aria-hidden', String(!open))
    if (!open && restoreFocus) $('.fn-projects-toggle')?.focus({ preventScroll: true })
  }

  function toggleProjects() {
    setProjects(!document.body.classList.contains('proj-open'))
  }

  function closeIntake(restoreFocus = false) {
    const flyout = $('#intake-flyout')
    if (!flyout || flyout.hidden) return
    flyout.hidden = true
    $$('[data-toggle-intake]').forEach(button => button.setAttribute('aria-expanded', 'false'))
    if (restoreFocus) $('[data-toggle-intake]')?.focus({ preventScroll: true })
  }

  function toggleIntake() {
    const flyout = $('#intake-flyout')
    const trigger = $('[data-toggle-intake]')
    if (!flyout || !trigger) return
    if (!flyout.hidden) { closeIntake(true); return }
    setProjects(false, false)
    const rect = trigger.getBoundingClientRect()
    flyout.hidden = false
    flyout.style.top = `${Math.max(64, Math.min(rect.top - 8, innerHeight - flyout.offsetHeight - 12))}px`
    trigger.setAttribute('aria-expanded', 'true')
    flyout.querySelector('.intake-row')?.focus({ preventScroll: true })
  }

  function applyTheme(theme) {
    state.theme = theme === 'paper' ? 'paper' : 'classic'
    const paper = state.theme === 'paper'
    document.body.classList.toggle('theme-paper', paper)
    const link = $('#theme-paper')
    if (link) link.disabled = !paper
    $$('[data-theme-choice]').forEach(button => {
      button.setAttribute('aria-checked', String(button.dataset.themeChoice === state.theme))
    })
  }

  function bindAssistantDrag() {
    const assist = $('#assistant')
    const head = assist?.querySelector('.assist-head')
    if (!assist || !head) return
    let drag = null

    head.addEventListener('pointerdown', event => {
      if (!assist.classList.contains('is-float') || !assist.classList.contains('is-open')) return
      if (event.button !== 0 || event.target.closest('button, input, a')) return
      const rect = assist.getBoundingClientRect()
      drag = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
      assist.classList.add('is-dragging')
      document.body.classList.add('assist-dragging')
      try { head.setPointerCapture(event.pointerId) } catch { /* 合成事件没有活动指针 */ }
      event.preventDefault()
    })

    head.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return
      placeAssistantFloat(event.clientX - drag.dx, event.clientY - drag.dy)
    })

    const stop = event => {
      if (!drag || (event && event.pointerId !== drag.id)) return
      drag = null
      assist.classList.remove('is-dragging')
      document.body.classList.remove('assist-dragging')
    }
    head.addEventListener('pointerup', stop)
    head.addEventListener('pointercancel', stop)
  }

  // ---------- capture ----------

  const captureDraft = { raw: '', items: null }
  function parseLocalNotice(raw) {
    const text = String(raw).trim()
    if (!text || text.length > 4000) return []
    return [...text.matchAll(/[^。！？\n；;，,]+/g)].map(match => {
      const evidence = match[0].trim()
      const amount = evidence.match(/(?:[¥￥]\s*)?(\d+(?:\.\d{1,2})?)\s*元/)
      const time = evidence.match(/(?:今天|明天|后天|今晚|明晚|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}月\d{1,2}[日号]?)(?:[^，。；\n]{0,12}?(?:前|截止|之前))?|\d{1,2}[:：]\d{2}/)
      const actionable = /提交|交给|完成|打印|报名|集合|准备|带|领取|缴费|参加|开会|联系|确认|发送|复习|阅读|整理/.test(evidence)
      return { text: evidence, type: amount ? 'cost' : actionable ? 'task' : 'note', due: time ? `${time[0]} · 待核对` : '时间待确认', evidence, offset: match.index + match[0].indexOf(evidence), warning: actionable || amount ? '规则识别，请核对行动与时间' : '未识别明确行动，按笔记保留' }
    }).filter(item => item.text)
  }
  const captureItems = () => captureDraft.items || SOURCES[state.captureSource].items

  function setSource(key) {
    if (!SOURCES[key]) return
    state.captureSource = key
    captureDraft.raw = ''; captureDraft.items = null
    if ($('#capture-text')) $('#capture-text').value = ''
    if ($('#capture-local-status')) $('#capture-local-status').textContent = ''
    state.typeFilter = 'all'
    state.extractChecked = new Set(SOURCES[key].items.map((_, index) => index))
    state.extractEdits = new Map()
    const source = SOURCES[key]
    $$('#source-tabs [role="tab"]').forEach(tab => {
      const active = tab.dataset.source === key
      tab.classList.toggle('is-on', active)
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
    })
    const src = $('#sample-src')
    src.className = `src ${source.src}`
    src.textContent = source.label
    $('#sample-time').textContent = source.time
    $('#sample-text').textContent = source.text
    $('#sample-meta').textContent = source.meta
    $('#original-toggle').setAttribute('aria-expanded', 'false')
    $('#original').hidden = true
    $('#original-text').textContent = source.text
    $('#original-source').textContent = `来源 · ${source.label} · ${source.time}`
    $('#follow-line').hidden = key !== 'web'
    $('#follow-page').checked = state.followPage
    $('#extract').hidden = true
    $('#extract-list').innerHTML = ''
    $$('#capture-types .chip').forEach(chip => {
      const active = chip.dataset.type === 'all'
      chip.classList.toggle('is-on', active)
      chip.setAttribute('aria-pressed', String(active))
    })
    const run = $('#capture-run')
    run.classList.remove('is-loading')
    run.disabled = false
    run.innerHTML = '<svg class="icon icon-sm"><use href="#i-spark"/></svg>本地整理'
  }

  function visibleExtractItems() {
    const items = captureItems()
    if (state.typeFilter === 'all') return items.map((item, index) => ({ item, index }))
    return items.map((item, index) => ({ item, index })).filter(entry => entry.item.type === state.typeFilter)
  }

  function renderExtract() {
    const list = $('#extract-list')
    const entries = visibleExtractItems()
    $('#extract-count').textContent = entries.length
    if (!entries.length) {
      list.innerHTML = '<li class="extract-empty">这条信息里没有这个类型，换一个筛选或来源。</li>'
      return
    }
    list.innerHTML = entries.map(({ item, index }) => {
      const checked = state.extractChecked.has(index)
      const text = state.extractEdits.has(index) ? state.extractEdits.get(index) : item.text
      return `<li class="extract-item${checked ? '' : ' is-off'}">
        <input type="checkbox" id="ex-${index}" data-extract-index="${index}" ${checked ? 'checked' : ''} aria-label="选择这条" />
        <div class="extract-body">
          <input class="extract-input" data-extract-text="${index}" type="text" maxlength="4000" value="${esc(text)}" aria-label="提取内容，可以直接修改" />
          <small>${esc(item.due)} · 来源：${SOURCE_LABEL[state.captureSource]}</small>
          ${item.evidence ? `<details class="capture-evidence"><summary>核对原文依据</summary><blockquote>${esc(item.evidence)}</blockquote><small>${esc(item.warning)}；修改草稿不会改动原文。</small></details>` : ''}
        </div>
        <span class="chip chip-xs">${TYPE_LABEL[item.type]}</span>
      </li>`
    }).join('')
  }

  function runExtract() {
    const raw = $('#capture-text').value.trim()
    captureDraft.raw = raw
    captureDraft.items = raw ? parseLocalNotice(raw) : null
    state.extractChecked = new Set(captureItems().map((_, index) => index))
    state.extractEdits = new Map()
    $('#original-text').textContent = raw || SOURCES[state.captureSource].text
    $('#original-source').textContent = raw ? `手动粘贴 · ${SOURCE_LABEL[state.captureSource]} · 本地规则` : `示例 · ${SOURCE_LABEL[state.captureSource]}`
    $('#capture-local-status').textContent = raw ? `本地整理 ${captureItems().length} 条：请核对原文、时间和行动，未确认前不会写入。` : '使用预置示例；可粘贴自己的通知测试本地规则。'
    $('#extract').hidden = false
    renderExtract()
  }

  function acceptExtract() {
    if ($('#extract').hidden || $('#capture-text').value.trim() !== captureDraft.raw) { toast('通知已改变，请重新整理并核对草稿。'); return }
    const source = SOURCES[state.captureSource]
    const selected = captureItems()
      .map((item, index) => ({ item, index }))
      .filter(entry => state.extractChecked.has(entry.index))
      .map(entry => ({ ...entry, text: (state.extractEdits.get(entry.index) ?? entry.item.text).trim() }))
      .filter(entry => entry.text)
    if (!selected.length) {
      toast('先勾选至少一条再收进来。')
      return
    }
    const existing = new Set(state.inbox.map(entry => entry.text))
    const follow = state.captureSource === 'web' && state.followPage
    const additions = selected
      .filter(entry => { if (existing.has(entry.text)) return false; existing.add(entry.text); return true })
      .map((entry, index) => ({
        id: `cap-${Date.now()}-${index}`,
        source: state.captureSource,
        text: entry.text,
        meta: `${SOURCE_LABEL[state.captureSource]} · ${entry.item.due}${follow ? ' · 持续关注' : ''}`,
        type: entry.item.type,
        originalText: captureDraft.raw || source.text,
        evidence: entry.item.evidence || source.text,
        extraction: captureDraft.raw ? 'local-rules' : 'sample'
      }))
    const skipped = selected.length - additions.length
    if (!additions.length) {
      toast('这些内容已经在收件箱里，没有重复加入。')
      return
    }
    const snapshot = snapshotBusiness()
    state.inbox.unshift(...additions)
    const costItem = null // 费用只进入草稿收件箱，不擅自记账。
    state.extractEdits = new Map()
    renderInbox()
    renderToday()
    closeDrawer()
    toast(`${additions.length} 条已进收件箱${skipped ? ` · ${skipped} 条已存在` : ''}${costItem ? '，费用已记到项目' : ''}${follow ? ' · 网页关注已模拟' : ''}`, { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已撤销本次采集') } })
  }

  // ---------- account center ----------

  const ACCOUNT_TABS = [
    { id: 'profile', label: '个人信息', icon: 'i-users' },
    { id: 'security', label: '账号安全', icon: 'i-lock' },
    { id: 'devices', label: '设备与同步', icon: 'i-monitor' },
    { id: 'data', label: '数据与备份', icon: 'i-download' }
  ]

  const avatarText = () => state.loggedIn ? (state.profile.name || '张').slice(0, 1) : '访'

  function updateAccountUI() {
    const logged = state.loggedIn
    const label = $('#sync-label')
    if (label) label.textContent = logged ? (state.synced ? '已同步 · 3 台' : '待同步 · 3 台') : '未登录'
    $('#sync-pill')?.classList.toggle('is-cloud', logged)
    $$('.avatar, .fn-avatar').forEach(node => { node.textContent = avatarText() })
    $$('[data-switch]').forEach(button => button.setAttribute('aria-checked', String(state.switches[button.dataset.switch])))
  }

  function showAcctError(message) {
    const node = $('#acct-error')
    if (node) {
      node.textContent = message
      node.hidden = false
    }
  }

  function renderAuth(mode) {
    const register = mode === 'register'
    const nameField = register
      ? '<div class="field-row"><label class="field"><span>昵称</span><input class="input" name="name" type="text" maxlength="20" placeholder="比如：张同学" required /></label><label class="field"><span>学校</span><input class="input" name="school" type="text" maxlength="30" value="南京邮电大学" /></label></div>'
      : ''
    const confirmField = register
      ? '<label class="field"><span>确认密码</span><input class="input" name="confirm" type="password" minlength="6" placeholder="再输入一次" required /></label>'
      : ''
    const agree = register
      ? '<label class="auth-check"><input type="checkbox" name="agree" />我了解这是静态演示，账号只保存在本页内存。</label>'
      : ''
    return `<div class="auth-wrap">
      <div class="auth-tabs" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" data-acct-mode="login" class="${register ? '' : 'is-on'}" aria-selected="${!register}">登录</button>
        <button type="button" role="tab" data-acct-mode="register" class="${register ? 'is-on' : ''}" aria-selected="${register}">注册</button>
      </div>
      <div class="auth-head">
        <h2>${register ? '创建你的工作台' : '欢迎回来'}</h2>
        <p>${register ? '一个账号串起课程、事项、随记和云端副本。演示不会发送验证邮件。' : '登录后可以体验跨设备同步、云端 AI 额度和班级共享的界面。'}</p>
      </div>
      <form class="form-stack" data-acct-${register ? 'register' : 'login'}-form autocomplete="off">
        ${nameField}
        <label class="field"><span>邮箱</span><input class="input" name="email" type="email" maxlength="60" value="${register ? '' : 'zhang@example.com'}" placeholder="you@example.com" required /></label>
        <label class="field"><span>密码</span><input class="input" name="password" type="password" minlength="6" value="${register ? '' : 'jiwei2026'}" placeholder="至少 6 位" required /></label>
        ${confirmField}
        ${agree}
        <p class="form-error" id="acct-error" hidden></p>
        <button class="btn btn-primary btn-block" type="submit">${register ? '创建账号' : '登录'}</button>
      </form>
      ${register ? '' : '<p class="auth-hint">演示账号已填好；任意有效邮箱 + 6 位以上密码也能进入。</p>'}
      <div class="auth-divider"><span>或</span></div>
      <button class="btn btn-secondary btn-block" type="button" data-account-guest>先不登录，继续浏览</button>
      <p class="auth-note"><svg class="icon icon-xs"><use href="#i-shield"/></svg>静态演示：没有服务器，不会上传任何真实资料。</p>
    </div>`
  }

  function renderProfileTab() {
    const p = state.profile
    return `<section class="acct-hero">
        <span class="acct-avatar">${esc((p.name || '张').slice(0, 1))}</span>
        <div><h2>${esc(p.name)}</h2><p>${esc(p.email)}</p>
          <div class="acct-badges"><span class="badge-blue">演示账号</span><span class="chip chip-xs">${esc(p.school)}</span><span class="chip chip-xs">${esc(p.grade)}</span></div>
        </div>
        <button class="mini-btn" type="button" data-acct-logout>退出登录</button>
      </section>
      <form class="form-stack" data-profile-form autocomplete="off">
        <div class="field-row">
          <label class="field"><span>昵称</span><input class="input" name="name" type="text" maxlength="20" value="${esc(p.name)}" required /></label>
          <label class="field"><span>邮箱</span><input class="input" name="email" type="email" maxlength="60" value="${esc(p.email)}" required /></label>
        </div>
        <div class="field-row">
          <label class="field"><span>学校</span><input class="input" name="school" type="text" maxlength="30" value="${esc(p.school)}" /></label>
          <label class="field"><span>专业</span><input class="input" name="major" type="text" maxlength="30" value="${esc(p.major)}" /></label>
        </div>
        <div class="field-row">
          <label class="field"><span>年级</span><select class="input" name="grade"><option${p.grade === '大一' ? ' selected' : ''}>大一</option><option${p.grade === '大二' ? ' selected' : ''}>大二</option><option${p.grade === '大三' ? ' selected' : ''}>大三</option><option${p.grade === '大四' ? ' selected' : ''}>大四</option><option${p.grade === '研究生' ? ' selected' : ''}>研究生</option></select></label>
          <label class="field"><span>学号</span><input class="input" name="studentId" type="text" maxlength="20" value="${esc(p.studentId)}" /></label>
        </div>
        <div class="field-row">
          <label class="field"><span>手机</span><input class="input" name="phone" type="tel" maxlength="20" value="${esc(p.phone)}" /></label>
          <label class="field"><span>账号 ID</span><input class="input" name="accountId" type="text" value="JW-2026-00418" readonly /></label>
        </div>
        <label class="field"><span>自我介绍</span><textarea class="input" name="bio" maxlength="120">${esc(p.bio)}</textarea></label>
        <div class="drawer-actions"><button class="btn btn-primary" type="submit">保存个人信息</button><button class="btn btn-ghost" type="button" data-acct-tab="data">查看数据</button></div>
        <p class="form-hint">个人信息只用于演示账号页；不会同步到任何服务器。</p>
      </form>`
  }

  function renderSecurityTab() {
    return `<div class="acct-card">
        <div class="acct-card-head"><div><h3>修改密码</h3><p class="form-hint">上次修改：2026-10-20 · 演示环境只更新本页状态。</p></div><span class="chip chip-xs">${esc(state.profile.email)}</span></div>
        <form class="form-stack" data-password-form autocomplete="off">
          <div class="field-row">
            <label class="field"><span>新密码</span><input class="input" name="password" type="password" minlength="6" placeholder="至少 6 位" required /></label>
            <label class="field"><span>确认新密码</span><input class="input" name="confirm" type="password" minlength="6" required /></label>
          </div>
          <div class="drawer-actions"><button class="btn btn-secondary" type="submit">更新密码</button></div>
        </form>
      </div>
      <div class="acct-card">
        <div class="acct-card-head"><h3>登录保护</h3><span class="chip chip-xs">演示</span></div>
        <div class="setting"><div><b>两步验证</b><small>登录时再输入一次动态码；当前演示不会发送。</small></div><button class="switch" type="button" role="switch" aria-checked="${state.acctSwitches.twoFactor}" data-acct-switch="twoFactor" aria-label="两步验证"><span></span></button></div>
        <div class="setting"><div><b>云端 AI 额度</b><small>只在开启后把当前输入发送给文本模型。</small></div><button class="switch" type="button" role="switch" aria-checked="${state.acctSwitches.cloudAi}" data-acct-switch="cloudAi" aria-label="云端 AI 额度"><span></span></button></div>
        <div class="setting"><div><b>班级共享</b><small>只共享课表与事项，不带笔记正文。</small></div><button class="switch" type="button" role="switch" aria-checked="${state.acctSwitches.classShare}" data-acct-switch="classShare" aria-label="班级共享"><span></span></button></div>
      </div>
      <div class="acct-card">
        <div class="acct-card-head"><div><h3>登录记录</h3><p class="form-hint">最近 3 次登录，全部为本页虚构。</p></div><button class="mini-btn" type="button" data-acct-signout-all>退出其他设备</button></div>
        <ul class="session-list">
          <li><svg class="icon icon-sm"><use href="#i-monitor"/></svg><div><b>Windows · 当前会话</b><small>南京 · 今天 14:02 · 演示</small></div><span class="device-state is-synced">当前</span></li>
          <li><svg class="icon icon-sm"><use href="#i-phone"/></svg><div><b>Android · Pixel 8</b><small>南京 · 昨天 21:38 · 演示</small></div><span class="device-state">已登录</span></li>
          <li><svg class="icon icon-sm"><use href="#i-globe"/></svg><div><b>浏览器 · Edge</b><small>南京 · 11/09 09:12 · 演示</small></div><span class="device-state">已登录</span></li>
        </ul>
      </div>`
  }

  function renderDevicesTab() {
    return `<div class="acct-card">
        <div class="acct-card-head"><div><h3>同步状态</h3><p class="form-hint">${state.synced ? '3 台设备已经一致 · 刚刚' : '有两台设备等待下一次同步'}</p></div><span class="chip${state.synced ? ' chip-on' : ''}">${state.synced ? '已同步' : '待同步'}</span></div>
        <div class="sync-progress" id="acct-sync-progress"><i${state.synced ? ' style="width:100%"' : ''}></i></div>
        <p class="form-hint" id="acct-sync-status">${state.synced ? '演示副本与桌面端一致。' : '点「立即同步」查看一次演示同步。'}</p>
        <div class="drawer-actions"><button class="btn btn-primary" type="button" id="acct-sync-now">立即同步</button><button class="btn btn-secondary" type="button" data-acct-conflict>模拟冲突</button></div>
        <div class="conflict" id="acct-conflict-card" hidden>
          <p><b>同一事项在两台设备上被修改</b>：本机把「结构建模」改到 19:00，网页停在 20:00。</p>
          <div class="conflict-actions"><button class="mini-primary" type="button" data-acct-conflict-pick="local">保留本机 19:00</button><button class="mini-btn" type="button" data-acct-conflict-pick="web">采用网页 20:00</button></div>
        </div>
      </div>
      <div class="acct-card">
        <div class="acct-card-head"><h3>已登录设备</h3><span class="chip chip-xs">3 台</span></div>
        <ul class="device-cards">
          <li><span class="device-icon"><svg class="icon"><use href="#i-monitor"/></svg></span><div><b>Windows 工作站</b><small>当前设备 · 南京</small></div><span class="device-state is-synced">在线</span></li>
          <li><span class="device-icon"><svg class="icon"><use href="#i-phone"/></svg></span><div><b>Android 手机</b><small>Pixel 8 · 昨天 21:38</small></div><span class="device-state${state.synced ? ' is-synced' : ''}">${state.synced ? '已同步' : '2 分钟前'}</span></li>
          <li><span class="device-icon"><svg class="icon"><use href="#i-globe"/></svg></span><div><b>浏览器</b><small>Edge · 11/09 09:12</small></div><span class="device-state${state.synced ? ' is-synced' : ''}">${state.synced ? '已同步' : '待连接'}</span></li>
        </ul>
        <p class="form-hint">演示同步不会真的写入云端；刷新后设备状态回到示例。</p>
      </div>`
  }

  function renderDataTab() {
    const notes = allNotes().filter(entry => !entry.note.deleted).length
    const items = state.blocks.length + state.extraItems.length
    if (state.acctConfirmDelete) {
      return `<div class="acct-card danger-zone">
          <h3>确认删除账号？</h3>
          <p class="form-hint">演示中会立刻退出登录并清空账号信息；业务数据仍留在本页，刷新后恢复示例。</p>
          <div class="drawer-actions"><button class="btn btn-danger" type="button" data-acct-delete-confirm>确认删除演示账号</button><button class="btn btn-secondary" type="button" data-acct-delete-cancel>取消</button></div>
        </div>`
    }
    return `<div class="acct-card">
        <div class="acct-card-head"><div><h3>本页数据</h3><p class="form-hint">账号数据与业务数据分开；备份只包含业务内容。</p></div><span class="chip chip-xs">内存</span></div>
        <div class="backup-summary">
          <div><small>事项</small><b>${items}</b></div>
          <div><small>笔记</small><b>${notes}</b></div>
          <div><small>课程</small><b>${state.courses.length}</b></div>
          <div><small>云端副本</small><b>${state.synced ? '已开启' : '未开启'}</b></div>
        </div>
        <div class="drawer-actions">
          <button class="btn btn-secondary" type="button" id="acct-export"><svg class="icon icon-sm"><use href="#i-download"/></svg>导出 JSON 备份</button>
          <button class="btn btn-secondary" type="button" id="acct-import"><svg class="icon icon-sm"><use href="#i-file"/></svg>恢复备份</button>
          <button class="btn btn-secondary" type="button" id="acct-notes-md"><svg class="icon icon-sm"><use href="#i-note"/></svg>导出笔记 Markdown</button>
        </div>
      </div>
      <div class="acct-card">
        <div class="acct-card-head"><div><h3>云端副本</h3><p class="form-hint">清除云端副本不影响本页的数据。</p></div></div>
        <div class="drawer-actions"><button class="btn btn-secondary" type="button" id="acct-clear-cloud">清除云端副本</button></div>
      </div>
      <div class="acct-card danger-zone">
        <div class="acct-card-head"><div><h3>删除账号</h3><p class="form-hint">删除演示账号信息并退出登录；不会删除业务数据。</p></div><button class="btn btn-ghost" type="button" data-acct-delete>删除账号</button></div>
      </div>`
  }

  function renderAccountProfile() {
    const p = state.profile
    const panel = state.acctTab === 'security' ? renderSecurityTab()
      : state.acctTab === 'devices' ? renderDevicesTab()
        : state.acctTab === 'data' ? renderDataTab()
          : renderProfileTab()
    return `<div class="acct-layout">
      <nav class="acct-nav" aria-label="账号栏目">
        ${ACCOUNT_TABS.map(tab => `<button type="button" class="${tab.id === state.acctTab ? 'is-on' : ''}" data-acct-tab="${tab.id}"><svg class="icon icon-sm"><use href="#${tab.icon}"/></svg>${tab.label}</button>`).join('')}
        <div class="acct-nav-foot"><b>${esc(p.name)}</b><small>${esc(p.email)}</small><button class="text-btn" type="button" data-acct-logout>退出登录</button></div>
      </nav>
      <div class="acct-content">${panel}</div>
    </div>`
  }

  function renderAccount() {
    const body = $('#acct-body')
    if (!body) return
    if (state.loggedIn) state.acctMode = 'profile'
    if (!['login', 'register', 'profile'].includes(state.acctMode)) state.acctMode = state.loggedIn ? 'profile' : 'login'
    if (state.acctMode === 'profile' && !['profile', 'security', 'devices', 'data'].includes(state.acctTab)) state.acctTab = 'profile'
    const title = $('#account-center-title')
    if (title) title.textContent = state.acctMode === 'register' ? '创建几微账号' : state.acctMode === 'profile' ? '账号中心' : '登录几微'
    body.innerHTML = state.acctMode === 'profile' ? renderAccountProfile() : renderAuth(state.acctMode)
  }

  function openAccountCenter(trigger) {
    const layer = $('#account-center')
    if (!layer) return
    if (!layer.hidden) return
    closeIntake()
    setProjects(false, false)
    closeAssistant(false)
    closeDrawer(true)
    closePalette()
    state.lastFocus = trigger || document.activeElement
    state.acctMode = state.loggedIn ? 'profile' : (state.acctMode === 'register' ? 'register' : 'login')
    state.acctConfirmDelete = false
    layer.hidden = false
    state.overlay = layer
    document.body.classList.add('is-locked')
    renderAccount()
    setTimeout(() => layer.querySelector('[data-account-close]')?.focus({ preventScroll: true }), 40)
  }

  function closeAccountCenter() {
    const layer = $('#account-center')
    if (!layer || layer.hidden) return
    layer.hidden = true
    if (state.overlay === layer) state.overlay = null
    document.body.classList.remove('is-locked')
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true })
    state.lastFocus = null
  }

  async function loginAccount(form) {
    const email = form.email.value.trim()
    const password = form.password.value
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAcctError('请填写有效的邮箱地址。'); return }
    if (password.length < 6) { showAcctError('密码至少 6 位。演示账号已预填。'); return }
    if (state.syncBusy) return
    state.syncBusy = true
    const button = form.querySelector('[type="submit"]')
    const original = button.textContent
    button.disabled = true
    button.textContent = '正在登录…'
    await wait(650)
    state.loggedIn = true
    state.synced = true
    state.profile.email = email
    if (email === 'zhang@example.com') {
      state.profile.name = '张同学'
      state.profile.bio = '把课程、竞赛和随记放在同一个工作台里。'
    } else {
      state.profile.name = email.split('@')[0] || '几微用户'
    }
    state.acctMode = 'profile'
    state.acctTab = 'profile'
    state.syncBusy = false
    button.disabled = false
    button.textContent = original
    updateAccountUI()
    renderAccount()
    toast(`已登录 ${state.profile.name} · 演示数据没有上传`)
  }

  async function registerAccount(form) {
    const name = form.name.value.trim()
    const email = form.email.value.trim()
    const password = form.password.value
    const confirm = form.confirm.value
    if (!name) { showAcctError('请填写昵称。'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAcctError('请填写有效的邮箱地址。'); return }
    if (password.length < 6) { showAcctError('密码至少 6 位。'); return }
    if (password !== confirm) { showAcctError('两次输入的密码不一致。'); return }
    if (!form.agree.checked) { showAcctError('请先确认这是静态演示。'); return }
    if (state.syncBusy) return
    state.syncBusy = true
    const button = form.querySelector('[type="submit"]')
    const original = button.textContent
    button.disabled = true
    button.textContent = '正在创建…'
    await wait(650)
    state.profile = {
      ...defaultProfile(), name, email,
      school: form.school.value.trim() || '南京邮电大学',
      bio: '刚刚创建的演示账号；再次刷新即可回到示例。'
    }
    state.loggedIn = true
    state.synced = false
    state.acctMode = 'profile'
    state.acctTab = 'profile'
    state.syncBusy = false
    button.disabled = false
    button.textContent = original
    updateAccountUI()
    renderAccount()
    toast('演示账号已创建 · 只保留在本页')
  }

  function saveProfile(form) {
    const name = form.name.value.trim()
    const email = form.email.value.trim()
    if (!name) { toast('昵称不能为空。'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('请填写有效的邮箱地址。'); return }
    Object.assign(state.profile, {
      name, email,
      school: form.school.value.trim(),
      major: form.major.value.trim(),
      grade: form.grade.value,
      studentId: form.studentId.value.trim(),
      phone: form.phone.value.trim(),
      bio: form.bio.value.trim()
    })
    updateAccountUI()
    renderAccount()
    toast('个人信息已保存到本页')
  }

  function changePassword(form) {
    const password = form.password.value
    if (password.length < 6) { toast('新密码至少 6 位。'); return }
    if (password !== form.confirm.value) { toast('两次输入的密码不一致。'); return }
    form.reset()
    toast('密码已更新（演示，不会真的修改账号）')
  }

  function logoutAccount() {
    state.loggedIn = false
    state.synced = false
    state.acctMode = 'login'
    state.acctTab = 'profile'
    state.acctConfirmDelete = false
    updateAccountUI()
    renderAccount()
    toast('已退出演示账号 · 业务数据仍在')
  }

  function deleteAccount() {
    state.loggedIn = false
    state.synced = false
    state.profile = defaultProfile()
    state.acctMode = 'login'
    state.acctConfirmDelete = false
    updateAccountUI()
    renderAccount()
    toast('演示账号已删除 · 业务数据未受影响')
  }

  async function syncNow() {
    if (!state.loggedIn) {
      toast('先登录演示账号，再查看同步过程。')
      return
    }
    if (state.syncBusy) return
    state.syncBusy = true
    const status = $('#acct-sync-status')
    const bar = $('#acct-sync-progress i')
    if (status) status.textContent = '正在加密同步演示数据…'
    if (bar) bar.style.width = '25%'
    await wait(520)
    if (bar) bar.style.width = '100%'
    await wait(520)
    state.synced = true
    state.syncBusy = false
    updateAccountUI()
    renderAccount()
    toast('同步完成 · 3 台设备已一致（演示）')
  }

  function clearCloudCopy() {
    state.synced = false
    updateAccountUI()
    renderAccount()
    toast('已清除云端副本 · 本页数据不受影响')
  }

  // ---------- plugins ----------

  function updatePlugins() {
    $$('[data-plugin-toggle]').forEach(button => {
      const on = Boolean(state.plugins[button.dataset.pluginToggle])
      button.setAttribute('aria-checked', String(on))
      button.closest('.plugin')?.classList.toggle('is-off', !on)
    })
    $$('[data-interface-led]').forEach(led => {
      led.classList.remove('is-on'); led.classList.toggle('is-sim', Boolean(state.interfaces[led.dataset.interfaceLed]))
    })
    $$('[data-interface-state]').forEach(label => {
      const on = Boolean(state.interfaces[label.dataset.interfaceState])
      label.textContent = on ? '本页模拟' : '未启用'
      label.classList.toggle('is-off', !on)
    })
    const intakeLed = $('[data-intake-led]')
    if (intakeLed) {
      const any = Object.values(state.interfaces).some(Boolean)
      intakeLed.classList.remove('is-on'); intakeLed.classList.toggle('is-sim', any)
    }
    const running = Object.values(state.plugins).filter(Boolean).length
    const diag = $('#diag-running')
    if (diag) diag.textContent = running
  }

  function installDemoPlugin() {
    const card = $('#plugin-install-card')
    if (card) card.hidden = true
    const list = $('#plugin-list')
    if (!list || state.plugins.export) return
    state.plugins.export = true
    const item = document.createElement('li')
    item.className = 'plugin'
    item.dataset.plugin = 'export'
    item.innerHTML = `<span class="plugin-mark mark-life"><svg class="icon"><use href="#i-download"/></svg></span>
      <div class="plugin-body"><b>课表导出 · 本地文件</b><small>刚安装 · 只写文件 · v0.3</small><div class="perms"><span>读取课表</span><span>只写文件</span></div></div>
      <button class="switch" type="button" role="switch" aria-checked="true" data-plugin-toggle="export" aria-label="课表导出"><span></span></button>`
    list.append(item)
    updatePlugins()
    toast('已安装并启用「课表导出」（演示）')
  }

  // ---------- map ----------

  const IDEA_DETAILS = {
    '012': {
      status: 'paused',
      summary: '把 QQ 群、微信群里的消息和历史资料接进来，让群里的安排也能进入对象和时间线。',
      where: '按原记录保持暂停：接入真实群消息涉及账号与隐私，需用户明确要求恢复后再讨论。'
    },
    '015': {
      status: 'next',
      summary: '手机、桌面和原生教务会话各自适配；先把电脑端体验做稳，再决定移植顺序。',
      where: '列在下一轮候选。当前按维护约定，新功能先在桌面端验证，不自动开始手机移植。'
    },
    '016': {
      status: 'held',
      summary: '把事项导出成 .ics，或生成可订阅的日历地址，和系统日历双向交换。',
      where: '记录保留在想法库。这轮按用户要求先收起经纬相关的时间视图，因此暂不做日历订阅演示。'
    },
    '021': {
      status: 'paused',
      summary: '两个竞赛版本的工作树已经停止，不再作为开发主线。',
      where: '按原记录暂停：等用户明确要求恢复后，再从届时主线重新建立范围，不自动重建。'
    },
    '022': {
      status: 'held',
      summary: '完整的周视图、跨天排布和经纬式时间读法。',
      where: '这轮用户明确要求先不要经纬布局；记录仍在想法库，今天时间线与对象页保留。'
    },
    '024': {
      status: 'held',
      summary: '没排进今天的事项、跨天事项和收件箱里的内容，如何在不拥挤的前提下被看见。',
      where: '与经纬时间视图一起先收起。当前用收件箱和对象页保留入口，等时间视图恢复后再展开。'
    },
    '028': {
      status: 'next',
      summary: '对象页、阶段和事项使用更通俗的名字，减少「对象」「阶段」这类内部术语。',
      where: '列在下一轮候选；现有概念页保留术语，同时用副标题解释用途，暂不统一改名。'
    }
  }

  const STATUS_LABEL_TEXT = { try: '概念可试', next: '下一步', held: '未演示', paused: '暂停' }

  function setMapFilter(status) {
    state.mapStatus = status
    $$('#map-filters .chip').forEach(chip => {
      const on = chip.dataset.status === status
      chip.classList.toggle('is-on', on)
      chip.setAttribute('aria-pressed', String(on))
    })
    $$('#map-grid .idea').forEach(idea => { idea.hidden = status !== 'all' && idea.dataset.status !== status })
    $$('#map-grid .layer').forEach(layer => {
      layer.hidden = !$$('.idea', layer).some(idea => !idea.hidden)
    })
  }

  function initMap() {
    $$('#map-grid .idea').forEach(idea => {
      idea.setAttribute('role', 'button')
      idea.tabIndex = 0
      const code = idea.querySelector('.idea-code')?.textContent || ''
      const name = idea.querySelector('.idea-name')?.textContent || ''
      const action = idea.dataset.try ? '去试试' : '查看状态'
      idea.setAttribute('aria-label', `${code} ${name}，${action}`)
    })
  }

  function openIdeaDetail(idea) {
    if (!idea) return
    closeAssistant(false)
    closeDrawer(true)
    const code = idea.querySelector('.idea-code')?.textContent || ''
    const name = idea.querySelector('.idea-name')?.textContent || ''
    const status = idea.dataset.status || 'next'
    const detail = IDEA_DETAILS[code] || {}
    state.lastFocus = idea
    $('#idea-modal-code').textContent = code
    const statusNode = $('#idea-modal-status')
    statusNode.textContent = STATUS_LABEL_TEXT[status] || '记录'
    statusNode.className = `status-label status-${status}`
    $('#idea-modal-title').textContent = name
    $('#idea-modal-summary').textContent = detail.summary || '这条想法已经记录在想法库，具体方案仍待细化。'
    $('#idea-modal-where').textContent = detail.where || '想法库保留原记录；本页不自动排期。'
    const modal = $('#idea-modal')
    modal.hidden = false
    state.overlay = modal
    document.body.classList.add('is-locked')
    setTimeout(() => $('[data-idea-close]', modal)?.focus({ preventScroll: true }), 40)
  }

  function closeIdeaDetail() {
    const modal = $('#idea-modal')
    if (!modal || modal.hidden) return
    modal.hidden = true
    if (state.overlay === modal) state.overlay = null
    document.body.classList.remove('is-locked')
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true })
    state.lastFocus = null
  }

  function tryIdea(idea) {
    const kind = idea.dataset.try
    if (!kind) {
      openIdeaDetail(idea)
      return
    }
    if (kind === 'capture') {
      setView('today')
      openDrawer('capture', idea)
      if (idea.dataset.source) setSource(idea.dataset.source)
    } else if (kind === 'object') {
      openObject('contest')
      if (idea.dataset.tab) setObjTab(idea.dataset.tab)
    } else if (kind === 'today') {
      setView('today')
      toast('右上角可以切换「紧凑」；收件箱里还没排期的事项也留在这里。')
    } else if (kind === 'review') {
      setView('today')
      setTimeout(() => {
        const card = $('.review-card')
        if (!card) return
        card.scrollIntoView({ block: 'center' })
        card.classList.add('is-flash')
        setTimeout(() => card.classList.remove('is-flash'), 1400)
      }, reduced ? 0 : 120)
    } else if (kind === 'assistant') {
      openAssistant()
      if (idea.dataset.prompt) {
        $('#ask-input').value = idea.dataset.prompt
        toast('已填入助手，按发送查看改动。')
      }
      $('#ask-input').focus({ preventScroll: true })
    } else if (kind === 'account') {
      openAccountCenter(idea)
    } else if (kind === 'plugins') {
      openDrawer('plugins', idea)
    }
  }

  // ---------- shared data ----------

  function normalizeNotes() {
    let counter = 0
    Object.entries(OBJECTS).forEach(([objectId, obj]) => {
      (obj.notes || []).forEach(note => {
        if (note.review) return
        if (!note.id) note.id = `note-${objectId}-${++counter}`
        note.objectId = objectId
        note.archived = Boolean(note.archived)
        note.deleted = Boolean(note.deleted)
      })
    })
  }

  function allNotes() {
    const list = []
    Object.entries(OBJECTS).forEach(([objectId, obj]) => {
      (obj.notes || []).forEach(note => {
        if (!note.review) list.push({ note, objectId, objectName: obj.name })
      })
    })
    return list
  }

  function findNote(id) {
    for (const [objectId, obj] of Object.entries(OBJECTS)) {
      const note = (obj.notes || []).find(entry => entry.id === id)
      if (note) return { note, objectId, objectName: obj.name }
    }
    return null
  }

  function snapshotBusiness() {
    return clone({
      blocks: state.blocks,
      extraItems: state.extraItems,
      inbox: state.inbox,
      objects: OBJECTS,
      courses: state.courses,
      occurrenceEdits: state.occurrenceEdits,
      stages: state.stages,
      share: [...state.share], archived: [...state.archived], alarms: [...state.alarms],
      object: state.object
    })
  }

  function restoreBusiness(snapshot) {
    state.blocks = clone(snapshot.blocks)
    state.extraItems = clone(snapshot.extraItems || [])
    state.inbox = clone(snapshot.inbox || [])
    state.courses = clone(snapshot.courses || seedCourses())
    state.occurrenceEdits = clone(snapshot.occurrenceEdits || {})
    state.stages = { contest: 2, mechanics: 2, club: 1, life: 1, ...clone(snapshot.stages || {}) }
    state.share = new Set(snapshot.share || [])
    state.archived = new Set(snapshot.archived || [])
    state.alarms = new Set(snapshot.alarms || [])
    state.object = snapshot.object || 'contest'
    Object.keys(OBJECTS).forEach(key => { delete OBJECTS[key] })
    Object.assign(OBJECTS, clone(snapshot.objects))
    Object.entries(OBJECTS).forEach(([id, obj]) => { state.stages[id] = Math.min(state.stages[id] ?? 0, obj.stages.length - 1) })
    normalizeNotes()
  }

  function refreshAll() {
    renderInbox()
    renderToday()
    renderItems()
    renderObject()
    renderCourses()
    renderCalendar()
    updateAccountUI()
    if ($('#drawer-notes') && !$('#drawer-notes').hidden) renderNotesManager()
    if ($('#drawer-import') && !$('#drawer-import').hidden && state.pendingBackup) renderBackupPreview(state.pendingBackup)
  }

  function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.append(anchor)
    anchor.click()
    setTimeout(() => { anchor.remove(); URL.revokeObjectURL(url) }, 0)
  }

  const timeToMinutes = value => {
    if (!/^\d{2}:\d{2}$/.test(value || '')) return null
    const [hour, minute] = value.split(':').map(Number)
    return hour * 60 + minute
  }

  // ---------- notes ----------

  function renderNotesManager() {
    const body = $('#notes-body')
    if (!body) return
    const query = state.noteQuery.trim().toLowerCase()
    const entries = allNotes().filter(entry => {
      const status = entry.note.deleted ? 'deleted' : entry.note.archived ? 'archived' : 'active'
      if (status !== state.noteShow) return false
      if (!query) return true
      const haystack = `${entry.note.title} ${entry.note.body} ${entry.objectName} ${(entry.note.purposes || []).join(' ')}`.toLowerCase()
      return haystack.includes(query)
    })
    const counts = { active: 0, archived: 0, deleted: 0 }
    allNotes().forEach(entry => { counts[entry.note.deleted ? 'deleted' : entry.note.archived ? 'archived' : 'active'] += 1 })
    const tabs = [['active', '在用', counts.active], ['archived', '归档', counts.archived], ['deleted', '回收站', counts.deleted]]
    body.innerHTML = `<div class="notes-toolbar">
        <input class="input" id="notes-search" type="search" value="${esc(state.noteQuery)}" placeholder="搜索标题、正文或对象…" aria-label="搜索笔记" />
        <div class="seg notes-seg" role="group" aria-label="笔记状态">${tabs.map(([id, label, count]) => `<button type="button" data-note-show="${id}" aria-pressed="${state.noteShow === id}">${label} ${count}</button>`).join('')}</div>
        <button class="btn btn-secondary" type="button" data-open="attachments">附件</button><button class="btn btn-secondary" type="button" data-note-md-all><svg class="icon icon-sm"><use href="#i-download"/></svg>导出 Markdown</button>
      </div>
      ${entries.length ? `<ul class="notes-list">${entries.map(({ note, objectId, objectName }) => `<li class="note-row" data-note-row="${note.id}">
        <div class="note-row-main">
          <div class="note-row-head"><span class="src ${note.src || 'src-amber'}">${esc(note.kicker || '笔记')}</span><span>${esc(note.meta || '')}</span></div>
          <h3>${esc(note.title)}</h3><p>${esc(note.body)}</p>
          <div class="note-row-meta"><button class="chip chip-link" type="button" data-note-object="${objectId}">${esc(objectName)}</button>${(note.purposes || []).map(purpose => `<span class="chip chip-xs">${esc(purpose)}</span>`).join('')}</div>
        </div>
        <div class="note-row-actions">
          ${state.noteShow === 'deleted'
            ? `<button class="mini-btn" type="button" data-note-restore="${note.id}">恢复</button><button class="mini-btn" type="button" data-note-purge="${note.id}">彻底删除</button>`
            : state.noteShow === 'archived'
              ? `<button class="mini-btn" type="button" data-note-unarchive="${note.id}">取消归档</button><button class="mini-btn" type="button" data-note-recycle="${note.id}">移到回收站</button>`
              : `<button class="mini-primary" type="button" data-note-open="${note.id}">打开</button><button class="mini-btn" type="button" data-note-archive="${note.id}">归档</button><button class="mini-btn" type="button" data-note-recycle="${note.id}">回收站</button>`}
          <button class="mini-btn" type="button" data-note-md="${note.id}">Markdown</button>
        </div>
      </li>`).join('')}</ul>` : `<p class="notes-empty">${query ? '没有找到匹配的笔记。' : state.noteShow === 'deleted' ? '回收站是空的。' : state.noteShow === 'archived' ? '还没有归档的笔记。' : '还没有笔记，去对象页写一条。'}</p>`}`
  }

  function openNotesManager(trigger) {
    openDrawer('notes', trigger)
    renderNotesManager()
  }

  function openNoteById(id) {
    const found = findNote(id)
    if (!found) return
    closeDrawer(true)
    openObject(found.objectId)
    setObjTab('notes')
    const index = OBJECTS[found.objectId].notes.indexOf(found.note)
    setTimeout(() => {
      const card = document.querySelector(`[data-note-card="${index}"]`)
      if (!card) return
      card.scrollIntoView({ block: 'center' })
      card.classList.add('is-flash')
      setTimeout(() => card.classList.remove('is-flash'), 1400)
    }, reduced ? 0 : 120)
  }

  function setNoteState(id, patch, message) {
    const found = findNote(id)
    if (!found) return
    Object.assign(found.note, patch)
    if (state.view === 'object') renderPanels(OBJECTS[state.object])
    if ($('#drawer-notes') && !$('#drawer-notes').hidden) renderNotesManager()
    toast(message)
  }

  function purgeNote(id) {
    const snapshot = snapshotBusiness()
    const found = findNote(id)
    if (!found) return
    OBJECTS[found.objectId].notes = OBJECTS[found.objectId].notes.filter(note => note.id !== id)
    refreshAll()
    toast('笔记已彻底删除', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已恢复笔记') } })
  }

  function noteToMarkdown(entry) {
    const { note, objectName } = entry
    return `## ${note.title}\n\n- 对象：${objectName}\n- 记录：${note.meta || '—'}\n- 用途：${(note.purposes || []).join('、') || '未标注'}\n- 状态：${note.deleted ? '回收站' : note.archived ? '已归档' : '在用'}\n\n${note.body}\n`
  }

  function exportNotesMarkdown(entries) {
    const list = entries && entries.length ? entries : allNotes().filter(entry => !entry.note.deleted)
    if (!list.length) { toast('没有可导出的笔记。'); return }
    const content = `# 几微随记\n\n导出时间：${dateKey(new Date())} · 共 ${list.length} 条 · 静态演示\n\n---\n\n${list.map(noteToMarkdown).join('\n---\n\n')}`
    downloadFile(`jiwei-notes-${dateKey(new Date())}.md`, content, 'text/markdown;charset=utf-8')
    toast(`已导出 ${list.length} 条笔记为 Markdown`)
  }

  // ---------- backup ----------

  function exportBackup() {
    const payload = {
      format: 'jeeweave-concept-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        blocks: state.blocks,
        extraItems: state.extraItems,
        inbox: state.inbox,
        objects: OBJECTS,
        courses: state.courses,
        occurrenceEdits: state.occurrenceEdits,
        stages: state.stages,
        share: [...state.share],
        archived: [...state.archived],
        alarms: [...state.alarms]
      }
    }
    downloadFile(`jiwei-backup-${dateKey(new Date())}.json`, JSON.stringify(payload, null, 2), 'application/json')
    toast('备份已导出 · 只包含本页业务数据')
  }

  function openBackupPicker() {
    const input = $('#backup-file')
    if (!input) return
    input.value = ''
    input.click()
  }

  // Validate the complete candidate before touching the live demo state.
  function validateBackup(parsed) {
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
    const list = value => Array.isArray(value) && value.every(record)
    const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string')
    const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
    const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(parseDateKey(value)) === value
    if (parsed?.format !== 'jeeweave-concept-backup' || parsed.version !== 1 || !record(parsed.data)) return '备份格式或版本不受支持，请导入版本 1 的概念版备份。'
    const d = parsed.data
    if (!list(d.blocks) || !record(d.objects)) return '备份缺少有效事项或对象数据。'
    // These four identities are referenced by the demo navigation and assistant.
    if (Object.keys(SEED_OBJECTS).some(id => !Object.hasOwn(d.objects, id))) return '备份缺少示例对象，无法保持导航和关联完整。'
    for (const [id, obj] of Object.entries(d.objects)) {
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id) || !record(obj)) return '对象编号或内容无效。'
      if (['name', 'kicker', 'mark', 'icon'].some(key => typeof obj[key] !== 'string')) return '对象缺少名称或展示字段。'
      if (!strings(obj.stages) || !obj.stages.length || !strings(obj.stageNotes) || obj.stages.length !== obj.stageNotes.length) return '对象阶段与说明不完整。'
      if (['chips', 'tasks', 'notes', 'costs', 'members', 'files'].some(key => !list(obj[key]))) return '对象中的事项、笔记或附件必须为列表。'
      if (obj.chips.some(chip => typeof chip.label !== 'string' || (chip.object && !Object.hasOwn(d.objects, chip.object)))) return '对象标签存在无效关联。'
      if (obj.tasks.some(task => typeof task.text !== 'string')) return '对象事项缺少正文。'
      if (obj.costs.some(cost => typeof cost.name !== 'string' || !Number.isFinite(cost.amount) || cost.amount < 0)) return '费用名称或金额无效。'
      if (obj.members.some(member => typeof member.name !== 'string') || obj.files.some(file => typeof file.name !== 'string')) return '成员或附件缺少名称。'
      if (!/^[a-zA-Z0-9_-]+$/.test(obj.mark) || !/^i-[a-zA-Z0-9_-]+$/.test(obj.icon)) return '对象显示标记无效。'
      for (const note of obj.notes) {
        if (typeof note.title !== 'string' || typeof note.body !== 'string') return '笔记缺少标题或正文。'
        if (['purposes', 'links', 'attachments'].some(key => note[key] !== undefined && !strings(note[key]))) return '笔记用途、链接或附件格式错误。'
        if (note.history !== undefined && (!Array.isArray(note.history) || note.history.some(row => !strings(row) || row.length !== 2))) return '笔记历史格式错误。'
      }
    }
    const ref = item => !item.object || Object.hasOwn(d.objects, item.object)
    const span = item => int(item.start, 0, 1439) && int(item.end, 1, 1440) && item.end > item.start
    const ids = new Set()
    for (const [key, rows] of [['blocks', d.blocks], ['extraItems', d.extraItems || []], ['inbox', d.inbox || []], ['courses', d.courses || []]]) {
      if (!list(rows)) return `${key} 必须为列表。`
      for (const row of rows) {
        if (typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(row.id) || ids.has(row.id)) return '记录编号无效或重复。'
        ids.add(row.id)
        if (!ref(row)) return '事项引用了不存在的对象。'
        if (key === 'blocks' || key === 'extraItems') {
          if (typeof row.title !== 'string' || !span(row) || !Object.hasOwn(KIND_LABEL, row.kind)) return '事项标题、类型或时段无效。'
          if (key === 'blocks' ? !int(row.day, 0, 6) : !date(row.date)) return '事项日期无效。'
          if (row.stage != null && (!row.object || !int(row.stage, 0, d.objects[row.object].stages.length - 1))) return '事项阶段引用无效。'
        } else if (key === 'inbox' && typeof row.text !== 'string') return '收件箱记录缺少正文。'
        else if (key === 'courses' && (typeof row.name !== 'string' || !int(row.day, 0, 6) || !int(row.start, 1, 12) || !int(row.end, row.start, 12) || !int(row.weekFrom, 1, 52) || !int(row.weekTo, row.weekFrom, 52))) return '课程日期、节次或周次无效。'
      }
    }
    for (const key of ['share', 'archived', 'alarms']) {
      if (d[key] !== undefined && !strings(d[key])) return `${key} 状态必须为编号列表。`
      if (key !== 'alarms' && (d[key] || []).some(id => !Object.hasOwn(d.objects, id))) return '共享或归档状态引用了不存在的对象。'
    }
    if (d.stages !== undefined && (!record(d.stages) || Object.entries(d.stages).some(([id, value]) => !Object.hasOwn(d.objects, id) || !int(value, 0, d.objects[id].stages.length - 1)))) return '当前阶段状态无效。'
    if (d.occurrenceEdits !== undefined) {
      if (!record(d.occurrenceEdits)) return '课次调整必须为对象。'
      for (const [key, edit] of Object.entries(d.occurrenceEdits)) {
        const [courseId, originalDate] = key.split('@')
        if (!(d.courses || []).some(course => course.id === courseId) || !date(originalDate) || !record(edit) || !['moved', 'cancelled'].includes(edit.action)) return '课次调整引用或状态无效。'
        if (edit.action === 'moved' && (!date(edit.date) || !int(edit.start, 1, 12) || !int(edit.end, edit.start, 12))) return '调课日期或节次无效。'
      }
    }
    return ''
  }

  async function handleBackupFile(file) {
    if (!file) return
    if (file.size > 4 * 1024 * 1024) {
      toast('备份文件超过 4 MB，概念版不读取。')
      return
    }
    let parsed = null
    let problem = ''
    try {
      parsed = JSON.parse(await file.text())
    } catch (error) {
      problem = '文件不是有效的 JSON。'
    }
    if (!problem) problem = validateBackup(parsed)
    if (problem) {
      state.pendingBackup = null
      $('#import-body').innerHTML = `<p class="form-error">${esc(problem)}</p><div class="drawer-actions"><button class="btn btn-secondary" type="button" data-close>关闭</button></div>`
      openDrawer('import')
      return
    }
    state.pendingBackup = parsed
    renderBackupPreview(parsed)
    openDrawer('import')
  }

  function renderBackupPreview(parsed) {
    const body = $('#import-body')
    if (!body) return
    const data = parsed.data
    const objectCount = Object.keys(data.objects || {}).length
    const noteCount = Object.values(data.objects || {}).reduce((sum, obj) => sum + (obj.notes || []).filter(note => !note.review).length, 0)
    const itemCount = (data.blocks || []).length + (data.extraItems || []).length
    body.innerHTML = `<p class="form-hint">备份时间：${esc(parsed.exportedAt || '未记录')} · 只恢复业务数据，不改账号信息。</p>
      <div class="backup-summary">
        <div><small>事项</small><b>${itemCount}</b></div>
        <div><small>对象</small><b>${objectCount}</b></div>
        <div><small>课程</small><b>${(data.courses || []).length}</b></div>
        <div><small>笔记</small><b>${noteCount}</b></div>
      </div>
      <p class="form-hint">确认后会覆盖当前事项、对象、课程与课次调整；导入前会保留内存快照。</p>
      <div class="drawer-actions">
        <button class="btn btn-primary" type="button" id="backup-confirm">覆盖并恢复</button>
        <button class="btn btn-secondary" type="button" data-close>取消</button>
      </div>`
  }

  function confirmBackup() {
    const parsed = state.pendingBackup
    if (!parsed) return
    const snapshot = snapshotBusiness()
    const data = parsed.data
    const problem = validateBackup(parsed)
    if (problem) { toast(problem); return }
    try {
      restoreBusiness({ ...data, object: state.object })
      normalizeNotes()
      refreshAll()
    } catch (error) {
      restoreBusiness(snapshot)
      try { refreshAll() } catch { /* 原状态已恢复，保留错误提示 */ }
      toast('备份未导入，已保留原数据。请检查文件内容。')
      return
    }
    state.pendingBackup = null
    closeDrawer()
    toast('备份已恢复', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已回到导入前的数据') } })
  }

  function resetDemo() {
    const snapshot = snapshotBusiness()
    state.blocks = clone(SEED_BLOCKS)
    state.extraItems = []
    state.inbox = clone(SEED_INBOX)
    state.courses = clone(SEED_COURSES)
    state.occurrenceEdits = {}
    state.stages = { contest: 2, mechanics: 2, club: 1, life: 1 }
    Object.keys(OBJECTS).forEach(key => { delete OBJECTS[key] })
    Object.assign(OBJECTS, clone(SEED_OBJECTS))
    state.share.clear()
    state.archived.clear()
    state.alarms.clear()
    normalizeNotes()
    refreshAll()
    toast('已重置为示例数据', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已恢复重置前的数据') } })
  }

  // ---------- courses ----------

  const periodOptions = selected => PERIODS.map((period, index) => `<option value="${index + 1}"${selected === index + 1 ? ' selected' : ''}>第 ${index + 1} 节 · ${fmt(period.start)}</option>`).join('')

  function openCourseEditor(id, trigger) {
    const form = $('#course-form')
    if (!form) return
    const course = id ? state.courses.find(entry => entry.id === id) : null
    form.reset()
    form.querySelector('[name="id"]').value = course?.id || ''
    form.querySelector('[name="name"]').value = course?.name || ''
    form.querySelector('[name="teacher"]').value = course?.teacher || ''
    form.querySelector('[name="room"]').value = course?.room || ''
    form.querySelector('[name="day"]').value = String(course?.day ?? weekdayIndex(DEMO_TODAY))
    form.querySelector('[name="color"]').value = course?.color || 'course'
    $('#course-start').innerHTML = periodOptions(course?.start || 1)
    $('#course-end').innerHTML = periodOptions(course?.end || 2)
    form.querySelector('[name="weekFrom"]').value = String(course?.weekFrom || 1)
    form.querySelector('[name="weekTo"]').value = String(course?.weekTo || 16)
    $('#course-error').hidden = true
    $('#course-edit-title').textContent = course ? '编辑课程' : '新建课程'
    const remove = $('[data-course-delete]')
    if (remove) remove.hidden = !course
    openDrawer('course', trigger)
  }

  function saveCourse(form) {
    const error = $('#course-error')
    const fail = message => {
      error.textContent = message
      error.hidden = false
    }
    error.hidden = true
    const name = form.querySelector('[name="name"]').value.trim()
    const start = Number($('#course-start').value)
    const end = Number($('#course-end').value)
    const weekFrom = Number(form.querySelector('[name="weekFrom"]').value)
    const weekTo = Number(form.querySelector('[name="weekTo"]').value)
    if (!name) { fail('请填写课程名称。'); return }
    if (start > end) { fail('结束节次不能早于开始节次。'); return }
    if (weekFrom < 1 || weekTo > 20 || weekFrom > weekTo) { fail('周次填写不正确，范围是第 1–20 周。'); return }
    const value = {
      name,
      teacher: form.querySelector('[name="teacher"]').value.trim(),
      room: form.querySelector('[name="room"]').value.trim(),
      day: Number(form.querySelector('[name="day"]').value),
      color: form.querySelector('[name="color"]').value,
      start, end, weekFrom, weekTo
    }
    const id = form.querySelector('[name="id"]').value
    if (id) {
      const course = state.courses.find(entry => entry.id === id)
      if (!course) return
      Object.assign(course, value)
    } else {
      state.courses.push({ id: `c-${Date.now()}`, ...value })
    }
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast(id ? '课程模板已更新 · 只影响今后的课次' : '已新建课程')
  }

  function deleteCourse(id) {
    const course = state.courses.find(entry => entry.id === id)
    if (!course) return
    const snapshot = snapshotBusiness()
    state.courses = state.courses.filter(entry => entry.id !== id)
    Object.keys(state.occurrenceEdits).forEach(key => {
      if (key.startsWith(`${id}@`)) delete state.occurrenceEdits[key]
    })
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast(`已删除「${course.name}」`, { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('课程已恢复') } })
  }

  function courseOccurrencesForWeek() {
    const weekStart = addDays(WEEK_START, state.courseWeek * 7)
    const weekNo = 11 + state.courseWeek
    const list = []
    const ghosts = []
    state.courses.forEach(course => {
      if (weekNo < course.weekFrom || weekNo > course.weekTo) return
      const originalDate = addDays(weekStart, course.day)
      const key = `${course.id}@${dateKey(originalDate)}`
      const edit = state.occurrenceEdits[key]
      const base = { course, key, originalDate, day: course.day, start: course.start, end: course.end, room: course.room, status: 'normal' }
      if (edit?.action === 'cancelled') { ghosts.push({ ...base, status: 'cancelled' }); return }
      if (edit?.action === 'moved') {
        const target = parseDateKey(edit.date)
        ghosts.push({ ...base, status: 'moved', target })
        list.push({ ...base, day: weekdayIndex(target), date: target, start: edit.start, end: edit.end, room: edit.room || course.room, status: 'moved' })
        return
      }
      list.push(base)
    })
    return { list, ghosts, weekStart, weekNo }
  }

  function renderCourses() {
    const grid = $('#course-grid')
    if (!grid) return
    const { list, ghosts, weekStart, weekNo } = courseOccurrencesForWeek()
    $('#course-week-label').textContent = String(weekNo)
    $('#course-range').textContent = `${mdLabel(weekStart)}–${mdLabel(addDays(weekStart, 6))}`
    $$('[data-course-week]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.courseWeek) === 0 && state.courseWeek === 0))
    })
    let html = `<div class="cg-corner" aria-hidden="true"><b>${weekStart.getMonth() + 1}</b><small>月</small></div>`
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(weekStart, day)
      const today = dateKey(date) === dateKey(DEMO_TODAY)
      html += `<div class="cg-day${today ? ' is-today' : ''}" role="columnheader"><span class="cg-day-in"><b>${DAY_LABEL[day]}</b><small>${mdLabel(date)}</small></span></div>`
    }
    for (let period = 0; period < 12; period += 1) {
      html += `<div class="cg-time" style="grid-row:${period + 2}"><b>${period + 1}</b><small>${fmt(PERIODS[period].start)}</small><small>${fmt(PERIODS[period].end)}</small></div>`
    }
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(weekStart, day)
      const today = dateKey(date) === dateKey(DEMO_TODAY)
      for (let period = 0; period < 12; period += 1) {
        html += `<div class="cg-cell${today ? ' is-today' : ''}" style="grid-column:${day + 2};grid-row:${period + 2}"></div>`
      }
    }
    list.forEach(entry => {
      html += `<div class="course-chip color-${entry.course.color}${entry.status === 'moved' ? ' is-moved' : ''}" style="grid-column:${entry.day + 2};grid-row:${entry.start + 1} / span ${entry.end - entry.start + 1}">
        <button class="cc-main" type="button" data-course-open="${entry.course.id}">
          <b>${esc(entry.course.name)}</b>
          <span class="cc-meta"><span>@${esc(entry.course.teacher)}</span><span>@${esc(entry.room)}</span><span>${entry.course.weekFrom}–${entry.course.weekTo} 周</span>${entry.status === 'moved' ? '<span>调课</span>' : ''}</span>
        </button>
        <button class="cc-adj" type="button" data-occ-open="${entry.key}" aria-label="只调整这一次课">调课</button>
      </div>`
    })
    ghosts.forEach(entry => {
      html += `<div class="course-chip is-ghost" style="grid-column:${entry.day + 2};grid-row:${entry.start + 1} / span ${entry.end - entry.start + 1}">
        <button class="cc-main" type="button" data-occ-open="${entry.key}"><b>${esc(entry.course.name)}</b><span class="cc-meta"><span>${entry.status === 'cancelled' ? '已停课 · 点此恢复' : `已调到 ${mdLabel(entry.target)}`}</span></span></button>
      </div>`
    })
    grid.innerHTML = html
  }

  function openOccurrence(key, trigger) {
    const [courseId, datePart] = String(key).split('@')
    const course = state.courses.find(entry => entry.id === courseId)
    if (!course || !datePart) return
    const originalDate = parseDateKey(datePart)
    const edit = state.occurrenceEdits[key]
    const moved = edit?.action === 'moved'
    const start = moved ? edit.start : course.start
    const end = moved ? edit.end : course.end
    const target = moved ? parseDateKey(edit.date) : originalDate
    const room = moved ? (edit.room || course.room) : course.room
    const weekStart = startOfWeekDate(originalDate)
    const statusText = edit?.action === 'cancelled' ? '已停课' : moved ? '已调课' : '正常'
    $('#occ-title').textContent = course.name
    $('#occ-body').innerHTML = `<form class="form-stack" data-occ-form="${key}" autocomplete="off">
      <div class="occ-summary"><span class="course-dot color-${course.color}"></span><div><b>${esc(course.name)}</b><small>${fullDateLabel(originalDate)} · ${periodRange(course.start, course.end)} · ${esc(course.room)}</small></div><span class="chip chip-xs">${statusText}</span></div>
      <div class="field-row">
        <label class="field"><span>日期</span><input class="input" name="date" type="date" value="${dateKey(target)}" min="${dateKey(weekStart)}" max="${dateKey(addDays(weekStart, 6))}" required /></label>
        <label class="field"><span>地点</span><input class="input" name="room" type="text" maxlength="24" value="${esc(room)}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>开始节次</span><select class="input" name="start">${periodOptions(start)}</select></label>
        <label class="field"><span>结束节次</span><select class="input" name="end">${periodOptions(end)}</select></label>
      </div>
      <p class="form-error" id="occ-error" hidden></p>
      <div class="drawer-actions">
        <button class="btn btn-primary" type="submit">保存调整</button>
        <button class="btn btn-secondary" type="button" data-occ-cancel>停课这一次</button>
        ${edit ? '<button class="btn btn-ghost" type="button" data-occ-restore>恢复原课次</button>' : ''}
      </div>
      <p class="form-hint">只影响 ${dateKey(originalDate)} 这一次；整门课程模板和前后周不变。</p>
    </form>`
    openDrawer('occurrence', trigger)
  }

  function saveOccurrence(form) {
    const key = form.dataset.occForm
    const [courseId, datePart] = key.split('@')
    const course = state.courses.find(entry => entry.id === courseId)
    if (!course) return
    const error = $('#occ-error')
    const fail = message => { error.textContent = message; error.hidden = false }
    error.hidden = true
    const date = form.querySelector('[name="date"]').value
    if (!date) { fail('请选择调整后的日期。'); return }
    const target = parseDateKey(date)
    const weekNo = weekNumberFor(target)
    if (weekNo < course.weekFrom || weekNo > course.weekTo) { fail(`这门课只在第 ${course.weekFrom}–${course.weekTo} 周，不能调到第 ${weekNo} 周。`); return }
    const start = Number(form.querySelector('[name="start"]').value)
    const end = Number(form.querySelector('[name="end"]').value)
    if (start > end) { fail('结束节次不能早于开始节次。'); return }
    const room = form.querySelector('[name="room"]').value.trim()
    const snapshot = clone(state.occurrenceEdits)
    const originalDate = parseDateKey(datePart)
    const unchanged = date === dateKey(originalDate) && start === course.start && end === course.end && room === course.room
    if (unchanged) delete state.occurrenceEdits[key]
    else state.occurrenceEdits[key] = { action: 'moved', date, start, end, room }
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast(unchanged ? '已恢复原课次' : `已把这一次调到 ${mdLabel(target)}`, { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); toast('已撤销调课') } })
  }

  function cancelOccurrence(key) {
    const edit = state.occurrenceEdits[key]
    if (edit?.action === 'cancelled') { toast('这一次已经是停课状态。'); return }
    const snapshot = clone(state.occurrenceEdits)
    state.occurrenceEdits[key] = { action: 'cancelled' }
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast('已停这一次课 · 原位置保留标记', { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); toast('已恢复课次') } })
  }

  function restoreOccurrence(key) {
    if (!state.occurrenceEdits[key]) { toast('这一次还是原课次。'); return }
    const snapshot = clone(state.occurrenceEdits)
    delete state.occurrenceEdits[key]
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast('已恢复原课次', { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); toast('已恢复调课状态') } })
  }

  // ---------- item editor ----------

  function findItem(id) {
    const block = state.blocks.find(entry => entry.id === id)
    if (block) return { item: block, type: 'block' }
    const extra = state.extraItems.find(entry => entry.id === id)
    if (extra) return { item: extra, type: 'extra' }
    return null
  }

  const objectOptions = selected => '<option value="">不关联</option>' + Object.entries(OBJECTS).map(([id, obj]) => `<option value="${id}"${selected === id ? ' selected' : ''}>${esc(obj.name)}</option>`).join('')

  function fillStageOptions(objectId, selected) {
    const select = $('#item-stage')
    if (!select) return
    const stages = OBJECTS[objectId]?.stages || []
    select.innerHTML = '<option value="">不指定阶段</option>' + stages.map((stage, index) => `<option value="${index}"${selected === index ? ' selected' : ''}>${esc(stage)}</option>`).join('')
  }

  function openItemEditor(id, trigger, dateOverride) {
    const form = $('#item-form')
    if (!form) return
    const found = id ? findItem(id) : null
    const item = found?.item
    form.reset()
    const date = item
      ? (found.type === 'block' ? addDays(WEEK_START, item.day) : parseDateKey(item.date))
      : dateOverride
        ? parseDateKey(dateOverride)
        : state.view === 'calendar'
          ? parseDateKey(state.calCursor)
          : DEMO_TODAY
    const kind = item ? (item.kind === 'deadline' ? 'deadline' : item.kind === 'blank' ? 'blank' : item.alarm ? 'reminder' : 'task') : 'task'
    const objectId = item?.object || (state.view === 'object' ? state.object : '')
    form.querySelector('[name="id"]').value = item?.id || ''
    form.querySelector('[name="title"]').value = item?.title || ''
    form.querySelector('[name="kind"]').value = kind
    form.querySelector('[name="date"]').value = dateKey(date)
    form.querySelector('[name="start"]').value = fmt(item?.start ?? 1140)
    form.querySelector('[name="end"]').value = fmt(item?.end ?? 1230)
    form.querySelector('[name="dueDate"]').value = item?.dueDate || ''
    form.querySelector('[name="dueTime"]').value = item?.dueTime || ''
    form.querySelector('[name="repeat"]').value = item?.repeat || 'none'
    form.querySelector('[name="lead"]').value = String(item?.lead ?? (item?.alarm ? 30 : 0))
    form.querySelector('[name="note"]').value = item?.note || item?.place || ''
    form.querySelector('[name="object"]').innerHTML = objectOptions(objectId)
    fillStageOptions(objectId, item?.stage ?? null)
    $('#item-evidence').hidden = !item?.originalText
    $('#item-original').textContent = item?.originalText || ''
    $('#item-error').hidden = true
    $('#item-title').textContent = item ? '编辑事项' : '新建事项'
    const remove = $('[data-item-delete]')
    if (remove) remove.hidden = !item
    openDrawer('item', trigger)
  }

  function saveItem(form) {
    const error = $('#item-error')
    const fail = message => { error.textContent = message; error.hidden = false }
    error.hidden = true
    const title = form.querySelector('[name="title"]').value.trim()
    const dateValue = form.querySelector('[name="date"]').value
    if (!title) { fail('请填写事项标题。'); return }
    if (!dateValue) { fail('请选择日期。'); return }
    const start = timeToMinutes(form.querySelector('[name="start"]').value)
    const end = timeToMinutes(form.querySelector('[name="end"]').value)
    if (start === null || end === null) { fail('请填写开始和结束时间。'); return }
    if (end <= start) { fail('结束时间需要晚于开始时间。'); return }
    const dueDate = form.querySelector('[name="dueDate"]').value
    const dueTime = form.querySelector('[name="dueTime"]').value
    if (dueTime && !dueDate) { fail('填写截止时刻时，也要选择截止日期。'); return }
    const objectId = form.querySelector('[name="object"]').value
    const kindValue = form.querySelector('[name="kind"]').value
    const blockKind = kindValue === 'deadline' ? 'deadline' : kindValue === 'blank' ? 'blank' : 'project'
    const lead = Number(form.querySelector('[name="lead"]').value)
    const repeat = form.querySelector('[name="repeat"]').value
    const note = form.querySelector('[name="note"]').value.trim()
    const stageValue = form.querySelector('[name="stage"]').value
    const id = form.querySelector('[name="id"]').value || `item-${Date.now()}`
    const provenance = [...state.blocks, ...state.extraItems].find(entry => entry.id === id)
    state.blocks = state.blocks.filter(entry => entry.id !== id)
    state.extraItems = state.extraItems.filter(entry => entry.id !== id && entry.series !== id)
    const obj = OBJECTS[objectId]
    const base = {
      id, title, kind: blockKind, start, end,
      originalText: provenance?.originalText || '', evidence: provenance?.evidence || '', extraction: provenance?.extraction || '',
      place: note || (obj ? `${obj.name} · 手动加入` : '手动加入'),
      alarm: lead > 0, object: objectId || null, note,
      dueDate, dueTime, repeat, lead,
      stage: stageValue === '' ? null : Number(stageValue)
    }
    const date = parseDateKey(dateValue)
    const diff = Math.round((date - WEEK_START) / 86400000)
    if (diff >= 0 && diff <= 6) state.blocks.push({ ...base, day: diff })
    else state.extraItems.push({ ...base, date: dateValue })
    if (repeat !== 'none') {
      const step = repeat === 'daily' ? 1 : 7
      for (let count = 1; count <= 3; count += 1) {
        state.extraItems.push({ ...base, id: `${id}-r${count}`, date: dateKey(addDays(date, step * count)), series: id })
      }
    }
    Object.values(OBJECTS).forEach(entry => { entry.tasks = entry.tasks.filter(task => task.itemId !== id) })
    if (obj) {
      obj.tasks.unshift({
        id: `task-${id}`, itemId: id, text: title,
        meta: `${mdLabel(date)} · ${fmt(start)}${lead ? ' · 提前提醒' : ''}${repeat !== 'none' ? ' · 重复' : ''}`,
        tag: kindValue === 'reminder' ? '提醒' : KIND_LABEL[blockKind],
        done: false, when: mdLabel(date)
      })
    }
    closeDrawer()
    renderToday()
    renderItems()
    renderCalendar()
    if (state.view === 'object') renderObject()
    toast(form.querySelector('[name="id"]').value ? '事项已更新' : '已新建事项')
  }

  function deleteItem(id) {
    const found = findItem(id)
    if (!found) return
    const snapshot = snapshotBusiness()
    state.blocks = state.blocks.filter(entry => entry.id !== id && entry.series !== id)
    state.extraItems = state.extraItems.filter(entry => entry.id !== id && entry.series !== id)
    Object.values(OBJECTS).forEach(obj => { obj.tasks = obj.tasks.filter(task => task.itemId !== id) })
    closeDrawer()
    refreshAll()
    toast('事项已删除', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('事项已恢复') } })
  }

  // ---------- calendar ----------

  function courseEntry(course, key, options = {}) {
    const startPeriod = options.start || course.start
    const endPeriod = options.end || course.end
    return {
      type: 'course', key, title: course.name, kind: 'course', color: course.color,
      start: PERIODS[startPeriod - 1]?.start ?? 480,
      end: PERIODS[endPeriod - 1]?.end ?? 525,
      startPeriod, endPeriod,
      room: options.room || course.room, place: options.room || course.room,
      status: options.status || 'normal'
    }
  }

  function entriesForDate(date) {
    const key = dateKey(date)
    const list = []
    const diff = Math.round((date - WEEK_START) / 86400000)
    if (diff >= 0 && diff <= 6) {
      state.blocks
        .filter(block => block.day === diff && block.kind !== 'course')
        .forEach(block => list.push({
          type: 'block', id: block.id, title: block.title, start: block.start, end: block.end,
          kind: block.kind, place: block.place, done: block.done
        }))
    }
    state.extraItems.filter(item => item.date === key).forEach(item => list.push({
      type: 'extra', id: item.id, title: item.title, start: item.start, end: item.end,
      kind: item.kind, place: item.place, done: Boolean(item.done)
    }))
    const weekNo = weekNumberFor(date)
    const weeksDate = startOfWeekDate(date)
    const weekday = weekdayIndex(date)
    state.courses.forEach(course => {
      if (weekNo < course.weekFrom || weekNo > course.weekTo) return
      const originalDate = addDays(weeksDate, course.day)
      const occKey = `${course.id}@${dateKey(originalDate)}`
      const edit = state.occurrenceEdits[occKey]
      if (edit?.action === 'cancelled') return
      if (edit?.action === 'moved') {
        if (edit.date === key) list.push(courseEntry(course, occKey, { start: edit.start, end: edit.end, room: edit.room, status: 'moved' }))
        return
      }
      if (course.day !== weekday) return
      list.push(courseEntry(course, occKey, { status: 'normal' }))
    })
    Object.entries(state.occurrenceEdits).forEach(([occKey, edit]) => {
      if (edit.action !== 'moved' || edit.date !== key) return
      const [courseId, original] = occKey.split('@')
      if (occKey === `${courseId}@${key}`) return
      if (list.some(entry => entry.key === occKey)) return
      const course = state.courses.find(entry => entry.id === courseId)
      if (!course || !parseDateKey(original)) return
      list.push(courseEntry(course, occKey, { start: edit.start, end: edit.end, room: edit.room, status: 'moved' }))
    })
    return list.sort((a, b) => a.start - b.start)
  }

  function calChip(entry) {
    if (entry.type === 'course') {
      return `<button class="cal-chip is-course color-${entry.color}${entry.status === 'moved' ? ' is-moved' : ''}" type="button" data-occ-open="${entry.key}"><time>${fmt(entry.start)}</time><span>${esc(entry.title)}</span></button>`
    }
    return `<button class="cal-chip kind-${entry.kind}" type="button" data-item-open="${entry.id}"><time>${fmt(entry.start)}</time><span>${esc(entry.title)}</span></button>`
  }

  function renderCalMonth(cursor) {
    const year = cursor.getFullYear()
    const month = cursor.getMonth()
    $('#cal-range-line').textContent = `${year} 年 ${month + 1} 月`
    const first = new Date(year, month, 1)
    const gridStart = startOfWeekDate(first)
    let html = '<div class="cal-month">' + DAY_LABEL.map(day => `<div class="cal-month-head">${day}</div>`).join('')
    for (let index = 0; index < 42; index += 1) {
      const date = addDays(gridStart, index)
      const out = date.getMonth() !== month
      const today = dateKey(date) === dateKey(DEMO_TODAY)
      const entries = entriesForDate(date)
      html += `<div class="cal-month-cell${out ? ' is-out' : ''}${today ? ' is-today' : ''}">
        <button class="cal-date" type="button" data-cal-day="${dateKey(date)}" aria-label="查看 ${fullDateLabel(date)}"><span>${date.getDate()}</span>${today ? '<i>今天</i>' : ''}</button>
        <div class="cal-cell-list">${entries.slice(0, 3).map(calChip).join('')}${entries.length > 3 ? `<button class="cal-more" type="button" data-cal-day="${dateKey(date)}">还有 ${entries.length - 3} 条</button>` : ''}</div>
      </div>`
    }
    html += '</div>'
    $('#cal-board').innerHTML = html
  }

  function renderCalWeek(cursor) {
    const start = startOfWeekDate(cursor)
    $('#cal-range-line').textContent = `${mdLabel(start)}–${mdLabel(addDays(start, 6))} · 第 ${weekNumberFor(start)} 周`
    let html = '<div class="cal-week">'
    for (let index = 0; index < 7; index += 1) {
      const date = addDays(start, index)
      const today = dateKey(date) === dateKey(DEMO_TODAY)
      const entries = entriesForDate(date)
      html += `<section class="cal-week-day${today ? ' is-today' : ''}">
        <button class="cal-week-head" type="button" data-cal-day="${dateKey(date)}"><b>${DAY_LABEL[index]}</b><small>${mdLabel(date)}</small></button>
        <div class="cal-week-list">${entries.length
          ? entries.map(entry => `<button class="cal-week-item${entry.type === 'course' ? ` is-course color-${entry.color}` : ` kind-${entry.kind}`}" type="button" ${entry.type === 'course' ? `data-occ-open="${entry.key}"` : `data-item-open="${entry.id}"`}><time>${fmt(entry.start)}</time><b>${esc(entry.title)}</b><small>${esc(entry.place || '')}${entry.status === 'moved' ? ' · 已调' : ''}</small></button>`).join('')
          : '<p class="cal-empty">空</p>'}</div>
      </section>`
    }
    html += '</div>'
    $('#cal-board').innerHTML = html
  }

  function renderCalDay(cursor) {
    $('#cal-range-line').textContent = `${fullDateLabel(cursor)} · 第 ${weekNumberFor(cursor)} 周`
    const entries = entriesForDate(cursor)
    const courseCount = entries.filter(entry => entry.type === 'course').length
    $('#cal-board').innerHTML = `<section class="cal-day">
      <header class="cal-day-head"><div><b>${fullDateLabel(cursor)}</b><small>${entries.length} 条 · 课程 ${courseCount} 节</small></div><button class="mini-btn" type="button" data-item-new data-item-date="${dateKey(cursor)}"><svg class="icon icon-sm"><use href="#i-plus"/></svg>在这天新建</button></header>
      <ul class="cal-day-list">${entries.length
        ? entries.map(entry => `<li class="${entry.type === 'course' ? 'is-course' : ''}">
          <div class="cal-day-time"><b>${fmt(entry.start)}</b><small>${fmt(entry.end)}</small></div>
          <div class="cal-day-main"><b>${esc(entry.title)}</b><small>${esc(entry.place || '')}${entry.status === 'moved' ? ' · 由原课次调入' : ''}</small></div>
          <span class="chip chip-xs">${entry.type === 'course' ? '课程' : KIND_LABEL[entry.kind] || '事项'}</span>
          <button class="mini-btn" type="button" ${entry.type === 'course' ? `data-occ-open="${entry.key}"` : `data-item-open="${entry.id}"`}>打开</button>
        </li>`).join('')
        : '<li class="cal-empty-row">这一天还没有安排。</li>'}</ul>
    </section>`
  }

  function renderCalendar() {
    const board = $('#cal-board')
    if (!board) return
    const cursor = parseDateKey(state.calCursor)
    $$('[data-cal-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.calMode === state.calMode)))
    if (state.calMode === 'week') renderCalWeek(cursor)
    else if (state.calMode === 'day') renderCalDay(cursor)
    else renderCalMonth(cursor)
  }

  function setCalMode(mode) {
    if (!['month', 'week', 'day'].includes(mode)) return
    state.calMode = mode
    renderCalendar()
  }

  function shiftCal(step) {
    const cursor = parseDateKey(state.calCursor)
    if (state.calMode === 'month') {
      state.calCursor = dateKey(new Date(cursor.getFullYear(), cursor.getMonth() + step, 1))
    } else if (state.calMode === 'week') {
      state.calCursor = dateKey(addDays(cursor, step * 7))
    } else {
      state.calCursor = dateKey(addDays(cursor, step))
    }
    renderCalendar()
  }

  function goCalToday() {
    state.calCursor = dateKey(DEMO_TODAY)
    renderCalendar()
  }

  function openCalDay(key) {
    state.calMode = 'day'
    state.calCursor = key
    renderCalendar()
  }

  // ---------- course files ----------

  const csvCell = value => {
    const text = String(value ?? '')
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  const COURSE_COLOR_LABEL = { course: '课程蓝', math: '数学橙', english: '英语紫', physics: '物理青', lab: '实验绿' }

  function exportCoursesCsv() {
    const rows = [['名称', '教师', '地点', '星期', '开始节次', '结束节次', '起始周', '结束周', '颜色']]
    state.courses.forEach(course => rows.push([
      course.name, course.teacher, course.room, DAY_LABEL[course.day],
      course.start, course.end, course.weekFrom, course.weekTo, COURSE_COLOR_LABEL[course.color] || '课程蓝'
    ]))
    downloadFile(`jiwei-courses-${dateKey(new Date())}.csv`, rows.map(row => row.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8')
    toast(`CSV 已导出 · ${state.courses.length} 门课程`)
  }

  function exportCoursesIcs() {
    const weekStart = addDays(WEEK_START, state.courseWeek * 7)
    const weekNo = 11 + state.courseWeek
    const stamp = date => `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
    const timeStamp = (date, minutes) => `${stamp(date)}T${pad2(Math.floor(minutes / 60))}${pad2(minutes % 60)}00`
    const events = []
    state.courses.forEach(course => {
      if (weekNo < course.weekFrom || weekNo > course.weekTo) return
      const originalDate = addDays(weekStart, course.day)
      const key = `${course.id}@${dateKey(originalDate)}`
      const edit = state.occurrenceEdits[key]
      if (edit?.action === 'cancelled') return
      const date = edit?.action === 'moved' ? parseDateKey(edit.date) : originalDate
      const startPeriod = edit?.action === 'moved' ? edit.start : course.start
      const endPeriod = edit?.action === 'moved' ? edit.end : course.end
      const room = edit?.action === 'moved' ? (edit.room || course.room) : course.room
      events.push([
        'BEGIN:VEVENT',
        `UID:${course.id}-${dateKey(date)}@jeeweave.local`,
        `DTSTART:${timeStamp(date, PERIODS[startPeriod - 1].start)}`,
        `DTEND:${timeStamp(date, PERIODS[endPeriod - 1].end)}`,
        `SUMMARY:${course.name.replace(/[,;\\]/g, ' ')}`,
        `LOCATION:${String(room || '').replace(/[,;\\]/g, ' ')}`,
        'END:VEVENT'
      ].join('\r\n'))
    })
    if (!events.length) { toast('这一周没有可导出的课次。'); return }
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JeeWeave//Concept//ZH', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n')
    downloadFile(`jiwei-week-${weekNo}.ics`, ics, 'text/calendar;charset=utf-8')
    toast(`ICS 已导出 · 第 ${weekNo} 周 ${events.length} 个课次`)
  }

  function parseCsv(text) {
    const rows = []
    let row = []
    let cell = ''
    let quote = false
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index]
      if (quote) {
        if (char === '"') {
          if (text[index + 1] === '"') { cell += '"'; index += 1 }
          else quote = false
        } else cell += char
      } else if (char === '"') quote = true
      else if (char === ',') { row.push(cell); cell = '' }
      else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
      else if (char !== '\r') cell += char
    }
    row.push(cell)
    if (row.some(value => value.trim())) rows.push(row)
    return rows
  }

  const parseDay = value => {
    const text = String(value || '').trim().toLowerCase()
    if (!text) return null
    const chinese = '一二三四五六日天'
    const cleaned = text.replace(/周|星期|礼拜/g, '')
    const index = chinese.indexOf(cleaned.slice(0, 1))
    if (index >= 0) return index
    const numeric = Number(text)
    if (numeric >= 1 && numeric <= 7) return numeric - 1
    const english = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].findIndex(day => text.startsWith(day))
    return english >= 0 ? english : null
  }

  const COURSE_CSV_FIELDS = {
    name: ['名称', '课程', '课程名称', 'name'],
    teacher: ['教师', '老师', 'teacher'],
    room: ['地点', '教室', 'room', 'location'],
    day: ['星期', 'day', 'weekday'],
    start: ['开始节次', '开始', 'start'],
    end: ['结束节次', '结束', 'end'],
    weekFrom: ['起始周', '开始周', 'weekfrom'],
    weekTo: ['结束周', 'weekto']
  }

  function readCsvCourses(text) {
    const rows = parseCsv(text).filter(row => row.some(cell => cell.trim()))
    if (!rows.length) return { parsed: [], errors: [{ line: 1, message: '文件是空的。' }] }
    const header = rows[0].map(cell => cell.trim().toLowerCase())
    const mapping = {}
    Object.entries(COURSE_CSV_FIELDS).forEach(([key, aliases]) => {
      const index = header.findIndex(cell => aliases.some(alias => cell === alias.toLowerCase()))
      if (index >= 0) mapping[key] = index
    })
    const hasHeader = Object.keys(mapping).length >= 3
    const positions = { name: 0, teacher: 1, room: 2, day: 3, start: 4, end: 5, weekFrom: 6, weekTo: 7 }
    const body = hasHeader ? rows.slice(1) : rows
    const parsed = []
    const errors = []
    body.forEach((row, index) => {
      const line = index + (hasHeader ? 2 : 1)
      const get = key => {
        const position = hasHeader ? mapping[key] : positions[key]
        return position == null ? '' : String(row[position] ?? '').trim()
      }
      const name = get('name')
      const day = parseDay(get('day'))
      const start = Number(get('start'))
      const end = Number(get('end'))
      const weekFrom = get('weekFrom') ? Number(get('weekFrom')) : 1
      const weekTo = get('weekTo') ? Number(get('weekTo')) : 16
      const issues = []
      if (!name) issues.push('缺少课程名称')
      if (day === null) issues.push('星期无法识别')
      if (!(start >= 1 && start <= 12)) issues.push('开始节次应为 1–12')
      if (!(end >= 1 && end <= 12)) issues.push('结束节次应为 1–12')
      if (start > end) issues.push('结束节次早于开始')
      if (!(weekFrom >= 1 && weekFrom <= 20 && weekTo >= 1 && weekTo <= 20 && weekFrom <= weekTo)) issues.push('周次范围不正确')
      if (issues.length) {
        errors.push({ line, message: issues.join('；') })
        return
      }
      parsed.push({
        name,
        teacher: get('teacher'),
        room: get('room'),
        day,
        start,
        end,
        weekFrom,
        weekTo,
        color: 'course'
      })
    })
    return { parsed, errors }
  }

  async function handleCsvFile(file) {
    if (!file) return
    if (file.size > 1024 * 1024) { toast('CSV 超过 1 MB，概念版不读取。'); return }
    const { parsed, errors } = readCsvCourses(await file.text())
    const duplicates = []
    const additions = parsed.filter(course => {
      const exists = state.courses.some(entry => entry.name === course.name && entry.day === course.day && entry.start === course.start && entry.end === course.end && entry.weekFrom === course.weekFrom && entry.weekTo === course.weekTo)
      if (exists) { duplicates.push(course.name); return false }
      return true
    })
    state.pendingCsv = { rows: additions, errors, duplicates, total: parsed.length + errors.length }
    renderCsvPreview()
    openDrawer('csv-preview')
  }

  function renderCsvPreview() {
    const body = $('#csv-body')
    if (!body || !state.pendingCsv) return
    const { rows, errors, duplicates, total } = state.pendingCsv
    const preview = rows.slice(0, 20)
    body.innerHTML = `<p class="form-hint">共读取 ${total} 行；可导入 ${rows.length} 门，重复 ${duplicates.length} 门，错误 ${errors.length} 行。</p>
      ${errors.length ? `<div class="csv-errors"><b>需要修正的行</b><ul>${errors.slice(0, 8).map(error => `<li>第 ${error.line} 行：${esc(error.message)}</li>`).join('')}</ul><p>概念版不导入错误行，修正后重新选择文件。</p></div>` : ''}
      ${duplicates.length ? `<div class="csv-errors is-warn"><b>已跳过重复课程</b><p>${esc(duplicates.join('、'))}</p></div>` : ''}
      ${preview.length ? `<div class="preview-scroll"><table class="preview-table"><thead><tr><th>课程</th><th>星期</th><th>节次</th><th>周次</th><th>地点</th></tr></thead><tbody>${preview.map(course => `<tr><td>${esc(course.name)}</td><td>${DAY_LABEL[course.day]}</td><td>${course.start}–${course.end}</td><td>${course.weekFrom}–${course.weekTo}</td><td>${esc(course.room || '—')}</td></tr>`).join('')}</tbody></table></div>${rows.length > preview.length ? `<p class="form-hint">只预览前 20 行。</p>` : ''}` : '<p class="notes-empty">没有可导入的课程。</p>'}
      <div class="drawer-actions">
        <button class="btn btn-primary" type="button" id="csv-confirm"${rows.length ? '' : ' disabled'}>导入 ${rows.length} 门课程</button>
        <button class="btn btn-secondary" type="button" data-close>取消</button>
      </div>`
  }

  function confirmCsvImport() {
    if (!state.pendingCsv || !state.pendingCsv.rows.length) return
    const snapshot = clone(state.courses)
    const additions = state.pendingCsv.rows.map((course, index) => ({ ...course, id: `c-csv-${Date.now()}-${index}` }))
    state.courses.push(...additions)
    state.pendingCsv = null
    closeDrawer()
    renderCourses()
    renderCalendar()
    toast(`已导入 ${additions.length} 门课程`, { label: '撤销', run: () => { state.courses = snapshot; renderCourses(); renderCalendar(); toast('已撤销导入') } })
  }

  // ---------- command palette ----------

  const COMMANDS = [
    { id: 'capture-chat', label: '收进来 · 群消息', hint: '采集', icon: 'i-chat', run: () => { setView('today'); openDrawer('capture'); setSource('chat') } },
    { id: 'capture-email', label: '收进来 · 邮件', hint: '采集', icon: 'i-mail', run: () => { setView('today'); openDrawer('capture'); setSource('email') } },
    { id: 'capture-web', label: '收进来 · 网页', hint: '采集', icon: 'i-globe', run: () => { setView('today'); openDrawer('capture'); setSource('web') } },
    { id: 'capture-photo', label: '收进来 · 拍照', hint: '采集', icon: 'i-camera', run: () => { setView('today'); openDrawer('capture'); setSource('photo') } },
    { id: 'today', label: '打开今天', hint: '视图', icon: 'i-calendar', run: () => setView('today') },
    { id: 'items', label: '打开事项', hint: '视图', icon: 'i-check', run: () => setView('items') },
    { id: 'courses', label: '打开课程表', hint: '视图', icon: 'i-grid', run: () => setView('courses') },
    { id: 'calendar', label: '打开日历', hint: '视图', icon: 'i-calendar', run: () => setView('calendar') },
    { id: 'item-new', label: '新建事项', hint: '事项', icon: 'i-plus', run: () => openItemEditor(null) },
    { id: 'quick-item', label: '快速加事项', hint: '一句命令 · N', icon: 'i-plus', run: () => openQuickAdd() },
    { id: 'course-new', label: '新建课程', hint: '课程', icon: 'i-course', run: () => { setView('courses'); openCourseEditor(null) } },
    { id: 'notes', label: '随记管理', hint: '笔记', icon: 'i-note', run: () => openNotesManager() },
    { id: 'contest', label: '结构设计竞赛', hint: '对象', icon: 'i-diamond', run: () => { openObject('contest'); setObjTab('tasks') } },
    { id: 'mechanics', label: '材料力学', hint: '对象', icon: 'i-course', run: () => openObject('mechanics') },
    { id: 'map', label: '地图', hint: '视图', icon: 'i-map', run: () => setView('map') },
    { id: 'assistant-blank', label: '今晚留两段空', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('今晚留两段空着') } },
    { id: 'assistant-move', label: '把建模挪到 20:00', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('把周四的建模挪到晚上八点') } },
    { id: 'assistant-print', label: '提醒打印报名表', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('今晚提醒我打印报名表') } },
    { id: 'account', label: '账号中心', hint: '账号', icon: 'i-cloud', run: () => openAccountCenter() },
    { id: 'plugins', label: '插件与诊断', hint: '设置', icon: 'i-plug', run: () => openDrawer('plugins') },
    { id: 'settings', label: '设置与外观', hint: '设置', icon: 'i-settings', run: () => openDrawer('settings') },
    { id: 'system', label: '提醒、运行与更新', hint: '设置 · 模拟系统流程', icon: 'i-settings', run: () => openDrawer('settings') },
    { id: 'export', label: '导出 JSON 备份', hint: '数据', icon: 'i-download', run: () => exportBackup() },
    { id: 'import', label: '恢复 JSON 备份', hint: '数据', icon: 'i-download', run: () => openBackupPicker() }
  ]

  function recordMatches(query) {
    if (!query) return []
    const results = []
    const matches = (...parts) => parts.filter(Boolean).join(' ').toLowerCase().includes(query)
    Object.entries(OBJECTS).forEach(([id, obj]) => {
      if (matches(obj.name, obj.kicker)) results.push({ id: `rec-object-${id}`, label: obj.name, hint: '对象 · 打开', icon: obj.icon, run: () => openObject(id) })
      obj.tasks.forEach((task, index) => {
        if (!matches(task.text, task.meta, obj.name)) return
        results.push({
          id: `rec-task-${id}-${index}`, label: task.text, hint: `${obj.name} · 事项`, icon: 'i-check',
          run: () => {
            openObject(id)
            setObjTab('tasks')
            setTimeout(() => {
              const item = document.querySelectorAll('#obj-tasks .task-item')[index]
              if (!item) return
              item.scrollIntoView({ block: 'center' })
              item.classList.add('is-flash')
              setTimeout(() => item.classList.remove('is-flash'), 1400)
            }, reduced ? 0 : 100)
          }
        })
      })
      ;(obj.notes || []).filter(note => !note.review && !note.deleted && !note.archived).forEach(note => {
        if (!matches(note.title, note.body, obj.name)) return
        results.push({ id: `rec-note-${note.id}`, label: note.title, hint: `${obj.name} · 笔记`, icon: 'i-note', run: () => openNoteById(note.id) })
      })
    })
    state.courses.forEach(course => {
      if (matches(course.name, course.teacher, course.room)) results.push({
        id: `rec-course-${course.id}`, label: course.name, hint: `课程 · ${DAY_LABEL[course.day]} ${periodRange(course.start, course.end)}`, icon: 'i-course',
        run: () => { setView('courses'); openCourseEditor(course.id) }
      })
    })
    state.blocks.forEach(block => {
      if (matches(block.title, block.place)) results.push({ id: `rec-block-${block.id}`, label: block.title, hint: '事项 · 打开编辑', icon: 'i-calendar', run: () => openItemEditor(block.id) })
    })
    state.extraItems.forEach(item => {
      if (matches(item.title, item.place, item.note)) results.push({ id: `rec-extra-${item.id}`, label: item.title, hint: `事项 · ${item.date}`, icon: 'i-calendar', run: () => openItemEditor(item.id) })
    })
    return results.slice(0, 14)
  }

  function paletteMatches() {
    const query = state.paletteQuery.trim().toLowerCase()
    if (!query) return COMMANDS
    const commands = COMMANDS.filter(command => `${command.label} ${command.hint}`.toLowerCase().includes(query))
    return [...commands, ...recordMatches(query)]
  }

  function renderPalette() {
    const list = $('#palette-list')
    const matches = paletteMatches()
    if (!matches.length) {
      state.paletteIndex = 0
      list.innerHTML = '<li class="palette-empty">没有匹配的命令或记录。试试「邮件」「节点板」或「材料力学」。</li>'
      $('#palette-input').removeAttribute('aria-activedescendant')
      return
    }
    state.paletteIndex = Math.min(Math.max(state.paletteIndex, 0), matches.length - 1)
    list.innerHTML = matches.map((command, index) => `<li id="cmd-${command.id}" role="option" aria-selected="${index === state.paletteIndex}">
      <button class="palette-item${index === state.paletteIndex ? ' is-active' : ''}" type="button" tabindex="-1" data-command="${command.id}">
        <svg class="icon"><use href="#${command.icon}"/></svg><b>${esc(command.label)}</b><small>${esc(command.hint)}</small>
      </button></li>`).join('')
    $('#palette-input').setAttribute('aria-activedescendant', `cmd-${matches[state.paletteIndex].id}`)
  }

  function openPalette() {
    closeAssistant(false)
    closeDrawer(true)
    state.lastFocus = document.activeElement
    state.paletteQuery = ''
    state.paletteIndex = 0
    $('#palette-input').value = ''
    const palette = $('#palette')
    palette.hidden = false
    state.overlay = palette
    document.body.classList.add('is-locked')
    renderPalette()
    setTimeout(() => $('#palette-input').focus({ preventScroll: true }), 40)
  }

  function closePalette() {
    const palette = $('#palette')
    if (!palette || palette.hidden) return
    palette.hidden = true
    if (state.overlay === palette) state.overlay = null
    document.body.classList.remove('is-locked')
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true })
    state.lastFocus = null
  }

  function runCommand(id) {
    const command = paletteMatches().find(entry => entry.id === id)
    if (!command) return
    closePalette()
    command.run()
  }

  function movePalette(step) {
    const count = paletteMatches().length
    if (!count) return
    state.paletteIndex = (state.paletteIndex + step + count) % count
    renderPalette()
    $('#palette-list .is-active')?.scrollIntoView({ block: 'nearest' })
  }

  function runActiveCommand() {
    const match = paletteMatches()[state.paletteIndex]
    if (match) runCommand(match.id)
  }

  // ---------- quick add ----------

  const QUICK_WEEK = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6 }

  function parseQuickText(raw) {
    let text = String(raw).trim()
    if (!text) return null
    let date = new Date(DEMO_TODAY)
    let dated = false
    let implied = ''
    const monthDay = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?|(\d{1,2})\/(\d{1,2})/)
    if (monthDay) {
      const month = Number(monthDay[1] ?? monthDay[3])
      const day = Number(monthDay[2] ?? monthDay[4])
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        date = new Date(DEMO_TODAY.getFullYear(), month - 1, day)
        if (date.getMonth() !== month - 1 || date.getDate() !== day) return { error: '这个日期不存在，请检查月份和日期。' }
        dated = true
        text = text.replace(monthDay[0], ' ')
      } else return { error: '月份需要在 1–12，日期需要在当月范围内。' }
    }
    if (!dated) {
      const week = text.match(/(?:周|星期)([一二三四五六日天])/)
      if (week) {
        const delta = (QUICK_WEEK[week[1]] - weekdayIndex(DEMO_TODAY) + 7) % 7
        date = addDays(DEMO_TODAY, delta)
        dated = true
        text = text.replace(week[0], ' ')
      }
    }
    if (!dated) {
      const relative = text.match(/今天|今晚|今早|明天|明晚|明早|后天|大后天/)
      if (relative) {
        const token = relative[0]
        const offset = token.includes('大后天') ? 3 : token.includes('后天') ? 2 : token.startsWith('明') ? 1 : 0
        date = addDays(DEMO_TODAY, offset)
        dated = true
        if (token.includes('晚')) implied = 'evening'
        if (token.includes('早')) implied = 'morning'
        text = text.replace(token, ' ')
      }
    }
    let minutes = null
    const time = text.match(/(上午|下午|晚上|晚|中午|早上)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*(?:[:：]\s*(\d{2})|点\s*(?:(\d{1,2})\s*分?)?)/)
    if (time) {
      const digits = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
      const parts = time[2].split('十')
      let hour = /^\d+$/.test(time[2]) ? Number(time[2]) : parts.length === 2
        ? (parts[0] ? digits[parts[0]] : 1) * 10 + (parts[1] ? digits[parts[1]] : 0)
        : digits[time[2]]
      const minute = Number(time[3] ?? time[4] ?? 0)
      const period = time[1] || (implied === 'evening' ? '晚上' : implied === 'morning' ? '早上' : '')
      if (['下午', '晚上', '晚'].includes(period) && hour < 12) hour += 12
      if (period === '中午' && hour < 11) hour += 12
      if (hour >= 0 && hour < 24 && minute < 60) {
        minutes = hour * 60 + minute
        text = text.replace(time[0], ' ')
      } else return { error: '时间需要在 00:00–23:59，请修改后再添加。' }
    }
    const title = text.replace(/[\s,，。；;、:：-]+/g, ' ').trim()
    if (!title) return null
    return { title, date, minutes }
  }

  function quickPlan(parsed) {
    const day = new Date(parsed.date.getFullYear(), parsed.date.getMonth(), parsed.date.getDate())
    const diff = Math.round((day - WEEK_START) / 86400000)
    const inWeek = diff >= 0 && diff <= 6
    const defaultStart = diff === TODAY ? Math.ceil(Math.max(NOW, H0) / 5) * 5 : H0 + 60
    const requested = parsed.minutes ?? defaultStart
    if (requested + 30 > 24 * 60) return { error: '这条事项会跨到次日，请用事项编辑器设置时间。' }
    // 用户指定时间不自动改写；冲突交由用户确认后保存。
    const start = parsed.minutes !== null ? requested : inWeek ? nextFree(diff, requested, 30) : requested
    if (start === null) return { error: '这天没有连续 30 分钟的空位，请指定其他时间。' }
    const conflict = entriesForDate(day).some(item => item.kind !== 'blank' && start < item.end && start + 30 > item.start)
    return { ...parsed, diff, inWeek, start, end: start + 30, conflict }
  }

  function updateQuickPreview() {
    const input = $('#quick-add-input')
    const preview = $('#quick-add-preview')
    if (!input || !preview) return
    const raw = input.value.trim()
    preview.classList.remove('is-error')
    if (!raw) { preview.textContent = '按 Enter 加进今天'; return }
    const parsed = parseQuickText(raw)
    if (!parsed || parsed.error) { preview.textContent = parsed?.error || '还需要一句事项内容'; preview.classList.add('is-error'); return }
    const plan = quickPlan(parsed)
    if (plan.error) { preview.textContent = plan.error; preview.classList.add('is-error'); return }
    const moved = parsed.minutes !== null && plan.start !== parsed.minutes
    preview.textContent = `将加入 ${fullDateLabel(plan.date)} ${fmt(plan.start)}–${fmt(plan.end)}${plan.conflict ? '（与已有安排冲突；提交后请确认）' : moved ? '（避开已有安排）' : ''} · ${parsed.title}`
  }

  function openQuickAdd(trigger, preset = '') {
    const box = $('#quick-add')
    if (!box) return
    closeAssistant(false)
    closePalette()
    closeDrawer(true)
    setProjects(false, false)
    closeIntake()
    state.lastFocus = trigger || document.activeElement
    box.hidden = false
    state.overlay = box
    document.body.classList.add('is-locked')
    const input = $('#quick-add-input')
    input.value = preset
    updateQuickPreview()
    setTimeout(() => input.focus({ preventScroll: true }), 40)
  }

  function closeQuickAdd(restoreFocus = true) {
    const box = $('#quick-add')
    if (!box || box.hidden) return
    box.hidden = true
    if (state.overlay === box) state.overlay = null
    document.body.classList.remove('is-locked')
    if (restoreFocus && state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true })
    state.lastFocus = null
  }

  function submitQuickAdd() {
    const input = $('#quick-add-input')
    if (!input) return
    const raw = input.value.trim()
    const parsed = raw ? parseQuickText(raw) : null
    if (!parsed || parsed.error) { updateQuickPreview(); input.focus({ preventScroll: true }); return }
    const plan = quickPlan(parsed)
    if (plan.error) { updateQuickPreview(); return }
    if (plan.conflict && !window.confirm(`这个时段与已有安排冲突。仍按 ${fmt(plan.start)} 添加？`)) return
    const snapshot = { blocks: clone(state.blocks), extra: clone(state.extraItems) }
    const base = {
      id: `quick-${Date.now()}`,
      title: parsed.title,
      kind: 'project',
      start: plan.start,
      end: plan.end,
      place: '快速加事项',
      object: null
    }
    if (plan.inWeek) state.blocks.push({ ...base, day: plan.diff })
    else state.extraItems.push({ ...base, date: dateKey(plan.date) })
    renderToday()
    renderItems()
    renderCalendar()
    input.value = ''
    updateQuickPreview()
    input.focus({ preventScroll: true })
    toast(`已加入 ${fullDateLabel(plan.date)} ${fmt(plan.start)}「${parsed.title}」`, {
      label: '撤销',
      run: () => {
        state.blocks = snapshot.blocks
        state.extraItems = snapshot.extra
        renderToday()
        renderItems()
        renderCalendar()
        toast('已撤销')
      }
    })
  }

  // ---------- events ----------

  function toggleAlarm(id) {
    const block = state.blocks.find(entry => entry.id === id)
    let on
    if (block) {
      block.alarm = !block.alarm
      on = block.alarm
    } else {
      if (state.alarms.has(id)) state.alarms.delete(id)
      else state.alarms.add(id)
      on = state.alarms.has(id)
    }
    $$(`[data-alarm="${id}"]`).forEach(button => {
      button.classList.toggle('is-on', on)
      button.setAttribute('aria-pressed', String(on))
    })
    renderToday()
    if (state.view === 'object') {
      renderPanels(OBJECTS[state.object])
    }
    toast(on ? '提醒已开启 · 由设置中的演示时钟触发' : '提醒已关闭')
    renderSystemSettings()
  }

  function toggleDone(id) {
    const block = state.blocks.find(entry => entry.id === id)
    if (block) {
      block.done = !block.done
      renderToday()
      renderItems()
      return
    }
    const extra = state.extraItems.find(entry => entry.id === id)
    if (!extra) return
    extra.done = !extra.done
    renderItems()
  }

  function handleTabKeys(event, container) {
    const tabs = $$('[role="tab"]', container)
    const index = tabs.indexOf(document.activeElement)
    if (index < 0) return
    let next = -1
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    if (next < 0) return
    event.preventDefault()
    tabs[next].focus()
    if (container.id === 'source-tabs') setSource(tabs[next].dataset.source)
    if (container.id === 'obj-tabs') setObjTab(tabs[next].dataset.tab)
  }

  function trapFocus(event) {
    const layer = state.overlay
    if (!layer) return
    const focusables = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])', layer)
      .filter(node => node.offsetParent !== null && !node.closest('[hidden], [inert]'))
    if (!focusables.length) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function bindEvents() {
    document.addEventListener('click', event => {
      const target = event.target
      if (!target.closest('#intake-flyout') && !target.closest('[data-toggle-intake]')) closeIntake()
      if (!target.closest('#projects') && !target.closest('[data-toggle-projects]')) setProjects(false, false)
      if (target.closest('[data-demo-start]')) { state.captureSource = 'chat'; openDrawer('capture', target.closest('[data-demo-start]')); return }
      const command = target.closest('[data-command]')
      if (command) { runCommand(command.dataset.command); return }
      if (target.closest('[data-idea-close]')) { closeIdeaDetail(); return }
      if (target.id === 'idea-modal') { closeIdeaDetail(); return }
      if (target.id === 'palette') { closePalette(); return }
      if (target.id === 'quick-add') { closeQuickAdd(); return }
      if (target.closest('[data-quick-add-close]')) { closeQuickAdd(); return }

      const accountOpen = target.closest('[data-open-account]')
      if (accountOpen) { openAccountCenter(accountOpen); return }
      if (target.closest('[data-account-close]') || target.id === 'account-center') { closeAccountCenter(); return }
      const acctMode = target.closest('[data-acct-mode]')
      if (acctMode) { state.acctMode = acctMode.dataset.acctMode; renderAccount(); return }
      if (target.closest('[data-account-guest]')) { closeAccountCenter(); return }
      const acctTab = target.closest('[data-acct-tab]')
      if (acctTab) { state.acctTab = acctTab.dataset.acctTab; state.acctConfirmDelete = false; renderAccount(); return }
      if (target.closest('[data-acct-logout]')) { logoutAccount(); return }
      const acctSwitch = target.closest('[data-acct-switch]')
      if (acctSwitch) {
        const key = acctSwitch.dataset.acctSwitch
        state.acctSwitches[key] = !state.acctSwitches[key]
        acctSwitch.setAttribute('aria-checked', String(state.acctSwitches[key]))
        toast(`${key === 'twoFactor' ? '两步验证' : key === 'cloudAi' ? '云端 AI 额度' : '班级共享'}${state.acctSwitches[key] ? '已开启' : '已关闭'}（演示）`)
        return
      }
      if (target.closest('[data-acct-conflict]')) { $('#acct-conflict-card').hidden = false; return }
      const conflictPick = target.closest('[data-acct-conflict-pick]')
      if (conflictPick) {
        $('#acct-conflict-card').hidden = true
        toast(`已合并冲突：保留 ${conflictPick.dataset.acctConflictPick === 'local' ? '本机 19:00' : '网页 20:00'}（演示）`)
        return
      }
      if (target.closest('[data-acct-signout-all]')) { toast('已退出其他 2 台演示设备'); return }
      if (target.closest('[data-acct-delete]')) { state.acctConfirmDelete = true; renderAccount(); return }
      if (target.closest('[data-acct-delete-cancel]')) { state.acctConfirmDelete = false; renderAccount(); return }
      if (target.closest('[data-acct-delete-confirm]')) { deleteAccount(); return }
      if (target.closest('#acct-sync-now')) { syncNow(); return }
      if (target.closest('#acct-export')) { exportBackup(); return }
      if (target.closest('#acct-import')) { openBackupPicker(); return }
      if (target.closest('#acct-notes-md')) { exportNotesMarkdown(allNotes().filter(entry => !entry.note.deleted)); return }
      if (target.closest('#acct-clear-cloud')) { clearCloudCopy(); return }

      const itemNew = target.closest('[data-item-new]')
      if (itemNew) { openItemEditor(null, itemNew, itemNew.dataset.itemDate); return }
      const itemOpen = target.closest('[data-item-open]')
      if (itemOpen) { openItemEditor(itemOpen.dataset.itemOpen, itemOpen); return }
      const itemDone = target.closest('[data-item-done]')
      if (itemDone) { toggleDone(itemDone.dataset.itemDone); return }
      const itemsFilter = target.closest('[data-items-filter]')
      if (itemsFilter) { state.itemsFilter = itemsFilter.dataset.itemsFilter; renderItems(); return }
      if (target.closest('[data-item-delete]')) { deleteItem($('#item-form [name="id"]').value); return }

      const courseNew = target.closest('[data-course-new]')
      if (courseNew) { openCourseEditor(null, courseNew); return }
      const courseOpen = target.closest('[data-course-open]')
      if (courseOpen) { openCourseEditor(courseOpen.dataset.courseOpen, courseOpen); return }
      if (target.closest('[data-course-delete]')) { deleteCourse($('#course-form [name="id"]').value); return }
      const courseWeek = target.closest('[data-course-week]')
      if (courseWeek) {
        if (courseWeek.dataset.courseWeek === '0') state.courseWeek = 0
        else state.courseWeek += Number(courseWeek.dataset.courseWeek)
        renderCourses()
        return
      }
      if (target.closest('[data-course-io]')) { openDrawer('course-io', target); return }
      const occOpen = target.closest('[data-occ-open]')
      if (occOpen) { openOccurrence(occOpen.dataset.occOpen, occOpen); return }
      if (target.closest('[data-occ-cancel]')) { cancelOccurrence($('#occ-body [data-occ-form]').dataset.occForm); return }
      if (target.closest('[data-occ-restore]')) { restoreOccurrence($('#occ-body [data-occ-form]').dataset.occForm); return }

      const calMode = target.closest('[data-cal-mode]')
      if (calMode) { setCalMode(calMode.dataset.calMode); return }
      const calNav = target.closest('[data-cal-nav]')
      if (calNav) {
        if (calNav.dataset.calNav === '0') goCalToday()
        else shiftCal(Number(calNav.dataset.calNav))
        return
      }
      const calDay = target.closest('[data-cal-day]')
      if (calDay) { openCalDay(calDay.dataset.calDay); return }

      const noteManager = target.closest('[data-note-manager]')
      if (noteManager) { openNotesManager(noteManager); return }
      const noteShow = target.closest('[data-note-show]')
      if (noteShow) { state.noteShow = noteShow.dataset.noteShow; renderNotesManager(); return }
      const noteOpen = target.closest('[data-note-open]')
      if (noteOpen) { openNoteById(noteOpen.dataset.noteOpen); return }
      const noteObject = target.closest('[data-note-object]')
      if (noteObject) { closeDrawer(true); openObject(noteObject.dataset.noteObject); return }
      const noteArchive = target.closest('[data-note-archive]')
      if (noteArchive) { setNoteState(noteArchive.dataset.noteArchive, { archived: true }, '笔记已归档'); return }
      const noteUnarchive = target.closest('[data-note-unarchive]')
      if (noteUnarchive) { setNoteState(noteUnarchive.dataset.noteUnarchive, { archived: false }, '笔记已取消归档'); return }
      const noteRecycle = target.closest('[data-note-recycle]')
      if (noteRecycle) { setNoteState(noteRecycle.dataset.noteRecycle, { archived: false, deleted: true }, '已移到回收站'); return }
      const noteRestore = target.closest('[data-note-restore]')
      if (noteRestore) { setNoteState(noteRestore.dataset.noteRestore, { deleted: false, archived: false }, '笔记已恢复'); return }
      const notePurge = target.closest('[data-note-purge]')
      if (notePurge) { purgeNote(notePurge.dataset.notePurge); return }
      const noteMd = target.closest('[data-note-md]')
      if (noteMd) {
        const found = findNote(noteMd.dataset.noteMd)
        if (found) exportNotesMarkdown([{ note: found.note, objectId: found.objectId, objectName: found.objectName }])
        return
      }
      if (target.closest('[data-note-md-all]')) { exportNotesMarkdown(); return }

      if (target.closest('#export-csv')) { exportCoursesCsv(); return }
      if (target.closest('#export-ics')) { exportCoursesIcs(); return }
      if (target.closest('#import-csv')) { $('#csv-file').value = ''; $('#csv-file').click(); return }
      if (target.closest('#csv-confirm')) { confirmCsvImport(); return }
      if (target.closest('#backup-confirm')) { confirmBackup(); return }
      if (target.closest('#dev-export')) { exportBackup(); return }
      if (target.closest('#dev-import')) { openBackupPicker(); return }
      if (target.closest('#dev-reset')) { resetDemo(); return }

      const open = target.closest('[data-open]')
      if (open) { openDrawer(open.dataset.open, open); return }

      const close = target.closest('[data-close]')
      if (close && close.closest('.drawer')) { closeDrawer(); return }

      const stageJump = target.closest('[data-stage-jump]')
      if (stageJump) {
        const id = stageJump.dataset.object
        const index = Number(stageJump.dataset.stageJump)
        openObject(id)
        state.stages[id] = index
        renderStages(OBJECTS[id])
        toast(`阶段：${OBJECTS[id].stages[index]}`)
        return
      }

      const tree = target.closest('[data-tree]')
      if (tree) {
        const expanded = tree.getAttribute('aria-expanded') !== 'false'
        tree.setAttribute('aria-expanded', String(!expanded))
        const kids = $(`[data-tree-kids="${tree.dataset.tree}"]`)
        if (kids) kids.hidden = expanded
        const icon = tree.querySelector('.tree-chevron use')
        if (icon) icon.setAttribute('href', expanded ? '#i-chevron-right' : '#i-chevron-down')
        return
      }

      const themeChoice = target.closest('[data-theme-choice]')
      if (themeChoice) {
        applyTheme(themeChoice.dataset.themeChoice)
        toast(themeChoice.dataset.themeChoice === 'paper' ? '外观：纸面（演示，仅本页）' : '外观：经典（演示，仅本页）')
        return
      }

      if (target.closest('[data-toggle-intake]')) { toggleIntake(); return }

      const interfaceJump = target.closest('[data-interface-jump]')
      if (interfaceJump) {
        const key = interfaceJump.dataset.interfaceJump
        closeIntake()
        if (key === 'school') {
          renderSchoolDemo()
          openDrawer('school', interfaceJump)
        } else if (key === 'mail') {
          openDrawer('capture', interfaceJump)
          setSource('email')
        } else if (key === 'web') {
          openDrawer('capture', interfaceJump)
          setSource('web')
        }
        return
      }

      const view = target.closest('[data-view]')
      if (view) { if (view.closest('#drawer-more')) closeDrawer(true); setView(view.dataset.view); return }

      const object = target.closest('[data-object]')
      if (object) { if (object.closest('#drawer-more')) closeDrawer(true); setProjects(false, false); openObject(object.dataset.object); return }

      const prompt = target.closest('[data-assistant-prompt]')
      if (prompt) { openAssistant(); ask(prompt.dataset.assistantPrompt); return }

      const assistMode = target.closest('[data-assist-mode]')
      if (assistMode) {
        setAssistantMode(assistMode.dataset.assistMode)
        if (assistMode.dataset.assistMode === 'float') {
          $('#assistant').classList.add('is-open')
          document.body.classList.add('assist-float-open')
          $('#ask-input').focus({ preventScroll: true })
        }
        return
      }
      if (target.closest('[data-open-palette]')) { openPalette(); return }
      if (target.closest('[data-proj-veil]')) { setProjects(false); return }
      if (target.closest('[data-toggle-projects]')) { toggleProjects(); return }
      if (target.closest('[data-assistant-open]')) { if (state.overlay === $('#drawer-more')) closeDrawer(true); openAssistant(); return }
      if (target.closest('[data-assistant-float]')) { openAssistant('float'); return }
      if (target.closest('[data-close-assistant]')) { closeAssistant(true, true); return }
      if (target.closest('#obj-archive')) { toggleArchive(); return }

      const taskNew = target.closest('[data-task-new]')
      if (taskNew) {
        const form = $('[data-task-form]', taskNew.closest('.obj-panel'))
        if (form) {
          form.hidden = !form.hidden
          if (!form.hidden) $('[name="title"]', form)?.focus()
        }
        return
      }

      const noteNew = target.closest('[data-note-new]')
      if (noteNew) {
        const form = $('[data-note-form]', noteNew.closest('.obj-panel'))
        if (form) {
          form.hidden = !form.hidden
          if (!form.hidden) $('[name="title"]', form)?.focus()
        }
        return
      }

      const noteEdit = target.closest('[data-note-edit]')
      if (noteEdit) {
        const card = noteEdit.closest('.note-card')
        const form = card ? $('[data-note-edit-form]', card) : null
        if (form) {
          card.classList.add('is-editing')
          form.hidden = false
          $('[name="title"]', form)?.focus()
        }
        return
      }

      if (target.closest('[data-note-cancel]')) {
        const card = target.closest('.note-card')
        const form = card ? $('[data-note-edit-form]', card) : null
        if (form) {
          form.hidden = true
          card.classList.remove('is-editing')
        }
        return
      }

      if (target.closest('[data-composer-cancel]')) {
        const form = target.closest('form')
        if (form) {
          form.hidden = true
          form.reset()
        }
        return
      }

      const fileNew = target.closest('[data-file-new]')
      if (fileNew) {
        const form = $('[data-file-form]', fileNew.closest('.obj-panel'))
        if (form) {
          form.hidden = !form.hidden
          if (!form.hidden) $('[name="name"]', form)?.focus()
        }
        return
      }

      if (target.closest('[data-file-cancel]')) {
        const form = target.closest('form')
        if (form) {
          form.hidden = true
          form.reset()
        }
        return
      }

      const fileOpen = target.closest('[data-file-open]')
      if (fileOpen) {
        const item = fileOpen.closest('li')
        const detail = item?.querySelector('[data-file-detail]')
        if (detail) {
          detail.hidden = !detail.hidden
          fileOpen.setAttribute('aria-expanded', String(!detail.hidden))
        }
        return
      }

      if (target.closest('#original-toggle')) {
        const button = $('#original-toggle')
        const original = $('#original')
        const open = button.getAttribute('aria-expanded') === 'true'
        button.setAttribute('aria-expanded', String(!open))
        original.hidden = open
        return
      }

      if (target.closest('#plugin-install')) { $('#plugin-install-card').hidden = false; return }
      if (target.closest('#plugin-install-cancel')) { $('#plugin-install-card').hidden = true; return }
      if (target.closest('#plugin-install-ok')) { installDemoPlugin(); return }

      const toastButton = target.closest('[data-toast]')
      if (toastButton) { toast(toastButton.dataset.toast); return }

      const density = target.closest('[data-density]')
      if (density) {
        state.density = density.dataset.density
        $$('[data-density]').forEach(button => button.setAttribute('aria-pressed', String(button === density)))
        renderToday()
        return
      }

      const plan = target.closest('[data-plan]')
      if (plan) {
        const choices = $(`[data-plan-for="${plan.dataset.plan}"]`)
        if (choices) {
          choices.hidden = !choices.hidden
          plan.setAttribute('aria-expanded', String(!choices.hidden))
        }
        return
      }

      const planTo = target.closest('[data-plan-to]')
      if (planTo) {
        const [id, index] = planTo.dataset.planTo.split(':')
        planInbox(id, Number(index))
        return
      }

      const tlToggle = target.closest('[data-tl-toggle]')
      if (tlToggle) { toggleDone(tlToggle.dataset.tlToggle); return }

      const alarm = target.closest('[data-alarm]')
      if (alarm) { toggleAlarm(alarm.dataset.alarm); return }

      const status = target.closest('[data-status]')
      if (status && status.closest('#map-filters')) { setMapFilter(status.dataset.status); return }

      const idea = target.closest('#map-grid .idea')
      if (idea) { tryIdea(idea); return }

      const source = target.closest('[data-source]')
      if (source) { setSource(source.dataset.source); return }

      const type = target.closest('[data-type]')
      if (type) {
        state.typeFilter = type.dataset.type
        $$('#capture-types .chip').forEach(chip => {
          const on = chip === type
          chip.classList.toggle('is-on', on)
          chip.setAttribute('aria-pressed', String(on))
        })
        if (!$('#extract').hidden) renderExtract()
        return
      }

      const stage = target.closest('[data-stage]')
      if (stage) {
        state.stages[state.object] = Number(stage.dataset.stage)
        renderStages(OBJECTS[state.object])
        toast(`阶段：${OBJECTS[state.object].stages[Number(stage.dataset.stage)]}`)
        return
      }

      const tab = target.closest('[data-tab]')
      if (tab) { setObjTab(tab.dataset.tab); return }

      const shareToggle = target.closest('[data-share-toggle]')
      if (shareToggle) {
        const id = state.object
        const next = !state.share.has(id)
        if (next) state.share.add(id)
        else state.share.delete(id)
        renderPanels(OBJECTS[id])
        setObjTab('members')
        toast(next ? '已开启班级共享：只共享课表与事项（演示）' : '已关闭班级共享')
        return
      }

      const history = target.closest('[data-note-history]')
      if (history) {
        const list = history.closest('.attach-row')?.querySelector('.history-list') || history.parentElement.querySelector('.history-list')
        if (list) {
          list.hidden = !list.hidden
          history.setAttribute('aria-expanded', String(!list.hidden))
        }
        return
      }

      const merge = target.closest('[data-merge-review]')
      if (merge) {
        merge.textContent = '已生成《节点板备赛回顾》'
        merge.disabled = true
        toast('已合成回顾 · 12 条引用（概念）')
        return
      }

      if (target.closest('#obj-share')) {
        setObjTab('members')
        toast('共享范围只到事项与课表，不带笔记正文。')
        return
      }

      if (target.closest('[data-review-use]')) {
        addBot('<p>好，今晚 19:00 的结构建模保持在原位。</p>')
        toast('已保留 19:00 的建模')
        return
      }

      if (target.closest('[data-review-shift]')) {
        const block = state.blocks.find(entry => entry.id === 'thu-build2')
        if (block && block.start !== 1200) {
          const snapshot = clone(state.blocks)
          block.start = 1200
          block.end = 1290
          block.place = '今晚的主要任务 · 已后移'
          renderToday()
          toast('已换到 20:00', { label: '撤销', run: () => { state.blocks = clone(snapshot); renderToday() } })
        } else {
          toast('今晚的建模已经在 20:00。')
        }
        return
      }

      const apply = target.closest('[data-apply]')
      if (apply) {
        const proposal = apply.closest('.proposal')
        if (proposal) applyProposal(apply.dataset.apply, proposal)
        return
      }

      const undo = target.closest('[data-undo]')
      if (undo) {
        const proposal = undo.closest('.proposal')
        if (proposal) undoProposal(proposal)
        return
      }

      const dismiss = target.closest('[data-dismiss]')
      if (dismiss) {
        const proposal = dismiss.closest('.proposal')
        if (proposal) {
          proposal.closest('.msg').remove()
          addBot('<p>好，先不改。你可以换个说法，或者直接点上面的句子。</p>')
        }
        return
      }

      const plugin = target.closest('[data-plugin-toggle]')
      if (plugin) {
        const key = plugin.dataset.pluginToggle
        state.plugins[key] = !state.plugins[key]
        updatePlugins()
        toast(`${state.plugins[key] ? '已开启' : '已关闭'}「${plugin.closest('.plugin').querySelector('b').textContent}」（演示）`)
        return
      }

      const sw = target.closest('[data-switch]')
      if (sw) {
        const key = sw.dataset.switch
        state.switches[key] = !state.switches[key]
        sw.setAttribute('aria-checked', String(state.switches[key]))
        toast(`${sw.closest('.setting').querySelector('b').textContent}${state.switches[key] ? '已开启' : '已关闭'}`)
        return
      }

      const conflict = target.closest('[data-conflict]')
      if (conflict) {
        $('#conflict-card').hidden = true
        toast(`已合并冲突：保留 ${conflict.dataset.conflict === 'local' ? '本机 09:00' : 'Web 10:00'}（演示）`)
        return
      }

      if (target.closest('#conflict-demo')) { $('#conflict-card').hidden = false; return }
      if (target.closest('#export-all')) { toast('导出包已生成：jeeweave-export.zip（概念）'); return }
      if (target.closest('#clear-cloud')) {
        state.synced = false
        updateAccountUI()
        $('#sync-status').textContent = '云端副本已清除 · 本机资料不受影响'
        toast('已清除云端副本（概念）')
        return
      }
      if (target.closest('#sync-now')) { syncNow(); return }
      if (target.closest('#diag-toggle')) {
        const button = $('#diag-toggle')
        const open = button.getAttribute('aria-expanded') === 'true'
        button.setAttribute('aria-expanded', String(!open))
        $('#diag-body').hidden = open
        return
      }
      if (target.closest('#capture-run')) { runExtract(); return }
      if (target.closest('#capture-accept')) { acceptExtract(); return }
      if (target.closest('#dismiss-coach') || target.closest('#coach [data-dismiss-coach]')) {
        $('#coach').hidden = true
        return
      }
      if (target.closest('[data-dismiss-coach]')) { $('#coach').hidden = true; return }

    })

    document.addEventListener('change', event => {
      const target = event.target
      if (target.matches('[data-extract-index]')) {
        const index = Number(target.dataset.extractIndex)
        if (target.checked) state.extractChecked.add(index)
        else state.extractChecked.delete(index)
        target.closest('.extract-item')?.classList.toggle('is-off', !target.checked)
        return
      }
      if (target.id === 'follow-page') {
        state.followPage = target.checked
        return
      }
      if (target.matches('[data-extract-text]')) {
        state.extractEdits.set(Number(target.dataset.extractText), target.value)
        return
      }
      if (target.matches('[data-task-index]')) {
        const obj = OBJECTS[state.object]
        const index = Number(target.dataset.taskIndex)
        if (obj.tasks[index]) {
          obj.tasks[index].done = target.checked
          target.closest('.task-item')?.classList.toggle('is-done', target.checked)
          const done = obj.tasks.filter(task => task.done).length
          const progress = $('#obj-progress')
          if (progress) progress.textContent = `${done}/${obj.tasks.length} 完成`
        }
        return
      }
      if (target.id === 'csv-file') {
        const file = target.files && target.files[0]
        target.value = ''
        if (file) handleCsvFile(file)
        return
      }
      if (target.id === 'backup-file') {
        const file = target.files && target.files[0]
        target.value = ''
        if (file) handleBackupFile(file)
        return
      }
      if (target.matches('#item-form [name="object"]')) {
        fillStageOptions(target.value, null)
      }
    })

    document.addEventListener('submit', event => {
      const form = event.target
      if (form.id === 'quick-add-form') {
        event.preventDefault()
        submitQuickAdd()
        return
      }
      if (form.id === 'ask-form') {
        event.preventDefault()
        ask($('#ask-input').value)
        return
      }
      if (form.matches('[data-task-form]')) {
        event.preventDefault()
        const title = form.querySelector('[name="title"]').value.trim()
        if (!title) return
        const when = form.querySelector('[name="when"]').value
        const today = form.querySelector('[name="today"]').checked
        const obj = OBJECTS[state.object]
        obj.tasks.push({ text: title, meta: today ? '刚加入 · 已排进今天' : '刚加入 · 还没排期', when, done: false })
        let start = null
        if (today) {
          start = nextFree(TODAY, 960, 30)
          state.blocks.push({
            id: `task-${Date.now()}`,
            day: TODAY,
            start,
            end: start + 30,
            title,
            place: `${obj.name} · 手动加入`,
            kind: 'project'
          })
          renderToday()
        }
        renderPanels(obj)
        setObjTab('tasks')
        toast(today ? `已加入事项并排进今天 ${fmt(start)}` : `已加入「${when}」的事项`)
        return
      }
      if (form.matches('[data-note-form]')) {
        event.preventDefault()
        const title = form.querySelector('[name="title"]').value.trim()
        const body = form.querySelector('[name="body"]').value.trim()
        if (!title || !body) return
        const purpose = form.querySelector('[name="purpose"]').value
        const link = form.querySelector('[name="link"]')
        const obj = OBJECTS[state.object]
        obj.notes.unshift({
          id: `note-${Date.now()}`, objectId: state.object, archived: false, deleted: false,
          kicker: '新笔记', src: 'src-amber', meta: '刚刚 · 本机 · 1 版',
          title, body, purposes: [purpose], links: link && link.checked ? ['材料力学'] : [],
          attachments: [], history: [['v1', '刚刚 · 初稿']]
        })
        renderPanels(obj)
        setObjTab('notes')
        toast('已保存笔记 · 只在本页')
        return
      }
      if (form.matches('[data-note-edit-form]')) {
        event.preventDefault()
        const index = Number(form.dataset.noteEditForm)
        const obj = OBJECTS[state.object]
        const note = obj.notes[index]
        if (!note) return
        const title = form.querySelector('[name="title"]').value.trim()
        const body = form.querySelector('[name="body"]').value.trim()
        if (!title || !body) return
        note.title = title
        note.body = body
        note.meta = '刚刚 · 已编辑'
        note.history = note.history || []
        note.history.unshift([`v${note.history.length + 1}`, '刚刚 · 本机修改'])
        renderPanels(obj)
        setObjTab('notes')
        toast(`已保存为新版本 v${note.history.length}`)
        return
      }
      if (form.matches('[data-file-form]')) {
        event.preventDefault()
        const name = form.querySelector('[name="name"]').value.trim()
        if (!name) return
        const obj = OBJECTS[state.object]
        obj.files.unshift({ name, meta: '刚加入 · 本机', size: '未记录', image: /\.(png|jpe?g|webp)$/i.test(name) })
        renderPanels(obj)
        setObjTab('files')
        toast('已加入文件条目 · 未读取真实文件')
        return
      }
      if (form.matches('[data-cost-form]')) {
        event.preventDefault()
        const name = form.querySelector('[name="name"]').value.trim()
        const amount = Number(form.querySelector('[name="amount"]').value)
        if (!name || !amount) return
        const obj = OBJECTS[state.object]
        obj.costs.push({ name, meta: '刚记 · 本机', kind: '其他', amount: Math.round(amount) })
        renderPanels(obj)
        setObjTab('costs')
        toast(`已记一笔：${name} ¥${Math.round(amount)}`)
        return
      }
      if (form.id === 'course-form') {
        event.preventDefault()
        saveCourse(form)
        return
      }
      if (form.id === 'item-form') {
        event.preventDefault()
        saveItem(form)
        return
      }
      if (form.matches('[data-occ-form]')) {
        event.preventDefault()
        saveOccurrence(form)
        return
      }
      if (form.matches('[data-acct-login-form]')) {
        event.preventDefault()
        loginAccount(form)
        return
      }
      if (form.matches('[data-acct-register-form]')) {
        event.preventDefault()
        registerAccount(form)
        return
      }
      if (form.matches('[data-profile-form]')) {
        event.preventDefault()
        saveProfile(form)
        return
      }
      if (form.matches('[data-password-form]')) {
        event.preventDefault()
        changePassword(form)
      }
    })

    document.addEventListener('input', event => {
      if (event.target.id === 'capture-text') { $('#extract').hidden = true; $('#capture-local-status').textContent = '内容已改变，请重新本地整理。'; return }
      const target = event.target
      if (target.id === 'quick-add-input') { updateQuickPreview(); return }
      if (target.id === 'palette-input') {
        state.paletteQuery = target.value
        state.paletteIndex = 0
        renderPalette()
        return
      }
      if (target.id === 'notes-search') {
        state.noteQuery = target.value
        renderNotesManager()
        const field = $('#notes-search')
        if (field) {
          field.focus({ preventScroll: true })
          field.setSelectionRange(field.value.length, field.value.length)
        }
        return
      }
      if (target.matches('[data-extract-text]')) {
        state.extractEdits.set(Number(target.dataset.extractText), target.value)
      }
    })

    document.addEventListener('keydown', event => {
      const paletteOpen = state.overlay === $('#palette')
      const modalOpen = state.overlay === $('#idea-modal')
      const quickOpen = state.overlay === $('#quick-add')
      if (quickOpen) {
        if (event.key === 'Escape') { event.preventDefault(); closeQuickAdd(); return }
        if (event.key === 'Tab') trapFocus(event)
        return
      }
      if (paletteOpen) {
        if (event.key === 'ArrowDown') { event.preventDefault(); movePalette(1); return }
        if (event.key === 'ArrowUp') { event.preventDefault(); movePalette(-1); return }
        if (event.key === 'Enter') { event.preventDefault(); runActiveCommand(); return }
        if (event.key === 'Escape') { event.preventDefault(); closePalette(); return }
        if (event.key === 'Tab') trapFocus(event)
        return
      }
      if (modalOpen) {
        if (event.key === 'Escape') { event.preventDefault(); closeIdeaDetail(); return }
        if (event.key === 'Tab') trapFocus(event)
        return
      }
      if (state.overlay === $('#account-center')) {
        if (event.key === 'Escape') { event.preventDefault(); closeAccountCenter(); return }
        if (event.key === 'Tab') { trapFocus(event); return }
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openDrawer('capture')
        return
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const tag = event.target.tagName
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable
        if (!typing && !state.overlay) {
          event.preventDefault()
          openPalette()
          return
        }
      }
      if (event.key.toLowerCase() === 'n' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const tag = event.target.tagName
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable
        if (!typing && !state.overlay) {
          event.preventDefault()
          openQuickAdd()
          return
        }
      }
      if (event.key === 'Escape') {
        if (!$('#intake-flyout')?.hidden) { closeIntake(true); return }
        if (document.body.classList.contains('proj-open')) { setProjects(false); return }
        if ($('.drawer.is-open')) { closeDrawer(); return }
        if ($('#assistant').classList.contains('is-open')) { closeAssistant(); return }
      }
      if (event.key === 'Tab') trapFocus(event)
      const origin = event.target instanceof Element ? event.target : null
      if (origin?.closest('#source-tabs')) handleTabKeys(event, $('#source-tabs'))
      if (origin?.closest('#obj-tabs')) handleTabKeys(event, $('#obj-tabs'))
      if ((event.key === 'Enter' || event.key === ' ') && origin?.matches('.idea[role="button"]')) {
        event.preventDefault()
        origin.click()
      }
    })

    $('#scrim').addEventListener('click', () => {
      if (state.overlay?.classList?.contains('drawer')) closeDrawer()
      else closeAssistant()
    })

    matchMedia('(max-width: 1359px)').addEventListener('change', event => {
      const assist = $('#assistant')
      assist.classList.remove('is-open')
      document.body.classList.remove('assist-float-open')
      document.body.classList.add('assist-dock-closed')
      if (state.overlay === assist) lockOverlay(false)
      if (event.matches) {
        assist.style.removeProperty('left')
        assist.style.removeProperty('top')
        assist.style.removeProperty('right')
        assist.style.removeProperty('bottom')
      }
    })

    bindAssistantDrag()

    window.addEventListener('resize', () => {
      if (state.floatPos && state.assistMode === 'float' && !isAssistantOverlay()) placeAssistantFloat()
      closeIntake()
      if (matchMedia('(max-width: 1023px)').matches) setProjects(false, false)
    })
  }

  // System actions in this static demo never invoke operating-system services.
  const systemDemo = {
    notifications: true, sound: true, startup: false, closeToTray: true,
    clock: NOW, fired: new Set(), runState: 'running', reminder: null,
    directory: 'Documents/JeeWeave', channel: 'stable', version: '0.5.0-beta.2',
    update: 'idle', updateError: false, school: 'guest', schoolError: '',
    timers: new Set(), revision: 0, audio: null, disposed: false
  }
  function systemLater(fn, delay) {
    const revision = systemDemo.revision
    const timer = setTimeout(() => {
      systemDemo.timers.delete(timer)
      if (!systemDemo.disposed && revision === systemDemo.revision) fn()
    }, delay)
    systemDemo.timers.add(timer)
    return timer
  }
  function cancelSystemWork() {
    systemDemo.revision += 1
    systemDemo.timers.forEach(clearTimeout)
    systemDemo.timers.clear()
    if (systemDemo.audio) { systemDemo.audio.close().catch(() => {}); systemDemo.audio = null }
    if (['checking', 'installing'].includes(systemDemo.update)) systemDemo.update = 'idle'
    if (systemDemo.school === 'reading') systemDemo.school = 'guest'
    systemDemo.reminder = null
    if ($('#system-reminder')) $('#system-reminder').hidden = true
  }
  const systemToggle = (key, label) => `<button class="switch" type="button" role="switch" aria-checked="${systemDemo[key]}" data-system-toggle="${key}" aria-label="${label}"><span></span></button>`
  function renderSystemSettings() {
    const root = $('#system-settings')
    if (!root) return
    const active = [...state.blocks, ...state.extraItems].filter(item => item.alarm && !item.done).length
    const phase = { idle: '尚未检查', checking: '正在检查演示清单…', ready: '发现 0.5.0-beta.3 · 示例更新包 12 MB', installing: '下载 → 校验 → 安装（模拟）…', installed: '更新成功，可回滚', failed: '模拟签名校验失败；当前版本未改动' }[systemDemo.update]
    const busy = ['checking', 'installing'].includes(systemDemo.update)
    root.innerHTML = `<p class="system-disclosure">以下系统流程均为模拟：不会发送系统通知、建立托盘或改变开机启动项，也不下载和安装软件。试响会播放一声短音。</p>
      <section class="system-section"><h3>提醒</h3>
        <div class="system-row"><span>本页提醒 <small>${active} 条未完成事项带提醒</small></span>${systemToggle('notifications', '本页提醒')}</div>
        <div class="system-row"><span>提示音</span>${systemToggle('sound', '提示音')}</div>
        <p class="set-note" id="system-clock">演示时钟：11 月 12 日 ${fmt(systemDemo.clock)}。推进时间可触发今天的事项提醒；关闭网页后停止。</p>
        <div class="system-actions"><button class="mini-primary" type="button" data-system-action="test-reminder">试响一次</button><button class="mini-btn" type="button" data-system-action="advance-clock">推进 30 分钟</button><button class="mini-btn" type="button" data-system-action="reset-clock">重置时钟</button></div>
      </section>
      <section class="system-section"><h3>运行与托盘 <small>模拟</small></h3>
        <div class="system-row"><span>开机启动</span>${systemToggle('startup', '开机启动')}</div>
        <div class="system-row"><span>关闭时收进托盘</span>${systemToggle('closeToTray', '关闭时收进托盘')}</div>
        <p class="set-note" id="system-run-status">运行状态：${{running:'工作台打开', minimized:'已收进模拟托盘', exited:'已退出模拟运行'}[systemDemo.runState]}</p>
        <div class="system-actions"><button class="mini-btn" type="button" data-system-action="close-window">模拟关闭窗口</button><button class="mini-btn" type="button" data-system-action="show-tray">打开托盘菜单</button><button class="mini-btn" type="button" data-system-action="restart">模拟重启</button></div>
      </section>
      <section class="system-section"><h3>文件与附件</h3><p class="set-note">模拟附件目录：<span id="system-directory">${esc(systemDemo.directory)}</span>。不访问或写入该路径。</p>
        <label class="field"><span>目录预设（模拟）</span><select class="input" id="system-directory-choice"><option value="Documents/JeeWeave"${systemDemo.directory==='Documents/JeeWeave'?' selected':''}>文档 / JeeWeave</option><option value="Workspace/Attachments"${systemDemo.directory==='Workspace/Attachments'?' selected':''}>工作区 / Attachments</option></select></label>
        <div class="system-actions"><button class="mini-btn" type="button" data-system-action="directory">应用目录预设</button><button class="mini-primary" type="button" data-open="attachments">管理附件</button></div>
      </section>
      <section class="system-section"><h3>版本与更新 <small>模拟</small></h3>
        <p class="set-note">当前版本：<b id="system-version">${systemDemo.version}</b></p>
        <label class="field"><span>更新通道</span><select class="input" id="system-channel"${busy?' disabled':''}><option value="stable"${systemDemo.channel==='stable'?' selected':''}>稳定版</option><option value="beta"${systemDemo.channel==='beta'?' selected':''}>测试版</option></select></label>
        <label class="system-check"><input type="checkbox" id="system-update-failure"${systemDemo.updateError?' checked':''}${busy?' disabled':''}/>演示签名校验失败</label>
        <p class="set-note" id="system-update-status" role="status">${phase}</p>
        <div class="system-actions"><button class="mini-btn" type="button" data-system-action="check-update"${busy?' disabled':''}>检查更新</button>${systemDemo.update==='ready'?'<button class="mini-primary" type="button" data-system-action="install-update">下载并安装（模拟）</button>':''}${systemDemo.update==='installed'?'<button class="mini-btn" type="button" data-system-action="rollback">回滚至 beta.2</button>':''}</div>
      </section>`
  }
  async function playSystemTone() {
    if (!systemDemo.sound || systemDemo.audio || systemDemo.disposed) return
    let ctx
    try {
      ctx = new AudioContext(); systemDemo.audio = ctx
      await ctx.resume()
      if (systemDemo.disposed || systemDemo.audio !== ctx) { await ctx.close().catch(() => {}); return }
      const oscillator = ctx.createOscillator(), gain = ctx.createGain()
      oscillator.frequency.value = 660
      gain.gain.setValueAtTime(0.035, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24)
      oscillator.connect(gain); gain.connect(ctx.destination)
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); ctx.close().catch(() => {}); if (systemDemo.audio === ctx) systemDemo.audio = null }
      oscillator.start(); oscillator.stop(ctx.currentTime + 0.25)
    } catch { if (ctx) ctx.close().catch(() => {}); systemDemo.audio = null; toast('浏览器未播放提示音；提醒仍显示在本页。') }
  }
  function showSystemReminder(title) {
    if (!systemDemo.notifications || systemDemo.runState === 'exited') { toast('本页提醒已暂停；可在设置或托盘中恢复。'); return }
    systemDemo.reminder = title
    closeDrawer(true)
    if (systemDemo.snoozeTimer) { clearTimeout(systemDemo.snoozeTimer); systemDemo.timers.delete(systemDemo.snoozeTimer); systemDemo.snoozeTimer = null }
    const root = $('#system-reminder')
    root.hidden = false
    root.innerHTML = `<b>事项提醒 · 模拟通知</b><p>${esc(title)}</p><div class="system-actions"><button class="mini-primary" type="button" data-system-action="dismiss-reminder">知道了</button><button class="mini-btn" type="button" data-system-action="snooze">稍后提醒（演示 3 秒）</button></div>`
    root.querySelector('button')?.focus({preventScroll:true})
    playSystemTone()
  }
  function advanceSystemClock() {
    const previous = systemDemo.clock
    systemDemo.clock = Math.min(1439, previous + 30)
    const due = [...state.blocks.filter(item => item.day === TODAY), ...state.extraItems.filter(item => item.date === dateKey(DEMO_TODAY))]
      .filter(item => item.alarm && !item.done && !systemDemo.fired.has(item.id) && item.start - (item.lead || 0) > previous && item.start - (item.lead || 0) <= systemDemo.clock)
    if (systemDemo.notifications && systemDemo.runState !== 'exited') {
      due.forEach(item => systemDemo.fired.add(item.id))
      if (due.length) showSystemReminder(due.map(item => item.title).join('；'))
      else toast('演示时钟已推进，这段时间没有新提醒。')
    } else toast('提醒已暂停，本次推进不触发通知。')
    renderSystemSettings()
  }
  function renderSystemTray() {
    const root = $('#system-tray')
    root.hidden = false
    root.innerHTML = `<b>${systemDemo.runState==='exited'?'已退出模拟运行':'几微 · 模拟托盘'}</b><p>仅改变本页状态，不创建系统托盘。</p><div class="system-actions"><button class="mini-primary" type="button" data-system-action="restore">${systemDemo.runState==='exited'?'重新打开':'恢复工作台'}</button><button class="mini-btn" type="button" data-system-action="tray-today">今天</button><button class="mini-btn" type="button" data-system-action="tray-pause">${systemDemo.notifications?'暂停':'恢复'}提醒</button><button class="mini-btn" type="button" data-system-action="quit">退出（模拟）</button><button class="mini-btn" type="button" data-system-action="hide-tray">收起菜单</button></div>`
  }
  function restoreSystemWindow() {
    systemDemo.runState = 'running'
    document.body.classList.remove('demo-window-hidden')
    $('#system-tray').hidden = true
    renderSystemSettings()
    $('#main').focus({preventScroll:true})
  }
  function renderAttachmentList() {
    const id = $('#attachment-object')?.value || state.object
    const obj = OBJECTS[id]
    const root = $('#attachment-list')
    if (!root || !obj) return
    root.innerHTML = obj.files.map((file,index) => `<li><div><b>${esc(file.name)}</b><small>${esc(file.size || '未记录大小')} · ${esc(file.meta || '')}</small></div><button class="text-btn" type="button" data-attachment-remove="${index}">移除</button></li>`).join('') || '<li>还没有附件，选择文件或加入示例。</li>'
  }
  function addDemoFiles(files) {
    if (!files.length) return
    const id = $('#attachment-object').value
    const obj = OBJECTS[id], snapshot = snapshotBusiness()
    if (!obj) return
    const additions = files.filter(file => !obj.files.some(existing => existing.name === file.name && existing.size === file.size))
    obj.files.push(...additions)
    renderAttachmentList()
    if (state.view==='object' && state.object===id) renderObject()
    $('#attachment-status').textContent = `已记录 ${additions.length} 个附件；未读取内容、未上传。目录为 ${systemDemo.directory}（模拟）。`
    toast(`已记录 ${additions.length} 个附件`, { label:'撤销', run:()=>{restoreBusiness(snapshot);refreshAll();renderAttachmentList();toast('已撤销附件记录')} })
  }
  function schoolCandidates() {
    return seedCourses().slice(0,3).map((course,index) => ({...course,id:`school-demo-${index}`,name: ['结构设计实践','科研写作','工程制图'][index]}))
  }
  function renderSchoolDemo() {
    const root = $('#school-demo')
    if (!root) return
    if (systemDemo.school === 'guest') root.innerHTML = `<p class="set-note">示例学校 · 虚构学期 2026 秋。验证码固定为 2468，无需账号密码。</p><form id="school-demo-form" class="form-stack"><label class="field"><span>演示验证码</span><input class="input" name="code" inputmode="numeric" maxlength="4" placeholder="输入 2468" required /></label><p class="form-error" role="alert">${esc(systemDemo.schoolError)}</p><button class="btn btn-primary" type="submit">模拟登录并读取</button></form>`
    else if (systemDemo.school === 'reading') root.innerHTML = '<p class="set-note" role="status">示例会话已建立，正在读取虚构课表…</p><button class="mini-btn" type="button" data-system-action="school-cancel">取消读取</button>'
    else {
      const candidates=schoolCandidates(), fresh=candidates.filter(course=>!state.courses.some(existing=>existing.id===course.id))
      root.innerHTML = `<p class="set-note">已读取 3 门示例课程，${fresh.length} 门可导入，${3-fresh.length} 门已存在。</p><ul class="system-files">${candidates.map(course=>`<li><div><b>${esc(course.name)}</b><small>周${'一二三四五六日'[course.day]} · 第 ${course.start}–${course.end} 节 · ${esc(course.room)}</small></div><span>${state.courses.some(existing=>existing.id===course.id)?'已存在':'待导入'}</span></li>`).join('')}</ul><p class="form-hint">确认后写入当前 Demo 的课程表，可撤销；不访问教务服务器。</p><div class="system-actions"><button class="btn btn-primary" type="button" data-system-action="school-import"${fresh.length?'':' disabled'}>确认导入 ${fresh.length} 门</button><button class="mini-btn" type="button" data-system-action="school-logout">退出示例会话</button><button class="mini-btn" type="button" data-system-action="school-courses">查看课程表</button></div>`
    }
  }
  function runSystemAction(action) {
    if (action==='test-reminder') showSystemReminder('打印报名表，周五 12:00 前交给班长')
    else if (action==='advance-clock') advanceSystemClock()
    else if (action==='reset-clock') { systemDemo.clock=NOW;systemDemo.fired.clear();renderSystemSettings();toast('演示时钟已重置') }
    else if (action==='dismiss-reminder') { systemDemo.reminder=null;$('#system-reminder').hidden=true }
    else if (action==='snooze') { const title=systemDemo.reminder;$('#system-reminder').hidden=true;systemDemo.snoozeTimer=systemLater(()=>showSystemReminder(title),3000);toast('3 秒后在本页再次提醒') }
    else if (action==='directory') { systemDemo.directory=$('#system-directory-choice').value;renderSystemSettings();toast('模拟目录已更新；未写入电脑文件') }
    else if (action==='pick-file') $('#attachment-files').click()
    else if (action==='sample-file') addDemoFiles([{name:'节点板说明（示例）.pdf',size:'128 KB',meta:'示例附件 · 仅元数据'}])
    else if (action==='show-tray') renderSystemTray()
    else if (action==='hide-tray') { if(systemDemo.runState!=='running') restoreSystemWindow();else $('#system-tray').hidden=true }
    else if (action==='restore' || action==='restart') { restoreSystemWindow();toast(action==='restart'?`模拟重启完成${systemDemo.startup?' · 开机启动已启用（模拟）':''}`:'已恢复工作台') }
    else if (action==='close-window' || action==='quit') {
      systemDemo.runState=action==='quit'||!systemDemo.closeToTray?'exited':'minimized'
      if(systemDemo.runState==='exited') cancelSystemWork()
      closeDrawer(true);document.body.classList.add('demo-window-hidden');renderSystemTray();$('#system-tray button')?.focus()
    } else if (action==='tray-today') { restoreSystemWindow();setView('today') }
    else if (action==='tray-pause') { systemDemo.notifications=!systemDemo.notifications;renderSystemTray();renderSystemSettings() }
    else if (action==='check-update') {
      if(['checking','installing'].includes(systemDemo.update))return
      systemDemo.channel=$('#system-channel').value;systemDemo.updateError=$('#system-update-failure').checked;systemDemo.update='checking';renderSystemSettings()
      systemLater(()=>{systemDemo.update='ready';renderSystemSettings()},700)
    } else if (action==='install-update') {
      if(systemDemo.update!=='ready')return
      systemDemo.update='installing';renderSystemSettings()
      systemLater(()=>{systemDemo.update=systemDemo.updateError?'failed':'installed';if(!systemDemo.updateError)systemDemo.version='0.5.0-beta.3';renderSystemSettings()},1100)
    } else if (action==='rollback') { systemDemo.version='0.5.0-beta.2';systemDemo.update='idle';renderSystemSettings();toast('已回滚模拟版本') }
    else if (action==='school-cancel' || action==='school-logout') { systemDemo.schoolRun=(systemDemo.schoolRun||0)+1;systemDemo.school='guest';systemDemo.schoolError='';renderSchoolDemo() }
    else if (action==='school-courses') {closeDrawer(true);setView('courses')}
    else if (action==='school-import') {
      const fresh=schoolCandidates().filter(course=>!state.courses.some(existing=>existing.id===course.id));if(!fresh.length)return
      const snapshot=snapshotBusiness();state.courses.push(...fresh);renderCourses();renderCalendar();renderSchoolDemo()
      toast(`已导入 ${fresh.length} 门示例课程`,{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();renderSchoolDemo();toast('已撤销教务示例导入')}})
    }
  }
  function bindSystemDemo() {
    document.addEventListener('click',event=>{
      const toggle=event.target.closest('[data-system-toggle]')
      if(toggle){const key=toggle.dataset.systemToggle;if(['notifications','sound','startup','closeToTray'].includes(key)){systemDemo[key]=!systemDemo[key];renderSystemSettings()}return}
      const action=event.target.closest('[data-system-action]')
      if(action){runSystemAction(action.dataset.systemAction);return}
      const remove=event.target.closest('[data-attachment-remove]')
      if(remove){const obj=OBJECTS[$('#attachment-object').value],snapshot=snapshotBusiness();obj.files.splice(Number(remove.dataset.attachmentRemove),1);renderAttachmentList();if(state.view==='object')renderObject();toast('附件记录已移除',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();renderAttachmentList()}})}
    })
    document.addEventListener('change',event=>{
      if(event.target.id==='attachment-object')renderAttachmentList()
      if(event.target.id==='attachment-files'){
        addDemoFiles([...event.target.files].map(file=>({name:file.name,size:`${Math.max(1,Math.ceil(file.size/1024))} KB`,meta:'本机选择 · 仅元数据'})));event.target.value=''
      }
      if(event.target.id==='system-channel')systemDemo.channel=event.target.value
      if(event.target.id==='system-update-failure')systemDemo.updateError=event.target.checked
    })
    document.addEventListener('submit',event=>{
      if(event.target.id!=='school-demo-form')return
      event.preventDefault()
      if(event.target.elements.code.value.trim()!=='2468'){systemDemo.schoolError='验证码不正确，请输入示例验证码 2468。';renderSchoolDemo();return}
      systemDemo.school='reading';systemDemo.schoolError='';const run=systemDemo.schoolRun=(systemDemo.schoolRun||0)+1;renderSchoolDemo()
      systemLater(()=>{if(run===systemDemo.schoolRun){systemDemo.school='preview';renderSchoolDemo()}},850)
    })
    window.addEventListener('pagehide',()=>{systemDemo.disposed=true;cancelSystemWork()})
    window.addEventListener('pageshow',()=>{systemDemo.disposed=false})
  }

  function init() {
    state.blocks = initialBlocks()
    state.inbox = initialInbox()
    state.courses = seedCourses()
    state.extraItems = []
    state.occurrenceEdits = {}
    normalizeNotes()
    renderInbox()
    renderToday()
    renderItems()
    renderCourses()
    renderCalendar()
    renderObject()
    updateAccountUI()
    updatePlugins()
    applyTheme(state.theme)
    initMap()
    bindEvents()
    bindSystemDemo()
    setView('today')
    document.body.classList.add('assist-dock-closed')
  }

  init()
})()
