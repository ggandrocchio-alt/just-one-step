import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,appendSingle,setProjectDate} from '../../model.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'),'Use JOS_TEST_URL pointing to a local static server with a trailing slash.');
let projects=addProject(demo,'Auto','Tagliando concluso','Prenota il tagliando');
projects=addProject(projects,'Casa','Spesa fatta','Prepara la lista');
projects=appendSingle(projects,'Scrivi a Marco',{context:'Telefono',description:'Dopo le 16'});
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
projects=setProjectDate(projects,'Casa',null,date,'Appuntamento di prova');
const fixture={version:1,migrationId:'m_'+'1'.repeat(64),revision:1,projectsMarkdown:projects,inboxMarkdown:'# Inbox\n\n## Da chiarire\n\n- Un preventivo\n'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
async function open(device){
 const context=await browser.newContext({serviceWorkers:'block',...device});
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
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
 await page.goto(url);
 await page.locator('#openFocus').waitFor();
 return {page,context,errors};
}
try {
 const {page,context,errors}=await open({viewport:{width:393,height:873},hasTouch:true,isMobile:true});
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const fit=async name=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow: '+name);
 assert.equal(await page.locator('#focus').textContent(),'Prepara la lista');
 assert.deepEqual(await page.locator('#homeUpcoming strong').allTextContents(),['Prenota il tagliando','Controllare il meteo']);
 await fit('Home');
 await page.locator('#openFocus').click();
 await page.locator('#detail').waitFor(); assert.match(await page.locator('#detail').innerText(),/Casa/);await fit('scheda');
 await nav('projects');await page.locator('#projectSearch').waitFor();
 await page.locator('#projectSearch').fill('Auto');assert.equal(await page.locator('#projects .group').count(),1);
 await page.locator('#projects .project-rename').click();await page.getByLabel('Nome',{exact:true}).fill('Auto di prova');await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();assert.match(await page.locator('#projects').innerText(),/Auto di prova/);
 await nav('actions');await page.locator('#actionsView').waitFor();
 await page.locator('#actionSearch').fill('Scrivi a Marco');await page.locator('#actionResults .action-title').first().click();
 await page.getByLabel('Descrizione (facoltativa)',{exact:true}).fill('Dopo le 17');await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await page.locator('#actionResults .action-title').first().click();assert.equal(await page.getByLabel('Descrizione (facoltativa)',{exact:true}).inputValue(),'Dopo le 17');await page.keyboard.press('Escape');
 assert.match(await page.locator('#actionResults').innerText(),/Dopo le 17/);await fit('Azioni');
 await page.locator('#gtdModes [data-gtd-view="waiting"]').click();assert.equal(await page.locator('#gtdModes [aria-pressed=true]').getAttribute('data-gtd-view'),'waiting');
 await nav('inbox');await page.locator('#captureText').fill('Idea nuova di prova');await page.locator('#capture').locator('button[type=submit],button:not([type])').first().click();assert.match(await page.locator('#captures').innerText(),/Idea nuova di prova/);
 for(const [route,view] of [['someday','somedayView'],['closed','projectsView'],['routines','routinesView'],['scheduled','scheduledView'],['review','reviewView'],['calendar','calendarView']]){
  await nav(route);await page.locator('#'+view).waitFor();await fit(route);
 }
 const calendar=page.frameLocator('.calendar-frame');
 await calendar.locator('#today').click();
 {
  const event=calendar.locator('#dayAgenda .event').getByText('Appuntamento di prova');await event.waitFor();
  await calendar.locator('#monthNext').click();assert(!(await event.isVisible()));
  await calendar.locator('#monthPrev').click();await calendar.locator('[data-date="'+date+'"]').click();await event.waitFor();
  await calendar.locator('#timelineView').click();assert(await calendar.locator('#days').isVisible());
  await calendar.locator('#agendaView').click();await event.waitFor();
 }
 await nav('review');await page.locator('#menuToggle').click();await page.locator('#appearance').selectOption('dark');await page.locator('#drawerClose').click();
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.match(await page.locator('.reviewCard').innerText(),/Senza area/);
 {await page.locator('#drawer').waitFor({state:'hidden'});}
 await page.locator('#reviewNext').click();assert.match(await page.locator('#reviewCounter').innerText(),/^2 di /);
 await page.locator('#syncIndicator').click(); await page.locator('#firebaseSyncDialog[open]').waitFor(); await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);await context.close();
 console.log('Mobile: priorities, project rename, GTD edit/filter, Inbox, archive, routines, schedules, review, calendar, dark and sync dialog OK.');
 const wide=await open({viewport:{width:1280,height:800}});
 await wide.page.locator('#menuToggle').click();await wide.page.locator('#drawer [data-view="projects"]').click();await wide.page.locator('#projectSearch').waitFor(); await wide.page.locator('#detail').waitFor();
 assert(await wide.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(wide.errors,[]);await wide.context.close();
 console.log('Desktop: project list and detail, no horizontal overflow or runtime errors.');
 {
  const sw=await browser.newContext({serviceWorkers:'allow'}),p=await sw.newPage();await p.goto(url);
  await p.waitForFunction(()=>navigator.serviceWorker.controller,undefined,{timeout:10000});
  const names=await p.evaluate(()=>caches.keys());assert(names.some(x=>x.endsWith('-v16')));
  assert(await p.evaluate(url=>caches.match(url).then(Boolean),url));
  const child=await sw.newPage();await sw.setOffline(true);await child.goto(url,{waitUntil:'domcontentloaded'});assert.match(await child.title(),/Just One Step/);await sw.close();
  console.log('PWA: service worker controls nested path; v16 shell loads offline.');
 }
} finally {await browser.close();}
