const assert = require('node:assert/strict')
const test = require('node:test')
const { parse,format,createHost } = require('../concept/workbench-commands.js')

test('command text preserves quoted text and rejects invalid arguments', () => {
  const args={title:'英语作文「比较 A / B」',due:'2026-11-29',note:'第一行\n"第二行"',method:'线上提交'}
  const parsed=parse(format('create',args))
  assert.equal(parsed.action,'create')
  assert.deepEqual({...parsed.args},args)
  assert.throws(()=>parse('/items create --due 2026-02-30'),/有效/)
  assert.throws(()=>parse('/items create --title A --title B'),/重复/)
  assert.throws(()=>parse('/items update --id first --execute shell'),/选项/)
})

test('confirmation is single-use and becomes invalid when its plugin is stopped or restarted', () => {
  let enabled=true, writes=0
  const host=createHost(()=>enabled)
  host.register('items.update',{owner:'tasks',prepare:args=>({args}),commit:()=>++writes})
  const first=host.prepare('items.update',{}).ticket
  assert.equal(host.confirm(first),1)
  assert.throws(()=>host.confirm(first),/失效/)
  const second=host.prepare('items.update',{}).ticket
  enabled=false
  host.invalidate('tasks')
  enabled=true
  assert.throws(()=>host.confirm(second),/重新预览/)
  enabled=false
  assert.throws(()=>host.prepare('items.update',{}),/停用/)
  assert.equal(writes,1)
})
