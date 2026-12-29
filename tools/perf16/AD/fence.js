async function({reset,uploaded,heldAt,generate,render,gl,meta,sp}){
 const sleep=()=>new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();c.port2.close();resolve()};c.port2.postMessage(0)})
 const queue=[]
 function fence(){queue.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0));gl.flush()}
 async function wait(){
  const s=queue.shift()
  for(;;){
   const b=gl.clientWaitSync(s,0,0)
   if(b===gl.WAIT_FAILED||gl.isContextLost())throw Error('fence')
   if(b!==gl.TIMEOUT_EXPIRED)break
   await sleep()
  }
  gl.deleteSync(s)
 }
 gl.canvas.remove()
 for(let i=0;i<3;i++){generate(true);render();fence();await wait()}
 const full=window.full, n=full?1800:30,rows=[]; if(full)reset(); let hidden=document.hidden; document.onvisibilitychange=()=>{hidden=true}
 const start=performance.now()
 for(let f=0;f<n;f++){
  if(queue.length>=2)await wait()
  const t=performance.now(),held=full?heldAt(f):f<12,row=generate(held),prepare=performance.now()-t,submit=render();fence()
  rows.push({f,held,...row,prepare,submit,bytes:uploaded(),stamps:sp.data.length/4})
 }
 while(queue.length)await wait()
 const total=performance.now()-start
 if(gl.getError()!==gl.NO_ERROR||hidden||document.hidden)throw Error('invalid')
 return {meta,rows,total,ms:total/n,completed:true}
}
