export const refs=['6f696c7','73de22b','5b0b38e','36b19e9','b737339'];
export function quantile(values,p){
  const a=values.slice().sort((x,y)=>x-y);
  return a[Math.ceil(a.length*p)-1];
}
export const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
export function summary(d){
  const col=i=>d.rows.map(row=>row[i]);
  const q=(i,p)=>quantile(col(i),p);
  const peak=d.samples.reduce((m,s)=>Math.max(m,s[2]),0);
  return {n:d.n,ref:d.ref,mode:d.mode,round:d.round,frames:d.rows.length,
    step:mean(col(7)),smoke:mean(col(8)),heart:mean(col(9)),cpu:mean(col(10)),cpu50:q(10,.5),cpu95:q(10,.95),
    raf:mean(col(11)),raf50:q(11,.5),raf95:q(11,.95),wasmBytes:peak,
    jsHeap:d.samples.at(-1)[1],gpuMs:null};
}
export function compare(base,d){
  for(const key of ['n','mode'])if(base[key]!==d[key])throw Error('場景不同');
  for(const key of ['w','h','area','scale','dpr','DPR','spacing','seed','ua'])
    if(JSON.stringify(base.meta[key])!==JSON.stringify(d.meta[key]))throw Error('環境變動 '+key);
  for(const k of ['states','checks','rows']){
    if(base[k].length!==d[k].length)throw Error('長度異常 '+k);
    for(let i=0;i<base[k].length;i++){
      const select=r=>k==='rows'?r.slice(0,7):r;
      if(JSON.stringify(select(base[k][i]))!==JSON.stringify(select(d[k][i])))
        throw Error(d.ref+' '+d.n+' 縷 '+k+' 首個差異幀 '+(k==='checks'?d[k][i][0]:d.rows[i][0]));
    }
  }
}
export function validate(d,sampled,frames){
  const fList=sampled?[4,300,360,720,960,1320].flatMap(start=>Array.from({length:15},(_,j)=>start+j)):null;
  if(d.rows.length!==(sampled?90:frames))throw Error('重播不完整');
  if(d.mode==='check'&&(d.states.length!==frames||d.checks.length<27))throw Error('像素或煙絲檢查點不足');
  d.rows.forEach(([f,hold,live,normal],i)=>{
    const expected=f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320;
    if(f!==(sampled?fList[i]:i)||!!hold!==expected||normal>42||live-normal>20)throw Error('回放異常 '+f);
  });
}
