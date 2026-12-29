import fs from 'node:fs';
import {refs,compare,validate,summary,quantile} from './summary.js';
const [src,task,out]=process.argv.slice(2);
const result=[],gates=[];
const median=a=>quantile(a,.5);
function paired(a,b,k){
  const estimate=idx=>median(idx.map(i=>a[i][k]))/median(idx.map(i=>b[i][k]));
  const ratios=[];
  function boot(index){
    if(index.length===5){ratios.push(estimate(index));return}
    for(let j=0;j<5;j++)boot([...index,j]);
  }
  boot([]);
  return [estimate([0,1,2,3,4]),quantile(ratios,.025),quantile(ratios,.975)];
}
for(const n of [7,42,62]){
  const versions=task==='control'?[...(n===62?'AT':'ABCDEFG')]:refs;
  let base;
  const by=[];
  for(const [i,name] of versions.entries()){
    const ref=task==='control'?refs[4]:name,mode=task==='control'?name:'A';
    const runs=[];
    for(let j=1;j<=5;j++){
      const d=JSON.parse(fs.readFileSync(src+'/'+n+'-'+mode+'-'+j+'-'+ref+'.json'));
      if(d.ref!==ref||d.round!==j||d.n!==n||d.mode!==mode)throw Error('identity');
      validate(d,task!=='control',90);
      if(!base)base=d;
      if(task!=='control'||!['E','F'].includes(mode))compare(base,{...d,mode:base.mode});
      const r=summary(d);runs.push(r);result.push(r);
    }
    by.push(runs);
    const med=k=>median(runs.map(r=>r[k]));
    const stats=Object.fromEntries(['cpu','cpu50','cpu95','raf','raf50','raf95','step','smoke','heart','wasmBytes','jsHeap'].map(k=>[k,med(k)]));
    const [ratio,low,high]=paired(by[0],runs,'raf');
    const [cpuRatio,cpuLow,cpuHigh]=paired(by[0],runs,'cpu');
    const prev=by[task==='control'?0:Math.max(0,i-1)];
    const [stepRatio,stepLow,stepHigh]=paired(prev,runs,'raf');
    const [tail,tailLow,tailHigh]=paired(by[0],runs,'raf95');
    gates.push({n,name,...stats,ratio,low,high,cpuRatio,cpuLow,cpuHigh,stepRatio,stepLow,stepHigh,tail,tailLow,tailHigh});
  }
}
for(const [suffix,records] of [['runs',result],['summary',gates]]){
 const keys=Object.keys(records[0]);
 fs.writeFileSync(out+'-'+suffix+'.csv',[keys.join(','),...records.map(r=>keys.map(k=>r[k]===null?'N/A':typeof r[k]==='number'?Number(r[k].toFixed(4)):r[k]).join(','))].join('\n')+'\n');
}
