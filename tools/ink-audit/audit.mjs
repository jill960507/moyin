import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {createRequire} from 'node:module'
const {createCanvas,Path2D}=createRequire(import.meta.url)('@napi-rs/canvas')
function canvas(w=300,h=150){let c=createCanvas(w,h);c.style={};return c}
Object.assign(globalThis,{Path2D,document:{createElement:()=>canvas()}})
const load=async p=>{let m=await import('./'+p+'/ink_web.js');return {...m,...await m.default({module_or_path:read(p+'/ink_web_bg.wasm')})}}
const B=await load('b/docs/pkg'),{InkWorld,InkRaster,memory}=B
const {createIncenseDisplay}=await import('./b/docs/js/incense-display.js')
const {buildHeart,drawHeart}=await import('./b/docs/js/heart.js')
const {dab}=await import('./b/docs/js/incense-paint.js')
const brush=dab.getContext('2d').getImageData(0,0,64,64).data.filter((v,i)=>i%4===3)
const tick=()=>performance.now(),dt=1/60,W=640,H=600,area={w:W,h:H,cx:320,cy:300}
function scene(n){
 let w=InkWorld.incense(82,W,H,320,300)
 w.setSpawnInterval(.5)
 for(let i=0;i<5000&&w.thoughts()<Math.min(n,42);i++) w.step(dt)
 if(w.thoughts()!==Math.min(n,42))throw Error('count '+w.thoughts())
 w.setSpawnInterval(10)
 for(let i=0;i<65;i++)w.step(dt)
 if(n===62){for(let i=0;i<10;i++)w.releaseTodoFromRight(60+i*47);for(let i=0;i<10;i++)w.step(dt)}
 if(w.total()!==n)throw Error('total '+w.total())
 return w
}
const art=buildHeart(scene(5).heartRadius(),1),ctx=canvas(W,H).getContext('2d'),out=canvas(W,H).getContext('2d')
const layer=canvas(W,H),sm=layer.getContext('2d')
function heart(w,hold){

 drawHeart(ctx,{...area,R:w.heartRadius(),art,t:w.time(),dt,G:w.gravity(),boost:w.boost(),holdTime:w.pressTime(),ringA:+hold,calmT:0})
}
function composite(on){
 out.fillStyle='#f4efe4';out.fillRect(0,0,W,H)
 if(on&&!layer.hidden)out.drawImage(layer,0,0)
 out.drawImage(ctx.canvas,0,0)
}
const run=(fn,num=1)=>{let t=tick();for(let i=0;i<num;i++)fn();return (tick()-t)/num}
const csv=(name,head)=>{let rows=[head];return (...a)=>a.length?rows.push(a.map(x=>typeof x==='number'&&!Number.isInteger(x)?x.toFixed(5):x).join(',')):write(name+'.csv',rows.join('\n')+'\n')}
if(process.argv[2]==='home'){
const record=csv('home','n,round,frame,live,step,display,heart,composite,full,off,stepOnly,frozen,generate,fixed,render,copy,put,empty,raw,kept,pages')
const r=new InkRaster(brush),zero=new InkRaster(brush),img=sm.createImageData(W,H)
for(let j=0;j<4;j++)for(let n of (j%2?[62,42,28,14,7,5]:[5,7,14,28,42,62])){
 let w=scene(n),s=scene(n),draw=createIncenseDisplay(memory,w,layer)
 const display=()=>draw(ctx,area,1,1,w.heartRadius(),w.gravity())
 const generate=()=>{w.collectIncense();r.begin(W,H,1,false,true);w.appendStamps(r,1.15)}
 const render=()=>{let p=r.render(W,H,1);return new Uint8ClampedArray(memory.buffer,p,W*H*4)}
 const put=()=>sm.putImageData(img,0,0)
 for(let i=0;i<36;i++){
  let hold=i>=10&&i<20||i>=29
  let t=tick();w.setPressing(hold);w.step(dt);let a=tick();ctx.clearRect(0,0,W,H);display();let b=tick();heart(w,hold);let c=tick();composite(true);let d=tick()
  let off=run(()=>{ctx.clearRect(0,0,W,H);heart(w,hold);composite(false)}),step=run(()=>{s.setPressing(hold);s.step(dt)})
  let frozen=run(display),gen=run(generate),fixed=run(()=>{img.data.set(render());put()})
  let pixels,rr=run(()=>pixels=render()),copy=run(()=>img.data.set(pixels),3),pp=run(put,2),empty=run(()=>zero.render(W,H,1),2)
  if(j)record(n,j,i,w.total(),a-t,b-a,c-b,d-c,d-t,off,step,frozen,gen,fixed,rr,copy,pp,empty,r.stampCount()+r.transparent()+r.outside(),r.stampCount(),memory.buffer.byteLength/65536)
 }
 w.free();s.free()
}
record()
}
if(process.argv[2]==='sweep'){
 const record=csv('sweep','d,scale,centers,round,render,empty')
 let w=scene(42),r=new InkRaster(brush),z=new InkRaster(brush)
 w.collectIncense();r.begin(W,H,1,false,true);w.appendStamps(r,1.15)
 const k=r.stampCount(),saved=new Float32Array(memory.buffer,r.stampPtr(),k*4).slice()
 console.error({k})
 write('stamps.bin',saved);write('alpha.bin',brush)
 const cases=[]
 for(let d of [6,12,24])for(let scale of [1,1.5,2])for(let centers of [1,64,1024])cases.push([d,scale,centers])
 for(let j=0;j<8;j++)for(let [d,scale,centers] of cases.reverse()){
  let data=new Float32Array(memory.buffer,r.stampPtr(),k*4)
  for(let i=0;i<k;i++){let t=i%centers;data.set([24+t%32*18,24+Math.floor(t/32)*17,d,.125],4*i)}
  const draw=o=>o.render(W*scale,H*scale,scale)
  draw(z);draw(r)
  let e=run(()=>draw(z)),v=run(()=>draw(r))
  if(j)record(d,scale,centers,j,v,e)
 }
 record()
}
if(['pair','long'].includes(process.argv[2])){
 const A=await load('a/docs/pkg'),ref=await load('a/docs/perf')
 const {strandReader}=await import('./a/docs/js/smoke.js')
 const {Sprites}=await import('./a/docs/perf/sprites.js')
 const versions=await Promise.all(['a','b'].map(async (d,i)=>{
  const {rustMotion}=await import('./'+d+'/docs/perf/incense-motion.js')
  const {canvasInkRaster}=await import('./'+d+'/docs/'+(i?'js':'perf')+'/incense-raster.js')
  const mem=(i?B:A).memory,raw=new Sprites(),surface=canvas(W,H).getContext('2d'),r=canvasInkRaster(surface,mem,W)
  return n=>{
   let scenes=Array.from({length:n/7},(_,j)=>{
    let w=ref.InkWorld.crowded(82+j,W,H,320,300,7),read=strandReader(ref.memory,w,ref.strandFields()),m=rustMotion(mem)
    m.setSources(read());return {w,read,m}
   })
   return {free(){for(let {w,m} of scenes){w.free();m.free()}},surface,advance(f){this.step(f,true)},step(f,skip){
    const h=f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320
    let t=tick()
    for(let {w,m,read} of scenes){w.setPressing(h);w.step(dt);m.step(read(),w.time(),h)}
    if(skip)return;let a=tick()
    if(i)r.begin(W,H);else raw.clear()
    for(let {w,m} of scenes)m.draw(i?r:raw,w.time())
    let b=tick();r.draw(raw);let c=tick()
    return [a-t,b-a,c-b,c-t,i?r.total:raw.data.length/4,scenes.reduce((s,x)=>s+x.m.absorbed(),0)]
   }}
  }
 }))
 const log=csv('pair','n,round,f,v,sim,generate,maskPut,total,raw,absorbed')
 const long=process.argv[2]==='long',blocks=csv(process.argv[3]==='resume'?'resume':'long','n,j,v,count,sim,generate,maskPut,total,raw,absorbed,checks')
 for(let n of [7,42])for(let j=0;j<=5;j++){
  if(long&&process.argv[3]==="resume"&&(n===7||j===1||j===2))continue
  let pair=versions.map(x=>x(n)),sum=[Array(5).fill(0),Array(5).fill(0)],checks=0,abs=0
  for(let f=0;f<=(long?1799:1321);f++){
   let sample=long||[150,316,390,746,973,1321].some(start=>f>=start-4&&f<=start+3)
   if(!sample){
    for(let p of pair)p.advance(f)
    continue
   }
   let vals=[]
   for(let i of ((j+f)%2?[1,0]:[0,1])){
    vals[i]=pair[i].step(f)
    if(long){for(let k=0;k<5;k++)sum[i][k]+=vals[i][k];abs=vals[i][5]}else if(j)log(n,j,f,i,...vals[i])
   }
   if(vals[0][4]!==vals[1][4]||vals[0][5]!==vals[1][5])throw Error('state '+f)
   if(long?f%30===0:!j){checks++
    let [u,v]=pair.map(p=>Buffer.from(p.surface.getImageData(0,0,W,H).data.buffer))
    if(!u.equals(v))throw Error('pixel '+f)
   }
  }
  if(long){for(let i=0;i<2;i++)blocks(n,j,i,1800,...sum[i],abs,checks);blocks();console.error(n,j)}
  pair.forEach(x=>x.free())
 }
 if(!long)log()
}
if(process.argv[2]==='serial'){
 const log=csv('serial','n,j,f,step,generate,render,copy,put,heart,compose,total,off,fused,empty')
 const r=new InkRaster(brush),blank=new InkRaster(brush),img=sm.createImageData(W,H)
 const flush=c=>c.getImageData(300,300,1,1)
 const end=on=>{composite(on);flush(out)}
 for(let j=0;j<=5;j++)for(let n of j%2?[42,7]:[7,42]){
  let w=scene(n),draw=createIncenseDisplay(memory,w,layer)
  for(let f=0;f<32;f++){
   let hold=f>=8&&f<16||f>=24
   let t=tick();w.setPressing(hold);w.step(dt);let a=tick()
   w.collectIncense();r.begin(W,H,1,false,true);w.appendStamps(r,1.15);let b=tick()
   let ptr=r.render(W,H,1);let c=tick()
   img.data.set(new Uint8ClampedArray(memory.buffer,ptr,W*H*4));let d=tick()
   sm.putImageData(img,0,0)
   const R=w.heartRadius(),outer=R*(1.7-.43*w.gravity()),fade=sm.createRadialGradient(320,300,R*1.08,320,300,outer)
   fade.addColorStop(0,'#000');fade.addColorStop(.5,'rgba(0,0,0,0.5)');fade.addColorStop(1,'transparent')
   sm.save();sm.globalCompositeOperation='destination-out';sm.fillStyle=fade;sm.fillRect(320-outer,300-outer,2*outer,2*outer);sm.restore()
   flush(sm);let e=tick()
   ctx.clearRect(0,0,W,H);heart(w,hold);flush(ctx);let g=tick()
   end(true);let h=tick()
   let off=run(()=>{ctx.clearRect(0,0,W,H);heart(w,hold);end(false)})
   let fused=run(()=>{ctx.clearRect(0,0,W,H);draw(ctx,area,1,1,R,w.gravity());heart(w,hold);end(true)})
   let empty=run(()=>blank.render(W,H,1))
   if(j)log(n,j,f,a-t,b-a,c-b,d-c,e-d,g-e,h-g,h-t,off,fused+a-t,empty)
  }
  w.free()
 }
 log()
}
if(process.argv[2]==='export'){
 const w=scene(42),r=new InkRaster(brush)
 w.collectIncense();r.begin(W,H,1,false,true);w.appendStamps(r,1.15)
 const data=new Float32Array(memory.buffer,r.stampPtr(),r.stampCount()*4).slice()
 write('stamps.bin',data);write('alpha.bin',brush)
 const ptr=r.render(W,H,1)
 write('ref.bin',new Uint8Array(memory.buffer,ptr,W*H*4).filter((x,i)=>i%4===3))
}
if(process.argv[2]==='direct'){
 const log=csv('direct','n,j,f,on,step,display,heart,compose,total')
 for(let j=0;j<=5;j++)for(let n of j%2?[7,42]:[42,7]){
  let w=scene(n),draw=createIncenseDisplay(memory,w,layer)
  for(let f=0;f<40;f++){
   let hold=f>=10&&f<20||f>=30
   for(let on of (j+f)%2?[1,0]:[0,1]){
    let t=tick()
    if(on){w.setPressing(hold);w.step(dt)}
    let a=tick()
    ctx.clearRect(0,0,W,H)
    if(on)draw(ctx,area,1,1,w.heartRadius(),w.gravity())
    let b=tick()
    heart(w,hold)
    let c=tick()
    composite(on);out.getImageData(300,300,1,1)
    let d=tick()
    if(j)log(n,j,f,on,a-t,b-a,c-b,d-c,d-t)
   }
  }
  w.free()
 }
 log()
}
