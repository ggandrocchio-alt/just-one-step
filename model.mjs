export const marker='<!-- gtddemo-reflection:start -->';
export const fold=v=>v.trim().replace(/\\([!-\/:-@\[-`{-~])/g,'$1').normalize('NFC').toLowerCase();
const simple=v=>v.length<=500&&!/[\r\n\0]/.test(v)&&!/^\[[ xX]\]|^\[.*\]\(.*\)$/.test(v)&&fold(v)!=='azioni singole';
export const demo='# Lista Progetti\n\n- TEST · Gita in famiglia\n\n---\n'+marker+'\n# Lista Progetti - Reflection\n<!-- gtddemo-import:gabos-v1 -->\n<!-- gtddemo-reflection:v1 -->\n\n## TEST · Gita in famiglia\n\nEnd: Meta e data confermate; trasporto deciso.\nNota: Esempio locale. Non è collegato a Google Drive.\n\n- [ ] Controllare il meteo\n- [ ] Verificare gli orari dei treni\n';
export function parse(text){
  const lf=text.includes('\r\n')?'\r\n':'\n', lines=text.split(/\r?\n/);
  const split=lines.findIndex(l=>l.trim()===marker);
  if(text.includes('\0')||text.length>2*1024*1024||split<1||!/^---[ \t]*$/.test(lines[split-1])||lines.filter(l=>l.trim()===marker).length!==1)throw Error('Scegli il Markdown con indice e sezione Reflection di Just One Step.');
  const body=lines.slice(split+1).join('\n');
  if(!body.startsWith('# ')||!body.includes('<!-- gtddemo-reflection:v1 -->')||!body.includes('<!-- gtddemo-import:gabos-v1 -->'))throw Error('Intestazione Reflection non valida.');
  const index=[];const keys=new Set();let heading=false;
  for(let i=0;i<split-1;i++){
    const l=i===0?lines[i].replace(/^\uFEFF/,''):lines[i];
    if(!l.trim())continue;
    if(!heading&&!index.length&&l==='# Lista Progetti'){heading=true;continue;}
    const m=l.match(/^[-*+] (.+?)\s*$/);
    if(!m||!m[1].trim()||!simple(m[1].trim()))throw Error('Usa solo titoli semplici con un punto elenco per riga nell’indice.');
    const name=m[1].trim(), k=fold(name);
    if(keys.has(k))throw Error('Titolo duplicato nell’indice: '+name);
    index.push({name,idx:i});keys.add(k);
  }
  const sections=new Map(), headers=[];
  let curr=null, fenced=false, footer=lines.length;
  for(let i=split+1;i<lines.length;i++){
    const l=lines[i];
    if(!fenced&&/^### (?:Da chiarire|Prima o poi|Riferimenti|Archivio delle schede originali)[ \t]*$/.test(l)){footer=i;if(curr)curr.to=i;break;}
    if(/^\s*(?:\x60{3}|~{3})/.test(l)){fenced=!fenced;continue}if(fenced)continue;
    const h=l.match(/^##\s+(.+?)\s*$/);
    if(h){if(curr)curr.to=i;curr={name:h[1],from:i,to:lines.length,ends:[],notes:[],actions:[],emblem:"",areas:[],dates:[],closed:false};headers.push(curr);const k=fold(h[1]);if(!sections.has(k))sections.set(k,curr);else throw Error('Titolo duplicato in Reflection: '+h[1]);continue;}
    if(/^#\s/.test(l)){if(curr)curr.to=i;curr=null;continue;} if(!curr)continue;
    if(/^End:/.test(l))curr.ends.push(i);
    if(/^(Nota\+?|Esito):/.test(l))curr.notes.push(i);
    const discussion=discussPerson(' '+l);
    if(l.startsWith('<!-- gtddemo:discuss-with=')&&discussion&&!curr.discussion)curr.discussion={i,name:discussion};
    if(l.trim()==='Stato: concluso')curr.closed=true;
    const delegation=l.match(/^Delega progetto: (.+)$/);
    if(delegation&&delegation[1].trim()&&!curr.delegation)curr.delegation={i,name:delegation[1].trim()};
    if(l.startsWith('Icona: '))curr.emblem=l.slice(7).trim();
    const area=l.match(/^Area: (#[a-f\d]{6}) (.+)$/i);if(area)curr.areas.push({i,color:area[1],name:area[2]});
    const date=l.match(/^Data progetto: (\d{4}-\d{2}-\d{2}) \| (.+)$/);
    if(date&&validDay(date[1])){const [title,suffix]=splitMeta(date[2]);curr.dates.push({i,date:date[1],title,suffix});}
    const a=l.match(/^(- \[)([ xX])(\] +)(.*)$/);
    if(a){const j=a[4].indexOf(' <!-- gtddemo:');curr.actions.push({i,done:a[2]!==' ',waiting:a[4].includes('<!-- gtddemo:delegato='),label:j<0?a[4]:a[4].slice(0,j),tag:j<0?'':a[4].slice(j),before:a[1],after:a[3]});}
  }
  const projects=index.map(p=>{const s=sections.get(fold(p.name));return {areas:[],dates:[],actions:[],notes:[],...s,...p,end:s?.ends.length?lines[s.ends[0]].slice(4).trim():'',next:s&&!s.closed?s.actions.find(a=>!a.done&&!a.waiting):null};});
  const insertion=Math.min(footer,lines.at(-1)===''?lines.length-1:lines.length);
  return {lines,lf,split,projects,sections,insertion,solo:sections.get("azioni singole")};
}
export function lineEdit(text,i,value){
  const p=parse(text);p.lines[i]=value;return p.lines.join(p.lf);
}
export function addProject(text,name,end='',next=''){
  const p=parse(text);name=name.trim();end=end.trim();next=next.trim();
  if(!name||!simple(name))throw Error('Inserisci il nome del progetto.');
  if(/[\r\n\0]/.test(end+next))throw Error('Usa una sola riga per End e Next.');
  if(p.projects.some(x=>fold(x.name)===fold(name))||p.sections.has(fold(name)))throw Error('Esiste già un progetto con questo nome.');
  const section=['','## '+name,''];
  if(end)section.push('End: '+end,'');
  if(next)section.push('- [ ] '+next,'');
  p.lines.splice(p.insertion,0,...section);
  const at=p.lines.findIndex((l,i)=>i<p.split&&/^[-*+] /.test(l));
  const divider=p.lines.findIndex((l,i)=>i<p.split&&l.trim()==='---');
  p.lines.splice(at>=0?at:divider>=0?divider:p.split,0,'- '+name);
  return p.lines.join(p.lf);
}
export function addEnd(text,p,value){
  const doc=parse(text);
  if(p.ends?.length)doc.lines[p.ends[0]]='End: '+value;
  else if(p.from!=null)doc.lines.splice(p.from+1,0,'','End: '+value);
  else throw Error('Aggiungi prima una scheda Reflection dal Markdown.');
  return doc.lines.join(doc.lf);
}
export function reorderProject(text,from,to,after){
  const q=parse(text), active=q.projects.filter(p=>!p.closed), a=active.findIndex(p=>p.name===from), b=active.findIndex(p=>p.name===to);
  if(a<0||b<0||a===b)return text;
  const labels=active.map(p=>q.lines[p.idx]);labels.splice(after==null?b:b-(a<b?1:0)+(after?1:0),0,labels.splice(a,1)[0]);
  active.forEach((p,i)=>{q.lines[p.idx]=labels[i]});return q.lines.join(q.lf);
}
const noteRef=/ <!-- gtddemo:allegati=([^<>\r\n]+) -->$/;
export function notesText(q,p){return (p.notes||[]).map(i=>q.lines[i].replace(/^(?:Nota\+?|Esito): ?/,'')).filter(l=>!(l.startsWith('Allegati dalla cattura ')&&noteRef.test(l))).map(l=>l.replace(noteRef,'')).join('\n');}
export function changeNotes(text,name,notes){
  const q=parse(text), p=q.projects.find(x=>x.name===name);
  if(p?.from==null)throw Error('Scheda Reflection non disponibile.');
  const at=p.notes[0]??p.from+1;
  const refs=new Set(p.notes.map(i=>q.lines[i].match(noteRef)?.[1]).filter(Boolean));
  for(const i of [...p.notes].reverse())q.lines.splice(i,1);
  const visible=notes.trim().replaceAll('<!-- gtddemo:allegati=','‹!-- gtddemo:allegati=');
  const body=visible?visible.split(/\r?\n/).map((l,i)=>(i?'Nota+: ':'Nota: ')+l):[];
  for(const id of refs)body.push('Nota: Allegati dalla cattura <!-- gtddemo:allegati='+id+' -->');
  q.lines.splice(at,0,...body);
  return q.lines.join(q.lf);
}
export function modifyAction(text,name,index,op,value=''){
  const q=parse(text),p=projectOf(q,name), a=p?.actions?.find(x=>x.i===index);
  if(!a)throw Error('Azione non più disponibile.');
  const items=p.actions.filter(a=>!a.done&&!a.waiting);
  const assertActive=()=>{if(a.done||a.waiting)throw Error('Le azioni fatte o in attesa non si possono spostare.');};
  const action=(b,tag=b.tag)=>b.before+(b.done?'x':' ')+b.after+b.label+tag;
  if(op==='label'){const label=oneLine(value);if(!label)throw Error('Il testo dell’azione non può essere vuoto.');q.lines[a.i]=action({...a,label});}
  else if(op==='details'){
    const label=oneLine(value?.title??a.label);if(!label)throw Error('Il testo dell’azione non può essere vuoto.');
    q.lines[a.i]=action({...a,label},gtdMetadata(a.tag,value));
  }
  else if(op==='done')q.lines[a.i]=action({...a,done:!a.done});
  else if(op==='remove')q.lines.splice(a.i,1);
  else if(op==='tasks'||op==='calendar'){
    const bare=stripDiscussion(a.tag);
    const kinds=(bare.match(actionHandoffMark)?.[1]||'').split('+');
    if(!kinds.includes(op))kinds.push(op);
    const flag=kinds.includes('tasks')?(kinds.includes('calendar')?'tasks+calendar':'tasks'):'calendar';
    q.lines[a.i]=action(a,bare.replace(actionHandoffMark,'')+discussionTag(discussPerson(a.tag))+' <!-- gtddemo:'+flag+' -->');
  }
  else if(op==='wait'||op==='resume'){
    const tag=a.tag.replace(/ <!-- gtddemo:delegato=.*? -->/g,'');
    const details=tag.match(metadataDetail)?.[0]||'';
    const who=value.trim().replace(/-->/g,'→').replace(/\s*\n\s*/g,' ');
    q.lines[a.i]=action(a,details+(op==='wait'?' <!-- gtddemo:delegato='+(who||'In attesa')+' -->':'')+tag.replace(metadataDetail,''));
  } else {
    assertActive();
    const from=items.indexOf(a);
    const to=op==='next'?0:op==='move-step'?(value===1||value===-1?from+value:-1):items.findIndex(b=>b.i===(value?.index??value));
    if(to<0||to>=items.length||from===to)return text;
    const values=items.map(b=>q.lines[b.i]);values.splice(typeof value?.after!=='boolean'?to:to-(from<to?1:0)+(value.after?1:0),0,values.splice(from,1)[0]);
    items.forEach((b,i)=>{q.lines[b.i]=values[i]});
  }
  return q.lines.join(q.lf);
}
export function ensureReflection(text,name){
  const q=parse(text),p=projectOf(q,name);
  if(!p&&name!==SOLO)throw Error('Progetto non disponibile.');
  if(p?.from!=null)return text;
  q.lines.splice(q.insertion,0,'','## '+name,'');return q.lines.join(q.lf);
}
export function appendAction(text,name,label,details={}){
  label=oneLine(label);
  if(!label)throw Error('Scrivi la nuova azione.');
  const q=parse(ensureReflection(text,name)),p=q.projects.find(x=>x.name===name);
  const at=p.actions.length?p.actions.at(-1).i+1:p.from+1;
  q.lines.splice(at,0,'- [ ] '+label+gtdMetadata('',details));return q.lines.join(q.lf);
}
export function setEnd(text,name,value){
  text=ensureReflection(text,name);
  return addEnd(text,parse(text).projects.find(x=>x.name===name),value.trim().replace(/\s*\n\s*/g,' '));
}
export function closeProject(text,name){
  const q=parse(text),p=q.projects.find(x=>x.name===name);
  if(p?.from==null)throw Error('Scheda Reflection non disponibile.');
  if(p.closed){
    for(let i=p.to-1;i>p.from;i--)if(q.lines[i].trim()==='Stato: concluso')q.lines.splice(i,1);
  }else{
    if(!p.end)throw Error('Prima definisci End.');
    if(p.actions.some(a=>!a.done))throw Error('Ci sono ancora azioni aperte o in attesa.');
    q.lines.splice(p.from+1,0,'','Stato: concluso','');
  }
  return q.lines.join(q.lf);
}

export const SOLO='Azioni singole';
export const oneLine=s=>String(s??'').trim().replace(/\s+/gu,' ').replaceAll('<!-- gtddemo:','‹!-- gtddemo:').slice(0,500);
const join=q=>q.lines.join(q.lf);
const projectOf=(q,name)=>name===SOLO?q.solo:q.projects.find(p=>p.name===name);
export const matches=(query,...values)=>String(query).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().split(/\s+/).every(word=>values.join(' ').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().includes(word));
const splitMeta=s=>{const i=s.indexOf(' <!-- gtddemo:');return i<0?[s,'']:[s.slice(0,i),s.slice(i)];};
export function validDay(s){
  if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s)||s.startsWith('0000'))return false;
  const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;
}
export function renameProject(text,name,title){
  const q=parse(ensureReflection(text,name)),p=projectOf(q,name);
  title=oneLine(title);
  if(!title||!simple(title)||q.projects.some(x=>x.name!==name&&fold(x.name)===fold(title))||
      q.sections.has(fold(title))&&fold(title)!==fold(name))throw Error('Scegli un nome nuovo e non riservato.');
  q.lines[p.idx]=q.lines[p.idx].slice(0,2)+title;q.lines[p.from]='## '+title;return join(q);
}
export function removeProject(text,name){
  const q=parse(text),p=q.projects.find(x=>x.name===name);if(!p)throw Error('Progetto non disponibile.');
  if(p.from!=null)q.lines.splice(p.from,p.to-p.from);
  q.lines.splice(p.idx,1);return join(q);
}
export function setEmblem(text,name,glyph,valid){
  if(glyph&&(!valid?.has(glyph)||glyph.length>48))throw Error('Scegli una singola emoji dal catalogo.');
  const q=parse(ensureReflection(text,name)),p=projectOf(q,name);
  for(let i=p.to-1;i>p.from;i--)if(/^Icona: /.test(q.lines[i]))q.lines.splice(i,1);
  if(glyph)q.lines.splice(p.from+1,0,'','Icona: '+glyph);return join(q);
}
export function appendSingle(text,label,details={}){
  label=oneLine(label);if(!label)throw Error('Scrivi la nuova azione.');
  const q=parse(text),p=q.solo;
  const row='- [ ] '+label+gtdMetadata('',details);
  if(!p)q.lines.splice(q.insertion,0,'','## '+SOLO,'',row,'');
  else q.lines.splice(p.actions.at(-1)?.i+1||p.from+1,0,row);
  return join(q);
}
function rowText(text,name,index,field,next){
  const q=parse(ensureReflection(text,name)),p=projectOf(q,name),existing=p[field];
  if(index!=null&&!existing.some(x=>x.i===index))throw Error('Voce non più disponibile.');
  if(index==null&&next)q.lines.splice(p.from+1,0,next);
  else if(index!=null)q.lines.splice(index,1,...(next?[next]:[]));
  return join(q);
}
export function setProjectDelegation(text,name,delegate){
  const q=parse(text),p=q.projects.find(x=>x.name===name);
  if(!p||p.closed)throw Error('Puoi delegare solo un progetto aperto.');
  if(delegate===null){
    if(!p.delegation)return text;
    q.lines.splice(p.delegation.i,1);return join(q);
  }
  const who=oneLine(delegate);
  if(!who||who.length>120)throw Error('Inserisci un nome per la delega (massimo 120 caratteri).');
  if(p.from==null)return setProjectDelegation(ensureReflection(text,name),name,who);
  const line='Delega progetto: '+who;
  if(p.delegation)q.lines[p.delegation.i]=line;
  else q.lines.splice(p.from+1,0,line);
  return join(q);
}
export function projectAreaChoices(projects){
  const unique=new Map();
  // Prefer a live project when historical entries contain different colors.
  for(const p of [...projects.filter(p=>!p.closed),...projects.filter(p=>p.closed)]){
    for(const area of p.areas||[]){
      const key='area:'+area.name.trim().normalize('NFC').toLocaleLowerCase('it');
      if(!unique.has(key))unique.set(key,{name:area.name,color:area.color});
    }
  }
  return new Map([...unique].sort((a,b)=>a[1].name.localeCompare(b[1].name,'it')));
}
export function setArea(text,name,index,label,color){
  label=oneLine(label);if(!label||label.length>48||!/^#[0-9a-f]{6}$/i.test(color))throw Error('Inserisci un nome e un colore validi.');
  const p=projectOf(parse(text),name);
  if(p?.areas.some(a=>a.i!==index&&matches(label,a.name)&&matches(a.name,label)))throw Error('Quest’area è già presente.');
  return rowText(text,name,index,'areas','Area: '+color.toUpperCase()+' '+label);
}
export const removeArea=(text,name,index)=>rowText(text,name,index,'areas',null);
export function setProjectDate(text,name,index,date,title,person){
  title=oneLine(title);if(!validDay(date)||!title)throw Error('Inserisci una data e un titolo validi.');
  const before=projectOf(parse(text),name)?.dates.find(d=>d.i===index);
  return rowText(text,name,index,'dates','Data progetto: '+date+' | '+title+(person===undefined?(before?.suffix||''):withDiscussion(before?.suffix||'',person)));
}
export const removeProjectDate=(text,name,index)=>rowText(text,name,index,'dates',null);
// A reserved date record embeds an interoperable schedule in the existing workspace.
// Older clients preserve the date and its encoded details when reserializing.
export const PROJECT_SCHEDULE_TITLE='Pianificazione progetto';
export function projectSchedule(p){
  for(const row of p?.dates||[]){
    if(row.title!==PROJECT_SCHEDULE_TITLE||Number(row.date.slice(0,4))<1970||Number(row.date.slice(0,4))>9998)continue;
    const match=decodeEntry(row.suffix).match(/^jos-project-schedule-v1\|([0-2]\d:[0-5]\d)\|(once|daily|weekly|monthly)\|([^|\r\n]+)$/);
    if(!match||!/^([01]\d|2[0-3]):[0-5]\d$/.test(match[1]))continue;
    try{new Intl.DateTimeFormat('it',{timeZone:match[3]});}catch{continue;}
    return {i:row.i,date:row.date,time:match[1],kind:match[2],zone:match[3],every:1,weekdays:0};
  }
  return null;
}
export function setProjectSchedule(text,name,schedule){
  const q=parse(text),p=q.projects.find(x=>x.name===name);
  if(!p||p.closed)throw Error('Scegli un progetto aperto.');
  const old=projectSchedule(p);
  if(!schedule)return old?removeProjectDate(text,name,old.i):text;
  const {date,time,kind,zone}=schedule;
  if(!validDay(date)||Number(date.slice(0,4))<1970||Number(date.slice(0,4))>9998||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!['once','daily','weekly','monthly'].includes(kind)||typeof zone!=='string'||!zone||zone.length>100||/[|\r\n]/.test(zone))throw Error('Pianificazione non valida.');
  new Intl.DateTimeFormat('it',{timeZone:zone});
  return rowText(text,name,old?.i,'dates','Data progetto: '+date+' | '+PROJECT_SCHEDULE_TITLE+encodeEntry('jos-project-schedule-v1|'+time+'|'+kind+'|'+zone));
}

export function noteEntries(q,p){
  const out=[];let current;
  for(const i of p.notes||[]){
    const line=q.lines[i],type=line.match(/^(Nota\+?|Esito): ?/)?.[1];
    if(type==='Nota+'&&current&&current.type!=='Esito'&&current.rows.at(-1)===i-1){
      current.rows.push(i);current.raw+='\n'+line.replace(/^Nota\+: ?/,'');continue;
    }
    current={i,rows:[i],raw:line.replace(/^(Nota\+?|Esito): ?/,''),type};out.push(current);
  }
  return out.map((n,k)=>{
    const clean=stripDiscussion(n.raw),attachment=clean.match(noteRef)?.[1]||'',value=clean.replace(noteRef,'');
    const heading=value.match(/^#### ([^\n]+)(?:\n|$)/);
    return {...n,attachment,person:discussPerson(n.raw),title:heading?.[1]||(n.type==='Esito'?'Descrizione':'Nota '+(k+1)),body:heading?value.slice(heading[0].length):value};
  });
}
export function saveNote(text,name,previous,title,body,person=previous?.person,newAttachment=''){
  const original=parse(text), old=projectOf(original,name);
  const oldEntry=previous&&old&&noteEntries(original,old).find(n=>n.i===previous.i&&n.raw===previous.raw);
  if(previous&&!oldEntry)throw Error('La nota è cambiata. Riaprila prima di salvarla.');
  const q=parse(ensureReflection(text,name)),p=projectOf(q,name);
  if(title!=null){
    title=oneLine(title);
    body=String(body).replace(/\r\n?/g,'\n').replaceAll('<!-- gtddemo:','‹!-- gtddemo:');
    if(!title||title.length>120||body.length>20000||body.includes('\0'))throw Error('Titolo o testo della nota non valido.');
  }
  const lines=title==null?[]:('#### '+title+(body?'\n'+body:'')+((oldEntry?.attachment||newAttachment)?' <!-- gtddemo:allegati='+(oldEntry?.attachment||newAttachment)+' -->':'')+discussionTag(person)).split('\n').map((l,i)=>(i?'Nota+: ':'Nota: ')+l);
  const at=oldEntry?.i??p.from+1;
  if(oldEntry)for(const i of [...oldEntry.rows].reverse())q.lines.splice(i,1);
  q.lines.splice(at,0,...lines);return join(q);
}
const actionHandoffMark=/ <!-- gtddemo:(tasks\+calendar|tasks|calendar) -->$/;
const metadataDetail=/ <!-- gtddemo:entry=([A-Za-z0-9_-]+) -->/;
function decodeEntry(suffix){
  const payload=suffix.match(metadataDetail)?.[1];if(!payload)return '';
  try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(payload.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));}catch{return '';}
}
function encodeEntry(raw){
  if(!raw)return '';
  const bytes=new TextEncoder().encode(raw);let binary='';
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return ' <!-- gtddemo:entry='+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')+' -->';
}
// Calendar date payload matches Android; standalone dates live in the existing
// Azioni singole Reflection block. No new document or project is created.
export function calendarDateDetails(row){
 const raw=decodeEntry(row?.suffix||''),first=raw.split('\n')[0];
 const mark=first.match(/^jos-calendar-date-v1\|([01]\d|2[0-3]):([0-5]\d)\|([^|\r\n]+)$/);
 let time='',zone='',clean=raw;
 if(mark){try{new Intl.DateTimeFormat('it',{timeZone:mark[3]});time=mark[1]+':'+mark[2];zone=mark[3];clean=raw.slice(first.length).replace(/^\n/,'');}catch{}}
 const attachment=clean.match(noteRef)?.[1]||'';
 clean=clean.replace(noteRef,'');
 const body=clean.replace(/^#### Dettagli(?:\n|$)/,'');
 return {time,zone,body,attachment,person:discussPerson(row?.suffix)};
}
export function setCalendarDate(text,name,index,{date,title,time='',zone='',body='',person='',attachment=''}){
 title=oneLine(title);if(!validDay(date)||!title)throw Error('Inserisci data e titolo validi.');
 if(time&&(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!zone||/[|\r\n]/.test(zone)))throw Error('Orario non valido.');
 if(time)new Intl.DateTimeFormat('it',{timeZone:zone});
 const before=projectOf(parse(text),name)?.dates.find(d=>d.i===index);
 if(index!=null&&!before)throw Error('Data non più disponibile.');
 const details=body.replace(/\r\n?/g,'\n').replaceAll('<!-- gtddemo:','‹!-- gtddemo:');
 if(details.length>20000||details.includes('\0'))throw Error('Dettagli troppo lunghi.');
 const ref=calendarDateDetails(before).attachment||attachment;
 const note=(details||ref?'#### Dettagli'+(details?'\n'+details:'')+(ref?' <!-- gtddemo:allegati='+ref+' -->':''):'');
 const raw=[time?'jos-calendar-date-v1|'+time+'|'+zone:'',note].filter(Boolean).join('\n');
 // Preserve unrelated legacy suffixes.
 const suffix=stripDiscussion(before?.suffix||'').replace(metadataDetail,'')+encodeEntry(raw)+discussionTag(person);
 return rowText(text,name,index,'dates','Data progetto: '+date+' | '+title+suffix);
}
export function convertInboxRecord(text,record,name,kind,fields={}){
 const original=stripDiscussion(record.text),person=discussPerson(record.text);
 const attachment=record.suffix?.match(/ <!-- gtddemo:allegati=([0-9a-f-]{36}) -->/i)?.[1]||'';
 const handoff=record.suffix?.match(/ <!-- gtddemo:(tasks\+calendar|tasks|calendar) -->/i)?.[1]||'';
 const title=oneLine(fields.title??original);
 if(!title)throw Error('Inserisci un titolo.');
 let body=String(fields.body??original);
 if(!body.includes(original))body=[body,'Testo originale della cattura:\n'+original].filter(Boolean).join('\n\n');
 if(validDay(record.date||''))body+='\n\nData di cattura: '+record.date;
 if(kind!=='action'&&handoff)body+='\n\nPassata a: '+handoff;
 if(kind==='note')return saveNote(text,name,null,title.slice(0,120),title.length>120?'Titolo originale: '+title+'\n'+body:body,person,attachment);
 if(kind==='date')return setCalendarDate(text,name,null,{date:fields.date,title,time:fields.time||'',zone:fields.zone||'',body,person,attachment});
 if(kind!=='action')throw Error('Tipo di voce non valido.');
 const draft=name===SOLO?appendSingle(text,title,{context:fields.context||'',description:body,person}):appendAction(text,name,title,{context:fields.context||'',description:body,person});
 const q=parse(draft),p=projectOf(q,name),a=p.actions.at(-1);
 const details=decodeEntry(a.tag)+(attachment?' <!-- gtddemo:allegati='+attachment+' -->':'');
 q.lines[a.i]=a.before+' '+a.after+a.label+encodeEntry(details)+a.tag.replace(metadataDetail,'')+(handoff?' <!-- gtddemo:'+handoff+' -->':'');
 return join(q);
}
export function convertEntry(text,name,kind,i,target,day=''){
  const q=parse(text),p=projectOf(q,name);
  if(!p||name===SOLO||p.closed||kind===target||!['action','note','date'].includes(target))throw Error('Conversione non disponibile.');
  let rows, title, raw='',attachment='',person='';
  if(kind==='action'){
    const a=p.actions.find(x=>x.i===i);if(!a)throw Error('Azione non più disponibile.');
    if(a.waiting&&!a.done)throw Error('Riporta l’azione tra quelle attive prima di convertirla.');
    rows=[i];title=a.label;raw=decodeEntry(a.tag);person=discussPerson(a.tag);
    const delegation=a.tag.match(/ <!-- gtddemo:delegato=(.*?) -->/)?.[1];
    const handoff=stripDiscussion(a.tag).match(/ <!-- gtddemo:(tasks\+calendar|tasks|calendar) -->$/)?.[1];
    const added=[a.done?'Azione originale: completata.':'',delegation?'Delega originale: '+delegation:'',handoff?'Passata a: '+handoff:''].filter(Boolean).join('\n');
    attachment=raw.match(noteRef)?.[1]||'';raw=raw.replace(noteRef,'');
    if(added)raw=[raw,added].filter(Boolean).join('\n\n');
  }else if(kind==='date'){
    const d=p.dates.find(x=>x.i===i);if(!d)throw Error('Data non più disponibile.');
    const dateInfo=calendarDateDetails(d);rows=[i];title=d.title;raw=dateInfo.body;person=dateInfo.person;
    attachment=dateInfo.attachment;
    const prefix='Data di progetto: '+d.date+(dateInfo.time?' '+dateInfo.time+' ('+dateInfo.zone+')':'');
    if(!raw.startsWith(prefix))raw=[prefix,raw].filter(Boolean).join('\n\n');
  }else{
    const n=noteEntries(q,p).find(x=>x.i===i);if(!n)throw Error('Nota non più disponibile.');
    rows=n.rows;title=n.title;raw=n.body;attachment=n.attachment;person=n.person;
  }
  title=oneLine(title);
  if(!title)throw Error('La voce non ha un titolo valido.');
  if(target==='date'&&!validDay(day))throw Error('Scegli una data valida.');
  const ref=attachment?' <!-- gtddemo:allegati='+attachment+' -->':'';
  const details=raw+ref;
  let output;
  if(target==='note'){
    if(raw.length>20000)throw Error('I dettagli sono troppo lunghi per una nota.');
    output=('#### '+title.slice(0,120)+(title.length>120?'\nTitolo originale: '+title:'')+(raw?'\n'+raw:'')+ref).split('\n').map((l,k)=>(k?'Nota+: ':'Nota: ')+l);
  }else if(target==='date')output=['Data progetto: '+day+' | '+title+encodeEntry(details)];
  else output=['- [ ] '+title+encodeEntry(details)];
  output[output.length-1]+=discussionTag(person);
  for(const pos of [...rows].reverse())q.lines.splice(pos,1);
  q.lines.splice(rows[0],0,...output);
  return join(q);
}

const actionReminderMark=/^<!-- jos:reminder:v1:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}) -->(?:\r?\n|$)/;
export function actionReminderKey(action){return decodeEntry(action?.tag||'').match(actionReminderMark)?.[1]||'';}
export function setActionReminderLink(text,name,index,key){
  const q=parse(text),p=projectOf(q,name),item=p?.actions.find(a=>a.i===index);
  if(!item||item.done||p.closed||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(key))throw Error('Azione non disponibile.');
  const old=decodeEntry(item.tag).replace(actionReminderMark,'');
  const raw='<!-- jos:reminder:v1:'+key+' -->\n'+old;
  q.lines[index]=item.before+' '+item.after+item.label+encodeEntry(raw)+item.tag.replace(metadataDetail,'');
  return q.lines.join(q.lf);
}

export const gtdDefaults=Object.freeze(['Computer','Telefono','Casa','Commissioni','Agenda']);
const gtdContextMark=/ <!-- gtddemo:gtd-context=([A-Za-z0-9_-]+) -->/;
function validGtdContext(value){
  return String(value??'').trim().normalize('NFC').replace(/^@/,'').trim();
}
export function actionDetails(a){
  const tag=a?.tag||'',raw=decodeEntry(tag);
  const mark=tag.match(gtdContextMark);
  const context=mark?validGtdContext(decodeEntry(' <!-- gtddemo:entry='+mark[1]+' -->')):'';
  const person=discussPerson(tag);
  return {context,...(person?{person}:{}),description:raw.replace(actionReminderMark,'').replace(noteRef,'').trim()};
}
function gtdMetadata(tag,{description='',context='',person}={}){
  context=validGtdContext(context);
  description=String(description??'').replace(/\r\n?/g,'\n').trim();
  if(context.length>48||/[\r\n\0]/.test(context))throw Error('Il contesto può avere al massimo 48 caratteri su una riga.');
  if(description.length>20000||description.includes('\0'))throw Error('La descrizione può avere al massimo 20.000 caratteri.');
  const raw=decodeEntry(tag),reminder=raw.match(actionReminderMark)?.[0].trimEnd()||'',attachment=raw.match(noteRef)?.[0]||'';
  const details=[reminder,description].filter(Boolean).join('\n')+attachment;
  const contextTag=context?encodeEntry(context).replace('gtddemo:entry=','gtddemo:gtd-context='):'';
  const rest=tag.replace(metadataDetail,'').replace(gtdContextMark,'');
  const clean=stripDiscussion(rest),handoff=clean.match(actionHandoffMark)?.[0]||'';
  return encodeEntry(details)+contextTag+clean.replace(actionHandoffMark,'')+discussionTag(person??discussPerson(rest))+handoff;
}
export function gtdList(projects,mode,isScheduled=()=>false){
  const selected=[];
  for(const p of projects)for(const a of p.actions||[]){
    if(a.done)continue;
    if(mode==='waiting'?a.waiting:mode==='context'?!p.delegation&&!a.waiting:!p.delegation&&!a.waiting&&!isScheduled(a)&&(p.name===SOLO||p.next?.i===a.i)){
      selected.push({project:p,action:a,...actionDetails(a)});
    }
  }
  return selected;
}

const discussionMark=/ <!-- gtddemo:discuss-with=([A-Za-z0-9_-]+) -->/g;
export function stripDiscussion(value=''){return value.replace(discussionMark,'');}
export function discussPerson(value=''){
  const mark=[...value.matchAll(discussionMark)].at(-1)?.[1];
  return mark?decodeEntry(' <!-- gtddemo:entry='+mark+' -->'):'';
}
export function discussionTag(person=''){
  person=String(person??'').trim().normalize('NFC');
  if(person.length>100||/[\r\n\0]/.test(person))throw Error('Usa un nome su una riga di massimo 100 caratteri.');
  return encodeEntry(person).replace('gtddemo:entry=','gtddemo:discuss-with=');
}
export function withDiscussion(value,person){return stripDiscussion(value)+discussionTag(person);}
export function setProjectDiscussion(text,name,person){
  const q=parse(text),p=q.projects.find(x=>x.name===name);
  if(!p||p.closed)throw Error('Progetto non disponibile.');
  const mark=discussionTag(person).trimStart();
  if(p.discussion){q.lines.splice(p.discussion.i,1,...(mark?[mark]:[]));return join(q);}
  if(!mark)return text;
  if(p.from==null)return setProjectDiscussion(ensureReflection(text,name),name,person);
  q.lines.splice(p.from+1,0,mark);return join(q);
}
export function discussionRows(q,lists={}){
  const out=[], names=new Map();
  const key=name=>name.normalize('NFC').trim().toLocaleLowerCase('it');
  const remember=name=>{if(name&&name!=='In attesa'&&!names.has(key(name)))names.set(key(name),name);};
  const add=entry=>{if(entry.person){remember(entry.person);out.push(entry);}};
  for(const project of [...q.projects,...(q.solo?[q.solo]:[])]){
    if(project.closed)continue;
    remember(project.delegation?.name);
    for(const action of project.actions||[])if(!action.done)remember(actionDelegateName(action));
    add({kind:'project',title:project.name,person:project.discussion?.name,project});
    for(const action of project.actions||[])if(!action.done)add({kind:'action',title:action.label,person:discussPerson(action.tag),project,action});
    for(const note of noteEntries(q,project))add({kind:'note',title:note.title,person:note.person,project,note});
    for(const date of project.dates||[])add({kind:'date',title:date.title,person:discussPerson(date.suffix),project,date});
  }
  for(const [kind,values] of Object.entries(lists))for(const [index,value] of values.entries())add({kind,index,value,title:stripDiscussion(value),person:discussPerson(value)});
  return {rows:out.map(entry=>({...entry,person:names.get(key(entry.person))||entry.person})),names:[...names.values()].sort((a,b)=>a.localeCompare(b,'it'))};
}

const actionDelegateMark=/ <!-- gtddemo:delegato=(.*?) -->/;
export const delegateKey=name=>String(name??'').trim().normalize('NFC').toLocaleLowerCase('it');
export const actionDelegateName=action=>action?.tag?.match(actionDelegateMark)?.[1]?.trim()||'';
function activeDelegations(q){
  const found=[];
  for(const p of [...q.projects,...(q.solo?[q.solo]:[])]){
    if(p.closed)continue;
    if(p.delegation)found.push({name:p.delegation.name,i:p.delegation.i,kind:'project'});
    for(const a of p.actions||[])if(!a.done&&a.waiting)found.push({name:actionDelegateName(a),i:a.i,kind:'action'});
  }
  return found.filter(d=>d.name&&delegateKey(d.name)!=='in attesa');
}
export function delegateGroups(q){
  const groups=new Map();
  for(const row of activeDelegations(q)){
    const key=delegateKey(row.name);
    if(!groups.has(key))groups.set(key,{name:row.name,actions:0,projects:0});
    groups.get(key)[row.kind==='action'?'actions':'projects']++;
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'it'));
}
export function updateDelegate(text,oldName,newName){
  const q=parse(text),rows=activeDelegations(q),oldKey=delegateKey(oldName);
  const selected=rows.filter(d=>delegateKey(d.name)===oldKey);
  if(!selected.length)throw Error('Non ci sono più deleghe attive per questa persona.');
  const remove=newName===null;
  const name=remove?'':String(newName??'').trim().normalize('NFC');
  if(!remove&&(!name||name.length>100||/[\r\n\0]/.test(name)||name.includes('-->')||delegateKey(name)==='in attesa'))
    throw Error('Inserisci un nome valido, diverso da «In attesa», fino a 100 caratteri.');
  if(!remove&&delegateKey(name)!==oldKey&&rows.some(d=>delegateKey(d.name)===delegateKey(name)))
    throw Error('Questo nominativo è già presente tra i delegati.');
  for(const row of selected.sort((a,b)=>b.i-a.i)){
    if(row.kind==='project'){
      if(remove)q.lines.splice(row.i,1);
      else q.lines[row.i]='Delega progetto: '+name;
    }else{
      q.lines[row.i]=q.lines[row.i].replace(actionDelegateMark,()=>remove?'':' <!-- gtddemo:delegato='+name+' -->');
    }
  }
  return join(q);
}

export function appendCaptureToProjectNote(text,name,previous,records){
 const q=parse(text),p=projectOf(q,name),dest=p&&!p.closed&&noteEntries(q,p).find(n=>n.i===previous.i&&n.raw===previous.raw);
 if(!dest)throw Error('La nota è cambiata. Riaprila prima di salvarla.');
 const refs=new Set([dest.attachment,...records.flatMap(r=>[...(r.suffix||'').matchAll(/ <!-- gtddemo:allegati=([0-9a-f-]{36}) -->/ig)].map(x=>x[1]))].filter(Boolean).map(x=>x.toLowerCase()));
 if(refs.size>1)throw Error('Le note contengono allegati distinti. Crea una nuova nota per conservarli entrambi.');
 const body=[dest.body,...records.map(r=>{
    const full=stripDiscussion(r.text),split=full.indexOf('\n'),title=split<0?full:full.slice(0,split),desc=split<0?'':full.slice(split+1);
    const handoff=r.suffix?.match(/ <!-- gtddemo:(tasks\+calendar|tasks|calendar) -->/i)?.[1]||'';
    const person=discussPerson(r.text);
    return ['#### '+title,desc,validDay(r.date||'')?'Data di cattura: '+r.date:'',handoff?'Passata a: '+handoff:'',person&&person!==dest.person?'Da trattare con: '+person:''].filter(Boolean).join('\n');
 })].filter(Boolean).join('\n\n');
 return saveNote(text,name,dest,dest.title,body,dest.person,[...refs][0]||'');
}
