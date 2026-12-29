async ([v,g,mode])=>{
const pkg=await import('./pkg/ink_web.js'),ref=await import('./perf/ink_web.js'),{strandReader}=await import('./js/smoke.js'),{rustMotion}=await import('./perf/incense-motion.js'),{Sprites,makeWebGL}=await import(v?'./js/sprites.js':'./perf/sprites.js')
const cur=await pkg.default(),old=await ref.default(),raw=new Sprites(),canvas=document.querySelector('canvas'),r=makeWebGL(canvas),gl=canvas.getContext('webgl2'),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
const candidate=true
const sp=candidate?(await import('./js/incense-raster.js')).canvasInkRaster(document.createElement('canvas').getContext('2d'),cur.memory,640):raw
const now=()=>performance.now(),raf=()=>new Promise(requestAnimationFrame)
let col=0,upload=0,bytes=0,draw=0
const cp=pkg.IncenseReplay.prototype,collect=cp.collect
cp.collect=function(t){let a=now();collect.call(this,t);col+=now()-a}
const buf=gl.bufferSubData.bind(gl)
gl.bufferSubData=(...args)=>{bytes+=args[2].byteLength;let a=now();buf(...args);upload+=now()-a}
function create(){return Array.from({length:g},(_,i)=>{
 const w=ref.InkWorld.crowded(82+i,640,600,320,300,7),read=strandReader(old.memory,w,ref.strandFields()),m=rustMotion(cur.memory)
 m.setSources(read());return {w,m,read}
})}
let scenes=create(),rows=[],queries=[],bad=false
function generate(held){
 raw.clear();if(candidate)sp.begin(640,600,true,mode!=="buffer");col=0;draw=0;let sim=0
 for(let {w,m,read} of scenes){
 let t=now();w.setPressing(held);w.step(1/60);m.step(read(),w.time(),held);let u=now();sim+=u-t;m.draw(sp,w.time(),mode==="check"&&window.validate?raw:null);draw+=now()-u
 }
 return {sim,collect:col,expand:draw-col,transparent:sp.transparent||0,outside:sp.outside||0}
}
function render(){upload=bytes=0;let a=now();if(!r.draw(sp,{trim:true}))throw Error('lost');return now()-a}
function poll(){
 if(!ext)return
 if(gl.getParameter(ext.GPU_DISJOINT_EXT))bad=true
 while(queries.length&&gl.getQueryParameter(queries[0][0],gl.QUERY_RESULT_AVAILABLE)){
 let [q,row]=queries.shift();row.gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q)}
}
const heldAt=f=>f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320
const meta={renderer:r.renderer,ua:navigator.userAgent,dpr:devicePixelRatio,timer:!!ext}
if(mode==='check')return await window.check({scenes,generate,render,cur,gl,heldAt,meta,sp,raw})
let prev=await raf()
for(let i=0;i<3;i++){generate(true);render();prev=await raf()}
if(mode==='full'){for(let {w,m} of scenes){w.free();m.free()}scenes=create()}
for(let f=0;f<(mode==='short'?30:1800);f++){
 if(document.hidden)throw Error('hidden')
 let held=mode==='short'?f<12:heldAt(f),row=generate(held),q=ext&&gl.createQuery()
 if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
 let submit=render()
 if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push([q,row])}
 Object.assign(row,{f,held,submit,upload,bytes,stamps:sp.data.length/4,gpu:null})
 let next=await raf();row.interval=next-prev;prev=next;rows.push(row);poll()
}
for(let i=0;i<30&&queries.length;i++){await raf();poll()}
if(bad)rows.forEach(x=>x.gpu=null)
if(gl.isContextLost())throw Error('lost')
return {meta,bad,rows}
}
