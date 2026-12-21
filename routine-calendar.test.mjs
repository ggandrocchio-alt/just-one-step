import assert from 'node:assert/strict';
import test from 'node:test';
import {makePlan,dueAt,generateRange,routineCalendar,ACTIONS_SOURCE} from './routine-model.mjs';

const zone='Europe/Rome', now=Date.parse('2026-12-21T11:00:00Z');
const plan=(date,id)=>makePlan({id,title:'Azione '+date,schedule:{kind:'once',date,time:'09:15',zone,every:1,weekdays:0},steps:[]},null,now);
test('scheduled definitions appear with exact times before and after the due date',()=>{
 const past=plan('2026-12-20','past-1'),future=plan('2026-12-22','future-1');
 const from=now-3*86400000,to=now+3*86400000;
 const expected=[past,future].map(p=>dueAt(p.schedule.date,'09:15',zone));
 const {events}=routineCalendar([past,future],[],from,to,now);
 assert.deepEqual(events.map(e=>e[1]),expected);
 assert.ok(events.every(e=>e[4]===ACTIONS_SOURCE&&e[3]===false));
 const [entry]=generateRange(past,from,to);
 assert.equal(routineCalendar([past,future],[{...entry,status:'completed'}],from,to,now).events.length,2);
 assert.deepEqual(routineCalendar([past,future],[{...entry,status:'cancelled'}],from,to,now).events.map(e=>e[1]),[expected[1]]);
 assert.equal(routineCalendar([{...past,archived:true}],[],from,to,now).events.length,0);
});
