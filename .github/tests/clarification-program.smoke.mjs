import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,setProjectDate,parse,calendarDateDetails,noteEntries,actionDetails,SOLO,saveNote,withDiscussion} from '../../model.mjs';
import {parseInbox} from '../../firebase-workspace/inbox.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'));
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const future=new Date(now);future.setDate(future.getDate()+1);const tomorrow=[future.getFullYear(),String(future.getMonth()+1).padStart(2,'0'),String(future.getDate()).padStart(2,'0')].join('-');
let projects=addProject(demo,'Casa','Obiettivo','Azione esistente');
projects=setProjectDate(projects,'Casa',null,date,'Appuntamento già esistente');
projects=saveNote(projects,'Casa',null,'Nota progetto preesistente','Contenuto');
const attachment='33333333-4444-4555-8666-777777777777';
const inbox='# Inbox\n\n## Da chiarire\n\n- 2026-03-01 — Promuovi nota<br>Riga due <!-- gtddemo:multiline --> <!-- gtddemo:allegati='+attachment+' --> <!-- gtddemo:discuss-with=TWFydGE -->\n- 2026-03-02 — Evento autonomo\n- 2026-03-03 — Evento progetto\n- 2026-03-04 — Azione da idea\n- 2026-03-05 — Non eliminarmi\n\n## Prima o poi\n\n- 2026-03-06 — Idea futura\n\n## Riferimenti\n\n- 2026-03-07 — Nota generica esistente\n';
const fixture={version:1,migrationId:'m_'+'1'.repeat(64),revision:1,projectsMarkdown:projects,inboxMarkdown:inbox};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 for(const device of [{viewport:{width:393,height:873},hasTouch:true,isMobile:true},{viewport:{width:1280,height:900}}]){
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',...device});
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(18000);page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
 await context.route('**/firebase-workspace/adapter.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
 let shared=${JSON.stringify(fixture)};let fail=false;
 window.failNext=()=>{fail=true;};window.testState=()=>shared;
 export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
 export function signIn(){} export function signOut(){}
 export async function fetchWorkspace(){return shared}
 export async function saveWorkspace(u,previous,p,i){
  if(fail){fail=false;throw Object.assign(Error('Salvataggio simulato fallito'),{code:'unavailable'});}
  if(previous.revision!==shared.revision)throw Object.assign(Error('Conflitto'),{code:'workspace-conflict'});
  shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared;
 }`}));
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
 await page.goto(url);await page.locator('#openFocus').waitFor();
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(await page.locator('.mobile-nav button').allTextContents(),['Home','Inbox','Azioni','Progetti','Revisione']);
 await nav('inbox');assert.equal(await page.locator('#inboxTabs').count(),0);
 assert(!(await page.locator('#captures').innerText()).includes('Idea futura'));assert(!(await page.locator('#captures').innerText()).includes('Marta'));
 const clarify=async (name,choice)=>{await page.locator('#captures .captureRow').filter({hasText:name}).getByRole('button',{name:'Chiarisci',exact:true}).click();
  const d=page.locator('.clarify-sheet');await d.getByText(choice,{exact:true}).click();await d.getByRole('button',{name:'Salva',exact:true}).click();};
 await clarify('Promuovi nota','Data di cattura');
 let d=page.locator('dialog[open]');assert.equal(await d.getByLabel('Data di cattura (facoltativa)').inputValue(),'2026-03-01');
 await d.getByLabel('Data di cattura (facoltativa)').fill('2026-03-10');await d.getByRole('button',{name:'Salva',exact:true}).click();
 await page.waitForFunction(()=>window.testState().inboxMarkdown.includes('2026-03-10'));
 let row=parseInbox((await page.evaluate(()=>window.testState())).inboxMarkdown).rows.inbox[0];assert.equal(row.date,'2026-03-10');assert.match(row.suffix,new RegExp(attachment));
 await clarify('Promuovi nota','Aggiungi a un progetto');d=page.locator('dialog[open]');
 await d.getByRole('button',{name:'Scegli un progetto'}).click();await page.locator('.clarify-project-picker').getByRole('button',{name:'Casa',exact:true}).click();await d.locator('[data-kind="note"]').click();await d.getByLabel('Titolo',{exact:true}).fill('Nota promossa');
 await page.evaluate(()=>window.failNext());await d.getByRole('button',{name:'Salva',exact:true}).click();
 await d.getByText(/Salvataggio non confermato/).waitFor();
 assert.match((await page.evaluate(()=>window.testState())).inboxMarkdown,/Promuovi nota/);
 assert.equal(await page.locator('#captures .captureRow').filter({hasText:'Promuovi nota'}).count(),1);
 await d.getByRole('button',{name:'Salva',exact:true}).click();await d.waitFor({state:'hidden'});
 let state=await page.evaluate(()=>window.testState()),q=parse(state.projectsMarkdown);
 const created=noteEntries(q,q.projects.find(p=>p.name==='Casa')).find(n=>n.title==='Nota promossa');
 assert(created);assert.match(created.body,/Promuovi nota\nRiga due/);assert.equal(created.attachment,attachment);assert.equal(created.person,'Marta');
 assert(!state.inboxMarkdown.includes('Promuovi nota'));
 await clarify('Evento autonomo','Data');d=page.locator('dialog[open]');
 await d.getByLabel('Data dell’evento').fill(date);await d.getByLabel('Orario (facoltativo)').fill('09:20');await d.getByRole('button',{name:'Salva',exact:true}).click();await d.waitFor({state:'hidden'});
 state=await page.evaluate(()=>window.testState());q=parse(state.projectsMarkdown);
 assert.equal(q.solo.dates.length,1);assert.equal(calendarDateDetails(q.solo.dates[0]).time,'09:20');
 await clarify('Evento progetto','Aggiungi a un progetto');d=page.locator('dialog[open]');
 await d.getByRole('button',{name:'Scegli un progetto'}).click();await page.locator('.clarify-project-picker').getByRole('button',{name:'Casa',exact:true}).click();await d.locator('[data-kind="date"]').click();await d.getByLabel('Data dell’evento').fill(tomorrow);await d.getByLabel('Orario (facoltativo)').fill('10:45');await d.getByRole('button',{name:'Salva',exact:true}).click();await d.waitFor({state:'hidden'});
 await clarify('Azione da idea','Aggiungi a un progetto');d=page.locator('dialog[open]');
 await d.getByRole('button',{name:'Scegli un progetto'}).click();await page.locator('.clarify-project-picker').getByRole('button',{name:'Casa',exact:true}).click();await d.locator('[data-kind="action"]').click();await d.getByLabel('Contesto (facoltativo)').fill('Casa');
 await d.getByRole('button',{name:'Salva',exact:true}).click();await d.waitFor({state:'hidden'});
 state=await page.evaluate(()=>window.testState());q=parse(state.projectsMarkdown);const casa=q.projects.find(p=>p.name==='Casa');assert.equal(casa.dates.length,2);assert.equal(actionDetails(casa.actions.at(-1)).context,'Casa');
 await page.locator('#captures .captureRow').filter({hasText:'Non eliminarmi'}).getByRole('button',{name:'Chiarisci',exact:true}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Elimina',exact:true}).click();
 page.once('dialog',dialog=>dialog.dismiss());await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 assert.match((await page.evaluate(()=>window.testState())).inboxMarkdown,/Non eliminarmi/);await page.locator('.clarify-sheet').getByRole('button',{name:'Annulla'}).click();
 await nav('notes');const notes=page.locator('#notesView');
 assert.match(await notes.innerText(),/Nota generica esistente/);assert.match(await notes.innerText(),/Nota promossa/);assert.match(await notes.innerText(),/Nota progetto preesistente/);await fit();
 await notes.locator('.notes-project-row').filter({hasText:'Nota promossa'}).getByRole('button',{name:'Apri progetto'}).click();assert.match(await page.locator('#detail').innerText(),/Casa/);assert(await page.locator('#detail .project-detail-areas').getByRole('button',{name:'＋ Area'}).isVisible());
 await nav('calendar');const cal=page.frameLocator('.calendar-frame');
 await cal.locator('[data-layout="program"]').click();
 const list=cal.locator('#selectedAgenda');await list.getByText('Evento autonomo',{exact:true}).waitFor();await list.getByText('Evento progetto',{exact:true}).waitFor();
 assert.equal(await list.getByText('Evento autonomo',{exact:true}).count(),1);assert.equal(await list.getByText('Evento progetto',{exact:true}).count(),1);
 assert.match(await list.innerText(),/09:20/);assert.match(await list.innerText(),/10:45/);
 await cal.locator('[data-layout="timeline"]').click();
 const frame=page.frames().find(f=>f.url().includes('/calendar/index.html'));
 await frame.evaluate(day=>{const target=document.getElementById(day),scroller=document.getElementById('scroll');scroller.scrollTop+=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-4;},tomorrow);
 const topDay=()=>frame.evaluate(()=>{const top=document.getElementById('scroll').getBoundingClientRect().top+5;return [...document.querySelectorAll('.day')].find(x=>x.getBoundingClientRect().bottom>top)?.id;});
 await page.waitForFunction(()=>true);const before=await topDay();assert.equal(before,tomorrow);
 await cal.locator('#hours').click();assert.equal(await topDay(),before);
 await cal.locator('#less').click();assert.equal(await topDay(),before);
 await fit();assert.deepEqual(errors,[]);
 await context.close();console.log('Clarification/Notes/Programma/zoom smoke OK',device.viewport.width);
 }
}finally{await browser.close();}
