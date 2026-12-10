// 备考倒排的离屏交互检查：只在专用临时目录里运行并清理。
if (!process.versions.electron) {
  const fs = require('node:fs'), path = require('node:path'), out = path.resolve(__dirname, '.tmp-exam-plan')
  let status = 1
  try {
    status = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)],
      { stdio: 'inherit', windowsHide: true, timeout: 90000 }).status ?? 1
  } finally {
    if (process.env.EXAM_SHOTS && fs.existsSync(out)) {
      fs.mkdirSync(process.env.EXAM_SHOTS, { recursive: true })
      for (const name of fs.readdirSync(out)) {
        if (name.endsWith('.png')) fs.copyFileSync(path.join(out, name), path.join(process.env.EXAM_SHOTS, name))
      }
    }
    if (out.startsWith(path.resolve(__dirname) + path.sep)) fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(status)
}

const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), path = require('node:path'), http = require('node:http')
const assert = require('node:assert/strict')

const OUT = path.resolve(__dirname, '.tmp-exam-plan')
const ROOT = path.resolve(__dirname, '..')
fs.mkdirSync(OUT, { recursive: true })
app.setPath('userData', path.join(OUT, 'profile'))
app.disableHardwareAcceleration()

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]))
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(data)
  })
})

const timer = setTimeout(() => app.exit(1), 60000)
let win, checks = 0

