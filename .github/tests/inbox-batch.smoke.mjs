import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,parse,noteEntries,actionDetails,calendarDateDetails,SOLO} from '../../model.mjs';
import {parseInbox} from '../../firebase-workspace/inbox.mjs';
const url=process.env.JOS_TEST_URL;assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname));
const d=new Date(),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const attachment='33333333-4444-4555-8666-777777777777';
const fixture={migrationId:'m_'+'2'.repeat(64),version:1,revision:1,projectsMarkdown:addProject(demo,'Casa','',''),inboxMarkdown:'# Inbox\n\n## Da chiarire\n\n- '+date+' — Uno <!-- gtddemo:allegati='+attachment+' --> <!-- gtddemo:discuss-with=TWFydGE -->\n- '+date+' — Due\n- '+date+' — Tre\n- '+date+' — Quattro\n\n## Riferimenti\n\n- '+date+' — Nota generica\n'};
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
 await page.goto(url+'#inbox');await page.locator('#captures .captureRow').first().waitFor();
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();};
 const row=name=>page.locator('#captures .captureRow').filter({hasText:name});
 assert.equal(await page.locator('#wordmark').innerText(),'Inbox · 4');
 assert.equal(await page.locator('#captures .captureRow').first().locator('p').innerText(),'Quattro');
 assert.equal(await page.locator('#inboxView .screen-banner').count(),0);
 await page.locator('#openCapture').click();const capture=page.locator('#captureDialog');
 assert.equal(await capture.locator('h2').innerText(),'Cattura idea');
 await page.locator('#captureText').fill('Bozza multilinea\nSeconda riga');
 assert.match(await page.locator('#captureDraftState').innerText(),/Bozza salvata/);
 const box=await capture.boundingBox();assert(box.width>=device.viewport.width-2&&box.height>=device.viewport.height-3);
 await page.locator('#captureClose').click();await capture.waitFor({state:'hidden'});
 await nav('home');await page.locator('#quickCapture').click();assert.equal(await page.locator('#captureText').inputValue(),'Bozza multilinea\nSeconda riga');
 page.once('dialog',dialog=>dialog.dismiss());await page.locator('#captureDiscard').click();assert(await capture.isVisible());
 page.once('dialog',dialog=>dialog.accept());await page.locator('#captureDiscard').click();await capture.waitFor({state:'hidden'});
 assert.equal(await page.locator('#captureText').inputValue(),'');
 await page.locator('#quickCaptureText').fill('Quinta nuova');await page.locator('#openCapture').click();
 await page.waitForFunction(()=>window.testState().inboxMarkdown.includes('Quinta nuova'));
 assert.equal(await page.locator('#captures .captureRow').first().locator('p').innerText(),'Quinta nuova');
 assert.equal(parseInbox((await page.evaluate(()=>window.testState())).inboxMarkdown).rows.inbox.at(-1).text,'Quinta nuova');
 await row('Quinta nuova').getByRole('button',{name:'Opzioni voce'}).click();await page.locator('dialog[open]').getByRole('button',{name:'Modifica',exact:true}).click();
 let editor=page.locator('dialog.writing-editor[open]');await editor.getByLabel('Testo',{exact:true}).fill('Quinta modificata');
 await editor.getByRole('button',{name:'Chiudi e conserva la bozza'}).click();await editor.waitFor({state:'hidden'});
 assert.equal(await row('Quinta nuova').count(),1);
 await row('Quinta nuova').getByRole('button',{name:'Opzioni voce'}).click();await page.locator('dialog[open]').getByRole('button',{name:'Modifica',exact:true}).click();
 editor=page.locator('dialog.writing-editor[open]');assert.equal(await editor.getByLabel('Testo',{exact:true}).inputValue(),'Quinta modificata');
 await editor.getByRole('button',{name:'Salva',exact:true}).click();await editor.waitFor({state:'hidden'});
 await page.waitForFunction(()=>window.testState().inboxMarkdown.includes('Quinta modificata'));
 await page.locator('#multiCapture').click();await row('Uno').getByRole('checkbox').check();await row('Due').getByRole('checkbox').check();
 await page.getByRole('button',{name:'Chiarisci · 2',exact:true}).click();let dialog=page.locator('.clarify-sheet');
 await dialog.getByText('Aggiungi a un progetto',{exact:true}).click();await dialog.getByRole('button',{name:'Salva',exact:true}).click();
 dialog=page.locator('dialog[open]');await dialog.getByRole('button',{name:'Scegli un progetto'}).click();await page.locator('.clarify-project-picker').getByRole('button',{name:'Casa',exact:true}).click();
 await dialog.locator('[data-kind="note"]').click();
 await page.evaluate(()=>window.failNext());await dialog.getByRole('button',{name:'Salva',exact:true}).click();
 await dialog.getByText(/Salvataggio non confermato/).waitFor();
 assert.equal(await row('Uno').count(),1);assert.equal(await row('Due').count(),1);
 await dialog.getByRole('button',{name:'Salva',exact:true}).click();await dialog.waitFor({state:'hidden'});
 let state=await page.evaluate(()=>window.testState()),q=parse(state.projectsMarkdown),p=q.projects.find(x=>x.name==='Casa');
 let notes=noteEntries(q,p);assert.equal(notes.length,2);assert.equal(notes.find(x=>x.title==='Uno').attachment,attachment);assert.equal(notes.find(x=>x.title==='Uno').person,'Marta');
 assert.equal(await row('Uno').count(),0);assert.equal(await row('Due').count(),0);
 await page.locator('#multiCapture').click();await row('Tre').getByRole('checkbox').check();await row('Quattro').getByRole('checkbox').check();
 await page.getByRole('button',{name:'Chiarisci · 2',exact:true}).click();dialog=page.locator('.clarify-sheet');
 await dialog.getByText('Data',{exact:true}).click();await dialog.getByRole('button',{name:'Salva',exact:true}).click();
 dialog=page.locator('dialog[open]');await dialog.getByLabel('Data dell’evento').fill(date);await dialog.getByLabel('Orario (facoltativo)').fill('10:45');await dialog.getByRole('button',{name:'Salva',exact:true}).click();await dialog.waitFor({state:'hidden'});
 state=await page.evaluate(()=>window.testState());q=parse(state.projectsMarkdown);assert.equal(q.solo.dates.length,2);assert(q.solo.dates.every(x=>calendarDateDetails(x).time==='10:45'));
 assert.equal(parseInbox(state.inboxMarkdown).rows.inbox.length,1);
 assert.equal(await page.locator('#wordmark').innerText(),'Inbox · 1');
 assert.deepEqual(errors,[]);await context.close();console.log('Inbox batch and fullscreen draft smoke OK',device.viewport.width);
 }
}finally{await browser.close();}
