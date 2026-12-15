let variant=Number(new URLSearchParams(location.search).get('style'));
let cursor=0,filter=0;
if(Number.isInteger(variant)&&variant>=1&&variant<=5){
 document.body.dataset.style=variant;
 document.querySelector('header small').textContent=['','雾蓝','墨迹','轨道','小栗','刻度'][variant];
 if(window.self===window.top)document.querySelector('header small').innerHTML='<a href="styles.html">五套方案</a>';
}
const campus=`<svg viewBox="0 0 340 92" class="campus" aria-hidden="true">
<g stroke="#645b45" fill="none" stroke-linejoin="round" stroke-width="1.2">
<path d="M0 84q80-6 157 0t182-1M42 80V54l36-19 32 17v27M35 55h82M49 49h52M123 82V36h72v46M116 36l44-25 44 25zM126 31h68M112 40h96m-85 4h72m-75 34h78m-81 4h84M135 45v30m3-30v30m9-30v30m3-30v30m20-30v30m3-30v30m9-30v30m3-30v30M160 11V1l15 3-15 4M155 77V59a5 5 0 0 1 10 0v18M207 81V55h82v28M204 54l19-17h51l19 17m-83-4h76"/>
<path d="M22 83V51m-2 21c-18 0-13-16-8-22-1-16 17-24 19-6 14 13 6 24-6 27m-4-6-6-9m8 2 4-9m282 35V43m-2 24c-14 3-19-11-12-22-4-11 12-38 21-15 10 14 16 35-4 36m-2-11 8-10m-9 17-8-8M54 19q4-4 10 2 1-6 8-6m144 5q5-2 9 3 3-6 8-5"/>
${[49,62,75,88,212,226,240,254,268].map(x=>'<path d="M'+x+' 62h7v12h-7z m3 0v12"/>').join('')}
<circle cx="160" cy="25" r="4"/><path d="M160 22v3l2 1"/></g></svg>`;
const pet=`<svg viewBox="0 0 152 125" class="pet" aria-hidden="true"><g stroke="#443c2b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#cf9158" d="M32 102Q14 88 25 61C7 36 32 25 45 39Q74 26 100 42C114 24 137 44 122 61Q140 100 105 110Z"/><path d="M70 38q-6-22 17-25-2 19-17 25Z" fill="#56a37a"/><path d="M70 38Q50 35 47 20q24-1 23 18Z" fill="#83c58a"/><ellipse cx="74" cy="79" rx="24" ry="16" fill="#f4d5aa" stroke="none"/><path d="M48 65v4m53-4v4m-32 7h9l-5 4-4-4m4 4v3m-7 1q4 3 7-1 4 4 8 1" fill="#443c2b"/><path d="M36 76h9m59 0h9" stroke="#ee946e" stroke-width="5"/><path d="M37 119V92h76v27z" fill="#fffdf0"/><path d="m38 93 37 18 37-18" fill="#ffe498"/><ellipse cx="34" cy="104" rx="10" ry="9" fill="#dfab73"/><ellipse cx="116" cy="104" rx="10" ry="9" fill="#dfab73"/></g></svg>`;
function styledHome(list,saved){
 const total=list.length,first=list[0],history=b('history',ico('history')+'已处理','small flex');
 const titleOf=v=>esc(v.change?'彩排临时改期':v.title), bodyOf=v=>esc(v.change||v.text);
 const next=line('calendar','calendar','高等数学','14:00 – 15:00　·　教学楼 203','summary');
 const savedMeet=scheduled(items[0])&&!items[0].change?group('彩排进度')+record(items[0]):'';
 const lower=v=>line('open:'+v.id,v.id===1?'note':'chat',v.title,v.from);
 const open=(v,t)=>primary('open:'+v.id,t|| (v.change?'核对改期':v.id===0?'安排彩排':'查看消息'));
 const rest=list.slice(1).map(lower).join('');
 const zero=empty('今天的消息都处理好了')+soft('add','记下新内容');
 const date='12 月 14 日　星期一';
 if(variant===1)return '<div class="between"><small>'+date+'</small>'+history+'</div><h1>收件箱 <em>'+total+'</em></h1>'+
 (first?'<div class="apple"><div class="between"><small class="flex"><i class="dot"></i>'+esc(first.from)+'</small><small>'+(first.change?'刚刚':'13:05')+'</small></div><h2>'+titleOf(first)+'</h2><p>'+bodyOf(first)+'</p>'+open(first)+'</div>':zero)+
 (rest?group('待整理')+'<div class="apple rows">'+rest+'</div>':'')+next+savedMeet;
 if(variant===2)return '<div class="between"><div class="date">十二月十四日</div>'+history+'</div>'+campus+'<div class="folio">星期一 <i></i> 待办来信　'+total+' 封</div>'+
 (first?'<div class="letter"><small>来自　'+esc(first.from)+'</small><h2>'+titleOf(first)+'</h2><p>'+bodyOf(first)+'</p>'+b('open:'+first.id,(first.change?'改写原安排':'记到日程里')+ico('go'),'ink')+'</div>':zero)+rest+savedMeet+next;
 if(variant===3){
 const time=items[0].change?fmt(items[0].suggest):scheduled(items[0])?(items[0].day?dayLabel(items[0].day)+' ':'')+fmt(items[0].time):'15:00';
 return '<div class="between"><h1>信号台</h1>'+history+'</div><div class="radar"><small>12 / 14　MON　·　待处理 '+total+'</small><div class="clockface">13:10</div><small>距高等数学开课 50 分钟</small><svg class="orbit" viewBox="0 0 145 145" aria-hidden="true"><g stroke="#86cac9" opacity=".4" stroke-width=".9"><circle cx="73" cy="73" r="64"/><circle cx="73" cy="73" r="45"/><circle cx="73" cy="73" r="31"/><path d="M73 0v145M0 73h145" stroke-dasharray="2 6"/></g><path stroke="#81f7dd" stroke-width="4" d="M15 46A64 64 0 0 1 125 35"/><circle fill="#93ffe9" stroke="none" cx="124" cy="36" r="6"/><circle fill="#f2fefd" stroke="none" cx="73" cy="73" r="5"/></svg></div>'+
 b('calendar','<span>14:00<small>高等数学</small></span><span>'+time+'<small>彩排'+(scheduled(items[0])&&!items[0].change?'':'建议')+'</small></span><span>19:00<small>读书会</small></span>','bands')+
 (first?'<div class="signal"><small>●　'+esc(first.from)+'</small><h2>'+titleOf(first)+'</h2><p>'+bodyOf(first)+'</p>'+open(first,'查看时间与消息')+'</div>':zero)+rest+savedMeet;
 }
 if(variant===4){
 if(cursor>=total)cursor=0;
 const v=list[cursor];
 return '<div class="between"><small>'+date+'</small>'+history+'</div><div class="greet"><h1>下午好呀</h1><p>还有 '+total+' 件小事</p>'+pet+'</div>'+
 (v?'<div class="deck"><div class="between"><small>'+esc(v.from)+'</small><small>'+(cursor+1)+' / '+total+'</small></div><h2>'+titleOf(v)+'</h2><p>'+bodyOf(v)+'</p>'+open(v)+(total>1?b('cycle','先看下一条　→','cycle'):'')+'</div>':zero)+(total>1?'<div class="queue">'+list.filter(item=>item!==v).slice(0,2).map(lower).join('')+'</div>':'')+savedMeet+next
 }
 const shown=list.filter(v=>!filter||v.id===0);
 return '<div class="between spec"><b>MON　12.14</b>'+history+'</div><div class="display"><strong>'+String(total).padStart(2,'0')+'</strong><h1>待处理</h1></div><div class="filters">'+b('all','全部',filter?'':'on')+b('urgent','时间敏感',filter?'on':'')+'</div>'+
 (shown.map((v,j)=>b('open:'+v.id,'<small>0'+(j+1)+'</small><span><b>'+titleOf(v)+'</b><small>'+esc(v.from)+'</small>'+(j===0?'<p>'+bodyOf(v)+'</p>':'')+'</span>'+ico('go'),'brick')).join('')||(filter?soft('all','暂无紧急消息，查看全部'):zero))+savedMeet+next
}
