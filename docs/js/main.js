// 網頁版的進入點。墨煙怎麼動由 Rust（wasm）決定，這裡負責版面、輸入和畫圖。

import init, { InkWorld, canAddTodo, maxTodos, strandFields } from '../pkg/ink_web.js';
import { buildPaper } from './paper.js';
import { SMOKE_SCALE, drawSmoke, strandReader } from './smoke.js';
import { HOLD_CLEAR, buildEnso, drawHeart } from './heart.js';
import { createScroll } from './scroll.js';
import { setupPace } from './pace.js';

const canvas = document.getElementById('ink');
const smoke = document.createElement('canvas');
const paper = document.createElement('canvas');
const scrollEl = document.getElementById('scroll');
const nThought = document.getElementById('nThought');
const nAbsorbed = document.getElementById('nAbsorbed');
const hintEl = document.getElementById('hint');
const screen = { ctx: canvas.getContext('2d'), smoke, sctx: smoke.getContext('2d'), W: 0, H: 0, DPR: 1 };
const isWide = () => screen.W > 820;

/* ---------- 尺寸與版面 ---------- */

/** 卷軸以外的空間就是墨煙的範圍：寬螢幕在左邊，窄螢幕在上面。 */
function computeArea(){
  // offsetLeft／offsetTop 不受手機鍵盤或捲動造成的位移影響。
  const {W, H} = screen;
  if (isWide()){
    const w = Math.max(220, scrollEl.offsetLeft - 12);
    return {w, h: H, cx: w*0.5, cy: H*0.5};
  }
  const h = Math.max(200, scrollEl.offsetTop - 6);
  return {w: W, h, cx: W*0.5, cy: h*0.54};
}

function resizeScreen(){
  const W = window.innerWidth, H = window.innerHeight;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  Object.assign(screen, {W, H, DPR});
  canvas.width = Math.round(W*DPR); canvas.height = Math.round(H*DPR);
  smoke.width = Math.max(1, Math.round(W*SMOKE_SCALE));
  smoke.height = Math.max(1, Math.round(H*SMOKE_SCALE));
  return computeArea();
}

/* ---------- 啟動 ---------- */

async function start(){
  const { memory } = await init();

  let area = resizeScreen();
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const world = new InkWorld(seed, area.w, area.h, area.cx, area.cy);
  const readStrands = strandReader(memory, world, strandFields());
  let R = world.heartRadius(), enso = buildEnso(R);

  let paperReady = false, paperTimer = 0;
  const schedulePaper = delay => {
    clearTimeout(paperTimer);
    paperTimer = setTimeout(() => {
      buildPaper(paper, screen.W, screen.H, isWide() ? area.w + 40 : screen.W);
      paperReady = true;
    }, delay);
  };
  schedulePaper(0);
  const relayout = () => {
    area = resizeScreen();
    world.resize(area.w, area.h, area.cx, area.cy);
    R = world.heartRadius(); enso = buildEnso(R);
    schedulePaper(140);
  };
  window.addEventListener('resize', relayout);
  // iPhone 上 resize 事件發生時，卷軸可能還在舊位置，算出的墨心會被卷軸蓋住。
  // 所以主迴圈會定期核對版面，對不上就重算。
  const layoutChanged = () => {
    const now = computeArea();
    return screen.W !== window.innerWidth || screen.H !== window.innerHeight
        || Object.keys(now).some(key => now[key] !== area[key]);
  };

  setupPace(world);
  const scroll = createScroll({
    MAX_TASKS: maxTodos(),
    canAdd: canAddTodo,
    onRelease: rect => isWide() ? world.releaseTodoFromRight(rect.top + rect.height/2)
                                : world.releaseTodoFromBottom(rect.left + rect.width/2),
  });

  /* ---------- 長按互動 ---------- */
  let holding = false, clearedThisPress = false, calmShown = false;
  const hold = on => {
    holding = on;
    world.setPressing(on);
    canvas.style.cursor = on ? 'grabbing' : 'pointer';
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearedThisPress = false; calmShown = false;
    hold(true);
    try { canvas.setPointerCapture(e.pointerId); } catch(_){}
    e.preventDefault();
  });
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => hold(false));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  /* ---------- 狀態列 ---------- */
  const touchy = window.matchMedia('(hover: none)').matches;
  hintEl.textContent = touchy ? '長按畫面，引墨歸心；卷中已圓滿之事將一併化煙'
                              : '長按滑鼠左鍵，引墨歸心；卷中已圓滿之事將一併化煙';
  const updateStatus = () => {
    nThought.textContent = world.thoughts();
    nThought.classList.toggle('busy', world.total() >= 28);
    nAbsorbed.textContent = world.absorbed();
  };
  updateStatus();

  /* ---------- 主迴圈 ---------- */
  let last = performance.now(), statusAcc = 0, ringA = 0, calmT = 0;

  function frame(now){
    const dt = Math.min(0.05, Math.max(0, (now - last)/1000));
    last = now;
    world.step(dt);

    const holdTime = world.pressTime();
    ringA += ((holding ? 1 : 0) - ringA) * Math.min(1, dt*6);
    if (holding && holdTime >= HOLD_CLEAR && !clearedThisPress){ clearedThisPress = true; scroll.clearDone(); }
    if (holding && !calmShown && holdTime > 0.9 && world.total() === 0){ calmShown = true; calmT = 3.4; }
    if (calmT > 0) calmT = Math.max(0, calmT - dt);

    const {ctx, W, H, DPR} = screen, t = world.time();
    ctx.setTransform(DPR,0,0,DPR,0,0);
    if (paperReady) ctx.drawImage(paper,0,0,W,H);
    else { ctx.fillStyle = '#f5f2eb'; ctx.fillRect(0,0,W,H); }
    drawSmoke(screen, readStrands(), t);
    drawHeart(ctx, {cx: area.cx, cy: area.cy, R, enso, DPR, t, dt,
                    G: world.gravity(), boost: world.boost(), holdTime, ringA, calmT});

    statusAcc += dt;
    if (statusAcc > 0.25){ statusAcc = 0; updateStatus(); if (layoutChanged()) relayout(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(t => { last = t; frame(t); });
}

start().catch(err => {
  console.error(err);
  hintEl.style.display = 'block';
  hintEl.textContent = `墨煙載入失敗：${err.message}`;
});
