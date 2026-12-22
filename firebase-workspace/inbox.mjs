const sections={inbox:'Da chiarire',someday:'Prima o poi',references:'Riferimenti'};
const group=s=>({'da chiarire':'inbox','prima o poi':'someday','prima o poi, forse':'someday','riferimenti':'references'})[s.trim().toLowerCase()];
const keys=Object.keys(sections), marker=' <!-- gtddemo:multiline -->';
const decode=s=>s.replaceAll('<br>','\n').replaceAll('&lt;','<').replaceAll('&amp;','&');
const encode=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('\n','<br>');
const discussion=/( <!-- gtddemo:discuss-with=[A-Za-z0-9_-]+ -->)$/;
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function parseInbox(raw){
 let key='inbox'; const rows={inbox:[],someday:[],references:[]}, extra=[];
 for(const [lineIndex,rawLine] of raw.split(/\r?\n/).entries()){
   const line=rawLine.trim();
   if(/^## /.test(line)){key=group(line.slice(3));if(!key)extra.push(rawLine);continue;}
   if(!line||/^# /.test(line))continue;
   const hit=/^[-*+] (.+)$/.exec(line);
   if(!key||!hit){extra.push(rawLine);continue;}
   const date=/^(\d{4}-\d{2}-\d{2}|-{10})\s+[—–]\s+/.exec(hit[1]);
   let body=date?hit[1].slice(date[0].length):hit[1];
   const person=body.match(discussion)?.[0]||'';
   if(person)body=body.slice(0,-person.length);
   const suffix=/((?: <!-- gtddemo:(?:tasks\+calendar|tasks|calendar|allegati=[0-9a-f-]{36}|multiline) -->)+)$/i.exec(body);
   if(suffix)body=body.slice(0,suffix.index);
   if(suffix?.[0].includes(marker))body=decode(body);
   rows[key].push({text:body+person,raw:rawLine,lineIndex,date:date?.[1],suffix:suffix?.[0]?.replace(marker,'')||''});
 }
 return {rows,extra};
}
// Android persists new captures at the end of the section. Indexes are raw
// indexes, not visual row numbers. Older undated records stay intact.
export function inboxDisplayOrder(raw){
 return parseInbox(raw).rows.inbox.map((r,i)=>({i,date:validDay(r.date||'')?r.date:''}))
   .sort((a,b)=>a.date===b.date?b.i-a.i:a.date<b.date?1:-1).map(r=>r.i);
}
export function appendInboxCapture(raw,value){
 value=String(value).replace(/\r\n?/g,'\n');
 if(!value.trim()||value.length>16200||value.includes('\0'))throw Error('Testo non valido.');
 const person=value.match(discussion)?.[0]||'';
 if(person)value=value.slice(0,-person.length);
 const line='- '+today()+' — '+(/[\n<&]/.test(value)?encode(value)+marker:value)+person;
 const lf=raw.includes('\r\n')?'\r\n':'\n',lines=raw.split(/\r?\n/),rows=parseInbox(raw).rows.inbox;
 if(rows.length)lines.splice(rows.at(-1).lineIndex+1,0,line);
 else{
  const header=lines.findIndex(x=>/^## /.test(x.trim())&&group(x.trim().slice(3))==='inbox');
  if(header>=0)lines.splice(header+1,0,'',line);
  else {if(!raw.trim())return '# Inbox'+lf+lf+'## Da chiarire'+lf+lf+line+lf;lines.push('## Da chiarire','',line,'');}
 }
 return lines.join(lf);
}
export function writeInbox(base,lists){
 const {rows,extra}=parseInbox(base);
 if(keys.every(k=>rows[k].length===lists[k].length&&rows[k].every((r,i)=>r.text===lists[k][i])))return base;
 const planned={};
 for(const k of keys)planned[k]=lists[k].map(text=>{
   const hit=rows[k].find(r=>!r.used&&r.text===text);
   if(hit)hit.used=true;
   return {text,hit};
 });
 for(const k of keys)for(const item of planned[k])if(!item.hit){
   item.hit=keys.flatMap(k=>rows[k]).find(r=>!r.used&&r.text===item.text);
   if(item.hit)item.hit.used=true;
 }
 return '# Inbox\n\n'+keys.map(k=>'## '+sections[k]+'\n\n'+planned[k].map(({text,hit},i)=>{
   if(hit)return hit.raw;
   const old=rows[k].length===lists[k].length&&!rows[k][i]?.used?rows[k][i]:null;
   const person=text.match(discussion)?.[0]||'';
   if(person)text=text.slice(0,-person.length);
   const needsEncoding=/[\n<&]/.test(text);
   return '- '+(old?old.date||'----------':today())+' — '+(needsEncoding?encode(text)+marker:text)+(old?.suffix||'')+person;
 }).join('\n')).join('\n\n')+(extra.length?'\n\n'+extra.join('\n'):'')+'\n';
}

// Exact-row edits and moves preserve capture date, text, unknown neighboring lines,
// attached file ID and handoff/discussion markers, including duplicate text records.
const validDay=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000'))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===s;};
function exactRows(raw,key,indexes,expected){
 const rows=parseInbox(raw).rows[key];
 if(!rows||!indexes.length||new Set(indexes).size!==indexes.length)throw Error('Selezione non valida.');
 return indexes.map((index,k)=>{
  const row=rows[index];
  if(!row||expected&&row.raw!==expected[k])throw Error('La voce è cambiata. Riaprila e riprova.');
  return row;
 });
}
export function editInboxRow(raw,key,index,expected,{text,date}={}){
 const row=exactRows(raw,key,[index],[expected])[0],lf=raw.includes('\r\n')?'\r\n':'\n',lines=raw.split(/\r?\n/);
 let value=text===undefined?row.text:String(text);
 const day=date===undefined?(row.date||'----------'):(date||'----------');
 if(day!=='----------'&&!validDay(day))throw Error('Data di cattura non valida.');
 if(!value.trim()||value.length>16200||value.includes('\0'))throw Error('Testo non valido.');
 const person=value.match(discussion)?.[0]||'';
 if(person)value=value.slice(0,-person.length);
 const normalized=value.replace(/\r\n?/g,'\n');
 const body=/[\n<&]/.test(normalized)?encode(normalized)+marker:normalized;
 lines[row.lineIndex]='- '+day+' — '+body+row.suffix+person;
 return lines.join(lf);
}
export function moveInboxRows(raw,key,indexes,expected,target=''){
 if(target===key||target&&!keys.includes(target))throw Error('Destinazione non valida.');
 const selected=exactRows(raw,key,indexes,expected),lf=raw.includes('\r\n')?'\r\n':'\n',lines=raw.split(/\r?\n/);
 for(const row of selected.slice().sort((a,b)=>b.lineIndex-a.lineIndex))lines.splice(row.lineIndex,1);
 if(target){
  const current=lines.join(lf),rows=parseInbox(current).rows[target];
  if(rows.length)lines.splice(target==='inbox'?rows.at(-1).lineIndex+1:rows[0].lineIndex,0,...selected.map(x=>x.raw));
  else{
   const i=lines.findIndex(x=>/^## /.test(x.trim())&&group(x.trim().slice(3))===target);
   if(i>=0)lines.splice(i+1,0,'',...selected.map(x=>x.raw));
   else{if(lines.at(-1)!=='')lines.push('');lines.push('## '+sections[target],'',...selected.map(x=>x.raw),'');}
  }
 }
 return lines.join(lf);
}
