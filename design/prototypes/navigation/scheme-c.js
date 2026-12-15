// Scheme C. Only the standalone preview remembers the two shortcuts.
const defaultPair=['calendar','space'];
const shortNames={today:'今天',calendar:'日历',space:'空间',tasks:'事项',courses:'课表',notes:'笔记',inbox:'收件',tools:'更多',add:'快速记录'};
const shortcuts=['calendar','space','courses','tasks','notes','inbox'];
const routeIcons={today:'today',courses:'course',notes:'note',add:'plus',tools:'more'};
const quickIcon=k=>glyph(routeIcons[k]||k);
const routesById={0:'tasks',1:'courses',2:'notes',3:'inbox',12:'calendar',13:'space'};
const prefKey='jiwei-preview-nav-c-v1';
function readPair(){
 try{
  const value=window.self===window.top&&JSON.parse(localStorage.getItem(prefKey));
  if(Array.isArray(value)&&new Set(value).size===2&&value.length===2&&value.every(k=>shortcuts.includes(k)))return value
 }catch{}
 return [...defaultPair]
}
let pair=readPair(),proposal=[],slotIndex=0;
const makeBar=entries=>['today',entries[0],'add',entries[1],'tools'];
function navigation(page){
 const routes=makeBar(pair);
 const root=stack.length?stack[0][0]:page;
 const here=page==='add'?'add':routes.includes(root)?root:'tools';
 return routes.map(k=>'<button data-a="'+k+'" aria-label="'+shortNames[k]+'" aria-current="'+(k===here)+'" class="'+(k==='add'?'add':'')+'">'+quickIcon(k)+(k==='add'?'':shortNames[k])+'</button>').join('')
}
function editShortcuts(){
 const preview=makeBar(proposal).map((k,i)=>{
  const j=i===1?0:i===3?1:-1;
  const icon=quickIcon(k)+'<span>'+(k==='add'?'新建':shortNames[k])+'</span>';
  return j<0?'<div>'+icon+'</div>':b('slot:'+j,icon,j===slotIndex?'editing':'')
 }).join('');
 const options=shortcuts.map(k=>{
  const state=proposal[slotIndex]===k?'selected':proposal.includes(k)?'swap':'';
  return b('place:'+k,quickIcon(k)+'<b>'+shortNames[k]+'</b><small>'+(state==='swap'?'交换位置':state?'已选择':'')+'</small>','pick-route '+state)
 }).join('');
 return bar('自定义底栏',b('tools','取消','short'))+
 '<p class="small">点选左侧或右侧快捷位，再选择要放入的功能。</p>'+
 '<div class="nav-preview">'+preview+'</div>'+
 '<div class="subline"><b>'+(slotIndex?'右侧':'左侧')+'快捷位</b>'+b('swap','左右对调','short')+'</div>'+
 '<div class="route-options">'+options+'</div>'+
 '<div class="subline"><b>常用组合</b>'+b('defaultNav','恢复默认','short')+'</div>'+
 '<div class="presets">'+[['courses','tasks'],['notes','inbox'],['calendar','tasks']].map(([l,r])=>b('pair:'+l+','+r,shortNames[l]+' + '+shortNames[r])).join('')+'</div>'+
 primary('commitNav','保存底栏')+'<p class="small nav-tip">固定保留今天、＋ 和更多。换下的功能可在更多中找到。</p>'
}
function handleNav(action,value){
 if(action==='customize'){proposal=[...pair];slotIndex=0;openPage('customize')}
 else if(action==='slot')slotIndex=Number(value);
 else if(action==='swap')proposal.reverse();
 else if(action==='defaultNav')proposal=[...defaultPair];
 else if(action==='pair')proposal=value.split(',');
 else if(action==='place'){
  if(proposal[1-slotIndex]===value)proposal.reverse();
  else proposal[slotIndex]=value
 }else if(action==='commitNav'){
  pair=[...proposal];
  if(window.self===window.top){try{localStorage.setItem(prefKey,JSON.stringify(pair))}catch{}}
  home('today')
 }else return false;
 return true
}
const dailyTasks=[{title:'整理答辩演示稿',done:false},{title:'校对实验数据',done:true}];
function checkList(){
 return '<div class="check-list">'+dailyTasks.map((t,i)=>'<button data-a="check:'+i+'" aria-pressed="'+t.done+'"><i>'+(t.done?ico('ok'):'')+'</i><span>'+t.title+'</span></button>').join('')+'</div>'
}
function todayView(pending){
 const v=pending[0],n=pending.length;
 const label='<div class="today-top"><h1>今天</h1><small>12 月 14 日　星期一</small></div>';
 const feature=v?'<section class="priority">'+(variant===4?pet:'')+'<small>'+esc(v.from)+(v.change?' · 刚刚':'')+'</small><h2>'+esc(v.change?'彩排时间有变':v.title)+'</h2><p>'+esc(v.change||v.text)+'</p>'+b((v.id===0?'quick:':'open:')+v.id,(v.change?'核对改期':v.id===0?'安排彩排':'查看消息')+ico('go'),'priority-btn')+'</section>':empty('消息已处理完');
 const agendaItems=items.filter(x=>onDay(x,0)).sort((a,b)=>a.time-b.time);
 const course=line('courses','calendar','高等数学','14:00 – 15:00 · 教学楼 203');
 const later=line('calendar','clock','英语读书会','19:00 – 20:00 · 线上');
 return label+(variant===2?campus:'')+
 '<div class="day-label"><b>待处理 · '+n+'</b>'+b('inbox','查看收件'+ico('go'))+'</div>'+feature+
 '<div class="day-label"><b>接下来</b>'+b('calendar','完整日历'+ico('go'))+'</div>'+
 '<div class="day-list">'+[[840,course],[1140,later],...agendaItems.map(t=>[t.time,line('open:'+t.id,'clock',(t.state==='done'?'✓ ':'')+t.title,rangeOf(t)+(t.id===0?' · 图书馆 302':' · '+projects[t.project]))])].sort((a,b)=>a[0]-b[0]).map(row=>row[1]).join('')+'</div>'+
 (items[0].state==='scheduled'&&!items[0].received?b('simulate','模拟收到改期通知'+ico('go'),'try-change'):'')+
 '<div class="day-label"><b>今日事项</b>'+b('tasks',dailyTasks.filter(t=>t.done).length+' / '+dailyTasks.length+ico('go'))+'</div>'+checkList()
}
function extraView(page,back){
 const heading=bar(shortNames[page],stack.length?back:'');
 if(page==='courses')return heading+group('周一 · 12 月 14 日')+'<section class="priority"><small>14:00 – 15:00</small><h2>高等数学</h2><p>教学楼 203</p></section>'+soft('calendar','查看当天安排');
 if(page==='tasks')return heading+group('今日事项')+checkList()+group('已安排')+(items.filter(scheduled).map(record).join('')||empty('还没有排期事项'));
 return heading+line('add','plus','随手记','先收进待处理')+group('最近记录')+(items.filter(t=>t.from==='随手记').map(record).join('')||'<div class="source"><b>彩排备忘</b><p>提前测试投影，准备一份离线演示稿。</p></div>')
}
