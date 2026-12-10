if(!process.versions.electron){const fs=require('node:fs'),path=require('node:path'),out=path.resolve(__dirname,'.tmp-interactions');let code=1;try{code=require('node:child_process').spawnSync(require('electron'),[__filename],{stdio:'inherit',timeout:40000,windowsHide:true}).status??1}finally{if(out.startsWith(path.resolve(__dirname)+path.sep))fs.rmSync(out,{recursive:true,force:true,maxRetries:5,retryDelay:200})}process.exit(code)}
const{app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const out=path.resolve(__dirname,'.tmp-interactions');fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(out,'profile'));app.disableHardwareAcceleration();let w,n=0;const t=setTimeout(()=>app.exit(1),30000);app.whenReady().then(async()=>{w=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{sandbox:true,offscreen:true,backgroundThrottling:false}});const errors=[];w.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message)});const run=c=>w.webContents.executeJavaScript(c),click=s=>run(`document.querySelector(${JSON.stringify(s)}).click();true`),pause=ms=>new Promise(r=>setTimeout(r,ms||320)),check=async(c,label)=>{assert.ok(await run(c),label);n++};await w.loadFile(path.resolve(__dirname,'../concept/index.html'));
await check(`getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()!==''
  &&getComputedStyle(document.documentElement).getPropertyValue('--text-label').trim()==='11px'
  &&getComputedStyle(document.querySelector('.fn-rail .fn-text')).fontSize==='11px'`,'shared style tokens are loaded and the rail meets the 11px floor');
