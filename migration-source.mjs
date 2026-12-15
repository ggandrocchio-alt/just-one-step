const FORMAT='just-one-step-migration-source';
const LIMIT=2_097_152;
const LOCAL=Object.freeze({
  inbox:'jos-inbox-v2', someday:'jos-someday-v1', references:'jos-references-v1',
  moved:'jos-moved-v1', calendars:'jos-local-calendars-v1',
  calendarZoom:'timeline.zoom', hiddenCalendars:'timeline.hidden', driveId:'jos-file-v1'
});
const text=(v,max=LIMIT)=>typeof v==='string'&&v.length<=max&&!v.includes('\0')?v:null;
const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k)?o[k]:undefined;
const warn=(items,s)=>items.push(s);
function raw(storage,key,warnings,label){
  try {return storage?storage.getItem(key):null;} catch {warn(warnings,'Impossibile leggere '+label+'.');return null;}
}
function json(storage,key,warnings,label){
  const value=raw(storage,key,warnings,label);
  if(value===null)return null;
  try{return JSON.parse(value);}catch{warn(warnings,'Dati non leggibili: '+label+'.');return null;}
}
function list(value,warnings,label){
  if(value===null||value===undefined)return [];
  if(!Array.isArray(value)){warn(warnings,'Formato inatteso: '+label+'.');return [];}
  const rows=value.filter(v=>text(v)!==null&&v.trim());
  if(rows.length!==value.length)warn(warnings,'Voci non valide da controllare: '+label+'.');
  return rows;
}
function calendars(value,warnings){
  if(value==null)return [];
  if(!Array.isArray(value)){warn(warnings,'Formato inatteso: calendari locali.');return [];}
  const result=[];
  for(const entry of value){
    if(!entry||!text(own(entry,'name'),500)||!Array.isArray(own(entry,'events'))){
      warn(warnings,'Calendario locale incompleto.');continue;
    }
    const events=[];
    for(const row of entry.events){
      if(!Array.isArray(row)||row.length!==4||text(row[0],16384)===null||!Number.isFinite(row[1])||
          !Number.isFinite(row[2])||row[2]<=row[1]||typeof row[3]!=='boolean'){
        warn(warnings,'Evento locale con formato non riconosciuto.');continue;
      }
      events.push(row.slice());
    }
    result.push({name:entry.name, events, ignored:Number.isSafeInteger(entry.ignored)?entry.ignored:0});
  }
  return result;
}
function projectState({appState,localStorage,sessionStorage,warnings}){
  if(appState?.connected){
    const baseMarkdown=text(appState.baseMarkdown);
    const draftMarkdown=text(appState.draftMarkdown);
    const incomingMarkdown=text(appState.incomingMarkdown);
    if(baseMarkdown===null||draftMarkdown===null){
      warn(warnings,'Bozza o base Drive non leggibile. Scarica anche il Markdown prima di migrare.');
    }
    if(appState.incomingMarkdown!=null&&incomingMarkdown===null)warn(warnings,'Versione Drive in conflitto non leggibile.');
    if(appState.rawDirty)warn(warnings,'Bozza Markdown non applicata: conservata, ma va verificata prima dell’importazione.');
    if(incomingMarkdown!==null)warn(warnings,'Conflitto Drive presente: confronta base, bozza e versione ricevuta prima dell’importazione.');
    return {baseMarkdown,draftMarkdown,incomingMarkdown,rawDirty:appState.rawDirty===true};
  }
  const id=raw(localStorage,LOCAL.driveId,warnings,'collegamento Drive');
  if(id&&/^[\w-]{1,250}$/.test(id)){
    const state=json(sessionStorage,'jos-draft-v2:'+id,warnings,'bozza della scheda');
    if(state&&own(state,'base')?.id===id){
      const baseMarkdown=text(own(state.base,'text')),draftMarkdown=text(own(state,'text'));
      if(baseMarkdown!==null&&draftMarkdown!==null){
        const rawDirty=own(state,'rawDirty')===true;
        warn(warnings,'Inclusa una bozza della scheda; confrontala con l’ultima versione Drive.');
        if(rawDirty)warn(warnings,'Bozza Markdown non applicata: conservata, ma va verificata prima dell’importazione.');
        return {baseMarkdown,draftMarkdown,incomingMarkdown:null,rawDirty};
      }
      warn(warnings,'Bozza Drive incompleta: usa il download Markdown dell’app.');
    }
  }
  warn(warnings,'Nessuna copia dei progetti in questa istantanea: integra il file Markdown originale da Drive separatamente.');
  return null;
}
function shares(value,warnings){
  if(!Array.isArray(value))return [];
  const out=[];
  for(const row of value){
    const id=text(own(row,'id'),80), body=text(own(row,'text'),16000), created=own(row,'created');
    if(id===null||body===null||!Number.isSafeInteger(created))warn(warnings,'Una condivisione in attesa non ha il formato atteso.');
    else out.push({id,text:body,created});
  }
  return out;
}
export function createSnapshot({localStorage:loc,sessionStorage:session,appState=null,pendingShares=[],
  includeLocalCalendars=false,createdAt=new Date().toISOString(),readWarnings=[]}={}){
  const warnings=[...readWarnings];
  const get=(key,label)=>list(json(loc,key,warnings,label),warnings,label);
  const projects=projectState({appState,localStorage:loc,sessionStorage:session,warnings});
  if(appState?.hasUncommittedEditor)warn(warnings,'Prima di migrare, chiudi o salva gli editor di progetto ancora aperti: il testo temporaneo non fa parte delle liste salvate.');
  const rawZoom=raw(loc,LOCAL.calendarZoom,warnings,'zoom calendario');
  const zoom=rawZoom!==null&&Number.isFinite(Number(rawZoom))?Number(rawZoom):null;
  return {format:FORMAT,version:1,source:'web',createdAt,projects,
    local:{inbox:get(LOCAL.inbox,'Inbox'),someday:get(LOCAL.someday,'Prima o poi, forse'),
      references:get(LOCAL.references,'Riferimenti'),
      calendars:includeLocalCalendars?calendars(json(loc,LOCAL.calendars,warnings,'calendari locali'),warnings):[],
      preferences:{calendarZoom:zoom,hiddenCalendars:get(LOCAL.hiddenCalendars,'Calendari nascosti')}},
    recovery:{movedCaptures:get(LOCAL.moved,'Catture spostate (copie di recupero)'),pendingShares:shares(pendingShares,warnings),
      demoMarkdown:appState?.connected?null:text(appState?.demoMarkdown),captureDraft:text(appState?.captureDraft,16000)},
    warnings};
}
export function snapshotCounts(s){
  const l=s.local,r=s.recovery;
  return {inbox:l.inbox.length,someday:l.someday.length,references:l.references.length,calendars:l.calendars.length,
    calendarEvents:l.calendars.reduce((sum,c)=>sum+c.events.length,0),
    recoveredCaptures:r.movedCaptures.length,pendingShares:r.pendingShares.length,hasProjects:!!s.projects};
}
export async function readPendingShares(dbFactory,clock=Date.now){
  const name='jos-shared-captures-v1';
  if(typeof dbFactory?.databases!=='function')return {rows:[],warning:'Condivisioni in attesa non verificabili qui; riapri e salva eventuali condivisioni prima di migrare.'};
  try{
    if(!(await dbFactory.databases()).some(x=>x.name===name))return {rows:[]};
    return await new Promise((ok,fail)=>{
      const open=dbFactory.open(name);
      open.onupgradeneeded=()=>open.transaction.abort(); // Do not create a missing database.
      open.onerror=()=>fail(open.error);
      open.onblocked=()=>fail(new Error('database busy'));
      open.onsuccess=()=>{
        const db=open.result, rows=[];
        try{
          const tx=db.transaction('captures','readonly');
          const req=tx.objectStore('captures').openCursor();
          req.onsuccess=()=>{
            const cur=req.result;if(!cur)return;
            if(cur.value?.created>clock()-86400000)rows.push({id:cur.key,text:cur.value.text,created:cur.value.created});
            cur.continue();
          };
          tx.oncomplete=()=>{db.close();ok({rows});};
          tx.onerror=tx.onabort=()=>{db.close();fail(tx.error);};
        }catch(e){db.close();fail(e);}
      };
    });
  }catch{return {rows:[],warning:'Condivisioni in attesa non leggibili; riaprile e salvale prima di migrare.'};}
}
export async function readBrowserSnapshot(win,{appState=null,includeLocalCalendars=false}={}){
  const errors=[];
  const storage=name=>{try{return win[name];}catch{errors.push('Memoria del browser non disponibile: '+name+'.');return null;}};
  const pending=await readPendingShares(storage('indexedDB'));
  if(pending.warning)errors.push(pending.warning);
  return createSnapshot({localStorage:storage('localStorage'),sessionStorage:storage('sessionStorage'),
    pendingShares:pending.rows,appState,includeLocalCalendars,readWarnings:errors});
}

