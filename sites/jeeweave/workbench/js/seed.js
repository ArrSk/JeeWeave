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
    { id: 'sun-report', day: 6, start: 1290, end: 1320, title: '实验报告截止', place: '助教邮箱 · 22:00', kind: 'deadline', objectId: 'lab' }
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

  function emptyState() {
    return {
      schema: SCHEMA,
      view: 'today',
      blocks: clone(DEFAULT_BLOCKS),
      standalone: {
        tasks: [],
        members: clone(DEFAULT_MEMBERS),
        files: clone(DEFAULT_FILES),
        belongings: [],
        notes: clone(DEFAULT_NOTES),
        costs: clone(DEFAULT_COSTS)
      },
      extraItems: [],
      inbox: clone(DEFAULT_INBOX),
      courses: clone(DEFAULT_COURSES),
      unplacedCourses: [
        { id: 'up-1', title: '军训', weekText: '1-19 周', raw: '军训李富强(共19周)/1-19周/无' },
        { id: 'up-2', title: '改革开放史', weekText: '待定', raw: '改革开放史鹿晓红' },
        { id: 'up-3', title: '形势与政策', weekText: '待定', raw: '形势与政策(共8周)/未排课' }
      ],
      objects: clone(OBJECT_META),
      stages: { contest: 2, mechanics: 2, club: 1, life: 1 },
      archived: [],
      alarms: [],
      taskTemplates: [],
      tools: { focusMinutes: 25, references: [] },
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
    inbox: DEFAULT_INBOX,
    courses: DEFAULT_COURSES,
    notes: DEFAULT_NOTES,
    costs: DEFAULT_COSTS,
    members: DEFAULT_MEMBERS,
    files: DEFAULT_FILES,
    objectMeta: OBJECT_META,
    emptyState: emptyState
  };
})();
