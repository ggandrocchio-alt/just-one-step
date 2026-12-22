import test from 'node:test';
import assert from 'node:assert/strict';
import {appendInboxCapture,parseInbox,inboxDisplayOrder,moveInboxRows} from './firebase-workspace/inbox.mjs';
test('exact append agrees with Android oldest-first storage and new-first presentation, retains duplicate metadata',()=>{
 const today=new Date(),date=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
 const raw='# Inbox\n\n## Da chiarire\n\n- 2025-01-01 — Older\n- '+date+' — Identico <!-- gtddemo:calendar -->\n\n## Riferimenti\n\n- 2025-01-01 — Nota\n';
 let next=appendInboxCapture(raw,'Identico');
 let rows=parseInbox(next).rows.inbox;
 assert.equal(rows[1].suffix,' <!-- gtddemo:calendar -->');assert.equal(rows[2].suffix,'');assert.deepEqual(inboxDisplayOrder(next),[2,1,0]);
 next=appendInboxCapture(next,'Ultima\n<&');
 rows=parseInbox(next).rows.inbox;assert.equal(rows[3].text,'Ultima\n<&');assert.deepEqual(inboxDisplayOrder(next),[3,2,1,0]);
 assert.equal(parseInbox(next).rows.references[0].text,'Nota');
});
test('restored entries append without changing the historical capture date',()=>{
 const raw='# Inbox\n\n## Da chiarire\n\n- 2026-01-01 — Primo\n\n## Riferimenti\n\n- 2026-01-01 — Ripristina\n';
 const next=moveInboxRows(raw,'references',[0],[parseInbox(raw).rows.references[0].raw],'inbox');
 assert.deepEqual(parseInbox(next).rows.inbox.map(r=>r.text),['Primo','Ripristina']);assert.deepEqual(inboxDisplayOrder(next),[1,0]);
});