app.whenReady().then(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  win = new BrowserWindow({
    show: false, width: 1440, height: 900,
    webPreferences: { offscreen: true, backgroundThrottling: false, sandbox: true }
  })
  const errors = []
  win.webContents.on('console-message', e => { if (e.level === 'error') { errors.push(e.message); console.error(e.message) } })

  const run = code => win.webContents.executeJavaScript(code)
  const pause = (ms = 260) => new Promise(r => setTimeout(r, ms))
  const click = async selector => {
    const clicked = await run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true })()`)
    assert.ok(clicked, '找不到可点击元素：' + selector)
    await pause()
  }
  const check = async (code, label) => { assert.ok(await run(code), label); checks++ }
  const toastGone = async () => {
    for (let i = 0; i < 20; i++) {
      if (!(await run(`document.querySelector('.toast').classList.contains('is-on')`))) return
      await pause(200)
    }
  }
  // 截图时收起 9 秒的撤销条，避免遮住页面底部；撤销能力仍由前面的断言覆盖。
  const cleanShots = async () => { await toastGone(); await run(`document.querySelector('#undo-hint').hidden = true`); await pause(300) }
  const go = async view => { await click(`[data-nav="${view}"]`); await pause() }
  const planCount = () => run(`window.jeeWeave.getState().blocks.filter(b => b.planSource === 'exam-plan').length`)

  await win.loadURL(`http://127.0.0.1:${port}/workbench/index.html`)
  await pause(500)
  if (await run(`!document.querySelector('#guide').hidden`)) await click('[data-guide-skip]')

  await go('exam')
  await check(`document.querySelectorAll('#exam-list .exam-row').length === 2`, '备考页列出两场考试')
  await check(`document.querySelector('#exam-detail').textContent.includes('天后考试') && document.querySelector('#exam-detail').textContent.includes('弯曲应力')`, '详情显示倒计时与复习范围')

  await click('[data-exam-plan]')
  await check(`document.querySelector('#exam-detail').textContent.includes('预览：将写入 6 段')`, '生成前先预览，不直接写入')
  await check(`document.querySelectorAll('.exam-planlist .row').length === 6`, '预览列出六段复习')
  assert.equal(await planCount(), 0)

  await click('[data-exam-write]')
  assert.equal(await planCount(), 6)
  await check(`document.querySelector('#exam-detail').textContent.includes('已写入的复习段')`, '写入后显示真实复习段')
  await check(`document.querySelector('.toast').textContent.includes('已写入 6 段复习')`, '写入结果给出条数与分钟数')

  await go('today')
  await check(`!document.querySelector('#exam-banner').hidden && document.querySelector('#exam-banner').textContent.includes('距《材料力学 期末考试》考试')`, '今天页出现考试倒计时横幅')
  await check(`document.querySelector('#exam-banner').textContent.includes('今天') && document.querySelector('#exam-banner').textContent.includes('复习 弯曲应力')`, '横幅指出今天的复习段')
  await check(`document.querySelector('#timeline-body').textContent.includes('复习 · 弯曲应力')`, '复习段进入今天的日程')
  if (process.argv.includes('--capture')) {
    await cleanShots()
    fs.writeFileSync(path.join(OUT, 'today-1440.png'), (await win.webContents.capturePage()).toPNG())
  }

  await go('calendar')
  await check(`document.querySelector('[data-view="calendar"]').textContent.includes('复习')`, '日历读到同一批复习段')

  await go('exam')
  await click('[data-exam-plan]')
  await go('plugins')
  await click('[data-feature-toggle="courses"]')
  await go('exam')
  await check(`!document.querySelector('[data-exam-write]')`, '关闭课表后，先前生成的倒排预览失效')
  assert.equal(await planCount(), 6, '关闭课表保留已写入的复习段')
  await go('plugins')
  await click('[data-feature-toggle="courses"]')
  await go('exam')
  await click('[data-exam-plan]')
  await click('[data-exam-write]')
  assert.equal(await planCount(), 6)
  checks++   // 重排剩余不产生重复复习段

  await click('[data-undo]')
  assert.equal(await planCount(), 6)
  await click('[data-undo]')
  assert.equal(await planCount(), 0)
  await check(`document.querySelector('.toast').textContent.includes('已撤销')`, '撤销回到写入前')

  await win.webContents.reload()
  await pause(600)
  await go('exam')
  assert.equal(await planCount(), 0)
  await check(`document.querySelectorAll('#exam-list .exam-row').length === 2`, '刷新后考试记录仍在，已撤销的复习段不复活')

  await click('[data-exam-edit]')
  await run(`(() => { document.querySelector('#exam-date').value = '2026-11-12'; document.querySelector('#exam-form').requestSubmit(); return true })()`)
  await pause()
  await check(`!document.querySelector('#exam-error').hidden && document.querySelector('#exam-error').textContent.includes('要晚于')`, '考试日期早于今天时给出具体错误')
  await click('[data-close-edit]')

  await run(`(() => { location.hash = 'exam'; return true })()`)
  await pause()
  await click('[data-exam-plan]')
  await click('[data-exam-write]')
  if (process.argv.includes('--capture')) await cleanShots()
  for (const width of [1440, 390]) {
    win.setSize(width, 900)
    await pause(320)
    await check(`document.documentElement.scrollWidth <= innerWidth`, '备考页在 ' + width + ' 宽下不横向溢出')
    if (process.argv.includes('--capture')) {
      fs.writeFileSync(path.join(OUT, 'exam-' + width + '.png'), (await win.webContents.capturePage()).toPNG())
    }
  }

  await click('[data-exam-add-session]')
  await check(`document.querySelector('#edit-kind').disabled && document.querySelector('#edit-kind').value === 'exam'`, 'manual entry fixes the type to review')
  await run(`document.querySelector('#exam-session-title').value = '错题回顾';
    document.querySelector('#edit-date').value = '2026-11-19';
    document.querySelector('#edit-start').value = '07:30';
    document.querySelector('#edit-end').value = '08:00';
    document.querySelector('#exam-session-form').requestSubmit(); true`)
  await check(`!document.querySelector('#exam-session-error').hidden &&
    !window.jeeWeave.getState().blocks.some(b => b.planSource === 'exam-manual')`, 'exam-day manual session is rejected')
  await run(`document.querySelector('#edit-date').value = '2026-11-15';
    document.querySelector('#exam-session-form').requestSubmit(); true`)
  const manualId = await run(`window.jeeWeave.getState().blocks.find(b => b.planSource === 'exam-manual').id`)
  const manualRow = '#exam-detail [data-task-open="' + manualId + '"]'
  await click(manualRow + ' [data-task-toggle]')
  await check(`window.jeeWeave.getState().blocks.find(b => b.id === '${manualId}').done &&
    !document.querySelector('#drawer').classList.contains('is-open')`, 'completion changes the saved record without opening the editor')
  await click('#undo-hint [data-undo]')
  await check(`!window.jeeWeave.getState().blocks.find(b => b.id === '${manualId}').done`, 'completion is undoable')
  await click(manualRow + ' .row-title')
  await check(`document.querySelector('#edit-kind').disabled && document.querySelector('#edit-kind').options.length === 1`, 'linked review type is fixed on edit')
  await click('[data-close-edit]')
  const autoId = await run(`window.jeeWeave.getState().blocks.find(b => b.planSource === 'exam-plan').id`)
  await click('#exam-detail [data-task-toggle="' + autoId + '"]')
  await click('[data-exam-plan]')
  await click('[data-exam-write]')
  await check(`(() => {
    const blocks = window.jeeWeave.getState().blocks;
    return blocks.some(b => b.id === '${manualId}' && b.planSource === 'exam-manual' && !b.done) &&
      blocks.some(b => b.id === '${autoId}' && b.done);
  })()`, 'replanning preserves manual and completed review records')
  await click(manualRow + ' [data-task-toggle]')
  await go('calendar')
  await click('[data-cal-view="month"]')
  await check(`[...document.querySelectorAll('[data-cal-day="2026-11-15"] .cal-ev')].some(e =>
    e.textContent.includes('错题回顾') && e.querySelector('.cal-done'))`, 'completed review has a compact mark in the month grid')
  await click('[data-cal-day="2026-11-15"]')
  await click('[data-cal-details]')
  await check(`document.querySelector('#drawer [data-cal-open="${manualId}"] .cal-done').textContent === '已完成'`, 'date details show completed state')
  await click('[data-close-edit]')
  for (const view of ['week', 'day']) {
    await click('[data-cal-view="' + view + '"]')
    await check(`document.querySelector('#cal-${view}view [data-cal-open="${manualId}"] .cal-done').textContent === '已完成'`, view + ' calendar marks the same completed record')
  }
  if (process.argv.includes('--capture')) {
    fs.writeFileSync(path.join(OUT, 'calendar-completed-390.png'), (await win.webContents.capturePage()).toPNG())
  }

  assert.deepEqual(errors, [])
  
  await run(`(() => {
    localStorage.setItem('jeeweave.concept.workspace.v1', JSON.stringify({
      schema: 2, blocks: [],
      standalone: { tasks: [], members: [], files: [], belongings: [], notes: [], costs: [] },
      inbox: [], courses: []
    }));
    return true
  })()`)
  await win.webContents.reload()
  await pause(600)
  await go('exam')
  await check(`document.querySelectorAll('#exam-list .exam-row').length === 2`, '旧存档没有 exams 字段时补上示例考试')

  await win.loadURL(`http://127.0.0.1:${port}/workbench/index.html#exam`)
  await pause(600)
  if (await run(`!document.querySelector('#guide').hidden`)) await click('[data-guide-skip]')
  await check(`document.querySelector('[data-view="exam"]').hasAttribute('data-active') && !document.querySelector('#exam-list').hidden`, '地址栏 #exam 直达备考页')

  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ checks, errors: errors.length }))
  clearTimeout(timer)
  server.close()
  win.destroy()
  app.quit()
}).catch(error => {
  console.error(error)
  clearTimeout(timer)
  try { server.close() } catch (e) {}
  if (win) win.destroy()
  app.exit(1)
})
