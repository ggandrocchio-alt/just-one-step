import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,setArea,setProjectSchedule,setProjectDate,parse,appendSingle,modifyAction} from '../../model.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'));
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
let projects=addProject(demo,'Auto','Tagliando concluso','Prenota il tagliando');
projects=addProject(projects,'Casa','Spesa fatta','Prepara la lista');
projects=setArea(projects,'Casa',null,'Famiglia','#3048a5');
projects=addProject(projects,'Senza Next');
projects=setProjectDate(projects,'Casa',null,date,'Appuntamento di prova');
projects=setProjectSchedule(projects,'Casa',{date,time:'09:15',kind:'weekly',zone:'Europe/Rome'});
projects=appendSingle(projects,'Scrivi a Marco');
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
 assert.equal(await page.locator('#focus').textContent(),'Next da definire');
 assert.match(await page.locator('#todayAgenda').innerText(),/Appuntamento di prova/);
 assert.match(await page.locator('#todayAgenda').innerText(),/09:15/);
 assert.equal(await page.getByRole('button',{name:'Apri progetto',exact:true}).count(),0);
 await fit();
 await page.locator('#openFocus').click();assert.match(await page.locator('#detail').innerText(),/Senza Next/);
 await nav('home');await page.locator('#quickCapture').click();await page.locator('#captureText').fill('Nuova cattura web');
 await page.evaluate(p=>window.testChange(p),remote);
 await page.locator('#captureDialog .primary').click();
 await page.waitForFunction(()=>window.testState().shared.inboxMarkdown.includes('Nuova cattura web'));
 const merged=await page.evaluate(()=>window.testState());
 assert(merged.shared.projectsMarkdown.includes('Pianificazione progetto'));assert.equal(merged.shared.projectsMarkdown,remote);assert(merged.saves>=2);
 await nav('home');assert.match(await page.locator('#todayAgenda').innerText(),/11:15/);
 await page.locator('#quickFocus').click();const focus=page.locator('#focusView');
 assert.match(await focus.innerText(),/Prepara la lista/);
 await focus.getByRole('button',{name:'Avvia timer'}).click();await page.waitForFunction(()=>document.querySelector('#focusClock').textContent!=='00:00:00');await focus.getByRole('button',{name:'Pausa timer'}).click();
 await focus.getByRole('button',{name:'Completa azione'}).click();assert.match(await focus.innerText(),/Prenota il tagliando/);
 await page.waitForFunction(()=>window.testState().shared.projectsMarkdown.includes('- [x] Prepara la lista'));
 await focus.getByRole('button',{name:'Passa alla successiva'}).click();assert.match(await focus.innerText(),/Controllare il meteo/);
 await fit();await nav('areas');const area=page.locator('#areasView');await area.getByText('Famiglia',{exact:true}).click();
 assert.match(await area.innerText(),/1 attivi/);assert.match(await area.innerText(),/Casa/);await fit();
 await nav('review-menu');const review=page.locator('#reviewMenuView');
 assert.match(await review.innerText(),/Senza prossima azione/);
 await review.locator('summary').filter({hasText:'Senza prossima azione'}).click();
 await review.getByRole('button',{name:/Senza Next/}).click();
 await page.locator('#reviewSave').click();await nav('review-menu');
 assert.match(await review.innerText(),/Revisione non registrata · 3/);
 await fit();
 // Simultaneous edit of the same action must retain the local draft and remote version.
 await nav('focus');const activeTitle=await focus.locator('h2').textContent();
 const latest=(await page.evaluate(()=>window.testState())).shared.projectsMarkdown;
 const q=parse(latest),targetProject=q.projects.find(p=>p.actions.some(a=>a.label===activeTitle&&!a.done));
 assert(targetProject);const targetAction=targetProject.actions.find(a=>a.label===activeTitle&&!a.done);
 const changed=modifyAction(latest,targetProject.name,targetAction.i,'label','Modifica Android concorrente');
 await page.evaluate(p=>window.testChange(p),changed);
 await focus.getByRole('button',{name:'Completa azione'}).click();
 await page.waitForFunction(()=>document.querySelector('#syncIndicator').getAttribute('aria-label')==='Conflitto tra dispositivi');
 const preserved=await page.evaluate(()=>({remote:window.testState().shared.projectsMarkdown,draft:JSON.parse(localStorage.getItem('jos-firebase-draft-v1:preview-test'))}));
 assert.equal(preserved.remote,changed);assert.match(preserved.draft.projects,/\- \[x\]/);
 await fit();assert.deepEqual(errors,[]);
 await context.close();
 console.log('Today/Focus/Areas/Review/CAS smoke OK',device.viewport.width);
 }
}finally{await browser.close();}
