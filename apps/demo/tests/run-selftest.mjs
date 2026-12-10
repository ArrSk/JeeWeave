import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { startPreview, startWorkbench } from '../../server/preview.mjs'

const tests = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const output = await mkdtemp(path.join(tests, '.selftest-'))
let server

// pnpm 会把附加参数原样追加到命令末尾，所以 `pnpm site:test:ui:only A,D`
// 到这里的形态是裸的位置参数 `A,D`，而不是 selftest 认识的 `--only=A,D`。
// 这里就地归一化，避免再多套一层转发脚本。
const SECTIONS = ['A', 'B', 'C', 'D', 'H4', 'E', 'F', 'G', 'H', 'H2', 'H3', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'I']
const passthrough = process.argv.slice(2)
const positional = passthrough.filter((arg) => !arg.startsWith('--'))
const selection = positional
  .flatMap((value) => value.split(/[,，\s]+/))
  .map((name) => name.trim().toUpperCase())
  .filter(Boolean)
const unknown = selection.filter((name) => !SECTIONS.includes(name))
if (unknown.length) {
  console.error(`未知分段：${unknown.join(', ')}`)
  console.error(`可用分段：${SECTIONS.join(', ')}`)
  process.exit(2)
}
const normalized = [
  ...passthrough.filter((arg) => arg.startsWith('--')),
  ...(selection.length ? [`--only=${selection.join(',')}`] : []),
]
if (selection.length) console.log(`只跑：${selection.join(', ')}`)

