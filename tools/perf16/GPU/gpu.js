async ([g,code])=>{
  const pkg=await import('./pkg/ink_web.js'),ref=await import('./perf/ink_web.js')
  const {rustMotion}=await import('./perf/incense-motion.js'),{strandReader}=await import('./js/smoke.js')
  const {dab}=await import('./js/incense-paint.js')
  const {memory}=await pkg.default(),old=await ref.default()
  const pixels=dab.getContext('2d').getImageData(0,0,64,64).data
  const brush=Uint8Array.from({length:4096},(_,i)=>pixels[i*4+3])
  const raster=new pkg.InkRaster(brush)
  const scenes=Array.from({length:g},(_,i)=>{
    const w=ref.InkWorld.crowded(82+i,640,600,320,300,7)
    const read=strandReader(old.memory,w,ref.strandFields()),m=rustMotion(memory)
    m.setSources(read())
    return {w,m,read}
  })
  const target={appendInk:ink=>ink.appendStamps(raster,1.15)}
  const inset=Array.from({length:257},(_,level)=>{
    let d=32
    brush.forEach((a,i)=>{
      const x=i%64,y=i>>6
      if(a*level+10>=256)d=Math.min(d,x,y,63-x,63-y)
    })
    return d
  })
  const F=Math.fround, now=()=>performance.now()
  // Fixed fixture size. A null result requires the caller to use the D mask.
  function bin(stamps,side,w,h,limit){
    const cols=Math.ceil(w/side)
    const bins=Array.from({length:cols*Math.ceil(h/side)},()=>[])
    const data=new Uint32Array(Math.min(limit,4*1024*1024))
    let p=5+bins.length,entries=0
    if(p+4096>data.length)return null
    data.set([w,h,side,p])
    data.set(brush,p);p+=4096
    for(let i=0;i<stamps.length;i+=4){
      const x=stamps[i],y=stamps[i+1],d=stamps[i+2],level=Math.min(256,Math.max(0,Math.trunc(stamps[i+3]*256)))
      if(d<=0||inset[level]>=32)continue
      const margin=F(F(d*inset[level])/64)
      const clip=(a,max)=>Math.min(max,Math.max(0,Math.ceil(F(a-0.5))))
      const x0=clip(F(x+margin),w),y0=clip(F(y+margin),h)
      const x1=clip(F(F(x+d)-margin),w),y1=clip(F(F(y+d)-margin),h)
      if(x1<=x0||y1<=y0)continue
      const count=(Math.ceil(y1/side)-Math.floor(y0/side))*(Math.ceil(x1/side)-Math.floor(x0/side))
      entries+=count
      if(p+5+x1-x0+y1-y0+entries>data.length)return null
      for(let by=Math.floor(y0/side);by*side<y1;by++)
        for(let bx=Math.floor(x0/side);bx*side<x1;bx++)bins[by*cols+bx].push(p)
      data.set([x0,y0,x1-x0,y1-y0,level],p);p+=5
      const step=F(64/d),index=t=>Math.max(0,Math.min(63,Math.trunc(t)))
      let t=F(F(x0+0.5-x)*step)
      for(let j=x0;j<x1;j++){data[p++]=index(t);t=F(t+step)}
      for(let j=y0;j<y1;j++)data[p++]=index(F(F(j+0.5-y)*step))
    }
    for(let j=0;j<bins.length;j++){
      data[4+j]=p;data.set(bins[j],p);p+=bins[j].length
    }
    data[4+bins.length]=p
    return data.subarray(0,p)
  }
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter)throw Error('no adapter for shader validation')
  const device=await adapter.requestDevice(),rows=[]
  const module=device.createShaderModule({code})
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}})
  const buffer=(size,usage)=>device.createBuffer({size,usage})
  const U=GPUBufferUsage
  const max=Math.min(16*1024*1024,device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize)
  const input=buffer(max,U.STORAGE|U.COPY_DST),output=buffer(640*600*4,U.STORAGE|U.COPY_SRC)
  const readback=buffer(640*600*4,U.MAP_READ|U.COPY_DST)
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:[input,output].map((buffer,binding)=>({binding,resource:{buffer}}))})
  const checkpoints=[150,330,540,750,1140]
  for(let f=0;f<=1140;f++){
    const held=f>=300&&f<360||f>=720&&f<780||f>=960
    raster.begin(640,600,1,false,true)
    for(const {w,m,read} of scenes){
      w.setPressing(held);w.step(1/60);m.step(read(),w.time(),held)
      if(checkpoints.includes(f))m.draw(target,w.time())
    }
    if(!checkpoints.includes(f))continue
    const ptr=raster.render(640,600,1)
    const expected=new Uint8Array(memory.buffer,ptr,640*600*4).slice()
    const stamps=new Float32Array(memory.buffer,raster.stampPtr(),raster.stampCount()*4)
    for(const side of f===150?[16,8,32]:[16]){
      const t=now(),data=bin(stamps,side,640,600,max/4),ready=now()
      if(!data)throw Error('overflow')
      device.pushErrorScope('validation')
      device.queue.writeBuffer(input,0,data)
      const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass()
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(80,75);pass.end()
      device.queue.submit([cmd.finish()])
      await device.queue.onSubmittedWorkDone()
      const done=now()
      const copy=device.createCommandEncoder()
      copy.copyBufferToBuffer(output,0,readback,0,expected.length)
      device.queue.submit([copy.finish()])
      await readback.mapAsync(GPUMapMode.READ)
      const actual=new Uint8Array(readback.getMappedRange())
      let different=0,first=null
      for(let i=0;i<expected.length;i++)if(expected[i]!==actual[i]){
        different++;if(!first)first={i,expected:expected[i],actual:actual[i]}
      }
      readback.unmap()
      const error=await device.popErrorScope()
      if(error)throw Error(error.message)
      rows.push({f,side,stamps:stamps.length/4,bytes:data.byteLength,bin:ready-t,submitAndWait:done-ready,different,first})
    }
  }
  device.destroy()
  return {gpu:adapter.info.architecture,fallback:adapter.info.isFallbackAdapter,rows}
}
