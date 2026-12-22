import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,demo,addProject,setProjectSchedule,appendAction,modifyAction,setEnd,renameProject} from './model.mjs';
import {writeInbox,parseInbox} from './firebase-workspace/inbox.mjs';
import {mergeWorkspace} from './workspace-merge.mjs';
const a='TEST · Gita in famiglia',b='Secondo progetto';
const projects=appendAction(addProject(demo,b,'Esito B','Azione B'),b,'Azione B2');
const inbox='# Inbox\n\n## Da chiarire\n\n- 2026-12-01 — Una voce\n\n## Prima o poi\n\n\n## Riferimenti\n';
const base={migrationId:'m_'+'1'.repeat(64),version:1,revision:1,projectsMarkdown:projects,inboxMarkdown:inbox};
const other=(p=projects,i=inbox)=>({...base,revision:2,projectsMarkdown:p,inboxMarkdown:i});
const local=(p=projects,i=inbox)=>({projectsMarkdown:p,inboxMarkdown:i});
function addInbox(raw,label){
 const lists=Object.fromEntries(Object.entries(parseInbox(raw).rows).map(([k,rs])=>[k,rs.map(r=>r.text)]));
 lists.inbox.push(label);return writeInbox(raw,lists);
}
function removeInbox(raw){
 const lists=Object.fromEntries(Object.entries(parseInbox(raw).rows).map(([k,rs])=>[k,rs.map(r=>r.text)]));
 lists.inbox.shift();return writeInbox(raw,lists);
}
const pOf=(text,name)=>parse(text).projects.find(p=>p.name===name);
test('stale web Inbox addition plus Android project schedule merges both documents',()=>{
 const r=setProjectSchedule(projects,a,{date:'2026-12-22',time:'09:15',kind:'weekly',zone:'Europe/Rome'});
 const m=mergeWorkspace(base,local(projects,addInbox(inbox,'Nuovo telefono')),other(r));
 assert.equal(m.projectsMarkdown,r);
 assert.deepEqual(parseInbox(m.inboxMarkdown).rows.inbox.map(r=>r.text),['Una voce','Nuovo telefono']);
});
test('disjoint project edits preserve exact unknown metadata and priority',()=>{
 const withUnknown=projects.replace('End: Esito B','End: Esito B\n<!-- extra-private:keep -->');
 const x={...base,projectsMarkdown:withUnknown};
 const l=setEnd(withUnknown,a,'Esito A nuovo'),r=setEnd(withUnknown,b,'Esito B nuovo');
 const m=mergeWorkspace(x,local(l),other(r));
 assert(m);assert.match(m.projectsMarkdown,/<!-- extra-private:keep -->/);
 assert.equal(pOf(m.projectsMarkdown,a).end,'Esito A nuovo');
 assert.equal(pOf(m.projectsMarkdown,b).end,'Esito B nuovo');
 assert.deepEqual(parse(m.projectsMarkdown).projects.map(x=>x.name),parse(projects).projects.map(x=>x.name));
});
test('independent edits within same project merge, same action conflict',()=>{
 const p=pOf(projects,b),l=modifyAction(projects,b,p.actions[0].i,'done'),r=modifyAction(projects,b,p.actions[1].i,'label','Azione B2 aggiornata');
 const m=mergeWorkspace(base,local(l),other(r));
 assert(m);assert(pOf(m.projectsMarkdown,b).actions[0].done);assert.equal(pOf(m.projectsMarkdown,b).actions[1].label,'Azione B2 aggiornata');
 assert.equal(mergeWorkspace(base,local(l),other(modifyAction(projects,b,p.actions[0].i,'label','Rinominata'))),null);
});
test('independent new captures append, promotion plus append preserves both and deletion',()=>{
 const r=addInbox(inbox,'Nuova da Android'),l=addInbox(inbox,'Nuova da Web');
 const m=mergeWorkspace(base,local(projects,l),other(projects,r));
 assert(m);assert.deepEqual(parseInbox(m.inboxMarkdown).rows.inbox.map(r=>r.text),['Una voce','Nuova da Android','Nuova da Web']);
 const promoted=appendAction(projects,a,'Una voce');
 const p=mergeWorkspace(base,local(promoted,removeInbox(inbox)),other(projects,r));
 assert(p);assert.equal(p.projectsMarkdown,promoted);assert.deepEqual(parseInbox(p.inboxMarkdown).rows.inbox.map(r=>r.text),['Nuova da Android']);
});
test('same-row promotion to different projects blocks entire workspace, migration mismatch blocks',()=>{
 const removed=removeInbox(inbox);
 assert.equal(mergeWorkspace(base,local(appendAction(projects,a,'Una voce'),removed),other(appendAction(projects,b,'Una voce'),removed)),null);
 assert.equal(mergeWorkspace(base,local(),{...other(),migrationId:'different'}),null);
});
test('rename plus edit same old project blocks; disjoint rename and change survives',()=>{
 const rename=renameProject(projects,a,'Titolo nuovo');
 assert.equal(mergeWorkspace(base,local(rename),other(setEnd(projects,a,'Esito modificato'))),null);
 const m=mergeWorkspace(base,local(rename),other(setEnd(projects,b,'Esito modificato')));
 assert(m);assert.equal(pOf(m.projectsMarkdown,b).end,'Esito modificato');
});
test('simultaneous prepend and append of Inbox rows preserve order and both captures',()=>{
 const lists=Object.fromEntries(Object.entries(parseInbox(inbox).rows).map(([k,rs])=>[k,rs.map(r=>r.text)]));
 lists.inbox.unshift('Prima web');
 const m=mergeWorkspace(base,local(projects,writeInbox(inbox,lists)),other(projects,addInbox(inbox,'Ultima Android')));
 assert(m);assert.deepEqual(parseInbox(m.inboxMarkdown).rows.inbox.map(r=>r.text),['Prima web','Una voce','Ultima Android']);
});
test('unrecognized Inbox heading blocks ambiguous concurrent regeneration',()=>{
 const raw=inbox+'# Dati da non perdere\n';
 const b={...base,inboxMarkdown:raw};
 assert.equal(mergeWorkspace(b,local(projects,raw+'- Nuova web\n'),other(projects,raw+'- Nuova Android\n')),null);
});
