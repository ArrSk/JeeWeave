const {app,BrowserWindow,dialog,nativeImage}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.JEEWEAVE_DATA_DIR;
if(!root||!path.basename(root).startsWith('assistant-check-'))throw Error('Isolated test root required');
app.disableHardwareAcceleration();
let main,fitnessRefs,pendingRequest=false,requestAborted=false,releaseLate,followupRef;
const originalFetch=global.fetch;
const liveTexts=['新建一个无日期的事项，标题为测试报告','新建测试报告：2026年11月20日18点交，2026年11月18日20点写半小时','测试报告11月20日交，改成11月23日交','周四可能小测，我没听清','新建两个无日期事项：测试买文具、测试整理书桌','把刚才那份报告截止改到2026年11月23日','把刚才那份报告的执行时间改到2026年11月19日21点到21点半，截止不变','把刚才那份报告的一段执行时间改到2026年11月22日19点到19点半，截止不变','为刚才那份报告再安排2026年11月24日20点到20点半写报告，截止不变','为每周报告测试的2026年11月20日这一次新增执行，安排在2026年11月21日20点到20点半，重复规则不变'];
global.fetch=async(url,options)=>{
  if(String(url)!=='https://api.deepseek.com/chat/completions')return originalFetch(url,options);
  const body=JSON.parse(options.body);assert.equal(body.max_tokens,body.messages.length===2?2048:3072);
  if(body.messages[1].content==='把同名报告截止改到2026年11月24日'){
    const selected=JSON.parse(body.messages[0].content.match(/本地相关资料[^：]*：([\s\S]*)$/)[1]).find(row=>row.selectedItem).selectedItem;
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({action:'call',name:'items.update',args:[selected.ref,{deadlineDate:'2026-11-24'}]})}}]}));
  }
  if(process.env.JEEWEAVE_ASSISTANT_LIVE==='1'&&liveTexts.includes(body.messages[1].content)){if(body.messages[1].content===liveTexts[5])followupRef=JSON.parse(body.messages[0].content.match(/本地相关资料[^：]*：([\s\S]*)$/)?.[1]||'[]').find(row=>row.selectedItem)?.selectedItem?.ref;return originalFetch(url,options);}
  if(body.messages[1].content==='模拟调用失败')return new Response('{}',{status:401});
  if(body.messages[1].content==='周五交报告，周三20点写半小时')return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({action:'call',name:'items.save',args:[{title:'同一份报告',type:'event',date:'2026-11-18',startTime:'20:00',endTime:'20:30',deadlineDate:'2026-11-20',deadlineTime:'18:00',timed:true}],title:'报告执行与截止'})}}]}));
  if(body.messages[1].content==='周三晚上写半小时')return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({action:'ask',title:'周三几点开始？'})}}]}));
  if(body.messages[1].content==='迟到结果检查')return new Promise(resolve=>{releaseLate=()=>resolve(new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({action:'item',title:'不应出现的迟到事项'})}}]})));});
  if(body.messages[1].content==='挂起请求用于插件停用检查'){
    pendingRequest=true;
    return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{requestAborted=true;reject(new DOMException('aborted','AbortError'));},{once:true}));
  }

  if(body.messages[1].content==='创建新的提高身体素质对象，关联所有篮球课与锻炼笔记，拟在事项中加入每周锻炼计划'){
    assert.ok(fitnessRefs);
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({steps:[
      {action:'objects.save',fields:{title:'提高身体素质',type:'topic',purpose:'持续锻炼'}},
      {action:'objects.assign',parameters:{objectId:'@0.id',ref:fitnessRefs.course}},
      {action:'objects.assign',args:['@0.id',fitnessRefs.note]},
      {action:'items.save',fields:{title:'每周锻炼计划',type:'weekly'},options:{objectId:'@0.id'}}
    ]})}}],usage:{total_tokens:200}}));
  }

  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({
    action:'draft',title:'为线性代数建立课程对象并关联作业',assumptions:['当前未找到课程对象，建议新建；截止时间暂按明天18:00。'],steps:[
      {action:'call',name:'objects.save',title:'新建线性代数课程对象',args:[{title:'线性代数',type:'course',purpose:'集中管理上课安排与作业'}]},
      {action:'call',name:'items.save',title:'关联线性代数作业',args:[{title:'线性代数作业',type:'deadline',date:'2026-11-01',startTime:'18:00'},{objectId:'@0.id'}]}
    ]
  })}}],usage:{total_tokens:220}}));
};
const timer=setTimeout(()=>{console.error('Assistant UI timeout');app.exit(1);},process.env.JEEWEAVE_ASSISTANT_LIVE==='1'?240000:60000);
app.on('browser-window-created',(_,win)=>{if(main)return;main=win;win.webContents.once('did-finish-load',async()=>{
  const run=code=>win.webContents.executeJavaScript(code).catch(error=>{throw Error(error.message+' [isolated step: '+code.slice(0,180)+']');}),click=s=>run('document.querySelector('+JSON.stringify(s)+').click();true'),wait=()=>new Promise(r=>setTimeout(r,160));
  const call=(name,...args)=>run('jeeWeaveAssistantActions('+JSON.stringify({action:'call',name,args})+')');
  const reportFollowup=async saved=>{
    const ref={collection:saved.kind,id:saved.id},get=()=>call('items.get',ref);
    await click('#desktop-assistant-dialog [data-close]');
    for(const skeleton of ['workbench','loom']){
      await call('workspace.skeleton',skeleton);
      await call('items.save',{title:saved.title,type:'event',date:'2026-11-18',startTime:'20:00',endTime:'20:30',timed:true,deadlineDate:'2026-11-20',deadlineTime:'18:00'},{ref});
      await run('jeeWeaveAssistantActions({action:"open",view:"plans"})');await wait();
      const row=skeleton==='loom'?`.loom-item-browser [data-loom-row-open="${saved.id}"]`:`[data-item-action=edit][data-id="${saved.id}"]`;
      assert.ok(await run('Boolean(document.querySelector('+JSON.stringify(row)+'))'),'report can be found in items');
      await click(row);assert.equal(await run('document.querySelector("#desktop-plan-form").elements.deadlineDate.value'),'2026-11-20');
      await run('document.querySelector("#desktop-plan-form").elements.title.value="不应保存的取消修改";true');await click('#desktop-cancel-plan');
      assert.equal((await get()).title,saved.title);
      await click(row);
      await run('(()=>{const f=document.querySelector("#desktop-plan-form");f.elements.startTime.value="21:00";f.elements.endTime.value="21:30";f.requestSubmit();return true})()');await wait();
      let item=await get();assert.equal(item.anchor.start,'2026-11-18T21:00:00+08:00');assert.deepEqual(item.deadline,{date:'2026-11-20',time:'18:00'});
      await click(row);
      await run('(()=>{const f=document.querySelector("#desktop-plan-form");f.elements.deadlineDate.value="2026-11-21";f.elements.deadlineTime.value="19:00";return true})()');
      const rename=fs.renameSync;
      try{
        fs.renameSync=(from,to)=>{if(path.resolve(to)===path.join(root,'workspace.json'))throw Error('报告保存失败');return rename(from,to);};
        await run('document.querySelector("#desktop-plan-form").requestSubmit();true');
        assert.equal((await get()).deadline.date,'2026-11-20','failed write keeps old deadline');
        assert.ok(await run('document.querySelector("#desktop-plan-form .desktop-form-error").textContent.includes("报告保存失败")'));
      }finally{fs.renameSync=rename;}
      await run('document.querySelector("#desktop-plan-form").requestSubmit();true');await wait();
      item=await get();assert.equal(item.anchor.start,'2026-11-18T21:00:00+08:00');assert.equal(item.deadline.date,'2026-11-21');assert.equal(item.id,saved.id);assert.equal(item.createdAt,saved.createdAt);
      const today=await call('today.query','2026-11-18','20:00');
      assert.ok(JSON.stringify(today.scheduledItems).includes(saved.id),'execution is in selected-day today query');
      const filters={courses:true,tasks:true,plans:true,phases:true,completed:true};
      const projection=await call('calendar.query',{start:'2026-11-18',end:'2026-11-21'},filters);
      const entries=projection.entries.filter(e=>e.itemId===saved.id);assert.ok(entries.some(e=>e.type==='deadline'));assert.ok(entries.some(e=>e.type!=='deadline'));
      await run('jeeWeaveAssistantActions({action:"open",view:"calendar"})');await wait();
      for(const view of ['day','week','month']){
        await click(skeleton==='loom'?`[data-loom-cal-view="${view}"]`:`[data-cal-view="${view}"]`);
        for(const date of ['2026-11-18','2026-11-21']){
          const jump=skeleton==='loom'?'[data-loom-cal-jump]':'#desktop-calendar-jump';
          await run('(()=>{const n=document.querySelector('+JSON.stringify(jump)+');n.value='+JSON.stringify(date)+';n.dispatchEvent(new Event("change",{bubbles:true}));return true})()');await wait();
          const entry=entries.find(e=>e.type===(date==='2026-11-21'?'deadline':'item'))||entries.find(e=>date==='2026-11-18'&&e.type!=='deadline');assert.ok(entry);
          const visible=skeleton==='loom'?`[data-loom-row-open="${saved.id}"]`:'[data-cal-entry='+JSON.stringify(entry.id)+']';
          assert.ok(await run('Boolean(document.querySelector('+JSON.stringify(visible)+'))'),skeleton+' '+view+' '+date+' shows original report');
        }
      }
      const openEntry=skeleton==='loom'?`[data-loom-row-open="${saved.id}"]`:'[data-cal-entry='+JSON.stringify(entries.find(e=>e.type==='deadline').id)+']';
      await click(openEntry);
      if(skeleton==='workbench')await click(`[data-cal-edit="${saved.id}"]`);
      assert.equal(await run('document.querySelector("#desktop-plan-form").elements.title.value'),saved.title);
      await click('#desktop-cancel-plan');
      assert.equal(await run('document.querySelector('+JSON.stringify(skeleton==='loom'?'[data-loom-cal-view=month]':'[data-cal-view=month]')+').getAttribute("aria-pressed")'),'true');
      assert.equal(await run('document.querySelector('+JSON.stringify(skeleton==='loom'?'[data-loom-cal-jump]':'#desktop-calendar-jump')+').value'),'2026-11-21');
      await call('items.toggle',ref);assert.equal((await get()).done,true);await call('items.toggle',ref);assert.equal((await get()).done,false);
      console.log('REPORT_FOLLOWUP_PASS='+skeleton+' list/cancel/edit-execution/edit-deadline/save-failure-retry/today-query/day-week-month/calendar-edit-return/complete-restore/identity');
    }
    win.webContents.reload();await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
    for(let i=0;i<60;i++){if(await run('typeof jeeWeaveAssistantActions==="function"'))break;await wait();}
    const reopened=await get();assert.equal(reopened.id,saved.id);assert.equal(reopened.deadline.date,'2026-11-21');assert.equal(reopened.anchor.start,'2026-11-18T21:00:00+08:00');
    await call('workspace.skeleton','workbench');await click('#desktop-assistant-open');console.log('REPORT_RELOAD_PASS');
  };
  try{
    for(let i=0;i<100;i++){if(await run('Boolean(document.querySelector("#desktop-assistant-open"))'))break;await wait();}
    await click('#desktop-assistant-open');await wait();
    assert.equal(await run('document.querySelector("#desktop-assistant-dialog").open'),true);
    assert.equal(await run('document.querySelector("#desktop-assistant-dialog [data-config-form]")'),null);
    assert.ok(await run('Boolean(document.querySelector("#desktop-ai-settings [data-config-form]"))'));
    assert.ok(await run('Boolean(document.querySelector("#desktop-reminders-open"))'));
    if(process.env.JEEWEAVE_ASSISTANT_LIVE==='1'){
      const catalog=[{name:'items.save',args:'[fields:{title,type:longterm|deadline|event,date?,startTime?,endTime?,timed?,deadlineDate?,deadlineTime?,completionCriteria?}]'}];
      for(const input of liveTexts.slice(0,5)){
        const result=await run('jeeWeaveDesktop.assistant("parse",'+JSON.stringify({text:input,catalog,context:[]})+')');
        assert.equal(result.ok,true,JSON.stringify({input,message:result.message}));
        assert.ok(['draft','ask'].includes(result.intent.action));
        console.log('LIVE_SAMPLE='+JSON.stringify({input,intent:result.intent}));
        if(result.intent.action==='draft'){
          for(const step of result.intent.steps){
            const saved=await run('jeeWeaveAssistantActions('+JSON.stringify(step)+')');
            assert.ok(saved?.id,'live generated item must really save in isolated workspace');
            if(input===liveTexts[1]){assert.equal(saved.anchor.start,'2026-11-18T20:00:00+08:00');assert.equal(saved.deadline.date,'2026-11-20');await reportFollowup(saved);}
            if(input===liveTexts[2]){assert.equal(saved.anchor.type,'deadline');assert.equal(saved.anchor.date,'2026-11-23');assert.equal(result.intent.steps.length,1);}
          }
        }
      }
      for(const skeleton of ['workbench','loom']){
        await click('#desktop-assistant-dialog [data-close]');
        await run('jeeWeaveAssistantActions({action:"call",name:"workspace.skeleton",args:['+JSON.stringify(skeleton)+']})');
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[1])+';true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        await click('[data-confirm]');
        for(let i=0;i<40;i++){if(await run('document.querySelector("[data-status]").textContent.includes("已完成")'))break;await wait();}
        assert.ok(await run('document.querySelector("[data-status]").textContent.includes("已完成")'));
        console.log('LIVE_UI_PASS='+skeleton);
        const before=await call('items.list');
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[5])+';true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.ok(followupRef,'recent saved item supplied to real model');
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        assert.deepEqual(await call('items.list'),before,'preview must not write');
        await click('[data-confirm]');
        for(let i=0;i<40;i++){if(await run('document.querySelector("[data-status]").textContent.includes("已完成")'))break;await wait();}
        assert.equal((await call('items.list')).length,before.length,'follow-up must not create duplicate records');
        const changed=await call('items.get',followupRef);assert.equal((changed.deadline||changed.anchor).date,'2026-11-23',await run('document.querySelector("[data-status]").textContent'));
        console.log('LIVE_CONTINUATION_PASS='+skeleton);
        const beforeMove=await call('items.get',followupRef);
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[6])+';true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        assert.equal(await run('document.querySelector("[data-draft-key=executionStart]").type'),'datetime-local');
        assert.deepEqual(await call('items.get',followupRef),beforeMove,'execution preview has no writes');
        await click('#desktop-assistant-dialog [data-close]');await wait();
        assert.deepEqual(await call('items.get',followupRef),beforeMove,'closing before confirmation does not write');
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        const rename=fs.renameSync;
        try{fs.renameSync=(from,to)=>{if(path.resolve(to)===path.join(root,'workspace.json'))throw Error('执行时间写入失败');return rename(from,to);};await click('[data-confirm]');await wait();assert.deepEqual(await call('items.get',followupRef),beforeMove);assert.ok(await run('document.querySelector("[data-status]").textContent.includes("执行时间写入失败")'));}finally{fs.renameSync=rename;}
        await click('[data-confirm]');await wait();
        const moved=await call('items.get',followupRef);assert.equal(moved.anchor.start,'2026-11-19T21:00:00+08:00');assert.equal(moved.anchor.end,'2026-11-19T21:30:00+08:00');assert.deepEqual(moved.deadline,beforeMove.deadline);assert.equal(moved.id,beforeMove.id);
        const entries=(await call('calendar.query',{start:'2026-11-19',end:'2026-11-23'},{courses:false,tasks:true,plans:true,phases:true,completed:true})).entries.filter(e=>e.itemId===moved.id);
        assert.ok(entries.some(e=>e.type==='deadline'&&e.start==='2026-11-23'));assert.ok(entries.some(e=>e.type!=='deadline'&&e.start==='2026-11-19'));
        console.log('LIVE_EXECUTION_MOVE_PASS='+skeleton+' preview/close/failure/retry/deadline-preserved/calendar');
        await click('#desktop-assistant-dialog [data-close]');await call('items.edit',moved.kind,moved.id);
        for(let i=0;i<2;i++){
          await click('#desktop-add-slot');
          await run('(()=>{const rows=document.querySelectorAll("#desktop-plan-form .desktop-slot-row"),r=rows[rows.length-1];for(const [k,v]of Object.entries('+JSON.stringify({startDate:'2026-11-20',endDate:'2026-11-20',startTime:i?'20:00':'19:00',endTime:i?'20:30':'19:30'})+'))r.querySelector("[data-slot-field="+k+"]").value=v;return true})()');
        }
        await run('document.querySelector("#desktop-plan-form").requestSubmit();true');await wait();
        const multi=await call('items.get',followupRef);assert.equal(multi.executionSlots.length,2);
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[7])+';true');await click('[data-send]');await wait();
        assert.equal(await run('document.querySelector("[aria-label=选择要调整的执行段]").options.length'),3);assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
        assert.deepEqual(await call('items.get',followupRef),multi,'choosing a slot does not write');
        await run('document.querySelector("[aria-label=选择要调整的执行段]").value='+JSON.stringify(multi.executionSlots[1].id)+';true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        await click('#desktop-assistant-dialog [data-close]');await wait();assert.deepEqual(await call('items.get',followupRef),multi,'closing slot preview does not write');
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        const renameSlot=fs.renameSync;
        try{fs.renameSync=(from,to)=>{if(path.resolve(to)===path.join(root,'workspace.json'))throw Error('执行段保存失败');return renameSlot(from,to);};await click('[data-confirm]');await wait();assert.deepEqual(await call('items.get',followupRef),multi);assert.ok(await run('document.querySelector("[data-status]").textContent.includes("执行段保存失败")'));}finally{fs.renameSync=renameSlot;}
        await click('[data-confirm]');await wait();
        const adjusted=await call('items.get',followupRef);assert.equal(adjusted.executionSlots[1].start,'2026-11-22T19:00:00+08:00');assert.deepEqual(adjusted.executionSlots[0],multi.executionSlots[0]);assert.deepEqual(adjusted.anchor,multi.anchor);assert.deepEqual(adjusted.deadline,multi.deadline);assert.equal(adjusted.executionSlots[1].id,multi.executionSlots[1].id);
        const projected=(await call('calendar.query',{start:'2026-11-22',end:'2026-11-23'},{courses:false,tasks:true,plans:true,phases:true,completed:true})).entries;
        assert.ok(projected.some(entry=>entry.itemId===adjusted.id&&entry.slotId===adjusted.executionSlots[1].id&&entry.start==='2026-11-22'));
        console.log('LIVE_SLOT_MOVE_PASS='+skeleton+' explicit-choice/identity/other-slot-anchor-deadline-preserved');
        const beforeAdd=await call('items.get',followupRef),beforeCount=(await call('items.list')).length;
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[8])+';true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        assert.deepEqual(await call('items.get',followupRef),beforeAdd,'adding preview does not write');
        await run('(()=>{const n=document.querySelector("[data-draft-key=executionEnd]");n.value="2026-11-24T21:00";n.dispatchEvent(new Event("input"));return true})()');
        await click('#desktop-assistant-dialog [data-close]');await wait();assert.deepEqual(await call('items.get',followupRef),beforeAdd);
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        const renameAdd=fs.renameSync;
        try{fs.renameSync=(from,to)=>{if(path.resolve(to)===path.join(root,'workspace.json'))throw Error('新增执行保存失败');return renameAdd(from,to);};await click('[data-confirm]');await wait();assert.deepEqual(await call('items.get',followupRef),beforeAdd);assert.ok(await run('document.querySelector("[data-status]").textContent.includes("新增执行保存失败")'));}finally{fs.renameSync=renameAdd;}
        await click('[data-confirm]');await click('[data-confirm]');await wait();
        const afterAdd=await call('items.get',followupRef);assert.equal(afterAdd.executionSlots.length,beforeAdd.executionSlots.length+1);assert.deepEqual(afterAdd.executionSlots.slice(0,-1),beforeAdd.executionSlots);assert.deepEqual(afterAdd.anchor,beforeAdd.anchor);assert.deepEqual(afterAdd.deadline,beforeAdd.deadline);assert.equal((await call('items.list')).length,beforeCount);
        const extra=afterAdd.executionSlots.at(-1);assert.equal(extra.start,'2026-11-24T20:00:00+08:00');assert.equal(extra.end,'2026-11-24T21:00:00+08:00');
        assert.ok((await call('calendar.query',{start:'2026-11-24',end:'2026-11-24'},{courses:false,tasks:true,plans:true,phases:true,completed:true})).entries.some(entry=>entry.itemId===afterAdd.id&&entry.slotId===extra.id));
        console.log('LIVE_ADD_EXECUTION_PASS='+skeleton+' preview/edit/close/failure/retry/double-confirm/preserve/calendar');
        await click('#desktop-assistant-dialog [data-close]');
        const weekly=await call('items.save',{title:'每周报告测试',type:'weekly',date:'2026-11-16',weekdays:[5],until:'2026-12-31',timed:true,startTime:'19:00',endTime:'19:30'}),weeklyRef={collection:weekly.kind,id:weekly.id};
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        await run('document.querySelector("#desktop-assistant-input").value='+JSON.stringify(liveTexts[9])+';true');await click('[data-send]');await wait();
        // Two skeleton runs can produce same-name fixtures; choose the just-created weekly record explicitly.
        if(await run('!document.querySelector("[aria-label=选择要修改的事项]").parentElement.hidden')){
          await run('document.querySelector("[aria-label=选择要修改的事项]").value='+JSON.stringify(JSON.stringify([weekly.kind,weekly.id]))+';true');await click('[data-send]');await wait();
        }
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
        assert.ok(await run('!document.querySelector("[aria-label=确认原定重复日期]").parentElement.hidden'));
        assert.deepEqual(await call('items.get',weeklyRef),weekly);
        await run('document.querySelector("[aria-label=确认原定重复日期]").value="2026-11-20";true');await click('[data-send]');
        for(let i=0;i<400;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
        assert.equal(await run('document.querySelector("[data-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));
        assert.equal(await run('document.querySelector("[data-draft-key=occurrenceDate]").value'),'2026-11-20');
        await click('#desktop-assistant-dialog [data-close]');await wait();assert.deepEqual(await call('items.get',weeklyRef),weekly);
        await click(skeleton==='loom'?'[data-loom-assistant]':'#desktop-assistant-open');
        const renameWeekly=fs.renameSync;
        try{fs.renameSync=(from,to)=>{if(path.resolve(to)===path.join(root,'workspace.json'))throw Error('重复单次保存失败');return renameWeekly(from,to);};await click('[data-confirm]');await wait();assert.deepEqual(await call('items.get',weeklyRef),weekly);}finally{fs.renameSync=renameWeekly;}
        await click('[data-confirm]');await click('[data-confirm]');await wait();
        const weeklyAfter=await call('items.get',weeklyRef);assert.deepEqual(weeklyAfter.anchor,weekly.anchor);assert.deepEqual(weeklyAfter.completedDates,weekly.completedDates);assert.equal(weeklyAfter.executionSlots.length,1);assert.equal(weeklyAfter.executionSlots[0].occurrenceDate,'2026-11-20');assert.equal(weeklyAfter.executionSlots[0].start,'2026-11-21T20:00:00+08:00');
        const weeklyProjection=(await call('calendar.query',{start:'2026-11-20',end:'2026-11-27'},{courses:false,tasks:true,plans:true,phases:true,completed:true})).entries.filter(entry=>entry.itemId===weekly.id);
        assert.ok(weeklyProjection.some(entry=>entry.slotId===weeklyAfter.executionSlots[0].id&&entry.start==='2026-11-21'&&entry.occurrenceDate==='2026-11-20'));assert.ok(weeklyProjection.some(entry=>entry.type==='schedule'&&entry.start==='2026-11-27'));
        console.log('LIVE_WEEKLY_ONCE_PASS='+skeleton+' explicit-date/preview/close/failure/retry/double-confirm/rule-preserved/calendar');
      }
      await click('#desktop-assistant-dialog [data-close]');
      await run('jeeWeaveAssistantActions({action:"call",name:"workspace.skeleton",args:["workbench"]})');await click('#desktop-assistant-open');
    }
    const file=path.join(root,'assistant-panel.png');fs.writeFileSync(file,(await win.webContents.capturePage()).toPNG());
    for(const width of [950,1280]){win.setSize(width,820);await wait();assert.ok(await run('(()=>{const d=document.querySelector("#desktop-assistant-dialog"),r=d.getBoundingClientRect();return d.scrollWidth<=d.clientWidth+1&&r.right<=innerWidth&&r.left>=0;})()'),'Assistant fits desktop viewport');}
    const settings={textModel:'deepseek-flash',textKey:'isolated-secret',visionUrl:'https://vision.example/chat/completions',visionModel:'vision',visionKey:'isolated-vision'};
    await run('(async()=>{const result=await jeeWeaveDesktop.assistant("settings-save",'+JSON.stringify(settings)+');if(!result.ok)throw Error(result.message);})()');
    const masked=await run('jeeWeaveDesktop.assistant("settings-get")');assert.equal(masked.textKey,undefined);assert.equal(masked.textKeySaved,true,JSON.stringify(masked));
    assert.ok(!fs.readFileSync(path.join(root,'assistant-secrets.bin')).includes(Buffer.from('isolated-secret')));
    await click('#desktop-assistant-dialog .assistant-compose > button.secondary');
    assert.equal(await run('document.querySelector("#desktop-model-dialog").open'),true);
    assert.ok(await run('document.querySelector("#desktop-ai-settings input[name=textModel]").getClientRects().length>0'));
    await click('[data-model-close]');
    await run('jeeWeaveAssistantActions({action:"call",name:"workspace.skeleton",args:["loom"]})');
    await run('jeeWeaveAssistantActions({action:"open",view:"settings"})');await wait();
    await click('.loom-content [data-loom-action=ai]');
    assert.equal(await run('document.querySelector("#desktop-model-dialog").open'),true,'loom settings open visible model settings');
    assert.ok(await run('document.querySelector("#desktop-ai-settings input[name=textModel]").getClientRects().length>0'));
    await click('[data-model-close]');await click('[data-loom-assistant]');
    const duplicate1=await call('items.save',{title:'同名报告',type:'longterm'}),duplicate2=await call('items.save',{title:'同名报告',type:'longterm'});
    await run('document.querySelector("#desktop-assistant-input").value="把同名报告截止改到2026年11月24日";true');await click('[data-send]');await wait();
    assert.equal(await run('document.querySelector("[aria-label=选择要修改的事项]").options.length'),3);
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
    await run('document.querySelector("[aria-label=选择要修改的事项]").value='+JSON.stringify(JSON.stringify([duplicate2.kind,duplicate2.id]))+';true');await click('[data-send]');
    for(let i=0;i<40;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),false);
    await call('items.update',{collection:duplicate2.kind,id:duplicate2.id},{note:'外部新修改'});
    await click('[data-confirm]');await wait();assert.ok(await run('document.querySelector("[data-status]").textContent.includes("已变化")'));
    assert.equal((await call('items.get',{collection:duplicate2.kind,id:duplicate2.id})).anchor.type,'floating');
    await click('[data-send]');for(let i=0;i<40;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
    await click('[data-confirm]');await wait();
    const updated=await call('items.get',{collection:duplicate2.kind,id:duplicate2.id});assert.equal(updated.anchor.date,'2026-11-24');assert.equal(updated.note,'外部新修改');
    assert.equal((await call('items.get',{collection:duplicate1.kind,id:duplicate1.id})).anchor.type,'floating');
    await run('document.querySelector("#desktop-assistant-input").value="模拟调用失败";true');await click('[data-send]');
    for(let i=0;i<40;i++){if(await run('document.querySelector("[data-status]").textContent.includes("HTTP 401")'))break;await wait();}
    assert.ok(await run('document.querySelector("[data-status]").textContent.includes("HTTP 401")'));
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
    assert.equal(await run('document.querySelector("#desktop-assistant-input").value'),'模拟调用失败');
    const beforeQuestions=await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[],title:"读取事项"})');
    await run('document.querySelector("#desktop-assistant-input").value="周三晚上写半小时";true');
    await click('[data-send]');
    for(let i=0;i<40;i++){if(await run('document.querySelector("[data-status]").textContent.includes("几点开始")'))break;await wait();}
    assert.ok(await run('document.querySelector("[data-status]").textContent.includes("几点开始")'));
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
    assert.equal(await run('document.querySelector("#desktop-assistant-input").value'),'周三晚上写半小时');
    assert.deepEqual(await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[],title:"读取事项"})'),beforeQuestions);
    await run('document.querySelector("#desktop-assistant-input").value="周五交报告，周三20点写半小时";true');await click('[data-send]');
    for(let i=0;i<40;i++){if(!await run('document.querySelector("[data-preview]").hidden'))break;await wait();}
    assert.ok(await run('Boolean(document.querySelector("[data-draft-key=deadlineDate]"))'));
    await click('[data-confirm]');
    for(let i=0;i<40;i++){if(await run('document.querySelector("[data-status]").textContent.includes("已完成 1 项安排")'))break;await wait();}
    const reports=await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[],title:"读取事项"})');
    const report=reports.find(row=>row.title==='同一份报告');assert.ok(report);assert.equal(reports.filter(row=>row.title==='同一份报告').length,1);
    assert.equal(report.anchor.start,'2026-11-18T20:00:00+08:00');assert.equal(report.anchor.end,'2026-11-18T20:30:00+08:00');assert.equal(report.deadline.date,'2026-11-20');
    await run('document.querySelector("#desktop-assistant-input").value="迟到结果检查";true');await click('[data-send]');
    for(let i=0;i<40&&!releaseLate;i++)await wait();assert.ok(releaseLate);
    await click('#desktop-assistant-dialog [data-close]');await wait();await click('#desktop-assistant-open');
    releaseLate();
    for(let i=0;i<40;i++){if(!await run('document.querySelector("[data-send]").disabled'))break;await wait();}
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),true,'Closing invalidates late parse results even after reopening');
    assert.deepEqual(await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[],title:"读取事项"})'),reports);
    await click('#desktop-assistant-dialog [data-close]');
    await run('jeeWeaveAssistantActions({action:"call",name:"workspace.skeleton",args:["workbench"]})');await click('#desktop-assistant-open');
    await run('document.querySelector("#desktop-assistant-input").value="明天交线性代数作业并关联课程";true');
    await click('[data-send]');
    for(let i=0;i<30;i++){if(!await run('document.querySelector("[data-preview]").hidden'))break;await wait();}
    assert.equal(await run('document.querySelectorAll(".assistant-draft-step").length'),2);
    assert.ok(await run('document.querySelector(".assistant-assumptions").textContent.includes("新建")'));
    await run('(()=>{const f=document.querySelector("[data-draft-key=title]");f.value="线性代数课程";f.dispatchEvent(new Event("input"));document.querySelector("[data-preview]").scrollIntoView({block:"start"});})()');await wait();
    fs.writeFileSync(path.join(root,'assistant-draft.png'),(await win.webContents.capturePage()).toPNG());
    await click('[data-confirm]');
    for(let i=0;i<30;i++){if(await run('document.querySelector("[data-status]").textContent.includes("已完成 2 项安排")'))break;await wait();}
    const newObjects=await run('jeeWeaveAssistantActions({action:"call",name:"objects.list",args:[],title:"读取对象"})');
    const newObject=newObjects.find(o=>o.title==='线性代数课程');assert.ok(newObject);
    const detail=await run('jeeWeaveAssistantActions({action:"call",name:"objects.detail",args:['+JSON.stringify(newObject.id)+'],title:"读取关联"})');
    assert.ok(detail.entries.some(entry=>entry.title==='线性代数作业'),'Confirmed draft creates and links the task using the actual new object ID');
    const imagePath=path.join(root,'tiny.png');fs.writeFileSync(imagePath,nativeImage.createFromBitmap(Buffer.from([0,128,255,255]),{width:1,height:1}).toPNG());
    const choose=dialog.showOpenDialog;dialog.showOpenDialog=async()=>({canceled:false,filePaths:[imagePath]});
    try{await click('[data-image]');for(let i=0;i<30;i++){if(!await run('document.querySelector("[data-image-preview]").hidden'))break;await wait();}assert.equal(await run('document.querySelector("[data-image-preview]").hidden'),false,await run('document.querySelector("[data-status]").textContent'));}finally{dialog.showOpenDialog=choose;}
    await click('[data-remove-image]');
    await run('document.querySelector("#desktop-assistant-input").value="120分钟后提醒我隔离测试";true');
    await click('[data-send]');await wait();assert.ok(await run('document.querySelector("[data-status]").textContent.includes("0 token")'));
    await click('[data-confirm]');for(let i=0;i<50;i++){if((await run('jeeWeaveDesktop.assistant("reminders-list")')).rows.length)break;await wait();}
    let rows=(await run('jeeWeaveDesktop.assistant("reminders-list")')).rows;assert.equal(rows.length,1);
    for(let i=0;i<50;i++){if(await run('document.querySelector("#desktop-today-reminders").textContent.includes("隔离测试")'))break;await wait();}
    assert.ok(await run('document.querySelector("#desktop-today-reminders").textContent.includes("隔离测试")'),'Today contains the newly scheduled reminder');
    await click('#desktop-assistant-dialog [data-close]');
    await run('jeeWeaveAssistantActions({action:"open",view:"today"})');await wait();
    fs.writeFileSync(path.join(root,'today-reminders.png'),(await win.webContents.capturePage()).toPNG());
    await click('#desktop-reminders-open');await wait();assert.equal(await run('document.querySelector(".main").dataset.activeView'),'reminders');
    assert.equal(await run('document.querySelector("#desktop-reminders-page").hidden'),false);
    assert.ok(await run('document.querySelector("#desktop-reminders-open svg").getBoundingClientRect().width<=24'));
    fs.writeFileSync(path.join(root,'reminders-page.png'),(await win.webContents.capturePage()).toPNG());
    await click('[data-add-reminder]');await wait();assert.equal(await run('document.querySelector("#desktop-reminder-dialog").open'),true);
    await run('(()=>{const f=document.querySelector("[data-reminder-form]");f.elements.mode.value="attention";f.elements.mode.dispatchEvent(new Event("change"));})()');
    assert.ok(await run('document.querySelector("[data-reminder-form]").elements.at.closest("label").hidden'));
    await run('(()=>{const f=document.querySelector("[data-reminder-form]");f.elements.mode.value="timed";f.elements.mode.dispatchEvent(new Event("change"));})()');
    fs.writeFileSync(path.join(root,'reminder-panel.png'),(await win.webContents.capturePage()).toPNG());
    await click('[data-reminder-close]');
    await run('jeeWeaveAssistantActions({action:"open",view:"settings"})');await wait();
    await run('document.querySelector("#desktop-ai-settings").scrollIntoView({block:"start"});true');await wait();
    fs.writeFileSync(path.join(root,'settings-ai.png'),(await win.webContents.capturePage()).toPNG());


    const quiet=await run('jeeWeaveDesktop.assistant("reminder-add",{mode:"silent",title:"静默样例",date:new Date().toLocaleDateString("sv-SE")})');
    const caution=await run('jeeWeaveDesktop.assistant("reminder-add",{mode:"attention",title:"长期注意样例"})');
    assert.equal(quiet.ok,true,JSON.stringify(quiet));assert.equal(caution.ok,true,JSON.stringify(caution));
    await run('jeeWeaveAssistantActions({action:"open",view:"today"})');await wait();
    for(let i=0;i<30;i++){if(await run('document.querySelector("#desktop-today-reminders").textContent.includes("长期注意样例")'))break;await wait();}
    assert.ok(await run('document.querySelector("#desktop-today-reminders").textContent.includes("静默样例")'));
    assert.ok(await run('document.querySelector("#desktop-today-reminders").textContent.includes("长期注意样例")'));
    fs.writeFileSync(path.join(root,'today-reminders.png'),(await win.webContents.capturePage()).toPNG());
    await run('jeeWeaveDesktop.assistant("reminder-state",'+JSON.stringify({id:caution.row.id,archived:true})+')');
    await run('jeeWeaveAssistantActions({action:"open",view:"settings"})');await run('jeeWeaveAssistantActions({action:"open",view:"today"})');await wait();
    for(let i=0;i<30;i++){if(!await run('document.querySelector("#desktop-today-reminders").textContent.includes("长期注意样例")'))break;await wait();}
    assert.ok(!await run('document.querySelector("#desktop-today-reminders").textContent.includes("长期注意样例")'));
    await run('jeeWeaveDesktop.assistant("reminder-cancel",'+JSON.stringify({id:quiet.row.id})+')');
    await run('jeeWeaveDesktop.assistant("reminder-cancel",'+JSON.stringify({id:caution.row.id})+')');
    const cancelResult=await run('jeeWeaveDesktop.assistant("reminder-cancel",'+JSON.stringify({id:rows[0].id})+')');assert.equal(cancelResult.ok,true,JSON.stringify(cancelResult));
    assert.equal((await run('jeeWeaveDesktop.assistant("reminders-list")')).rows.length,0);
    await run('jeeWeaveAssistantActions({action:"item",title:"电脑助手事项",date:"2026-11-01",time:"18:00"})');
    await run('jeeWeaveAssistantActions({action:"event",title:"电脑助手会议",date:"2026-11-01",time:"14:00",endTime:"15:00"})');
    await run('jeeWeaveAssistantActions({action:"note",title:"电脑助手笔记"})');
    const saved=(await run('jeeWeaveDesktop.readWorkspace()')).workspace;
    assert.ok(JSON.stringify(saved).includes('电脑助手笔记'));assert.ok(JSON.stringify(saved).includes('2026-11-01T15:00:00+08:00'));
    const queried=await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[],title:"查看事项"})');assert.ok(queried.some(row=>row.title==='电脑助手事项'));
    await assert.rejects(run('jeeWeaveAssistantActions({action:"call",name:"unregistered.destroy",args:[],title:"无效"})'));
    await assert.rejects(run('jeeWeaveAssistantActions({action:"delete",title:"all"})'));

    await run('(async()=>{const {runDraft}=await import("../../shared/packages/features/assistant/assistant-core.mjs");await runDraft({action:"draft",steps:[{action:"call",name:"courses.create",args:[{name:"助手课程草稿测试",totalWeeks:20,startDate:"2026-10-26"}]},{action:"call",name:"courses.saveCourse",args:[{title:"推断课程",weekday:2,periodStart:1,periodEnd:2,weeksText:"每周"}]},{action:"call",name:"objects.assign",args:['+JSON.stringify(newObject.id)+',{collection:"courseEntry",id:"@1.id",containerId:"@0.id"}]}]},jeeWeaveAssistantActions);})()');
    const courseDetail=await run('jeeWeaveAssistantActions({action:"call",name:"objects.detail",args:['+JSON.stringify(newObject.id)+'],title:"核对课程关联"})');
    assert.ok(courseDetail.entries.some(entry=>entry.ref.collection==='courseEntry'));
    const basketball=await run('jeeWeaveAssistantActions({action:"call",name:"courses.saveCourse",args:[{title:"篮球",weekday:3,periodStart:3,periodEnd:4,weeksText:"每周"}]})');
    const activeTable=await run('jeeWeaveAssistantActions({action:"call",name:"courses.current",args:[]})');
    await run('jeeWeaveAssistantActions({action:"note",title:"锻炼笔记：运动后记录感受"})');
    const notes=await run('jeeWeaveAssistantActions({action:"call",name:"journal.list",args:[]})');
    fitnessRefs={course:{collection:'courseEntry',containerId:activeTable.id,id:basketball.id},note:{collection:'journalEntry',id:notes.find(row=>row.body.includes('锻炼笔记')).id}};
    await click('#desktop-assistant-open');
    await run('document.querySelector("#desktop-assistant-input").value="创建新的提高身体素质对象，关联所有篮球课与锻炼笔记，拟在事项中加入每周锻炼计划";document.querySelector("[data-send]").click();true');
    for(let i=0;i<30;i++){if(await run('!document.querySelector("[data-send]").disabled'))break;await wait();}
    assert.equal(await run('document.querySelectorAll(".assistant-draft-step").length'),4);
    assert.ok(!await run('document.querySelector("[data-status]").textContent.includes("未通过")'));
    await click('[data-confirm]');
    for(let i=0;i<30;i++){if(await run('document.querySelector("[data-status]").textContent.includes("已完成 4 项安排")'))break;await wait();}
    assert.ok(await run('document.querySelector("[data-status]").textContent.includes("已完成 4 项安排")'));
    const fitness=await run('jeeWeaveAssistantActions({action:"call",name:"objects.list",args:[]})');
    const fitnessObject=fitness.find(row=>row.title==='提高身体素质');assert.ok(fitnessObject);
    const fitnessDetail=await run('jeeWeaveAssistantActions({action:"call",name:"objects.detail",args:['+JSON.stringify(fitnessObject.id)+']})');
    assert.equal(fitnessDetail.entries.length,3);
    const fitnessItems=await run('jeeWeaveAssistantActions({action:"call",name:"items.list",args:[]})');
    assert.deepEqual(fitnessItems.find(row=>row.title==='每周锻炼计划').anchor.weekdays,[1,3,5]);
    await click('#desktop-assistant-dialog [data-close]');
    await click('#desktop-assistant-open');
    await run('document.querySelector("#desktop-assistant-input").value="挂起请求用于插件停用检查";document.querySelector("[data-send]").click();true');
    for(let i=0;i<30&&!pendingRequest;i++)await wait();assert.equal(pendingRequest,true);
    await run('jeeWeaveAssistantActions({action:"call",name:"plugins.set",args:["assistant",false]})');
    for(let i=0;i<30&&!requestAborted;i++)await wait();assert.equal(requestAborted,true);
    assert.equal(await run('document.querySelector("#desktop-assistant-open")'),null);
    assert.equal(await run('document.querySelector("#desktop-assistant-dialog")'),null);
    assert.equal(await run('document.querySelector("#desktop-ai-settings")'),null);
    assert.equal((await run('jeeWeaveDesktop.assistant("settings-get")')).ok,false);
    assert.equal((await run('jeeWeaveDesktop.assistant("reminders-list")')).ok,true);
    assert.ok(fs.existsSync(path.join(root,'assistant-secrets.bin')));
    await click('.nav [data-view="plugins"]');
    await click('#desktop-module-assistant');await wait();
    assert.equal(await run('document.querySelectorAll("#desktop-assistant-dialog").length'),1);
    assert.equal((await run('jeeWeaveDesktop.assistant("settings-get")')).textKeySaved,true);
    const preserved=await run('jeeWeaveDesktop.assistant("reminder-add",{mode:"attention",title:"插件停用后保留"})');
    await click('#desktop-reminders-open');await wait();
    await run('jeeWeaveAssistantActions({action:"call",name:"plugins.set",args:["reminders",false]})');
    assert.equal(await run('document.querySelector("#desktop-reminders-page")'),null);
    assert.equal(await run('document.querySelector("#desktop-reminder-dialog")'),null);
    assert.equal(await run('document.querySelector("#desktop-today-reminders")'),null);
    assert.equal((await run('jeeWeaveDesktop.assistant("reminders-list")')).ok,false);
    assert.equal((await run('jeeWeaveDesktop.assistant("settings-get")')).ok,true);
    await run('jeeWeaveAssistantActions({action:"call",name:"plugins.set",args:["reminders",true]})');await wait();
    assert.equal(await run('document.querySelectorAll("#desktop-reminders-page").length'),1);
    assert.ok((await run('jeeWeaveDesktop.assistant("reminders-list")')).rows.some(row=>row.id===preserved.row.id));
    await run('jeeWeaveDesktop.assistant("reminder-cancel",'+JSON.stringify({id:preserved.row.id})+')');
    await click('.nav [data-view="plugins"]');await wait();
    fs.writeFileSync(path.join(root,'assistant-plugins.png'),(await win.webContents.capturePage()).toPNG());
    await run('jeeWeaveDesktop.assistant("settings-clear")');
    assert.ok(!fs.existsSync(path.join(root,'assistant-secrets.bin')));
    await click('#desktop-assistant-open');
    await run('document.querySelector("#desktop-assistant-input").value="未配置API也保留想法";true');
    await click('[data-send]');
    for(let i=0;i<30;i++){if(await run('document.querySelector("[data-status]").textContent.includes("未生成操作")'))break;await wait();}
    assert.ok(await run('document.querySelector("[data-status]").textContent.includes("密钥")'));
    assert.equal(await run('document.querySelector("[data-preview]").hidden'),true);
    assert.equal(await run('document.querySelector("#desktop-assistant-input").value'),'未配置API也保留想法');

    console.log('Desktop assistant: encrypted settings, image IPC, zero-token reminder registration/cancel, item/event/note writes, fitness object/course/note links and weekly plan, independent plugin toggles and live cancellation, 950/1280 layout passed.');
    clearTimeout(timer);app.exit(0);
  }catch(error){console.error(error);clearTimeout(timer);app.exit(1);}
});});
require('../main.cjs');
