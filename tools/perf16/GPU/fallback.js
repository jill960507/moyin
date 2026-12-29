  const adapter=await navigator.gpu.requestAdapter()
  const device=await adapter.requestDevice()
  const loss=device.lost
  device.destroy()
  const lost=await loss
  const cases=['absent','null','rejected','destroyed','capacity']
  const rows=[]
  for(let f=0;f<15;f++){
    const reason=cases[f%cases.length]
    const held=f<5||f>=10
    raster.begin(640,600,1,false,true)
    for(const {w,m,read} of scenes){
      w.setPressing(held);w.step(1/60);m.step(read(),w.time(),held);m.draw(target,w.time())
    }
    const render=()=>{const ptr=raster.render(640,600,1);return new Uint8Array(memory.buffer,ptr,640*600*4).slice()}
    const expected=render()
    const stamps=new Float32Array(memory.buffer,raster.stampPtr(),raster.stampCount()*4)
    const api=reason==='absent'?null:{requestAdapter:async()=>{
      if(reason==='null')return null
      if(reason==='rejected')throw Error('injected rejection')
      return adapter
    }}
    const available=await api?.requestAdapter().catch(()=>null)
    if(available && !(reason==='destroyed' && lost.reason==='destroyed') && bin(stamps,16,640,600,5000))throw Error('missing fallback')
    const actual=render()
    if(!expected.every((v,j)=>v===actual[j]))throw Error('fallback changed mask')
    rows.push({reason,f,held,stamps:stamps.length/4})
  }
  return {loss:lost.reason,rows}
}
