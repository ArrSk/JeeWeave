import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestExecutionTime, completionDatesOnDate, buildItem, typeOf, planTypes, normalizeItem, validateItem, isOnDate, isOverdue, isComplete, toggleItem, describeItem, sortItems } from '../../src/features/tasks/planning.mjs';
const day = '2026-10-19';
test('旧待办和计划保持 ID、完成状态与来源；无日期不伪造截止日期', () => {
  const item = normalizeItem({ id: 'old', title: '旧待办', date: day, done: true, sourceUrl: 'https://example.com' });
  const next = buildItem({ title: '修改', date: '' }, item);
  assert.equal(next.id, 'old'); assert.equal(next.done, true); assert.equal(next.sourceUrl, item.sourceUrl);
  assert.deepEqual(next.anchor, { type: 'floating' }); assert.equal(isOnDate(next, day), false);
  assert.deepEqual(normalizeItem({ id: 'old-plan', title: '旧计划日期', date: day }, 'plan').anchor, { type: 'allDay', date: day });
  assert.throws(() => normalizeItem({ ...item, schemaVersion: 2 }), /版本/);
});
test('当天全天截止到 23:59；安排区间与最后完成期限分别保留', () => {
  const task = buildItem({ title: '提交', date: day });
  assert.equal(isOverdue(task, day, '12:00'), false); assert.equal(isOverdue(task, '2026-10-20'), true);
  const plan = buildItem({ type: 'range', title: '项目', date: day, endDate: '2026-10-25', deadlineDate: '2026-10-24' }, null, 'plan');
  assert.equal(isOnDate(plan, day), true); assert.equal(isOnDate(plan, '2026-10-26'), false);
  assert.equal(isOverdue(plan, '2026-10-25'), true); assert.match(describeItem(plan), /截止 2026-10-24/);
  assert.throws(() => buildItem({ type: 'range', title: '错序', date: day, endDate: '2026-10-18' }, null, 'plan'), /早于/);
});
test('区间阶段只能位于父区间，编辑保留阶段完成与编号；不默改为其他类型', () => {
  const fields = { type: 'range', title: '分阶段项目', date: day, endDate: '2026-10-25', phases: [{ id: 'phase-1', title: '准备', startDate: day, endDate: '2026-10-20', done: true }] };
  const plan = buildItem(fields, null, 'plan'); const edited = buildItem({ ...fields, title: '编辑后' }, plan, 'plan');
  assert.equal(edited.id, plan.id); assert.equal(edited.createdAt, plan.createdAt); assert.equal(edited.phases[0].done, true); assert.equal(edited.phases[0].id, 'phase-1');
  assert.throws(() => buildItem({ ...fields, endDate: day }, plan, 'plan'), /阶段日期/);
  assert.throws(() => validateItem({ ...plan, anchor: { type: 'floating' } }), /阶段任务/);
});
test('每周重复按星期和有效区间出现，只完成本次，不结束后续重复', () => {
  const plan = buildItem({ type: 'weekly', title: '阅读', date: day, until: '2026-10-30', weekdays: [1, 3], timed: false }, null, 'plan');
  assert.equal(isOnDate(plan, day), true); assert.equal(isOnDate(plan, '2026-10-20'), false);
  const done = toggleItem(plan, day); assert.equal(isComplete(done, day), true); assert.equal(isOnDate(done, '2026-10-21'), true);
  assert.equal(isOnDate(done, '2026-11-02'), false); assert.equal(isComplete(toggleItem(done, day), day), false);
  assert.throws(() => buildItem({ type: 'weekly', title: '缺星期', date: day, weekdays: [] }, null, 'plan'), /星期/);
});
test('固定时段与全天分别保存，拒绝半个时段和非法日期；排序不丢掉无期限项', () => {
  const event = buildItem({ type: 'event', title: '讨论', date: day, timed: true, startTime: '14:00', endTime: '15:00' }, null, 'plan');
  assert.equal(event.anchor.type, 'absolute'); assert.match(describeItem(event), /14:00–15:00/);
  assert.equal(buildItem({ type: 'event', title: '全天', date: day, timed: false }, null, 'plan').anchor.type, 'allDay');
  assert.throws(() => buildItem({ type: 'weekly', title: '半时段', date: day, weekdays: [1], timed: true, startTime: '14:00', endTime: '' }, null, 'plan'), /完整/);
  assert.throws(() => buildItem({ title: '坏日期', date: '2026-02-30' }), /有效日期/);
  const loose = buildItem({ title: '无期限', date: '' }), due = buildItem({ title: '有期限', date: day });
  assert.deepEqual(sortItems([loose, due], day).map(i => i.title), ['有期限', '无期限']);
});

