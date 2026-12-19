'use strict';
const q=id=>document.getElementById(id), scroll=q('scroll'), list=q('days'), bridge=window.DeviceCalendar;
const text=(tag,cls,value)=>{const e=document.createElement(tag);e.className=cls;e.textContent=value;return e};
const dateKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const add=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const dayOf=k=>new Date(+k.slice(0,4),+k.slice(5,7)-1,+k.slice(8,10));
const utcKey=n=>new Date(n).toISOString().slice(0,10), key=(n,all)=>all?utcKey(n):dateKey(new Date(n));
const format=(d,opts)=>new Intl.DateTimeFormat('it-IT',opts).format(d);
const weekday=new Intl.DateTimeFormat('it-IT',{weekday:'short'}), clock=new Intl.DateTimeFormat('it-IT',{hour:'2-digit',minute:'2-digit'});
const now=add(new Date(),0), today=dateKey(now), monday=add(now,-(now.getDay()+6)%7);
let start=add(monday,-42),end=add(monday,91),data=[],sequence=0,zoom=Number(localStorage.getItem('timeline.zoom')||1),prevFrame=0;
let calendars=[], hourly=false;
const zoomHours=1.30;
let hiddenIds=new Set();
try{const saved=JSON.parse(localStorage.getItem('timeline.hidden')||'[]');if(Array.isArray(saved))hiddenIds=new Set(saved.map(String));}catch(_){}
const colorHex=(color,fallback=0x536cc3)=>'#'+((Number(color)||fallback)&0xffffff).toString(16).padStart(6,'0');

