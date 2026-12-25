import {keepShared} from './share.mjs';
const scope=new URL(self.registration.scope);
const cacheRoot='one-step-pages-'+encodeURIComponent(scope.pathname)+'-';
const cacheName=cacheRoot+'v42';
const shell=['./','./index.html','./firebase-workspace/gate.css','./firebase-workspace/adapter.mjs','./firebase-workspace/inbox.mjs?v=42','./style.css','./style.css?v=25','./pull-sync.css?v=13','./appearance.js','./app.mjs','./app.mjs?v=42','./workspace-flat.css?v=42','./today-agenda.mjs?v=40','./calendar-target.mjs?v=41','./today-agenda.css?v=40','./pull-sync.mjs?v=13','./migration-source.mjs','./share.mjs','./shortcuts.mjs?v=29','./drive.mjs','./google-calendar.mjs','./model.mjs','./model.mjs?v=42','./routines-view.mjs?v=40','./routine-model.mjs','./routine-model.mjs?v=26','./routine-transport.mjs?v=13','./routine-contract.mjs','./sync.mjs','./workspace-merge.mjs?v=38','./firebase-workspace/inbox.mjs','./manifest.webmanifest','./icon.svg','./grip.svg','./icon-192.png','./icon-512.png','./note.svg','./project-emoji.tsv','./calendar/index.html','./calendar/index.html?v=41','./calendar/style.css','./calendar/style.css?v=38','./calendar/timeline.js','./calendar/timeline.js?v=41','./calendar/ics.mjs','./calendar/web-calendar.mjs','./calendar/web-calendar.mjs?v=41'].map(s=>new URL(s,scope).href);
const share=new URL('share',scope).href;
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(cacheRoot)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method==='POST'&&u.href===share){
  e.respondWith((async()=>{
   try{
    const data=await e.request.formData();
    const lines=['title','text','url'].map(key=>String(data.get(key)||'').trim()).filter(Boolean);
    const value=[...new Set(lines)].join('\n').slice(0,16000);
    const id=value?await keepShared(value):'';
    return Response.redirect(new URL('./#inbox'+(id?'/?share='+id:''),scope).href,303);
   }catch{return Response.redirect(new URL('./#inbox/?share=errore',scope).href,303);}
  })());
  return;
 }
 if(e.request.method!=='GET'||u.origin!==scope.origin||!shell.includes(u.href))return;
 e.respondWith(fetch(e.request).catch(()=>caches.open(cacheName).then(c=>c.match(u.href))));
});
