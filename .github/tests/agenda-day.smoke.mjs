import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,setArea,setProjectSchedule,setProjectDate,parse,appendSingle,modifyAction} from '../../model.mjs';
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
 let shared=${JSON.stringify(fixture)};let saves=0;
 window.testChange=p=>{shared={...shared,revision:shared.revision+1,projectsMarkdown:p};};window.testState=()=>({shared,saves});
 export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
 export function signIn(){} export function signOut(){}
 export async function fetchWorkspace(){return shared}
 export async function saveWorkspace(u,previous,p,i){
  saves++;
  if(previous.revision!==shared.revision)throw Object.assign(Error('Modifica concorrente'),{code:'workspace-conflict'});
  shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared;
 }`}));
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
 await page.goto(url);await page.locator('#openFocus').waitFor();
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

 const agenda=page.locator('#todayAgenda');
 await agenda.getByRole('checkbox',{name:'Completa Azione nello slot'}).waitFor();
 assert.equal(await agenda.getByText('Altra nello slot',{exact:true}).count(),1);
 await agenda.getByRole('checkbox',{name:'Completa Azione nello slot'}).click();
 await page.waitForFunction(()=>window.testState().shared.projectsMarkdown.includes('- [x] Azione nello slot'));
 assert.equal(await agenda.getByRole('checkbox',{name:'Riapri Azione nello slot'}).isChecked(),true);
 await agenda.getByRole('button',{name:'Crea evento o azione alle 20:00'}).click();
 await page.getByRole('button',{name:'Crea azione',exact:true}).click();
 await page.locator('dialog[open]').getByLabel('Titolo').fill('Terza nello slot');
 assert.equal(await page.locator('dialog[open]').getByLabel('Orario').inputValue(),'20:00');
 await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await agenda.getByText('Terza nello slot',{exact:true}).waitFor();
 await agenda.getByRole('button',{name:'Crea evento o azione alle 20:00'}).click();
 await page.getByRole('button',{name:'Crea evento',exact:true}).click();
 await page.locator('dialog[open]').getByLabel('Titolo').fill('Evento nello slot');
 await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await agenda.getByText('Evento nello slot',{exact:true}).waitFor();
 await agenda.getByRole('button',{name:'3h',exact:true}).click();
 assert.equal(await agenda.locator('.agenda-slot').count(),12);
 await agenda.getByRole('button',{name:'24h',exact:true}).click();
 await agenda.getByRole('checkbox',{name:'Riapri Azione nello slot'}).click();
 await page.waitForFunction(()=>window.testState().shared.projectsMarkdown.includes('- [ ] Azione nello slot'));
 assert.equal(await agenda.getByRole('button',{name:'Google Calendar non collegato'}).isDisabled(),true);
 await fit();assert.deepEqual(errors,[]);
 await context.close();
 console.log('Agenda day desktop/mobile smoke OK',device.viewport.width);
 }
}finally{await browser.close();}
