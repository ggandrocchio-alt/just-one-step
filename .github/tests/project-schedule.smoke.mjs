import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {demo,addProject,appendSingle,setProjectDate,closeProject,parse,modifyAction,actionDetails,actionReminderKey} from '../../model.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'),'Use JOS_TEST_URL pointing to a local static server with a trailing slash.');
let projects=addProject(demo,'Auto','Tagliando concluso','Prenota il tagliando');
projects=addProject(projects,'Casa','Spesa fatta','Prepara la lista');
projects=appendSingle(projects,'Scrivi a Marco',{context:'Telefono',description:'Dopo le 16'});
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
projects=setProjectDate(projects,'Casa',null,date,'Appuntamento di prova');
projects=addProject(projects,'Corso di inglese','Portare a termine il livello','Finisci il corso');
projects=closeProject(modifyAction(projects,'Corso di inglese',parse(projects).projects.find(p=>p.name==='Corso di inglese').actions[0].i,'done'),'Corso di inglese');
const uid='preview-test', routine={v:1,rev:1,id:'11111111-2222-4333-8444-555555555555',generation:1,cursor:0,title:'Routine del mattino',projectRef:'Casa',actionRef:'',schedule:null,archived:false,steps:[{id:'33333333-4444-4555-8666-777777777777',title:'Bere un bicchiere d’acqua'},{id:'55555555-6666-4777-8888-999999999999',title:'Fare stretching'}]};
const encode=value=>value===null?{nullValue:null}:Array.isArray(value)?{arrayValue:{values:value.map(encode)}}:typeof value==='string'?{stringValue:value}:typeof value==='boolean'?{booleanValue:value}:typeof value==='number'?{integerValue:String(value)}:{mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
const routineDoc={document:{name:'projects/just-one-step-test/databases/(default)/documents/users/'+uid+'/routineDefinitions/'+routine.id,fields:encode(routine).mapValue.fields,updateTime:'2026-01-01T00:00:00Z'}};
const fixture={version:1,migrationId:'m_'+'1'.repeat(64),revision:1,projectsMarkdown:projects,inboxMarkdown:'# Inbox\n\n## Da chiarire\n\n- Un preventivo\n'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const dir=process.env.JOS_SNAPSHOT_DIR;if(dir)await mkdir(dir,{recursive:true});
const snap=(page,name)=>dir?page.screenshot({path:dir+'/'+name+'.png'}):Promise.resolve();
async function open(device){
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',...device});
 const page=await context.newPage(),errors=[];
 page.setDefaultTimeout(14000);
 page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/firebase-workspace/adapter.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
  let shared=${JSON.stringify(fixture)};
  export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
  export function signIn(){} export function signOut(){}
  export async function fetchWorkspace(){return shared}
  export async function saveWorkspace(u,previous,p,i){shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared}
 `}));
 let failDefinition=false;
 const records=new Map([[routineDoc.document.name,routineDoc.document]]);
 let releaseHistory;
 const history=new Promise(r=>releaseHistory=r);
 await context.route('https://firestore.googleapis.com/**',async route=>{
  const request=route.request(), payload=request.postDataJSON(), docUrl=request.url().split('/v1/')[1];
  if(docUrl.endsWith(':runQuery')){
   const query=payload.structuredQuery;
   if(query.from[0].collectionId==='routineDefinitions')return route.fulfill({json:[...records.values()].map(document=>({document}))});
   if(query.where?.compositeFilter)await history;
   return route.fulfill({json:[]});
  }
  if(docUrl.endsWith(':commit')){
   if(failDefinition&&payload.writes.some(w=>w.update?.name.includes('/routineDefinitions/'))){
    failDefinition=false;return route.fulfill({status:503,json:{error:{message:'Interruzione simulata'}}});
   }
   for(const {update} of payload.writes){records.set(update.name,{...update,updateTime:'2026-01-01T00:00:00Z'});}
   return route.fulfill({json:{writeResults:[{}]}});
  }
  const doc=records.get(docUrl);
  return route.fulfill(doc?{json:doc}:{status:404,json:{error:{status:'NOT_FOUND'}}});
 });
 await page.goto(url);
 await page.locator('#openFocus').waitFor();
 return {page,context,errors,releaseHistory,failNextDefinition:()=>{failDefinition=true;}};
}
try{
 const {page,context,errors,releaseHistory}=await open({viewport:{width:393,height:873},hasTouch:true,isMobile:true});
 const chosen=new Date(now.getFullYear(),now.getMonth(),now.getDate()+2);
 const day=[chosen.getFullYear(),String(chosen.getMonth()+1).padStart(2,'0'),String(chosen.getDate()).padStart(2,'0')].join('-');
 await page.locator('#menuToggle').click();
 await page.locator('#drawer [data-view="scheduled"]').click();
 const host=page.locator('#scheduledView');
 await host.getByRole('button',{name:'Programma un progetto'}).click();
 await page.locator('dialog[open]').locator('select').first().selectOption('Casa');
 await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 const editor=page.locator('dialog[open]');
 await editor.getByLabel('Prima data',{exact:true}).fill(day);
 await editor.getByLabel('Orario',{exact:true}).fill('09:15');
 await editor.locator('select').first().selectOption('weekly');
 await editor.getByRole('button',{name:'Salva',exact:true}).click();
 await host.getByRole('button',{name:'Casa',exact:true}).waitFor();
 assert.match(await host.locator('.scheduled-projects').innerText(),/Ogni settimana/);
 await host.getByRole('button',{name:'Mostra progetto in Timeline',exact:true}).click();
 const calendar=page.frameLocator('.calendar-frame');
 const target=calendar.locator('[id="'+day+'"]');
 const event=target.locator('.event').filter({hasText:'Casa'});
 await event.waitFor();assert.equal(await event.count(),1);
 assert.match(await event.innerText(),/09:15 · Progetto/);
 releaseHistory();
 await page.locator('#menuToggle').click();
 await page.locator('#drawer [data-view="scheduled"]').click();
 await host.getByRole('button',{name:'Modifica pianificazione',exact:true}).click();
 await page.locator('dialog[open]').getByRole('button',{name:'Rimuovi pianificazione',exact:true}).click();
 await host.getByText('Nessun progetto schedulato.',{exact:true}).waitFor();
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('Project schedule mobile smoke OK');
}finally{await browser.close();}
