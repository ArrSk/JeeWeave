// Sample week with Monday as the fixed Today.
let objectQuery="",recentTools=[];
let selectedDay=0, spaceFilter=0;
const folded=new Set();
const categoryIcons={
 today:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 more:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
 tasks:'M4 5h4v4H4zM12 7h8M4 16l2 2 4-5m2 3h8',
 course:'M2 8l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 8v7',
 bell:'M4 17l2-3V9a6 6 0 0 1 12 0v5l2 3zM10 20q2 2 4 0',
 globe:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
 objects:'M3 4h7v6H3zM14 14h7v6h-7zM14 7h4v4M6 14v3h4',
 import:'M12 3v11m-4-4 4 4 4-4M4 14v6h16v-6',
 spark:'M10 4q1 8 8 9-7 1-8 8-1-7-8-8 7-1 8-9M19 2v6m-3-3h6',
 plug:'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v3',
 settings:'M3 6h5m4 0h9M8 4h4v4H8zM3 17h10m4 0h4m-8-2h4v4h-4z',
 find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
 overview:'M3 4h18v16H3zM10 4v16m0-8h11'
};
const identifiers=['tasks','course','note','inbox','bell','import','globe','spark','plug','settings','find','overview','calendar','space'];
function glyph(id){
 return categoryIcons[id]?'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+categoryIcons[id]+'"/></svg>':ico(id)
}
function bar(title,end){
 return '<div class="view-title"><h1>'+title+'</h1>'+end+'</div>'
}
function calendarView(){
 const week=weekNames.map((name,i)=>
 '<button data-a="day:'+i+'" class="'+(!i||items.some(x=>onDay(x,i))?'occupied':'')+'" aria-label="12月'+(14+i)+'日，星期'+name+'" aria-pressed="'+(i===selectedDay)+'"><small>'+name+'</small><b>'+(14+i)+'</b></button>').join('');
 const count=(selectedDay?0:2)+items.filter(x=>onDay(x,selectedDay)).length;
 const waiting=items.filter(v=>v.state==='inbox');
 return bar('12 月',b('day:0','今天','today-link'))+
 '<div class="days">'+week+'</div><div class="subline"><b>'+(selectedDay?'12 月 '+(14+selectedDay)+' 日':'今天 · 12 月 14 日')+'</b><small>'+count+' 项安排</small></div>'+
 (count?agenda(selectedDay):empty('这一天暂无示例安排'))+
 (waiting.length?'<details class="pending-list"><summary>从待处理安排 · '+waiting.length+'</summary><div class="day-list">'+waiting.map(x=>line('schedule:'+x.id,'clock',x.title,x.from)).join('')+'</div></details>':'')
}
function agenda(day=0){
 const rows=day?[]:[...fixedAgenda];
 for(const x of items)if(onDay(x,day))rows.push([x.time,endOf(x),(x.state==='done'?'✓ ':'')+x.title,x.id===0?'图书馆 302':projects[x.project],x.id]);
 rows.sort((a,b)=>a[0]-b[0]);
 let end=rows[0][0],out='';
 for(const [n,e,t,m,id] of rows){
  if(n>end){
   const duration=n-end;
   const span=(duration>=60?Math.floor(duration/60)+' 小时 ':'')+(duration%60?duration%60+' 分钟':'');
   out+='<div class="gap-time"><time>'+fmt(end)+'</time><span>空闲 '+span+'</span></div>'
  }
  const inner='<time>'+fmt(n)+'<small>'+fmt(e)+'</small></time><span><b>'+esc(t)+'</b><small>'+esc(m)+'</small></span>';
  if(id===undefined)out+=b('fixed:'+n,inner+ico('go'),'slot-row');
  else{
   const edit=items[id].state==='scheduled';
   out+='<div class="event-pair">'+b('open:'+id,inner+ico('go'),'slot-row linked')+(edit?b('quick:'+id,items[id].change?'核对':'改期','short'):'')+'</div>';
  }
  end=e
 }
 return '<div class="schedule">'+out+'</div>'
}
function searchObjects(){
 return '<label class="find-tool object-find">'+glyph('find')+'<input id="objectSearch" type="search" aria-label="搜索记录" placeholder="搜索项目、标题或原文" value="'+esc(objectQuery)+'"></label>'
}
function matchesObject(v){
 const term=objectQuery.trim().toLowerCase();
 return [projects[v.project],v.title,v.text,v.from,v.change,...v.history].some(t=>t&&t.toLowerCase().includes(term))
}
function spaceView(){
 return bar('项目空间','<small>'+items.length+' 条记录</small>')+searchObjects()+'<div id="results">'+objectResults()+'</div>'
}
function objectResults(){
 const subsets=[items,items.filter(active),items.filter(v=>scheduled(v)&&!v.change&&v.state==='scheduled'),items.filter(v=>v.state==='done'||v.state==='archive')];
 const tabs=['全部','待处理','已安排','已收尾'].map((t,k)=>'<button data-a="scope:'+k+'" aria-pressed="'+(k===spaceFilter)+'">'+t+'</button>').join('');
 const blocks=[1,2,3,0].map(j=>{
  const rows=subsets[spaceFilter].filter(v=>v.project===j&&matchesObject(v));
  if(!rows.length)return '';
  const head='<button class="folder-bar" aria-expanded="'+!folded.has(j)+'" data-a="fold:'+j+'">'+glyph(['inbox','space','course','note'][j])+'<b>'+projects[j]+'</b><small>'+rows.length+'</small>'+ico('go')+'</button>';
  return '<section class="project">'+head+(folded.has(j)?'':rows.map(v=>b('open:'+v.id,'<span>'+esc(v.title)+'</span><small>'+esc(v.state==='scheduled'&&!v.change?(v.day?dayLabel(v.day)+' ':'')+fmt(v.time):desc(v))+'</small>'+ico('go'),'project-row')).join(''))+'</section>'
 }).join('');
 return '<div class="scopes">'+tabs+'</div>'+
 (blocks||empty('当前分类下没有记录')+soft('clearObjects','查看全部项目'))
}
function library(){
 const groups=[['时间与行动',[0,1,4]],['记录与资料',[2,3,6]],['助手与工具',[7,5,10]],['管理',[11,8,9]]];
 const names=tools.slice();
 const visible=id=>!pair.includes(routesById[id]);
 const other=[12,13].filter(visible);
 if(other.length)groups.unshift(['其他视图',other]);
 if(extra){
  const ids=Array.from({length:100},(_,k)=>names.push('模拟功能 '+(k+1))-1);
  groups.push(['模拟扩展',ids])
 }
 const tile=id=>b('tool:'+id,glyph(identifiers[id]||'tools')+'<span>'+esc(names[id])+(visible(id)?'':' · 底栏')+'</span>','tool-tile');
 if(query){
  const aliases=['待办 任务 清单','上课 课程 课表','随手记 记录','消息 通知 待处理','闹钟','课程导入','网址 收藏','AI 对话','扩展','偏好 主题','对象 项目 原文 搜索','汇总','日程 安排','项目空间'];
  const matches=names.map((name,i)=>(name+' '+(aliases[i]||'')).toLowerCase().includes(query.toLowerCase())?i:-1).filter(i=>i>=0);
  return matches.length?'<div class="subline"><b>搜索结果</b><small>'+matches.length+' 项</small></div><div class="tile-grid">'+matches.map(tile).join('')+'</div>':empty('没有找到匹配的功能')+soft('clearQuery','清除搜索')
 }
 const recent=recentTools.filter(i=>visible(i)&&names[i]);
 const resume=recent.length?'<div class="recent"><small>最近</small>'+recent.map(i=>b('tool:'+i,esc(names[i]))).join('')+'</div>':'';
 return resume+groups.map(([group,ids])=>[group,ids.filter(visible)]).filter(([,ids])=>ids.length).map(([name,ids])=>'<section class="category"><h3>'+name+'</h3><div class="tile-grid">'+ids.map(tile).join('')+'</div></section>').join('')
}
function toolsView(){
 return bar('更多',b('customize',glyph('settings')+'自定义底栏','edit-nav'))+
 '<label class="find-tool">'+glyph('find')+'<input type="search" id="search" value="'+esc(query)+'" aria-label="搜索功能" placeholder="搜索功能，如「待办」「课表」"></label><div class="tools">'+library()+'</div>'+
 '<div class="sandbox">'+b('extend',extra?'移除模拟功能':'试加 100 个模拟功能','short')+'</div>'
}
function recordView(x,back){
 const status=x.change?'待核对':({inbox:'待处理',scheduled:'已安排',done:'已完成',archive:'已归档'})[x.state];
 const related=items.filter(v=>x.project&&v.project===x.project&&v!==x);
 const time=scheduled(x)?b('locate','<span><small>'+dayLabel(x.day)+' · 周'+weekNames[x.day]+'</small><b>'+rangeOf(x)+'</b></span>查看日历'+ico('go'),'locate'):'';
 const source=group('原始消息')+'<section class="source"><small>'+esc(x.from)+'</small><p>'+esc(x.text)+'</p></section>';
 const changes=x.history.length?group('改期记录 · '+x.history.length)+'<ol class="changes">'+x.history.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol>':'';
 let actions='';
 if(x.state==='inbox'||x.state==='scheduled')actions+=primary('plan',x.change?'调整原安排':scheduled(x)?'手动改期':'选择时间');
 if(scheduled(x)&&!x.change)actions+=soft('done',x.state==='done'?'撤销完成':'标为完成');
 if(!scheduled(x))actions+=soft('archive',x.state==='archive'?'退回待处理':'仅归档');
 return '<div class="between">'+back+'<small>'+status+'</small></div><h2 class="object-title">'+esc(x.title)+'</h2>'+
 time+(x.change?'<div class="source blue">新通知 · '+esc(x.change)+'</div>':'')+
 source+actions+line('assign','space','归属项目',projects[x.project])+changes+
 (related.length?group('同项目记录')+'<div class="day-list">'+related.map(record).join('')+'</div>':'')+
 (x.id===0&&x.state==='scheduled'&&!x.change&&!x.received?b('simulate','模拟收到改期通知'+ico('go'),'try-change'):'')
}