function commandFixture({ text, commands, last, date, selected, clarification }) {
  const item = (args, target) => ({ command: 'items.new', args, ...(target ? { target } : {}) })
  const plan = (...steps) => ({ kind: 'plan', steps })
  if (text === '回归两项重试') {
    return plan(item({ title: '回归先保存' }), item({ title: '回归后保存' }))
  }
  if (!commands.some(command => command.name === 'notes.update')) throw new Error('缺少随记写入命令')
  if (text.includes('第二条截止改到')) {
    if (last[1]?.title !== '交项目预算表') throw new Error('第二条草稿未传回模型')
    return plan({
      command: last[1].saved ? 'items.update' : 'items.new', target: { row: 2 },
      args: { due: '2026-12-17', appendRemark: '附报价单' },
    })
  }
  if (text.includes('力学实验报告')) return plan(item({
    title: '写力学实验报告', on: '2026-12-08', timeNote: '晚上', due: '2026-12-10', deadlineTime: '17:00',
    remark: '导出 PDF 发到课程群，文件名用学号和姓名，附上原始数据截图。',
  }))
  if (text.includes('把会议纪要发给老师')) {
    const relative = days => {
      const value = new Date(date + 'T00:00:00Z')
      value.setUTCDate(value.getUTCDate() + days)
      return value.toISOString().slice(0, 10)
    }
    return plan(
      item({ title: '开组会', on: relative(1), from: '14:00', place: '图书馆 302', remark: '带实验记录本' }),
      item({ title: '发会议纪要', due: relative(2), deadlineTime: '18:00', remark: '发给老师' }))
  }
  if (text.includes('图书馆302')) return plan(
    item({ title: '开组会', on: '2026-12-09', from: '14:00', until: '15:30', place: '图书馆302', remark: '带实验记录本' }),
    item({ title: '把修改稿发给导师', due: '2026-12-11', deadlineTime: '18:00', remark: '邮件附上对比表' }),
    item({ title: '确认仪器借用流程', remark: '找师兄确认，时间还没定' }))
  if (text.includes('归还三脚架')) return plan(item({
    title: '归还三脚架', on: '2026-12-12', place: '器材室', remark: '等老师回复具体时间，出发前检查快装板和收纳包。',
  }))
  if (text.includes('原定12月9日')) return plan(item({
    title: '参加组会', on: '2026-12-10', from: '19:30', place: '综合楼B204', remark: '带投影转接头',
  }))
  if (text.includes('检查传感器')) return plan(
    item({ title: '检查传感器', on: '2026-12-14', from: '10:00', place: '实验室', remark: '带备用电池' }),
    item({ title: '交项目预算表', due: '2026-12-16', deadlineTime: '16:00', remark: '发票需要单独整理' }))
  if (text.includes('同时改事项和随记')) return plan(
    { command: 'items.update', target: { lookup: 'items.find', args: { title: '项目预算表' } }, args: { due: '2026-12-18' } },
    { command: 'notes.update', target: { lookup: 'notes.find', args: { text: '组会速记' } }, args: { title: '组会纪要' } })
  if (text.includes('模型错误样例')) return plan({ command: 'unknown.write', args: {} })
  if (text.includes('无效钟点样例')) return plan(item({ title: '晚间开会', from: '晚上' }))
  if (text.includes('模糊样例')) return { kind: 'question', message: '请说明要改哪一条随记。' }
  if (text === '把「实验记录」改名为「实验复盘」。') {
    if (selected) return plan({ command: 'notes.update', target: { selected: true }, args: { title: '实验复盘' } })
    return { kind: 'question', message: '要改哪一篇实验记录？' }
  }
  if (text === '力学组那篇') {
    if (!clarification?.request.includes('实验复盘')) throw new Error('澄清请求丢失原话')
    const candidate = clarification.candidates.find(row => row.excerpt === '力学组')
    return plan({ command: 'notes.update', target: { choice: candidate.choice }, args: { title: '实验复盘' } })
  }
  if (text === '记一条今天办的自检事项') {
    if (date === '2026-11-12' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('助手收到示例日期')
    return plan(item({ title: '自检事项', on: date }))
  }
  if (text === '查自检随记') return plan({ command: 'notes.find', args: { text: '自检随记' } })
  if (text === '把查到的第七条改名') {
    if (last[6]?.row !== 7 || !last[6]?.id) throw new Error('第七条缺少记录引用')
    return plan({ command: 'notes.update', target: { row: 7 }, args: { title: '第七条已改名' } })
  }
  throw new Error('未提供该输入的测试回包')
}

try {
  const testEmail = 'internal@example.invalid'
  const testPassword = randomUUID()
  const liveAccount = selection.includes('P')
  const account = { email: testEmail, digest: createHash('sha256').update(testPassword).digest() }
  const accountsDirectory = path.join(output, 'accounts')
  let testQuota = selection.includes('O') ? 20 : 3
  const watchaOptions = {
    key: 'isolated-watcha-key', modelKey: 'isolated-model-key', entitlementId: 'ent_ui_test', directory: path.join(output, 'watcha'),
    plans: { standard: { entitlementId: 'ent_ui_standard' }, enhanced: { entitlementId: 'ent_ui_enhanced' } },
    async request(url, options) {
      if (url.includes('api.deepseek.com')) {
        const { messages } = JSON.parse(options.body)
        const payload = messages[0].content.includes('翻译为命令') ? commandFixture(JSON.parse(messages[1].content)) :
          { lines: ['周五 12:00 前交实验报告', '周六核对组会材料'] }
        return Response.json({ choices: [{ finish_reason: 'stop',
          message: { content: JSON.stringify(payload) } }] })
      }
      if (url.endsWith('/consume')) return Response.json({ consumed: 1, entitlement: { type: 'quota', remaining: --testQuota } })
      const id = JSON.parse(options.body).entitlement_id
      if (id === 'ent_ui_standard' || id === 'ent_ui_enhanced') {
        if (liveAccount && id === 'ent_ui_standard') {
          await new Promise(resolve => setTimeout(resolve, 400))
          const now = Math.floor(Date.now() / 1000)
          return Response.json({ access: 'granted', entitlement: { type: 'duration', starts_at: now - now % 86400, expires_at: now + 86400 } })
        }
        return Response.json({ access: 'purchase_required', entitlement: { type: 'duration' },
          purchase: { url: 'https://pay.watcha.cn/fixture/' + id } })
      }
      return Response.json({ access: 'granted', entitlement: { type: 'quota', remaining: testQuota },
        purchase: { url: 'https://pay.watcha.cn/sandbox-fixture' } })
    },
  }
  server = liveAccount
    ? await startWorkbench({ port: 0, account, accountsDirectory, watchaOptions, accountStateFile: path.join(output, 'account-state.sqlite') })
    : await startPreview(0, account, accountsDirectory, watchaOptions)
  const testOrigin = `http://127.0.0.1:${server.address().port}`
  const wrongLogin = await fetch(testOrigin + '/__jeeweave/accounts/login', {
    method: 'POST', headers: { Origin: testOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: 'wrong-password' }),
  })
  if (wrongLogin.status !== 401) throw new Error('账户登录没有拒绝错误口令')
  const reservedEmail = await fetch(testOrigin + '/__jeeweave/accounts/register', {
    method: 'POST', headers: { Origin: testOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail.toUpperCase(), password: 'wrong-password' }),
  })
  if (reservedEmail.status !== 409) throw new Error('开发者邮箱被重复注册')
  const env = {
    ...process.env,
    JEEWEAVE_SITE_TEST_OUTPUT: output,
    JEEWEAVE_SITE_TEST_URL: `http://127.0.0.1:${server.address().port}/index.html`,
    JEEWEAVE_SITE_TEST_INTERNAL_EMAIL: testEmail,
    JEEWEAVE_SITE_TEST_INTERNAL_PASSWORD: testPassword,
  }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [path.join(tests, 'selftest-workbench.cjs'), ...normalized], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  const [code, signal] = await once(child, 'close')
  const result = await readFile(path.join(output, 'results.txt'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return ''
  })
  const summary = result.match(/^通过 \d+ \/ 失败 \d+ \/ 提示 \d+$/m)?.[0]
  if (code === 0 && summary) {
    console.log(summary)
  } else {
    console.error(result.trim() || 'Electron 未生成完整自测结果。')
    console.error(`Electron 退出状态 ${signal ?? code}`)
    process.exitCode = 1
  }
} finally {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (path.dirname(await realpath(output)) !== tests) {
    throw new Error(`自测输出目录超出测试目录：${output}`)
  }
  await rm(output, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
