import {definitionRecord,definitionWrite,occurrenceRecord,occurrenceWrite} from './routine-contract.mjs';
// Existing Firebase Authentication user signs every request; Firestore Rules still authorize it.
const database='projects/just-one-step-test/databases/(default)';
const documents=database+'/documents';
const root='https://firestore.googleapis.com/v1/'+documents;
const fieldValue=value=>{
  if(value===null)return {nullValue:null};
  if(typeof value==='string')return {stringValue:value};
  if(typeof value==='boolean')return {booleanValue:value};
  if(Number.isSafeInteger(value))return {integerValue:String(value)};
  if(Array.isArray(value))return {arrayValue:{values:value.map(fieldValue)}};
  if(value&&typeof value==='object')return {mapValue:{fields:fields(value)}};
  throw Error('Campo routine non valido.');
};
const fields=data=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,fieldValue(v)]));
const takeField=value=>{
  if(Object.hasOwn(value,'nullValue'))return null;
  if(Object.hasOwn(value,'stringValue'))return value.stringValue;
  if(Object.hasOwn(value,'booleanValue'))return value.booleanValue;
  if(Object.hasOwn(value,'integerValue')){const n=Number(value.integerValue);if(Number.isSafeInteger(n))return n;}
  if(value.arrayValue)return (value.arrayValue.values||[]).map(takeField);
  if(value.mapValue)return takeFields(value.mapValue.fields||{});
  throw Error('Risposta Firebase non valida.');
};
const takeFields=values=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,takeField(v)]));
const identifier=(s,max=150)=>{
  if(typeof s!=='string'||s.length>max||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Identificativo non valido.');
  return s;
};
const collection={plan:'routineDefinitions',entry:'routineOccurrences'};
const rev=data=>{if(data.v!==1||!Number.isSafeInteger(data.rev)||data.rev<1)throw Error('Versione routine non valida.');return data.rev;};
function unpack(doc,name,type){
  if(!doc||typeof doc.name!=='string'||!doc.name.startsWith(documents+'/'+name+'/')||!doc.fields||typeof doc.updateTime!=='string')throw Error('Documento routine non valido.');
  const data=takeFields(doc.fields),record=type==='plan'?definitionRecord(data):occurrenceRecord(data);
  if(doc.name!==documents+'/'+name+'/'+record.id)throw Error('Identità del documento routine non corrispondente.');
  return {data:{...record,v:1,rev:rev(data)},updateTime:doc.updateTime};
}
const knownConflicts=new Set(['ABORTED','FAILED_PRECONDITION','ALREADY_EXISTS','NOT_FOUND']);
const fieldFilter=(fieldPath,op,value)=>({fieldFilter:{field:{fieldPath},op,value:fieldValue(value)}});
export function createRoutineTransport({getUser,shouldRefresh=()=>true,request=fetch}){
  let writeCounter=0;
  async function call(uid,url,{body,signal,allowMissing=false}={}){
    const user=getUser();
    if(!user||user.uid!==uid)throw Error('Accedi di nuovo per usare le routine.');
    const token=await user.getIdToken();
    if(getUser()?.uid!==uid||signal?.aborted)throw new DOMException('Accesso cambiato.','AbortError');
    const reply=await request(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',signal});
    if(getUser()?.uid!==uid||signal?.aborted)throw new DOMException('Accesso cambiato.','AbortError');
    if(allowMissing&&reply.status===404)return null;
    const data=await reply.json();
    if(!reply.ok){
      const code=data?.error?.status||'UNKNOWN';
      const text=code==='PERMISSION_DENIED'?'La sincronizzazione di routine e azioni non è ancora abilitata per questo account.':
        reply.status===401?'Rinnova l’accesso Google.':knownConflicts.has(code)?'Questo elemento è cambiato su un altro dispositivo. Ricarica e riprova.':'Firebase non è raggiungibile. Riprova.';
      throw Object.assign(Error(text),{code});
    }
    return data;
  }
  async function query(uid,type,{limit=200,where,orderBy,signal}={}){
    const parent='users/'+identifier(uid,128), name=collection[type];
    const structuredQuery={from:[{collectionId:name}],limit,...(where?{where}:{}),...(orderBy?{orderBy}:{})};
    const rows=await call(uid,root+'/'+parent+':runQuery',{body:{structuredQuery},signal});
    if(!Array.isArray(rows))throw Error('Risposta Firebase non valida.');
    return rows.filter(r=>r.document).map(r=>unpack(r.document,parent+'/'+name,type).data);
  }
  async function refresh(uid,signal){
    const [plans,active,recent]=await Promise.all([
      query(uid,'plan',{limit:201,signal}),
      query(uid,'entry',{limit:501,where:fieldFilter('status','EQUAL','active'),signal}),
      query(uid,'entry',{limit:120,orderBy:[{field:{fieldPath:'dueAt'},direction:'DESCENDING'}],signal})
    ]);
    if(plans.length>200||active.length>500)throw Error('Troppe routine o occorrenze attive per questa versione.');
    const latest=new Map();for(const o of [...recent,...active])if(!latest.has(o.id)||latest.get(o.id).rev<o.rev)latest.set(o.id,o);
    return {plans,occurrences:[...latest.values()]};
  }
  function watch(uid,onRead,onError){
    const lifetime=new AbortController();let pending=null,checked=0;
    const read=(force=false)=>{
      if(pending)return pending;
      if(lifetime.signal.aborted||(!force&&(document.hidden||!shouldRefresh())))return Promise.resolve(false);
      checked=Date.now();const writing=writeCounter;
      const job=(async()=>{
        try{
          const data=await refresh(uid,lifetime.signal);
          if(lifetime.signal.aborted||writing!==writeCounter)return false;
          onRead(data);return true;
        }catch(e){if(!lifetime.signal.aborted&&e.name!=='AbortError')onError(e);return false;}
      })();
      pending=job;
      const clear=()=>{if(pending===job)pending=null;};job.then(clear,clear);
      return job;
    };
    void read(true);
    const tick=setInterval(()=>void read(),5*60*1000);
    const visible=()=>{if(!document.hidden&&Date.now()-checked>60000)void read();};
    window.addEventListener('focus',visible);window.addEventListener('online',visible);document.addEventListener('visibilitychange',visible);
    const stop=()=>{lifetime.abort();clearInterval(tick);window.removeEventListener('focus',visible);window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible);};
    return Object.assign(stop,{refresh:async(force=false)=>{
      if(!force&&Date.now()-checked<=45000)return false;
      if(force&&pending){if(await pending===true)return true;if(lifetime.signal.aborted)return false;}
      return read(true);
    }});
  }
  async function commit(uid,type,proposal,compute){
    const userPath='users/'+identifier(uid,128)+'/'+collection[type], name=userPath+'/'+identifier(proposal.id,type==='plan'?80:150);
    let attempt;
    for(attempt=0;attempt<(type==='plan'?2:4);attempt++){
      const before=await call(uid,root+'/'+name,{allowMissing:true});
      const previous=before?unpack(before,userPath,type):null;
      let next;
      try{next=compute(previous?.data||null);}
      catch(e){if(e.code==='stale-definition')throw Object.assign(Error('Questo elemento è cambiato su un altro dispositivo. Ricarica e riprova.'),{code:e.code});throw e;}
      if(!next)return previous.data;
      // updateTime prevents two clients with the same revision from overwriting one another.
      const currentDocument=previous?{updateTime:previous.updateTime}:{exists:false};
      try{
        ++writeCounter;
        await call(uid,root+':commit',{body:{writes:[{update:{name:documents+'/'+name,fields:fields(next)},currentDocument}]}});
        ++writeCounter;
        return next;
      }catch(e){++writeCounter;if(!knownConflicts.has(e.code))throw e;}
    }
    throw Error('Aggiornamento concorrente. Riprova tra poco.');
  }
  function range(uid,from,to){
    return query(uid,'entry',{limit:1800,where:{compositeFilter:{op:'AND',filters:[fieldFilter('dueAt','GREATER_THAN_OR_EQUAL',from),fieldFilter('dueAt','LESS_THAN',to)]}},
      orderBy:[{field:{fieldPath:'dueAt'},direction:'ASCENDING'}]});
  }
  return {watch,range,
    definition:(uid,proposal,expectedRev)=>commit(uid,'plan',proposal,current=>definitionWrite(current,proposal,expectedRev)),
    occurrence:(uid,proposal)=>commit(uid,'entry',proposal,current=>occurrenceWrite(current,proposal))
  };
}
