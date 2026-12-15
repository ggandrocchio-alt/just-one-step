const root='https://www.googleapis.com/calendar/v3/';
const scope='https://www.googleapis.com/auth/calendar.readonly';
let token='',expires=0,allCalendars;
export function calendarConnected(){return !!token&&Date.now()<expires;}
export function clearCalendar(){token='';expires=0;allCalendars=undefined;}
export function authorizeCalendar(clientId){
  if(calendarConnected())return Promise.resolve();
  return new Promise((ok,fail)=>{
    const g=window.google?.accounts?.oauth2;
    if(!g){fail(Error('Google non è ancora pronto. Riprova.'));return;}
    g.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,callback:r=>{
      if(r.error||!g.hasGrantedAllScopes(r,scope)){fail(Error('Lettura di Google Calendar non autorizzata.'));return;}
      token=r.access_token;expires=Date.now()+Math.max(0,Number(r.expires_in)-60)*1000;allCalendars=undefined;ok();
    },error_callback:()=>fail(Error('Accesso a Calendar non completato.'))}).requestAccessToken({prompt:''});
  });
}
async function pages(path,query,limit){
  if(!calendarConnected())throw Error('Ricollega Google Calendar.');
  const rows=[];let pageToken,partial=false;
  for(let page=0;page<limit;page++){
    const u=new URL(root+path);u.search=new URLSearchParams(query);
    if(pageToken)u.searchParams.set('pageToken',pageToken);
    const r=await fetch(u,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok){
      if(r.status===401)clearCalendar();
      throw Error(r.status===403?'Google Calendar ha negato l’accesso. Verifica che la Calendar API sia abilitata.':'Google Calendar non disponibile ('+r.status+').');
    }
    const result=await r.json();rows.push(...(result.items||[]));pageToken=result.nextPageToken;
    if(!pageToken)return {rows,partial};
  }
  return {rows,partial:!!pageToken};
}
export function normalizeCalendarEvent(e,id,color){
  const all=!!e.start?.date;
  const start=Date.parse(all?e.start.date+'T00:00:00Z':e.start?.dateTime);
  const end=Date.parse(all?e.end?.date+'T00:00:00Z':e.end?.dateTime);
  if(e.status==='cancelled'||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
  return [String(e.summary||'Evento senza titolo').slice(0,500),start,end,all,id,color];
}
export async function readGoogleCalendars(from,to){
  allCalendars??=await pages('users/me/calendarList',{maxResults:'250',fields:'items(id,summary,summaryOverride,backgroundColor,accessRole),nextPageToken'},3);
  const selected=allCalendars.rows.filter(x=>x.id&&x.accessRole!=='freeBusyReader');
  const batch=selected.slice(0,24),calendars=[],events=[];
  let partial=allCalendars.partial||selected.length>batch.length;
  const missed=[];
  for(let i=0;i<batch.length;i+=3)await Promise.all(batch.slice(i,i+3).map(async c=>{
    const id='google:'+c.id,color=parseInt((c.backgroundColor||'#3048a5').slice(1),16)||0x3048a5,name=String(c.summaryOverride||c.summary||'Google Calendar').slice(0,150);
    try{
      const data=await pages('calendars/'+encodeURIComponent(c.id)+'/events',{
        timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),singleEvents:'true',maxResults:'1000',
        fields:'items(summary,start,end,status),nextPageToken'
      },2);
      if(data.partial)partial=true;
      calendars.push({id,name,color});events.push(...data.rows.map(e=>normalizeCalendarEvent(e,id,color)).filter(Boolean));
    }catch(error){missed.push(error);}
  }));
  if(missed.length&&!calendars.length)throw missed[0];
  return {calendars:calendars.sort((a,b)=>a.name.localeCompare(b.name,'it')),events,partial:partial||missed.length>0};
}
