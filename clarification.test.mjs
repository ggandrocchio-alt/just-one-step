import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,parse,SOLO,convertInboxRecord,calendarDateDetails,setCalendarDate,removeProjectDate,noteEntries,actionDetails,discussPerson,withDiscussion,appendCaptureToProjectNote} from './model.mjs';
import {parseInbox,editInboxRow,moveInboxRows,appendInboxToReference} from './firebase-workspace/inbox.mjs';
const a='33333333-4444-4555-8666-777777777777',p=parse(demo).projects[0].name;
const raw='# Inbox\n\n## Da chiarire\n\n- 2026-03-01 — Identico\n- 2026-03-02 — Identico\n- 2026-03-03 — Originale &amp; segno<br>Seconda riga <!-- gtddemo:multiline --> <!-- gtddemo:allegati='+a+' --> <!-- gtddemo:calendar --> <!-- gtddemo:discuss-with=TWFydGE -->\n\n## Riferimenti\n\n- 2026-02-01 — Nota generica\n\n<!-- preservare -->\n';
const record=parseInbox(raw).rows.inbox[2];
test('exact date/metadata edits preserve duplicate row identity and unknown neighboring lines',()=>{
 const rows=parseInbox(raw).rows.inbox;
 const date=editInboxRow(raw,'inbox',1,rows[1].raw,{date:'2027-01-08'}),r=parseInbox(date).rows.inbox;
 assert.equal(r[0].date,'2026-03-01');assert.equal(r[1].date,'2027-01-08');assert.equal(r[2].raw,record.raw);
 const edited=editInboxRow(date,'inbox',2,r[2].raw,{text:withDiscussion(record.text,'Giulia')});
 const current=parseInbox(edited).rows.inbox;
 assert.equal(current[2].suffix,record.suffix);assert.equal(discussPerson(current[2].text),'Giulia');assert.match(edited,/<!-- preservare -->/);
 const moved=moveInboxRows(edited,'inbox',[1,2],[current[1].raw,current[2].raw],'references'),m=parseInbox(moved);
 assert.equal(m.rows.inbox.length,1);assert.deepEqual(m.rows.references.map(r=>r.date),['2027-01-08','2026-03-03','2026-02-01']);
 assert.equal(m.rows.references[1].suffix,record.suffix);assert.match(moved,/<!-- preservare -->/);
 assert.throws(()=>moveInboxRows(edited,'inbox',[0],[current[1].raw],'references'));
});
test('standalone timed date serializes Android-compatible ProjectDate details and retains metadata',()=>{
 const t=convertInboxRecord(demo,record,SOLO,'date',{title:'Evento',date:'2027-01-08',time:'09:45',zone:'Europe/Rome',body:'Dettagli aggiunti'});
 const q=parse(t);assert.equal(q.projects.length,1);assert.equal(q.solo.actions.length,0);
 const d=q.solo.dates[0],info=calendarDateDetails(d);
 assert.equal(d.date,'2027-01-08');assert.equal(info.time,'09:45');assert.equal(info.zone,'Europe/Rome');
 assert.match(info.body,/Originale & segno\nSeconda riga/);assert.match(info.body,/Data di cattura: 2026-03-03/);assert.match(info.body,/Passata a: calendar/);
 assert.equal(info.attachment,a);assert.equal(info.person,'Marta');
 const payload=d.suffix.match(/gtddemo:entry=([A-Za-z0-9_-]+)/)[1];
 assert.match(Buffer.from(payload,'base64url').toString('utf8'),/^jos-calendar-date-v1\|09:45\|Europe\/Rome\n#### Dettagli\n/);
 const edit=setCalendarDate(t,SOLO,d.i,{title:'Evento modificato',date:'2027-01-09',time:'',body:info.body,person:info.person});
 const next=parse(edit).solo.dates[0];assert.equal(calendarDateDetails(next).attachment,a);assert.equal(calendarDateDetails(next).time,'');
 assert.equal(parse(removeProjectDate(edit,SOLO,next.i)).solo.dates.length,0);
});
test('project conversions preserve full text, attachment and discussion',()=>{
 let t=convertInboxRecord(demo,record,p,'note',{title:'Nota nuova',body:'Dettagli'});let q=parse(t),entry=noteEntries(q,q.projects[0])[0];
 assert.match(entry.body,/Originale & segno\nSeconda riga/);assert.equal(entry.attachment,a);assert.equal(entry.person,'Marta');
 t=convertInboxRecord(t,record,p,'action',{title:'Azione nuova',body:'Dettagli',context:'Casa'});
 q=parse(t);const action=q.projects[0].actions.at(-1),d=actionDetails(action);
 assert.equal(d.context,'Casa');assert.equal(d.person,'Marta');assert.match(d.description,/Originale & segno\nSeconda riga/);
 assert.match(Buffer.from(action.tag.match(/gtddemo:entry=([A-Za-z0-9_-]+)/)[1],'base64url').toString(),new RegExp(a));
 assert.match(action.tag,/<!-- gtddemo:calendar -->$/);
});

test('append to reference preserves original, attachment and handoff, and removes only selected rows',()=>{
 const dest=parseInbox(raw).rows.references[0];
 const next=appendInboxToReference(raw,0,dest.raw,[2],[record.raw]),parsed=parseInbox(next);
 assert.equal(parsed.rows.inbox.length,2);
 assert.match(parsed.rows.references[0].text,/Nota generica\n\n#### Originale & segno\nSeconda riga/);
 assert.match(parsed.rows.references[0].suffix,new RegExp(a));
 assert.match(parsed.rows.references[0].suffix,/calendar/);assert.match(parsed.rows.references[0].text,/Da trattare con: Marta/);
 assert.throws(()=>appendInboxToReference(raw,0,'stale',[2],[record.raw]));
 const conflict=raw.replace('Nota generica','Nota generica <!-- gtddemo:allegati=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee -->');
 assert.throws(()=>appendInboxToReference(conflict,0,parseInbox(conflict).rows.references[0].raw,[2],[record.raw]),/allegati distinti/);
});
test('append to project note does not overwrite previous text or silently discard attachment',()=>{
 const first=convertInboxRecord(demo,record,p,'note',{title:'Nota nuova'});
 const q=parse(first),n=noteEntries(q,q.projects[0])[0],second=appendCaptureToProjectNote(first,p,n,[record]);
 const q2=parse(second),entry=noteEntries(q2,q2.projects[0])[0];
 assert.match(entry.body,/#### Originale & segno\nSeconda riga/);assert.equal(entry.attachment,a);
 assert.throws(()=>appendCaptureToProjectNote(first,p,n,[{...record,suffix:' <!-- gtddemo:allegati=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee -->'}]),/allegati distinti/);
});