const min=.55,max=1.65,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function anchor(y){
 const days=list.querySelectorAll('.day');let lo=0,hi=days.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(days[mid].getBoundingClientRect().bottom<=y)lo=mid+1;else hi=mid;}
 const day=days[Math.min(lo,days.length-1)];if(!day)return null;
 const r=day.getBoundingClientRect();
 return {date:day.id,fraction:clamp((y-r.top)/Math.max(1,r.height),0,1)};
}
function align(a,y){
 const day=a&&q(a.date);if(!day)return;
 const r=day.getBoundingClientRect();
 scroll.scrollTop+=r.top+r.height*a.fraction-y;
}
function month(){
 const a=anchor(scroll.getBoundingClientRect().top+4);
 if(agenda)q('month').textContent=format(agendaDay,{month:'long',year:'numeric'});
 else if(a)q('month').textContent=format(dayOf(a.date),{month:'long',year:'numeric'});
}
function localMinute(value){
 const d=new Date(value);return (d.getHours()*60)+d.getMinutes()+d.getSeconds()/60;
}
function eventCard(row,k){
 const event=text('article','event','');event.style.setProperty('--event',colorHex(row.color));
 let time=row.all?'Tutto il giorno':row.from===k?clock.format(row.begin):'Continua';
 if(!row.all&&row.from===k&&row.to===k&&row.finish>row.begin)time+='–'+clock.format(row.finish);
 if(!row.all&&row.from!==k&&row.to===k)time+=' fino alle '+clock.format(row.finish);
 event.append(text('h4','',row.title||'Evento senza titolo'),text('span','',time));return event;
}
function drawHours(day,rows,k){
 const grid=text('div','hour-grid',''),rail=text('div','hour-rail',''),events=text('div','hour-events','');
 for(let h=0;h<24;h++)rail.append(text('div','hour-slot',String(h).padStart(2,'0')+':00'));
 const chunks=rows.filter(r=>!r.all).map(row=>{
  const begin=row.from===k?localMinute(row.begin):0;
  let end=row.to===k?localMinute(row.finish):1440;
  // Midnight belongs at the bottom of the ending day; the repeated DST hour
  // is grouped by wall time, so simultaneous blocks get separate lanes.
  if(end===0&&row.finish>row.begin&&key(row.finish,false)!==k)end=1440;
  end=Math.min(1440,Math.max(begin+12,end));
  return {row,begin,end};
 }).sort((a,b)=>a.begin-b.begin||a.end-b.end);
 let cluster=[],lanes=[],until=0;
 function flush(){
  const count=lanes.length;
  for(const entry of cluster){
   const el=eventCard(entry.row,k);
   el.classList.add('hour-event');
   el.style.top=(entry.begin/14.4)+'%';
   el.style.height=((entry.end-entry.begin)/14.4)+'%';
   el.style.left=(entry.lane*100/count)+'%';
   el.style.width=(100/count)+'%';
   events.append(el);
  }
  cluster=[];lanes=[];until=0;
 }
 for(const entry of chunks){
  if(cluster.length&&entry.begin>=until)flush();
  let lane=lanes.findIndex(stop=>stop<=entry.begin);
  if(lane===-1)lane=lanes.length;
  lanes[lane]=entry.end;entry.lane=lane;until=Math.max(until,entry.end);cluster.push(entry);
 }
 flush();
 grid.append(rail,events);day.append(grid);
}
let agendaDay=now, agenda=!!q('monthPanel'), agendaData=new Map();
function renderAgenda(){
 const grid=q('monthGrid');if(!grid)return;
 const active=dateKey(agendaDay), year=agendaDay.getFullYear(),m=agendaDay.getMonth(), first=new Date(year,m,1);
 const focusDate=grid.contains(document.activeElement)?document.activeElement.dataset.date:null;
 q('monthTitle').textContent=format(agendaDay,{month:'long',year:'numeric'});
 const items=['Lun','Mar','Mer','Gio','Ven','Sab','Dom'].map(n=>text('span','month-weekday',n));
 for(let b=0;b<(first.getDay()+6)%7;b++)items.push(text('span','',''));
 for(let d=first;d.getMonth()===m;d=add(d,1)){
  const k=dateKey(d), selected=k===active, events=agendaData.get(k)||[];
  const button=text('button',events.length?'has-events':'',String(d.getDate()));
  button.type='button';button.dataset.date=k;button.setAttribute('aria-pressed',String(selected));
  button.setAttribute('aria-label',format(d,{dateStyle:'full'})+(events.length?', eventi: '+events.length:''));
  if(k===today)button.setAttribute('aria-current','date');
  const chosen=d;button.onclick=()=>{agendaDay=chosen;renderAgenda();};items.push(button);
 }
 grid.replaceChildren(...items);
 if(focusDate)grid.querySelector('[data-date="'+focusDate+'"]')?.focus({preventScroll:true});
 const rows=(agendaData.get(active)||[]).slice().sort((a,b)=>Number(b.all)-Number(a.all)||a.begin-b.begin);
 const content=rows.length?rows.map(row=>eventCard(row,active)):[text('p','empty-agenda','Nessun appuntamento')];
 q('dayAgenda').replaceChildren(text('h3','',format(agendaDay,{dateStyle:'full'})),...content);
}
function pickAgenda(d){
 agendaDay=d;const first=new Date(d.getFullYear(),d.getMonth(),1), last=new Date(d.getFullYear(),d.getMonth()+1,1);
 if(first<start||last>end){start=add(first,-14);end=add(last,28);draw(false);refreshTimeline();}
 else renderAgenda();
}
function selectView(next){
 agenda=next;q('monthPanel').hidden=!next;list.hidden=next;q('earlier').hidden=next;q('later').hidden=next;
 q('agendaView').setAttribute('aria-pressed',String(next));q('timelineView').setAttribute('aria-pressed',String(!next));
 document.body.classList.toggle('agenda-only',next);
 if(next){scroll.scrollTop=0;renderAgenda();}else{
  const fixed=q(dateKey(agendaDay));
  if(fixed)align({date:fixed.id,fraction:0},scroll.getBoundingClientRect().top+4);
  month();
 }
}
function draw(keep=true){
 const y=scroll.getBoundingClientRect().top+4,a=keep?anchor(y):null;
 const byDay=new Map(), first=dateKey(start), last=dateKey(end);
 for(const item of data){
  const [title,begin,finish,all,id,color]=item;if(hiddenIds.has(String(id)))continue;
  const from=key(begin,all), to=key(Math.max(begin,finish-1),all);
  for(let d=dayOf(from<first?first:from),k=dateKey(d);k<last&&k<=to;d=add(d,1),k=dateKey(d)){
   if(!byDay.has(k))byDay.set(k,[]);
   byDay.get(k).push({title,begin,finish,all,color,from,to});
  }
 }
 agendaData=byDay;renderAgenda();
 const fragment=document.createDocumentFragment();
 for(let d=start;d<end;d=add(d,1)){
  const k=dateKey(d),m=String(d.getMonth()+1);
  if(d.getDate()===1||k===first){
   const heading=text('h2','month-divider',format(d,{month:'long',year:'numeric'}));
   heading.dataset.month=m;fragment.append(heading);
  }
  if(d.getDay()===1){
   const week=text('h2','week','Settimana del '+format(d,{day:'numeric',month:'long',year:'numeric'}));
   week.dataset.month=m;fragment.append(week);
  }
  const el=text('section','day'+(k===today?' today':'')+(hourly?' hourly':''),'');
  el.id=k;el.dataset.month=m;el.setAttribute('aria-label',format(d,{dateStyle:'full'}));
  const title=text('h3','','');title.append(text('b','',String(d.getDate())),text('span','',weekday.format(d)));
  if(k===today)title.append(text('span','todayChip','Oggi'));
  const entries=text('div','entries',''), rows=byDay.get(k)||[];
  rows.sort((a,b)=>Number(b.all)-Number(a.all)||a.begin-b.begin);
  for(const row of rows)if(!hourly||row.all)entries.append(eventCard(row,k));
  if(!hourly&&!rows.length)entries.append(text('p','empty','Nessun evento'));
  if(hourly&&!entries.childElementCount)entries.hidden=true;
  el.append(title,entries);
  if(hourly)drawHours(el,rows,k);
  fragment.append(el);
 }
 list.replaceChildren(fragment);
 if(!agenda){if(a)align(a,y);else goToday();}
 month();
}
function goToday(){
 const section=q(today);if(section){const top=scroll.getBoundingClientRect().top+8;align({date:today,fraction:0},top);month();}
}
function setZoom(next,a,y){
 zoom=clamp(next,min,max);
 const s=document.documentElement.style;
 s.setProperty('--space',Math.round(10*zoom)+'px');s.setProperty('--day',Math.round(66*zoom)+'px');
 s.setProperty('--title',Math.round(8+7*zoom)+'px');s.setProperty('--date',Math.round(12+10*zoom)+'px');s.setProperty('--time',Math.round(8+4*zoom)+'px');
 s.setProperty('--slot',Math.round(34+(zoom-zoomHours)*62)+'px');
 const changeMode=hourly!==(zoom>=zoomHours);
 hourly=zoom>=zoomHours;
 document.body.classList.toggle('compact',zoom<.78);q('density').value=Math.round(zoom*100)+'%';
 q('density').title=hourly?'Griglia oraria':'Vista per giorni';
 if(changeMode&&list.firstElementChild)draw(false);

 q('less').disabled=zoom<=min;q('more').disabled=zoom>=max;
 if(a)align(a,y);month();
}
function persist(){localStorage.setItem('timeline.zoom',String(zoom));}
let pinch=null;
function metrics(e){const [a,b]=e.touches;return {y:(a.clientY+b.clientY)/2,distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};}
scroll.addEventListener('touchstart',e=>{
 if(e.touches.length!==2)return;const m=metrics(e);if(m.distance<8)return;
 pinch={a:anchor(m.y),distance:m.distance,zoom};if(e.cancelable)e.preventDefault();
},{passive:false});
scroll.addEventListener('touchmove',e=>{
 if(!pinch||e.touches.length!==2)return;
 if(e.cancelable)e.preventDefault();
 const m=metrics(e);setZoom(pinch.zoom*m.distance/pinch.distance,pinch.a,m.y);
},{passive:false});
for(const event of ['touchend','touchcancel'])scroll.addEventListener(event,e=>{if(pinch&&e.touches.length<2){pinch=null;persist();}});
for(const [id,delta] of [['less',-.18],['more',.18]])q(id).onclick=()=>{const y=scroll.getBoundingClientRect().top+scroll.clientHeight*.42;setZoom(zoom+delta,anchor(y),y);persist();};
scroll.addEventListener('scroll',()=>{if(!prevFrame)prevFrame=requestAnimationFrame(()=>{prevFrame=0;month();});},{passive:true});
q('today').onclick=()=>{if(agenda){pickAgenda(now);month();}else goToday();};
if(q('agendaView'))q('agendaView').onclick=()=>selectView(true);
if(q('timelineView'))q('timelineView').onclick=()=>selectView(false);
for(const [id,diff] of [['monthPrev',-1],['monthNext',1]])if(q(id))q(id).onclick=()=>{pickAgenda(new Date(agendaDay.getFullYear(),agendaDay.getMonth()+diff,1));month();};
q('earlier').onclick=()=>{if((end-start)/86400000<315){start=add(start,-28);draw();refreshTimeline();}else q('status').textContent='Hai raggiunto la finestra massima consultabile.';};
q('later').onclick=()=>{if((end-start)/86400000<315){end=add(end,28);draw();refreshTimeline();}else q('status').textContent='Hai raggiunto la finestra massima consultabile.';};
function toggleCalendarPanel(open){
 q('calendar-panel').hidden=!open;
 q('calendar-toggle').setAttribute('aria-expanded',String(open));
}
function updateCalendarControls(){
 const count=calendars.filter(c=>!hiddenIds.has(String(c.id))).length;
 const toggle=q('calendar-toggle');
 toggle.disabled=!calendars.length;
 toggle.textContent=calendars.length?'Calendari · '+count+'/'+calendars.length+' ▾':'Calendari ▾';
 for(const item of q('calendars').querySelectorAll('input'))item.checked=!hiddenIds.has(item.value);
 q('all').disabled=!calendars.length||count===calendars.length;
 q('none').disabled=count===0;
 if(!calendars.length)toggleCalendarPanel(false);
}
function saveCalendarVisibility(){
 localStorage.setItem('timeline.hidden',JSON.stringify([...hiddenIds]));
 updateCalendarControls();draw();
}
function renderCalendars(next){
 calendars=next;
 const target=q('calendars');target.replaceChildren();
 for(const item of calendars){
  const label=text('label','calendar-item',''), box=document.createElement('input');
  box.type='checkbox';box.value=String(item.id);
  box.addEventListener('change',()=>{
   if(box.checked)hiddenIds.delete(box.value);else hiddenIds.add(box.value);
   saveCalendarVisibility();
  });
  const dot=text('span','calendar-dot','');dot.style.backgroundColor=colorHex(item.color);
  dot.setAttribute('aria-hidden','true');
  label.append(box,dot,text('span','',item.name||'Calendario Google'));target.append(label);
 }
 updateCalendarControls();
}
q('calendar-toggle').onclick=()=>toggleCalendarPanel(q('calendar-panel').hidden);
q('all').onclick=()=>{for(const c of calendars)hiddenIds.delete(String(c.id));saveCalendarVisibility();};
q('none').onclick=()=>{for(const c of calendars)hiddenIds.add(String(c.id));saveCalendarVisibility();};
window.calendarResult=(id,result,error)=>{
 if(id!==sequence)return;
 if(error){
  if(error==='permission'){data=[];renderCalendars([]);draw();q('connect').hidden=false;}
  q('status').textContent=error==='permission'?'Accesso al calendario non concesso.':'Non riesco a leggere il calendario. Riprova con ↻.';return;
 }
 renderCalendars(result.calendars);data=result.events;draw();
 q('status').textContent=result.calendars.length?'':'Non ci sono ancora calendari o date di progetto.';
};
function refreshTimeline(){
 if(!bridge||!bridge.canRead()){
  ++sequence; // Ignore results queued before access was revoked.
  if(data.length||calendars.length){data=[];renderCalendars([]);draw();}
  q('connect').hidden=false;q('status').textContent=bridge?'':'La sincronizzazione si prova nell’app Android.';return;
 }
 q('connect').hidden=true;q('status').textContent='Aggiornamento…';
 bridge.load(+add(start,-1),+add(end,1),++sequence);
}
window.refreshTimeline=refreshTimeline;
q('allow').onclick=()=>{if(bridge)bridge.grant();};
q('refresh').onclick=refreshTimeline;
if(!Number.isFinite(zoom))zoom=1;
if(agenda)selectView(true);setZoom(zoom);draw(false);refreshTimeline();
