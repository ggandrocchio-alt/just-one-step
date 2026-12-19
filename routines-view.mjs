import {civilDay,dateText,dueAt,dueChanges,generateRange,localZone,makePlan,manualOccurrence,markOccurrence,newId,reconcileSteps,routineCalendar} from './routine-model.mjs';
const types={manual:'Avvio manuale',daily:'Ogni giorno',workdays:'Giorni feriali',weekly:'Ogni settimana',monthly:'Ogni mese'};
const statuses={completed:'Completata',missed:'Saltata',incomplete:'Incompleta',cancelled:'Annullata'};
const fmt=at=>new Intl.DateTimeFormat('it',{dateStyle:'medium',timeStyle:'short'}).format(at);
const sortTitle=(a,b)=>a.title.localeCompare(b.title,'it');
const onlyKind=(record,scheduled)=>!!scheduled===(record.schedule?.kind==='once');
function summary(plan){
  const s=plan.schedule;if(!s)return types.manual;
  const frequency=s.kind==='once'?'Una volta':s.kind==='weekly'&&s.weekdays===31?types.workdays:types[s.kind];
  return frequency+' · '+fmt(dueAt(s.date,s.time,s.zone));
}
export function createRoutineUi({transport,el,btn,modal,guardModal,dismissEditor,changed,openProject,linkAction}){
  let uid=null,epoch=0,plans=[],occurrences=[],ready=false,error='',busy=false,unsubscribe,historyLimit=25,activeMutation=null;
  const unwatch=()=>{unsubscribe?.();unsubscribe=null;};
  function connect(next){
    if(uid===next)return;
    unwatch();uid=next;const token=++epoch;
    plans=[];occurrences=[];ready=false;error='';busy=false;historyLimit=25;activeMutation=null;
    if(!uid)return;
    if(!transport.watch){error='La sincronizzazione di routine e azioni programmate non è disponibile in questa build.';changed();return;}
    try{
      unsubscribe=transport.watch(uid,data=>{
        if(token!==epoch)return;
        plans=data.plans;occurrences=data.occurrences;ready=true;error='';changed();void wake();
      },reason=>{
        if(token!==epoch)return;
        error=reason?.message||'Routine non disponibili. Riprova.';changed();
      });
    }catch{error='Routine non disponibili. Riprova.';changed();}
  }
  function reconnect(){const current=uid;uid=null;connect(current);}
  const findPlan=id=>plans.find(p=>p.id===id);
  const planForAction=actionRef=>actionRef&&plans.find(p=>p.actionRef===actionRef&&!p.archived)||null;
  function mutation(fn,options){
    if(activeMutation)return Promise.resolve(false);
    const job=runMutation(fn,options);
    activeMutation=job;
    const clear=()=>{if(activeMutation===job)activeMutation=null;};job.then(clear,clear);
    return job;
  }
  async function runMutation(fn,{quiet=false}={}){
    if(!uid||!ready||busy||navigator.onLine===false)return false;
    const token=epoch,user=uid;busy=true;error='';
    try{await fn(user);return token===epoch;}
    catch(e){if(token===epoch)error=e?.message||'Salvataggio non riuscito.';if(!quiet)throw e;return false;}
    finally{if(token===epoch){busy=false;changed();}}
  }
  async function writeOccurrence(user,entry){
    if(!entry)return;
    const saved=await transport.occurrence(user,entry);
    if(uid!==user)return;
    // Use the acknowledged merged record while the subscription catches up.
    if(saved)occurrences=[...occurrences.filter(old=>old.id!==saved.id),saved];
  }
  async function wake(){
    if(!uid||!ready||busy||error||document.hidden||navigator.onLine===false)return;
    const changes=dueChanges(plans,occurrences,Date.now()).slice(0,40);
    if(changes.length)await mutation(async user=>{for(const entry of changes){if(uid!==user)return;await writeOccurrence(user,entry);}}, {quiet:true});
  }
  const timer=setInterval(()=>void wake(),30000);
  const onOnline=()=>{if(uid&&!ready)reconnect();else void wake();};
  window.addEventListener('online',onOnline);
  function close(){connect(null);clearInterval(timer);window.removeEventListener('online',onOnline);}
  function planEditor({old=null,projectRef='',title='',scheduled=false,action=null}={}){
    if(!ready||!uid)return;
    const [dialog,form]=modal(old?'Modifica '+(scheduled?'azione programmata':'routine'):(scheduled?'Programma azione':'Nuova routine'));
    const field=(tag,label,value,type)=>{
      const wrapper=el('label',label),input=el(tag);if(type)input.type=type;if(value!=null)input.value=value;
      wrapper.append(input);return [wrapper,input];
    };
    const [nameLabel,name]=field('input','Titolo',old?.title||title,'text');name.required=true;name.maxLength=500;
    if(action)name.readOnly=true;
    const [projectLabel,project]=field('input','Progetto (facoltativo)',old?.projectRef||projectRef,'text');project.maxLength=500;
    if(action)project.readOnly=true;
    const [stepsLabel,steps]=field('textarea','Checklist, una voce per riga',old?.steps.map(s=>s.title).join('\n')||'');steps.rows=5;steps.maxLength=20040;
    const oldSchedule=old?.schedule, zone=oldSchedule?.zone||localZone(), today=dateText(civilDay(Date.now(),zone));
    const [repeatLabel,repeat]=field('select','Ripetizione');
    for(const [value,label] of Object.entries(types)){
      const opt=el('option',label);opt.value=value;repeat.append(opt);
    }
    repeat.value=oldSchedule?.kind==='weekly'&&oldSchedule.weekdays===31?'workdays':oldSchedule?.kind||'manual';
    const [dateLabel,date]=field('input','Prima data',oldSchedule?.date||today,'date');
    const [timeLabel,time]=field('input','Orario',oldSchedule?.time||'09:00','time');
    const timing=el('fieldset',null,'routine-timing');timing.append(el('legend','Data e ora'),dateLabel,timeLabel,el('small','Fuso orario: '+zone));
    date.required=time.required=true;
    const refresh=()=>{
      timing.hidden=!scheduled&&repeat.value==='manual';
      date.disabled=time.disabled=timing.hidden;
    };
    repeat.onchange=refresh;refresh();
    const updateSnapshot=()=>JSON.stringify([name.value,project.value,steps.value,repeat.value,date.value,time.value]);
    const initial=updateSnapshot();guardModal(dialog,()=>initial!==updateSnapshot());
    const warning=el('p',null,'routine-error');warning.setAttribute('role','alert');
    const notice=el('small','Il calendario Google non viene modificato.');
    const save=el('button','Salva','primary');
    const actions=el('div',null,'bar');actions.append(btn('Annulla',()=>dismissEditor(dialog)),save);
    form.append(nameLabel,projectLabel);
    if(!scheduled)form.append(stepsLabel,repeatLabel);
    form.append(timing,notice,warning,actions);
    form.onsubmit=async e=>{
      e.preventDefault();if(save.disabled)return;warning.textContent='';save.disabled=true;
      try{
        const now=Date.now(),kind=scheduled?'once':repeat.value==='workdays'?'weekly':repeat.value;
        const schedule=kind==='manual'?null:{kind,date:date.value,time:time.value,zone,every:oldSchedule?.kind===kind?oldSchedule.every:1,
          weekdays:repeat.value==='workdays'?31:(oldSchedule?.kind===kind&&oldSchedule.weekdays!==31?oldSchedule.weekdays:0)};
        const stepsList=scheduled?[]:reconcileSteps(old?.steps||[],steps.value);
        const plan=makePlan({id:old?.id,title:name.value,projectRef:project.value,actionRef:old?.actionRef||action?.key||'',schedule,steps:stepsList},old,now);
        if(scheduled&&dueAt(schedule.date,schedule.time,schedule.zone)<=now)throw Error('Scegli una data e un’ora future.');
        if(action&&!plan.actionRef){
          plan.actionRef=await linkAction(action,newId());
        }
        const ok=await mutation(async user=>{
          const saved=await transport.definition(user,plan,old?.rev||0);
          if(saved&&uid===user)plans=[...plans.filter(p=>p.id!==saved.id),saved];
          if(old&&old.generation!==plan.generation&&old.schedule?.kind==='once'){
            for(const item of occurrences.filter(o=>o.definitionId===plan.id&&o.status==='active'))await writeOccurrence(user,{...item,status:'cancelled',closedAt:now});
          }
        });
        if(ok)dialog.close();
        else warning.textContent=error||'Non riesco a salvare ora. Controlla la connessione e riprova.';
      }catch(e){warning.textContent=e?.message||'Salvataggio non riuscito.';}
      finally{save.disabled=false;}
    };
    dialog.showModal();
  }
  async function archive(plan){
    if(!confirm('Archiviare «'+plan.title+'»? Lo storico resta disponibile.'))return;
    const now=Date.now();
    await mutation(async user=>{
      const saved=await transport.definition(user,{...plan,archived:true},plan.rev||0);
      if(saved&&uid===user)plans=[...plans.filter(p=>p.id!==saved.id),saved];
      for(const entry of occurrences.filter(o=>o.definitionId===plan.id&&o.status==='active'))await writeOccurrence(user,{...entry,status:'cancelled',closedAt:Math.max(now,entry.dueAt)});
    },{quiet:true});
  }
  const nextOccurrence=plan=>{
    if(!plan.schedule)return null;
    const now=Date.now(), used=new Set(occurrences.map(o=>o.id));
    return generateRange(plan,now+1,now+370*86400000).find(entry=>!used.has(entry.id))||null;
  };
  function render(host,scheduled){
    if(!host)return;
    const controls=el('div',null,'bar'),add=btn(scheduled?'＋ Programma un’azione':'＋ Nuova routine',()=>planEditor({scheduled}),'primary');add.disabled=!ready||busy;
    controls.append(el('h1',scheduled?'Azioni programmate':'Routine','page-title'),add);host.replaceChildren(controls);
    if(error){const note=el('p',error,'routine-error');note.setAttribute('role','status');host.append(note,btn('Riprova',reconnect));}
    if(!ready){if(!error)host.append(el('p','Carico dal profilo…','hint'));return;}
    const kind=o=>o.routine!==scheduled;
    const queue=occurrences.filter(o=>kind(o)&&o.status==='active').sort((a,b)=>b.dueAt-a.dueAt);
    const matching=plans.filter(p=>!p.archived&&onlyKind(p,scheduled)).sort(sortTitle);
    const archived=occurrences.filter(o=>kind(o)&&o.status!=='active').sort((a,b)=>b.dueAt-a.dueAt);
    host.append(el('h2','Da completare'));
    if(!queue.length)host.append(el('p',scheduled?'Nessuna azione programmata da chiudere.':'Nessuna routine da completare.','hint'));
    for(const entry of queue){
      const card=el('article',null,'card routine-card'),run=stepId=>mutation(user=>writeOccurrence(user,markOccurrence(entry,stepId,Date.now())),{quiet:true});
      card.append(el('h3',entry.title),el('p',fmt(entry.dueAt),'hint'));
      if(entry.projectRef)card.append(btn(entry.projectRef,()=>openProject(entry.projectRef),'text-button'));
      for(const step of entry.steps){
        const label=el('label',null,'routine-check'),checkbox=el('input');checkbox.type='checkbox';
        checkbox.checked=entry.checked.includes(step.id);checkbox.disabled=busy||checkbox.checked;checkbox.onchange=async()=>{checkbox.disabled=true;if(!await run(step.id)){checkbox.checked=false;checkbox.disabled=false;}};
        label.append(checkbox,el('span',step.title));card.append(label);
      }
      const finish=btn(entry.routine?'Completa routine':'Chiudi promemoria',()=>run(null));finish.disabled=busy;card.append(finish);host.append(card);
    }
    host.append(el('h2',scheduled?'Programmazione':'Routine salvate'));
    if(!matching.length)host.append(el('p',scheduled?'Non ci sono azioni programmate.':'Non ci sono routine salvate.','hint'));
    for(const plan of matching){
      const card=el('article',null,'card routine-card'),buttons=el('div',null,'bar');
      card.append(el('h3',plan.title),el('p',summary(plan),'hint'));
      if(plan.projectRef)card.append(btn(plan.projectRef,()=>openProject(plan.projectRef),'text-button'));
      if(!plan.schedule)buttons.append(btn('Avvia checklist',()=>mutation(user=>writeOccurrence(user,manualOccurrence(plan,Date.now(),occurrences)),{quiet:true}),'primary'));
      else if(!scheduled){const next=nextOccurrence(plan);if(next)card.append(el('p','Prossima: '+fmt(next.dueAt),'hint'));}
      buttons.append(btn('Modifica',()=>planEditor({old:plan,scheduled})),btn('Archivia',()=>archive(plan),'text-button'));
      for(const control of buttons.children)control.disabled=busy;
      card.append(buttons);host.append(card);
    }
    if(archived.length){
      const history=el('details',null,'card routine-history');history.append(el('summary','Storico recente ('+archived.length+')'));
      for(const entry of archived.slice(0,historyLimit))history.append(el('p',entry.title+' · '+(statuses[entry.status]||entry.status)+' · '+fmt(entry.dueAt)));
      if(archived.length>historyLimit)history.append(btn('Mostra altre voci',()=>{historyLimit+=25;render(host,scheduled);host.querySelector('.routine-history').open=true;}));
      host.append(history);
    }
    host.append(el('p','Routine e azioni programmate compaiono nel Calendario Timeline. Il browser non invia notifiche quando è chiuso.','hint'));
  }
  return {
    connect,close,render,wake,ready:()=>ready,hasScheduledAction:key=>Boolean(planForAction(key)?.schedule),
    async refresh(force=false){
      if(!force)return unsubscribe?.refresh?.();
      const session=epoch;
      if(activeMutation)try{await activeMutation;}catch{return false;}
      if(session!==epoch||!unsubscribe?.refresh)return false;
      const confirmed=await unsubscribe.refresh(true);
      if(confirmed!==true||session!==epoch)return false;
      // The subscription may have materialized a newly due occurrence. Wait for its cloud write too.
      if(activeMutation)try{await activeMutation;}catch{return false;}
      return session===epoch&&!error;
    },
    editRoutine:projectRef=>planEditor({projectRef}),
    editAction:action=>planEditor({old:planForAction(action.key),scheduled:true,action,title:action.title,projectRef:action.projectRef}),
    async calendar(from,to){
      const now=Date.now(), local=routineCalendar(plans,occurrences,from,to,now);
      if(!uid||!ready||!transport.range||to<=from||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to-from>320*86400000||from>=now)return local;
      try{
        const user=uid,data=await transport.range(user,from,Math.min(to,now+1));
        if(user!==uid)return {calendars:[],events:[]};
        const history=new Map();for(const o of [...data,...occurrences])if(!history.has(o.id)||history.get(o.id).rev<o.rev)history.set(o.id,o);
        return routineCalendar(plans,[...history.values()],from,to,now);
      }catch{return local;}
    }
  };
}
