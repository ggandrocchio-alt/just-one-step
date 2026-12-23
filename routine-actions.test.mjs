import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matches} from './model.mjs';
import {createRoutineUi} from './routines-view.mjs?v=39';
const app = readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const html = readFileSync(new URL('./index.html',import.meta.url),'utf8');
const lists = [...html.matchAll(/data-gtd-view="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(lists,['projects','context','waiting','discuss','routines']);
class Element {
  constructor(tag,txt='',cls=''){this.tag=tag;this.own=txt??'';this.className=cls??'';this.children=[];this.attrs={};this.dataset={};this.value='';}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  get textContent(){return String(this.own)+this.children.map(n=>n.textContent).join(' ');}
  set textContent(value){this.own=value;this.children=[];}
  get firstChild(){return this.children[0];}
  setAttribute(k,v){this.attrs[k]=v;}
  querySelectorAll(){return this.children;}
}
const el=(tag,txt,cls)=>new Element(tag,txt,cls);
const btn=(txt,fn,cls)=>Object.assign(el('button',txt,cls),{onclick:fn});
globalThis.window={addEventListener(){},removeEventListener(){}};
globalThis.document={hidden:true};
let openedTimeline=null, openedProject=null, changed=0;
const scheduled={kind:'daily',date:'2030-01-01',time:'09:00',zone:'Europe/Rome',every:1,weekdays:0};
const morning={id:'morning',title:'Routine mattina',projectRef:'Casa',steps:[{id:'one',title:'Leggere'}],schedule:scheduled,archived:false};
const evening={id:'evening',title:'Routine sera',projectRef:'Casa',steps:[{id:'two',title:'Riposare'}],schedule:null,archived:false};
const reminder={id:'reminder',title:'Azione separata',steps:[],schedule:{...scheduled,kind:'once'},archived:false};
const due={id:'active_morning',definitionId:'morning',title:morning.title,projectRef:morning.projectRef,steps:morning.steps,checked:[],routine:true,status:'active',dueAt:1893484800000};
const routineFeature=createRoutineUi({
  transport:{watch(_uid,ok){ok({plans:[morning,evening,reminder],occurrences:[due]});return ()=>{};}},
  el,btn,changed:()=>changed++,openTimeline:when=>openedTimeline=when,openProject:name=>openedProject=name
});
const ids=Object.fromEntries(['singleAction','actionSearch','actionResults','gtdModes','gtdContexts','gtdTop'].map(k=>[k,el('div')]));
const $=id=>ids[id];
for(const mode of lists){const b=btn(mode,()=>{},'');b.dataset.gtdView=mode;ids.gtdModes.append(b);}
const model={projects:[]};
let gtdMode='projects';
const source=app.slice(app.indexOf('function renderActions(q){'),app.indexOf('function renderDetail(q,p,detail'));
const renderActions=new Function('$','canEdit','getMode','routineFeature','matches','el',
 'return function(q){const gtdMode=getMode();'+source+';return renderActions(q)}')($,()=>true,()=>gtdMode,routineFeature,matches,el);
const modeStart=app.indexOf("$('gtdModes').onclick=e=>{");
const modeEnd=app.indexOf("$('projectSearch').oninput",modeStart);
const modeSource=app.slice(modeStart,modeEnd);
const pickMode=new Function('$','routineFeature','parse','text','renderActions','navigate','initialMode',
 'let gtdMode=initialMode;'+modeSource+';return mode=>{$("gtdModes").onclick({target:{closest:()=>({dataset:{gtdView:mode}})}});return gtdMode;}')($,routineFeature,()=>model,'',q=>renderActions(q),()=>{},gtdMode);
const select=mode=>{gtdMode=mode;pickMode(mode);renderActions(model);};
function find(node,pattern){if(node.tag==='button'&&pattern.test(node.textContent))return node;for(const c of node.children){const found=find(c,pattern);if(found)return found;}return null;}
try{
  routineFeature.connect('test-profile');
  select('projects');
  assert.match(ids.singleAction.textContent,/Nuova azione/);
  assert.doesNotMatch(ids.actionResults.textContent,/Routine mattina|Routine sera/);
  select('routines');
  assert.equal(ids.gtdModes.children.at(-1).attrs['aria-pressed'],'true');
  assert.equal(ids.singleAction.textContent,'＋ Nuova routine');
  assert.equal(ids.actionSearch.placeholder,'Cerca routine');
  assert.match(ids.actionResults.textContent,/Routine mattina/);
  assert.match(ids.actionResults.textContent,/Routine sera/);
  assert.doesNotMatch(ids.actionResults.textContent,/Azione separata/);
  assert.equal(ids.actionResults.children.some(n=>n.className==='screen-banner'),false);
  ids.actionSearch.value='leggere';routineFeature.resetSelection();renderActions(model);
  assert.match(ids.actionResults.textContent,/Routine mattina/);
  assert.doesNotMatch(ids.actionResults.textContent,/Routine sera/);
  find(ids.actionResults,/Routine mattina/).onclick();
  assert.match(ids.actionResults.textContent,/Leggere/);
  assert.match(ids.actionResults.textContent,/Completa routine/);
  find(ids.actionResults,/Mostra in Timeline/).onclick();
  assert.equal(openedTimeline,due.dueAt);
  find(ids.actionResults,/‹ Routine/).onclick();
  assert.match(ids.actionResults.textContent,/Routine mattina/);
  assert.doesNotMatch(ids.actionResults.textContent,/Routine sera/);
  select('projects');
  assert.match(ids.singleAction.textContent,/Nuova azione/);
  assert.doesNotMatch(ids.actionResults.textContent,/Routine mattina|Routine sera/);
  console.log('Actions routine mode: entry, separate list, search, details, timeline and return OK');
}finally{routineFeature.close();}
