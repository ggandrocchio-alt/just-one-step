export const shortcutStorageKey='jos-keyboard-shortcuts-v1';
export const shortcutDefinitions=Object.freeze([
  ['capture','Cattura un’idea','c'],
  ['newProject','Nuovo progetto','n'],
  ['search','Cerca progetti','s'],
  ['home','Home','h'],
  ['inbox','Inbox','i'],
  ['projects','Lista progetti','p'],
  ['timeline','Vista Timeline','t']
]);
export const defaultShortcuts=()=>({enabled:true,leader:'letter',prefix:'a',keys:Object.fromEntries(shortcutDefinitions.map(([id,,key])=>[id,key]))});
export function validateShortcuts(enabled,keys,leader='letter',prefix='a'){
  const letter=typeof prefix==='string'?prefix.trim().toLowerCase():'';
  if(!/^[a-z]$/.test(letter))throw Object.assign(Error('Scegli una lettera da A a Z per il prefisso.'),{shortcutId:'prefix'});
  const output={enabled:!!enabled,leader:leader==='modified'?'modified':'letter',prefix:letter,keys:{}},seen=new Map();
  for(const [id,label] of shortcutDefinitions){
    const value=typeof keys?.[id]==='string'?keys[id].trim().toLowerCase():'';
    if(value&&!/^[a-z0-9]$/.test(value))throw Object.assign(Error('Usa una lettera da A a Z o un numero per «'+label+'».'),{shortcutId:id});
    if(value&&seen.has(value))throw Object.assign(Error('Il tasto '+value.toUpperCase()+' è già assegnato a «'+seen.get(value)+'».'),{shortcutId:id});
    if(value)seen.set(value,label);
    output.keys[id]=value;
  }
  return output;
}
export function readShortcuts(raw){
  if(!raw)return defaultShortcuts();
  try{
    const parsed=JSON.parse(raw);
    if(typeof parsed?.enabled!=='boolean'||!parsed.keys||!shortcutDefinitions.every(([id])=>id==='timeline'||typeof parsed.keys[id]==='string'))return defaultShortcuts();
    const keys={...parsed.keys};
    // Add a default for older configurations without taking an assigned key.
    if(!Object.hasOwn(keys,'timeline')){
      keys.timeline=Object.values(keys).some(k=>typeof k==='string'&&k.trim().toLowerCase()==='t')?'':'t';
    }
    return validateShortcuts(parsed.enabled,keys,parsed.leader,parsed.prefix??'a');
  }catch{return defaultShortcuts();}
}
export function createShortcutMatcher(){
  let expires=-1,previous;
  return (config,event,blocked,now=performance.now())=>{
    if(config!==previous){expires=-1;previous=config;}
    if(!config.enabled||blocked||event.defaultPrevented||event.isComposing||event.altKey||event.key==='Escape'){
      expires=-1;return null;
    }
    if(event.repeat||typeof event.key!=='string')return null;
    const modified=config.leader==='modified';
    const period=event.code==='Period'||((!event.code||event.code==='Unidentified')&&['.','>',':'].includes(event.key));
    if(event.metaKey||event.ctrlKey){
      if(modified&&(!!event.metaKey!==!!event.ctrlKey)&&event.shiftKey&&period){
        expires=now+1500;return 'leader';
      }
      expires=-1;return null;
    }
    const key=event.key.toLowerCase(), pending=now<expires;
    expires=-1;
    if(pending){
      if(key==='?')return 'help';
      const command=shortcutDefinitions.find(([id])=>config.keys[id]===key)?.[0];
      if(command)return command;
    }
    if(!modified&&key===config.prefix)expires=now+1500;
    return null;
  };
}
