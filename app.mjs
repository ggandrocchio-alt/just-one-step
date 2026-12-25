import * as drive from './drive.mjs';
import * as workspace from './firebase-workspace/adapter.mjs';
import {parseInbox,writeInbox,editInboxRow,moveInboxRows,appendInboxCapture,inboxDisplayOrder,appendInboxToReference} from './firebase-workspace/inbox.mjs?v=43';
import {demo,parse,addProject,reorderProject,modifyAction,appendAction,setEnd,closeProject,ensureReflection,oneLine,matches,SOLO,appendSingle,renameProject,removeProject,setEmblem,setArea,removeArea,setProjectDate,removeProjectDate,projectSchedule,setProjectSchedule,calendarDateDetails,setCalendarDate,convertInboxRecord,noteEntries,saveNote,validDay,convertEntry,actionReminderKey,setActionReminderLink,gtdDefaults,actionDetails,gtdList,projectAreaChoices,setProjectDelegation,discussionRows,discussPerson,stripDiscussion,withDiscussion,setProjectDiscussion,delegateGroups,updateDelegate,actionDelegateName,appendCaptureToProjectNote} from './model.mjs?v=43';
import {dateTarget,resolveDate,removeDateTarget} from './calendar-target.mjs?v=41';
import {mergeWorkspace} from './workspace-merge.mjs?v=38';
import {takeShared} from './share.mjs';
import {attachPullSync,pullExcluded} from './pull-sync.mjs?v=13';
import {dueAt,generateRange,localZone} from './routine-model.mjs?v=26';
import {createRoutineUi} from './routines-view.mjs?v=40';
import {SPANS,TICKS,minuteLabel,clampWindow,zoomWindow,arrange,localAgenda,googleAgenda,createSlottedAction,toggleAgendaAction,clockLabel,exactWall} from './today-agenda.mjs?v=40';
import {createRoutineTransport} from './routine-transport.mjs?v=13';
import {shortcutStorageKey,shortcutDefinitions,defaultShortcuts,validateShortcuts,readShortcuts,createShortcutMatcher} from './shortcuts.mjs?v=29';
import {authorizeCalendar,readGoogleCalendars,calendarConnected,clearCalendar} from './google-calendar.mjs';
const $=id=>document.getElementById(id);
let wb=null, wsUser=null, wsState='', wsTimer=0, wsPending=false, wsConflict=false, wsEpoch=0, wsOffline=false;
let wsMergeRetried=false,conversionPending=false;
let wsOpening=false, wsChecking='', wsDraftUnsafe=false, wsSaveJob=null, wsCheckJob=null, pullSyncJob=null;
let text=demo,base=null,incoming=null,chosen='',busy=false,checking=false,rawDirty=false,installPrompt;
let emojiCatalog,inlineEditor=null,projectFilter='',projectIsOpen=false;
const projectAreas=new Set();
let autoEnabled=false, autoWriting=false, autoTimer=0, syncEpoch=0, reviewDraftPending=false;
let view='home',reviewQueue=[],reviewPos=0,reviewMode='review',checkedAt=0,drag=null;
const keys={config:'jos-drive-v1',id:'jos-file-v1',inbox:'jos-inbox-v2'};
const get=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const set=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v);return true;}catch{return false;}};
const getConfig=()=>{try{return JSON.parse(get(keys.config));}catch{return null;}};
function inboxRead(){try{const x=JSON.parse(get(keys.inbox)||'[]');return Array.isArray(x)?x.filter(y=>typeof y==='string'):[];}catch{return [];}}
let captures=[],inboxRawBase='';
const draftText=()=>rawDirty?$('raw').value:text;
const dirty=()=>!!wb&&(rawDirty||text!==wb.projectsMarkdown||inboxDraft()!==wb.inboxMarkdown);
const draftKey=id=>'jos-draft-v2:'+id, autoKey=id=>'jos-autosync-v4:'+id;
function recover(id){try{return JSON.parse(sessionStorage.getItem(draftKey(id)));}catch{return null;}}
function remember(){keepFirebaseDraft();}
function status(message,error=false){$('status').textContent=message;$('status').dataset.error=error;}
function el(tag,txt,cls){const node=document.createElement(tag);if(txt!=null)node.textContent=txt;if(cls)node.className=cls;return node;}
function btn(title,fn,cls){const n=el('button',title,cls);n.type='button';n.onclick=fn;return n;}
const iconPaths={copy:'M9 8h9a2 2 0 0 1 2 2v10H9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h2',selectAll:'M4 4h16v16H4zM7 12l3 3 6-7',back:'M19 12H5m7-7-7 7 7 7',delegate:'M12 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 0 0 7 0ZM2 21v-1a4 4 0 0 1 4-4h5a4 4 0 0 1 4 4v1m0-14h7m-3-3 3 3-3 3',up:'M12 19V5m-6 6 6-6 6 6',down:'M12 5v14m-6-6 6 6 6-6',toTop:'M5 4h14m-7 16V8m-5 5 5-5 5 5',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2',calendarExternal:'M10 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3M7 3v4m10-4v4M3 10h18m-8 9 7-7m-5 0h5v5',tasks:'m4 8 2 2 4-4m3 2h7M4 16h6m3 0h7',convert:'M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4',link:'M10 13.5a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6m2.3 3.6a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6',smile:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 10h.01M16 10h.01M8 14a4.5 4.5 0 0 0 8 0',trash:'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7',routines:'M20 7v5h-5M4 17v-5h5M5 9a7 7 0 0 1 11-4l4 4M19 15a7 7 0 0 1-11 4l-4-4',check:'M5 4h14v16H5zM8 8h8M8 12h5M8 16h8','inbox':'M4 13l3-7h10l3 7v6H4zM4 13h5l1 3h4l1-3h5','lock':'M6 11h12v9H6zM8 11V8a4 4 0 1 1 8 0v3','chevron':'m9 6 6 6-6 6',"edit":"m15 6 3 3 M4 20l4-.8L20 7a2.1 2.1 0 0 0-3-3L4.8 16 4 20Z","projects":"M6 4.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z M8 9h8 M8 13h8 M8 17h4","closed":"M4 8h16l-1 12H5L4 8Z M3 4h18v4H3Z M9 13l2 2 4-4","calendar":"M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M7 3v4 M17 3v4 M3 10h18 M7 14h2 M13 14h4 M7 17h2","review":"M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3h6v4H9Z M8 13l2 2 5-5 M8 18h8","note":"M6 3.5h8l5 5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z M14 3.5v5h5 M8 13h7 M8 16h7"};
function graphic(name){
  const namespace='http://www.w3.org/2000/svg',svg=document.createElementNS(namespace,'svg'),path=document.createElementNS(namespace,'path');
  for(const [key,value] of Object.entries({class:'app-icon',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  path.setAttribute('d',iconPaths[name]);svg.append(path);return svg;
}
function projectEmblem(icon){
  const n=el('span',icon||null,'project-emblem');n.setAttribute('aria-hidden','true');
  if(!icon)n.append(graphic('projects'));return n;
}
function change(fn,{refresh=true}={}){
  try{
    if(conversionPending)throw Error('Attendi il salvataggio della voce.');
    if(!wb)throw Error('Apri prima la tua area di lavoro Firebase.');
    if(rawDirty)throw Error('Prima applica il Markdown che stai modificando.');
    if(base&&!base.capabilities?.canEdit)throw Error('Il file è in sola lettura.');
    const next=fn();parse(next);text=next;wsMergeRetried=false;remember();
    if(refresh)render();else renderSync();
    status('');
    return true;
  }catch(e){status(e.message,true);return false;}
}
const canEdit=()=>!!wb;
const syncIcons={
  busy:'M12 3a9 9 0 1 1-9 9',
  ok:'M18 18a4 4 0 0 0 0-8h-.5A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1.5 9H8 M9 15l3 3 5-6',
  alert:'M18 18a4 4 0 0 0 0-8h-.5A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1.5 9H8 M12 11v4 M12 18v.1'
};
function syncPresentation(changed){
  if(wsOpening)return ['busy','Caricamento da Firebase…'];
  if(!wb)return ['off','Non collegata'];
  if(wsConflict)return ['alert','Conflitto tra dispositivi'];
  if(wsPending||wsChecking==='manual')return ['busy',wsPending?'Salvataggio in corso…':'Verifica della connessione…'];
  if(wsDraftUnsafe)return ['alert','Bozza non salvata sul dispositivo'];
  if(wsOffline||navigator.onLine===false)return ['alert','Non sincronizzata'];
  if(rawDirty)return ['alert','Bozza Markdown da applicare'];
  if(changed)return ['busy','Modifiche da sincronizzare…'];
  return ['ok','Sincronizzata'];
}
function renderSync({persist=true}={}){
  if(persist)keepFirebaseDraft();
  if(navigator.maxTouchPoints>0||'ontouchstart' in window)document.documentElement.toggleAttribute('data-app-pull-sync',!!wb&&!wsOpening&&!document.body.classList.contains('firebase-locked'));
  const changed=dirty(), [state,label]=syncPresentation(changed), indicator=$('syncIndicator');
  const panel=$('firebaseSyncBox'), save=$('firebaseSave'), draft=$('firebaseDraft'), discard=$('firebaseDiscard');
  $('mode').textContent='FIREBASE';
  $('fileName').textContent='La tua area di lavoro';
  $('syncBadge').textContent=label;
  $('syncControl').hidden=$('reopen').hidden=$('reload').hidden=$('save').hidden=$('conflict').hidden=true;
  const message=wsDraftUnsafe?'Spazio insufficiente per conservare la bozza. Scaricala prima di uscire.':
    wsState||(rawDirty?'Applica prima il Markdown in modifica.':changed?'Modifiche in attesa di salvataggio.':
    state==='ok'?'Le modifiche sono sincronizzate con Firebase.':state==='busy'?label:'Non riesco a verificare Firebase. Riprova quando sei online.');
  if($('firebaseSyncMessage').textContent!==message)$('firebaseSyncMessage').textContent=message;
  save.disabled=wsPending||rawDirty;save.textContent=wsConflict?'Tenta di unire le modifiche':'Riprova il salvataggio';
  discard.hidden=!wsConflict;
  if(!indicator){panel.hidden=!wb||(!wsState&&!changed);return;} // older cached HTML
  const verify=$('firebaseVerify');
  if(verify){
    verify.hidden=changed||(!wsOffline&&navigator.onLine!==false&&wsChecking!=='manual');
    verify.disabled=!!wsChecking||wsPending;
  }
  save.hidden=!changed||rawDirty;
  draft.hidden=!changed;
  panel.hidden=!wb;
  if(indicator.dataset.state!==state){
    indicator.dataset.state=state;
    if(state==='off')indicator.replaceChildren();
    else{
      const svg=graphic('projects');svg.firstElementChild.setAttribute('d',syncIcons[state]);indicator.replaceChildren(svg);
    }
  }
  indicator.hidden=state==='off';
  indicator.disabled=!wb||wsOpening;
  if(indicator.getAttribute('aria-label')!==label){indicator.setAttribute('aria-label',label);indicator.title=label;}
  const announcement=$('syncAnnouncement'), spoken=state==='off'?'':label;
  if(announcement&&announcement.textContent!==spoken)announcement.textContent=spoken;
}
const dashboardColors={blue:'#0645ce',amber:'#6b9ff1',green:'#a3c6ff'};
function dashboardCard(title,groups,buttonLabel,open,ring=true){
  const card=el('section',null,'card widget'+(ring?'':' widget-wide'));
  card.append(el('h3',title));
  const graph=el('div',null,ring?'donut':'segments');graph.setAttribute('aria-hidden','true');
  const total=groups.reduce((sum,g)=>sum+g[1],0);
  if(ring&&total){
    let at=0;const stops=groups.filter(g=>g[1]>0).map(g=>{const before=at;at+=g[1]*100/total;return g[2]+' '+before+'% '+at+'%';});
    graph.style.background='conic-gradient('+stops.join(', ')+')';
  }
  if(ring)graph.append(el('strong',String(total)));
  if(!ring&&total)for(const g of groups.filter(g=>g[1])){const part=el('span');part.style.flexGrow=g[1];part.style.background=g[2];graph.append(part);}
  const legend=el('ul',null,'legend');for(const [name,count,color] of groups){
    const l=el('li'),dot=el('span');dot.className='legend-mark';dot.style.background=color;
    l.append(dot,el('span',name),el('strong',String(count)));legend.append(l);
  }
  card.append(graph,legend,btn(buttonLabel,open,'widget-button'));return card;
}
const needsReview=p=>!p.delegation&&(!p.end||!p.next||!p.areas?.length);
const reviewStorageKey=()=>wsUser&&wb?'jos-review-local-v1:'+wsUser.uid+':'+wb.migrationId:null;
function reviewMarks(){try{const marks=JSON.parse(get(reviewStorageKey())||'{}');return marks&&typeof marks==='object'&&!Array.isArray(marks)?marks:{};}catch{return {};}}
const reviewName=name=>'p:'+name;
function reviewedAt(p,marks=reviewMarks()){const value=marks[reviewName(p.name)];return Number.isFinite(value)&&value>0&&value<=Date.now()?value:0;}
const dueReview=(p,marks=reviewMarks())=>{const at=reviewedAt(p,marks);return at>0&&Date.now()-at>=7*86400000;};
function markReviewed(p){const k=reviewStorageKey();if(!k)return false;const marks=reviewMarks();marks[reviewName(p.name)]=Date.now();if(!set(k,JSON.stringify(marks))){status('Impossibile salvare la data di revisione sul dispositivo.',true);return false;}return true;}
function reviewLabel(p,marks=reviewMarks()){
 const at=reviewedAt(p,marks);return at?(dueReview(p,marks)?'Da rivedere · ':'Rivisto · ')+new Intl.DateTimeFormat('it',{dateStyle:'short'}).format(at):'Mai revisionato qui';
}
function reviewProject(p){navigate('review');if(view==='review'){reviewPos=Math.max(0,reviewQueue.indexOf(p.name));render();}}

const reviewQueueFor=(q,mode)=>q.projects.filter(p=>!p.closed&&(mode==='review'||needsReview(p))).map(p=>p.name);
const homePriorityProjects=q=>q.projects.filter(p=>!p.closed&&!p.delegation&&p.name!==SOLO).slice(0,3);
function openHomeProject(name){
  projectAreas.clear();projectFilter='';$('projectSearch').value='';$('filter').value='all';
  navigate('projects',name||'');
}
let agendaCache=null,agendaRequest=0,focusPosition=0,focusTimer={key:'',started:0,elapsed:0};
function dayBounds(){const start=new Date();start.setHours(0,0,0,0);const end=new Date(start);end.setDate(end.getDate()+1);return [+start,+end];}
const timeLabel=ms=>new Intl.DateTimeFormat('it',{hour:'2-digit',minute:'2-digit'}).format(ms);
function dateEvent(row){
 const d=calendarDateDetails(row);
 if(d.time){const begin=dueAt(row.date,d.time,d.zone);if(Number.isFinite(begin))return {begin,finish:begin+30*60000,all:false};}
 const begin=Date.parse(row.date+'T00:00:00Z');return {begin,finish:begin+86400000,all:true};
}
let agendaWindow={zoom:0,start:0},agendaGoogle=true;
function todayAdd(day,time,zone){
 if(!wb||!wsUser||document.querySelector('dialog[open]'))return;
 const uid=wsUser.uid,epoch=wsEpoch,safe=()=>{if(uid!==wsUser?.uid||epoch!==wsEpoch||!wb||wsConflict||rawDirty)throw Error('Sessione o dati cambiati. Riapri Agenda.');};
 const [d,f]=modal('Crea alle '+time);
 for(const type of ['azione','evento'])f.append(btn('Crea '+type,()=>{
  d.close();try{safe();}catch(e){status(e.message,true);return;}
  const options=[[SOLO,'Nessun progetto'],...parse(text).projects.filter(p=>!p.closed).map(p=>[p.name,p.name])];
  formDialog('Nuov'+(type==='azione'?'a ':'o ')+type,[['Titolo','text',''],['Data','date',day],['Orario','time',time],['Progetto','text',SOLO,options]],
   ([title,date,at,name])=>{safe();if(!validDay(date)||!at||!exactWall(date,at,zone))throw Error('Orario non valido per questo giorno.');
   if(name!==SOLO&&!parse(text).projects.some(p=>p.name===name&&!p.closed))throw Error('Il progetto non è più attivo.');
   return change(()=>type==='azione'?createSlottedAction(text,name,title,date,at,zone):setCalendarDate(text,name,null,{date,title,time:at,zone}));});
 },'visual-row'));
 f.append(btn('Annulla',()=>d.close()));d.showModal();
}
function renderAgendaRows(q,occurrences,google,info){
 const host=$('todayAgenda');if(!host||view!=='home'||!wsUser)return;
 const uid=wsUser.uid,epoch=wsEpoch,[from,to]=dayBounds(),day=localDate(),zone=localZone(),w=agendaWindow,source=dateSession();
 const active=()=>uid===wsUser?.uid&&epoch===wsEpoch&&wb&&day===localDate()&&!wsConflict&&!rawDirty;
 const items=[...localAgenda(q,occurrences||[],day,from,to,zone),...(agendaGoogle&&calendarConnected()?googleAgenda(google?.events,day,from,to):[])];
 const layout=arrange(items,day,from,to,zone,w);
 const title=el('div',null,'view-section-head');title.append(el('h2','Agenda di oggi'),btn('Timeline ›',()=>openProjectScheduleTimeline(from),'text-button'));
 const controls=el('div',null,'agenda-controls');
 for(let z=0;z<4;z++){const b=btn(SPANS[z]/60+'h',()=>{agendaWindow=zoomWindow(w,z-w.zoom,new Date().getHours()*60+new Date().getMinutes());renderTodayAgenda(parse(text));},'agenda-zoom');b.setAttribute('aria-pressed',String(z===w.zoom));controls.append(b);}
 const back=btn('‹',()=>{agendaWindow=clampWindow(w.zoom,w.start-SPANS[w.zoom]);renderTodayAgenda(parse(text));},'agenda-nav'),next=btn('›',()=>{agendaWindow=clampWindow(w.zoom,w.start+SPANS[w.zoom]);renderTodayAgenda(parse(text));},'agenda-nav');
 back.disabled=w.start===0;next.disabled=w.start+SPANS[w.zoom]===1440;back.setAttribute('aria-label','Finestra precedente');next.setAttribute('aria-label','Finestra successiva');
 const range=el('div',minuteLabel(w.start)+' – '+minuteLabel(w.start+SPANS[w.zoom]),'agenda-range');
 const filter=btn('▣',()=>{agendaGoogle=!agendaGoogle;if(agendaCache)agendaCache.at=0;renderTodayAgenda(parse(text));},'agenda-filter');
 filter.disabled=!calendarConnected();filter.setAttribute('aria-label',calendarConnected()?'Mostra appuntamenti Google Calendar':'Google Calendar non collegato');filter.setAttribute('aria-pressed',String(agendaGoogle&&calendarConnected()));
 controls.append(back,range,next,filter);
 const row=(item,interval=false,slotMinute=-1)=>{
  const wrap=el('div',null,'agenda-entry agenda-'+item.kind+(item.done?' agenda-done':'')+(interval?' agenda-duration':''));
  if(item.kind==='action'||item.kind==='routine'){
    const c=el('input');c.type='checkbox';c.checked=!!item.done;c.disabled=!!item.closed||!!item.locked||!!item.occurrence&&item.done||(!item.action&&!item.occurrence);
    c.setAttribute('aria-label',(item.done?'Riapri ':'Completa ')+item.title);
    c.onchange=async()=>{if(!active()||document.querySelector('dialog[open]')){c.checked=!!item.done;return;}
     const desired=c.checked;c.disabled=true;
     if(item.action){if(!change(()=>toggleAgendaAction(text,{name:item.project,label:item.action.label,tag:item.action.tag,done:item.action.done},desired,crypto.randomUUID(),item.slot)))c.checked=!!item.done;}
     else if(!desired||!await routineFeature.checkAgenda(item.occurrence,item.step?.id||null)){c.checked=!!item.done;c.disabled=!!item.locked||!!item.done;status('Azione non confermata. Riprova dopo la sincronizzazione.',true);}
    };
    wrap.append(c);
  }else{const icon=graphic(item.kind==='project'?'projects':'calendar');wrap.append(icon);}
  const content=btn(item.title,()=>{
   if(!active()||document.querySelector('dialog[open]'))return;
   if(item.action){const doc=parse(text),p=item.project===SOLO?doc.solo:doc.projects.find(p=>p.name===item.project);const found=p?.actions.filter(a=>a.label===item.action.label&&a.tag===item.action.tag&&a.done===item.action.done);if(found?.length===1)openGtdAction(p,found[0]);}
   else if(item.entry)openCalendarDate(dateTarget(source.doc,item.project,item.entry),source);
   else if(item.kind==='google')readOnlyCalendarDetail(item.title,item.all?'Tutto il giorno':clockLabel(item.at,day,zone),item.all?'':clockLabel(item.end,day,zone,true,to));
   else if(item.project)openHomeProject(item.project);else openProjectScheduleTimeline(Math.max(from,item.at));
  },'agenda-label');
  const start=clockLabel(item.at,day,zone),end=clockLabel(item.end,day,zone,true,to);
  if(!item.all&&(interval||start!==minuteLabel(slotMinute))){const small=el('small',interval?start+' – '+end:start);content.append(small);}
  wrap.append(content);return wrap;
 };
 const timeline=el('div',null,'agenda-grid'),scroller=el('div',null,'agenda-scroller');
 const lanes=layout.lanes;scroller.tabIndex=0;scroller.setAttribute('role','region');scroller.setAttribute('aria-label','Agenda oraria; scorri per le corsie');
 // Fixed heading/action columns and one responsive lane per overlapping event. Scroll sideways at 3+ lanes, no lost titles.
 timeline.style.minWidth=(13+lanes*7.7)+'rem';
 timeline.style.gridTemplateColumns='3.9rem minmax(9rem,1.3fr)'+(lanes?' repeat('+lanes+', minmax(7.7rem,1fr))':'');
 timeline.style.gridTemplateRows='repeat('+layout.slots.length+', minmax(46px,auto))';
 layout.slots.forEach((s,i)=>{
  const label=minuteLabel(s.minute),at=exactWall(day,label,zone);
  const add=btn(label+'  +',()=>todayAdd(day,label,zone),'agenda-slot');add.disabled=!at;add.setAttribute('aria-label',at?'Crea evento o azione alle '+label:'Orario inesistente: '+label);add.style.gridArea=(i+1)+' / 1';timeline.append(add);
  const actions=el('div',null,'agenda-slot-actions');actions.style.gridArea=(i+1)+' / 2';for(const item of s.items)actions.append(row(item,false,s.minute));timeline.append(actions);
  for(let lane=0;lane<lanes;lane++){const band=el('div',null,'agenda-band');band.style.gridArea=(i+1)+' / '+(lane+3);timeline.append(band);}
 });
 for(const event of layout.ranges){const block=row(event,true);block.style.gridArea=(event.first+1)+' / '+(event.lane+3)+' / '+(event.last+2)+' / '+(event.lane+4);timeline.append(block);}
 scroller.append(timeline);
 const all=el('div',null,'agenda-all');if(layout.all.length){all.append(el('h3','Tutto il giorno'));for(const item of layout.all)all.append(row(item));}
 host.replaceChildren(title,controls,all,scroller,el('p',info,'hint'));
 if(lanes>=2)host.append(el('p','Scorri orizzontalmente per vedere tutte le corsie sovrapposte.','hint'));
}
function renderTodayAgenda(q){
 if(!wsUser||!wb)return;
 const [from,to]=dayBounds(),epoch=wsEpoch,uid=wsUser.uid,connected=calendarConnected(),key=uid+'|'+from+'|'+connected;
 if(agendaCache?.key!==key)agendaCache={key,internal:null,google:null,at:0,loading:false,error:''};
 const c=agendaCache;
 const info=()=>[!routineFeature.ready()?'Azioni programmate in caricamento.':'',connected?(c.error||(!c.google?'Lettura appuntamenti in corso…':c.google.partial?'Alcuni appuntamenti non sono stati caricati.':'Calendario Google in sola lettura.')):'Google Calendar non collegato.'].filter(Boolean).join(' ');
 const local=routineFeature.agendaLocal(from,to),merged=new Map((c.internal||[]).map(o=>[o.id,o]));
 for(const o of local)if(!merged.has(o.id)||(o.rev||0)>=(merged.get(o.id).rev||0))merged.set(o.id,o);
 renderAgendaRows(q,[...merged.values()],c.google,info());
 if(c.loading||Date.now()-c.at<60000||!routineFeature.ready())return;
 c.loading=true;const request=++agendaRequest;
 const current=()=>request===agendaRequest&&epoch===wsEpoch&&wsUser?.uid===uid&&agendaCache===c;
 void Promise.allSettled([routineFeature.agendaRange(from,to),connected&&agendaGoogle?readGoogleCalendars(from,to):Promise.resolve(null)]).then(([internal,google])=>{
  if(!current())return;c.loading=false;c.at=Date.now();
  if(internal.status==='fulfilled')c.internal=internal.value;
  if(google.status==='fulfilled')c.google=google.value;
  else c.error='Appuntamenti Google non disponibili; apri Timeline per riprovare.';
  if(view==='home')renderTodayAgenda(parse(text));
 });
}
function focusCandidates(q){return [...q.projects.filter(p=>!p.closed&&!p.delegation),...(q.solo?[q.solo]:[])].flatMap(p=>p.actions.filter(a=>!a.done&&!a.waiting).map(a=>({p,a})));}
function focusKey(item){return item.p.name+'|'+item.a.i+'|'+item.a.label+'|'+item.a.tag;}
function resetFocusTimer(key=''){focusTimer={key,started:0,elapsed:0};}
function focusElapsed(){return Math.floor((focusTimer.elapsed+(focusTimer.started?Date.now()-focusTimer.started:0))/1000);}
function focusClock(){const t=focusElapsed();return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>String(n).padStart(2,'0')).join(':');}
setInterval(()=>{if(view==='focus'&&$('focusClock'))$('focusClock').textContent=focusClock();},250);
function renderFocus(q){
 const host=$('focusView'),items=focusCandidates(q);
 const top=banner('','Focus','Una cosa alla volta.');
 top.append(btn('‹ Oggi',()=>navigate('home'),'text-button'));
 if(!items.length){resetFocusTimer();host.replaceChildren(top,el('p','Non ci sono azioni disponibili.','hint'));return;}
 focusPosition=Math.min(focusPosition,items.length-1);
 const item=items[focusPosition],key=focusKey(item),snapshot=text;
 if(focusTimer.key!==key)resetFocusTimer(key);
 const section=el('section',null,'focus-section');
 section.append(el('p','Azione '+(focusPosition+1)+' di '+items.length,'eyebrow'),el('h2',item.a.label),el('p',item.p.name,'hint'));
 const description=actionDetails(item.a).description;if(description)section.append(el('p',description,'focus-description'));
 const clock=el('div',focusClock(),'focus-clock');clock.id='focusClock';clock.setAttribute('aria-label','Durata Focus');
 const timer=btn(focusTimer.started?'Pausa timer':focusTimer.elapsed?'Riprendi timer':'Avvia timer',()=>{
  if(focusTimer.started){focusTimer.elapsed+=Date.now()-focusTimer.started;focusTimer.started=0;}
  else focusTimer.started=Date.now();
  renderFocus(parse(text));
 },'text-button');
 const timerRow=el('div',null,'focus-timer');timerRow.append(clock,timer,btn('Azzera timer',()=>{resetFocusTimer(key);renderFocus(parse(text));},'text-button'));section.append(timerRow);
 const complete=btn('Completa azione',()=>{
  if(text!==snapshot){renderFocus(parse(text));status('L’azione è cambiata. Verifica prima di completarla.',true);return;}
  if(change(()=>modifyAction(text,item.p.name,item.a.i,'done'),{refresh:false})){resetFocusTimer();render();}
 },'primary');
 complete.disabled=!canEdit();
 const next=btn('Passa alla successiva ›',()=>{focusPosition=(focusPosition+1)%items.length;resetFocusTimer();renderFocus(parse(text));},'text-button');next.disabled=items.length<2;
 const actions=el('div',null,'bar');actions.append(complete,next);section.append(actions);host.replaceChildren(top,section);
}
function renderAreas(q){
 const host=$('areasView'),marks=reviewMarks(),active=q.projects.filter(p=>!p.closed),choices=[...projectAreaChoices(q.projects).values()];
 const areaKey=s=>s.trim().normalize('NFC').toLocaleLowerCase('it');
 const groups=[...choices.map(a=>[a.name,a.color,active.filter(p=>p.areas.some(x=>areaKey(x.name)===areaKey(a.name)))]),['Senza area','',active.filter(p=>!p.areas.length)]];
 const list=el('div',null,'visual-list');
 for(const [name,color,items] of groups){
  const d=el('details',null,'today-details area-summary'),h=el('summary',null);
  const dot=el('span',null,'area-dot');if(color)dot.style.background=color;
  h.append(dot,el('strong',name),el('small',items.length+' attivi'));d.append(h);
  const blocked=items.filter(p=>!p.delegation&&!p.next).length,delegated=items.filter(p=>p.delegation).length,stale=items.filter(p=>dueReview(p,marks)).length,unknown=items.filter(p=>!reviewedAt(p,marks)).length;
  d.append(el('p',blocked+' senza Next · '+delegated+' delegati · '+stale+' da rivedere · '+unknown+' senza data di revisione','hint'));
  for(const p of items)d.append(visualRow(p.name,()=>openHomeProject(p.name),'projects',reviewLabel(p,marks)));
  if(!items.length)d.append(el('p','Nessun progetto attivo in quest’area.','hint'));
  list.append(d);
 }
 host.replaceChildren(banner('','Aree di responsabilità','Controlla la distribuzione dei progetti e le revisioni registrate su questo dispositivo. Un progetto può appartenere a più aree.'),list);
}
function renderHome(q){
  const open=q.projects.filter(p=>!p.closed&&!p.delegation), [top,...upcoming]=homePriorityProjects(q), review=open.filter(needsReview);
  const blocked=open.filter(p=>!p.next);
  $('focus').textContent=top?.next?.label||(top?'Next da definire':'Non ci sono ancora progetti.');
  $('focusProject').textContent=top?.name||'';
  $('openFocus').setAttribute('aria-label',top?'Apri '+top.name:'Apri lista progetti');
  $('openFocus').onclick=()=>openHomeProject(top?.name);
  const list=$('homeUpcoming');
  if(list){
    list.hidden=!upcoming.length;
    $('homeUpcomingLabel').hidden=list.hidden;
    list.replaceChildren(...upcoming.map(project=>{
      const row=el('li'),link=btn(null,()=>openHomeProject(project.name),'home-next-link');
      const text=el('span',null,'home-next-text');
      text.append(el('strong',project.next?.label||'Next da definire'),el('small',project.name));
      link.append(text,graphic('chevron'));row.append(link);return row;
    }));
  }
  $('quickInbox').replaceChildren(graphic('inbox'),el('span','Da chiarire · '+captures.length),graphic('chevron'));
  $('quickInbox').onclick=()=>navigate('inbox');
  $('quickBlocked').replaceChildren(graphic('lock'),el('span','Progetti bloccati · '+blocked.length),graphic('chevron'));
  $('quickBlocked').onclick=()=>{
    if(!blocked.length){status('Non ci sono progetti attivi senza prossima azione.');return;}
    const [d,f]=modal('Progetti bloccati');for(const item of blocked)f.append(btn(item.name,()=>{d.close();$('filter').value='all';navigate('projects',item.name);},'blocked-row'));
    f.append(btn('Chiudi',()=>d.close()));d.showModal();
  };
  $('quickCapture').onclick=focusCapture;
  $('quickFocus').onclick=()=>navigate('focus');
  $('quickAreas').onclick=()=>navigate('areas');
  $('quickReview').onclick=()=>navigate('review-menu');
  renderTodayAgenda(q);
  const actionList=open.flatMap(p=>p.actions||[]), all=q.projects.flatMap(p=>p.actions||[]);
  const c=dashboardColors;
  $('stats').replaceChildren(
    dashboardCard('▤  Progetti',[['Pronti',open.length-review.length,c.blue],['Da rivedere',review.length,c.amber]],review.length?'Da rivedere':'Apri progetti',()=>navigate(review.length?'check':'projects')),
    dashboardCard('✓  Azioni',[['Da fare',actionList.filter(a=>!a.done&&!a.waiting).length,c.blue],['In attesa',actionList.filter(a=>!a.done&&a.waiting).length,c.amber],['Fatte',all.filter(a=>a.done).length,c.green]],'Apri progetti',()=>navigate('projects')),
    dashboardCard('📥  Inbox',[['Da chiarire',captures.length,c.blue]],'Apri Inbox',()=>navigate('inbox'),false));
}
function pickProject(name,focus=false){
  if(!cancelPending())return;
  chosen=name;projectIsOpen=true;writeRoute('push',{projectList:view});render();
  window.scrollTo({top:0});
  if(focus)$('detail').querySelector('.project-heading h2')?.focus({preventScroll:true});
}
function backToProjectList(){
  if(!cancelPending())return;
  if(history.state?.projectList===view)history.back();
  else navigate(view,'',true,'replace');
}
function attachDrag(row,handle,group,key,drop,byDirection=false){
 row.dataset.dragGroup=group;row.dataset.dragKey=String(key);handle.draggable=true;
 const eligible=()=>[...document.querySelectorAll('[data-drag-group]')].filter(n=>n.dataset.dragGroup===group&&n.parentElement===row.parentElement);
 const makeState=(x,y,native=false)=>{
   const peers=eligible(),source=peers.indexOf(row);
   if(source<0)return null;
   const box=row.getBoundingClientRect();
   const state={group,key,source,peers,rects:peers.map(n=>({top:n.getBoundingClientRect().top+scrollY,height:n.offsetHeight})),sourceRow:row,target:null,after:false,box,dx:x-box.left,dy:y-box.top,native,drop};
   if(!native){
      const ghost=row.cloneNode(true);ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));ghost.setAttribute('aria-hidden','true');ghost.inert=true;
      ghost.classList.add('sort-ghost');ghost.style.width=box.width+'px';document.body.append(ghost);state.ghost=ghost;
   }
   row.classList.add('sort-source');return state;
 };
 const clear=state=>{
   if(!state)return;
   cancelAnimationFrame(state.frame||0);state.peers.forEach(n=>{n.style.transform='';n.classList.remove('sort-shift','sort-source','dropmark','dropmark-before','dropmark-after')});state.ghost?.remove();
 };
 const preview=(state,x,y)=>{
   if(!state||!state.sourceRow.isConnected)return;
   if(state.ghost){state.ghost.style.left=(x-state.dx)+'px';state.ghost.style.top=(y-state.dy)+'px';}
   const hit=y+scrollY,rects=state.rects,source=state.source;
   let insertion=rects.reduce((n,r,i)=>i===source?n:hit>=r.top+r.height/2?n+1:n,0);
   const other=state.peers.filter((_,i)=>i!==source);
   const dest=other[insertion]??other.at(-1),after=insertion===other.length;
   state.target=dest;state.after=after;state.insertion=insertion;
   const final=other.slice();final.splice(insertion,0,state.sourceRow);
   const sourceHeight=state.rects[source].height;
   for(let i=0;i<state.peers.length;i++){
     const n=state.peers[i];if(i===source)continue;
     const at=final.indexOf(n);const delta=at===i?0:at>i?sourceHeight:-sourceHeight;
     n.classList.add('sort-shift');n.style.transform='translateY('+delta+'px)';
   }
 };
 const finish=(state,commit)=>{
   if(!state)return;
   const dest=state.target,after=state.after,valid=commit&&state.sourceRow.isConnected&&dest?.isConnected&&eligible().length===state.peers.length&&state.insertion!==state.source;
   clear(state);if(drag===state)drag=null;
   if(valid){const dst=typeof key==='number'?Number(dest.dataset.dragKey):dest.dataset.dragKey;drop(key,dst,after);}
 };
 let touch=null,timer=0;
 const stop=()=>{clearTimeout(timer);if(touch?.state)finish(touch.state,false);touch=null;};
 const animateScroll=state=>{
   if(!state.sourceRow.isConnected||touch?.state!==state)return;
   const y=touch.y,amount=y<72?-Math.ceil((72-y)/10):y>innerHeight-72?Math.ceil((y-innerHeight+72)/10):0;
   if(amount){window.scrollBy(0,amount);preview(state,touch.x,y);}
   state.frame=requestAnimationFrame(()=>animateScroll(state));
 };
 const touchstart=e=>{
   if(e.touches.length!==1||touch||e.target.closest('button,input,textarea,a,select')&&!handle.contains(e.target)&&!e.target.closest('button.title,button.action-title'))return;
   const t=e.touches[0];touch={x:t.clientX,y:t.clientY,startX:t.clientX,startY:t.clientY,id:t.identifier,handle:handle.contains(e.target),state:null};
   timer=setTimeout(()=>{if(!touch||!row.isConnected)return;touch.state=makeState(touch.x,touch.y);if(touch.state){drag=touch.state;preview(touch.state,touch.x,touch.y);animateScroll(touch.state);}},320);
 };
 const touchmove=e=>{
   if(!touch)return;const t=[...e.touches].find(x=>x.identifier===touch.id);if(!t)return;
   touch.x=t.clientX;touch.y=t.clientY;
   if(!touch.state&&Math.hypot(touch.x-touch.startX,touch.y-touch.startY)>10){
      clearTimeout(timer);
      if(touch.handle){touch.state=makeState(touch.x,touch.y);if(touch.state){drag=touch.state;animateScroll(touch.state);}}else{touch=null;return;}
   }
   if(touch?.state){if(e.cancelable)e.preventDefault();preview(touch.state,touch.x,touch.y);}
 };
 const touchend=e=>{
   if(!touch)return;clearTimeout(timer);const state=touch.state;touch=null;
   if(state){if(e.cancelable)e.preventDefault();const suppress=ev=>{ev.preventDefault();ev.stopImmediatePropagation()};row.addEventListener('click',suppress,{capture:true,once:true});setTimeout(()=>row.removeEventListener('click',suppress,true),400);finish(state,true);}
 };
 row.addEventListener('touchstart',touchstart,{passive:true});
 row.addEventListener('touchmove',touchmove,{passive:false});
 row.addEventListener('touchend',touchend,{passive:false});
 row.addEventListener('touchcancel',stop,{passive:true});
 handle.ondragstart=e=>{drag=makeState(e.clientX,e.clientY,true);if(!drag){e.preventDefault();return;}e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','Ordina');e.dataTransfer.setDragImage(row,Math.min(row.offsetWidth-1,e.clientX-drag.box.left),Math.min(row.offsetHeight-1,e.clientY-drag.box.top));};
 handle.ondragend=()=>{if(drag?.sourceRow===row)finish(drag,false);};
 row.ondragover=e=>{if(drag?.group===group&&drag.sourceRow.parentElement===row.parentElement){e.preventDefault();preview(drag,e.clientX,e.clientY);}};
 row.ondrop=e=>{if(drag?.group!==group||drag.sourceRow.parentElement!==row.parentElement)return;e.preventDefault();const state=drag;preview(state,e.clientX,e.clientY);finish(state,true);};
}
const areaKey=name=>'area:'+name.trim().normalize('NFC').toLocaleLowerCase('it');
function projectAreaChips(project){
  const chips=el('span',null,'project-list-areas');
  for(const a of project.areas||[]){
    const chip=el('span',a.name,'project-list-area'),dot=el('i');
    dot.style.background=a.color;dot.setAttribute('aria-hidden','true');chip.prepend(dot);chips.append(chip);
  }
  if(!project.areas?.length)chips.append(el('span','Senza area','project-list-area missing'));
  return chips;
}
function refreshProjectAreas(projects){
  const list=$('projectAreaOptions'), summary=$('projectAreaSummary'), areas=new Map();
  if(!list||!summary){projectAreas.clear();return;} // Older cached page shell.
  const colors=new Map();
  for(const p of projects)for(const {name,color} of p.areas){
    const key=areaKey(name);
    if(!areas.has(key)){areas.set(key,name.trim());colors.set(key,color);}
  }
  for(const key of projectAreas)if(key!=='none'&&!areas.has(key))projectAreas.delete(key);
  const options=[['none','Senza area'],...[...areas].sort((a,b)=>a[1].localeCompare(b[1],'it'))];
  if(list.children.length!==options.length||options.some(([value,label],i)=>list.children[i]?.firstElementChild?.value!==value||list.children[i]?.lastElementChild?.textContent!==label)){
    list.replaceChildren(...options.map(([value,name])=>{
      const label=el('label',null,'project-area-option'), box=el('input');
      box.type='checkbox';box.value=value;
      box.onchange=()=>{
        if(box.checked)projectAreas.add(value);else projectAreas.delete(value);
        renderProjects(parse(text));
      };
      const dot=el('i',null,'project-filter-dot');
      dot.setAttribute('aria-hidden','true');
      label.append(box,dot,el('span',name));return label;
    }));
  }
  for(const label of list.children){
    const box=label.firstElementChild;
    box.checked=projectAreas.has(box.value);
    const dot=label.querySelector('.project-filter-dot');
    if(dot)dot.style.backgroundColor=colors.get(box.value)||'';
  }
  const count=projectAreas.size;
  const label=count===0?'Tutte le aree':count===1?'1 selezione':count+' selezioni';
  if(summary.textContent!==label)summary.textContent=label;
  const picker=$('projectAreaChecklist');
  picker?.classList.toggle('has-selection',count>0);
  const clear=$('clearProjectAreas');if(clear)clear.disabled=count===0;
}
function renderProjects(q){
  const closed=view==='closed', candidates=q.projects.filter(p=>!!p.closed===closed);
  refreshProjectAreas(q.projects);
  const filter=$('filter').value;
  const all=candidates.filter(p=>(closed||filter==='all'||(filter==='delegated'?!!p.delegation:needsReview(p)))
    &&matches(projectFilter,p.name,p.delegation?.name,...p.areas.map(a=>a.name))
    &&(!projectAreas.size||(p.areas.length===0?projectAreas.has('none'):p.areas.some(a=>projectAreas.has(areaKey(a.name))))));
  const p=projectIsOpen?candidates.find(p=>p.name===chosen):null;
  const featured=q.projects.find(p=>!p.closed&&!p.delegation);
  const screen=$('projectsView');
  screen.classList.toggle('project-open',projectIsOpen);
  screen.classList.toggle('archive-mode',closed);
  const sidebar=screen.querySelector('.layout>aside');
  sidebar.hidden=projectIsOpen;
  $('detail').hidden=!projectIsOpen;
  $('archiveHeading').hidden=!closed||projectIsOpen;
  if(projectIsOpen){
    $('projectAreaChecklist')?.removeAttribute('open');
    renderDetail(q,p);
    return;
  }
  $('detail').replaceChildren();
  const list=$('projects');list.replaceChildren(...all.map(x=>{
    const first=x===featured;
    const row=el('div',null,'group'+(x.name===chosen?' current':'')+(first?' priority':''));
    const title=btn(null,()=>pickProject(x.name,true),'title');title.setAttribute('aria-current',String(x.name===chosen));
    const heading=el('span',null,'project-title-line');heading.append(projectEmblem(x.emblem),el('span',x.name));title.append(heading);
    const areaNames=(x.areas||[]).map(a=>a.name);
    if(first){title.prepend(el('small','PROSSIMO PROGETTO','priority-label'));title.setAttribute('aria-label','Prossimo progetto, apri: '+x.name+' · '+(areaNames.join(', ')||'Senza area'));}
    title.append(projectAreaChips(x));
    if(x.delegation&&!closed)title.append(el('small','In attesa · '+x.delegation.name,'project-delegation-label'));
    if(!closed&&canEdit()&&!projectFilter&&!projectAreas.size&&$('filter').value==='all'){
      const grip=btn('⠿',()=>orderDialog(x.name,candidates),'grip');grip.setAttribute('aria-label','Ordina '+x.name);row.append(grip);
      attachDrag(row,grip,'project',x.name,(a,b,after)=>change(()=>reorderProject(text,a,b,after)));
    }
    row.append(title);
    if(canEdit()){
      const rename=btn(null,()=>renameProjectDialog(x),'icon-button project-rename');
      rename.title='Rinomina progetto';rename.setAttribute('aria-label','Rinomina '+x.name);
      rename.append(graphic('edit'));row.append(rename);
    }
    return row;
  }));
  if(!all.length)list.append(el('p',projectAreas.size||projectFilter||(!closed&&$('filter').value!=='all')?'Nessun progetto corrisponde ai filtri.':closed?'Nessun progetto concluso.':'Nessun progetto.','hint'));
  $('addProject').hidden=closed;$('addProject').disabled=!canEdit();
  $('filter').hidden=closed;$('closedLink').textContent=closed?'Lista progetti':'Progetti conclusi ('+q.projects.filter(p=>p.closed).length+')';
  $('closedLink').onclick=()=>navigate(closed?'projects':'closed');
  sidebar.querySelector('h2').textContent=closed?'Progetti conclusi':'Progetti';
}
function modal(title){const dlg=el('dialog'),f=el('form');
  const skin={'Nuovo progetto':'project-editor','Modifica azione':'action-editor','Nuova azione':'action-editor'}[title];if(skin)dlg.classList.add('full-editor',skin);f.append(el('h2',title));dlg.append(f);document.body.append(dlg);dlg.onclose=()=>{dlg.remove();};return [dlg,f];}
function orderDialog(name,all){
  const [d,f]=modal('Sposta progetto');const idx=all.findIndex(x=>x.name===name);
  for(const [label,p] of [['In cima',all[0]],['Più su',all[idx-1]],['Più giù',all[idx+1]],['In fondo',all.at(-1)]]){
    const b=btn(label,()=>{d.close();change(()=>reorderProject(text,name,p.name));});b.disabled=!p||p.name===name;f.append(b,' ');
  }
  f.append(btn('Chiudi',()=>d.close()));d.showModal();
}
function editInline(target,initial,save,label,multi=false,afterEnter=null){
  if(!canEdit()||busy||rawDirty)return;
  const i=el(multi?'textarea':'input',null,'inline-edit');i.value=initial;if(multi)i.rows=1;i.setAttribute('aria-label',label);
  const fit=()=>{if(multi){i.style.height='auto';i.style.height=i.scrollHeight+'px';}};
  const restore=()=>{inlineEditor=null;i.onblur=null;if(i.nextElementSibling?.classList.contains('date-popover'))i.nextElementSibling.remove();if(i.isConnected)i.replaceWith(target);};
  const cancel=()=>{
    if(i.value!==initial&&!confirm('Annullare le modifiche?')){i.focus();return false;}
    restore();return true;
  };
  const saveField=(advance=false,previous=null)=>{
    const value=i.value.trim();
    if(value!==initial&&!change(()=>save(value),{refresh:false})){
      if(previous){restore();previous.focus();}else queueMicrotask(()=>i.focus());return false;
    }
    restore();if(value!==initial&&!target.classList.contains('new-action'))target.textContent=value||'Da definire';
    if(advance&&afterEnter){render();afterEnter();}else if(value!==initial)setTimeout(()=>{
      if(!document.querySelector('input:focus,textarea:focus,dialog[open]'))render();
    },180);
    return true;
  };
  inlineEditor={dirty:()=>i.value!==initial,cancel,field:i};
  target.replaceWith(i);fit();i.focus();i.setSelectionRange(i.value.length,i.value.length);i.oninput=fit;
  i.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}
    if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();saveField(true);}
  };
  i.onblur=e=>{
    const next=e.relatedTarget;
    if(next?.closest('.date-popover'))return;
    if(inlineEditor?.field===i)saveField();
  };
  dateMention(i);
}
function noteMark(){
  const icon=graphic('note');icon.classList.add('note-icon');return icon;
}
async function chooseEmblem(p){
  const [d,f]=modal('Emoji del progetto');
  const search=el('input');search.placeholder='Cerca o incolla un’emoji';search.setAttribute('aria-label','Cerca emoji');
  const group=el('select');group.setAttribute('aria-label','Categoria emoji');
  const icons=el('div',null,'emoji-grid');
  const info=el('p','Carico il catalogo…','hint');
  const more=btn('Mostra altre emoji',()=>{limit+=240;draw();});
  const apply=btn('Usa emoji',()=>applyGlyph(search.value.trim()));apply.disabled=true;
  f.append(search,group,info,icons,more,el('div',null,'bar'));
  f.lastChild.append(btn('Annulla',()=>d.close()),btn('Rimuovi emoji',()=>applyGlyph('')),apply);
  let entries=[],valid=new Set(),limit=240;
  function applyGlyph(icon){
    if(change(()=>setEmblem(text,p.name,icon,valid)))d.close();
  }
  function draw(){
    const m=entries.filter(item=>(!group.value||group.value===item.group)&&(!search.value.trim()||matches(search.value,item.name,item.glyph)));
    icons.replaceChildren(...m.slice(0,limit).map(item=>{
      const b=btn(item.glyph,()=>applyGlyph(item.glyph));b.title=item.name;b.setAttribute('aria-label',item.name);
      b.setAttribute('aria-pressed',String(item.glyph===p.emblem));return b;
    }));
    info.textContent=m.length?m.length+' emoji · la resa dipende dal dispositivo':'Nessuna emoji trovata';
    more.hidden=m.length<=limit;apply.disabled=!valid.has(search.value.trim());
  }
  search.oninput=group.onchange=()=>{limit=240;draw();};
  d.showModal();
  try{
    emojiCatalog||=fetch(new URL('./project-emoji.tsv',import.meta.url)).then(r=>{if(!r.ok)throw Error();return r.text();}).then(r=>r.split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>{
      const [group,glyph,name,display]=l.split('\t');return {group,glyph,name,display};
    })).catch(e=>{emojiCatalog=null;throw e;});
    const rows=await emojiCatalog;if(!d.open)return;
    entries=rows.filter(x=>x.display==='1');valid=new Set(rows.map(x=>x.glyph));
    for(const g of ['Tutte le categorie',...new Set(entries.map(x=>x.group))]){
      const option=el('option',g);option.value=g==='Tutte le categorie'?'':g;group.append(option);
    }
    draw();
  }catch{info.textContent='Catalogo non disponibile. Riprova quando sei online.';more.hidden=true;}
}
function renameProjectDialog(p){
  if(!canEdit())return;
  formDialog('Rinomina progetto',[['Nome','text',p.name]],([value])=>{
    const name=oneLine(value);
    if(name===p.name)return true;
    const old=chosen,oldQueue=reviewQueue;
    if(chosen===p.name)chosen=name;
    reviewQueue=reviewQueue.map(x=>x===p.name?name:x);
    if(!change(()=>renameProject(text,p.name,name))){chosen=old;reviewQueue=oldQueue;return false;}
    writeRoute('replace');return true;
  });
}
function projectDelegationDialog(p){
  if(p.closed||!canEdit())return;
  formDialog(p.delegation?'Modifica delega progetto':'Delega progetto',[
    ['Delegato a','person',p.delegation?.name||'']
  ],([name])=>change(()=>setProjectDelegation(text,p.name,name)));
}
function projectHeaderTools(p){
  const tools=el('div',null,'project-header-tools');
  tools.setAttribute('role','group');tools.setAttribute('aria-label','Comandi del progetto');
  const tool=(label,icon,activate,cls='')=>{
    const b=btn(null,activate,'icon-button '+cls);
    b.title=label;b.setAttribute('aria-label',label);
    b.append(graphic(icon));tools.append(b);
  };
  tool('Copia collegamento al progetto','link',()=>{
    const u=new URL(location.href);u.hash=routeHash(p.closed?'closed':'projects',p.name);
    return copyText(u.href,'Collegamento copiato.');
  });
  if(canEdit()){
    tool('Rinomina progetto','edit',()=>renameProjectDialog(p));
    tool('Cambia emoji','smile',()=>chooseEmblem(p));
    if(!p.closed)tool(projectSchedule(p)?'Modifica pianificazione progetto':'Programma progetto','calendar',()=>projectScheduleDialog(p));
    if(!p.closed)tool('Da trattare con','delegate',()=>personDialog(p.discussion?.name,name=>change(()=>setProjectDiscussion(text,p.name,name))));
    if(!p.closed)tool(p.delegation?'Modifica delega progetto':'Delega progetto','delegate',()=>projectDelegationDialog(p));
    tool('Elimina progetto','trash',()=>deleteProject(p),'project-delete-tool');
  }
  return tools;
}
function deleteProject(p){
  if(!confirm('Eliminare «'+p.name+'» con azioni, note e date? Le cartelle Drive non verranno toccate.'))return false;
  if(!change(()=>removeProject(text,p.name)))return false;
  if(projectIsOpen&&chosen===p.name&&(view==='projects'||view==='closed'))backToProjectList();
  return true;
}
async function copyText(value,message){
  if(!value){status('Non ci sono azioni da copiare.');return;}
  try{await navigator.clipboard.writeText(value);status(message);}
  catch{const [d,f]=modal('Copia il testo');const a=el('textarea');a.value=value;a.readOnly=true;f.append(a,btn('Chiudi',()=>d.close()));d.showModal();a.select();}
}
const areaPalette=[["Verde","#13704B"],["Blu","#2555B1"],["Viola","#6943A0"],["Corallo","#A63651"],["Ambra","#895014"],["Turchese","#006970"],["Grigio","#536073"],["Smeraldo","#0A654F"],["Oliva","#566513"],["Bosco","#36512F"],["Petrolio","#13616B"],["Carta da zucchero","#3E5E7D"],["Indaco","#4545A3"],["Lavanda","#7354A1"],["Prugna","#71385C"],["Fucsia","#9C346D"],["Bordeaux","#892938"],["Mattone","#9C452F"],["Rame","#8E5029"],["Grafite","#3E4659"]];
function areaColorPicker(name,value){
  const group=el('fieldset',null,'area-palette'), selected=el('input');
  selected.type='hidden';selected.value=value;
  const colors=areaPalette.some(([,color])=>color===value)?areaPalette:[...areaPalette,['Colore attuale',value]];
  group.append(el('legend',name));
  const grid=el('div',null,'area-swatches');
  for(const [label,color] of colors){
    const option=el('label',null,'area-swatch'), radio=el('input'), tile=el('span',label);
    radio.type='radio';radio.name='area-color';radio.value=color;radio.checked=color===value;
    radio.onchange=()=>{if(radio.checked)selected.value=color;};
    const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    const luminance=.2126*r+.7152*g+.0722*b;
    tile.style.setProperty('--swatch',color);
    if(1.05/(luminance+.05)<4.5)tile.style.setProperty('--swatch-label','#000');
    option.append(radio,tile);grid.append(option);
  }
  group.append(grid,selected);return [group,selected];
}
function formDialog(title,fields,save,{clarification=false}={}){
  const [d,f]=modal(title);const inputs=[];
  if(clarification){
    d.classList.add('clarification-form');
    if(!d.classList.contains('full-editor'))d.classList.add('sheet');
    f.prepend(el('div',null,'sheet-handle'));
  }
  for(const [name,type,value='',choices,key] of fields){
    if(type==='area-color'){const [group,selected]=areaColorPicker(name,value);if(key)group.dataset.formField=key;f.append(group);inputs.push(selected);continue;}
    if(type==='clarify-project'||type==='clarify-kind'){
      const [group,selected]=type==='clarify-project'?clarifyProjectField(d,value,choices):clarifyKindField(d,value,choices);
      group.dataset.formField=key;f.append(group);inputs.push(selected);continue;
    }
    const l=el('label',name),i=el(choices?'select':type==='textarea'?'textarea':'input');
    if(key)l.dataset.formField=key;
    if(choices)for(const [v,t] of choices){const option=el('option',t);option.value=v;i.append(option);}
    else if(type==='gtd-context'){
      i.type='text';i.maxLength=48;i.placeholder='Es. Computer, oppure un contesto nuovo';
      const suggestions=el('datalist');suggestions.id='actionContexts-'+(++actionContextSerial);
      i.setAttribute('list',suggestions.id);
      for(const context of gtdContexts(parse(text)))suggestions.append(el('option',context));
      l.append(i,suggestions);
    }else if(type==='person'){
      i.type='text';i.maxLength=100;i.autocomplete='off';i.placeholder='Es. Maria, oppure un nuovo nome';
      l.append(i,personSuggestions(i));
    }else if(type!=='textarea')i.type=type;
    i.value=value;if(!i.parentNode)l.append(i);if(d.classList.contains('full-editor'))l.classList.add('editor-field');f.append(l);inputs.push(i);
    if(type==='text'||type==='textarea')dateMention(i);
  }
  const dirty=()=>inputs.some((i,k)=>i.value!==(fields[k][2]??''));
  const close=()=>dismissEditor(d);
  const msg=el('p',null,'hint');msg.setAttribute('role','status');
  const saveButton=el('button',title==='Nuovo progetto'?'Crea progetto':'Salva','primary');
  const cancel=btn('Annulla',close,'sheet-close');
  if(d.classList.contains('full-editor'))f.append(msg,saveButton,cancel);else f.append(msg,cancel,saveButton);
  guardModal(d,dirty);
  f.onsubmit=async e=>{e.preventDefault();if(d.dataset.saving)return;const values=inputs.map(i=>i.value),disabled=inputs.map(i=>i.disabled);inputs.forEach(i=>i.disabled=true);d.dataset.saving='1';saveButton.disabled=cancel.disabled=true;try{if(await save(values))d.close();else msg.textContent=$('status').textContent;}catch(err){msg.textContent=err.message;}finally{delete d.dataset.saving;saveButton.disabled=cancel.disabled=false;inputs.forEach((i,k)=>i.disabled=disabled[k]);}};
  d.showModal();return d;
}
let personSerial=0;
function allDiscussion(q=parse(text)){return discussionRows(q,{inbox:captures,someday,reference:references});}
function personSuggestions(input){
  const list=el('datalist');list.id='step-people-'+(++personSerial);input.setAttribute('list',list.id);
  for(const name of allDiscussion().names){const choice=el('option');choice.value=name;list.append(choice);}
  return list;
}
function personDialog(name,save,clarification=false){
  return formDialog('Da trattare con',[['Persona (vuoto per rimuovere)','person',name||'']],([person])=>save(person),{clarification});
}
function discussionLabel(person){return 'Da trattare con '+person;}
function guardModal(d,dirty){
  d.isDirty=dirty;d.oncancel=e=>{e.preventDefault();dismissEditor(d);};
}
function dismissEditor(d){
  if(d.dataset.saving)return false;
  if(d.keepWritingDraft){if(!d.keepWritingDraft())return false;d.close();return true;}
  if(d.isDirty?.()&&!confirm('Annullare le modifiche?'))return false;
  d.close();return true;
}
function localDate(day=0){
  const d=new Date();d.setDate(d.getDate()+day);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function dateMention(i){
  if(i.type!=='text'&&i.tagName!=='TEXTAREA')return;
  i.addEventListener('input',()=>{
    const at=i.selectionStart-1;if(at<0||i.value[at]!=='@'||at>0&&!/\s/.test(i.value[at-1]))return;
    if(i.nextElementSibling?.classList.contains('date-popover'))i.nextElementSibling.remove();
    const menu=el('div',null,'bar date-popover');
    const put=value=>{
      if(!validDay(value)||i.value[at]!=='@'){menu.remove();return;}
      i.setRangeText(value,at,at+1,'end');menu.remove();i.focus();i.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const custom=el('input');custom.type='date';custom.setAttribute('aria-label','Scegli una data');custom.onchange=()=>put(custom.value);
    for(const [v,t] of [[localDate(),'Oggi'],[localDate(1),'Domani']]){
      const b=btn(t,()=>put(v));b.onpointerdown=e=>e.preventDefault();menu.append(b);
    }
    const hide=btn('Chiudi',()=>menu.remove());hide.onpointerdown=e=>e.preventDefault();menu.append(custom,hide);i.after(menu);
  });
}
function convertMenu(p,from,index,title,onClose){
  const [dialog,form]=modal('Converti · '+title);
  const names={action:'Azione',date:'Data di progetto',note:'Nota'};
  for(const target of Object.keys(names).filter(x=>x!==from))form.append(btn(names[target],()=>{
    const apply=day=>{if(!change(()=>convertEntry(text,p.name,from,index,target,day)))return false;onClose?.();return true;};
    dialog.close();
    if(target==='date')formDialog('Converti in data',[['Data','date',localDate()]],([day])=>apply(day));
    else apply('');
  }));
  form.append(btn('Chiudi',()=>dialog.close()));dialog.showModal();
}
function writingDraftKey(kind,id=''){return wsUser&&wb?'jos-writing-v1:'+wsUser.uid+':'+wb.migrationId+':'+kind+':'+id:null;}
function readWritingDraft(key){try{return key?JSON.parse(get(key)||'null'):null;}catch{return null;}}
function persistWritingDraft(key,value){return !!key&&set(key,value==null?null:JSON.stringify(value));}
function draftIdentity(raw){let hash=2166136261;for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);return (hash>>>0).toString(36);}
function writingWrap(d,f,title,editor,save,discard,persist,{closeLabel='Chiudi e conserva la bozza'}={}){
 d.classList.add('writing-editor');d.setAttribute('aria-label',title);
 const header=el('div',null,'writing-toolbar'),close=btn('×',()=>dismissEditor(d),'editor-close');close.setAttribute('aria-label',closeLabel);
 const ok=el('button','Salva','primary editor-save');ok.type='submit';header.append(close,el('h2',title),ok);
 const footer=el('div',null,'writing-footer'),msg=el('span',null,'hint');msg.setAttribute('role','status');
 const erase=btn('Scarta bozza',()=>{if(confirm('Scartare la bozza?')&&discard())d.close();},'text-button editor-discard');
 footer.append(msg,erase);f.replaceChildren(header,editor,footer);
 const retain=()=>{const result=persist();msg.textContent=result?'Bozza salvata sul dispositivo':'Impossibile salvare la bozza sul dispositivo';return result;};
 d.keepWritingDraft=()=>retain()||confirm('Non riesco a conservare la bozza. Chiudere comunque?');
 d.oncancel=e=>{e.preventDefault();dismissEditor(d);};
 editor.addEventListener('input',retain);editor.addEventListener('change',retain);
 f.onsubmit=async e=>{e.preventDefault();if(d.dataset.saving)return;d.dataset.saving='1';close.disabled=ok.disabled=erase.disabled=true;
  try{if(await save()){discard();d.close();}else{retain();msg.textContent=$('status').textContent||'Controlla il testo e riprova.';}}
  catch(err){retain();msg.textContent=err.message;}finally{delete d.dataset.saving;close.disabled=ok.disabled=erase.disabled=false;}
 };
 return {ok,footer,retain};
}
function editListNote(kind,index,row){
 const [d,f]=modal('Modifica nota'),content=el('div',null,'writing-content'),input=el('textarea');
 const identity=JSON.stringify([index,row.raw]),key=writingDraftKey(kind,draftIdentity(identity)),draft=readWritingDraft(key);
 const initial=stripDiscussion(row.text);input.value=draft?.identity===identity?draft.body:initial;input.maxLength=16000;
 input.setAttribute('aria-label','Testo');input.placeholder='Scrivi una nota…';content.append(input);dateMention(input);
 const save=()=>{const value=input.value.trim();if(!value)return false;return applyInboxRaw(editInboxRow(inboxDraft(),kind,index,row.raw,{text:withDiscussion(value,discussPerson(row.text))}));};
 const discard=()=>persistWritingDraft(key,null),persist=()=>input.value===initial?discard():persistWritingDraft(key,{identity,body:input.value});
 writingWrap(d,f,'Modifica nota',content,save,discard,persist);d.isDirty=()=>input.value!==initial;d.showModal();input.focus();
}
function editNote(q,p,n){
  const [d,f]=modal(n?'Modifica nota':'Nuova nota');
  const title=el('input');title.value=n?.title||'';title.maxLength=120;title.setAttribute('aria-label','Titolo della nota');
  const a=el('textarea');a.rows=11;a.value=n?.body||'';a.maxLength=Math.max(20000,a.value.length);a.setAttribute('aria-label','Testo della nota in Markdown');
  const toolbar=el('div',null,'markdown-tools');
  for(const [label,start,end] of [['Grassetto','**','**'],['Corsivo','*','*'],['Titolo','\n## ',''],['Elenco','\n- ',''],['Checklist','\n- [ ] ',''],['Link','[','](https://)'],['Codice','`','`']]){
    toolbar.append(btn(label,()=>{const from=a.selectionStart,to=a.selectionEnd;a.setRangeText(start+a.value.slice(from,to)+end,from,to,'end');a.dispatchEvent(new Event('input',{bubbles:true}));a.focus();}));
  }
  const ok=el('button','Salva nota','primary');ok.disabled=!canEdit();title.readOnly=a.readOnly=!canEdit();toolbar.hidden=!canEdit();
  f.append(title,toolbar,a);
  const label=el('label','Da trattare con (facoltativo)'),person=el('input');person.value=n?.person||'';person.maxLength=100;person.readOnly=!canEdit();
  label.append(person,personSuggestions(person));f.append(label);
  if(n?.attachment)f.append(el('p','Allegato conservato nel Markdown. Il file originale resta su Android.','hint'));
  dateMention(a);
  f.append(btn('Chiudi',()=>dismissEditor(d)));
  if(canEdit()&&n&&!p.closed&&p.name!==SOLO)f.append(btn('Converti…',()=>{
    if(!dismissEditor(d))return;convertMenu(p,'note',n.i,n.title);
  }));
  if(canEdit()&&n)f.append(btn('Elimina nota',()=>{
    if(confirm('Eliminare questa nota?')&&change(()=>saveNote(text,p.name,n,null,'')))d.close();
  }));
  const identity=JSON.stringify([p.name,n?.i,n?.title,n?.body,n?.person]),key=writingDraftKey('project-note',draftIdentity(identity)),saved=readWritingDraft(key);
  if(saved?.identity===identity){title.value=saved.title;a.value=saved.body;person.value=saved.person;}
  const content=el('div',null,'writing-content'),toolbarActions=el('div',null,'writing-note-actions');
  title.placeholder='Titolo';a.placeholder='Scrivi una nota…';
  content.append(title,toolbar,a,label);
  // Preserve existing note commands; closing does not discard unsaved text.
  if(n?.attachment)content.append(el('p','Allegato conservato nel Markdown. Il file originale resta su Android.','hint'));
  for(const b of f.querySelectorAll('button'))if(['Converti…','Elimina nota'].includes(b.textContent))toolbarActions.append(b);
  content.append(toolbarActions);
  const isDirty=()=>title.value!==(n?.title||'')||a.value!==(n?.body||'')||person.value!==(n?.person||'');
  const discard=()=>persistWritingDraft(key,null),persist=()=>!isDirty()?discard():persistWritingDraft(key,{identity,title:title.value,body:a.value,person:person.value});
  const editor=writingWrap(d,f,n?'Modifica nota':'Nuova nota',content,()=>change(()=>saveNote(text,p.name,n,title.value,a.value,person.value)),discard,persist);
  editor.ok.disabled=!canEdit();d.isDirty=isDirty;d.showModal();(n?a:title).focus();
}
function areaEditor(q,p,existing){
  const known=new Map();
  for(const project of q.projects)for(const area of project.areas||[])known.set(area.name,area);
  let fields=[['Nome area','text',existing?.name||''],['Colore','area-color',/^#[a-f\d]{6}$/i.test(existing?.color)?existing.color.toUpperCase():'#2555B1']];
  if(!existing&&known.size)fields.unshift(['Area già esistente','text','',[['','Nuova area'],...[...known].map(([name])=>[name,name])]]);
  const dlg=formDialog(existing?'Modifica area':'Aggiungi area',fields,values=>{
    const picked=fields.length===3?known.get(values.shift()):null;
    return change(()=>setArea(text,p.name,existing?.i,picked?.name||values[0],picked?.color||values[1]));
  });
  if(existing)dlg.querySelector('form').append(btn('Rimuovi area',()=>{if(change(()=>removeArea(text,p.name,existing.i)))dlg.close();}));
}

function dateSession(){return {uid:wsUser?.uid,epoch:wsEpoch,migration:wb?.migrationId,revision:wb?.revision,doc:text};}
function dateSessionCurrent(source){
 return !!source?.uid&&!!wb&&wsUser?.uid===source.uid&&wsEpoch===source.epoch&&wb.migrationId===source.migration&&text===source.doc&&!wsConflict&&!rawDirty&&!conversionPending;
}
function assertDateSession(source,target){
 if(!dateSessionCurrent(source)||!resolveDate(text,target))throw Error('L’evento o la sessione sono cambiati. Riapri il calendario.');
}
function readOnlyCalendarDetail(title,start,end){
 if(document.querySelector('dialog[open]'))return;
 const [d,f]=modal(title);f.append(el('p','Google Calendar · Sola lettura'),el('p',start+(end&&end!==start?' – '+end:'')),el('p','Apri Google Calendar per modificare l’evento.','hint'),btn('Chiudi',()=>d.close()));d.showModal();
}
function openCalendarDate(target,source){
 if(document.querySelector('dialog[open]'))return;
 try{assertDateSession(source,target);}catch(err){status(err.message,true);return;}
 const {p,row}=resolveDate(text,target),info=calendarDateDetails(row),[d,f]=modal('Dettaglio evento');
 f.append(el('h3',row.title),el('p',p.name===SOLO?'Evento interno':'Data di progetto · '+p.name,'hint'),el('p',row.date+(info.time?' · '+info.time:' · Tutto il giorno')));
 if(info.body)f.append(el('p',info.body));
 const msg=el('p','','hint');msg.setAttribute('role','status');
 f.append(btn('Modifica',()=>{
   try{assertDateSession(source,target);d.close();dateEditor(p,row);}catch(err){msg.textContent=err.message;}
 },'visual-row'),btn('Elimina',()=>{
   if(!confirm('Eliminare solo «'+row.title+'» del '+row.date+(info.time?' alle '+info.time:'')+'?'))return;
   try{assertDateSession(source,target);
    if(change(()=>removeDateTarget(text,source.doc,target)))d.close();else msg.textContent=$('status').textContent;
   }catch(err){msg.textContent=err.message;}
 },'visual-row'),msg,btn('Chiudi',()=>d.close()));
 d.showModal();
}
function dateEditor(p,existing,suggested=''){
 const previous=calendarDateDetails(existing),source=dateSession(),target=existing?dateTarget(text,p.name,existing):null;
 const dlg=formDialog(existing?'Modifica data':p.name===SOLO?'Nuova data':'Aggiungi data di progetto',[
  ['Nome dell’evento','text',existing?.title||''],['Data','date',existing?.date||suggested||localDate()],['Orario (facoltativo)','time',previous.time],
  ['Dettagli','textarea',previous.body],['Da trattare con (facoltativo)','person',previous.person]
 ],([title,date,time,body,person])=>change(()=>{
  if(existing)assertDateSession(source,target);else if(!wb||source.uid!==wsUser?.uid||source.epoch!==wsEpoch)throw Error('Sessione cambiata. Riapri il modulo.');
  return setCalendarDate(text,p.name,existing?.i,{title,date,time,zone:previous.zone||localZone(),body,person});
 }));
 if(previous.attachment)dlg.querySelector('form').append(el('p','Allegato conservato nel Markdown. Il file originale resta su Android.','hint'));
 if(existing&&!p.closed&&p.name!==SOLO)dlg.querySelector('form').append(btn('Converti…',()=>{
  if(!dismissEditor(dlg))return;convertMenu(p,'date',existing.i,existing.title);
 }));
 if(existing)dlg.querySelector('form').append(btn('Elimina data…',()=>{
  if(confirm('Eliminare «'+existing.title+'»?')&&change(()=>{
   assertDateSession(source,target);return removeDateTarget(text,source.doc,target);
  }))dlg.close();
 }));
}
const projectRepeat=[['once','Una volta'],['daily','Ogni giorno'],['weekly','Ogni settimana'],['monthly','Ogni mese']];
const projectScheduleWhen=(s,now=Date.now())=>{const first=dueAt(s.date,s.time,s.zone);return s.kind==='once'||first>=now?first:generateRange({id:'project',generation:1,title:'Progetto',schedule:s,steps:[]},now,now+365*86400000)[0]?.dueAt;};
const scheduleLabel=s=>{const when=projectScheduleWhen(s);return (projectRepeat.find(([k])=>k===s.kind)?.[1]||'')+(when?' · '+new Intl.DateTimeFormat('it',{dateStyle:'medium',timeStyle:'short'}).format(when):' · '+s.date+' '+s.time);};
function projectScheduleDialog(p){
  if(!canEdit()||p.closed)return;
  const current=projectSchedule(p);
  const dlg=formDialog(current?'Modifica pianificazione progetto':'Programma progetto',[
    ['Prima data','date',current?.date||localDate()],['Orario','time',current?.time||'09:00'],
    ['Ripetizione','select',current?.kind||'once',projectRepeat]
  ],([date,time,kind])=>change(()=>setProjectSchedule(text,p.name,{date,time,kind,zone:current?.zone||localZone()})));
  if(current)dlg.querySelector('form').append(btn('Rimuovi pianificazione',()=>{if(change(()=>setProjectSchedule(text,p.name,null)))dlg.close();},'text-button'));
}
function renderScheduledProjects(host){
  const q=parse(text),items=q.projects.filter(p=>!p.closed&&projectSchedule(p)).map(p=>({p,s:projectSchedule(p)})).sort((a,b)=>(projectScheduleWhen(a.s)||Infinity)-(projectScheduleWhen(b.s)||Infinity));
  const section=el('section',null,'metadata-group scheduled-projects');section.append(el('h2','Progetti schedulati','eyebrow'));
  const unscheduled=q.projects.filter(p=>!p.closed&&!projectSchedule(p));
  if(canEdit()&&unscheduled.length)section.append(btn('＋ Programma un progetto',()=>{
    formDialog('Seleziona progetto',[['Progetto','select',unscheduled[0].name,unscheduled.map(p=>[p.name,p.name])]],([name])=>{
      const p=parse(text).projects.find(x=>x.name===name&&!x.closed);
      if(!p)return false;setTimeout(()=>projectScheduleDialog(p),0);return true;
    });
  },'text-button'));
  for(const {p,s} of items){
    const row=el('article',null,'routine-card');row.append(btn(p.name,()=>openHomeProject(p.name),'text-button'),el('p',scheduleLabel(s),'hint'));
    const controls=el('div',null,'bar');const when=projectScheduleWhen(s);
    if(when)controls.append(btn('Mostra progetto in Timeline',()=>openProjectScheduleTimeline(when),'text-button'));
    if(canEdit())controls.append(btn('Modifica pianificazione',()=>projectScheduleDialog(p),'text-button'));
    row.append(controls);section.append(row);
  }
  if(!items.length)section.append(el('p','Nessun progetto schedulato.','hint'));
  host.append(section);
  const own=el('section',null,'metadata-group standalone-dates');own.append(el('h2','Date autonome','eyebrow'));
  if(canEdit())own.append(btn('＋ Nuova data',()=>dateEditor(q.solo||{name:SOLO}),'text-button'));
  for(const entry of [...(q.solo?.dates||[])].sort((a,b)=>a.date.localeCompare(b.date)||calendarDateDetails(a).time.localeCompare(calendarDateDetails(b).time))){
    const details=calendarDateDetails(entry),label=entry.date+(details.time?' · '+details.time:'');
    own.append(visualRow(entry.title,()=>dateEditor(q.solo,entry),'calendar',label));
  }
  if(!q.solo?.dates.length)own.append(el('p','Nessuna data autonoma.','hint'));
  host.append(own);
}
function openProjectScheduleTimeline(when){
  const d=new Date(when);
  pendingCalendarDay=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  navigate('calendar');
}
function projectMeta(q,p,detail){
  const areas=el('div',null,'bar');
  for(const a of p.areas||[]){
    const badge=canEdit()?btn(a.name,()=>areaEditor(q,p,a),'tag'):el('span',a.name,'tag');
    const dot=el('i');dot.style.background=a.color;badge.prepend(dot);areas.append(badge);
  }
  if(canEdit())areas.append(btn('＋ Area',()=>areaEditor(q,p),'text-button'));(detail.querySelector('.project-detail-areas')||detail).append(areas);
  const dates=el('section',null,'metadata-group'),dateHead=el('div',null,'field-row'),dateTitle=el('h3','Date di progetto');
  dateTitle.prepend(graphic('calendar'));dateHead.append(dateTitle);
  if(canEdit()){const add=btn('＋',()=>dateEditor(p),'icon-button');add.setAttribute('aria-label','Aggiungi data di progetto');dateHead.append(add);}
  dates.append(dateHead);
  for(const entry of [...(p.dates||[])].filter(d=>d.i!==projectSchedule(p)?.i).sort((a,b)=>a.date.localeCompare(b.date))){
    const title=new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(entry.date+'T00:00:00Z'))+(calendarDateDetails(entry).time?' · '+calendarDateDetails(entry).time:'')+' · '+entry.title;
    dates.append(canEdit()?btn(title,()=>dateEditor(p,entry),'text-button project-date-row'):el('p',title,'project-date-row'));
  }
  const notes=el('section',null,'metadata-group'),notesHead=el('div',null,'field-row');
  const name=el('h3','Note progetto');name.prepend(noteMark());notesHead.append(name);
  if(canEdit()){const add=btn('＋',()=>editNote(q,p,null),'icon-button');add.setAttribute('aria-label','Aggiungi nota progetto');notesHead.append(add);}
  notes.append(notesHead);
  const records=noteEntries(q,p);
  for(const n of records){
    const row=el('div',null,'entry-row');const note=btn(n.title,()=>editNote(q,p,n),'title');
    note.prepend(noteMark());row.append(note);notes.append(row);
  }
  if(!records.length)notes.append(el('p','Non ci sono ancora note.','hint'));
  detail.append(dates,notes);

}
function moveActionOneStep(p,a,direction){
  return change(()=>{
    const q=parse(text), current=p.name===SOLO?q.solo:q.projects.find(x=>x.name===p.name);
    const item=current?.actions.find(x=>x.i===a.i);
    if(!current||current.closed||!item||item.label!==a.label||item.tag!==a.tag||item.done||item.waiting)
      throw Error('L’azione è cambiata. Riaprila e riprova.');
    return modifyAction(text,p.name,a.i,'move-step',direction);
  });
}
function actionMenu(p,a){
  const [dialog,form]=modal('Opzioni azione');
  dialog.classList.add('action-options-dialog');
  dialog.setAttribute('aria-label','Opzioni azione');
  const list=el('ul',null,'action-options-list');
  list.setAttribute('role','list');
  form.append(el('p',a.label,'action-options-context'),list);
  const act=(title,icon,fn,style='')=>{
    const row=el('li'), button=btn(null,fn,'action-option '+style);
    button.append(graphic(icon),el('span',title));row.append(button);list.append(row);
  };
  if(canEdit()&&!p.closed)act('Modifica azione e descrizione','edit',()=>{dialog.close();openGtdAction(p,a);});
  if(canEdit()&&!p.closed&&!a.done&&!a.waiting){
    const active=p.actions.filter(item=>!item.done&&!item.waiting), position=active.findIndex(item=>item.i===a.i);
    if(position>0){
      if(p.name!==SOLO)act('Rendi Next','toTop',()=>{dialog.close();change(()=>modifyAction(text,p.name,a.i,'next'));});
      act('Sposta in alto','up',()=>{dialog.close();moveActionOneStep(p,a,-1);});
    }
    if(position>=0&&position<active.length-1)act('Sposta in basso','down',()=>{dialog.close();moveActionOneStep(p,a,1);});
  }
  if(!p.closed&&!a.done)act(a.waiting?'Modifica delega':'Delega / Metti in attesa','clock',()=>{
    dialog.close();const current=a.tag.match(/ <!-- gtddemo:delegato=(.*?) -->/)?.[1]||'';
    formDialog('In attesa',[['Delegato a','person',current]],([value])=>change(()=>modifyAction(text,p.name,a.i,'wait',value)));
  });
  if(!p.closed&&a.waiting)act('Rimuovi delega','check',()=>{dialog.close();change(()=>modifyAction(text,p.name,a.i,'resume'));});
  if(!p.closed&&!a.done)act('Programma in Timeline','calendar',()=>{
    if(!routineFeature.ready()){status('Azioni programmate non disponibili. Apri Azioni programmate e riprova.',true);return;}
    routineFeature.editAction({name:p.name,index:a.i,title:a.label,projectRef:p.name===SOLO?'':p.name,key:actionReminderKey(a)});
  });
  if(!p.closed&&!a.done)act('Pianifica in Google Calendar','calendarExternal',()=>{
    const u=new URL('https://calendar.google.com/calendar/u/0/r/eventedit');u.searchParams.set('text',a.label);
    window.open(u.href,'_blank','noopener,noreferrer');
  });
  if(!p.closed&&!a.done)act('Copia per Google Tasks','tasks',()=>{dialog.close();copyText(a.label,'Titolo copiato. Incollalo nella nuova attività di Google Tasks.');});
  if(!p.closed&&p.name!==SOLO&&(!a.waiting||a.done))act('Converti…','convert',()=>{dialog.close();convertMenu(p,'action',a.i,a.label);});
  act('Elimina azione','trash',()=>{if(confirm('Eliminare questa azione?')&&change(()=>modifyAction(text,p.name,a.i,'remove')))dialog.close();},'action-option-danger');
  form.append(btn('Chiudi',()=>dialog.close(),'text-button action-options-close'));
  dialog.showModal();
}
const expandedDone=new Set();
function renderActionRows(p,target,query='',reorder=true,showProject=false){
  const owner=p.actionOwner||p;
  const actions=el('div',null,'actions'), finished=el('details');const list=(p.actions||[]).filter(a=>{
    const d=actionDetails(a);return matches(query,p.name,a.label,d.context,d.description,d.person);
  });
  finished.append(el('summary','Fatto · '+list.filter(a=>a.done).length));
  finished.open=!!query||expandedDone.has(p.name);
  finished.ontoggle=()=>{if(query||!finished.isConnected)return;if(finished.open)expandedDone.add(p.name);else expandedDone.delete(p.name);};
  for(const a of list){
    const row=el('div',null,'group actionGroup'+(a.i===p.next?.i?' next-row':'')+(a.done?' completed-row':'')),c=el('input');c.type='checkbox';c.checked=a.done;c.disabled=!canEdit()||!!p.closed;
    c.setAttribute('aria-label',(a.done?'Riapri ':'Completa ')+a.label);
    c.onchange=()=>{
      if(!p.closed&&!a.done&&p.name!==SOLO&&p.end&&owner.actions.filter(x=>!x.done).length===1&&confirm('Ultima azione. Vuoi concludere il progetto?')){
        const ok=change(()=>closeProject(modifyAction(text,p.name,a.i,'done'),p.name));if(ok)navigate('closed',p.name);else c.checked=a.done;return;
      }
      if(!change(()=>modifyAction(text,p.name,a.i,'done')))c.checked=a.done;
    };
    const d=actionDetails(a),b=btn(null,()=>openGtdAction(p,a),'body action-title'+(a.i===p.next?.i?' next-action':''));
    b.append(el('span',a.label||'Azione senza testo'));
    const meta=[showProject?(p.name===SOLO?'Senza progetto':p.name):'',d.context?'@'+d.context:'',d.person?discussionLabel(d.person):''].filter(Boolean).join(' · ');
    if(meta)b.append(el('small',meta,'action-meta'));
    if(d.description)b.append(el('small',d.description,'action-preview'));
    if(p.closed)b.setAttribute('aria-label',(a.label||'Azione')+' · Visualizza dettagli');
    if(reorder&&!p.closed&&!a.done&&!a.waiting&&canEdit()){
      const grip=btn('⠿',()=>actionMenu(p,a),'grip');grip.setAttribute('aria-label','Ordina '+a.label);row.append(grip);
      attachDrag(row,grip,p.name,a.i,(x,y,after)=>change(()=>modifyAction(text,p.name,x,'move',{index:y,after})),true);
    }
    row.append(c,b);
    if(a.i===p.next?.i)row.append(el('span','Next','pill'));
    if(a.waiting&&!a.done)row.append(el('span',a.tag.match(/ <!-- gtddemo:delegato=(.*?) -->/)?.[1]||'In attesa','pill'));
    if(canEdit()){const o=btn('⋯',()=>actionMenu(owner,a),'icon-button');o.setAttribute('aria-label','Opzioni '+a.label);row.append(o);}
    if(a.done)finished.append(row);else actions.append(row);
  }
  if(list.some(a=>a.done))actions.append(finished);target.append(actions);
}
let actionContextSerial=0, gtdContextFilter=null, gtdMode='projects';
const gtdKey=value=>value.trim().normalize('NFC').toLocaleLowerCase('it');
function gtdContexts(q){
  const values=new Map(gtdDefaults.map(n=>[gtdKey(n),n]));
  for(const p of [...q.projects,...(q.solo?[q.solo]:[])])for(const a of p.actions||[]){
    const {context}=actionDetails(a);
    if(context&&!values.has(gtdKey(context)))values.set(gtdKey(context),context);
  }
  return [...values.values()];
}
function openGtdAction(p,a=null){
  if(!canEdit()||p?.closed){
    if(!a)return;
    const d=actionDetails(a),[dialog,form]=modal(a.label);
    if(d.context)form.append(el('p','@'+d.context,'hint'));
    form.append(el('p',d.description||'Nessuna descrizione.','action-description'),btn('Chiudi',()=>dialog.close()));
    dialog.showModal();return;
  }
  const current=a?actionDetails(a):{context:gtdContextFilter||'',description:'',person:''};
  const fields=[['Titolo','text',a?.label||''],['Descrizione (facoltativa)','textarea',current.description],
    ['Contesto GTD (facoltativo)','gtd-context',current.context],['Da trattare con (facoltativo)','person',current.person||'']];
  if(!p){
    const projects=parse(text).projects.filter(x=>!x.closed);
    fields.push(['Progetto','select','', [['','Senza progetto'],...projects.map(x=>[x.name,x.name])]]);
  }
  const d=formDialog(a?'Modifica azione':'Nuova azione',fields,([title,description,context,person,chosenProject])=>change(()=>{
    const name=p?.name||chosenProject||SOLO;
    if(a){
      const current=parse(text),project=name===SOLO?current.solo:current.projects.find(x=>x.name===name);
      const item=project?.actions.find(x=>x.i===a.i);
      if(!item||item.label!==a.label||item.tag!==a.tag)throw Error('L’azione è cambiata. Riaprila e riprova.');
      return modifyAction(text,name,a.i,'details',{title,description,context,person});
    }
    return name===SOLO?appendSingle(text,title,{description,context,person}):appendAction(text,name,title,{description,context,person});
  }));  const f=d.querySelector('form'), save=f.querySelector('.primary');
  if(p){const marker=el('div',null,'editor-field');marker.append(el('b','Progetto'),el('div',p.name,'editor-value'));f.querySelectorAll('.editor-field')[1]?.after(marker);}
  if(a&&p&&!a.done){const block=el('div',null,'editor-field');block.append(el('b','Data, ora e promemoria'),visualRow('Pianificazione',()=>{if(!routineFeature.ready()){status('Azioni programmate non disponibili. Riprova dopo la sincronizzazione.',true);return;}if(dismissEditor(d))routineFeature.editAction({key:actionReminderKey(a),name:p.name,index:a.i,title:a.label,projectRef:p.name===SOLO?'':p.name});},'calendar',routineFeature.hasScheduledAction(actionReminderKey(a))?'Programmata':'Nessuna data impostata'));const message=save?.previousElementSibling;if(message)f.insertBefore(block,message);}
}
const discussionKinds={project:'Progetto',action:'Azione',note:'Nota',date:'Data di progetto',inbox:'Inbox',someday:'Prima o poi',reference:'Nota'};
function listKey(kind){return kind==='reference'?'references':kind;}
function exactListRecord(kind,index,expected){
 const key=listKey(kind),row=parseInbox(inboxDraft()).rows[key]?.[index];
 if(!row||row.text!==expected)throw Error('La voce è cambiata. Riaprila e riprova.');
 return row;
}
function applyInboxRaw(raw){
 if(!updateList())return false;
 inboxRawBase=raw;listsFrom(raw);wsMergeRetried=false;render();return true;
}
function editListPerson(kind,index,expected,clarification=false){
 const snapshot=exactListRecord(kind,index,expected);
 personDialog(discussPerson(expected),person=>{
  if(exactListRecord(kind,index,expected).raw!==snapshot.raw)throw Error('La voce è cambiata. Riaprila.');
  return applyInboxRaw(editInboxRow(inboxDraft(),listKey(kind),index,snapshot.raw,{text:withDiscussion(expected,person)}));
 },clarification);
}
function renderDiscussion(q,container,query){
  const groups=new Map();
  for(const row of allDiscussion(q).rows){
    if(!matches(query,row.person,row.title,row.project?.name,discussionKinds[row.kind]))continue;
    if(!groups.has(row.person))groups.set(row.person,[]);
    groups.get(row.person).push(row);
  }
  for(const [person,rows] of [...groups].sort(([a],[b])=>a.localeCompare(b,'it'))){
    const section=el('section',null,'action-cluster');section.append(el('h2',person+' ('+rows.length+')'));
    for(const entry of rows){
      const {kind,project,action,note,date,index,value,title}=entry;
      const open=()=>kind==='project'?openHomeProject(project.name):kind==='action'?openGtdAction(project,action):kind==='note'?editNote(q,project,note):kind==='date'?dateEditor(project,date):editListPerson(kind,index,value);
      section.append(visualRow(title,open,'chevron',discussionKinds[kind]+(project&&kind!=='project'&&project.name!==SOLO?' · '+project.name:'')));
    }
    container.append(section);
  }
}
function addActionLink(target,p){
  target.append(btn('＋ Aggiungi azione',()=>openGtdAction(p),'text-button new-action'));
}
function manageDelegate(group){
  const [dialog,form]=modal(group.name);
  dialog.setAttribute('aria-label','Gestisci delegato');
  form.append(el('p','Il nominativo è usato in '+delegateCount(group)+'.','hint'));
  form.append(visualRow('Rinomina delegato',()=>{
    dialog.close();
    formDialog('Rinomina delegato',[['Nome','person',group.name]],([name])=>change(()=>updateDelegate(text,group.name,name)));
  },'edit'));
  form.append(visualRow('Rimuovi delegato',()=>{
    const [confirmDialog,confirmForm]=modal('Rimuovi delegato');
    dialog.close();
    confirmForm.append(el('p','Rimuovere «'+group.name+'» da '+delegateCount(group)+'? Le voci tornano attive. Nessuna azione, progetto o voce «Da trattare con» sarà cancellata.'));
    confirmForm.append(btn('Annulla',()=>confirmDialog.close(),'text-button'),btn('Rimuovi delegato',()=>{
      if(change(()=>updateDelegate(text,group.name,null)))confirmDialog.close();
      else problem.textContent=$('status').textContent;
    },'primary'));
    const problem=el('p',null,'hint');problem.setAttribute('role','status');confirmForm.append(problem);
    confirmDialog.showModal();
  },'trash'));
  form.append(btn('Chiudi',()=>dialog.close(),'text-button'));dialog.showModal();
}
function delegateCount(group){
  return [group.actions?group.actions+(group.actions===1?' azione':' azioni'):'',group.projects?group.projects+(group.projects===1?' progetto':' progetti'):''].filter(Boolean).join(' e ');
}
function renderActions(q){
  const routineMode=gtdMode==='routines';
  $('singleAction').textContent=routineMode?'＋ Nuova routine':'＋ Nuova azione';
  $('singleAction').disabled=!canEdit()||routineMode&&!routineFeature.ready();
  $('actionSearch').placeholder=routineMode?'Cerca routine':'Cerca azioni';
  $('actionSearch').setAttribute('aria-label',routineMode?'Cerca una routine':'Cerca un’azione');
  const container=$('actionResults');container.replaceChildren();
  const query=$('actionSearch').value, projects=[...q.projects.filter(p=>!p.closed),...(q.solo?[q.solo]:[])];
  for(const button of $('gtdModes').querySelectorAll('[data-gtd-view]')){
    button.setAttribute('aria-pressed',String(button.dataset.gtdView===gtdMode));
  }
  const filters=$('gtdContexts');
  filters.disabled=gtdMode!=='context';filters.replaceChildren();
  $('gtdTop').hidden=gtdMode!=='context';
  if(routineMode){
    routineFeature.render(container,false,{embedded:true,filter:r=>matches(query,r.title,r.projectRef,...(r.steps||[]).map(s=>s.title))});
    return;
  }
  if(gtdMode==='projects'){
    for(const p of projects){
      if(!(p.actions||[]).some(a=>{const d=actionDetails(a);return matches(query,p.name,a.label,d.context,d.description,d.person);}))continue;
      const card=el('section',null,'action-project-group');card.append(p.name===SOLO?el('h3',p.name):btn((p.emblem?p.emblem+'  ':'')+p.name,()=>navigate('projects',p.name),'text-button action-project-heading'));
      renderActionRows(p,card,query,false);container.append(card);
    }
  }else if(gtdMode==='discuss'){
    renderDiscussion(q,container,query);
  }else{
    if(gtdMode==='waiting'){
      const people=delegateGroups(q).filter(group=>matches(query,group.name));
      if(people.length&&canEdit()){
        const manage=el('section',null,'action-cluster delegate-management');
        manage.append(el('h2','Gestisci delegati'));
        for(const group of people)manage.append(visualRow(group.name,()=>manageDelegate(group),'edit',delegateCount(group)));
        container.append(manage);
      }
      const delegated=projects.filter(p=>p.delegation&&matches(query,p.name,p.delegation.name));
      if(delegated.length){
        const section=el('section',null,'action-cluster delegated-projects');
        section.append(el('h2','Progetti delegati ('+delegated.length+')'));
        for(const p of delegated)section.append(visualRow(p.name,()=>openHomeProject(p.name),'delegate','Delegato a '+p.delegation.name));
        container.append(section);
      }
    }
    const rows=gtdList(projects,gtdMode);
    if(gtdMode==='context'){
      const selections=[[null,'Tutti i contesti'],['','Senza contesto'],...gtdContexts(q).map(n=>[n,'@'+n])];
      for(const [key,label] of selections){
        const option=el('option',label);option.value=key===null?'all':'context:'+key;filters.append(option);
      }
      filters.value=gtdContextFilter===null?'all':'context:'+gtdContextFilter;
      filters.onchange=()=>{gtdContextFilter=filters.value==='all'?null:filters.value.slice(8);renderActions(parse(text));};
    }else filters.append(el('option','Tutti i contesti'));
    const selected=rows.filter(row=>(gtdMode!=='context'||gtdContextFilter===null||gtdKey(row.context)===gtdKey(gtdContextFilter))
      &&matches(query,row.project.name,row.action.label,row.context,row.description,row.person,gtdMode==='waiting'?actionDelegateName(row.action):''));
    const groups=new Map();
    for(const row of selected){
      const key=gtdMode==='context'?(row.context?'@'+row.context:'Senza contesto'):'';
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(row);
    }
    for(const [label,items] of groups){
      const card=el('section',null,'action-cluster');if(label)card.append(el('h2',label+' ('+items.length+')'));
      for(const row of items){const p=row.project;renderActionRows({...p,actions:[row.action],actionOwner:p},card,'',false,true);}
      container.append(card);
    }
  }
  if(!container.firstChild)container.append(el('p',query?'Nessun risultato.':gtdMode==='context'?'Nessuna azione in questo contesto.':gtdMode==='waiting'?'Non ci sono deleghe.':gtdMode==='discuss'?'Nessuna voce da trattare. Assegna una persona dalla voce che vuoi discutere.':'Non ci sono ancora azioni.','hint'));
}
function renderDetail(q,p,detail=$('detail')){
  detail.replaceChildren();
  if(detail.id==='detail'){
    const back=btn(null,backToProjectList,'text-button detail-back');
    back.append(graphic('back'),el('span',view==='closed'?'Progetti conclusi':'Lista progetti'));
    detail.append(back);
  }
  if(!p){detail.append(el('p','Progetto non disponibile in questa vista.','hint'));return;}
  if(!p.closed&&p.name===q.projects.find(x=>!x.closed&&!x.delegation)?.name)detail.append(el('span','Primo progetto','detail-priority'));
  const heading=el('div',null,'field-row project-heading');
  const identity=el('div',null,'project-title-identity');
  const projectTitle=el('h2',p.name);projectTitle.tabIndex=-1;
  identity.append(projectEmblem(p.emblem),projectTitle);
  heading.append(identity,projectHeaderTools(p));
  if(p.closed)detail.append(el('span','Concluso','pill'));
  detail.append(heading);
  if(!p.closed){const plan=projectSchedule(p);if(canEdit())detail.append(visualRow(plan?'Pianificazione progetto':'Programma progetto',()=>projectScheduleDialog(p),'calendar',plan?scheduleLabel(plan):'Data, ora e ripetizione'));}
  if(p.discussion)detail.append(el('p',discussionLabel(p.discussion.name),'hint'));
  if(p.delegation&&!p.closed){
    const line=el('div',null,'project-delegation-status');
    line.append(graphic('delegate'),el('span','Delegato a '+p.delegation.name));
    if(canEdit())line.append(btn('Riprendi progetto',()=>change(()=>setProjectDelegation(text,p.name,null)),'text-button'));
    detail.append(line);
  }
  if(canEdit()&&(p.closed||p.end&&!(p.actions||[]).some(a=>!a.done)))detail.append(btn(p.closed?'Riapri progetto':'Concludi progetto',()=>{
    if(p.closed&&!p.actions.some(a=>!a.done&&!a.waiting)){
      formDialog('Riapri progetto',[['Nuova azione Next','text','']],([next])=>{
        if(!change(()=>closeProject(appendAction(text,p.name,next),p.name)))return false;
        navigate('projects',p.name);return true;
      });return;
    }
    if(!p.closed&&!confirm('Concludere «'+p.name+'»?'))return;
    if(change(()=>closeProject(text,p.name)))navigate(p.closed?'projects':'closed',p.name);
  },'text-button'));
  const detailAreas=el('div',null,'project-detail-areas');detailAreas.append(el('strong','Area'));detail.append(detailAreas);
  const outcome=el('section',null,'project-outcome');
  outcome.append(el('h3','Esito desiderato'));
  const e=btn(p.end||'Da definire',()=>editInline(e,p.end,v=>setEnd(text,p.name,v),'Modifica End',true),p.end?'end-value':'end-value missing');
  e.disabled=!canEdit();e.title='Modifica l’esito desiderato';outcome.append(e);detail.append(outcome);
  const actionSection=el('section',null,'project-actions');
  const aHead=el('div',null,'field-row');aHead.append(el('h3','Prossime azioni'));
  const copy=btn('⧉',()=>copyText((p.actions||[]).filter(a=>!a.done).map(a=>'- '+a.label).join('\n'),'Azioni non completate copiate.'),'icon-button');
  copy.setAttribute('aria-label','Copia le azioni non completate');
  if((p.actions||[]).some(a=>!a.done))aHead.append(copy);
  actionSection.append(aHead);
  if(p.actions?.length)renderActionRows(p,actionSection);
  else actionSection.append(el('p','Nessuna azione.','hint'));
  if(!p.closed&&canEdit()){
    const controls=el('div',null,'project-add-links');
    addActionLink(controls,p);
    const routine=btn('＋ Aggiungi routine',()=>{if(!routineFeature.ready()){status('Routine non disponibili. Apri Routine e riprova.',true);return;}routineFeature.editRoutine(p.name);},'text-button routine-link');
    controls.append(routine);actionSection.append(controls);
  }
  detail.append(actionSection);
  projectMeta(q,p,detail);
}
function confirmReviewDelete(project){
  if(!canEdit())return;
  const [dialog,form]=modal('Elimina progetto?');
  dialog.classList.add('delete-review-dialog');
  form.append(el('p','«'+project.name+'» sarà rimosso insieme ad azioni, note e date. Gli allegati su Drive non verranno toccati.'));
  const cancel=btn('Annulla',()=>dialog.close(),'text-button');
  const apply=btn('Elimina progetto',()=>{
    const latest=parse(text).projects.find(p=>p.name===project.name&&!p.closed);
    if(!latest){dialog.close();render();return;}
    if(change(()=>removeProject(text,latest.name))){dialog.close();status('Progetto eliminato dalla revisione.');}
    else failure.textContent=$('status').textContent;
  },'delete-review-confirm');
  const failure=el('p',null,'hint');failure.setAttribute('role','status');
  const controls=el('div',null,'bar');controls.append(cancel,apply);
  form.append(failure,controls);dialog.showModal();cancel.focus();
}
function renderReviewQueue(map,current){
  const details=$('reviewQueueDetails'), list=$('reviewQueueList'), count=$('reviewQueueCount');
  if(!details||!list||!count)return; // older cached HTML
  const projects=reviewQueue.map(name=>map.get(name)).filter(Boolean);
  details.hidden=!projects.length;
  count.textContent='('+projects.length+')';
  list.replaceChildren(...projects.map(project=>{
    const row=el('li'),heading=el('div',null,'review-queue-name');
    if(project===current)row.setAttribute('aria-current','step');
    heading.append(projectEmblem(project.emblem),el('strong',project.name));
    if(needsReview(project))heading.append(el('small','Da rivedere','review-area-missing'));
    row.append(heading,projectAreaChips(project));return row;
  }));
}
function reviewTrash(label,action){
  const button=btn('',action,'review-trash');button.setAttribute('aria-label',label);button.title=label;
  const icon=graphic('trash');button.append(icon);return button;
}
function reviewHeader(title,trash){
  const header=el('div',null,'review-heading');header.append(el('h2',title));if(trash)header.append(trash);return header;
}
function reviewPreview(card){
  card.classList.add('review-preview');card.inert=true;card.setAttribute('aria-hidden','true');return card;
}
function reviewHandle(){
  const grip=el('div',null,'review-gesture');grip.setAttribute('aria-hidden','true');grip.title='Scorri per avanzare';grip.append(el('span'));return grip;
}
function bindReviewSwipe(card,advance){
  const grip=card.querySelector('.review-gesture');let start=null,exiting=false;
  function reset(){start=null;card.classList.remove('review-dragging');card.style.transform='';}
  function release(direction){
    if(exiting)return;
    exiting=true;card.classList.remove('review-dragging');
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){advance();return;}
    card.inert=true;card.style.transform='translateX(calc('+direction+' * 110vw)) rotate('+direction*12+'deg)';
    setTimeout(()=>{if(card.isConnected){if(advance()===false){card.inert=false;exiting=false;reset();}}},180);
  }
  card.onpointerdown=e=>{
    if(exiting||e.button!==0||e.target.closest('input,textarea,button,label')||start)return;
    start={x:e.clientX,y:e.clientY,id:e.pointerId,vertical:grip.contains(e.target)};
    card.setPointerCapture(e.pointerId);
  };
  card.onpointermove=e=>{
    if(start?.id!==e.pointerId)return;
    const dx=e.clientX-start.x,dy=start.vertical?e.clientY-start.y:0;
    card.classList.add('review-dragging');
    card.style.transform='translate('+dx+'px,'+dy+'px) rotate('+Math.max(-10,Math.min(10,dx/26))+'deg)';
  };
  card.onpointercancel=e=>{if(start?.id===e.pointerId)reset();};
  card.onpointerup=e=>{
    if(start?.id!==e.pointerId)return;
    const dx=e.clientX-start.x,dy=start.vertical?e.clientY-start.y:0,lead=Math.abs(dx)>=Math.abs(dy)?dx:dy;
    if(Math.abs(lead)>=65){start=null;release(Math.sign(lead));}else reset();
  };
}
function renderReview(q){
  reviewDraftPending=false;
  const map=new Map(q.projects.filter(p=>!p.closed).map(p=>[p.name,p]));
  const passed=reviewQueue.slice(0,reviewPos).filter(name=>map.has(name)).length;
  reviewQueue=reviewQueue.filter(name=>map.has(name));reviewPos=Math.min(passed,reviewQueue.length);
  const current=map.get(reviewQueue[reviewPos]);
  $('reviewTitle').textContent=reviewMode==='check'?'Progetti da rivedere':'Revisione ordinaria';
  $('reviewProjectTitle').textContent=current?'Progetti':'Revisione completata';
  $('reviewProgress').max=Math.max(1,reviewQueue.length);$('reviewProgress').value=Math.min(reviewQueue.length,reviewPos+1);
  $('reviewComplete').hidden=!!current;
  $('reviewCounter').textContent=current?(reviewPos+1)+' di '+reviewQueue.length:reviewQueue.length+' di '+reviewQueue.length;
  renderReviewQueue(map,current);
  const deck=$('deck');deck.replaceChildren();
  if(!current){deck.append(el('div',reviewQueue.length?'Revisione completata.':'Non ci sono progetti da rivedere in questa vista.','card'));return;}
  const next=map.get(reviewQueue[reviewPos+1]);
  if(next)deck.append(buildProjectReviewCard(next,true));
  deck.append(buildProjectReviewCard(current));
}
function buildProjectReviewCard(current,preview=false){
  const card=el('article',null,'card reviewCard');
  card.append(reviewHandle(),reviewHeader(current.name,canEdit()?reviewTrash('Elimina progetto',()=>confirmReviewDelete(current)):null));
  const areas=el('section',null,'review-areas');areas.setAttribute('aria-label','Aree di progetto');
  const areaList=el('div',null,'bar');
  for(const a of current.areas||[]){
    const badge=el('span',a.name,'tag'),dot=el('i');dot.style.background=a.color;badge.prepend(dot);areaList.append(badge);
  }
  if(!current.areas?.length)areaList.append(el('span','Senza area · Da rivedere','review-area-missing'));
  if(canEdit())areaList.append(btn('＋ Aggiungi area',()=>{
    if(!commit())return;
    const latest=parse(text), project=latest.projects.find(p=>p.name===current.name);
    if(project){render();areaEditor(latest,project);}
  }));
  areas.append(el('h3','Riepilogo controlli'),el('p',reviewLabel(current),'hint'),areaList);
  for(const [label,ok] of [['Esito desiderato',!!current.end],['Area assegnata',!!current.areas?.length],['Prossima azione',!!current.next]]){const row=el('div',null,'review-state');row.append(el('span',ok?'☑':'□'),el('span',label),el('small',ok?'Completato':'Da rivedere'));areas.append(row);}
  const f=el('form'), endLabel=el('label','End · Condizione di chiusura'), end=el('input');end.value=current.end;end.readOnly=!canEdit();endLabel.append(end);
  const label=el('label',current.next?'Next · Prossima azione':'Next · Aggiungi la prossima azione'), input=el('textarea');input.rows=2;input.value=current.next?.label||'';input.readOnly=!canEdit();label.append(input);
  const save=el('button','Applica alla scheda');save.disabled=!canEdit();
  f.append(endLabel,label,save);card.append(f,areas);
  if(!preview){dateMention(end);dateMention(input);}
  const tools=btn('Opzioni della scheda',()=>{
    const [dialog,menu]=modal('Opzioni della scheda');
    menu.append(visualRow('Dettaglio progetto',()=>{if(commit()){dialog.close();navigate('projects',current.name,true);}},'projects'));
    if(canEdit()&&current.next)menu.append(visualRow('Elimina prossima azione',()=>{
      if(!confirm('Eliminare la Next «'+current.next.label+'»? La bozza di Next sarà scartata.'))return;
      if(change(()=>{
        const draft=end.value.trim()!==current.end?setEnd(text,current.name,end.value):text;
        const next=parse(draft).projects.find(p=>p.name===current.name)?.next;
        if(next?.label!==current.next.label)throw Error('La Next è cambiata. Riapri la scheda.');
        return modifyAction(draft,current.name,next.i,'remove');
      }))dialog.close();
    },'closed'));
    menu.append(btn('Chiudi',()=>dialog.close(),'sheet-close'));dialog.showModal();
  },'text-button review-options');
  card.append(tools);
  end.oninput=input.oninput=()=>{reviewDraftPending=end.value.trim()!==current.end||input.value.trim()!==(current.next?.label||'');};
  function commit(){
    if(!canEdit())return true;
    const endValue=end.value.trim(), nextValue=input.value.trim();
    if(endValue===current.end&&nextValue===(current.next?.label||''))return true;
    return change(()=>{
      let draft=endValue!==current.end?setEnd(text,current.name,endValue):text;
      const p=parse(draft).projects.find(x=>x.name===current.name);
      if(nextValue&&nextValue!==p.next?.label)draft=p.next?modifyAction(draft,p.name,p.next.i,'label',nextValue):appendAction(draft,p.name,nextValue);
      if(!nextValue&&p.next&&current.next)throw Error('Per eliminare la Next usa le opzioni del progetto.');
      return draft;
    },{refresh:false});
  }
  f.onsubmit=e=>{e.preventDefault();if(commit())render();};
  function advance(delta){
    if(!commit())return false;
    reviewPos=Math.min(reviewQueue.length,Math.max(0,reviewPos+delta));render();return true;
  }
  const controls=el('div',null,'review-card-controls');
  const mark=btn('Segna come rivisto',()=>{if(!commit()||!markReviewed(current))return;reviewPos=Math.min(reviewQueue.length,reviewPos+1);render();},'primary');
  const next=btn('Avanti ›',()=>advance(1));
  const previous=btn('‹',()=>advance(-1));previous.disabled=(reviewPos+(preview?1:0))<=0;previous.setAttribute('aria-label','Precedente');
  if(!preview){mark.id='reviewSave';next.id='reviewNext';previous.id='reviewBack';}
  controls.append(mark,next,previous);card.append(controls);
  if(!preview)bindReviewSwipe(card,()=>advance(1));
  return preview?reviewPreview(card):card;
}
const itemsRead=key=>{try{const a=JSON.parse(get(key)||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[];}catch{return [];}};
const somedayKey='jos-someday-v1', retainedKey='jos-moved-v1', archivedKey='jos-references-v1';
let someday=[],references=[],retained=[];
let picking=false;
const captureSelected=new Set();
function updateList(){if(conversionPending){status('Attendi il salvataggio della voce.',true);return false;}if(!wb){status('Accedi prima a Firebase.',true);return false;}return true;}
function storeCapture(value){
  if(!updateList())return false;
  try{return applyInboxRaw(appendInboxCapture(inboxDraft(),value));}catch(e){status(e.message,true);return false;}
}
function capturePlan(ids){
 const rows=parseInbox(inboxDraft()).rows.inbox;
 const indexes=[...new Set(ids)].sort((a,b)=>a-b);
 if(!indexes.length||indexes.some(i=>!rows[i]||rows[i].text!==captures[i]))throw Error('La selezione è cambiata.');
 return {indexes,records:indexes.map(i=>rows[i]),expected:indexes.map(i=>rows[i].raw),uid:wsUser?.uid,epoch:wsEpoch};
}
function validatePlan(plan){
 if(wsUser?.uid!==plan.uid||wsEpoch!==plan.epoch)return false;
 const rows=parseInbox(inboxDraft()).rows.inbox;
 return plan.indexes.every((i,k)=>rows[i]?.raw===plan.expected[k]);
}
function removeCaptures(ids){
 try{
    const p=capturePlan(ids),order=inboxDisplayOrder(inboxDraft()),selected=new Set(p.indexes);
    const first=order.findIndex(i=>selected.has(i));
    const previous=order.slice(0,first).reverse().find(i=>!selected.has(i));
    const next=order.slice(first+1).find(i=>!selected.has(i));
    const target=previous??next, scroll=window.scrollY;
    if(!applyInboxRaw(moveInboxRows(inboxDraft(),'inbox',p.indexes,p.expected)))return false;
    const index=target===undefined?null:target-p.indexes.filter(i=>i<target).length;
    requestAnimationFrame(()=>{
      if(view!=='inbox')return;
      window.scrollTo({top:scroll,behavior:'instant'});
      const row=index===null?$('quickCaptureText'):$('captures').querySelector('[data-raw-index="'+index+'"]');
      const focus=row?.querySelector?.('.clarify-icon')||row;
      focus?.focus({preventScroll:true});
      if(focus&&index!==null){const box=focus.getBoundingClientRect();if(box.top<0||box.bottom>innerHeight)focus.scrollIntoView({block:'nearest'});}
    });
    return true;
   }
 catch(e){status(e.message,true);return false;}
}
async function commitInboxPlan(plan,projectBuilder,target='',inboxBuilder=null){
 if(conversionPending||!wb||!wsUser||rawDirty||wsConflict||navigator.onLine===false)throw Error('Sincronizza Firebase e riprova. La voce resta in Inbox.');
 if(!validatePlan(plan))throw Error('L’Inbox è cambiata. Riapri la voce aggiornata.');
 if(wsSaveJob)await wsSaveJob;
 if(dirty()&&!wsConflict)await sendFirebaseDraft();
 if(!wb||dirty()||wsConflict||wsPending||!validatePlan(plan))throw Error('Sincronizza le modifiche in sospeso. La voce resta in Inbox.');
 const uid=wsUser.uid,epoch=wsEpoch,previous=wb,p=projectBuilder(text),i=inboxBuilder?inboxBuilder(inboxDraft()):moveInboxRows(inboxDraft(),'inbox',plan.indexes,plan.expected,target);
 parse(p);parseInbox(i);
 conversionPending=true;wsPending=true;wsOffline=false;wsState='Salvataggio della voce in corso…';$('raw').disabled=true;renderSync();
 try{
  let saved;
  try{saved=await workspace.saveWorkspace(uid,previous,p,i);}
  catch(e){
   // A network failure may have happened after the transaction committed. Confirm
   // exact content before declaring success; otherwise keep the original capture.
   try{
    const fresh=await workspace.fetchWorkspace(uid);
    if(fresh?.migrationId===previous.migrationId&&fresh.projectsMarkdown===p&&fresh.inboxMarkdown===i)saved=fresh;
    else if(!inboxBuilder&&e?.code==='workspace-conflict'&&fresh&&epoch===wsEpoch){
      const merged=mergeWorkspace(previous,{projectsMarkdown:p,inboxMarkdown:i},fresh);
      if(merged)saved=await workspace.saveWorkspace(uid,fresh,merged.projectsMarkdown,merged.inboxMarkdown);
    }
   }catch{}
   if(!saved)throw e;
  }
  if(epoch!==wsEpoch||wsUser?.uid!==uid)return false;
  wb=saved;text=saved.projectsMarkdown;inboxRawBase=saved.inboxMarkdown;listsFrom(inboxRawBase);
  wsConflict=false;wsMergeRetried=false;wsOffline=false;wsState='Voce salvata e rimossa dall’Inbox.';render();return true;
 }catch(e){if(epoch===wsEpoch){wsState=readable(e)+' La voce resta in Inbox.';status(wsState,true);}throw Error('Salvataggio non confermato. La voce resta in Inbox; sincronizza e riprova.');}
 finally{if(epoch===wsEpoch){conversionPending=false;wsPending=false;$('raw').disabled=false;renderSync();}}
}
async function routeCaptures(ids,target,plan=capturePlan(ids)){
 if(target==='someday'||target==='reference')return commitInboxPlan(plan,x=>x,target==='reference'?'references':target);
 return commitInboxPlan(plan,draft=>plan.records.reduce((t,r)=>convertInboxRecord(t,r,target,'action'),draft));
}
function clarifyProjectField(parent,value,projects){
 const group=el('div',null,'clarify-field clarify-project-field'),label=el('b','Progetto');
 const select=el('select');select.hidden=true;select.setAttribute('aria-hidden','true');
 for(const [name,title] of [['','Scegli un progetto'],...projects.map(p=>[p.name,p.name])]){const opt=el('option',title);opt.value=name;select.append(opt);}
 select.value=value;
 const chosen=el('span',null,'picker-selected-title'),trigger=btn(null,()=>{if(!parent.dataset.saving)chooseClarificationProject(projects,select.value,name=>{select.value=name;select.dispatchEvent(new Event('change',{bubbles:true}));trigger.focus();});},'visual-row clarify-picker-trigger');
 trigger.setAttribute('aria-label','Scegli un progetto');trigger.setAttribute('aria-haspopup','dialog');
 const icon=graphic('projects');trigger.append(icon,chosen,graphic('chevron'));
 const update=()=>{const p=projects.find(x=>x.name===select.value);chosen.replaceChildren(el('strong',p?.name||'Scegli un progetto'));if(p?.areas?.length)chosen.append(el('small',p.areas.map(a=>a.name).join(' · ')));};
 select.addEventListener('change',update);update();group.append(label,trigger,select);return [group,select];
}
function chooseClarificationProject(projects,current,pick){
 const [dialog,form]=modal('Scegli un progetto');dialog.classList.add('sheet','clarification-form','clarify-project-picker');dialog.setAttribute('aria-label','Scegli un progetto');
 form.prepend(el('div',null,'sheet-handle'));
 const searchbar=el('div',null,'project-picker-search'),search=el('input');search.type='search';search.placeholder='Cerca un progetto o un’area';search.setAttribute('aria-label','Cerca un progetto');search.autocomplete='off';
 const clear=btn('×',()=>{search.value='';draw();search.focus();},'icon-button');clear.setAttribute('aria-label','Cancella ricerca');clear.title='Cancella ricerca';
 searchbar.append(search,clear);
 const info=el('p',null,'hint picker-count');info.setAttribute('aria-live','polite');
 const items=el('div',null,'project-picker-list');items.setAttribute('role','group');items.setAttribute('aria-label','Progetti disponibili');
 function draw(){
  const found=projects.filter(p=>matches(search.value,p.name,...(p.areas||[]).map(a=>a.name)));
  clear.disabled=!search.value;info.textContent=found.length+' progetti';
  items.replaceChildren(...found.map(p=>{
   const row=btn(null,()=>{dialog.close();pick(p.name);},'visual-row project-picker-option');
   row.setAttribute('aria-pressed',String(p.name===current));const title=el('span',null,'visual-title');title.append(el('strong',p.name));
   if(p.areas?.length){const areas=el('small');for(const a of p.areas){const item=el('span',null,'picker-area');const dot=el('i',null,'picker-area-dot');dot.style.backgroundColor=a.color;item.append(dot,el('span',a.name));areas.append(item);}title.append(areas);}
   row.append(projectEmblem(p.emblem),title,graphic(p.name===current?'selectAll':'chevron'));return row;
  }));
  if(!found.length)items.append(el('p','Nessun progetto trovato.','hint'));
 }
 search.addEventListener('input',draw);
 form.onsubmit=e=>{e.preventDefault();};
 form.append(searchbar,info,items,btn('Annulla',()=>dialog.close(),'sheet-close'));draw();dialog.showModal();
}
function clarifyKindField(parent,value,choices){
 const group=el('div',null,'clarify-field clarify-kind-field'),select=el('select');select.hidden=true;select.setAttribute('aria-hidden','true');
 const names={action:'check',note:'note',date:'calendar'},options=el('div',null,'clarify-kind-options');options.setAttribute('role','group');options.setAttribute('aria-label','Tipo di voce');
 for(const [key,title] of choices){
  const opt=el('option',title);opt.value=key;select.append(opt);
  const row=visualRow(title,()=>{if(parent.dataset.saving)return;select.value=key;select.dispatchEvent(new Event('change',{bubbles:true}));},names[key]||'chevron');
  row.dataset.kind=key;options.append(row);
 }
 const update=()=>{for(const r of options.children)r.setAttribute('aria-pressed',String(r.dataset.kind===select.value));};
 select.value=value;select.addEventListener('change',update);update();
 group.append(el('b','Tipo di voce'),options,select);return [group,select];
}
function openCaptureConversion(plan,mode){
 const r=plan.records[0],source=stripDiscussion(r.text),projects=parse(text).projects.filter(p=>!p.closed),multi=plan.records.length>1;
 const fields=[];
 if(mode==='project'){
  fields.push(['Progetto','clarify-project','',projects,'target-project']);
  fields.push(['Tipo di voce','clarify-kind','action',[['action','Azione di progetto'],['note','Nota'],['date','Evento / data di progetto']],'target-kind']);
 }
 if(!multi){fields.push(['Titolo','text',oneLine(source),'','target-title']);
 fields.push(['Testo / dettagli','textarea',source,null,'target-body']);}
 if(mode!=='date')fields.push(['Contesto (facoltativo)','gtd-context','',null,'target-context']);
 if(mode!=='action')fields.push(['Data dell’evento','date',localDate(),null,'target-date'],['Orario (facoltativo)','time','',null,'target-time']);
 const dialog=formDialog(mode==='project'?'Aggiungi a un progetto':mode==='date'?'Data':'Nuova azione',fields,async values=>{
  if(!validatePlan(plan))throw Error('La voce è cambiata. Riaprila.');
  let name=SOLO,kind=mode;
  if(mode==='project'){name=values.shift();kind=values.shift();if(!parse(text).projects.some(p=>p.name===name&&!p.closed))throw Error('Scegli un progetto ancora attivo.');}
  const title=multi?undefined:values.shift(),body=multi?undefined:values.shift(),context=mode!=='date'?values.shift():'',date=mode!=='action'?values.shift():'',time=mode!=='action'?values.shift():'';
  return commitInboxPlan(plan,t=>plan.records.reduce((draft,record)=>convertInboxRecord(draft,record,name,kind,{title,body,context,date,time,zone:localZone()}),t));
 },{clarification:true});
 if(multi)dialog.querySelector('h2').after(el('p',plan.records.length+' idee selezionate. Ogni idea diventa una voce distinta, mantenendo testo e metadati.','hint'));
 if(mode==='project'){
  const selection=dialog.querySelector('[data-form-field="target-kind"] select');
  const update=()=>{for(const [field,visible] of [['target-context',selection.value==='action'],['target-date',selection.value==='date'],['target-time',selection.value==='date']]){
    const node=dialog.querySelector('[data-form-field="'+field+'"]');node.hidden=!visible;node.querySelector('input').disabled=!visible;
  }};
  selection.addEventListener('change',update);update();
 }
}
function chooseNoteDestination(plan){
 const [dialog,form]=modal('Note');dialog.classList.add('sheet','clarification-form');
 const notice=el('p',null,'hint');notice.setAttribute('role','status');
 const search=el('input');search.type='search';search.placeholder='Cerca una nota…';search.setAttribute('aria-label','Cerca una nota esistente');
 const list=el('div',null,'clarify-note-results');
 let busy=false;
 const run=async fn=>{
   if(busy)return;
   if(!validatePlan(plan)){notice.textContent='L’Inbox è cambiata. Riapri la voce aggiornata.';return;}
   busy=true;dialog.dataset.saving='1';for(const b of form.querySelectorAll('button,input'))b.disabled=true;
   try{if(await fn()!==false)dialog.close();}catch(e){notice.textContent=e.message;}finally{busy=false;delete dialog.dataset.saving;for(const b of form.querySelectorAll('button,input'))b.disabled=false;}
 };
 dialog.oncancel=e=>{if(busy)e.preventDefault();};
 const create=visualRow('Nuova nota',()=>run(()=>routeCaptures(plan.indexes,'reference',plan)),'note','Crea una nota generica per ogni idea.');
 form.append(create,el('h3','Aggiungi a una nota esistente'),search,list,notice,btn('Annulla',()=>{if(!busy)dialog.close();},'sheet-close'));
 const choices=[];
 const records=parseInbox(inboxDraft()).rows.references;
 records.forEach((r,index)=>choices.push({title:stripDiscussion(r.text).split('\n')[0],body:stripDiscussion(r.text),location:'Nota generica',save:()=>commitInboxPlan(plan,t=>t,'',raw=>appendInboxToReference(raw,index,r.raw,plan.indexes,plan.expected))}));
 const q=parse(text);
 for(const p of [...q.projects,...(q.solo?[q.solo]:[])]){
    if(p.closed)continue;
    for(const n of noteEntries(q,p))choices.push({title:n.title,body:n.body,location:p.name,save:()=>commitInboxPlan(plan,t=>appendCaptureToProjectNote(t,p.name,n,plan.records),'',raw=>moveInboxRows(raw,'inbox',plan.indexes,plan.expected))});
 }
 const repaint=()=>{
   list.replaceChildren();
   for(const c of choices.filter(c=>matches(search.value.trim(),c.title,c.body,c.location))){
     const entry=visualRow(c.title,()=>{if(confirm('Aggiungere il testo a questa nota?'))run(c.save);},'note',c.location);
     list.append(entry);
   }
   if(!list.children.length)list.append(el('p','Nessuna nota trovata.','hint'));
 };
 search.oninput=repaint;repaint();dialog.showModal();
}
function clarifyCapture(ids,{guard=null,stayInReview=false}={}){
 if(!ids.length)return;
 let plan;try{plan=capturePlan(ids);}catch(e){status(e.message,true);return;}
 const [d,f]=modal(ids.length===1?'Chiarisci idea':'Chiarisci');d.classList.add('sheet','clarify-sheet');
 f.prepend(el('div',null,'sheet-handle'));
 const r=plan.records[0],value=r.text;
 if(ids.length===1)f.append(el('div',stripDiscussion(value),'idea-preview'));
 else f.append(el('p',plan.records.length+' idee selezionate','hint'));
 const choices=el('div',null,'clarify-choices');let selected=null,opensForm=false;
 const msg=el('p',null,'hint');msg.setAttribute('role','status');
 const cancel=btn('Annulla',()=>d.close(),'sheet-close');
 const save=btn('Salva',async()=>{
  if(!selected||d.dataset.saving)return;
  if(guard&&!guard()||!validatePlan(plan)){d.close();render();status('L’Inbox è cambiata. Riapri la voce aggiornata.',true);return;}
  if(opensForm){d.close();selected();return;}
  d.dataset.saving='1';save.disabled=cancel.disabled=true;
  try{if(await selected()!==false)d.close();}catch(e){msg.textContent=e.message;}finally{delete d.dataset.saving;save.disabled=cancel.disabled=false;}
 },'primary full');save.disabled=true;
 d.oncancel=e=>{if(d.dataset.saving)e.preventDefault();};
 const add=(name,icon,action,description='',form=false,style='')=>{
  const b=visualRow(name,()=>{if(d.dataset.saving)return;selected=action;opensForm=form;save.disabled=false;msg.textContent='';for(const row of choices.children)row.setAttribute('aria-pressed',String(row===b));},icon,description);
  if(style)b.classList.add(style);b.setAttribute('aria-pressed','false');choices.append(b);
 };
 if(canEdit()){
  if(ids.length===1){
   add('Nuovo progetto','projects',()=>projectDialog(value,ids[0],{guard,stayInReview}),'',true);
   add('Data di cattura','clock',()=>formDialog('Data di cattura',[['Data di cattura (facoltativa)','date',validDay(r.date||'')?r.date:'']],([date])=>{
    if(!validatePlan(plan))throw Error('La voce è cambiata. Riaprila.');
    return applyInboxRaw(editInboxRow(inboxDraft(),'inbox',ids[0],r.raw,{date}));
   },{clarification:true}),validDay(r.date||'')?r.date:'Non registrata',true);
   add('Da trattare con','delegate',()=>editListPerson('inbox',ids[0],value,true),discussPerson(value)||'Non assegnato',true);
  }
  add('Azione','check',()=>openCaptureConversion(plan,'action'),'',true);
  if(parse(text).projects.some(p=>!p.closed))add('Aggiungi a un progetto','projects',()=>openCaptureConversion(plan,'project'),'',true);
  add('Data','calendar',()=>openCaptureConversion(plan,'date'),'Evento del calendario interno',true);
  add('Prima o poi, forse','clock',()=>routeCaptures(ids,'someday',plan));
  add('Note','note',()=>chooseNoteDestination(plan),'Nuova nota o aggiungi a una esistente',true);
 }
 if(ids.length===1){
  add('Copia per Google Tasks','tasks',()=>copyText(stripDiscussion(value),'Titolo copiato per Google Tasks.'));
  add('Apri in Google Calendar','calendarExternal',()=>{const u=new URL('https://calendar.google.com/calendar/u/0/r/eventedit');u.searchParams.set('text',oneLine(stripDiscussion(value)));window.open(u.href,'_blank','noopener,noreferrer');});
 }
 add('Elimina','trash',()=>confirm(ids.length===1?'Eliminare questa voce dall’Inbox?':'Eliminare le voci selezionate?')?removeCaptures(ids):false,'',false,'clarify-delete');
 f.append(choices,msg,save,cancel);d.showModal();
}
let copyFeedbackTimer=0;
async function copyInboxText(value,button){
 const body=stripDiscussion(value);
 if(!body)return;
 try{
  await navigator.clipboard.writeText(body);
  const toast=$('copyFeedback');toast.textContent='Copiato';toast.hidden=false;
  clearTimeout(copyFeedbackTimer);copyFeedbackTimer=setTimeout(()=>{toast.hidden=true;toast.textContent='';},1600);
  button.title='Copiato';
  setTimeout(()=>{if(button.isConnected)button.title='Copia';},1600);
 }catch{
  const [d,f]=modal('Copia il testo');d.classList.add('sheet','clarification-form');
  const a=el('textarea');a.value=body;a.readOnly=true;a.setAttribute('aria-label','Testo da copiare');
  f.append(el('p','Appunti non disponibili. Seleziona e copia il testo.','hint'),a,btn('Chiudi',()=>d.close(),'sheet-close'));d.showModal();a.select();
 }
}
function refreshCaptureSelection(q=parse(text)){
 const active=view==='inbox'&&picking;
 document.body.classList.toggle('inbox-picking',active);
 $('inboxSelectionHeader').hidden=!active;$('quickCaptureForm').hidden=active;$('multiCapture').hidden=active;
 const bulk=$('captureBulk');bulk.hidden=!active;bulk.replaceChildren();
 const count=captureSelected.size;
 $('captureSelectionCount').textContent=count===1?'1 selezionata':count+' selezionate';
 const all=count===captures.length&&captures.length>0;
 $('selectAllCaptures').setAttribute('aria-label',all?'Deseleziona tutto':'Seleziona tutto');$('selectAllCaptures').title=all?'Deseleziona tutto':'Seleziona tutto';$('selectAllCaptures').setAttribute('aria-pressed',String(all));$('selectAllCaptures').disabled=!captures.length;
 if(active){
  const clarify=btn(null,()=>clarifyCapture([...captureSelected]),'primary inbox-bulk-clarify');
  clarify.disabled=!count;clarify.setAttribute('aria-label','Chiarisci · '+count);clarify.append(graphic('check'),el('span','Chiarisci · '+count));bulk.append(clarify);
 }
}
function exitCaptureSelection(){picking=false;captureSelected.clear();renderInbox(parse(text));$('multiCapture').focus();}
function toggleAllCaptures(){
 if(captureSelected.size===captures.length)captureSelected.clear();else captures.forEach((_,i)=>captureSelected.add(i));
 for(const row of $('captures').querySelectorAll('[data-raw-index]')){const box=row.querySelector('input[type=checkbox]');if(box)box.checked=captureSelected.has(Number(row.dataset.rawIndex));}
 refreshCaptureSelection();
}
function captureMore(){
 const [d,f]=modal('Azioni selezionate');d.classList.add('sheet','clarification-form');f.prepend(el('div',null,'sheet-handle'));
 const deletion=visualRow('Elimina',()=>{if(captureSelected.size&&confirm('Eliminare le voci selezionate?')){d.close();removeCaptures([...captureSelected]);}},'trash',captureSelected.size+' idee selezionate');deletion.disabled=!captureSelected.size;
 f.append(deletion,btn('Chiudi',()=>d.close(),'sheet-close'));d.showModal();
}
function renderInbox(q){
  const select=$('captureProject'),old=select.value;
  select.replaceChildren(el('option','Inbox'));select.firstChild.value='';
  if(canEdit())for(const p of q.projects.filter(p=>!p.closed)){const option=el('option',p.name);option.value=p.name;select.append(option);}
  if([...select.options].some(o=>o.value===old))select.value=old;
  refreshCaptureSelection(q);
  $('inboxListTitle').textContent='Inbox · '+captures.length;
  const rows=inboxDisplayOrder(inboxDraft()).map(i=>{const s=captures[i];
    const row=el('div',null,'captureRow');row.dataset.rawIndex=String(i);row.tabIndex=-1;
    const bar=el('div',null,'bar');
    if(picking){
      const label=el('label',null,'capture-select-row'),c=el('input');c.type='checkbox';c.checked=captureSelected.has(i);c.setAttribute('aria-label','Seleziona '+oneLine(stripDiscussion(s)));
      const indicator=el('span',null,'capture-select-indicator');indicator.setAttribute('aria-hidden','true');
      c.onchange=()=>{if(c.checked)captureSelected.add(i);else captureSelected.delete(i);refreshCaptureSelection(q);};
      label.append(c,indicator,el('span',stripDiscussion(s),'capture-select-copy'));row.append(label);
    }else{
      const full=stripDiscussion(s),[title,...description]=full.split('\n');const copyText=el('div',null,'capture-copy-text');copyText.append(el('p',title,'capture-title'));if(description.length)copyText.append(el('p',description.join('\n'),'capture-description'));row.append(copyText);
      const menu=btn('⋯',()=>formCaptureOptions(),'icon-button');menu.setAttribute('aria-label','Opzioni voce');
      const clarify=btn(null,()=>clarifyCapture([i]),'icon-button clarify-icon');clarify.setAttribute('aria-label','Chiarisci');clarify.title='Chiarisci';clarify.append(graphic('check'));
      function formCaptureOptions(){
        const snap=exactListRecord('inbox',i,s);
        const [d,f]=modal('Opzioni della voce');
        f.append(visualRow('Modifica',()=>{d.close();editListNote('inbox',i,snap);},'edit'),
          visualRow('Elimina',()=>{if(confirm('Rimuovere questa voce dall’Inbox condivisa?')){d.close();removeCaptures([i]);}},'trash'),btn('Chiudi',()=>d.close()));
        d.showModal();
      }
      const copy=btn(null,()=>copyInboxText(s,copy),'icon-button copy-icon');copy.setAttribute('aria-label','Copia');copy.title='Copia';copy.append(graphic('copy'));
      bar.append(clarify,copy,menu);row.append(bar);
    }
    return row;
  });
  // Historical recovery copies remain accessible in Notes; Inbox is ideas only.
  $('captures').replaceChildren(...(rows.length?rows:[el('p','Nessuna idea da chiarire.','hint')]));
}
function renderNotes(q=parse(text)){
 const query=$('notesSearch').value.trim(),host=$('notesEntries'),generic=el('section',null,'visual-list notes-group'),project=el('section',null,'visual-list notes-group');
 generic.append(el('h2','Note generiche'));project.append(el('h2','Note dei progetti'));
 for(const [i,value] of references.entries()){
  if(!matches(query,stripDiscussion(value),discussPerson(value)))continue;
  const row=exactListRecord('reference',i,value);
  generic.append(visualRow(stripDiscussion(value),()=>{
   const [dlg,f]=modal('Nota');f.append(el('p',stripDiscussion(value),'note-preview'),visualRow('Modifica',()=>{dlg.close();editListNote('references',i,row);},'edit'),
    visualRow('Da trattare con',()=>{dlg.close();editListPerson('reference',i,value);},'delegate'),
    visualRow('Ripristina in Inbox',()=>{if(applyInboxRaw(moveInboxRows(inboxDraft(),'references',[i],[row.raw],'inbox')))dlg.close();},'inbox'),
    visualRow('Elimina',()=>{if(confirm('Eliminare questa nota?')&&applyInboxRaw(moveInboxRows(inboxDraft(),'references',[i],[row.raw])))dlg.close();},'trash'),btn('Chiudi',()=>dlg.close()));dlg.showModal();
  },'note',discussPerson(value)?discussionLabel(discussPerson(value)):''));
 }
 for(const n of q.solo?noteEntries(q,q.solo):[]){if(matches(query,n.title,n.body,n.person))generic.append(visualRow(n.title,()=>editNote(q,q.solo,n),'note','Nota autonoma'));}
 for(const p of q.projects)for(const n of noteEntries(q,p)){
  if(!matches(query,p.name,n.title,n.body,n.person))continue;
  const row=el('div',null,'notes-project-row');
  row.append(visualRow(n.title,()=>editNote(q,p,n),'note',p.name+(p.closed?' · Concluso':'')),btn('Apri progetto',()=>navigate(p.closed?'closed':'projects',p.name),'text-button notes-open-project'));project.append(row);
 }
 if(generic.childElementCount===1)generic.append(el('p','Nessuna nota generica.','hint'));
 if(project.childElementCount===1)project.append(el('p','Nessuna nota di progetto.','hint'));
 const sections=[generic,project];
 if(retained.length&&!query){const recovery=el('details',null,'today-details');recovery.append(el('summary','Copie di recupero · '+retained.length));for(const [i,value] of retained.entries())recovery.append(el('p',stripDiscussion(value)),btn('Ripristina in Inbox',()=>{if(storeCapture(value)){retained=retained.filter((_,k)=>k!==i);render();}},'text-button'));sections.push(recovery);}
 host.replaceChildren(...sections);
}
function renderSomeday(){
  const query=$('somedaySearch').value.trim();
  $('somedayEntries').replaceChildren(...someday.flatMap((item,i)=>{
    if(!matches(query,stripDiscussion(item),discussPerson(item)))return [];
    const snap=exactListRecord('someday',i,item);const save=(value,remove=false)=>applyInboxRaw(remove?moveInboxRows(inboxDraft(),'someday',[i],[snap.raw]):editInboxRow(inboxDraft(),'someday',i,snap.raw,{text:value}));
    return [visualRow(stripDiscussion(item),()=>{
      const [d,f]=modal('Prima o poi, forse');f.append(el('p',stripDiscussion(item)),visualRow('Modifica',()=>{d.close();formDialog('Modifica idea',[['Testo','textarea',stripDiscussion(item)]],([v])=>v.trim()&&save(withDiscussion(v.trim(),discussPerson(item))));},'edit'),
        visualRow('Da trattare con',()=>{d.close();editListPerson('someday',i,item);},'delegate'),
        visualRow('Sposta in Inbox',()=>{d.close();applyInboxRaw(moveInboxRows(inboxDraft(),'someday',[i],[snap.raw],'inbox'));},'inbox'),
        visualRow('Elimina',()=>{if(confirm('Eliminare questa idea?')){d.close();save('',true);}},'closed'),btn('Chiudi',()=>d.close()));d.showModal();
    },'chevron')];
  }));
  if(!$('somedayEntries').childElementCount)$('somedayEntries').append(el('p',query?'Nessuna corrispondenza.':'Nessuna idea in questa lista.','hint'));
  addViewFooter($('somedayView').querySelector('.view-footer'),parse(text));
}
function projectDialog(prefill='',captureIdx=null,{guard=null,stayInReview=false}={}){
  if(!canEdit())return;
  const known=projectAreaChoices(parse(text).projects);
  const choices=[['','Senza area'],...[...known].map(([key,area])=>[key,area.name]),['new','＋ Nuova area']];
  const sourcePlan=captureIdx!=null?capturePlan([captureIdx]):null;
  const dialog=formDialog('Nuovo progetto',[
    ['Nome del progetto','text',oneLine(stripDiscussion(prefill))],['End · Quando sarà concluso? (facoltativo)','text',''],['Next · Qual è la prima azione? (facoltativa)','text',''],['Area (facoltativa)','select','',choices,'project-area'],
    ['Nome nuova area','text','',null,'new-area-name'],['Colore nuova area','area-color','#4B86E8',null,'new-area-color'],['Icona (facoltativa)','select','',[['','Predefinita'],...['📁','🏠','💼','📚','🚗','✈️','🎯','💡'].map(icon=>[icon,icon])]],['Note progetto (facoltative)','textarea','']
  ],async ([name,end,next,selection,areaName,color,emblem,notes])=>{
    if(guard&&!guard())throw Error('L’Inbox è cambiata. Chiudi il modulo e riapri la voce aggiornata.');
    name=oneLine(name);
    const build=source=>{
      let draft=addProject(source,name,oneLine(end),oneLine(next));
      if(selection){
        const current=projectAreaChoices(parse(text).projects);
        const area=selection==='new'?current.get(areaKey(areaName))||{name:areaName,color}:current.get(selection);
        if(!area)throw Error('Quest’area non è più disponibile. Riapri il modulo e riprova.');
        draft=setArea(draft,name,null,area.name,area.color);
      }
      if(emblem)draft=setEmblem(draft,name,emblem,new Set(['📁','🏠','💼','📚','🚗','✈️','🎯','💡']));
      if(notes.trim())draft=saveNote(draft,name,null,'Nota progetto',notes.trim());
      if(captureIdx!=null){
        const body=stripDiscussion(prefill), person=discussPerson(prefill);
        if(sourcePlan)draft=convertInboxRecord(draft,sourcePlan.records[0],name,'note',{title:'Testo originale della cattura',body});
        if(person)draft=setProjectDiscussion(draft,name,person);
      }
      return draft;
    };
    if(sourcePlan){if(!await commitInboxPlan(sourcePlan,build))return false;}else if(!change(()=>build(text),{refresh:false}))return false;
    projectFilter='';projectAreas.clear();$('projectSearch').value='';$('filter').value='all';
    if(stayInReview&&view==='inbox-review'){render();status('Progetto creato. Continua con la prossima voce.');return true;}
    navigate('projects',name,true);return true;
  },{clarification:!!sourcePlan});
  const areaSelect=dialog.querySelector('[data-form-field="project-area"] select');
  const nameField=dialog.querySelector('[data-form-field="new-area-name"]');
  const colorField=dialog.querySelector('[data-form-field="new-area-color"]');
  const nameInput=nameField.querySelector('input');
  const updateArea=()=>{
    const create=areaSelect.value==='new';
    nameField.hidden=colorField.hidden=!create;
    nameInput.required=create;
    nameInput.disabled=colorField.disabled=!create;
  };
  areaSelect.addEventListener('change',updateArea);updateArea();
}
let calendarDateSelection=null;
let calendarFrame,calendarEpoch=0,calendarRequestId=0,pendingCalendarDay='',pendingTimelineView=false,calendarFrameReady=false;
const isRoutineView=()=>view==='home'||view==='routines'||view==='scheduled'||view==='calendar'||view==='actions';
function requireTimelineWorkspace(){
  if(!wb||!wsUser||wsPending||wsConflict||rawDirty||navigator.onLine===false)
    throw Error('Attendi la sincronizzazione e riprova.');
}
const routineFeature=createRoutineUi({
  transport:createRoutineTransport({getUser:()=>wsUser,shouldRefresh:isRoutineView}),
  el,btn,modal,guardModal,dismissEditor,renderScheduledProjects,
  createAction:async(title,projectRef,key)=>{
    requireTimelineWorkspace();
    const uid=wsUser.uid, epoch=wsEpoch, q=parse(text);
    const name=projectRef||SOLO;
    const project=name===SOLO?q.solo:q.projects.find(p=>p.name===name);
    if(name!==SOLO&&(!project||project.closed||project.delegation))throw Error('Scegli un progetto ancora attivo.');
    const existing=[...q.projects,...(q.solo?[q.solo]:[])].flatMap(p=>p.actions.map(action=>({p,action})))
      .find(({action})=>actionReminderKey(action)===key);
    if(existing&&(existing.p.name!==name||existing.action.label!==title||existing.action.done||existing.action.waiting))
      throw Error('L’azione è cambiata. Riaprila dalla lista Azioni per programmarla.');
    if(!existing&&!change(()=>{
      const draft=name===SOLO?appendSingle(text,title):appendAction(text,name,title);
      const next=parse(draft),target=name===SOLO?next.solo:next.projects.find(p=>p.name===name);
      return setActionReminderLink(draft,name,target.actions.at(-1).i,key);
    },{refresh:false}))throw Error($('status').textContent||'Azione non salvata.');
    if(dirty())await sendFirebaseDraft();
    if(epoch!==wsEpoch||wsUser?.uid!==uid||!wb)throw Error('La sessione è cambiata. Riprova.');
    const saved=parse(wb.projectsMarkdown), target=name===SOLO?saved.solo:saved.projects.find(p=>p.name===name);
    if(!target?.actions.some(a=>actionReminderKey(a)===key&&a.label===title&&!a.done))
      throw Error('Firebase non ha confermato il salvataggio dell’azione. Riprova prima di chiudere.');
    return key;
  },
  revealTimelineAction:()=>calendarFrame?.contentWindow?.postMessage({type:'jos-calendar-reveal-actions'},location.origin),
  changed:()=>{
    if(view==='routines'||view==='scheduled')routineFeature.render($(view==='routines'?'routinesView':'scheduledView'),view==='scheduled');
    if(view==='calendar')calendarFrame?.contentWindow?.postMessage({type:'jos-calendar-refresh'},location.origin);
    if(view==='actions')renderActions(parse(text));
    if(view==='home'){if(agendaCache)agendaCache.internal=null;renderTodayAgenda(parse(text));}
  },
  openProject:name=>{
    if(parse(text).projects.some(p=>p.name===name&&!p.closed))openHomeProject(name);
    else status('Questo progetto non è più attivo.',true);
  },
  openTimeline:when=>{
    const d=new Date(when);
    if(!Number.isFinite(d.getTime()))return;
    pendingCalendarDay=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    navigate('calendar');
    if(view!=='calendar')pendingCalendarDay='';
  },
  linkAction:async(action,proposed)=>{
    requireTimelineWorkspace();
    const uid=wsUser.uid, epoch=wsEpoch;
    const current=parse(text),project=action.name===SOLO?current.solo:current.projects.find(p=>p.name===action.name);
    const item=project?.actions.find(a=>a.i===action.index&&a.label===action.title&&!a.done&&(!action.fromSlot||!a.waiting));
    if(!item||project.closed||(action.fromSlot&&(project.delegation||routineFeature.hasScheduledAction(actionReminderKey(item)))))throw Error('L’azione è cambiata o è già programmata. Riaprila e riprova.');
    const key=actionReminderKey(item)||proposed;
    if(!actionReminderKey(item)&&!change(()=>setActionReminderLink(text,action.name,item.i,key),{refresh:false}))throw Error('Collegamento non salvato.');
    if(dirty())await sendFirebaseDraft();
    if(!wb||epoch!==wsEpoch||wsUser?.uid!==uid)throw Error('Accedi di nuovo e riprova.');
    const saved=parse(wb.projectsMarkdown),p=action.name===SOLO?saved.solo:saved.projects.find(p=>p.name===action.name);
    if(!p?.actions.some(a=>actionReminderKey(a)===key&&!a.done))throw Error('Firebase non ha confermato il collegamento. La programmazione non è stata creata.');
    return key;
  }
});
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==calendarFrame?.contentWindow||e.data?.type!=='jos-calendar-choose-slot'||view!=='calendar'||document.querySelector('dialog[open]'))return;
  const {day,time,newAction}=e.data;
  if(typeof day!=='string'||!validDay(day)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return;
  try{
    requireTimelineWorkspace();
    if(!routineFeature.ready())throw Error('Attendi il caricamento delle azioni programmate.');
    const q=parse(text),projects=q.projects.filter(p=>!p.closed&&!p.delegation);
    const candidates=[...(q.solo?[q.solo]:[]),...projects].flatMap(p=>p.actions
      .filter(a=>!a.done&&!a.waiting&&!routineFeature.hasScheduledAction(actionReminderKey(a)))
      .map(a=>({key:actionReminderKey(a),name:p.name,index:a.i,title:a.label,projectRef:p===q.solo?'':p.name,fromSlot:true})));
    routineFeature.editTimelineSlot({day,time,candidates,projects:projects.map(p=>p.name),newAction:newAction===true});
  }catch(error){
    const message=error.message||'La programmazione non è disponibile.';
    e.source.postMessage({type:'jos-calendar-action-error',message},location.origin);
    status(message,true);
  }
});
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==calendarFrame?.contentWindow||e.data?.type!=='jos-calendar-open-date'||view!=='calendar'||document.querySelector('dialog[open]'))return;
 const selection=calendarDateSelection,token=e.data.token;
 if(!selection||typeof token!=='string'||selection.requestId!==calendarRequestId||e.data.sequence!==selection.sequence||!selection.targets.has(token)||!dateSessionCurrent(selection.source)){e.source.postMessage({type:'jos-calendar-action-error',message:'Evento non più disponibile. Aggiorna il calendario.'},location.origin);return;}
 openCalendarDate(selection.targets.get(token),selection.source);
});
window.addEventListener('message',async e=>{
  if(e.origin!==location.origin||e.source!==calendarFrame?.contentWindow||e.data?.type!=='jos-calendar-request'||view!=='calendar'||!wb||!wsUser)return;
  const calendars=[],events=[],source=dateSession(),targets=new Map();
  const q=parse(text);
  for(const p of [...q.projects,...(q.solo?[q.solo]:[])]){
    if(!p.dates.length)continue;
    const id=p.name===SOLO?'jos:standalone-dates':'project:'+p.name,color=parseInt((p.areas[0]?.color||'#3048a5').slice(1),16);
    calendars.push({id,name:p.name===SOLO?'Date autonome':p.name,color});
    for(const row of p.dates){if(row.i===projectSchedule(p)?.i)continue;const e=dateEvent(row),target=dateTarget(source.doc,p.name,row,q),token=target?crypto.randomUUID():'';if(target)targets.set(token,target);events.push([row.title,e.begin,e.finish,e.all,id,color,'date',token]);}
  }
  const id=++calendarRequestId, uid=wsUser?.uid, workspaceEpoch=wsEpoch, googleEpoch=calendarEpoch;
  calendarDateSelection={requestId:id,sequence:e.data.sequence,source,targets};
  let internal={calendars:[],events:[]}, google={calendars:[],events:[]};
  const current=()=>id===calendarRequestId&&uid===wsUser?.uid&&workspaceEpoch===wsEpoch&&googleEpoch===calendarEpoch&&e.source===calendarFrame?.contentWindow;
  const send=()=>{
    if(!current())return;
    e.source.postMessage({type:'jos-calendar-data',payload:{
      calendars:[...calendars,...internal.calendars,...google.calendars],
      events:[...events,...internal.events.map(item=>[...item,item[4]==='jos:routines'?'routine':'action']),...google.events],
      sequence:e.data.sequence
    }},location.origin);
  };
  const {from,to}=e.data;
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from||to-from>320*86400000){send();return;}
  const projectSource={id:'jos:scheduled-projects',name:'Progetti schedulati',color:0x3048a5};
  calendars.push(projectSource);
  for(const p of parse(text).projects){
    const s=projectSchedule(p);if(!s||p.closed)continue;
    for(const entry of generateRange({id:'project',generation:1,title:p.name,schedule:s,steps:[]},from,to))
      events.push([p.name,entry.dueAt,entry.dueAt+30*60000,false,projectSource.id,projectSource.color,'project']);
  }
  if(uid)internal=routineFeature.calendarLocal(from,to);
  // A slow history or Google request must not hide project dates and local plans.
  send();
  if(uid)void routineFeature.calendar(from,to).then(result=>{
    if(current()){internal=result;send();}
  }).catch(()=>{});
  if(calendarConnected())void readGoogleCalendars(from,to).then(result=>{
    if(!current()||!calendarConnected())return;
    google=result;
    $('calendarStatus').textContent=result.partial?'Alcuni calendari o eventi non sono stati caricati.':'Google Calendar collegato in sola lettura.';
    send();
  }).catch(error=>{if(current())$('calendarStatus').textContent=error.message;});

});

