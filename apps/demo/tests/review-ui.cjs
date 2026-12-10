// Run with node so cleanup happens only after Electron and its profile handles exit.
if (!process.versions.electron) {
  const path = require('node:path'), fs = require('node:fs')
  const output = path.resolve(__dirname, '.tmp-review')
  let status = 1
  try {
    const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { stdio: 'inherit', timeout: 60000, windowsHide: true })
    if (result.error) console.error(result.error.message)
    status = result.status ?? 1
  } finally {
    if (output.startsWith(path.resolve(__dirname) + path.sep)) fs.rmSync(output, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(status)
}
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const out = path.resolve(__dirname, '.tmp-review')
const capture = process.argv.includes('--capture')
fs.mkdirSync(out, { recursive:true }); app.setPath('userData', path.join(out,'profile'));app.disableHardwareAcceleration()
let win, checks=0
const timer=setTimeout(()=>{ console.error('UI timeout');if(win)win.destroy();app.exit(1) },45000)
app.whenReady().then(async()=>{
  win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{offscreen:true,sandbox:true,backgroundThrottling:false}})
  const errors=[];win.webContents.on('console-message',e=>{if(e.level==='error'){errors.push(e.message);console.error(e.message)}})
  await win.loadFile(path.resolve(__dirname,'../archive/next/index.html'))
  const run=code=>win.webContents.executeJavaScript(code)
  const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click();true`)
  const check=async(code,label)=>{assert.ok(await run(code),label);checks++}
  const pause=()=>new Promise(r=>setTimeout(r,260))
  const shot=async(name)=>{if(capture){await pause();fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG())}}
  await check(`document.body.classList.contains('assist-dock-closed')`,'assistant collapsed by default')
  await check(`!!document.querySelector('[data-demo-start]')`,'scenario visible')
  await shot('wide')
  const initialInboxCount=await run(`document.querySelector('#inbox-count').textContent`)
  await click('[data-demo-start]');await pause()
  await check(`document.querySelector('#drawer-capture').classList.contains('is-open')`,'guide opens capture '+await run(`JSON.stringify({hidden:document.querySelector('#drawer-capture').hidden,cls:document.querySelector('#drawer-capture').className})`))
  await click('#capture-run');await new Promise(r=>setTimeout(r,1600))
  await check(`!document.querySelector('#extract').hidden`,'extraction preview shown')
  await click('#capture-accept');await pause()
  await check(`!document.querySelector('#drawer-capture').classList.contains('is-open')`,'draft accepted')
  await click('.toast-region button');await pause()
  assert.equal(await run(`document.querySelector('#inbox-count').textContent`),initialInboxCount);checks++
  await click('[data-demo-start]');await pause()
  await run(`(()=>{const i=document.querySelector('#capture-text');i.value='周五12:00前提交报名表，带队员名单；材料费50元。';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await click('#capture-run')
  await check(`document.querySelectorAll('#extract-list li').length===3`,'free input makes three drafts')
  await check(`document.querySelector('#extract-list').textContent.includes('核对原文依据')`,'evidence available')
  await shot('capture-local')
  await run(`(()=>{const i=document.querySelector('#capture-text');i.value='明天打印实验报告';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await check(`document.querySelector('#extract').hidden`,'edited source invalidates draft')
  await click('#capture-run');await click('#capture-accept');await pause()
  await check(`document.querySelector('[data-inbox-id]').parentElement.textContent.includes('明天打印实验报告')`,'custom content committed')
  await check(`document.querySelector('[data-inbox-id]').parentElement.textContent.includes('本地规则整理')`,'original retained')
  await click('.toast-region .toast:last-child button');await pause()
  assert.equal(await run(`document.querySelector('#inbox-count').textContent`),initialInboxCount);checks++
  // Malformed backup must show an error, not touch current items.
  const before=await run(`document.querySelector('#inbox-count').textContent`)
  await run(`(()=>{const i=document.querySelector('#backup-file'),dt=new DataTransfer();dt.items.add(new File([JSON.stringify({format:'jeeweave-concept-backup',version:1,data:{blocks:[],objects:{contest:{notes:[]}}}})],'bad.json',{type:'application/json'}));i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
  await pause();await check(`!!document.querySelector('#import-body .form-error')`,'invalid backup reported')
  assert.equal(await run(`document.querySelector('#inbox-count').textContent`),before);checks++
  await click('#drawer-import [data-close]');await pause()
  await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'n',bubbles:true}));true`)
  await run(`(()=>{const i=document.querySelector('#quick-add-input');i.value='2月31日 交作业';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await check(`document.querySelector('#quick-add-preview').classList.contains('is-error')`,'invalid date visible')
  await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true`)
  for (const width of [1024,1023,390]) {
    win.setSize(width,width===390?780:820);await pause()
    await check(`document.documentElement.scrollWidth<=innerWidth`,'no horizontal overflow '+width)
    if(width<1024){
      await click('.mobile-nav [data-open="more"]');await pause()
      await check(`document.querySelector('#drawer-more').classList.contains('is-open')`,'more opens '+width)
      await check(`['notes','plugins','settings'].every(n=>document.querySelector('#drawer-more [data-open="'+n+'"]'))`,'all compact tools present '+width)
      await shot('more-'+width)
      await click('#drawer-more [data-open="settings"]');await pause()
    }else {await click('.fn-rail [data-open="settings"]');await pause()}
    await click('[data-theme-choice="paper"]');await pause()
    await check(`document.body.classList.contains('theme-paper')`,'paper theme '+width)
    await click('#drawer-settings [data-close]');await pause()
    await check(`document.documentElement.scrollWidth<=innerWidth`,'paper no overflow '+width)
    await shot('paper-'+width)
    if(width<1024){
      await click('.mobile-nav [data-open="more"]');await pause();await click('#drawer-more [data-interface-jump="mail"]');await pause()
      await check(`document.querySelector('#drawer-capture').classList.contains('is-open')`,'mail reachable '+width)
      // Last actual focusable is allowed to trap focus even for selects/textareas.
      await run(`(()=>{const s=document.createElement('select');s.id='review-last-select';s.innerHTML='<option>test</option>';document.querySelector('#drawer-capture').append(s);s.focus();s.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));return true})()`)
      await check(`document.activeElement.id!=='review-last-select'`,'select focus trapped '+width)
      await run(`document.querySelector('#review-last-select').remove();true`)
      await click('#drawer-capture [data-close]');await pause()
      await click('.mobile-nav [data-open="more"]');await pause();await click('#drawer-more [data-assistant-open]');await pause()
      await check(`document.querySelector('#assistant').classList.contains('is-open') && !document.querySelector('#drawer-more').classList.contains('is-open')`,'assistant replaces more '+width)
      await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true`);await pause()
      await click('.mobile-nav [data-open="more"]');await pause();await click('#drawer-more [data-view="map"]');await pause()
      await check(`!document.querySelector('[data-panel="map"]').hidden && !document.querySelector('#drawer-more').classList.contains('is-open')`,'map reachable '+width)
      await click('.mobile-nav [data-view="today"]')
      await click('.mobile-nav [data-open="more"]');await pause();await click('#drawer-more [data-open="settings"]');await pause()
    }else {await click('.fn-rail [data-open="settings"]');await pause()}
    await click('[data-theme-choice="classic"]');await click('#drawer-settings [data-close]');await pause()
  }
  assert.deepEqual(errors,[]);checks++
  console.log(JSON.stringify({checks,errors:errors.length,capture}));clearTimeout(timer);win.destroy();app.quit()
}).catch(error=>{console.error(error);clearTimeout(timer);if(win)win.destroy();app.exit(1)})


