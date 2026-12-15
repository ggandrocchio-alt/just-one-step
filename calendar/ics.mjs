const unescapeText=s=>s.replace(/\\([nN,;\\])/g,(_,ch)=>ch.toLowerCase()==='n'?'\n':ch);
const dateParts=(values)=>values.slice(1,7).map(Number);
function time(value, params){
  const found=value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if(!found)return null;
  const [y,m,d,h,mm,ss]=dateParts(found);
  const day=Date.UTC(y,m-1,d);
  if(y<1900||new Date(day).getUTCDate()!==d||new Date(day).getUTCMonth()!==m-1||h>23||mm>59||ss>59)return null;
  if(!found[4])return [day,true];
  if(found[7])return [Date.UTC(y,m-1,d,h,mm,ss),false];
  const zone=params.match(/(?:^|;)TZID="?([A-Za-z0-9_+/-]+)"?/i)?.[1];
  if(!zone)return [+new Date(y,m-1,d,h,mm,ss),false];
  try{
    const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    const target=Date.UTC(y,m-1,d,h,mm,ss);
    let at=target;
    for(let i=0;i<3;i++){
      const parts=Object.fromEntries(fmt.formatToParts(at).map(p=>[p.type,+p.value]));
      const shifted=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
      at+=target-shifted;
    }
    return [at,false];
  }catch{return null;}
}
export function readIcs(source,fallback){
  if(source.length>2_000_000||!/^BEGIN:VCALENDAR\s*$/m.test(source))throw Error('Scegli un file calendario .ics valido (massimo 2 MB).');
  let active=null,depth=0,name='',events=[],ignored=0;
  for(const line of source.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n')){
    if(line==='BEGIN:VEVENT'){active={};depth=0;continue;}
    if(line==='END:VEVENT'){
      if(active){
        if(active.start&&active.status!=='CANCELLED'&&events.length<2500){
          const [start,all]=active.start,end=active.end?.[0]??start+(all?86400000:3600000);
          events.push([active.title||'Evento senza titolo',start,Math.max(start+1000,end),all]);
          if(active.recurs)ignored++;
        }else ignored++;
      }
      active=null;continue;
    }
    if(!active){if(line.startsWith('X-WR-CALNAME:'))name=unescapeText(line.slice(13));continue;}
    if(line.startsWith('BEGIN:')){depth++;continue;}
    if(line.startsWith('END:')){depth--;continue;}
    if(depth)continue;
    const colon=line.indexOf(':');if(colon<0)continue;
    const prop=line.slice(0,colon),type=prop.split(';')[0],value=line.slice(colon+1);
    if(type==='SUMMARY')active.title=unescapeText(value).slice(0,500);
    if(type==='DTSTART')active.start=time(value,prop);
    if(type==='DTEND')active.end=time(value,prop);
    if(type==='STATUS')active.status=value;
    if(type==='RRULE'||type==='RDATE')active.recurs=true;
  }
  return {name:(name||fallback||'Calendario importato').slice(0,100),events,ignored};
}
