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
 await page.locator('#openCapture').click();const capture=page.locator('#captureDialog');
 assert.equal(await capture.locator('#captureDiscard').count(),0);
 await capture.getByLabel('Titolo',{exact:true}).fill('Titolo nuovo');
 await capture.getByLabel('Descrizione (facoltativa)',{exact:true}).fill('Descrizione nuova');
 await capture.locator('.writing-footer').getByRole('button',{name:'Salva'}).click();
 await page.waitForFunction(()=>window.testState().inboxMarkdown.includes('Titolo nuovo'));
 assert.equal(await row('Titolo nuovo').locator('.capture-title').innerText(),'Titolo nuovo');
 assert.equal(await row('Titolo nuovo').locator('.capture-description').innerText(),'Descrizione nuova');
 await row('Titolo nuovo').getByRole('button',{name:'Chiarisci'}).click();
 let d=page.locator('.clarify-sheet[open]');await d.getByText('Note',{exact:true}).click();
 await d.getByRole('button',{name:'Salva',exact:true}).click();
 d=page.locator('dialog[open]');await d.getByLabel('Cerca una nota esistente').fill('generica');
 const target=d.locator('.clarify-note-results button').filter({hasText:'Nota generica'});assert.equal(await target.count(),1);
 page.once('dialog',dialog=>dialog.accept());await target.click();
 await d.waitFor({state:'hidden'});await page.waitForFunction(()=>window.testState().inboxMarkdown.includes('#### Titolo nuovo'));
 let state=parseInbox((await page.evaluate(()=>window.testState())).inboxMarkdown);
 assert.equal(state.rows.inbox.length,4);assert.match(state.rows.references[0].text,/Nota generica\n\n#### Titolo nuovo\nDescrizione nuova/);
 await row('Tre').getByRole('button',{name:'Opzioni voce'}).click();
 page.once('dialog',dialog=>dialog.accept());await page.locator('dialog[open]').getByText('Elimina',{exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.closest('.captureRow')?.textContent?.includes('Quattro'));
 await page.waitForFunction(()=>!window.testState().inboxMarkdown.includes(' — Tre'));
 assert.deepEqual(errors,[]);
 await context.close();
 }
}finally{await browser.close();}
console.log('Inbox title+description, searchable append, and preceding focus passed on mobile and desktop.');
