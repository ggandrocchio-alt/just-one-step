const sections={inbox:'Da chiarire',someday:'Prima o poi',references:'Riferimenti'};
const group=s=>({'da chiarire':'inbox','prima o poi':'someday','prima o poi, forse':'someday','riferimenti':'references'})[s.trim().toLowerCase()];
const keys=Object.keys(sections), marker=' <!-- gtddemo:multiline -->';
const decode=s=>s.replaceAll('<br>','\n').replaceAll('&lt;','<').replaceAll('&amp;','&');
const encode=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('\n','<br>');
const discussion=/( <!-- gtddemo:discuss-with=[A-Za-z0-9_-]+ -->)$/;
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function parseInbox(raw){
 let key='inbox'; const rows={inbox:[],someday:[],references:[]}, extra=[];
 for(const rawLine of raw.split(/\r?\n/)){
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
   rows[key].push({text:body+person,raw:rawLine,date:date?.[1],suffix:suffix?.[0]?.replace(marker,'')||''});
 }
 return {rows,extra};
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
