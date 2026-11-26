if(!process.versions.electron){const fs=require('node:fs'),path=require('node:path'),out=path.resolve(__dirname,'.tmp-control-sizing');let code=1;try{code=require('node:child_process').spawnSync(require('electron'),[__filename,...process.argv.slice(2)],{stdio:'inherit',windowsHide:true,timeout:210000}).status??1}finally{if(out.startsWith(path.resolve(__dirname)+path.sep))fs.rmSync(out,{recursive:true,force:true,maxRetries:5,retryDelay:200})}process.exit(code)}
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),out=path.resolve(__dirname,'.tmp-control-sizing');fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(out,'profile'));app.disableHardwareAcceleration();let w,n=0;const errors=[],timer=setTimeout(()=>app.exit(1),200000)
app.whenReady().then(async()=>{
 w=new BrowserWindow({show:false,width:1440,height:950,useContentSize:true,webPreferences:{sandbox:true,offscreen:true,backgroundThrottling:false}});w.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message)})
 const run=async c=>{try{return await w.webContents.executeJavaScript(c)}catch(error){console.error('Operation:',c,errors);throw error}},pause=(ms=260)=>new Promise(r=>setTimeout(r,ms)),check=async(c,label)=>{assert.ok(await run(c),label);n++}
 const click=async selector=>{const p=await run(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)throw Error('missing '+${JSON.stringify(selector)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}})()`);assert.ok(p.hit,'reachable '+selector);w.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:p.x,y:p.y});w.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:p.x,y:p.y});await pause()}
 const submit=async(code)=>{await run(`(()=>{const f=document.querySelector('#project-editor-form');${code};f.requestSubmit();return true})()`);await pause()}
 const shot=async name=>{if(process.argv.includes('--capture'))fs.writeFileSync(path.join(out,name+'.png'),(await w.webContents.capturePage()).toPNG())}
 await w.loadFile(path.resolve(__dirname,'../concept/index.html'));await pause()

 const scan=async label=>{await check(`document.documentElement.scrollWidth<=innerWidth`,label+' no page overflow');await check(`[...document.querySelectorAll('.head-actions,.panel-head-actions,.feature-actions,.project-record-actions,.drawer-actions')].filter(e=>e.getClientRects().length).every(g=>[...g.children].filter(e=>e.tagName==='BUTTON'&&e.getClientRects().length).every(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right<=innerWidth+1&&r.height<=48}))`,label+' actions fit and stay compact')}
 const inline=async label=>{
   const rows=await run(`[...document.querySelectorAll('.inline-record-actions')].filter(e=>e.checkVisibility()).map(group=>{const row=group.closest('article,li'),copy=row.querySelector('.task-body,.record-entry-body,.inbox-body,label');return {name:copy.textContent.slice(0,34),outer:row.getBoundingClientRect().toJSON(),edge:group.getBoundingClientRect().toJSON(),body:copy.getBoundingClientRect().toJSON(),buttons:[...group.children].filter(e=>e.checkVisibility()).map(e=>e.getBoundingClientRect().toJSON())}})`)
   const bad=rows.find(({outer,edge,body,buttons})=>!(edge.right<=outer.right+1&&edge.left>=body.right-1&&edge.top<=body.bottom&&edge.bottom>=body.top&&buttons.every(button=>Math.abs((button.top+button.bottom)/2-(edge.top+edge.bottom)/2)<2)))
   assert.ok(rows.length&&!bad,label+' actions stay on the right in one row '+JSON.stringify(bad));n++
 }
 const timeline=async label=>check(`(()=>{const rows=[...document.querySelectorAll('#today-timeline .tl-card')].filter(e=>e.checkVisibility());return rows.length&&rows.every(row=>{const title=row.querySelector('.tl-main').getBoundingClientRect(),action=row.querySelector('.tl-alarm').getBoundingClientRect();return action.left>=title.right-1&&action.right<=row.getBoundingClientRect().right&&Math.abs((action.top+action.bottom-title.top-title.bottom)/2)<2&&action.width>=44})})()`,label+' timeline actions stay on the far right')
 const typeSignature=async(selectors,expected,label)=>{
   const groups=await run(`(${JSON.stringify(selectors)}).map(selector=>[...document.querySelectorAll(selector)].map(node=>{const style=getComputedStyle(node);return [style.fontFamily,style.fontSize,style.fontWeight,style.lineHeight,style.letterSpacing,style.color]}))`)
   const signature=groups[0][0]
   assert.ok(signature,label+' has a reference')
   assert.deepEqual(signature.slice(1,4),expected,label+' follows its role scale')
   for(const [i,group] of groups.entries()){
     assert.ok(group.length,label+' has '+selectors[i])
     for(const actual of group)assert.deepEqual(actual,signature,label+' matches '+selectors[i])
   }
   n++
 }
 const formType=async(width)=>{
   await typeSignature(['.capture-fields .field>span','#item-form .field>span','#course-form .field>span','.course-batch .feature-form>label','#drawer-attachments .field>span'],['11px','600','16.5px'],width+' field labels')
   await check(`(()=>{const tabs=[...document.querySelectorAll('#source-tabs .source-tab')],labels=[...document.querySelectorAll('.capture-fields .field>span')];const reference=getComputedStyle(tabs[0]);return tabs.length===5&&labels.length===2&&reference.fontSize==='12px'&&reference.fontWeight==='600'&&labels.every(node=>{const style=getComputedStyle(node);return style.fontFamily===reference.fontFamily&&style.fontSize==='11px'&&style.fontWeight==='600'})})()`,width+' field labels are smaller and lighter than the source tabs')
   await typeSignature(['#capture-help','#drawer-capture .drawer-note','#drawer-item .form-hint','#drawer-attachments .drawer-sub','.course-settings-pane .form-hint'],['12px','400','19.2px'],width+' form help')
 }
 const checkboxType=()=>run(`[...document.querySelectorAll('label:has(>input[type="checkbox"][id])')].map(label=>{const style=getComputedStyle(label);return [label.firstElementChild.id,style.fontFamily,style.fontSize,style.fontWeight,style.lineHeight,style.color]})`)
 const desktopCheckboxType=await checkboxType()
 await scan('desktop today');await shot('today-desktop');
 await check(`(()=>{const preview=document.querySelector('[data-today-inbox]');return preview&&getComputedStyle(preview.querySelector('small')).fontSize==='11px'&&getComputedStyle(document.querySelector('.top-search span')).fontSize==='12px'})()`,'today inbox notes and search hint are compact')
 const previewId=await run(`document.querySelector('[data-today-inbox]').dataset.todayInbox`)
 await click('[data-today-inbox]')
 await check(`document.body.dataset.page==='inbox'&&document.activeElement.dataset.inboxId===${JSON.stringify(previewId)}&&[...document.querySelectorAll('.inbox-record-actions button')].every(button=>button.clientWidth===28&&button.getAttribute('aria-label'))`,'preview opens the exact receipt and row actions have named icons')
 await click('.fn-rail [data-view="today"]')
 await timeline('desktop')
 await check(`(()=>{const button=document.querySelector('#today-overdue-jump');return !button.hidden&&button.textContent===document.querySelectorAll('#today-overdue [data-calendar-task]').length+' 件已逾期'})()`,'today shortcut reflects the overdue list')
 await click('#today-overdue-jump')
 await check(`document.activeElement===document.querySelector('#today-overdue h2')`,'overdue shortcut moves keyboard focus to the existing section')
 await click('.top-capture')
 await check(`document.body.dataset.page==='inbox'&&getComputedStyle(document.querySelector('#capture-title')).fontSize===getComputedStyle(document.querySelector('#item-title')).fontSize`,'capture belongs to the inbox and uses the shared drawer title size')
 await formType(1440)
 await shot('capture-desktop')
 await click('#drawer-capture [data-close]')
 await click('.fn-bottom [data-view="map"]');await shot('map-desktop')
 await click('.fn-rail [data-view="today"]')
 await check(`(()=>{const button=document.querySelector('#today-timeline [data-alarm]');button.focus();const id=button.dataset.alarm,on=button.getAttribute('aria-pressed');button.click();return document.activeElement.dataset.alarm===id&&document.activeElement.getAttribute('aria-pressed')!==on})()`,'activating a focused reminder updates state and retains focus')
 await click('[data-collection="notes"]');await scan('desktop notes');await shot('notes-desktop');
 await check(`(()=>{const card=document.querySelector('.note-preview'),copy=card.querySelector('.note-preview-body');return getComputedStyle(document.querySelector('#record-search'),'::placeholder').fontSize==='12px'&&card.querySelectorAll('[data-record-edit]').length===1&&copy.clientWidth>=card.clientWidth-26&&getComputedStyle(card.querySelector('footer')).borderTopWidth==='1px'})()`,'note body spans the card and project metadata has its own band')
 await click('[data-record-new]');await scan('desktop note editor');
 await typeSignature(['.capture-fields .field>span','#feature-page-notes .record-toolbar>label','#record-form .field>span'],['11px','600','16.5px'],'desktop capture, filters and record editor labels')
 await click('#drawer-record [data-close]');
 await click('[data-object="contest"]');await click('[data-tab="tasks"]');await scan('desktop object');
 w.setContentSize(390,844);await pause();await scan('phone object');await inline('phone project');await shot('object-phone');await check(`[...document.querySelectorAll('.task-body')].filter(e=>e.checkVisibility()).every(e=>e.getBoundingClientRect().width>=120)`,'phone object text has room next to inline actions');
 await click('[data-tab="costs"]')
 await check(`[...document.querySelectorAll('.project-expense-list .expense-entry')].every(row=>Math.abs(row.querySelector('.compact-amount').getBoundingClientRect().top-row.querySelector('h2').getBoundingClientRect().top)<2&&row.getBoundingClientRect().right<=innerWidth)`,'phone project expenses align like standalone expenses')
 await shot('expenses-phone')
 await click('.top-capture');await scan('phone capture');await shot('capture-phone')
 await formType(390)
 await check(`!document.querySelector('#capture-types').checkVisibility()`,'capture filters stay hidden before a draft')
 await click('#capture-run');await pause(1050)
 await check(`document.querySelector('#capture-types').checkVisibility()&&[...document.querySelectorAll('#capture-types button')].filter(node=>!node.hidden).length===3`,'only available types appear after generating a multi-type draft')
 await check(`['#capture-custom-type','#extract-list [data-extract-text]'].every(selector=>{const style=getComputedStyle(document.querySelector(selector));return style.fontSize==='13px'&&style.fontWeight==='400'})&&getComputedStyle(document.querySelector('#capture-custom')).fontSize==='16px'`,'phone shows the draft and capture dropdown at desktop size')
 const previewType=await run(`getComputedStyle(document.querySelector('[data-extract-text]')).fontSize`)
 w.webContents.debugger.attach('1.3')
 await w.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true})
 await click('[data-extract-text]')
 const focusedType=await run(`(()=>{const input=document.querySelector('[data-extract-text]');return [document.activeElement===input,input.matches(':focus'),getComputedStyle(input).fontSize]})()`)
 assert.deepEqual(focusedType,[true,true,'16px'],'tapping draft text focuses the phone input')
 const blurredType=await run(`(()=>{const input=document.querySelector('[data-extract-text]');input.blur();return getComputedStyle(input).fontSize})()`)
 w.webContents.debugger.detach()
 const editedType=[previewType,focusedType[2],blurredType]
 assert.deepEqual(editedType,['13px','16px','13px'],'only the focused draft field uses the phone typing size');n++
 assert.deepEqual((await checkboxType()).filter(([id])=>desktopCheckboxType.some(([desktopId])=>desktopId===id)),desktopCheckboxType,'checkbox label typography matches the desktop');n++
 await run(`document.querySelector('#capture-types').scrollIntoView({block:'center'});true`);await pause();await shot('capture-draft-phone')
 await click('#drawer-capture [data-close]')
 await click('.mobile-launch');await check(`!document.querySelector('#mobile-menu-content [data-open="capture"]')`,'capture has no independent mobile entry')
 await click('#drawer-mobile-menu [data-view="map"]');await scan('phone map');await shot('map-phone')
 await click('.mobile-launch');await click('#drawer-mobile-menu [data-collection="members"]');await scan('phone contacts');await shot('contacts-phone')
 await click('.mobile-launch');await click('#drawer-mobile-menu [data-collection="files"]');await scan('phone attachments');await shot('files-phone')
 await click('.mobile-launch');await scan('phone navigation');await shot('menu-phone');await click('#drawer-mobile-menu [data-collection="notes"]');await click('[data-record-new]');await scan('phone note editor');await check(`(()=>{const buttons=[...document.querySelectorAll('#record-form .drawer-actions>button')];return Math.abs(buttons[0].getBoundingClientRect().height-buttons[1].getBoundingClientRect().height)<1&&Math.abs(buttons[0].getBoundingClientRect().width-buttons[1].getBoundingClientRect().width)<1})()`,'cancel and save align equally');await shot('editor-phone');await check(`[...document.querySelectorAll('input,textarea,select')].filter(e=>e.getClientRects().length).every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)`,'phone text inputs remain readable');await click('#drawer-record [data-close]');
 for(const width of [320,768]){
   w.setContentSize(width,844);await pause()
   await check(`(()=>{const main=document.querySelector('#main').getBoundingClientRect(),quick=document.querySelector('.mobile-launch').getBoundingClientRect();return quick.top>=main.bottom-1&&quick.bottom<=innerHeight+1})()`,width+' menu trigger leaves the full scrollable area clickable')
   await click('.mobile-launch');await click('#drawer-mobile-menu [data-view="today"]');await timeline(width);if(width===320){await check(`[...document.querySelectorAll('#today-timeline .task-title-text')].filter(node=>node.checkVisibility()).every(node=>getComputedStyle(node).whiteSpace==='normal'&&node.closest('.tl-main').clientWidth>=74&&node.scrollWidth<=node.clientWidth+1)`,'320px timeline titles have room to wrap');await shot('today-small');await click('#today-overdue-jump');await check(`document.activeElement===document.querySelector('#today-overdue h2')&&document.documentElement.scrollWidth<=innerWidth`,'320px overdue entry remains reachable');await click('.top-capture');await formType(320);await scan('320px capture');await shot('capture-small');await click('#drawer-capture [data-close]')}
   await click('.mobile-launch');await click('#drawer-mobile-menu [data-view="inbox"]');await inline(width+' inbox')
   await click('.mobile-launch');await click('#drawer-mobile-menu [data-collection="tasks"]');await scan(width+' tasks');await inline(width+' tasks');if(width===320)await shot('tasks-small')
   await click('[data-record-new]');await scan(width+' item editor');await click('#drawer-item [data-close]')
   await click('.mobile-launch');await click('#drawer-mobile-menu [data-view="courses"]');await scan(width+' courses');if(width===320)await shot('courses-small')
 }
 w.setContentSize(320,700);await pause()
 await click('.mobile-launch');await click('#drawer-mobile-menu [data-view="objects"]')
 await click('[data-panel="objects"] [data-project-new]')
 const longName='对象名称和右侧条目计数的窄屏测试'
 await submit(`f.elements.projectName.value=${JSON.stringify(longName)};f.elements.projectType.value='自定义项目类别宽度测试';f.elements.projectDescription.value='较长的描述内容用于检查对象列表中的图标、标题和右侧计数是否挤出边界'`)
 await click('.mobile-launch');await click('#drawer-mobile-menu [data-view="objects"]')
 await check(`(()=>{const card=[...document.querySelectorAll('#object-grid .object-card')].find(el=>el.textContent.includes(${JSON.stringify(longName)}));const outer=card.getBoundingClientRect(),count=card.querySelector('.object-count').getBoundingClientRect();return count.right<=outer.right&&count.width>=40&&outer.right<=innerWidth})()`,'long object fields and count fit at 320px')
 const objectId=await run(`[...document.querySelectorAll('#object-grid .object-card')].find(el=>el.textContent.includes(${JSON.stringify(longName)})).dataset.object`)
 await click('#object-grid [data-object="'+objectId+'"]')
 await check(`document.querySelector('#obj-title').textContent===${JSON.stringify(longName)}&&document.querySelector('#main').scrollWidth<=document.querySelector('#main').clientWidth+1`,'selected long object stays inside the workspace')
 await shot('selected-object-small')
 assert.deepEqual(errors,[]);console.log(JSON.stringify({checks:++n,errors:errors.length}));
 if(process.argv.includes('--review')){console.log('Review images: '+out);await new Promise(resolve=>{const start=Date.now(),id=setInterval(()=>{if(fs.existsSync(path.join(out,'review.done'))||Date.now()-start>60000){clearInterval(id);resolve()}},250)})}
 clearTimeout(timer);w.destroy();app.quit();
}).catch(e=>{console.error(e);clearTimeout(timer);if(w)w.destroy();app.exit(1)});
