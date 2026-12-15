// Export the five live home screens as a single design review board.
const fs=require('node:fs'),path=require('node:path');
const base=path.resolve(__dirname,'../../../apps/desktop/.cache/test-runs');
if(!process.versions.electron){
 fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'ui-board-'));
 const env={...process.env,JIWEI_EXPORT_DIR:dir}; delete env.ELECTRON_RUN_AS_NODE;
 try{
  const child=require('node:child_process').spawnSync(require('electron'),[__filename],{env,windowsHide:true,stdio:'inherit',timeout:45000});
  if(child.error)throw child.error;
  process.exitCode=child.status??1;
 }finally{
  if(path.dirname(dir)===base&&path.basename(dir).startsWith('ui-board-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 }
}else{
 const {app,BrowserWindow}=require('electron');
 const dir=process.env.JIWEI_EXPORT_DIR;
 if(!dir||path.dirname(dir)!==base)throw Error('Missing isolated export profile');
 app.setPath('userData',dir);app.disableHardwareAcceleration();
 app.whenReady().then(async()=>{
  if(process.env.EXPORT_VIEWS==='1'){
   const board=new BrowserWindow({show:false,width:1226,height:796,useContentSize:true,webPreferences:{offscreen:true}});
   await board.loadFile(path.join(__dirname,'views.html'),{search:'?board'});
   for(const [index,name] of ['blue','paper','mint'].entries()){
    if(index)await board.webContents.executeJavaScript("document.querySelectorAll('#themes button')["+index+"].click()");
    await new Promise(r=>setTimeout(r,550));
    const frames=board.webContents.mainFrame.frames;
    if(frames.length!==3)throw Error('Three views required');
    for(const [i,frame] of frames.entries()){
     const heading=await frame.executeJavaScript("document.querySelector('.view-title h1')?.innerText");
     if(heading!==['12 月','项目空间','更多'][i])throw Error('View missing: '+heading);
    }
    const shot=await board.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname,'views-'+name+'.png'),shot.toPNG());
   }
   const steps=[['today'],['tools','customize','pair:courses,tasks'],['tools','customize','pair:courses,tasks','commitNav','tasks']];
   for(const [i,frame] of board.webContents.mainFrame.frames.entries()){
    await frame.executeJavaScript('document.body.dataset.style=String(variant='+[1,2,4][i]+');document.querySelector("header small").textContent='+JSON.stringify(['雾蓝','墨迹','小栗'][i])+';');
    for(const key of steps[i])await frame.executeJavaScript(`document.querySelector('[data-a="`+key+`"]').click()`);
   }
   await new Promise(r=>setTimeout(r,450));
   fs.writeFileSync(path.join(__dirname,'scheme-c.png'),(await board.webContents.capturePage()).toPNG());
   board.setContentSize(1226,896);
   await board.webContents.executeJavaScript("document.querySelectorAll('iframe').forEach(el=>el.style.height='860px')");
   for(const frame of board.webContents.mainFrame.frames){
    await frame.executeJavaScript("pair=[...defaultPair];document.querySelector('nav [data-a=today]').click()");
   }
   await new Promise(r=>setTimeout(r,450));
   fs.writeFileSync(path.join(__dirname,'today.png'),(await board.webContents.capturePage()).toPNG());
   for(const [i,frame] of board.webContents.mainFrame.frames.entries()){
    await frame.executeJavaScript(`(()=>{
     variant=1;document.body.dataset.style='1';document.querySelector('header small').textContent='雾蓝';
     const tap=key=>document.querySelector('[data-a="'+key+'"]').click();
     tap('quick:0');tap('save');tap('calendar');tap('quick:0');
     const day=document.querySelector('#planDay');day.value='1';day.dispatchEvent(new Event('change'));
     tap('pick:960');tap('save');
     if(${i}===0)clearNotice();
     else{
      tap('space');
      const input=document.querySelector('#objectSearch');
      input.value='演示稿';input.dispatchEvent(new Event('input'));
      if(${i}===2)tap('open:0');
     }
    })()`);
   }
   await new Promise(r=>setTimeout(r,520));
   fs.writeFileSync(path.join(__dirname,'reschedule.png'),(await board.webContents.capturePage()).toPNG());
   app.exit(0);return;
  }
  const win=new BrowserWindow({show:false,width:1496,height:633,useContentSize:true,webPreferences:{offscreen:true}});
  await win.loadFile(path.join(__dirname,'styles.html'),{search:'?sheet'});
  await win.webContents.executeJavaScript("document.body.className='sheet';document.body.style.zoom='0.73';document.querySelector('main').scrollLeft=0");
  await new Promise(r=>setTimeout(r,450));
  const frames=win.webContents.mainFrame.frames;
  if(frames.length!==5)throw Error('Five screens required');
  for(const [i,frame] of frames.entries()){
   const ok=await frame.executeJavaScript("document.body.dataset.style==='"+(i+1)+"' && document.getElementById('screen').innerText.includes('大创答辩彩排')");
   if(!ok)throw Error('Screen not ready '+i);
  }
  if(!await win.webContents.executeJavaScript("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1 && document.body.className==='sheet' && document.querySelector('iframe').getBoundingClientRect().bottom<=innerHeight"))throw Error('Export would crop the board');
  const img=await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname,'five-inboxes.png'),img.toPNG());
  console.log('Board exported',img.getSize());app.exit(0);
 }).catch(e=>{console.error(e);app.exit(1)});
}