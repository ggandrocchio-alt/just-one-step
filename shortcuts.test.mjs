import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultShortcuts, readShortcuts, createShortcutMatcher, validateShortcuts} from './shortcuts.mjs';

const legacy={enabled:true,leader:'letter',prefix:'g',keys:{capture:'c',newProject:'n',search:'s',home:'h',inbox:'i',projects:'p'}};
const read=value=>readShortcuts(JSON.stringify(value));

test('adds Timeline to earlier preferences without changing the saved prefix, keys or enabled state',()=>{
  const existing={...legacy,enabled:false,leader:'modified',keys:{...legacy.keys,home:''}};
  assert.deepEqual(read(existing),{...existing,keys:{...existing.keys,timeline:'t'}});
});
test('keeps an occupied T and a deliberate blank Timeline assignment',()=>{
  assert.equal(read({...legacy,keys:{...legacy.keys,search:'T'}}).keys.search,'t');
  assert.equal(read({...legacy,keys:{...legacy.keys,search:'T'}}).keys.timeline,'');
  assert.equal(read({...legacy,keys:{...legacy.keys,timeline:''}}).keys.timeline,'');
  assert.throws(()=>validateShortcuts(true,{...legacy.keys,search:'t',timeline:'t'}),{shortcutId:'timeline'});
});
test('default sequential A then T opens Timeline, unless expired or typing',()=>{
  const config=defaultShortcuts(), match=createShortcutMatcher();
  assert.equal(match(config,{key:'t'},false,0),null);
  assert.equal(match(config,{key:'A'},false,100),null);
  assert.equal(match(config,{key:'T'},false,550),'timeline');
  match(config,{key:'a'},false,1000);
  assert.equal(match(config,{key:'t'},false,2501),null);
  match(config,{key:'a'},false,3000);
  assert.equal(match(config,{key:'t'},true,3100),null);
  assert.equal(match(config,{key:'t'},false,3200),null);
});