test('同一个旧待办可以改为当天考试或阶段计划，保留编号、来源和创建时间', () => {
  const old = normalizeItem({ id: 'same-id', title: '考试准备', date: day, sourceUrl: 'https://example.com/notice', createdAt: '2026-10-01T00:00:00Z', done: true }, 'task');
  const exam = buildItem({ type: 'exam', title: old.title, date: day, startTime: '09:00', endTime: '11:00' }, old, 'task');
  assert.equal(exam.kind, 'task'); assert.equal(exam.id, old.id); assert.equal(exam.createdAt, old.createdAt); assert.equal(exam.sourceUrl, old.sourceUrl); assert.equal(exam.done, true);
  assert.equal(typeOf(exam), 'event'); assert.match(describeItem(exam), /09:00–11:00.*考试/);
  const range = buildItem({ type: 'range', title: '完成实验报告', date: day, endDate: '2026-10-23', phases: [{ title: '整理结果' }] }, { ...exam, done: false }, 'task');
  assert.equal(range.id, old.id); assert.equal(range.phases.length, 1); assert.equal(range.eventType, undefined);
  assert.equal(buildItem({ type: 'allDay', title: '学院活动', date: day }, old, 'task').anchor.type, 'allDay');
  assert.throws(() => buildItem({ type: 'exam', title: '坏时间', date: day, startTime: '11:00', endTime: '09:00' }, old, 'task'), /晚于/);
  assert.equal(old.anchor.type, 'deadline');
});

test('跨午夜活动的结束点不算第二天的安排，UTC 导入按北京时间呈现', () => {
  const item = normalizeItem({ id: 'night', title: '夜间讨论', anchor: { type: 'absolute', start: '2026-10-18T15:00:00Z', end: '2026-10-18T16:00:00Z' } }, 'plan');
  assert.equal(isOnDate(item, '2026-10-18'), true); assert.equal(isOnDate(item, '2026-10-19'), false);
  assert.match(describeItem(item), /2026-10-18.*23:00–2026-10-19 00:00/);
});

test('同日时段和截止按具体时刻排序，缺省截止按日末而不是零点处理', () => {
  const due = buildItem({ type: 'deadline', title: '下午提交', date: day, startTime: '18:30' });
  const late = buildItem({ type: 'deadline', title: '当天提交', date: day });
  const exam = buildItem({ type: 'exam', title: '上午考试', date: day, startTime: '09:00', endTime: '11:00' }, null, 'plan');
  assert.deepEqual(sortItems([late, due, exam], day).map(item => item.title), ['上午考试', '下午提交', '当天提交']);
});

test('事件和考试共享一个选项，旧考试编辑保留原标记、时间及身份', () => {
  assert.equal(planTypes.exam, undefined); assert.match(planTypes.event, /事件.*考试/);
  const old = buildItem({ type: 'exam', title: '旧考试', date: day, startTime: '09:00', endTime: '11:00' }, null, 'plan');
  assert.equal(typeOf(old), 'event');
  const updated = buildItem({ type: 'event', timed: true, title: '旧考试已编辑', date: day, startTime: '09:30', endTime: '11:00' }, old, 'plan');
  assert.equal(updated.eventType, 'exam'); assert.equal(updated.id, old.id); assert.equal(updated.createdAt, old.createdAt);
  const ordinary = buildItem({ type: 'event', timed: true, title: '小组讨论', date: day, startTime: '14:00', endTime: '15:00' }, null, 'plan');
  assert.equal(ordinary.eventType, undefined); assert.equal(typeOf(ordinary), typeOf(updated));
});


test('今天完成只针对当天实际代表的原定日期，重复改期与多次安排分别完成', () => {
 const item = buildItem({type: 'weekly', title: '每周训练', date: '2026-10-19', weekdays: [1], until: '2026-11-30', timed: false});
 item.executionSlots = [
  { id: 'moved', occurrenceDate: '2026-10-19', start: '2026-10-23T18:00:00+08:00', end: '2026-10-23T19:00:00+08:00' },
  { id: 'another', occurrenceDate: '2026-10-26', start: '2026-10-23T20:00:00+08:00', end: '2026-10-23T21:00:00+08:00' }
 ];
 assert.deepEqual(completionDatesOnDate(item, '2026-10-23'), ['2026-10-19','2026-10-26']);
 const done = toggleItem(item, '2026-10-19');
 assert.deepEqual(completionDatesOnDate(done, '2026-10-23'), ['2026-10-26']);
 assert.equal(isComplete(done, '2026-10-23'), false); assert.equal(isComplete(done, '2026-10-19'), true);
 assert.deepEqual(completionDatesOnDate(item, '2026-10-22'), []);
 assert.deepEqual(completionDatesOnDate(item, '2026-11-02'), ['2026-11-02']);
 const regular = buildItem({ type: 'longterm', title: '整理锻炼经验' });
 assert.deepEqual(completionDatesOnDate(regular, '2026-10-23'), ['2026-10-23']);
 assert.deepEqual(completionDatesOnDate(toggleItem(regular, '2026-10-23'), '2026-10-23'), []);
});


test('快速安排默认取下个整刻和一小时，跨午夜明确显示次日，其他日期默认上午', () => {
 assert.deepEqual(suggestExecutionTime('2026-10-30',Date.parse('2026-10-30T12:13:00+08:00')),{start:'2026-10-30T12:15',end:'2026-10-30T13:15'});
 assert.deepEqual(suggestExecutionTime('2026-10-30',Date.parse('2026-10-30T23:50:00+08:00')),{start:'2026-10-31T00:00',end:'2026-10-31T01:00'});
 assert.deepEqual(suggestExecutionTime('2026-11-02',Date.parse('2026-10-30T12:13:00+08:00')),{start:'2026-11-02T09:00',end:'2026-11-02T10:00'});
 assert.throws(()=>suggestExecutionTime('2026-02-30'));
});
