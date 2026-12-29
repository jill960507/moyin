async area=>{
 const pkg=await import('./pkg/ink_web.js'),{memory}=await pkg.default(),{createIncenseDisplay}=await import('./js/incense-display.js')
 const world=pkg.InkWorld.incense(82,area.w,area.h,area.cx,area.cy),layer=document.createElement('canvas'),ctx=document.querySelector('canvas').getContext('2d')
 const display=createIncenseDisplay(memory,world,layer)
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 const targets=new Set([150,330,540,750,870,1140,1560,...[300,360,720,780,960,1320].flatMap(x=>[x-1,x,x+1])])
 let rows=[],shots={}
 for(let f=0;f<1800;f++){
  world.setPressing(f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320)
  world.step(1/60)
  if(targets.has(f))display(ctx,area,1,1,world.heartRadius(),world.gravity())
  else world.collectIncense()
  const lens=new Uint32Array(memory.buffer,world.lengthsPtr(),world.plumeCount())
  const n=lens.reduce((a,b)=>a+b,0),points=new Float64Array(memory.buffer,world.pointPtr(),8*n)
  const xy=new Float64Array(2*n)
  for(let i=0;i<n;i++){xy[2*i]=points[i*8];xy[2*i+1]=points[i*8+1]}
  const row={n,f,layout:await digest(lens),xy:await digest(xy),abs:[world.absorbed()],points:await digest(points),total:world.total()}
  if(targets.has(f)){
   const c=layer.hidden?document.querySelector('canvas'):layer
   row.raw=await digest(c.getContext('2d').getImageData(0,0,c.width,c.height).data)
   shots[f]=c.toDataURL()
  }
  rows.push(row)
 }
 return {area,rows,shots}
}
