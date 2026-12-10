const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const out = path.resolve(__dirname, '.tmp-expense-feedback')

if (!process.versions.electron) {
  let code = 1
  try {
    code = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
      stdio: 'inherit', windowsHide: true, timeout: 140000
    }).status ?? 1
  } finally {
    if (path.dirname(out) === path.resolve(__dirname)) fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(code)
}

const { app, BrowserWindow } = require('electron')
fs.mkdirSync(out, { recursive: true })
app.setPath('userData', path.join(out, 'profile'))
app.disableHardwareAcceleration()

let window
let checks = 0
const errors = []
const pause = (ms = 260) => new Promise(resolve => setTimeout(resolve, ms))
const run = code => window.webContents.executeJavaScript(code)
const check = async (code, label) => { assert.ok(await run(code), label); checks++ }
const click = async selector => {
  const point = await run(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (!node) return null
    node.scrollIntoView({block:'center'})
    const rect = node.getBoundingClientRect(), x=Math.round(rect.x+rect.width/2), y=Math.round(rect.y+rect.height/2)
    return {x,y,hit:node.contains(document.elementFromPoint(x,y))}
  })()`)
  assert.ok(point?.hit, `reachable ${selector}`)
  for (const type of ['mouseDown', 'mouseUp']) window.webContents.sendInputEvent({type, button:'left', clickCount:1, x:point.x, y:point.y})
  await pause()
}
const change = async (selector, value) => {
  await run(`(() => { const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));return true })()`)
  await pause()
}
const fillExpense = async code => {
  await run(`(() => {const f=document.querySelector('#record-form');${code};f.requestSubmit();return true})()`)
  await pause()
}
const csv = async text => {
  await run(`(() => {
    const input=document.querySelector('#expense-csv-file'), files=new DataTransfer()
    files.items.add(new File([${JSON.stringify(text)}],'test.csv',{type:'text/csv'}))
    input.files=files.files; input.dispatchEvent(new Event('change',{bubbles:true}));return true
  })()`)
  await pause()
}
const capture = async name => {
  if (process.argv.includes('--review')) {
    await run("document.querySelector('#main').scrollTop=0;true")
    await pause()
    fs.writeFileSync(path.join(out, name + '.png'), (await window.webContents.capturePage()).toPNG())
  }
}

app.whenReady().then(async () => {
  window = new BrowserWindow({ show:false, width:1440, height:930, useContentSize:true, webPreferences:{ sandbox:true, offscreen:true, backgroundThrottling:false } })
  window.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message) })
  await window.loadFile(path.resolve(__dirname, '../concept/index.html'))
  await pause()
  await check(`document.querySelector('#assistant').inert`, 'collapsed assistant starts outside the tab order')
  await click('.fn-rail [data-assistant-open]')
  await check(`(() => {const a=document.querySelector('#assistant'),main=document.querySelector('#main');return !a.inert&&a.getBoundingClientRect().left>=main.getBoundingClientRect().right})()`, 'assistant occupies its own desktop column')
  await click('[data-close-assistant]')
  await check(`document.querySelector('#assistant').inert&&document.querySelector('#assistant').getClientRects().length===0`, 'one click collapses an opened dock')
  await click('.fn-rail [data-assistant-open]')
  window.setContentSize(1024, 850)
  await pause()
  await check(`document.querySelector('#assistant').getBoundingClientRect().left>=document.querySelector('#main').getBoundingClientRect().right&&document.documentElement.scrollWidth===innerWidth`, '1024px desktop keeps the separate dock')
  await check(`[...document.querySelectorAll('.assist-modes button')].every(button=>getComputedStyle(button).whiteSpace==='nowrap'&&button.scrollWidth<=button.clientWidth+1)`, 'dock mode labels fit at 1024px')

  await click('[data-collection="tasks"]')
  await check(`document.querySelector('[data-record-done]').classList.contains('tl-check')&&document.querySelector('[data-tl-toggle]').classList.contains('tl-check')`, 'home and tasks share the round action')
  await check(`getComputedStyle(document.querySelector('[data-record-delete]')).color==='rgb(166, 38, 64)'`, 'delete action uses red')
  await click('[data-record-edit]')
  await run(`Promise.all(document.querySelector('#drawer-item').getAnimations().map(animation=>animation.finished)).then(()=>true)`)
  await check(`(() => {const b=document.querySelector('#drawer-item').getBoundingClientRect();return Math.abs(b.left+b.width/2-innerWidth/2)<2&&Math.abs(b.top+b.height/2-innerHeight/2)<2})()`, 'editing dialog is centered')
  await capture('item-editor-desktop')
  const picker = '#item-form select[name="kind"]'
  await check(`(() => {const s=document.querySelector('${picker}');return getComputedStyle(s).borderRadius==='6px'&&(!CSS.supports('appearance:base-select')||getComputedStyle(s,'::picker(select)').borderRadius==='6px')})()`, 'select face and supported picker have small radii')
  await click(picker)
  await check(`document.querySelector('${picker}').matches(':open')`, 'customizable select still opens')
  window.webContents.sendInputEvent({type:'keyDown', keyCode:'ArrowDown'})
  window.webContents.sendInputEvent({type:'keyUp', keyCode:'ArrowDown'})
  window.webContents.sendInputEvent({type:'keyDown', keyCode:'Enter'})
  window.webContents.sendInputEvent({type:'keyUp', keyCode:'Enter'})
  await pause()
  await check(`!document.querySelector('#drawer-item').hidden && !document.querySelector('${picker}').matches(':open')`, 'keyboard can choose an option and return to the editor')
  await click('#drawer-item [data-close]')

  window.setContentSize(1440, 930)
  await pause()
  await click('[data-collection="costs"]')
  await click('[data-record-new]')
  await check(`document.querySelector('#record-form').elements.expenseDate.value.length===10&&document.querySelector('#record-form').elements.expenseTime.value.length>=5`, 'manual entry starts with local date and time')
  const today = await run(`document.querySelector('#record-form').elements.expenseDate.value`)
  await check(`document.querySelector('#record-form').elements.expenseDate.required&&document.querySelector('#record-form').elements.category.options.length===5`, 'new expenses require a date and offer five main categories')
  await fillExpense(`f.elements.title.value='午间测试餐费';f.elements.amount.value='21.35';f.elements.category.value='餐饮';f.elements.expenseTime.value='12:20'`)
  await check(`document.querySelector('[data-expense-today] strong').textContent==='¥21.35'`, 'today includes exact manual amount')
  await check(`(() => {const entry=document.querySelector('#feature-page-costs .expense-entry');return entry.textContent.includes('12:20')&&entry.querySelector('use').getAttribute('href')==='#i-food'&&getComputedStyle(entry.querySelector('strong')).fontSize===getComputedStyle(entry.querySelector('h2')).fontSize})()`, 'expense shows time, category icon and aligned amount')
  await click('[data-expense-today]')
  await check(`document.querySelectorAll('#feature-page-costs .expense-entry').length===1`, 'today filter selects matching records')
  await run(`(()=>{const original=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{window.__expenseExport=blob;return original(blob)};HTMLAnchorElement.prototype.click=function(){window.__expenseExportName=this.download};return true})()`)
  await click('.record-page-more summary')
  await click('[data-export-expense-csv]')
  await check(`window.__expenseExport.text().then(payload=>window.__expenseExportName.endsWith('.csv')&&payload.includes('午间测试餐费')&&payload.includes('21.35')&&!payload.includes('节点板材料')&&payload.trim().split(/\\r?\\n/).length===2)`, 'CSV exports the exact current filter')
  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  const bill = [
    '微信支付账单明细',
    '交易时间,商品,金额(元),交易类型,收/支,当前状态,交易单号,备注',
    `${today} 08:10:03,"公交,早高峰",¥4.50,交通,支出,支付成功,TR1,"测试 ""备注"""`,
    `${today} 08:15:00,收入,1,餐饮,收入,支付成功,TR2,`,
    `${today} 10:00:00,退款项,10,餐饮,支出,已退款,TR3,`,
    '2026-02-30 18:00,错误日期,88,其他,支出,支付成功,TR4,'
  ].join('\r\n')
  await csv(bill)
  await check(`document.querySelector('#expense-csv-result').textContent.includes('1 笔可导入 · 0 笔重复 · 2 笔非有效支出 · 1 笔格式有误')&&document.querySelectorAll('#feature-page-costs .expense-entry').length===1`, 'preview parses quoted bill and skips income, refund and malformed date')
  await click('[data-expense-csv-save]')
  await check(`document.querySelector('[data-expense-today] strong').textContent==='¥25.85'&&document.querySelector('#feature-page-costs').textContent.includes('公交,早高峰')`, 'confirmed CSV updates today and the original list')
  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  await csv(bill)
  await check(`document.querySelector('[data-expense-csv-save]').disabled&&document.querySelector('#expense-csv-result').textContent.includes('1 笔重复')`, 'repeated import is detected')
  await csv('消费事项,金额,消费时间\n"未闭合,10,2026-11-18')
  await check(`document.querySelector('[data-expense-csv-save]').disabled&&document.querySelector('#expense-csv-result').textContent.includes('未闭合')`, 'malformed CSV replaces prior result')
  await click('#drawer-expense-import [data-close]')
  await click('.toast:last-child button')
  await check(`document.querySelector('[data-expense-today] strong').textContent==='¥21.35'`, 'import can be undone')
  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  await run(`(() => {
    const input=document.querySelector('#expense-csv-file'), files=new DataTransfer(), file=new File(['ignore'],'slow.csv')
    files.items.add(file);input.files=files.files
    Object.defineProperty(input,'files',{configurable:true,value:[{size:100,arrayBuffer:()=>new Promise(resolve=>{globalThis.finishSlowBill=resolve})}]})
    input.dispatchEvent(new Event('change',{bubbles:true}));delete input.files;return true
  })()`)
  await click('#drawer-expense-import [data-close]')
  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  await run(`finishSlowBill(new TextEncoder().encode(${JSON.stringify(bill)}).buffer);true`)
  await pause()
  await check(`document.querySelector('[data-expense-csv-save]').disabled&&!document.querySelector('#expense-csv-result').textContent`, 'late CSV result remains cancelled after reopening')
  await csv(bill)
  await click('[data-expense-csv-save]')
  await change('#expense-category','交通')
  await check(`document.querySelectorAll('#feature-page-costs .expense-entry').length===2&&!document.querySelector('#feature-page-costs .compact-record-list').textContent.includes('午间测试餐费')`, 'category filter matches seeded and imported expenses')
  await change('#expense-category','')
  await check(`!document.querySelector('#expense-period option[value="undated"]')&&document.querySelector('#feature-page-costs .compact-record-list').textContent.includes('未记消费时间')`, 'legacy amounts remain visible in the full list')
  await check(`(()=>{const groups=[...document.querySelectorAll('.expense-month-group')].map(group=>group.querySelector('h2').textContent);return groups.length>=2&&/\\d{4} 年 \\d{1,2} 月/.test(groups[0])&&groups.at(-1)==='未记日期'})()`, 'expense groups separate legacy undated entries after months')
  await change('#expense-period','custom')
  await change('#expense-from',today)
  await change('#expense-to',today)
  await check(`document.querySelectorAll('#feature-page-costs .expense-entry').length===2&&!document.querySelector('.expense-today time')`, 'custom range and date-free summary')
  await click('[data-expense-analysis]')
  await check(`document.body.dataset.page==='expense-analysis'&&document.querySelector('[data-panel="costs"]').hidden`, 'analysis opens its own page')
  const monthDays = new Date(Number(today.slice(0,4)), Number(today.slice(5,7)),0).getDate()
  for (const [bucket, bars] of [['week',7],['month',monthDays],['year',12]]) {
    await change('#expense-bucket',bucket)
    await check(`document.querySelectorAll('.expense-bars li').length===${bars}&&document.querySelectorAll('.expense-legend li').length>=2&&document.querySelector('.expense-average-line')&&document.querySelector('.expense-pie')`, `correct buckets, average and donut for ${bucket}`)
  }
  await change('#expense-bucket','month')
  await check(`!document.querySelector('.expense-amounts')&&document.querySelector('.expense-bars li[aria-label]')`, 'monthly chart exposes amounts without the repeated details section')
  await run(`const form=document.querySelector('#expense-settings-form');form.elements.budget.value='999.00';form.elements.threshold.value='20';form.requestSubmit();true`)
  await pause()
  await check(`document.querySelectorAll('.expense-calendar-day').length===${monthDays}&&[...document.querySelectorAll('.expense-calendar-day.over-limit')].some(day=>day.getAttribute('aria-label')==='${today} ¥25.85')`, 'daily calendar highlights a day above threshold')
  await click('[data-expense-back]')
  await check(`document.querySelector('[data-expense-budget] strong').textContent.startsWith('¥')&&document.querySelector('#expense-period').value==='custom'`, 'monthly budget returns to the list and retains filters')
  await capture('expense-list-desktop')
  await click('[data-expense-analysis]')
  await change('#expense-bucket','week')
  await capture('expense-desktop')
  for (const width of [768,390,320]) {
    window.setContentSize(width,844)
    await pause()
    await check(`(() => {const main=document.querySelector('#main');return document.documentElement.scrollWidth<=innerWidth&&main.scrollWidth<=main.clientWidth+1&&document.querySelector('#assistant').inert})()`, `expenses fit at ${width}px and closed assistant is inert`)
    if(width===390)await capture('expense-phone')
  }
  await click('.mobile-launch')
  await click('#drawer-mobile-menu [data-assistant-open]')
  await check(`!document.querySelector('#assistant').inert&&document.querySelector('#assistant').classList.contains('is-open')`, 'mobile assistant opens from the menu')
  await click('[data-close-assistant]')
  await check(`document.querySelector('#assistant').inert`, 'mobile assistant closes and leaves the tab order')
  await click('[data-expense-back]')
  await check(`(() => {const from=document.querySelector('#expense-from'),to=document.querySelector('#expense-to');return innerWidth===320&&from.clientWidth>=170&&Math.abs(from.clientWidth-to.clientWidth)<=1})()`, 'both custom dates are legible at 320px')
  await check(`(()=>{const menu=document.querySelector('.record-page-more summary'),values=[...document.querySelectorAll('.expense-today strong')];return getComputedStyle(menu).whiteSpace==='nowrap'&&menu.scrollWidth<=menu.clientWidth&&values.length===2&&getComputedStyle(values[0]).fontSize===getComputedStyle(values[1]).fontSize})()`, '320px menu stays on one line and both summary amounts match')
  await capture('expense-list-phone')
  await run(`(() => {const row=document.querySelector('#feature-page-costs .expense-entry');const target=row.querySelector('h2');for(const [type,x] of [['pointerdown',200],['pointerup',105]])target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:4,clientX:x,clientY:50}));return true})()`)
  await check(`document.querySelector('#feature-page-costs .expense-entry .record-more').open`, 'mobile swipe reveals the row actions')
  await capture('expense-swipe-phone')

  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  await csv([
    '--------------------支付宝账单明细列表--------------------',
    '交易时间,交易分类,交易对方,商品说明,收/支,金额（元）,交易状态,交易订单号,备注',
    '2026/11/08 08:05:09,教材,书店,教材账单测试,支出,"1,245.80",交易成功,AL1,'
  ].join('\n'))
  await check(`document.querySelector('#expense-csv-result').textContent.includes('¥1245.80')`, 'Alipay-style headers and thousands separator parse')
  await click('[data-expense-csv-save]')
  await window.webContents.session.flushStorageData()
  const reloaded = new Promise(resolve => window.webContents.once('did-finish-load', resolve))
  window.webContents.reload()
  await reloaded
  await pause()
  await click('.mobile-launch')
  await click('#drawer-mobile-menu [data-collection="costs"]')
  await check(`document.querySelector('#feature-page-costs').textContent.includes('教材账单测试')&&document.querySelector('#feature-page-costs').textContent.includes('2026-11-08 08:05:09')`, 'CSV records and seconds persist after reload')
  await check(`(()=>{const settings=JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).data.tools.expenseSettings;return settings.budgets['${today.slice(0,7)}']===99900&&settings.threshold===2000})()`, 'monthly budget and threshold persist after reload')
  await click('.record-page-more summary');await click('[data-open-expense-csv]')
  await csv(bill)
  await check(`document.querySelector('[data-expense-csv-save]').disabled&&document.querySelector('#expense-csv-result').textContent.includes('1 笔重复')`, 'deduplication key persists after reload')
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({checks:checks+1,errors:errors.length}))
  if (process.argv.includes('--review')) {
    console.log('Review images: ' + out)
    const stop = Date.now()+60000
    while (!fs.existsSync(path.join(out,'review.done')) && Date.now()<stop) await pause()
  }
  window.destroy()
  app.quit()
}).catch(error => {
  console.error(error, errors)
  window?.destroy()
  app.exit(1)
})
