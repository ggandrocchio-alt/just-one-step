import test from 'node:test';
import assert from 'node:assert/strict';
import {
  demo, parse, addProject, appendSingle, closeProject, setProjectDelegation, modifyAction,
  setProjectDiscussion, delegateGroups, updateDelegate, actionDelegateName, actionDetails,
} from './model.mjs';
test('rename and remove an active delegate, independently of discussions and completed history',()=>{
  let t=addProject(demo,'Acquisti','Concluso','compra');
  t=addProject(t,'Studio','','');
  t=setProjectDelegation(t,'Studio',' Anna ');
  t=setProjectDiscussion(t,'Studio','Anna');
  t=setProjectDelegation(t,'Acquisti','Anna');
  let done=parse(t).projects.find(p=>p.name==='Acquisti').actions[0];
  t=modifyAction(t,'Acquisti',done.i,'done');
  t=closeProject(t,'Acquisti');
  t=appendSingle(t,'Chiama',{person:'Anna',context:'Telefono',description:'Verifica'});
  t=appendSingle(t,'Anche io',{});
  t=appendSingle(t,'Senza persona',{});
  t=appendSingle(t,'Altra persona',{});
  let q=parse(t),p=q.solo;
  t=modifyAction(t,p.name,p.actions[0].i,'wait','ANNA');
  t=modifyAction(t,p.name,p.actions[0].i,'tasks');
  t=modifyAction(t,p.name,p.actions[1].i,'wait','anna');
  t=modifyAction(t,p.name,p.actions[1].i,'done');
  t=modifyAction(t,p.name,p.actions[2].i,'wait','');
  t=modifyAction(t,p.name,p.actions[3].i,'wait','Giulia');
  assert.deepEqual(delegateGroups(parse(t)),[{name:'Anna',actions:1,projects:1},{name:'Giulia',actions:1,projects:0}]);
  assert.throws(()=>updateDelegate(t,'Anna','giulia'),/già presente/);
  assert.throws(()=>updateDelegate(t,'Anna','In attesa'),/nome valido/);
  t=updateDelegate(t,'anna','Marta');
  q=parse(t);
  assert.equal(actionDelegateName(q.solo.actions[0]),'Marta');
  assert.equal(actionDelegateName(q.solo.actions[1]),'anna');
  assert.equal(q.projects.find(p=>p.name==='Acquisti').delegation.name,'Anna');
  assert.equal(q.projects.find(p=>p.name==='Studio').discussion.name,'Anna');
  assert.match(q.solo.actions[0].tag,/gtddemo:tasks -->$/);
  t=updateDelegate(t,'Marta',null);
  q=parse(t);
  assert.equal(q.solo.actions.length,4);
  assert.equal(q.solo.actions[0].waiting,false);
  assert.equal(q.solo.actions[2].waiting,true);
  assert.deepEqual(actionDetails(q.solo.actions[0]),{person:'Anna',context:'Telefono',description:'Verifica'});
  assert.equal(q.projects.find(p=>p.name==='Studio').delegation,undefined);
  assert.deepEqual(delegateGroups(q),[{name:'Giulia',actions:1,projects:0}]);
  assert.throws(()=>updateDelegate(t,'Marta',null),/più deleghe/);
});
