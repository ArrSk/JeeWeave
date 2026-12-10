const assert = require('node:assert/strict')
const test = require('node:test')
const { createHost, parse, format } = require('../workbench/js/command-core.js')

test('parse keeps quoted text and rejects bad options', () => {
  const parsed = parse('/items.create --title "英语作文「比较 A / B」" --due 2026-11-29')
  assert.equal(parsed.id, 'items.create')
  assert.deepEqual({ ...parsed.args }, { title: '英语作文「比较 A / B」', due: '2026-11-29' })
  assert.throws(() => parse('/items.create --title A --title B'), /重复/)
  assert.throws(() => parse('items create'), /字母开头/)
  assert.throws(() => parse('/items.create title'), /选项写法/)
})

test('format round-trips through parse', () => {
  const args = { title: '英语作文', due: '2026-11-29', note: '第一行\n第二行' }
  const round = parse(format('items.create', args))
  assert.equal(round.id, 'items.create')
  assert.deepEqual({ ...round.args }, args)
})

test('a write ticket works once and dies with its owner generation', () => {
  let enabled = true
  let writes = 0
  const host = createHost(() => enabled)
  host.register('items.update', {
    owner: 'tasks',
    params: [{ name: 'id', type: 'id', required: true }, { name: 'due', type: 'date', required: true }],
    prepare: args => ({ args, summary: '改截止' }),
    commit: () => ++writes
  })
  const first = host.prepare('items.update', { id: 'a', due: '2026-11-29' })
  assert.equal(host.confirm(first.ticket), 1)
  assert.throws(() => host.confirm(first.ticket), /失效/)

  const second = host.prepare('items.update', { id: 'a', due: '2026-11-30' })
  host.invalidate('tasks')
  assert.throws(() => host.confirm(second.ticket), /重新预览/)
  assert.equal(writes, 1)
})

test('disabled owners cannot prepare, query or confirm', () => {
  let enabled = true
  const host = createHost(() => enabled)
  host.register('items.find', { owner: 'tasks', query: () => [] })
  host.register('items.save', { owner: 'tasks', params: [], prepare: () => ({}), commit: () => 1 })
  const ticket = host.prepare('items.save', {}).ticket
  enabled = false
  assert.throws(() => host.prepare('items.save', {}), /已关闭/)
  assert.throws(() => host.query('items.find', {}), /已关闭/)
  assert.throws(() => host.confirm(ticket), /已关闭/)
})

test('parameter validation names the offending option', () => {
  const host = createHost(() => true)
  host.register('items.create', {
    owner: 'tasks',
    params: [
      { name: 'title', required: true, label: '名称' },
      { name: 'due', type: 'date' },
      { name: 'kind', type: 'enum', values: ['homework', 'schedule'] }
    ],
    prepare: args => ({ args }),
    commit: () => 1
  })
  assert.throws(() => host.prepare('items.create', {}), /缺少 --title/)
  assert.throws(() => host.prepare('items.create', { title: 'x', due: '2026-02-30' }), /不是有效日期/)
  assert.throws(() => host.prepare('items.create', { title: 'x', kind: 'meeting' }), /只能是/)
  assert.throws(() => host.prepare('items.create', { title: 'x', extra: '1' }), /未知选项/)
  assert.doesNotThrow(() => host.prepare('items.create', { title: 'x', due: '2026-11-29' }))
})

test('describe reports availability and parameters for the palette', () => {
  const host = createHost(owner => owner !== 'notes')
  host.register('notes.new', { owner: 'notes', label: '新建笔记', query: () => 1 })
  host.register('items.find', { owner: 'tasks', label: '查找事项', params: [{ name: 'title', required: true }], query: () => [] })
  const list = host.list()
  assert.deepEqual(list.map(entry => entry.id), ['items.find', 'notes.new'])
  const notes = list.find(entry => entry.id === 'notes.new')
  assert.equal(notes.available, false)
  assert.equal(notes.kind, 'query')
  const find = list.find(entry => entry.id === 'items.find')
  assert.equal(find.available, true)
  assert.deepEqual(find.params, [{ name: 'title', short: 't', type: 'string', required: true, label: '', values: null }])
})

test('short and long switches share validation, including duplicate detection and empty text', () => {
  const host = createHost()
  host.register('notes.update', { owner: 'notes', params: [{ name: 'id', required: true }, { name: 'body' }], query: args => ({ ...args }) })
  const run = text => { const parsed = parse(text); return host.query(parsed.id, parsed.args) }
  assert.deepEqual(run('/notes.update -i n1 --body ""'), { id: 'n1', body: '' })
  assert.deepEqual(run(format('notes.update', { id: 'n1', body: '' })), { id: 'n1', body: '' })
  assert.throws(() => run('/notes.update -i n1 --id n2'), /重复/)
  assert.throws(() => run('/notes.update -i -b text'), /写法/)
  assert.throws(() => run('/notes.update -z n1'), /未知选项 -z/)
})

test('a query command refuses a write ticket and vice versa', () => {
  const host = createHost(() => true)
  host.register('items.find', { owner: 'tasks', query: () => [] })
  host.register('items.save', { owner: 'tasks', prepare: () => ({}), commit: () => 1 })
  assert.throws(() => host.prepare('items.find', {}), /不需要确认/)
  assert.throws(() => host.query('items.save', {}), /需要预览和确认/)
})

test('boolean flags are value-free and cannot stand in for text or numbers', () => {
  const host = createHost()
  host.register('notes.new', { owner: 'notes', params: [
    { name: 'direct', short: 'd', type: 'boolean' }, { name: 'title' }, { name: 'amount', type: 'number' }
  ], query: args => ({ ...args }) })
  const run = text => { const parsed = parse(text); return host.query(parsed.id, parsed.args) }
  assert.deepEqual(run('/notes.new -d -t 标题'), { direct: true, title: '标题' })
  assert.deepEqual(run('/notes.new -t 标题 --direct'), { direct: true, title: '标题' })
  assert.deepEqual(run('/notes.new -t 标题'), { title: '标题' })
  assert.equal(format('notes.new', { direct: true }), '/notes.new --direct')
  assert.throws(() => run('/notes.new -d --direct'), /重复/)
  assert.throws(() => run('/notes.new -d direct'), /true 或 false/)
  assert.throws(() => run('/notes.new -a'), /需要一个值/)
})
