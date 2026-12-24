import {readIcs} from './ics.mjs';
import {attachPullSync} from '../pull-sync.mjs?v=13';
let imports=[],data={calendars:[],events:[]},status='';
const file=document.getElementById('calendarFile'),remove=document.getElementById('removeCalendars');
const key='jos-local-calendars-v1';
try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))imports=saved;}catch{}
const origin=location.origin;
let serial=0,windowFrom=0,windowTo=0;
const askParent=()=>parent.postMessage({type:'jos-calendar-request',from:windowFrom,to:windowTo,sequence:serial},origin);
const save=next=>{
  try{localStorage.setItem(key,JSON.stringify(next));imports=next;return true;}
  catch{status='Il browser non può salvare altri calendari.';return false;}
};
window.DeviceCalendar={
  openDate:parent===window?null:token=>parent.postMessage({type:'jos-calendar-open-date',token,sequence:serial},origin),
  chooseSlot:parent===window?null:(day,time,newAction)=>parent.postMessage({type:'jos-calendar-choose-slot',day,time,newAction},origin),
  canRead:()=>true,
  grant:()=>file.click(),
  load(from,to,sequence){
    serial=sequence;windowFrom=from;windowTo=to;askParent();
    const colors=[0x006970,0x6943a0,0x895014,0x13704b];
    const calendars=data.calendars.slice(),events=data.events.slice();
    for(const [i,c] of imports.entries()){
      const id='import:'+c.name,color=colors[i%colors.length];calendars.push({id,name:c.name,color});
      for(const row of c.events)if(row[2]>from&&row[1]<to)events.push([...row,id,color]);
    }
    queueMicrotask(()=>{
      if(serial!==sequence)return;
      window.calendarResult(sequence,{calendars,events},null);
      if(status)document.getElementById('status').textContent=status;
    });
  }
};
document.getElementById('importCalendar').onclick=()=>file.click();
remove.hidden=!imports.length;
remove.onclick=()=>{if(confirm('Rimuovere i calendari importati da questo browser?')&&save([])){remove.hidden=true;status='Calendari importati rimossi.';window.refreshTimeline();}};
file.onchange=async()=>{
  const f=file.files[0];file.value='';if(!f)return;
  try{
    if(f.size>2_000_000)throw Error('Il file supera il limite di 2 MB.');
    const c=readIcs(await f.text(),f.name.replace(/\.ics$/i,''));
    if(!c.events.length)throw Error('Nessun evento utilizzabile trovato.');
    const next=[...imports.filter(x=>x.name!==c.name),c];if(next.length>12)throw Error('Importa fino a 12 calendari.');
    if(save(next))status=c.events.length+' eventi importati'+(c.ignored?' · alcune ricorrenze o voci non sono state importate.':'.');
    remove.hidden=!imports.length;
  }catch(e){status=e.message;}
  window.refreshTimeline();
};
window.addEventListener('message',e=>{
  if(e.origin!==origin||e.source!==parent||e.data?.type!=='jos-calendar-data')return;
  if(e.data.payload?.sequence!==serial)return;
  data=e.data.payload;
  const colors=[0x006970,0x6943a0,0x895014,0x13704b];
  const calendars=data.calendars.slice(),events=data.events.slice();
  for(const [i,c] of imports.entries()){
    const id='import:'+c.name,color=colors[i%colors.length];calendars.push({id,name:c.name,color});
    for(const row of c.events)if(row[2]>windowFrom&&row[1]<windowTo)events.push([...row,id,color]);
  }
  window.calendarResult(serial,{calendars,events},null);
  if(status)document.getElementById('status').textContent=status;
});
await import('./timeline.js?v=41');
const initial=new URLSearchParams(location.hash.slice(1)), focus=initial.get('scheduled');
if(focus)window.openScheduledDay(focus);
else {
  if(initial.get('layout')==='timeline')window.openContinuousTimeline();
  askParent();
}
window.addEventListener('message',e=>{
  if(e.origin!==origin||e.source!==parent)return;
  if(e.data?.type==='jos-calendar-action-error'&&typeof e.data.message==='string')window.showCalendarActionError(e.data.message);
  if(e.data?.type==='jos-calendar-refresh')askParent();
  if(e.data?.type==='jos-calendar-open-scheduled')window.openScheduledDay(e.data.day);
  if(e.data?.type==='jos-calendar-reveal-actions')window.revealScheduledActions();
  if(e.data?.type==='jos-calendar-layout-timeline')window.openContinuousTimeline();
});

const timelineScroller=document.getElementById('scroll');
let pullId=0;
attachPullSync({
  surface:timelineScroller,top:()=>timelineScroller.scrollTop<=1,anchor:()=>document.querySelector('header'),
  refresh:()=>new Promise(resolve=>{
    const id=++pullId;
    const finish=result=>{window.removeEventListener('message',read);clearTimeout(timeout);resolve(result);};
    const read=e=>{if(e.origin===origin&&e.source===parent&&e.data?.type==='jos-calendar-pull-result'&&e.data.id===id)finish(e.data.result);};
    const timeout=setTimeout(()=>finish('La sincronizzazione non ha ancora risposto.'),30000);
    window.addEventListener('message',read);
    parent.postMessage({type:'jos-calendar-pull-sync',id},origin);
  })
});
