const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'../.cache/test-runs');
if(!process.versions.electron){
 fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'navigation-'));
 const env={...process.env,NAVIGATION_TEST_DIR:dir}; delete env.ELECTRON_RUN_AS_NODE;
 try{
  const child=require('node:child_process').spawnSync(require('electron'),[__filename],{env,windowsHide:true,stdio:'inherit',timeout:70000});
  if(child.error)throw child.error;
  process.exitCode=child.status??1;if(!process.exitCode)assert.ok(fs.existsSync(path.join(dir,"pass")));
 }finally{
  if(path.dirname(dir)===base&&path.basename(dir).startsWith('navigation-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 }
}else{
 const {app,BrowserWindow}=require('electron');
 const dir=process.env.NAVIGATION_TEST_DIR;
 assert.equal(path.dirname(dir),base);
 app.on("window-all-closed",()=>{});app.setPath('userData',dir);app.disableHardwareAcceleration();
 app.whenReady().then(async()=>{
  for(const width of [320,390,1280]){
   const win=new BrowserWindow({show:false,width,height:width===320?640:820,useContentSize:true,webPreferences:{offscreen:true}});
   const folder=path.resolve(__dirname,'../../../design/prototypes/navigation');
   await win.loadFile(path.join(folder,'styles.html'));
   assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('iframe').length"),5);
   await win.loadFile(path.join(folder,'views.html'));
   assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('nav').length"),1);
   const first=win.webContents.mainFrame.frames[0];
   await first.executeJavaScript("document.querySelector('nav [data-a=tools]').click()");
   await win.webContents.executeJavaScript("document.querySelectorAll('#themes button')[2].click()");
   await new Promise(resolve=>setTimeout(resolve,150));
   assert.equal(await first.executeJavaScript("document.body.dataset.style+document.querySelector('.view-title h1').textContent"),'4更多');
   for(const style of ['0','1','2','3','4','5']){
   await win.loadFile(path.join(folder,'inbox.html'),{query:{style}});
   await win.webContents.executeJavaScript("document.querySelector('[data-a=inbox]').click()");
   if(width===390&&['1','2','4'].includes(style)){
    const wc=win.webContents;
    const color=()=>wc.executeJavaScript("getComputedStyle(document.querySelector('#screen .line')).backgroundColor");
    const initial=await color();
    const point=await wc.executeJavaScript("(()=>{const r=document.querySelector('#screen .line').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()");
    const move=async pos=>{wc.sendInputEvent({type:'mouseMove',...pos});await new Promise(resolve=>setTimeout(resolve,280))};
    await move(point);
    const hover=await color();
    console.log('hover',style,hover);
    assert.equal(hover,{'1':'rgb(228, 237, 255)','2':'rgb(241, 231, 207)','4':'rgb(222, 239, 217)'}[style]);
    await move({x:1,y:1});assert.equal(await color(),initial);
   }
   if(process.env.PLAN_PREVIEW==='1'&&style==='1'){
    await win.webContents.executeJavaScript(`document.querySelector('[data-a=today]').click();document.querySelector('[data-a="quick:0"]').click()`);
    await new Promise(resolve=>setTimeout(resolve,400));
    const picture=await win.webContents.capturePage();
    console.log('PREVIEW '+picture.resize({width:Math.min(width,720)}).toJPEG(85).toString('base64'));
    await win.webContents.executeJavaScript("document.querySelector('#planner').close();document.querySelector('[data-a=inbox]').click()");
   }
   const result=await win.webContents.executeJavaScript('(()=>{try{return ('+exercise.toString()+')()}catch(e){return String(e.stack)}})()');
   console.log(width,style,result);assert.equal(result,'PASS');}
   if(width===390){
    await win.loadFile(path.join(folder,'inbox.html'));
    const run=code=>win.webContents.executeJavaScript(code);
    assert.equal(await run("document.body.dataset.style"),'1','雾蓝默认');
    await run(`for(const key of ['tools','customize','pair:courses,tasks','commitNav'])document.querySelector('[data-a="'+key+'"]').click()`);
    await win.loadFile(path.join(folder,'inbox.html'));
    assert.equal(await run("Array.from(document.querySelectorAll('nav button'),el=>el.dataset.a).join(',')"),'today,courses,add,tasks,tools');
    await run(`for(const key of ['tools','customize','defaultNav','commitNav'])document.querySelector('[data-a="'+key+'"]').click()`);
    console.log('Standalone navigation preference PASS');
   }
   win.destroy();if(width===1280)fs.writeFileSync(path.join(dir,"pass"),"ok");
  }
  app.exit(0);
 }).catch(e=>{console.error(e);app.exit(1)});
}
function exercise(){
 const get=q=>document.querySelector(q);
 function assert(v,t){if(!v)throw Error(t)}
 const text=()=>get('#screen').innerText;
 const click=a=>{
  const node=get('[data-a="'+a+'"]');
  assert(node&&!node.disabled,'missing '+a);
  node.click();
  const panel=get('#screen');
  assert(document.documentElement.scrollWidth<=innerWidth+1&&panel.scrollWidth<=panel.clientWidth+1,'overflow '+a)
 };
 assert(get('#screen').scrollWidth<=get('#screen').clientWidth+1,'home overflow');
 if(['1','2','4'].includes(document.body.dataset.style)){
  const rows=[...document.querySelectorAll('#screen .line')];
  assert(rows.length>=3,'expected two messages and next course');
  const left=rows[0].querySelector('span').getBoundingClientRect().left;
  for(const row of rows){
   assert(Math.abs(row.querySelector('span').getBoundingClientRect().left-left)<1,'misaligned label');
   assert(row.offsetHeight===rows[0].offsetHeight,'uneven task rows');
  }
  assert(parseFloat(getComputedStyle(get('#screen h2')).fontSize)<=19,'headline');
 }
 if(get('[data-a=cycle]')){click('cycle');assert(get('[data-a="open:1"]'),'deck');click('cycle');click('cycle')}
 if(get('[data-a=urgent]')){click('urgent');assert(!get('[data-a="open:1"]'),'filter');click('all')}
 click('calendar');click('day:1');assert(text().includes('暂无示例安排'),'day change');click('day:0');
 assert(get('.schedule').innerText.includes('高等数学'),'today');
 click('space');click('fold:1');assert(!get('#screen [data-a="open:0"]'),'collapse');click('fold:1');
 click('scope:2');assert(text().includes('没有记录'),'filter');click('scope:0');click('today');
 click('quick:0');
 assert(get('#planner').open&&get('#planner').scrollWidth<=get('#planner').clientWidth+1,'sheet');
 const setRange=(a,b)=>{
  get('#begin').value=a;get('#finish').value=b;get('#finish').dispatchEvent(new Event('input'));
 };
 setRange('18:50','19:10');assert(get('[data-a=save]').disabled,'overlap reading');
 click('free:1200');assert(get('#finish').value==='20:20','keep duration');
 setRange('16:00','15:59');assert(get('[data-a=save]').disabled,'reversed');
 setRange('15:20','16:45');click('save');assert(text().includes('15:20 – 16:45'),'custom');
 click('simulate');click('quick:0');click('save');assert(text().includes('16:00 – 17:25'),'move');
 click('undo');assert(text().includes('15:20 – 16:45')&&get('[data-a="quick:0"]'),'undo change');
 get('#reset').click();click('today');click('quick:0');click('save');click('undo');
 assert(get('[data-a="quick:0"]')&&!get('.day-list [data-a="open:0"]'),'undo new');
 click('inbox');
 click('open:0');click('plan');setRange('14:00','14:30');assert(get('[data-a=save]').disabled,'conflict');
 get('#planProject').value='0';click('pick:900');click('save');assert(text().includes('暂不归类'),'draft');
 click('simulate');click('quick:0');click('dismiss');assert(text().includes('15:00 – 15:30'),'cancel');
 click('quick:0');click('save');click('open:0');assert(text().includes('15:00 – 15:30 → 16:00 – 16:30')&&text().includes('记得带上演示稿'),'trace');
 click('assign');get('#project').value='1';click('assignSave');click('calendar');
 assert(get('#screen').querySelectorAll('[data-a="open:0"]').length===1,'duplicate');
 const input=(id,value)=>{const box=get(id);box.value=value;box.dispatchEvent(new Event('input'))};
 const changeDate=d=>{get('#planDay').value=d;get('#planDay').dispatchEvent(new Event('change'))};
 click('quick:0');changeDate('1');setRange('14:00','14:45');click('save');
 assert(get('.days [data-a="day:1"]').ariaPressed==='true'&&text().includes('14:45'),'move to Tuesday');
 click('undo');assert(text().includes('16:00')&&!text().includes('14:45'),'undo day');
 click('day:1');get('.pending-list').open=true;click('schedule:1');setRange('14:10','14:50');click('save');
 click('day:0');click('quick:0');changeDate('1');setRange('14:00','14:45');
 assert(get('[data-a=save]').disabled,'other day collision');
 click('free:890');click('save');click('space');input('#objectSearch','演示稿');
 assert(get('#results [data-a="open:0"]')&&!get('#results [data-a="open:1"]'),'source search');
 click('open:0');assert(text().includes('12/15')&&text().includes('14:50'),'object day');
 click('locate');assert(get('.days [data-a="day:1"]').ariaPressed==='true','locate');
 click('back');click('back');assert(get('#objectSearch').value==='演示稿','restore search');
 click('open:0');click('done');click('space');click('open:0');assert(text().includes('已完成'),'completion');
 click('add');click('create');assert(text().includes('请写下'),'empty');get('#title').value='交作业';click('create');click('open:3');click('plan');click('pick:960');click('save');click('today');click('inbox');
 click('calendar');click('day:1');click('open:1');click('done');click('today');click('inbox');click('open:2');click('archive');click('history');click('open:2');click('archive');
 click('tools');
 const tiles=[...document.querySelectorAll('.tool-tile')];
 assert(!tiles.some(t=>['日历','空间','今天'].includes(t.innerText.trim())),'duplicate navigation');
 assert(tiles.length===12&&tiles.every(t=>t.offsetHeight===tiles[0].offsetHeight),'grid');
 get('#search').value='无匹配';get('#search').dispatchEvent(new Event('input'));click('clearQuery');
 input('#search','日程');click('tool:12');click('back');assert(get('#search').value==='日程','library back');
 input('#search','对象');click('tool:10');input('#objectSearch','图书馆');click('open:0');click('back');click('back');
 assert(get('#search').value==='对象','restore query');input('#search','');assert(get('.recent [data-a="tool:10"]'),'recent');
 click('extend');get('#search').value='模拟功能 100';get('#search').dispatchEvent(new Event('input'));click('tool:113');click('back');
 get('#reset').click();assert(!document.querySelector('[data-a="open:3"]'),'reset');
 const bar=()=>Array.from(document.querySelectorAll('nav button'),el=>el.dataset.a).join(',');
 const baseline='today,calendar,add,space,tools';
 assert(bar()===baseline,'default navigation');
 click('check:0');click('tools');click('customize');click('swap');click('tools');assert(bar()===baseline,'cancel');
 click('customize');click('place:space');click('commitNav');
 assert(bar()==='today,space,add,calendar,tools','swap occupied route');
 click('tools');click('customize');click('slot:1');click('place:tasks');click('slot:0');click('place:courses');click('commitNav');
 assert(bar()==='today,courses,add,tasks,tools','custom routes');
 click('tasks');assert(get('[data-a="check:0"]').getAttribute('aria-pressed')==='true','shared check');
 click('courses');click('tools');assert(!get('[data-a="tool:0"]')&&!get('[data-a="tool:1"]'),'no duplicate tiles');
 click('tool:13');click('back');click('tool:12');click('back');
 click('customize');click('pair:notes,inbox');click('commitNav');click('notes');click('inbox');
 click('tools');click('customize');click('defaultNav');click('commitNav');assert(bar()===baseline,'restore');
 return 'PASS'
}