import {civilDay,dateText,dueAt,dueChanges,generateRange,localZone,makePlan,manualOccurrence,markOccurrence,newId,reconcileSteps,routineCalendar} from './routine-model.mjs?v=26';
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
export function createRoutineUi({transport,el,btn,modal,guardModal,dismissEditor,changed,openProject,linkAction,openTimeline,createAction,revealTimelineAction,renderScheduledProjects}){
  let uid=null,epoch=0,plans=[],occurrences=[],ready=false,error='',busy=false,unsubscribe,historyLimit=25,activeMutation=null,expandedRoutine='';
  const unwatch=()=>{unsubscribe?.();unsubscribe=null;};
  function connect(next){
    if(uid===next)return;
    unwatch();uid=next;const token=++epoch;
    plans=[];occurrences=[];ready=false;error='';busy=false;historyLimit=25;activeMutation=null;expandedRoutine='';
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
  function planEditor({old=null,projectRef='',title='',scheduled=false,action=null,slot=null}={}){
    if(!ready||!uid)return;
    const [dialog,form]=modal(slot?'Programma dalla Timeline':old?'Modifica '+(scheduled?'azione programmata':'routine'):(scheduled?'Programma azione':'Nuova routine'));
    if(slot)dialog.setAttribute('aria-label','Programma dalla Timeline');
    const field=(tag,label,value,type)=>{
      const wrapper=el('label',label),input=el(tag);if(type)input.type=type;if(value!=null)input.value=value;
      if(tag==='select')input.setAttribute('aria-label',label);
      wrapper.append(input);return [wrapper,input];
    };
    const [nameLabel,name]=field('input','Titolo',old?.title||title,'text');name.required=true;name.maxLength=500;
    if(action)name.readOnly=true;
    const [projectLabel,project]=slot?field('select','Progetto (facoltativo)'):field('input','Progetto (facoltativo)',old?.projectRef||projectRef,'text');project.maxLength=500;
    const option=(value,label)=>{const o=el('option',label);o.value=value;return o;};
    let mode=slot?.candidates.length&&!slot.newAction?'existing':'new',draftKey='',slotPlanId=slot?newId():'',locked=false;
    const [choiceLabel,choice]=field('select','Azione esistente');
    const modes=el('div',null,'bar timeline-schedule-mode');
    if(slot){
      project.append(option('','Senza progetto'),...slot.projects.map(p=>option(p,p)));
      choice.append(option('','Seleziona un’azione'),...slot.candidates.map((a,i)=>option(String(i),a.title+(a.projectRef?' · '+a.projectRef:''))));
      const use=btn('Collega un’azione esistente',()=>{mode='existing';switchMode();});
      const add=btn('Nuova azione',()=>{mode='new';switchMode();});
      modes.append(use,add);
      function switchMode(){
        choiceLabel.hidden=choice.disabled=mode!=='existing';choice.required=mode==='existing';
        nameLabel.hidden=projectLabel.hidden=mode!=='new';
        name.disabled=project.disabled=mode!=='new';name.required=mode==='new';
        for(const [b,key] of [[use,'existing'],[add,'new']]){
          b.disabled=locked||(key==='existing'&&!slot.candidates.length);b.setAttribute('aria-pressed',String(mode===key));
        }
      }
      switchMode();
    }
    if(action)project.readOnly=true;
    const [stepsLabel,steps]=field('textarea','Checklist, una voce per riga',old?.steps.map(s=>s.title).join('\n')||'');steps.rows=5;steps.maxLength=20040;
    const oldSchedule=old?.schedule, zone=oldSchedule?.zone||localZone(), today=dateText(civilDay(Date.now(),zone));
    const [repeatLabel,repeat]=field('select','Ripetizione');
    for(const [value,label] of Object.entries(types)){
      const opt=el('option',label);opt.value=value;repeat.append(opt);
    }
    repeat.value=oldSchedule?.kind==='weekly'&&oldSchedule.weekdays===31?'workdays':oldSchedule?.kind||'manual';
    const [dateLabel,date]=field('input','Prima data',oldSchedule?.date||slot?.day||today,'date');
    const [timeLabel,time]=field('input','Orario',oldSchedule?.time||slot?.time||'09:00','time');
    const timing=el('fieldset',null,'routine-timing');timing.append(el('legend','Data e ora'),dateLabel,timeLabel,el('small','Fuso orario: '+zone));
    date.required=time.required=true;
    const refresh=()=>{
      timing.hidden=!scheduled&&repeat.value==='manual';
      date.disabled=time.disabled=timing.hidden;
    };
    repeat.onchange=refresh;refresh();
    const updateSnapshot=()=>JSON.stringify([mode,choice.value,name.value,project.value,steps.value,repeat.value,date.value,time.value]);
    const initial=updateSnapshot();guardModal(dialog,()=>initial!==updateSnapshot());
    const warning=el('p',null,'routine-error');warning.setAttribute('role','alert');
    const notice=el('small','Il calendario Google non viene modificato.');
    const save=el('button','Salva','primary');
    const cancel=btn('Annulla',()=>dismissEditor(dialog));
    const actions=el('div',null,'bar');actions.append(cancel,save);
    if(slot){
      const oncancel=dialog.oncancel;
      dialog.oncancel=e=>{if(save.disabled)e.preventDefault();else oncancel(e);};
    }
    if(slot){
      form.append(modes,choiceLabel);
      if(!slot.candidates.length)form.append(el('small','Non ci sono azioni aperte da collegare.'));
    }
    form.append(nameLabel,projectLabel);
    if(!scheduled)form.append(stepsLabel,repeatLabel);
    form.append(timing,notice,warning,actions);
    form.onsubmit=async e=>{
      e.preventDefault();if(save.disabled)return;warning.textContent='';save.disabled=true;if(slot)cancel.disabled=true;
      try{
        const now=Date.now(),kind=scheduled?'once':repeat.value==='workdays'?'weekly':repeat.value;
        const schedule=kind==='manual'?null:{kind,date:date.value,time:time.value,zone,every:oldSchedule?.kind===kind?oldSchedule.every:1,
          weekdays:repeat.value==='workdays'?31:(oldSchedule?.kind===kind&&oldSchedule.weekdays!==31?oldSchedule.weekdays:0)};
        const stepsList=scheduled?[]:reconcileSteps(old?.steps||[],steps.value);
        const linked=slot?(mode==='existing'&&choice.value!==''?slot.candidates[Number(choice.value)]:null):action;
        if(slot&&mode==='existing'&&!linked)throw Error('Seleziona un’azione.');
        const titleValue=(linked?.title??name.value).trim().replace(/\s+/gu,' ').replaceAll('<!-- gtddemo:','‹!-- gtddemo:');
        const plan=makePlan({id:old?.id||slotPlanId,title:slot?titleValue:name.value,projectRef:slot?(linked?.projectRef??project.value):project.value,actionRef:old?.actionRef||linked?.key||'',schedule,steps:stepsList},old,now);
        if(scheduled&&dueAt(schedule.date,schedule.time,schedule.zone)<=now)throw Error('Scegli una data e un’ora future.');
        const creating=Boolean(slot&&mode==='new');
        if(slot)for(const button of modes.querySelectorAll('button'))button.disabled=true;
        const ok=await mutation(async user=>{
          if(creating){
            if(!draftKey)draftKey=newId();
            locked=true;for(const button of modes.querySelectorAll('button'))button.disabled=true;
            name.readOnly=true;project.disabled=true;
            plan.actionRef=await createAction(plan.title,plan.projectRef,draftKey);
          }else if(linked&&(!plan.actionRef||slot)){
            plan.actionRef=await linkAction(linked,plan.actionRef||newId());
          }
          if(uid!==user)return;
          try{
            const saved=await transport.definition(user,plan,old?.rev||0);
            if(saved&&uid===user)plans=[...plans.filter(p=>p.id!==saved.id),saved];
          }catch(e){
            if(creating&&uid===user)throw Error('Azione salvata. La pianificazione non è confermata: '+(e.message||'riprova.'));
            throw e;
          }
          if(old&&old.generation!==plan.generation&&old.schedule?.kind==='once'){
            for(const item of occurrences.filter(o=>o.definitionId===plan.id&&o.status==='active'))await writeOccurrence(user,{...item,status:'cancelled',closedAt:now});
          }
        });
        if(ok){dialog.close();if(slot)revealTimelineAction();}
        else warning.textContent=error||'Non riesco a salvare ora. Controlla la connessione e riprova.';
      }catch(e){warning.textContent=e?.message||'Salvataggio non riuscito.';}
      finally{
        save.disabled=false;cancel.disabled=false;
        if(slot&&!locked)for(const [i,button] of [...modes.querySelectorAll('button')].entries())button.disabled=i===0&&!slot.candidates.length;
      }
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
  const visualLine=(title,copy,onclick,classes='')=>{const b=btn(null,onclick,'routine-card-row '+classes);const t=el('span',null,'routine-card-text');t.append(el('strong',title));if(copy)t.append(el('small',copy));b.append(t,el('span','›','routine-chevron'));return b;};
  function render(host,scheduled,options={}){
    const {embedded=false,filter=()=>true}=options;
    if(!host)return;
    const controls=el('div',null,'screen-banner'),add=btn(scheduled?'＋ Programma un’azione':'＋ Nuova routine',()=>planEditor({scheduled}),'primary full');add.disabled=!ready||busy;
    controls.append(el('div',scheduled?'Azioni':'Routine','eyebrow'),el('h1',scheduled?'Schedulati':'Routine'),el('p',scheduled?'Progetti e azioni nel tempo':'Organizza le tue attività ricorrenti'),add);host.replaceChildren(...(embedded?[]:[controls]));
    if(scheduled){renderScheduledProjects?.(host);host.append(el('h2','Azioni schedulate','eyebrow'));}
    if(error){const note=el('p',error,'routine-error');note.setAttribute('role','status');host.append(note,btn('Riprova',reconnect));}
    if(!ready){if(!error)host.append(el('p','Carico dal profilo…','hint'));return;}
    const kind=o=>o.routine!==scheduled;
    const queue=occurrences.filter(o=>kind(o)&&o.status==='active'&&filter(o)).sort((a,b)=>b.dueAt-a.dueAt);
    const matching=plans.filter(p=>!p.archived&&onlyKind(p,scheduled)&&filter(p)).sort(sortTitle);
    const archived=occurrences.filter(o=>kind(o)&&o.status!=='active').sort((a,b)=>b.dueAt-a.dueAt);
    if(!scheduled&&expandedRoutine&&!matching.some(p=>p.id===expandedRoutine)&&!queue.some(o=>o.definitionId===expandedRoutine))expandedRoutine='';
    if(!scheduled&&expandedRoutine){
      const plan=matching.find(p=>p.id===expandedRoutine),entry=queue.find(o=>o.definitionId===expandedRoutine);
      const back=btn('‹ Routine',()=>{expandedRoutine='';render(host,false,options);},'detail-back');
      const header=el('div',null,'screen-banner');header.append(el('div','Routine','eyebrow'),el('h1',entry?.title||plan?.title),el('p','Le attività per iniziare la giornata'));
      host.replaceChildren(back,header);
      const checklist=el('div',null,'routine-expanded');
      const run=stepId=>mutation(user=>writeOccurrence(user,markOccurrence(entry,stepId,Date.now())),{quiet:true});
      const steps=entry?.steps||plan?.steps||[];
      for(const [index,step] of steps.entries()){
        const label=el('label',null,'routine-check'),checkbox=el('input');checkbox.type='checkbox';
        checkbox.checked=entry?.checked.includes(step.id)||false;checkbox.disabled=!entry||busy||checkbox.checked;
        checkbox.onchange=async()=>{checkbox.disabled=true;if(!await run(step.id)){checkbox.checked=false;checkbox.disabled=false;}};
        label.append(checkbox,el('span',step.title),el('small',String(index+1)));checklist.append(label);
      }
      host.append(checklist);
      if(plan){
        const next=nextOccurrence(plan),notes=el('div',null,'routine-expanded');
        notes.append(visualLine('Programmazione',summary(plan),()=>planEditor({old:plan})),
          visualLine('Promemoria',plan.schedule?'Disponibile anche nel Calendario':'Non programmato',()=>planEditor({old:plan})));
        if(next)notes.append(visualLine('Prossima occorrenza',fmt(next.dueAt),()=>planEditor({old:plan})));
        if(entry||next||plan.schedule)notes.append(visualLine('Mostra in Timeline','',()=>openTimeline(entry?.dueAt??next?.dueAt??dueAt(plan.schedule.date,plan.schedule.time,plan.schedule.zone))));
        host.append(notes);
      }
      if(entry){const finish=btn('✓ Completa routine',()=>run(null),'primary full');finish.disabled=busy;host.append(finish);}
      else if(plan&&!plan.schedule){const start=btn('Avvia checklist',()=>mutation(user=>writeOccurrence(user,manualOccurrence(plan,Date.now(),occurrences)),{quiet:true}),'primary full');start.disabled=busy;host.append(start);}
      if(plan){
        host.append(btn('✎ Modifica routine',()=>planEditor({old:plan}),'full'),btn('Archivia',()=>archive(plan),'text-button'));
        if(plan.projectRef)host.append(btn(plan.projectRef,()=>openProject(plan.projectRef),'text-button'));
      }
      return;
    }
    host.append(el('h2',scheduled?'Da completare':'In corso','eyebrow'));
    if(!queue.length&&!matching.length)host.append(el('p',scheduled?'Nessuna azione programmata da chiudere.':'Nessuna routine in corso.','hint'));
    if(!scheduled){
      const ids=new Set();
      for(const entry of queue){
        ids.add(entry.definitionId);
        host.append(visualLine(entry.title,'Completamento: '+entry.checked.length+' / '+entry.steps.length,()=>{expandedRoutine=entry.definitionId;render(host,false,options);},'routine-active'));
      }
      for(const plan of matching){if(ids.has(plan.id))continue;host.append(visualLine(plan.title,summary(plan),()=>{expandedRoutine=plan.id;render(host,false,options);}));}
    }else{
      for(const entry of queue){
        const card=el('article',null,'card routine-card'),run=()=>mutation(user=>writeOccurrence(user,markOccurrence(entry,null,Date.now())),{quiet:true});
        card.append(el('h3',entry.title),el('p',fmt(entry.dueAt),'hint'));
        if(entry.projectRef)card.append(btn(entry.projectRef,()=>openProject(entry.projectRef),'text-button'));
        const finish=btn('Chiudi promemoria',run);finish.disabled=busy;
        const controls=el('div',null,'bar');controls.append(btn('Mostra in Timeline',()=>openTimeline(entry.dueAt),'text-button'),finish);card.append(controls);host.append(card);
      }
      host.append(el('h2','Programmazione','eyebrow'));
      for(const plan of matching){
        const card=el('article',null,'card routine-card'),buttons=el('div',null,'bar');
        card.append(el('h3',plan.title),el('p',summary(plan),'hint'));
        if(plan.projectRef)card.append(btn(plan.projectRef,()=>openProject(plan.projectRef),'text-button'));
        buttons.append(btn('Mostra in Timeline',()=>openTimeline(dueAt(plan.schedule.date,plan.schedule.time,plan.schedule.zone)),'text-button'),btn('Modifica',()=>planEditor({old:plan,scheduled:true})),btn('Archivia',()=>archive(plan),'text-button'));
        for(const control of buttons.children)control.disabled=busy;
        card.append(buttons);host.append(card);
      }
    }
    if(archived.length){
      const history=el('details',null,'card routine-history');history.append(el('summary','Cronologia routine ('+archived.length+')'));
      for(const entry of archived.slice(0,historyLimit))history.append(el('p',entry.title+' · '+(statuses[entry.status]||entry.status)+' · '+fmt(entry.dueAt)));
      if(archived.length>historyLimit)history.append(btn('Mostra altre voci',()=>{historyLimit+=25;render(host,scheduled,options);host.querySelector('.routine-history').open=true;}));
      host.append(history);
    }
    if(!scheduled){
      const summary=el('div',null,'routine-summary');
      summary.append(el('div',matching.length+' routine attive'),el('div',archived.filter(o=>o.status==='completed').length+' routine completate'));
      host.append(el('h2','Riepilogo','overview-title'),summary);
    }
    host.append(el('p','Routine e azioni programmate compaiono nel Calendario Timeline. Il browser non invia notifiche quando è chiuso.','hint'));
  }
  function agendaRecords(from,to,history=occurrences){
    const map=new Map();
    for(const plan of plans)for(const o of generateRange(plan,from,to))map.set(o.id,o);
    for(const o of history)if(o.dueAt>=from&&o.dueAt<to)map.set(o.id,o);
    return [...map.values()].filter(o=>o.status!=='cancelled').sort((a,b)=>a.dueAt-b.dueAt);
  }
  return {
    agendaLocal:agendaRecords,
    async agendaRange(from,to){
      if(!uid||!ready||!transport.range)return agendaRecords(from,to);
      const user=uid,token=epoch;
      try{const older=await transport.range(user,from,Math.min(to,Date.now()+1));
        if(user!==uid||token!==epoch)return [];
        const map=new Map(older.map(o=>[o.id,o]));for(const o of occurrences)if(!map.has(o.id)||map.get(o.id).rev<=o.rev)map.set(o.id,o);
        return agendaRecords(from,to,[...map.values()]);
      }catch{return user===uid&&token===epoch?agendaRecords(from,to):[];}
    },
    async checkAgenda(target,stepId){
      if(!uid||!ready)return false;
      const live=agendaRecords(target.dueAt,target.dueAt+1).find(o=>o.id===target.id);
      if(!live||live.status!=='active'||live.definitionId!==target.definitionId||live.dueAt!==target.dueAt)return false;
      const step=live.steps.find(s=>s.id===stepId),prior=target.steps.find(s=>s.id===stepId);
      if(stepId&&(!step||!prior||step.title!==prior.title))return false;
      if(stepId&&live.checked.includes(stepId))return true;
      return mutation(user=>writeOccurrence(user,markOccurrence(live,stepId,Date.now())),{quiet:true});
    },
    connect,close,render,wake,resetSelection:()=>{expandedRoutine='';},ready:()=>ready,hasScheduledAction:key=>Boolean(planForAction(key)?.schedule),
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
    editTimelineSlot:slot=>planEditor({scheduled:true,slot}),
    editRoutine:projectRef=>planEditor({projectRef}),
    editAction:action=>planEditor({old:planForAction(action.key),scheduled:true,action,title:action.title,projectRef:action.projectRef}),
    calendarLocal:(from,to)=>routineCalendar(plans,occurrences,from,to,Date.now()),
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
