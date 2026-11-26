(() => {
  'use strict'

  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const clone = value => JSON.parse(JSON.stringify(value))
  const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  const iconAction=(icon,label,attributes,className='')=>`<button class="action-icon ${className}" type="button" ${attributes} aria-label="${esc(label)}" title="${esc(label)}"><svg class="icon" aria-hidden="true"><use href="#${icon}"/></svg></button>`

  const TODAY = 3
  const COMPETITION_VERSION = '2026.11.24.3'
  const SIMULATED_UPDATE_VERSION = '2026.11.20.6'
  const H0 = 8 * 60
  const H1 = 22 * 60
  const NOW = 14 * 60 + 32
  const demoParams = new URLSearchParams(location.search)
  const assignmentDemo = demoParams.get('demo') === 'assignment-change'
  const assignmentTentative = demoParams.get('notice') === 'tentative'
  const ASSIGNMENT_ID = 'demo-lab-report'
  const ASSIGNMENT_NOTICE_ID = 'demo-lab-report-notice'
  const ASSIGNMENT_ORIGINAL_DUE = '2026-11-13'
  const ASSIGNMENT_NEW_DUE = '2026-11-15'
  const ASSIGNMENT_DUE_TIME = '22:00'
  const ASSIGNMENT_MATERIAL = '附上原始实验数据'
  let assignmentChange = null
  let assignmentExpected = ''

  const TYPE_LABEL = { task: '事项', note: '笔记', cost: '费用', milestone: '里程碑' }
  const KIND_LABEL = { course: '课程', project: '项目', club: '社团', life: '生活', deadline: '截止', blank: '留白' }
  const SOURCE_LABEL = { chat: '群消息', email: '邮件', web: '网页', voice: '语音', photo: '拍照', note: '收件箱' }
  const SOURCE_CLASS = { chat: 'src-chat', email: 'src-email', web: 'src-web', voice: 'src-voice', photo: 'src-photo', note: 'src-note' }

  const defaultProfile = () => ({
    name: '王同学', email: 'wang@example.com', school: '中国原神大学', major: '土木工程',
    grade: '大三', studentId: 'B23040118', phone: '11451419198',
    bio: '把课程、竞赛和随记放在同一个工作台里。'
  })

  const RECORD_KINDS=['tasks','notes','costs','members','files','belongings']
  const SEED_BELONGINGS=[{id:'belonging-demo-drive',name:'借入移动硬盘（示例）',itemKind:'borrow',dueDate:'2026-11-13',location:'摄影社器材柜',meta:'虚构示例：归还前核对线材',status:'active',history:[]},{id:'belonging-demo-book',name:'图书借阅（示例）',itemKind:'borrow',dueDate:'2026-11-10',location:'图书馆',meta:'虚构示例：到期后先核对是否续借',status:'active',history:[]}]
  const DEFAULT_TASK_TEMPLATES=[{id:'errand',name:'办事：材料、办理、结果',steps:['核对需要的材料','确认地点与办理时间','完成办理','确认受理结果']},{id:'outdoor',name:'出门：物品、地址、出发',steps:['确认地址与时间','核对证件、钥匙与物品','出发前最后检查']},{id:'return',name:'借还：物品、交接、确认',steps:['核对物品与借还对象','完成交接','确认对方收到']}]
  const state = {
    view: 'today',
    blocks: [],
    standalone: { tasks: [], notes: [], costs: [], members: [], files: [], belongings: [] },
    extraItems: [],
    inbox: [],
    courses: [],
    taskTemplates: clone(DEFAULT_TASK_TEMPLATES),
    tools:{focusMinutes:25,references:[]},
    occurrenceEdits: {},
    courseTables:[],activeCourseTableId:'course-default',
    courseWeek: 0,
    courseView: 'week', courseDay: 3,
    courseConfig: {name:'2026 秋季',start:'2026-08-31',weeks:16,density:'comfortable',weekends:true,teacher:true,room:true,showWeeks:true},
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
    acctMode: 'login',
    acctTab: 'profile',
    acctConfirmDelete: false,
    profile: defaultProfile(),
    acctSwitches: { twoFactor: false, cloudAi: true, classShare: false },
    pendingBackup: null,
    pendingCsv: null,
    plugins: { school: true, mail: true, calendar: true, ledger: false },
    switches: { 'cloud-ai': false, 'class-share': false },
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
        '3 人已确认，顾闻舟待确认。',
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
        { name: '节点板材料', meta: '结构实验室', occurredAt: '2026-11-12', kind: '材料', amount: 86 },
        { name: '打印 1:5 图纸', meta: '打印店', occurredAt: '2026-11-10', kind: '打印', amount: 12 },
        { name: '报名费', meta: '4 人分摊', occurredAt: '2026-11-02', kind: '报名', amount: 50 }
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
        { name: '打印课件', meta: '打印店', occurredAt: '2026-11-10', kind: '打印', amount: 16 }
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
        { name: '冲印照片', meta: '冲印店', occurredAt: '2026-11-09', kind: '冲印', amount: 30 },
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
        { name: '午餐', meta: '食堂', occurredAt: '2026-11-12', kind: '餐饮', amount: 18 },
        { name: '地铁', meta: '通勤', occurredAt: '2026-11-12', kind: '交通', amount: 6 },
        { name: '洗衣', meta: '宿舍楼', occurredAt: '2026-11-11', kind: '日用', amount: 12 }
      ],
      members: [{ name: '张同学', meta: '只有我', perm: '可编辑' }],
      files: [{ name: '本月账单.csv', meta: '导出 · 今天', size: '8 KB' }]
    }
  }

  const WEEK_START = new Date(2026, 10, 9)
  const DEMO_START_DATE = new Date(2026, 10, 12)
  const DAY_LABEL = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

  let PERIODS = [
    { start: 480, end: 525 }, { start: 535, end: 580 },
    { start: 600, end: 645 }, { start: 655, end: 700 },
    { start: 810, end: 855 }, { start: 865, end: 910 },
    { start: 930, end: 975 }, { start: 985, end: 1030 },
    { start: 1110, end: 1155 }, { start: 1165, end: 1210 },
    { start: 1220, end: 1265 }, { start: 1275, end: 1320 }
  ]

  const DEFAULT_PERIODS=clone(PERIODS)
  const DEFAULT_COURSE_CONFIG=clone(state.courseConfig)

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
  const SAMPLE_ATTACHMENTS = {
    contestNotice: ['结构设计竞赛复测通知.txt', 'text/plain', `结构设计竞赛 · 校内选拔复测
组别：桥梁模型组 B07
集合：2026-11-21 08:45，结构实验室北门
首轮加载：09:10，静载 5 kg，保持 60 秒
到场材料：A3 结构图、节点说明、队员签字表
联系人：梁亦宁 <yining.liang@example.org>
说明：校园场景示例，可参考此格式整理比赛通知。`],
    jointGuide: ['节点板说明（示例）.txt', 'text/plain', `桥梁模型 B07 · 节点板复测说明
版本：R2，2026-11-19
材料：3 mm 桦木夹板，每侧 2 片
孔位：两孔中心距 24 mm，边距不少于 8 mm
装配：先预对齐，再对称紧固，标记孔位偏差
复测：加载前测初始跨中挠度，卸载后记录残余变形
负责人：沈嘉言 <jiayan.shen@example.org>`],
    contestReadings: ['桥梁模型加载记录.csv', 'text/csv', `试次,加载质量（kg）,跨中挠度（mm）,保持时间（s）,备注
1,2,0.54,60,对中无异常
2,4,1.12,60,左侧节点复核
3,5,1.46,60,卸载后残余挠度0.08`],
    mechanicsNotes: ['材料力学第12周复习提纲.txt', 'text/plain', `材料力学 · 第 12 周
主题：梁的弯曲变形
1. 根据支座类型确定边界条件。
2. 画出弯矩图并标明坐标与正方向。
3. 选用积分法或叠加法计算跨中挠度。
自查：单位统一为 N、mm，写清弹性模量和截面惯性矩。
答疑：周四 16:20，实验楼 A302 · 王明远 <mingyuan.wang@example.org>`],
    mechanicsLab: ['三点弯曲实验记录表.csv', 'text/csv', `试样,支点间距（mm）,载荷（N）,挠度（mm）,记录人
M-12-01,240,20,0.24,顾思齐
M-12-01,240,40,0.51,顾思齐
M-12-01,240,60,0.78,顾思齐`],
    clubPlan: ['摄影社外拍安排.txt', 'text/plain', `摄影社 · 老街外拍
集合：2026-11-22 15:10，市图书馆东门
路线：东门 → 梧桐街 → 河岸步道
分工：许知禾领队，林映秋记录点位和作品编号
交稿：11 月 24 日 20:00 前，每人 3 张 JPG，长边不少于 2400 px
命名：姓名_点位_序号
联络：zhihe.xu@example.org`],
    clubChecklist: ['摄影社器材借还清单.csv', 'text/csv', `器材编号,器材,借出日期,归还日期,经手人,状态
P-004,便携三脚架,2026-11-21,2026-11-23,许知禾,待归还
P-011,反光板,2026-11-21,2026-11-23,林映秋,待归还
P-016,读卡器,2026-11-17,2026-11-18,林映秋,已归还`],
    lifeBills: ['11月校园支出账单.csv', 'text/csv', `消费时间,消费事项,费用类型,金额,备注
2026-11-11 19:10,洗衣,其他,12.00,宿舍楼
2026-11-12 08:20,地铁,交通,6.00,通勤
2026-11-12 12:15,午餐,餐饮,18.00,二食堂`]
  }
  const SAMPLE_PROJECTS = {
    contest: {
      files: ['contestNotice', 'jointGuide', 'contestReadings'],
      noteFiles: ['jointGuide','contestReadings'],
      members: [['林予安','yuan.lin@example.org','我的示例名片 · 队长'], ['沈嘉言','jiayan.shen@example.org','模型绘制与节点图纸'], ['梁亦宁','yining.liang@example.org','材料采购与复测联络'], ['顾闻舟','wenzhou.gu@example.org','报名资料 · 待加入']]
    },
    mechanics: {
      files: ['mechanicsNotes','mechanicsLab'],
      noteFiles: ['mechanicsNotes'],
      members: [['林予安','yuan.lin@example.org','我的示例名片 · 学生'], ['王明远','mingyuan.wang@example.org','任课教师 · 实验楼 A302'], ['顾思齐','siqi.gu@example.org','助教 · 实验数据与报告答疑']]
    },
    club: {
      files: ['clubPlan','clubChecklist'],
      members: [['林予安','yuan.lin@example.org','我的示例名片 · 社员'], ['许知禾','zhihe.xu@example.org','社长 · 外拍领队'], ['林映秋','yingqiu.lin@example.org','活动记录与器材登记']]
    },
    life: {
      files: ['lifeBills'],
      members: [['林予安','yuan.lin@example.org','我的示例名片 · 校园生活']]
    }
  }
  function sampleAttachment(key) {
    const [name,type,body] = SAMPLE_ATTACHMENTS[key]
    return new File([type==='text/csv'?'\uFEFF':'',body+'\n'],name,{type})
  }
  function sampleAttachmentRecord(key) {
    const file=sampleAttachment(key)
    return {name:file.name,size:`${file.size} B`,meta:'参赛示例附件',sampleKey:key}
  }
  function refreshSampleRecords(owner,obj) {
    if(!Object.hasOwn(SAMPLE_PROJECTS,owner))return
    const samples=SAMPLE_PROJECTS[owner],originals=SEED_OBJECTS[owner]
    const untouched=(item,kind,index)=>item.id===`legacy-${owner}-${kind}-${index}`
      && Object.entries(originals[kind][index]).every(([field,value])=>item[field]===value)
    obj.files.forEach(item=>{
      const index=samples.files.findIndex((_,i)=>untouched(item,'files',i))
      if(index<0)return
      delete item.image
      Object.assign(item,sampleAttachmentRecord(samples.files[index]))
    })
    obj.members.forEach(item=>{
      if(item.email||item.phone||item.contact)return
      const index=samples.members.findIndex((_,i)=>untouched(item,'members',i))
      if(index<0)return
      const [name,email,meta]=samples.members[index]
      Object.assign(item,{name,email,meta})
    })
    if(samples.noteFiles){
      const original=originals.notes[0]
      const note=obj.notes.find(item=>item.title===original.title&&item.body===original.body&&JSON.stringify(item.attachments)===JSON.stringify(original.attachments))
      if(note)note.attachments=samples.noteFiles.map(key=>SAMPLE_ATTACHMENTS[key][0])
    }
  }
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
  const weekNumberFor = date => 1 + Math.round((startOfWeekDate(date) - parseDateKey(state.courseConfig.start)) / 604800000)
  const mdLabel = date => `${date.getMonth() + 1}/${date.getDate()}`
  const fullDateLabel = date => `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${DAY_LABEL[weekdayIndex(date)]}`
  const periodRange = (start, end) => start === end ? `第 ${start} 节` : `第 ${start}–${end} 节`

  const proposalSnapshots = new WeakMap()

  const fmt = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

  // ---------- toast ----------

  function undoSignature(){
    const data=snapshotBusiness()
    // Viewing another week/table is not a committed business modification.
    if(data.courseTables?.length){for(const key of ['activeCourseTableId','courseWeek','courses','courseConfig','periods','occurrenceEdits'])delete data[key];data.courseTables.forEach(table=>delete table.week)}
    return JSON.stringify(data)
  }
  function toast(message, action) {
    queueMicrotask(saveLocalWorkspace)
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
      const committed=undoSignature()
      $$('.toast-action', region).forEach(previous=>{previous.disabled=true;previous.textContent='已过期'})
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'toast-action'
      button.textContent = action.label
      button.addEventListener('click', () => {remove();if(undoSignature()!==committed){toast('之后已有其他修改，旧操作不能再撤销。');return}action.run()})
      el.append(button)
    }
    region.append(el)
    while (region.children.length > 2) region.firstElementChild.remove()
    timer = setTimeout(remove, action ? 4600 : 2800)
  }

  // ---------- views ----------

  function syncNavigation() {
    $$('.fn-rail [data-view],.fn-rail [data-collection],.fn-rail [data-extension],.mobile-nav [data-view],#mobile-menu-content [data-view],#mobile-menu-content [data-collection],#mobile-menu-content [data-extension]').forEach(button=>{
      const key=button.dataset.view||button.dataset.collection||button.dataset.extension
      const active=button.dataset.extension?state.view==='extension'&&extensionKind===key:key===(state.view==='object'?'objects':state.view==='expense-analysis'?'costs':state.view)
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')
      button.classList.toggle('is-on',active)
    })
  }

  const viewScrollPositions = new Map()
  let activeViewKey

  function setView(name) {
    if(name==='today'&&!enabled('today')){
      const next=['courses','calendar','objects','tasks','inbox','notes','costs','members','files','belongings','map'].find(enabled)
      if(next&&RECORD_KINDS.includes(next)){showCollection(next);return}
      name=next||'base'
    }
    if (!['base','today', 'inbox', 'courses', 'calendar', 'objects', 'object', 'map','collection','extension','tasks','notes','costs','expense-analysis','members','files','belongings'].includes(name) || !enabled(name==='object'?'objects':name==='expense-analysis'?'costs':name)) return
    const main = $('#main')
    const nextViewKey = name === 'object' ? `object:${state.object}` : name === 'extension' ? `extension:${extensionKind}` : name
    if (activeViewKey) viewScrollPositions.set(activeViewKey, main.scrollTop)
    state.view = name
    document.body.dataset.page = name
    $$('.view[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== name })
    const crumb = {base:'工作台', today: '今天', inbox:'收件箱', courses: '课程表', calendar: '日历', objects: '对象', object: OBJECTS[state.object]?.name||'对象', map: '功能全貌',collection:'记录',extension:'工具',tasks:'事项',notes:'随记',costs:'费用','expense-analysis':'消费分析',members:'联系人',files:'附件',belongings:'物品与期限' }[name]
    $('#crumb-view').textContent = crumb
    syncNavigation()
    $$('.obj-item[data-object], .tree-leaf[data-object]').forEach(button => {
      button.classList.toggle('is-active', name === 'object' && button.dataset.object === state.object)
    })
    if (RECORD_KINDS.includes(name)){collectionKind=name;renderCollection()}
    if (name === 'today') renderToday()
    if (name === 'map') renderFeatureIndex()
    if (name === 'expense-analysis') renderExpenseAnalysisPage()
    if (name === 'courses') renderCourses()
    if (name === 'calendar') renderCalendar()
    if (name === 'object' || name === 'objects') { renderObject(); applyObjectFeatureTabs() }
    activeViewKey = nextViewKey
    main.scrollTop = viewScrollPositions.get(nextViewKey) ?? 0
    closeAssistant()
  }

  // ---------- today ----------

  const kindTag = block => (block.kind === 'deadline' ? '截止' : KIND_LABEL[block.kind])
  const expandedCompleted = new Set()

  function completedGroup(key,items,markup) {
    return items.length?`<details class="completed-group" data-completed-group="${esc(key)}"${expandedCompleted.has(key)?' open':''}><summary>已完成 <span>${items.length}</span></summary>${markup}</details>`:''
  }

  function priorityGlyph(item){
    if (!['urgent','high'].includes(item.priority)) return ''
    const [level,label,path]=item.priority==='urgent'?['urgent','紧急','M6 2v5m0 2.5v.3']:['high','重要','m2 7 4-4 4 4']
    return `<span class="priority-glyph priority-${level}" title="${label}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${path}"/></svg><span class="sr-only">${label}： </span></span>`
  }

  function completionButton(item, attribute, value) {
    const action = item.done ? '恢复待办' : '标记完成'
    return `<button class="tl-check" type="button" ${attribute}="${esc(value)}" data-complete-id="${esc(value)}" aria-pressed="${Boolean(item.done)}" aria-label="${action}：${esc(item.title||item.text||'事项')}" title="${action}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-check"/></svg></button>`
  }

  function taskHeading(item,name){
    return `${priorityGlyph(item)}<span class="task-title-text" title="${esc(name)}">${esc(name)}</span>`
  }

  function taskMetadata(item,text){
    text=[text,item.submissionMethod].filter(Boolean).join(' · ')
    const overdue=taskEmphasis(item)
    return overdue||text?`<small class="task-row-meta">${overdue}${text?`<span class="task-meta-text" title="${esc(text)}">${esc(text)}</span>`:''}</small>`:''
  }

  function tlItem(block) {
    const course=block.kind==='course', task=!course&&block.kind!=='blank'
    const detail = assignmentDemo && block.id === ASSIGNMENT_ID
      ? `截止 ${deadlineText(block.dueDate, block.dueTime)}${block.lifeStatus === 'clarify' ? ' · 待确认延期' : ''}`
      : block.place || kindTag(block)
    const action=course
      ? `<button class="tl-alarm" type="button" data-occ-open="${esc(block.key)}" aria-label="查看课程：${esc(block.title)}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-chevron-right"/></svg></button>`
      : `<button class="tl-alarm${block.alarm?' is-on':''}" type="button" data-alarm="${esc(block.id)}" aria-pressed="${Boolean(block.alarm)}" aria-label="${block.alarm?'关闭提醒':'设置提醒'}：${esc(block.title)}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-bell"/></svg></button>`
    return `<li class="tl-item kind-${block.kind}${block.done ? ' is-done' : ''}">
      <span class="tl-time">${fmt(block.start)}</span>
      <span class="tl-rail"><span class="tl-dot"></span></span>
      <div class="tl-card">
        ${task?completionButton(block, 'data-tl-toggle', block.id):''}
        <button class="tl-main tl-edit" type="button" ${course?`data-occ-open="${esc(block.key)}"`:`data-item-open="${esc(block.id)}"`}><b class="task-row-heading">${task?taskHeading(block,block.title):`<span class="task-title-text">${esc(block.title)}</span>`}</b>${taskMetadata(block,`${fmt(block.start)}–${fmt(block.end)} · ${detail}`)}</button>
        ${action}
      </div>
    </li>`
  }

  function renderToday() {
    const today = demoDate()
    const clock = systemDemo.clock
    const clockLine = `<li class="now-line"><time>${fmt(clock)}</time><span class="now-rule"><i></i></span></li>`
    $('#today-demo-date').textContent = `演示日期：${fullDateLabel(today)} · 第 ${weekNumberFor(today)} 周`
    $('#timeline-note').textContent = `示例时间 ${fmt(clock)}`
    $('#review-demo-date').textContent = `演示日期：${systemDemo.date}`
    const items = entriesForDate(today).map(entry=>entry.type==='course'?{...entry,id:entry.key,place:entry.room,kind:'course'}:{...findItem(entry.id)?.item,...entry}).sort((a,b)=>a.start-b.start)
    let html = ''
    let nowPlaced = false
    for (const block of items.filter(item=>!item.done)) {
      if (!nowPlaced && block.start > clock) {
        html += clockLine
        nowPlaced = true
      }
      html += tlItem(block)
    }
    if (!nowPlaced) html += clockLine
    const doneItems=items.filter(item=>item.done)
    $('#today-timeline').innerHTML = html+(doneItems.length?`<li class="timeline-completed">${completedGroup('today',doneItems,`<ol class="timeline">${doneItems.map(tlItem).join('')}</ol>`)}</li>`:'')
    const overdue=enabled('tasks')?featureRows('tasks').filter(({item})=>taskOverdue(item)):[]
    $('#today-overdue').innerHTML=overdue.length?`<h2 tabindex="-1">逾期事项</h2>${overdue.map(row=>calendarTaskLink(row)).join('')}`:''
    $('#today-overdue').hidden=!overdue.length
    const upcoming=enabled('tasks')?featureRows('tasks').filter(({item})=>!item.done&&!item.skipped&&item.dueDate>=dateKey(demoDate())&&!taskOverdue(item)).sort((a,b)=>a.item.dueDate.localeCompare(b.item.dueDate)).slice(0,3):[]
    $('#today-deadlines').hidden=!upcoming.length
    $('#today-deadlines').innerHTML=upcoming.length?`<h2>近期截止</h2>${upcoming.map(row=>calendarTaskLink(row)).join('')}`:''
    const overdueJump = $('#today-overdue-jump')
    overdueJump.textContent = `${overdue.length} 件已逾期`
    overdueJump.hidden = !overdue.length
    $('#nav-today-count').textContent = items.length
    const done = items.filter(block => block.done).length
    const alarms = items.filter(block => block.alarm).length
    $('#today-summary').textContent = `${items.length} 件事 · ${done} 件已完成${alarms ? ` · ${alarms} 个提醒` : ''}`
  }

  // ---------- inbox ----------

  function renderInbox() {
    const list = $('#inbox-list')
    const visible=state.inbox.filter(item=>enabled(({task:'tasks',note:'notes',cost:'costs',milestone:'tasks'})[item.type]||'tasks'))
    $('#inbox-count').textContent = visible.length
    $('.today-inbox').hidden=!enabled('inbox')
    $('#today-inbox-count').textContent=visible.length?String(visible.length):''
    $('#today-inbox-preview').innerHTML=visible.slice(0,2).map(item=>`<li>
      <button class="today-inbox-entry" type="button" data-today-inbox="${esc(item.id)}">
        <span>${esc(item.text)}</span>
        <small>${SOURCE_LABEL[item.source]||'信息'}${item.meta?`<span>${esc(item.meta)}</span>`:''}</small>
      </button></li>`).join('')||'<li class="today-inbox-empty">暂无收件</li>'
    if (!visible.length) {
      list.innerHTML = '<li class="inbox-empty">收件箱空了。点击「新增收件」加入一条。</li>'
      return
    }
    list.innerHTML = visible.map(item => `<li class="inbox-item" data-inbox-id="${esc(item.id)}" tabindex="-1">
      <div class="inbox-body"><p>${esc(item.text)}</p><small class="inbox-meta"><span>${SOURCE_LABEL[item.source]||'信息'} · ${TYPE_LABEL[item.type]||'事项'}</span>${item.meta?`<span class="inbox-remark">${esc(item.meta)}</span>`:''}</small>${item.sourceText&&item.sourceText!==item.text?`<details class="inbox-source"><summary>查看来源原文</summary><p>${esc(item.sourceText)}</p></details>`:''}</div>
      ${assignmentDemo && item.id === ASSIGNMENT_NOTICE_ID
        ? (enabled('tasks') ? `<div class="inbox-record-actions"><button class="mini-primary" type="button" data-assignment-review>${assignmentChange ? '查看处理结果' : '核对这条通知'}</button></div>` : '')
        : `<div class="inbox-record-actions inline-record-actions">${iconAction('i-edit','编辑原文',`data-inbox-edit="${esc(item.id)}"`)}${enabled('tasks')?iconAction('i-calendar-add','排入事项',`data-inbox-schedule="${esc(item.id)}"`):''}${iconAction('i-trash','删除收件',`data-inbox-delete="${esc(item.id)}"`,'is-destructive')}</div><form class="inbox-edit-form" data-inbox-edit-form="${esc(item.id)}" hidden><textarea class="input" name="text" rows="3" maxlength="10000" required aria-label="收件箱原文">${esc(item.text)}</textarea><div class="feature-actions"><button class="mini-btn" type="submit">保存原文</button><button class="text-btn" type="button" data-inbox-cancel>取消</button></div></form>`}
    </li>`).join('')
  }

  function openInboxEntry(id){
    if(!enabled('inbox')||!state.inbox.some(item=>item.id===id))return
    setView('inbox')
    const row=$(`[data-inbox-id="${CSS.escape(id)}"]`)
    row?.focus({preventScroll:true})
    row?.scrollIntoView({block:'nearest',behavior:reduced?'auto':'smooth'})
  }

  function nextFree(day, start, duration, ignoreId) {
    let cursor = Math.max(start, H0)
    const occupied = state.blocks.filter(block => block.day === day && block.id !== ignoreId)
    while (cursor + duration <= H1 && occupied.some(block => cursor < block.end && cursor + duration > block.start)) cursor += 15
    return Math.min(cursor, H1 - duration)
  }

  // ---------- object ----------

  function taskTemplate(task) {
    const item=task.itemId?findItem(task.itemId)?.item||task:task
    const id=esc(task.itemId||task.id)
    const alarmOn=task.alarm&&taskOrBlockAlarm(task.alarm)
    const alarm = task.alarm
      ? iconAction('i-bell',`${alarmOn?'关闭提醒':'设置提醒'}：${task.text}`,`data-alarm="${esc(task.alarm)}" aria-pressed="${alarmOn}"`,`alarm-btn${alarmOn?' is-on':''}`)
      : ''
    const metadata=[task.meta,task.tag,task.when].filter(Boolean).join(' · ')
    return `<li class="task-item${task.done ? ' is-done' : ''}" data-project-task-id="${esc(task.id)}">
      ${completionButton(task, 'data-project-task-done', task.itemId || task.id)}
      <div class="task-body"><b class="task-row-heading">${taskHeading(item,task.text)}</b>${taskMetadata(item,metadata)}</div>
      <div class="project-record-actions inline-record-actions">
        ${iconAction('i-edit','编辑事项',`data-project-record="${id}" data-record-kind="tasks"`)}
        ${iconAction('i-trash','删除事项',`data-project-record-delete="${id}" data-record-kind="tasks"`,'is-destructive')}${alarm}
      </div>
    </li>`
  }

  function taskOrBlockAlarm(id) {
    const block = findItem(id)?.item
    return block ? Boolean(block.alarm) : state.alarms.has(id)
  }

  function noteTemplate(note, index) {
    if (note.review) {
      return `<article class="note-card review-note">
        <div class="note-head"><span class="src ${esc(note.src)}">${esc(note.kicker)}</span><span>${esc(note.meta)}</span></div>
        <h3>${esc(note.title)}</h3><p>${esc(note.body)}</p>
        <button class="mini-primary" type="button" data-merge-review>合成回顾</button>
      </article>`
    }
    const purposes = (note.purposes || []).map(purpose => `<span class="chip chip-on">用途：${esc(purpose)}</span>`).join('')
    const links = (note.links || []).map(link => link === '材料力学'
      ? `<button class="chip chip-link" type="button" data-object="mechanics"><svg class="icon icon-xs"><use href="#i-link"/></svg>${esc(link)}</button>`
      : `<button class="chip chip-link" type="button" data-toast="已定位到「${esc(link)}」（演示）。">${esc(link)}</button>`).join('')
    const attachments = (note.attachments || []).map(label => {
      const file=enabled('files')&&OBJECTS[note.objectId]?.files.find(file=>file.name===label)
      const content=`<svg class="icon icon-xs" aria-hidden="true"><use href="#i-file"/></svg>${esc(label)}`
      return file?`<button class="attach attach-preview" type="button" data-file-preview="${esc(file.id)}">${content}</button>`:`<span class="attach">${content}</span>`
    }).join('')
    const history = note.history
      ? `<button class="text-btn" type="button" data-note-history aria-expanded="false"><svg class="icon icon-xs"><use href="#i-history"/></svg>历史 ${note.history.length} 版</button>
         <ul class="history-list" hidden>${note.history.map(([version, meta]) => `<li><b>${esc(version)}</b><span>${esc(meta)}</span></li>`).join('')}</ul>`
      : ''
    return `<article class="note-card" data-note-card="${index}">
      <div class="note-head"><span class="src ${esc(note.src)}">${esc(note.kicker)}</span><span>${esc(note.meta)}</span>${iconAction('i-edit','编辑项目笔记',`data-note-edit="${index}"`)}</div>
      <h3><button class="record-note-open" type="button" data-project-record="${esc(note.id)}" data-record-kind="notes">${esc(note.title)}</button></h3><p>${esc(note.body)}</p>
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
    <ul class="task-list" id="obj-tasks">${obj.tasks.filter(task=>!task.done).map(taskTemplate).join('')}</ul>${completedGroup('project-'+state.object,obj.tasks.filter(task=>task.done),`<ul class="task-list">${obj.tasks.filter(task=>task.done).map(taskTemplate).join('')}</ul>`)}`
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
    const total = obj.costs.reduce((sum, cost) => sum + expenseCents(cost), 0)
    return `<div class="panel-head">
      <div><h2>费用</h2><p>记到项目上，也留在生活账里。</p></div>
      <span class="cost-total">合计 <b>${yuan(total)}</b></span>
    </div>
    <div class="compact-record-list project-expense-list">${obj.costs.map(item=>compactRecord('costs',{item,owner:state.object,projectPanel:true})).join('')}</div>
    <form class="cost-form" data-cost-form>
      <input class="input" name="name" type="text" maxlength="20" placeholder="记一笔，比如：胶水" aria-label="费用名称" required />
      <input class="input input-num" name="amount" type="number" min="0" max="999999" step="0.01" placeholder="金额" aria-label="金额（元）" required />
      <select class="input" name="category" aria-label="费用类型">${Object.keys(expenseCategories).map(kind=>`<option${kind==='其他'?' selected':''}>${kind}</option>`).join('')}</select>
      <input class="input" name="occurredAt" type="datetime-local" value="${localTimestamp()}" aria-label="消费日期与时间" required/>
      <button class="btn btn-secondary" type="submit">记一笔</button>
    </form>`
  }

  function panelMembers() {
    const shared = state.share.has(state.object)
    return `<div class="panel-head">
      <div><h2>成员</h2><p>共享范围只到事项和课表，不带笔记正文。</p></div>
      <span class="chip${shared ? ' chip-on' : ''}">${shared ? '班级可见' : '仅自己可见'}</span>
    </div>
    <ul class="member-list">${projectContacts(state.object).map(({item:member,owner}) => {
      const role=contactProjectRoles(member,owner)[state.object]||{}
      return `<li>
      ${contactAvatar(member)}
      <div><b>${esc(member.name)}</b><small class="member-links">${contactLinks(member)}</small>${member.meta?`<small>${esc(member.meta)}</small>`:''}${role.meta&&role.meta!==member.meta?`<small>${esc(role.meta)}</small>`:''}</div>
      <span class="perm${role.read ? ' perm-read' : ''}${role.wait ? ' perm-wait' : ''}">${esc(role.perm||'联系人')}</span>
    </li>`}).join('')}</ul>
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

  const PROJECT_MODULES={tasks:'事项',notes:'笔记',costs:'费用',members:'成员',files:'附件'}
  const PROJECT_TYPES={project:{label:'项目',mark:'mark-project',icon:'i-diamond'},course:{label:'课程',mark:'mark-course',icon:'i-book'},club:{label:'社团',mark:'mark-club',icon:'i-users'},life:{label:'生活主题',mark:'mark-life',icon:'i-note'}}
  const projectPreset = type => Object.hasOwn(PROJECT_TYPES,type)?PROJECT_TYPES[type]:{label:type||'项目',mark:'mark-project',icon:'i-diamond'}
  const projectTypeLabel = type => projectPreset(type).label
  const defaultSections=()=>Object.entries(PROJECT_MODULES).map(([key,label])=>({id:key,kind:'builtin',key,label,visible:true}))
  const backupRecord = value => !!value && typeof value==='object' && !Array.isArray(value)
  function validBackupRecord(row){
    return backupRecord(row)&&['id','title','text','name','body','meta','contact','phone','email','priority','sourceText','size','kind','source','type','object','objectId','itemId','kicker','src','sampleKey','submissionMethod'].every(key=>row[key]===undefined||typeof row[key]==='string'||['object','objectId','itemId'].includes(key)&&row[key]===null)
      &&(row.courseOrigin===undefined||backupRecord(row.courseOrigin)&&['tableId','courseId','originalDate','label'].every(key=>typeof row.courseOrigin[key]==='string')&&(row.courseOrigin.occurredDate===undefined||typeof row.courseOrigin.occurredDate==='string'))
  }
  function validContactRecord(row){
    return validBackupRecord(row)
      &&(row.avatar===undefined||row.avatar===''||Boolean(avatarSource(row.avatar)))
      &&(row.projectIds===undefined||Array.isArray(row.projectIds)&&row.projectIds.every(id=>typeof id==='string'))
      &&(row.projectRoles===undefined||backupRecord(row.projectRoles)&&Object.values(row.projectRoles).every(backupRecord))
  }
  function validBackupNote(note){
    return validBackupRecord(note)&&['purposes','links','attachments'].every(key=>note[key]===undefined||Array.isArray(note[key])&&note[key].every(value=>typeof value==='string'))&&(note.history===undefined||Array.isArray(note.history)&&note.history.every(entry=>Array.isArray(entry)&&entry.length===2&&entry.every(value=>typeof value==='string')))
  }
  function validProjects(objects){
    if(!objects||typeof objects!=='object'||Array.isArray(objects))return false
    return Object.values(objects).every(obj=>{
      if(!obj||obj.type!==undefined&&(typeof obj.type!=='string'||!obj.type.trim()||obj.type.length>30)||typeof obj.name!=='string'||obj.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(obj.color)||Object.keys(PROJECT_MODULES).some(key=>obj[key]!==undefined&&(!Array.isArray(obj[key])||obj[key].some(row=>!(key==='notes'?validBackupNote(row):key==='costs'?validExpenseRecord(row):validBackupRecord(row))))))return false
      if(obj.stages!==undefined&&(!Array.isArray(obj.stages)||!obj.stages.length||obj.stages.some(stage=>typeof stage!=='string')))return false
      if(obj.chips!==undefined&&(!Array.isArray(obj.chips)||obj.chips.some(chip=>!backupRecord(chip)||typeof chip.label!=='string'||chip.object!==undefined&&typeof chip.object!=='string')))return false
      if(obj.stageNotes!==undefined&&(!Array.isArray(obj.stageNotes)||obj.stageNotes.some(note=>typeof note!=='string')))return false
      if(obj.sections===undefined)return true
      return Array.isArray(obj.sections)&&new Set(obj.sections.map(section=>section?.id)).size===obj.sections.length&&obj.sections.every(section=>{
        if(!section||typeof section.id!=='string'||typeof section.label!=='string'||!['builtin','list','text'].includes(section.kind))return false
        if(section.kind==='builtin'&&!Object.hasOwn(PROJECT_MODULES,section.key))return false
        return section.items===undefined||Array.isArray(section.items)&&section.items.every(item=>item&&typeof item.id==='string'&&typeof item.text==='string')
      })
    })
  }
  function normalizeProjects(){
    Object.values(OBJECTS).forEach(obj=>{
      for(const key of Object.keys(PROJECT_MODULES))if(!Array.isArray(obj[key]))obj[key]=[]
      if(!Array.isArray(obj.stages)||!obj.stages.length)obj.stages=['准备','进行','完成']
      if(!Array.isArray(obj.stageNotes))obj.stageNotes=[]
      if(!Array.isArray(obj.sections))obj.sections=defaultSections()
      obj.type=typeof obj.type==='string'&&obj.type.trim()?obj.type:({ 'mark-course':'course','mark-club':'club','mark-life':'life' }[obj.mark]||'project')
      obj.color=obj.color||({project:'#3a4a93',course:'#3550c8',club:'#0f7480',life:'#167a54'}[obj.type]);obj.mark=obj.mark||projectPreset(obj.type).mark||'mark-project';obj.icon=obj.icon||projectPreset(obj.type).icon||'i-diamond';obj.chips=obj.chips||[]
    })
    if(!OBJECTS[state.object])state.object=Object.keys(OBJECTS)[0]||''
  }
  function availableSections(obj){return (obj.sections||defaultSections()).filter(section=>section.visible!==false&&(section.kind!=='builtin'||enabled(section.key)))}
  function renderProjectDirectory(){
    const entries=Object.entries(OBJECTS),root=$('#object-navigation')
    $('.ws-text b').textContent='我的工作台';$('.ws-text small').textContent=`${entries.length} 个项目 · ${state.courseTables.length} 张课表`
    root.innerHTML=`<div class="rail-head"><span>项目与主题</span><button class="rail-add" type="button" data-project-new aria-label="新建项目"><svg class="icon icon-xs"><use href="#i-plus"/></svg></button></div>${entries.map(([id,obj])=>`<button class="obj-item${state.view==='object'&&state.object===id?' is-active':''}" type="button" data-object="${esc(id)}"><span class="project-nav-dot" style="background:${esc(obj.color||'#3a4a93')}"></span><span>${esc(obj.name)}</span><small>${esc(projectTypeLabel(obj.type))}</small></button>`).join('')}`
    const heading=$('.view[data-panel="objects"] .date-line');heading.textContent=`${entries.length} 个项目与主题`
    $('#object-grid').innerHTML=entries.map(([id,obj])=>{const count=Object.keys(PROJECT_MODULES).filter(enabled).reduce((sum,key)=>sum+obj[key].filter(record=>!record.deleted).length,0);return `<button class="object-card" type="button" data-object="${esc(id)}"><span class="object-mark ${esc(obj.mark)}" style="color:${esc(obj.color||'#3a4a93')}"><svg class="icon"><use href="#${esc(obj.icon)}"/></svg></span><div><span class="object-category">${esc(projectTypeLabel(obj.type))}</span><b>${esc(obj.name)}</b><small>${esc(obj.description||`${projectTypeLabel(obj.type)} · ${availableSections(obj).length} 个栏目`)}${obj.dueDate?` · 截止 ${esc(obj.dueDate)}`:''}</small></div><span class="object-count">${count}<small>条记录</small></span></button>`}).join('')
    const obj=OBJECTS[state.object],tree=$('#plan-tree');if(!obj){tree.replaceChildren();return}
    const old=tree.querySelector('[data-tree]'),expanded=old?old.getAttribute('aria-expanded')!=='false':true
    tree.innerHTML=`<button class="tree-row" type="button" data-tree="project-current" aria-expanded="${expanded}"><svg class="icon icon-sm"><use href="#i-folder${expanded?'-open':''}"/></svg><span>${esc(obj.name)}</span><svg class="icon icon-xs"><use href="#i-chevron-${expanded?'down':'right'}"/></svg></button><div class="tree-kids" data-tree-kids="project-current"${expanded?'':' hidden'}>${obj.stages.map((stage,i)=>`<button class="tree-leaf${i===(state.stages[state.object]||0)?' is-current':''}" type="button" data-object="${esc(state.object)}" data-stage-jump="${i}"><span class="step-dot"></span>${esc(stage)}</button>`).join('')}</div>`
    root.hidden=!enabled('objects');tree.closest('.rail-group').hidden=!enabled('objects')
  }
  function customSectionPanel(section){
    if(section.kind==='text')return `<div class="panel-head"><div><h2>${esc(section.label)}</h2><p>此栏目属于当前项目，可自由记录文字。</p></div></div><form class="form-stack" data-project-text-form="${esc(section.id)}"><label class="field"><span class="sr-only">${esc(section.label)}正文</span><textarea class="input" name="sectionBody" maxlength="10000" rows="10">${esc(section.body||'')}</textarea></label><button class="btn btn-secondary" type="submit">保存文字</button></form>`
    return `<div class="panel-head"><div><h2>${esc(section.label)}</h2><p>自由清单 · ${(section.items||[]).filter(item=>item.done).length}/${(section.items||[]).length} 已勾选</p></div></div><ul class="project-custom-list">${(section.items||[]).map(item=>`<li><label><input type="checkbox" data-project-entry-check="${esc(section.id)}:${esc(item.id)}"${item.done?' checked':''}/><span>${esc(item.text)}</span></label><div class="feature-actions inline-record-actions"><button class="text-btn" type="button" data-project-entry-edit="${esc(section.id)}:${esc(item.id)}">编辑</button><button class="text-btn is-destructive" type="button" data-project-entry-delete="${esc(section.id)}:${esc(item.id)}">删除</button></div></li>`).join('')||'<li class="notes-empty">还没有条目，可以在下方添加。</li>'}</ul><form class="project-entry-form" data-project-list-form="${esc(section.id)}"><input type="hidden" name="entryId"/><label class="field"><span>条目内容</span><input class="input" name="sectionText" maxlength="500" placeholder="输入要记录或核对的内容" required/></label><button class="btn btn-secondary" type="submit">保存条目</button></form>`
  }
  let projectEditing=null,projectSectionsDraft=null
  function openProjectEditor(id=null){
    if(!enabled('objects'))return
    const obj=id?OBJECTS[id]:null;projectEditing={id,obj,signature:obj?JSON.stringify(obj):''}
    const f=$('#project-editor-form');f.reset();f.elements.projectName.value=obj?.name||'';$('#project-type-options').innerHTML=[...new Set([...Object.values(PROJECT_TYPES).map(type=>type.label),...Object.values(OBJECTS).map(obj=>projectTypeLabel(obj.type))])].map(label=>`<option value="${esc(label)}"></option>`).join('');f.elements.projectType.value=projectTypeLabel(obj?.type);f.elements.projectColor.value=obj?.color||'#3a4a93';f.elements.projectIcon.value=['i-diamond','i-book','i-course','i-receipt','i-users','i-layers','i-note','i-calendar'].includes(obj?.icon)?obj.icon:'i-diamond';f.elements.projectDescription.value=obj?.description||'';f.elements.projectDueDate.value=obj?.dueDate||'';f.elements.projectTags.value=(obj?.chips||[]).filter(chip=>!chip.object).map(chip=>chip.label).join('，');f.elements.projectStages.value=obj?obj.stages.map((stage,i)=>`${stage}${obj.stageNotes[i]?` | ${obj.stageNotes[i]}`:''}`).join('\n'):'准备 | 核对要求\n进行 | 跟进下一步\n完成 | 核对结果';$('#project-editor-title').textContent=obj?'编辑项目':'新建项目';$('#project-editor-error').hidden=true;openDrawer('project-editor');$('#drawer-project-editor').scrollTop=0
  }
  function readSectionDraftLabels(){if(!projectSectionsDraft)return;$$('[data-project-section-label]').forEach(input=>{const section=projectSectionsDraft.sections.find(section=>section.id===input.dataset.projectSectionLabel);if(section)section.label=input.value.trim()});$$('[data-project-section-visible]').forEach(input=>{const section=projectSectionsDraft.sections.find(section=>section.id===input.dataset.projectSectionVisible);if(section)section.visible=input.checked})}
  function renderSectionDraft(){
    $('#project-section-list').innerHTML=projectSectionsDraft.sections.map((section,index)=>`<article class="project-section-row"><label class="section-visible"><input type="checkbox" data-project-section-visible="${esc(section.id)}"${section.visible!==false?' checked':''}/><span>显示</span></label><label class="field"><span>${section.kind==='builtin'?`已有功能：${PROJECT_MODULES[section.key]}`:section.kind==='text'?'自由文字':'自定义清单'}</span><input class="input" data-project-section-label="${esc(section.id)}" value="${esc(section.label)}" maxlength="30"/></label><div class="feature-actions"><button class="mini-btn" type="button" data-project-section-move="${esc(section.id)}:-1"${index===0?' disabled':''} aria-label="上移${esc(section.label)}">上移</button><button class="mini-btn" type="button" data-project-section-move="${esc(section.id)}:1"${index===projectSectionsDraft.sections.length-1?' disabled':''} aria-label="下移${esc(section.label)}">下移</button>${section.kind!=='builtin'?`<button class="text-btn is-destructive" type="button" data-project-section-delete="${esc(section.id)}">删除</button>`:''}</div></article>`).join('')
  }
  function openProjectSections(){const obj=OBJECTS[state.object];if(!obj)return;projectSectionsDraft={id:state.object,obj,signature:JSON.stringify(obj),sections:clone(obj.sections||defaultSections())};$('#project-sections-error').hidden=true;$('#project-section-name').value='';renderSectionDraft();openDrawer('project-sections');$('#drawer-project-sections').scrollTop=0}
  function bindProjectTools(){
    document.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||!enabled('objects'))return
      if(button.hasAttribute('data-project-tags')){openProjectEditor(state.object);setTimeout(()=>{if(state.overlay?.id==='drawer-project-editor')$('#project-editor-form').elements.projectTags.focus()},80);return}
      if(button.hasAttribute('data-project-new')){openProjectEditor();return}
      if(button.hasAttribute('data-project-edit')){openProjectEditor(state.object);return}
      if(button.hasAttribute('data-project-sections')){openProjectSections();return}
      if(button.hasAttribute('data-project-section-add')){readSectionDraftLabels();const name=$('#project-section-name').value.trim();if(!name){toast('请填写栏目名称。');return}projectSectionsDraft.sections.push({id:freshId('section'),label:name,kind:$('#project-section-kind').value,visible:true,items:[],body:''});$('#project-section-name').value='';renderSectionDraft();return}
      if(button.dataset.projectSectionMove){readSectionDraftLabels();const [id,step]=button.dataset.projectSectionMove.split(':'),rows=projectSectionsDraft.sections,index=rows.findIndex(row=>row.id===id),target=index+Number(step);if(target>=0&&target<rows.length)[rows[index],rows[target]]=[rows[target],rows[index]];renderSectionDraft();return}
      if(button.dataset.projectSectionDelete){readSectionDraftLabels();projectSectionsDraft.sections=projectSectionsDraft.sections.filter(section=>section.id!==button.dataset.projectSectionDelete);renderSectionDraft();return}
      if(button.hasAttribute('data-project-sections-save')){
        readSectionDraftLabels();const draft=projectSectionsDraft,error=$('#project-sections-error'),fail=text=>{error.textContent=text;error.hidden=false}
        if(!draft||OBJECTS[draft.id]!==draft.obj||JSON.stringify(draft.obj)!==draft.signature){fail('项目内容已变化，请重新打开栏目管理。');return}
        if(draft.sections.some(section=>!section.label)){fail('栏目名称不能为空。');return}
        if(!draft.sections.some(section=>section.visible!==false&&(section.kind!=='builtin'||enabled(section.key)))){fail('请至少显示一个当前可用栏目。');return}
        const snapshot=snapshotBusiness();draft.obj.sections=clone(draft.sections);closeDrawer();refreshAll();undoBusiness(snapshot,'项目栏目已更新');return
      }
      for(const action of ['Edit','Delete'])if(button.dataset[`projectEntry${action}`]){
        const [sectionId,itemId]=button.dataset[`projectEntry${action}`].split(':'),section=OBJECTS[state.object].sections.find(section=>section.id===sectionId),item=section?.items?.find(item=>item.id===itemId);if(!item)return
        if(action==='Edit'){const form=document.querySelector(`[data-project-list-form="${sectionId}"]`);form.elements.entryId.value=item.id;form.elements.sectionText.value=item.text;form.elements.sectionText.focus()}
        else{const snapshot=snapshotBusiness();section.items=section.items.filter(item=>item.id!==itemId);renderObject();undoBusiness(snapshot,'栏目条目已删除')}
        return
      }
    })
    document.addEventListener('change',event=>{if(!event.target.dataset.projectEntryCheck||!enabled('objects'))return;const [sectionId,itemId]=event.target.dataset.projectEntryCheck.split(':'),item=OBJECTS[state.object].sections.find(section=>section.id===sectionId)?.items?.find(item=>item.id===itemId);if(!item)return;const snapshot=snapshotBusiness();item.done=event.target.checked;renderObject();undoBusiness(snapshot,'清单勾选已更新')})
    document.addEventListener('submit',event=>{
      const f=event.target
      if(f.matches('#project-editor-form')){
        event.preventDefault();if(!enabled('objects'))return
        const error=$('#project-editor-error'),fail=text=>{error.textContent=text;error.hidden=false},edit=projectEditing
        if(edit.id&&(OBJECTS[edit.id]!==edit.obj||JSON.stringify(edit.obj)!==edit.signature)){fail('项目已变化，请重新打开编辑。');return}
        const name=f.elements.projectName.value.trim(),stageRows=uniqueSteps(f.elements.projectStages.value).map(line=>{const [label,...notes]=line.split('|');return {label:label.trim(),note:notes.join('|').trim()}})
        if(f.elements.projectType.value.trim().length>30){fail('分类名称最多30个字。');return}
        if(!name||!stageRows.length||stageRows.some(row=>!row.label)||new Set(stageRows.map(row=>row.label)).size!==stageRows.length){fail('请填写名称和至少一个不重复的阶段名称。');return}
        const snapshot=snapshotBusiness(),id=edit.id||freshId('project'),rawType=f.elements.projectType.value.trim(),type=Object.keys(PROJECT_TYPES).find(key=>PROJECT_TYPES[key].label===rawType)||rawType||'project',preset=projectPreset(type),obj=edit.obj||{tasks:[],notes:[],costs:[],members:[],files:[],chips:[],sections:defaultSections()},oldStages=obj.stages||[],newStages=stageRows.map(row=>row.label),oldCurrent=oldStages[state.stages[id]||0]
        const remapStage=index=>{const exact=newStages.indexOf(oldStages[index]);return exact>=0?exact:oldStages.length===newStages.length&&!oldStages.includes(newStages[index])?index:-1}
        const previousStage=state.stages[id]||0
        if(edit.id)featureRows('tasks').filter(row=>row.owner===id).forEach(({item})=>{if(Number.isInteger(item.stage)){const next=remapStage(item.stage);item.stage=next<0?null:next}})
        Object.assign(obj,{name,type,color:f.elements.projectColor.value,icon:f.elements.projectIcon.value,mark:preset.mark,kicker:preset.label,description:f.elements.projectDescription.value.trim(),dueDate:f.elements.projectDueDate.value,stages:newStages,stageNotes:stageRows.map(row=>row.note),chips:[...(obj.chips||[]).filter(chip=>chip.object),...uniqueSteps(f.elements.projectTags.value.replace(/[,，]/g,'\n')).map(label=>({label}))]})
        OBJECTS[id]=obj;state.stages[id]=Math.max(0,edit.id?remapStage(previousStage):0);state.object=id;closeDrawer();refreshAll();setView('object');undoBusiness(snapshot,edit.id?'项目资料已更新':'新项目已创建');return
      }
      if(f.matches('[data-project-list-form],[data-project-text-form]')){
        event.preventDefault();if(!enabled('objects'))return;const sectionId=f.dataset.projectListForm||f.dataset.projectTextForm,section=availableSections(OBJECTS[state.object]).find(section=>section.id===sectionId);if(!section)return;const snapshot=snapshotBusiness()
        if(section.kind==='text')section.body=f.elements.sectionBody.value
        else{const text=f.elements.sectionText.value.trim();if(!text)return;const item=section.items.find(item=>item.id===f.elements.entryId.value);if(item)item.text=text;else section.items.push({id:freshId('entry'),text,done:false})}
        renderObject();undoBusiness(snapshot,'项目栏目内容已保存')
      }
    })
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
    $('#stage-note').innerHTML = `<b>${esc(obj.stages[stage]||'未设阶段')}</b> · ${esc(obj.stageNotes[stage]||'暂无阶段说明')}`
  }

  function renderPanels(obj) {
    const sections=availableSections(obj),renderers={tasks:panelTasks,notes:panelNotes,costs:panelCosts,members:panelMembers,files:panelFiles}
    $('#obj-tabs').innerHTML=sections.map(section=>`<button class="obj-tab" type="button" role="tab" id="project-tab-${esc(section.id)}" data-tab="${esc(section.id)}" aria-controls="project-panel-${esc(section.id)}" aria-selected="false" tabindex="-1">${esc(section.label)}<span>${section.kind==='builtin'?(section.key==='members'?projectContacts(state.object):obj[section.key]).length:section.kind==='list'?(section.items||[]).length:''}</span></button>`).join('')
    $('.obj-panels').innerHTML=sections.map(section=>`<section class="obj-panel" id="project-panel-${esc(section.id)}" data-obj-panel="${esc(section.id)}" role="tabpanel" aria-labelledby="project-tab-${esc(section.id)}" hidden>${section.kind==='builtin'?renderers[section.key](obj):customSectionPanel(section)}</section>`).join('')||'<p class="notes-empty">当前没有可显示栏目，可在管理栏目中调整。</p>'
    sections.filter(section=>section.kind==='builtin').forEach(section=>{const heading=document.getElementById(`project-panel-${section.id}`)?.querySelector('h2');if(heading?.firstChild?.nodeType===3)heading.firstChild.textContent=section.label+' '})
    for(const section of sections.filter(section=>section.kind==='builtin')){
      const panel=document.getElementById(`project-panel-${section.id}`),kind=section.key
      const selectors={members:'.member-list>li',files:'.file-list>li'}
      if(selectors[kind]){
        const records=kind==='members'?projectContacts(state.object).map(row=>row.item):obj[kind]
        $$(selectors[kind],panel).forEach((node,index)=>{
          const item=records[index];if(!item)return
          const id=esc(item.itemId||item.id)
          node.insertAdjacentHTML('beforeend',`<div class="project-record-actions">${iconAction('i-edit','编辑',`data-project-record="${id}" data-record-kind="${kind}"`)}${kind==='members'?iconAction('i-close','移出项目',`data-project-record-delete="${id}" data-record-kind="${kind}"`,'is-destructive'):iconAction('i-trash','删除附件条目',`data-project-record-delete="${id}" data-record-kind="${kind}"`,'is-destructive')}</div>`)
        })
      }
      if(kind==='members')$('.panel-head',panel)?.insertAdjacentHTML('beforeend','<button class="mini-btn" type="button" data-project-record-new="members">添加联系人</button>')
    }
    setObjTab(state.objTab)
  }

  function renderObject() {
    renderProjectDirectory()
    const obj = OBJECTS[state.object]
    if (!obj) return
    const mark = $('.obj-top .object-mark')
    mark.className = `object-mark ${obj.mark}`
    mark.innerHTML = `<svg class="icon"><use href="#${obj.icon}"/></svg>`
    $('#obj-title').textContent = obj.name
    $('#project-description').textContent=obj.description||''
    mark.style.color=obj.color||''
    $('.obj-hero').style.setProperty('--project-accent',obj.color||'#3a4a93')
    $('.obj-heading .date-line').textContent = projectTypeLabel(obj.type)
    $('.obj-heading .chips').innerHTML = obj.chips.map(chip => chip.object
      ? `<button class="chip chip-link" type="button" data-object="${esc(chip.object)}"><svg class="icon icon-xs"><use href="#i-link"/></svg>${esc(chip.label)}</button>`
      : `<span class="chip">${esc(chip.label)}</span>`).join('')
    if(obj.dueDate)$('.obj-heading .chips').insertAdjacentHTML('beforeend',`<span class="chip">截止 ${esc(obj.dueDate)}</span>`)
    $('.obj-heading .chips').insertAdjacentHTML('beforeend','<button class="text-btn" type="button" data-project-tags>编辑标签</button>')
    renderStages(obj)
    renderPanels(obj)
    updateArchiveUI()
    if (state.view === 'object' || state.view === 'objects') {
      $('#crumb-view').textContent = state.view === 'object' ? obj.name : '对象'
    }
  }

  function openObject(id) {
    if(!enabled('objects'))return
    if (!OBJECTS[id]) return
    state.object = id
    state.objTab = 'tasks'
    renderObject()
    setView('object')
  }

  function setObjTab(tab) {
    const visible=OBJECTS[state.object]?availableSections(OBJECTS[state.object]):[];if(!visible.some(section=>section.id===tab))tab=visible[0]?.id||''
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
    const tasks=OBJECTS.contest?.tasks||state.standalone.tasks
    if (tasks.some(task => task.text === '周五补问王老师节点板')) {
      addBot('<p>周五补问已经在「结构设计竞赛」的事项里了。要不要改成别的频率？</p>')
      return
    }
    tasks.unshift({ id:freshId('task'),text: '周五补问王老师节点板', meta: '周五 · 课后补问', tag: '补问', tagOn: true, done: false, when: '周五' })
    if (state.object === 'contest'&&OBJECTS.contest) renderPanels(OBJECTS.contest)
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

  const assistantItemDrafts = new WeakMap()

  function ask(text) {
    const value = String(text || '').trim()
    if (!value) return
    addUser(value)
    $('#ask-input').value = ''
    const normalized = value.replace(/\s/g, '')
    const itemDraft=value.match(/^(?:新建|记下)事项[：:\s]+(.+?)(?:\s+截止\s*(\d{4}-\d{2}-\d{2}))?$/)
    if(itemDraft&&enabled('tasks')){
      const command=JeeWeaveCommands.format('create',{title:itemDraft[1],due:itemDraft[2]||''})
      const reply=addBot(`<p>已整理出事项草稿：${esc(itemDraft[1])}${itemDraft[2]?`，截止 ${esc(itemDraft[2])}`:'，截止日期待补充'}。</p><button class="mini-btn" type="button" data-assistant-item-draft>核对事项草稿</button>`)
      assistantItemDrafts.set($('[data-assistant-item-draft]',reply),command)
    }
    else if (/再往后|再推|往后挪|半小时/.test(normalized) && /建模/.test(normalized)) respondMoveMore()
    else if (/挪|改到|改一下|换到|调到|改回/.test(normalized) && /建模/.test(normalized)) respondMove(value)
    else if (/留|空着|别排满/.test(normalized)) respondBlank()
    else if (/补问/.test(normalized) && /王老师/.test(normalized)) respondTeacherFollowup()
    else if (/王老师|下课/.test(normalized) && /提醒|问/.test(normalized)) respondTeacher()
    else if (/报名表|打印/.test(normalized) && /提醒|交|截止|打印/.test(normalized)) respondDeadline()
    else respondFallback()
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
    drawer.classList.toggle('drawer-centered',['item','record','course','occurrence','project-editor','project-sections'].includes(name))
    if (['course-settings','course','occurrence','course-io','school'].includes(name)&&!enabled('courses'))return
    if (name === 'capture' && !enabled('inbox')) return
    if (state.overlay === drawer && drawer.classList.contains('is-open')) return
    const returnFocus = state.overlay?.contains(trigger || document.activeElement) ? state.lastFocus : trigger || document.activeElement
    closeAssistant(false)
    closeDrawer(true)
    if (name === 'capture' && state.view !== 'inbox') {
      setView('inbox')
      state.lastFocus = returnFocus?.getClientRects().length ? returnFocus : $('[data-panel="inbox"] [data-open="capture"]')
    } else {
      state.lastFocus = returnFocus
    }
    drawer.style.removeProperty('pointer-events')
    drawer.hidden = false
    requestAnimationFrame(() => { if (state.overlay === drawer && !drawer.hidden) drawer.classList.add('is-open') })
    lockOverlay(true, drawer)
    if (name === 'capture') setSource(state.captureSource)
    if(name==='mobile-menu')renderMobileMenu()
    if (name === 'plugins') renderFeatureManager()
    if (name === 'school') renderSchoolPreview()
    if (name === 'course-settings') {renderCourseSettings();drawer.scrollTop=0}
    if(name==='settings'){renderSystemSettings();setWorkspaceConfirmation('');syncWorkspaceStatus()}
    if(name==='attachments'){ if(!enabled('files')){closeDrawer(true);return}; $('#attachment-object').innerHTML=objectOptions(isRecordPage()?'':state.object);$('#attachment-object').value=isRecordPage()?'':state.object;renderAttachmentList() }
    if (name === 'notes') renderNotesManager()
    if(name==='review'){reviewPage=0;renderReview();drawer.scrollTop=0}
    if(name==='templates'){renderTemplateManager();drawer.scrollTop=0}
    const focusTarget = name === 'capture' ? drawer.querySelector('[data-source]') : drawer.querySelector('[data-close]')
    setTimeout(() => { if (state.overlay === drawer && !drawer.hidden) focusTarget?.focus({ preventScroll: true }) }, 60)
  }

  function closeDrawer(immediate = false) {
    backupReadVersion++
    state.pendingBackup = null
    const drawer = state.overlay?.classList?.contains('drawer') ? state.overlay : $('.drawer.is-open')
    if (!drawer) return
    if(drawer.id==='drawer-file-preview')closeFilePreview()
    if(drawer.id==='drawer-item-command'&&itemCommandPreview){commandHost.discard(itemCommandPreview);itemCommandPreview=null}
    if(drawer.id==='drawer-expense-import')resetExpenseImport()
    if(drawer.id==='drawer-settings')setWorkspaceConfirmation('')
    if (drawer.id === 'drawer-capture') cancelCapture()
    drawer.style.pointerEvents = 'none'
    drawer.classList.remove('is-open')
    lockOverlay(false)
    const finish = () => { if (state.overlay !== drawer && !drawer.classList.contains('is-open')) drawer.hidden = true }
    if (immediate || reduced) finish()
    else setTimeout(finish, 220)
    if (state.lastFocus && document.contains(state.lastFocus)) {
      state.lastFocus.focus({ preventScroll: true })
      state.lastFocus = null
    }
  }

  function isAssistantOverlay() {
    return matchMedia('(max-width: 1023px)').matches
  }

  function syncAssistantVisibility() {
    const assist = $('#assistant')
    const docked = !isAssistantOverlay() && state.assistMode === 'dock'
    const visible = enabled('assistant') && (docked ? !document.body.classList.contains('assist-dock-closed') : assist.classList.contains('is-open'))
    assist.inert = !visible
    $$('[data-assistant-open]').forEach(button => button.setAttribute('aria-expanded', String(visible)))
    if(state.view==='courses'&&!isAssistantOverlay())queueBoardFit()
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
    syncAssistantVisibility()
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
    if (!enabled('assistant')) return
    const assist = $('#assistant')
    if (!assist.contains(document.activeElement)) state.assistantTrigger = document.activeElement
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
    syncAssistantVisibility()
    setTimeout(() => { if (assist.classList.contains('is-open')) $('#ask-input').focus({ preventScroll: true }) }, 60)
  }

  function closeAssistant(restoreFocus = true, collapseDock = false) {

    const assist = $('#assistant')
    const overlay = isAssistantOverlay()
    const wasVisible = !assist.inert
    if (collapseDock && !overlay && state.assistMode === 'dock') document.body.classList.add('assist-dock-closed')
    assist.classList.remove('is-open')
    document.body.classList.remove('assist-float-open')
    if (state.overlay === assist) lockOverlay(false)
    syncAssistantVisibility()
    if (restoreFocus && wasVisible && assist.inert) {
      const trigger = state.assistantTrigger
      const fallback = isAssistantOverlay() ? $('.mobile-launch') : $('.fn-rail [data-assistant-open]')
      const target = trigger?.getClientRects().length && !trigger.closest('#drawer-mobile-menu') ? trigger : fallback
      target?.focus({ preventScroll: true })
    }
  }

  function toggleProjects() {
    const closed = document.body.classList.toggle('proj-closed')
    $$('[data-toggle-projects]').forEach(button => {
      button.setAttribute('aria-expanded', String(!closed))
    })
    const next = closed ? $('.proj-reopen') : $('.ws-collapse')
    next?.focus({ preventScroll: true })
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

  function cancelCapture() {
    const run = $('#capture-run')
    run.disabled = false
    run.classList.remove('is-loading')
    $('#sample').classList.remove('is-reading')
    run.textContent = '生成草稿'
  }

  function setSource(key) {
    if (!SOURCES[key]) return
    cancelCapture()
    state.captureSource = key
    setExtractType('all')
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
    const run = $('#capture-run')
    run.classList.remove('is-loading')
    run.disabled = false
    run.textContent = '生成草稿'
  }

  function captureItems(){const text=$('#capture-custom').value.trim();return text?text.split(/\n+/).map(line=>line.trim()).filter(Boolean).slice(0,100).map(text=>({text,type:$('#capture-custom-type').value,due:'时间待确认'})):SOURCES[state.captureSource].items}

  function availableExtractItems() {
    return captureItems().map((item,index)=>({item,index}))
      .filter(({item})=>enabled(({task:'tasks',note:'notes',cost:'costs',milestone:'tasks'})[item.type]))
  }

  function selectedExtractItems(items) {
    return items.filter(({index})=>state.extractChecked.has(index))
      .map(entry=>({...entry,text:(state.extractEdits.get(entry.index)??entry.item.text).trim()}))
      .filter(({text})=>text)
  }

  function syncExtractSelection(items=availableExtractItems()){
    const selected=$('#extract-selected')
    const label=`已选 ${selectedExtractItems(items).length} 条`
    if(selected.textContent!==label)selected.textContent=label
  }

  function setExtractType(type) {
    state.typeFilter = type
    $$('#capture-types .chip').forEach(chip=>{
      const active=chip.dataset.type===type
      chip.classList.toggle('is-on',active)
      chip.setAttribute('aria-pressed',String(active))
    })
  }

  function renderExtract() {
    const list = $('#extract-list')
    const items = availableExtractItems()
    const types = new Set(items.map(({item})=>item.type))
    const entries = items.filter(({item})=>state.typeFilter==='all'||item.type===state.typeFilter)
    $('#extract-count').textContent = items.length
    $('#capture-type-filter').hidden = types.size<2
    $$('#capture-types .chip').forEach(chip=>chip.hidden=chip.dataset.type!=='all'&&!types.has(chip.dataset.type))
    syncExtractSelection(items)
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
          <input class="extract-input" data-extract-text="${index}" type="text" maxlength="10000" value="${esc(text)}" aria-label="提取内容，可以直接修改" />
          <small>${esc(item.due)} · 来源：${SOURCE_LABEL[state.captureSource]}</small>
        </div>
        <span class="chip chip-xs">${TYPE_LABEL[item.type]}</span>
      </li>`
    }).join('')
  }

  function runExtract() {
    const run = $('#capture-run')
    if (run.classList.contains('is-loading')) return
    if($('#capture-custom').value.trim().split(/\n+/).filter(line=>line.trim()).length>100){toast('每次最多整理100条，请分批收进来。');return}
    $('#extract').hidden = true
    setExtractType('all')
    state.extractChecked = new Set(captureItems().map((_, index) => index))
    state.extractEdits = new Map()
    run.innerHTML = '<svg class="icon icon-sm"><use href="#i-spark"/></svg>重新整理'
    $('#extract').hidden = false
    renderExtract()
  }

  function acceptExtract() {
    if (!enabled('inbox')) return
    if ($('#extract').hidden || $('#capture-run').disabled) { toast('请先整理并核对草稿。'); return }
    const source = SOURCES[state.captureSource]
    const customText = $('#capture-custom').value.trim()
    const selected = selectedExtractItems(availableExtractItems())
    if (!selected.length) {
      toast('先勾选至少一条再收进来。')
      return
    }
    const existing = new Set(state.inbox.map(entry => entry.text))
    const follow = state.captureSource === 'web' && state.followPage
    const additions = selected
      .filter(entry => {
        if (existing.has(entry.text)) return false
        existing.add(entry.text)
        return true
      })
      .map((entry, index) => ({
        id: `cap-${Date.now()}-${index}`,
        source: state.captureSource,
        text: entry.text,
        sourceText: customText || source.text,
        meta: `${SOURCE_LABEL[state.captureSource]} · ${entry.item.due}${follow ? ' · 持续关注' : ''}`,
        type: entry.item.type
      }))
    const skipped = selected.length - additions.length
    if (!additions.length) {
      toast('这些内容已经在收件箱里，没有重复加入。')
      return
    }
    const snapshot=snapshotBusiness()
    state.inbox.unshift(...additions)
    const costItem = !customText&&state.captureSource==='photo'&&additions.find(entry => entry.type === 'cost')
    const amountMatch = costItem?.text?.normalize('NFKC').match(/^(.*?[^\s\d.,+-])\s*:?\s*(\d+(?:\.\d{1,2})?)\s*元(?:\/队)?\s*[。!]?$/)
    const amount = amountMatch ? Number(amountMatch[2]) : NaN
    const costSaved = Number.isFinite(amount) && amount>0 && amount<=999999
    if (costItem) costItem.meta = `拍照 · ${costSaved ? yuan(Math.round(amount*100)) : '金额待核对'}`
    if (costSaved) {
      const costs=OBJECTS.contest?.costs||state.standalone.costs
      costs.push({id:freshId('cost'),name:amountMatch[1].trim().slice(0,120),meta:'来自拍照整理',occurredAt:localTimestamp(),kind:'材料',amount})
      if (state.object === 'contest'&&OBJECTS.contest) renderPanels(OBJECTS.contest)
    }
    state.extractEdits = new Map()
    renderInbox()
    renderToday()
    closeDrawer()
    const costStatus=costSaved?(OBJECTS.contest?'，费用已记到项目':'，费用已记入费用清单'):costItem?'，待核对的金额已保留为收件':''
    toast(`${additions.length} 条已进收件箱${skipped ? ` · ${skipped} 条已存在` : ''}${costStatus}${follow ? ' · 网页持续关注中' : ''}`,{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll()}})
  }

  // ---------- account center ----------

  const ACCOUNT_TABS = [
    { id: 'profile', label: '个人信息', icon: 'i-users' },
    { id: 'security', label: '账号安全', icon: 'i-lock' },
    { id: 'devices', label: '设备与同步', icon: 'i-monitor' },
    { id: 'data', label: '数据与备份', icon: 'i-download' }
  ]

  const avatarText = () => state.loggedIn ? (state.profile.name || '王').slice(0, 1) : '访'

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
      ? '<div class="field-row"><label class="field"><span>昵称</span><input class="input" name="name" type="text" maxlength="20" placeholder="比如：王同学" required /></label><label class="field"><span>学校</span><input class="input" name="school" type="text" maxlength="30" value="中国原神大学" /></label></div>'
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
        <label class="field"><span>邮箱</span><input class="input" name="email" type="email" maxlength="60" value="${register ? '' : 'wang@example.com'}" placeholder="you@example.com" required /></label>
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
        <span class="acct-avatar">${esc((p.name || '王').slice(0, 1))}</span>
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
          <p class="form-hint">演示中会立刻退出登录并清空账号信息；业务数据仍保存在本机，不随模拟账号删除。</p>
          <div class="drawer-actions"><button class="btn btn-danger is-destructive" type="button" data-acct-delete-confirm>确认删除演示账号</button><button class="btn btn-secondary" type="button" data-acct-delete-cancel>取消</button></div>
        </div>`
    }
    return `<div class="acct-card">
        <div class="acct-card-head"><div><h3>本页数据</h3><p class="form-hint">账号数据与业务数据分开；备份只包含业务内容。</p></div><span class="chip chip-xs">本机自动保存</span></div>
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
        <div class="acct-card-head"><div><h3>删除账号</h3><p class="form-hint">删除演示账号信息并退出登录；不会删除业务数据。</p></div><button class="btn btn-ghost is-destructive" type="button" data-acct-delete>删除账号</button></div>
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
    setTimeout(() => { if (!layer.hidden && state.overlay === layer) layer.querySelector('[data-account-close]')?.focus({ preventScroll: true }) }, 40)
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

  function loginAccount(form) {
    const email = form.email.value.trim()
    const password = form.password.value
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAcctError('请填写有效的邮箱地址。'); return }
    if (password.length < 6) { showAcctError('密码至少 6 位。演示账号已预填。'); return }
    state.loggedIn = true
    state.synced = true
    state.profile.email = email
    if (email === 'wang@example.com') {
      state.profile.name = '王同学'
      state.profile.bio = '把课程、竞赛和随记放在同一个工作台里。'
    } else {
      state.profile.name = email.split('@')[0] || '几微用户'
    }
    state.acctMode = 'profile'
    state.acctTab = 'profile'
    updateAccountUI()
    renderAccount()
    toast(`已登录 ${state.profile.name} · 演示数据没有上传`)
  }

  function registerAccount(form) {
    const name = form.name.value.trim()
    const email = form.email.value.trim()
    const password = form.password.value
    const confirm = form.confirm.value
    if (!name) { showAcctError('请填写昵称。'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAcctError('请填写有效的邮箱地址。'); return }
    if (password.length < 6) { showAcctError('密码至少 6 位。'); return }
    if (password !== confirm) { showAcctError('两次输入的密码不一致。'); return }
    if (!form.agree.checked) { showAcctError('请先确认这是静态演示。'); return }
    state.profile = {
      ...defaultProfile(), name, email,
      school: form.school.value.trim() || '南京邮电大学',
      bio: '刚刚创建的演示账号；再次刷新即可回到示例。'
    }
    state.loggedIn = true
    state.synced = false
    state.acctMode = 'profile'
    state.acctTab = 'profile'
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

  function syncNow() {
    if (!state.loggedIn) {
      toast('先登录演示账号，再查看同步过程。')
      return
    }
    state.synced = true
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
    $$('[data-plugin-led]').forEach(led => {
      led.classList.toggle('is-on', Boolean(state.plugins[led.dataset.pluginLed]))
    })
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

  // ---------- shared data ----------

  function normalizeNotes() {
    normalizeProjects()
    RECORD_KINDS.forEach(kind=>(state.standalone[kind]||[]).forEach(item=>{if(!item.id)item.id=freshId(kind)}))
    Object.entries(OBJECTS).forEach(([owner,obj])=>['tasks','members','files','costs'].forEach(kind=>(obj[kind]||[]).forEach((item,i)=>{if(!item.id)item.id=`legacy-${owner}-${kind}-${i}`})))
    Object.entries(OBJECTS).forEach(([owner,obj])=>refreshSampleRecords(owner,obj))
    consolidateSampleContacts()
    for(const obj of [state.standalone,...Object.values(OBJECTS)]){
      for(const item of obj.files){
        if(item.name==='节点板说明（示例）.pdf'&&item.meta==='示例附件 · 仅元数据'&&item.size==='128 KB'){
          Object.assign(item,sampleAttachmentRecord('jointGuide'))
        }
      }
    }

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
      courseConfig: state.courseConfig, periods: PERIODS, courseWeek:state.courseWeek,
      courseTables:state.courseTables,activeCourseTableId:state.activeCourseTableId,
      standalone: state.standalone,
      taskTemplates:state.taskTemplates,tools:state.tools,
      stages: state.stages,share:[...state.share],archived:[...state.archived],alarms:[...state.alarms]
    })
  }

  function restoreBusiness(snapshot, adjustFocus=true) {
    restoreCourseTables(snapshot)
    state.blocks = clone(snapshot.blocks)
    state.extraItems = clone(snapshot.extraItems)
    state.inbox = clone(snapshot.inbox)
    state.standalone = {tasks:[],notes:[],costs:[],members:[],files:[],belongings:[],...clone(snapshot.standalone || {})}
    state.taskTemplates=clone(snapshot.taskTemplates||DEFAULT_TASK_TEMPLATES)
    const oldMinutes=state.tools.focusMinutes;state.tools=clone(snapshot.tools||{focusMinutes:25,references:[]});if(adjustFocus&&oldMinutes!==state.tools.focusMinutes){pauseFocus();focusSession.remaining=state.tools.focusMinutes*60;focusSession.status='idle'}
    state.stages = clone(snapshot.stages)
    state.share=new Set(snapshot.share||[]);state.archived=new Set(snapshot.archived||[]);state.alarms=new Set(snapshot.alarms||[])
    Object.keys(OBJECTS).forEach(key => { delete OBJECTS[key] })
    Object.assign(OBJECTS, clone(snapshot.objects))
    normalizeNotes()
  }

  function refreshAll() {
    renderInbox()
    renderToday()
    renderObject()
    renderCourses()
    renderCalendar()
    updateAccountUI()
    if(isRecordPage())renderCollection()
    if(state.view==='expense-analysis')renderExpenseAnalysisPage()
    if(state.view==='map')renderFeatureIndex()
    if(state.view==='extension'&&enabled(extensionKind))renderExtension()
    if(!$('#drawer-review').hidden)renderReview()
    if ($('#drawer-notes') && !$('#drawer-notes').hidden) renderNotesManager()
    if ($('#drawer-import') && !$('#drawer-import').hidden && state.pendingBackup) renderBackupPreview(state.pendingBackup.parsed)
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
        <button class="btn btn-secondary" type="button" data-note-md-all><svg class="icon icon-sm"><use href="#i-download"/></svg>导出 Markdown</button>
      </div>
      ${entries.length ? `<ul class="notes-list">${entries.map(({ note, objectId, objectName }) => `<li class="note-row" data-note-row="${note.id}">
        <div class="note-row-main">
          <div class="note-row-head"><span class="src ${note.src || 'src-amber'}">${esc(note.kicker || '笔记')}</span><span>${esc(note.meta || '')}</span></div>
          <h3>${esc(note.title)}</h3><p>${esc(note.body)}</p>
          <div class="note-row-meta"><button class="chip chip-link" type="button" data-note-object="${objectId}">${esc(objectName)}</button>${(note.purposes || []).map(purpose => `<span class="chip chip-xs">${esc(purpose)}</span>`).join('')}</div>
        </div>
        <div class="note-row-actions">
          ${state.noteShow === 'deleted'
            ? `<button class="mini-btn" type="button" data-note-restore="${note.id}">恢复</button><button class="mini-btn is-destructive" type="button" data-note-purge="${note.id}">彻底删除</button>`
            : state.noteShow === 'archived'
              ? `<button class="mini-btn" type="button" data-note-unarchive="${note.id}">取消归档</button><button class="mini-btn" type="button" data-note-recycle="${note.id}">移到回收站</button>`
              : `<button class="mini-primary" type="button" data-note-open="${note.id}">打开</button><button class="mini-btn" type="button" data-note-archive="${note.id}">归档</button><button class="mini-btn" type="button" data-note-recycle="${note.id}">回收站</button>`}
          <button class="mini-btn" type="button" data-note-md="${note.id}">Markdown</button>
        </div>
      </li>`).join('')}</ul>` : `<p class="notes-empty">${query ? '没有找到匹配的笔记。' : state.noteShow === 'deleted' ? '回收站是空的。' : state.noteShow === 'archived' ? '还没有归档的笔记。' : '还没有笔记，去对象页写一条。'}</p>`}`
  }

  function openNotesManager(trigger) {
    if(!enabled('notes'))return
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
      courseConfig: state.courseConfig, periods: PERIODS, courseWeek:state.courseWeek,
      courseTables:state.courseTables,activeCourseTableId:state.activeCourseTableId,
        standalone: state.standalone,
      taskTemplates:state.taskTemplates,tools:state.tools,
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

  function validateBackup(parsed) {
    let problem = ''
    if(!backupRecord(parsed)||!backupRecord(parsed.data))return '备份容器格式错误，未导入。'
    if(parsed.version!==undefined&&parsed.version!==1)return '备份版本暂不支持，未导入。'
    if (!problem && (parsed?.format !== 'jeeweave-concept-backup' || !parsed.data)) problem = '这不是几微概念版的备份文件。'
    if (!problem && (!Array.isArray(parsed.data.blocks) || typeof parsed.data.objects !== 'object' || !parsed.data.objects)) problem = '备份缺少事项或对象数据。'
    if(!problem&&['blocks','extraItems','inbox','courses'].some(key=>parsed.data[key]!==undefined&&(!Array.isArray(parsed.data[key])||parsed.data[key].some(item=>!validBackupRecord(item)))))problem='备份记录列表格式错误，未导入。'
    if(!problem&&['stages','occurrenceEdits'].some(key=>parsed.data[key]!==undefined&&(!parsed.data[key]||typeof parsed.data[key]!=='object'||Array.isArray(parsed.data[key]))))problem='备份状态格式错误，未导入。'
    if(!problem&&parsed.data.stages&&Object.values(parsed.data.stages).some(value=>!Number.isInteger(value)||value<0))problem='备份阶段状态格式错误，未导入。'
    if(!problem&&['share','archived','alarms'].some(key=>parsed.data[key]!==undefined&&(!Array.isArray(parsed.data[key])||parsed.data[key].some(value=>typeof value!=='string'))))problem='备份共享或归档格式错误，未导入。'
    if (!problem && parsed.data.standalone !== undefined) {
      const loose=parsed.data.standalone
      if (!loose || typeof loose!=='object' || Array.isArray(loose) || RECORD_KINDS.some(key=>loose[key]!==undefined&&(!Array.isArray(loose[key])||loose[key].some(item=>!(key==='notes'?validBackupNote(item):key==='costs'?validExpenseRecord(item):validBackupRecord(item)))))) problem='独立记录格式错误，未导入。'
    }
    if(!problem&&parsed.data.tools!==undefined&&!validTools(parsed.data.tools))problem='独立工具数据格式错误，未导入。'
    if(!problem&&!validProjects(parsed.data.objects))problem='项目或自定义栏目格式错误，未导入。'
    if(!problem&&[parsed.data.standalone,...Object.values(parsed.data.objects)].some(group=>(group?.members||[]).some(row=>!validContactRecord(row))))problem='联系人项目或头像格式错误，未导入。'
    if(!problem&&!validLifeExtras(parsed.data))problem='事项清单、凭证或物品状态格式错误，未导入。'
    if(!problem&&parsed.data.taskTemplates!==undefined&&(!Array.isArray(parsed.data.taskTemplates)||parsed.data.taskTemplates.some(t=>!t||typeof t.id!=='string'||typeof t.name!=='string'||!Array.isArray(t.steps)||t.steps.some(step=>typeof step!=='string'))||new Set(parsed.data.taskTemplates.map(t=>t.id)).size!==parsed.data.taskTemplates.length))problem='模板格式错误，未导入。'
    if(!problem&&parsed.data.courseTables!==undefined&&!validCourseTables(parsed.data.courseTables,parsed.data.activeCourseTableId))problem='多课表数据无效，未导入。'
    if(!problem&&parsed.data.courseConfig!==undefined&&!validCourseConfig(parsed.data.courseConfig))problem='课表设置格式错误，未导入。'
    if(!problem&&parsed.data.periods!==undefined&&(!Array.isArray(parsed.data.periods)||!validPeriods(parsed.data.periods)))problem='作息格式错误，未导入。'
    if(!problem&&parsed.data.courseTables===undefined){const legacy={id:'legacy',config:{...DEFAULT_COURSE_CONFIG,...parsed.data.courseConfig},courses:parsed.data.courses||seedCourses(),periods:parsed.data.periods||DEFAULT_PERIODS,occurrenceEdits:parsed.data.occurrenceEdits||{},week:parsed.data.courseWeek||0};if(!validCourseTables([legacy],'legacy'))problem='旧版课表格式错误，未导入。'}
    return problem
  }

  let backupReadVersion = 0
  async function handleBackupFile(file) {
    if (assignmentDemo || !file) return
    const readVersion = ++backupReadVersion
    state.pendingBackup = null
    if (file.size > 4 * 1024 * 1024) {
      toast('备份文件超过 4 MB，概念版不读取。')
      return
    }
    let raw
    try {
      raw = localStorage.getItem(LOCAL_KEY)
    } catch {
      toast('无法读取本机存档，请检查浏览器存储后重试。')
      return
    }
    let parsed = null
    let problem = ''
    try {
      parsed = JSON.parse(await file.text())
    } catch (error) {
      problem = '文件不是有效的 JSON。'
    }
    if (readVersion !== backupReadVersion) return
    if (!problem) problem = validateBackup(parsed)
    if (problem) {
      state.pendingBackup = null
      $('#import-body').innerHTML = `<p class="form-error">${esc(problem)}</p><div class="drawer-actions"><button class="btn btn-secondary" type="button" data-close>关闭</button></div>`
      openDrawer('import')
      return
    }
    renderBackupPreview(parsed)
    openDrawer('import')
    state.pendingBackup = {parsed,raw}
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
    const pending = state.pendingBackup
    if (!pending) return
    const {parsed,raw} = pending
    state.pendingBackup = null
    try {
      const current=localStorage.getItem(LOCAL_KEY)
      if(current!==raw){
        closeDrawer(true)
        toast('本机存档已在另一页面更改，请刷新后重新导入。')
        return
      }
    } catch {
      closeDrawer(true)
      toast('无法读取本机存档，请检查浏览器存储后重试。')
      return
    }
    const snapshot = snapshotBusiness()
    const selected = state.object
    const data = parsed.data
    let saved
    try {
      restoreBusiness({...data,extraItems:data.extraItems||[],inbox:data.inbox||[],stages:{contest:2,mechanics:2,club:1,life:1,...data.stages}},false)
      refreshAll()
      saved=serializeWorkspace()
      if (localStorage.getItem(LOCAL_KEY)!==raw) throw new Error('workspace changed')
      localStorage.setItem(LOCAL_KEY,saved)
    } catch {
      state.object=selected
      restoreBusiness(snapshot,false)
      closeDrawer(true)
      refreshAll()
      storageStatus('备份未写入本机，已保留导入前的数据。',true)
      toast('备份恢复失败，已保留导入前的数据。请检查备份后重试。')
      return
    }
    pauseFocus()
    Object.assign(focusSession,{remaining:state.tools.focusMinutes*60,status:'idle'})
    if(state.view==='extension'&&extensionKind==='focus')renderExtension()
    localBlocked=false;localSignature=saved
    storageStatus('备份已恢复到本机')
    closeDrawer()
    toast('备份已恢复', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('已回到导入前的数据') } })
  }

  let workspaceConfirmation = null
  function syncWorkspaceStatus(){
    $('#workspace-data-status').textContent=$('#local-save-status').textContent
  }

  function setWorkspaceConfirmation(mode){
    workspaceConfirmation=null
    const box=$('#workspace-confirm')
    box.hidden=true
    if(assignmentDemo||!['clear','reset'].includes(mode))return
    try {
      const raw=localStorage.getItem(LOCAL_KEY)
      if(localSignature&&raw!==localSignature){toast('本机数据已在另一页面更改，请刷新后重试。');return}
      workspaceConfirmation={mode,raw}
    } catch(error) {toast('无法读取本机存档，请先导出当前备份。');return}
    box.hidden=false
    $('#workspace-confirm-message').textContent=mode==='clear'
      ? '将清空此浏览器中的记录、课程和项目。建议先导出备份。'
      : '将用虚构示例替换此浏览器中的记录、课程和项目。建议先导出备份。'
    $('[data-workspace-confirm]').textContent=mode==='clear'?'确认清空':'确认恢复示例'
    $('[data-workspace-cancel]').focus({preventScroll:true})
  }

  function replaceWorkspace(){
    if(!workspaceConfirmation)return
    const {mode,raw}=workspaceConfirmation,example=mode==='reset', before=snapshotBusiness(), selected=state.object
    try {
      if(localStorage.getItem(LOCAL_KEY)!==raw){setWorkspaceConfirmation('');toast('本机数据已变化，请刷新后重试。');return}
      restoreBusiness({
        blocks:example?SEED_BLOCKS:[],extraItems:[],inbox:example?SEED_INBOX:[],objects:example?SEED_OBJECTS:{},
        courses:example?SEED_COURSES:[],courseConfig:example?DEFAULT_COURSE_CONFIG:{...DEFAULT_COURSE_CONFIG,name:'我的课表'},
        periods:DEFAULT_PERIODS,occurrenceEdits:{},courseWeek:0,standalone:{belongings:example?SEED_BELONGINGS:[]},
        stages:example?{contest:2,mechanics:2,club:1,life:1}:{},
        taskTemplates:example?DEFAULT_TASK_TEMPLATES:[],tools:{focusMinutes:25,references:[]}
      },false)
      const saved=serializeWorkspace()
      localStorage.setItem(LOCAL_KEY,saved)
      localSignature=saved
      localBlocked=false
    } catch(error){
      state.object=selected
      restoreBusiness(before,false)
      storageStatus('本机写入失败，原数据已保留。',true)
      toast('未能替换本机数据，原记录已保留。')
      return
    }
    pauseFocus()
    Object.assign(focusSession,{remaining:1500,until:0,status:'idle',title:''})
    cancelSystemWork()
    systemDemo.fired.clear()
    expandedCompleted.clear()
    localAttachmentFiles.clear()
    state.courseView='week'
    closeDrawer(true)
    setView('today')
    refreshAll()
    storageStatus(example?'已恢复示例数据':'本机数据已清空')
    toast(example?'已恢复示例数据':'本机数据已清空')
  }

  function bindWorkspaceActions(){
    $('#drawer-settings').addEventListener('click',event=>{
      const button=event.target.closest('button')
      if(!button)return
      if(button.hasAttribute('data-workspace-export'))exportBackup()
      if(button.hasAttribute('data-workspace-import'))openBackupPicker()
      if(button.dataset.workspaceChange)setWorkspaceConfirmation(button.dataset.workspaceChange)
      if(button.hasAttribute('data-workspace-cancel')){
        const mode=workspaceConfirmation?.mode
        setWorkspaceConfirmation('')
        if(mode)$('[data-workspace-change="'+mode+'"]').focus()
      }
      if(button.hasAttribute('data-workspace-confirm'))replaceWorkspace()
    })
  }

  // ---------- courses ----------

  const periodOptions = selected => PERIODS.map((period, index) => `<option value="${index + 1}"${selected === index + 1 ? ' selected' : ''}>第 ${index + 1} 节 · ${fmt(period.start)}</option>`).join('')

  let editingCourseTableId=null,editingCourseRecord=null
  function openCourseEditor(id, trigger) {
    const form = $('#course-form')
    if (!form) return
    const course = id ? state.courses.find(entry => entry.id === id) : null
    editingCourseTableId=state.activeCourseTableId;editingCourseRecord=course
    form.reset()
    form.querySelector('[name="id"]').value = course?.id || ''
    form.querySelector('[name="name"]').value = course?.name || ''
    form.querySelector('[name="teacher"]').value = course?.teacher || ''
    form.querySelector('[name="room"]').value = course?.room || ''
    form.querySelector('[name="day"]').value = String(course?.day ?? weekdayIndex(demoDate()))
    form.querySelector('[name="color"]').value = course?.color || 'course'
    $('#course-start').innerHTML = periodOptions(course?.start || 1)
    $('#course-end').innerHTML = periodOptions(course?.end || 2)
    form.querySelector('[name="weekFrom"]').value = String(course?.weekFrom || 1)
    form.querySelector('[name="weekTo"]').value = String(course?.weekTo || state.courseConfig.weeks)
    form.querySelectorAll('[name="weekFrom"],[name="weekTo"]').forEach(input=>input.max=String(state.courseConfig.weeks))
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
    const editId=form.querySelector('[name="id"]').value
    if(editingCourseTableId!==state.activeCourseTableId||editId&&state.courses.find(course=>course.id===editId)!==editingCourseRecord){fail('课表或课程已变化，请重新打开编辑。');return}
    const name = form.querySelector('[name="name"]').value.trim()
    const start = Number($('#course-start').value)
    const end = Number($('#course-end').value)
    const weekFrom = Number(form.querySelector('[name="weekFrom"]').value)
    const weekTo = Number(form.querySelector('[name="weekTo"]').value)
    if (!name) { fail('请填写课程名称。'); return }
    if (start > end) { fail('结束节次不能早于开始节次。'); return }
    if (!Number.isInteger(weekFrom)||!Number.isInteger(weekTo)||weekFrom < 1 || weekTo > state.courseConfig.weeks || weekFrom > weekTo) { fail(`周次范围需在第1–${state.courseConfig.weeks}周内。`); return }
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
    renderToday()
    toast(id ? '课程模板已更新' : '已新建课程')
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
    renderToday()
    toast(`已删除「${course.name}」`, { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('课程已恢复') } })
  }

  function courseOccurrencesForWeek() {
    const weekStart = addDays(WEEK_START, state.courseWeek * 7)
    const weekNo = weekNumberFor(weekStart)
    const list = []
    const ghosts = []
    state.courses.filter(()=>enabled('courses')).forEach(course => {
      if (weekNo<1||weekNo>state.courseConfig.weeks||weekNo < course.weekFrom || weekNo > course.weekTo) return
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

  let courseSettingsBound=''
  const courseSettingsIdentity=()=>JSON.stringify([state.activeCourseTableId,state.courseConfig,PERIODS,state.courses,state.occurrenceEdits])
  function courseSettingsMessage(message,error=false){const node=$('#course-settings-feedback');node.hidden=false;node.textContent=message;node.className=error?'form-error':'form-hint';node.setAttribute('role',error?'alert':'status')}
  function renderPeriodDraft(periods){$('#period-settings').innerHTML=periods.map((p,i)=>`<div class="period-setting"><b>第 ${i+1} 节</b><input type="time" class="input" data-period-start="${i}" aria-label="第${i+1}节开始时间" value="${fmt(p.start)}"/><input type="time" class="input" data-period-end="${i}" aria-label="第${i+1}节结束时间" value="${fmt(p.end)}"/></div>`).join('')}
  function courseSettingsTab(tab,focus=false){$$('[data-course-tab]').forEach(button=>{const active=button.dataset.courseTab===tab;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;if(active&&focus)button.focus()});$$('[data-course-pane]').forEach(pane=>pane.hidden=pane.dataset.coursePane!==tab);$('#course-settings-feedback').hidden=true}
  function renderCourseSettings(){
    const c=state.courseConfig;courseSettingsBound=courseSettingsIdentity()
    $('#course-term-name').value=c.name;$('#course-term-start').value=c.start;$('#course-term-weeks').value=c.weeks
    for(const [key,prop] of [['weekends','weekends'],['teacher','teacher'],['room','room']])$(`#course-show-${key}`).checked=c[prop]
    renderTableSelectors();$('[data-course-table-delete]').disabled=state.courseTables.length<=1
    renderPeriodDraft(PERIODS);courseSettingsTab('term')
  }
  function validPeriods(periods){return periods.length===12&&periods.every((p,i)=>p&&Number.isInteger(p.start)&&Number.isInteger(p.end)&&p.start>=0&&p.end<=1439&&p.end>p.start&&(!i||p.start>=periods[i-1].end))}
  function validCourseConfig(config){return config&&typeof config==='object'&&typeof config.name==='string'&&config.name.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(config.start)&&dateKey(parseDateKey(config.start))===config.start&&weekdayIndex(parseDateKey(config.start))===0&&Number.isInteger(config.weeks)&&config.weeks>=1&&config.weeks<=30&&['compact','comfortable'].includes(config.density)&&['weekends','teacher','room','showWeeks'].every(key=>typeof config[key]==='boolean')}
  function bindCourseSettings(){
    document.addEventListener('keydown',event=>{const tab=event.target.closest?.('[data-course-tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const tabs=$$('[data-course-tab]'),index=tabs.indexOf(tab),next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;courseSettingsTab(tabs[next].dataset.courseTab,true)})
    document.addEventListener('change',event=>{
      if(event.target.id==='course-week-select'){selectCourseWeek(Number(event.target.value));renderCourses();$('.course-scroll').scrollTop=0}
      if(event.target.id==='course-day-select'){state.courseDay=Number(event.target.value);renderCourses();$('.course-scroll').scrollTop=0}
      if(event.target.closest('#period-settings'))courseSettingsMessage('作息已调整，保存后生效。')
    })
    document.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button)return
      if(button.dataset.courseTab){courseSettingsTab(button.dataset.courseTab);return}
      if(button.dataset.courseView){state.courseView=button.dataset.courseView;renderCourses();$('.course-scroll').scrollTop=0;return}
      if(button.dataset.courseDay!==undefined){state.courseDay=Number(button.dataset.courseDay);state.courseView='day';renderCourses();$('.course-scroll').scrollTop=0;return}
      if(button.dataset.courseSlot){const [day,period]=button.dataset.courseSlot.split(':').map(Number);openCourseEditor(null,button);$('#course-form [name="day"]').value=String(day);$('#course-start').value=String(period);$('#course-end').value=String(Math.min(12,period+1));return}
      if(button.hasAttribute('data-period-reset')){renderPeriodDraft(DEFAULT_PERIODS);courseSettingsMessage('已载入默认作息预览，保存后生效。');return}
      if(button.hasAttribute('data-period-generate')){
        const duration=Number($('#period-duration').value),gap=Number($('#period-gap').value),starts=['morning','afternoon','evening'].map(key=>timeToMinutes($(`#period-${key}`).value))
        if(!Number.isInteger(duration)||duration<1||duration>120||!Number.isInteger(gap)||gap<0||gap>60||starts.some(value=>value===null)){courseSettingsMessage('请填写三个开始时间、1–120分钟课长和0–60分钟课间。',true);return}
        const next=starts.flatMap(start=>Array.from({length:4},(_,i)=>({start:start+i*(duration+gap),end:start+i*(duration+gap)+duration})))
        if(!validPeriods(next)){courseSettingsMessage('生成的时间重叠或超出当天，请调整时段、课长或课间。',true);return}
        renderPeriodDraft(next);courseSettingsMessage('已生成12节时间预览，尚未保存。');return
      }
      const saving=['data-course-settings-save','data-period-save','data-course-display-save'].find(attr=>button.hasAttribute(attr));if(!saving)return
      if(!enabled('courses')||courseSettingsBound!==courseSettingsIdentity()){courseSettingsMessage('课表内容已变化，请关闭设置后重新打开，避免覆盖修改。',true);return}
      const snapshot=snapshotBusiness()
      if(saving==='data-course-settings-save'){
        const next={...state.courseConfig,name:$('#course-term-name').value.trim(),start:$('#course-term-start').value,weeks:Number($('#course-term-weeks').value)}
        if(!validCourseConfig(next)){courseSettingsMessage('请填写课表名称、第一周周一日期和1–30周的整数周数。',true);return}
        const minimum=Math.max(1,...state.courses.map(course=>course.weekTo));if(next.weeks<minimum){courseSettingsMessage(`已有课程安排到第${minimum}周，请先调整课程周次再缩短学期。`,true);return}
        state.courseConfig=next;selectCourseWeek(weekNumberFor(demoDate()))
      }else if(saving==='data-period-save'){
        const next=PERIODS.map((_,i)=>({start:timeToMinutes($(`[data-period-start="${i}"]`).value),end:timeToMinutes($(`[data-period-end="${i}"]`).value)}))
        if(!validPeriods(next)){courseSettingsMessage('作息时间无效：每节结束需晚于开始，节次之间不能重叠。',true);return}
        PERIODS.splice(0,PERIODS.length,...next)
      }else{state.courseConfig={...state.courseConfig,weekends:$('#course-show-weekends').checked,teacher:$('#course-show-teacher').checked,room:$('#course-show-room').checked}}
      courseSettingsBound=courseSettingsIdentity();refreshAll();courseSettingsMessage('已保存到当前页面，可导出备份保留。')
      toast('课表设置已保存',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();if(!$('#drawer-course-settings').hidden)renderCourseSettings()}})
    })
  }

  const activeCourseTable=()=>state.courseTables.find(table=>table.id===state.activeCourseTableId)||state.courseTables[0]
  function initializeCourseTables(){
    state.courseTables=[{id:'course-default',config:state.courseConfig,courses:state.courses,occurrenceEdits:state.occurrenceEdits,periods:PERIODS,week:state.courseWeek}]
    state.activeCourseTableId='course-default'
    for(const [property,key] of [['courses','courses'],['occurrenceEdits','occurrenceEdits'],['courseConfig','config'],['courseWeek','week']])Object.defineProperty(state,property,{configurable:true,enumerable:true,get:()=>activeCourseTable()[key],set:value=>{activeCourseTable()[key]=value}})
  }
  function restoreCourseTables(data){
    state.courseTables=clone(data.courseTables||[{id:'course-default',config:{...DEFAULT_COURSE_CONFIG,...data.courseConfig},courses:data.courses||seedCourses(),occurrenceEdits:data.occurrenceEdits||{},periods:data.periods||DEFAULT_PERIODS,week:data.courseWeek||0}])
    state.activeCourseTableId=state.courseTables.some(table=>table.id===data.activeCourseTableId)?data.activeCourseTableId:state.courseTables[0].id
    PERIODS=activeCourseTable().periods
  }
  function validCourseTables(tables,active){return Array.isArray(tables)&&tables.length>0&&new Set(tables.map(t=>t?.id)).size===tables.length&&tables.some(t=>t?.id===active)&&tables.every(table=>table&&typeof table.id==='string'&&validCourseConfig(table.config)&&Array.isArray(table.periods)&&validPeriods(table.periods)&&Number.isInteger(table.week)&&table.occurrenceEdits&&typeof table.occurrenceEdits==='object'&&!Array.isArray(table.occurrenceEdits)&&Array.isArray(table.courses)&&table.courses.every(course=>course&&typeof course.id==='string'&&typeof course.name==='string'&&Number.isInteger(course.day)&&course.day>=0&&course.day<=6&&Number.isInteger(course.start)&&Number.isInteger(course.end)&&course.start>=1&&course.end<=12&&course.start<=course.end&&Number.isInteger(course.weekFrom)&&Number.isInteger(course.weekTo)&&course.weekFrom>=1&&course.weekTo<=table.config.weeks&&course.weekFrom<=course.weekTo))}
  function renderTableSelectors(){const options=state.courseTables.map(table=>`<option value="${esc(table.id)}"${table.id===state.activeCourseTableId?' selected':''}>${esc(table.config.name)}</option>`).join('');$('#course-table-select').innerHTML=options;$('#course-settings-table-select').innerHTML=options}
  function switchCourseTable(id,keepSettings=false){
    if(!state.courseTables.some(table=>table.id===id)||id===state.activeCourseTableId)return
    if(!keepSettings)closeDrawer(true)
    state.activeCourseTableId=id;PERIODS=activeCourseTable().periods;state.pendingCsv=null
    refreshAll();if(keepSettings)renderCourseSettings();toast(`已切换到「${state.courseConfig.name}」`)
  }
  function bindCourseTables(){
    document.addEventListener('change',event=>{if(event.target.id==='course-table-select')switchCourseTable(event.target.value);if(event.target.id==='course-settings-table-select')switchCourseTable(event.target.value,true)})
    document.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||!enabled('courses'))return
      if(button.hasAttribute('data-course-table-new')||button.hasAttribute('data-course-table-copy')){
        const copy=button.hasAttribute('data-course-table-copy'),name=copy?`${state.courseConfig.name} 副本`:$('#new-table-name').value.trim()
        if(!name){courseSettingsMessage('请先填写新课表名称。',true);return}
        const snapshot=snapshotBusiness(),table=copy?clone(activeCourseTable()):{config:{...clone(DEFAULT_COURSE_CONFIG),start:dateKey(WEEK_START)},courses:[],occurrenceEdits:{},periods:clone(DEFAULT_PERIODS),week:0}
        table.id=freshId('table');table.config.name=name;state.courseTables.push(table);switchCourseTable(table.id,true);undoBusiness(snapshot,copy?'已复制课表，后续修改互相独立':'已新建空课表，其他课表保留');return
      }
      if(button.hasAttribute('data-course-table-delete')){
        if(state.courseTables.length<=1){courseSettingsMessage('至少保留一张课表。',true);return}
        const snapshot=snapshotBusiness(),id=state.activeCourseTableId;state.courseTables=state.courseTables.filter(table=>table.id!==id);state.activeCourseTableId=state.courseTables[0].id;PERIODS=activeCourseTable().periods;state.pendingCsv=null;refreshAll();renderCourseSettings();undoBusiness(snapshot,'当前课表已删除，其他课表保留')
      }
    })
  }

  function selectCourseWeek(week) {
    const next=Math.max(1,Math.min(state.courseConfig.weeks,week))
    state.courseWeek=Math.round((addDays(parseDateKey(state.courseConfig.start),(next-1)*7)-WEEK_START)/604800000)
  }

  let boardFitFrame=null
  function fitCourseInformation(){
    const grid=$('#course-grid');if(!grid||state.view!=='courses')return
    const rows=PERIODS.map(()=>innerWidth<=1023?48:64)
    grid.style.gridTemplateRows=`44px ${rows.map(height=>`${height}px`).join(' ')}`
    // Measure actual wrapped text, including long names and overlapping lanes.
    $$('.course-chip',grid).forEach(chip=>{
      const start=Number(chip.style.gridRowStart)-2,span=Number(chip.style.gridRowEnd.replace('span','').trim())||1
      const content=chip.querySelector('.cc-content')
      if(!content||start<0)return
      const required=content.scrollHeight+8
      const available=rows.slice(start,start+span).reduce((sum,height)=>sum+height,0)
      if(required>available){const extra=Math.ceil((required-available)/span);for(let index=start;index<Math.min(rows.length,start+span);index++)rows[index]+=extra}
    })
    grid.style.gridTemplateRows=`44px ${rows.map(height=>`${height}px`).join(' ')}`
  }

  function queueBoardFit(){
    if(boardFitFrame!==null)cancelAnimationFrame(boardFitFrame)
    boardFitFrame=requestAnimationFrame(()=>{
      boardFitFrame=null;if(state.view==='courses'){fitCourseInformation();return}if(innerWidth>1023)return
      const main=$('#main'),fitHeight=node=>Math.max(120,Math.min(640,innerHeight-(node.getBoundingClientRect().top+main.scrollTop)-76))
      if(state.view==='calendar'){const board=$('#cal-board');board.style.setProperty('--mobile-calendar-height',`${fitHeight(board)-10}px`)}
    })
  }
  function renderCourses() {
    const grid=$('#course-grid');if(!grid)return
    const {list,ghosts,weekStart,weekNo}=courseOccurrencesForWeek(),config=state.courseConfig
    const days=state.courseView==='day'?[state.courseDay]:Array.from({length:config.weekends?7:5},(_,i)=>i)
    grid.dataset.layout=state.courseView
    grid.style.setProperty('--course-days',days.length)
    grid.style.setProperty('--course-row','82px')
    renderTableSelectors()
    $('#course-table-name').textContent=`${config.name} · ${state.courses.length} 门课程`
    $('.ws-text b').textContent='我的工作台'
    $('.ws-text small').textContent=`${Object.keys(OBJECTS).length} 个项目 · ${state.courseTables.length} 张课表`
    $('#course-week-label').textContent=String(weekNo)
    $('#course-range').textContent=`${mdLabel(weekStart)}–${mdLabel(addDays(weekStart,6))}`
    $('#course-week-select').innerHTML=Array.from({length:config.weeks},(_,i)=>`<option value="${i+1}"${weekNo===i+1?' selected':''}>第 ${i+1} 周</option>`).join('')
    $('#course-day-select').innerHTML=DAY_LABEL.map((day,i)=>`<option value="${i}"${state.courseDay===i?' selected':''}>${day}</option>`).join('')
    $('.course-day-picker').hidden=state.courseView!=='day'
    $$('[data-course-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.courseView===state.courseView)))
    $$('[data-course-week]').forEach(button=>{const value=Number(button.dataset.courseWeek);button.disabled=value===-1?weekNo<=1:value===1?weekNo>=config.weeks:false;button.setAttribute('aria-pressed',String(value===0&&state.courseWeek===0))})
    const shown=list.filter(entry=>days.includes(entry.day)),hidden=list.length-shown.length
    $('#course-count').textContent=`${shown.length} 次课${hidden?` · 另有 ${hidden} 次在${state.courseView==='day'?'其他日期':'周末'}`:''}`
    $('#course-empty').hidden=!!shown.length
    let html=`<div class="cg-corner" role="columnheader"><b>${weekStart.getMonth()+1}月</b><small>节次</small></div>`
    days.forEach(day=>{const date=addDays(weekStart,day),today=dateKey(date)===dateKey(demoDate());html+=`<button type="button" class="cg-day${today?' is-today':''}" data-course-day="${day}" aria-label="查看${DAY_LABEL[day]}单日课表"><span class="cg-day-in"><b>${DAY_LABEL[day]}</b><small>${mdLabel(date)}${today?'<span class="cg-today-label"> · 今天</span>':''}</small></span></button>`})
    PERIODS.forEach((period,i)=>{html+=`<div class="cg-time" role="rowheader" style="grid-column:1;grid-row:${i+2}"><b>${i+1}</b><small>${fmt(period.start)}</small><small>${fmt(period.end)}</small></div>`})
    days.forEach((day,column)=>{const today=dateKey(addDays(weekStart,day))===dateKey(demoDate());PERIODS.forEach((period,i)=>{html+=`<button type="button" class="cg-cell${today?' is-today':''}" style="grid-column:${column+2};grid-row:${i+2}" data-course-slot="${day}:${i+1}" aria-label="${DAY_LABEL[day]}第${i+1}节，添加课程"></button>`})})
    const laneMap=new Map(),visibleGhosts=ghosts.filter(entry=>days.includes(entry.day))
    days.forEach(day=>{
      const entries=[...shown,...visibleGhosts].filter(entry=>entry.day===day).sort((a,b)=>a.start-b.start||a.end-b.end)
      let group=[],end=0
      const finish=()=>{const ends=[];group.forEach(entry=>{let lane=ends.findIndex(value=>value<entry.start);if(lane<0)lane=ends.length;ends[lane]=entry.end;laneMap.set(entry,{lane})});group.forEach(entry=>laneMap.get(entry).count=ends.length)}
      entries.forEach(entry=>{if(group.length&&entry.start>end){finish();group=[]}group.push(entry);end=Math.max(group.length===1?0:end,entry.end)});if(group.length)finish()
    })
    function position(entry){const lane=laneMap.get(entry);return `grid-column:${days.indexOf(entry.day)+2};grid-row:${entry.start+1} / span ${entry.end-entry.start+1}${lane?.count>1?`;width:calc((100% - 8px) / ${lane.count});margin-left:calc(4px + (100% - 8px) * ${lane.lane} / ${lane.count});margin-right:0`:''}`}
    shown.forEach(entry=>{
      const {course}=entry
      const teacher=config.teacher&&course.teacher?`<span class="cc-teacher">@${esc(course.teacher)}</span>`:''
      const room=config.room&&entry.room?`<span class="cc-room">@${esc(entry.room)}</span>`:''
      html+=`<div class="course-chip color-${course.color}${entry.status==='moved'?' is-moved':''}" style="${position(entry)}"><button class="cc-main" type="button" data-occ-open="${esc(entry.key)}" aria-label="${esc(course.name)}，查看课次"><span class="cc-content"><b>${esc(course.name)}</b>${teacher||room?`<span class="cc-meta">${teacher}${room}</span>`:''}</span></button></div>`
    })
    visibleGhosts.forEach(entry=>{html+=`<div class="course-chip is-ghost" style="${position(entry)}"><button class="cc-main" type="button" data-occ-open="${esc(entry.key)}"><span class="cc-content"><b>${esc(entry.course.name)}</b><span class="cc-meta"><span>${entry.status==='cancelled'?'已停课':'原课次'}</span></span></span></button></div>`})
    grid.innerHTML=html
    $('#course-directory').innerHTML=state.courses.map(course=>`<button type="button" class="course-directory-row" data-course-open="${esc(course.id)}"><b>${esc(course.name)}</b><span>${DAY_LABEL[course.day]}</span><small>${esc([course.room,course.teacher].filter(Boolean).join(' · ')||'未填教师和地点')}</small></button>`).join('')||'<p class="notes-empty">尚无课程，点击添加课程开始。</p>'
    queueBoardFit()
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
      <div class="occ-summary"><span class="course-dot color-${course.color}"></span><div><b>${esc(course.name)}</b><small>${fullDateLabel(originalDate)} · ${periodRange(course.start, course.end)} · ${esc(course.room)}</small><small>${esc(course.teacher||'未填写教师')} · 第${course.weekFrom}–${course.weekTo}周</small></div><span class="chip chip-xs">${statusText}</span></div><button class="mini-btn" type="button" data-course-open="${esc(course.id)}">编辑整门课程</button>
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
    if(enabled('tasks')){
      const related=featureRows('tasks').filter(({item})=>item.courseOrigin?.tableId===state.activeCourseTableId&&item.courseOrigin.courseId===courseId&&item.courseOrigin.originalDate===datePart)
      $('#occ-body').insertAdjacentHTML('beforeend',`<section aria-label="本次课作业"><div class="card-head"><h3>本次课作业</h3><button class="mini-btn" type="button" data-course-task-new="${esc(key)}">记录本课作业</button></div>${related.length?related.map(row=>calendarTaskLink(row)).join(''):'<p class="form-hint">这次课还没有作业记录。</p>'}</section>`)
    }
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
    renderToday()
    toast(unchanged ? '已恢复原课次' : `已把这一次调到 ${mdLabel(target)}`, { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); renderToday(); toast('已撤销调课') } })
  }

  function cancelOccurrence(key) {
    const edit = state.occurrenceEdits[key]
    if (edit?.action === 'cancelled') { toast('这一次已经是停课状态。'); return }
    const snapshot = clone(state.occurrenceEdits)
    state.occurrenceEdits[key] = { action: 'cancelled' }
    closeDrawer()
    renderCourses()
    renderCalendar()
    renderToday()
    toast('已停这一次课 · 原位置保留标记', { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); renderToday(); toast('已恢复课次') } })
  }

  function restoreOccurrence(key) {
    if (!state.occurrenceEdits[key]) { toast('这一次还是原课次。'); return }
    const snapshot = clone(state.occurrenceEdits)
    delete state.occurrenceEdits[key]
    closeDrawer()
    renderCourses()
    renderCalendar()
    renderToday()
    toast('已恢复原课次', { label: '撤销', run: () => { state.occurrenceEdits = snapshot; renderCourses(); renderCalendar(); renderToday(); toast('已恢复调课状态') } })
  }

  // ---------- item editor ----------

  function findItem(id) {
    const block = state.blocks.find(entry => entry.id === id)
    if (block) return { item: block, type: 'block' }
    const extra = state.extraItems.find(entry => entry.id === id)
    if (extra) return { item: extra, type: 'extra' }
    const loose=(state.standalone.tasks||[]).find(item=>item.id===id)
    if(loose)return {item:loose,type:'loose'}
    for(const [owner,obj] of Object.entries(OBJECTS)){const item=obj.tasks.find(task=>task.id===id&&!task.itemId);if(item)return {item,type:'record',owner,list:obj.tasks}}
    return null
  }

  const objectOptions = selected => '<option value="">不关联</option>' + Object.entries(OBJECTS).map(([id, obj]) => `<option value="${id}"${selected === id ? ' selected' : ''}>${esc(obj.name)}</option>`).join('')

  function fillStageOptions(objectId, selected) {
    const select = $('#item-stage')
    if (!select) return
    const stages = OBJECTS[objectId]?.stages || []
    $('#item-stage-field').hidden = !objectId
    select.innerHTML = '<option value="">不指定阶段</option>' + stages.map((stage, index) => `<option value="${index}"${selected === index ? ' selected' : ''}>${esc(stage)}</option>`).join('')
  }

  const freshId=prefix=>`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`
  const uniqueSteps=text=>[...new Set(String(text).split(/\r?\n/).map(step=>step.trim()).filter(Boolean))]
  function referenceOptions(kind,selected=[]){return enabled(kind)?featureRows(kind).map(({item})=>`<option value="${esc(item.id)}"${selected.includes(item.id)?' selected':''}>${esc([item.name||item.title||item.text,...(kind==='members'?[item.phone,item.email]:[])].filter(Boolean).join(' · '))}</option>`).join(''):''}
  function priorityField(item) {
    return `<label class="field"><span>优先级</span><select class="input" name="priority">${[['normal','普通'],['high','重要'],['urgent','紧急']].map(([id,label])=>`<option value="${id}"${(item.priority||'normal')===id?' selected':''}>${label}</option>`).join('')}</select></label>`
  }
  function lifeFields(item={},includePriority=true) {
    return `${includePriority?priorityField(item):''}<details class="life-fields"${item.lifeStatus&&item.lifeStatus!=='todo'||item.checklist?.length?' open':''}><summary>待确认、跟进与办事清单</summary>
      <label class="field"><span>当前状态</span><select class="input" name="lifeStatus"><option value="todo">待办</option><option value="clarify"${item.lifeStatus==='clarify'?' selected':''}>待确认要求</option><option value="waiting"${item.lifeStatus==='waiting'?' selected':''}>等待回复 / 结果</option></select></label>
      <label class="field"><span>需要问清楚什么</span><textarea class="input" name="lifeQuestions" maxlength="500" placeholder="例如：最晚哪天交？需要哪些材料？">${esc(item.lifeQuestions||'')}</textarea></label>
      <label class="field"><span>等谁 / 等什么</span><input class="input" name="waitingFor" maxlength="120" value="${esc(item.waitingFor||'')}" placeholder="例如：老师确认签字时间" /></label>
      <div class="field-row"><label class="field"><span>下次跟进日期</span><input class="input" type="date" name="followUpDate" value="${esc(item.followUpDate||'')}" /></label><label class="field"><span>跟进时间</span><input class="input" type="time" name="followUpTime" value="${esc(item.followUpTime||'')}" /></label></div>
      <p class="form-hint">跟进列在事项页；本页演示时钟可触发当天跟进，关闭网页后不提醒。</p>
      <label class="field"><span>完成条件 / 收尾</span><input class="input" name="completionRule" maxlength="200" value="${esc(item.completionRule||'')}" placeholder="例如：已提交申请，并收到受理确认" /></label>
      <label class="field"><span>办事模板（可选）</span><select class="input" data-life-template><option value="">不套用模板</option>${state.taskTemplates.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>
      <label class="field"><span>清单步骤（每行一项，可删改）</span><textarea class="input" name="checklistText" maxlength="2000" rows="4">${esc((item.checklist||[]).map(step=>step.text).join('\n'))}</textarea></label>
      <div class="template-save-inline"><label class="field"><span>将当前清单存为模板</span><input class="input" name="templateLabel" maxlength="60" placeholder="输入模板名称" /></label><button class="mini-btn" type="button" data-template-save-current>保存为模板</button></div>
    </details><details class="life-fields"${item.completionEvidence||item.evidenceRequired?' open':''}><summary>完成结果与凭证</summary>
      <label class="field"><span>结果记录 / 回执说明</span><textarea class="input" name="completionEvidence" maxlength="1500" rows="3" placeholder="只记录你确认过的结果，例如：已收到受理编号。">${esc(item.completionEvidence||'')}</textarea></label>
      ${enabled('files')?`<label class="field"><span>关联已有附件记录（可多选）</span><select class="input evidence-select" name="evidenceFileIds" multiple size="3">${referenceOptions('files',item.evidenceFileIds||[])}</select></label><p class="form-hint">附件只是本页已有记录，不上传或校验回执真实性。</p>`:''}
      <label class="course-check"><input type="checkbox" name="evidenceRequired"${item.evidenceRequired?' checked':''}/><span>完成前必须填写结果记录或关联现存凭证</span></label></details>`
  }
  function readLife(form,previous={}) {
    const value=name=>form.elements.namedItem(name)?.value.trim()||'',old=previous.checklist||[],files=form.elements.namedItem('evidenceFileIds')
    return {priority:value('priority')||'normal',lifeStatus:value('lifeStatus')||'todo',lifeQuestions:value('lifeQuestions'),waitingFor:value('waitingFor'),followUpDate:value('followUpDate'),followUpTime:value('followUpTime'),completionRule:value('completionRule'),completionEvidence:value('completionEvidence'),evidenceRequired:!!form.elements.evidenceRequired?.checked,evidenceFileIds:files?[...files.selectedOptions].map(option=>option.value):previous.evidenceFileIds||[],checklist:uniqueSteps(value('checklistText')).map(text=>({text,done:old.find(step=>step.text===text)?.done||false}))}
  }
  function taskDate(item){return Number.isInteger(item.day)?dateKey(addDays(WEEK_START,item.day)):item.date||''}
  function repeatDate(item){return item.scheduleKind==='reminder'?item.dueDate:taskDate(item)}
  function syncTaskMirrors(item){Object.values(OBJECTS).forEach(obj=>obj.tasks.filter(task=>task.itemId===item.id).forEach(task=>Object.assign(task,{done:item.done,checklist:clone(item.checklist||[]),completionEvidence:item.completionEvidence,evidenceFileIds:clone(item.evidenceFileIds||[]),dueDate:item.dueDate,meta:taskDate(item)?`${taskDate(item)} · ${fmt(item.start)}`:item.dueDate?`截止 ${deadlineText(item.dueDate,item.dueTime)}`:'未定日期'})))}
  function moveTaskDate(item,date){
    if(item.scheduleKind==='reminder')return false
    const row=featureRows('tasks').find(row=>row.item===item);if(!row||!item.title)return false
    if(item.endDate&&taskDate(item))item.endDate=dateKey(addDays(parseDateKey(date),calendarDayDiff(item.endDate,taskDate(item))))
    row.list.splice(row.list.indexOf(item),1);delete item.day
    const offset=Math.round((parseDateKey(date)-WEEK_START)/86400000)
    if(offset>=0&&offset<=6){item.day=offset;delete item.date;state.blocks.push(item)}else{item.date=date;state.extraItems.push(item)}
    if(!Number.isInteger(item.start)||!Number.isInteger(item.end)){item.start=9*60;item.end=10*60}
    syncTaskMirrors(item);return true
  }
  function createNextRepeat(item){
    const occurrenceDate=repeatDate(item)
    if(!['daily','weekly','monthly'].includes(item.repeat)||!occurrenceDate||item.repeatNextId)return null
    const scheduled=parseDateKey(occurrenceDate),base=item.repeatBasis==='scheduled'?scheduled:scheduled>demoDate()?scheduled:demoDate()
    const anchor=item.repeatBasis==='scheduled'?(item.repeatAnchor||scheduled.getDate()):base.getDate()
    const advance=date=>{if(item.repeat!=='monthly')return addDays(date,item.repeat==='daily'?1:7);const next=new Date(date.getFullYear(),date.getMonth()+1,1),last=new Date(next.getFullYear(),next.getMonth()+1,0).getDate();next.setDate(Math.min(anchor,last));return next}
    let next=advance(base);while(dateKey(next)<=dateKey(demoDate()))next=advance(next)
    const nextItem={...clone(item),id:freshId('repeat'),done:false,skipped:false,repeatNextId:'',repeatGenerated:true,repeatAnchor:anchor,series:item.series||item.id,completionEvidence:'',evidenceFileIds:[],followUpDate:'',followUpTime:'',reviewAfter:'',changeLog:[],checklist:(item.checklist||[]).map(step=>({text:step.text,done:false}))}
    delete nextItem.day;delete nextItem.completedAt
    const delta=calendarDayDiff(dateKey(next),occurrenceDate)
    if(item.scheduleKind==='reminder'){nextItem.date='';state.standalone.tasks.push(nextItem)}
    else{nextItem.date=dateKey(next);state.extraItems.push(nextItem)}
    if(item.dueDate)nextItem.dueDate=dateKey(addDays(parseDateKey(item.dueDate),delta))
    if(item.endDate)nextItem.endDate=dateKey(addDays(parseDateKey(item.endDate),delta))
    item.repeatNextId=nextItem.id
    if(item.object&&OBJECTS[item.object])OBJECTS[item.object].tasks.push({id:`task-${nextItem.id}`,itemId:nextItem.id,text:nextItem.title,done:false,meta:`${repeatDate(nextItem)} · 周期事务`})
    return nextItem
  }
  function lifeSummary(item,index) {
    const evidence=enabled('files')?(item.evidenceFileIds||[]).map(id=>featureRows('files').find(row=>row.item.id===id)?.item.name||'附件记录已删除'):[]
    return `<div class="life-summary">${item.lifeStatus==='clarify'?'<span class="chip">待确认</span>':item.lifeStatus==='waiting'?'<span class="chip">等待回复 / 结果</span>':''}${item.lifeQuestions?`<p>待问清：${esc(item.lifeQuestions)}</p>`:''}${item.waitingFor?`<p>等待：${esc(item.waitingFor)}</p>`:''}${item.followUpDate?`<p>下次跟进：${esc(item.followUpDate)} ${esc(item.followUpTime||'时间待定')}</p>`:''}${item.completionRule?`<p>完成条件：${esc(item.completionRule)}</p>`:''}${item.completionEvidence?`<p>结果记录：${esc(item.completionEvidence)}</p>`:''}${evidence.length?`<p>凭证记录：${evidence.map(esc).join('、')}</p>`:''}${item.evidenceRequired?'<p>完成时需要结果或凭证</p>':''}${item.repeat&&item.repeat!=='none'?`<p>周期：${({daily:'每天',weekly:'每周',monthly:'每月'})[item.repeat]} · ${item.repeatBasis==='scheduled'?'沿原定日期':'完成后计算'}${item.skipped?' · 本次已跳过':''}</p>`:''}${item.checklist?.length?`<details><summary>办事清单 ${item.checklist.filter(step=>step.done).length}/${item.checklist.length}</summary>${item.checklist.map((step,i)=>`<label class="life-step"><input type="checkbox" data-life-check="${index}:${i}"${step.done?' checked':''}/><span>${esc(step.text)}</span></label>`).join('')}</details>`:''}${item.changeLog?.length?`<details><summary>截止变更记录 ${item.changeLog.length} 次</summary>${item.changeLog.map(change=>`<p>${esc(change.before||'未设置')} → ${esc(change.after)}<br/>来源：${esc(change.source)}</p>`).join('')}</details>`:''}</div>`
  }
  function preserveDone(previous,life){return Boolean(previous.done)&&!(life.checklist||[]).some(step=>!step.done)&&(previous.completionRule||'')===(life.completionRule||'')&&(!life.evidenceRequired||Boolean(life.completionEvidence?.trim())||(life.evidenceFileIds||[]).some(id=>featureRows('files').some(row=>row.item.id===id)))}
  function toggleLifeDone(item) {
    if(!item.done&&item.checklist?.some(step=>!step.done)){toast('办事清单还有未完成步骤，请先核对。');return false}
    if(!item.done&&item.evidenceRequired&&!item.completionEvidence?.trim()&&!(item.evidenceFileIds||[]).some(id=>featureRows('files').some(row=>row.item.id===id))){toast('请先编辑事项，填写结果记录或关联有效凭证。');return false}
    if(!item.done&&item.completionRule&&!window.confirm(`请确认已满足：${item.completionRule}`))return false
    const snapshot=snapshotBusiness();item.done=!item.done
    if(item.done)item.completedAt=dateKey(demoDate())
    const next=item.done?createNextRepeat(item):null;syncTaskMirrors(item)
    toast(next?`已完成，下一次为 ${repeatDate(next)}`:item.done?'事项已完成':'已恢复待办',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll()}})
    return true
  }

  let editingItem=null,editingInbox=null,editingCourseOrigin=null
  let itemCommandPreview=null, lastItemCommandText=''
  const commandHost=JeeWeaveCommands.createHost(owner=>enabled(owner))
  const deadlineText = (date, time) => [date,time].filter(Boolean).join(' ')
  const calendarDayDiff=(date,base)=>Math.round((parseDateKey(date)-parseDateKey(base))/86400000)
  const validItemDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&dateKey(parseDateKey(value))===value
  const DATE_ONLY_REMINDER_MINUTE=9*60
  const leadUnits=[[1,'分钟'],[60,'小时'],[1440,'天'],[10080,'周']]
  function reminderTime(date,minute,lead){
    if(!date||!Number.isInteger(minute)||!lead)return null
    const offset=minute-lead
    return {date:dateKey(addDays(parseDateKey(date),Math.floor(offset/1440))),minute:(offset%1440+1440)%1440}
  }
  function updateItemFields(form,initialLead) {
    const fields=form.elements,kind=fields.kind.value,reminder=kind==='reminder',dateOnly=reminder&&!fields.dueTime.value
    const units=dateOnly?leadUnits.slice(2):leadUnits.slice(0,3)
    const presets=dateOnly?[[1440,'1 天'],[4320,'3 天'],[10080,'1 周']]:[[10,'10 分钟'],[30,'30 分钟'],[60,'1 小时'],[1440,'1 天']]
    const last=initialLead===undefined?fields.lead.value:String(initialLead),unit=fields.leadUnit.value
    fields.lead.innerHTML='<option value="0">不提醒</option>'+presets.map(([value,label])=>`<option value="${value}">提前 ${label}</option>`).join('')+'<option value="custom">自定义提前量</option>'
    fields.leadUnit.innerHTML=units.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')
    fields.leadUnit.value=units.some(([value])=>String(value)===unit)?unit:String(units[0][0])
    if(last==='custom'&&unit&&unit!==fields.leadUnit.value)fields.leadAmount.value=''
    if([...fields.lead.options].some(option=>option.value===last))fields.lead.value=last
    else if(initialLead>0){
      const selected=[...units].reverse().find(([value])=>initialLead%value===0)
      if(selected){fields.lead.value='custom';fields.leadUnit.value=String(selected[0]);fields.leadAmount.value=String(initialLead/selected[0])}
    }
    $('#item-execution-fields').hidden=reminder
    $('#item-due-fields').hidden=!reminder&&!['legacy','deadline'].includes(kind)
    $('#item-due-date-label').textContent=reminder?'截止日期':'截止日期（可选）'
    fields.dueDate.required=reminder
    $('#item-repeat-fields').hidden=fields.repeat.value==='none'
    $('#item-custom-lead').hidden=fields.lead.value!=='custom'
    fields.leadAmount.disabled=fields.lead.value!=='custom'
    fields.leadUnit.disabled=fields.lead.value!=='custom'
    const trigger=reminderTime(reminder?fields.dueDate.value:fields.date.value,reminder?(timeToMinutes(fields.dueTime.value)??DATE_ONLY_REMINDER_MINUTE):timeToMinutes(fields.start.value),itemLead(fields))
    const preview=$('#item-reminder-preview')
    preview.hidden=!trigger
    preview.textContent=trigger?`将在 ${trigger.date} ${fmt(trigger.minute)} 提醒${dateOnly?'（仅设截止日期时按上午 09:00 计算）':''}。可用设置中的演示时钟测试。`:''
    updateItemDeadline(form)
  }
  function itemLead(fields){
    return fields.lead.value==='custom'?Number(fields.leadAmount.value)*Number(fields.leadUnit.value):Number(fields.lead.value)
  }
  function updateItemDeadline(form) {
    const before = deadlineText(editingItem?.dueDate, editingItem?.dueTime)
    const after = $('#item-due-fields').hidden?'':deadlineText(form.elements.dueDate.value, form.elements.dueTime.value)
    const comparison = $('#item-deadline-comparison')
    comparison.hidden = !editingItem || before === after
    $('#item-deadline-before').textContent = before || '未设置'
    $('#item-deadline-after').textContent = after || '未设置'
    const execution = $('#item-execution-fields').hidden?'':form.elements.date.value, due = form.elements.dueDate.value
    $('#item-deadline-use-date').hidden = !due || !execution || execution===due
    const hint = $('#item-deadline-conflicts')
    hint.hidden = true
    if(comparison.hidden||!execution||execution===taskDate(editingItem))return
    const start = timeToMinutes(form.elements.start.value), end = timeToMinutes(form.elements.end.value)
    if(start===null||end===null||end<=start)return
    const conflicts = entriesForDate(parseDateKey(execution)).filter(entry=>entry.id!==editingItem.id && entry.start<end && entry.end>start)
    if(conflicts.length){
      hint.textContent=`执行时段与「${conflicts.map(entry=>entry.title).join('、')}」重叠。`
      hint.hidden=false
    }
  }

  function openItemEditor(id, trigger, dateOverride, courseOrigin=null) {
    if(!enabled('tasks'))return
    const form = $('#item-form')
    if (!form) return
    form.hidden = false
    $('#assignment-review').hidden = true
    const found = id ? findItem(id) : null
    const item = found?.item
    editingItem=item||null;editingInbox=null;editingCourseOrigin=courseOrigin||item?.courseOrigin||null
    form.reset()
    const date = item
      ? (found.type === 'block' ? addDays(WEEK_START, item.day) : item.date?parseDateKey(item.date):demoDate())
      : dateOverride
        ? parseDateKey(dateOverride)
        : state.view === 'calendar'
          ? parseDateKey(state.calCursor)
          : demoDate()
    const kind=item?.scheduleKind==='reminder'?'reminder':item?.kind==='blank'?'blank':item?.kind==='deadline'?'deadline':item?.dueDate||item?.dueTime?'legacy':'task'
    const objectId = item?.object || found?.owner || (state.view === 'object' ? state.object : '')
    form.querySelector('[name="id"]').value = item?.id || ''
    form.querySelector('[name="title"]').value = item?.title || item?.text || ''
    $$('#item-form [name="kind"] option').forEach(option=>{if(!['task','reminder'].includes(option.value))option.hidden=option.value!==kind})
    form.querySelector('[name="kind"]').value = kind
    form.elements.date.value=dateOverride||(['loose','record'].includes(found?.type)?'':dateKey(date))
    form.elements.endDate.value=item?.endDate&&dateOverride&&taskDate(item)
      ?dateKey(addDays(parseDateKey(dateOverride),calendarDayDiff(item.endDate,taskDate(item))))
      :item?.endDate||form.elements.date.value
    form.elements.date.dataset.previous=form.elements.date.value
    form.querySelector('[name="start"]').value = fmt(item?.start ?? 1140)
    form.querySelector('[name="end"]').value = fmt(item?.end ?? 1230)
    form.querySelector('[name="dueDate"]').value = item?.dueDate || ''
    form.querySelector('[name="dueTime"]').value = item?.dueTime || ''
    form.querySelector('[name="repeat"]').value = item?.repeat || 'none'
    form.elements.repeatBasis.value=item?.repeatBasis||'completed'
    form.querySelector('[name="note"]').value = item?.note || item?.place || item?.meta || ''
    form.elements.submissionMethod.value = item?.submissionMethod || ''
    const courseContext=$('#item-course-context')
    courseContext.hidden=!editingCourseOrigin||!enabled('courses')
    courseContext.textContent=editingCourseOrigin?`课次：${editingCourseOrigin.label} · ${editingCourseOrigin.occurredDate||editingCourseOrigin.originalDate}`:''
    form.querySelector('[name="object"]').innerHTML = objectOptions(objectId)
    fillStageOptions(objectId, item?.stage ?? null)
    $('#item-priority').innerHTML=priorityField(item||{})
    $('#item-life-fields').innerHTML=lifeFields(item||{},false)
    updateItemFields(form,item?.lead||(item?.alarm?30:0))
    $('#item-error').hidden = true
    $('#item-title').textContent = item ? '编辑事项' : '新建事项'
    const remove = $('[data-item-delete]')
    if (remove) remove.hidden = !item
    $('#item-command-editor').open=false
    syncItemCommand(form,true)
    openDrawer('item', trigger)
  }

  function openAssignmentReview(trigger) {
    const item = findItem(ASSIGNMENT_ID)?.item
    const notice = state.inbox.find(entry => entry.id === ASSIGNMENT_NOTICE_ID)
    if (!assignmentDemo || !item || !notice || !enabled('tasks')) return
    openItemEditor(item.id, trigger)
    assignmentExpected = JSON.stringify(item)
    const applied = Boolean(assignmentChange)
    $('#item-title').textContent = applied ? '实验报告处理结果' : '核对实验报告通知'
    $('#item-form').hidden = true
    $('#assignment-review').hidden = false
    $('#assignment-status').textContent = applied
      ? (assignmentTentative ? '已记下跟进，截止时间未改。' : '这条通知已更新到原事项。')
      : (assignmentTentative ? '待确认：通知只说可以申请，需要等老师确认。' : '请核对截止和新增材料，再更新原事项。')
    $('#assignment-original').textContent = notice.sourceText
    $('#assignment-source').open = !applied
    const before = assignmentChange?.before || item
    $('#assignment-before').textContent = deadlineText(before.dueDate, before.dueTime)
    $('#assignment-after-label').textContent = assignmentTentative ? '保留原截止' : '新截止'
    const afterDate = applied || assignmentTentative ? item.dueDate : ASSIGNMENT_NEW_DUE
    $('#assignment-after').textContent = deadlineText(afterDate, applied || assignmentTentative ? item.dueTime : ASSIGNMENT_DUE_TIME)
    $('#assignment-material').textContent = assignmentTentative
      ? '跟进：11 月 13 日向老师确认是否批准延期。'
      : (applied ? '已加入清单：原始实验数据。' : '新增提交材料：原始实验数据。')
    $('#assignment-execution').textContent = `原写作安排保留：${taskDate(item)} ${fmt(item.start)}–${fmt(item.end)}。`
    $('#assignment-error').hidden = true
    $('#assignment-cancel').hidden = applied
    $('[data-assignment-source]').hidden = !applied
    $('[data-assignment-undo]').hidden = !applied
    $('[data-assignment-confirm]').hidden = applied
    $('[data-assignment-confirm]').textContent = assignmentTentative ? '保留截止并记下跟进' : '确认更新事项'
    $('#drawer-item').scrollTop = 0
  }

  function confirmAssignmentChange() {
    const current = findItem(ASSIGNMENT_ID)?.item
    const notice = state.inbox.find(entry => entry.id === ASSIGNMENT_NOTICE_ID)
    if (!assignmentDemo || assignmentChange || $('#assignment-review').hidden) return
    const error = $('#assignment-error')
    if (!current || !notice || JSON.stringify(current) !== assignmentExpected) {
      error.textContent = '事项或通知已变化，请关闭后重新核对。'
      error.hidden = false
      return
    }
    const form = $('#item-form')
    const fields = form.elements
    if (assignmentTentative) {
      fields.lifeStatus.value = 'clarify'
      fields.lifeQuestions.value = '向老师核对实验报告延期申请是否获准'
      fields.followUpDate.value = ASSIGNMENT_ORIGINAL_DUE
    } else {
      fields.dueDate.value = ASSIGNMENT_NEW_DUE
      fields.dueTime.value = ASSIGNMENT_DUE_TIME
      fields.deadlineSource.value = notice.sourceText
      const steps = [...(current.checklist || []).map(step => step.text), ASSIGNMENT_MATERIAL]
      fields.checklistText.value = [...new Set(steps)].join('\n')
    }
    try {
      saveItemFromForm(form, 'apply')
      if (!assignmentChange) throw Error($('#item-error').textContent || '更新失败，请重新核对。')
    } catch (cause) {
      error.textContent = cause.message
      error.hidden = false
    }
  }

  function undoAssignmentChange() {
    if (!assignmentChange) return
    const { before, expected } = assignmentChange
    try {
      const { ticket } = commandHost.prepare('items.save', {
        base: clone(before), dateValue: taskDate(before), kindValue: 'legacy',
        life: {}, editId: ASSIGNMENT_ID, expected, inbox: null, assignmentAction: 'undo'
      })
      commandHost.confirm(ticket)
    } catch {
      toast('原事项已再次修改，无法撤销这次示例更新。')
    }
  }

  function itemCommandText(form) {
    const f=form.elements, args={title:f.title.value,object:f.object.value,due:f.dueDate.value,method:f.submissionMethod.value,note:f.note.value}
    return f.id.value ? JeeWeaveCommands.format('update',{id:f.id.value,...args}) : JeeWeaveCommands.format('create',args)
  }
  function syncItemCommand(form,force=false) {
    const input=$('#item-command-text'), next=itemCommandText(form)
    if(force||input.value===lastItemCommandText)input.value=next
    lastItemCommandText=next
  }
  function commandObject(args) {
    if(!Object.hasOwn(args,'object')&&!Object.hasOwn(args,'course'))return undefined
    if(Object.hasOwn(args,'object')&&Object.hasOwn(args,'course'))throw Error('请选择 course 或 object 其中一个。')
    const target=(args.course??args.object).trim()
    if(!target)return ''
    if (!enabled('objects') || Object.hasOwn(args,'course')&&!enabled('courses')) throw Error('请先启用对应的课程或对象功能。')
    const matches=Object.entries(OBJECTS).filter(([id,obj])=>(Object.hasOwn(args,'course')?obj.type==='course':true)&&(id===target||obj.name===target))
    if(matches.length!==1)throw Error('课程或对象不明确，请在表单中选择。')
    return matches[0][0]
  }
  function applyItemCommand(form,args,{creating=false}={}) {
    const f=form.elements, object=commandObject(args)
    for(const [key,field] of [['title','title'],['note','note'],['method','submissionMethod']])if(Object.hasOwn(args,key))f[field].value=args[key].slice(0,f[field].maxLength)
    if(object!==undefined&&object!==f.object.value){f.object.value=object;fillStageOptions(object,null)}
    if(creating){f.date.value='';f.endDate.value='';f.date.dataset.previous='';f.kind.value='deadline';f.kind.selectedOptions[0].hidden=false}
    if(Object.hasOwn(args,'due')){
      f.dueDate.value=args.due
      if(!args.due) f.dueTime.value=''
      if(args.due && f.kind.value==='task'){
        f.kind.value=f.date.value?'legacy':'deadline'
        f.kind.selectedOptions[0].hidden=false
      }
    }
    updateItemFields(form)
    $('#item-error').hidden=true
    syncItemCommand(form,true)
  }

  function saveItem(form) {
    const error=$('#item-error')
    try {
      if ($('#item-command-editor').open && $('#item-command-text').value!==itemCommandText(form)) throw Error('先将编辑后的命令应用到表单，或收起命令编辑后保存。')
      saveItemFromForm(form)
    } catch (cause) {error.textContent=cause.message;error.hidden=false}
  }

  function saveItemFromForm(form, assignmentAction) {
    const error = $('#item-error')
    const fail = message => { error.textContent = message; error.hidden = false }
    error.hidden = true
    if(editingInbox&&!state.inbox.includes(editingInbox)){fail('原收件记录已变化，请重新打开。');return}
    const editId=form.elements.id.value
    if(!enabled('tasks')||editId&&findItem(editId)?.item!==editingItem){fail('事项状态已改变，请关闭并重新打开。');return}
    const title = form.querySelector('[name="title"]').value.trim()
    const fields=form.elements,kindValue=fields.kind.value,reminder=kindValue==='reminder'
    const dateValue=reminder?'':fields.date.value
    const endDate=dateValue?(fields.endDate.value===fields.date.dataset.previous?dateValue:fields.endDate.value):''
    if (!title) { fail('请填写事项标题。'); return }
    const start = timeToMinutes(form.querySelector('[name="start"]').value)
    const end = timeToMinutes(form.querySelector('[name="end"]').value)
    if(dateValue&&(!endDate||start===null||end===null)){fail('请填写开始和结束的日期与时间。');return}
    if(dateValue&&(!validItemDate(dateValue)||!validItemDate(endDate))){fail('请填写有效的日程日期。');return}
    if(dateValue&&(endDate<dateValue||endDate===dateValue&&end<=start)){fail('结束时间需要晚于开始时间。');return}
    const includeDue=reminder||['legacy','deadline'].includes(kindValue)
    const dueDate=includeDue?fields.dueDate.value:''
    const dueTime=includeDue?fields.dueTime.value:''
    if(dueDate&&!validItemDate(dueDate)){fail('请填写有效的截止日期。');return}
    if (dueTime && !dueDate) { fail('填写截止时刻时，也要选择截止日期。'); return }
    const objectId = form.querySelector('[name="object"]').value
    if(reminder&&!dueDate){fail('请填写提醒事项的截止日期。');return}
    if(!dateValue&&kindValue==='blank'){fail('请填写留白的开始和结束日期。');return}
    const blockKind=['deadline','blank'].includes(kindValue)?kindValue:['club','life'].includes(editingItem?.kind)?editingItem.kind:'project'
    const lead=itemLead(fields)
    const repeat = form.querySelector('[name="repeat"]').value
    if(!dateValue&&!reminder&&lead>0){fail('提前提醒需要一个开始日期。');return}
    if(fields.lead.value==='custom'&&(!Number.isInteger(lead)||lead<=0)){fail('请填写大于零的提前量。');return}
    if(!dateValue&&!reminder&&repeat!=='none'){fail('请先为重复事项确认日期。');return}
    const note = form.querySelector('[name="note"]').value.trim()
    const stageValue = form.querySelector('[name="stage"]').value
    if(form.elements.followUpTime.value&&!form.elements.followUpDate.value){fail('请补上跟进日期，或清空跟进时间。');return}
    const id = editId || freshId('item')
    const previous=findItem(id)?.item||{}
    const changeLog=clone(previous.changeLog||[])
    const before=deadlineText(previous.dueDate,previous.dueTime)
    const after=deadlineText(dueDate,dueTime)
    if(editId&&before!==after)changeLog.push({date:dateKey(demoDate()),before,after,source:form.elements.deadlineSource.value.trim()||'手动编辑'})
    const life=readLife(form,previous),keepDone=preserveDone(previous,life)
    const obj = OBJECTS[objectId]
    const base = {
      id, title, kind: blockKind, start, end,done:keepDone,skipped:Boolean(previous.skipped),...life,
      scheduleKind:reminder?'reminder':kindValue==='task'?'schedule':'',
      endDate:endDate!==dateValue?endDate:'',
      place: note || (obj ? `${obj.name} · 手动加入` : '手动加入'),
      alarm: lead > 0, object: objectId || null, note, submissionMethod: fields.submissionMethod.value.trim(),
      ...(editingCourseOrigin?{courseOrigin:editingCourseOrigin}:{}),
      dueDate, dueTime, repeat, lead,repeatBasis:form.elements.repeatBasis.value,repeatAnchor:previous.repeatAnchor||null,repeatNextId:previous.repeatNextId||'',repeatGenerated:!!previous.repeatGenerated,series:previous.series||'',changeLog,reviewAfter:previous.reviewAfter||'',completedAt:previous.completedAt||'',
      sourceText:editingInbox?.sourceText||editingInbox?.text||previous.sourceText||'',
      stage: stageValue === '' ? null : Number(stageValue)
    }
    const {ticket}=commandHost.prepare('items.save',{base,dateValue,kindValue,life,editId,expected:editId?JSON.stringify(previous):'',inbox:editingInbox,assignmentAction})
    commandHost.confirm(ticket)
  }

  function commitItemSave({base,dateValue,kindValue,life,editId,expected,inbox,assignmentAction}) {
    const {id,title,kind:blockKind,start,done:keepDone,dueDate,dueTime,lead,repeat}=base
    const source=findItem(id), obj=OBJECTS[base.object], reminder=kindValue==='reminder'
    if(editId&&(!source||JSON.stringify(source.item)!==expected))throw Error('事项已变化，请重新打开。')
    if(inbox&&!state.inbox.includes(inbox))throw Error('原收件记录已变化，请重新打开。')
    const snapshot=snapshotBusiness()
    const assignmentBefore = assignmentAction === 'apply' ? clone(source.item) : null
    if(inbox)state.inbox=state.inbox.filter(item=>item!==inbox)
    if(source?.type==='record')source.list.splice(source.list.indexOf(source.item),1)
    state.standalone.tasks=state.standalone.tasks.filter(entry=>entry.id!==id)
    state.blocks=state.blocks.filter(entry=>entry.id!==id)
    state.extraItems=state.extraItems.filter(entry=>entry.id!==id&&(entry.series!==id||entry.repeatGenerated))
    const date = dateValue?parseDateKey(dateValue):null
    const diff = date ? Math.round((date - WEEK_START) / 86400000) : -1
    if(!dateValue)state.standalone.tasks.push({...base,date:'',start:null,end:null})
    else if (diff >= 0 && diff <= 6) state.blocks.push({ ...base, day: diff })
    else state.extraItems.push({ ...base, date: dateValue })
    /* schedule projections are created only for confirmed dates */

    Object.values(OBJECTS).forEach(entry => { entry.tasks = entry.tasks.filter(task => task.itemId !== id) })
    if (obj) {
      obj.tasks.unshift({
        id: `task-${id}`, itemId: id, text: title,
        meta: `${reminder?'截止 '+deadlineText(dueDate,dueTime):date?mdLabel(date)+' · '+fmt(start):'未定日期'}${lead?' · 提前提醒':''}${repeat!=='none'?' · 重复':''}`,
        tag: kindValue === 'reminder' ? '提醒' : KIND_LABEL[blockKind],
        done: keepDone, when: reminder?dueDate:date?mdLabel(date):'未定日期',dueDate,submissionMethod:base.submissionMethod,...life
      })
    }
    if (assignmentAction) assignmentChange = assignmentBefore ? { before: assignmentBefore, expected: JSON.stringify(findItem(id).item) } : null
    closeDrawer()
    renderInbox();renderToday()
    renderCalendar()
    if (state.view === 'object') renderObject()
    if(isRecordPage())renderCollection()
    if (assignmentAction) {
      setView('today')
      const row = $(`[data-item-open="${ASSIGNMENT_ID}"]`)
      row?.focus({preventScroll:true})
      row?.scrollIntoView({block:'nearest'})
      const message = assignmentAction === 'undo' ? '已撤销示例更新'
        : assignmentTentative ? '已记下跟进，实验报告仍在周五截止' : '已改到周日截止，周四的写作安排保留'
      toast(message, assignmentChange ? {label:'撤销',run:undoAssignmentChange} : undefined)
      return
    }
    toast(editId ? '事项已更新' : '已新建事项',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();if(isRecordPage())renderCollection()}})
  }

  function deleteItem(id) {
    const found = findItem(id)
    if (!found) return
    const snapshot = snapshotBusiness()
    if(found.type==='record')found.list.splice(found.list.indexOf(found.item),1)
    state.standalone.tasks=state.standalone.tasks.filter(entry=>entry.id!==id)
    state.blocks = state.blocks.filter(entry => entry.id !== id && (entry.series !== id||entry.repeatGenerated))
    state.extraItems = state.extraItems.filter(entry => entry.id !== id && (entry.series !== id||entry.repeatGenerated))
    Object.values(OBJECTS).forEach(obj => { obj.tasks = obj.tasks.filter(task => task.itemId !== id) })
    closeDrawer()
    refreshAll()
    toast('事项已删除', { label: '撤销', run: () => { restoreBusiness(snapshot); refreshAll(); toast('事项已恢复') } })
  }

  function registerItemCommands() {
    commandHost.register('items.save',{owner:'tasks',prepare:draft=>draft,commit:commitItemSave})
    commandHost.register('items.createDraft',{owner:'tasks',query:args=>{
      if(!args.title?.trim())throw Error('新建事项需要填写 --title。')
      commandObject(args)
      return {...args}
    }})
    commandHost.register('items.find',{owner:'tasks',query:({title=''})=>{
      const term=title.trim().toLowerCase()
      return featureRows('tasks').filter(({item,owner})=>findItem(item.id)?.item===item&&[item.title,item.text,OBJECTS[owner]?.name].filter(Boolean).join(' ').toLowerCase().includes(term)).slice(0,14)
    }})
    commandHost.register('items.update',{owner:'tasks',prepare:args=>{
      if(Object.keys(args).some(key=>!['id','due'].includes(key))||!Object.hasOwn(args,'due'))throw Error('全局修改限截止日期，请填写 --due。')
      const item=findItem(args.id)?.item
      if(!item||['blank','course'].includes(item.kind))throw Error('找不到可修改的事项，请先按名称查找。')
      if(args.due&&!validItemDate(args.due)||!args.due&&item.scheduleKind==='reminder')throw Error('请填写有效的截止日期。提醒事项必须有截止日期。')
      if((item.dueDate||'')===args.due)throw Error('截止日期没有变化。')
      return {id:item.id,expected:JSON.stringify(item),before:item.dueDate||'',after:args.due,summary:{label:item.title||item.text,before:deadlineText(item.dueDate,item.dueTime),after:deadlineText(args.due,args.due?item.dueTime:'')}}
    },commit:({id,expected,after,summary})=>{
      const item=findItem(id)?.item
      if(!item||JSON.stringify(item)!==expected)throw Error('事项已经改变，请重新预览。')
      const previous={dueDate:item.dueDate,dueTime:item.dueTime,changeLog:item.changeLog}
      item.dueDate=after
      if(!after)item.dueTime=''
      item.changeLog=[...(item.changeLog||[]),{date:dateKey(demoDate()),before:summary.before,after:summary.after,source:'应用内命令'}]
      const confirmed=JSON.stringify(item)
      syncTaskMirrors(item);closeDrawer(true);refreshAll()
      toast('已修改截止日期',{label:'撤销',run:()=>{
        const current=findItem(id)?.item
        if(!current||JSON.stringify(current)!==confirmed){toast('事项已再次变化，无法撤销这次改期。');return}
        for(const [key,value] of Object.entries(previous)){if(value===undefined)delete current[key];else current[key]=value}
        syncTaskMirrors(current);refreshAll();toast('已恢复原截止日期')
      }})
    }})
  }

  function previewItemDeadline(args) {
    const {ticket,summary}=commandHost.prepare('items.update',args)
    openDrawer('item-command')
    itemCommandPreview=ticket
    $('#item-command-target').textContent=summary.label
    $('#command-due-before').textContent=summary.before||'未设置'
    $('#command-due-after').textContent=summary.after||'未设置'
    $('#item-command-error').hidden=true
  }

  function openCommandItem(args) {
    const draft=commandHost.query('items.createDraft',args)
    openItemEditor(null)
    applyItemCommand($('#item-form'),draft,{creating:true})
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
    if(enabled('tasks'))for(const [type,items] of [['block',state.blocks],['extra',state.extraItems]]){
      for(const item of items){
        const first=taskDate(item),last=item.endDate||first
        if(item.kind==='course'||!first||key<first||key>last||(key===last&&last!==first&&item.end===0))continue
        list.push({type,id:item.id,title:item.title,start:key===first?item.start:0,end:key===last?item.end:1440,kind:item.kind,place:item.place,done:Boolean(item.done)})
      }
    }
    if (!enabled('courses')) return list.sort((a,b)=>a.start-b.start)
    const weekNo = weekNumberFor(date)
    const weeksDate = startOfWeekDate(date)
    const weekday = weekdayIndex(date)
    state.courses.filter(()=>enabled('courses')).forEach(course => {
      if (weekNo<1||weekNo>state.courseConfig.weeks||weekNo < course.weekFrom || weekNo > course.weekTo) return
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
    const previewLimit=innerWidth<=1023?(innerHeight<700?1:2):3
    let html = '<div class="cal-month">' + DAY_LABEL.map(day => `<div class="cal-month-head">${day}</div>`).join('')
    for (let index = 0; index < 42; index += 1) {
      const date = addDays(gridStart, index)
      const out = date.getMonth() !== month
      const today = dateKey(date) === dateKey(demoDate())
      const entries = entriesForDate(date)
      html += `<div data-calendar-date="${dateKey(date)}" class="cal-month-cell${out ? ' is-out' : ''}${today ? ' is-today' : ''}">
        <button class="cal-date" type="button" data-cal-day="${dateKey(date)}" aria-label="查看 ${fullDateLabel(date)}，${entries.length}条安排"><span>${date.getDate()}</span>${today ? '<i>今天</i>' : ''}</button>
        <div class="cal-cell-list">${entries.slice(0,previewLimit).map(calChip).join('')}${entries.length>previewLimit?`<button class="cal-more" type="button" data-cal-details data-cal-day="${dateKey(date)}">+${entries.length-previewLimit}</button>` : ''}</div>
      </div>`
    }
    html += '</div>'
    $('#cal-board').innerHTML = html
  }

  function renderCalWeek(cursor) {
    const start = startOfWeekDate(cursor)
    $('#cal-range-line').textContent = `${mdLabel(start)}–${mdLabel(addDays(start, 6))} · 第 ${weekNumberFor(start)} 周`
    const previewLimit=innerWidth<=1023?(innerHeight<550?1:3):Infinity
    let html = '<div class="cal-week">'
    for (let index = 0; index < 7; index += 1) {
      const date = addDays(start, index)
      const today = dateKey(date) === dateKey(demoDate())
      const entries = entriesForDate(date)
      html += `<section class="cal-week-day${today ? ' is-today' : ''}">
        <button class="cal-week-head" type="button" data-cal-day="${dateKey(date)}"><b>${DAY_LABEL[index]}</b><small>${mdLabel(date)}</small></button>
        <div class="cal-week-list">${entries.length
          ? entries.slice(0,previewLimit).map(entry => `<button class="cal-week-item${entry.type === 'course' ? ` is-course color-${entry.color}` : ` kind-${entry.kind}`}" type="button" ${entry.type === 'course' ? `data-occ-open="${entry.key}"` : `data-item-open="${entry.id}"`}><time>${fmt(entry.start)}</time><b>${esc(entry.title)}</b><small>${esc(entry.place || '')}${entry.status === 'moved' ? ' · 已调' : ''}</small></button>`).join('')
          : '<p class="cal-empty">空</p>'}${entries.length>previewLimit?`<button class="cal-more" type="button" data-cal-details data-cal-day="${dateKey(date)}">+${entries.length-previewLimit}</button>`:''}</div>
      </section>`
    }
    html += '</div>'
    $('#cal-board').innerHTML = html
  }

  function renderCalDay(cursor) {
    $('#cal-range-line').textContent = `${fullDateLabel(cursor)} · 第 ${weekNumberFor(cursor)} 周`
    const entries = entriesForDate(cursor)
    const previewLimit=innerWidth<=1023?(innerHeight<550?2:innerHeight<700?3:5):Infinity
    const courseCount = entries.filter(entry => entry.type === 'course').length
    $('#cal-board').innerHTML = `<section class="cal-day">
      <header class="cal-day-head"><div><b>${fullDateLabel(cursor)}</b><small>${entries.length} 条 · 课程 ${courseCount} 节</small></div><button class="mini-btn" type="button" data-item-new data-item-date="${dateKey(cursor)}"><svg class="icon icon-sm"><use href="#i-plus"/></svg>在这天新建</button></header>
      <ul class="cal-day-list">${entries.length
        ? entries.slice(0,previewLimit).map(entry => `<li class="${entry.type === 'course' ? 'is-course' : ''}">
          <div class="cal-day-time"><b>${fmt(entry.start)}</b><small>${fmt(entry.end)}</small></div>
          <div class="cal-day-main"><b>${esc(entry.title)}</b><small>${esc(entry.place || '')}${entry.status === 'moved' ? ' · 由原课次调入' : ''}</small></div>
          <span class="chip chip-xs">${entry.type === 'course' ? '课程' : KIND_LABEL[entry.kind] || '事项'}</span>
          <button class="mini-btn" type="button" ${entry.type === 'course' ? `data-occ-open="${entry.key}"` : `data-item-open="${entry.id}"`}>打开</button>
        </li>`).join('')
        : '<li class="cal-empty-row">这一天还没有安排。</li>'}</ul>${entries.length>previewLimit?`<button class="mini-btn" type="button" data-cal-details data-cal-day="${dateKey(cursor)}">查看当天全部 ${entries.length} 条安排</button>`:''}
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
    renderCalendarSidebar()
    queueBoardFit()
  }

  function setCalMode(mode) {
    if (!['month', 'week', 'day'].includes(mode)) return
    state.calMode = mode
    renderCalendar()
  }

  function openCalendarTask(id){const rows=featureRows('tasks'),index=rows.findIndex(row=>row.item.id===id);if(index<0||!enabled('tasks'))return;collectionKind='tasks';openRecordEditor(index)}
  const calendarExpanded={}
  function taskOverdue(item){
    if(item.done)return false
    const date=item.dueDate||item.endDate||taskDate(item),today=dateKey(demoDate())
    const time=item.dueDate?timeToMinutes(item.dueTime||''):null
    return Boolean(date&&(date<today||date===today&&time!==null&&time<systemDemo.clock))
  }
  function taskEmphasis(item){return taskOverdue(item)?'<span class="task-emphasis is-overdue">已逾期</span>':''}
  function calendarTaskLink({item},plan=false){return `<div class="calendar-support-row"><button class="calendar-task-link" type="button" data-calendar-task="${esc(item.id)}"><b class="task-row-heading">${taskHeading(item,item.title||item.text)}</b>${taskMetadata(item,item.dueDate?`截止 ${deadlineText(item.dueDate,item.dueTime)}`:item.followUpDate?`跟进 ${item.followUpDate}`:item.when?`原记录：${item.when}`:item.lifeStatus==='waiting'?'等待回复':item.lifeStatus==='clarify'?'待确认':taskDate(item)?`原安排 ${taskDate(item)}`:'尚未确定日期')}</button>${plan&&item.scheduleKind!=='reminder'?`<button class="text-btn" type="button" data-calendar-plan="${esc(item.id)}">去安排</button>`:''}</div>`}
  function calendarGroup(id,title,rows,renderRow,description='',extra='',side=false){
    const expanded=!!calendarExpanded[id],preview=expanded?rows:rows.slice(0,4)
    return `<section class="${side?'calendar-side-section':'calendar-support-card'}" data-calendar-group="${id}"><div class="calendar-side-section-head"><h3>${title} <small>${rows.length}</small></h3>${extra}</div>${description?`<p class="calendar-group-copy">${description}</p>`:''}${preview.map(renderRow).join('')||'<p class="calendar-side-empty">暂时没有待处理内容。</p>'}${rows.length>4?`<button class="text-btn calendar-expand" type="button" data-calendar-expand="${id}" aria-expanded="${expanded}">${expanded?'收起':`展开其余 ${rows.length-4} 项`}</button>`:''}</section>`
  }
  function daySidebarEntry(entry){
    if(entry.type==='course')return `<button class="calendar-task-link" type="button" data-occ-open="${esc(entry.key)}"><b>${esc(entry.title)}</b><small>${fmt(entry.start)}–${fmt(entry.end)} · ${esc(entry.room||'未填地点')}</small></button>`
    const item=findItem(entry.id)?.item||entry
    return `<div class="calendar-side-task${entry.done?' is-done':''}">${completionButton(entry,'data-calendar-complete',entry.id)}<button class="calendar-task-link" type="button" data-calendar-task="${esc(entry.id)}"><b class="task-row-heading">${taskHeading(item,entry.title)}</b>${taskMetadata(item,`${fmt(entry.start)}–${fmt(entry.end)}`)}</button></div>`
  }
  function renderCalendarSidebar(){
    const date=parseDateKey(state.calCursor),key=dateKey(date),limit=dateKey(addDays(date,7)),entries=entriesForDate(date),tasks=enabled('tasks')?featureRows('tasks').filter(({item})=>!item.done):[]
    const noSlot=({item})=>!taskDate(item)||!Number.isInteger(item.start)||!Number.isInteger(item.end)
    const hasClue=({item})=>!!(item.dueDate||item.followUpDate||item.when||['clarify','waiting'].includes(item.lifeStatus))
    const unplanned=tasks.filter(row=>!taskDate(row.item)&&!hasClue(row)),pending=tasks.filter(row=>row.item.scheduleKind!=='reminder'&&(noSlot(row)&&(hasClue(row)||taskDate(row.item))||taskDate(row.item)&&(row.item.endDate||taskDate(row.item))<key))
    const due=tasks.filter(({item})=>item.dueDate&&item.dueDate<=limit).sort((a,b)=>a.item.dueDate.localeCompare(b.item.dueDate))
    const follow=tasks.filter(({item})=>['clarify','waiting'].includes(item.lifeStatus)||item.followUpDate&&item.followUpDate<=limit)
    const activeEntries=entries.filter(entry=>!entry.done),doneEntries=entries.filter(entry=>entry.done)
    $('#calendar-side').innerHTML=`<div class="calendar-side-head"><h2>${fullDateLabel(date)}</h2><p>${esc(state.courseConfig.name)} · ${entries.length} 条安排</p><label class="field"><span class="sr-only">跳转日期</span><input class="input" type="date" id="calendar-date-jump" value="${key}"/></label></div><section class="calendar-side-section" data-calendar-group="day"><div class="calendar-side-section-head"><h3>当天安排</h3>${enabled('tasks')?`<button class="text-btn" type="button" data-item-new data-item-date="${key}">添加</button>`:''}</div>${activeEntries.map(daySidebarEntry).join('')||(!doneEntries.length?'<p class="calendar-side-empty">当天还没有安排。</p>':'')}${completedGroup('calendar',doneEntries,doneEntries.map(daySidebarEntry).join(''))}</section>${enabled('tasks')?calendarGroup('unplanned','未安排',unplanned,row=>calendarTaskLink(row,true),'没有日期和具体安排线索，先保留在这里。','<button class="text-btn" type="button" data-calendar-undated>打开事项</button>',true)+calendarGroup('pending','待安排 / 待调整',pending,row=>calendarTaskLink(row,true),'有截止或跟进线索，或原安排已过；由你确认时间。','',true):''}`
    const inbox=state.inbox.filter(item=>enabled(({task:'tasks',note:'notes',cost:'costs',milestone:'tasks'})[item.type]||'tasks'))
    const widgets=[]
    if(enabled('tasks')){
      widgets.push(calendarGroup('deadlines','临近与已过截止',due,row=>calendarTaskLink(row),`截至 ${limit}，保留尚未完成的截止事项。`))
      widgets.push(calendarGroup('follow','待确认与跟进',follow,row=>calendarTaskLink(row), '等待回复与需要问清的要求，也需要被看见。'))
    }
    if(enabled('belongings')){
      const items=featureRows('belongings').filter(({item})=>!['returned','archived'].includes(item.status)&&item.dueDate&&item.dueDate<=limit)
      widgets.push(calendarGroup('belongings','物品期限',items,({item})=>`<button class="calendar-task-link" type="button" data-calendar-record="${esc(item.id)}" data-calendar-kind="belongings"><b>${esc(item.name)}</b><small>${esc(item.dueDate)} · ${item.dueDate<key?'已到期，待核对':'近期归还 / 到期'}</small></button>`,'借还、保修与票证只按你填写的期限核对。'))
    }
    $('#calendar-support').innerHTML=widgets.length?`<div class="calendar-support-head"><div><h2>待处理与相关内容</h2><p>这里保留未完成的后续，确认后才进入安排。</p></div><div class="feature-actions">${enabled('tasks')?'<button class="mini-btn" type="button" data-open="review">轻复盘</button>':''}${enabled('notes')?'<button class="mini-btn" type="button" data-calendar-note-new>记一条随记</button>':''}</div></div><div class="calendar-support-grid">${widgets.join('')}</div>`:''
    $$('#cal-board [data-cal-day]').forEach(button=>{const selected=button.dataset.calDay===key;button.classList.toggle('is-selected',selected);button.setAttribute('aria-pressed',String(selected))})
  }
  function bindCalendarSidebar(){
    $('#today-overdue-jump').addEventListener('click',()=>{
      const heading=$('#today-overdue h2')
      if(!heading)return
      heading.focus({preventScroll:true})
      heading.scrollIntoView({block:'start',behavior:reduced?'auto':'smooth'})
    })
    document.addEventListener('change',event=>{if(event.target.id==='calendar-date-jump'&&event.target.value){state.calCursor=event.target.value;renderCalendar()}})
    document.addEventListener('click',event=>{
      const overdueButton=event.target.closest('#today-overdue [data-calendar-task],#today-deadlines [data-calendar-task],#occ-body [data-calendar-task]')
      if(overdueButton){openCalendarTask(overdueButton.dataset.calendarTask);return}
      if(!enabled('calendar'))return
      const button=event.target.closest('button')
      if(!button){const cell=event.target.closest('[data-calendar-date]');if(cell)openCalDay(cell.dataset.calendarDate);return}
      if(button.dataset.calendarExpand){calendarExpanded[button.dataset.calendarExpand]=!calendarExpanded[button.dataset.calendarExpand];renderCalendarSidebar();return}
      if(button.dataset.calendarTask){openCalendarTask(button.dataset.calendarTask);return}
      if(button.dataset.calendarPlan){const item=findItem(button.dataset.calendarPlan);if(item&&enabled('tasks'))openItemEditor(item.item.id,button,state.calCursor);return}
      if(button.dataset.calendarComplete){toggleDone(button.dataset.calendarComplete,button);return}
      if(button.hasAttribute('data-calendar-undated')){showCollection('tasks');recordStatus='undated';renderCollection();return}
      if(button.dataset.calendarRecord){const kind=button.dataset.calendarKind;if(!enabled(kind))return;const index=featureRows(kind).findIndex(row=>row.item.id===button.dataset.calendarRecord);if(index<0)return;collectionKind=kind;openRecordEditor(index);return}
      if(button.hasAttribute('data-calendar-note-new')){if(!enabled('notes'))return;collectionKind='notes';openRecordEditor();return}
      if(button.dataset.calendarInbox)openInboxEntry(button.dataset.calendarInbox)
    })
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
    state.calCursor = dateKey(demoDate())
    renderCalendar()
  }

  function openCalDay(key) {
    const restoreFocus = document.activeElement?.closest('#cal-board [data-cal-day]')?.dataset.calDay === key
    state.calCursor = key
    renderCalendar()
    if (restoreFocus) $('#cal-board [data-cal-day="' + key + '"]')?.focus({preventScroll:true})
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
    const weekNo = weekNumberFor(weekStart)
    const stamp = date => `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
    const timeStamp = (date, minutes) => `${stamp(date)}T${pad2(Math.floor(minutes / 60))}${pad2(minutes % 60)}00`
    const events = []
    state.courses.forEach(course => {
      if (weekNo<1||weekNo>state.courseConfig.weeks||weekNo < course.weekFrom || weekNo > course.weekTo) return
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

  function parseCsv(text, strict = false) {
    const rows = []
    let row = []
    let cell = ''
    let quote = false
    let afterQuote = false
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index]
      if (quote) {
        if (char === '"') {
          if (text[index + 1] === '"') { cell += '"'; index += 1 }
          else {quote = false;afterQuote = true}
        } else cell += char
      } else if (char === '"') {
        if(strict&&(cell.trim()||afterQuote))throw new Error('CSV 引号位置有误。')
        quote = true
      }
      else if (char === ',') { row.push(cell); cell = '';afterQuote = false }
      else if (char === '\n' || strict&&char==='\r'&&text[index+1]!=='\n') { row.push(cell); rows.push(row); row = []; cell = '';afterQuote = false }
      else if (char !== '\r') {
        if(strict&&afterQuote&&char.trim())throw new Error('CSV 引号后应为逗号或换行。')
        cell += char
      }
    }
    if(strict&&quote)throw new Error('CSV 中有未闭合的引号。')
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
      if (!(Number.isInteger(weekFrom)&&Number.isInteger(weekTo)&&weekFrom >= 1 && weekFrom <= state.courseConfig.weeks && weekTo >= 1 && weekTo <= state.courseConfig.weeks && weekFrom <= weekTo)) issues.push('周次范围不正确')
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
    const tableId=state.activeCourseTableId
    if (!file) return
    if (file.size > 1024 * 1024) { toast('CSV 超过 1 MB，概念版不读取。'); return }
    const text=await file.text();if(tableId!==state.activeCourseTableId){toast('课表已切换，请在目标课表重新导入。');return}
    const { parsed, errors } = readCsvCourses(text)
    const duplicates = []
    const additions = parsed.filter(course => {
      const exists = state.courses.some(entry => entry.name === course.name && entry.day === course.day && entry.start === course.start && entry.end === course.end && entry.weekFrom === course.weekFrom && entry.weekTo === course.weekTo)
      if (exists) { duplicates.push(course.name); return false }
      return true
    })
    state.pendingCsv = { tableId,signature:courseSettingsIdentity(),rows: additions, errors, duplicates, total: parsed.length + errors.length }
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
    if(state.pendingCsv.tableId!==state.activeCourseTableId||state.pendingCsv.signature!==courseSettingsIdentity()){toast('课表内容已变化，请重新导入。');return}
    const snapshot = snapshotBusiness()
    const additions = state.pendingCsv.rows.map((course, index) => ({ ...course, id: `c-csv-${Date.now()}-${index}` }))
    state.courses.push(...additions)
    state.pendingCsv = null
    closeDrawer()
    renderCourses()
    renderCalendar()
    renderToday()
    toast(`已导入 ${additions.length} 门课程`, { label: '撤销', run: () => { restoreBusiness(snapshot);refreshAll();toast('已撤销导入') } })
  }

  // ---------- command palette ----------

  const COMMANDS = [
    { id: 'capture-chat', feature: 'inbox', label: '收进来 · 群消息', hint: '收件箱', icon: 'i-chat', run: () => { openDrawer('capture'); setSource('chat') } },
    { id: 'capture-email', feature: 'inbox', label: '收进来 · 邮件', hint: '收件箱', icon: 'i-mail', run: () => { openDrawer('capture'); setSource('email') } },
    { id: 'capture-web', feature: 'inbox', label: '收进来 · 网页', hint: '收件箱', icon: 'i-globe', run: () => { openDrawer('capture'); setSource('web') } },
    { id: 'capture-photo', feature: 'inbox', label: '收进来 · 拍照', hint: '收件箱', icon: 'i-camera', run: () => { openDrawer('capture'); setSource('photo') } },
    { id: 'today', label: '打开今天', hint: '视图', icon: 'i-calendar', run: () => setView('today') },
    { id: 'courses', label: '打开课程表', hint: '视图', icon: 'i-grid', run: () => setView('courses') },
    { id: 'calendar', label: '打开日历', hint: '视图', icon: 'i-calendar', run: () => setView('calendar') },
    { id: 'item-new', label: '新建事项', hint: '事项', icon: 'i-plus', run: () => openItemEditor(null) },
    { id: 'course-new', label: '新建课程', hint: '课程', icon: 'i-course', run: () => { setView('courses'); openCourseEditor(null) } },
    { id: 'notes', label: '随记管理', hint: '笔记', icon: 'i-note', run: () => openNotesManager() },
    { id: 'contest', label: '结构设计竞赛', hint: '对象', icon: 'i-diamond', run: () => { openObject('contest'); setObjTab('tasks') } },
    { id: 'mechanics', label: '材料力学', hint: '对象', icon: 'i-course', run: () => openObject('mechanics') },
    { id: 'map', label: '功能全貌', hint: '功能索引', icon: 'i-map', run: () => setView('map') },
    { id: 'expense-analysis', feature: 'costs', label: '消费分析', hint: '费用', icon: 'i-receipt', run: () => setView('expense-analysis') },
    { id: 'assistant-blank', label: '今晚留两段空', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('今晚留两段空着') } },
    { id: 'assistant-move', label: '把建模挪到 20:00', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('把周四的建模挪到晚上八点') } },
    { id: 'assistant-print', label: '提醒打印报名表', hint: '助手', icon: 'i-spark', run: () => { openAssistant(); ask('今晚提醒我打印报名表') } },
    { id: 'account', label: '账号中心', hint: '账号', icon: 'i-cloud', run: () => openAccountCenter() },
    { id: 'plugins', label: '功能管理与诊断', hint: '设置', icon: 'i-plug', run: () => openDrawer('plugins') },
    { id: 'native', label: '设置', hint: '本机数据、提醒与运行', icon: 'i-settings', run: () => openDrawer('settings') },
    { id: 'export', label: '导出 JSON 备份', hint: '数据', icon: 'i-download', run: () => exportBackup() },
    { id: 'import', label: '恢复 JSON 备份', hint: '数据', icon: 'i-download', run: () => openBackupPicker() }
  ]

  const slashPages=[
    ['today','今天','i-calendar'],['inbox','收件箱','i-inbox'],['calendar','日历','i-calendar'],
    ['courses','课程表','i-course'],['objects','对象','i-diamond'],['tasks','事项','i-check'],
    ['notes','随记','i-note'],['members','联系人','i-users'],['costs','费用','i-receipt'],['files','附件','i-file']
  ]
  const slashEditors=[
    ['task','事项','tasks','i-check',()=>openItemEditor(null)],
    ['note','随记','notes','i-note',()=>{showCollection('notes');openRecordEditor()}],
    ['contact','联系人','members','i-users',()=>{showCollection('members');openRecordEditor()}]
  ]
  const slashCatalog=[
    {name:'open',usage:'/open <页面>',hint:'切换页面',icon:'i-folder-open'},
    {name:'new',usage:'/new <类型>',hint:'打开新建表单',icon:'i-plus'},
    {name:'find',usage:'/find <关键词>',hint:'查找记录',icon:'i-search'},
    {name:'items',usage:'/items <find | create | update>',hint:'查找、新建或修改事项截止',icon:'i-check',feature:'tasks'},
    {name:'help',usage:'/help',hint:'查看命令列表',icon:'i-list'}
  ]
  const inSlashMode=()=>state.paletteQuery.trimStart().startsWith('/')

  function itemSlashMatches(input,arg) {
    if(!enabled('tasks'))return []
    if(!arg||/^[a-z]+$/.test(arg))return Object.entries(JeeWeaveCommands.syntax).filter(([name])=>name.startsWith(arg)).map(([name,entry])=>({
      id:`item-syntax-${name}`,feature:'tasks',label:entry.usage,hint:({find:'查找事项',create:'新建事项草稿',update:'预览截止日期变更'})[name],icon:'i-check',
      fill:`/items ${name} ${name==='update'?'--id ':name==='find'?'--title ':'--title '}`,completion:`/items ${name} `
    }))
    try {
      const {action,args}=JeeWeaveCommands.parse(input)
      if(action==='find')return commandHost.query('items.find',args).map(({item,owner})=>({
        id:`items-find-${item.id}`,feature:'tasks',label:item.title||item.text,hint:[enabled('objects')?OBJECTS[owner]?.name:'',item.id].filter(Boolean).join(' · '),icon:'i-check',
        completion:JeeWeaveCommands.format('update',{id:item.id,due:item.dueDate||''}),run:()=>openItemEditor(item.id)
      }))
      return [{id:`items-${action}-preview`,feature:'tasks',label:action==='create'?'打开新建事项草稿':'预览修改截止',hint:args.title||args.id||'确认时才保存',icon:'i-check',run:()=>{
        try {if(action==='create')openCommandItem(args);else previewItemDeadline(args)} catch(error){toast(error.message)}
      }}]
    } catch(error) {
      return [{id:'items-syntax-error',feature:'tasks',label:'检查事项命令',hint:error.message,icon:'i-check',fill:input}]
    }
  }

  function slashMatches(){
    const match=state.paletteQuery.trimStart().match(/^\/([^\s]*)(?:\s+([\s\S]*))?$/)
    if(!match)return []
    const verb=match[1].toLowerCase(),arg=(match[2]||'').trim().toLowerCase()
    if(verb==='items')return itemSlashMatches(state.paletteQuery,arg)
    if(verb==='find')return recordMatches(arg)
    if(verb==='open')return slashPages.filter(([id,label])=>id.startsWith(arg)||label.includes(arg)).map(([id,label,icon])=>({
      id:`slash-open-${id}`,feature:id,label:`/open ${id}`,hint:label,icon,completion:`/open ${id}`,
      run:()=>RECORD_KINDS.includes(id)?showCollection(id):setView(id)
    }))
    if(verb==='new')return slashEditors.filter(([id,label])=>id.startsWith(arg)||label.includes(arg)).map(([id,label,feature,icon,run])=>({
      id:`slash-new-${id}`,feature,label:`/new ${id}`,hint:`新建${label}`,icon,run,completion:`/new ${id}`
    }))
    if(arg)return []
    return slashCatalog.filter(entry=>entry.name.startsWith(verb)).map(entry=>({
      id:`slash-${entry.name}`,feature:entry.feature,label:entry.usage,hint:entry.hint,icon:entry.icon,
      completion:entry.name==='help'?'/help':`/${entry.name} `,
      fill:entry.name==='help'?'/':`/${entry.name} `
    }))
  }

  function recordMatches(query) {
    if(!query)return []
    const results=[],matches=(...parts)=>parts.filter(Boolean).join(' ').toLowerCase().includes(query)
    if(enabled('objects'))Object.entries(OBJECTS).forEach(([id,obj])=>{if(matches(obj.name,obj.kicker,obj.description))results.push({id:`rec-object-${id}`,feature:'objects',label:obj.name,hint:'对象 · 打开',icon:obj.icon,run:()=>openObject(id)})})
    const icons={tasks:'i-check',notes:'i-note',costs:'i-receipt',members:'i-users',files:'i-file',belongings:'i-box'}
    RECORD_KINDS.filter(enabled).forEach(kind=>featureRows(kind).forEach(({item,owner})=>{
      const projects=kind==='members'?contactProjects(item,owner):owner?[owner]:[]
      const names=enabled('objects')?projects.map(id=>OBJECTS[id]?.name).filter(Boolean):[]
      if(!matches(item.title,item.text,item.name,item.body,item.meta,item.place,item.note,item.contact,item.phone,item.email,item.location,...names))return
      results.push({id:`rec-${kind}-${item.id}`,feature:kind,label:item.title||item.text||item.name,task:kind==='tasks'?item:null,hint:`${featureNames[kind]} · ${item.done&&kind==='tasks'?'已完成 · ':''}${names.join('、')||'独立记录'}`,icon:icons[kind],run:()=>{
        if(!enabled(kind))return
        const index=featureRows(kind).findIndex(row=>row.item.id===item.id)
        if(index<0){toast('记录已变化，请重新搜索。');return}
        showCollection(kind);openRecordEditor(index)
      }})
    }))
    if(enabled('courses'))state.courses.forEach(course=>{if(matches(course.name,course.teacher,course.room)){const tableId=state.activeCourseTableId;results.push({id:`rec-course-${course.id}`,feature:'courses',label:course.name,hint:`课程 · ${DAY_LABEL[course.day]} ${periodRange(course.start,course.end)}`,icon:'i-course',run:()=>{if(tableId!==state.activeCourseTableId||!enabled('courses')){toast('课表已切换，请重新搜索。');return}setView('courses');openCourseEditor(course.id)}})}})
    return results.slice(0,14)
  }
  function commandAvailable(command){
    if(command.feature)return enabled(command.feature)
    const id=command.id,key=({'item-new':'tasks','course-new':'courses',contest:'objects',mechanics:'objects',notes:'notes',today:'today',courses:'courses',calendar:'calendar',map:'map'})[id]
    if(['contest','mechanics'].includes(id)&&!OBJECTS[id])return false
    if(id.startsWith('assistant-'))return enabled('assistant')&&enabled('tasks')
    return !key||enabled(key)
  }
  function paletteMatches(){
    if(inSlashMode())return slashMatches().filter(commandAvailable)
    const query=state.paletteQuery.trim().toLowerCase()
    const commands=COMMANDS.filter(command=>commandAvailable(command)&&(!query||`${command.label} ${command.hint}`.toLowerCase().includes(query)))
    return query?[...commands,...recordMatches(query)]:commands
  }

  function renderPalette() {
    const list=$('#palette-list'),slash=inSlashMode()
    const matches=paletteMatches()
    const awaitingTerm=slash&&/^\/find\s*$/i.test(state.paletteQuery.trimStart())
    $('#palette').classList.toggle('palette-slash',slash)
    $('[data-palette-mode]').setAttribute('aria-pressed',String(slash))
    $('#palette-context').textContent=slash?'斜杠命令 · Tab 补全 · Enter 执行':'输入 / 查看斜杠命令'
    if (!matches.length) {
      state.paletteIndex = 0
      const message=awaitingTerm?'在 /find 后输入关键词，例如 /find 节点板。':slash?'没有匹配的命令或记录。输入 /help 查看命令。':'没有匹配的命令或记录。试试「邮件」或「节点板」。'
      list.innerHTML=`<li class="palette-empty" role="presentation">${message}</li>`
      $('#palette-input').removeAttribute('aria-activedescendant')
      return
    }
    state.paletteIndex = Math.min(Math.max(state.paletteIndex, 0), matches.length - 1)
    list.innerHTML = matches.map((command, index) => `<li id="cmd-${esc(command.id)}" role="option" aria-selected="${index === state.paletteIndex}">
      <button class="palette-item${index === state.paletteIndex ? ' is-active' : ''}" type="button" tabindex="-1" data-command="${esc(command.id)}">
        <svg class="icon" aria-hidden="true"><use href="#${esc(command.icon)}"/></svg><b${command.completion?' class="slash-syntax"':''}>${command.task?priorityGlyph(command.task):''}${esc(command.label)}</b><small>${esc(command.hint)}</small>
      </button></li>`).join('')
    $('#palette-input').setAttribute('aria-activedescendant', `cmd-${matches[state.paletteIndex].id}`)
  }

  function setPaletteQuery(value){
    const input=$('#palette-input')
    if(input.value!==value)input.value=value
    state.paletteQuery=value
    state.paletteIndex=0
    renderPalette()
  }

  function openPalette(query='') {
    if(baseOnly())return
    closeAssistant(false)
    closeDrawer(true)
    state.lastFocus = document.activeElement
    const palette = $('#palette')
    palette.hidden = false
    state.overlay = palette
    document.body.classList.add('is-locked')
    setPaletteQuery(query)
    $('#palette-input').focus({preventScroll:true})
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
    if (!command||!commandAvailable(command)) return
    if(command.fill){setPaletteQuery(command.fill);$('#palette-input').focus({preventScroll:true});return}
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

  function completePalette(){
    const completion=paletteMatches()[state.paletteIndex]?.completion
    if(!completion||completion===state.paletteQuery)return false
    setPaletteQuery(completion)
    return true
  }

  // ---------- events ----------

  function toggleAlarm(id, trigger) {
    const focusScope=trigger.closest('#today-timeline,.obj-panels')||document
    const restoreFocus=document.activeElement===trigger
    const block = findItem(id)?.item
    let on
    if (block) {
      block.alarm = !block.alarm
      if(!block.alarm)block.lead=0;else if(!block.lead)block.lead=30
      on = block.alarm
    } else {
      if (state.alarms.has(id)) state.alarms.delete(id)
      else state.alarms.add(id)
      on = state.alarms.has(id)
    }
    $$('[data-alarm]').filter(button=>button.dataset.alarm===id).forEach(button => {
      button.classList.toggle('is-on', on)
      button.setAttribute('aria-pressed', String(on))
    })
    renderToday()
    if (state.view === 'object') {
      renderPanels(OBJECTS[state.object])
    }
    if(restoreFocus)$$('[data-alarm]',focusScope).find(button=>button.dataset.alarm===id)?.focus({preventScroll:true})
    toast(on ? '本页提醒已开启；关闭网页后不提醒' : '本页提醒已关闭')
  }

  function toggleDone(id, trigger) {
    const block = findItem(id)?.item
    if (!block||!enabled('tasks')) return
    if(!toggleLifeDone(block))return
    refreshAll()
    const scope = $(`.view[data-panel="${state.view}"]`)
    const moved=$$('[data-complete-id]', scope || document).find(button=>button.dataset.completeId===id)
    const focus=moved?.closest('details:not([open])')?.querySelector('summary')||moved
    focus?.focus({preventScroll:true})
    if (trigger?.isConnected) trigger.focus({preventScroll:true})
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
      .filter(node => node.tabIndex>=0 && node.offsetParent !== null && !node.closest('[hidden], [inert]'))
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
      const command = target.closest('[data-command]')
      if (command) { runCommand(command.dataset.command); return }
      if(target.closest('[data-palette-mode]')){setPaletteQuery(inSlashMode()?'':'/');$('#palette-input').focus({preventScroll:true});return}
      if (target.id === 'palette'||target.closest('[data-palette-close]')) { closePalette(); return }

      if (target.closest('[data-item-command-apply]')) {
        const form=$('#item-form'), error=$('#item-error')
        try {
          const {action,args}=JeeWeaveCommands.parse($('#item-command-text').value), id=form.elements.id.value
          if(action!==(id?'update':'create')||id&&args.id!==id)throw Error('请保留当前操作和事项编号。')
          applyItemCommand(form,args)
          toast('命令已应用到表单，保存后生效。')
        } catch (cause) {error.textContent=cause.message;error.hidden=false}
        return
      }
      if (target.closest('[data-item-command-confirm]')) {
        const error=$('#item-command-error')
        try {commandHost.confirm(itemCommandPreview)} catch (cause) {error.textContent=cause.message;error.hidden=false}
        return
      }
      const assistantDraft=target.closest('[data-assistant-item-draft]')
      if(assistantDraft){
        if(!enabled('assistant'))return
        try {openCommandItem(JeeWeaveCommands.parse(assistantItemDrafts.get(assistantDraft)).args)} catch (cause) {toast(cause.message)}
        return
      }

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

      const rowAction = !target.closest('button') && target.closest('.tl-card')?.querySelector('.tl-main')
      if (rowAction) { rowAction.click(); return }
      const itemNew = target.closest('[data-item-new]')
      if (itemNew) { openItemEditor(null, itemNew, itemNew.dataset.itemDate); return }
      const itemOpen = target.closest('[data-item-open]')
      if (itemOpen) {
        if (assignmentDemo && itemOpen.dataset.itemOpen === ASSIGNMENT_ID) openAssignmentReview(itemOpen)
        else openItemEditor(itemOpen.dataset.itemOpen, itemOpen)
        return
      }
      if (target.closest('[data-item-delete]')) { deleteItem($('#item-form [name="id"]').value); return }
      const courseTask=target.closest('[data-course-task-new]')
      if(courseTask){
        if(!enabled('courses')||!enabled('tasks'))return
        const key=courseTask.dataset.courseTaskNew,[courseId,originalDate]=key.split('@'),course=state.courses.find(entry=>entry.id===courseId)
        if(course&&validItemDate(originalDate)){
          openItemEditor(null,courseTask,null,{tableId:state.activeCourseTableId,courseId,originalDate,occurredDate:state.occurrenceEdits[key]?.date||originalDate,label:course.name})
          applyItemCommand($('#item-form'),{due:''},{creating:true})
        }
        return
      }

      const courseNew = target.closest('[data-course-new]')
      if (courseNew) { openCourseEditor(null, courseNew); return }
      const courseOpen = target.closest('[data-course-open]')
      if (courseOpen) { openCourseEditor(courseOpen.dataset.courseOpen, courseOpen);return }
      if (target.closest('[data-course-delete]')) { deleteCourse($('#course-form [name="id"]').value); return }
      const courseWeek = target.closest('[data-course-week]')
      if (courseWeek) {
        const current=weekNumberFor(addDays(WEEK_START,state.courseWeek*7))
        selectCourseWeek(courseWeek.dataset.courseWeek==='0'?weekNumberFor(demoDate()):current+Number(courseWeek.dataset.courseWeek))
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
      if (calDay) { openCalDay(calDay.dataset.calDay);if(calDay.hasAttribute('data-cal-details'))$('#calendar-side').scrollIntoView({block:'start',behavior:reduced?'auto':'smooth'});return }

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
      if (target.closest('#export-ics, [data-export-courses-ics]')) { exportCoursesIcs(); return }
      if (target.closest('#import-csv')) { $('#csv-file').value = ''; $('#csv-file').click(); return }
      if (target.closest('#csv-confirm')) { confirmCsvImport(); return }
      if (target.closest('#backup-confirm')) { confirmBackup(); return }
      if (target.closest('#dev-export')) { exportBackup(); return }
      if (target.closest('#dev-import')) { openBackupPicker(); return }
      if (target.closest('#dev-reset')) { openDrawer('settings',target);setWorkspaceConfirmation('reset');return }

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
        renderStages(OBJECTS[id]);renderProjectDirectory()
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

      const view = target.closest('[data-view]')
      if (view) { if(view.closest('#drawer-mobile-menu'))closeDrawer(true);setView(view.dataset.view);return }

      const object = target.closest('[data-object]')
      if (object) { if(object.closest('#drawer-mobile-menu'))closeDrawer(true);openObject(object.dataset.object);return }

      const prompt = target.closest('[data-assistant-prompt]')
      if (prompt) { openAssistant(); ask(prompt.dataset.assistantPrompt); return }

      const assistMode = target.closest('[data-assist-mode]')
      if (assistMode) {
        setAssistantMode(assistMode.dataset.assistMode)
        if (assistMode.dataset.assistMode === 'float') {
          $('#assistant').classList.add('is-open')
          document.body.classList.add('assist-float-open')
          syncAssistantVisibility()
          $('#ask-input').focus({ preventScroll: true })
        }
        return
      }
      if (target.closest('[data-open-palette]')) { openPalette(); return }
      if (target.closest('[data-toggle-projects]')) { toggleProjects(); return }
      if (target.closest('[data-assistant-open]')) { openAssistant(); return }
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



      const inboxEdit=target.closest('[data-inbox-edit]')
      const assignmentReview=target.closest('[data-assignment-review]')
      if(assignmentReview){openAssignmentReview(assignmentReview);return}
      if(target.closest('[data-assignment-confirm]')){confirmAssignmentChange();return}
      if(target.closest('[data-assignment-undo]')){undoAssignmentChange();return}
      if(target.closest('[data-assignment-source]')){
        closeDrawer(true)
        openInboxEntry(ASSIGNMENT_NOTICE_ID)
        const original = $(`[data-inbox-id="${ASSIGNMENT_NOTICE_ID}"] .inbox-source`)
        if (original) original.open = true
        return
      }
      const inboxPreview=target.closest('[data-today-inbox]')
      if(inboxPreview){openInboxEntry(inboxPreview.dataset.todayInbox);return}
      if(inboxEdit){const form=inboxEdit.closest('.inbox-item').querySelector('form');form.hidden=false;form.elements.text.focus();return}
      if(target.closest('[data-inbox-cancel]')){target.closest('form').hidden=true;return}
      const inboxDelete=target.closest('[data-inbox-delete]')
      if(inboxDelete){const snapshot=snapshotBusiness();state.inbox=state.inbox.filter(item=>item.id!==inboxDelete.dataset.inboxDelete);refreshAll();undoBusiness(snapshot,'原收件记录已删除');return}
      const inboxSchedule=target.closest('[data-inbox-schedule]')
      if(inboxSchedule){const item=state.inbox.find(item=>item.id===inboxSchedule.dataset.inboxSchedule);if(!item||!enabled('tasks'))return;openItemEditor(null,inboxSchedule);editingInbox=item;const form=$('#item-form');form.elements.title.value=item.text.replace(/\s+/g,' ').trim().slice(0,40);form.elements.note.value=(item.meta||'').slice(0,200);return}
      const tlToggle = target.closest('[data-tl-toggle]')
      if (tlToggle) { toggleDone(tlToggle.dataset.tlToggle,tlToggle); return }
      const projectToggle=target.closest('[data-project-task-done]')
      if(projectToggle){toggleDone(projectToggle.dataset.projectTaskDone,projectToggle);return}

      const alarm = target.closest('[data-alarm]')
      if (alarm) { toggleAlarm(alarm.dataset.alarm,alarm); return }

      const source = target.closest('[data-source]')
      if (source) { setSource(source.dataset.source); return }

      const type = target.closest('[data-type]')
      if (type) {
        setExtractType(type.dataset.type)
        if (!$('#extract').hidden) renderExtract()
        return
      }

      const stage = target.closest('[data-stage]')
      if (stage) {
        state.stages[state.object] = Number(stage.dataset.stage)
        renderStages(OBJECTS[state.object]);renderProjectDirectory()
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

    })

    document.addEventListener('change', event => {
      const target = event.target
      if(target.id==='capture-custom-type'){cancelCapture();$('#extract').hidden=true;return}
      if (target.matches('[data-extract-index]')) {
        const index = Number(target.dataset.extractIndex)
        if (target.checked) state.extractChecked.add(index)
        else state.extractChecked.delete(index)
        target.closest('.extract-item')?.classList.toggle('is-off', !target.checked)
        syncExtractSelection()
        return
      }
      if (target.id === 'follow-page') {
        state.followPage = target.checked
        return
      }
      if (target.matches('[data-extract-text]')) {
        state.extractEdits.set(Number(target.dataset.extractText), target.value)
        syncExtractSelection()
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
      if(form.matches('[data-inbox-edit-form]')){event.preventDefault();const item=state.inbox.find(item=>item.id===form.dataset.inboxEditForm),text=form.elements.text.value.trim();if(!item||!text)return;const snapshot=snapshotBusiness();item.text=text;refreshAll();undoBusiness(snapshot,'收件原文已更新');return}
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
        const snapshot=snapshotBusiness(),task={id:freshId('object-task'),text:title,meta:today?'刚加入 · 已排进今天':'刚加入 · 还没排期',when:today?'今天':when,done:false}
        obj.tasks.push(task)
        let start=null
        if(today){
          start=nextFree(TODAY,960,30)
          const item={id:freshId('item'),object:state.object,day:TODAY,start,end:start+30,title,place:`${obj.name} · 手动加入`,kind:'project',done:false}
          task.itemId=item.id;state.blocks.push(item)
        }
        renderPanels(obj);setObjTab('tasks');renderToday();renderCalendar()
        undoBusiness(snapshot,today?`已加入事项并排进今天 ${fmt(start)}`:`已加入「${when}」的事项`)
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
        toast('笔记已保存到本机')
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
        obj.files.unshift({ id:freshId('file'),name, meta: '刚加入 · 本机', size: '未记录', image: /\.(png|jpe?g|webp)$/i.test(name) })
        renderPanels(obj)
        setObjTab('files')
        toast('已加入文件条目 · 未读取真实文件')
        return
      }
      if (form.matches('[data-cost-form]')) {
        event.preventDefault()
        const name = form.querySelector('[name="name"]').value.trim()
        const amount = Number(form.querySelector('[name="amount"]').value)
        const occurredAt=form.elements.occurredAt.value
        if (!name || !Number.isFinite(amount) || amount<0 || amount>999999 || !parseExpenseTime(occurredAt)) return
        const obj = OBJECTS[state.object],snapshot=snapshotBusiness()
        obj.costs.push({ id:freshId('cost'),name, meta:'', kind:form.elements.category.value.trim(), amount, occurredAt })
        renderPanels(obj)
        setObjTab('costs')
        undoBusiness(snapshot,`已记一笔：${name} ${yuan(Math.round(amount*100))}`)
        return
      }
      if (form.matches('#course-form')) {
        event.preventDefault()
        saveCourse(form)
        return
      }
      if (form.matches('#item-form')) {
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
      const target = event.target
      if(['capture-custom','capture-custom-type'].includes(target.id)){cancelCapture();$('#extract').hidden=true;return}
      if (target.id === 'palette-input') {
        setPaletteQuery(target.value)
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
        syncExtractSelection()
      }
    })

    document.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229) return
      const paletteOpen = state.overlay === $('#palette')
      if (paletteOpen) {
        if(event.target===$('#palette-input')){
          if (event.key === 'ArrowDown') { event.preventDefault(); movePalette(1); return }
          if (event.key === 'ArrowUp') { event.preventDefault(); movePalette(-1); return }
          if (event.key === 'Enter') { event.preventDefault(); runActiveCommand(); return }
          if(event.key==='Tab'&&!event.shiftKey&&inSlashMode()&&completePalette()){event.preventDefault();return}
        }
        if (event.key === 'Escape') { event.preventDefault(); closePalette(); return }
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
          openPalette('/')
          return
        }
      }
      if (event.key === 'Escape') {
        if (event.target instanceof HTMLSelectElement) return
        if (state.overlay?.classList?.contains('drawer') || $('.drawer.is-open')) { closeDrawer(); return }
        if ($('#assistant').classList.contains('is-open')) { closeAssistant(); return }
      }
      if (event.key === 'Tab') trapFocus(event)
      const origin = event.target instanceof Element ? event.target : null
      if (origin?.closest('#source-tabs')) handleTabKeys(event, $('#source-tabs'))
      if (origin?.closest('#obj-tabs')) handleTabKeys(event, $('#obj-tabs'))
    })

    $('#scrim').addEventListener('click', () => {
      if (state.overlay?.classList?.contains('drawer')) closeDrawer()
      else closeAssistant()
    })

    matchMedia('(max-width: 1023px)').addEventListener('change', event => {
      const assist = $('#assistant')
      assist.classList.remove('is-open')
      document.body.classList.remove('assist-float-open')
      // Preserve the user's collapsed dock when crossing responsive breakpoints.
      if (state.overlay === assist) lockOverlay(false)
      if (event.matches) {
        assist.style.removeProperty('left')
        assist.style.removeProperty('top')
        assist.style.removeProperty('right')
        assist.style.removeProperty('bottom')
      } else if (state.assistMode === 'float') {
        setAssistantMode('dock')
      }
      syncAssistantVisibility()
    })

    bindAssistantDrag()
    window.addEventListener('pagehide', () => {if(boardFitFrame!==null)cancelAnimationFrame(boardFitFrame);boardFitFrame=null; cancelCapture(); resetExpenseImport() })

    window.addEventListener('resize', () => {
      if(state.view==='courses')renderCourses();else if(state.view==='calendar')renderCalendar()
      if (innerWidth>=1024 && state.overlay===$('#drawer-mobile-menu')) {closeDrawer(true);$('#main').focus({preventScroll:true})}
      if (state.floatPos && state.assistMode === 'float' && !isAssistantOverlay()) placeAssistantFloat()
    })
  }

  function validLifeExtras(data){
    const tasks=[...(data.blocks||[]),...(data.extraItems||[]),...(data.standalone?.tasks||[]),...Object.values(data.objects||{}).flatMap(obj=>obj.tasks||[])]
    const validTiming=item=>(item.endDate===undefined||item.endDate===''||validItemDate(item.endDate)&&item.endDate>taskDate(item))
      &&(item.scheduleKind===undefined||['','schedule','reminder'].includes(item.scheduleKind))
      &&(item.scheduleKind!=='reminder'||validItemDate(item.dueDate)&&(!item.dueTime||/^([01]\d|2[0-3]):[0-5]\d$/.test(item.dueTime)))
    return tasks.every(item=>item&&validTiming(item)&&(item.priority===undefined||['normal','high','urgent'].includes(item.priority))&&(!item.checklist||Array.isArray(item.checklist)&&item.checklist.every(step=>step&&typeof step.text==='string'&&typeof step.done==='boolean'))&&(!item.evidenceFileIds||Array.isArray(item.evidenceFileIds)&&item.evidenceFileIds.every(id=>typeof id==='string'))&&(!item.changeLog||Array.isArray(item.changeLog)&&item.changeLog.every(change=>change&&typeof change.source==='string'&&typeof change.before==='string'&&typeof change.after==='string')))&&
      (data.standalone?.belongings||[]).every(item=>(!item.history||Array.isArray(item.history)&&item.history.every(entry=>entry&&typeof entry.date==='string'&&typeof entry.text==='string'))&&(!item.status||['active','returned','archived'].includes(item.status)))
  }
  let reviewScope='day',reviewPage=0,reviewDeferred=false,editingTemplate=null
  function undoBusiness(snapshot,message){toast(message,{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();if(!$('#drawer-templates').hidden)renderTemplateManager();if(!$('#drawer-course-settings').hidden)renderCourseSettings()}})}
  function renderTemplateManager(){
    $('#template-list').innerHTML=state.taskTemplates.map(template=>`<article class="template-row"><div><b>${esc(template.name)}</b><p>${template.steps.length} 个步骤 · ${esc(template.steps.slice(0,2).join('、'))}</p></div><div class="feature-actions"><button class="mini-btn" type="button" data-template-edit="${esc(template.id)}">编辑</button><button class="text-btn is-destructive" type="button" data-template-delete="${esc(template.id)}">删除</button></div></article>`).join('')||'<p class="notes-empty">还没有模板，在下方新建。</p>'
    $('#template-form').reset();editingTemplate=null
  }
  function reviewRows(){
    const today=dateKey(demoDate()),limit=dateKey(addDays(demoDate(),reviewScope==='week'?7:0)),rows=[]
    if(enabled('tasks'))featureRows('tasks').forEach(({item})=>{
      const deferred=item.reviewAfter&&item.reviewAfter>today
      if(reviewDeferred){if(deferred)rows.push({kind:'tasks',item,reason:`已暂缓至 ${item.reviewAfter}`});return}
      if(deferred)return
      let reason=''
      if(item.done){if(item.completionRule&&!item.completionEvidence&&!(item.evidenceFileIds||[]).length)reason='已标完成，尚未记录结果'}
      else if(item.lifeStatus==='clarify')reason='要求尚未问清'
      else if(item.followUpDate&&item.followUpDate<=limit)reason=`需要跟进：${item.followUpDate}`
      else if(item.lifeStatus==='waiting')reason='仍在等待回复 / 结果'
      else if(item.dueDate&&item.dueDate<=limit)reason=`截止待核对：${item.dueDate}`
      else if(!repeatDate(item))reason='还未确认执行日期'
      else if(taskDate(item)&&taskDate(item)<=limit)reason=(item.endDate||taskDate(item))<today?'原定安排已过，选择顺延或跳过':'近期安排，确认下一步'
      if(reason)rows.push({kind:'tasks',item,reason})
    })
    if(enabled('belongings'))featureRows('belongings').forEach(({item})=>{if(reviewDeferred){if(item.reviewAfter&&item.reviewAfter>today)rows.push({kind:'belongings',item,reason:`已暂缓至 ${item.reviewAfter}`});return}if(!['returned','archived'].includes(item.status)&&item.dueDate&&item.dueDate<=limit&&(!item.reviewAfter||item.reviewAfter<=today))rows.push({kind:'belongings',item,reason:`物品期限待核对：${item.dueDate}`})})
    return rows
  }
  function renderReview(){
    const priority=row=>row.kind==='belongings'?1:['clarify','waiting'].includes(row.item.lifeStatus)?0:taskOverdue(row.item)?2:!row.item.done?3:4
    const rows=reviewRows().sort((a,b)=>priority(a)-priority(b));reviewPage=Math.min(reviewPage,Math.max(0,Math.ceil(rows.length/5)-1));const visible=rows.slice(reviewPage*5,reviewPage*5+5);$('[data-review-deferred]').setAttribute('aria-pressed',String(reviewDeferred));$('[data-review-deferred]').textContent=reviewDeferred?'返回待核对':'查看暂缓项';$$('[data-review-scope]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.reviewScope===reviewScope)))
    $('#review-content').innerHTML=`<p class="form-hint">共 ${rows.length} 条${reviewDeferred?'已暂缓':'需要核对'}，每次看5条。不自动评分，也不会替你判断事情已经办成。</p>${visible.map(({kind,item,reason})=>`<article class="review-row"><div><h3>${esc(item.title||item.text||item.name)}</h3><p>${esc(reason)}</p>${item.waitingFor?`<p>等待：${esc(item.waitingFor)}</p>`:''}</div><div class="feature-actions">${reviewDeferred?`<button class="mini-btn" type="button" data-review-resume="${esc(item.id)}" data-review-kind="${kind}">解除暂缓</button>`:''}<button class="mini-btn" type="button" data-review-edit="${esc(item.id)}" data-review-kind="${kind}">打开原记录</button><button class="text-btn" type="button" data-review-snooze="${esc(item.id)}" data-review-kind="${kind}">明天再看</button><details class="review-more"><summary>更多处理</summary><button class="text-btn" type="button" data-review-ignore="${esc(item.id)}" data-review-kind="${kind}">本周先不看</button>${kind==='tasks'&&!item.done&&item.title&&item.scheduleKind!=='reminder'?`<button class="text-btn" type="button" data-review-postpone="${esc(item.id)}">执行顺延到明天</button>`:''}${kind==='tasks'&&!item.done&&item.repeat&&item.repeat!=='none'?`<button class="text-btn" type="button" data-repeat-skip="${esc(item.id)}">跳过本次</button>`:''}</details></div></article>`).join('')||'<p class="notes-empty">当前范围没有待核对项。</p>'}<div class="review-pages"><button class="mini-btn" type="button" data-review-page="-1"${reviewPage===0?' disabled':''}>上一组</button><span>第 ${reviewPage+1} / ${Math.max(1,Math.ceil(rows.length/5))} 组</span><button class="mini-btn" type="button" data-review-page="1"${(reviewPage+1)*5>=rows.length?' disabled':''}>下一组</button></div>`
    $('[data-review-save]').hidden=!enabled('notes')
  }
  function bindDailyTools(){
    const itemForm=$('#item-form')
    function updateTimeControls(event){
      const {name}=event.target,fields=itemForm.elements
      if(name==='date'){
        if(!fields.endDate.value||fields.endDate.value===fields.date.dataset.previous)fields.endDate.value=fields.date.value
        fields.date.dataset.previous=fields.date.value
      }
      if(['kind','dueDate','dueTime','date','endDate','start','end','lead','leadAmount','leadUnit','repeat'].includes(name))updateItemFields(itemForm)
    }
    itemForm.addEventListener('input',event=>{if(event.target.tagName!=='SELECT')updateTimeControls(event)})
    itemForm.addEventListener('change',event=>{if(event.target.tagName==='SELECT')updateTimeControls(event)})
    $('#item-deadline-use-date').addEventListener('click',()=>{
      const form=$('#item-form'), due=form.elements.dueDate.value
      if(!due)return
      form.elements.date.value=due
      updateTimeControls({target:form.elements.date})
      form.elements.dueDate.focus({preventScroll:true})
    })
    document.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button)return
      if(button.hasAttribute('data-template-save-current')){
        const form=button.form,name=form.elements.templateLabel.value.trim(),steps=uniqueSteps(form.elements.checklistText.value)
        if(!name||!steps.length){toast('请填写模板名称和至少一项清单步骤。');return}
        if(state.taskTemplates.some(template=>template.name===name)){toast('同名模板已存在，请在办事模板中编辑。');return}
        const snapshot=snapshotBusiness(),template={id:freshId('template'),name,steps};state.taskTemplates.push(template)
        const option=document.createElement('option');option.value=template.id;option.textContent=name;form.querySelector('[data-life-template]').append(option);undoBusiness(snapshot,'已保存为可复用模板');return
      }
      if(button.dataset.templateEdit){const template=state.taskTemplates.find(t=>t.id===button.dataset.templateEdit);if(!template)return;editingTemplate=template;const form=$('#template-form');form.elements.templateId.value=template.id;form.elements.templateName.value=template.name;form.elements.templateSteps.value=template.steps.join('\n');form.elements.templateName.focus();return}
      if(button.dataset.templateDelete){const snapshot=snapshotBusiness();state.taskTemplates=state.taskTemplates.filter(t=>t.id!==button.dataset.templateDelete);renderTemplateManager();undoBusiness(snapshot,'模板已删除，已有事项清单保留');return}
      if(button.hasAttribute('data-template-new')){$('#template-form').reset();editingTemplate=null;return}
      if(button.dataset.reviewPage){reviewPage=Math.max(0,reviewPage+Number(button.dataset.reviewPage));renderReview();return}
      if(button.hasAttribute('data-review-deferred')){reviewDeferred=!reviewDeferred;reviewPage=0;renderReview();return}
      if(button.dataset.reviewResume){const row=featureRows(button.dataset.reviewKind).find(row=>row.item.id===button.dataset.reviewResume);if(!row)return;const snapshot=snapshotBusiness();row.item.reviewAfter='';refreshAll();undoBusiness(snapshot,'已解除暂缓，回到待核对列表');return}
      if(button.dataset.reviewScope){reviewScope=button.dataset.reviewScope;reviewPage=0;renderReview();return}
      for(const [attr,days] of [['reviewSnooze',1],['reviewIgnore',7]])if(button.dataset[attr]){const row=enabled(button.dataset.reviewKind)&&featureRows(button.dataset.reviewKind).find(row=>row.item.id===button.dataset[attr]);if(!row)return;const snapshot=snapshotBusiness();row.item.reviewAfter=dateKey(addDays(demoDate(),days));refreshAll();undoBusiness(snapshot,days===1?'明天再核对，原执行与截止未改':'本周先不显示，原安排未改');return}
      if(button.dataset.reviewEdit){const kind=button.dataset.reviewKind;if(!enabled(kind))return;const index=featureRows(kind).findIndex(row=>row.item.id===button.dataset.reviewEdit);if(index<0)return;showCollection(kind);openRecordEditor(index);return}
      if(button.dataset.reviewPostpone){const item=featureRows('tasks').find(row=>row.item.id===button.dataset.reviewPostpone)?.item;if(!item||!enabled('tasks'))return;const snapshot=snapshotBusiness();if(moveTaskDate(item,dateKey(addDays(demoDate(),1)))){item.reviewAfter='';refreshAll();undoBusiness(snapshot,'执行已顺延到明天，原截止未改')}return}
      if(button.dataset.repeatSkip){const item=featureRows('tasks').find(row=>row.item.id===button.dataset.repeatSkip)?.item;if(!enabled('tasks')||!item||item.done||!item.repeat||item.repeat==='none')return;const snapshot=snapshotBusiness();item.done=true;item.skipped=true;item.completedAt=dateKey(demoDate());const next=createNextRepeat(item);syncTaskMirrors(item);refreshAll();undoBusiness(snapshot,next?`本次已跳过，下次为 ${repeatDate(next)}`:'本次已跳过');return}
      if(button.hasAttribute('data-review-save')){if(!enabled('notes'))return;const body=$('#review-note').value.trim();if(!body){toast('请先填写复盘记录。');return}const snapshot=snapshotBusiness();state.standalone.notes.push({id:freshId('review'),title:`${reviewScope==='week'?'每周':'每日'}复盘 · ${dateKey(demoDate())}`,body,meta:'来自轻复盘',kicker:'随记',src:'src-amber',purposes:[],links:[],attachments:[],history:[]});$('#review-note').value='';undoBusiness(snapshot,'复盘已保存到独立随记');return}
      if(button.dataset.belongingStatus!==undefined){const item=featureRows('belongings')[Number(button.dataset.belongingStatus)]?.item;if(!enabled('belongings')||!item)return;const snapshot=snapshotBusiness();item.status=['returned','archived'].includes(item.status)?'active':['borrow','lend'].includes(item.itemKind)?'returned':'archived';(item.history||=[]).push({date:dateKey(demoDate()),text:item.status==='returned'?'已由你确认归还 / 收回':item.status==='active'?'恢复使用 / 待处理':'已归档'});refreshAll();undoBusiness(snapshot,'物品状态已更新');return}
    })
    document.addEventListener('submit',event=>{
      if(event.target.matches('#template-form')){
        event.preventDefault();if(!enabled('tasks'))return;const form=event.target,name=form.elements.templateName.value.trim(),steps=uniqueSteps(form.elements.templateSteps.value),id=form.elements.templateId.value
        if(!name||!steps.length){toast('请填写名称和至少一项步骤。');return}
        if(id&&!state.taskTemplates.includes(editingTemplate)){toast('模板状态已变化，请重新打开。');return}
        if(state.taskTemplates.some(t=>t.name===name&&t.id!==id)){toast('已有同名模板，请换个名称。');return}
        const snapshot=snapshotBusiness();if(id)Object.assign(editingTemplate,{name,steps});else state.taskTemplates.push({id:freshId('template'),name,steps});renderTemplateManager();undoBusiness(snapshot,'模板已保存')
      }
    })
  }

  const featureNames = {today:'今天',inbox:'收件箱',objects:'对象',map:'功能全貌',courses:'课程表',calendar:'日历',tasks:'事项',notes:'随记',costs:'费用',members:'联系人',files:'附件',belongings:'物品与期限',assistant:'助手',focus:'番茄钟',refman:'文献清单'}
  const featureState = Object.fromEntries(Object.keys(featureNames).map(id=>[id,{installed:id!=='focus',everInstalled:id!=='focus',on: !['refman','belongings','focus'].includes(id)}]))
  const enabled = id => !featureState[id] || (featureState[id].installed && featureState[id].on)
  const baseOnly = () => !Object.keys(featureState).some(enabled)
  const featureGroups = [
    ['收集与安排', [
      ['today','今天','i-calendar','查看今天的时间线与逾期事项。'],
      ['inbox','收件箱','i-inbox','收进来、核对原文，再安排后续事项。'],
      ['tasks','事项','i-check','管理安排、截止、优先级和完成清单。'],
      ['review','轻复盘','i-history','核对待跟进和近期截止。','data-open="review"','tasks'],
      ['templates','办事模板','i-list','保存和复用一组办事步骤。','data-open="templates"','tasks']
    ]],
    ['时间',[
      ['courses','课程表','i-course','切换日周视图，编辑或导入课表。'],
      ['calendar','日历','i-grid','按日期查看安排、课程和物品期限。']
    ]],
    ['对象与记录',[
      ['objects','对象','i-layers','把阶段、事项和资料组织到同一项目。'],
      ['notes','随记','i-note','记录想法，按需挂到项目。'],
      ['costs','费用','i-receipt','记录支出、设置预算并导入账单 CSV。'],
      ['expense-analysis','消费分析','i-grid','按周、月、年分析支出。','data-feature-open="expense-analysis"','costs'],
      ['members','联系人','i-users','另存、联系或分享一位联系人。'],
      ['files','附件','i-file','按归属和格式找文件，预览或分享可用原文件。'],
      ['belongings','物品与期限','i-box','跟踪借还、保修和到期。']
    ]],
    ['工具',[
      ['search','全局搜索','i-search','从同一个入口查找记录和操作。','data-open-palette'],
      ['assistant','助手','i-spark','试用本地模拟的安排草稿。','data-assistant-open'],
      ['focus','番茄钟','i-clock','按自己设定的时长进行专注。'],
      ['refman','文献清单','i-book','记录文献来源与阅读状态。']
    ]],
    ['管理',[
      ['map','功能全貌','i-map','查看当前功能索引。'],
      ['plugins','功能管理','i-plug','查看和启用所需功能。','data-open="plugins"'],
      ['settings','设置','i-settings','导出、恢复或清空本机数据。','data-open="settings"'],
      ['account','账号演示','i-users','体验参赛网页中的本地账号流程。','data-open-account']
    ]]
  ]
  const featureDetails = {
    today:['按时间查看当天安排与进行中的课程','查看逾期事项，勾选完成或打开编辑','添加事项，在时间线上切换提醒'],
    inbox:['收进来：查看群消息、邮件、网页、语音和拍照示例','粘贴自己的内容，按行整理为选定类型','查看示例来源原文，编辑或勾选草稿后确认收件','修改、删除收件，或排入事项并关联项目'],
    tasks:['新建日程或提醒事项，查看日程的起止时间和提醒事项的截止','按日程开始或截止设置提前提醒，并查看触发时间','设置优先级、周期规则、检查项和关联项目','记录等待状态、跟进时间、验收要求和完成凭据','查看截止修改对照、完成历史和下一次周期事项','把已完成的事项折叠成按日期分组的清单'],
    review:['按日或周回顾待跟进、逾期和近期截止','顺延、暂缓或打开原记录继续处理','把复盘记录存入随记'],
    templates:['新建、编辑和删除模板，也可从事项清单保存','编辑事项时套用模板，逐项勾选办事步骤'],
    courses:['切换日、周视图与周次，调整放大和显示选项','管理课表、学期起始日、每周天数和节次作息','编辑课程名称、教师、地点、节次与周范围','给单次课调课、停课或恢复原课次','预览并导入 CSV 或示例学校课表','导出课程 CSV 或所选周 ICS'],
    calendar:['按日期查看课程、事项、截止和物品期限','切换日期或月份，打开对应课程与事项','查看未安排和待调整事项，给选中日期添加安排'],
    objects:['按类别查看或新建项目，设置名称、说明和截止','查看与切换项目阶段，关联其他项目','管理事项、随记、费用、成员和附件栏目','重命名、排序、增减栏目，填写自定义内容','归档或恢复项目'],
    notes:['新建、编辑、搜索随记，可指定关联项目','查看编辑版本、用途和来源关联','在随记管理中存档、恢复或删除','导出 Markdown'],
    costs:['按金额、日期时间、类型、项目和备注记账','按月查看全部账目，按日期和类别筛选','预览账单 CSV、检查问题并确认导入','把当前筛选结果导出为 CSV','从单据列表打开消费分析'],
    'expense-analysis':['按周、月或年查看总支出、平均支出和类别占比','切换统计日期，查看消费趋势和当期明细','设置月预算和单日消费阈值'],
    members:['按项目或类别筛选，搜索姓名、联系方式和备注','一名联系人可关联多个项目，编辑资料或移出单个项目','相同号码或邮箱可查看后合并，也可分别保存','使用姓名首字母头像或本机图片','直接拨号、发邮件，或下载与分享 vCard'],
    files:['按项目、类别和格式筛选，搜索附件名称','加入本机文件或可预览的示例附件','预览文本、CSV、图片或 PDF，下载或分享可用原文件','编辑附件条目、移除或调整项目归属'],
    belongings:['记录借还、保修或到期日期和存放地点','关联联系人、费用凭据，追踪处理状态','在日历查看期限，处理后查看历史'],
    search:['搜索对象、课程、事项、随记和其他已启用的记录','输入 / 查看命令，使用 Tab 补全、回车打开页面或新建表单'],
    assistant:['选择本地演示指令，查看生成的安排或修改草稿','核对变化，确认应用或撤销'],
    focus:['设定专注时长，开始、暂停、继续或重置计时'],
    refman:['记录资料标题、来源与阅读笔记','切换待读与已读，编辑或删除条目'],
    plugins:['启用、关闭或移除功能，保留已有资料','体验功能下载与启用流程'],
    settings:['查看参赛网页版本和本机保存状态','导出 JSON，预览并确认恢复备份','清空本机工作区或重新载入示例资料','从工作台底部添加到主屏幕，缓存后离线打开','用演示时钟试响、暂停或延后提醒','试用模拟托盘、关闭、重启和更新回滚'],
    account:['体验登录、注册、个人资料修改和退出','查看模拟同步、冲突处理、设备与隐私设置','从账号中心进入本机备份和随记导出']
  }
  function featureEntry([id,name,icon,,action,dependency],index){
    const needsEnable=index&&!enabled(dependency||id)
    const route=needsEnable?'data-open="plugins"':action||(RECORD_KINDS.includes(id)?`data-collection="${id}"`:['focus','refman'].includes(id)?`data-extension="${id}"`:`data-view="${id}"`)
    return `<button type="button" ${route} ${index?`data-index-feature="${id}"`:''}><svg class="icon" aria-hidden="true"><use href="#${icon}"/></svg><span><b>${name}</b>${needsEnable?'<small>在功能管理中启用</small>':''}</span>${index?'<svg class="icon icon-sm jump-arrow" aria-hidden="true"><use href="#i-chevron-right"/></svg>':''}</button>`
  }
  function renderFeatureIndex(){
    $('#feature-index').innerHTML=`<header class="view-head"><div><h1 id="map-title">功能全貌</h1><p class="summary">几微参赛网页 · ${COMPETITION_VERSION}</p></div></header>`+
      featureGroups.map(([label,features])=>`<section class="feature-index-group"><h2>${label}</h2><div class="feature-index-list">${features.filter(([id])=>id!=='map').map(entry=>{
        const id=entry[0]
        return `<article class="feature-index-card">${featureEntry(entry,true)}<ul>${featureDetails[id].map(detail=>`<li>${detail}</li>`).join('')}</ul></article>`
      }).join('')}</div></section>`).join('')
  }
  let collectionScope='all'
  let collectionKind='tasks', extensionKind='focus', focusTimer=null
  function showCollection(kind) {
    if(!enabled(kind))return
    if(kind==='costs')expenseFilters={period:'all',category:'',from:'',to:''}
    if(['members','files'].includes(kind))directoryFilters={owner:'all',format:''}
    collectionKind=kind;recordQuery='';recordStatus='all';setView(kind)
  }
  let recordQuery='', recordStatus='all', editingRecord=null
  const expenseCategories = {
    餐饮:'i-food',交通:'i-transit',学习与项目:'i-book',日用购物:'i-bag',其他:'i-receipt'
  }
  const expenseCategory = item => {
    const kind=item.kind?.trim()||''
    if(Object.hasOwn(expenseCategories,kind))return kind
    if(/餐|食品|饮品|外卖/.test(kind))return '餐饮'
    if(/交通|出行|打车|地铁|公交/.test(kind))return '交通'
    if(/教材|学习|材料|打印|报名|器材|冲印/.test(kind))return '学习与项目'
    if(/日常|日用|购物|服装|百货/.test(kind))return '日用购物'
    return '其他'
  }
  const expenseDate = item => item.occurredAt?.slice(0,10) || ''
  const expenseCents = item => Math.round((Number(item.amount)||0)*100)
  const yuan = cents => `¥${(cents/100).toFixed(2)}`
  const localTimestamp = (date=new Date()) => `${dateKey(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  const expenseIcon = item => `<svg class="icon icon-sm" aria-hidden="true"><use href="#${Object.hasOwn(expenseCategories,expenseCategory(item))?expenseCategories[expenseCategory(item)]:'i-receipt'}"/></svg>`
  const expenseTimeLabel = item => item.occurredAt?.replace('T',' ') || '未记消费时间'
  let expenseFilters={period:'all',category:'',from:'',to:''}
  let expenseAnalysis={period:'week',date:''}
  let expenseReadVersion=0, pendingExpenses=null

  function parseExpenseTime(value) {
    const match = value.trim().match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
    if(!match)return ''
    const [,year,month,day,hour,minute,second]=match
    const date=`${year}-${pad2(month)}-${pad2(day)}`
    if(dateKey(parseDateKey(date))!==date||+hour>23||+minute>59||+second>59)return ''
    return hour===undefined?date:`${date}T${pad2(hour)}:${minute}${second===undefined?'':':'+second}`
  }

  function validExpenseRecord(item) {
    return validBackupRecord(item) &&
      (item.amount===undefined || (typeof item.amount==='number'||typeof item.amount==='string')&&Number.isFinite(Number(item.amount))&&Number(item.amount)>=0&&Number(item.amount)<=999999) &&
      (item.occurredAt===undefined || typeof item.occurredAt==='string'&&(!item.occurredAt||parseExpenseTime(item.occurredAt)===item.occurredAt)) &&
      (item.billKey===undefined || typeof item.billKey==='string'&&item.billKey.length<=6000)
  }

  function expenseFields(item,row) {
    const [date='',time='']=String(row?item.occurredAt||'':localTimestamp()).split('T')
    return `<label class="field"><span>金额（元）</span><input class="input" type="number" min="0" max="999999" step="0.01" name="amount" value="${row?Number(item.amount||0):''}" required /></label>
      <label class="field"><span>分类</span><select class="input" name="category">${Object.keys(expenseCategories).map(kind=>`<option${expenseCategory(item)===kind?' selected':''}>${kind}</option>`).join('')}</select></label>
      <div class="field-row"><label class="field"><span>消费日期</span><input class="input" type="date" name="expenseDate" value="${date}" required /></label>
      <label class="field"><span>消费时间</span><input class="input" type="time" step="1" name="expenseTime" value="${time}" /></label></div>
      <p class="form-error" id="expense-edit-error" role="alert" hidden></p>`
  }

  function expensePeriodMatches(item, period, today) {
    const date=expenseDate(item)
    if(period==='all')return true
    if(period==='custom'){
      const {from,to}=expenseFilters
      return Boolean(date&&(!from||date>=from)&&(!to||date<=to))
    }
    if(period==='today')return date===dateKey(today)
    if(period==='month')return date.startsWith(dateKey(today).slice(0,7))
    const monday=startOfWeekDate(today)
    return date>=dateKey(monday)&&date<=dateKey(addDays(monday,6))
  }

  const expenseSettings = () => state.tools.expenseSettings||{budgets:{},threshold:null}

  function expensePeriod(){
    const today=new Date(), reference=parseDateKey(expenseAnalysis.date||dateKey(today)), period=expenseAnalysis.period
    const year=reference.getFullYear(), month=reference.getMonth()
    if(period==='year')return {start:new Date(year,0,1),end:new Date(year,11,31),period}
    if(period==='month')return {start:new Date(year,month,1),end:new Date(year,month+1,0),period}
    const start=startOfWeekDate(reference)
    return {start,end:addDays(start,6),period}
  }

  function expenseCalendar(start,end,amounts,threshold){
    const days=[]
    for(let day=start;day<=end;day=addDays(day,1)){
      const key=dateKey(day), cents=amounts.get(key)||0
      days.push(`<div class="expense-calendar-day${threshold!==null&&cents>threshold?' over-limit':''}" aria-label="${key} ${yuan(cents)}"><span>${day.getDate()}</span><b>${yuan(cents)}</b></div>`)
    }
    return `<section class="expense-month"><h2>每日消费日历</h2><div class="expense-calendar">${['一','二','三','四','五','六','日'].map(day=>`<span class="expense-weekday">周${day}</span>`).join('')}${'<span aria-hidden="true"></span>'.repeat(weekdayIndex(start))}${days.join('')}</div></section>`
  }

  function renderExpenseAnalysisPage(){
    const {start,end,period}=expensePeriod(),from=dateKey(start),to=dateKey(end),today=dateKey(new Date())
    const monthKey=(expenseAnalysis.date||today).slice(0,7),settings=expenseSettings()
    const buckets=period==='year'?Array.from({length:12},(_,month)=>`${start.getFullYear()}-${pad2(month+1)}`):Array.from({length:period==='week'?7:end.getDate()},(_,i)=>dateKey(addDays(start,i)))
    const categories=new Map(), daily=new Map(), amounts=new Map(buckets.map(key=>[key,0]))
    for(const {item} of featureRows('costs')){
      const date=expenseDate(item)
      if(date<from||date>to)continue
      const cents=expenseCents(item), category=expenseCategory(item), key=period==='year'?date.slice(0,7):date
      daily.set(date,(daily.get(date)||0)+cents)
      amounts.set(key,amounts.get(key)+cents)
      if(cents)categories.set(category,(categories.get(category)||0)+cents)
    }
    const total=[...amounts.values()].reduce((sum,cents)=>sum+cents,0), max=Math.max(1,...amounts.values())
    const elapsed=buckets.filter(key=>key<=(period==='year'?today.slice(0,7):today))
    const divisor=elapsed.length||buckets.length
    const mean=Math.round((elapsed.length?elapsed:buckets).reduce((sum,key)=>sum+amounts.get(key),0)/divisor)
    const groups=[...categories].sort((a,b)=>b[1]-a[1])
    let angle=0
    const shares=groups.map(([name,cents],index)=>{
      const percent=cents/total*100, stop=angle
      angle+=percent
      const shade=`color-mix(in srgb,var(--accent) ${100-index*18}%,white)`
      return {name,cents,percent,shade,stop,end:angle}
    })
    const reference=expenseAnalysis.date||today
    const periodLabels={week:'周度',month:'月度',year:'年度'}
    $('#expense-analysis-page').innerHTML=`<div class="view-head"><div><h1>消费分析</h1><p class="summary">${from} 至 ${to} · 合计 ${yuan(total)}</p></div>
        <button class="btn btn-secondary" type="button" data-expense-back>返回费用</button></div>
      <div class="analysis-toolbar">
        <label class="field"><span>统计周期</span><select class="input" id="expense-bucket">${Object.entries(periodLabels).map(([value,label])=>`<option value="${value}"${value===period?' selected':''}>${label}</option>`).join('')}</select></label>
        <label class="field"><span>选择周期内任意日期</span><input class="input" id="expense-until" type="date" value="${reference}" required/></label>
        <div class="feature-actions"><button class="mini-btn" type="button" data-analysis-step="-1">上${({'week':'周','month':'月','year':'年'})[period]}</button><button class="mini-btn" type="button" data-analysis-step="1">下${({'week':'周','month':'月','year':'年'})[period]}</button></div>
      </div>
      <div class="expense-analysis">
        <div class="expense-figures">
          <figure><figcaption>支出趋势</figcaption><p class="expense-chart-scale">平均每${period==='year'?'月':'天'} ${yuan(mean)}</p>
            <div class="expense-chart-scroll" tabindex="0" aria-label="支出柱状图"><div class="expense-chart-track" data-bucket="${period}">
            <div class="expense-average-line" style="--average:${Math.min(1,mean/max)}" aria-hidden="true"></div>
            <ol class="expense-bars" data-bucket="${period}">${[...amounts].map(([key,cents])=>{
              const label=period==='year'?Number(key.slice(5))+'月':Number(key.slice(8))+'日'
              return `<li tabindex="0" aria-label="${key} ${yuan(cents)}"><span class="expense-bar-track" aria-hidden="true"><span style="--expense-bar:${cents/max*100}%"></span><span class="expense-bar-amount">${cents?yuan(cents):''}</span></span><span class="expense-bucket-label" aria-hidden="true">${label}</span></li>`
            }).join('')}</ol></div></div>
            ${period!=='month'?`<details class="expense-amounts"><summary>各期金额</summary><dl>${[...amounts].map(([key,cents])=>`<div><dt>${key}</dt><dd>${yuan(cents)}</dd></div>`).join('')}</dl></details>`:''}
          </figure>
          <figure><figcaption>支出分类</figcaption>${total?`<div class="expense-pie" aria-hidden="true" style="background:conic-gradient(${shares.map(share=>`${share.shade} ${share.stop}% ${share.end}%`).join(',')})"></div><ul class="expense-legend">${shares.map(share=>`<li><span class="expense-swatch" aria-hidden="true" style="--expense-color:${share.shade}"></span><span>${share.name}</span><b>${yuan(share.cents)}</b><small>${share.percent.toFixed(1)}%</small></li>`).join('')}</ul>`:'<p class="notes-empty">这个周期暂无支出。</p>'}</figure>
        </div>
      </div>
      <form class="analysis-toolbar expense-settings" id="expense-settings-form">
        <label class="field"><span>${monthKey} 预算（元）</span><input class="input" name="budget" type="number" min="0" max="999999" step=".01" value="${settings.budgets[monthKey]===undefined?'':(settings.budgets[monthKey]/100).toFixed(2)}" placeholder="未设置" /></label>
        <label class="field"><span>每日提醒阈值（元）</span><input class="input" name="threshold" type="number" min="0" max="999999" step=".01" value="${settings.threshold===null?'':(settings.threshold/100).toFixed(2)}" placeholder="未设置" /></label>
        <button class="btn btn-secondary" type="submit">保存预算与阈值</button>
      </form>
      ${period==='month'?expenseCalendar(start,end,daily,settings.threshold):''}`
  }

  function filteredExpenses(all,today){
    const {period,category,from,to}=expenseFilters
    const query=recordQuery.trim().toLowerCase(), invalidRange=period==='custom'&&from&&to&&from>to
    const rows=all.map((row,index)=>({...row,index})).filter(({item,owner})=>
      !invalidRange&&(!category||expenseCategory(item)===category)&&expensePeriodMatches(item,period,today)&&
      [item.name,item.kind,item.meta,item.occurredAt,OBJECTS[owner]?.name].some(value=>String(value||'').toLowerCase().includes(query))
    ).sort((a,b)=>(b.item.occurredAt||'').localeCompare(a.item.occurredAt||''))
    return {rows,invalidRange}
  }

  function exportExpenseCsv(){
    const {rows}=filteredExpenses(featureRows('costs'),new Date())
    if(!rows.length)return
    const csvText=value=>{
      const content=String(value??'')
      const safe=/^\s*[=+\-@]/.test(content)||/^[\t\r\n]/.test(content)?"'"+content:content
      return '"'+safe.replaceAll('"','""')+'"'
    }
    const lines=[['消费事项','金额','消费时间','费用类型','所属项目','备注'].map(csvText).join(',')]
    for(const {item,owner} of rows){
      lines.push([csvText(item.name),(expenseCents(item)/100).toFixed(2),csvText(item.occurredAt?.replace('T',' ')),csvText(expenseCategory(item)),csvText(OBJECTS[owner]?.name),csvText(item.meta)].join(','))
    }
    downloadFile(`费用-${dateKey(new Date())}.csv`,'\uFEFF'+lines.join('\r\n'),'text/csv;charset=utf-8')
    toast(`已导出 ${rows.length} 笔费用`)
  }

  function expenseMonthGroups(rows){
    const groups=new Map()
    for(const row of rows){
      const month=expenseDate(row.item).slice(0,7)
      if(!groups.has(month))groups.set(month,[])
      groups.get(month).push(row)
    }
    return [...groups].map(([month,entries])=>{
      const title=month?`${month.slice(0,4)} 年 ${Number(month.slice(5))} 月`:'未记日期'
      return `<section class="expense-month-group" aria-label="${title}"><h2>${title}</h2>${entries.map(row=>compactRecord('costs',row)).join('')}</section>`
    }).join('')
  }

  function recordPageMore(label,actions){
    return `<details class="record-more record-page-more"><summary aria-label="${label}">更多</summary><div class="record-more-panel">${actions}</div></details>`
  }

  function renderExpensePage(root,all){
    const today=new Date(), month=dateKey(today).slice(0,7), {period,category,from,to}=expenseFilters
    const {rows,invalidRange}=filteredExpenses(all,today)
    const todayTotal=all.reduce((sum,{item})=>sum+(expenseDate(item)===dateKey(today)?expenseCents(item):0),0)
    const monthTotal=all.reduce((sum,{item})=>sum+(expenseDate(item).startsWith(month)?expenseCents(item):0),0)
    const total=rows.reduce((sum,{item})=>sum+expenseCents(item),0), budget=expenseSettings().budgets[month]
    root.innerHTML=`<div class="view-head"><div><h1>费用</h1><p class="summary">记录消费与账单。</p></div>
      <div class="head-actions"><button class="btn btn-primary" type="button" data-record-new>新建费用</button>
      <button class="btn btn-secondary" type="button" data-expense-analysis>消费分析 <span aria-hidden="true">›</span></button>
      ${recordPageMore('更多费用操作',`<button type="button" data-open-expense-csv>导入 CSV</button><button type="button" data-export-expense-csv${rows.length?'':' disabled'}>导出当前筛选结果</button>`)}</div></div>
      <div class="expense-today"><button class="text-btn" type="button" data-expense-today aria-pressed="${period==='today'}"><span>今日消费</span><strong>${yuan(todayTotal)}</strong></button><button class="text-btn budget-status${budget!==undefined&&monthTotal>budget?' over-limit':''}" type="button" data-expense-budget><span>本月预算剩余 <span aria-hidden="true">›</span></span><strong>${budget===undefined?'未设置':yuan(budget-monthTotal)}</strong></button></div>
      <div class="record-toolbar expense-toolbar">
        <label>搜索费用<input class="input" id="record-search" type="search" value="${esc(recordQuery)}" placeholder="消费事项、备注或项目" /></label>
        <label>消费日期<select class="input" id="expense-period">${[['all','全部日期'],['today','今天'],['week','本周'],['month','本月'],['custom','自定义']].map(([id,label])=>`<option value="${id}"${id===period?' selected':''}>${label}</option>`).join('')}</select></label>
        <label>费用类型<select class="input" id="expense-category"><option value="">全部类型</option>${Object.keys(expenseCategories).map(name=>`<option${name===category?' selected':''}>${name}</option>`).join('')}</select></label>
        ${period==='custom'?`<div class="expense-custom-range"><label>开始日期<input class="input" type="date" id="expense-from" value="${esc(from)}"/></label><label>结束日期<input class="input" type="date" id="expense-to" value="${esc(to)}"/></label></div>`:''}
      </div>
      <p class="expense-caption" role="status">${invalidRange?'开始日期不能晚于结束日期。':`${rows.length} 笔 · 筛选合计 ${yuan(total)}`}</p>
      <div class="compact-record-list">${expenseMonthGroups(rows)||'<p class="notes-empty">没有匹配的消费记录。</p>'}</div>`
  }

  const billColumns = {
    name:['消费事项','标题','名称','商品','商品说明','商品名称','交易对方','对方名称','name','title'],
    amount:['金额','金额(元)','交易金额','交易金额(元)','支出金额','amount'],
    date:['消费时间','交易时间','交易创建时间','付款时间','日期','date','time','datetime'],
    category:['费用类型','消费类型','分类','交易分类','交易类型','category','type'],
    direction:['收/支','收支','收支类型','direction'],
    status:['当前状态','交易状态','status'],
    note:['备注','说明','备注说明','note','memo'],
    id:['交易单号','交易订单号','交易号','transactionid']
  }
  const billHeader = value => value.normalize('NFKC').trim().replace(/\s+/g,'').toLowerCase()
  function parseExpenseCsv(raw) {
    const rows=parseCsv(raw.replace(/^\uFEFF/,''),true)
    const headerIndex=rows.findIndex(row=>{
      const fields=row.map(billHeader)
      return ['name','amount','date'].every(key=>billColumns[key].some(label=>fields.includes(label)))
    })
    if(headerIndex<0)throw new Error('找不到表头。CSV 需包含消费事项、金额、消费时间。')
    const headers=rows[headerIndex].map(billHeader)
    const index=Object.fromEntries(Object.entries(billColumns).map(([key,names])=>[key,names.map(name=>headers.indexOf(name)).find(i=>i>=0)??-1]))
    const records=[],ties=new Map()
    let invalid=0, skipped=0
    for(const row of rows.slice(headerIndex+1)){
      if(!row.some(cell=>cell.trim())||row.length===1&&/^(?:-+|共\s*\d+|合计|收入：|支出：)/.test(row[0].trim()))continue
      if(records.length+invalid+skipped>=5000)throw new Error('账单超过 5,000 笔，请拆成多个 CSV。')
      const field=key=>row[index[key]]?.trim()||''
      const direction=field('direction').toLowerCase()
      if(index.direction>=0&&!/^(支出|消费|expense|debit)$/.test(direction)||/退款|关闭|待付款|失败|已撤销|未支付|已取消|已全额退|已全退|refunded|pending|failed|cancel/.test(field('status').toLowerCase())){
        skipped++;continue
      }
      const amountText=field('amount').normalize('NFKC').replace(/^¥\s*/,'').replace(/,(?=\d{3}(?:[,\.]|$))/g,'').replace(/\s*元$/,'')
      const amount=Number(amountText),occurredAt=parseExpenseTime(field('date'))
      const name=field('name'),kind=field('category'),meta=field('note')
      if(!name||name.length>120||!occurredAt||!/^\d+(?:\.\d{1,2})?$/.test(amountText)||amount<=0||amount>999999||kind.length>30||meta.length>4000){
        invalid++;continue
      }
      const transactionId=field('id')
      const baseKey=JSON.stringify(transactionId&&transactionId.length<=256?[headers[index.id],transactionId]:[occurredAt,amount,name,kind])
      const position=(ties.get(baseKey)||0)+1
      ties.set(baseKey,position)
      records.push({name,amount,occurredAt,kind,meta,billKey:transactionId&&transactionId.length<=256?baseKey:`${baseKey}:${position}`})
    }
    return {records,invalid,skipped}
  }

  function resetExpenseImport() {
    expenseReadVersion++
    pendingExpenses=null
    $('#expense-csv-file').value=''
    $('#expense-csv-result').replaceChildren()
    $('[data-expense-csv-save]').disabled=true
  }

  function newExpenseRows(records) {
    const seen=new Set(featureRows('costs').map(({item})=>item.billKey).filter(Boolean))
    return records.filter(item=>{if(seen.has(item.billKey))return false;seen.add(item.billKey);return true})
  }

  async function previewExpenseImport(file) {
    const version=++expenseReadVersion,output=$('#expense-csv-result'),commit=$('[data-expense-csv-save]')
    pendingExpenses=null
    commit.disabled=true
    output.textContent=file?'正在读取账单…':''
    if(!file)return
    try {
      if(file.size>2*1024*1024)throw new Error('CSV 超过 2 MB，请拆分后导入。')
      const bytes=await file.arrayBuffer()
      if(version!==expenseReadVersion)return
      let raw
      try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
      catch{raw=new TextDecoder('gb18030',{fatal:true}).decode(bytes)}
      const {records,invalid,skipped}=parseExpenseCsv(raw)
      const additions=newExpenseRows(records)
      pendingExpenses=additions
      commit.disabled=!additions.length
      output.innerHTML=`<p>${additions.length} 笔可导入 · ${records.length-additions.length} 笔重复 · ${skipped} 笔非有效支出 · ${invalid} 笔格式有误</p>
        ${additions.length?`<ul>${additions.slice(0,8).map(item=>`<li><span>${esc(item.name)}<small>${esc(expenseTimeLabel(item))}</small></span><b>${yuan(expenseCents(item))}</b></li>`).join('')}</ul>`:''}
        ${additions.length>8?`<p>预览前 8 笔，本次共导入 ${additions.length} 笔。</p>`:''}`
    } catch(error){
      if(version!==expenseReadVersion)return
      output.textContent=error instanceof TypeError?'账单编码无法读取，请另存为 UTF-8 CSV。':error.message
    }
  }

  function commitExpenseImport() {
    if(!enabled('costs')||state.overlay?.id!=='drawer-expense-import'||!pendingExpenses?.length)return
    const additions=newExpenseRows(pendingExpenses)
    if(!additions.length){resetExpenseImport();toast('这些费用已经导入。');return}
    const snapshot=snapshotBusiness()
    state.standalone.costs.push(...additions.map(item=>({...item,id:freshId('cost')})))
    closeDrawer(true)
    if(state.view==='costs'){
      expenseFilters.period='all';expenseFilters.category='';recordQuery=''
    }
    refreshAll()
    undoBusiness(snapshot,`已导入 ${additions.length} 笔费用`)
  }
  const isRecordPage=()=>RECORD_KINDS.includes(state.view)
  function featureRows(kind) {
    const rows=[]
    if(kind==='tasks') [...state.blocks,...state.extraItems].filter(item=>item.kind!=='course'&&item.kind!=='blank').forEach(item=>rows.push({item,owner:item.object||'',timed:true,list:state.blocks.includes(item)?state.blocks:state.extraItems}))
    ;(state.standalone[kind]||[]).filter(item=>!item.deleted).forEach(item=>rows.push({item,owner:item.object||'',list:state.standalone[kind]}))
    Object.entries(OBJECTS).forEach(([owner,obj])=>(obj[kind]||[]).forEach(item=>{if(item.deleted||item.archived||item.review)return;if(kind==='tasks'&&item.itemId&&rows.some(row=>row.item.id===item.itemId))return;rows.push({item,owner,list:obj[kind]})}))
    return rows
  }
  function contactProjects(item,owner){
    return [...new Set(Array.isArray(item.projectIds)?item.projectIds:owner?[owner]:[])].filter(id=>Object.hasOwn(OBJECTS,id))
  }
  function projectContacts(projectId){
    return featureRows('members').filter(({item,owner})=>contactProjects(item,owner).includes(projectId))
  }
  function contactProjectRoles(item,owner){
    if(item.projectRoles)return item.projectRoles
    return owner?{[owner]:{perm:item.perm,read:item.read,wait:item.wait}}:{}
  }
  function remapContactRefs(from,to){
    if(from===to)return
    for(const collection of [state.standalone,...Object.values(OBJECTS)]){
      for(const belonging of collection.belongings||[]){
        if(belonging.contactRefId===from)belonging.contactRefId=to
      }
    }
  }
  function consolidateSampleContacts(){
    const samples=Object.entries(SAMPLE_PROJECTS).flatMap(([owner,project])=>{
      const list=OBJECTS[owner]?.members||[]
      const [name,email,meta]=project.members[0]
      const item=list.find(contact=>contact.id===`legacy-${owner}-members-0`&&contact.name===name&&contact.email===email&&contact.meta===meta&&!contact.phone&&!contact.contact&&!contact.avatar)
      return item?[{item,owner,list}]:[]
    })
    if(samples.length<2)return
    const [primary,...aliases]=samples
    primary.item.projectIds=[...new Set(samples.flatMap(({item,owner})=>contactProjects(item,owner)))]
    primary.item.projectRoles=Object.assign({},...samples.map(({item,owner})=>({
      ...contactProjectRoles(item,owner),
      [owner]:{perm:item.perm,read:item.read,wait:item.wait,meta:item.meta}
    })))
    for(const {item,list} of aliases){
      remapContactRefs(item.id,primary.item.id)
      list.splice(list.indexOf(item),1)
    }
  }
  function storeContact(item,row){
    const list=state.standalone.members
    if(row&&row.list!==list)row.list.splice(row.list.indexOf(item),1)
    if(!list.includes(item))list.push(item)
  }
  function avatarSource(value){
    return typeof value==='string'&&value.length<=180000&&/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(value)?value:''
  }
  const pinyinCollator=new Intl.Collator('zh-CN-u-co-pinyin')
  const pinyinInitials=[...('ABCDEFGHJKLMNOPQRSTWXYZ')].map((letter,index)=>[letter,[...'阿芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝'][index]]).reverse()
  function contactInitials(name){
    const words=String(name).trim().match(/[a-z\d]+|\p{Script=Han}/giu)||[]
    if(words.length===1&&/^[a-z\d]/i.test(words[0]))return words[0].slice(0,2).toUpperCase()
    return words.slice(0,2).map(word=>/^[a-z\d]/i.test(word)?word[0].toUpperCase():pinyinInitials.find(([,boundary])=>pinyinCollator.compare(word,boundary)>=0)?.[0]||'A').join('')||'？'
  }
  function contactAvatar(item){
    const name=String(item.name||'').normalize('NFKC').trim()
    const hue=[...name].reduce((hash,char)=>(hash*31+char.codePointAt(0))%360,0)
    const source=avatarSource(item.avatar)
    return `<span class="member-avatar contact-avatar" style="--avatar-hue:${hue}" aria-hidden="true">${esc(contactInitials(name))}${source?`<img src="${source}" alt="" />`:''}</span>`
  }
  function belongingFields(item={}){return `<div class="field-row"><label class="field"><span>记录类型</span><select class="input" name="itemKind">${[['borrow','借入 / 待归还'],['lend','借出 / 待收回'],['warranty','保修'],['expiry','票证 / 服务到期'],['owned','普通物品']].map(([id,label])=>`<option value="${id}"${(item.itemKind||'borrow')===id?' selected':''}>${label}</option>`).join('')}</select></label><label class="field"><span>归还 / 到期日期（可选）</span><input class="input" type="date" name="itemDueDate" value="${esc(item.dueDate||'')}"/></label></div><label class="field"><span>对方 / 存放地点</span><input class="input" name="itemLocation" maxlength="200" value="${esc(item.location||'')}" placeholder="由你填写，不自动推定期限"/></label>${enabled('members')?`<label class="field"><span>关联已有联系人（可选）</span><select class="input" name="contactRefId"><option value="">不关联</option>${referenceOptions('members',[item.contactRefId])}</select></label>`:''}${enabled('files')?`<label class="field"><span>关联收据 / 凭证记录（可选）</span><select class="input" name="receiptRefId"><option value="">不关联</option>${referenceOptions('files',[item.receiptRefId])}</select></label>`:''}<p class="form-hint">到期只在本页和轻复盘显示；不会后台提醒。附件只引用已有记录。</p>`}
  function belongingDue(item){return !['returned','archived'].includes(item.status)&&item.dueDate&&item.dueDate<=dateKey(addDays(demoDate(),7))}
  function belongingSummary(item){const contact=enabled('members')&&item.contactRefId?featureRows('members').find(row=>row.item.id===item.contactRefId)?.item.name||'联系人记录已删除':'',receipt=enabled('files')&&item.receiptRefId?featureRows('files').find(row=>row.item.id===item.receiptRefId)?.item.name||'凭证记录已删除':'';return `<div class="life-summary"><p>${esc(({borrow:'借入',lend:'借出',warranty:'保修',expiry:'票证 / 服务',owned:'物品'})[item.itemKind]||'物品')} · ${item.status==='returned'?'已归还 / 已收回':item.status==='archived'?'已归档':belongingDue(item)?item.dueDate<dateKey(demoDate())?'已到期，待核对':'七天内到期':'使用中 / 待处理'}</p>${item.dueDate?`<p>期限：${esc(item.dueDate)}</p>`:''}${item.location?`<p>对方 / 地点：${esc(item.location)}</p>`:''}${contact?`<p>联系人：${esc(contact)}</p>`:''}${receipt?`<p>凭证记录：${esc(receipt)}</p>`:''}${item.history?.length?`<details><summary>状态记录 ${item.history.length} 条</summary>${item.history.map(entry=>`<p>${esc(entry.date)} · ${esc(entry.text)}</p>`).join('')}</details>`:''}</div>`}
  function projectLink(owner,placement='label'){
    const project=Object.hasOwn(OBJECTS,owner)?OBJECTS[owner]:null
    if(!project||!enabled('objects'))return placement==='label'?'<span class="record-independent">独立记录</span>':''
    const name=esc(project.name)
    const label=placement==='contact-menu'?`转到 ${name}`:placement==='menu'?'转到所属项目':['tag','contact-tag','note-tag'].includes(placement)?name:`所属项目：${name}`
    const tint=placement==='contact-tag'&&/^#[0-9a-f]{6}$/i.test(project.color)?` style="--contact-project-color:${project.color}"`:''
    const tagClass=placement==='contact-tag'?' contact-project-tag':placement==='note-tag'?' note-project-tag':''
    return `<button class="record-project-link${tagClass}" type="button" data-object="${esc(owner)}"${tint}${placement==='label'?'':` aria-label="转到所属项目：${name}" title="${name}"`}><span>${label}</span><svg class="icon icon-xs" aria-hidden="true"><use href="#i-chevron-right"/></svg></button>`
  }

  function contactLinks(item){
    const phone=String(item.phone||'').trim(),email=String(item.email||'').trim()
    const dial=encodeURIComponent(phone.replace(/[()\s.-]/g,'')).replace(/^%2B/,'+')
    return `${phone?`<a href="tel:${dial}">${esc(phone)}</a>`:''}${email?`<a href="mailto:${encodeURIComponent(email).replace('%40','@')}">${esc(email)}</a>`:''}${item.contact?`<span>${esc(item.contact)}</span>`:''}`
  }

  const fileFormat = item => String(item.name||'').match(/\.([a-z\d]{1,12})$/i)?.[1].toUpperCase()||'其他'
  let directoryFilters={owner:'all',format:''}
  function directoryOwnerMatches(owner,filter){
    if(filter==='all')return true
    if(filter==='')return !owner
    if(filter.startsWith('category:'))return owner&&OBJECTS[owner]?.type===filter.slice(9)
    return owner===filter.slice(8)
  }
  function directoryProjects(kind,item,owner){
    const ids=kind==='members'?contactProjects(item,owner):owner?[owner]:[]
    return ids.length?ids:['']
  }

  function compactRecord(kind,{item,owner,index,projectPanel=false}){
    const cost=kind==='costs',file=kind==='files',member=kind==='members',name=esc(item.name||item.title||'未命名记录')
    const metadata=cost?`${expenseCategory(item)} · ${expenseTimeLabel(item)}`:`${fileFormat(item)} · ${item.size||'未记录大小'}`
    const visibleMetadata=cost?`<span>${esc(expenseCategory(item))}</span><span>${esc(expenseTimeLabel(item))}</span>`:file?esc(metadata):contactLinks(item)||'未填写联系方式'
    const icon=cost?expenseIcon(item):`<svg class="icon icon-sm" aria-hidden="true"><use href="#${file?'i-file':'i-users'}"/></svg>`
    const projects=directoryProjects(kind,item,owner)
    const ownerTag=projects.map(id=>projectLink(id,member?'contact-tag':'tag')).join('')
    const ownerField=`<div class="compact-owner"${ownerTag?'':' hidden'}>${ownerTag}</div>`
    const heading=`<h2 title="${name}">${name}</h2>`
    const recordAction=action=>projectPanel
      ? `data-project-record${action==='delete'?'-delete':''}="${esc(item.id)}" data-record-kind="${kind}"`
      : `data-record-${action}="${index}"`
    return `<article class="compact-record record-entry ${cost?'expense-entry':''}" data-compact-kind="${kind}">
      ${member?contactAvatar(item):`<span class="expense-icon">${icon}</span>`}
      ${member?`<div class="contact-record-title">${heading}${ownerField}</div>`:heading}
      <span class="compact-meta"${cost||file?` title="${esc(metadata)}"`:''}>${visibleMetadata}</span>
      ${member?'':ownerField}
      ${cost?`<strong class="compact-amount">${yuan(expenseCents(item))}</strong>`:''}
      <details class="record-more"><summary aria-label="${name}的更多操作" title="更多操作"><svg class="icon" aria-hidden="true"><use href="#i-more"/></svg></summary>
        <div class="record-more-panel">${file?'':`<strong>${name}</strong>`}${cost?`<span class="record-more-meta">${esc(metadata)}</span>`:''}
        ${item.meta?`<span class="record-more-meta">${esc(item.meta)}</span>`:''}
        ${projects.map(id=>projectLink(id,member?'contact-menu':'menu')).join('')}
        ${file?`<button type="button" data-file-preview="${esc(item.id)}">预览原文件</button>`:''}
        ${cost?'':`<button type="button" data-record-share="${esc(item.id)}" data-share-kind="${kind}">分享${file?'原文件':'联系人'}</button>`}
        <button type="button" ${recordAction('edit')}>编辑</button><button class="is-destructive" type="button" ${recordAction('delete')}>${member?'删除联系人':'删除'}</button></div>
      </details>
    </article>`
  }

  function directoryToolbar(kind,rows){
    const owners=[...new Set(rows.flatMap(({item,owner})=>directoryProjects(kind,item,owner)).filter(id=>id&&OBJECTS[id]))]
    const types=[...new Set(owners.map(id=>OBJECTS[id].type))]
    const {owner,format}=directoryFilters
    const formats=[...new Set(rows.map(({item})=>fileFormat(item)))].sort()
    const option=(id,name)=>`<option value="${esc(id)}"${owner===id?' selected':''}>${esc(name)}</option>`
    return `<label>所属项目或类别<select class="input" id="directory-owner">
      ${option('all','全部项目')}${option('','独立记录')}
      ${types.length?`<optgroup label="项目类别">${types.map(type=>option('category:'+type,projectTypeLabel(type))).join('')}</optgroup>`:''}
      ${owners.length?`<optgroup label="具体项目">${owners.map(id=>option('project:'+id,OBJECTS[id].name)).join('')}</optgroup>`:''}</select></label>
      ${kind==='files'?`<label>文件格式<select class="input" id="directory-format"><option value="">全部格式</option>${formats.map(ext=>`<option${format===ext?' selected':''}>${ext}</option>`).join('')}</select></label>`:''}`
  }

  function renderCollection(){
    const kind=collectionKind,root=$(`#feature-page-${kind}`)
    if(!root)return
    RECORD_KINDS.filter(id=>id!==kind).forEach(id=>$(`#feature-page-${id}`).replaceChildren())
    root.dataset.recordKind=kind
    const all=featureRows(kind)
    if(kind==='costs'){renderExpensePage(root,all);return}
    const compact=['members','files'].includes(kind)
    if(compact&&directoryFilters.owner&&directoryFilters.owner!=='all'&&!all.some(({item,owner})=>directoryProjects(kind,item,owner).some(id=>directoryOwnerMatches(id,directoryFilters.owner))))directoryFilters.owner='all'
    if(kind==='files'&&directoryFilters.format&&!all.some(row=>fileFormat(row.item)===directoryFilters.format))directoryFilters.format=''
    const rows=all.map((row,index)=>({...row,index})).filter(({item,owner})=>{
      const projects=directoryProjects(kind,item,owner)
      const search=kind==='members'?[item.name,item.meta,item.phone,item.email,item.contact]:[JSON.stringify(item)]
      if(![...search,...projects.map(id=>OBJECTS[id]?.name)].join(' ').toLowerCase().includes(recordQuery.toLowerCase()))return false
      if(compact)return projects.some(id=>directoryOwnerMatches(id,directoryFilters.owner))&&(kind!=='files'||!directoryFilters.format||directoryFilters.format===fileFormat(item))
      if(recordStatus==='all'||!['tasks','belongings'].includes(kind))return true
      if(kind==='tasks'){
        if(recordStatus==='undated')return !repeatDate(item)
        if(recordStatus==='done')return item.done
        if(recordStatus==='recurring')return item.repeat&&item.repeat!=='none'
        return !item.done&&item.lifeStatus===recordStatus
      }
      return recordStatus==='due'?belongingDue(item):recordStatus==='active'?!['returned','archived'].includes(item.status):item.status===recordStatus
    })
    const options=kind==='tasks'?[['all','全部'],['clarify','待确认'],['waiting','等待回复 / 结果'],['undated','未定日期'],['recurring','周期事务'],['done','已完成']]:[['all','全部'],['active','使用中 / 待处理'],['due','七天内到期 / 已到期'],['returned','已归还 / 已收回'],['archived','已归档']]
    const descriptions={tasks:'安排事项、管理截止和完成进度。',notes:'记录想法，搜索与导出随记。',members:'查看、联系和分享联系人。',files:'查找附件，预览或分享本机原文件。',belongings:'核对借还、保修和到期。'}
    const extraActions={
      tasks:'<button class="btn btn-secondary" type="button" data-open="review">轻复盘</button><button class="btn btn-secondary" type="button" data-open="templates">办事模板</button>',
      notes:'<button class="btn btn-secondary" type="button" data-record-export>导出 Markdown</button>',
      files:'<button class="btn btn-primary" type="button" data-open="attachments">选择本机文件</button>'+recordPageMore('更多附件操作','<button type="button" data-record-new>添加文件条目</button>')
    }
    const markup=row=>compact?compactRecord(kind,row):standardRecord(kind,row)
    const done=kind==='tasks'?rows.filter(({item})=>item.done):[]
    const listClass=compact?'compact-record-list':kind==='notes'?'record-notes':'record-list'
    const entries=(kind==='tasks'&&recordStatus!=='done'?rows.filter(({item})=>!item.done):rows).map(markup).join('')
    root.innerHTML=`<div class="view-head"><div><h1>${featureNames[kind]}</h1><p class="summary">${descriptions[kind]}</p></div><div class="head-actions">${kind==='files'?'':`<button class="btn btn-primary" type="button" data-record-new>新建${kind==='belongings'?'物品':featureNames[kind]}</button>`}${extraActions[kind]||''}</div></div>
      <div class="record-toolbar${compact?' expense-toolbar':''}"><label>搜索${featureNames[kind]}<input class="input" id="record-search" type="search" value="${esc(recordQuery)}" placeholder="${kind==='members'?'搜索姓名、邮箱或备注':'搜索记录'}" /></label>
      ${compact?directoryToolbar(kind,all):['tasks','belongings'].includes(kind)?`<label>状态<select class="input" id="record-status">${options.map(([id,label])=>`<option value="${id}"${recordStatus===id?' selected':''}>${label}</option>`).join('')}</select></label>`:''}
      <span>${rows.length} 条${kind==='tasks'?` · ${done.length} 条已完成`:''}</span></div>
      <div class="${listClass}">${entries||(!done.length?'<p class="notes-empty">没有匹配的记录。</p>':'')}</div>
      ${kind==='tasks'&&recordStatus!=='done'?completedGroup('tasks',done,`<div class="record-list">${done.map(markup).join('')}</div>`):''}`
  }

  function standardRecord(kind,{item,owner,index}){
    const task=kind==='tasks',belonging=kind==='belongings'
    const name=esc(item.title||item.text||item.name)
    if(kind==='notes'){
      const project=projectLink(owner,'note-tag')
      return `<article class="record-entry note-preview">
        <header class="note-preview-head"><h2><button class="record-note-open" type="button" data-record-edit="${index}" title="${name}">${name}<svg class="icon icon-xs" aria-hidden="true"><use href="#i-chevron-right"/></svg></button></h2>${iconAction('i-trash','删除随记',`data-record-delete="${index}"`,'is-destructive')}</header>
        ${item.body?`<p class="note-preview-body">${esc(item.body)}</p>`:'<p class="note-preview-body note-preview-empty">暂无正文</p>'}
        ${project?`<footer class="note-preview-foot">${project}</footer>`:''}
      </article>`
    }
    const noteBody=item.meta||(task&&item.scheduleKind==='reminder'?`截止 ${deadlineText(item.dueDate,item.dueTime)}`:task&&!taskDate(item)?'未定日期':item.place)||''
    return `<article class="record-entry standard-record${task?' task-record':''}">
      ${task?completionButton(item,'data-record-done',item.id):''}
      <div class="record-entry-body">
        <h2${task?' class="task-row-heading"':''}>${task?taskHeading(item,item.title||item.text||item.name):name}</h2>
        ${task?taskMetadata(item,noteBody):noteBody?`<p>${esc(noteBody)}</p>`:''}
        ${task?lifeSummary(item,index)+(item.sourceText?`<details><summary>查看收件原文</summary><p>${esc(item.sourceText)}</p></details>`:''):belonging?belongingSummary(item):''}
        ${!task||owner?projectLink(owner):''}
      </div>
      <div class="feature-actions inline-record-actions">
        ${task&&!item.done&&item.repeat&&item.repeat!=='none'?`<button class="text-btn" type="button" data-repeat-skip="${esc(item.id)}" aria-label="跳过本次" title="跳过本次"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-skip"/></svg></button>`:''}
        ${belonging?`<button class="mini-btn" type="button" data-belonging-status="${index}">${['returned','archived'].includes(item.status)?'恢复使用':['borrow','lend'].includes(item.itemKind)?'确认归还 / 收回':'归档'}</button>`:''}
        ${iconAction('i-edit','编辑',`data-record-edit="${index}"`)}${iconAction('i-trash','删除',`data-record-delete="${index}"`,'is-destructive')}
      </div>
    </article>`
  }

  function shareRecordFile(kind,id){
    if(!['members','files'].includes(kind)||!enabled(kind))return
    const item=featureRows(kind).find(row=>row.item.id===id)?.item
    if(!item)return
    let file=kind==='files'?attachmentOriginal(item):null
    if(kind==='members'){
      const field=value=>String(value||'').replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,char=>'\\'+char)
      const text=['BEGIN:VCARD','VERSION:3.0',`FN:${field(item.name)}`,`N:${field(item.name)};;;;`,item.phone?`TEL:${field(item.phone)}`:'',item.email?`EMAIL:${field(item.email)}`:'','END:VCARD'].filter(Boolean).join('\r\n')
      file=new File([text],(String(item.name||'联系人').replace(/[<>:"/\\|?*\x00-\x1F]/g,'_')||'联系人')+'.vcf',{type:'text/vcard'})
    }
    if(!file){toast('原文件不在当前页面，请重新选择本机原文件。');return}
    const payload={files:[file]}
    if(navigator.share&&navigator.canShare?.(payload)){
      void navigator.share(payload).catch(error=>{if(error.name!=='AbortError')toast('系统共享失败。',{label:'下载',run:()=>downloadFile(file.name,file,file.type)})})
    }else{
      downloadFile(file.name,file,file.type)
      toast(kind==='members'?'已下载联系人名片，可从文件管理器分享。':'已下载原文件，可从文件管理器分享。')
    }
  }

  function bindCompactRecordActions(){
    let gesture=null
    document.addEventListener('pointerdown',event=>{
      const row=event.target.closest('[data-compact-kind]')
      gesture=event.pointerType==='touch'&&row&&!event.target.closest('button,a,summary,details')?{row,x:event.clientX,y:event.clientY,id:event.pointerId}:null
    })
    document.addEventListener('pointercancel',()=>{gesture=null})
    document.addEventListener('pointerup',event=>{
      if(!gesture||gesture.id!==event.pointerId)return
      const {row,x,y}=gesture
      gesture=null
      if(x-event.clientX>48&&x-event.clientX>Math.abs(y-event.clientY)*1.5){
        $$('.record-more[open]').forEach(menu=>menu.open=false)
        row.querySelector('.record-more').open=true
      }
    })
    document.addEventListener('click',event=>{
      const current=event.target.closest('.record-more')
      $$('.record-more[open]').forEach(menu=>{if(menu!==current)menu.open=false})
    })
  }

  function contactFormError(form,names,message){
    const error=form.querySelector('#contact-form-error')
    for(const name of ['title','phone','email','contact','avatarFile']){
      const field=form.elements[name]
      if(names.includes(name)){
        field.setAttribute('aria-invalid','true')
        field.setAttribute('aria-describedby',error.id)
      }else{
        field.removeAttribute('aria-invalid')
        field.removeAttribute('aria-describedby')
      }
    }
    error.textContent=message
    error.hidden=!message
  }

  function contactAssignments(selected){
    return `<fieldset class="contact-project-field"><legend>关联项目（可多选）</legend><div class="contact-project-options">${Object.entries(OBJECTS).map(([id,obj])=>`<label class="course-check"><input type="checkbox" name="contactProject" value="${esc(id)}"${selected.includes(id)?' checked':''} /><span>${esc(obj.name)}</span></label>`).join('')}</div></fieldset>`
  }
  function normalizedPhone(value){
    const phone=String(value||'').normalize('NFKC').trim().replace(/[()\s.-]/g,'').replace(/^00/,'+')
    return /^\+?\d+$/.test(phone)?phone:''
  }
  function normalizedEmail(value){return String(value||'').normalize('NFKC').trim().toLowerCase()}
  function contactMatches(draft,row){
    const phone=normalizedPhone(draft.phone),email=normalizedEmail(draft.email)
    return featureRows('members').filter(({item})=>item!==row?.item&&(
      phone&&phone===normalizedPhone(item.phone)||email&&email===normalizedEmail(item.email)
    ))
  }
  function showContactMatches(form,matches){
    const root=$('#contact-duplicates',form)
    root.innerHTML=`<p>这些联系人有相同的手机号码或邮箱。请确认是否为同一人。</p>
      <ul>${matches.map(({item})=>`<li><span><b>${esc(item.name)}</b><small>${esc([item.phone,item.email].filter(Boolean).join(' · '))}</small></span><button class="mini-btn" type="submit" data-contact-merge="${esc(item.id)}">合并至此联系人</button></li>`).join('')}</ul>
      <button class="text-btn" type="submit" data-contact-keep>分别保存</button>`
    root.hidden=false
    root.focus()
  }
  async function readContactAvatar(file){
    if(file.size>128*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择不超过 128 KB 的 PNG、JPEG 或 WebP 图片。')
    const bitmap=await createImageBitmap(file)
    bitmap.close()
    return new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(file)
    })
  }
  function mergeContact(target,source,draft){
    const item=target.item
    const combine=values=>[...new Set(values.filter(Boolean))].join('\n')
    const notes=combine([item.meta,source?.item.meta,draft.meta])
    const extra=[item.contact,source?.item.contact,draft.contact]
    for(const [field,normalize] of [['phone',normalizedPhone],['email',normalizedEmail]]){
      const options=[item[field],draft[field],source?.item[field]].filter(Boolean)
      item[field]=options[0]||''
      extra.push(...options.slice(1).filter(value=>normalize(value)!==normalize(item[field])))
    }
    item.meta=notes
    item.contact=combine(extra)
    item.avatar=avatarSource(item.avatar)||draft.avatar||avatarSource(source?.item.avatar)
    item.projectIds=[...new Set([...contactProjects(item,target.owner),...draft.projectIds,...(source?contactProjects(source.item,source.owner):[])])]
    item.projectRoles={...draft.projectRoles,...contactProjectRoles(item,target.owner)}
    if(source){
      remapContactRefs(source.item.id,item.id)
      source.list.splice(source.list.indexOf(source.item),1)
    }
    storeContact(item,target)
  }
  async function saveContact(form,editor,submitter){
    const fields=form.elements,{row}=editor
    const title=fields.title.value.trim(),contactFields=['phone','email','contact']
    const draft={name:title,meta:fields.body.value.trim(),...Object.fromEntries(contactFields.map(key=>[key,fields[key].value.trim()]))}
    if(!title){contactFormError(form,['title'],'请填写联系人姓名。');fields.title.focus();return}
    if((!row||contactFields.some(key=>row.item[key]))&&!contactFields.some(key=>draft[key])){
      contactFormError(form,contactFields,'请至少填写手机号码、邮箱或其他联系方式中的一项。')
      fields.phone.focus()
      return
    }
    const matches=contactMatches(draft,row)
    const target=matches.find(match=>match.item.id===submitter?.dataset.contactMerge)
    if(matches.length&&!target&&!submitter?.hasAttribute('data-contact-keep')){showContactMatches(form,matches);return}
    draft.projectIds=[...form.querySelectorAll('[name="contactProject"]:checked')].map(input=>input.value).filter(id=>Object.hasOwn(OBJECTS,id))
    draft.projectRoles=row?contactProjectRoles(row.item,row.owner):{}
    draft.avatar=fields.avatarRemove?.checked?'':avatarSource(row?.item.avatar)
    const file=fields.avatarFile.files[0]
    if(file){
      if(editor.pending)return
      editor.pending=true
      const revision=editor.revision
      try{draft.avatar=await readContactAvatar(file)}
      catch(error){
        if(editingRecord===editor&&!$('#drawer-record').hidden)contactFormError(form,['avatarFile'],error.message?.startsWith('请选择')?error.message:'无法读入头像，请选择有效的图片。')
        return
      }finally{editor.pending=false}
      if(editingRecord!==editor||$('#drawer-record').hidden||fields.avatarFile.files[0]!==file)return
      if(editor.revision!==revision){toast('表单内容已变化，请再次保存。');return}
    }
    const rows=featureRows('members')
    if(!enabled('members')||row&&!rows.some(candidate=>candidate.item===row.item)||target&&!rows.some(candidate=>candidate.item===target.item)){closeDrawer(true);toast('联系人已变化，请重新打开。');return}
    const snapshot=snapshotBusiness()
    if(target)mergeContact(target,row,draft)
    else{
      const item=row?.item||{id:freshId('record')}
      Object.assign(item,draft)
      storeContact(item,row)
    }
    closeDrawer(true);refreshAll();undoBusiness(snapshot,target?'已合并联系人':'已保存联系人')
  }
  function removeContactProject(row,id){
    const snapshot=snapshotBusiness()
    const {item,owner}=row
    item.projectIds=contactProjects(item,owner).filter(projectId=>projectId!==id)
    item.projectRoles=contactProjectRoles(item,owner)
    delete item.projectRoles[id]
    storeContact(item,row)
    refreshAll()
    undoBusiness(snapshot,'已移出项目')
  }
  function openRecordEditor(index=null,trigger,projectId='') {
    const row=index===null?null:featureRows(collectionKind)[index]
    if(row?.timed||collectionKind==='tasks'&&row){openItemEditor(row.item.id);return}
    editingRecord={kind:collectionKind,row,revision:0}
    const item=row?.item||{},kind=collectionKind
    $('#record-title').textContent=kind==='files'&&!row?'添加文件条目':`${row?'编辑':'新建'}${featureNames[kind]}`
    $('#record-form').innerHTML=`<label class="field"><span>${kind==='members'?'姓名':kind==='costs'?'消费事项':'标题'}</span><input class="input" name="title" maxlength="120" value="${esc(item.title||item.text||item.name||'')}" required /></label>${kind==='costs'?expenseFields(item,row):''}<label class="field"><span>${kind==='notes'?'正文':'备注'}</span><textarea class="input" name="body" maxlength="4000">${esc(kind==='members'?item.meta||'':kind==='notes'?item.body||'':item.body||item.meta||'')}</textarea></label><label class="field"><span>关联项目（可选）</span><select class="input" name="owner"><option value="">不关联项目</option>${Object.entries(OBJECTS).map(([id,obj])=>`<option value="${id}"${row?.owner===id?' selected':''}>${esc(obj.name)}</option>`).join('')}</select></label><div class="drawer-actions"><button class="btn btn-secondary" type="button" data-close>取消</button><button class="btn btn-primary" type="submit">保存</button></div>`
    $('#drawer-record').classList.toggle('record-fullscreen',kind==='notes')
    if(kind==='members'){
      const selected=row?contactProjects(item,row.owner):projectId?[projectId]:[]
      $('#record-form [name="owner"]').closest('label').outerHTML=contactAssignments(selected)
      $('#record-form .drawer-actions').insertAdjacentHTML('beforebegin',`
        <label class="field"><span>手机号码</span><input class="input" name="phone" type="tel" maxlength="80" value="${esc(item.phone||'')}"/></label>
        <label class="field"><span>邮箱</span><input class="input" name="email" type="email" maxlength="160" value="${esc(item.email||'')}"/></label>
        <label class="field"><span>其他联系方式（如微信号、QQ 号）</span><input class="input" name="contact" maxlength="1000" value="${esc(item.contact||'')}"/></label>
        <label class="field"><span>头像（可选，最大 128 KB）</span><input class="input" name="avatarFile" type="file" accept="image/png,image/jpeg,image/webp"/></label>
        ${avatarSource(item.avatar)?'<label class="course-check"><input type="checkbox" name="avatarRemove"/><span>恢复姓名头像</span></label>':''}
        <p class="form-error" id="contact-form-error" role="alert" hidden></p>
        <section id="contact-duplicates" class="contact-duplicates" tabindex="-1" aria-label="可能重复的联系人" hidden></section>`)
    }else if(projectId)$('#record-form').elements.owner.value=projectId
    if(kind==='files')$('#record-form .drawer-actions').insertAdjacentHTML('beforebegin',`<label class="field"><span>大小（可选）</span><input class="input" name="fileSize" maxlength="40" value="${esc(item.size||'')}"/></label>`)
    if(kind==='belongings'){const owner=$('#record-form [name="owner"]').closest('label');owner.outerHTML='<input type="hidden" name="owner" value=""/>';$('#record-form .drawer-actions').insertAdjacentHTML('beforebegin',belongingFields(item))}
    if(kind==='tasks')$('#record-form .drawer-actions').insertAdjacentHTML('beforebegin',lifeFields(item))
    openDrawer('record',trigger)
  }
  function bindRecordPages() {
    bindCompactRecordActions()
    const form=$('#record-form')
    form.addEventListener('invalid',()=>{
      if(editingRecord?.kind!=='members')return
      const invalid=['title','email'].filter(name=>!form.elements[name].validity.valid)
      const message=invalid.length>1?'请填写联系人姓名和有效的邮箱地址。':invalid[0]==='title'?'请填写联系人姓名。':'请填写有效的邮箱地址。'
      contactFormError(form,invalid,message)
    },true)
    form.addEventListener('input',event=>{
      if(editingRecord?.kind!=='members')return
      editingRecord.revision++
      if(!form.querySelector('#contact-form-error').hidden)contactFormError(form,[],'')
      if(['phone','email'].includes(event.target.name))$('#contact-duplicates',form).hidden=true
    })
    document.addEventListener('error',event=>{if(event.target.matches?.('.contact-avatar img'))event.target.remove()},true)
    document.addEventListener('toggle',event=>{
      const key=event.target.dataset?.completedGroup
      if(key&&event.target.isConnected){if(event.target.open)expandedCompleted.add(key);else expandedCompleted.delete(key)}
    },true)
    document.addEventListener('change',event=>{
      const expenseField={'expense-period':'period','expense-category':'category','expense-from':'from','expense-to':'to'}[event.target.id]
      if(expenseField&&state.view==='costs'){
        expenseFilters[expenseField]=event.target.value
        renderCollection();document.getElementById(event.target.id)?.focus({preventScroll:true});return
      }
      if(state.view==='expense-analysis'&&event.target.id==='expense-bucket'){
        expenseAnalysis.period=event.target.value;renderExpenseAnalysisPage();$('#expense-bucket').focus({preventScroll:true});return
      }
      if(state.view==='expense-analysis'&&event.target.id==='expense-until'){
        const date=event.target.value
        if(date&&parseExpenseTime(date)!==date)return
        expenseAnalysis.date=date;renderExpenseAnalysisPage();$('#expense-until').focus({preventScroll:true});return
      }
      if(['directory-owner','directory-format'].includes(event.target.id)&&['members','files'].includes(state.view)){
        directoryFilters[event.target.id==='directory-owner'?'owner':'format']=event.target.value
        renderCollection();document.getElementById(event.target.id)?.focus({preventScroll:true});return
      }
      if(event.target.id==='expense-csv-file'){void previewExpenseImport(event.target.files[0]);return}
      if(event.target.id==='record-status'){recordStatus=event.target.value;renderCollection();$('#record-status')?.focus();return}
      if(event.target.matches('[data-life-template]')){const template=state.taskTemplates.find(t=>t.id===event.target.value);if(!template)return;const field=event.target.form.elements.checklistText;if(field.value.trim()&&!window.confirm('替换当前清单？'))return;field.value=template.steps.join('\n')}
      if(event.target.dataset.lifeCheck&&enabled('tasks')){const [row,step]=event.target.dataset.lifeCheck.split(':').map(Number),item=featureRows('tasks')[row]?.item;if(item?.checklist?.[step]){item.checklist[step].done=event.target.checked;Object.values(OBJECTS).forEach(obj=>obj.tasks.filter(task=>task.itemId===item.id).forEach(task=>task.checklist=clone(item.checklist)));renderCollection()}}
    })

    document.addEventListener('input',event=>{if(event.target.id==='record-search'){const position=event.target.selectionStart;recordQuery=event.target.value;renderCollection();const input=$('#record-search');input.focus();input.setSelectionRange(position,position)}})
    document.addEventListener('click',event=>{const t=event.target.closest('button');if(!t)return
      const pageMenu=t.closest('.record-page-more .record-more-panel')?.parentElement
      const trigger=pageMenu?.querySelector('summary')||t
      if(pageMenu){pageMenu.open=false;trigger.focus({preventScroll:true})}
      if(t.hasAttribute('data-open-expense-csv')&&enabled('costs')){openDrawer('expense-import',trigger);return}
      if(t.hasAttribute('data-expense-csv-save')){commitExpenseImport();return}
      if(t.dataset.recordShare){shareRecordFile(t.dataset.shareKind,t.dataset.recordShare);return}
      if(t.hasAttribute('data-expense-analysis')){setView('expense-analysis');return}
      if(t.hasAttribute('data-export-expense-csv')&&state.view==='costs'&&enabled('costs')){exportExpenseCsv();return}
      if(t.hasAttribute('data-expense-back')){setView('costs');$('[data-expense-analysis]')?.focus({preventScroll:true});return}
      if(t.hasAttribute('data-expense-budget')){
        expenseAnalysis={period:'month',date:dateKey(new Date())}
        setView('expense-analysis')
        $('#expense-settings-form [name="budget"]').focus()
        return
      }
      if(t.dataset.analysisStep&&state.view==='expense-analysis'){
        const {start,period}=expensePeriod(),step=Number(t.dataset.analysisStep)
        const next=period==='week'?addDays(start,step*7):period==='month'?new Date(start.getFullYear(),start.getMonth()+step,1):new Date(start.getFullYear()+step,0,1)
        expenseAnalysis.date=dateKey(next)
        renderExpenseAnalysisPage()
        $(`[data-analysis-step="${step}"]`).focus({preventScroll:true})
        return
      }
      if(t.hasAttribute('data-expense-today')){
        expenseFilters.period=expenseFilters.period==='today'?'all':'today';renderCollection()
        $('[data-expense-today]')?.focus({preventScroll:true});return
      }
      if(t.dataset.projectRecordNew){collectionKind=t.dataset.projectRecordNew;openRecordEditor(null,t,state.object);return}
      if(t.dataset.projectRecord||t.dataset.projectRecordDelete){const kind=t.dataset.recordKind,id=t.dataset.projectRecord||t.dataset.projectRecordDelete;if(!enabled(kind)||!enabled('objects'))return;const rows=featureRows(kind),index=rows.findIndex(row=>row.item.id===id);if(index<0)return;const row=rows[index];if(t.dataset.projectRecordDelete){if(kind==='members'){removeContactProject(row,state.object);return}const snapshot=snapshotBusiness();if(kind==='tasks'&&findItem(id)){deleteItem(id);return}row.list.splice(row.list.indexOf(row.item),1);refreshAll();undoBusiness(snapshot,'记录已删除');return}collectionKind=kind;if(kind==='tasks')openItemEditor(id,t);else openRecordEditor(index,t);return}
      if(t.hasAttribute('data-record-new')){if(collectionKind==='tasks')openItemEditor(null);else openRecordEditor(null,trigger);return}
      if(t.dataset.recordEdit!==undefined)openRecordEditor(Number(t.dataset.recordEdit))
      if(t.dataset.recordDelete!==undefined){const row=featureRows(collectionKind)[Number(t.dataset.recordDelete)],snapshot=snapshotBusiness();if(!row)return;if(collectionKind==='tasks'){deleteItem(row.item.id);return}row.list.splice(row.list.indexOf(row.item),1);refreshAll();toast('记录已删除',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();renderCollection()}})}
      if(t.dataset.recordDone!==undefined)toggleDone(t.dataset.recordDone,t)
      if(t.hasAttribute('data-record-export')){const text=featureRows('notes').map(({item})=>`# ${item.title}\n\n${item.body||''}`).join('\n\n');downloadFile('随记.md',text,'text/markdown;charset=utf-8');toast('随记已导出')}
    })
    document.addEventListener('submit',event=>{
      if(event.target.id==='expense-settings-form'){
        event.preventDefault()
        const form=event.target
        if(!enabled('costs')||!form.reportValidity())return
        const snapshot=snapshotBusiness(), settings=clone(expenseSettings()),month=(expenseAnalysis.date||dateKey(new Date())).slice(0,7)
        const budget=form.elements.budget.value, threshold=form.elements.threshold.value
        if(budget==='')delete settings.budgets[month];else settings.budgets[month]=Math.round(Number(budget)*100)
        settings.threshold=threshold===''?null:Math.round(Number(threshold)*100)
        state.tools.expenseSettings=settings
        renderExpenseAnalysisPage()
        undoBusiness(snapshot,'已保存预算与阈值')
        return
      }
      if(event.target.id!=='record-form')return
      event.preventDefault()
      const {kind,row}=editingRecord,form=event.target
      if(kind==='members'){saveContact(form,editingRecord,event.submitter);return}
      const snapshot=snapshotBusiness(),owner=form.elements.owner.value,title=form.elements.title.value.trim()
      if(!title)return
      if(kind==='tasks'&&form.elements.followUpTime.value&&!form.elements.followUpDate.value){toast('请补上跟进日期，或清空跟进时间。');return}
      const expenseDateValue=form.elements.expenseDate?.value||'',expenseTimeValue=form.elements.expenseTime?.value||''
      const occurredAt=expenseDateValue+(expenseTimeValue?`T${expenseTimeValue}`:'')
      if(kind==='costs'){
        const error=$('#expense-edit-error'),value=Number(form.elements.amount.value)
        error.hidden=true
        if(!parseExpenseTime(occurredAt)||!Number.isFinite(value)||value<0||value>999999){
          error.textContent='请填写有效的消费日期和金额。';error.hidden=false;return
        }
      }
      if(!enabled(kind)||row&&!featureRows(kind).some(current=>current.item===row.item)){closeDrawer(true);toast('记录状态已改变，请重新打开后编辑。');return}
      const item=row?.item||{id:freshId('record')},body=form.elements.body.value.trim()
      if(kind==='notes'){if(!row)Object.assign(item,{kicker:'随记',src:'src-amber',purposes:[],links:[],attachments:[]});item.title=title;item.body=body;item.objectId=owner;item.meta='刚刚编辑';item.history=item.history||[];item.history.unshift([`v${item.history.length+1}`,'本页编辑'])}
      else if(kind==='tasks'){const life=readLife(form,item),done=preserveDone(item,life);Object.assign(item,life,{done});item.text=title;item.meta=body}
      else if(kind==='belongings'){Object.assign(item,{name:title,meta:body,itemKind:form.elements.itemKind.value,dueDate:form.elements.itemDueDate.value,location:form.elements.itemLocation.value.trim(),status:item.status||'active',contactRefId:form.elements.contactRefId?.value??item.contactRefId??'',receiptRefId:form.elements.receiptRefId?.value??item.receiptRefId??'',history:item.history||[]})}
      else if(kind==='costs'){Object.assign(item,{name:title,meta:body,amount:Number(form.elements.amount.value),kind:form.elements.category.value.trim(),occurredAt})}
      else {item.name=title;item.meta=body;if(kind==='files')item.size=form.elements.fileSize.value.trim()}
      const target=owner?(OBJECTS[owner][kind]||=[]):(state.standalone[kind] ||= []);if(row&&row.list!==target)row.list.splice(row.list.indexOf(item),1);if(!target.includes(item))target.push(item)
      closeDrawer(true);refreshAll();renderCollection();toast('已保存',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();renderCollection()}})
    })
  }
  function renderFeatureManager() {
    const root=$('#feature-manager')
    if(!root)return
    root.innerHTML=featureGroups.map(([label,features])=>{
      const rows=features.filter(([id])=>featureState[id]).map(([id,name])=>{
        const f=featureState[id]
        const status=f.installed?(f.on?'已启用':'已关闭'):f.everInstalled?'已移除 · 资料仍保留':'尚未下载'
        const controls=f.installed?`<button class="feature-toggle" type="button" role="switch" data-feature-toggle="${id}" aria-checked="${f.on}" aria-label="启用${name}"><span class="feature-toggle-track" aria-hidden="true"><span></span></span></button><button class="text-btn is-destructive" type="button" data-feature-remove="${id}" aria-label="移除${name}">移除</button>`:`<button class="mini-primary" type="button" data-feature-download="${id}">下载并启用（模拟）</button>`
        return `<li><div><b>${name}</b><small>${status}</small></div><div class="feature-actions">${controls}</div></li>`
      })
      return rows.length?`<h3>${label}</h3><ul class="global-records">${rows.join('')}</ul>`:''
    }).join('')
  }
  function applyObjectFeatureTabs() { $$('.obj-tab').forEach(tab=>tab.hidden=!enabled(tab.dataset.tab));setObjTab(state.objTab) }
  function applyFeatureVisibility() {
    const minimal=baseOnly()
    $$('.top [data-open-palette], .top [data-open-account], .top .top-link').forEach(node=>{node.hidden=minimal})
    $$('[data-object],[data-toggle-projects]').forEach(node=>node.hidden=!enabled('objects'))
    $$('[data-open="capture"]').forEach(node=>node.hidden=!enabled('inbox'))
    if(!enabled('objects'))document.body.classList.add('proj-closed')
    const navIcon={tasks:'i-check',notes:'i-note',costs:'i-receipt',members:'i-users',files:'i-file',belongings:'i-box',focus:'i-clock',refman:'i-book'}
    const recordNav=ids=>ids.filter(enabled).map(id=>`<button class="fn-item" type="button" data-collection="${id}"><span class="fn-ico"><svg class="icon"><use href="#${navIcon[id]}"/></svg></span><span class="fn-text">${id==='belongings'?'物品':featureNames[id]}</span></button>`).join('')
    $('#task-nav').innerHTML=recordNav(['tasks'])
    $('#collection-nav').innerHTML=recordNav(RECORD_KINDS.filter(id=>id!=='tasks'))
    $$('[data-item-new],[data-task-new]').forEach(node=>node.hidden=!enabled('tasks'))
    $$('[data-note-manager],[data-note-new]').forEach(node=>node.hidden=!enabled('notes'))
    $('#extension-nav').innerHTML=['focus','refman'].filter(enabled).map(id=>`<button class="fn-item" type="button" data-extension="${id}"><span class="fn-ico"><svg class="icon"><use href="#${navIcon[id]}"/></svg></span><span class="fn-text">${id==='belongings'?'物品':featureNames[id]}</span></button>`).join('')
    Object.keys(featureNames).forEach(id=>{
      $$(`[data-view="${id}"], .obj-tab[data-tab="${id}"]`).forEach(node=>node.hidden=!enabled(id))
    })
    $$('[data-assistant-open],[data-assistant-prompt],[data-assistant-float]').forEach(node=>node.hidden=!enabled('assistant'))
    $('#assistant').hidden=!enabled('assistant')
    if(!enabled('assistant'))closeAssistant(false,true)
    syncAssistantVisibility()
    if(!enabled('focus'))pauseFocus()
    if(minimal)setView('base')
    else if(!enabled(state.view==='object'?'objects':state.view==='expense-analysis'?'costs':state.view)||(RECORD_KINDS.includes(state.view)&&!enabled(collectionKind))||(state.view==='extension'&&!enabled(extensionKind)))setView('today')
    if(!enabled(state.objTab))state.objTab=['tasks','notes','costs','members','files'].find(enabled)||''
    const captureOptions=$$('#capture-custom-type option');captureOptions.forEach(option=>{option.hidden=option.disabled=!enabled(({task:'tasks',note:'notes',cost:'costs',milestone:'tasks'})[option.value])});const captureType=$('#capture-custom-type');if(captureType.selectedOptions[0]?.disabled)captureType.value=captureOptions.find(option=>!option.disabled)?.value||'';captureType.disabled=!captureOptions.some(option=>!option.disabled)
    setObjTab(state.objTab);renderInbox();renderToday();renderCalendar();renderFeatureManager();syncNavigation()
    if(state.view==='map')renderFeatureIndex()
    if(RECORD_KINDS.includes(state.view))renderCollection()
    if(state.overlay && ((state.overlay.id==='drawer-item'&&!enabled('tasks'))||(state.overlay.id==='drawer-notes'&&!enabled('notes'))||(['drawer-attachments','drawer-file-preview'].includes(state.overlay.id)&&!enabled('files'))||(state.overlay.id==='drawer-expense-import'&&!enabled('costs'))||(state.overlay.id==='drawer-record'&&editingRecord&&!enabled(editingRecord.kind))))closeDrawer(true)
  }
  const focusSession={remaining:1500,until:0,status:'idle',title:''}
  let editingReference=null
  function validExpenseSettings(settings){
    const validCents=value=>Number.isInteger(value)&&value>=0&&value<=99999900
    return backupRecord(settings)&&backupRecord(settings.budgets)&&(settings.threshold===null||validCents(settings.threshold))&&
      Object.entries(settings.budgets).every(([month,cents])=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&validCents(cents))
  }
  function validTools(data){return data&&Number.isInteger(data.focusMinutes)&&data.focusMinutes>=1&&data.focusMinutes<=180&&Array.isArray(data.references)&&new Set(data.references.map(r=>r?.id)).size===data.references.length&&data.references.every(r=>r&&typeof r.id==='string'&&typeof r.title==='string'&&r.title.length<=160&&typeof r.body==='string'&&r.body.length<=4000&&typeof r.read==='boolean')&&(data.expenseSettings===undefined||validExpenseSettings(data.expenseSettings))}
  function pauseFocus(){if(focusSession.status==='running'){focusSession.remaining=Math.max(0,Math.ceil((focusSession.until-Date.now())/1000));focusSession.status='paused'}clearInterval(focusTimer);focusTimer=null}
  function paintFocus(){const node=$('#focus-status');if(!node)return;const remaining=focusSession.status==='running'?Math.max(0,Math.ceil((focusSession.until-Date.now())/1000)):focusSession.remaining;node.textContent=`${String(Math.floor(remaining/60)).padStart(2,'0')}:${String(remaining%60).padStart(2,'0')} · ${{idle:'尚未开始',running:'专注中',paused:'已暂停',done:'本轮已完成'}[focusSession.status]}`}
  function startFocus(){if(!enabled('focus')||focusSession.status==='running')return;if(!['paused'].includes(focusSession.status)){const input=$('#focus-minutes'),minutes=Number(input.value);if(!input.reportValidity()||!Number.isInteger(minutes)||minutes<1||minutes>180)return;state.tools.focusMinutes=minutes;focusSession.remaining=minutes*60;focusSession.title=$('#focus-title').value.trim()}focusSession.until=Date.now()+focusSession.remaining*1000;focusSession.status='running';clearInterval(focusTimer);focusTimer=setInterval(()=>{if(!enabled('focus')){pauseFocus();return}if(Date.now()>=focusSession.until){clearInterval(focusTimer);focusTimer=null;focusSession.remaining=0;focusSession.status='done';toast('本轮专注已完成');if(state.view==='extension'&&extensionKind==='focus')renderExtension()}else if(state.view==='extension'&&extensionKind==='focus')paintFocus()},1000);renderExtension()}
  function renderExtension(){
    if(extensionKind==='focus'){
      const running=focusSession.status==='running',paused=focusSession.status==='paused'
      $('#extension-content').innerHTML=`<div class="tool-workspace"><p>填写自己的专注目标和时长。计时只在当前网页运行，关闭页面后停止。</p><label class="field"><span>这次要专注什么</span><input class="input" id="focus-title" maxlength="160" value="${esc(focusSession.title)}" placeholder="例如：读完第三章"${running||paused?' disabled':''}/></label><label class="field"><span>专注时长（1–180分钟）</span><input class="input" id="focus-minutes" type="number" min="1" max="180" step="1" value="${state.tools.focusMinutes}"${running||paused?' disabled':''}/></label><p id="focus-status" class="focus-timer" role="timer" aria-live="off"></p><div class="feature-actions"><button class="btn btn-primary" type="button" data-focus-start${running?' disabled':''}>${paused?'继续':'开始专注'}</button><button class="mini-btn" type="button" data-focus-stop${running?'':' disabled'}>暂停</button><button class="text-btn" type="button" data-focus-reset>重置</button></div></div>`;paintFocus();return
    }
    const item=state.tools.references.find(r=>r.id===editingReference)
    $('#extension-content').innerHTML=`<div class="tool-workspace"><p>记录自己的阅读资料、来源和笔记；不会搜索或下载外部论文。</p><form id="reference-form" class="form-stack"><label class="field"><span>文献 / 资料标题</span><input class="input" name="title" maxlength="160" value="${esc(item?.title||'')}" required/></label><label class="field"><span>来源与阅读笔记</span><textarea class="input" name="body" maxlength="4000" rows="3">${esc(item?.body||'')}</textarea></label><div class="feature-actions"><button class="btn btn-primary" type="submit">${item?'保存修改':'加入清单'}</button>${item?'<button class="text-btn" type="button" data-reference-cancel>取消编辑</button>':''}</div></form><ul class="global-records reference-list">${state.tools.references.map(r=>`<li><div><b>${esc(r.title)}</b><small>${r.read?'已读':'待读'} · ${esc(r.body||'未填写笔记')}</small></div><div class="feature-actions"><button class="mini-btn" type="button" data-reference-read="${esc(r.id)}">${r.read?'标为待读':'标为已读'}</button><button class="text-btn" type="button" data-reference-edit="${esc(r.id)}">编辑</button><button class="text-btn is-destructive" type="button" data-reference-delete="${esc(r.id)}">删除</button></div></li>`).join('')||'<li>还没有资料，先加入你想阅读的一篇。</li>'}</ul></div>`
  }
  function openExtension(id) {
    if(!enabled(id))return
    extensionKind=id;setView('extension');$('#extension-title').textContent=featureNames[id];renderExtension()
  }
  let schoolPreviewTableId=null
  function renderSchoolPreview() {schoolPreviewTableId=state.activeCourseTableId; $('#school-preview').innerHTML='<p>示例学校 · 2026秋季。读取和导入均为模拟。</p><button class="btn btn-secondary" type="button" data-school-read>读取示例课表</button><div id="school-result"></div>' }
  function renderMobileMenu() {
    $('#mobile-menu-content').innerHTML=featureGroups.map(([label,features])=>{
      const buttons=features.filter(([id,,,,,dependency])=>!['account','expense-analysis','review','templates','search'].includes(id)&&enabled(dependency||id)).map(entry=>featureEntry(entry,false)).join('')
      const objects=label==='对象与记录'&&enabled('objects')?`<details class="mobile-project-list"><summary>我的对象</summary><button type="button" data-project-new>新建对象</button>${Object.entries(OBJECTS).map(([id,obj])=>`<button type="button" data-object="${esc(id)}"><span>${esc(obj.name)}</span><small>${esc(projectTypeLabel(obj.type))}</small></button>`).join('')}</details>`:''
      return buttons?`<section class="mobile-function-group" aria-label="${label}"><h3>${label}</h3><div class="mobile-menu-grid">${buttons}</div>${objects}</section>`:''
    }).join('')+(baseOnly()?'':'<a class="mobile-guide-link" href="about/index.html#journey">快速上手与设计说明 <span aria-hidden="true">↗</span></a>')
    syncNavigation()
  }
  function bindFeatureManagement() {
    bindCourseSettings();bindCourseTables();bindProjectTools();bindCalendarSidebar();bindDailyTools();renderPeriodDraft(PERIODS)
    document.addEventListener('click',event=>{
      const t=event.target.closest('button');if(!t)return
      for(const [attr,action] of [['featureToggle','toggle'],['featureRemove','remove'],['featureDownload','download']])if(t.dataset[attr]){
        const id=t.dataset[attr],f=featureState[id];if(!f)return
        if(action==='toggle'){if(id==='objects'&&f.on)f.wasClosed=document.body.classList.contains('proj-closed');f.on=!f.on;if(id==='objects'&&f.on&&!f.wasClosed)document.body.classList.remove('proj-closed')}
        if(action==='remove'){f.installed=false;f.on=false}
        if(action==='download'){f.installed=true;f.everInstalled=true;f.on=true}
        commandHost.invalidate(id)
        applyFeatureVisibility();toast(`${featureNames[id]}${action==='download'?'已模拟下载并启用':f.on?'已启用':'已隐藏，原资料保留'}`);return
      }
      const open=t.dataset.featureOpen
      if(open){closeDrawer(true);if(['focus','refman'].includes(open))openExtension(open);else if(RECORD_KINDS.includes(open))showCollection(open);else if(open==='assistant')openAssistant();else setView(open);return}
      if(t.dataset.recordScope){collectionScope=t.dataset.recordScope;renderCollection();return}
      if(t.dataset.collection){closeDrawer(true);showCollection(t.dataset.collection)}
      if(t.dataset.extension){if(t.closest('#drawer-mobile-menu'))closeDrawer(true);openExtension(t.dataset.extension)}
      if(t.dataset.collectionObject){openObject(t.dataset.collectionObject);setObjTab(collectionKind)}
      if(t.dataset.globalItem)openItemEditor(t.dataset.globalItem,t)
      if(t.hasAttribute('data-focus-start')){startFocus();return}
      if(t.hasAttribute('data-focus-stop')){pauseFocus();renderExtension();return}
      if(t.hasAttribute('data-focus-reset')){pauseFocus();focusSession.remaining=state.tools.focusMinutes*60;focusSession.status='idle';renderExtension();return}
      if(t.hasAttribute('data-reference-cancel')){editingReference=null;renderExtension();return}
      if(t.dataset.referenceEdit&&enabled('refman')){editingReference=t.dataset.referenceEdit;renderExtension();$('#reference-form input').focus();return}
      if((t.dataset.referenceRead||t.dataset.referenceDelete)&&enabled('refman')){const id=t.dataset.referenceRead||t.dataset.referenceDelete,item=state.tools.references.find(r=>r.id===id);if(!item)return;const snapshot=snapshotBusiness();if(t.dataset.referenceRead)item.read=!item.read;else {state.tools.references=state.tools.references.filter(r=>r!==item);if(editingReference===id)editingReference=null}renderExtension();undoBusiness(snapshot,t.dataset.referenceRead?'阅读状态已更新':'资料已删除');return}
      if(t.hasAttribute('data-school-read'))$('#school-result').innerHTML='<p>读取完成：1门虚构课程「工程实践」· 周二第9–10节。按当前学期生成演示周次。</p><button class="btn btn-primary" type="button" data-school-commit>确认导入</button>'
      if(t.hasAttribute('data-school-commit')){if(schoolPreviewTableId!==state.activeCourseTableId){toast('课表已切换，请重新读取导入预览');return}if(state.courses.some(c=>c.id==='school-demo')){toast('示例课已存在，无需重复导入');return}const snapshot=snapshotBusiness();state.courses.push({...seedCourses()[0],id:'school-demo',name:'工程实践',day:1,start:9,end:10,weekFrom:1,weekTo:state.courseConfig.weeks});renderCourses();renderCalendar();renderToday();$('#school-result').textContent='已导入课程表';toast('已导入示例课程',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll()}})}
    })
    document.addEventListener('submit',event=>{if(event.target.id!=='reference-form')return;event.preventDefault();if(!enabled('refman'))return;const form=event.target,title=form.elements.title.value.trim(),body=form.elements.body.value.trim();if(!title)return;const item=state.tools.references.find(r=>r.id===editingReference);if(editingReference&&!item){toast('资料已变化，请取消后重试。');return}const snapshot=snapshotBusiness();if(item)Object.assign(item,{title,body});else state.tools.references.push({id:freshId('reference'),title,body,read:false});editingReference=null;renderExtension();undoBusiness(snapshot,'资料已保存')})
    document.addEventListener('submit',()=>queueMicrotask(()=>{if(RECORD_KINDS.includes(state.view))renderCollection()}))
    window.addEventListener('pagehide',pauseFocus)
    applyFeatureVisibility()
  }

  // System actions in this static demo never invoke operating-system services.
  const systemDemo = {
    notifications: true, sound: true, startup: false, closeToTray: true,
    date:dateKey(DEMO_START_DATE), clock:NOW, fired:new Set(), runState:'running', reminder:null,
    directory: 'Documents/JeeWeave', channel: 'stable', version: COMPETITION_VERSION,
    update: 'idle', updateError: false, school: 'guest', schoolError: '',
    timers: new Set(), revision: 0, audio: null, disposed: false
  }
  const demoDate = () => parseDateKey(systemDemo.date)
  function refreshDemoClockViews(previousDate) {
    if (state.calCursor === previousDate) state.calCursor = systemDemo.date
    renderToday()
    renderCalendar()
    renderCourses()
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
    const active = [...state.blocks,...state.extraItems,...state.standalone.tasks].filter(item=>item.alarm&&!item.done).length
    const phase = { idle: '尚未检查', checking: '正在检查演示清单…', ready: `发现参赛网页 ${SIMULATED_UPDATE_VERSION} · 模拟更新`, installing: '下载 → 校验 → 安装（模拟）…', installed: '模拟更新成功，可以回滚', failed: '模拟签名校验失败；演示版本未改动' }[systemDemo.update]
    const busy = ['checking', 'installing'].includes(systemDemo.update)
    root.innerHTML = `<p class="system-disclosure">以下系统流程均为模拟：不会发送系统通知、建立托盘或改变开机启动项，也不下载和安装软件。试响会播放一声短音。</p>
      <section class="system-section"><h3>提醒</h3>
        <div class="system-row"><span>本页提醒 <small>${active} 条未完成事项带提醒</small></span>${systemToggle('notifications', '本页提醒')}</div>
        <div class="system-row"><span>提示音</span>${systemToggle('sound', '提示音')}</div>
        <p class="set-note" id="system-clock">演示时钟：${systemDemo.date} ${fmt(systemDemo.clock)}。推进时间可触发这段时间的事项提醒；关闭网页后停止。</p>
        <div class="field-row"><label class="field"><span>演示日期</span><input id="system-clock-date" class="input" type="date" value="${systemDemo.date}" /></label><label class="field"><span>演示起点</span><input id="system-clock-time" class="input" type="time" value="${fmt(systemDemo.clock)}" /></label></div>
        <button class="text-btn" type="button" data-system-action="set-clock">设为演示起点</button>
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
        <p class="set-note">参赛网页版本：<b id="system-version">${COMPETITION_VERSION}</b></p>
        <p class="set-note">更新演示版本：<b id="system-demo-version">${systemDemo.version}</b></p>
        <label class="field"><span>更新通道</span><select class="input" id="system-channel"${busy?' disabled':''}><option value="stable"${systemDemo.channel==='stable'?' selected':''}>稳定版</option><option value="beta"${systemDemo.channel==='beta'?' selected':''}>测试版</option></select></label>
        <label class="system-check"><input type="checkbox" id="system-update-failure"${systemDemo.updateError?' checked':''}${busy?' disabled':''}/>演示签名校验失败</label>
        <p class="set-note" id="system-update-status" role="status">${phase}</p>
        <div class="system-actions"><button class="mini-btn" type="button" data-system-action="check-update"${busy?' disabled':''}>检查更新</button>${systemDemo.update==='ready'?'<button class="mini-primary" type="button" data-system-action="install-update">下载并安装（模拟）</button>':''}${systemDemo.update==='installed'?'<button class="mini-btn" type="button" data-system-action="rollback">回滚演示版本</button>':''}</div>
      </section>`
    const filesSection = root.querySelectorAll('.system-section')[2]
    if (filesSection) filesSection.hidden = !enabled('files')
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
    const date=systemDemo.date,previous=systemDemo.clock,current=previous+30
    systemDemo.date=dateKey(addDays(parseDateKey(date),Math.floor(current/1440)))
    systemDemo.clock=current%1440
    const reached=(triggerDate,minute)=>{
      if(!triggerDate||!Number.isInteger(minute))return false
      const offset=calendarDayDiff(triggerDate,date)*1440+minute
      return offset>previous&&offset<=current
    }
    const due=enabled('tasks')?[...state.blocks,...state.extraItems,...state.standalone.tasks].filter(item=>{
      if(!item.alarm||item.done||systemDemo.fired.has(item.id))return false
      const reminder=item.scheduleKind==='reminder'
      const trigger=reminderTime(reminder?item.dueDate:taskDate(item),reminder?(timeToMinutes(item.dueTime||'')??DATE_ONLY_REMINDER_MINUTE):item.start,item.lead||30)
      return trigger&&reached(trigger.date,trigger.minute)
    }):[]
    if(enabled('tasks'))featureRows('tasks').forEach(({item})=>{const time=timeToMinutes(item.followUpTime||'');const id=`followup-${item.id}`;if(!item.done&&reached(item.followUpDate,time)&&!systemDemo.fired.has(id))due.push({id,title:`跟进：${item.title||item.text}`})})
    if (systemDemo.notifications && systemDemo.runState !== 'exited') {
      due.forEach(item => systemDemo.fired.add(item.id))
      if (due.length) showSystemReminder(due.map(item => item.title).join('；'))
      else toast('演示时钟已推进，这段时间没有新提醒。')
    } else toast('提醒已暂停，本次推进不触发通知。')
    refreshDemoClockViews(date)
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
  const localAttachmentFiles=new Map()
  const LOCAL_FILE_META='本机文件 · 刷新后需重新选择以预览'
  function attachmentOriginal(item){
    if(!item)return null
    return localAttachmentFiles.get(item.id)
      || (Object.hasOwn(SAMPLE_ATTACHMENTS,item.sampleKey)?sampleAttachment(item.sampleKey):null)
  }
  let previewUrl=null,previewRun=0
  function closeFilePreview(){previewRun++;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}$('#file-preview-content').replaceChildren();$('#file-preview-download').disabled=true;delete $('#file-preview-download').dataset.fileId}
  async function previewFile(id){
    if(!enabled('files'))return
    const file=attachmentOriginal(featureRows('files').find(row=>row.item.id===id)?.item);if(!file){toast('请重新选择本机原文件后预览');return}
    closeFilePreview();openDrawer('file-preview')
    $('#file-preview-name').textContent=file.name
    const download=$('#file-preview-download')
    download.dataset.fileId=id
    download.disabled=false
    const run=++previewRun,root=$('#file-preview-content')
    if(!['image/png','image/jpeg','image/gif','image/webp','application/pdf','text/plain','text/csv'].includes(file.type)){root.textContent='此格式暂不支持预览，请使用本机应用打开。';return}
    if(file.type==='text/plain'||file.type==='text/csv'){
      if(file.size>2*1024*1024){root.textContent='文本超过 2 MB，请使用本机应用打开。';return}
      root.textContent='正在读取本机文本…'
      try{const text=await file.text();if(run!==previewRun||!enabled('files'))return;const pre=document.createElement('pre');pre.textContent=text;root.replaceChildren(pre)}catch{if(run===previewRun)root.textContent='无法读取文件，请重新选择原文件。'}
      return
    }
    previewUrl=URL.createObjectURL(file)
    if(file.type.startsWith('image/')){const img=document.createElement('img');img.alt=file.name;img.src=previewUrl;root.append(img);return}
    const frame=document.createElement('iframe');frame.title=file.name;frame.src=previewUrl;root.append(frame)
    const hint=document.createElement('p');hint.textContent='若浏览器未显示 PDF，请使用本机 PDF 阅读器打开原文件。';root.append(hint)
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-file-preview]')
    if(button)previewFile(button.dataset.filePreview)
    if(!event.target.closest('#file-preview-download')||!enabled('files'))return
    const fileId=$('#file-preview-download').dataset.fileId
    const file=attachmentOriginal(featureRows('files').find(row=>row.item.id===fileId)?.item)
    if(file)downloadFile(file.name,file,file.type)
  })
  window.addEventListener('pagehide',()=>{closeFilePreview();localAttachmentFiles.clear()})
  function renderAttachmentList() {
    const id = $('#attachment-object')?.value || ''
    const obj = id ? OBJECTS[id] : state.standalone
    const root = $('#attachment-list')
    if (!root || !obj) return
    root.innerHTML = obj.files.map((file,index) => `<li><div><b>${esc(file.name)}</b><small>${esc(file.size || '未记录大小')} · ${esc(file.meta || '')}</small></div><button class="mini-btn" type="button" data-file-preview="${esc(file.id)}">预览</button><button class="text-btn is-destructive" type="button" data-attachment-remove="${index}">移除</button></li>`).join('') || '<li>还没有附件，选择文件或加入示例。</li>'
  }
  function addDemoFiles(files) {
    if (!files.length) return
    const id = $('#attachment-object').value
    const obj = id ? OBJECTS[id] : state.standalone
    if (!obj) return
    const snapshot = snapshotBusiness()
    let added=0, reselected=0
    for(const file of files){
      const picked=localAttachmentFiles.get(file.id)
      const existing = obj.files.find(record => file.sampleKey
        ? record.sampleKey===file.sampleKey
        : !record.sampleKey && record.name===file.name && (
          record.fileBytes===file.fileBytes && record.fileModified===file.fileModified
          || record.fileBytes===undefined && record.meta===LOCAL_FILE_META && record.size===file.size && !localAttachmentFiles.has(record.id)
        ))
      if(!existing){
        obj.files.push({...file,id:file.id||freshId('file')})
        added++
      }else if(picked){
        if(!localAttachmentFiles.has(existing.id)){
          localAttachmentFiles.set(existing.id,picked)
          existing.fileBytes=file.fileBytes
          existing.fileModified=file.fileModified
          reselected++
        }
        localAttachmentFiles.delete(file.id)
      }
    }
    renderAttachmentList()
    if(isRecordPage())renderCollection()
    if (state.view==='object' && state.object===id) renderObject()
    $('#attachment-status').textContent = files.every(file=>file.sampleKey)
      ? added?'已加入可预览的示例原文件。':'示例附件已在此处。'
      : added?`已记录 ${added} 个附件。刷新后需重新选择本机文件以预览。`:reselected?'已重新关联原文件，可以预览。':'所选附件已在此处。'
    if(added)toast(`已记录 ${added} 个附件`, { label:'撤销', run:()=>{restoreBusiness(snapshot);refreshAll();renderAttachmentList();toast('已撤销附件记录')} })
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
    else if(action==='reset-clock'||action==='set-clock'){
      const date=action==='reset-clock'?dateKey(DEMO_START_DATE):$('#system-clock-date').value
      const minute=action==='reset-clock'?NOW:timeToMinutes($('#system-clock-time').value)
      if(!date||minute===null){toast('请填写演示日期与起点时间。');return}
      const previousDate = systemDemo.date
      systemDemo.date=date;systemDemo.clock=minute;systemDemo.fired.clear()
      refreshDemoClockViews(previousDate)
      renderSystemSettings();toast(action==='reset-clock'?'演示时钟已重置':'已设定演示起点')
    }
    else if (action==='dismiss-reminder') { systemDemo.reminder=null;$('#system-reminder').hidden=true }
    else if (action==='snooze') { const title=systemDemo.reminder;$('#system-reminder').hidden=true;systemDemo.snoozeTimer=systemLater(()=>showSystemReminder(title),3000);toast('3 秒后在本页再次提醒') }
    else if (action==='directory') { systemDemo.directory=$('#system-directory-choice').value;renderSystemSettings();toast('模拟目录已更新；未写入电脑文件') }
    else if (action==='pick-file') $('#attachment-files').click()
    else if (action==='sample-file') addDemoFiles([sampleAttachmentRecord('jointGuide')])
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
      systemLater(()=>{systemDemo.update=systemDemo.updateError?'failed':'installed';if(!systemDemo.updateError)systemDemo.version=SIMULATED_UPDATE_VERSION;renderSystemSettings()},1100)
    } else if (action==='rollback') { systemDemo.version=COMPETITION_VERSION;systemDemo.update='idle';renderSystemSettings();toast('已回滚模拟版本') }
    else if (action==='school-cancel' || action==='school-logout') { systemDemo.schoolRun=(systemDemo.schoolRun||0)+1;systemDemo.school='guest';systemDemo.schoolError='';renderSchoolDemo() }
    else if (action==='school-courses') {closeDrawer(true);setView('courses')}
    else if (action==='school-import') {
      const fresh=schoolCandidates().filter(course=>!state.courses.some(existing=>existing.id===course.id));if(!fresh.length)return
      const snapshot=snapshotBusiness();state.courses.push(...fresh);renderCourses();renderCalendar();renderToday();renderSchoolDemo()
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
      if(remove){const obj=$('#attachment-object').value?OBJECTS[$('#attachment-object').value]:state.standalone,snapshot=snapshotBusiness();obj.files.splice(Number(remove.dataset.attachmentRemove),1);renderAttachmentList();if(isRecordPage())renderCollection();if(state.view==='object')renderObject();toast('附件记录已移除',{label:'撤销',run:()=>{restoreBusiness(snapshot);refreshAll();renderAttachmentList()}})}
    })
    document.addEventListener('change',event=>{
      if(event.target.id==='attachment-object')renderAttachmentList()
      if(event.target.id==='attachment-files'){
        addDemoFiles([...event.target.files].map(file=>{const id=freshId('file');localAttachmentFiles.set(id,file);return {id,name:file.name,size:`${Math.max(1,Math.ceil(file.size/1024))} KB`,meta:LOCAL_FILE_META,fileBytes:file.size,fileModified:file.lastModified}}));event.target.value=''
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

  const LOCAL_KEY = 'jeeweave.concept.workspace.v1'
  let localReady=false, localBlocked=false, localSignature=''
  const serializeWorkspace=()=>JSON.stringify({format:'jeeweave-concept-backup',version:1,data:snapshotBusiness(),features:featureState})
  function storageStatus(text,failed=false){const el=$('#local-save-status');if(el){el.textContent=text;el.dataset.failed=String(failed);syncWorkspaceStatus()}}
  function loadLocalWorkspace(){
    const baseline=snapshotBusiness()
    try{
      const raw=localStorage.getItem(LOCAL_KEY)
      if(raw){const saved=JSON.parse(raw);if(saved.version!==1||validateBackup(saved))throw Error('invalid workspace');restoreBusiness(saved.data);if(saved.features)Object.entries(saved.features).forEach(([id,f])=>{if(featureState[id]&&f&&['installed','everInstalled','on'].every(k=>typeof f[k]==='boolean'))Object.assign(featureState[id],f)})}
      localReady=true;storageStatus(raw?'已从本机恢复':'自动保存到本机');saveLocalWorkspace()
    }catch(error){restoreBusiness(baseline);localReady=true;localBlocked=true;storageStatus('本机存档无法读取，原存档未覆盖；请导入有效备份恢复。',true)}
  }
  function saveLocalWorkspace(){
    if(!localReady||localBlocked)return
    try{if(localSignature&&localStorage.getItem(LOCAL_KEY)!==localSignature){localBlocked=true;storageStatus('本机存档已在别处更改，请刷新后继续；当前修改可先导出。',true);return}const signature=serializeWorkspace();if(signature===localSignature)return;localStorage.setItem(LOCAL_KEY,signature);localSignature=signature;storageStatus('已保存到本机')}catch(error){storageStatus('本机保存失败，请立即导出备份；可能是空间不足或浏览器限制。',true)}
  }
  function bindLocalWorkspace(){
    for(const name of ['click','submit','change'])document.addEventListener(name,()=>queueMicrotask(saveLocalWorkspace))
    window.addEventListener('pagehide',saveLocalWorkspace)
    window.addEventListener('storage',event=>{if(event.key===LOCAL_KEY||event.key===null){localBlocked=true;storageStatus('另一页面已更改本机存档，请刷新后继续；当前未保存内容可先导出。',true)}})
  }

  function init() {
    state.blocks = initialBlocks()
    state.inbox = initialInbox()
    state.courses = seedCourses()
    state.extraItems = []
    state.occurrenceEdits = {}
    state.standalone.belongings=clone(SEED_BELONGINGS)
    initializeCourseTables()
    normalizeNotes()
    if (assignmentDemo) {
      const explicit = '材料力学实验报告从周五 22:00 改到周日 22:00 提交。请在原报告之外附上原始实验数据。'
      const tentative = '实验报告确实来不及的同学可以申请延期。能否延期、延期到何时，以老师单独确认为准。'
      state.inbox = [{
        id: ASSIGNMENT_NOTICE_ID, source: 'chat', type: 'task', meta: '材料力学课程群 · 虚构示例',
        text: assignmentTentative ? '老师：可以申请实验报告延期' : '老师：实验报告改到周日晚，另附原始数据',
        sourceText: assignmentTentative ? tentative : explicit
      }]
      state.blocks.push({
        id: ASSIGNMENT_ID, day: TODAY, start: 1020, end: 1080,
        title: '写材料力学实验报告', kind: 'project', place: '周四写作',
        dueDate: ASSIGNMENT_ORIGINAL_DUE, dueTime: ASSIGNMENT_DUE_TIME,
        checklist: [{text:'整理实验报告',done:false}]
      })
      $('#inbox-page-title').nextElementSibling.textContent = '这是一条虚构的课程群通知。核对它会怎样影响已有事项。'
      storageStatus('演示仅保留在此页')
    } else {
      loadLocalWorkspace()
    }
    renderInbox()
    renderToday()
    renderCourses()
    renderCalendar()
    renderObject()
    updateAccountUI()
    updatePlugins()
    if (!assignmentDemo) bindLocalWorkspace()
    registerItemCommands()
    const itemForm=$('#item-form')
    for(const event of ['input','change'])itemForm.addEventListener(event,({target})=>{if(target.id!=='item-command-text')syncItemCommand(itemForm)})
    bindWorkspaceActions()
    bindEvents()
    bindFeatureManagement()
    bindRecordPages()
    bindSystemDemo()
    if (assignmentDemo) openInboxEntry(ASSIGNMENT_NOTICE_ID)
    else setView(location.hash==='#features'&&enabled('map')?'map':'today')
    syncAssistantVisibility()
  }

  init()
})()