for(const width of [1440,1024,390]){w.setSize(width,850);await pause();await run(`document.querySelector('.top-capture').focus();document.querySelector('.top-capture').click();true`);await pause();await check(`!document.querySelector('#drawer-capture').hidden`,'capture visible');await click('#drawer-capture [data-close]');await click('.top-capture');await pause();await check(`!document.querySelector('#drawer-capture').hidden&&document.querySelector('#drawer-capture').classList.contains('is-open')`,'reopen survives old close');await run(`(()=>{const s=document.createElement('select');s.id='last-test';s.innerHTML='<option>test</option>';document.querySelector('#drawer-capture').append(s);s.focus();s.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));return true})()`);await check(`document.activeElement.id!=='last-test'`,'select focus trapped');await run(`document.querySelector('#last-test').remove();true`);await click('#drawer-capture [data-close]');await pause();await check(`document.activeElement===document.querySelector('.top-capture')`,'return focus');await run(`document.querySelector('.top-capture').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true`);await pause();await check(`document.activeElement===document.querySelector('.top-capture')&&!document.body.classList.contains('is-locked')`,'no delayed focus theft');await check(`document.documentElement.scrollWidth<=innerWidth`,'no overflow')}
await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'/',isComposing:true,bubbles:true}));true`);await check(`document.querySelector('#palette').hidden`,'IME does not open command');
await click('.top-capture');await pause();await click('#capture-run');await click('[data-source="email"]');await pause(1050);await check(`document.querySelector('#extract').hidden&&!document.querySelector('#capture-run').disabled`,'source switch cancels previous extraction');await click('#capture-run');await click('#drawer-capture [data-close]');await click('.top-capture');await pause(1050);await check(`document.querySelector('#extract').hidden`,'closed extraction cannot appear after reopening');await click('#capture-run');await pause(1050);await check(`!document.querySelector('#extract').hidden`,'fresh extraction still succeeds');await click('#drawer-capture [data-close]');
await click('.top-capture');await click('[data-source="chat"]');await click('#capture-run');await pause(1050);
await click('#capture-types [data-type="note"]');
await check(`document.querySelectorAll('[data-extract-index]').length===1&&document.querySelector('#extract-count').textContent==='2'&&document.querySelector('#extract-selected').textContent==='已选 2 条'`,'filtering does not change the total or selection');
await click('[data-extract-index="1"]');
await check(`document.querySelector('#extract-selected').textContent==='已选 1 条'`,'unchecking a filtered row updates the selection');
await click('#capture-types [data-type="all"]');
await check(`document.querySelector('[data-extract-index="0"]').checked&&!document.querySelector('[data-extract-index="1"]').checked`,'switching filters preserves exact selections');
await click('#capture-accept');
await check(`(()=>{const rows=JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).data.inbox.filter(record=>record.id.startsWith('cap-'));return rows.length===1&&rows[0].type==='task'})()`,'confirmation includes only the checked drafts');
await click('.toast-action:not([disabled])');
const editPhotoDraft=async text=>{await click('.top-capture');await click('[data-source="photo"]');await click('#capture-run');await pause(1050);await run(`(()=>{const draft=document.querySelector('[data-extract-text="1"]');draft.value=${JSON.stringify(text)};draft.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);await click('#capture-accept');};
await editPhotoDraft('材料费49.75元/队');
await check(`(()=>{const data=JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).data;return data.objects.contest.costs.some(cost=>cost.name==='材料费'&&cost.amount===49.75)&&data.inbox.some(entry=>entry.text==='材料费49.75元/队'&&entry.meta.includes('¥49.75')&&entry.sourceText.includes('50 元'))})()`,'edited photo amount is saved in cents and preserves the original source');
await click('.toast-action:not([disabled])');
await editPhotoDraft('材料费尚未公布');
await check(`(()=>{const data=JSON.parse(localStorage.getItem('jeeweave.concept.workspace.v1')).data;return !data.objects.contest.costs.some(cost=>cost.meta==='来自拍照整理')&&data.inbox.some(entry=>entry.text==='材料费尚未公布'&&entry.meta.includes('金额待核对'))})()`,'photo draft without a valid amount stays in the inbox without adding a cost');
await click('.toast-action:not([disabled])');
await run(`document.querySelector('[data-assistant-prompt]').click();true`);
await check(`!!document.querySelector('#chat .proposal')&&!document.querySelector('#chat .typing')`,'local assistant creates draft immediately');
await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true`);
await click('[data-open-account]');await pause();await run(`document.querySelector('[data-acct-login-form]').requestSubmit();true`);
await check(`!!document.querySelector('[data-acct-logout]')&&document.querySelector('#sync-label').textContent.includes('已同步')`,'demo login completes without artificial delay');
await click('[data-acct-tab="devices"]');await click('#acct-sync-now');
await check(`document.querySelector('#toast-region').textContent.includes('同步完成')`,'demo sync completes immediately');
await click('[data-acct-logout]');await check(`document.querySelector('#sync-label').textContent==='未登录'`,'logout resets the demo');
await click('[data-account-close]');await pause();
await click('[data-view="today"]');
const edge=await run(`(()=>{const row=document.querySelector('.tl-card:has([data-item-open])');row.scrollIntoView({block:'center'});const r=row.getBoundingClientRect();return {x:Math.round(r.left+2),y:Math.round(r.top+r.height/2)}})()`);
await pause();
w.webContents.debugger.attach('1.3');
for(const type of ['mousePressed','mouseReleased'])await w.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...edge});
await check(`!document.querySelector('#drawer-item').hidden`,'timeline row edge opens the item');
await click('#drawer-item [data-close]');await pause();
await click('[data-view="calendar"]');await click('[data-cal-mode="month"]');
for(const [key,code,value] of [['Enter','Enter',13],[' ','Space',32]]){
  await run(`document.querySelector('.cal-date:not(.is-selected)').focus();true`);
  for(const type of (value===13?['rawKeyDown','char','keyUp']:['rawKeyDown','keyUp'])){
    await w.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:value,...(type==='char'?{text:'\r',unmodifiedText:'\r'}:{})});
  }
  await check(`document.activeElement.matches('.cal-date.is-selected')`,'selecting a date with '+code+' restores focus');
}
w.webContents.debugger.detach();
w.setContentSize(390,844);await pause();
await click('.fn-rail [data-open="settings"]');
for(let i=0;i<3;i++)await click('[data-system-action="advance-clock"]');
await check(`document.querySelector('#timeline-note').textContent.includes('16:02')&&!document.querySelector('#system-reminder').hidden`,'demo clock updates timeline and fires reminder');
await click('#install-app');
await check(`(()=>{const items=[...document.querySelectorAll('.notice-stack > *')].filter(e=>e.checkVisibility()).map(e=>e.getBoundingClientRect()).sort((a,b)=>a.top-b.top);return items.length>=2&&items.slice(1).every((rect,i)=>rect.top>=items[i].bottom)})()`,'mobile notices occupy different rows');
await w.loadFile(path.resolve(__dirname,'../demo/index.html'));await run(`document.querySelector('[data-open-item]').focus();document.querySelector('[data-open-item]').click();true`);await click('[data-drawer-close]');await click('[data-open-item]');await pause(400);await check(`!document.querySelector('[data-drawer-overlay]').hidden`,'explainer reopen keeps backdrop');await click('[data-drawer-close]');await pause();await check(`document.activeElement.matches('[data-open-item]')`,'explainer restores focus');assert.deepEqual(errors,[]);n++;console.log(JSON.stringify({checks:n,errors:errors.length}));clearTimeout(t);w.destroy();app.quit()}).catch(e=>{console.error(e);clearTimeout(t);if(w)w.destroy();app.exit(1)})
