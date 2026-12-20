import test from 'node:test';
import assert from 'node:assert/strict';
import {demo, parse, addProject} from './model.mjs';

test('a project can be created with just its title and an empty, editable section', () => {
  const raw=addProject(demo,'  Solo titolo  ','  ',' ');
  const p=parse(raw).projects[0];
  assert.equal(p.name,'Solo titolo');
  assert.equal(p.end,'');
  assert.equal(p.actions.length,0);
  assert.equal(p.next,undefined);
  assert.match(raw,/## Solo titolo\n/);
  assert.equal(parse(raw).projects[1].name,parse(demo).projects[0].name);
});
test('End and Next may be entered independently', () => {
  const onlyEnd=parse(addProject(demo,'Solo End','Fine','')).projects[0];
  assert.equal(onlyEnd.end,'Fine');
  assert.equal(onlyEnd.actions.length,0);
  const onlyNext=parse(addProject(demo,'Solo Next','','Primo passo')).projects[0];
  assert.equal(onlyNext.end,'');
  assert.equal(onlyNext.next.label,'Primo passo');
  assert.equal(parse(addProject(demo,'Solo argomento')).projects[0].name,'Solo argomento');
});
test('a blank or duplicate title is still rejected', () => {
  assert.throws(()=>addProject(demo,'  '),/nome del progetto/);
  assert.throws(()=>addProject(demo,'test · gita in famiglia'),/già/);
});
