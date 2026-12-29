async ([g,round,check]) => {
  const pkg=await import('./pkg/ink_web.js'),ref=await import('./perf/ink_web.js')
  const {rustMotion}=await import('./perf/incense-motion.js'),{strandReader}=await import('./js/smoke.js')
  const {dab}=await import('./js/incense-paint.js')
  const {memory}=await pkg.default(),old=await ref.default()
  const pixels=dab.getContext('2d').getImageData(0,0,64,64).data
  const raster=new pkg.InkRaster(Uint8Array.from({length:4096},(_,i)=>pixels[i*4+3]))
  const scenes=Array.from({length:g},(_,i)=>{
    const w=ref.InkWorld.crowded(82+i,640,600,320,300,7)
    const read=strandReader(old.memory,w,ref.strandFields()),m=rustMotion(memory)
    m.setSources(read())
    return {w,m,read}
  })
  const target={appendInk:ink=>ink.appendStamps(raster,1.15)}
  const variants=[0,16,8,32].map(side=>({side,tiles:new pkg.Tiles()}))
  const rows=[],now=()=>performance.now()
  const points=new Set([0,150,299,300,301,330,359,360,361,540,719,720,721,750,779,780,781,870,959,960,961,1140,1319,1320,1321,1560,1799])
  for(let f=check?0:-4;f<(check?1800:30);f++){
    const held=check?(f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320):f<12
    raster.begin(640,600,1,false,true)
    for(const {w,m,read} of scenes){
      w.setPressing(held);w.step(1/60);m.step(read(),w.time(),held)
      if(!check||points.has(f))m.draw(target,w.time())
    }
    if(check&&!points.has(f))continue
    let expected
    for(let i=0;i<4;i++){
      const {side,tiles}=variants[check?i:(i+f+4+round)%4]
      const start=now()
      if(side&&!tiles.bin(raster,640,600,1,side,2000000))throw Error('overflow')
      const split=now()
      if(side&&!tiles.composite(raster))throw Error('invalid bins')
      const mixed=now()
      const ptr=side?tiles.pack(raster):raster.render(640,600,1)
      const end=now()
      if(check){
        const rgba=new Uint8Array(memory.buffer,ptr,640*600*4)
        if(!side)expected=rgba.slice()
        else for(let j=0;j<rgba.length;j++)if(rgba[j]!==expected[j])throw Error([g,f,side,j])
      }
      if(f>=0)rows.push({f,side,stamps:raster.stampCount(),indices:tiles.entries(),
        bin:side?split-start:null,mix:side?mixed-split:null,pack:side?end-mixed:null,total:end-start})
    }
  }
  return {rows,bytesChecked:check?points.size*3*640*600*4:0,ua:navigator.userAgent}
}
