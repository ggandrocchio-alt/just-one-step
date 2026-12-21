import assert from 'node:assert/strict';
import test from 'node:test';
import {demo,addProject,parse,setArea,projectAreaChoices} from './model.mjs';

test('area choices reuse the current name and color, and include historical areas',()=>{
 const areas=projectAreaChoices([
  {closed:true,areas:[{name:'CASA',color:'#A63651'},{name:'Viaggi',color:'#006970'}]},
  {closed:false,areas:[{name:'Casa',color:'#2555B1'},{name:'Lavoro',color:'#13704B'}]},
 ]);
 assert.deepEqual([...areas.keys()],['area:casa','area:lavoro','area:viaggi']);
 assert.deepEqual(areas.get('area:casa'),{name:'Casa',color:'#2555B1'});
 let doc=addProject(demo,'Progetto con area');
 const {name,color}=areas.get('area:viaggi');
 doc=setArea(doc,'Progetto con area',null,name,color);
 const p=parse(doc).projects.find(p=>p.name==='Progetto con area');
 assert.deepEqual(p.areas.map(({name,color})=>({name,color})),[{name:'Viaggi',color:'#006970'}]);
 assert.ok(!p.next);
 assert.equal(p.end,'');
});
