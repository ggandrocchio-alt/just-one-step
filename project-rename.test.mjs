import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {demo,parse,renameProject,oneLine,addProject} from './model.mjs';
const src=fs.readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const read=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
const original=addProject(demo,'Secondo progetto','Obiettivo','Azione');
const [a,b]=parse(original).projects;
assert.ok(a&&b);
let opened,routes=0;
const ctx={
 text:original,chosen:b.name,reviewQueue:[a.name,b.name],
 oneLine,renameProject,canEdit:()=>true,
 formDialog(title,fields,save){opened={title,fields,save}},
 change(fn){try{ctx.text=fn();return true}catch{return false}},
 writeRoute(mode){assert.equal(mode,'replace');routes++}
};
vm.createContext(ctx);
vm.runInContext(read('function renameProjectDialog(p)','function projectHeaderTools(p)'),ctx);
ctx.renameProjectDialog(a);
assert.equal(opened.title,'Rinomina progetto');
assert.equal(opened.fields[0][2],a.name);
assert.equal(opened.save([b.name]),false);
assert.equal(ctx.text,original);
assert.equal(ctx.reviewQueue[0],a.name);
assert.equal(opened.save(['Nuovo nome di prova']),true);
const updated=parse(ctx.text).projects;
assert.equal(updated[0].name,'Nuovo nome di prova');
assert.equal(ctx.chosen,b.name);
assert.equal(ctx.reviewQueue[0],'Nuovo nome di prova');
assert.equal(routes,1);
for(const key of ['actions','areas','closed','end','dates','emblem'])assert.deepEqual(updated[0][key],a[key],key);
assert.match(read('function renderProjects(q)','function modal(title)'),/renameProjectDialog\(x\)/);
assert.match(read('function projectHeaderTools(p)','function deleteProject(p)'),/tool\('Rinomina progetto','edit',\(\)=>renameProjectDialog\(p\)\)/);
console.log('Lista → Rinomina: nome precompilato, nomi duplicati rifiutati e dati progetto preservati.');
