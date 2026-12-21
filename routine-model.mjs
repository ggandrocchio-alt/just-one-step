// Just One Step routine calendar model (wire-compatible with Android RoutineStore v1).
const DAY=86400000, validators=new Map();
export const newId=()=>crypto.randomUUID();
export const localZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Rome';
const key=/^[A-Za-z0-9_-]{1,80}$/;
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const hhmm=/^([01]\d|2[0-3]):[0-5]\d$/;
export const dateText=ms=>new Date(ms).toISOString().slice(0,10);
function localFormatter(zone){
  if(!validators.has(zone))validators.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
  return validators.get(zone);
}
function wallAsUTC(ms,zone){
  const values=Object.fromEntries(localFormatter(zone).formatToParts(ms).map(({type,value})=>[type,Number(value)]));
  return Date.UTC(values.year,values.month-1,values.day,values.hour,values.minute,values.second);
}
export const civilDay=(now,zone)=>Math.floor(wallAsUTC(now,zone)/DAY)*DAY;
function parsedDay(s){
  if(!dayPattern.test(s)||Number(s.slice(0,4))<1970||Number(s.slice(0,4))>9998)throw Error('Data non valida.');
  const at=Date.parse(s+'T00:00:00Z');
  if(!Number.isFinite(at)||dateText(at)!==s)throw Error('Data non valida.');
  return at;
}
export function normalizeSchedule(s){
  if(s==null)return null;
  const {kind,date,time,zone,every,weekdays}=s;
  if(!['once','daily','weekly','monthly'].includes(kind))throw Error('Frequenza non valida.');
  parsedDay(date);
  if(!hhmm.test(time))throw Error('Orario non valido.');
  if(typeof zone!=='string'||!zone||zone.length>100)throw Error('Fuso orario non valido.');
  localFormatter(zone);
  if(!Number.isInteger(every)||every<1||every>({once:1,monthly:12,weekly:52,daily:366}[kind])||!Number.isInteger(weekdays)||weekdays<0||weekdays>127)throw Error('Intervallo non valido.');
  return {kind,date,time,zone,every,weekdays};
}
const cleanText=(s,max=500)=>{
  if(typeof s!=='string'||s.length>max||/[\r\n\0]/.test(s))throw Error('Testo non valido.');
  return s.trim();
};
export function dueAt(date,time,zone){
  const wall=parsedDay(date)+Number(time.slice(0,2))*3600000+Number(time.slice(3))*60000;
  let exact=Infinity,next=Infinity,nextWall=Infinity;
  for(let i=-2;i<=2;i++){
    const probe=wall+i*DAY,candidate=wall-(wallAsUTC(probe,zone)-probe),actual=wallAsUTC(candidate,zone);
    if(actual===wall)exact=Math.min(exact,candidate);
    else if(actual>wall&&(actual<nextWall||actual===nextWall&&candidate<next)){nextWall=actual;next=candidate;}
  }
  if(exact!==Infinity)return exact;
  if(next!==Infinity)return next;
  throw Error('Orario non valido per il fuso scelto.');
}
const weekday=at=>(new Date(at).getUTCDay()+6)%7;
function occurs(s,anchor,day){
  if(day<anchor)return false;
  const diff=(day-anchor)/DAY;
  if(s.kind==='once')return diff===0;
  if(s.kind==='daily')return diff%s.every===0;
  if(s.kind==='weekly')return Math.floor((diff+weekday(anchor))/7)%s.every===0&&!!((s.weekdays||1<<weekday(anchor))&(1<<weekday(day)));
  const a=new Date(anchor),d=new Date(day),months=(d.getUTCFullYear()-a.getUTCFullYear())*12+d.getUTCMonth()-a.getUTCMonth();
  const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  return months%s.every===0&&d.getUTCDate()===Math.min(a.getUTCDate(),end);
}
export const occurrenceId=(id,generation,date,time)=>id+'_'+generation+'_'+date.replaceAll('-','')+'T'+time.replace(':','');
export function makePlan(input,prior,now){
  const id=input.id||newId(), title=cleanText(input.title),schedule=normalizeSchedule(input.schedule);
  if(!key.test(id)||!title)throw Error('Aggiungi un titolo valido.');
  const projectRef=cleanText(input.projectRef||''),actionRef=input.actionRef||'';
  if(actionRef&&!key.test(actionRef))throw Error('Azione non valida.');
  const steps=(input.steps||[]).map(step=>({id:step.id||newId(),title:cleanText(step.title)}));
  if(steps.length>40||steps.some(step=>!key.test(step.id)||!step.title)||new Set(steps.map(step=>step.id)).size!==steps.length||
    ((schedule?.kind==='once')!==!steps.length))throw Error('Checklist non valida.');
  const old=normalizeSchedule(prior?.schedule);
  const changed=JSON.stringify(schedule)!==JSON.stringify(old);
  const generation=prior?prior.generation+Number(changed):1;
  const cursor=schedule==null?0:prior&&!changed?prior.cursor:
    (schedule.kind==='once'?parsedDay(schedule.date):Math.max(parsedDay(schedule.date),civilDay(now,schedule.zone)))-DAY;
  return {id,title,projectRef,actionRef,schedule,steps,generation,cursor,archived:!!input.archived};
}
export function reconcileSteps(previous,lines){
  const kept=[...previous];
  return lines.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(title=>{
    const i=kept.findIndex(s=>s.title===title);
    return i<0?{id:newId(),title}:kept.splice(i,1)[0];
  });
}
function snapshot(plan,id,localDate,dueAt){
  return {id,definitionId:plan.id,title:plan.title,projectRef:plan.projectRef,actionRef:plan.actionRef,localDate,dueAt,
    routine:plan.schedule?.kind!=='once',status:'active',steps:plan.steps.map(s=>({...s})),checked:[]};
}
export function manualOccurrence(plan,now,history){
  if(!plan||plan.archived||plan.schedule)throw Error('Routine manuale non disponibile.');
  if(history.some(o=>o.definitionId===plan.id&&o.status==='active'))return null;
  return snapshot(plan,plan.id+'_manual_'+newId(),dateText(civilDay(now,localZone())),now);
}
export function markOccurrence(existing,stepId,now){
  if(existing.status!=='active')return null;
  if(stepId&&(!existing.steps.some(s=>s.id===stepId)||existing.checked.includes(stepId)))return null;
  const checked=existing.steps.filter(s=>!stepId||s.id===stepId||existing.checked.includes(s.id)).map(s=>s.id);
  return {...existing,checked,...(checked.length===existing.steps.length?{status:'completed',closedAt:Math.max(now,existing.dueAt)}:{})};
}
export function generateRange(plan,from,to){
  if(!plan||plan.archived||!plan.schedule||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||to-from>370*DAY)return [];
  const s=normalizeSchedule(plan.schedule),anchor=parsedDay(s.date),last=civilDay(to,s.zone);
  const first=Math.max(anchor,civilDay(from,s.zone));
  const result=[];
  for(let d=first;d<=last;d+=DAY){
    if(occurs(s,anchor,d)){
      const date=dateText(d),at=dueAt(date,s.time,s.zone);
      if(at>=from&&at<to)result.push(snapshot(plan,occurrenceId(plan.id,plan.generation,date,s.time),date,at));
    }
    if(s.kind==='once')break;
  }
  return result;
}
const isGeneration=(plan,o)=>o.definitionId===plan.id&&o.id.startsWith(plan.id+'_'+plan.generation+'_');
export function dueChanges(plans,history,now){
  const known=new Map(history.map(o=>[o.id,o])),out=[];
  for(const plan of plans){
    if(plan.archived||!plan.schedule)continue;
    const s=plan.schedule, prior=history.filter(o=>isGeneration(plan,o)), nextActive=history.filter(o=>o.definitionId===plan.id&&o.status==='active');
    let due=[];
    if(s.kind==='once'){
      const at=dueAt(s.date,s.time,s.zone);
      if(at<=now)due=generateRange(plan,at,at+1);
    }else{
      // Current occurrence on first open; catch up from durable history when available, bounded per request.
      const last=prior.reduce((a,b)=>Math.max(a,b.dueAt),0);
      const today=civilDay(now,s.zone);
      const first=last?Math.max(last+1,now-90*DAY):Math.max(now-3*DAY,dueAt(dateText(today),'00:00',s.zone));
      due=generateRange(plan,first,now+1);
    }
    const missing=due.filter(o=>!known.has(o.id));
    if(!missing.length)continue;
    if(s.kind!=='once'){
      for(const active of nextActive)if(active.dueAt<missing[0].dueAt)out.push({...active,status:active.checked.length?'incomplete':'missed',closedAt:missing[0].dueAt});
      for(let i=0;i<missing.length-1;i++)out.push({...missing[i],status:'missed',closedAt:missing[i+1].dueAt});
    }
    out.push(missing.at(-1));
  }
  return out;
}
export const ROUTINES_SOURCE='jos:routines', ACTIONS_SOURCE='jos:scheduled-actions';
export function routineCalendar(plans,history,from,to,now){
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from||to-from>320*DAY)return {calendars:[],events:[]};
  const calendars=[{id:ROUTINES_SOURCE,name:'Routine',color:0x6943a0},{id:ACTIONS_SOURCE,name:'Azioni programmate',color:0x006970}];
  const events=new Map();
  const add=entry=>{
    if(entry.status==='cancelled'||entry.dueAt<from||entry.dueAt>=to)return;
    const source=calendars[entry.routine?0:1];
    events.set(entry.id,[entry.title,entry.dueAt,entry.dueAt+30*60000,false,source.id,source.color]);
  };
  for(const plan of plans){
    // One-off actions are calendar entries from their definition, even when overdue
    // and before another client has written an occurrence to Firebase.
    const start=plan.schedule?.kind==='once'?from:Math.max(from,now);
    if(start<to)for(const entry of generateRange(plan,start,to))add(entry);
  }
  for(const entry of history){
    if(entry.status==='cancelled')events.delete(entry.id);
    else add(entry);
  }
  return {calendars,events:[...events.values()].sort((a,b)=>a[1]-b[1])};
}
