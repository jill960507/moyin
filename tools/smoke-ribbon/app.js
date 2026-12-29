import initM,{InkWorld as WM} from 'main/pkg/ink_web.js';
import initD,{InkWorld as WD} from 'pr24/pkg/ink_web.js';
import {drawIncensePoints} from 'main/js/incense-paint.js';
import {Sprites} from 'main/js/sprites.js';
import {canvasInkRaster as rasterM} from 'main/js/incense-raster.js';
import {canvasInkRaster as rasterD} from 'pr24/js/incense-raster.js';
import {buildHeart,drawHeart} from 'main/js/heart.js';
import {build,makeRibbon} from './ribbon.js';

const W=640,H=600,CX=320,CY=300,GAP=1.15;
const $=id=>document.getElementById(id), now=()=>performance.now();
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const pct=(a,p)=>[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))];
const frameTick=()=>new Promise(r=>requestAnimationFrame(r));

const memM=(await initM({module_or_path:bytes(WASM_MAIN)})).memory;
const memD=(await initD({module_or_path:bytes(WASM_D)})).memory;
const layer={old:$('old'),pr:$('pr'),neu:$('neu'),eco:$('eco')};
for(const c of Object.values(layer)){c.width=W;c.height=H;}
layer.eco.width=W/2;layer.eco.height=H/2;
const xo=layer.old.getContext('2d'), xp=layer.pr.getContext('2d');
const sprites=new Sprites(), RM=rasterM(xo,memM,W), RD=rasterD(xp,memD,W);
const brush=(()=>{const d=RD.image.getContext('2d').getImageData(0,0,64,64).data;return Uint8Array.from({length:4096},(_,i)=>d[i*4+3]);})();
const ribbon=makeRibbon(layer.neu,brush), ribbonEco=ribbon&&makeRibbon(layer.eco,brush), gl=ribbon?.gl, pixel=new Uint8Array(4);
const info=gl?.getExtension('WEBGL_debug_renderer_info');
const renderer=gl?String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER)):'不支援 WebGL2';
const software=/swiftshader|llvmpipe|basic render|software/i.test(renderer);

/* ---------- 世界：兩份 WASM 各一個，種子和步數相同，煙的位置也相同 ---------- */
let worlds=[], amount=7;
function make(n){
  for(const w of worlds) w.free();
  worlds=[WM,WD].map(C=>C.incense(82,W,H,CX,CY));
  for(const w of worlds) w.setSpawnInterval(0.5);
  for(let i=0;i<6000&&worlds[0].total()<n;i++) step();
  for(const w of worlds) w.setSpawnInterval(10);
  for(let i=0;i<120;i++) step();
}
const step=()=>{for(const w of worlds) w.step(1/60);};
const press=on=>{for(const w of worlds) w.setPressing(on);};

/* ---------- 三種畫法 ---------- */
const ring=()=>{const R=worlds[0].heartRadius();return [CX,CY,R*1.08,R*(1.7-0.43*worlds[0].gravity())];};
function fadeHeart(ctx){
  const [x,y,r0,r1]=ring(), g=ctx.createRadialGradient(x,y,r0,x,y,r1);
  g.addColorStop(0,'#000');g.addColorStop(.5,'rgba(0,0,0,.5)');g.addColorStop(1,'transparent');
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle=g;ctx.fillRect(x-r1,y-r1,r1*2,r1*2);ctx.restore();
}
function strips(target,every){
  const w=worlds[0];w.collectIncense();
  const sizes=new Uint32Array(memM.buffer,w.lengthsPtr(),w.plumeCount());
  let len=0;for(const s of sizes) len+=s*8;
  target.draw(build(sizes,new Float64Array(memM.buffer,w.pointPtr(),len),every),every,true,ring());
}
const draw={
  old(){const w=worlds[0];w.collectIncense();sprites.clear();drawIncensePoints(sprites,memM,w,GAP);RM.draw(sprites);fadeHeart(xo);},
  pr(){const w=worlds[1];w.collectIncense();RD.begin(W,H);RD.appendInk(w,GAP);RD.draw();fadeHeart(xp);},
  neu(){strips(ribbon,3);},
  // 一半解析度，取樣點也較疏，再由瀏覽器放大。
  eco(){strips(ribbonEco,6);},
};

