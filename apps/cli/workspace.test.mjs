import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createWorkspaceStorage } from './workspace-storage.mjs';

const entry = fileURLToPath(new URL('./homework-demo.mjs', import.meta.url));

function isolatedWorkspace(t) {
  const base = resolve(tmpdir());
  const folder = mkdtempSync(join(base, 'jeeweave-cli-test-'));
  assert.equal(dirname(folder), base);
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return join(folder, 'workspace.json');
}

function run(file, ...commands) {
  const result = spawnSync(process.execPath, [entry, '--workspace', file], {
    encoding: 'utf8', timeout: 5000, input: commands.join('\n') + '\n',
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
}

test('持久工作区从空白开始，保存课程、通知、完成状态和账目后可以重开', t => {
  const file = isolatedWorkspace(t);
  assert.deepEqual(run(file, '/courses.list', '/inbox.list', '/expense.list'), [[], [], []]);
  assert.equal(existsSync(file), false);
  run(file, '/inbox.add --text "放弃的通知"', '/base.cancel');
  assert.equal(existsSync(file), false);
  const [, , , imported, , notice, , added] = run(file,
    '/courses.term --start 2026-11-09 --weeks 16', '/base.confirm',
    '/courses.import-csv --csv "图论,李老师,教一201,2,3,4"', '/base.confirm',
    '/inbox.add --source chat --text "周五交习题"', '/base.confirm',
    '/expense.add --title 公交 --amount 2.50 --category 交通 --date 2026-11-10', '/base.confirm',
  );
  const course = imported.added[0].id;
  const [, edited, , homework, , completed, , cost, , budget] = run(file,
    `/courses.edit --id ${course} --title 离散数学 --weeks 1-8`, '/base.confirm',
    `/homework.from-notice --notice ${notice.id} --course ${course} --title 第一章习题 --due 2026-11-13`, '/base.confirm',
    `/homework.complete --id homework-${notice.id}`, '/base.confirm',
    `/expense.update --id ${added.id} --amount 3`, '/base.confirm',
    '/expense.budget --amount 500', '/base.confirm',
  );
  assert.equal(edited.id, course);
  assert.equal(edited.weeks.length, 8);
  assert.equal(homework.courseId, course);
  assert.equal(completed.done, true);
  assert.equal(cost.amount, -3);
  assert.equal(budget.budget, 500);

  const [courses, inbox, assignments, costs, summary] = run(file,
    '/courses.list', '/inbox.show', '/homework.show', '/expense.list', '/expense.show --period month --date 2026-11-10',
  );
  assert.equal(courses[0].title, '离散数学');
  assert.equal(inbox[0].text, '周五交习题');
  assert.equal(assignments[0].sourceNoticeId, notice.id);
  assert.equal(assignments[0].done, true);
  assert.equal(costs[0].id, added.id);
  assert.equal(summary.spend, 3);
  assert.equal(summary.budget, 500);
  const [, reopened, , removed, empty] = run(file,
    `/homework.reopen --id ${homework.id}`, '/base.confirm',
    `/expense.remove --id ${added.id}`, '/base.confirm', '/expense.list',
  );
  assert.equal(reopened.done, false);
  assert.equal(removed.id, added.id);
  assert.deepEqual(empty, []);
});

test('两个终端打开同一工作区时，旧会话拒绝覆盖新保存', t => {
  const file = isolatedWorkspace(t);
  const first = createWorkspaceStorage(file, { revision: 0 });
  const second = createWorkspaceStorage(file, { revision: 0 });
  assert.equal(first.load().revision, 0);
  assert.equal(second.load().revision, 0);
  first.save({ revision: 1 });
  assert.throws(() => second.save({ revision: 2 }), /已在其他终端更新/);
  assert.equal(createWorkspaceStorage(file).load().revision, 1);
  assert.equal(existsSync(file + '.lock'), false);
});
