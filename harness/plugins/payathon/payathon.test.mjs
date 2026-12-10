import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkbenchBase } from '../../base/src/base.mjs';
import { createPayathonCommands } from './commands.mjs';
import { payathonRules } from './rules.mjs';
import { createTemplateTools } from './templates.mjs';
import focus from '../../../apps/demo/workbench/js/plugins/focus.js';

test('复用完整参赛命令注册表，并隔离界面副作用', () => {
  const commands = createPayathonCommands({});
  assert.deepEqual([...new Set(commands.list().map(row => row.owner))].sort(), [
    'belongings', 'calendar', 'community', 'costs', 'courses', 'exam', 'expense-analysis',
    'files', 'focus', 'inbox', 'members', 'notes', 'objects', 'plugins', 'refman',
    'review', 'settings', 'tasks', 'templates', 'today',
  ]);
  const views = commands.list().filter(row => row.kind === 'view').map(row => row.id);
  assert.deepEqual(views, ['community.apply', 'community.open', 'objects.clear', 'objects.filter']);
  for (const id of views) assert.throws(() => commands.query(id, {}), /query/);
});

test('原命令使用同一校验、预览票据、提交和启停守卫', () => {
  const state = { inbox: [] };
  let enabled = true;
  const commands = createPayathonCommands({
    store: state,
    prepareInbox: ({ text }) => ({ text, source: 'chat' }),
    saveInbox: fields => {
      const row = { ...fields, id: 'notice-1' };
      state.inbox.push(row);
      return row;
    },
    objNameOf: () => '',
    SOURCE_META: { chat: { label: '群聊' } },
    homeworkForNotice: () => null,
  }, owner => owner !== 'inbox' || enabled);

  assert.throws(() => commands.prepare('inbox.create', {}), /text/);
  const args = { text: '请提交写作提纲。' };
  const draft = commands.prepare('inbox.create', args);
  assert.equal(draft.preview['原文'], args.text);
  assert.deepEqual(commands.query('inbox.find', {}), []);
  enabled = false;
  commands.invalidate('inbox');
  assert.throws(() => commands.query('inbox.find', {}), /关闭/);
  enabled = true;
  assert.throws(() => commands.confirm(draft.ticket), /功能状态已改变/);
  const next = commands.prepare('inbox.create', args);
  const saved = commands.confirm(next.ticket);
  assert.equal(commands.query('inbox.find', { text: '提纲' })[0].id, saved.id);
  assert.throws(() => commands.confirm(next.ticket), /失效/);
});

test('复用备考、费用、签到、同步冲突和助手方案规则', t => {
  const base = createWorkbenchBase({
    plugins: [payathonRules],
    storage: {
      load: () => ({ version: 1, enabled: { 'payathon-rules': true }, data: {} }),
      save: () => assert.fail('规则查询不应写入工作区'),
    },
  });
  t.after(() => base.close());
  const call = (id, input) => base.call(id, { input });
  assert.match(call('exam.plan', {}).error, /日期/);
  const expense = call('expense.summary', { period: 'month', today: '2026-12-10', budget: 100,
    costs: [
      { date: '2026-12-08', category: '餐食', amount: -12.5 },
      { date: '2026-11-08', category: '餐食', amount: -9.5 },
      { date: '2026-12-09', category: '收入', amount: 200 },
    ] });
  assert.equal(expense.spend, 12.5);
  assert.equal(expense.prevSpend, 9.5);
  assert.equal(expense.dailyAvg, 1.25);
  assert.deepEqual(expense.categories, [{ name: '餐食', amount: 12.5, percent: 100 }]);
  assert.equal(expense.trend.values[1], 12.5);
  const review = call('review.summary', { today: '2026-12-10', mode: 'week', blocks: [
    { id: 'done', title: '已完成事项', done: true, date: '2026-12-10' },
    { id: 'pending', title: '待跟进事项', date: '2026-12-08' },
    { id: 'later', title: '延后事项', date: '2026-12-09', reviewFollowOn: '2026-12-15' },
  ] });
  assert.equal(review.from, '2026-12-07');
  assert.equal(review.done[0].id, 'done');
  assert.equal(review.pending[0].id, 'pending');
  assert.equal(review.deferred[0].id, 'later');
  assert.match(review.note.body, /待跟进事项/);
  assert.equal(call('membership.check-in-award', { day: '2026-12-10', entries: [] }), 5);
  const prior = { blocks: [{ id: 'a', title: '原始' }], inbox: [], standalone: {} };
  const local = { ...prior, blocks: [{ id: 'a', title: '本机' }] };
  const remote = { ...prior, blocks: [{ id: 'a', title: '云端' }] };
  const merged = call('workspace.merge', { base: prior, local, remote });
  assert.equal(merged.conflicts.length, 1);
  const choices = { [merged.conflicts[0].id]: 'remote' };
  assert.equal(call('workspace.merge', { base: prior, local, remote, choices }).data.blocks[0].title, '云端');
  const plan = { kind: 'question', message: '是哪门课程？' };
  assert.deepEqual(call('assistant.parse-plan', { content: JSON.stringify(plan), catalog: [] }), plan);
});

test('模板服务无界面即可预览、确认写入和识别重复应用', () => {
  const store = { blocks: [], skillApplications: [] };
  const template = { id: 'practice', name: '组会', steps: ['准备提纲'] };
  let writes = 0;
  let enabled = true;
  const tools = createTemplateTools({
    store, DEMO_ISO: '2026-12-10',
    templateRecords: () => [template],
    featureAvailable: () => enabled,
    isValidISODate: value => value === '2026-12-12',
    addDaysISO: (date, offset) => {
      assert.equal(offset, 0);
      return date;
    },
    buildBlock: (fields, id) => ({ ...fields, id }),
    commit(_keys, mutate) {
      writes++;
      mutate();
      return true;
    },
    refresh() {},
  });
  const options = { targets: ['tasks'], date: '2026-12-12', objectId: '' };
  const stale = tools.prepare(template.id, options);
  enabled = false;
  assert.throws(() => tools.confirm(stale.ticket), /已关闭/);
  assert.equal(writes, 0);
  enabled = true;
  const next = tools.prepare(template.id, options);
  next.plan.rows[0].title = '外部改动';
  const result = tools.confirm(next.ticket);
  assert.equal(store.blocks[0].title, template.steps[0]);
  assert.equal(store.blocks[0].skillSource.applicationId, result.id);
  assert.deepEqual(tools.prepare(template.id, options), { existing: result });
  assert.equal(writes, 1);
});

test('专注计时支持开始、暂停、完成和关闭清理', () => {
  let tick;
  let finished = 0;
  const timer = focus.createTimer({
    clock: {
      setInterval(callback) { tick = callback; return 1; },
      clearInterval() { tick = null; },
    },
    onFinish: () => finished++,
  });
  timer.start();
  tick();
  timer.pause();
  assert.deepEqual(timer.status(), { remaining: '24:59', running: false });
  timer.start();
  for (let index = 0; index < 1499; index++) tick();
  assert.equal(finished, 1);
  assert.deepEqual(timer.status(), { remaining: '25:00', running: false });
  timer.start();
  timer.close();
  assert.equal(tick, null);
});
