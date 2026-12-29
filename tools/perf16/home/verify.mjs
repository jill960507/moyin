import {readFileSync as read,existsSync} from 'node:fs';
import {refs,compare,validate} from './summary.js';
for(const n of [7,42,62]){
  let base;
  for(const v of refs){
    const path=process.argv[2]+'/'+n+'-check-1-'+v+'.json';
    if(!existsSync(path)&&process.argv.includes('--partial'))continue;
    const d=JSON.parse(read(path));
    validate(d,false,1800);
    if(base)compare(base,d);else base=d;
    console.log(n,v,d.states.length,d.checks.length,'OK');
  }
}
