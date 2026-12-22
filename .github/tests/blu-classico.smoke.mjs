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
try {
 const {page,context,errors}=await open({viewport:{width:393,height:873},hasTouch:true,isMobile:true});
 const nav=async name=>{await page.locator('#menuToggle').click();await page.locator('#drawer [data-view="'+name+'"]').click();await page.locator('#drawer').waitFor({state:'hidden'});};
 const fast=async name=>{await page.locator('.mobile-nav [data-view="'+name+'"]').click();};
 const project=page.locator('#deck .reviewCard:not(.review-preview)');
 const inboxCard=page.locator('#inboxReviewView .reviewCard:not(.review-preview)');
 const inboxText=()=>inboxCard.locator('.inbox-review-copy').textContent();
 const swipe=async card=>{
  const grip=card.locator('.review-gesture');await grip.scrollIntoViewIfNeeded();
  const pad=await grip.boundingBox();assert(pad);
  const cdp=await context.newCDPSession(page);
  try{
   const point={x:pad.x+pad.width*.48,y:pad.y+pad.height*.5};
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
   for(const dx of [20,45,75,105,145])await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+dx,y:point.y}]});
   assert.notEqual(await card.evaluate(node=>getComputedStyle(node).transform),'none','the actual touch drag must move the active card');
   const behind=card.locator('xpath=..').locator('.review-preview');
   if(await behind.count()){
    assert.equal(await behind.getAttribute('aria-hidden'),'true');
    assert(await behind.evaluate(node=>node.inert));
    for(const b of await behind.locator('button').all())assert(await b.evaluate(node=>getComputedStyle(node).visibility==='visible'&&getComputedStyle(node).opacity==='1'));
    const layered=await card.evaluate(node=>{
     const rear=node.previousElementSibling,box=rear.getBoundingClientRect();
     const x=box.left+24,y=box.top+18;
     return !node.contains(document.elementFromPoint(x,y))&&node.parentNode.contains(rear);
    });assert(layered,'the preview is exposed under the moving front card');
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{await cdp.detach();}
 };
 const fit=async name=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow: '+name);
 assert.equal(await page.locator('#focus').textContent(),'Prepara la lista');
 assert.deepEqual(await page.locator('#homeUpcoming strong').allTextContents(),['Prenota il tagliando','Controllare il meteo']);
 await fit('Home');
 const shortcutCalendar=page.frameLocator('#timelineContainer iframe');
 const timelineTab=shortcutCalendar.locator('[data-layout="timeline"]'), monthTab=shortcutCalendar.locator('[data-layout="month"]');
 await page.keyboard.press('a');await page.keyboard.press('t');
 await shortcutCalendar.locator('[data-layout="timeline"][aria-pressed="true"]').waitFor();
 assert.equal(await timelineTab.getAttribute('aria-pressed'),'true');
 await monthTab.click();assert.equal(await monthTab.getAttribute('aria-pressed'),'true');
 await page.keyboard.press('a');await page.keyboard.press('t');
 await shortcutCalendar.locator('[data-layout="timeline"][aria-pressed="true"]').waitFor();
 await monthTab.click();
 await nav('home');
 await page.locator('#menuToggle').click();
 await page.locator('#keyboardSettings').click();
 assert.equal(await page.getByLabel('Vista Timeline',{exact:true}).inputValue(),'T');
 await page.keyboard.press('Escape');

 const bar=page.locator('.mobile-nav');assert(await bar.isVisible());
 assert.deepEqual(await bar.locator('button').allTextContents(),['Home','Inbox','Azioni','Progetti','Revisione']);
 assert.equal(await bar.locator('svg').count(),5);
 assert(await page.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingBottom)>=document.querySelector('.mobile-nav').offsetHeight));
 await page.locator('#menuToggle').click();
 assert.equal(await bar.evaluate(node=>{const box=node.getBoundingClientRect();return document.elementFromPoint(box.right-12,box.top+10).id;}),'scrim');
 await page.locator('#drawerClose').click();
 await snap(page,'01-home');
 await page.locator('#menuToggle').click();await page.locator('#drawer').waitFor();await snap(page,'02-menu');await page.locator('#drawerClose').click();
 await page.locator('#openFocus').click();
 await page.locator('#detail').waitFor(); assert.match(await page.locator('#detail').innerText(),/Casa/);await fit('scheda');await snap(page,'06-project-detail');
 await nav('projects');await page.locator('#projectSearch').waitFor();await snap(page,'05-projects');
 assert(await page.locator('#detail').isHidden());
 const mobileRows=page.locator('#projects>.group'), mobileUpper=mobileRows.first(), mobileLower=mobileRows.nth(1);
 const upperName=await mobileUpper.getAttribute('data-drag-key'), lowerName=await mobileLower.getAttribute('data-drag-key');
 const mobileGrip=await mobileLower.locator('.grip').boundingBox(), mobileTarget=await mobileUpper.boundingBox();
 assert(mobileGrip&&mobileTarget);
 const touch=await context.newCDPSession(page);
 const x=mobileGrip.x+mobileGrip.width/2,y=mobileGrip.y+mobileGrip.height/2;
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-18}]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:mobileTarget.y+8}]});
 await mobileUpper.locator('xpath=self::*[contains(@class,"dropmark-before")]').waitFor();
 assert.equal(await mobileUpper.evaluate(n=>getComputedStyle(n,'::after').top),'0px');
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert.equal(await mobileRows.first().getAttribute('data-drag-key'),lowerName);
 assert.equal(await mobileRows.nth(1).getAttribute('data-drag-key'),upperName);
 await touch.detach();
 // Restore order so the other smoke fixtures keep their original project priorities.
 await mobileRows.nth(1).locator('.grip').click();
 await page.locator('dialog[open]').getByRole('button',{name:'In cima',exact:true}).click();
 await page.locator('#projectSearch').fill('Auto');
 await mobileRows.first().locator('.title').click();
 assert(await page.locator('#projectSearch').isHidden());
 await page.locator('#detail .detail-back').click();
 await page.locator('#projectSearch').waitFor();
 assert.equal(await page.locator('#projectSearch').inputValue(),'Auto');
 assert(await page.locator('#detail').isHidden());
 await page.locator('#projectSearch').fill('');
 await page.locator('#addProject').click();await page.locator('dialog.project-editor').waitFor();await snap(page,'07-create-project');await page.keyboard.press('Escape');
 await page.locator('#projectSearch').fill('Auto');assert.equal(await page.locator('#projects .group').count(),1);
 await page.locator('#projects .project-rename').click();await page.getByLabel('Nome',{exact:true}).fill('Auto di prova');await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();assert.match(await page.locator('#projects').innerText(),/Auto di prova/);
 await fast('actions');await page.locator('#actionsView').waitFor();assert.equal(await bar.locator('[aria-current]').textContent(),'Azioni');await snap(page,'09-actions');
 await page.locator('#actionSearch').fill('Scrivi a Marco');
 await page.getByRole('button',{name:'Opzioni Scrivi a Marco',exact:true}).click();
 const commands=page.locator('.action-options-dialog .action-options-list');
 assert.deepEqual(await commands.getByRole('button').allTextContents(),['Modifica azione e descrizione','Delega / Metti in attesa','Programma in Timeline','Pianifica in Google Calendar','Copia per Google Tasks','Elimina azione']);
 assert.equal(await commands.locator('button svg').count(),6);await snap(page,'21-action-options');
 assert.equal(await commands.locator('button').first().evaluate(n=>getComputedStyle(n).borderTopWidth),'0px');
 await commands.getByRole('button',{name:'Modifica azione e descrizione'}).click();
 await snap(page,'10-edit-action');await page.getByLabel('Descrizione (facoltativa)',{exact:true}).fill('Dopo le 17');await page.locator('dialog[open]').getByRole('button',{name:'Salva',exact:true}).click();
 await page.locator('#actionResults .action-title').first().click();assert.equal(await page.getByLabel('Descrizione (facoltativa)',{exact:true}).inputValue(),'Dopo le 17');await page.keyboard.press('Escape');
 assert.match(await page.locator('#actionResults').innerText(),/Dopo le 17/);await fit('Azioni');
 await page.locator('#gtdModes [data-gtd-view="waiting"]').click();assert.equal(await page.locator('#gtdModes [aria-pressed=true]').getAttribute('data-gtd-view'),'waiting');
 await nav('inbox');await snap(page,'03-inbox');await page.locator('#openCapture').click();await page.locator('#captureText').fill('Idea nuova di prova');await page.locator('#capture').locator('button[type=submit],button:not([type])').first().click();assert.match(await page.locator('#captures').innerText(),/Idea nuova di prova/);
 await fast('review-menu');await page.locator('#reviewMenuView').getByRole('button',{name:/Svuota inbox/}).click();
 assert.match(await inboxText(),/Idea nuova di prova/);
 assert.equal(await page.locator('.mobile-nav [data-view=review-menu]').getAttribute('aria-current'),'page');
 const inboxPreview=page.locator('#inboxReviewView .review-preview');
 assert.equal(await inboxPreview.locator('.inbox-review-copy').textContent(),'Un preventivo');
 assert.deepEqual(await inboxPreview.locator('button').allTextContents(),await inboxCard.locator('button').allTextContents());
 await swipe(inboxCard);
 assert.equal(await inboxText(),'Un preventivo');
 await swipe(inboxCard);
 await page.getByRole('heading',{name:'Giro completato'}).waitFor();
 await page.getByRole('button',{name:'Rivedi le voci saltate'}).click();
 assert.equal(await inboxText(),'Idea nuova di prova');
 await inboxCard.getByRole('button',{name:'Passa oltre'}).click();
 assert.match(await inboxText(),/Un preventivo/);
 assert.match(await page.locator('#inboxReviewView .screen-banner').innerText(),/2 voci/);
 await snap(page,'v19-inbox-review');await nav('inbox');

 await page.getByRole('button',{name:'Chiarisci',exact:true}).first().click();await page.locator('dialog.clarify-sheet').waitFor();await snap(page,'04-clarify');
 await page.locator('.clarify-sheet').getByRole('button',{name:'Prima o poi, forse'}).click();await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 await page.locator('.clarify-sheet').waitFor({state:'hidden'});await nav('someday');assert.match(await page.locator('#somedayEntries').innerText(),/Idea nuova di prova/);await snap(page,'11-someday');
 await nav('closed');await page.locator('#projectSearch').fill('Corso');await snap(page,'08-closed');
 await nav('routines');await page.getByRole('button',{name:/Routine del mattino/}).waitFor();await snap(page,'15-routines');await page.getByRole('button',{name:/Routine del mattino/}).click();await page.getByText('Fare stretching',{exact:true}).waitFor();await snap(page,'16-routine-detail');
 await nav('scheduled');await page.locator('#scheduledView').waitFor();
 await nav('review-menu');await page.locator('#reviewMenuView').waitFor();await snap(page,'12-review-menu');
 await page.locator('#reviewMenuView').getByRole('button',{name:/Revisione ordinaria/}).click();await page.locator('#reviewIndexView').waitFor();await snap(page,'13-review-index');
 await page.locator('#reviewIndexView').getByRole('button',{name:/Apri revisione/}).click();await project.waitFor();await snap(page,'14-review-card');
 await nav('calendar');
 const calendar=page.frameLocator('.calendar-frame');
 const event=calendar.locator('#selectedAgenda .agenda-entry').getByText('Appuntamento di prova');try{await event.waitFor();}catch(e){console.error('calendar selected',await calendar.locator('#dateHeading').textContent(),await calendar.locator('[aria-pressed=true][data-day]').getAttribute('data-day').catch(()=>''),await calendar.locator('#selectedAgenda').innerText());throw e;}await snap(page,'17-calendar');
 await calendar.locator('#periodNext').click();assert(!(await event.isVisible()));
 await calendar.locator('#periodPrev').click();await calendar.locator('[data-day="'+date+'"]').click();await event.waitFor();
 await calendar.locator('[data-layout=timeline]').click();assert(await calendar.locator('#days').isVisible());
 await calendar.locator('[data-layout=agenda]').click();await event.waitFor();await snap(page,'18-agenda');
 await page.locator('#menuToggle').click();await page.locator('#openAccount').click();await page.locator('#accountView').waitFor();await snap(page,'19-account');
 await nav('review-menu');
 await page.locator('#reviewMenuView').getByRole('button',{name:/Revisione ordinaria/}).click();
 await page.locator('#reviewIndexView').getByRole('button',{name:/Apri revisione/}).click();
 await page.locator('#menuToggle').click();await page.locator('#openAppearance').click();await page.getByRole('button',{name:/Scuro Usa sempre/}).click();
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await snap(page,'20-appearance');
 await page.locator('#appearanceDialog').getByRole('button',{name:'Chiudi'}).click();await page.locator('#drawer').waitFor({state:'hidden'});
 await nav('review-menu');await page.locator('#reviewMenuView').getByRole('button',{name:/Revisione ordinaria/}).click();await page.locator('#reviewIndexView').getByRole('button',{name:/Apri revisione/}).click();
 assert.match(await project.innerText(),/Senza area/);
 const card=project,cardColor=await card.evaluate(e=>getComputedStyle(e).backgroundColor);
 await snap(page,'v19-review');await project.getByRole('button',{name:'Elimina progetto'}).click();assert.match(await page.locator('.delete-review-dialog').innerText(),/Casa/);
 await page.locator('.delete-review-dialog').getByRole('button',{name:'Annulla'}).click();assert.equal(await project.locator('.review-heading h2').textContent(),'Casa');
 const preview=page.locator('#deck .review-preview');
 assert.equal(await preview.locator('.review-heading h2').textContent(),'Auto di prova');
 assert.equal(await preview.evaluate(e=>getComputedStyle(e).backgroundColor),cardColor);
 assert.deepEqual(await preview.locator('button').allTextContents(),await card.locator('button').allTextContents());
 await swipe(card);await page.waitForFunction(()=>document.querySelector('#reviewCounter').textContent.startsWith('2 di '));
 assert.equal(await card.evaluate(e=>getComputedStyle(e).backgroundColor),cardColor);
 assert.equal(await project.locator('.review-heading h2').textContent(),'Auto di prova');
 await project.getByRole('button',{name:'Elimina progetto'}).click();
 await page.locator('.delete-review-dialog').getByRole('button',{name:'Elimina progetto'}).click();
 assert.match(await project.locator('.review-heading h2').textContent(),/Gita in famiglia/);
 assert.equal(await card.evaluate(e=>getComputedStyle(e).backgroundColor),cardColor);
 await swipe(card);await page.locator('#reviewComplete').waitFor();
 assert(await page.locator('#reviewSave').isHidden());
 assert(await project.getByRole('button',{name:'Elimina progetto'}).isHidden());
 await page.locator('#reviewComplete').getByRole('button',{name:'Svuota inbox'}).click();
 assert.match(await inboxText(),/Un preventivo/);
 await inboxCard.getByRole('button',{name:'Chiarisci ›'}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Annulla'}).click();
 assert.match(await inboxText(),/Un preventivo/);
 await inboxCard.getByRole('button',{name:'Chiarisci ›'}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Note',exact:true}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 await page.locator('#inboxReviewView').getByRole('heading',{name:'Inbox vuota'}).waitFor();
 await nav('projects');await page.locator('#projectSearch').fill('Auto di prova');
 assert.equal(await page.locator('#projects .group').count(),0);
 await nav('notes');assert.match(await page.locator('#notesEntries').innerText(),/Un preventivo/);await nav('inbox');
 for(const capture of ['Da trasformare in progetto','Scarta solo questa voce']){
  await page.locator('#openCapture').click();await page.locator('#captureText').fill(capture);
  await page.locator('#capture').getByRole('button',{name:'Aggiungi',exact:true}).click();
 }
 await fast('review-menu');await page.locator('#reviewMenuView').getByRole('button',{name:/Svuota inbox/}).click();
 await inboxCard.getByRole('button',{name:'Scarta voce…'}).click();
 const discard=page.locator('.delete-review-dialog');assert.match(await discard.innerText(),/Scarta solo questa voce/);
 await discard.getByRole('button',{name:'Annulla'}).click();
 assert.match(await page.locator('#inboxReviewView .screen-banner').innerText(),/2 voci/);
 await inboxCard.getByRole('button',{name:'Scarta voce…'}).click();
 await discard.getByRole('button',{name:'Scarta voce',exact:true}).click();
 assert.match(await inboxText(),/Da trasformare in progetto/);
 await inboxCard.getByRole('button',{name:'Chiarisci ›'}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Nuovo progetto'}).click();
 await page.locator('.clarify-sheet').getByRole('button',{name:'Salva',exact:true}).click();
 await page.getByLabel('End · Quando sarà concluso? (facoltativo)',{exact:true}).fill('Esito prova');
 await page.getByLabel('Next · Qual è la prima azione? (facoltativa)',{exact:true}).fill('Prima azione prova');
 await page.locator('.project-editor').getByRole('button',{name:'Crea progetto'}).click();
 await page.locator('#inboxReviewView').getByRole('heading',{name:'Inbox vuota'}).waitFor();
 assert(page.url().endsWith('#inbox-review'));
 await nav('projects');await page.locator('#projectSearch').fill('Da trasformare in progetto');
 assert.match(await page.locator('#projects').innerText(),/Da trasformare in progetto/);

 await page.locator('#syncIndicator').click(); await page.locator('#firebaseSyncDialog[open]').waitFor(); await page.keyboard.press('Escape');
 // Each route has a visible screen and fits the narrow viewport after the restyle.
 for(const path of ['home','inbox','projects','closed','actions','someday','routines','scheduled','calendar','review-menu','review-index','review','check','inbox-review','account']){
  if(path==='home'){await page.goto(url);await page.locator('#homeView').waitFor();}
  else {
   const ids={'closed':'projectsView','review-menu':'reviewMenuView','review-index':'reviewIndexView','check':'reviewView','inbox-review':'inboxReviewView'};
   await page.evaluate(path=>location.hash='#'+path,path);await page.locator('#'+(ids[path]||path+'View')).waitFor();
  }
  await fit(path);
 }
 assert.deepEqual(errors,[]);await context.close();
 console.log('Mobile: priorities, project rename, GTD edit/filter, Inbox, archive, routines, schedules, review, calendar, dark and sync dialog OK.');
 const wide=await open({viewport:{width:1280,height:800}});
 await wide.page.locator('#menuToggle').click();await wide.page.locator('#drawer [data-view="projects"]').click();await wide.page.locator('#projectSearch').waitFor();
 const desktop=wide.page, detail=desktop.locator('#detail'), rows=desktop.locator('#projects>.group');
 assert(await detail.isHidden(),'desktop opens the list with no auto-selected project');
 const upper=rows.first(), lower=rows.nth(1);
 const firstName=await upper.getAttribute('data-drag-key'), secondName=await lower.getAttribute('data-drag-key');
 const grip=await lower.locator('.grip').boundingBox(), target=await upper.boundingBox();
 assert(grip&&target);
 await desktop.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
 await desktop.mouse.down();
 await desktop.mouse.move(grip.x+grip.width/2+12,grip.y+grip.height/2,{steps:5});
 await desktop.mouse.move(target.x+target.width/2,target.y+8,{steps:15});
 await upper.locator('xpath=self::*[contains(@class,"dropmark-before")]').waitFor();
 assert(await upper.evaluate(n=>{const s=getComputedStyle(n,'::after');return s.content==='""'&&s.height==='3px'&&s.top==='0px'&&s.backgroundColor!=='rgba(0, 0, 0, 0)';}),'the upper drop marker is actually painted');
 await desktop.mouse.up();
 assert.equal(await rows.first().getAttribute('data-drag-key'),secondName);
 assert.equal(await rows.nth(1).getAttribute('data-drag-key'),firstName);
 assert.equal(await desktop.locator('.dropmark').count(),0);
 await desktop.locator('#projectSearch').fill('Auto');
 await rows.first().locator('.title').click();await detail.waitFor();
 assert(await rows.first().isHidden(),'desktop detail excludes the list');
 assert.equal(await detail.locator('h2').textContent(),'Auto');
 await desktop.reload();await detail.locator('.project-heading h2').waitFor();
 assert.equal(await detail.locator('.project-heading h2').textContent(),'Auto','direct route survives Firebase workspace load');
 await detail.getByRole('button',{name:'Lista progetti',exact:true}).click();
 await desktop.locator('#projectSearch').waitFor();assert(await detail.isHidden());
 assert(await wide.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(wide.errors,[]);assert(await wide.page.locator('.mobile-nav').isHidden());await wide.context.close();
 console.log('Desktop: project list and detail, no horizontal overflow or runtime errors.');
 {
  const sw=await browser.newContext({serviceWorkers:'allow'}),p=await sw.newPage();await p.goto(url);
  await p.waitForFunction(()=>navigator.serviceWorker.controller,undefined,{timeout:10000});
  const names=await p.evaluate(()=>caches.keys());assert(names.some(x=>x.endsWith('-v36')));
  assert(await p.evaluate(url=>caches.match(url).then(Boolean),url));
  assert(await p.evaluate(url=>caches.match(new URL('workspace-flat.css?v=36',url).href).then(Boolean),url));
  assert(await p.evaluate(url=>caches.match(new URL('calendar/style.css?v=36',url).href).then(Boolean),url));
  const child=await sw.newPage();await sw.setOffline(true);await child.goto(url,{waitUntil:'domcontentloaded'});assert.match(await child.title(),/Just One Step/);await sw.close();
  console.log('PWA: service worker controls nested path; v36 shell loads offline.');
 }
} finally {await browser.close();}
