import fs from 'node:fs';
import path from 'node:path';
import {strict as assert} from 'node:assert';
const root=process.env.REPO||'../moyin';
const brush=Uint8Array.from({length:4096},(_,i)=>i%256);
const variants=await Promise.all([path.resolve(root,'docs/pkg'),path.resolve('base/docs/pkg')].map(async dir=>{
 const m=await import(dir+'/ink_web.js');
 const {memory}=m.initSync({module:fs.readFileSync(dir+'/ink_web_bg.wasm')});
 const raster=new m.InkRaster(brush);
 const world=m.InkWorld.incense(82,640,600,320,300);
 return (f,w,h)=>{
  world.setPressing((f>=300&&f<360)||(f>=720&&f<780)||(f>=960&&f<1320));
  world.step(1/60);world.collectIncense();
  raster.begin(w,h,w/640,false,true);world.appendStamps(raster,1.15);
  const offset=raster.render(w,h,w/640);
  return Buffer.from(memory.buffer,offset,w*h*4)
 }
}));
const sizes=[[0,1],[1,1],[3,1],[4,1],[5,1],[15,1],[16,1],[17,1],[319,301],[641,599],[479,451],[640,600]];
let bytes=0;
for(let f=0;f<1800;f++){
 const [w,h]=sizes[f%sizes.length];
 const [a,b]=variants.map(fn=>fn(f,w,h));
 assert.equal(a.compare(b),0,'frame '+f);
 bytes+=a.length;
}
console.log(JSON.stringify({frames:1800,bytes,sizes,differentBytes:0}));
