async ([g,round])=>{
 const versions=await Promise.all([0,1,2].map(async v=>{
  const path='/'+v+'/docs/';
  const pkg=await import(path+'pkg/ink_web.js'),ref=await import(path+'perf/ink_web.js')
  const {rustMotion}=await import(path+'perf/incense-motion.js'),{strandReader}=await import(path+'js/smoke.js')
  const {canvasInkRaster}=await import(path+'js/incense-raster.js')
  const {memory}=await pkg.default(),old=await ref.default()
  const c=document.createElement('canvas');c.width=640;c.height=600
  const mask=canvasInkRaster(c.getContext('2d'),memory,640)
  const scenes=Array.from({length:g},(_,i)=>{
   const w=ref.InkWorld.crowded(82+i,640,600,320,300,7),read=strandReader(old.memory,w,ref.strandFields()),m=rustMotion(memory)
   m.setSources(read());return {w,m,read}
  })
  return held=>{
   const start=performance.now()
   mask.begin(640,600)
   for(const {w,m,read} of scenes){
    w.setPressing(held);w.step(1/60);m.step(read(),w.time(),held);m.draw(mask,w.time())
   }
   const ready=performance.now()
   mask.draw()
   const end=performance.now()
   return {v,prepare:ready-start,draw:end-ready,total:end-start,count:mask.data.length/4}
  }
 }))
 const rows=[],order=[[0,1,2],[1,2,0],[2,0,1],[2,1,0],[1,0,2],[0,2,1]]
 for(let f=-3;f<30;f++){
  const r=order[(f+3+round)%6].map(v=>versions[v](f<12))
  if(!r.every(x=>x.count===r[0].count))throw Error('stamp count')
  if(f>=0)rows.push(r)
 }
 return rows
}
