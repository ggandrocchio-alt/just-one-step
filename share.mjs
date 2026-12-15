const dbName='jos-shared-captures-v1';
function open(){
  return new Promise((ok,fail)=>{
    const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore('captures');
    req.onerror=()=>fail(req.error);req.onsuccess=()=>ok(req.result);
  });
}
async function run(action){
  const db=await open();
  try{return await new Promise((ok,fail)=>{
    const tx=db.transaction('captures','readwrite');const out=action(tx.objectStore('captures'));
    tx.oncomplete=()=>ok(out.value);tx.onerror=tx.onabort=()=>fail(tx.error);
  });}finally{db.close();}
}
export async function keepShared(text){
  const id=crypto.randomUUID();
  await run(store=>{
    const scan=store.openCursor(),cutoff=Date.now()-86400000;
    scan.onsuccess=()=>{const cursor=scan.result;if(!cursor)return;if(cursor.value.created<cutoff)cursor.delete();cursor.continue();};
    store.put({text,created:Date.now()},id);return {};
  });return id;
}
export async function takeShared(id){
  if(!/^[a-f0-9-]{36}$/.test(id))return '';
  return await run(store=>{
    const out={value:''},r=store.get(id);
    r.onsuccess=()=>{if(r.result?.created>Date.now()-86400000)out.value=r.result.text;store.delete(id);};
    return out;
  });
}