/* ---------- 太極 ---------- */
const hc=$('heart'),hx=hc.getContext('2d');
let art,hs=0,ringA=0;
function sizeHeart(){
  const s=$('stage').clientWidth/W*Math.min(2,devicePixelRatio||1);
  if(Math.abs(s-hs)<.001) return;
  hs=s;hc.width=Math.round(W*s);hc.height=Math.round(H*s);art=buildHeart(worlds[0].heartRadius(),s);
}
function heart(dt,held){
  const w=worlds[0];ringA+=((held?1:0)-ringA)*Math.min(1,dt*6);
  hx.setTransform(hs,0,0,hs,0,0);hx.clearRect(0,0,W,H);
  drawHeart(hx,{cx:CX,cy:CY,R:w.heartRadius(),art,t:w.time(),dt,G:w.gravity(),boost:w.boost(),holdTime:w.pressTime(),ringA,calmT:0});
}

/* ---------- 即時畫面 ---------- */
let mode=ribbonEco?'half':'old', held=false, testing=false, last, acc=0, intervals=[];
function show(m){
  mode=m;$('stage').dataset.mode=m;intervals=[];
  for(const b of document.querySelectorAll('[data-m]')) b.setAttribute('aria-pressed',b.dataset.m===m);
}
function render(dt){
  acc+=dt;while(acc>=1/60){step();acc-=1/60;}
  if(mode==='old'||mode==='half') draw.old();
  if(mode==='pr') draw.pr();
  if(mode==='neu') draw.neu();
  if(mode==='eco'||mode==='half') draw.eco();
  heart(dt,held);
}
function live(t){
  requestAnimationFrame(live);
  if(testing||document.hidden){last=undefined;return;}
  const gap=last===undefined?0:t-last;last=t;
  for(const w of worlds) w.setSpawnInterval(w.total()<amount?0.5:10);
  render(Math.min(.05,gap/1000));
  if(gap){intervals.push(gap);if(intervals.length>=60){
    $('fps').textContent=`每秒 ${Math.round(1000/mean(intervals))} 格，畫面上 ${worlds[0].total()} 縷`;intervals=[];}}
}
const stage=$('stage');
const hold=on=>{if(testing) return;held=on;press(on);};
stage.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button) return;hold(true);try{stage.setPointerCapture(e.pointerId);}catch{}e.preventDefault();});
for(const t of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(t,()=>held&&hold(false));
addEventListener('blur',()=>held&&hold(false));
stage.addEventListener('contextmenu',e=>e.preventDefault());
for(const b of document.querySelectorAll('[data-m]')) b.onclick=()=>show(b.dataset.m);
for(const b of document.querySelectorAll('[data-n]')) b.onclick=()=>{
  amount=+b.dataset.n;make(amount);
  for(const o of document.querySelectorAll('[data-n]')) o.setAttribute('aria-pressed',o===b);
};
new ResizeObserver(sizeHeart).observe(stage);

/* ---------- 自動測速 ---------- */
const NAMES={old:'現在的正式版',pr:'PR 24',neu:'新畫法',eco:'新畫法・省'}, REPS=4;
let hiddenDuring=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden){hiddenDuring=true;held&&hold(false);}});
const say=t=>{$('status').textContent=t;};

