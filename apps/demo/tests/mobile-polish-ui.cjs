const fs = require('node:fs')
const path = require('node:path')
const output = path.resolve(__dirname, '.tmp-mobile-polish')

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process')
  try {
    process.exitCode = spawnSync(require('electron'), [__filename], {
      stdio: 'inherit', windowsHide: true, timeout: 45000
    }).status ?? 1
  } finally {
    if (fs.existsSync(output) && path.dirname(fs.realpathSync(output)) === fs.realpathSync(__dirname)) {
      fs.rmSync(output, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
} else {
  const { app, BrowserWindow } = require('electron')
  const assert = require('node:assert/strict')
  fs.mkdirSync(output, { recursive: true })
  app.setPath('userData', path.join(output, 'profile'))
  app.disableHardwareAcceleration()

  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, backgroundThrottling: false } })
    const errors = []
    win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message) })
    const run = code => win.webContents.executeJavaScript(code)
    const pause = (ms = 180) => new Promise(resolve => setTimeout(resolve, ms))
    const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click(); true`)
    const go = view => click('.rail [data-nav="' + view + '"]')
    const typeCapture = (title, blur) => run(`(() => {
      const input = document.getElementById('capture-input');
      input.focus();
      input.value = ${JSON.stringify(title)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (${blur}) input.blur();
      return true;
    })()`)
    const mouseSave = async () => {
      const point = await run(`(() => {
        const r = document.querySelector('.capture-submit').getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`)
      for (const type of ['mouseDown', 'mouseUp']) {
        win.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 })
      }
      await pause(350)
    }
    const saved = title => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1') || '{}').blocks
      ?.filter(b => b.title === ${JSON.stringify(title)}).length || 0`)
    let checks = 0
    const check = async (code, message) => { assert.ok(await run(code), message); checks++ }
    const shot = async name => {
      if (!process.env.MOBILE_POLISH_SHOTS) return
      await pause()
      fs.writeFileSync(path.join(process.env.MOBILE_POLISH_SHOTS, name + '.png'), (await win.webContents.capturePage()).toPNG())
    }

    await win.loadFile(path.resolve(__dirname, '../workbench/index.html'))
    await pause(650)
    if (await run(`!document.querySelector('#guide').hidden`)) await click('[data-guide-skip]')
    win.setContentSize(1440, 900)
    await go('today')
    await pause()
    await typeCapture('桌面记一句回归', false)
    await mouseSave()
    const desktop = await saved('桌面记一句回归')
    win.setContentSize(390, 844)
    await pause()
    await typeCapture('窄屏先失焦回归', true)
    const pointerAfterBlur = await run(`getComputedStyle(document.querySelector('.capture-submit')).pointerEvents`)
    await mouseSave()
    const narrow = await saved('窄屏先失焦回归')
    assert.deepEqual({ desktop, pointerAfterBlur, narrow }, { desktop: 1, pointerAfterBlur: 'auto', narrow: 1 })
    checks += 3
    await typeCapture('保存失败保留原文', true)
    await run(`window.originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw Error('模拟保存失败') }; true`)
    await mouseSave()
    await run(`Storage.prototype.setItem = window.originalSetItem; delete window.originalSetItem; true`)
    await check(`document.getElementById('capture-input').value === '保存失败保留原文' &&
      !document.getElementById('capture-error').hidden`, 'failed save retains the text and shows the error')
    assert.equal(await saved('保存失败保留原文'), 0)
    await mouseSave()
    assert.equal(await saved('保存失败保留原文'), 1)
    await click('[data-capture-undo]')
    assert.equal(await saved('保存失败保留原文'), 0)
    checks += 3
    await typeCapture('回车提交回归', false)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await pause()
    assert.equal(await saved('回车提交回归'), 1)
    checks++

    const drawerFits = `(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const date = box('#edit-date'), kind = box('#edit-kind'), start = box('#edit-start'), end = box('#edit-end');
      const drawer = document.querySelector('#drawer-body'), bounds = drawer.getBoundingClientRect();
      const dateRow = document.querySelector('.edit-when-meta');
      const timeRow = document.querySelector('.edit-when-time');
      drawer.scrollLeft = 40;
      return Math.abs(date.top - kind.top) < 2 && Math.abs(start.top - end.top) < 2 &&
        date.right < kind.left && start.right < end.left && kind.right < bounds.right && end.right < bounds.right &&
        drawer.scrollWidth === drawer.clientWidth && drawer.scrollLeft === 0 &&
        dateRow.scrollWidth === dateRow.clientWidth && timeRow.scrollWidth === timeRow.clientWidth;
    })()`
    for (const width of [320, 390, 1440]) {
      win.setContentSize(width, 844)
      await pause()
      await go('today')
      await click('[data-view="today"] [data-quick-add]')
      await pause()
      await check(drawerFits, 'new item keeps both rows within the drawer at ' + width)
      if (width === 390) await shot('new-item-390')
      await click('[data-close-edit]')
      await go('exam')
      await click('[data-exam-add-session]')
      await pause()
      await check(drawerFits, 'review session keeps both rows within the drawer at ' + width)
      if (width === 390) await shot('review-390')
      await click('[data-close-edit]')
    }

    win.setContentSize(320, 844)
    await pause()
    await click('#open-palette')
    await pause()
    await check(`(() => {
      const row = document.querySelector('.palette-item[data-command-id="objects.filter"]');
      const label = row.querySelector('.nm'), command = row.querySelector('.cmd-id');
      return label.textContent === '按对象筛选' && !row.querySelector('.hint') &&
        label.clientWidth >= label.scrollWidth && command.textContent === '/objects.filter' &&
        label.getBoundingClientRect().right < command.getBoundingClientRect().left;
    })()`, 'search filter stays on one line with the command right-aligned')
    await shot('search-320')
    await click('#scrim')

    win.setContentSize(390, 844)
    await go('courses')
    await click('[data-course-view="day"]')
    await click('[data-course-day="4"]')
    await pause()
    await check(`(() => {
      const rows = [...document.querySelectorAll('#tt-single .tt-single-row')];
      const heights = rows.map(row => row.getBoundingClientRect().height);
      return rows.some(row => row.matches('.is-empty')) && rows.some(row => row.querySelector('.tt-single-course')) &&
        Math.max(...heights) - Math.min(...heights) < 1 &&
        rows.filter(row => row.matches('.is-empty')).every(row => !row.querySelector('.tt-single-body')) &&
        rows.filter(row => !row.matches('.is-empty')).every(row => {
          const card = row.querySelector('.tt-single-course').getBoundingClientRect();
          const column = row.querySelector('.tt-single-body').getBoundingClientRect();
          return Math.abs(card.width - column.width) < 1;
        });
    })()`, 'empty and booked rows are equal and each booked card fills its column')
    await shot('courses-390')

    await click('[data-obj="mechanics"]')
    await check(`(() => {
      const capsule = document.getElementById('objs-capsule').getBoundingClientRect();
      return capsule.left >= 0 && capsule.right <= innerWidth &&
        document.getElementById('objs-x').getBoundingClientRect().right <= innerWidth;
    })()`, 'the selected object capsule and clear action both stay in the viewport')
    const scopeTint = `(() => {
      const area = document.querySelector('[data-view][data-active]');
      const match = area.querySelector('.scope-target.is-focused'), muted = area.querySelector('.scope-target.is-dimmed');
      return match && muted && getComputedStyle(match).boxShadow === 'none' &&
        getComputedStyle(match).backgroundColor !== getComputedStyle(muted).backgroundColor &&
        getComputedStyle(muted).filter === 'grayscale(1)';
    })()`
    for (const view of ['today', 'costs', 'exam']) {
      await go(view)
      await pause()
      await check(scopeTint, 'object filtering uses tint instead of outlines on ' + view)
      await shot(view + '-scope-390')
    }
    await check(`(() => {
      const dot = document.querySelector('.tl-item:has(.tl-card.is-dimmed) .tl-rail i');
      return getComputedStyle(dot).getPropertyValue('--c').trim() ===
        getComputedStyle(dot).getPropertyValue('--line-strong').trim();
    })()`, 'unmatched timeline markers also turn neutral')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, desktop, pointerAfterBlur, narrow, errors: errors.length }))
    app.exit(0)
  }).catch(error => { console.error(error); app.exit(1) })
}
