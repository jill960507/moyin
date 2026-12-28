// 網頁版的進入點。墨煙怎麼動由 Rust（wasm）決定，這裡負責版面、輸入和畫圖。

import init, { InkWorld } from '../pkg/ink_web.js';
import { buildPaper } from './paper.js';
import { createIncenseDisplay } from './incense-display.js';
import { RasterResolution } from './raster-resolution.js';
import { ageScroll } from './aging.js';
import { inkText } from './brush.js';
import { HOLD_CLEAR, buildHeart, drawHeart } from './heart.js';
import { createScroll } from './scroll.js';
import { startSync } from './sync.js';
import { setupPace } from './pace.js';
import { watchRest } from './rest.js';

// 待辦化成的墨煙同時最多幾縷。一件化成兩縷，所以十件以內和原版一樣一口氣放完，
// 更多件就等前面的散了再放，畫面才不會卡。
const MAX_TODO_SMOKE = 20;
const STEP = 1/60;

const canvas = document.getElementById('ink');
const paper = document.getElementById('paper');
const scrollEl = document.getElementById('scroll');
const nThought = document.getElementById('nThought');
const nAbsorbed = document.getElementById('nAbsorbed');
const hintEl = document.getElementById('hint');
const screen = { ctx: canvas.getContext('2d'), W: 0, H: 0, DPR: 1 };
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
  return computeArea();
}

/* ---------- 題字 ---------- */

/** 毛筆字型載入後才描題字；載不到時會用備用字型描。 */
const headings = document.querySelectorAll('.title h1, .inner h2');
const inkHeadings = () => headings.forEach(el => inkText(el, Math.max(2, window.devicePixelRatio || 1)));
Promise.allSettled([...headings].map(el => document.fonts.load('40px "Yuji Boku"', el.textContent))).then(inkHeadings);
// 呼吸提示畫在畫布上，瀏覽器不會自動載入它的字型。
document.fonts.load('20px "Yuji Syuku"', '吸氣呼長按引墨歸心一念不生如止水').catch(() => {});

ageScroll(scrollEl);

/* ---------- 啟動 ---------- */

async function start(){
  const { memory } = await init();

  let area = resizeScreen();
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const world = InkWorld.incense(seed, area.w, area.h, area.cx, area.cy);
  const drawIncense = createIncenseDisplay(memory, world, document.getElementById('incense'));
  const quality = new RasterResolution();
  let R = world.heartRadius(), art = buildHeart(R, screen.DPR);

  let paperTimer = 0;
  const schedulePaper = (delay, afterPaper) => {
    clearTimeout(paperTimer);
    paperTimer = setTimeout(() => {
      buildPaper(paper, screen.W, screen.H, isWide() ? area.w + 40 : screen.W);
      afterPaper?.();
    }, delay);
  };
  schedulePaper(0);
  const relayout = () => {
    area = resizeScreen();
    world.resize(area.w, area.h, area.cx, area.cy);
    R = world.heartRadius();
    quality.reset();
    // 重畫筆墨比較花時間，等視窗大小停下來再做，之前先縮放舊圖。
    schedulePaper(140, () => { art = buildHeart(R, screen.DPR); inkHeadings(); ageScroll(scrollEl); });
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
    canRelease: () => world.total() - world.thoughts() < MAX_TODO_SMOKE,
    onRelease: rect => isWide() ? world.releaseTodoFromRight(rect.top + rect.height/2)
                                : world.releaseTodoFromBottom(rect.left + rect.width/2),
  });
  startSync(scroll);

  /* ---------- 長按互動 ---------- */
  let holding = false, clearedThisPress = false, calmShown = false, pointer = null;
  const hold = on => {
    holding = on;
    world.setPressing(on);
    canvas.style.cursor = on ? 'grabbing' : 'pointer';
  };
  canvas.addEventListener('pointerdown', e => {
    if (pointer !== null || !e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    clearedThisPress = false; calmShown = false;
    hold(true);
    try { canvas.setPointerCapture(e.pointerId); } catch(_){}
    e.preventDefault();
  });
  const release = () => { pointer = null; hold(false); };
  const endPointer = e => { if (e.pointerId === pointer) release(); };
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  window.addEventListener('blur', release);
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
  let raf, last, accumulated = 0, statusAcc = 0, ringA = 0, calmT = 0;
  const rest = watchRest();

  function frame(now){
    if (document.hidden) return;
    raf = requestAnimationFrame(frame);
    const interval = last === undefined ? 0 : now - last;
    // 長按時手指可能完全不動，但還是在操作。
    const resting = !holding && rest.isResting(now);
    if (resting && !rest.isDue(interval)) return;

    const dt = Math.min(0.05, Math.max(0, interval/1000));
    last = now;
    if (!resting) quality.observe(interval);
    world.setResting(resting);
    accumulated += dt;
    while (accumulated >= STEP){
      world.step(STEP);
      accumulated -= STEP;
    }

    const holdTime = world.pressTime();
    ringA += ((holding ? 1 : 0) - ringA) * Math.min(1, dt*6);
    if (holding && holdTime >= HOLD_CLEAR && !clearedThisPress){ clearedThisPress = true; scroll.clearDone(); }
    if (holding && !calmShown && holdTime > 0.9 && world.total() === 0){ calmShown = true; calmT = 3.4; }
    if (calmT > 0) calmT = Math.max(0, calmT - dt);

    const {ctx, W, H, DPR} = screen, t = world.time();
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.clearRect(0,0,W,H);
    const G = world.gravity();
    drawIncense(ctx, area, quality.scale, DPR, R, G);
    drawHeart(ctx, {cx: area.cx, cy: area.cy, R, art, t, dt,
                    G, boost: world.boost(), holdTime, ringA, calmT});

    statusAcc += dt;
    if (statusAcc > 0.25){ statusAcc = 0; updateStatus(); if (layoutChanged()) relayout(); }
  }
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    last = undefined;
    accumulated = 0;
    if (document.hidden) release();
    else raf = requestAnimationFrame(frame);
  });
  if (!document.hidden) raf = requestAnimationFrame(frame);
}

start().catch(err => {
  console.error(err);
  hintEl.style.display = 'block';
  hintEl.textContent = `墨煙載入失敗：${err.message}`;
});
