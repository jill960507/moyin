async function({scenes,generate,render,cur,gl,heldAt,meta,sp,raw}){
 const cp=(await import('./pkg/ink_web.js')).IncenseReplay.prototype,orig=cp.collect
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 let chunks=[],xy=[],n=0,shots={},rows=[]
 cp.collect=function(t){
  orig.call(this,t)
  let lens=new Uint32Array(cur.memory.buffer,this.lengthsPtr(),this.plumeCount()),size=lens.reduce((a,b)=>a+b,0),pts=new Float64Array(cur.memory.buffer,this.pointPtr(),size*8)
  chunks.push(lens.length,...lens);n+=size
  let a=new Float64Array(size*2)
  for(let i=0;i<size;i++){a[i*2]=pts[i*8];a[i*2+1]=pts[i*8+1]}
  xy.push(a)
 }
 const targets=new Set([150,330,540,750,870,1140,1560,...[300,360,720,780,960,1320].flatMap(x=>[x-1,x,x+1])])
 for(let f=0;f<1800;f++){
  n=0;chunks=[];xy=[]
  generate(heldAt(f))
  const src=raw.data,dst=sp.data
  let j=0,z=0,o=0
  for(let i=0;i<src.length;i+=4){
   if(src[i+3]<1/256){z++;continue}
   if(src[i]>=640||src[i+1]>=600||Math.fround(src[i]+src[i+2])<=0||Math.fround(src[i+1]+src[i+2])<=0){o++;continue}
   for(let k=0;k<4;k++)if(!Object.is(src[i+k],dst[j++]))throw Error('order '+f+' '+i+' '+k)
  }
  if(j!==dst.length||z!==sp.transparent||o!==sp.outside)throw Error('count '+f)
  const p=new Float64Array(2*n)
  let pos=0;for(let a of xy){p.set(a,pos);pos+=a.length}
  const row={f,n,abs:scenes.map(x=>x.m.absorbed()),layout:await digest(new Uint32Array(chunks)),xy:await digest(p),stamps:await digest(src),kept:j/4,transparent:z,outside:o}
  rows.push(row)
  if(targets.has(f)){
   render()
   const b=new Uint8Array(640*600*4)
   gl.readPixels(0,0,640,600,gl.RGBA,gl.UNSIGNED_BYTE,b)
   if(gl.getError()!==0||gl.isContextLost())throw Error('readback')
   shots[f]=gl.canvas.toDataURL()
   row.raw=await digest(b)
  }
 }
 return {meta,rows,shots}
}
