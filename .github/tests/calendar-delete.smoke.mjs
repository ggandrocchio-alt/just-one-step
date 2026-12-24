import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,setArea,setProjectSchedule,setProjectDate,setCalendarDate,parse,appendSingle,modifyAction} from '../../model.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'));
import {createSlottedAction} from '../../today-agenda.mjs';
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
let projects=addProject(demo,'Auto','Tagliando concluso','Prenota il tagliando');
projects=addProject(projects,'Casa','Spesa fatta','Prepara la lista');
projects=setArea(projects,'Casa',null,'Famiglia','#3048a5');
projects=addProject(projects,'Senza Next');
projects=setProjectDate(projects,'Casa',null,date,'Appuntamento di prova');
projects=setProjectSchedule(projects,'Casa',{date,time:'09:15',kind:'weekly',zone:'Europe/Rome'});
projects=appendSingle(projects,'Scrivi a Marco');
projects=setCalendarDate(projects,'Casa',null,{date,title:'Due eventi omonimi',time:'08:00',zone:'Europe/Rome'});
projects=setCalendarDate(projects,'Casa',null,{date,title:'Due eventi omonimi',time:'10:00',zone:'Europe/Rome'});
projects=setCalendarDate(projects,'Azioni singole',null,{date,title:'Evento autonomo',time:'15:00',zone:'Europe/Rome'});
projects=createSlottedAction(projects,'Azioni singole','Azione nello slot',date,'20:00','Europe/Rome');
projects=createSlottedAction(projects,'Azioni singole','Altra nello slot',date,'20:00','Europe/Rome');
const fixture={version:1,migrationId:'m_'+'1'.repeat(64),revision:1,projectsMarkdown:projects,inboxMarkdown:'# Inbox\n\n## Da chiarire\n\n- Una voce\n'};
const remote=setProjectSchedule(projects,'Auto',{date,time:'11:15',kind:'once',zone:'Europe/Rome'});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 for(const device of [{viewport:{width:393,height:873},hasTouch:true,isMobile:true},{viewport:{width:1280,height:900}}]){
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',...device});
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/firebase-workspace/adapter.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
 let shared=${JSON.stringify(fixture)};let other={...shared,revision:1};let saves=0,auth;
 window.testSwitch=()=>auth({uid:'second-test',getIdToken:async()=> 'test'});
 window.testChange=p=>{shared={...shared,revision:shared.revision+1,projectsMarkdown:p};};window.testState=()=>({shared,saves});
 export function onAuth(f){auth=f;queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
 export function signIn(){} export function signOut(){}
 export async function fetchWorkspace(uid){return uid==='second-test'?other:shared}
 export async function saveWorkspace(u,previous,p,i){
  saves++;
  if(u==='second-test')throw Error('Unexpected crossover write');
  if(previous.revision!==shared.revision)throw Object.assign(Error('Modifica concorrente'),{code:'workspace-conflict'});
  shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared;
 }`}));
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
 await page.goto(url);await page.locator('#openFocus').waitFor();
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));


 const agenda=page.locator('#todayAgenda');
 const target=agenda.getByRole('button',{name:'Due eventi omonimi',exact:true}).first();
 await target.waitFor();await target.click();
 const detail=page.locator('dialog[open]');
 assert.match(await detail.innerText(),/Dettaglio evento/);assert.match(await detail.innerText(),/08:00/);
 page.once('dialog',dialog=>dialog.dismiss());await detail.getByRole('button',{name:'Elimina',exact:true}).click();
 assert.equal(await detail.count(),1);
 page.once('dialog',dialog=>dialog.accept());await detail.getByRole('button',{name:'Elimina',exact:true}).click();
 await page.waitForFunction(()=>window.testState().shared.projectsMarkdown.match(/Due eventi omonimi/g)?.length===1);
 assert.equal(await agenda.getByRole('button',{name:'Due eventi omonimi',exact:true}).count(),1);
 await nav('calendar');
 const calendar=page.frameLocator('iframe.calendar-frame');
 const dateButton=calendar.getByRole('button',{name:/10:00, Due eventi omonimi, Data/});
 await dateButton.waitFor();await dateButton.click();
 assert.match(await detail.innerText(),/10:00/);
 page.once('dialog',dialog=>dialog.accept());await detail.getByRole('button',{name:'Elimina',exact:true}).click();
 await page.waitForFunction(()=>!window.testState().shared.projectsMarkdown.includes('Due eventi omonimi'));
 await dateButton.waitFor({state:'detached'});
 await calendar.locator('body').evaluate(()=>parent.postMessage({type:'jos-calendar-open-date',token:'stale-token',sequence:1},location.origin));
 await calendar.getByText('Evento non più disponibile. Aggiorna il calendario.',{exact:true}).waitFor();
 assert.equal(await detail.count(),0);
 await calendar.getByRole('button',{name:/15:00, Evento autonomo, Data/}).click();
 assert.match(await detail.innerText(),/Evento autonomo/);
 const saved=await page.evaluate(()=>window.testState().saves);
 await page.evaluate(()=>window.testSwitch());
 await detail.waitFor({state:'hidden'});
 await page.waitForFunction(()=>!document.body.classList.contains('firebase-locked'));
 assert.equal(await page.evaluate(()=>window.testState().saves),saved);
 await fit();assert.deepEqual(errors,[]);
 await context.close();
 console.log('Calendar delete desktop/mobile smoke OK',device.viewport.width);
 }
}finally{await browser.close();}
