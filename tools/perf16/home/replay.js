  // Appended to the snapshot's start() after creating the world, heart and display.
  const layer=document.getElementById('incense');
  const params=new URLSearchParams(location.search);
  const n=Number(params.get('n')), mode=params.get('mode')||'A';
  window.mode=mode;
  const sampled=params.get('sample')==='1',starts=[4,300,360,720,960,1320];
  const digest=async bytes=>{
    if(!crypto.subtle)throw Error('像素驗證需 HTTPS 或 localhost');
    const data=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,'0')).join('');
  };
  if(![5,7,14,28,42,62].includes(n)||!['A','T','B','C','D','E','F','G','check','soak'].includes(mode))throw Error('無效測試條件');
  const w=screen.W,h=screen.H,dpr=devicePixelRatio;
  buildPaper(paper,w,h,isWide()?area.w+40:w);
  await document.fonts.ready;
  const {ctx,W,H,DPR}=screen;
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const now=()=>performance.now();
  const held=f=>f>=300&&f<360||f>=720&&f<780||f>=960&&f<1320;
  function setup(){
    const s=InkWorld.incense(82,area.w,area.h,area.cx,area.cy);
    s.setSpawnInterval(.5);
    for(let i=0;i<5000&&s.thoughts()<Math.min(42,n);i++)s.step(STEP);
    s.setSpawnInterval(10);
    for(let i=0;i<65;i++)s.step(STEP);
    if(n===62){
      for(let i=1;i<=10;i++){
        if(isWide())s.releaseTodoFromRight(i*area.h/11);
        else s.releaseTodoFromBottom(i*area.w/11);
      }
      for(let i=0;i<10;i++)s.step(STEP);
    }
    if(s.total()!==n||s.thoughts()!==Math.min(n,42))throw Error('初始煙量不符');
    return s;
  }
  const advance=(s,f)=>{s.setPressing(held(f));s.step(STEP)};
  // Warm the actual display before starting a fresh seeded replay.
  const warm=setup(), warmDraw=createIncenseDisplay(memory,warm,layer);world.free();
  for(let i=0;i<4;i++){
    warm.step(STEP);warmDraw(ctx,area,1,DPR,R,warm.gravity());
    drawHeart(ctx,{...area,R,art,t:warm.time(),dt:STEP,G:warm.gravity(),boost:warm.boost(),holdTime:0,ringA:0,calmT:0});
    await next();
  }
  warm.free();
  if(mode==="G")ctx.clearRect(0,0,canvas.width,canvas.height);
  const s=setup(),draw=createIncenseDisplay(memory,s,layer);
  const fixed=mode==='E'||mode==='F';
  const off=['B','C','D','G'].includes(mode);
  layer.hidden=true;
  if(fixed)draw(ctx,area,1,DPR,R,s.gravity());
  let ringA=0,calmT=0,shown=false,acc=0;
  function state(){
    const holdTime=s.pressTime();
    return {G:s.gravity(),boost:s.boost(),holdTime,t:s.time(),live:s.total(),thoughts:s.thoughts(),absorbed:s.absorbed()};
  }
  const limit=Number(params.get('frames')||1800);
  if(!Number.isInteger(limit)||limit<1||limit>1800)throw Error('幀數錯誤');
  const saved=[];
  if(mode==='D'||mode==='G'){
    for(let i=0;i<limit;i++){advance(s,i);saved.push(state())}
  }
  const rows=[], checks=[], samples=[],check=mode==='check';
  const points=new Set([0,150,299,300,301,330,359,360,361,540,719,720,721,750,779,780,781,870,959,960,961,1140,1319,1320,1321,1560,1799]);
  const composite=document.createElement('canvas');
  composite.width=canvas.width;composite.height=canvas.height;
  const flat=check?composite.getContext('2d',{willReadFrequently:true}):null;
  let last=0,invalid=document.hidden;
  const states=[];
  document.addEventListener('visibilitychange',()=>invalid=true);
  const heap=()=>performance.memory?.usedJSHeapSize??null;
  const start=now();
  let tick=await next();
  for(let f=0;mode==='soak'?now()-start<1800000:f<limit;f++){
    if(invalid||innerWidth!==w||innerHeight!==h||devicePixelRatio!==dpr||quality.scale!==1)throw Error('測試期間切換分頁、尺寸或畫質');
    const step=f%1800;
    const a=now();
    if(!saved.length&&!fixed)advance(s,step);
    const snap=saved[f]||state();
    const {G,boost,t,holdTime,live,thoughts,absorbed}=snap;
    const holding=!fixed&&held(step);
    if(!holding)shown=false;
    ringA+=((holding?1:0)-ringA)*Math.min(1,STEP*6);
    if(holding&&!shown&&holdTime>.9&&live===0){shown=true;calmT=3.4}
    if(calmT>0)calmT=Math.max(0,calmT-STEP);
    const keep=!sampled||starts.some(k=>f>=k&&f<k+15);
    const pre=sampled&&starts.some(k=>f>=k-3&&f<k);
    const read=check&&(points.has(f)||params.get('all')==='1');
    if(check){
      s.collectIncense();
      const lens=new Uint32Array(memory.buffer,s.lengthsPtr(),s.plumeCount());
      const values=new Uint8Array(memory.buffer,s.pointPtr(),lens.reduce((a,b)=>a+b,0)*64);
      states.push([await digest(lens),await digest(values)]);
    }
    if(!keep&&!pre)continue;
    const b=now();
    if(mode!=='G'&&(!check||read)){
      ctx.setTransform(DPR,0,0,DPR,0,0);
      ctx.clearRect(0,0,W,H);
      if(!['D','F'].includes(mode))draw(ctx,area,1,DPR,R,G);
    }
    const c=now();
    if(mode!=='G'&&(!check||read))drawHeart(ctx,{...area,R,art,t,dt:STEP,G,boost,holdTime,ringA,calmT});
    acc+=STEP;
    if(acc>.25){
      acc=0;nThought.textContent=thoughts;nThought.classList.toggle('busy',live>=28);
      nAbsorbed.textContent=absorbed;
    }
    const end=now();
    if(check){
      if(read){
        const smoke=layer.getContext('2d');
        const rgba=layer.hidden?new Uint8Array(layer.width*layer.height*4):smoke.getImageData(0,0,layer.width,layer.height).data;
        flat.drawImage(paper,0,0,composite.width,composite.height);
        if(!layer.hidden)flat.drawImage(layer,0,0,area.w*DPR,area.h*DPR);
        flat.drawImage(canvas,0,0);
        const hash=digest;
        checks.push([f,await hash(rgba),await hash(flat.getImageData(0,0,composite.width,composite.height).data)]);
      }
    }
    if(!f||now()-last>=60000){samples.push([now()-start,heap(),memory.buffer.byteLength]);last=now()}
    const following=check?(f%50===0?await next():tick):await next();
    if(keep)rows.push([f,Number(holding),live,thoughts,absorbed,t,G,b-a,c-b,end-c,end-a,following-tick,layer.width,layer.height]);
    tick=following;
  }
  if(invalid||document.hidden)throw Error('背景測量無效');
  samples.push([now()-start,heap(),memory.buffer.byteLength]);
  return {n,mode,rows,checks,states,samples,meta:{w,h,dpr,DPR,area,scale:1,spacing:1.15,seed:82,ua:navigator.userAgent,
    backend:'WASM + Canvas2D',gpu:null,heapAvailable:heap()!==null},keys:'f held live thoughts absorbed time gravity step smoke heart cpu raf width height'.split(' ')};
}
window.result=start().catch(e=>({error:String(e),stack:e.stack}));
