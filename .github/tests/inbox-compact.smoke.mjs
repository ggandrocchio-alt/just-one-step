import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demo,addProject,setArea,parse,noteEntries} from '../../model.mjs';
import {parseInbox} from '../../firebase-workspace/inbox.mjs';
const url=process.env.JOS_TEST_URL;assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname));
let projects=addProject(demo,'Studio lavoro','','');projects=setArea(projects,'Studio lavoro',null,'Ufficio','#2555B1');projects=addProject(projects,'Studio casa','','');projects=setArea(projects,'Studio casa',null,'Famiglia','#13704B');
const fixture={migrationId:'m_'+'3'.repeat(64),version:1,revision:1,projectsMarkdown:projects,inboxMarkdown:'# Inbox\n\n## Da chiarire\n\n- 2026-03-01 — Riga uno<br>Riga due &amp; segno <!-- gtddemo:multiline --> <!-- gtddemo:calendar --> <!-- gtddemo:discuss-with=TWFydGE -->\n- 2026-03-02 — Promuovi seconda\n- 2026-03-03 — Terza voce\n'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 for(const device of [{viewport:{width:393,height:873},hasTouch:true,isMobile:true},{viewport:{width:1280,height:900}}]){
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write'],...device});
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(18000);page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
 await context.route('**/firebase-workspace/adapter.mjs',route=>route.fulfill({contentType:'text/javascript',body:`
 let shared=${JSON.stringify(fixture)};window.testState=()=>shared;
 export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
 export function signIn(){} export function signOut(){}
 export async function fetchWorkspace(){return shared}
 export async function saveWorkspace(u,previous,p,i){if(previous.revision!==shared.revision)throw Object.assign(Error('Conflitto'),{code:'workspace-conflict'});shared={...previous,revision:previous.revision+1,projectsMarkdown:p,inboxMarkdown:i};return shared; }
 `}));
 await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
 // No network access to the user's account; exercise actual clipboard API.
 await page.goto(url+'#inbox');await page.locator('#captures .captureRow').first().waitFor();
 const row=name=>page.locator('#captures .captureRow').filter({hasText:name});
 await row('Riga uno').getByRole('button',{name:'Copia',exact:true}).click();
 await page.locator('#copyFeedback').getByText('Copiato').waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Riga uno\nRiga due & segno');
 assert.equal((await page.evaluate(()=>window.testState())).inboxMarkdown,fixture.inboxMarkdown);
 assert.equal(await row('Riga uno').count(),1);
 await page.locator('#multiCapture').click();assert(await page.locator('#inboxSelectionHeader').isVisible());assert(await page.locator('#quickCaptureForm').isHidden());
 assert.equal(await page.locator('#captureSelectionCount').innerText(),'0 selezionate');
 await row('Riga uno').getByRole('checkbox').check();assert.equal(await page.locator('#captureSelectionCount').innerText(),'1 selezionata');
 await row('Promuovi seconda').getByRole('checkbox').check();assert.equal(await page.locator('#captureSelectionCount').innerText(),'2 selezionate');
 const button=page.getByRole('button',{name:'Chiarisci · 2',exact:true}),rect=await button.boundingBox();
 assert(rect.y>device.viewport.height-140);
 assert.equal(await page.locator('#captureBulk').evaluate(e=>getComputedStyle(e).position),'fixed');
 assert.equal(await row('Riga uno').locator('.capture-select-indicator').evaluate(e=>getComputedStyle(e).borderRadius),'50%');
 await page.getByRole('button',{name:'Seleziona tutto',exact:true}).click();
 assert.equal(await page.locator('#captureSelectionCount').innerText(),'3 selezionate');
 await page.getByRole('button',{name:'Deseleziona tutto',exact:true}).click();
 assert.equal(await page.locator('#captureSelectionCount').innerText(),'0 selezionate');
 await page.getByRole('button',{name:'Esci dalla selezione'}).click();assert(await page.locator('#quickCaptureForm').isVisible());
 // Dynamically search case-insensitively by project name or area; clear resets all.
 await row('Riga uno').getByRole('button',{name:'Chiarisci',exact:true}).click();
 await page.locator('.clarify-sheet').getByText('Aggiungi a un progetto',{exact:true}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 let form=page.locator('.clarification-form[open]');await form.getByRole('button',{name:'Scegli un progetto'}).click();
 let picker=page.locator('.clarify-project-picker[open]');const search=picker.getByRole('searchbox',{name:'Cerca un progetto'});
 await search.fill('STÙDIO');assert.equal(await picker.locator('.project-picker-option').count(),2);
 assert.match(await picker.innerText(),/Ufficio/);assert.match(await picker.innerText(),/Famiglia/);
 await search.fill('ufficio');assert.equal(await picker.locator('.project-picker-option').count(),1);
 assert.match(await picker.locator('.project-picker-option').innerText(),/Studio lavoro/);
 await search.fill('inesistente');assert.equal(await picker.locator('.project-picker-option').count(),0);
 await picker.getByRole('button',{name:'Cancella ricerca'}).click();assert.equal(await picker.locator('.project-picker-option').count(),3);
 await picker.getByRole('button',{name:/Studio casa/}).click();await picker.waitFor({state:'hidden'});
 form=page.locator('.clarification-form[open]');await form.locator('[data-kind="note"]').click();
 // Dark theme on the actual picker and form, then save existing metadata.
 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 await form.getByRole('button',{name:'Scegli un progetto'}).click();picker=page.locator('.clarify-project-picker[open]');
 assert.notEqual(await picker.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
 await picker.getByRole('button',{name:/Studio casa/}).click();await picker.waitFor({state:'hidden'});
 await form.getByRole('button',{name:'Salva',exact:true}).click();await form.waitFor({state:'hidden'});
 const state=await page.evaluate(()=>window.testState()),q=parse(state.projectsMarkdown);
 const created=noteEntries(q,q.projects.find(p=>p.name==='Studio casa'))[0];assert.match(created.body,/Riga uno\nRiga due & segno/);assert.equal(created.person,'Marta');
 assert.equal(parseInbox(state.inboxMarkdown).rows.inbox.length,2);
 // Multi selection invokes the same picker and atomic conversion.
 await page.locator('#multiCapture').click();await page.getByRole('button',{name:'Seleziona tutto',exact:true}).click();
 await page.getByRole('button',{name:'Chiarisci · 2',exact:true}).click();
 await page.locator('.clarify-sheet').getByText('Aggiungi a un progetto',{exact:true}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 form=page.locator('.clarification-form[open]');await form.getByRole('button',{name:'Scegli un progetto'}).click();picker=page.locator('.clarify-project-picker[open]');
 await picker.getByRole('searchbox',{name:'Cerca un progetto'}).fill('famiglia');
 await picker.getByRole('button',{name:/Studio casa/}).click();await picker.waitFor({state:'hidden'});
 await form.locator('[data-kind="note"]').click();await form.getByRole('button',{name:'Salva',exact:true}).click();await form.waitFor({state:'hidden'});
 const final=await page.evaluate(()=>window.testState()),fq=parse(final.projectsMarkdown);
 assert.equal(noteEntries(fq,fq.projects.find(p=>p.name==='Studio casa')).length,3);assert.equal(parseInbox(final.inboxMarkdown).rows.inbox.length,0);
 assert(await page.locator('#inboxSelectionHeader').isHidden());assert(await page.locator('#quickCaptureForm').isVisible());assert.deepEqual(errors,[]);
 await context.close();console.log('Compact selection, clipboard, searchable project picker, batch and dark theme OK',device.viewport.width);
 }
}finally{await browser.close();}
