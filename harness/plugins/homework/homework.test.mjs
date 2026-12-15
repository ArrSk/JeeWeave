import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWorkbenchBase } from '../../base/src/base.mjs';
import { homework } from './homework.mjs';

const args = { notice: 'n1', course: 'c1', title: '写作提纲', due: '2026-11-13' };

test('收录校验输入和依赖，提交失败后可重新预览', t => {
  const source = (id, record) => ({
    id, version: '1.0.0', hostApiVersion: 1,
    activate(api) {
      api.provide(id, { get: key => key === record.id ? record : null }, 1);
    },
  });
  let fail = false;
  const base = createWorkbenchBase({
    plugins: [
      source('inbox', { id: 'n1', text: '请交提纲。' }),
      source('courses', { id: 'c1', title: '大学英语' }),
      homework,
    ],
    storage: {
      load: () => ({ version: 1, enabled: { inbox: true, courses: true, homework: true }, data: {} }),
      save() { if (fail) throw Error('保存失败'); },
    },
  });
  t.after(() => base.close());
  const prepare = changes => base.call('homework.from-notice', { ...args, ...changes });
  assert.throws(() => prepare({ due: '2026-02-30' }), /有效的日期/);
  assert.throws(() => prepare({ notice: 'missing' }), /找不到原通知/);
  assert.throws(() => prepare({ course: 'missing' }), /找不到所属课程/);
  assert.match(prepare().preview, /请交提纲/);
  base.execute('/base.disable --id inbox');
  base.execute('/base.enable --id inbox');
  assert.throws(() => base.execute('/base.confirm'));
  assert.deepEqual(base.execute('/homework.list'), []);
  prepare();
  fail = true;
  assert.throws(() => base.execute('/base.confirm'), /保存失败/);
  assert.deepEqual(base.execute('/homework.list'), []);
  fail = false;
  prepare();
  assert.deepEqual(base.execute('/base.confirm'), {
    id: 'homework-n1', sourceNoticeId: 'n1', courseId: 'c1',
    title: '写作提纲', dueDate: '2026-11-13', done: false,
  });
  assert.throws(() => prepare(), /已关联作业/);
  base.execute('/base.undo');
  assert.deepEqual(base.execute('/homework.list'), []);
  prepare();
  base.execute('/base.confirm');
  const id = 'homework-n1';
  assert.throws(() => base.call('homework.schedule', { id, date: args.due, start: '20:00', end: '19:00' }), /晚于/);
  base.call('homework.schedule', { id, date: args.due, start: '19:00', end: '20:00' });
  base.execute('/base.confirm');
  assert.deepEqual(base.call('homework.calendar', { date: args.due }).map(row => row.type), ['deadline', 'execution']);
  base.call('homework.reschedule', { id, due: '2026-11-15', time: '18:00' });
  base.execute('/base.confirm');
  assert.deepEqual(base.call('homework.calendar', { date: args.due }).map(row => row.type), ['execution']);
  assert.equal(base.call('homework.calendar', { date: '2026-11-15' })[0].time, '18:00');
  base.execute('/base.undo');
  assert.deepEqual(base.call('homework.calendar', { date: args.due }).map(row => row.type), ['deadline', 'execution']);
});

test('终端入口可核对原文、预览、确认和查回', () => {
  const cli = fileURLToPath(new URL('../../../apps/cli/homework-demo.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [cli], {
    encoding: 'utf8',
    timeout: 5000,
    input: [
      '/inbox.list',
      '/homework.from-notice --notice homework-demo-original --course english --title "大学英语写作提纲" --due 2026-11-13',
      '/homework.list',
      '/base.confirm',
      '/homework.list',
      '/homework.reschedule --id homework-homework-demo-original --notice homework-demo-reschedule --due 2026-11-15',
      '/base.confirm',
      '/base.undo',
      '/homework.reschedule-from-notice --id homework-homework-demo-original --notice homework-demo-reschedule --due 2026-11-15',
      '/base.confirm',
      '',
    ].join('\n'),
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  const [notices, draft, before, result, after, reschedule, updated, , oldPreview, oldResult] =
    run.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.ok(draft.preview.includes(notices[0].text));
  assert.deepEqual(before, []);
  assert.equal(result.sourceNoticeId, notices[0].id);
  assert.deepEqual(after, [result]);
  assert.ok(reschedule.preview.includes(notices[1].text));
  assert.deepEqual(updated.rescheduleNoticeIds, [notices[1].id]);
  assert.equal(updated.dueDate, '2026-11-15');
  assert.equal(oldPreview.preview, reschedule.preview);
  assert.deepEqual(oldResult, updated);
});
