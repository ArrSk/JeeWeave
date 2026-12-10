/* 几微工作台 · 示例数据
   首次打开与重置时使用的本地示例；结构沿用 concept 版的 state 形状。
   不含业务逻辑，只有数据与 emptyState()。 */
(function () {
  'use strict';

  var clone = window.JWCore.clone;
  var SCHEMA = 2;

  // 示例块：时间对齐设计稿（08:00 / 10:00 / 14:00 …），并补上对象归属
  // 原版把归属存在 OBJECTS[].tasks 里，新结构改为块上直接带 objectId
  var DEFAULT_BLOCKS = [
    { id: 'thu-mech', day: 3, start: 480, end: 580, title: '材料力学', place: '实验楼 A302 · 张老师 · 第 12 讲', kind: 'course', objectId: 'mechanics', done: false },
    { id: 'thu-english', day: 3, start: 600, end: 700, title: '大学英语', place: '文科楼 B201 · Unit 5 写作', kind: 'course', objectId: 'english', done: false },
    { id: 'thu-build-now', day: 3, start: 840, end: 940, title: '结构建模', place: '实验楼 3 层 · 概念设计阶段 · 已完成 3/5', kind: 'project', objectId: 'contest', done: false },
    { id: 'thu-teacher', day: 3, start: 960, end: 1020, title: '和王老师确认节点板', place: '实验楼 3 层 · 只定了时间，地点没回', kind: 'project', objectId: 'contest', alarm: true, done: false },
    { id: 'thu-build-night', day: 3, start: 1140, end: 1230, title: '结构建模', place: '今晚主要任务 · 约 90 分钟', kind: 'project', objectId: 'contest', done: false },
    { id: 'thu-draft', day: 3, start: 1290, end: 1320, title: '提交报名表草稿', place: '结构设计竞赛 · 先发一版给队长', kind: 'deadline', objectId: 'contest', done: false },
    { id: 'thu-done-1', day: 3, start: 620, end: 650, title: '整理收件箱', place: '自己留的 30 分钟', kind: 'life', done: true },

    // 其他几天（课表/日历会用）
    { id: 'mon-course', day: 0, start: 600, end: 700, title: '材料力学', place: '实验楼 A302', kind: 'course', objectId: 'mechanics', done: true },
    { id: 'mon-build', day: 0, start: 1140, end: 1230, title: '结构建模', place: '宿舍', kind: 'project', objectId: 'contest' },
    { id: 'tue-club', day: 1, start: 840, end: 900, title: '摄影社例会', place: '学生活动中心', kind: 'club', objectId: 'club' },
    { id: 'wed-course', day: 2, start: 510, end: 605, title: '材料力学', place: '实验楼 A302', kind: 'course', objectId: 'mechanics', done: true },
    { id: 'wed-return', day: 2, start: 960, end: 990, title: '归还社团器材', place: '器材室', kind: 'club', objectId: 'club' },
    { id: 'fri-deadline', day: 4, start: 720, end: 750, title: '交报名表', place: '班长 · 12:00 截止', kind: 'deadline', objectId: 'contest' },
    { id: 'sat-test', day: 5, start: 600, end: 720, title: '加载测试', place: '结构实验室', kind: 'project', objectId: 'contest' },
    { id: 'sun-report', day: 6, start: 1290, end: 1320, title: '大学物理实验报告', place: '大学物理 · 助教邮箱 · 22:00', kind: 'deadline', objectId: 'physics' }
  ];

  // 截止时间是最晚办完的时间，执行时段由自己安排。
  var TODAY_TODO_EXAMPLES = [
    { id: 'thu-todo-tripod', day: 3, start: 1050, end: 1080, title: '把三脚架还到器材室', place: '摄影社 · 器材室 17:30 关门', kind: 'deadline', objectId: 'club', done: false },
    { id: 'thu-todo-writing', day: 3, start: 1200, end: 1230, title: '发 Unit 5 写作提纲给同桌', place: '互评前先补齐两个例子', kind: 'deadline', objectId: 'english', done: false },
    { id: 'thu-todo-lab', day: 3, start: 1320, end: 1350, title: '上传实验原始读数', place: '传到小组共享表，标明试件编号', kind: 'deadline', objectId: 'lab', done: false }
  ];

  var DEFAULT_INBOX = [
    { id: 'ib1', source: 'chat', text: '周五 12:00 前把报名表交给班长', meta: '来自「大三结构设计」· 8 分钟前', type: 'task', objectId: 'contest' },
    { id: 'ib2', source: 'email', text: '助教：实验报告可以申请延期到周一', meta: '结构实验 · 今天 09:40', type: 'task', objectId: '' },
    { id: 'ib3', source: 'voice', text: '周五顺路取打印的图纸', meta: '语音转写 · 今天 09:12', type: 'task', objectId: 'contest' }
  ];

  var DEFAULT_COURSES = [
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
  ];

  var EXAMPLE_STAGES = { contest: 2, mechanics: 2, club: 1, life: 1 };

  // 对象元信息：名称、类别、颜色、阶段
  var OBJECT_META = {
    contest:   { name: '结构设计竞赛', kind: '项目', color: '#e0952a', stages: ['报名', '组队', '设计', '备赛', '比赛'] },
    mechanics: { name: '材料力学',     kind: '课程', color: '#5b6ee8', stages: [] },
    club:      { name: '摄影社',       kind: '社团', color: '#22a3ad', stages: [] },
    english:   { name: '大学英语',     kind: '课程', color: '#9a6bf0', stages: [] },
    life:      { name: '生活',         kind: '账目', color: '#28a06a', stages: [] },
    physics:   { name: '大学物理',     kind: '课程', color: '#c1495e', stages: [] },
    lab:       { name: '实验室助研',   kind: '项目', color: '#7b61c9', stages: [] },
    thesis:    { name: '毕业论文',     kind: '项目', color: '#0f8b8d', stages: [] },
    volunteer: { name: '志愿服务',     kind: '社团', color: '#b8770f', stages: [] },
    internship:{ name: '暑期实习',     kind: '项目', color: '#4a7fb5', stages: [] }
  };

  /* ---------- 状态容器 ---------- */
  var DEFAULT_NOTES = [
    { id: 'n1', title: '节点板到底选哪种', body: '三种节点的对比想到一半：铝合金轻但加工费高，钢的便宜但重，碳纤维性能好但来不及。明天问王老师之前，先把成本和重量算出来。', objectId: 'contest', date: '2026-11-12', time: '13:20' },
    { id: 'n2', title: '英语写作的模板问题', body: '老师说不要套模板，但我发现自己写的每段结构还是那三句。下次试着从例子倒着写。', objectId: 'english', date: '2026-11-11', time: '20:05' },
    { id: 'n3', title: '外拍路线', body: '校门口集合 → 老城墙 → 河边。日出前半小时到城墙，带长焦。', objectId: 'club', date: '2026-11-08', time: '09:00' },
    { id: 'n4', title: '实验数据存哪了', body: '加载测试的原始数据在实验室电脑 D 盘，回头拷一份到移动硬盘。', objectId: 'lab', date: '2026-11-07', time: '17:40' }
  ];

  var DEFAULT_COSTS = [
    { id: 'c1', title: '专业书三本', amount: -168.00, category: '学习', objectId: 'mechanics', date: '2026-11-12', time: '15:20' },
    { id: 'c2', title: '食堂午餐', amount: -14.50, category: '餐饮', objectId: '', date: '2026-11-12', time: '12:10' },
    { id: 'c3', title: '镜头租金', amount: -120.00, category: '器材', objectId: 'club', date: '2026-11-08', time: '10:00' },
    { id: 'c4', title: '打印报名表', amount: -6.00, category: '竞赛', objectId: 'contest', date: '2026-11-07', time: '14:30' },
    { id: 'c5', title: '兼职收入', amount: 800.00, category: '收入', objectId: '', date: '2026-11-06', time: '18:00' },
    { id: 'c6', title: '超市日用品', amount: -86.50, category: '日用', objectId: 'life', date: '2026-11-06', time: '19:20' }
  ];

  // 考试只是锚点：复习段由倒排写入普通安排，之后可逐条改期或勾完成。
  var DEFAULT_EXAMS = [
    {
      id: 'ex-mechanics', objectId: 'mechanics', title: '材料力学 期末考试',
      date: '2026-11-19', dailyCapMin: 90,
      scope: [
        { id: 'mech-bend', label: '弯曲应力', weight: 3 },
        { id: 'mech-combo', label: '组合变形', weight: 2 },
        { id: 'mech-buckling', label: '压杆稳定', weight: 2 },
        { id: 'mech-papers', label: '往年卷', weight: 1 }
      ]
    },
    {
      id: 'ex-english', objectId: 'english', title: '大学英语 四级模拟',
      date: '2026-12-03', dailyCapMin: 60,
      scope: [
        { id: 'eng-listen', label: '听力精练', weight: 2 },
        { id: 'eng-writing', label: '写作提纲', weight: 2 },
        { id: 'eng-reading', label: '阅读真题', weight: 1 }
      ]
    }
  ];

  // 联系人与附件：与旧版静态示例一致，之后由 store 渲染
  var DEFAULT_MEMBERS = [
    { id: 'mb1', name: '王建国', kind: '老师', contact: '138****2210', objectIds: ['mechanics', 'contest'] },
    { id: 'mb2', name: '李思远', kind: '队长', contact: '139****5567', objectIds: ['contest'] },
    { id: 'mb3', name: '陈可', kind: '社长', contact: 'chenke@school.edu', objectIds: ['club', 'volunteer'] },
    { id: 'mb4', name: '赵敏', kind: '同学', contact: '137****8832', objectIds: ['english'] },
    { id: 'mb5', name: '张老师', kind: '老师', contact: 'zhang@school.edu', objectIds: ['mechanics'] },
    { id: 'mb6', name: '刘老师', kind: '老师', contact: 'liu@school.edu', objectIds: ['lab'] },
    { id: 'mb7', name: '周老师', kind: '老师', contact: 'zhou@school.edu', objectIds: ['english'] },
    { id: 'mb8', name: '孙雨', kind: '同学', contact: '135****4471', objectIds: ['contest'] }
  ];

  var DEFAULT_FILES = [
    { id: 'fd1', name: '节点板对比表.xlsx', format: '表格', size: '38 KB', addedAt: '2026-11-12', objectIds: ['contest'] },
    { id: 'fd2', name: '报名表模板.pdf', format: 'PDF', size: '142 KB', addedAt: '2026-11-08', objectIds: ['contest'] },
    { id: 'fd3', name: 'Unit5 写作要求.pdf', format: 'PDF', size: '96 KB', addedAt: '2026-11-06', objectIds: ['english'] },
    { id: 'fd4', name: '外拍路线图.jpg', format: '图片', size: '1.2 MB', addedAt: '2026-11-08', objectIds: ['club'] },
    { id: 'fd5', name: '第12讲板书.jpg', format: '图片', size: '820 KB', addedAt: '2026-11-07', objectIds: ['mechanics'] }
  ];

  var DEFAULT_BELONGINGS = [
    { id: 'bel-demo-tripod', name: '三脚架', itemKind: 'borrow', dueDate: '2026-11-12', objectId: 'club', location: '摄影社器材柜', status: 'active' },
    { id: 'bel-demo-meter', name: '实验用万用表', itemKind: 'warranty', dueDate: '2026-12-18', objectId: 'mechanics', status: 'active' },
    { id: 'bel-demo-pass', name: '竞赛场地通行证', itemKind: 'expire', dueDate: '2026-11-20', objectId: 'contest', status: 'active' },
    { id: 'bel-demo-lens', name: '定焦镜头', itemKind: 'borrow', dueDate: '2026-11-10', objectId: 'club', status: 'done', resolvedOn: '2026-11-10' },
    { id: 'bel-demo-book', name: '图书馆借阅《结构力学》', itemKind: 'borrow', dueDate: '2026-11-05', objectId: 'contest', location: '图书馆', status: 'done', resolvedOn: '2026-11-05' },
    { id: 'bel-demo-charger', name: '借教室充电线', itemKind: 'borrow', dueDate: '2026-11-04', objectId: 'life', status: 'done', resolvedOn: '2026-11-04' }
  ];

  var HOMEWORK_EXAMPLES = [{
    id: 'homework-demo-original', source: 'chat', objectId: 'english', type: 'task',
    text: '示例通知：大学英语写作提纲周五（11 月 13 日）交。', meta: '演示 · 英语课群'
  }, {
    id: 'homework-demo-reschedule', source: 'chat', objectId: 'english', type: 'task',
    text: '示例改期：写作提纲改到周日（11 月 15 日）交。', meta: '演示 · 英语课群'
  }];

  var PRACTICE_INBOX = [
    { id: 'practice-inbox-web', source: 'web', type: 'task', objectId: 'contest', text: '11 月 14 日 14:00–15:30 到实验楼 A302 参加赛前说明会。', meta: '示例原文 · 校内活动公告' },
    { id: 'practice-inbox-photo', source: 'photo', type: 'task', objectId: 'club', text: '11 月 16 日 17:00 前到器材柜归还备用存储卡。', meta: '示例照片摘录 · 器材借用单' },
    { id: 'practice-inbox-note', source: 'note', type: 'task', objectId: 'contest', text: '下次讨论前核对模型尺寸和材料清单。', meta: '示例手记 · 赛前准备' }
  ];

  var PRACTICE_FILES = [
    { id: 'practice-file-doc', name: '模型装配说明.docx', format: '文档', size: '24 KB', addedAt: '2026-11-11', objectIds: ['contest'] },
    { id: 'practice-file-zip', name: '加载记录原始数据.zip', format: '其他', size: '220 KB', addedAt: '2026-11-10', objectIds: ['contest', 'lab'] }
  ];

  var PRACTICE_COSTS = [
    { id: 'practice-cost-transit', title: '返校公交', amount: -4, category: '交通', objectId: '', date: '2026-11-02', time: '09:00' },
    { id: 'practice-cost-other', title: '补配器材柜钥匙', amount: -12.50, category: '其他', objectId: 'club', date: '2026-11-10', time: '16:20' },
    { id: 'practice-cost-oct', title: '训练材料', amount: -420, category: '竞赛', objectId: 'contest', date: '2026-10-28', time: '12:50' }
  ];

  var PRACTICE_REFERENCES = [
    { id: 'practice-ref-joints', title: '空间桁架节点连接设计', source: '竞赛资料（示例）', year: '2025', objectId: 'contest', status: 'todo' },
    { id: 'practice-ref-loads', title: '模型加载试验数据整理', source: '实验室阅读清单（示例）', year: '2026', objectId: 'lab', status: 'todo' }
  ];

  function initialState(practice, personal, today) {
    if (personal) return {
      schema: SCHEMA, view: 'today', blocks: [],
      standalone: { tasks: [], members: [], files: [], belongings: [], notes: [], costs: [] },
      extraItems: [], inbox: [], courses: [], exams: [], unplacedCourses: [],
      objects: {}, objectsComplete: true, stages: {}, archived: [], alarms: [], taskTemplates: [],
      tools: { focusMinutes: 25, references: [] },
      courseConfig: { name: '我的学期', start: today, weeks: 16 },
      features: null, activeObject: null, updatedAt: Date.now()
    };
    return {
      schema: SCHEMA,
      view: 'today',
      blocks: clone(DEFAULT_BLOCKS.concat(TODAY_TODO_EXAMPLES)),
      todayExamplesSeeded: true,
      belongingExamplesSeeded: true,
      standalone: {
        tasks: [],
        members: clone(DEFAULT_MEMBERS),
        files: clone(practice ? DEFAULT_FILES.concat(PRACTICE_FILES) : DEFAULT_FILES),
        belongings: clone(DEFAULT_BELONGINGS),
        notes: clone(DEFAULT_NOTES),
        costs: clone(practice ? DEFAULT_COSTS.concat(PRACTICE_COSTS) : DEFAULT_COSTS)
      },
      extraItems: [],
      inbox: clone(practice ? HOMEWORK_EXAMPLES.concat(DEFAULT_INBOX, PRACTICE_INBOX) : DEFAULT_INBOX),
      courses: clone(DEFAULT_COURSES),
      exams: clone(DEFAULT_EXAMS),
      unplacedCourses: [
        { id: 'up-1', title: '军训', weekText: '1-19 周', raw: '军训李富强(共19周)/1-19周/无' },
        { id: 'up-2', title: '改革开放史', weekText: '待定', raw: '改革开放史鹿晓红' },
        { id: 'up-3', title: '形势与政策', weekText: '待定', raw: '形势与政策(共8周)/未排课' }
      ],
      objects: clone(OBJECT_META),
      objectsComplete: true,
      stages: clone(EXAMPLE_STAGES),
      archived: [],
      alarms: [],
      taskTemplates: [],
      tools: { focusMinutes: 25, references: practice ? clone(PRACTICE_REFERENCES) : [] },
      courseConfig: { name: '2026 秋季学期', start: '2026-08-31', weeks: 16 },
      features: null,            // 功能开关；null = 全部默认开启
      activeObject: null,        // 对象筛选；null = 全部（默认不在任何对象里）
      demoDate: '2026-11-12',
      updatedAt: Date.now()
    };
  }

  window.JWSeed = {
    schema: SCHEMA,
    blocks: DEFAULT_BLOCKS,
    todayTodoExamples: TODAY_TODO_EXAMPLES,
    inbox: DEFAULT_INBOX,
    courses: DEFAULT_COURSES,
    exams: DEFAULT_EXAMS,
    notes: DEFAULT_NOTES,
    costs: DEFAULT_COSTS,
    members: DEFAULT_MEMBERS,
    files: DEFAULT_FILES,
    belongings: DEFAULT_BELONGINGS,
    objectMeta: OBJECT_META,
    exampleStages: EXAMPLE_STAGES,
    emptyState: initialState
  };
})();
