const fixedAgenda=[[840,900,'高等数学','教学楼 203'],[1140,1200,'英语读书会','线上']];
const scheduled=x=>x.time!=null;
const endOf=x=>x.time+x.duration;
const rangeOf=x=>fmt(x.time)+' – '+fmt(endOf(x));
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const planner=document.querySelector('#planner');
let undoPlan,noticeTimer;
function clearNotice(){
 clearTimeout(noticeTimer);
 $('#notice').hidden=true;
 $('#notice').replaceChildren();
 undoPlan=null;
}
const dayLabel=d=>d===0?'今天':'12/'+(14+d);
const onDay=(x,d)=>scheduled(x)&&x.day===d;
const weekNames=[...'一二三四五六日'];
function showPlan(x,initialDay=x.change?0:x.day??0){
 let day=initialDay;
 const moving=scheduled(x),duration=x.duration||30;
 const start=x.change?x.suggest:x.time??900;
 const occupied=()=>[...(day===0?fixedAgenda:[]),...items.filter(v=>v!==x&&onDay(v,day)&&v.state!=='done').map(v=>[v.time,endOf(v),v.title])].sort((a,b)=>a[0]-b[0]);
 let busy=occupied();
 const pad=n=>fmt(n).padStart(5,'0');
 const picks=[start];
 for(const n of [900,960,1020,1080,1200,1260]){
  if(picks.length===3)break;
  if(n!==start&&!busy.some(([a,z])=>n<z&&n+duration>a))picks.push(n);
 }
 planner.innerHTML=`
 <div class="between"><small><select aria-label="安排日期" id="planDay">${weekNames.map((w,i)=>'<option value="'+i+'" '+(i===day?'selected':'')+'>12 月 '+(14+i)+' 日 · '+(i?'周'+w:'今天')+'</option>').join('')}</select>${x.id===0?'　图书馆 302':''}</small>${b('dismiss','取消','short')}</div>
 <h2 id="planTitle">${esc(x.title)}</h2>
 <p class="excerpt">${esc(x.change||x.text)}</p>
 ${moving?'<p class="comparison">原定 '+dayLabel(x.day)+' '+rangeOf(x)+' → <strong id="newRange"></strong></p>':''}
 <div class="picks">${picks.map((n,i)=>b('pick:'+n,fmt(n)+'<small>'+(i===0?(x.change?'新通知':moving?'原时间':x.id===0?'通知时间':'建议'):'备选')+'</small>')).join('')}</div>
 <div class="fields"><label>开始<input id="begin" type="time" required></label><label>结束<input id="finish" type="time" required></label></div>
 <div id="availability" role="status"></div>
 <label class="project-choice">归属项目<select id="planProject">${projects.map((t,i)=>'<option value="'+i+'" '+(i===x.project?'selected':'')+'>'+esc(t)+'</option>').join('')}</select></label>
 <button class="primary" data-a="save">${moving?'确认改期':'确认安排'}</button>`;
 const begin=$('#begin'),finish=$('#finish'),status=$('#availability'),save=planner.querySelector('[data-a=save]');
 const minutes=input=>input.valueAsNumber/60000;
 function update(){
  const n=minutes(begin),e=minutes(finish);
  const collision=busy.find(([a,z])=>n<z&&e>a);
  const error=!Number.isFinite(n+e)?'请填完整起止时间':n>=e?'结束时间需晚于开始时间':collision?'与「'+collision[2]+'」冲突 · '+fmt(collision[0])+'–'+fmt(collision[1]):'';
  save.disabled=!!error;
  status.classList.toggle('blocked',!!error);
  status.textContent=error||'✓  '+(e-n)+' 分钟 · 当天无冲突';
  if(error&&collision&&e>n){
   const length=e-n;
   let next=n;
   for(const [a,z] of busy)if(next<z&&next+length>a)next=z;
   if(next+length<1440)status.insertAdjacentHTML('beforeend',b('free:'+next,'改到 '+fmt(next),'short'));
  }
  if(moving)$('#newRange').textContent=dayLabel(day)+' '+begin.value+' – '+finish.value;
  planner.querySelectorAll('.picks button').forEach((el,i)=>{
   el.setAttribute('aria-pressed',picks[i]===n);
   if(!i&&day!==initialDay)el.querySelector('small').textContent='同一时间';
   else if(!i)el.querySelector('small').textContent=x.change?'新通知':moving?'原时间':x.id===0&&!day?'通知时间':'建议';
   if(i>0)el.querySelector('small').textContent=busy.some(([a,z])=>picks[i]<z&&picks[i]+(e>n?e-n:duration)>a)?'有冲突':'备选';
  });
 }
 function choose(n,length){
  begin.value=pad(n);
  finish.value=pad(Math.min(n+length,1439));
  update();
 }
 $('#planDay').onchange=event=>{
  day=Number(event.target.value);
  busy=occupied();
  update();
 };
 begin.oninput=finish.oninput=update;
 planner.onclick=event=>{
  event.stopPropagation();
  const key=event.target.closest('button')?.dataset.a;
  if(!key){
   const r=planner.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)planner.close();
   return;
  }
  if(key==='dismiss')return planner.close();
  const n=minutes(begin),e=minutes(finish);
  if(key!=='save')return choose(Number(key.split(':')[1]),e>n?e-n:duration);
  update();
  if(save.disabled)return;
  const previousDay=selectedDay,before={...x,history:[...x.history]},offset=screenEl.scrollTop;
  if(moving&&(day!==x.day||x.change||n!==x.time||e!==endOf(x)))x.history.unshift((x.change||'手动修改')+'　'+dayLabel(x.day)+' '+rangeOf(x)+' → '+(day===x.day?'':dayLabel(day)+' ')+fmt(n)+' – '+fmt(e));
  if(current==='calendar')selectedDay=day;
  Object.assign(x,{day,time:n,duration:e-n,project:Number($('#planProject').value),state:'scheduled',change:''});
  planner.close();
  render();
  screenEl.scrollTop=offset;
  const row=screenEl.querySelector(':is(.day-list,.schedule) [data-a="open:'+x.id+'"]');
  if(row){
   row.scrollIntoView({block:'nearest',behavior:reducedMotion()?'instant':'smooth'});
   if(!reducedMotion())row.animate([{backgroundColor:'var(--tint)',transform:'translateY(-7px)'},{backgroundColor:'transparent',transform:'none'}],{duration:620,easing:'ease-out'});
  }
  const notice=$('#notice');
  notice.innerHTML='<span role="status">'+(moving?'已改至 ':'已加入 ')+dayLabel(day)+' '+rangeOf(x)+'</span>'+b('undo','撤销');
  notice.hidden=false;
  undoPlan=()=>{selectedDay=previousDay;Object.assign(x,before);clearNotice();render();screenEl.scrollTop=offset};
  function expire(){
   if(notice.matches(':focus-within,:hover'))noticeTimer=setTimeout(expire,1500);
   else clearNotice();
  }
  noticeTimer=setTimeout(expire,8500);
 };
 choose(start,duration);
 planner.showModal();
 planner.scrollTop=0;
}
