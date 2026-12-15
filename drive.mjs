const root='https://www.googleapis.com/drive/v3/files/';
const upload='https://www.googleapis.com/upload/drive/v3/files/';
const scope='https://www.googleapis.com/auth/drive.file';
const fields='id,name,version,mimeType,capabilities(canEdit),size';
const maxBytes=2*1024*1024;
let token='', expires=0, scripts;
const load=(url)=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('Impossibile caricare Google. Verifica la connessione.'));};document.head.append(s);});
export function prepare(){
  if(!scripts)scripts=Promise.all([load('https://accounts.google.com/gsi/client'),load('https://apis.google.com/js/api.js')]).then(()=>new Promise((res,rej)=>window.gapi.load('picker',{callback:res,onerror:()=>rej(Error('Google Picker non disponibile.')),timeout:10000,ontimeout:()=>rej(Error('Google Picker non risponde.'))}))).catch(e=>{scripts=null;throw e;});
  return scripts;
}
export function ready(){return Boolean(window.google?.accounts?.oauth2&&window.google?.picker);}
export function authorize(config){
  if(token&&Date.now()<expires)return Promise.resolve(token);
  return new Promise((resolve,reject)=>{
    const client=window.google.accounts.oauth2.initTokenClient({client_id:config.client,scope,include_granted_scopes:false,callback:r=>{
      if(r.error){reject(Error('Google non ha autorizzato l’accesso: '+r.error));return;}
      if(!window.google.accounts.oauth2.hasGrantedAllScopes(r,scope)){reject(Error('Permesso sul file non concesso.'));return;}
      token=r.access_token;expires=Date.now()+Math.max(0,Number(r.expires_in)-60)*1000;resolve(token);
    },error_callback:e=>reject(Error('Accesso Google non completato: '+e.type))});
    client.requestAccessToken({prompt:''});
  });
}
export function disconnect(){token='';expires=0;}
export function picker(config,access,{folder=false}={}){
  return new Promise(resolve=>{
    const p=window.google.picker;
    const view=new p.DocsView(folder?p.ViewId.FOLDERS:p.ViewId.DOCS).setMode(p.DocsViewMode.LIST).setIncludeFolders(true);
    if(folder)view.setSelectFolderEnabled(true);
    const instance=new p.PickerBuilder().addView(view).setAppId(config.app).setDeveloperKey(config.key).setOAuthToken(access).setOrigin(location.origin).setTitle(folder?'Scegli GTD Demo → progetti':'Scegli Lista Progetti.md').setCallback(result=>{
      if(result[p.Response.ACTION]===p.Action.PICKED)resolve(result[p.Response.DOCUMENTS]?.[0]?.[p.Document.ID]||null);
      if(result[p.Response.ACTION]===p.Action.CANCEL)resolve(null);
    }).build();
    instance.setVisible(true);
  });
}
const fileId=id=>{if(!/^[A-Za-z0-9_-]+$/.test(id))throw Error('ID del file non valido.');return id;};
async function request(url,access,opts={}){
  const res=await fetch(url,{...opts,headers:{Authorization:'Bearer '+access,...opts.headers},cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(res.status===401){disconnect();throw Error('Accesso Google scaduto. Premi di nuovo il comando per riconnetterti.');}
  if(!res.ok){
    if(res.status===403||res.status===404)throw Error('Google non rende disponibile questo file. Verifica i permessi o selezionalo di nuovo.');
    throw Error('Google Drive ha restituito un errore ('+res.status+').');
  }
  return res;
}
const meta=async(id,a)=>(await request(root+fileId(id)+'?fields='+encodeURIComponent(fields),a)).json();
export async function read(id,access){
  const before=await meta(id,access);
  if(!/\.md$/i.test(before.name)||before.mimeType?.startsWith('application/vnd.google-apps.'))throw Error('Scegli un file .md, non un documento Google.');
  if(Number(before.size)>maxBytes)throw Error('Il Markdown supera il limite di 2 MB.');
  const r=await request(root+fileId(id)+'?alt=media',access), buffer=await r.arrayBuffer();
  if(buffer.byteLength>maxBytes)throw Error('Il Markdown supera il limite di 2 MB.');
  const after=await meta(id,access);
  if(!before.version||before.version!==after.version)throw Error('Il file è cambiato mentre lo leggevo. Riprova.');
  return {...after,text:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer)};
}
export class DriveChanged extends Error {
  constructor(latest){super('Il file su Drive è cambiato. Nessuna sovrascrittura: scarica la bozza, poi rileggi Drive e integra le modifiche.');this.latest=latest;}
}
export async function save(base,text,access,{beforeWrite=()=>true}={}){
  const latest=await read(base.id,access);
  if(latest.version!==base.version||latest.text!==base.text)throw new DriveChanged(latest);
  if(!latest.capabilities?.canEdit)throw Error('Questo file è in sola lettura.');
  if(new TextEncoder().encode(text).length>maxBytes)throw Error('Il Markdown supera il limite di 2 MB.');
  if(!beforeWrite())return null;
  await request(upload+fileId(base.id)+'?uploadType=media&fields=id,version',access,{method:'PATCH',headers:{'Content-Type':'text/markdown; charset=utf-8'},body:text});
  const written=await read(base.id,access);
  if(written.text!==text)throw Error('Il risultato su Drive non coincide con la bozza. Scaricala prima di rileggere il file.');
  return written;
}
export const currentToken=()=>token&&Date.now()<expires?token:null;
export const readVersion=async(id,a)=>(await meta(id,a)).version;

const folderMime='application/vnd.google-apps.folder';
const escapeQuery=s=>s.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
export async function makeProjectFolder(parent,name,access){
  const id=fileId(parent), owned=await (await request(root+id+'?fields='+encodeURIComponent('id,name,mimeType,trashed,capabilities(canAddChildren)')+'&supportsAllDrives=true',access)).json();
  if(owned.trashed||owned.mimeType!==folderMime||owned.name.trim().toLowerCase()!=='progetti'||!owned.capabilities?.canAddChildren)
    throw Error('Seleziona la cartella «progetti» dentro «GTD Demo», con permesso di scrittura.');
  name=String(name).trim().replace(/[\/\\]/g,'-');
  if(!name||name.length>500)throw Error('Nome cartella non valido.');
  const query=new URLSearchParams({q:"'"+id+"' in parents and trashed = false and mimeType = '"+folderMime+"' and name = '"+escapeQuery(name)+"'",fields:'files(id,name,parents,mimeType),nextPageToken',pageSize:'10',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
  const existing=await (await request(root.slice(0,-1)+'?'+query,access)).json();
  if(existing.nextPageToken||existing.files?.length>1)throw Error('Ci sono più cartelle con questo nome. Nessuna cartella creata.');
  if(existing.files?.length===1)return {id:fileId(existing.files[0].id),created:false};
  const u=new URL(root.slice(0,-1));u.search=new URLSearchParams({fields:'id,name,parents,mimeType',supportsAllDrives:'true'});
  const record=await (await request(u.href,access,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:folderMime,parents:[id]})})).json();
  if(!record.parents?.includes(id)||record.mimeType!==folderMime)throw Error('Drive non ha confermato il percorso della cartella.');
  return {id:fileId(record.id),created:true};
}
