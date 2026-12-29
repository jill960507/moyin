import {refs,summary,validate,compare} from './summary.js';
const el=id=>document.getElementById(id);
const env={ua:navigator.userAgent,platform:navigator.platform,dpr:devicePixelRatio,cores:navigator.hardwareConcurrency,
  memoryGiB:navigator.deviceMemory??null,viewport:[innerWidth,innerHeight],backend:'Canvas2D + WASM'};
el('env').textContent=env.backend+'　'+env.viewport.join(' × ')+'　DPR '+env.dpr;
let data,active,abort;
function download(type){
  const keys=Object.keys(data.summary[0]);
  const text=type==='json'?JSON.stringify(data):[keys.join(','),...data.summary.map(row=>keys.map(k=>row[k]??'N/A').join(','))].join('\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:type==='json'?'application/json':'text/csv'}));
  a.download='moyin-'+data.task+'-'+Date.now()+'.'+type;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
for(const type of ['json','csv'])el(type).onclick=()=>download(type);
function plan(task,counts){
  const jobs=[];
  for(let i=0;i<(['sample','full','control'].includes(task)?5:1);i++)for(const n of counts){
    const modes=task==='control'?(n===62?'AT':'ABCDEFG'):null;
    const choices=modes?[...modes]:task==='soak'?[refs[4]]:refs;
    for(let j=0;j<choices.length;j++){
      const item=choices[(i+j)%choices.length];
      jobs.push({n,ref:modes?refs[4]:item,mode:modes?item:({check:'check',soak:'soak'}[task]||'A'),round:i+1,
        sample:+(task==='sample'),frames:task==='control'||task==='quick'?90:1800});
    }
  }
  return jobs;
}
function measure(job){
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe');
    active=frame;
    const timer=setTimeout(()=>reject(Error('測試逾時')),job.mode==='soak'?2000000:1200000);
    abort=()=>reject(Error('已中止，未完成的輪次不計入結果'));
    frame.onload=async()=>{
      try{
        const d=await frame.contentWindow.result;
        if(!d||d.error)throw Error(d?.error||'無法載入快照');
        resolve({...d,ref:job.ref,round:job.round});
      }catch(e){reject(e)}finally{clearTimeout(timer)}
    };
    frame.src=job.ref+'/index.html?'+new URLSearchParams(job);
    document.body.append(frame);
  }).finally(()=>{active.remove();active=null;abort=null});
}
el('stop').onclick=()=>abort?.();
document.addEventListener('visibilitychange',()=>{if(document.hidden)abort?.()});
el('settings').onsubmit=async e=>{
  e.preventDefault();
  const task=el('task').value;
  const counts=el('count').value==='all'?[7,42,62]:[+el('count').value];
  const jobs=plan(task,counts);
  data={task,env,device:el('device').value,started:new Date().toISOString(),runs:[],summary:[],complete:false};
  const base=new Map();
  el('rows').replaceChildren();
  el('start').disabled=el('json').disabled=el('csv').disabled=true;
  el('progress').hidden=false;
  let wake;
  try{
    try{wake=await navigator.wakeLock?.request('screen')}catch{}
    for(const job of jobs){
      el('label').textContent=(data.runs.length+1)+' / '+jobs.length+'　'+job.n+' 縷 · '+job.ref;
      const d=await measure(job);
      if(task!=='soak')validate(d,job.sample,job.frames);
      if(task!=='control'){
        if(base.has(d.n))compare(base.get(d.n),d);
        else base.set(d.n,d);
      }
      const s=summary(d);
      data.runs.push(d);data.summary.push(s);
      const tr=document.createElement('tr');
      const cells=[s.round,s.n,s.ref,s.mode,...[s.cpu50,s.cpu95,s.raf50,s.raf95,s.wasmBytes/1048576].map(x=>task==='check'?'—':x.toFixed(2))];
      for(const v of cells){const td=document.createElement('td');td.textContent=v;tr.append(td)}
      el('rows').append(tr);
    }
    data.complete=true;
    const over=ms=>data.summary.filter(s=>s.raf95>ms).length;
    el('status').textContent=task==='check'?'五版逐步煙絲、狀態及抽樣畫面一致。':
      '完成 '+jobs.length+' 組。rAF P95 超過 16.67 ms 的有 '+over(16.67)+' 組，超過 33.33 ms 的有 '+over(33.33)+' 組。';
  }catch(e){data.error=e.message;el('status').textContent=e.message}
  finally{
    wake?.release();el('progress').hidden=true;el('start').disabled=false;
    el('json').disabled=el('csv').disabled=!data.summary.length;
  }
};
