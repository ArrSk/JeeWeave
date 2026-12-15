const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'../.cache/test-runs');
if(!process.versions.electron){
 fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'navigation-'));
 const env={...process.env,NAVIGATION_TEST_DIR:dir}; delete env.ELECTRON_RUN_AS_NODE;
 try{
  const child=require('node:child_process').spawnSync(require('electron'),[__filename],{env,windowsHide:true,stdio:'inherit',timeout:70000});
  if(child.error)throw child.error;
  process.exitCode=child.status??1;
  if(!process.exitCode)assert.ok(fs.existsSync(path.join(dir,'passed')),'Incomplete viewport run');
 }finally{
  if(path.dirname(dir)===base&&path.basename(dir).startsWith('navigation-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 }
}else{
 const {app,BrowserWindow}=require('electron');
 const dir=process.env.NAVIGATION_TEST_DIR;
 assert.equal(path.dirname(dir),base);
 app.on("window-all-closed",()=>{});
 app.setPath('userData',dir);app.disableHardwareAcceleration();
 app.whenReady().then(async()=>{
  for(const width of [320,390,1280]){
   const win=new BrowserWindow({show:false,width,height:width===320?640:820,useContentSize:true,webPreferences:{offscreen:true}});
   await win.loadFile(path.resolve(__dirname,'../../../design/prototypes/navigation/index.html'));
   const result=await win.webContents.executeJavaScript('('+exercise.toString()+')()');
   console.log(width,result);assert.equal(result,'PASS');win.destroy();
   if(width===1280)fs.writeFileSync(path.join(dir,'passed'),'ok');
  }
  app.exit(0);
 }).catch(e=>{console.error(e);app.exit(1)});
}
function exercise(){
 const all=s=>[...document.querySelectorAll(s)];
 const check=(v,label)=>{if(!v)throw Error(label)};
 for(let i=0;i<3;i++){
  all('.switch button')[i].click();
  const box=all('.phone')[i], text=()=>box.innerText;
  const click=a=>{
   const button=box.querySelector('[data-a="'+a+'"]');
   check(button&&!button.disabled,i+' missing '+a);
   button.click();
   check(box.offsetWidth&&box.querySelector('.body').scrollWidth<=box.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1,'overflow '+a);
  };
  click('message');click('plan');click('pick14:00');
  check(box.querySelector('[data-a="save"]').disabled,'conflict');
  click('pick15:00');click('save');click('receive');click('message');click('plan');click('back');click('plan');click('save');
  check(text().includes('原定 15:00')&&text().includes('教室临时占用'),'source');
  click('calendar');check(box.querySelectorAll('[data-a="record"]').length===1&&text().includes('16:00'),'calendar');
  click('record');click('done');check(text().includes('已完成'),'done');
  click('tools');click('expand');
  const input=box.querySelector('input');input.value='扩展 100';input.dispatchEvent(new Event('input'));
  check(text().includes('扩展 100'),'find');click('lib113');click('back');click('add');
  box.querySelector('input').value='交报告';click('addsave');check(text().includes('交报告'),'capture');
  click('quick0');click('clear');click('home');
  if(i===2){click('edit');click('move1');check(box.querySelector('h3').textContent==='课程学习','move')}
 }
 document.querySelector('#reset').click();
 check(!document.querySelector('[data-a="record"]'),'reset');return 'PASS';
}