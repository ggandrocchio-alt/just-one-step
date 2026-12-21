import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {addProject,demo,setArea} from '../../model.mjs';
const url=process.env.JOS_TEST_URL;
assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname)&&url.endsWith('/'));
let markdown=addProject(addProject(demo,'Riparare bici','',''),'Preparare presentazione','','');
markdown=setArea(markdown,'Riparare bici',null,'Casa','#246A76');
markdown=setArea(markdown,'Preparare presentazione',null,'Lavoro','#5251B5');
const fixture={version:1,migrationId:'m_'+'1'.repeat(64),revision:1,projectsMarkdown:markdown,inboxMarkdown:'# Inbox'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 for(const [width,height,theme] of [[320,640,'light'],[1280,800,'dark']]){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  await context.route('**/firebase-workspace/adapter.mjs',r=>r.fulfill({contentType:'text/javascript',body:`
   export function onAuth(f){queueMicrotask(()=>f({uid:'preview-test',getIdToken:async()=> 'test'}))}
   export function signIn(){} export function signOut(){}
   export async function fetchWorkspace(){return ${JSON.stringify(fixture)}}
   export async function saveWorkspace(){throw Error('Filter should not write data');}
  `}));
  await context.route('https://firestore.googleapis.com/**',r=>r.fulfill({json:[]}));
  const page=await context.newPage();page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(url+'#projects');
  const list=page.locator('#projects'), controls=page.locator('#projectAreaChecklist'), summary=controls.locator('summary');
  const panel=controls.locator('.project-filter-panel'), caption=controls.locator('#projectAreaSummary');
  const names=()=>list.locator('>.group').evaluateAll(rows=>rows.map(r=>r.querySelector('.project-title-line>span:last-child').textContent));
  await list.getByText('Riparare bici',{exact:true}).waitFor();
  await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
  const before=await list.boundingBox();
  await summary.click();
  await panel.waitFor();
  assert.equal((await list.boundingBox()).y,before.y,'opening the areas must not move the project list');
  const box=await panel.boundingBox();assert(box.x>=0&&box.x+box.width<=width&&box.y+box.height<=height);
  assert.notEqual(await panel.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await panel.locator('label').filter({hasText:'Casa'}).locator('i').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(36, 106, 118)');
  if(process.env.JOS_FILTER_SNAPSHOT&&theme==='dark')await page.screenshot({path:process.env.JOS_FILTER_SNAPSHOT});
  const all=await names();
  await panel.getByRole('checkbox',{name:'Casa',exact:true}).check();
  assert.deepEqual(await names(),['Riparare bici']);
  assert.equal(await caption.textContent(),'1 selezione');
  await panel.getByRole('checkbox',{name:'Lavoro',exact:true}).check();
  assert.deepEqual(new Set(await names()),new Set(['Riparare bici','Preparare presentazione']));
  assert.equal(await caption.textContent(),'2 selezioni');
  await page.keyboard.press('Escape');
  assert(await panel.isHidden());assert(await summary.evaluate(n=>n===document.activeElement));
  assert.equal(await caption.textContent(),'2 selezioni');
  await summary.click();
  await panel.getByRole('button',{name:'Azzera'}).click();assert.deepEqual(await names(),all);
  await panel.getByRole('checkbox',{name:'Senza area',exact:true}).check();
  assert(!(await names()).includes('Riparare bici'));
  await panel.getByRole('button',{name:'Fine'}).click();assert(await panel.isHidden());
  await summary.click();
  await page.locator('#projectSearch').click();assert(await panel.isHidden());
  await page.locator('#filter').selectOption('review');
  assert.equal(await page.locator('#filter').inputValue(),'review');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(`Progetti ${width}px, ${theme}: panel bounds, colors, no layout shift, multiselect, reset and keyboard.`);
 }
}finally{await browser.close();}
