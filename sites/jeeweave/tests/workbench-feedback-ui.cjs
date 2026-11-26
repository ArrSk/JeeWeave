if (!process.versions.electron) {
  const fs = require('node:fs'), path = require('node:path')
  const out = path.resolve(__dirname, '.tmp-workbench-feedback')
  let status = 1
  try {
    status = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
      stdio: 'inherit', windowsHide: true, timeout: 80000
    }).status ?? 1
  } finally {
    if (out.startsWith(path.resolve(__dirname) + path.sep)) fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(status)
}

const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const out = path.resolve(__dirname, '.tmp-workbench-feedback')
fs.mkdirSync(out, { recursive: true })
app.setPath('userData', path.join(out, 'profile'))
app.disableHardwareAcceleration()

let w, n = 0
const timer = setTimeout(() => app.exit(1), 70000)

app.whenReady().then(async () => {
  w = new BrowserWindow({
    show: false, width: 1440, height: 950,
    webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false }
  })
  const errors = []
  w.webContents.on('console-message', e => {
    if (e.level === 'error') { errors.push(e.message); console.error(e.message) }
  })
  await w.loadFile(path.resolve(__dirname, '../workbench/index.html'))
  const run = c => w.webContents.executeJavaScript(c)
  const pause = () => new Promise(r => setTimeout(r, 220))
  const click = async selector => {
    if (process.argv.includes('--capture')) console.log('click', selector)
    await run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw Error('missing ' + ${JSON.stringify(selector)}); el.click(); return true })()`)
    await pause()
  }
  const check = async (c, label) => { assert.ok(await run(c), label); n++ }
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)}).textContent`)
  const shot = async name => {
    if (!process.argv.includes('--capture')) return
    await pause()
    fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG())
  }

  const skipGuide = await run(`new Promise(r => setTimeout(() => r(!!document.querySelector('[data-guide-skip]')), 700))`)
  if (skipGuide) await click('[data-guide-skip]')

  // 活动页：今日待办与详情抽屉来自同一份数据
  await check(`document.querySelectorAll('#today-todos [data-task-open]').length >= 6`, 'today todos rendered from blocks')
  const firstTitle = await run(`document.querySelector('#today-todos .row-title').textContent`)
  await click('#today-todos [data-task-open]')
  await check(`document.querySelector('#drawer').classList.contains('is-open') &&
    document.querySelector('#edit-title').value === ${JSON.stringify(firstTitle)} &&
    !!document.querySelector('#edit-date').value &&
    !!document.querySelector('#edit-kind') &&
    !!document.querySelector('#edit-remind')`, 'task detail opens with date, kind and reminder')
  await click('[data-close-edit]')

  // 今日待办可勾选完成，恢复原状态
  const todoId = await run(`document.querySelector('#today-todos [data-task-open]').dataset.taskOpen`)
  await click(`[data-task-toggle="${todoId}"]`)
  await check(`document.querySelector('[data-task-open="${todoId}"]').classList.contains('is-done')`, 'today todo can be checked')
  await check(`!document.querySelector('#undo-hint').hidden &&
    document.querySelector('#undo-hint b').textContent.startsWith('已完成：') &&
    !document.querySelector('#undo-hint b').textContent.includes('已撤销')`,
    'undo hint names the completed action')
  await click(`[data-task-toggle="${todoId}"]`)
  await check(`!document.querySelector('[data-task-open="${todoId}"]').classList.contains('is-done')`, 'today todo can be unchecked')

  // 截止类事项：只保留截止时间，日期可编辑
  await run(`(() => {
    const row = [...document.querySelectorAll('#today-todos [data-task-open]')].find(r => r.textContent.includes('提交报名表草稿'))
    row.click(); return true
  })()`)
  await pause()
  await check(`document.querySelector('#edit-end-field').style.display === 'none' &&
    document.querySelector('#edit-start-label').textContent === '截止时间' &&
    document.querySelector('#edit-date').value === '2026-11-12' &&
    document.querySelector('#edit-remind').value === '0'`, 'deadline editor hides end time and exposes date')
  await click('[data-close-edit]')

  // 事项页与轻复盘：点开的是对应的那条
  await click('.rail [data-nav="tasks"]')
  const dueTitle = await run(`document.querySelector('#tasks-due-list .row-title').textContent`)
  await click('#tasks-due-list [data-task-open]')
  await check(`document.querySelector('#edit-title').value === ${JSON.stringify(dueTitle)}`, 'upcoming task opens its own record')
  await click('[data-close-edit]')
  await click('.rail [data-nav="review"]')
  const followTitle = await run(`document.querySelector('#review-followup .row-title').textContent`)
  await click('#review-followup [data-task-open]')
  await check(`document.querySelector('#edit-title').value === ${JSON.stringify(followTitle)}`, 'review follow-up opens its own record')
  await click('[data-close-edit]')
  await click('.rail [data-nav="today"]')
  const before = await run(`document.querySelectorAll('#today-todos [data-task-open]').length`)
  await run(`(() => {
    const i = document.querySelector('#capture-input')
    i.value = '回归测试：记一句'
    document.querySelector('#capture-form').dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}))
    return true
  })()`)
  await pause()
  await check(`!document.querySelector('#capture-result').hidden &&
    document.querySelector('#capture-result-text').textContent.includes('已记到 11/12 周四')`,
    'capture shows assigned date and time')
  await shot('today-capture')
  await click('[data-capture-edit]')
  await check(`document.querySelector('#edit-title').value === '回归测试：记一句'`, 'capture result can open editor')
  await click('[data-close-edit]')
  await click('[data-capture-undo]')
  await check(`document.querySelector('#capture-result').hidden &&
    document.querySelectorAll('#today-todos [data-task-open]').length === ${before}`, 'capture undo restores today list')

  // 日历：翻月、点日期、侧栏与当前选中日期一致
  await click('.rail [data-nav="calendar"]')
  const monthBefore = await text('#cal-month')
  await click('[data-view="calendar"] [data-cal-step="1"]')
  await check(`document.querySelector('#cal-month').textContent !== ${JSON.stringify(monthBefore)}`, 'calendar next arrow changes month')
  await click('[data-view="calendar"] [data-cal-step="-1"]')
  await click('#cal-grid [data-cal-day="2026-11-12"]')
  await check(`document.querySelector('#cal-side-title').textContent.includes('11 月 12 日') &&
    document.querySelectorAll('#cal-side-list [data-task-open]').length >= 6`,
    'calendar day click updates side panel')
  await check(`document.querySelector('#cal-grid [data-cal-day="2026-11-12"]').classList.contains('is-selected')`, 'selected calendar day highlighted')
  await check(`(() => {
    const days = [...document.querySelectorAll('#cal-grid .cal-day:not(.out)')]
    const widths = days.slice(0, 7).map(d => d.getBoundingClientRect().width)
    return Math.max(...widths) - Math.min(...widths) < 1 &&
      days.every(d => d.scrollWidth <= d.clientWidth + 1)
  })()`, 'calendar columns align and clips overflow')
  await click('[data-close-edit]')
  await click('[data-view="calendar"] [data-cal-view="week"]')
  await check(`document.querySelector('#cal-aside').hidden &&
    document.querySelector('#cal-layout').classList.contains('is-single') &&
    !document.querySelector('#cal-weekview').hidden`, 'calendar week view drops day side panels')
  await click('[data-view="calendar"] [data-cal-view="day"]')
  await check(`document.querySelector('#cal-aside').hidden &&
    !document.querySelector('#cal-dayview').hidden &&
    document.querySelector('#cal-dayview .cal-dayview-head b').textContent === '当天安排'`,
    'calendar day view drops duplicated side panels and date heading')
  await click('[data-view="calendar"] [data-cal-view="month"]')
  await check(`!document.querySelector('#cal-aside').hidden &&
    !document.querySelector('#cal-layout').classList.contains('is-single') &&
    document.querySelectorAll('#cal-side-list [data-task-open]').length >= 6`,
    'calendar month view keeps day side panel')
  await shot('calendar')

  // 联系人 / 附件：列表和抽屉来自 store
  await click('.rail [data-nav="members"]')
  await check(`document.querySelectorAll('#members-list [data-member-open]').length === 8`, 'members list from store')
  await click('#members-list [data-member-open]')
  await check(`document.querySelector('#drawer').classList.contains('is-open') &&
    document.querySelector('#drawer-body').textContent.includes('联系方式')`, 'member detail opens')
  await click('[data-close-edit]')

  await click('.rail [data-nav="files"]')
  await check(`document.querySelectorAll('#files-list [data-file-open]').length === 5`, 'files list from store')
  await click('[data-file-filter="PDF"]')
  await check(`document.querySelectorAll('#files-list [data-file-open]').length === 2 &&
    document.querySelector('[data-file-filter="PDF"]').getAttribute('aria-selected') === 'true'`, 'file format filter actually filters')
  await click('[data-file-filter="all"]')
  await click('#files-list [data-file-open]')
  await check(`document.querySelector('#drawer-body').textContent.includes('加入时间')`, 'file detail opens')
  await click('[data-close-edit]')

  // 消费分析：周 / 月 / 年切换真正重算
  await click('.rail [data-nav="expense-analysis"]')
  await check(`document.querySelectorAll('#expense-stats .stat').length === 3 &&
    document.querySelector('#expense-bars .bars') && document.querySelectorAll('#expense-bars .bar').length === 5`,
    'expense month view derives from costs')
  await shot('expense-month')
  await click('[data-expense-period="week"]')
  await check(`document.querySelector('[data-expense-period="week"]').getAttribute('aria-selected') === 'true' &&
    document.querySelectorAll('#expense-bars .bar').length === 7 &&
    document.querySelector('#expense-trend-title').textContent === '本周每天的支出'`, 'expense week view')
  await click('[data-expense-period="year"]')
  await check(`document.querySelectorAll('#expense-bars .bar').length === 12 &&
    document.querySelector('#expense-trend-title').textContent === '今年每月支出'`, 'expense year view')
  await shot('expense-year')

  // 费用记录：可改日期和时间
  await click('.rail [data-nav="costs"]')
  await click('[data-view="costs"] [data-cost-open]')
  await check(`!!document.querySelector('#cost-date') && !!document.querySelector('#cost-time') &&
    document.querySelector('#cost-date').value.length === 10`, 'cost editor exposes date and time')
  await click('[data-close-edit]')

  // 课表：日视图在桌面可见；翻周文案与回到本周
  await click('.rail [data-nav="courses"]')
  await click('[data-course-view="day"]')
  await check(`!document.querySelector('#course-day-wrap').hidden &&
    document.querySelector('#tt-daypicker').offsetWidth > 0 &&
    document.querySelector('#tt-single').offsetWidth > 0`, 'course day view visible on desktop')
  await shot('course-day')
  await click('[data-week-next]')
  await check(`document.querySelector('#course-week').textContent === '第 12 周' &&
    document.querySelector('#course-week-note').textContent === '回到本周'`, 'course header reflects other week')
  await check(`document.querySelector('#tt-daypicker button span').textContent === '16'`, 'course day picker dates follow week')
  await click('#course-week-note')
  await check(`document.querySelector('#course-week').textContent === '第 11 周' &&
    document.querySelector('#course-week-note').textContent === '正在查看本周'`, 'return to current week')
  await click('[data-course-view="overview"]')
  await check(`!document.querySelector('#course-unplaced').hidden &&
    document.querySelectorAll('#unplaced-list .row').length === 3 &&
    ![...document.querySelectorAll('#course-overview h3')].some(h => h.textContent.includes('待安排课程'))`,
    'unplaced courses listed once under overview')
  await shot('course-overview')
  await click('[data-course-view="week"]')

  // 对象卡片：同一行首张不再被上下间距顶下去
  await click('.rail [data-nav="objects"]')
  await click('[data-object-open="mechanics"]')
  await check(`document.querySelector('#drawer-body').textContent.includes('11/9 周一') &&
    document.querySelector('#drawer-body').textContent.includes('11/12 周四')`, 'object detail shows dates and weekdays')
  await click('[data-close-edit]')
  await check(`(() => {
    const cards = [...document.querySelectorAll('.grid-cards .panel')].filter(c => c.offsetParent)
    if (cards.length < 2) return false
    return Math.abs(cards[0].getBoundingClientRect().top - cards[1].getBoundingClientRect().top) < 1
  })()`, 'object cards share one row height')
  await shot('objects')

  // 功能管理：卡片操作在描述上方，下载在插件市场，删除后可撤销
  await click('.rail [data-nav="plugins"]')
  await check(`document.querySelector('#market-count').textContent === '1 项' &&
    !!document.querySelector('#market-list [data-feature-download="focus"]') &&
    !document.querySelector('#market-list [data-feature-download="refman"]') &&
    document.querySelector('#feat-focus').hidden &&
    !document.querySelector('#feat-refman').hidden &&
    document.querySelector('[data-feature-open="refman"]').textContent === '打开'`,
    'plugin market lists only features that are not downloaded')
  await check(`(() => {
    const card = document.querySelector('#feat-refman')
    const actions = card.querySelector('.feat-actions')
    const desc = card.querySelector('.feat-desc')
    return !!actions && !!(actions.compareDocumentPosition(desc) & Node.DOCUMENT_POSITION_FOLLOWING)
  })()`, 'feature action buttons sit above the description')
  await shot('plugins-initial')

  await click('[data-feature-download="focus"]')
  await check(`document.querySelector('[data-feature-download="focus"]').disabled`, 'download shows pending state')
  await new Promise(r => setTimeout(r, 760))
  await check(`!document.querySelector('#feat-focus').hidden &&
    !document.querySelector('#market-list [data-feature-download="focus"]') &&
    document.querySelector('[data-feature-open="focus"]').textContent === '打开'`,
    'downloaded feature leaves the market and offers open')

  await click('[data-feature-open="focus"]')
  await check(`document.querySelector('[data-view="focus"]').hasAttribute('data-active') &&
    !document.querySelector('#live-focus').hidden &&
    document.querySelector('#gate-focus').hidden &&
    !document.querySelector('.rail [data-nav="focus"]').hidden`,
    'feature open shows live view and restores its entry')

  await click('.rail [data-nav="plugins"]')
  await check(`document.querySelector('[data-feature-open="focus"]').textContent === '关闭'`,
    'installed and open feature offers close')
  await click('[data-feature-open="focus"]')
  await check(`document.querySelector('.rail [data-nav="focus"]').hidden &&
    document.querySelector('[data-view="focus"]').hidden &&
    !document.querySelector('#feat-focus').hidden &&
    document.querySelector('[data-feature-open="focus"]').textContent === '打开'`,
    'closing a feature hides its entry but keeps it installed')
  await click('[data-feature-open="focus"]')
  await check(`document.querySelector('[data-view="focus"]').hasAttribute('data-active') &&
    !document.querySelector('.rail [data-nav="focus"]').hidden`,
    'closed feature can be reopened')
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-delete="focus"]')
  await check(`document.querySelector('#feat-focus').hidden &&
    !!document.querySelector('#market-list [data-feature-download="focus"]') &&
    document.querySelector('.rail [data-nav="focus"]').hidden &&
    document.querySelector('[data-view="focus"]').hidden`,
    'deleting a feature returns it to the market and hides its entry')
  await click('.rail [data-nav="map"]')
  await click('[data-view="map"] [data-nav="focus"]')
  await check(`document.querySelector('[data-view="plugins"]').hasAttribute('data-active')`,
    'deleted feature entry routes back to management')
  await click('#undo-hint [data-undo]')
  await check(`!document.querySelector('#feat-focus').hidden &&
    !document.querySelector('#market-list [data-feature-download="focus"]') &&
    !document.querySelector('.rail [data-nav="focus"]').hidden`,
    'feature deletion can be undone')
  await shot('plugins')

  // 账号并入设置，切换方式并入功能全貌
  await check(`!document.querySelector('.rail [data-nav="account"]') &&
    !document.querySelector('.rail [data-nav="flows"]') &&
    !document.querySelector('[data-view="account"]') &&
    !document.querySelector('[data-view="flows"]')`,
    'account and flows entries are merged away')
  await click('.rail [data-nav="map"]')
  await check(`!!document.querySelector('[data-view="map"] #flow-open-palette') &&
    !!document.querySelector('[data-view="map"] .merge-note') &&
    document.querySelectorAll('[data-view="map"] .flow-card').length === 6`,
    'map hosts switching mechanisms with a merge note')
  await run(`(() => {
    const note = document.querySelector('[data-view="map"] .merge-note')
    if (note) note.scrollIntoView({ block: 'center' })
    return true
  })()`)
  await pause()
  await shot('map-flows')
  await click('.rail [data-nav="settings"]')
  await check(`document.querySelector('[data-view="settings"]').textContent.includes('账号与设备') &&
    !!document.querySelector('[data-view="settings"] [data-account-logout]')`,
    'settings keeps the merged account section')

  // 浮层互斥：电脑上搜索与右侧面板只留一个
  await click('#open-palette')
  await click('#btn-assistant')
  await check(`!document.querySelector('#palette').classList.contains('is-open') &&
    document.querySelector('#dock').classList.contains('is-open')`,
    'opening assistant closes search panel')
  await click('.rail [data-nav="map"]')
  await click('[data-view="map"] [data-open-drawer="task"]')
  await check(`document.querySelector('#drawer').classList.contains('is-open') &&
    !document.querySelector('#dock').classList.contains('is-open')`,
    'opening detail closes assistant dock')
  await click('#flow-open-palette')
  await check(`document.querySelector('#palette').classList.contains('is-open') &&
    !document.querySelector('#drawer').classList.contains('is-open')`,
    'opening search closes the detail drawer')
  await click('#scrim')

  // 浮层互斥：手机上上框、左栏、右栏只留一个
  w.setContentSize(390, 844)
  await pause()
  await click('#rail-toggle')
  await check(`document.querySelector('#rail').classList.contains('is-open')`, 'narrow rail opens')
  await click('#open-palette')
  await check(`!document.querySelector('#rail').classList.contains('is-open') &&
    document.querySelector('#palette').classList.contains('is-open')`,
    'narrow search closes the rail')
  await click('#scrim')
  await click('#rail-toggle')
  await click('#nav-assistant')
  await check(`!document.querySelector('#rail').classList.contains('is-open') &&
    document.querySelector('#dock').classList.contains('is-open')`,
    'narrow assistant closes the rail')
  await click('#dock-close')
  w.setContentSize(1440, 950)
  await pause()

  assert.deepEqual(errors, [])
  n++
  console.log(JSON.stringify({ checks: n, errors: errors.length }))
  clearTimeout(timer)
  w.destroy()
  app.quit()
}).catch(e => {
  console.error(e)
  clearTimeout(timer)
  if (w) w.destroy()
  app.exit(1)
})