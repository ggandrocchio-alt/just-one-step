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
 if(scroll.clientHeight<1||scroll.getBoundingClientRect().height<1||!list.getClientRects().length)return null;
 const days=list.querySelectorAll('.day');let lo=0,hi=days.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(days[mid].getBoundingClientRect().bottom<=y)lo=mid+1;else hi=mid;}
 const day=days[Math.min(lo,days.length-1)];if(!day)return null;
 const r=day.getBoundingClientRect();if(r.height<1)return null;
 return {date:day.id,fraction:clamp((y-r.top)/Math.max(1,r.height),0,1)};
}
function align(a,y){
 const day=a&&q(a.date);if(!day||scroll.clientHeight<1||!day.getClientRects().length)return;
 const r=day.getBoundingClientRect();
 scroll.scrollTop+=r.top+r.height*a.fraction-y;
}
function month(){
 if(layoutMode!=='timeline')return;
 const a=anchor(scroll.getBoundingClientRect().top+12);
 if(a)q('month').textContent=format(dayOf(a.date),{weekday:'short',day:'numeric',month:'short',year:'numeric'});
}
function localMinute(value){
 const d=new Date(value);return (d.getHours()*60)+d.getMinutes()+d.getSeconds()/60;
}
function eventCard(row,k){
 const event=text('article','event','');event.style.setProperty('--event',colorHex(row.color));
 let time=row.all?'Tutto il giorno':row.from===k?clock.format(row.begin):'Continua';
 if(!row.kind&&!row.all&&row.from===k&&row.to===k&&row.finish>row.begin)time+='–'+clock.format(row.finish);
 if(!row.all&&row.from!==k&&row.to===k)time+=' fino alle '+clock.format(row.finish);
 event.append(text('h4','',row.title||'Evento senza titolo'),text('span','',time+(row.kind==='routine'?' · Routine':row.kind==='action'?' · Azione':row.kind==='project'?' · Progetto':row.kind==='date'?' · Data':'')));event.setAttribute('role','button');event.tabIndex=0;event.onclick=()=>openEvent(row,k);event.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openEvent(row,k);}};return event;
}
function requestAction(day,time,newAction=false){
 setActionFeedback('');
 bridge.chooseSlot(day,time,newAction);
}
function setActionFeedback(message){
 const feedback=q('actionFeedback');
 feedback.hidden=!message;
 feedback.textContent=message;
}
window.showCalendarActionError=setActionFeedback;
function defaultActionTime(date,now=new Date()){
 if(dateKey(date)<dateKey(now))return '';
 if(dateKey(date)>dateKey(now))return '09:00';
 const start=now.getHours()*60+now.getMinutes()+1;
 for(let minute=Math.min(1439,Math.ceil(start/15)*15);minute<1440&&minute>=start;minute++){
  const h=Math.floor(minute/60),m=minute%60;
  const candidate=new Date(date);candidate.setHours(h,m,0,0);
  if(candidate>now&&candidate.getHours()===h&&candidate.getMinutes()===m)
   return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
 }
 return '';
}
function newActionButton(date){
 if(!bridge?.chooseSlot||!defaultActionTime(date))return null;
 const button=text('button','calendar-new-action','＋ Nuova azione');
 button.type='button';
 button.setAttribute('aria-label','Nuova azione, '+dayLabel(date));
 button.onclick=()=>{
  const time=defaultActionTime(date);
  if(time)requestAction(dateKey(date),time,true);
  else setActionFeedback('Scegli un giorno futuro per programmare l’azione.');
 };
 return button;
}
function drawHours(day,rows,k){
 const grid=text('div','hour-grid',''),rail=text('div','hour-rail',''),events=text('div','hour-events','');
 for(let h=0;h<24;h++)rail.append(text('div','hour-slot',String(h).padStart(2,'0')+':00'));
 if(bridge?.chooseSlot&&k>=dateKey(new Date())){
  const slots=text('div','hour-options',''), date=dayOf(k);
  let first=true;
  for(let h=0;h<24;h++){
   const choices=[0,15,30,45].filter(m=>{
    const d=new Date(date);d.setHours(h,m,0,0);
    return d.getHours()===h&&d.getMinutes()===m&&d.getTime()>Date.now();
   });
   const slot=text(choices.length?'button':'div','hour-option','');
   if(choices.length){
    const hour=String(h).padStart(2,'0'), pad=m=>String(m).padStart(2,'0');
    slot.type='button';slot.dataset.hour=hour;slot.tabIndex=first?0:-1;first=false;
    slot.setAttribute('aria-label','Programma azione, '+dayLabel(date)+' alle '+hour+':'+pad(choices[0]));
    slot.append(text('span','','＋'));
    slot.onclick=e=>{
     const r=slot.getBoundingClientRect();
     const m=e.detail>0?clamp(Math.floor(4*(e.clientY-r.top)/r.height),0,3)*15:choices[0];
     requestAction(k,hour+':'+pad(choices.includes(m)?m:choices[0]));
    };
    slot.onkeydown=e=>{
     if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
     const buttons=[...slots.querySelectorAll('button')], next=buttons[buttons.indexOf(slot)+(e.key==='ArrowDown'?1:-1)];
     if(next){e.preventDefault();buttons.forEach(b=>b.tabIndex=b===next?0:-1);next.focus();}
    };
   }
   slots.append(slot);
  }
  events.append(slots);
 }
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
let layoutMode='month', selected=now, agendaDays=new Map();
const monthStart=d=>new Date(d.getFullYear(),d.getMonth(),1);
const monthEnd=d=>new Date(d.getFullYear(),d.getMonth()+1,1);
const weekStart=d=>add(d,-((d.getDay()+6)%7));
const dayLabel=d=>format(d,{weekday:'long',day:'numeric',month:'long'});
const kindLabel=row=>row.kind==='routine'?'Routine':row.kind==='action'?'Azione':row.kind==='project'?'Progetto':row.kind==='date'?'Data':row.source||'Calendario';
const eventTime=(row,k)=>{
 if(row.all)return 'Tutto il giorno';
 if(row.from===k)return clock.format(row.begin);
 return 'Continua';
};
function dayButton(d,week){
 const k=dateKey(d),rows=agendaDays.get(k)||[],button=text('button','date-cell'+(rows.length?' has-entries':''),'');
 button.type='button';button.dataset.day=k;
 if(k===today)button.setAttribute('aria-current','date');
 button.setAttribute('aria-pressed',String(k===dateKey(selected)));
 button.setAttribute('aria-label',format(d,{dateStyle:'full'})+(rows.length?', appuntamenti: '+rows.length:''));
 if(week)button.append(text('span','date-weekday',weekday.format(d).replace('.','')));
 button.append(text('span','date-number',String(d.getDate())));
 button.onclick=()=>pickDate(d);return button;
}
function openEvent(row,day){
 if(row.kind==='date'&&row.token&&bridge?.openDate){bridge.openDate(row.token);return;}
 const dialog=q('eventInfo'),label=row.title||'Evento senza titolo',time=eventTime(row,day);
 q('eventKind').textContent=kindLabel(row);q('eventTitle').textContent=label;
 const suffix=!row.kind&&!row.all&&row.from===day&&row.to===day&&row.finish>row.begin?'–'+clock.format(row.finish):'';
 q('eventDate').textContent=dayLabel(dayOf(day))+' · '+time+suffix;
 dialog.showModal();
}
function eventChoice(row,key,week){
 const label=row.title||'Evento senza titolo',time=eventTime(row,key);
 const b=text('button','agenda-open','');b.type='button';b.setAttribute('aria-label',time+', '+label+', '+kindLabel(row));
 b.append(text('span','agenda-title',label),text('span','agenda-arrow','›'));b.lastElementChild.setAttribute('aria-hidden','true');
 b.onclick=()=>openEvent(row,key);
 const line=text('article','agenda-entry','');
 if(week){
  const header=text('div','agenda-entry-header','');
  header.append(text('strong','agenda-time',time),text('span','agenda-kind',kindLabel(row)));line.append(header,b);
 }else line.append(text('strong','agenda-time',time),b);
 return line;
}
function renderProgram(){
 const from=dateKey(selected),to=dateKey(add(selected,30)),seen=new Set(),sections=[];
 q('dateKicker').textContent='Programma';
 q('dateHeading').textContent=format(selected,{day:'numeric',month:'short'})+' – '+format(add(selected,29),{day:'numeric',month:'short',year:'numeric'});
 q('periodPrev').setAttribute('aria-label','30 giorni precedenti');q('periodNext').setAttribute('aria-label','30 giorni successivi');
 q('dateGrid').replaceChildren();q('dateGrid').hidden=true;
 for(const [day,rows] of [...agendaDays].sort(([a],[b])=>a.localeCompare(b))){
  if(day<from||day>=to)continue;
  const section=text('section','program-day','');section.append(text('h2','program-heading',dayLabel(dayOf(day))));
  for(const row of rows.slice().sort((a,b)=>Number(b.all)-Number(a.all)||a.begin-b.begin)){
   if(seen.has(row.identity))continue;seen.add(row.identity);section.append(eventChoice(row,day,true));
  }
  if(section.childElementCount>1)sections.push(section);
 }
 const host=q('selectedAgenda');host.classList.remove('daily-rail');host.classList.add('program-list');
 host.replaceChildren(...(sections.length?sections:[text('p','agenda-empty','Nessun evento nel periodo')]));
}
function renderDates(){
 if(layoutMode==='timeline')return;
 if(layoutMode==='program'){renderProgram();return;}
 q('dateGrid').hidden=false;q('selectedAgenda').classList.remove('program-list');
 const week=layoutMode==='agenda',grid=q('dateGrid'),active=dateKey(selected);
 const focus=grid.contains(document.activeElement)?document.activeElement.dataset.day:null;
 q('dateKicker').textContent=week?'Agenda':'Calendario Timeline';
 q('dateHeading').textContent=week?dayLabel(selected):format(selected,{month:'long',year:'numeric'});
 q('periodPrev').setAttribute('aria-label',week?'Settimana precedente':'Mese precedente');
 q('periodNext').setAttribute('aria-label',week?'Settimana successiva':'Mese successivo');
 grid.classList.toggle('week-grid',week);
 const cells=[];
 if(week){
  const first=weekStart(selected);
  for(let i=0;i<7;i++)cells.push(dayButton(add(first,i),true));
 }else{
  const first=monthStart(selected);
  for(const name of ['Lun','Mar','Mer','Gio','Ven','Sab','Dom'])cells.push(text('span','date-weekday',name));
  for(let i=0;i<(first.getDay()+6)%7;i++)cells.push(text('span','',''));
  for(let d=first;d<monthEnd(selected);d=add(d,1))cells.push(dayButton(d,false));
 }
 grid.replaceChildren(...cells);
 if(focus)grid.querySelector('[data-day="'+focus+'"]')?.focus({preventScroll:true});
 const rows=(agendaDays.get(active)||[]).slice().sort((a,b)=>Number(b.all)-Number(a.all)||a.begin-b.begin);
 const content=rows.length?rows.map(row=>eventChoice(row,active,week)):[text('p','agenda-empty','Nessun appuntamento')];
 const addAction=newActionButton(selected);
 const header=text('div','calendar-agenda-header','');
 if(!week)header.append(text('h2','agenda-heading','Appuntamenti di '+dayLabel(selected)));
 if(addAction)header.append(addAction);
 if(header.childElementCount)content.unshift(header);
 q('selectedAgenda').classList.toggle('daily-rail',week);q('selectedAgenda').replaceChildren(...content);
}
function pickDate(date){
 selected=date;setActionFeedback('');
 const first=layoutMode==='program'?date:layoutMode==='agenda'?weekStart(date):monthStart(date);
 const last=layoutMode==='program'?add(first,30):layoutMode==='agenda'?add(first,7):monthEnd(date);
 if(first<start||last>end){
  start=add(first,-42);end=add(last,91);draw(false);refreshTimeline();
 }else renderDates();
}
function selectLayout(mode){
 layoutMode=mode;setActionFeedback('');const timeline=mode==='timeline';
 document.querySelectorAll('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===mode)));
 q('continuousToolbar').hidden=!timeline;q('datePanel').hidden=timeline;q('selectedAgenda').hidden=timeline;
 list.hidden=!timeline;q('earlier').hidden=!timeline;q('later').hidden=!timeline;
 const chosen=new Date(selected);scroll.scrollTop=0;draw(false);
 if(timeline){
  const k=dateKey(chosen);
  if(q(k))align({date:k,fraction:0},scroll.getBoundingClientRect().top+1);
  month();
 }else if(mode==='program')pickDate(chosen);
}
window.openContinuousTimeline=()=>{if(layoutMode!=='timeline')selectLayout('timeline');};
for(const tab of document.querySelectorAll('[data-layout]'))tab.onclick=()=>selectLayout(tab.dataset.layout);
for(const [id,diff] of [['periodPrev',-1],['periodNext',1]])q(id).onclick=()=>{
 if(layoutMode==='program'){pickDate(add(selected,30*diff));return;}
 if(layoutMode==='agenda'){pickDate(add(selected,7*diff));return;}
 const first=new Date(selected.getFullYear(),selected.getMonth()+diff,1);
 const max=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
 pickDate(add(first,Math.min(max,selected.getDate())-1));
};
let timelineWasHidden=false;
function draw(keep=true){
 const visible=scroll.clientHeight>0&&scroll.getBoundingClientRect().height>0;
 if(layoutMode==='timeline'&&!visible)timelineWasHidden=true;
 const y=scroll.getBoundingClientRect().top+4,a=keep&&layoutMode==='timeline'&&!timelineWasHidden&&visible?anchor(y):null;
 const byDay=new Map(),seen=new Set(), first=dateKey(start), last=dateKey(end), sources=new Map(calendars.map(c=>[String(c.id),c.name]));
 for(const item of data){
  const [title,begin,finish,all,id,color,kind,token]=item;if(hiddenIds.has(String(id)))continue;
  const identity=JSON.stringify([title,begin,finish,all,id,kind,token]);if(seen.has(identity))continue;seen.add(identity);
  const from=key(begin,all), to=key(Math.max(begin,finish-1),all);
  for(let d=dayOf(from<first?first:from),k=dateKey(d);k<last&&k<=to;d=add(d,1),k=dateKey(d)){
   if(!byDay.has(k))byDay.set(k,[]);
   byDay.get(k).push({title,begin,finish,all,color,from,to,kind,token,source:sources.get(String(id)),identity});
  }
 }
 agendaDays=byDay;
 if(layoutMode!=='timeline'){renderDates();return;}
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
  const addAction=newActionButton(d);
  if(addAction){if(hourly)addAction.classList.add('calendar-hourly-add');el.append(addAction);}
  if(hourly)drawHours(el,rows,k);
  fragment.append(el);
 }
 list.replaceChildren(fragment);
 if(!visible)return;timelineWasHidden=false;
 if(a)align(a,y);
 else{const k=dateKey(selected);if(q(k))align({date:k,fraction:0},scroll.getBoundingClientRect().top+1);else goToday();}
 month();
}
function goToday(){
 selected=dayOf(today);const section=q(today);if(section){const top=scroll.getBoundingClientRect().top+1;align({date:today,fraction:0},top);month();}
}
function setZoom(next,a,y){
 // A zoom explicitly selects its anchored day. Merely scrolling to the layout
 // controls (above the list) must not change the selected date for Month/Agenda.
 if(a)selected=dayOf(a.date);
 zoom=clamp(next,min,max);
 const s=document.documentElement.style;
 s.setProperty('--space',Math.round(10*zoom)+'px');s.setProperty('--day',Math.round(66*zoom)+'px');
 s.setProperty('--title',Math.round(8+7*zoom)+'px');s.setProperty('--date',Math.round(12+10*zoom)+'px');s.setProperty('--time',Math.round(8+4*zoom)+'px');
 s.setProperty('--slot',Math.round(34+(zoom-zoomHours)*62)+'px');
 const changeMode=hourly!==(zoom>=zoomHours);
 hourly=zoom>=zoomHours;
 q('hours').setAttribute('aria-pressed',String(hourly));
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
 if(layoutMode!=='timeline'||e.touches.length!==2)return;const m=metrics(e);if(m.distance<8)return;
 const top=scroll.getBoundingClientRect().top,y=top+1,a=anchor(top+12);pinch={a:a&&{date:a.date,fraction:0},distance:m.distance,zoom,y};if(e.cancelable)e.preventDefault();
},{passive:false});
scroll.addEventListener('touchmove',e=>{
 if(!pinch||e.touches.length!==2)return;
 if(e.cancelable)e.preventDefault();
 const m=metrics(e);setZoom(pinch.zoom*m.distance/pinch.distance,pinch.a,pinch.y);
},{passive:false});
for(const event of ['touchend','touchcancel'])scroll.addEventListener(event,e=>{if(pinch&&e.touches.length<2){pinch=null;persist();}});
for(const [id,delta] of [['less',-.18],['more',.18]])q(id).onclick=()=>{const top=scroll.getBoundingClientRect().top,y=top+1,a=anchor(top+12);setZoom(zoom+delta,a&&{date:a.date,fraction:0},y);persist();};
scroll.addEventListener('scroll',()=>{if(!prevFrame)prevFrame=requestAnimationFrame(()=>{prevFrame=0;month();});},{passive:true});
q('today').onclick=goToday;
q('hours').hidden=!bridge?.chooseSlot;
q('hours').onclick=()=>{
 const top=scroll.getBoundingClientRect().top,y=top+1,a=anchor(top+12);
 // Keep the visible day at the top when switching between days and hours.
 setZoom(hourly?1:1.55,a&&{date:a.date,fraction:0},y);persist();
};
function extendTimeline(first,last){
 // Include the bridge's padding when checking its maximum accepted range.
 if(+add(last,1)-+add(first,-1)>320*86400000){
  q('status').textContent='Hai raggiunto la finestra massima consultabile.';return;
 }
 start=first;end=last;draw();refreshTimeline();
}
q('earlier').onclick=()=>extendTimeline(add(start,-28),end);
q('later').onclick=()=>extendTimeline(start,add(end,28));
function toggleCalendarPanel(open){
 q('calendar-panel').hidden=!open;
 q('calendar-toggle').setAttribute('aria-expanded',String(open));
}
function updateCalendarControls(){
 const count=calendars.filter(c=>!hiddenIds.has(String(c.id))).length;
 const toggle=q('calendar-toggle');
 toggle.disabled=false;
 toggle.textContent=calendars.length?'Calendari · '+count+'/'+calendars.length+' ▾':'Calendari ▾';
 for(const item of q('calendars').querySelectorAll('input'))item.checked=!hiddenIds.has(item.value);
 q('all').disabled=!calendars.length||count===calendars.length;
 q('none').disabled=count===0;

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
window.revealScheduledActions=()=>{
 if(!hiddenIds.delete('jos:scheduled-actions'))return;
 updateCalendarControls();draw();
};
window.openScheduledDay=key=>{
 if(typeof key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(key))return;
 const day=dayOf(key);if(dateKey(day)!==key)return;
 selected=day;
 if(day<start||day>=end){
  const first=weekStart(day);start=add(first,-42);end=add(first,91);
 }
 // Explicitly opening an action reveals only its source for this session.
 hiddenIds.delete('jos:scheduled-actions');
 updateCalendarControls();selectLayout('timeline');refreshTimeline();
};
q('allow').onclick=()=>{if(bridge)bridge.grant();};
q('refresh').onclick=refreshTimeline;
if(!Number.isFinite(zoom))zoom=1;
setZoom(zoom);selectLayout('month');refreshTimeline();
