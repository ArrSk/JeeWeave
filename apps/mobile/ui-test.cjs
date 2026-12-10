const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.resolve(process.env.JEEWEAVE_UI_TEST_OUTPUT || '');
const testBase = path.resolve(__dirname, '.cache/test-runs');
if (!process.env.JEEWEAVE_UI_TEST_OUTPUT || path.dirname(output) !== testBase || !path.basename(output).startsWith('ui-')) {
  console.error('Run node apps/mobile/test-ui.mjs so test profiles are automatically removed.');app.exit(1);
}
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, `profile-${Date.now()}`)); app.disableHardwareAcceleration();
const timer = setTimeout(() => app.exit(1), 110000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width:390, height:844, show:false, webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true,session:session.fromPartition('mobile-'+Date.now())} });
  const errors=[];win.webContents.on('console-message',e=>{if(e.level==='error'){console.error('Renderer:',e.message);errors.push(e.message);}});
  const source = new BrowserWindow({width:390,height:844,show:false,webPreferences:{offscreen:true,sandbox:true,contextIsolation:true}});
  const html='<h1>学生课表</h1><table><tr><th>节次</th><th>星期一</th><th>星期二</th></tr><tr><td>1</td><td rowspan="2"><div class="timetable_con"><span class="title">Android程序设计</span><span title="教师">测试教师</span><span title="教室">计算机楼201</span><span title="节/周">(1-2节)1-15周(单)</span></div></td><td></td></tr><tr><td>2</td><td><div class="timetable_con"><span class="title">Android英语</span><span title="节/周">(2节)2-16周(双)</span></div></td></tr></table>';
  await source.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
  const captured=JSON.parse(await source.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname,'dist/portal-reader.js'),'utf8')));
  assert.equal(captured.ok,true);assert.equal(captured.cards.length,2);source.destroy();
  const run = async code => {
    try { return await win.webContents.executeJavaScript(code); }
    catch (error) { throw Error('Mobile test browser expression failed: ' + code.slice(0, 180), { cause: error }); }
  }, click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click();true`);
  const wait=()=>new Promise(r=>setTimeout(r,180));
  const checkWidth=async()=>assert.ok(await run('document.documentElement.scrollWidth<=innerWidth'),JSON.stringify(await run('({width:innerWidth,scroll:document.documentElement.scrollWidth})')));
  const capture=async name=>{if(process.env.JEEWEAVE_SKIP_SHOTS==='1')return;await wait();for(let i=0;i<3;i++){try{fs.writeFileSync(path.join(output,name),(await win.webContents.capturePage()).toPNG());return;}catch(e){if(!e.message.includes('UnknownVizError')||i===2)throw e;await wait();}}};
  if(process.env.JEEWEAVE_MOBILE_URL) await win.loadURL(process.env.JEEWEAVE_MOBILE_URL);
  else await win.loadFile(path.join(process.env.JEEWEAVE_MOBILE_ASSETS || path.join(__dirname,'dist'),'apps/desktop/prototype.html'));
  for(let i=0;i<100;i++){if(await run('document.documentElement.dataset.mobileReady==="true"'))break;await new Promise(r=>setTimeout(r,50));}
  assert.equal(await run('document.querySelector(".main").dataset.activeView'),'today',JSON.stringify({errors,body:await run('document.body.textContent.slice(-1400)')}));
  assert.equal(await run('document.querySelector(".sidebar").inert'),true);
  assert.ok(await run(`(()=>{const button=document.querySelector('#mobile-quick-note'),r=button.getBoundingClientRect();return r.height>=44&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===button;})()`),JSON.stringify(await run(`(()=>{const b=document.querySelector('#mobile-quick-note'),r=b.getBoundingClientRect();return {message:'Quick entry must be visible and hit-testable',rect:r.toJSON(),height:innerHeight,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,160),open:[...document.querySelectorAll('dialog[open]')].map(x=>x.id),bodyHeight:document.body.getBoundingClientRect().height};})()`)));
  assert.equal(await run('getComputedStyle(document.querySelector("#mobile-primary-action span")).position'),'absolute','Phone primary action uses a symbol with accessible name');
  await run('window.realMobileAssistant=window.jeeWeaveDesktop.assistant;true');
  await click('#desktop-assistant-open');
  assert.equal(await run('document.querySelector("#desktop-assistant-dialog").open'),true);
  if(process.env.JEEWEAVE_ASSISTANT_REVIEW==='1'){await capture('assistant-input.png');console.log('Assistant screenshot ready');await new Promise(resolve=>setTimeout(resolve,25000));}

  await run('jeeWeaveMobileBack();true');
  await run('window.jeeWeaveDesktop.assistant=async(action)=>action==="parse"?({ok:true,intent:({action:"item",title:"助手隔离事项"}),tokens:25}):({ok:true,rows:[]});true');
  await click('#desktop-assistant-open');
  await run('document.querySelector("#desktop-assistant-input").value="添加一件事";true');
  await click('[data-send]');await wait();
  await click('[data-confirm]');await wait();
  assert.ok(await run('(async()=>JSON.stringify((await jeeWeaveDesktop.readWorkspace()).workspace).includes("助手隔离事项"))()'),'Assistant writes through existing item service');
  await run('jeeWeaveMobileBack();true');
  await run('window.jeeWeaveDesktop.assistant=async(action)=>action==="parse"?({ok:true,intent:({action:"event",title:"助手区间会议",date:"2026-11-01",time:"14:00",endTime:"15:00"}),tokens:35}):({ok:true,rows:[]});true');
  await click('#desktop-assistant-open');await run('document.querySelector("#desktop-assistant-input").value="明天下午开会";true');await click('[data-send]');await wait();await click('[data-confirm]');await wait();
  assert.ok(await run('(async()=>JSON.stringify((await jeeWeaveDesktop.readWorkspace()).workspace).includes("2026-11-01T15:00:00+08:00"))()'),'Assistant event preserves interval instead of treating it as a deadline');await run('jeeWeaveMobileBack();true');
  await run('window.jeeWeaveDesktop.assistant=async(action)=>action==="parse"?({ok:true,intent:({action:"note",title:"助手隔离笔记"}),tokens:20}):({ok:true,rows:[]});true');
  await click('#desktop-assistant-open');await run('document.querySelector("#desktop-assistant-input").value="记一笔";true');await click('[data-send]');await wait();await click('[data-confirm]');await wait();
  assert.ok(await run('(async()=>JSON.stringify((await jeeWeaveDesktop.readWorkspace()).workspace).includes("助手隔离笔记"))()'),'Assistant note uses original draft and publish lifecycle');await run('jeeWeaveMobileBack();true');
  await run('window.jeeWeaveDesktop.assistant=window.realMobileAssistant;true');
  await click('#desktop-assistant-open');await run('document.querySelector("#desktop-assistant-input").value="今天静默提示：记得带水";true');
  await click('[data-send]');await click('[data-confirm]');await wait();await run('jeeWeaveMobileBack();true');
  await click('.mobile-quickbar [data-view="today"]');
  assert.ok(await run('document.querySelector("#desktop-today-reminders").textContent.includes("记得带水")'),'Quiet reminders appear in Today without API');
  await click('#desktop-reminders-open');await wait();
  assert.equal(await run('document.querySelector(".main").dataset.activeView'),'reminders');
  assert.ok(await run('document.querySelector("#desktop-reminders-page").textContent.includes("记得带水")'));
  await click('#mobile-menu');assert.equal(await run('document.querySelector("#mobile-menu").getAttribute("aria-expanded")'),'true');
  assert.equal(await run('getComputedStyle(document.querySelector("#mobile-primary-action")).display'),'none','Drawer hides creation action');
  await capture('directory-390.png');
  await click('.nav [data-view="settings"]');assert.equal(await run('document.body.classList.contains("mobile-drawer-open")'),false);
  assert.ok(await run('document.querySelector("[data-page=settings] .mobile-help").textContent.includes("管理手机端")'),'Page guidance remains available behind info control');
  assert.ok(await run('[...document.querySelectorAll("[data-page=settings] > .intro > div:first-child > p")].length===0'),'Intro prose is removed from reading flow');
  assert.ok(await run('[...document.querySelectorAll("[data-load-example],#desktop-journal-example")].every(b=>b.hidden&&getComputedStyle(b).display==="none")'),'Example symbols stay invisible with developer mode off');
  await click('[data-page="settings"] > .intro .mobile-help > summary');assert.equal(await run('document.querySelector("[data-page=settings] > .intro .mobile-help").open'),true);
  await click('#desktop-developer-mode');await click('#desktop-load-all-examples');
  await click('.mobile-quickbar [data-view="plans"]');await click('#mobile-primary-action');
  assert.equal(await run('document.querySelector("#desktop-plan-form .mobile-optional-fields").open'),false);
  await click('#desktop-plan-form .mobile-optional-fields > summary');
  await run(`(()=>{const f=document.querySelector('#desktop-plan-form');f.elements.title.value='手机布局目标保留';f.elements.type.value='longterm';f.elements.type.dispatchEvent(new Event('change',{bubbles:true}));f.elements.goal.value='展开后填写的目标';f.requestSubmit();})()`);
  const layoutItem=await run(`(async()=>{const {workspace}=await jeeWeaveDesktop.readWorkspace();return [...workspace.data.tasks,...workspace.data.plans].find(item=>item.title==='手机布局目标保留');})()`);
  assert.equal(layoutItem.goal,'展开后填写的目标');
  await click(`[data-item-id="${layoutItem.id}"] .desktop-list-item > div`);
  assert.equal(await run('document.querySelector("#desktop-plan-form .mobile-optional-fields").open'),true);
  assert.ok(await run(`(()=>{const f=document.querySelector('#desktop-plan-form'),footer=f.querySelector(':scope > .desktop-form-actions'),r=footer.getBoundingClientRect(),button=footer.querySelector('[type="submit"]'),b=button.getBoundingClientRect();return r.bottom<=innerHeight&&r.top>0&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')===button;})()`),'Save action must remain visible and hit-testable');
  await run('jeeWeaveMobileBack();true');
  await click('.mobile-quickbar [data-view="plans"]');await click('#mobile-primary-action');assert.equal(await run('document.querySelector("#desktop-plan-form").closest("dialog").open'),true);await run('jeeWeaveMobileBack();true');
  await click('.mobile-quickbar [data-view="today"]');assert.equal(await run('document.querySelector(".main").dataset.activeView'),'today');
  await click('.mobile-quickbar [data-view="plans"]');assert.equal(await run('document.querySelector("#desktop-plan-form").closest("dialog").open'),false,'Navigation must not create an item');
  assert.equal(await run('document.querySelector("#mobile-primary-action").getAttribute("aria-label")'),'添加事项');
  assert.ok(await run('(()=>{const b=document.querySelector("#mobile-primary-action"),r=b.getBoundingClientRect();return r.height>=48&&r.right<=innerWidth&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()'),'Primary action is visible and hit-testable');
  assert.equal(await run('getComputedStyle(document.querySelector("#desktop-add-plan")).display'),'none','One visible create entry');
  await run(`document.querySelector('.nav [data-view="plans"]').hidden=true;true`);await wait();assert.equal(await run('document.querySelector("#mobile-primary-action").hidden'),true);
  await run(`document.querySelector('.nav [data-view="plans"]').hidden=false;true`);await wait();
  await click('.mobile-quickbar [data-view="courses"]');assert.equal(await run('document.querySelector(".main").dataset.activeView'),'courses');
  await click('#mobile-quick-note');await click('#mobile-primary-action');assert.equal(await run('document.querySelector("#desktop-journal-form").closest("dialog").open'),true);await run('jeeWeaveMobileBack();true');
  await click('.nav [data-view="today"]');await checkWidth();await capture('today-390.png');
  await click('.nav [data-view="courses"]');await checkWidth();
  assert.ok(await run('document.querySelectorAll(".desktop-timetable-course").length>0'));
  assert.equal(await run('document.querySelector("#desktop-portal-url").value'),'https://vpn.njupt.edu.cn:8443/');
  assert.equal(await run('document.querySelector("#desktop-timetable").dataset.mobileView'),'week');
  assert.ok(await run(`['#desktop-open-course-settings','.mobile-course-options > summary','[data-course-view="week"]','[data-course-view="day"]'].every(selector=>{const b=document.querySelector(selector),r=b.getBoundingClientRect();return b.querySelector('svg')&&b.getAttribute('aria-label')&&r.width>=44&&r.height>=44;})`),'Icon actions must keep labels and large hit areas');
  assert.ok(await run(`(()=>{const table=document.querySelector('#desktop-timetable').getBoundingClientRect(),panel=document.querySelector('.desktop-timetable-panel').getBoundingClientRect();return table.left-panel.left>=12&&panel.right-table.right>=12;})()`),'Timetable must be inset from its outer panel');
  assert.ok(await run('document.querySelector("#desktop-timetable-scroll").scrollWidth<=document.querySelector("#desktop-timetable-scroll").clientWidth'),'Week must fit the phone without horizontal scrolling');
  await capture('mobile-refine-week.png');
  const beforeWeek=await run('document.querySelector("#desktop-course-week").value');await click('#desktop-next-week');assert.notEqual(await run('document.querySelector("#desktop-course-week").value'),beforeWeek);await click('#desktop-prev-week');
  await click('[data-open-day="1"]');await wait();
  assert.equal(await run('document.querySelector("#desktop-timetable").dataset.mobileView'),'day');
  assert.ok(await run('document.querySelector(".mobile-course-agenda .desktop-timetable-course")!==null'),'Day agenda retains real course actions');
  assert.equal(await run('document.querySelectorAll("#desktop-timetable .desktop-timetable-slot").length'),0,'Day view must not render empty period buttons');
  await capture('mobile-refine-day.png');await click('.mobile-course-agenda .desktop-timetable-course');
  assert.ok(await run('document.querySelector("#desktop-course-editor").closest("dialog").open'),'Agenda card still opens original editor');await run('jeeWeaveMobileBack();true');
  win.setSize(900,844);await wait();assert.equal(await run('document.querySelector(".mobile-course-agenda")'),null,'Wide layout restores its full grid');
  win.setSize(390,844);await wait();assert.ok(await run('Boolean(document.querySelector(".mobile-course-agenda"))'),'Returning to phone width rebuilds the agenda');
  await run(`(()=>{const node=document.querySelector('#desktop-timetable-scroll'),start=new Event('touchstart'),end=new Event('touchend');start.touches=[{clientX:250,clientY:240}];end.changedTouches=[{clientX:100,clientY:245}];node.dispatchEvent(start);node.dispatchEvent(end);})()`);await wait();
  assert.equal(await run('document.querySelector("#desktop-course-day").value'),'2');
  await click('[data-course-view="week"]');
  await click('.mobile-course-options > summary');assert.equal(await run('document.querySelector(".mobile-course-options").open'),true);
  await click('#desktop-add-course');assert.equal(await run('document.querySelector(".mobile-course-options").open'),false);await run('jeeWeaveMobileBack();true');
  await run(`window.jeeWeaveDesktop.captureNow=async()=>({...${JSON.stringify(captured)},url:'https://vpn.njupt.edu.cn:8443/fixture',sourceHtml:'',debug:true,debugText:'Android 课表原文'});true`);
  await click('#desktop-open-course-settings');assert.equal(await run('document.querySelector("#desktop-course-dialog").open'),true);
  await click('#desktop-open-import');assert.equal(await run('document.querySelector(".desktop-school-import").hidden'),false);
  assert.ok(await run('document.querySelector(".desktop-school-import .mobile-help").textContent.includes("404")'),'Import guidance remains accessible');
  assert.ok(await run('document.querySelector("#desktop-capture-course svg")&&document.querySelector("#desktop-capture-course").getAttribute("aria-label").includes("抓取")'),'Import symbol retains precise action label');

  await click('#desktop-capture-course');await wait();
  assert.deepEqual(await run(`(async()=>{const {workspace}=await jeeWeaveDesktop.readWorkspace();return workspace.data.timetables.tables.flatMap(t=>t.courses).find(c=>c.title==='Android程序设计').weeks;})()`),[1,3,5,7,9,11,13,15]);
  assert.ok(await run('document.querySelector("#desktop-course-list").textContent.includes("Android程序设计")'));
  assert.ok(await run('document.querySelector("#desktop-course-list").textContent.includes("1,3,5,7,9,11,13,15") || document.querySelector("#desktop-course-list").textContent.includes("单")'));
  await click('#desktop-tab-semester');
  assert.ok(await run('document.querySelector("#desktop-course-dialog").getBoundingClientRect().width<=innerWidth'));
  await capture('course-settings-390.png');await run('jeeWeaveMobileBack();true');assert.equal(await run('document.querySelector("#desktop-course-dialog").open'),false);
  assert.ok(await run('document.querySelector(".mobile-course-conflict .mobile-conflict-count")'),'Overlapping courses have a readable day entry instead of narrow lanes');
  await click('.mobile-course-conflict .desktop-timetable-course:not([hidden])');await wait();
  assert.equal(await run('document.querySelector("#desktop-timetable").dataset.mobileView'),'day');
  assert.ok(await run('document.querySelectorAll(".mobile-course-agenda .desktop-timetable-course").length>=2'),'Conflict entry reveals all original courses');
  await click('[data-course-view="week"]');
  await click('.nav [data-view="notes"]');await click('#desktop-journal-new');
  await run(`(()=>{const f=document.querySelector('#desktop-journal-form');f.elements.body.value='手机端保存验证：今天的想法。';f.elements.body.dispatchEvent(new Event('input',{bubbles:true}));f.requestSubmit();})()`);
  await wait();assert.ok(await run('document.querySelector(".desktop-journal-page").textContent.includes("手机端保存验证")'));
  await win.reload();await wait();
  for(let i=0;i<80;i++){if(await run('document.documentElement.dataset.mobileReady==="true"'))break;await new Promise(r=>setTimeout(r,50));}
  await click('.nav [data-view="notes"]');assert.ok(await run('document.querySelector(".desktop-journal-page").textContent.includes("手机端保存验证")'));
  await run('(()=>{const body=[...document.querySelectorAll(".desktop-journal-body")].find(n=>n.textContent.includes("手机端保存验证"));body.click();})()');
  assert.equal(await run('document.querySelector("#desktop-journal-form").closest("dialog").open'),true);
  assert.equal(await run('getComputedStyle(document.querySelector("#mobile-primary-action")).display'),'none','Editor hides creation action');await run('jeeWeaveMobileBack();true');
  await run('document.querySelector(".desktop-journal-body").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));true');
  assert.equal(await run('document.querySelector("#desktop-journal-form").closest("dialog").open'),true);await run('jeeWeaveMobileBack();true');
  await click('.desktop-journal-filters .mobile-optional-fields > summary');
  await run(`document.querySelector('#desktop-journal-date').value='2000-01-01';document.querySelector('#desktop-journal-date').dispatchEvent(new Event('change',{bubbles:true}));true`);
  assert.equal(await run('document.querySelectorAll(".desktop-journal-entry").length'),0);
  await click('#desktop-journal-clear');assert.ok(await run('document.querySelector(".desktop-journal-page").textContent.includes("手机端保存验证")'));
  await click('.desktop-journal-filters .mobile-optional-fields > summary');
  await click('.mobile-note-actions > summary');
  assert.ok(await run('document.querySelector(".mobile-note-actions").open'),'Secondary note actions remain available');await click('.mobile-note-actions > summary');
  await click('.nav [data-view="objects"]');
  assert.ok(await run('document.querySelectorAll(".mobile-object-section").length>=2'));
  const priorFold=await run('document.querySelector(".mobile-object-section").open');await click('.mobile-object-section > summary');assert.equal(await run('document.querySelector(".mobile-object-section").open'),!priorFold);
  await click('.nav [data-view="notes"]');
  await click('#mobile-search');assert.equal(await run('document.querySelector("#desktop-search-dialog").open'),true);
  await run(`document.querySelector('#desktop-search-input').value='手机端保存验证';document.querySelector('#desktop-search-input').dispatchEvent(new Event('input',{bubbles:true}));true`);
  assert.ok(await run('document.querySelector("#desktop-search-results").textContent.includes("手机端保存验证")'));await run('jeeWeaveMobileBack();true');
  await run(`window.mobileExports=[];window.jeeWeaveDesktop.saveTextFile=async(name,text,mime)=>{mobileExports.push({name,text,mime});return {ok:true,cancelled:false};};true`);
  await click('#desktop-journal-export');await wait();assert.ok(await run('mobileExports.some(f=>f.name.endsWith(".md")&&f.text.includes("手机端保存验证"))'));
  await click('.nav [data-view="courses"]');await click('#desktop-open-course-settings');await click('#desktop-open-import');
  await click('#desktop-export-csv');await click('#desktop-export-ics');await wait();
  assert.ok(await run('mobileExports.some(f=>f.name.endsWith(".csv"))&&mobileExports.some(f=>f.text.includes("BEGIN:VCALENDAR"))'));await run('jeeWeaveMobileBack();true');
  if(process.env.JEEWEAVE_MOBILE_REVIEW==='1'){
    win.setSize(390,844);await wait();
    for(const view of ['today','courses','plans','calendar','notes','objects','web-capture','settings']){
      await click(`.nav [data-view="${view}"]`);await capture(`review-${view}-390.png`);
    }
    await click('.nav [data-view="plans"]');await click('#desktop-add-plan');
    await run(`const type=document.querySelector('#desktop-plan-form').elements.type;type.value='range';type.dispatchEvent(new Event('change',{bubbles:true}));true`);
    await click('#desktop-add-phase');await click('#desktop-add-slot');await capture('review-item-editor-390.png');await run('jeeWeaveMobileBack();true');
    await click('.nav [data-view="courses"]');await click('#desktop-add-course');await capture('review-course-editor-390.png');await run('jeeWeaveMobileBack();true');
    await click('#desktop-open-course-settings');await click('#desktop-open-import');await capture('review-course-import-390.png');await click('#desktop-open-batch');await capture('review-course-batch-390.png');await run('jeeWeaveMobileBack();true');
  }
  for(const width of [320,390,900]){win.setSize(width,844);await wait();for(const view of ['today','courses','plans','calendar','notes','objects','settings','plugins']){await click(`.nav [data-view="${view}"]`);await checkWidth();}if(width===320)await capture('settings-320.png');if(width===900)await capture('plugins-tablet.png');}
  if(process.env.JEEWEAVE_PORT_REVIEW==='1'){
    win.setSize(390,844);await wait();
    await click('.nav [data-view="courses"]');await capture('port-courses.png');
    await click('#desktop-assistant-open');
    assert.ok(await run('document.querySelector("#desktop-assistant-dialog").getBoundingClientRect().width>=innerWidth-2'),'Assistant must use the available phone width');
    await capture('port-assistant.png');await run('jeeWeaveMobileBack();true');
    await click('#desktop-reminders-open');await capture('port-reminders.png');
    console.log('Visual batch: '+output);await new Promise(resolve=>setTimeout(resolve,40000));
  }
  win.setSize(390,480);await wait();await click('.mobile-quickbar [data-view="plans"]');await click('#mobile-primary-action');
  assert.ok(await run(`(()=>{const form=document.querySelector('#desktop-plan-form'),footer=form.querySelector(':scope > .desktop-form-actions').getBoundingClientRect(),body=form.querySelector('.mobile-sheet-scroll');body.scrollTop=body.scrollHeight;return footer.bottom<=innerHeight&&footer.height>=48&&body.clientHeight>100;})()`),'Short viewport must preserve scrollable fields and the save action');
  await run('jeeWeaveMobileBack();true');
  assert.deepEqual(errors,[]);console.log('Mobile UI: navigation, modal/back, notebook/reload/search, 320/390/900px passed.');
  clearTimeout(timer);win.destroy();app.quit();
}).catch(e=>{console.error(e);clearTimeout(timer);app.exit(1);});
