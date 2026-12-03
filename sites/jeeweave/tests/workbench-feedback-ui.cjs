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

  await check(`document.querySelector('#registration').matches(':modal')`, 'first visit requires registration')
  await run(`document.querySelector('#registration-name').value = '本机测试';
    document.querySelector('#registration-form').requestSubmit()`)
  const skipGuide = await run(`new Promise(r => setTimeout(() => r(!!document.querySelector('[data-guide-skip]')), 700))`)
  if (skipGuide) await click('[data-guide-skip]')

  w.setContentSize(320, 844)
  await click('#open-palette')
  const storeBeforeHelp = await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`)
  const enterPalette = value => run(`(() => {
    const input = document.querySelector('#palette-input')
    input.value = ${JSON.stringify(value)}
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })()`)
  await enterPalette('/help')
  await check(`(() => {
    const list = document.querySelector('#palette-list')
    const ids = [...list.querySelectorAll('.cmd-id')].map(item => item.textContent)
    const foot = document.querySelector('.palette-foot')
    return document.querySelector('#palette').dataset.mode === 'help' &&
      list.querySelector('[role="status"]').textContent.includes('命令帮助') &&
      ids.includes('/view.today') && ids.includes('/theme.toggle') &&
      !ids.includes('/items.clearDone') && !list.querySelector('[data-group="记录"]') &&
      foot.scrollWidth <= foot.clientWidth
  })()`, 'help lists runnable commands and fits the narrow panel')
  assert.equal(await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`), storeBeforeHelp)
  n++
  await enterPalette('help')
  await check(`document.querySelector('#palette').dataset.mode === 'help'`, 'help also opens from plain search')
  await enterPalette('/view.today')
  await check(`!document.querySelector('#palette').classList.contains('is-open') &&
    document.querySelector('[data-view="today"]').hasAttribute('data-active')`, 'a command from help can still be executed')
  w.setContentSize(1440, 950)
  await pause()

  // 活动页：今日待办与详情抽屉来自同一份数据
  await check(`(() => {
    const schedule = [...document.querySelectorAll('#timeline-body [data-block]')].map(row => row.dataset.block)
    const todos = [...document.querySelectorAll('#today-todos [data-task-open]')].map(row => row.dataset.taskOpen)
    return schedule.includes('thu-english') && todos.length === 4 &&
      ['thu-todo-tripod', 'thu-todo-writing', 'thu-draft', 'thu-todo-lab'].every(id => todos.includes(id)) &&
      todos.every(id => !schedule.includes(id))
  })()`, 'scheduled blocks and due-today examples appear once in separate sections')
  await check(`(() => {
    const colors = ['tripod', 'writing', 'lab'].map(id => {
      const tag = document.querySelector('[data-task-open="thu-todo-' + id + '"] .tag.colored')
      return getComputedStyle(tag).backgroundColor
    })
    return new Set(colors).size === 3
  })()`, 'each example uses its linked object color')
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
  await check(`(() => {
    const button = document.querySelector('#today-todos [data-task-toggle]')
    button.focus()
    return button.tagName === 'BUTTON' && document.activeElement === button &&
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })()`, 'global search does not intercept Enter on the focused todo button')
  await click(`#today-todos [data-task-toggle="${todoId}"]`)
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
  await check(`document.querySelector('#edit-end-field').hidden &&
    document.querySelector('#edit-start-label').textContent === '截止时间（选填）' &&
    !document.querySelector('#edit-start').required &&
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
    document.querySelector('#capture-result-text').textContent.includes('已记到 11/12 周四') &&
    !document.querySelector('#today-todos').textContent.includes('回归测试：记一句') &&
    document.querySelector('#timeline-body').textContent.includes('回归测试：记一句')`,
    'capturing a timed block updates the schedule only')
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
  await check("!document.querySelector('#drawer').classList.contains('is-open')", 'date selection keeps the drawer closed')
  await click('[data-cal-details]')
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

  // 功能管理：操作与名称同行，下载在插件市场，删除后可撤销
  await click('.rail [data-nav="plugins"]')
  await check(`document.querySelector('#market-count').textContent === '1 项' &&
    !!document.querySelector('#market-list [data-feature-download="focus"]') &&
    !document.querySelector('#market-list [data-feature-download="refman"]') &&
    document.querySelector('#feat-focus').hidden &&
    !document.querySelector('#feat-refman').hidden &&
    document.querySelector('[data-feature-toggle="refman"]').getAttribute('aria-checked') === 'false'`,
    'plugin market lists only features that are not downloaded')
  for (const width of [1440, 390, 320]) {
    w.setContentSize(width, 950)
    await pause()
    await check(`(() => {
      const cards = [...document.querySelectorAll('#feature-groups .feat-card:not([hidden])')]
      return cards.length === 20 && cards.every(card => {
        const name = card.querySelector('.feat-name').getBoundingClientRect()
        const trash = card.querySelector('[data-feature-delete]')
        const icon = trash.querySelector('svg').getBoundingClientRect()
        const toggle = card.querySelector('[role="switch"]')
        const rect = toggle.getBoundingClientRect()
        const track = getComputedStyle(toggle, '::before')
        return card.querySelectorAll('[role="switch"]').length === 1 &&
          trash.parentElement.parentElement.matches('.feat-head') &&
          icon.width === 13 && icon.height === 13 &&
          rect.width === 30 && rect.height === 28 && track.height === '17px' &&
          name.right < icon.left && icon.right < rect.left &&
          Math.abs((name.top + name.bottom) - (rect.top + rect.bottom)) < 2 &&
          rect.right <= card.getBoundingClientRect().right
      })
    })()`, 'every feature has compact inline buttons at ' + width)
    if (width === 390) {
      await run(`document.querySelector('[data-feature-toggle="map"]').scrollIntoView({ block: 'center' })`)
      await shot('plugins-compact-mobile')
    }
  }
  w.setContentSize(1440, 950)
  await pause()
  await check(`document.querySelector('[data-feature-toggle="plugins"]').disabled &&
    document.querySelector('[data-feature-delete="plugins"]').disabled`,
    'management itself cannot be disabled or removed')
  await shot('plugins-initial')

  for (const [id, entry] of [['search', '#open-palette'], ['assistant', '#btn-assistant'], ['map', '.rail [data-nav="map"]']]) {
    await click('[data-feature-toggle="' + id + '"]')
    await check(`document.querySelector('${entry}').hidden`, id + ' can be turned off')
    await click('[data-feature-toggle="' + id + '"]')
    await check(`!document.querySelector('${entry}').hidden &&
      document.querySelector('[data-view="plugins"]').hasAttribute('data-active')`, id + ' can be enabled in place')
  }

  await click('[data-feature-download="focus"]')
  await check(`document.querySelector('[data-feature-download="focus"]').disabled`, 'download shows pending state')
  await new Promise(r => setTimeout(r, 760))
  await check(`!document.querySelector('#feat-focus').hidden &&
    !document.querySelector('#market-list [data-feature-download="focus"]') &&
    document.querySelector('[data-feature-toggle="focus"]').getAttribute('aria-checked') === 'false'`,
    'downloaded feature leaves the market and offers open')

  await click('[data-feature-toggle="focus"]')
  await check(`document.querySelector('[data-view="plugins"]').hasAttribute('data-active') &&
    !document.querySelector('#live-focus').hidden &&
    document.querySelector('#gate-focus').hidden &&
    !document.querySelector('.rail [data-nav="focus"]').hidden`,
    'the switch enables the feature without leaving management')

  await click('.rail [data-nav="plugins"]')
  await check(`document.querySelector('[data-feature-toggle="focus"]').getAttribute('aria-checked') === 'true'`,
    'installed and open feature offers close')
  await click('[data-feature-toggle="focus"]')
  await check(`document.querySelector('.rail [data-nav="focus"]').hidden &&
    document.querySelector('[data-view="focus"]').hidden &&
    !document.querySelector('#feat-focus').hidden &&
    document.querySelector('[data-feature-toggle="focus"]').getAttribute('aria-checked') === 'false'`,
    'closing a feature hides its entry but keeps it installed')
  await click('[data-feature-toggle="focus"]')
  await check(`document.querySelector('[data-view="plugins"]').hasAttribute('data-active') &&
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
  for (const width of [1440, 390]) {
    w.setContentSize(width, 844)
    await click('.rail [data-nav="map"]')
    await check(`(() => {
      const button = document.querySelector('#map-help-button')
      const title = document.querySelector('.map-pagehead h1')
      const box = button.getBoundingClientRect()
      return button.textContent.trim() === '说明' && box.left > title.getBoundingClientRect().left &&
        box.top < title.getBoundingClientRect().bottom && box.right <= innerWidth
    })()`, 'help stays to the right of the map title at ' + width)
    await click('#map-help-button')
    await check(`document.activeElement.id === 'map-help-title' &&
      document.querySelector('#map-help-title').getBoundingClientRect().top < innerHeight &&
      document.querySelector('[data-view="map"]').hasAttribute('data-active')`, 'map help scrolls and moves focus')
  }
  w.setContentSize(1440, 950)
  await pause()
  await click('.rail [data-nav="settings"]')
  await check(`!document.querySelector('[data-settings-page="home"]').hidden &&
    document.querySelector('[data-settings-page="account"]').hidden`, 'settings opens its category list')
  await click('[data-nav="settings-account"]')
  await check(`!document.querySelector('[data-settings-page="account"]').hidden &&
    !!document.querySelector('[data-settings-page="account"] [data-open-account]')`, 'account details open on demand')

  // 浮层互斥：电脑上搜索与右侧面板只留一个
  await click('#open-palette')
  await click('#btn-assistant')
  await check(`!document.querySelector('#palette').classList.contains('is-open') &&
    document.querySelector('#dock').classList.contains('is-open')`,
    'opening assistant closes search panel')
  await click('.rail [data-nav="map"]')
  await click('[data-view="map"] [data-open-drawer="task"]')
  await check(`document.querySelector('#drawer').classList.contains('is-open') &&
    !document.querySelector('#dock').classList.contains('is-open') &&
    document.querySelector('#drawer .drawer-foot button').textContent === '关闭' &&
    document.querySelectorAll('#drawer .drawer-foot button').length === 1`,
    'read-only example drawer has only a working close action')
  await click('#drawer [data-close-edit]')
  await check(`!document.querySelector('#drawer').classList.contains('is-open')`, 'example drawer closes from its footer')
  await click('[data-view="map"] [data-open-drawer="task"]')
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

  await click('.rail [data-nav="today"]')
  await click('#timeline-body .tl-item .tl-title')
  await run(`(() => {
    const badge = document.createElement('div')
    badge.setAttribute('data-qoder-watermark', '')
    badge.style.cssText = 'position:fixed;z-index:2147483647;right:10px;bottom:24px;width:146px;height:40px;background:white'
    document.body.append(badge)
  })()`)
  for (const width of [320, 390, 1440]) {
    w.setContentSize(width, 844)
    await pause()
    await check(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect()
      const date = box('#edit-date'), kind = box('#edit-kind')
      const start = box('#edit-start'), end = box('#edit-end')
      const body = document.querySelector('#drawer-body')
      return body.scrollWidth <= body.clientWidth &&
        start.right < end.left && end.right <= body.getBoundingClientRect().right &&
        Math.abs(date.top - kind.top) < 2 && date.right < kind.left
    })()`, 'date and time inputs fit without overlap at ' + width)
    if (width <= 480) {
      await check(`document.querySelector('[data-save-block]').getBoundingClientRect().bottom <
        document.querySelector('[data-qoder-watermark]').getBoundingClientRect().top`,
      'save sits above the watermark at ' + width)
    }
  }
  w.setContentSize(390, 844)
  await pause()
  const savePoint = await run(`(() => {
    document.querySelector('#edit-title').value = '窄屏保存测试'
    const button = document.querySelector('[data-save-block]')
    const box = button.getBoundingClientRect()
    const x = Math.round(box.left + box.width / 2), y = Math.round(box.top + box.height / 2)
    if (document.elementFromPoint(x, y) !== button) throw Error('Save button is covered')
    return { x, y }
  })()`)
  w.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...savePoint })
  w.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...savePoint })
  await pause()
  await check(`!document.querySelector('#drawer').classList.contains('is-open') &&
    JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.some(b => b.title === '窄屏保存测试')`,
  'clicking the unobstructed save button persists the item')
  await run(`document.querySelector('[data-qoder-watermark]').remove()`)

  await click('.rail [data-nav="files"]')
  const fileId = await run(`document.querySelector('#files-list [data-file-open]').dataset.fileOpen`)
  const fileRow = '#files-list [data-file-open="' + fileId + '"]'
  const readFile = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.files
    .find(item => item.id === ${JSON.stringify(fileId)})`)
  const originalFile = await readFile()
  await click(fileRow)
  await check(`document.querySelector('[data-file-save-objects]') &&
    document.querySelector('#edit-objects [data-obj-chip]').tagName === 'BUTTON'`, 'attachment opens with editable links')
  await run(`document.querySelectorAll('#edit-objects [aria-pressed="true"]').forEach(chip => chip.click())`)
  await click('#edit-objects [data-obj-chip="mechanics"]')
  await click('#edit-objects [data-obj-chip="english"]')
  await click('#edit-objects [data-obj-chip="club"]')
  await check(`document.querySelector('#edit-objects [data-obj-chip="club"]').getAttribute('aria-pressed') === 'false'`,
    'attachment rejects a third link')
  await click('[data-file-save-objects]')
  const { objectId, objectIds, ...originalMetadata } = originalFile
  const updatedFile = await readFile()
  assert.deepEqual(updatedFile, { ...originalMetadata, objectId: 'mechanics', objectIds: ['mechanics', 'english'] })
  n++
  await check(`document.querySelector(${JSON.stringify(fileRow)}).dataset.belong === 'mechanics english'`,
    'updated attachment links are reflected in object filtering')
  await w.webContents.reload()
  await pause()
  await click('.rail [data-nav="files"]')
  await click(fileRow)
  await check(`document.querySelectorAll('#edit-objects [aria-pressed="true"]').length === 2`,
    'both links are restored after reload')
  await run(`document.querySelectorAll('#edit-objects [aria-pressed="true"]').forEach(chip => chip.click())`)
  await click('[data-close-edit]')
  assert.deepEqual(await readFile(), updatedFile)
  n++
  await click(fileRow)
  await run(`document.querySelectorAll('#edit-objects [aria-pressed="true"]').forEach(chip => chip.click())`)
  await click('[data-file-save-objects]')
  assert.deepEqual(await readFile(), originalMetadata)
  n++
  w.setContentSize(1440, 950)
  await pause()

  // 手机宽度下，用原通知记作业，再用第二条通知改截止。
  w.setContentSize(390, 844)
  await pause()
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-toggle="assistant"]')
  await check(`document.querySelector('#btn-assistant').hidden`, 'manual homework flow starts with the assistant disabled')
  await click('.rail [data-nav="inbox"]')
  await run(`(() => {
    const data = jeeWeave.getState()
    data.inbox.unshift(...JWSeed.emptyState(true).inbox.filter(item => item.id.startsWith('homework-demo-')))
    return jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data })).ok
  })()`)
  const originalNotice = '[data-inbox-item="homework-demo-original"]'
  const laterNotice = '[data-inbox-item="homework-demo-reschedule"]'
  const homeworkId = 'homework-homework-demo-original'
  const readHomework = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks
    .find(item => item.id === '${homeworkId}') || null`)
  const submitHomework = async () => {
    await run(`document.querySelector('#homework-form').requestSubmit()`)
    await pause()
  }
  await click(originalNotice)
  await click('[data-to-item="homework-demo-original"]')
  await check(`document.querySelector('#homework-course').value === 'english' &&
    document.querySelector('#homework-date').value === '2026-11-13' &&
    document.querySelector('#drawer-body').scrollWidth <= document.querySelector('#drawer-body').clientWidth`,
    'the course and original deadline fit the mobile draft')
  assert.equal(await readHomework(), null)
  n++
  await submitHomework()
  const firstHomework = await readHomework()
  assert.equal(firstHomework.date, '2026-11-13')
  assert.equal(firstHomework.sourceNoticeId, 'homework-demo-original')
  assert.equal(firstHomework.execution, undefined)
  n++
  await check(`document.querySelector('#drawer-body').textContent.includes('周五') &&
    document.querySelector('${originalNotice}').textContent.includes('已关联作业') &&
    !document.querySelector('#timeline-body [data-block="${homeworkId}"]')`, 'original notice is retained and a cutoff alone does not book time')
  await click('[data-homework-schedule]')
  await run(`document.querySelector('#homework-start').value = '18:00';
    document.querySelector('#homework-end').value = '18:30'`)
  await submitHomework()
  const scheduled = await readHomework()
  assert.deepEqual(scheduled.execution, { date: '2026-11-12', start: 1080, end: 1110 })
  n++
  await click('[data-close-edit]')
  await click(laterNotice)
  await click('[data-homework-reschedule="homework-demo-reschedule"]')
  await run(`document.querySelector('#homework-target').value = '${homeworkId}'`)
  await submitHomework()
  await check(`document.querySelector('#drawer-body').textContent.includes('2026-11-13 → 2026-11-15')`, 'review shows the old and new cutoff')
  assert.deepEqual(await readHomework(), scheduled)
  n++
  await click('[data-homework-confirm]')
  assert.deepEqual(await readHomework(), {
    ...scheduled, date: '2026-11-15', day: 6, rescheduleNoticeIds: ['homework-demo-reschedule']
  })
  n++
  await check(`document.querySelector('#drawer-body').textContent.includes('周五') &&
    document.querySelector('#drawer-body').textContent.includes('周日') &&
    document.querySelector('${laterNotice}').textContent.includes('已关联作业')`, 'both notices stay available from the same homework')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readHomework(), scheduled)
  n++
  await click('.rail [data-nav="today"]')
  await click('#timeline-body [data-block="' + homeworkId + '"] .tl-title')
  await check(`document.querySelector('#drawer-body').textContent.includes('18:00–18:30') &&
    document.querySelector('#drawer-body').textContent.includes('2026-11-13')`, 'today opens the same homework after undo')
  await click('[data-close-edit]')
  await click('.rail [data-nav="calendar"]')
  await click('#cal-grid [data-cal-day="2026-11-13"]')
  await click('#cal-side-list [data-task-open="' + homeworkId + '"]')
  await check(`document.querySelector('#drawer-title').textContent === '大学英语写作提纲'`, 'the deadline in the calendar opens the same homework')
  await click('[data-close-edit]')
  await click('.rail [data-nav="objects"]')
  await click('[data-object-open="english"]')
  await check(`document.querySelector('#drawer-body [data-task-open="${homeworkId}"]').textContent.includes('当天截止')`,
    'the object drawer labels a cutoff without inventing a timeslot')
  await click('#drawer-body [data-task-open="' + homeworkId + '"]')
  await check(`document.querySelector('#drawer-body').textContent.includes('示例通知')`, 'the object view opens the original linked notice')
  await click('[data-homework-edit]')
  await run(`document.querySelector('#homework-date').value = '2026-11-12'`)
  await submitHomework()
  await run(`(() => {
    window.originalHomeworkSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'jeeweave.concept.workspace.v1') throw Error('simulated disk failure');
      return window.originalHomeworkSetItem.call(this, key, value);
    };
  })()`)
  await click('[data-homework-confirm]')
  assert.deepEqual(await readHomework(), scheduled)
  n++
  await check(`document.querySelector('#drawer-title').textContent === '确认修改截止' &&
    document.querySelector('#toast').textContent.includes('保存失败')`, 'failed write keeps the preview and reports the failure')
  await run(`(() => { Storage.prototype.setItem = window.originalHomeworkSetItem; })()`)
  await click('[data-homework-confirm]')
  await click('.rail [data-nav="today"]')
  await check(`document.querySelector('#timeline-body [data-block="${homeworkId}"]').textContent.includes('当天截止') &&
    !document.querySelector('#today-todos [data-task-open="${homeworkId}"]')`, 'same-day execution includes the cutoff without a duplicate row')
  w.setContentSize(1440, 950)
  await pause()

  // 借还从同一记录生成今天提醒和对象详情，归还只写一条。
  w.setContentSize(390, 844)
  await pause()
  await click('.rail [data-nav="belongings"]')
  await check(`!document.querySelector('[data-belonging-demo]') &&
    document.querySelectorAll('#belonging-active [data-belonging-open]').length === 3 &&
    !!document.querySelector('#belonging-history [data-belonging-open="bel-demo-lens"]')`, 'example records are present without a demo button')
  await click('[data-new-belonging]')
  await check(`document.querySelector('#b-name').value === '' &&
    document.querySelector('#b-date').value === '' &&
    !document.querySelector('.belonging-options').open &&
    document.querySelector('#drawer-body').scrollWidth <= document.querySelector('#drawer-body').clientWidth`,
    'the real entry form opens blank and fits mobile')
  await click('[data-close-edit]')
  await check(`document.querySelectorAll('#belonging-active [data-belonging-open]').length === 3`, 'closing the form keeps only the initial active records')
  const readBorrow = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.belongings
    .find(item => item.name === '三脚架')`)
  const borrowed = await readBorrow()
  assert.equal(borrowed.status, 'active')
  assert.equal(borrowed.objectId, 'club')
  n++
  await check(`document.querySelector('#belonging-active [data-belonging-open="${borrowed.id}"]').textContent.includes('今天归还')`,
    'saving fills the actual item list')
  await click('.rail [data-nav="today"]')
  await check(`document.querySelector('#today-todos [data-belonging-open="${borrowed.id}"]') &&
    !document.querySelector('#timeline-body [data-block="${borrowed.id}"]')`, 'the deadline is a reminder, never a fabricated timeslot')
  await click('.rail [data-nav="objects"]')
  await click('[data-object-open="club"]')
  await click('#drawer-body [data-belonging-open="' + borrowed.id + '"] .belonging-title')
  await check(`document.querySelector('#drawer-title').textContent === '三脚架' &&
    document.querySelector('#drawer-body').textContent.includes('摄影社器材柜')`, 'open the original borrowing record from the photography club')
  await click('[data-close-edit]')
  await click('.rail [data-nav="today"]')
  await run(`(() => {
    window.originalBorrowSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw Error('simulated write failure'); };
  })()`)
  await click('#today-todos [data-belonging-finish="' + borrowed.id + '"]')
  assert.deepEqual(await readBorrow(), borrowed)
  n++
  await check(`!!document.querySelector('#today-todos [data-belonging-open="${borrowed.id}"]')`,
    'failed return keeps the reminder visible')
  await run(`(() => { Storage.prototype.setItem = window.originalBorrowSetItem; })()`)
  await click('#today-todos [data-belonging-finish="' + borrowed.id + '"]')
  assert.deepEqual(await readBorrow(), { ...borrowed, status: 'done', resolvedOn: '2026-11-12' })
  n++
  await check(`!document.querySelector('#today-todos [data-belonging-open="${borrowed.id}"]') &&
    document.querySelector('#belonging-history [data-belonging-open="${borrowed.id}"]').textContent.includes('已归还')`,
    'a single return clears the reminder and leaves history')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readBorrow(), borrowed)
  n++
  await check(`!!document.querySelector('#today-todos [data-belonging-open="${borrowed.id}"]') &&
    !document.querySelector('#belonging-history [data-belonging-open="${borrowed.id}"]')`, 'undo restores only the return status')
  await w.webContents.reload()
  await pause()
  assert.deepEqual(await readBorrow(), borrowed)
  n++
  await check(`!!document.querySelector('#today-todos [data-belonging-open="${borrowed.id}"]')`, 'the active loan reminder survives reload')
  w.setContentSize(1440, 950)
  await pause()

  // 截图涉及的两个手机筛选页面。
  for (const width of [320, 390]) {
    w.setContentSize(width, 844)
    await click('.obj-item[data-obj="contest"]')
    for (const [view, summary, list] of [
      ['members', '当前页 3 条', '#members-list'],
      ['belongings', '当前页 1 条', '#belonging-active']
    ]) {
      await click('.rail [data-nav="' + view + '"]')
      await check(`(() => {
        const bar = document.querySelector('.scope-bar')
        const button = bar.querySelector('.s-clear')
        const muted = document.querySelector('${list} .is-dimmed')
        const bounds = button.getBoundingClientRect()
        const text = document.createRange()
        text.selectNode(button.lastChild)
        const label = text.getBoundingClientRect()
        return bar.textContent.includes('${summary}') && getComputedStyle(button).whiteSpace === 'nowrap' &&
          bounds.right <= bar.getBoundingClientRect().right && label.top >= bounds.top && label.bottom <= bounds.bottom &&
          Number(getComputedStyle(muted).opacity) >= 0.7 && Number(getComputedStyle(muted).opacity) < 0.85 &&
          getComputedStyle(muted).filter.includes('grayscale')
      })()`, view + ' keeps clear action and nonmatching text readable at ' + width)
    }
    await click('[data-clear-obj]')
    await check(`!document.querySelector('.scope-bar') && !document.querySelector('#belonging-active .is-dimmed')`,
      'clearing the scope restores all items at ' + width)
  }

  // 日程和提醒在保存前选定类型、日期及钟点。
  const workspace = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1'))`)
  const openNoticeDraft = async message => {
    await click('.rail [data-nav="inbox"]')
    await click('[data-new-inbox]')
    await run(`document.querySelector('#inbox-text').value = ${JSON.stringify(message)}`)
    await click('[data-inbox-save]')
    const entry = (await workspace()).inbox.find(item => item.text === message)
    await click('[data-inbox-item="' + entry.id + '"]')
    await click('[data-to-item="' + entry.id + '"]')
    return entry.id
  }
  const reminderSource = await openNoticeDraft('提醒：2026-11-12 前提交试验报告')
  await check(`document.querySelector('#notice-kind').value === 'reminder' &&
    document.querySelector('#homework-date').value === '2026-11-12' &&
    !document.querySelector('#notice-time').required &&
    document.querySelector('#notice-remind').disabled`, 'reminder can be saved with a date and no clock time')
  await submitHomework()
  const readNoticeRecord = async id => (await workspace()).blocks.find(item => item.sourceNoticeId === id)
  const reminder = await readNoticeRecord(reminderSource)
  assert.equal(reminder.kind, 'deadline')
  assert.equal(reminder.allDayDeadline, true)
  assert.equal(reminder.remindBefore, undefined)
  n++
  await check(`document.querySelector('#edit-start').value === '' && !document.querySelector('#edit-start').required &&
    document.querySelector('#drawer-body').textContent.includes('原通知')`, 'the saved reminder reopens without an invented clock time')
  await run(`(() => {
    const set = (id, value) => {
      const field = document.getElementById(id)
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    set('edit-start', '18:30')
    set('edit-remind', 'custom')
    set('edit-remind-unit', '60')
    set('edit-remind-amount', '2')
  })()`)
  await check(`document.querySelector('#edit-remind-hint').textContent.includes('2026-11-12 16:30')`,
    'custom two-hour advance offset displays the actual reminder time')
  await click('[data-save-block]')
  const timedReminder = await readNoticeRecord(reminderSource)
  assert.equal(timedReminder.start, 1110)
  assert.equal(timedReminder.remindBefore, 120)
  n++
  await click('.rail [data-nav="today"]')
  await check(`document.querySelector('#today-todos [data-task-open="${reminder.id}"]') &&
    !document.querySelector('#timeline-body [data-block="${reminder.id}"]')`, 'even a timed reminder stays out of the schedule')

  const scheduleSource = await openNoticeDraft('2026-11-12 14:00–15:00 会议')
  await check(`document.querySelector('#notice-kind').value === 'schedule' &&
    document.querySelector('#notice-start').value === '14:00' && document.querySelector('#notice-end').value === '15:00'`,
    'an explicit time range is offered as an editable schedule')
  await run(`document.querySelector('#homework-date').value = '2026-11-13';
    document.querySelector('#notice-start').value = '16:00';
    document.querySelector('#notice-end').value = '17:00'`)
  await submitHomework()
  const scheduledNotice = await readNoticeRecord(scheduleSource)
  assert.equal(scheduledNotice.kind, 'life')
  assert.equal(scheduledNotice.date, '2026-11-13')
  assert.equal(scheduledNotice.start, 960)
  assert.equal(scheduledNotice.end, 1020)
  assert.ok((await workspace()).inbox.some(item => item.id === scheduleSource))
  n++
  await click('[data-close-edit]')
  await click('.rail [data-nav="calendar"]')
  await click('#cal-grid [data-cal-day="2026-11-13"]')
  await check(`document.querySelector('#cal-side-list [data-task-open="${scheduledNotice.id}"]').textContent.includes('16:00–17:00')`,
    'the adjusted schedule appears on the selected calendar date')
  w.setContentSize(1440, 950)
  await pause()

  // 旧示例只补一次，保留已有自定义安排。
  const loadLegacyExamples = async customTitle => {
    await run(`(() => {
      const legacy = JWSeed.emptyState()
      legacy.blocks = structuredClone(JWSeed.blocks)
      delete legacy.todayExamplesSeeded
      if (${JSON.stringify(customTitle)}) legacy.blocks[0].title = ${JSON.stringify(customTitle)}
      localStorage.setItem('jeeweave.concept.workspace.v1', JSON.stringify(legacy))
    })()`)
    w.webContents.reload()
    await pause()
    await click('.rail [data-nav="today"]')
  }
  await loadLegacyExamples('')
  await check(`document.querySelectorAll('#today-todos [data-task-open^="thu-todo-"]').length === 3 &&
    JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).todayExamplesSeeded`,
    'an unchanged legacy sample workspace receives the new examples')
  await run(`(() => {
    const key = 'jeeweave.concept.workspace.v1'
    const state = JSON.parse(localStorage.getItem(key))
    state.blocks = state.blocks.filter(block => !block.id.startsWith('thu-todo-'))
    localStorage.setItem(key, JSON.stringify(state))
  })()`)
  w.webContents.reload()
  await pause()
  await click('.rail [data-nav="today"]')
  await check(`!document.querySelector('#today-todos [data-task-open^="thu-todo-"]')`,
    'removed examples are not added on reload')
  await loadLegacyExamples('我的材料力学笔记')
  await check(`document.querySelector('#timeline-body').textContent.includes('我的材料力学笔记') &&
    !document.querySelector('#today-todos [data-task-open^="thu-todo-"]')`,
    'a customized workspace retains its data without new examples')

  {
  const saved = expr => run(`(${expr})(JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')))`)
  await click('.rail [data-nav="objects"]')
  await click('[data-view="objects"] [data-new-object]')
  await run(`document.querySelector('#obj-name').value = '回归项目';
    document.querySelector('#obj-stages').value = '查资料\\n写报告'; true`)
  await click('label.object-color-choice:nth-child(2)')
  await check(`document.querySelector('#object-form [name="obj-color"]:checked').value === '#5b6ee8' &&
    document.querySelector('.object-color-choice:nth-child(2)').textContent.includes('蓝色')`, 'object colors have a swatch and a name')
  await click('[data-object-save]')
  const objectId = await saved(`state => Object.keys(state.objects).find(id => state.objects[id].name === '回归项目')`)
  await click('[data-object-open="' + objectId + '"]')
  await check(`[...document.querySelectorAll('[data-stage-set] .nm')].map(el => el.textContent).join(',') === '查资料,写报告'`, 'new project saves stages in order')
  await click('[data-edit-stages]')
  await run(`document.querySelector('#obj-stages').value = '写报告\\n查资料\\n提交';
    document.querySelector('#object-stages-form').requestSubmit(); true`)
  await check(`[...document.querySelectorAll('[data-stage-set] .nm')].map(el => el.textContent).join(',') === '写报告,查资料,提交' &&
    document.querySelector('[data-stage-set].now .nm').textContent === '查资料'`, 'stage edits preserve current stage by name')
  await click('[data-close-edit]')

  await click('.rail [data-nav="members"]')
  await click('[data-view="members"] [data-new-member]')
  await click('[data-contact-add]')
  await run(`(() => {
    document.querySelector('#m-name').value = '回归联络员';
    const rows = document.querySelectorAll('[data-contact-row]');
    rows[0].querySelector('select').value = '邮箱';
    rows[0].querySelector('input').value = 'demo@example.invalid';
    rows[1].querySelector('select').value = '微信';
    rows[1].querySelector('input').value = 'fictional-handle';
    return true;
  })()`)
  await click('#edit-objects [data-obj-chip="' + objectId + '"]')
  await click('[data-member-save]')
  const memberId = await saved(`state => state.standalone.members.find(m => m.name === '回归联络员').id`)
  assert.deepEqual(await saved(`state => state.standalone.members.find(m => m.id === '${memberId}').contacts`),
    [{ kind: '邮箱', value: 'demo@example.invalid' }, { kind: '微信', value: 'fictional-handle' }])
  await click('.rail [data-nav="objects"]')
  await click('[data-object-open="' + objectId + '"]')
  await click('[data-object-detail] [data-member-open="' + memberId + '"]')
  await check(`document.querySelectorAll('.contact-detail-list li').length === 2 &&
    !!document.querySelector('[data-return-object="${objectId}"]')`, 'linked contact shows both methods and a return action')
  await click('[data-return-object="' + objectId + '"]')
  await check(`document.querySelector('[data-object-detail]').dataset.objectDetail === '${objectId}' &&
    document.activeElement.dataset.memberOpen === '${memberId}'`, 'return restores the original object and contact focus')
  await click('[data-close-edit]')

  await click('.rail [data-nav="costs"]')
  await click('[data-new-cost]')
  await check(`!document.querySelector('.cost-time-details').open && !document.querySelector('#cost-time').value &&
    document.querySelector('#cost-object').hidden && !!document.querySelector('#cost-object-field [data-obj-chip]')`, 'quick expense uses date and the shared object picker')
  await run(`document.querySelector('#cost-title').value = '十月附件打印';
    document.querySelector('#cost-amount').value = '37';
    document.querySelector('#cost-date').value = '2026-10-31'; true`)
  await click('#cost-object-field [data-obj-chip="' + objectId + '"]')
  await click('#cost-object-field [data-obj-chip="club"]')
  await check(`document.querySelectorAll('#cost-object-field [aria-pressed="true"]').length === 1 &&
    document.querySelector('#cost-object').value === 'club'`, 'single picker replaces the previous selection')
  await click('[data-cost-save]')
  assert.equal(await saved(`state => 'time' in state.standalone.costs.find(c => c.title === '十月附件打印')`), false)
  await click('.rail [data-nav="expense-analysis"]')
  await click('[data-expense-period="month"]')
  await click('[data-expense-step="-1"]')
  await check(`document.querySelector('#expense-range').textContent === '2026-10-01 至 2026-10-31' &&
    document.querySelector('#expense-bars .bar:last-child').classList.contains('is-peak') &&
    document.querySelector('#expense-cats').textContent.includes('¥37')`, 'previous month updates the range, trend and categories')
  await click('[data-expense-reset]')
  await click('[data-expense-period="year"]')
  await click('[data-expense-step="-1"]')
  await check(`document.querySelector('#expense-range').textContent === '2025-01-01 至 2025-12-31'`, 'previous year crosses the year boundary')
  await click('[data-expense-period="week"]')
  await click('[data-expense-step="1"]')
  await check(`document.querySelector('#expense-range').textContent === '2026-11-16 至 2026-11-22'`, 'next week stays on Monday through Sunday')

  await click('.rail [data-nav="files"]')
  const selectFiles = () => run(`(() => {
    const input = document.querySelector('#file-input');
    const files = new DataTransfer();
    files.items.add(new File(['sample'], 'probe.txt', {type: 'text/plain'}));
    files.items.add(new File(['sample'], 'probe.bin'));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  const fileCount = await saved('state => state.standalone.files.length')
  await selectFiles()
  await check(`document.querySelectorAll('#file-import-form li').length === 2`, 'file picker opens a batch preview')
  await click('[data-close-edit]')
  assert.equal(await saved('state => state.standalone.files.length'), fileCount)
  await selectFiles()
  await click('#edit-objects [data-obj-chip="' + objectId + '"]')
  await run(`(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw Error('quota') };
    try { document.querySelector('#file-import-form').requestSubmit(); }
    finally { Storage.prototype.setItem = write; }
    return true;
  })()`)
  await check(`!document.querySelector('#file-import-form .edit-error').hidden`, 'failed batch save retains the preview for retry')
  assert.equal(await saved('state => state.standalone.files.length'), fileCount)
  await click('[data-file-import-confirm]')
  assert.deepEqual(await saved(`state => state.standalone.files.filter(f => f.name.startsWith('probe.')).map(f => f.objectId)`),
    [objectId, objectId])
  await click('[data-file-filter="文档"]')
  await check(`document.querySelector('#files-list').textContent.includes('probe.txt') &&
    !document.querySelector('#files-list').textContent.includes('probe.bin')`, 'document filter uses the shared classification')
  await click('[data-file-filter="其他"]')
  await check(`document.querySelector('#files-list').textContent.includes('probe.bin') &&
    !document.querySelector('#files-list').textContent.includes('probe.txt')`, 'other formats are filterable')
  }

  // 本地资料、模板和复盘沿用工作区记录，刷新后仍可读取。
  await click('#account-button')
  await click('#local-profile-action')
  await check(`document.querySelector('#account-button').classList.contains('is-signed-in') &&
    !!document.querySelector('#local-account-form')`, 'registered account can edit profile details')
  await run(`document.querySelector('#profile-name').value = '本地复盘测试';
    document.querySelector('#profile-color').value = 'amber';
    document.querySelector('#profile-color').dispatchEvent(new Event('change')); true`)
  await check(`document.querySelector('#profile-preview').dataset.profileColor === 'amber' &&
    !!document.querySelector('[data-account-backup]')`, 'account offers a real avatar preview and backup action')
  await run(`document.querySelector('#local-account-form').requestSubmit(); true`)
  await check(`document.querySelector('#account-button').dataset.profileColor === 'amber' &&
    document.querySelector('#local-profile-name').textContent === '本地复盘测试'`, 'local profile saves for both entry points')
  await click('#account-button')
  await click('#local-profile-action')
  await run(`(() => {
    const makeUrl = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => { window.accountBackupBlob = blob; return makeUrl.call(URL, blob); };
    HTMLAnchorElement.prototype.click = () => {};
    try { document.querySelector('[data-account-backup]').click(); }
    finally { URL.createObjectURL = makeUrl; HTMLAnchorElement.prototype.click = click; }
    return true;
  })()`)
  await check(`window.accountBackupBlob.text().then(text =>
    JSON.parse(text).data.localProfile.name === '本地复盘测试')`, 'account backup includes the local profile')
  await click('[data-account-settings]')
  await check(`document.querySelector('[data-view="settings"]').hasAttribute('data-active') &&
    !document.querySelector('#drawer').classList.contains('is-open')`, 'account links to settings')

  await click('.rail [data-nav="templates"]')
  await click('[data-edit-template="tpl-errand"]')
  await run(`document.querySelector('#t-name').value = '编辑后的办事';
    document.querySelector('#t-steps').value = '先预约\\n再提交';
    document.querySelector('#template-form').requestSubmit(); true`)
  await check(`document.querySelector('[data-template-card="tpl-errand"] h2').textContent === '编辑后的办事' &&
    document.querySelector('[data-template-card="tpl-errand"]').dataset.belong === 'contest' &&
    [...document.querySelectorAll('[data-template-card="tpl-errand"] li')].map(el => el.textContent).join() === '先预约,再提交'`,
    'editing a built-in template keeps its identity and step order')
  await click('[data-new-template]')
  await run(`document.querySelector('#t-name').value = '自建模板';
    document.querySelector('#t-steps').value = '准备一份清单';
    document.querySelector('#template-form').requestSubmit(); true`)
  await check(`document.querySelectorAll('#template-list [data-template-card]').length === 4`, 'new template appears immediately')

  await click('.rail [data-nav="review"]')
  await click('[data-review-view="day"]')
  await check(`!!document.querySelector('#review-followup [data-belong="contest"] .tag.colored') &&
    !!document.querySelector('#review-day-summary .review-status.done')`, 'review restores object colors and completion styling')
  const reviewId = await run(`document.querySelector('#review-followup [data-review-follow]').dataset.reviewFollow`)
  const readReviewItem = () => run(`window.jeeWeave.getState().blocks.find(item => item.id === '${reviewId}')`)
  const originalReviewItem = await readReviewItem()
  await click('#review-followup [data-review-follow="' + reviewId + '"]')
  await run(`document.querySelector('#review-follow-date').value = '2026-11-20';
    document.querySelector('#review-follow-form').requestSubmit(); true`)
  assert.deepEqual(await readReviewItem(), { ...originalReviewItem, reviewFollowOn: '2026-11-20' })
  await check(`!document.querySelector('#review-followup [data-review-follow="${reviewId}"]') &&
    !!document.querySelector('#review-day-summary [data-review-follow="${reviewId}"]')`, 'future follow-up moves the original item to scheduled')
  await click('#review-day-summary [data-review-toggle="' + reviewId + '"]')
  await check(`document.querySelector('#review-day-summary [data-review-toggle="${reviewId}"]').textContent === '恢复'`,
    'completed item moves into the completion list')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readReviewItem(), { ...originalReviewItem, reviewFollowOn: '2026-11-20' })
  await click('[data-review-view="week"]')
  await click('[data-review-to-note]')
  await check(`document.querySelector('#note-title').value.includes('本周复盘') &&
    document.querySelector('#note-body').value.includes('2026-11-09 至 2026-11-15')`,
    'weekly review opens an editable draft for the selected period')
  await click('[data-note-save]')
  w.webContents.reload()
  await pause()
  await check(`document.querySelector('#account-button').dataset.profileColor === 'amber' &&
    document.querySelector('#account-button').classList.contains('is-signed-in') &&
    document.querySelector('[data-template-card="tpl-errand"] h2').textContent === '编辑后的办事' &&
    window.jeeWeave.getState().standalone.notes.some(note => note.title.includes('本周复盘'))`,
    'profile, template edits and review note survive reload')
  await check(`!document.querySelector('#registration').open &&
    window.jeeWeave.getState().localProfile.registered`, 'registered workspace does not reopen the registration form')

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
