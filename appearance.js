/* Device-local appearance, shared with the calendar. No Firebase writes. */
(()=>{
  const key='jos-appearance-v1';
  const system=matchMedia('(prefers-color-scheme: dark)');
  const normalize=value=>value==='light'||value==='dark'?value:'system';
  function load(){
    try{return normalize(localStorage.getItem(key));}catch{return 'system';}
  }
  let preference=load(), control, themeMeta;
  function apply(){
    const dark=preference==='dark'||(preference==='system'&&system.matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    themeMeta?.setAttribute('content',dark?'#131e33':'#f8faff');
    if(control)control.value=preference;
  }
  apply();
  system.addEventListener('change',apply);
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){preference=load();apply();}
  });
  document.addEventListener('DOMContentLoaded',()=>{
    control=document.getElementById('appearance');
    themeMeta=document.querySelector('meta[name="theme-color"]');
    control?.addEventListener('change',()=>{
      preference=normalize(control.value);
      try{localStorage.setItem(key,preference);}catch{}
      apply();
    });
    apply();
  });
})();