// 同一個煙的狀態，三種畫法輪流各畫 4 次取平均。第 20–39 步模擬長按。
async function speed(n,methods){
  make(n);
  const cpu={},all={neu:[],eco:[]};for(const m of methods) cpu[m]=[];
  const until=now()+10000;
  for(let f=0;f<60&&(f<20||now()<until);f++){
    press(f>=20&&f<40);step();
    for(let i=0;i<methods.length;i++){
      const m=methods[(i+f)%methods.length],t=now();
      for(let r=0;r<REPS;r++) draw[m]();
      const cost=(now()-t)/REPS;
      if(f>=5) cpu[m].push(cost);
      if(all[m]){const g=(m==='eco'?ribbonEco:ribbon).gl;g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);if(f>=5) all[m].push((now()-t)/REPS);}
    }
    if(f%5===0) say(`量 ${n} 縷的繪圖時間…`);
    await frameTick();
  }
  press(false);
  return {n,cpu:Object.fromEntries(methods.map(m=>[m,mean(cpu[m])])),all:Object.fromEntries(Object.entries(all).filter(([,v])=>v.length).map(([m,v])=>[m,mean(v)]))};
}
// 連同太極和整個頁面，照螢幕更新節奏跑，看實際每秒幾格。
async function smooth(methods){
  const got={};for(const m of methods) got[m]=[];
  for(const order of [methods,[...methods].reverse()]) for(const m of order){
    say(`量整頁流暢度：${NAMES[m]}…`);
    make(42);show(m);acc=0;let prev=await frameTick();const from=prev;
    while(prev-from<2500){const t=await frameTick(),gap=t-prev;prev=t;render(Math.min(.05,gap/1000));if(t-from>500) got[m].push(gap);}
  }
  return Object.fromEntries(methods.map(m=>[m,{fps:1000/mean(got[m]),p95:pct(got[m],.95)}]));
}
function report(r){
  const f=x=>x<10?x.toFixed(2):x.toFixed(1), best=Math.max(...r.speed.flatMap(s=>Object.values(s.cpu)));
  $('bars').replaceChildren(...r.speed.flatMap(s=>{
    const h=document.createElement('h3');h.textContent=`${s.n} 縷，每格畫煙用掉的處理器時間`;
    return [h,...Object.entries(s.cpu).map(([m,v])=>{
      const d=document.createElement('div');d.className='bar '+m;
      const a=document.createElement('span'),b=document.createElement('i'),c=document.createElement('b');
      a.textContent=NAMES[m];b.style.width=Math.max(.6,v/best*100)+'%';c.textContent=f(v)+' ms';
      const track=document.createElement('div');track.append(b);d.append(a,track,c);return d;})];
  }));
  const lines=['靜心墨引畫法測試'];
  for(const s of r.speed) lines.push(`${s.n} 縷 處理器 ms：`+Object.entries(s.cpu).map(([m,v])=>`${NAMES[m]} ${v.toFixed(2)}`).join('、')+Object.entries(s.all).map(([m,v])=>`；${NAMES[m]}連顯示卡一起 ${v.toFixed(2)}`).join(''));
  lines.push('42 縷整頁：'+Object.entries(r.smooth).map(([m,v])=>`${NAMES[m]} ${v.fps.toFixed(0)} 格/秒（最慢的 5% 至少 ${v.p95.toFixed(0)} ms）`).join('、'));
  lines.push(`顯示卡：${renderer}`,`瀏覽器：${navigator.userAgent}`,`螢幕：${innerWidth}×${innerHeight}，DPR ${devicePixelRatio}`);
  if(r.invalid) lines.push('注意：測試中切換過分頁，這次數字不準');
  $('text').textContent=lines.join('\n');
  const big=r.speed.at(-1),gain=big.cpu.eco?big.cpu.old/big.cpu.eco:0;
  $('verdict').textContent=r.invalid?'測試中切換過分頁，數字不準，請再測一次。'
    :!big.cpu.eco?'這台裝置不支援 WebGL2，新畫法不能用。'
    :`42 縷時，「新畫法・省」的處理器時間是現在的 1/${gain.toFixed(gain<10?1:0)}。連顯示卡一起算，每格 ${f(big.all.eco)} ms，沒有省的版本是 ${f(big.all.neu)} ms。`+(software?'這台沒有用到真的顯示卡，結果不能代表一般電腦。':'');
  $('result').hidden=false;
}
$('run').onclick=async()=>{
  if(testing) return;
  testing=true;hiddenDuring=document.hidden;held=false;press(false);$('run').disabled=true;const before=mode;
  try{
    const methods=ribbonEco?['old','pr','neu','eco']:['old','pr'];
    const r={speed:[],smooth:null};
    for(const n of [7,42]) r.speed.push(await speed(n,methods));
    r.smooth=await smooth(methods);r.invalid=hiddenDuring;
    if(gl?.isContextLost()||ribbonEco?.gl.isContextLost()) throw Error('顯示卡中斷了');
    report(r);say('測完了，結果在下面。');$('result').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){console.error(e);say('測試沒有完成：'+e.message);}
  testing=false;$('run').disabled=false;make(amount);show(before);
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('text').textContent);$('copy').textContent='已複製';}
  catch{getSelection().selectAllChildren($('text'));$('copy').textContent='已選取，請手動複製';}
};
if(!ribbonEco){for(const m of ['half','neu','eco']) document.querySelector(`[data-m=${m}]`).disabled=true;say('這台裝置不支援 WebGL2，只能看現在的畫法。');}
make(amount);sizeHeart();show(mode);requestAnimationFrame(live);
