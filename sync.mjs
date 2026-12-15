// Conservative line-oriented three-way merge. No write on ambiguity.
const rows=s=>s.split('\n');
function edits(a,b){
  let start=0,endA=a.length,endB=b.length;
  while(start<endA&&start<endB&&a[start]===b[start])start++;
  while(start<endA&&start<endB&&a[endA-1]===b[endB-1]){endA--;endB--;}
  if(start===endA&&start===endB)return [];
  const n=endA-start,m=endB-start;
  // Bound memory/time. Large rewrites can be compared manually.
  if((n+1)*(m+1)>3000000)return [{start,end:endA,put:b.slice(start,endB)}];
  const stride=m+1, dp=new Uint32Array((n+1)*stride), out=[];
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)
    dp[i*stride+j]=a[start+i]===b[start+j]?dp[(i+1)*stride+j+1]+1:Math.max(dp[(i+1)*stride+j],dp[i*stride+j+1]);
  let i=0,j=0,h=null;
  while(i<n||j<m){
    if(i<n&&j<m&&a[start+i]===b[start+j]){if(h){out.push(h);h=null;}i++;j++;continue;}
    if(!h)h={start:start+i,end:start+i,put:[]};
    if(j<m&&(i===n||dp[i*stride+j+1]>dp[(i+1)*stride+j]))h.put.push(b[start+j++]);
    else h.end=start+(++i);
  }
  if(h)out.push(h);
  return out;
}
const same=(a,b)=>a.start===b.start&&a.end===b.end&&JSON.stringify(a.put)===JSON.stringify(b.put);
function overlap(a,b){
  if(a.start===a.end&&b.start===b.end)return a.start===b.start;
  if(a.start===a.end)return a.start>=b.start&&a.start<b.end;
  if(b.start===b.end)return b.start>=a.start&&b.start<a.end;
  return a.start<b.end&&b.start<a.end;
}
export function mergeText(base,local,remote){
  if(local===remote||remote===base)return {text:local};
  if(local===base)return {text:remote};
  const source=rows(base), left=edits(source,rows(local)), right=edits(source,rows(remote));
  // Ambiguous repeated anchors can be interpreted as the wrong identical action.
  // Stop whenever one changed line could match a duplicate inside either edit region.
  const counts=new Map();
  for(const l of source)if(l.trim())counts.set(l,(counts.get(l)||0)+1);
  if([...left,...right].some(e=>source.slice(e.start,e.end).some(l=>(counts.get(l)||0)>1)))
    return {conflict:true};
  if(left.some(a=>right.some(b=>!same(a,b)&&overlap(a,b))))return {conflict:true};
  const mods=[...right,...left.filter(a=>!right.some(b=>same(a,b)))].sort((a,b)=>b.start-a.start||b.end-a.end);
  for(const e of mods)source.splice(e.start,e.end-e.start,...e.put);
  return {text:source.join('\n')};
}
export function chooseIncoming(base,local,remote,validate){
  const merged=mergeText(base,local,remote);
  if(merged.conflict)return merged;
  try{validate(merged.text);return merged;}catch{return {conflict:true};}
}


export function autoSyncPlan({enabled,linked,online,visible,activeToken,busy,editing,conflict,writable,dirty,unapplied}){
  if(!enabled||!linked||!online||!visible||!activeToken||busy||editing||conflict)return null;
  if(writable&&dirty&&!unapplied)return 'save';
  return 'read';
}
