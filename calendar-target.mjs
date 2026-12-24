import {parse,SOLO,projectSchedule,removeProjectDate} from './model.mjs?v=38';
// A date target belongs to exactly one unchanged workspace snapshot. No title-only matches.
export function dateTarget(doc,name,row,parsed){
 const q=parsed||parse(doc),p=name===SOLO?q.solo:q.projects.find(p=>p.name===name);
 const match=p?.dates.find(d=>d.i===row?.i&&d.title===row.title&&d.date===row.date&&d.suffix===row.suffix);
 if(!match||projectSchedule(p)?.i===match.i)return null;
 return {name,index:match.i,date:match.date,title:match.title,suffix:match.suffix,raw:q.lines[match.i]};
}
export function resolveDate(doc,target){
 if(!target)return null;
 const q=parse(doc),p=target.name===SOLO?q.solo:q.projects.find(p=>p.name===target.name);
 const row=p?.dates.find(d=>d.i===target.index&&d.date===target.date&&d.title===target.title&&d.suffix===target.suffix);
 return row&&q.lines[row.i]===target.raw&&projectSchedule(p)?.i!==row.i?{p,row}:null;
}
export function removeDateTarget(doc,expected,target){
 if(doc!==expected||!resolveDate(doc,target))throw Error('L’evento è cambiato. Riapri il calendario.');
 return removeProjectDate(doc,target.name,target.index);
}