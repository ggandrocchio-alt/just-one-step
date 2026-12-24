
import assert from 'node:assert/strict';
import {demo,parse,SOLO,appendSingle,setCalendarDate} from './model.mjs';
import {calendarAt,exactWall,arrange,localAgenda,googleAgenda,createSlottedAction,toggleAgendaAction,readSlot,clampWindow,zoomWindow} from './today-agenda.mjs';
const date='2026-12-24',zone='Europe/Rome',from=calendarAt(date,'00:00',zone),to=from+86400000;
let doc=createSlottedAction(demo,SOLO,'Una prova',date,'20:15',zone);
doc=createSlottedAction(doc,SOLO,'Due prove',date,'20:15',zone);
doc=setCalendarDate(doc,SOLO,null,{date,title:'Evento autonomo',time:'20:15',zone});
const q=parse(doc),a=q.solo.actions.find(a=>a.label==='Una prova');
assert.equal(readSlot(a.tag).time,'20:15');
doc=toggleAgendaAction(doc,{name:SOLO,label:a.label,tag:a.tag,done:false},true,'11111111-1111-1111-1111-111111111111');
assert.throws(()=>toggleAgendaAction(doc,{name:SOLO,label:a.label,tag:a.tag,done:false},true,'22222222-2222-2222-2222-222222222222'));
const at=calendarAt(date,'20:00',zone),o={id:'routine',routine:true,dueAt:at,status:'active',steps:[{id:'one',title:'Passo uno'},{id:'two',title:'Passo due'}],checked:['one']};
const items=localAgenda(parse(doc),[o],date,from,to,zone);
assert.equal(items.filter(i=>i.kind==='routine').length,2);assert.equal(items.find(i=>i.title==='Passo uno').done,true);
assert.equal(items.find(i=>i.title==='Una prova').done,true);
const google=googleAgenda([
 ['lungo',at,to,false,'a',1],['sovrapposto',at+3600000,at+7200000,false,'a',1],['sovrapposto2',at+3600000,at+3*3600000,false,'b',2],['prima',from-3600000,at+3600000,false,'a',1],
 ['fuori',to,to+3600000,false,'a',1],['fine limite',at-3600000,at,false,'a',1],['tutto',Date.parse(date+'T00:00Z'),Date.parse('2026-12-25T00:00Z'),true,'a',1]
],date,from,to);
const rows=arrange([...items,...google],date,from,to,zone,{zoom:1,start:720});
assert.equal(rows.ranges.find(x=>x.title==='lungo').last,11);assert.equal(rows.ranges.find(x=>x.title==='lungo').first,8);assert.equal(rows.ranges.find(x=>x.title==='fine limite').last,7);
assert.equal(rows.ranges.filter(x=>x.first<=9&&x.last>=9).length,3);assert.equal(rows.slots[8].items.length,5);assert.equal(rows.all[0].title,'tutto');
assert(google.every(x=>x.title!=='fuori'));assert.equal(exactWall('2026-03-29','02:00',zone),false);assert.equal(new Date(calendarAt('2026-10-25','02:30',zone)).toISOString(),'2026-10-25T01:30:00.000Z');
assert.equal(zoomWindow({zoom:0,start:0},3,1439).start,1260);assert.equal(clampWindow(0,600).start,0);
console.log('Agenda workspace and interval overlap, DST, all-day, completion, stale action OK');
