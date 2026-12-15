import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import forms from '../../../apps/demo/workbench/js/app/forms.js';

test('参赛 CSV 解析保留旧格式，逐行区分可以导入的课程与错误行', () => {
  const { courses, bad } = forms.parseCourseCSV('材料力学,王老师,实验室,1,3,4\n缺节次,老师\n越界,,,7,4,7', 6);
  assert.deepEqual(courses, [{
    name: '材料力学', teacher: '王老师', room: '实验室',
    day: 0, start: 3, end: 4, weekFrom: 1, weekTo: 16, color: 'course',
  }]);
  assert.deepEqual(bad, [2, 3]);
});

test('终端课表预览后才保存，重导去重，单次调课可查询及恢复', () => {
  const csv = JSON.stringify('材料力学,王老师,实验室,1,3,4\n格式错误\n材料力学,王老师,实验室,1,3,4');
  const imported = `/courses.import-csv --csv ${csv}`;
  const run = spawnSync(process.execPath, [
    fileURLToPath(new URL('../../../apps/cli/homework-demo.mjs', import.meta.url)),
  ], {
    encoding: 'utf8', timeout: 5000,
    input: [
      imported, '/courses.list', '/base.confirm', imported, '/base.confirm',
      '/courses.move --id english --original 2026-11-10 --date 2026-11-12 --start 1 --end 2 --room 教二201',
      '/courses.on --date 2026-11-12', '/base.confirm',
      '/courses.on --date 2026-11-10', '/courses.on --date 2026-11-12',
      '/courses.cancel --id english --original 2026-11-10', '/base.confirm',
      '/courses.on --date 2026-11-10',
      '/courses.restore --id english --original 2026-11-10', '/base.confirm',
      '/courses.on --date 2026-11-10', '/courses.list', '',
    ].join('\n'),
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  const [preview, before, first, , duplicate, move, targetBefore, , sourceAfter, targetAfter,
    , , cancelled, , , restored, all] = run.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.match(preview.preview, /非空行 2/);
  assert.deepEqual(before.map(row => row.id), ['english', 'mechanics']);
  assert.equal(first.added[0].title, '材料力学');
  assert.equal(first.skipped, 1);
  assert.deepEqual(duplicate, { added: [], skipped: 2, bad: [2] });
  assert.match(move.preview, /2026-11-10.*2026-11-12/);
  assert.deepEqual(targetBefore, []);
  assert.equal(sourceAfter[0].status, 'moved');
  assert.equal(targetAfter[0].status, 'normal');
  assert.equal(targetAfter[0].movedIn, true);
  assert.equal(targetAfter[0].location, '教二201');
  assert.equal(targetAfter[0].originalDate, '2026-11-10');
  assert.equal(cancelled[0].status, 'cancelled');
  assert.equal(restored[0].status, 'normal');
  assert.equal(restored[0].periodStart, 3);
  assert.equal(all.find(row => row.id === 'english').weekday, 2);
});

test('无原始课次或调入节次越界时拒绝更改', () => {
  const run = spawnSync(process.execPath, [
    fileURLToPath(new URL('../../../apps/cli/homework-demo.mjs', import.meta.url)),
  ], {
    encoding: 'utf8', timeout: 5000,
    input: [
      '/courses.cancel --id english --original 2026-11-12',
      '/courses.move --id english --original 2026-11-10 --date 2026-11-12 --start 1 --end 999',
      '/base.confirm', '/courses.on --date 2026-11-10', '',
    ].join('\n'),
  });
  assert.ifError(run.error);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /没有该课程的原始课次/);
  assert.match(run.stderr, /节次必须在当前作息范围内/);
  assert.match(run.stderr, /没有待确认/);
  assert.equal(JSON.parse(run.stdout)[0].status, 'normal');
});

test('恢复早期终端备份后仍可查询样例课程', () => {
  const old = { version: 1, enabled: { courses: true }, data: {} };
  const run = spawnSync(process.execPath, [
    fileURLToPath(new URL('../../../apps/cli/homework-demo.mjs', import.meta.url)),
  ], {
    encoding: 'utf8', timeout: 5000,
    input: `/base.restore --json ${JSON.stringify(JSON.stringify(old))}\n/base.confirm\n/courses.list\n`,
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  const [, , rows] = run.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(rows[0].id, 'english');
});