$('calendarGoogle').onclick=async()=>{
  const config=getConfig();
  if(!config?.client){$('calendarStatus').textContent='Per collegare Google Calendar serve un client OAuth Web già configurato in questo browser.';return;}
  if(!drive.ready())try{await drive.prepare();$('calendarStatus').textContent='Google è pronto. Premi di nuovo «Collega Google Calendar».';return;}
  catch(e){$('calendarStatus').textContent=e.message;return;}
  try{await authorizeCalendar(config.client);calendarEpoch++;renderCalendar();}
  catch(e){$('calendarStatus').textContent=e.message;}
};
$('calendarDisconnect').onclick=()=>{calendarEpoch++;clearCalendar();$('calendarStatus').textContent='Google Calendar scollegato.';renderCalendar();};
function openTimelineShortcut(){
  pendingTimelineView=true;
  navigate('calendar');
  pendingTimelineView=false;
}
function renderCalendar(){
  $('calendarGoogle').hidden=calendarConnected();$('calendarDisconnect').hidden=!calendarConnected();
  const day=pendingCalendarDay, timeline=pendingTimelineView;
  pendingCalendarDay='';pendingTimelineView=false;
  if(!calendarFrame){
    const url=new URL('./calendar/index.html?v=41',import.meta.url);
    if(day)url.hash='scheduled='+day;
    else if(timeline)url.hash='layout=timeline';
    calendarFrame=el('iframe',null,'calendar-frame');calendarFrame.title='Calendario Timeline';calendarFrame.src=url.href;
    calendarFrame.addEventListener('load',()=>{
      calendarFrameReady=true;
      calendarFrame.contentDocument?.addEventListener('keydown',handleKeyboardShortcut);
    });
    $('timelineContainer').append(calendarFrame);
  }else if(day||timeline){
    const message=day?{type:'jos-calendar-open-scheduled',day}:{type:'jos-calendar-layout-timeline'};
    const show=()=>calendarFrame.contentWindow?.postMessage(message,location.origin);
    if(calendarFrameReady)show();else calendarFrame.addEventListener('load',show,{once:true});
  }
  calendarFrame.contentWindow?.postMessage({type:'jos-calendar-refresh'},location.origin);
}
function visualRow(label,onClick,icon='chevron',description=''){
  const button=btn(null,onClick,'visual-row');
  if(icon!=='chevron')button.append(graphic(icon));
  const title=el('span',null,'visual-title');title.append(el('strong',label));
  if(description)title.append(el('small',description));
  button.append(title,graphic('chevron'));return button;
}
function banner(kicker,title,description){
  const block=el('div',null,'screen-banner');if(kicker&&kicker!==title)block.append(el('div',kicker,'eyebrow'));block.append(el('h1',title));
  if(description)block.append(el('p',description));return block;
}
function addViewFooter(host,q){
  const active=q.projects.filter(p=>!p.closed&&!p.delegation), actions=active.flatMap(p=>p.actions||[]), openActions=actions.filter(a=>!a.done);
  const links=el('div',null,'quick view-quick');
  links.append(visualRow('Da chiarire · '+captures.length,()=>navigate('inbox'),'inbox'),
    visualRow('Progetti bloccati · '+active.filter(p=>!p.next).length,()=>navigate('check'),'lock'),
    visualRow('Cattura un’idea',focusCapture,'edit'));
  const dash=el('div',null,'dash');
  dash.append(dashboardCard('Progetti',[['Attivi',active.length,'#0645ce'],['Conclusi',q.projects.length-active.length,'#a3c6ff']], 'Progetti',()=>navigate('projects')),
    dashboardCard('Azioni',[['Da fare',openActions.length,'#0645ce'],['Fatte',actions.length-openActions.length,'#a3c6ff']], 'Azioni',()=>navigate('actions')));
  host.replaceChildren(links,el('h2','Riepilogo','overview-title'),dash);
}
let inboxReviewIndex=0,inboxReviewEntries=null;
function renderInboxReview(){
  const target=$('inboxReviewView'),ordered=inboxDisplayOrder(inboxDraft()),visible=ordered.map(i=>captures[i]),count=visible.length;
  const h=banner('Revisione','Svuota inbox','Chiarisci una voce alla volta, senza perdere le idee.');
  h.append(el('strong',count===1?'1 voce da chiarire':count+' voci da chiarire'));
  if(inboxReviewEntries){
    const removedCurrent=inboxReviewEntries.length===count+1&&visible.every((entry,i)=>i<inboxReviewIndex?entry===inboxReviewEntries[i]:entry===inboxReviewEntries[i+1]);
    const unchanged=inboxReviewEntries.length===count&&visible.every((entry,i)=>entry===inboxReviewEntries[i]);
    if(!unchanged&&!removedCurrent)inboxReviewIndex=0;
  }
  inboxReviewEntries=visible;
  if(!count){
    const empty=el('article',null,'card inbox-review-card');empty.append(el('h2','Inbox vuota'),el('p','Non ci sono altre voci da chiarire.','hint'));
    target.replaceChildren(h,empty,btn('Torna alla revisione',()=>navigate('review-menu'),'text-button'));return;
  }
  const index=inboxReviewIndex,deck=el('div',null,'deck');
  if(index>=count){
    const summary=el('article',null,'card inbox-review-card');
    summary.append(el('h2','Giro completato'),el('p','Le voci saltate sono ancora in Inbox.','hint'),btn('Rivedi le voci saltate',()=>{inboxReviewIndex=0;renderInboxReview();},'primary'));
    target.replaceChildren(h,summary,btn('Torna alla revisione',()=>navigate('review-menu'),'text-button'));return;
  }
  if(index+1<count)deck.append(buildInboxReviewCard(ordered[index+1],true,index+1));
  deck.append(buildInboxReviewCard(ordered[index],false,index));
  target.replaceChildren(h,deck,btn('Torna alla revisione',()=>navigate('review-menu'),'text-button'));
}
function buildInboxReviewCard(index,preview=false,position=index){
  const entries=captures,count=entries.length,current=entries[index],card=el('article',null,'card reviewCard inbox-review-card');
  const controls=el('div',null,'review-card-controls');
  const guard=()=>captures===entries&&captures[index]===current;
  const advance=()=>{if(!guard()){render();return false;}inboxReviewIndex=position+1;renderInboxReview();return true;};
  controls.append(btn('Chiarisci ›',()=>clarifyCapture([index],{guard,stayInReview:true}),'primary'));
  controls.append(btn('Passa oltre',advance,'text-button'));
  const discard=reviewTrash('Scarta voce…',()=>{
    const [dialog,form]=modal('Scarta questa voce?');dialog.classList.add('delete-review-dialog');
    const preview=el('p',stripDiscussion(current),'idea-preview');form.append(preview);
    const cancel=btn('Annulla',()=>dialog.close(),'text-button'),discard=btn('Scarta voce',()=>{
      dialog.close();if(!guard()){render();status('L’Inbox è cambiata. La voce non è stata scartata.');return;}
      removeCaptures([index]);
    },'delete-review-confirm');
    const actions=el('div',null,'bar');actions.append(cancel,discard);form.append(actions);dialog.showModal();cancel.focus();
  });
  card.append(reviewHandle(),reviewHeader('Voce '+(position+1)+' di '+count,discard),el('p',stripDiscussion(current),'inbox-review-copy'),controls);
  if(!preview)bindReviewSwipe(card,advance);
  return preview?reviewPreview(card):card;
}
function renderReviewLanding(q,index=false){
  const active=q.projects.filter(p=>!p.closed), due=active.filter(needsReview), title=index?'Revisione ordinaria':'Revisione';
  const h=banner(title,title,index?due.length+' da rivedere':'Fai il punto sui tuoi progetti. Scegli il tipo di revisione più adatto e riparti con ordine.');
  if(index)h.append(btn('Apri revisione ›',()=>navigate('review'),'primary full'));
  const list=el('div',null,'visual-list');
  if(index){
    list.append(el('h2','Elenco progetti','eyebrow'));
    for(const p of active){
      const row=visualRow(p.name,()=>{navigate('review');reviewPos=Math.max(0,reviewQueue.indexOf(p.name));render();},'chevron',[p.delegation?'Delegato a '+p.delegation.name:'',p.areas.length?p.areas.map(a=>a.name).join(' · '):'Senza area'].filter(Boolean).join(' · '));
      list.append(row);
    }
  }else{
    const marks=reviewMarks(),blocked=active.filter(p=>!p.delegation&&!p.next),delegated=active.filter(p=>p.delegation).length;
    const waiting=[...active,...(q.solo?[q.solo]:[])].reduce((n,p)=>n+p.actions.filter(a=>!a.done&&a.waiting).length,0);
    const stale=active.filter(p=>dueReview(p,marks)),unknown=active.filter(p=>!reviewedAt(p,marks));
    const section=el('section',null,'today-section');
    section.append(el('h2','Revisione intelligente'));
    section.append(visualRow('Inbox · '+captures.length,()=>navigate('inbox-review'),'inbox','Idee da chiarire'));
    const group=(title,projects,desc)=>{
      const d=el('details',null,'today-details');d.append(el('summary',title+' · '+projects.length),el('p',desc,'hint'));
      for(const p of projects)d.append(visualRow(p.name,()=>reviewProject(p),'review',reviewLabel(p,marks)));
      section.append(d);
    };
    group('Senza prossima azione',blocked,'Progetti attivi non delegati.');
    section.append(visualRow('Deleghe da verificare · '+(delegated+waiting),()=>{gtdMode='waiting';$('actionSearch').value='';navigate('actions');},'delegate','In attesa; nessuna scadenza presunta'));
    group('Non rivisti da almeno 7 giorni',stale,'Dall’ultima revisione confermata su questo dispositivo.');
    group('Revisione non registrata',unknown,'Nessuna data disponibile qui; non implica inattività.');
    list.append(section,visualRow(active.length+' progetti attivi',()=>navigate('projects'),'projects'),
      visualRow('Revisione ordinaria',()=>navigate('review-index'),'review','Controlla lo stato dei progetti'),
      visualRow('Svuota inbox',()=>navigate('inbox-review'),'inbox',captures.length+' da chiarire, una voce alla volta'),
      visualRow('Progetti da chiarire',()=>navigate('check'),'check',due.length+' da rivedere'),
      visualRow('Progetti bloccati',()=>{navigate('home');$('quickBlocked').click();},'lock','Progetti attivi senza prossima azione'));
  }
  const footer=el('div',null,'view-footer');addViewFooter(footer,q);
  $(index?'reviewIndexView':'reviewMenuView').replaceChildren(h,list,footer);
}
function renderAccount(){
  const host=$('accountView'), identity=el('section',null,'account-identity');
  identity.append(el('b','G','google-mark'),el('strong','Account Google'),el('small',wsUser?.email||'Accesso effettuato'));
  const [syncState,syncLabel]=syncPresentation(dirty());const state=el('span',syncState==='ok'?'Sincronizzato':syncLabel,'account-state');identity.append(state);
  const h=banner('','Account Firebase','');
  const list=el('div',null,'visual-list');
  list.append(el('h2','Sincronizzazione','eyebrow'),visualRow('Sincronizza ora',async()=>{const message=await pullSync();status(message);},'routines','Aggiorna i dati sul cloud'),
    el('h2','Account','eyebrow'),visualRow('Esci',()=>$('firebaseSignOut').click(),'closed','Rimuovi l’account da questo dispositivo'));
  host.replaceChildren(h,identity,list);
}
function render(){
  const q=parse(text);
  renderSync();if(!rawDirty)$('raw').value=text;
  for(const [id,pages] of Object.entries({homeView:['home'],focusView:['focus'],areasView:['areas'],projectsView:['projects','closed'],inboxView:['inbox'],reviewView:['review','check'],reviewMenuView:['review-menu'],reviewIndexView:['review-index'],inboxReviewView:['inbox-review'],accountView:['account'],notesView:['notes'],actionsView:['actions'],somedayView:['someday'],routinesView:['routines'],scheduledView:['scheduled'],calendarView:['calendar']}))if($(id))$(id).hidden=!pages.includes(view);
  const inReview=['review-menu','review-index','review','check','inbox-review'].includes(view);
  for(const b of document.querySelectorAll('[data-view]')){
    const reviewLink=inReview&&b.dataset.view==='review-menu'&&b.closest('#drawer,.mobile-nav');
    if(b.dataset.view===view||reviewLink||b.dataset.view==='projects'&&view==='closed'&&b.closest('.mobile-nav'))b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  }
  if(view==='home')renderHome(q);else if(view==='focus')renderFocus(q);else if(view==='areas')renderAreas(q);else if(view==='projects'||view==='closed')renderProjects(q);
  else if(view==='inbox')renderInbox(q);else if(view==='actions')renderActions(q);else if(view==='someday')renderSomeday();else if(view==='notes')renderNotes(q);
  else if(view==='calendar')renderCalendar();
  else if(view==='account')renderAccount();
  else if(view==='inbox-review')renderInboxReview();
  else if(view==='review-menu'||view==='review-index')renderReviewLanding(q,view==='review-index');
  else if(view==='routines'||view==='scheduled')routineFeature.render($(view==='routines'?'routinesView':'scheduledView'),view==='scheduled');
  else renderReview(q);
  if(view!=='inbox'){document.body.classList.remove('inbox-picking');$('inboxSelectionHeader').hidden=true;$('copyFeedback').hidden=true;}
  updateWordmark();
}
function drawer(open){
  $('drawer').classList.toggle('open',open);$('drawer').inert=!open;$('scrim').hidden=!open;$('menuToggle').setAttribute('aria-expanded',String(open));
  if(open)$('drawer').querySelector('[aria-current]')?.focus();else if($('drawer').contains(document.activeElement))$('menuToggle').focus();
}
const pages=new Set(['home','focus','areas','inbox','actions','projects','closed','someday','notes','review','check','calendar','routines','scheduled','review-menu','review-index','account','inbox-review']);
function routeHash(where=view,project=chosen){
  return '#'+where+((where==='closed'||where==='projects')&&project?'/'+encodeURIComponent(project):'');
}
function readRoute(){
  const path=location.hash.slice(1).split('/'),where=pages.has(path[0])?path[0]:'home';
  let project='';try{project=decodeURIComponent(path[1]||'');}catch{}
  return [where,where==='projects'||where==='closed'?project:''];
}
function writeRoute(mode='push',state=mode==='replace'?history.state:null){
  const hash=routeHash(view,projectIsOpen?chosen:'');
  if(mode==='push'&&hash===location.hash)return;
  history[mode+'State'](state,'',location.pathname+location.search+hash);
}
function cancelPending(){
  const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
  if(dialog&&!dismissEditor(dialog))return false;
  if(inlineEditor&&!inlineEditor.cancel())return false;
  if(reviewDraftPending&&!confirm('Annullare le modifiche?'))return false;
  if(view==='inbox'&&captureValue().trim()&&!saveCaptureDraft())return false;
  return true;
}
function navigate(where,project='',force=false,mode='push'){
  if(!force&&!cancelPending())return;
  if(!pages.has(where))return;
  if(view==='focus'&&where!=='focus'&&focusTimer.started){focusTimer.elapsed+=Date.now()-focusTimer.started;focusTimer.started=0;}
 if(where==='actions'&&view!=='actions'||where==='routines'&&view!=='routines')routineFeature.resetSelection();
 view=where;drawer(false);reviewDraftPending=false;
  if(where==='inbox-review')inboxReviewIndex=0;
  chosen=project;projectIsOpen=!!project;
  picking=false;captureSelected.clear();
  if(where==='review'||where==='check'){reviewMode=where;reviewPos=0;reviewQueue=reviewQueueFor(parse(text),where);}
  if(mode!=='none')writeRoute(mode);
  render();window.scrollTo({top:0});
  if(isRoutineView())routineFeature.refresh();

}
function updateWordmark(){
  const anchor=(view==='projects'||view==='closed')&&projectIsOpen&&$('detail').querySelector('.project-heading h2');
  const scrolled=anchor&&anchor.getBoundingClientRect().bottom<=document.querySelector('.topbar').getBoundingClientRect().bottom;
  $('wordmark').textContent=view==='inbox'?'Inbox · '+captures.length:scrolled?anchor.textContent:'Just One Step';
}
window.addEventListener('scroll',updateWordmark,{passive:true});
window.addEventListener('popstate',()=>{
  const intended=readRoute();
  if(!cancelPending()){writeRoute('push');return;}
  navigate(...intended,true,'none');
});
$('menuToggle').onclick=()=>drawer(!$('drawer').classList.contains('open'));
$('scrim').onclick=$('drawerClose').onclick=()=>drawer(false);
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
  const areaPicker=$('projectAreaChecklist');
  if(areaPicker?.open&&!$('projectsView').hidden){
    e.preventDefault();areaPicker.open=false;areaPicker.querySelector('summary')?.focus();return;
  }
  if($('drawer').classList.contains('open'))drawer(false);
  else if(view==='inbox'&&picking){e.preventDefault();exitCaptureSelection();}
  else if(reviewDraftPending||view==='inbox'&&captureValue().trim()){
    if(cancelPending()){reviewDraftPending=false;render();}
  }else if(projectIsOpen&&(view==='projects'||view==='closed'))backToProjectList();
});
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>navigate(b.dataset.view);
let edge=null;
document.addEventListener('pointerdown',e=>{if(e.clientX<=20&&!e.target.closest('button,input,textarea,dialog,.reviewCard')&&!$('drawer').classList.contains('open'))edge=[e.clientX,e.clientY];},{passive:true});
document.addEventListener('pointerup',e=>{if(edge&&e.clientX-edge[0]>65&&Math.abs(e.clientY-edge[1])<45)drawer(true);edge=null;},{passive:true});
document.addEventListener('pointercancel',()=>{edge=null;},{passive:true});
function captureKey(){return writingDraftKey('capture');}
function captureValue(){const title=$('captureTitle').value.trim(),body=$('captureText').value;return [title,body].filter(Boolean).join('\n');}
function saveCaptureDraft(){
 const value=captureValue(),project=$('captureProject').value;
 const ok=persistWritingDraft(captureKey(),value?{title:$('captureTitle').value,body:$('captureText').value,project}:null);
 $('captureDraftState').textContent=value?(ok?'Bozza salvata sul dispositivo':'Bozza non salvata sul dispositivo'):'';
 return ok;
}
function restoreCaptureDraft(){
 const draft=readWritingDraft(captureKey());
 $('captureTitle').value=draft?.title||'';$('captureText').value=draft?.body||'';$('quickCaptureText').value='';
 if(captureValue()&&!captureValue().includes('\n')&&!draft?.project)$('quickCaptureText').value=captureValue();
 if(draft?.project&&!Array.from($('captureProject').options).some(o=>o.value===draft.project)&&parse(text).projects.some(p=>p.name===draft.project&&!p.closed)){const option=el('option',draft.project);option.value=draft.project;$('captureProject').append(option);}
 if(draft?.project&&Array.from($('captureProject').options).some(o=>o.value===draft.project))$('captureProject').value=draft.project;
}
function completeCapture(v,p=''){
 v=v.trim();if(!v||v.length>16000){status('Scrivi una nota (massimo 16.000 caratteri).',true);return false;}
 const prior={text,inbox:inboxDraft()};
 if(p){
  if(!change(()=>{const draft=appendAction(text,p,v);return v.length>500||/\n|https?:\/\//.test(v)?saveNote(draft,p,null,'Testo originale della cattura',v):draft;}))return false;
 }else if(!storeCapture(v))return false;
 // keepFirebaseDraft has already persisted the changed workspace. Keep the
 // editor until local persistence is confirmed so a quota failure is visible.
 if(wsDraftUnsafe){text=prior.text;inboxRawBase=prior.inbox;listsFrom(prior.inbox);render();$('captureDraftState').textContent='Spazio insufficiente per salvare. La bozza resta aperta.';status('Spazio insufficiente per salvare. La bozza resta aperta.',true);return false;}
 $('captureTitle').value='';$('captureText').value='';$('quickCaptureText').value='';$('captureProject').value='';saveCaptureDraft();return true;
}
$('capture').onsubmit=e=>{
 e.preventDefault();if(completeCapture(captureValue(),$('captureProject').value))$('captureDialog').close();
};
for(const id of ['captureTitle','captureText'])$(id).addEventListener('input',()=>{const value=captureValue();$('quickCaptureText').value=value.includes('\n')?'':value;saveCaptureDraft();});
$('captureProject').addEventListener('change',saveCaptureDraft);
dateMention($('captureText'));
$('quickCaptureText').addEventListener('input',()=>{$('captureTitle').value=$('quickCaptureText').value;$('captureText').value='';$('captureProject').value='';saveCaptureDraft();});
$('quickCaptureForm').onsubmit=e=>{e.preventDefault();const v=$('quickCaptureText').value;if(v.trim()&&!captureValue().includes('\n')&&!$('captureProject').value)completeCapture(v);else focusCapture();};
$('captureDialog').keepWritingDraft=()=>saveCaptureDraft()||confirm('Non riesco a conservare la bozza. Chiudere comunque?');
$('captureClose').onclick=()=>dismissEditor($('captureDialog'));
$('captureDialog').oncancel=e=>{e.preventDefault();dismissEditor($('captureDialog'));};
$('notesSearch').oninput=()=>renderNotes();
$('addGeneralNote').onclick=()=>formDialog('Nuova nota',[['Testo','textarea','']],([value])=>{if(!value.trim()||!updateList())return false;references=[value.trim(),...references];render();return true;});
$('somedaySearch').oninput=renderSomeday;
$('openAppearance').onclick=()=>{const d=$('appearanceDialog');drawer(false);if(view!=='home')navigate('home');showThemeChoice();d.showModal();};
$('openAccount').onclick=()=>navigate('account');
$('openSync').onclick=()=>{drawer(false);$('syncIndicator').click();};
$('themeChoices').onclick=e=>{const option=e.target.closest('[data-theme-choice]');if(!option)return;const select=$('appearance');select.value=option.dataset.themeChoice;select.dispatchEvent(new Event('change'));showThemeChoice();};
function showThemeChoice(){for(const option of $('themeChoices').children)option.setAttribute('aria-pressed',String(option.dataset.themeChoice===$('appearance').value));}
$('multiCapture').onclick=()=>{picking=true;captureSelected.clear();render();$('cancelCaptureSelection').focus();};
$('cancelCaptureSelection').onclick=exitCaptureSelection;
$('selectAllCaptures').append(graphic('selectAll'));$('selectAllCaptures').onclick=toggleAllCaptures;
$('captureSelectionMenu').onclick=captureMore;

$('addSomeday').onclick=()=>formDialog('Prima o poi, forse',[['Idea','textarea','']],([value])=>{
  if(!value.trim())return false;const next=[value.trim(),...someday];if(!updateList(somedayKey,next))return false;someday=next;render();return true;
});
$('singleAction').onclick=()=>gtdMode==='routines'?routineFeature.editRoutine(''):openGtdAction(null);
$('gtdModes').onclick=e=>{
  const mode=e.target.closest('[data-gtd-view]')?.dataset.gtdView;
  if(mode==='scheduled'||mode==='someday'){navigate(mode);return;}
  if(mode){
    if(mode!==gtdMode&&(mode==='routines'||gtdMode==='routines')){$('actionSearch').value='';routineFeature.resetSelection();}
    gtdMode=mode;renderActions(parse(text));
  }
};
$('projectSearch').oninput=e=>{projectFilter=e.target.value;renderProjects(parse(text));};
const areaPicker=$('projectAreaChecklist');
const closeAreaPicker=({focus=false}={})=>{
  if(!areaPicker?.open)return;
  areaPicker.open=false;
  if(focus)areaPicker.querySelector('summary')?.focus();
};
$('closeProjectAreas')?.addEventListener('click',()=>closeAreaPicker({focus:true}));
document.addEventListener('pointerdown',e=>{if(areaPicker?.open&&!areaPicker.contains(e.target))closeAreaPicker();});
$('clearProjectAreas')?.addEventListener('click',()=>{
  projectAreas.clear();renderProjects(parse(text));
  $('closeProjectAreas')?.focus();
});
$('actionSearch').oninput=()=>{if(gtdMode==='routines')routineFeature.resetSelection();renderActions(parse(text));};
$('filter').onchange=render;$('addProject').onclick=()=>projectDialog();
function focusCapture(){
  if(view!=='inbox')navigate('inbox');if(view==='inbox'){renderInbox(parse(text));if(!$('captureDialog').open)$('captureDialog').showModal();$('captureTitle').focus();}
}
function focusProjectSearch(){
  navigate('projects');if(view==='projects')$('projectSearch').focus();
}
let shortcuts=readShortcuts(get(shortcutStorageKey));
const matchShortcut=createShortcutMatcher();
window.addEventListener('storage',e=>{if(e.key===shortcutStorageKey||e.key===null)shortcuts=readShortcuts(get(shortcutStorageKey));});
function openKeyboardSettings(){
  drawer(false);
  const [dialog,form]=modal('Scorciatoie da tastiera');
  const help=el('p',null,'hint');
  help.append('Premi il prefisso scelto, rilascialo e premi il tasto del comando entro un secondo e mezzo. ',el('kbd','?'),' dopo il prefisso apre questa guida. Le scorciatoie non agiscono mentre scrivi.');
  const enabled=el('input');enabled.type='checkbox';
  const toggle=el('label',null,'shortcut-toggle');toggle.append(enabled,el('span','Abilita scorciatoie da tastiera'));
  const leader=el('select'),leaderLabel=el('label','Prefisso');
  const platform=navigator.userAgentData?.platform||navigator.platform||'';
  const modified=/Mac|iPhone|iPad/i.test(platform)?'⌘ + Maiusc + .':'Ctrl + Maiusc + .';
  for(const [value,name] of [['letter','Lettera (compatibile con i browser)'],['modified',modified+' (facoltativo)']]){
    const option=el('option',name);option.value=value;leader.append(option);
  }
  leaderLabel.append(leader);
  const prefix=el('input'), prefixLabel=el('label',null,'shortcut-row shortcut-prefix');
  prefix.type='text';prefix.inputMode='text';prefix.maxLength=1;prefix.autocapitalize='characters';prefix.autocomplete='off';prefix.spellcheck=false;
  prefixLabel.append(el('span','Lettera del prefisso'),prefix);
  const keysBox=el('fieldset',null,'shortcut-fields');keysBox.append(el('legend','Tasti dopo il prefisso'));
  const fields={};
  for(const [id,label] of shortcutDefinitions){
    const row=el('label',null,'shortcut-row'),field=el('input');
    field.type='text';field.inputMode='text';field.maxLength=1;field.autocapitalize='characters';field.autocomplete='off';field.spellcheck=false;field.placeholder='—';
    row.append(el('span',label),field);keysBox.append(row);fields[id]=field;
  }
  keysBox.setAttribute('aria-describedby','shortcutFieldsHint');
  const fieldsHint=el('p','Lascia vuoto il tasto di un comando per disattivarlo.','hint');fieldsHint.id='shortcutFieldsHint';
  const fieldValues=()=>Object.fromEntries(shortcutDefinitions.map(([id])=>[id,fields[id].value]));
  const updateAvailability=()=>{
    leader.disabled=keysBox.disabled=!enabled.checked;
    prefixLabel.hidden=leader.value==='modified';prefix.disabled=prefixLabel.hidden||!enabled.checked;
  };
  const apply=config=>{
    enabled.checked=config.enabled;leader.value=config.leader;prefix.value=config.prefix.toUpperCase();
    for(const [id] of shortcutDefinitions)fields[id].value=config.keys[id].toUpperCase();
    updateAvailability();
  };
  apply(shortcuts);enabled.onchange=leader.onchange=updateAvailability;
  const prefixValue=()=>leader.value==='modified'&&!/^[a-z]$/i.test(prefix.value)?shortcuts.prefix:prefix.value;
  const dirtyConfig=()=>enabled.checked!==shortcuts.enabled||leader.value!==shortcuts.leader||prefixValue().trim().toLowerCase()!==shortcuts.prefix||Object.entries(fieldValues()).some(([id,value])=>value.trim().toLowerCase()!==shortcuts.keys[id]);
  const msg=el('p',null,'shortcut-error');msg.setAttribute('role','alert');
  const controls=el('div',null,'bar');
  controls.append(btn('Ripristina predefinite',()=>{apply(defaultShortcuts());msg.textContent='';}),btn('Annulla',()=>dismissEditor(dialog)),el('button','Salva','primary'));
  form.append(help,toggle,leaderLabel,prefixLabel,keysBox,fieldsHint,msg,controls);
  guardModal(dialog,dirtyConfig);
  dialog.addEventListener('close',()=>{$('menuToggle').focus();},{once:true});
  form.onsubmit=e=>{
    e.preventDefault();msg.textContent='';
    try{
      const config=validateShortcuts(enabled.checked,fieldValues(),leader.value,prefixValue());
      if(!set(shortcutStorageKey,JSON.stringify(config)))throw Error('Impostazioni non salvate: spazio o accesso al salvataggio del browser non disponibile.');
      shortcuts=config;dialog.close();status('Scorciatoie da tastiera salvate sul dispositivo.');
    }catch(error){msg.textContent=error.message;(error.shortcutId==='prefix'?prefix:fields[error.shortcutId])?.focus();}
  };
  dialog.showModal();
}
$('keyboardSettings')?.addEventListener('click',openKeyboardSettings);
const shortcutCommands={
  capture:focusCapture,newProject:()=>projectDialog(),search:focusProjectSearch,home:()=>navigate('home'),
  inbox:()=>navigate('inbox'),projects:()=>navigate('projects'),timeline:openTimelineShortcut,help:openKeyboardSettings
};
function handleKeyboardShortcut(e){
  const editing=e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
  const blocked=!wb||document.body.classList.contains('firebase-locked')||editing||
    !!e.target?.ownerDocument?.querySelector('dialog[open]')||!!document.querySelector('dialog[open]')||$('drawer').classList.contains('open')||rawDirty||dirty()||reviewDraftPending||
    !!inlineEditor||view==='inbox'&&document.activeElement===$('quickCaptureText');
  const action=matchShortcut(shortcuts,e,blocked);
  if(!action)return;
  e.preventDefault();
  shortcutCommands[action]?.();
}
document.addEventListener('keydown',handleKeyboardShortcut);
function confirmDiscard(){return !dirty()||window.confirm('Scartare la bozza non salvata? Prima puoi scaricarla in «File e Markdown».');}
const inForm=()=>!!document.querySelector('dialog[open],textarea:focus,input:not([type=checkbox]):focus')||reviewDraftPending;
function download(text,name){const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('remoteCopy').onclick=()=>{if(incoming)download(incoming.text,'Lista Progetti - versione Drive.md');};
$('raw').oninput=()=>{rawDirty=true;remember();renderSync();};
$('applyRaw').onclick=()=>{try{if(conversionPending)throw Error('Attendi il salvataggio della voce.');if(!canEdit())throw Error('Il file è in sola lettura.');parse($('raw').value);text=$('raw').value;rawDirty=false;remember();render();status('Markdown applicato alla vista.');}catch(e){status(e.message,true);}};
$('export').onclick=()=>download(draftText(),base?'Lista Progetti - bozza.md':'Lista Progetti - demo.md');

$('migrationExport').onclick=()=>{
  const [dialog,form]=modal('Copia per la migrazione');
  const label=el('label','Includi calendari importati in questo browser'), ics=el('input');
  ics.type='checkbox';label.prepend(ics);
  const output=el('div');output.setAttribute('role','status');
  const controls=el('div',null,'bar');
  let snapshot=null;
  const clear=()=>{snapshot=null;save.disabled=true;output.replaceChildren();};
  const save=btn('Scarica copia JSON',()=>{
    if(!snapshot)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)+'\n'],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='just-one-step-browser-'+new Date().toISOString().slice(0,10)+'.migration.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  },'primary');
  save.disabled=true;
  const preview=btn('Controlla la copia',async()=>{
    clear();preview.disabled=ics.disabled=true;
    const appState={
      connected:!!base,baseMarkdown:base?.text,draftMarkdown:base?draftText():undefined,
      incomingMarkdown:incoming?.text,rawDirty,demoMarkdown:!base&&dirty()?draftText():undefined,
      captureDraft:captureValue().trim()||undefined,
      hasUncommittedEditor:reviewDraftPending||inlineEditor?.dirty()||
        [...document.querySelectorAll('dialog[open]')].some(d=>d.isDirty?.())
    };
    try{
      const {readBrowserSnapshot,snapshotCounts}=await import('./migration-source.mjs');
      snapshot=await readBrowserSnapshot(window,{appState,includeLocalCalendars:ics.checked});
      const c=snapshotCounts(snapshot);
      output.append(el('p',`Inbox: ${c.inbox} · Prima o poi, forse: ${c.someday} · Note: ${c.references}`));
      output.append(el('p',`Recupero: ${c.recoveredCaptures} catture spostate e ${c.pendingShares} condivisioni in attesa`));
      if(ics.checked)output.append(el('p',`Calendari locali: ${c.calendars} · Eventi: ${c.calendarEvents}`));
      output.append(el('p',c.hasProjects?'Copia di lavoro dei progetti inclusa.':'Progetti non inclusi; occorre il Markdown di Drive.'));
      for(const line of snapshot.warnings)output.append(el('p',line,'hint'));
      save.disabled=false;
    }catch{output.textContent='Impossibile leggere i dati di questo browser. Le liste non sono state modificate.';}
    finally{preview.disabled=ics.disabled=false;}
  });
  ics.onchange=clear;
  controls.append(preview,save,btn('Chiudi',()=>dialog.close()));
  form.append(el('p','Controlla e scarica una copia locale. Non viene inviata a Firebase e questa schermata non modifica Drive.'),label,output,controls);
  dialog.showModal();
};



const inboxDraft=()=>wb?writeInbox(inboxRawBase,{inbox:captures,someday,references}):'';
const wsKey=uid=>'jos-firebase-draft-v1:'+uid;
function keepFirebaseDraft(){
 if(!wb||!wsUser)return;
 if(dirty()){
   try{localStorage.setItem(wsKey(wsUser.uid),JSON.stringify({previous:wb,projects:draftText(),inbox:inboxDraft(),rawDirty}));wsDraftUnsafe=false;}
   catch{wsDraftUnsafe=true;}
   if(!rawDirty&&!wsConflict&&!wsOffline&&!wsPending&&!wsTimer)wsTimer=setTimeout(()=>{wsTimer=0;sendFirebaseDraft();},500);
 }else{wsDraftUnsafe=false;try{localStorage.removeItem(wsKey(wsUser.uid));}catch{}}
}
function listsFrom(raw){
 const {rows}=parseInbox(raw);
 captures=rows.inbox.map(r=>r.text);someday=rows.someday.map(r=>r.text);references=rows.references.map(r=>r.text);
 picking=false;captureSelected.clear();
}
function loadWorkspace(next,{restore=false}={}){
 parse(next.projectsMarkdown);
 const prior=wb; wb=next; text=next.projectsMarkdown;rawDirty=false;inboxRawBase=next.inboxMarkdown;listsFrom(next.inboxMarkdown);wsState='';wsConflict=false;wsOffline=false;
 if(restore){
  let r;try{r=JSON.parse(localStorage.getItem(wsKey(wsUser.uid))||'null');}catch{}
  if(r?.previous&&typeof r.projects==='string'&&typeof r.inbox==='string'){
   try{
    parse(r.rawDirty?r.previous.projectsMarkdown:r.projects);
    const same=r.previous.migrationId===next.migrationId&&r.previous.revision===next.revision&&r.previous.projectsMarkdown===next.projectsMarkdown&&r.previous.inboxMarkdown===next.inboxMarkdown;
    if(r.rawDirty||r.projects!==next.projectsMarkdown||r.inbox!==next.inboxMarkdown){
      wb=r.previous; text=r.rawDirty?r.previous.projectsMarkdown:r.projects; inboxRawBase=r.inbox;listsFrom(r.inbox);
      rawDirty=!!r.rawDirty;if(rawDirty)$('raw').value=r.projects;
      wsConflict=!same;wsOffline=same;
      wsState=same?'Bozza recuperata. Controllala, poi premi «Riprova il salvataggio».':'Firebase è cambiato dal momento della bozza. Scaricala prima di ricaricare il database.';
      if(!same&&!rawDirty){
        const merged=mergeWorkspace(r.previous,{projectsMarkdown:r.projects,inboxMarkdown:r.inbox},next);
        if(merged){wb=next;text=merged.projectsMarkdown;inboxRawBase=merged.inboxMarkdown;listsFrom(merged.inboxMarkdown);wsConflict=false;wsOffline=false;wsState='Bozza recuperata e unita con Firebase.';}
      }
    }
   }catch{}
  }
 }
 if(!prior||prior.migrationId!==next.migrationId){
  const [route,project]=readRoute();
  chosen=route===view?project:'';projectIsOpen=!!chosen;
  if(view==='review'||view==='check'){reviewPos=0;reviewQueue=reviewQueueFor(parse(text),view);}
 }
 document.body.classList.remove('firebase-locked');
 $('firebaseSignOut').hidden=false;
 render();
 if(!prior||prior.migrationId!==next.migrationId)restoreCaptureDraft();
 routineFeature.connect(wsUser?.uid||null);
 activateShare();
}
function gate(message,{login=false,retry=false,setup=false}={}){
 document.body.classList.add('firebase-locked');$('firebaseGateStatus').textContent=message;
 $('firebaseLogin').hidden=!login;$('firebaseRetry').hidden=!retry;$('firebaseSetup').hidden=!setup;
 $('firebaseSignOut').hidden=!wsUser;
 $('firebaseSyncDialog')?.close();
 renderSync({persist:false});
}
function readable(e){
 if(e?.code==='permission-denied')return 'Accesso negato da Firebase. Usa l’account della migrazione e verifica le regole nella pagina di attivazione.';
 if(['unavailable','deadline-exceeded'].includes(e?.code))return 'Firebase non è raggiungibile. Controlla la rete e riprova.';
 if(e?.code==='workspace-conflict'||!e?.code)return e.message;
 return 'Non è stato possibile comunicare con Firebase.';
}
async function openWorkspace(){
 if(!wsUser)return;
 const uid=wsUser.uid, epoch=++wsEpoch;
 wsOpening=true;gate('Leggo l’area di lavoro da Firebase…');
 try{
  const fresh=await workspace.fetchWorkspace(uid);
  if(epoch!==wsEpoch||wsUser?.uid!==uid)return;
  wsOpening=false;
  if(!fresh){gate('Non c’è ancora un’area attiva per questo account. Attiva la copia di migrazione già caricata.',{setup:true,retry:true});return;}
  loadWorkspace(fresh,{restore:true});
 }catch(e){if(epoch===wsEpoch){wsOpening=false;gate(readable(e),{retry:true,setup:true});}}
}
function sendFirebaseDraft(){
 if(wsSaveJob)return wsSaveJob;
 const job=writeFirebaseDraft();
 wsSaveJob=job;
 const clear=()=>{if(wsSaveJob===job)wsSaveJob=null;};job.then(clear,clear);
 return job;
}
async function writeFirebaseDraft(){
 if(!wsUser||!wb||wsPending||wsConflict||rawDirty||!dirty())return;
 clearTimeout(wsTimer);wsTimer=0;
 const uid=wsUser.uid,epoch=wsEpoch,previous=wb,p=text,i=inboxDraft();
 wsPending=true;wsOffline=false;wsState='';renderSync();
 try{
  const saved=await workspace.saveWorkspace(uid,previous,p,i);
  if(epoch!==wsEpoch||!wsUser)return;
  // Retain every edit made while the transaction was running.
  const newerInbox=inboxDraft();wb=saved;inboxRawBase=newerInbox===i?saved.inboxMarkdown:newerInbox;wsState='';wsMergeRetried=false;
 }catch(e){
  if(epoch!==wsEpoch)return;
  wsConflict=e?.code==='workspace-conflict';wsOffline=true;wsState=readable(e)+' La bozza resta su questo dispositivo.';
  if(wsConflict&&!wsMergeRetried){
    wsMergeRetried=true;
    // Rebase only when no uncommitted editor is open. Stage merged values before the
    // next CAS save; edits made during that save remain in the local draft.
    try{
      const fresh=await workspace.fetchWorkspace(uid);
      if(epoch!==wsEpoch||wsUser?.uid!==uid||wb!==previous)return;
      if(fresh&&!rawDirty&&!inlineEditor&&!reviewDraftPending&&!(view==='inbox'&&document.activeElement===$('quickCaptureText'))&&![...document.querySelectorAll('dialog[open]')].some(d=>d.id!=='firebaseSyncDialog')){
        const merged=mergeWorkspace(previous,{projectsMarkdown:text,inboxMarkdown:inboxDraft()},fresh);
        if(merged){
          wb=fresh;text=merged.projectsMarkdown;inboxRawBase=merged.inboxMarkdown;listsFrom(merged.inboxMarkdown);
          wsConflict=false;wsOffline=false;wsState='Modifiche indipendenti unite. Salvataggio in corso…';remember();render();
          // Retry with a fresh compare-and-set. A second conflict is preserved, not retried blindly.
          try{
            const saved=await workspace.saveWorkspace(uid,fresh,merged.projectsMarkdown,merged.inboxMarkdown);
            if(epoch!==wsEpoch||wsUser?.uid!==uid)return;
            const newerInbox=inboxDraft();wb=saved;inboxRawBase=newerInbox===merged.inboxMarkdown?saved.inboxMarkdown:newerInbox;wsMergeRetried=false;wsState='';
          }catch(retryError){if(epoch!==wsEpoch)return;wsConflict=retryError?.code==='workspace-conflict';wsOffline=true;wsState=readable(retryError)+' La bozza unita resta su questo dispositivo.';}
        }
      }
    }catch{/* Preserve the original draft and never overwrite remote data on uncertainty. */}
  }
 }finally{
  if(epoch===wsEpoch){wsPending=false;renderSync();}
 }
}
$('syncIndicator')?.addEventListener('click',()=>{$('firebaseSyncDialog')?.showModal();});
$('firebaseVerify')?.addEventListener('click',()=>{checkFirebase(true);});
$('firebaseSave').onclick=async()=>{
 if(!wsConflict)return sendFirebaseDraft();
 if(!wb||!wsUser||rawDirty||wsPending)return;
 const uid=wsUser.uid,epoch=wsEpoch,previous=wb;
 wsPending=true;renderSync();
 try{
  const fresh=await workspace.fetchWorkspace(uid);
  if(epoch!==wsEpoch||uid!==wsUser?.uid||wb!==previous)return;
  const merged=mergeWorkspace(previous,{projectsMarkdown:text,inboxMarkdown:inboxDraft()},fresh);
  if(!merged){wsState='Le stesse voci sono state modificate, oppure l’identità non è certa. Scarica la bozza prima di risolvere il conflitto.';return;}
  wb=fresh;text=merged.projectsMarkdown;inboxRawBase=merged.inboxMarkdown;listsFrom(merged.inboxMarkdown);wsConflict=false;wsOffline=false;wsMergeRetried=true;wsState='Modifiche indipendenti unite.';remember();render();
 }catch(e){if(epoch===wsEpoch)wsState=readable(e)+' La bozza resta sul dispositivo.';}
 finally{if(epoch===wsEpoch){wsPending=false;renderSync();}}
};
$('firebaseDraft').onclick=()=>{
 if(!wb)return;
 download(JSON.stringify({projectsMarkdown:draftText(),inboxMarkdown:inboxDraft()},null,2),'Just-One-Step-bozza-Firebase.json');
};
$('firebaseDiscard').onclick=async()=>{
 if(!wsUser||!confirm('Scartare la bozza locale? Prima puoi scaricarla.'))return;
 const uid=wsUser.uid,epoch=wsEpoch;
 try{
  const fresh=await workspace.fetchWorkspace(uid);if(epoch!==wsEpoch)return;
  if(!fresh)throw Error('Workspace non disponibile.');
  loadWorkspace(fresh);status('Versione corrente di Firebase caricata.');
 }catch(e){status(readable(e),true);}
};
$('firebaseLogin').onclick=async()=>{try{await workspace.signIn();}catch(e){if(e.code!=='auth/popup-closed-by-user')gate('Accesso non riuscito. Riprova aprendo la pagina in Chrome.',{login:true});}};
$('firebaseRetry').onclick=openWorkspace;
$('firebaseSignOut').onclick=async()=>{
 if(wsPending){status('Attendi il salvataggio prima di uscire.',true);return;}
 if(dirty()&&!confirm('Uscire? La bozza non sincronizzata resterà su questo dispositivo.'))return;
 keepFirebaseDraft();
 try{await workspace.signOut();}catch(e){status(readable(e),true);}
};
workspace.onAuth(u=>{
 if(wb&&wsUser)saveCaptureDraft();
 keepFirebaseDraft();
 if(wsUser?.uid!==u?.uid){routineFeature.connect(null);clearCalendar();agendaCache=null;agendaRequest++;agendaWindow={zoom:0,start:0};agendaGoogle=true;focusPosition=0;resetFocusTimer();}
 ++wsEpoch;calendarDateSelection=null;++calendarRequestId;if(calendarFrame){calendarFrame.remove();calendarFrame=null;calendarFrameReady=false;}clearTimeout(wsTimer);wsTimer=0;
 if(wsUser?.uid!==u?.uid)projectAreas.clear();
 wb=null;conversionPending=false;$('raw').disabled=false;wsMergeRetried=false;inboxRawBase='';wsPending=false;wsOffline=false;wsConflict=false;wsState='';wsOpening=false;wsChecking='';wsDraftUnsafe=false;
 wsSaveJob=wsCheckJob=pullSyncJob=null;wsUser=u;
 rawDirty=false;text=demo;listsFrom('');$('raw').value='';$('captureTitle').value='';$('captureText').value='';$('quickCaptureText').value='';$('captureProject').value='';
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());drawer(false);
 if(u)openWorkspace();else gate('Entra con lo stesso account Google usato per la migrazione.',{login:true});
});
function checkFirebase(force=false){
 if(wsCheckJob)return wsCheckJob;
 const job=readFirebaseWorkspace(force);
 wsCheckJob=job;
 const clear=()=>{if(wsCheckJob===job)wsCheckJob=null;};job.then(clear,clear);
 return job;
}
async function readFirebaseWorkspace(force=false){
 if(!wsUser||!wb||wsPending||wsChecking||dirty()||document.hidden||(!force&&inForm()))return;
 const uid=wsUser.uid,epoch=wsEpoch,old=wb;
 wsChecking=force?'manual':'auto';
 if(force)renderSync();
 try{
  const fresh=await workspace.fetchWorkspace(uid);
  if(epoch!==wsEpoch||wb!==old||dirty()||wsPending||document.hidden||(!force&&inForm()))return;
  if(!fresh)throw Error('L’area Firebase non è più disponibile.');
  if(fresh.revision!==old.revision||fresh.migrationId!==old.migrationId)loadWorkspace(fresh);
  else if(wsOffline){wsOffline=false;wsState='';renderSync();}
  return true;
 }catch(e){if(epoch===wsEpoch&&wb===old&&!dirty()){wsOffline=true;wsState=readable(e);renderSync();}return false;}
 finally{if(epoch===wsEpoch){wsChecking='';if(force)renderSync();}}
}
function pullBlocked(){
 const active=document.activeElement;
 return !wb||!wsUser||document.body.classList.contains('firebase-locked')||$('drawer').classList.contains('open')||
   !!document.querySelector('dialog[open]')||!!active?.matches(pullExcluded)||rawDirty||reviewDraftPending||!!inlineEditor||
   view==='inbox'&&document.activeElement===$('quickCaptureText');
}
function pullSync(){
 if(pullSyncJob)return pullSyncJob;
 if(pullBlocked())return Promise.resolve('Chiudi la modifica in corso prima di sincronizzare.');
 const job=syncFromPull();
 pullSyncJob=job;
 const clear=()=>{if(pullSyncJob===job)pullSyncJob=null;};job.then(clear,clear);
 return job;
}
async function syncFromPull(){
 const uid=wsUser?.uid,epoch=wsEpoch;
 const active=()=>uid&&wsUser?.uid===uid&&epoch===wsEpoch;
 const report=(message,error=false)=>{if(active()&&error)status(message,true);return message;};
 if(navigator.onLine===false)return report('Non sei connesso. Le modifiche locali restano sul dispositivo.',true);
 try{
  // Resolve any existing transaction instead of starting another that races it.
  if(wsSaveJob)await wsSaveJob;
  if(wsCheckJob)await wsCheckJob;
  if(!active()||pullBlocked())return 'Sincronizzazione interrotta.';
  if(!wsConflict&&dirty())await sendFirebaseDraft();
  if(!active()||pullBlocked())return 'Sincronizzazione interrotta.';
  const workspaceOk=!wsConflict&&!dirty()&&await checkFirebase(true)===true;
  if(!active())return 'Sincronizzazione interrotta.';
  const routinesOk=await routineFeature.refresh(true)===true;
  if(!active())return 'Sincronizzazione interrotta.';
  if(wsConflict)return report('Conflitto tra dispositivi: la bozza non è stata sovrascritta. Apri la nuvola per risolverlo.',true);
  if(!workspaceOk)return report(wsState||'Firebase non ha confermato il salvataggio. La bozza resta sul dispositivo.',true);
  if(!routinesOk)return report('Progetti aggiornati. Non ho potuto confermare la sincronizzazione delle routine.',true);
  status('');return 'Sincronizzazione completata.';
 }catch(e){return report(readable(e),true);}
}
attachPullSync({top:()=>scrollY<=1,blocked:pullBlocked,anchor:()=>document.querySelector('.topbar'),refresh:pullSync});
document.documentElement.removeAttribute('data-app-pull-sync');
window.addEventListener('message',async e=>{
 if(e.origin!==location.origin||e.source!==calendarFrame?.contentWindow||view!=='calendar'||e.data?.type!=='jos-calendar-pull-sync'||!Number.isSafeInteger(e.data.id))return;
 const result=await pullSync();
 if(e.source===calendarFrame?.contentWindow)e.source.postMessage({type:'jos-calendar-pull-result',id:e.data.id,result},location.origin);
});
window.addEventListener('beforeunload',e=>{if(dirty()||reviewDraftPending||inlineEditor?.dirty()||[...document.querySelectorAll('dialog[open]')].some(d=>d.isDirty?.())||view==='inbox'&&captureValue().trim()){keepFirebaseDraft();e.preventDefault();e.returnValue='';}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}};
if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',import.meta.url),{type:'module'}).catch(()=>{});
setInterval(checkFirebase,12000);
setInterval(()=>{if(view==='home'&&wb&&!document.hidden&&agendaCache?.key?.split('|')[1]!==String(dayBounds()[0]))renderTodayAgenda(parse(text));},60000);
window.addEventListener('focus',()=>{checkFirebase();if(view==='home'&&wb)renderTodayAgenda(parse(text));});
window.addEventListener('online',()=>{renderSync();checkFirebase();});
window.addEventListener('offline',()=>renderSync());
const sharedId=location.hash.match(/^#inbox\/\?share=([a-z0-9-]+)$/)?.[1];
let sharedStarted=false;
async function activateShare(){
 if(!wb||!sharedId||sharedStarted)return;sharedStarted=true;
 if(sharedId==='errore'){status('Condivisione non salvata. Riapri la risorsa o incolla il testo in Inbox.',true);return;}
 try{const value=await takeShared(sharedId);if(value&&view==='inbox'){$('captureText').value=[$('captureText').value,value].filter(Boolean).join('\n');saveCaptureDraft();focusCapture();}else if(value)storeCapture(value);}
 catch{status('Condivisione non disponibile. Incolla il testo in Inbox.',true);}
}
navigate(...readRoute(),true,'replace');
const resizeWritingEditor=()=>document.documentElement.style.setProperty('--writing-height',Math.round(window.visualViewport?.height||innerHeight)+'px');
window.visualViewport?.addEventListener('resize',resizeWritingEditor);window.addEventListener('resize',resizeWritingEditor);resizeWritingEditor();
