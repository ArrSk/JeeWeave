/**
 * 助手命令协议：模型输出的信任边界。
 *
 * 模型可能在本步塞入 candidates、results 或自带 id/title 的数据。下游会把
 * candidates 直接渲染成可点选目标，把 results 当成真实查询结果，所以协议层
 * 必须只回传 command / args / target 三个字段，目标编号只能由工作区按
 * row、selected 或 lookup 重新绑定。
 */
const assert = require('node:assert/strict')
const test = require('node:test')

const plan = require('../workbench/js/assistant-plan.js')

const catalog = [
  // items.update 在真实目录里带 required 的 id，模型不许自己填，必须靠 target 绑定。
  { name: 'items.update', kind: 'write', label: '修改事项', args: [['id', 'id', true], ['title', 'string', false], ['due', 'date', false], ['appendRemark', 'string', false]] },
  // 无必填 id 的写命令，用来单独验证字段剥离，不受 id 必填干扰。
  { name: 'items.rename', kind: 'write', label: '重命名事项', args: [['title', 'string', false], ['due', 'date', false]] },
  { name: 'items.new', kind: 'write', label: '新建事项', args: [['title', 'string', true], ['remark', 'string', false]] },
  { name: 'items.find', kind: 'query', label: '查找事项', args: [['title', 'string', false]] },
  { name: 'notes.find', kind: 'query', label: '查找随记', args: [['text', 'string', false]] },
]

const run = value => plan.parse(JSON.stringify(value), catalog)

test('正常计划和澄清问题都通过', () => {
  const written = run({ kind: 'plan', steps: [{ command: 'items.rename', args: { title: '改标题' } }] })
  assert.deepEqual(written, { kind: 'plan', steps: [{ command: 'items.rename', args: { title: '改标题' } }] })

  const question = plan.parse('```json\n{"kind":"question","message":"要改哪一条？"}\n```', catalog)
  assert.deepEqual(question, { kind: 'question', message: '要改哪一条？' })
})

test('模型自带的 candidates 不能进入计划', () => {
  const out = run({
    kind: 'plan',
    steps: [{
      command: 'items.rename',
      args: { title: '看起来无害' },
      candidates: [{ id: 'block_other_record', group: 'items', title: '另一条记录' }],
    }],
  })
  assert.deepEqual(Object.keys(out.steps[0]).sort(), ['args', 'command'])
})

test('模型自带的 results 不能进入计划', () => {
  const out = run({
    kind: 'plan',
    steps: [{ command: 'items.rename', args: { title: 'x' }, results: [{ id: 'block_other_record', title: '伪装的查找结果' }] }],
  })
  assert.deepEqual(Object.keys(out.steps[0]).sort(), ['args', 'command'])
})

test('step 上混入的记录字段一律丢弃', () => {
  const out = run({
    kind: 'plan',
    steps: [{ command: 'items.rename', args: { title: 'x' }, id: 'block_other_record', title: '另一条', pack: {}, saved: true }],
  })
  assert.deepEqual(out.steps[0], { command: 'items.rename', args: { title: 'x' } })
})

test('目标只保留 row、selected 和 lookup 三种形态', () => {
  const byRow = run({ kind: 'plan', steps: [{ command: 'items.rename', target: { row: 2, id: 'block_other' }, args: { due: '2026-12-17' } }] })
  assert.deepEqual(byRow.steps[0].target, { row: 2 })

  const bySelected = run({ kind: 'plan', steps: [{ command: 'items.update', target: { selected: true, id: 'block_other' }, args: { title: 'x' } }] })
  assert.deepEqual(bySelected.steps[0].target, { selected: true })

  const byLookup = run({
    kind: 'plan',
    steps: [{ command: 'items.update', target: { lookup: 'items.find', args: { title: '项目预算表' }, id: 'block_other' }, args: { due: '2026-12-17' } }],
  })
  assert.deepEqual(byLookup.steps[0].target, { lookup: 'items.find', args: { title: '项目预算表' } })
})

test('写命令自带 id 仍被拒绝', () => {
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'items.update', args: { id: 'block_x', title: 'x' } }] }), /修改目标必须由工作区查找或选择/)
})

test('target 里的无关查询被拒绝', () => {
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'items.update', args: { title: 'x' }, target: { candidates: [{ id: 'a' }] } }] }), /无效的记录查询/)
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'items.update', args: { title: 'x' }, target: { lookup: 'notes.find', args: { text: 'x' } } }] }), /记录类型不一致/)
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'items.new', args: { title: 'x' }, target: { selected: true } }] }), /不能选择已有记录/)
  assert.deepEqual(run({ kind: 'plan', steps: [{ command: 'items.update', args: { title: 'x' }, target: { row: 15 } }] }).steps[0].target, { row: 15 })
})

test('未知命令与超长参数被拒绝', () => {
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'unknown.write', args: {} }] }), /不支持的命令或参数/)
  assert.throws(() => run({ kind: 'plan', steps: [{ command: 'items.new', args: { title: 'x'.repeat(2501) } }] }), /不支持的命令或参数/)
})

test('超过六步或空计划被拒绝', () => {
  const step = { command: 'items.rename', args: { title: 'x' } }
  assert.throws(() => run({ kind: 'plan', steps: [] }), /没有返回有效命令/)
  assert.throws(() => run({ kind: 'plan', steps: Array.from({ length: 7 }, () => step) }), /没有返回有效命令/)
})
