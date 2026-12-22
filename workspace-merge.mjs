import {parse} from './model.mjs';
import {parseInbox} from './firebase-workspace/inbox.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const choose=(base,local,remote)=>equal(local,remote)||equal(base,remote)?{value:local}:equal(base,local)?{value:remote}:null;
const conflict=()=>{throw Error('Conflitto tra modifiche non identificabili con certezza.');};
const pick=(base,local,remote)=>choose(base,local,remote)||conflict();
// Raw, lossless partitioning; only known section boundaries from the same parser.
function partition(text){
 const q=parse(text), sections=[...q.sections].sort((a,b)=>a[1].from-b[1].from), first=sections[0]?.[1].from??q.insertion;
 const blocks=new Map(sections.map(([id,p])=>[id,q.lines.slice(p.from,p.to)]));
 const last=sections.at(-1)?.[1].to??first;
 // Preserve any intervening unknown content (e.g. top-level heading) by refusing unsupported partitions.
 const reconstructed=[...q.lines.slice(0,first),...sections.flatMap(([id])=>blocks.get(id)),...q.lines.slice(last)];
 if(!equal(q.lines,reconstructed))conflict();
 return {q,head:q.lines.slice(0,first),order:sections.map(([id])=>id),blocks,tail:q.lines.slice(last)};
}
function rowKind(s){
 if(/^[-] \[[ xX]\] /.test(s))return 'action';
 if(/^Data progetto: /.test(s))return 'date';
 if(/^End:/.test(s))return 'end';
 if(/^Icona: /.test(s))return 'icon';
 if(/^Area: /.test(s))return 'area';
 if(/^Delega progetto: /.test(s))return 'delegate';
 if(/^<!-- gtddemo:discuss-with=/.test(s))return 'discuss';
 return null;
}
function mergeRecords(base,local,remote,kind){
 const direct=choose(base,local,remote);if(direct)return direct.value;
 if(!base||!local||!remote)conflict();
 const counts=new Map();
 for(const x of base)if(x.trim())counts.set(x,(counts.get(x)||0)+1);
 if(base.length===local.length&&base.length===remote.length){
  // Line-preserving edits are safe if each changed record is unique and unchanged
  // in identity (record kind), and the edit is not a swap/reorder.
  const replaced=base.map((x,i)=>{
   const l=local[i],r=remote[i],selected=choose(x,l,r);if(!selected)conflict();
   if(l!==x||r!==x){
    const value=selected.value,k=kind(x);
    if(!k||k!==kind(value)||counts.get(x)!==1||base.includes(value))conflict();
   }
   return selected.value;
  });
  return replaced;
 }
 // A single contiguous structural edit per side, separated by unchanged records.
 // Do not infer identity for notes, unknown metadata, repeated records or moves.
 const span=next=>{
  let start=0,end=base.length,last=next.length;
  while(start<end&&start<last&&base[start]===next[start])start++;
  while(start<end&&start<last&&base[end-1]===next[last-1]){end--;last--;}
  const removed=base.slice(start,end),put=next.slice(start,last);
  if([...removed,...put].some(x=>x.trim()&&!kind(x))||
     removed.some(x=>x.trim()&&counts.get(x)!==1)||
     put.some(x=>x.trim()&&base.includes(x)))conflict();
  return {start,end,put};
 };
 const a=span(local),b=span(remote);
 // An insertion exactly beside a replacement is deliberately conservative.
 if(!(a.end<b.start||b.end<a.start))conflict();
 const result=[...base];
 for(const x of [a,b].sort((a,b)=>b.start-a.start))result.splice(x.start,x.end-x.start,...x.put);
 return result;
}
function mergeProjects(base,local,remote){
 const d=choose(base,local,remote);if(d)return d.value;
 const b=partition(base),l=partition(local),r=partition(remote);
 const order=pick(b.order,l.order,r.order).value,head=pick(b.head,l.head,r.head).value,tail=pick(b.tail,l.tail,r.tail).value,lf=pick(b.q.lf,l.q.lf,r.q.lf).value;
 const all=new Set([...b.order,...l.order,...r.order]),blocks=new Map();
 for(const key of all){
  const before=b.blocks.get(key),left=l.blocks.get(key),right=r.blocks.get(key);
  const direct=choose(before,left,right);
  const merged=direct?direct.value:mergeRecords(before,left,right,rowKind);
  if(merged&&!order.includes(key))conflict(); // deletion vs edit
  if(merged)blocks.set(key,merged);
 }
 const result=[...head,...order.flatMap(key=>blocks.get(key)||conflict()),...tail].join(lf);
 const parsed=parse(result);
 // An old title-only project can legitimately lack its reflection.
 if(!equal([...parsed.sections.keys()],order))conflict();
 return result;
}
const inboxKeys=['inbox','someday','references'];
const titles={inbox:'Da chiarire',someday:'Prima o poi',references:'Riferimenti'};
function mergeInbox(base,local,remote){
 const d=choose(base,local,remote);if(d)return d.value;
 const b=parseInbox(base),l=parseInbox(local),r=parseInbox(remote);
 const knownInbox=raw=>{
  const seen=new Set();
  for(const line of raw.split(/\r?\n/)){
   const t=line.trim();
   if(!t||/^[-*+] .+/.test(t))continue;
   const h=t.toLocaleLowerCase('it');
   const key=h==='# inbox'?'header':h==='## da chiarire'?'inbox':h==='## prima o poi'||h==='## prima o poi, forse'?'someday':h==='## riferimenti'?'references':null;
   if(!key||seen.has(key))return false;
   seen.add(key);
  }
  return true;
 };
 if(b.extra.length||l.extra.length||r.extra.length||![base,local,remote].every(knownInbox))conflict(); // unknown lines must never be regenerated
 const raw=(p,k)=>p.rows[k].map(x=>x.raw);
 // The original rows must occur in their original order. Both clients can
 // prepend or append captures; interior insertions require all base anchors.
 const inserts=(old,next)=>{
  if(new Set(old).size!==old.length)return null;
  const slots=Array.from({length:old.length+1},()=>[]);
  let i=0;
  for(const line of next){
   if(line===old[i])i++;
   else{if(old.includes(line))return null;slots[i].push(line);}
  }
  return i===old.length?slots:null;
 };
 const leftSlots={},rightSlots={};
 for(const k of inboxKeys){leftSlots[k]=inserts(raw(b,k),raw(l,k));rightSlots[k]=inserts(raw(b,k),raw(r,k));}
 const la=inboxKeys.every(k=>leftSlots[k]),ra=inboxKeys.every(k=>rightSlots[k]);
 // If both modify/delete existing inbox records (possibly promotion), cannot prove identity.
 if(!la&&!ra)conflict();
 const rows={};
 for(const k of inboxKeys){
  const old=raw(b,k),left=raw(l,k),right=raw(r,k),ls=leftSlots[k],rs=rightSlots[k];
  if(la&&ra){
   const a=ls.flat(),b=rs.flat();
   if(a.some(x=>b.includes(x))||new Set(a).size!==a.length||new Set(b).size!==b.length)conflict();
   rows[k]=[];
   for(let i=0;i<=old.length;i++){rows[k].push(...rs[i],...ls[i]);if(i<old.length)rows[k].push(old[i]);}
  }else{
   const added=la?ls:rs,other=la?right:left;
   if(added.slice(1,-1).some(slot=>slot.length)||added.flat().some(line=>other.includes(line))||new Set(added.flat()).size!==added.flat().length)conflict();
   // An empty old group has only one slot. Do not duplicate its additions.
   rows[k]=old.length?[...added[0],...other,...added.at(-1)]:[...other,...added[0]];
  }
 }
 return '# Inbox\n\n'+inboxKeys.map(k=>'## '+titles[k]+'\n\n'+rows[k].join('\n')).join('\n\n')+'\n';
}
export function mergeWorkspace(base,local,remote){
 try{
  if(!base||!remote||remote.migrationId!==base.migrationId||remote.revision<base.revision)conflict();
  const sameLocalRemote=local.projectsMarkdown===remote.projectsMarkdown&&local.inboxMarkdown===remote.inboxMarkdown;
  if(!sameLocalRemote&&local.inboxMarkdown!==base.inboxMarkdown&&remote.inboxMarkdown!==base.inboxMarkdown&&local.inboxMarkdown===remote.inboxMarkdown)conflict();
  const projectsMarkdown=mergeProjects(base.projectsMarkdown,local.projectsMarkdown,remote.projectsMarkdown);
  const inboxMarkdown=mergeInbox(base.inboxMarkdown,local.inboxMarkdown,remote.inboxMarkdown);
  parse(projectsMarkdown);parseInbox(inboxMarkdown);
  if(new TextEncoder().encode(projectsMarkdown+inboxMarkdown).length>850000)conflict();
  return {projectsMarkdown,inboxMarkdown};
 }catch{return null;}
}
