export const demoFixtures = {
  courses: [{
    id: 'sample-materials-lab', title: '材料实验', teacher: '陈老师', location: '实验楼 B201',
    weekday: 3, periodStart: 5, periodEnd: 6, weeks: [10, 12, 14, 16],
  }, {
    id: 'sample-discrete-math', title: '离散数学', teacher: '林老师', location: '教三102',
    weekday: 5, periodStart: 3, periodEnd: 4, weeks: [9, 10, 11, 12],
  }, {
    id: 'sample-seminar', title: '科技写作', teacher: '许老师', location: '图书馆 302',
    weekday: 4, periodStart: 3, periodEnd: 4, weeks: [10, 11, 12],
  }],
  adjustments: [{
    id: 'sample-lab-move', courseId: 'sample-materials-lab',
    originalDate: '2026-11-11', originalPeriodStart: 5, originalPeriodEnd: 6,
    action: 'move', reason: '实验室维护',
    target: { date: '2026-11-12', periodStart: 7, periodEnd: 8, location: '实验楼 B305' },
  }, {
    id: 'sample-math-cancel', courseId: 'sample-discrete-math',
    originalDate: '2026-11-13', originalPeriodStart: 3, originalPeriodEnd: 4,
    action: 'cancel', reason: '教学楼临时维修',
  }],
  notices: [{
    id: 'sample-notice-lab', source: 'chat',
    text: '材料实验报告周五 17:00 前发班级邮箱，请附上实验数据。',
  }, {
    id: 'sample-notice-math', source: 'note',
    text: '周四前整理离散数学第二章的错题，下次讨论用。',
  }],
  homework: [{
    id: 'homework-sample-notice-lab', sourceNoticeId: 'sample-notice-lab', courseId: 'sample-materials-lab',
    title: '整理材料实验报告', dueDate: '2026-11-13', dueTime: '17:00', done: false,
    execution: { date: '2026-11-12', start: '19:00', end: '20:00' },
  }, {
    id: 'homework-sample-notice-math', sourceNoticeId: 'sample-notice-math', courseId: 'sample-discrete-math',
    title: '整理离散数学错题', dueDate: '2026-11-12', done: true,
  }],
  costs: [
    { id: 'sample-print', title: '打印实验报告', date: '2026-11-12', category: '学习', amount: -5.5 },
    { id: 'sample-multimeter', title: '实验耗材', date: '2026-11-12', category: '器材', amount: -42 },
    { id: 'sample-income', title: '助教补贴', date: '2026-11-09', category: '收入', amount: 200 },
  ],
};
