/**
 * 命令层定向测试：命令宿主接线、可用性、预览确认、失败回滚。
 * 真实 Electron 渲染 + 真实点击/输入，断言计算后的状态而不是只看 DOM 属性。
 */
if (!process.versions.electron) {
  const fs = require('node:fs'), path = require('node:path')
  const out = path.resolve(__dirname, '.tmp-command-host')
  let status = 1
  try {
    status = require('node:child_process').spawnSync(require('electron'), [__filename], {
      stdio: 'inherit', windowsHide: true, timeout: 90000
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
const out = path.resolve(__dirname, '.tmp-command-host')
fs.mkdirSync(out, { recursive: true })
app.setPath('userData', path.join(out, 'profile'))
app.disableHardwareAcceleration()

let w, n = 0
const timer = setTimeout(() => app.exit(1), 80000)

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
    await run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw Error('missing ' + ${JSON.stringify(selector)}); el.click(); return true })()`)
    await pause()
  }
  const check = async (c, label) => { assert.ok(await run(c), label); n++ }
  const slash = async value => {
    await run(`(() => {
      const i = document.querySelector('#palette-input')
      i.value = ${JSON.stringify(value)}
      i.dispatchEvent(new Event('input', { bubbles: true }))
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      return true
    })()`)
    await pause()
  }

  const skipGuide = await run(`new Promise(r => setTimeout(() => r(!!document.querySelector('[data-guide-skip]')), 700))`)
  if (skipGuide) await click('[data-guide-skip]')

  // 1. 命令目录来自宿主，且带 owner
  await click('#open-palette')
  const ids = await run(`window.jeeWeave.commands.list().map(c => c.id)`)
  assert.ok(ids.includes('items.reschedule'), 'items.reschedule registered: ' + ids.join(','))
  assert.ok(ids.includes('items.find'), 'items.find registered')
  assert.ok(ids.includes('objects.filter'), 'objects.filter registered')
  n++

  // 2. 危险的批量清空已经不在目录里
  assert.equal(ids.some(id => /clearDone/.test(id)), false, 'clearDone removed from catalog')
  n++
  await click('#scrim')

  // 3. 查询命令直接返回，不写盘
  const before = await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`)
  await click('#open-palette')
  await slash('/items.find --title 材料力学')
  const found = await run(`document.querySelector('#drawer').classList.contains('is-open') &&
    document.querySelector('#drawer-sub').textContent.includes('查询结果') &&
    document.querySelector('#drawer-body').textContent.includes('thu-mech')`)
  assert.ok(found, 'query renders results in the drawer')
  n++
  assert.equal(await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`), before, 'query does not write')
  n++
  await click('[data-close-edit]')

  // 4. 写入命令先出预览，取消后数据不变
  const targetId = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(b => b.id === 'thu-draft').id`)
  const dueBefore = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(b => b.id === 'thu-draft').date`)
  await click('#open-palette')
  await slash(`/items.reschedule --id ${targetId} --due 2026-12-01`)
  assert.ok(await run(`document.querySelector('#drawer').classList.contains('is-open') && !!document.querySelector('[data-command-confirm]')`), 'write command opens a preview')
  n++
  assert.equal(await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(b => b.id === 'thu-draft').date`), dueBefore, 'preview alone writes nothing')
  n++
  await click('[data-command-cancel]')
  assert.equal(await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(b => b.id === 'thu-draft').date`), dueBefore, 'cancel keeps the original date')
  n++

  // 5. 确认后只改本次字段，并能一次撤销
  await click('#open-palette')
  await slash(`/items.reschedule --id ${targetId} --due 2026-12-01`)
  await click('[data-command-confirm]')
  const afterChange = await run(`(() => {
    const b = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft')
    return { date: b.date, day: b.day, title: b.title, place: b.place }
  })()`)
  assert.equal(afterChange.date, '2026-12-01', 'confirm writes the new deadline')
  assert.equal(afterChange.title, '提交报名表草稿', 'confirm keeps the title')
  assert.equal(afterChange.place, '结构设计竞赛 · 先发一版给队长', 'confirm keeps the place')
  n++

  await run(`(() => {
    window.JW.getStore().blocks.find(b => b.id === 'thu-draft').place = '后来补充的地点';
  })()`)
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`)
  await pause()
  const afterUndo = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft')`)
  assert.equal(afterUndo.date, dueBefore, 'ctrl+z restores the original deadline')
  assert.equal(afterUndo.place, '后来补充的地点', 'undo preserves an unrelated field')
  n++

  // 6. 功能关闭后命令不可用，且不会静默写入
  await click('[data-nav="plugins"]')
  await click('[data-feature-toggle="tasks"]')
  const available = await run(`window.jeeWeave.commands.describe('items.reschedule').available`)
  assert.equal(available, false, 'command becomes unavailable when its feature is off')
  n++
  await click('#open-palette')
  await slash(`/items.reschedule --id ${targetId} --due 2026-12-02`)
  const stillOpen = await run(`document.querySelector('#drawer').classList.contains('is-open')`)
  const unchanged = await run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft').date`)
  assert.equal(stillOpen, false, 'disabled command opens no preview')
  assert.equal(unchanged, dueBefore, 'disabled command writes nothing')
  n++
  await click('#scrim')
  await click('[data-feature-toggle="tasks"]')

  // 7. 保存失败时整体回滚，不留下“看起来成功”的状态
  const rollback = await run(`(() => {
    const original = Storage.prototype.setItem
    const block = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft')
    const updatedAt = window.JW.getStore().updatedAt
    Storage.prototype.setItem = () => { throw new Error('quota') }
    let threw = null
    try {
      const packed = window.jeeWeave.commands.prepare('items.reschedule', { id: block.id, due: '2026-12-09' })
      window.jeeWeave.commands.confirm(packed.ticket)
    } catch (error) { threw = error.message }
    finally { Storage.prototype.setItem = original }
    const now = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft')
    const memory = window.JW.getStore()
    return { threw, date: now.date, memoryDate: memory.blocks.find(x => x.id === 'thu-draft').date, timestampSame: updatedAt === memory.updatedAt }
  })()`)
  assert.ok(rollback.threw, 'failed save surfaces an error')
  assert.equal(rollback.date, dueBefore, 'failed save leaves persisted data intact')
  assert.equal(rollback.memoryDate, dueBefore, 'failed save rolls the memory state back')
  assert.equal(rollback.timestampSame, true, 'failed save keeps the previous timestamp')
  n++

  // 8. 预览期间把功能关掉，确认必须失效
  const stale = await run(`(() => {
    const packed = window.jeeWeave.commands.prepare('items.reschedule', { id: 'thu-draft', due: '2026-12-10' })
    document.querySelector('[data-nav="plugins"]').click()
    const toggle = document.querySelector('[data-feature-toggle="tasks"]')
    toggle.click()
    let message = null
    try { window.jeeWeave.commands.confirm(packed.ticket) } catch (error) { message = error.message }
    document.querySelector('[data-feature-toggle="tasks"]').click()
    return { message, date: JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(x => x.id === 'thu-draft').date }
  })()`)
  assert.match(String(stale.message), /重新预览|已关闭/)
  assert.equal(stale.date, dueBefore, 'stale ticket writes nothing')
  n++

  const conflicts = await run(`(() => {
    const commands = window.jeeWeave.commands
    const id = 'thu-draft'
    const prepare = due => commands.prepare('items.reschedule', { id, due })
    const pending = prepare('2026-12-11')
    commands.confirm(prepare('2026-12-12').ticket)
    let previewError = ''
    try { commands.confirm(pending.ticket) } catch (error) { previewError = error.message }
    const storedDate = JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks.find(b => b.id === id).date
    const latest = window.JW.getStore().blocks.find(b => b.id === id)
    latest.date = '2026-12-14'
    document.querySelector('#undo-hint [data-undo]').click()
    const undoError = document.querySelector('#toast').textContent
    let scheduleError = ''
    try { commands.prepare('items.reschedule', { id: 'thu-english', due: '2026-12-13' }) }
    catch (error) { scheduleError = error.message }
    return { previewError, storedDate, undoError, dateAfterUndo: latest.date, scheduleError }
  })()`)
  assert.match(conflicts.previewError, /重新预览/)
  assert.equal(conflicts.storedDate, '2026-12-12')
  assert.match(conflicts.undoError, /已有变化/)
  assert.equal(conflicts.dateAfterUndo, '2026-12-14')
  assert.match(conflicts.scheduleError, /没有独立截止/)
  n++

  // 命令与页面按钮共用原借还记录及撤销。
  await click('.rail [data-nav="today"]')
  const readItems = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.belongings`)
  const initialItems = await readItems()
  await click('#open-palette')
  await slash('/belongings.borrow --name "摄影社 三脚架" --due 2026-11-12 --object club --place "器材室 B201"')
  await check(`document.querySelector('#drawer-body').textContent.includes('器材室 B201') &&
    !!document.querySelector('[data-command-confirm]')`, 'borrowing shows the selected details before saving')
  assert.deepEqual(await readItems(), initialItems, 'the borrowing preview writes nothing')
  await click('[data-command-confirm]')
  const borrowed = (await readItems()).find(item => item.name === '摄影社 三脚架')
  assert.equal(borrowed.objectId, 'club')
  assert.equal(borrowed.status, 'active')
  const reminder = '#today-todos [data-belonging-open="' + borrowed.id + '"]'
  await check(`!!document.querySelector(${JSON.stringify(reminder)})`, 'a command-created loan appears in Today')

  const beforeFind = await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`)
  await click('#open-palette')
  await slash('/belongings.find --name 三脚架')
  await check(`document.querySelector('#drawer-body').textContent.includes('${borrowed.id}') &&
    document.querySelector('#drawer-body').textContent.includes('今天归还')`, 'find shows the original identifier and due status')
  assert.equal(await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`), beforeFind, 'find writes nothing')
  await click('[data-close-edit]')

  await click('#open-palette')
  await slash('/belongings.return --id ' + borrowed.id)
  await check(`document.querySelector('#drawer-body').textContent.includes('已归还') &&
    !!document.querySelector(${JSON.stringify(reminder)})`, 'the return preview keeps the reminder until confirmed')
  await click('[data-command-confirm]')
  const returned = (await readItems()).find(item => item.id === borrowed.id)
  assert.deepEqual(returned, { ...borrowed, status: 'done', resolvedOn: '2026-11-12' })
  await check(`!document.querySelector(${JSON.stringify(reminder)}) &&
    !!document.querySelector('#belonging-history [data-belonging-open="${borrowed.id}"]')`, 'return removes the reminder and updates history')
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readItems()).find(item => item.id === borrowed.id), borrowed)

  await click(reminder + ' [data-belonging-finish]')
  assert.deepEqual((await readItems()).find(item => item.id === borrowed.id), returned)
  await click('#undo-hint [data-undo]')
  await check(`!!document.querySelector(${JSON.stringify(reminder)})`, 'button uses the same return and undo behavior')

  const validity = await run(`(() => {
    const commands = window.jeeWeave.commands
    const pending = commands.prepare('belongings.return', { id: '${borrowed.id}' })
    const toggle = document.querySelector('[data-feature-toggle="belongings"]')
    toggle.click()
    const unavailable = !commands.describe('belongings.return').available
    toggle.click()
    let message = ''
    try { commands.confirm(pending.ticket) } catch (error) { message = error.message }
    return { unavailable, message }
  })()`)
  assert.equal(validity.unavailable, true)
  assert.match(validity.message, /重新预览/)
  assert.deepEqual((await readItems()).find(item => item.id === borrowed.id), borrowed)
  n++

  const readNotes = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.notes`)
  const originalNotes = await readNotes()
  await click('#open-palette')
  await slash('/notes.create --title "实验记录" --body "读取原始数据 Run 12" --object club')
  await check(`document.querySelector('#drawer-body').textContent.includes('读取原始数据 Run 12') &&
    document.querySelector('#drawer-body').textContent.includes('摄影社')`, 'create previews all supplied fields')
  assert.deepEqual(await readNotes(), originalNotes, 'create preview writes nothing')
  await click('[data-command-confirm]')
  const note = (await readNotes()).find(record => record.title === '实验记录')
  assert.equal(note.objectId, 'club')
  assert.equal(note.body, '读取原始数据 Run 12')

  const notesBeforeFind = await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`)
  await click('#open-palette')
  await slash('/notes.find --text "run 12"')
  await check(`document.querySelector('#drawer-body code').textContent === '${note.id}'`,
    'find matches body case-insensitively and shows the original identifier')
  assert.equal(await run(`localStorage.getItem('jeeweave.concept.workspace.v1')`), notesBeforeFind, 'note search writes nothing')
  await click('#drawer-body [data-note-open="' + note.id + '"]')
  await check(`document.querySelector('#note-body').value === '读取原始数据 Run 12' &&
    document.querySelector('[data-note-save]').dataset.noteSave === '${note.id}'`, 'query opens the original note editor')
  await run(`document.querySelector('#note-body').value = '从表单补充的记录'`)
  await click('[data-note-save]')
  assert.deepEqual((await readNotes()).find(record => record.id === note.id), { ...note, body: '从表单补充的记录' })
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readNotes()).find(record => record.id === note.id), note)

  await click('#open-palette')
  await slash('/notes.update --id ' + note.id + ' --object ""')
  await check(`document.querySelector('#drawer-body').textContent.includes('摄影社') &&
    document.querySelector('#drawer-body').textContent.includes('（空）')`, 'update previews clearing an association')
  assert.deepEqual((await readNotes()).find(record => record.id === note.id), note)
  await click('[data-command-confirm]')
  assert.deepEqual((await readNotes()).find(record => record.id === note.id), { ...note, objectId: '' })
  await check(`document.querySelector('[data-view="notes"] [data-note-open="${note.id}"]').dataset.belong === ''`,
    'the existing note card reflects the update')
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readNotes()).find(record => record.id === note.id), note)
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readNotes(), originalNotes, 'undoing creation removes only the new note')
  n++

  const noteConflict = await run(`(() => {
    const commands = window.jeeWeave.commands
    const id = ${JSON.stringify(originalNotes[0].id)}
    const first = commands.prepare('notes.update', { id, title: '旧预览' })
    commands.confirm(commands.prepare('notes.update', { id, title: '最新标题' }).ticket)
    let error = ''
    try { commands.confirm(first.ticket) } catch (problem) { error = problem.message }
    return { error, record: window.JW.getStore().standalone.notes.find(record => record.id === id) }
  })()`)
  assert.match(noteConflict.error, /重新预览/)
  assert.deepEqual(noteConflict.record, { ...originalNotes[0], title: '最新标题' })
  n++

  await click('.rail [data-nav="costs"]')
  const readCosts = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.costs`)
  const readTotals = () => run(`[
    document.querySelector('[data-view="costs"] .pagehead-sub').textContent,
    document.querySelector('[data-view="costs"] .cat-list').textContent,
    document.querySelector('#expense-stats .stat-value').textContent
  ]`)
  const originalCosts = await readCosts()
  const originalTotals = await readTotals()
  await click('#open-palette')
  await slash('/costs.create --title "摄影社 海报打印" --amount 35.25 --category 竞赛 --object club --time 09:30')
  await check(`document.querySelector('#drawer-body').textContent.includes('−¥35.25') &&
    document.querySelector('#drawer-body').textContent.includes('摄影社') &&
    !!document.querySelector('[data-command-confirm]')`, 'cost creation previews signed amount and association')
  assert.deepEqual(await readCosts(), originalCosts)
  assert.deepEqual(await readTotals(), originalTotals)
  await click('[data-command-confirm]')
  const cost = (await readCosts()).find(row => row.title === '摄影社 海报打印')
  assert.deepEqual(cost, { id: cost.id, title: '摄影社 海报打印', amount: -35.25, category: '竞赛',
    objectId: 'club', date: '2026-11-12', time: '09:30' })
  const createdTotals = await readTotals()
  assert.ok(createdTotals.every((value, index) => value !== originalTotals[index]), 'creation refreshes both views and categories')
  n++

  await click('#open-palette')
  await slash('/costs.find --text 竞赛')
  await check(`[...document.querySelectorAll('#drawer-body [data-cost-open]')].some(button =>
    button.dataset.costOpen === '${cost.id}' && button.closest('.edit-field').textContent.includes('−¥35.25'))`,
    'category search shows amount and links to the original record')
  assert.equal((await readCosts()).length, originalCosts.length + 1)
  await click('#drawer-body [data-cost-open="' + cost.id + '"]')
  await check(`document.querySelector('#cost-amount').value === '35.25' &&
    document.querySelector('#cost-object').value === 'club'`, 'query opens the matching expense form')
  await run(`document.querySelector('#cost-title').value = '从账目表单修改'`)
  await click('[data-cost-save]')
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id), { ...cost, title: '从账目表单修改' })
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id), cost)
  n++

  await click('#open-palette')
  await slash('/costs.update --id ' + cost.id + ' --date 2026-10-20')
  await check(`document.querySelector('#drawer-body').textContent.includes('2026-11-12 → 2026-10-20')`,
    'moving a cost previews old and new dates')
  await click('[data-command-confirm]')
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id), { ...cost, date: '2026-10-20' })
  assert.deepEqual(await readTotals(), originalTotals, 'October item remains listed and leaves November totals')
  await check(`!!document.querySelector('[data-view="costs"] [data-cost-open="${cost.id}"]')`, 'original cost remains in the ledger')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readTotals(), createdTotals)

  await click('#open-palette')
  await slash('/costs.update --id ' + cost.id + ' --category 收入 --object ""')
  await check(`document.querySelector('#drawer-body').textContent.includes('−¥35.25 → +¥35.25') &&
    document.querySelector('#drawer-body').textContent.includes('（无关联）')`, 'income and cleared association are explicit')
  await click('[data-command-confirm]')
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id),
    { ...cost, amount: 35.25, category: '收入', objectId: '' })
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id), cost)

  const rejectedCosts = await run(`(() => {
    const commands = window.jeeWeave.commands
    const invalid = ['-2', '2.345', '0', '1e2'].map(amount => {
      try { commands.prepare('costs.create', { title: '无效账目', amount }) }
      catch (error) { return error.message }
    })
    const id = '${cost.id}'
    const draft = commands.prepare('costs.update', { id, amount: '129.50' })
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new Error('quota') }
    let saveError
    try { commands.confirm(draft.ticket) } catch (error) { saveError = error.message }
    finally { Storage.prototype.setItem = original }
    return { invalid, saveError, amount: window.JW.getStore().standalone.costs.find(row => row.id === id).amount }
  })()`)
  assert.ok(rejectedCosts.invalid.every(message => /大于 0/.test(message)))
  assert.match(rejectedCosts.saveError, /保存失败|quota/)
  assert.equal(rejectedCosts.amount, cost.amount)
  assert.deepEqual((await readCosts()).find(row => row.id === cost.id), cost)
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readCosts(), originalCosts, 'failed save adds no undo step and undo removes creation')
  assert.deepEqual(await readTotals(), originalTotals)
  n++

  await click('.rail [data-nav="members"]')
  const readMembers = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).standalone.members`)
  const originalMembers = await readMembers()
  await click('#open-palette')
  await slash('/contacts.create --name "竞赛联络员" --kind 同学 --contact member@example.invalid --objects contest,club')
  await check(`document.querySelector('#drawer-body').textContent.includes('结构设计竞赛、摄影社') &&
    !!document.querySelector('[data-command-confirm]')`, 'contact creation previews both named associations')
  assert.deepEqual(await readMembers(), originalMembers)
  await click('[data-command-confirm]')
  const member = (await readMembers()).find(record => record.name === '竞赛联络员')
  assert.deepEqual(member, { id: member.id, name: '竞赛联络员', kind: '同学', contact: 'member@example.invalid',
    objectIds: ['contest', 'club'], objectId: 'contest' })
  await check(`document.querySelector('#members-list [data-member-open="${member.id}"]').dataset.belong === 'contest club'`,
    'both associations feed the existing contact filter')

  await click('#open-palette')
  await slash('/contacts.find --text 联络员')
  await check(`document.querySelector('#drawer-body code').textContent === '${member.id}'`, 'contact search shows the original ID')
  assert.deepEqual(await readMembers(), originalMembers.concat(member))
  await click('#drawer-body [data-member-open="' + member.id + '"]')
  await check(`document.querySelector('#drawer-body').textContent.includes('member@example.invalid')`, 'result opens the original contact')
  await click('[data-member-edit]')
  const checked = `[...document.querySelectorAll('#edit-objects [aria-pressed="true"]')].map(chip => chip.dataset.objChip)`
  assert.deepEqual((await run(checked)).sort(), ['club', 'contest'])
  await click('#edit-objects [data-obj-chip="english"]')
  assert.equal((await run(checked)).length, 2, 'form prevents a third association')
  await run(`document.querySelector('#m-contact').value = 'new@example.invalid'`)
  await click('[data-member-save]')
  assert.deepEqual((await readMembers()).find(record => record.id === member.id), { ...member, contact: 'new@example.invalid' })
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readMembers()).find(record => record.id === member.id), member)
  n++

  await click('.rail [data-nav="objects"]')
  await click('[data-object-open="contest"]')
  await check(`!!document.querySelector('#drawer-body [data-member-open="${member.id}"]')`, 'object details link to the original contact')
  await click('[data-close-edit]')
  await click('#open-palette')
  await slash('/contacts.update --id ' + member.id + ' --objects "" --contact ""')
  await check(`document.querySelector('#drawer-body').textContent.includes('结构设计竞赛、摄影社 → （无关联）')`,
    'clearing associations previews the original objects')
  assert.deepEqual((await readMembers()).find(record => record.id === member.id), member)
  await click('[data-command-confirm]')
  assert.deepEqual((await readMembers()).find(record => record.id === member.id),
    { ...member, contact: '', objectIds: [], objectId: '' })
  await click('[data-object-open="contest"]')
  await check(`!document.querySelector('#drawer-body [data-member-open="${member.id}"]')`, 'removed contact is absent from object details')
  await click('[data-close-edit]')
  await click('#undo-hint [data-undo]')
  assert.deepEqual((await readMembers()).find(record => record.id === member.id), member)
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readMembers(), originalMembers, 'undo removes the command-created contact')
  n++

  const rejection = await run(`(() => {
    const commands = window.jeeWeave.commands
    const id = 'mb1'
    const messages = ['contest,club,english', 'unknown'].map(objects => {
      try { commands.prepare('contacts.update', { id, objects }) }
      catch (error) { return error.message }
    })
    const draft = commands.prepare('contacts.update', { id, name: '先前姓名' })
    commands.confirm(commands.prepare('contacts.update', { id, name: '现在姓名' }).ticket)
    try { commands.confirm(draft.ticket) } catch (error) { messages.push(error.message) }
    return messages
  })()`)
  assert.match(rejection[0], /最多/)
  assert.match(rejection[1], /没有这个对象/)
  assert.match(rejection[2], /重新预览/)
  assert.deepEqual((await readMembers()).find(record => record.id === 'mb1'),
    { ...originalMembers.find(record => record.id === 'mb1'), name: '现在姓名' })
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readMembers(), originalMembers)
  n++

  w.setContentSize(390, 844)
  await pause()
  await click('.rail [data-nav="members"]')
  await click('[data-view="members"] [data-new-member]')
  await check(`(() => {
    const form = document.querySelector('#member-form')
    const save = document.querySelector('[data-member-save]').getBoundingClientRect()
    return form.scrollWidth <= form.clientWidth && save.left >= 0 && save.right <= innerWidth &&
      document.activeElement.id === 'm-name'
  })()`, 'narrow contact form fits the drawer and starts at the name field')
  await run(`document.querySelector('#m-name').value = '新联系人'`)
  await click('[data-member-save]')
  assert.equal((await readMembers()).length, originalMembers.length + 1, 'existing add button still saves a contact')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readMembers(), originalMembers)
  n++

  const askAssistant = async (value, keyboard = false) => {
    await run(`(() => {
      const input = document.querySelector('#assistant-input')
      input.value = ${JSON.stringify(value)}
      input.dispatchEvent(new Event('input', { bubbles: true }))
      if (${keyboard}) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      else document.querySelector('#assistant-form').requestSubmit()
    })()`)
    await pause()
  }

  // 从原群通知创建一份作业，再从表单、命令和助手修改同一记录。
  await click('.rail [data-nav="inbox"]')
  await run(`(() => {
    const data = jeeWeave.getState()
    data.inbox.unshift(...JWSeed.emptyState(true).inbox.filter(item => item.id.startsWith('homework-demo-')))
    return jeeWeave.importBackup(JSON.stringify({ app: 'jeeweave', version: 1, data })).ok
  })()`)
  const homeworkId = 'homework-homework-demo-original'
  const readHomework = () => run(`JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).blocks
    .find(row => row.id === '${homeworkId}') || null`)
  const submitHomework = async () => {
    await run(`document.querySelector('#homework-form').requestSubmit()`)
    await pause()
  }
  const originalNotice = '[data-inbox-item="homework-demo-original"]'
  const intakeRequest = '把这条群通知记成英语作业'
  await click('#btn-assistant')
  await click('[data-assistant-example]:not(#assistant-example)')
  await check(`document.querySelector('#assistant-input').value === '${intakeRequest}'`, 'intake example fills the request')
  await askAssistant(intakeRequest)
  await check(`document.querySelectorAll('[data-assistant-choice]').length >= 2 &&
    document.querySelector('#assistant-status').textContent.includes('请选择')`, 'without context assistant asks which group notice')
  const noticeChoice = await run(`[...document.querySelectorAll('[data-assistant-choice]')]
    .find(button => button.textContent.includes('示例通知：大学英语写作提纲')).dataset.assistantChoice`)
  await click('[data-assistant-choice="' + noticeChoice + '"]')
  await check(`document.querySelector('#drawer-title').textContent === '从群通知记作业' &&
    document.querySelector('#drawer-body').textContent.includes('示例通知：大学英语写作提纲') &&
    document.querySelector('#homework-date').value === '2026-11-13' &&
    document.querySelector('#homework-course').value === 'english' &&
    document.querySelector('#notice-time').value === ''`, 'original text, course and date are visible in the draft')
  assert.equal(await readHomework(), null)
  await click('[data-close-edit]')
  assert.equal(await readHomework(), null, 'cancel leaves the original notice unconverted')

  await click(originalNotice)
  await click('#btn-assistant')
  await askAssistant(intakeRequest, true)
  await check(`document.querySelector('#homework-title').value === '大学英语写作提纲'`, 'this notice uses the open inbox record')
  const failure = await run(`(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new Error('quota') }
    try { document.querySelector('#homework-form').requestSubmit() } finally { Storage.prototype.setItem = original }
    return document.querySelector('#homework-error').textContent
  })()`)
  assert.match(failure, /保存失败|quota/)
  assert.equal(await readHomework(), null)
  await check(`document.querySelector('#homework-title').value === '大学英语写作提纲'`, 'save failure keeps the draft')
  await submitHomework()
  const createdHomework = await readHomework()
  assert.equal(createdHomework.sourceNoticeId, 'homework-demo-original')
  assert.equal(createdHomework.allDayDeadline, true)
  await check(`document.querySelector('${originalNotice}').textContent.includes('已关联作业')`, 'the original notice links back to the new homework')
  await click('#undo-hint [data-undo]')
  assert.equal(await readHomework(), null)
  await check(`!document.querySelector('${originalNotice}').textContent.includes('已关联作业')`, 'undo keeps the source available')

  await click('#btn-assistant')
  await askAssistant('把「示例通知：大学英语写作提纲」这条群通知记成英语作业')
  await submitHomework()
  await click('[data-close-edit]')
  await click('#btn-assistant')
  await askAssistant('把「示例通知：大学英语写作提纲」这条群通知记成英语作业')
  await check(`document.querySelector('#assistant-status').textContent.includes('已经关联')`, 'the same notice cannot create a duplicate')
  assert.deepEqual(await readHomework(), createdHomework)
  await click('#dock-close')
  await click(originalNotice)
  await click('[data-task-open="' + homeworkId + '"]')
  await click('[data-homework-schedule]')
  await run(`document.querySelector('#homework-start').value = '18:00';
    document.querySelector('#homework-end').value = '18:30'`)
  await submitHomework()
  const originalHomework = await readHomework()
  assert.deepEqual(originalHomework.execution, { date: '2026-11-12', start: 1080, end: 1110 })
  assert.equal(originalHomework.sourceNoticeId, 'homework-demo-original')
  await click('[data-homework-edit]')
  await run(`document.querySelector('#homework-date').value = '2026-11-14'`)
  await submitHomework()
  await click('[data-homework-confirm]')
  assert.deepEqual(await readHomework(), { ...originalHomework, date: '2026-11-14', day: 5 })
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readHomework(), originalHomework)
  await click('#open-palette')
  await slash('/items.reschedule --id ' + homeworkId + ' --due 2026-11-17')
  await click('[data-command-confirm]')
  assert.deepEqual(await readHomework(), { ...originalHomework, date: '2026-11-17', day: 1 })
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readHomework(), originalHomework)
  n++

  await click('#btn-assistant')
  await check(`(() => {
    const form = document.querySelector('#assistant-form')
    const send = form.querySelector('button').getBoundingClientRect()
    return !document.querySelector('#dock').inert && form.scrollWidth <= form.clientWidth &&
      send.width >= 40 && send.left >= 0 && send.right <= innerWidth
  })()`, 'assistant input fits the 390px viewport')
  await click('#assistant-example')
  await check(`document.querySelector('#assistant-input').value === '把提交报名表草稿的截止改到下周一'`, 'example fills the request')
  await check(`document.querySelector('#drawer').classList.contains('is-open') &&
    document.querySelector('#drawer-title').textContent.includes('修改事项截止')`, 'example directly opens the command preview')
  await click('#drawer-close')
  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲的截止改到2026-02-30')
  await check(`document.querySelector('#assistant-status').textContent.includes('明确日期')`, 'invalid date shows recovery')
  await askAssistant('把不存在的作业的截止改到周五')
  await check(`document.querySelector('#assistant-status').textContent.includes('没有找到')`, 'missing record gives feedback')
  await askAssistant('把英语作业的截止改到下周五', true)
  await check(`document.querySelectorAll('[data-assistant-choice]').length === 2 &&
    document.querySelector('#assistant-status').textContent.includes('2026-11-20')`, 'ambiguous request asks before choosing')
  assert.deepEqual(await readHomework(), originalHomework)
  const selectedChoice = await run(`[...document.querySelectorAll('[data-assistant-choice]')]
    .find(button => button.textContent.includes('大学英语写作提纲')).dataset.assistantChoice`)
  await click('[data-assistant-choice="' + selectedChoice + '"]')
  await check(`document.querySelector('#drawer-body').textContent.includes('2026-11-13') &&
    document.querySelector('#drawer-body').textContent.includes('2026-11-20') &&
    document.querySelector('#dock').inert`, 'candidate opens date preview and closes the assistant')
  assert.deepEqual(await readHomework(), originalHomework)
  await click('[data-command-cancel]')
  assert.deepEqual(await readHomework(), originalHomework)

  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲的截止改到下周五')
  const writeCount = await run(`(() => {
    const original = Storage.prototype.setItem
    let count = 0
    Storage.prototype.setItem = function (key, value) {
      if (key === 'jeeweave.concept.workspace.v1') count++
      return original.call(this, key, value)
    }
    try { document.querySelector('[data-command-confirm]').click() } finally { Storage.prototype.setItem = original }
    return count
  })()`)
  assert.equal(writeCount, 1, 'assistant confirmation performs one workspace write')
  assert.deepEqual(await readHomework(), { ...originalHomework, date: '2026-11-20', day: 4 })
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readHomework(), originalHomework, 'one undo restores the original homework')
  n++

  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲的截止改到周日')
  await click('[data-feature-toggle="assistant"]')
  await check(`!document.querySelector('#drawer').classList.contains('is-open') &&
    !document.querySelector('[data-command-confirm]')`, 'disabling assistant discards its preview')
  assert.deepEqual(await readHomework(), originalHomework)
  await click('[data-feature-toggle="assistant"]')
  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲的截止改到周日')
  await check(`document.querySelector('#drawer-body').textContent.includes('2026-11-15') &&
    !!document.querySelector('[data-command-confirm]')`, 're-enabling allows a new preview')
  await click('[data-command-cancel]')

  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲安排在下周三晚上')
  await check(`document.querySelector('#assistant-status').textContent.includes('开始和结束时间')`, 'scheduling asks for a precise time range')
  await click('[data-assistant-example*="安排在下周三"]')
  await askAssistant('把大学英语写作提纲安排在下周三 19:00–19:30')
  await check(`document.querySelector('#drawer-body').textContent.includes('2026-11-18 19:00–19:30')`, 'assistant previews the resolved execution time')
  assert.deepEqual(await readHomework(), originalHomework)
  await click('[data-command-cancel]')
  assert.deepEqual(await readHomework(), originalHomework)
  await click('#btn-assistant')
  await askAssistant('把大学英语写作提纲安排在下周三 19:00–19:30')
  await click('[data-command-confirm]')
  assert.deepEqual(await readHomework(), { ...originalHomework, execution: { date: '2026-11-18', start: 1140, end: 1170 } })
  await click('[data-nav="calendar"]')
  await click('#cal-grid [data-cal-day="2026-11-18"]')
  await click('[data-cal-view="day"]')
  await check(`!!document.querySelector('#cal-dayview [data-cal-open="${homeworkId}"]')`, 'calendar opens the same homework from its execution slot')
  await click('#undo-hint [data-undo]')
  assert.deepEqual(await readHomework(), originalHomework)

  await click('.rail [data-nav="courses"]')
  const freePeriod = await run(`Array.from({ length: 10 }, (_, i) => i + 1)
    .find(n => !window.jeeWeave.getState().courses.some(c => c.day === 3 && c.start <= n && n <= c.end))`)
  await click('[data-new-course]')
  await run(`document.querySelector('#cname').value = '隔离课次开关测试';
    document.querySelector('#cday').value = '3';
    document.querySelector('#cstart').value = document.querySelector('#cend').value = '${freePeriod}'`)
  await click('[data-course-save]')
  await click('.rail [data-nav="calendar"]')
  await click('[data-cal-view="month"]')
  await click('#cal-grid [data-cal-day="2026-11-12"]')
  const checkCourseViews = async (visible, label) => {
    const title = '隔离课次开关测试'
    await click('.rail [data-nav="today"]')
    await check(`document.querySelector('#timeline-body').textContent.includes('${title}') === ${visible}`, label + ' / today')
    await click('.rail [data-nav="calendar"]')
    await click('[data-cal-view="week"]')
    await check(`document.querySelector('#cal-weekview').textContent.includes('${title}') === ${visible}`, label + ' / week')
    await click('[data-cal-view="day"]')
    await check(`document.querySelector('#cal-dayview').textContent.includes('${title}') === ${visible}`, label + ' / day')
  }
  await checkCourseViews(true, 'registered course appears')
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-toggle="courses"]')
  await checkCourseViews(false, 'closed course is excluded')
  assert.deepEqual(await readHomework(), originalHomework, 'course toggle preserves the homework and its object')
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-toggle="courses"]')
  await checkCourseViews(true, 'reopened course restores the existing record')
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-delete="courses"]')
  await checkCourseViews(false, 'deleted feature is excluded')
  await click('#undo-hint [data-undo]')
  await checkCourseViews(true, 'undo restores the course source')
  await click('.rail [data-nav="plugins"]')
  await click('[data-feature-toggle="courses"]')
  await click('[data-feature-reset]')
  await checkCourseViews(true, 'restoring defaults enables the same source')

  await click('.rail [data-nav="courses"]')
  await click('[data-new-course]')
  await run(`document.querySelector('#cname').value = '隔离双周课程';
    document.querySelector('#cday').value = '3';
    document.querySelector('#cstart').value = document.querySelector('#cend').value = '${freePeriod}'`)
  await click('[data-week-mode="even"]')
  await check(`document.querySelectorAll('#week-grid .is-on').length === 8`, 'even shortcut selects eight actual weeks')
  await click('#week-grid [data-week="14"]')
  await click('[data-course-save]')
  await check(`!document.querySelector('#course-error').hidden &&
    document.querySelector('#course-error').textContent.includes('隔离课次开关测试') &&
    !window.jeeWeave.getState().courses.some(c => c.name === '隔离双周课程')`, 'overlap requires confirmation before saving')
  await click('[data-course-save]')
  const evenId = await run(`window.jeeWeave.getState().courses.find(c => c.name === '隔离双周课程').id`)
  await check(`window.jeeWeave.getState().courses.find(c => c.id === '${evenId}').weeks.join(',') === '2,4,6,8,10,12,16'`, 'saved course preserves the gap at week 14')
  const chooseWeek = async week => {
    await run(`(() => { const s = document.querySelector('[data-week-pick]'); s.value = '${week}';
      s.dispatchEvent(new Event('change', { bubbles: true })); })()`)
    await pause()
  }
  const evenCard = '#tt-grid [data-course="' + evenId + '"]'
  await check(`!document.querySelector('${evenCard}')`, 'even course stays out of week 11')
  await chooseWeek(12)
  await check(`(() => {
    const card = document.querySelector('${evenCard}');
    const other = [...card.closest('.cg-group').querySelectorAll('.cg-course')].find(e => e.textContent.includes('隔离课次开关测试'));
    const a = card.getBoundingClientRect(), b = other.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && (a.right <= b.left || b.right <= a.left);
  })()`, 'same-start courses both render in separate lanes')
  await click('[data-course-view="day"]')
  await check(`['隔离双周课程','隔离课次开关测试'].every(t => document.querySelector('#tt-single').textContent.includes(t))`, 'both courses are also visible in the single-day view')
  await click('[data-course-view="week"]')
  await click(evenCard)
  await check(`document.querySelector('#week-grid [data-week="12"]').getAttribute('aria-pressed') === 'true' &&
    document.querySelector('#week-grid [data-week="14"]').getAttribute('aria-pressed') === 'false'`, 'editing preserves the exact saved selection')
  await click('[data-close-edit]')
  await chooseWeek(14)
  await check(`document.querySelector('[data-week-pick]').value === '14' && !document.querySelector('${evenCard}')`, 'direct jump respects an excluded week')

  assert.deepEqual(errors, [], 'no console errors')
  n++

  clearTimeout(timer)
  console.log(`command-host: ${n} checks passed`)
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
