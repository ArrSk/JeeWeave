'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../workbench/js/workspace-sync.js');

const item = (id, title) => ({ id, title });
const workspace = blocks => ({ blocks, standalone: {}, inbox: [] });

test('工作区合并保留不同设备的新记录并传播删除', () => {
  const old = item('old', '旧事项');
  const local = item('local', '电脑新增');
  const remote = item('remote', '手机新增');
  const merged = sync.merge(workspace([old]), workspace([local]), workspace([old, remote]));
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(merged.data.blocks, [local, remote]);
});

test('同一记录编辑或删除冲突，明确选择后仅应用所选版本', () => {
  const base = workspace([item('x', '原标题')]);
  const local = workspace([]);
  const remote = workspace([item('x', '更新标题')]);
  const first = sync.merge(base, local, remote);
  assert.equal(first.conflicts.length, 1);
  const id = first.conflicts[0].id;
  assert.deepEqual(sync.merge(base, local, remote, { [id]: 'remote' }).data, remote);
  assert.deepEqual(sync.merge(base, local, remote, { [id]: 'local' }).data, local);
});

test('上传范围不包含浏览器钱包、会话或模型配置', () => {
  const raw = { ...workspace([]), demoMembership: {}, serviceConfig: {}, localProfile: {}, session: 'fixture' };
  assert.deepEqual(sync.project(raw), workspace([]));
  assert.equal(sync.valid(raw), false);
});

test('拒绝备份和同步数据中的原型属性及异常嵌套', () => {
  const invalid = { ...workspace([]), standalone: JSON.parse('{"__proto__":{}}') };
  assert.equal(sync.valid(invalid), false);
  let deeplyNested = {};
  for (let depth = 0; depth < 55; depth++) deeplyNested = { child: deeplyNested };
  assert.equal(sync.safe(deeplyNested), false);
});
