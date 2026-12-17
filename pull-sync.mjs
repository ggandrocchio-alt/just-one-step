// Touch-only pull-to-sync. No gesture or network work while typing or while a modal is open.
export const PULL_THRESHOLD=86;
export function pullMotion(dx,dy,latched){
  if(!Number.isFinite(dx)||!Number.isFinite(dy))return 'cancel';
  if(latched)return 'pull';
  if(Math.abs(dx)<12&&Math.abs(dy)<12)return 'wait';
  return dy>=12&&dy>Math.abs(dx)*1.55?'pull':'cancel';
}
export const pullReady=dy=>dy>=PULL_THRESHOLD;
export const pullDistance=dy=>Math.min(92,Math.max(0,dy)*.64);
export const pullExcluded='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],dialog,.grip,.reviewCard';
export function nestedScrollHasOffset(target,stop){
  for(let n=target;n&&n!==stop&&n!==document.body;n=n.parentElement){
    if(n.scrollTop>1&&n.scrollHeight>n.clientHeight&&/auto|scroll|overlay/.test(getComputedStyle(n).overflowY))return true;
  }
  return false;
}
export function attachPullSync({surface=document,top,blocked=()=>false,anchor,refresh}){
  if(!('ontouchstart' in window)&&!(navigator.maxTouchPoints>0))return ()=>{};
  const root=document.documentElement;
  const view=document.createElement('div'),ring=document.createElement('span'),label=document.createElement('span'),live=document.createElement('span');
  view.className='pull-sync';view.hidden=true;view.setAttribute('aria-hidden','true');
  ring.className='pull-sync-ring';label.className='pull-sync-text';
  live.className='pull-sync-live';live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');
  view.append(ring,label);document.body.append(view,live);root.dataset.appPullSync='true';
  let point=null,busy=false,frame=0,display=0,uiState='';
  function draw(state,distance=0){
    uiState=state;display=distance;
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;view.hidden=!uiState;
      if(!uiState)return;
      view.dataset.state=uiState;
      const bottom=anchor()?.getBoundingClientRect().bottom||0;
      view.style.setProperty('--pull-anchor',Math.max(0,bottom)+'px');
      view.style.setProperty('--pull-distance',display+'px');
      label.textContent=uiState==='busy'?'Sincronizzazione in corso…':uiState==='ready'?'Rilascia per sincronizzare':'Tira per sincronizzare';
    });
  }
  function cancel(){
    point=null;surface.removeEventListener('touchmove',move);
    if(!busy)draw('');
  }
  function start(e){
    cancel();
    if(busy||blocked()||!top()||e.touches.length!==1||e.target?.closest?.(pullExcluded)||nestedScrollHasOffset(e.target,surface))return;
    const touch=e.touches[0];point={x:touch.clientX,y:touch.clientY,id:touch.identifier,dy:0,state:'wait'};
    surface.addEventListener('touchmove',move,{passive:false});
  }
  function move(e){
    if(!point||e.touches.length!==1||blocked()||!top()){cancel();return;}
    const touch=e.touches[0];if(touch.identifier!==point.id){cancel();return;}
    const dy=touch.clientY-point.y, state=pullMotion(touch.clientX-point.x,dy,point.state==='pull');
    if(state==='cancel'){cancel();return;}
    if(state==='wait')return;
    // Do not race native scrolling if the browser has already committed it.
    if(!e.cancelable){cancel();return;}
    e.preventDefault();point.state='pull';point.dy=dy;
    draw(pullReady(dy)?'ready':'drag',pullDistance(dy));
  }
  function end(e){
    if(!point||e.touches.length||busy){cancel();return;}
    const perform=point.state==='pull'&&pullReady(point.dy)&&top()&&!blocked();
    cancel();
    if(!perform)return;
    busy=true;live.textContent='Sincronizzazione in corso…';draw('busy',58);
    Promise.resolve().then(refresh).then(result=>{
      live.textContent=typeof result==='string'?result:'Sincronizzazione completata.';
    }).catch(()=>{live.textContent='Sincronizzazione non completata.';})
      .finally(()=>{busy=false;draw('');});
  }
  surface.addEventListener('touchstart',start,{passive:true});
  surface.addEventListener('touchend',end,{passive:true});
  surface.addEventListener('touchcancel',cancel,{passive:true});
  return ()=>{
    surface.removeEventListener('touchstart',start);surface.removeEventListener('touchend',end);surface.removeEventListener('touchcancel',cancel);
    cancel();if(frame)cancelAnimationFrame(frame);view.remove();live.remove();delete root.dataset.appPullSync;
  };
}
