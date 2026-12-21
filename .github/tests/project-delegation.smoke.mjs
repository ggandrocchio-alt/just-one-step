import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {demo,addProject,appendSingle,setProjectDate,closeProject,parse,modifyAction} from '../../model.mjs';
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
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/firebase-workspace/adapter.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
  let shared=${JSON.stringify(fixture)};
  export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
  export function signIn(){} export function signOut(){}
  export async function fetchWorkspace(){return shared}
  export async function saveWorkspace(u,previous,p,i){shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared}
 `}));
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:r.request().postDataJSON()?.structuredQuery?.from?.[0]?.collectionId==='routineDefinitions'?[routineDoc]:[]}));
 await page.goto(url);
 await page.locator('#openFocus').waitFor();
 return {page,context,errors};
}
try{
 const {page,context,errors}=await open({viewport:{width:393,height:873},hasTouch:true,isMobile:true});
 const menu=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const mobile=async name=>page.locator('.mobile-nav [data-view="'+name+'"]').click();
 const detail=page.locator('#detail');
 await page.locator('#openFocus').click();
 await detail.getByRole('button',{name:'Delega progetto',exact:true}).click();
 await page.getByLabel('Delegato a',{exact:true}).fill('Giulia');
 await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await detail.getByText('Delegato a Giulia',{exact:true}).waitFor();
 assert.equal(await detail.locator('.action-title span').first().textContent(),'Prepara la lista');
 await menu('home');assert.equal(await page.locator('#focus').textContent(),'Prenota il tagliando');
 await mobile('actions');
 await page.locator('#gtdModes [data-gtd-view="context"]').click();
 assert.equal(await page.locator('#actionResults .action-title').getByText('Prepara la lista',{exact:true}).count(),0);
 await page.locator('#gtdModes [data-gtd-view="waiting"]').click();
 const delegated=page.locator('.delegated-projects').getByRole('button',{name:/Casa Delegato a Giulia/});
 await delegated.waitFor();
 await delegated.click();
 await detail.getByRole('button',{name:'Modifica delega progetto',exact:true}).click();
 await page.getByLabel('Delegato a',{exact:true}).fill('Sara');
 await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await detail.getByText('Delegato a Sara',{exact:true}).waitFor();
 await page.locator('#syncIndicator').click();
 await page.locator('#firebaseSyncDialog[open]').waitFor();
 await page.keyboard.press('Escape');
 await detail.getByRole('button',{name:'Riprendi progetto',exact:true}).click();
 assert.equal(await detail.locator('.project-delegation-status').count(),0);
 assert.equal(await detail.locator('.action-title span').first().textContent(),'Prepara la lista');
 await menu('home');assert.equal(await page.locator('#focus').textContent(),'Prepara la lista');
 await mobile('projects');
 await page.locator('#filter').selectOption('delegated');
 assert.match(await page.locator('#projects').innerText(),/Nessun progetto/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);await context.close();
 console.log('Mobile: project delegate, edit, waiting list, priority shifts, resume and preserved original action');
}finally{await browser.close();}
