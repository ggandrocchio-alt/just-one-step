
import {parse,SOLO,appendAction,appendSingle,oneLine,validDay,calendarDateDetails,projectSchedule,actionReminderKey} from './model.mjs?v=38';
import {dueAt,generateRange} from './routine-model.mjs?v=26';
export const SPANS=[1440,720,360,180],TICKS=[120,60,30,15];
export const minuteLabel=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const slotPattern=/ <!-- gtddemo:action-slot=([\d-]+)\|([\d:]*)\|([A-Za-z0-9_+./:-]+) -->/g;
export function readSlot(tag){
 const m=[...String(tag||'').matchAll(slotPattern)][0];if(!m||!validDay(m[1])||m[2]&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(m[2]))return null;
 try{new Intl.DateTimeFormat('it',{timeZone:m[3]});return {day:m[1],time:m[2],zone:m[3]};}catch{return null;}
}
const projectOf=(q,name)=>name===SOLO?q.solo:q.projects.find(p=>p.name===name);
export function createSlottedAction(doc,name,title,day,time,zone){
 if(!oneLine(title)||!validDay(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!exactWall(day,time,zone))throw Error('Scegli un orario esistente e un titolo.');
 if(name!==SOLO&&(!projectOf(parse(doc),name)||projectOf(parse(doc),name).closed))throw Error('Il progetto non è più attivo.');
 const next=name===SOLO?appendSingle(doc,title):appendAction(doc,name,title),q=parse(next),a=projectOf(q,name).actions.at(-1);
 q.lines[a.i]+=' <!-- gtddemo:action-slot='+day+'|'+time+'|'+zone+' -->';return q.lines.join(q.lf);
}
const fmtCache=new Map();
function parts(at,zone){
 if(!fmtCache.has(zone))fmtCache.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
 const p=Object.fromEntries(fmtCache.get(zone).formatToParts(at).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
}
export function exactWall(day,time,zone){
 try{const first=dueAt(day,time,zone),p=parts(first,zone);return p.day===day&&p.time===time;}catch{return false;}
}
// Java ProjectDate chooses the later instant at fall-back. Routine scheduling remains on dueAt.
export function calendarAt(day,time,zone){
 const first=dueAt(day,time,zone),wall=parts(first,zone),wallMillis=Date.parse(wall.day+'T'+wall.time+':00Z');
 const probe=first+86400000,p=parts(probe,zone),later=wallMillis-(Date.parse(p.day+'T'+p.time+':00Z')-probe);
 return later>first&&parts(later,zone).day===day&&parts(later,zone).time===time?later:first;
}
export function toggleAgendaAction(doc,target,desired,receipt,slot){
 const q=parse(doc),p=projectOf(q,target.name);if(!p||p.closed)throw Error('Azione non disponibile.');
 const matches=p.actions.filter(a=>a.label===target.label&&a.tag===target.tag&&a.done===target.done);
 const a=matches.length===1?matches[0]:null;if(!a)throw Error('Azione cambiata o ambigua. Riapri Agenda.');
 let tag=a.tag;
 if(slot&&!readSlot(tag))tag+=' <!-- gtddemo:action-slot='+slot.day+'|'+slot.time+'|'+slot.zone+' -->';
 tag=tag.replace(/ <!-- gtddemo:agenda-check=[a-f0-9-]+ -->/ig,'')+' <!-- gtddemo:agenda-check='+receipt+' -->';
 q.lines[a.i]=a.before+(desired?'x':' ')+a.after+a.label+tag;return q.lines.join(q.lf);
}
export function localAgenda(q,occurrences,day,from,to,zone){
 const items=[],linked=new Map(),planned=new Set(occurrences.filter(o=>!o.routine&&o.actionRef&&o.status!=='cancelled').map(o=>o.actionRef));
 const add=(a)=>items.push(a);
 for(const p of [...q.projects,...(q.solo?[q.solo]:[])]){
  for(const a of p.actions||[]){
   const key=actionReminderKey(a);if(key)linked.set(key,{a,p});
   if(p.closed&&!a.done)continue;const s=readSlot(a.tag);
   if(!s||planned.has(key)&&!a.done)continue;
   let at=from;try{if(s.time)at=calendarAt(s.day,s.time,s.zone);}catch{continue;}
   if(s.time?at>=from&&at<to:s.day===day)add({id:'action:'+p.name+':'+a.i,kind:'action',title:a.label,at,end:at,all:!s.time,project:p.name,action:a,done:a.done,closed:p.closed});
  }
  if(p.closed)continue;
  const schedule=projectSchedule(p);
  for(const d of (p.dates||[]).filter(d=>d.i!==schedule?.i)){
   const dInfo=calendarDateDetails(d);let at=from;try{if(dInfo.time)at=calendarAt(d.date,dInfo.time,dInfo.zone);}catch{continue;}
   if(dInfo.time?at>=from&&at<to:d.date===day)add({id:'date:'+p.name+':'+d.i,kind:'date',title:d.title,at,end:at,all:!dInfo.time,project:p.name,entry:d});
  }
  if(schedule&&p.name!==SOLO)for(const e of generateRange({id:'project',generation:1,title:p.name,schedule,steps:[]},from,to))add({id:'project:'+p.name+':'+e.dueAt,kind:'project',title:p.name,at:e.dueAt,end:e.dueAt,all:false,project:p.name});
 }
 for(const o of occurrences){
  if(o.status==='cancelled'||o.dueAt<from||o.dueAt>=to)continue;
  if(o.routine){for(const s of o.steps)add({id:o.id+':'+s.id,kind:'routine',title:s.title,at:o.dueAt,end:o.dueAt,all:false,done:o.checked.includes(s.id),occurrence:o,step:s,locked:o.status!=='active'});}
  else{
   const link=linked.get(o.actionRef);
   if(o.actionRef&&!link)continue;
   if(link){if(readSlot(link.a.tag)&&link.a.done)continue;
    add({id:'linked:'+o.id,kind:'action',title:link.a.label,at:o.dueAt,end:o.dueAt,all:false,project:link.p.name,action:link.a,done:link.a.done,closed:link.p.closed,slot:{day:parts(o.dueAt,zone).day,time:parts(o.dueAt,zone).time,zone}});
   }else add({id:o.id,kind:'action',title:o.title,at:o.dueAt,end:o.dueAt,all:false,done:o.status==='completed',occurrence:o,locked:o.status!=='active'});
  }
 }
 return items;
}
export function googleAgenda(events,day,from,to){
 return (events||[]).flatMap((e,i)=>{
 const [title,start,end,all,source,color]=e;
 const visible=all?new Date(start).toISOString().slice(0,10)<=day&&new Date(end).toISOString().slice(0,10)>day:start<to&&end>from;
 return visible?[{id:'google:'+source+':'+i,kind:'google',title,at:all?from:start,end:all?to:end,all,color}]:[];
 });
}
export function clampWindow(zoom,start){zoom=Math.max(0,Math.min(3,zoom));return {zoom,start:Math.min(1440-SPANS[zoom],Math.max(0,Math.floor(start/TICKS[zoom])*TICKS[zoom]))};}
export function zoomWindow(w,delta,focus){const z=Math.max(0,Math.min(3,w.zoom+delta));return clampWindow(z,(w.zoom===0?focus:w.start+SPANS[w.zoom]/2)-SPANS[z]/2);}
export function arrange(items,day,from,to,zone,w){
 const step=TICKS[w.zoom],n=SPANS[w.zoom]/step,begin=w.start,finish=begin+SPANS[w.zoom],slots=Array.from({length:n},(_,i)=>({minute:begin+i*step,items:[]}));
 // Enumerate the actual civil minutes of today once; DST gaps/repeated times remain correctly represented.
 const minuteAt=at=>{const t=parts(at,zone).time;return +t.slice(0,2)*60 + +t.slice(3);};
 const minute=i=>i<=from?0:i>=to?1440:minuteAt(i);
 const all=items.filter(i=>i.all),ranges=[];
 for(const item of items.filter(i=>!i.all).sort((a,b)=>a.at-b.at||a.end-b.end||a.id.localeCompare(b.id))){
  if(item.end<=item.at){const m=minute(item.at);if(item.at>=from&&item.at<to&&m>=begin&&m<finish)slots[Math.floor((m-begin)/step)].items.push(item);continue;}
  let first=Infinity,last=-Infinity;
  // Include each entered real minute with exclusive event end, including partial first/last minute.
  for(let at=Math.max(item.at,from);at<Math.min(item.end,to);at=Math.floor(at/60000)*60000+60000){
   const m=minute(at);if(m<begin||m>=finish)continue;
   const index=Math.floor((m-begin)/step);first=Math.min(first,index);last=Math.max(last,index);
  }
  if(first!==Infinity)ranges.push({...item,first,last});
 }
 ranges.sort((a,b)=>a.first-b.first||a.at-b.at||b.last-a.last);
 const laneEnds=[];for(const e of ranges){let lane=laneEnds.findIndex(end=>end<e.first);if(lane<0)lane=laneEnds.length;laneEnds[lane]=e.last;e.lane=lane;}
 return {slots,ranges,all,lanes:laneEnds.length};
}
export function clockLabel(at,day,zone,end=false,to=0){
 if(end&&at===to)return '24:00';
 const p=parts(at,zone),offset=new Date(at).getTime()-Date.parse(p.day+'T'+p.time+':00Z');
 const prev=parts(at-3600000,zone),next=parts(at+3600000,zone);
 const ambiguous=(prev.day===p.day&&prev.time===p.time)||(next.day===p.day&&next.time===p.time);
 const h=Math.round(-offset/60000),suffix=ambiguous?' (UTC'+(h<0?'-':'+')+minuteLabel(Math.abs(h))+')':'';
 return (p.day===day?'':p.day.slice(8)+'/'+p.day.slice(5,7)+' ')+p.time+suffix;
}
