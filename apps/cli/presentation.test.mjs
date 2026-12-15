import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTerminalRenderer } from './presentation.mjs';

const entry = fileURLToPath(new URL('./homework-demo.mjs', import.meta.url));
const paused = /^(focus\.|review\.|exam\.|assistant\.|membership\.|workspace\.)/;

test('CLI 关闭暂停的命令，并查询周览、日览和示例账目', () => {
  const result = spawnSync(process.execPath, [entry], {
    encoding: 'utf8',
    timeout: 5000,
    input: [
      '/base.help',
      '/courses.show --week 10',
      '/courses.show --date 2026-11-10',
      '/inbox.show',
      '/homework.show',
      '/expense.show --period month',
      '/focus.start',
      '/exam.plan --input "{}"',
      '',
    ].join('\n'),
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /命令不可用：focus.start/);
  assert.match(result.stderr, /命令不可用：exam.plan/);
  assert.doesNotMatch(result.stdout, /\x1b/);
  const [help, week, day, inbox, homework, expenses] = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(new Set(help.map(({ id }) => id)).size, help.length);
  assert.ok(help.every(({ id }) => !['inbox.list', 'homework.list', 'courses.on', 'homework.reschedule-from-notice'].includes(id)));
  assert.match(help.find(({ id }) => id === 'homework.reschedule').usage, /--notice/);
  assert.ok(help.every(({ id }) => !paused.test(id)));
  assert.equal(week.view, 'week');
  assert.deepEqual(week.days.map(({ weekday }) => weekday), [1, 2, 3, 4, 5, 6, 7]);
  assert.match(week.days[0].lessons[0].title, /材料力学/);
  assert.deepEqual(day.days, [week.days[1]]);
  assert.equal(inbox[0].id, 'homework-demo-original');
  assert.deepEqual(homework, []);
  assert.equal(expenses.spend, 68);
});

test('显式示例模式预置调停课、作业状态和账目', () => {
  const result = spawnSync(process.execPath, [entry, '--demo'], {
    encoding: 'utf8', timeout: 5000,
    input: [
      '/courses.show --week 10', '/inbox.show', '/homework.show',
      '/expense.show --period month', '/expense.list', '',
    ].join('\n'),
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const [week, inbox, homework, expenses, costs] = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  const lessons = week.days.flatMap(day => day.lessons);
  assert.ok(lessons.some(lesson => lesson.status === 'moved'));
  assert.ok(lessons.some(lesson => lesson.movedIn && lesson.originalDate === '2026-11-11'));
  assert.ok(lessons.some(lesson => lesson.status === 'cancelled'));
  assert.ok(inbox.some(notice => notice.id === 'homework-demo-original'));
  assert.ok(homework.some(row => row.done));
  assert.ok(homework.some(row => !row.done && row.execution && inbox.some(notice => row.sourceNoticeId === notice.id)));
  assert.equal(expenses.spend, 115.5);
  assert.ok(costs.some(row => row.amount > 0));
});

test('失败的课表命令取消旧预算预览，成功的查询保留待确认的操作', () => {
  const result = spawnSync(process.execPath, [entry, '--demo'], {
    encoding: 'utf8', timeout: 5000,
    input: [
      '/expense.budget --amount 120',
      '/courses.edit --id missing --title 新课程',
      '/base.confirm',
      '/expense.show --period month',
      '/expense.add --title 练习本 --amount 4 --category 学习 --remark "实验记录用"',
      '/courses.show --week 10',
      '/base.confirm',
      '/expense.list',
      '',
    ].join('\n'),
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /找不到课程/);
  assert.match(result.stderr, /待确认的预览已取消/);
  assert.match(result.stderr, /没有待确认的操作/);
  const [budgetPreview, oldBudget, expensePreview, , saved, costs] =
    result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.match(budgetPreview.preview, /120/);
  assert.equal(oldBudget.budget, 600);
  assert.match(expensePreview.preview, /实验记录用/);
  assert.equal(saved.remark, '实验记录用');
  assert.equal(costs[0].id, saved.id);
});

test('课表输出用文字和颜色标出正常、调出、调入及停课', () => {
  const lesson = {
    periodStart: 1, periodEnd: 2, title: '材料力学', location: '实验楼',
    time: { start: '08:00', end: '09:35' }, originalDate: '2026-11-09',
  };
  const view = {
    view: 'day', days: [{
      date: '2026-11-09', weekday: 1, lessons: [
        { ...lesson, status: 'normal' },
        { ...lesson, status: 'moved' },
        { ...lesson, status: 'normal', movedIn: true },
        { ...lesson, status: 'cancelled', title: '恶意\x1b[2J' },
      ],
    }],
  };
  const colored = createTerminalRenderer(true)('courses.show', view);
  assert.match(colored, /\x1b\[92m上课/);
  assert.match(colored, /\x1b\[93m调出/);
  assert.match(colored, /\x1b\[96m调入/);
  assert.match(colored, /\x1b\[91m停课/);
  assert.doesNotMatch(colored, /\x1b\[2J/);
  const plain = createTerminalRenderer(false)('courses.show', view);
  assert.doesNotMatch(plain, /\x1b/);
  assert.match(plain, /星期一  2026-11-09[\s\S]*停课/);
});
