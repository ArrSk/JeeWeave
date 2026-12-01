// 端到端协议验证：复刻 app.js 里写入命令的 prepare/commit 形状，
// 确认「预览不写 / 确认才写 / 票据一次性 / 失败回滚 / 冲突拒绝撤销」在协议层真的成立。
// 这里刻意复刻而不是 import app.js：app.js 是依赖完整 DOM 的 IIFE，无法在 Node 里加载。
// 真实浏览器路径由 command-host-ui.cjs 覆盖（需要能启动 Electron 的环境）。
const { createHost } = require('../workbench/js/command-core.js')

let failures = 0
const check = (label, ok) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + label)
  if (!ok) failures++
}

function makeEnv() {
  const state = {
    blocks: [{ id: 'thu-english', title: '大学英语', date: '2026-11-13', day: 4, place: '文科楼 B201', done: false }],
    failNext: false,
    undos: []
  }
  const clone = value => JSON.parse(JSON.stringify(value))
  // 与 app.js 的 commit() 语义一致：失败时恢复内存。
  const commit = (keys, mutate) => {
    const list = [].concat(keys)
    const before = {}
    list.forEach(key => { before[key] = clone(state[key]) })
    mutate()
    if (state.failNext) {
      state.failNext = false
      list.forEach(key => { state[key] = before[key] })
      return false
    }
    return true
  }
  return { state, commit, clone }
}

const { state, commit, clone } = makeEnv()
const host = createHost(() => true)

host.register('items.reschedule', {
  owner: 'tasks',
  params: [{ name: 'id', type: 'id', required: true }, { name: 'due', type: 'date', required: true }],
  prepare(args) {
    const block = state.blocks.find(b => b.id === args.id)
    if (!block) throw Error('找不到这条事项')
    if (block.date === args.due) throw Error('新截止与原截止相同')
    return { args, before: block.date, after: args.due, summary: '改截止', preview: { before: block.date, after: args.due } }
  },
  commit(draft) {
    const block = state.blocks.find(b => b.id === draft.args.id)
    const next = clone(block)
    next.date = draft.args.due
    const snapshot = clone(block)
    const writtenDate = next.date
    if (!commit('blocks', () => { state.blocks = state.blocks.map(b => (b.id === next.id ? next : b)) })) {
      throw Error('保存失败，本次未写入')
    }
    state.undos.push(() => {
      const latest = state.blocks.find(b => b.id === next.id)
      if (!latest || latest.date !== writtenDate) throw Error('本次操作涉及的字段已有变化')
      commit('blocks', () => {
        state.blocks = state.blocks.map(b => (b.id === next.id ? { ...latest, date: snapshot.date } : b))
      })
    })
    return next.date
  }
})

// 1. 预览不写
const preview = host.prepare('items.reschedule', { id: 'thu-english', due: '2026-12-01' })
check('预览不写数据', state.blocks[0].date === '2026-11-13')

// 2. 确认才写，且只改本次字段
check('确认写入新截止', host.confirm(preview.ticket) === '2026-12-01')
check('确认只改截止', state.blocks[0].place === '文科楼 B201' && state.blocks[0].title === '大学英语')

// 3. 票据一次性
let reused = null
try { host.confirm(preview.ticket) } catch (error) { reused = error.message }
check('票据只能用一次', /失效/.test(String(reused)))

// 4. 撤销回到原值
state.undos.pop()()
check('撤销恢复原截止', state.blocks[0].date === '2026-11-13')

// 5. 写失败回滚
state.failNext = true
const failing = host.prepare('items.reschedule', { id: 'thu-english', due: '2026-12-05' })
let failed = null
try { host.confirm(failing.ticket) } catch (error) { failed = error.message }
check('写失败抛出原因', /保存失败/.test(String(failed)))
check('写失败回滚内存', state.blocks[0].date === '2026-11-13')

// 6. 同一字段变化后撤销被拒绝
const stale = host.prepare('items.reschedule', { id: 'thu-english', due: '2026-12-06' })
host.confirm(stale.ticket)
state.blocks[0].date = '2026-12-07'
let refused = null
try { state.undos.pop()() } catch (error) { refused = error.message }
check('同一字段被改后拒绝撤销', /已有变化/.test(String(refused)))

// 7. 功能关闭后不能预览
let disabled = null
const host2 = createHost(owner => owner !== 'tasks')
host2.register('items.reschedule', { owner: 'tasks', params: [], prepare: () => ({}), commit: () => 1 })
try { host2.prepare('items.reschedule', {}) } catch (error) { disabled = error.message }
check('功能关闭时拒绝预览', /已关闭/.test(String(disabled)))

console.log(failures ? '\n' + failures + ' 项失败' : '\n全部通过')
process.exitCode = failures ? 1 : 0
