// 效能頁：原版和 Rust 版在同樣的畫面大小、同樣的縷數下比較。
// 原版每縷各做模糊，Rust 版改用共用的小圖暈染，所以縷數的差距主要來自畫法。
// 原版的程式碼由 scripts/extract-original.js 直接從原版 HTML 取出。

import init, { InkWorld, strandFields } from '../pkg/ink_web.js';
import { createOriginal } from '../pkg/original.js';
import { drawSmoke, strandReader } from './smoke.js';

const SMOKE_SCALE = 0.5;    // 原版霧氣層的縮小比例
const TARGET_FPS = 57;      // 60fps 容許 5% 的誤差
const SETTLE_MS = 300;      // 每次先讓畫面穩定，再開始計時
const MEASURE_MS = 1200;
const START_COUNT = 10;
const GROWTH = 1.6;
const MAX_COUNT = 5000;
const COMPUTE_COUNT = 42;   // 遊戲平常的上限
const COMPUTE_STEPS = 1200;
const DT = 1/60;

const $ = id => document.getElementById(id);
const canvas = $('stage'), smoke = document.createElement('canvas');
const { memory } = await init();

function setup(){
  const W = window.innerWidth, H = window.innerHeight, DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W*DPR); canvas.height = Math.round(H*DPR);
  smoke.width = Math.round(W*SMOKE_SCALE); smoke.height = Math.round(H*SMOKE_SCALE);
  const area = {x: 0, y: 0, w: W, h: H, cx: W/2, cy: H/2,
                R: Math.max(36, Math.min(92, Math.min(W,H)*0.105))};
  return {ctx: canvas.getContext('2d'), smoke, sctx: smoke.getContext('2d'), W, H, DPR, area};
}

/* 兩版都先預演 400 格，讓每縷墨煙長到最長。 */
const versions = {
  original: (screen, count) => {
    const game = createOriginal(screen);
    for (let i=0;i<count;i++) game.spawnRandom();
    for (let i=0;i<400;i++) game.step(DT);
    return {step: () => game.step(DT), draw: () => game.draw(), free(){}};
  },
  wasm: (screen, count) => {
    const {w, h, cx, cy} = screen.area;
    const world = InkWorld.crowded(Math.random()*2**32 >>> 0, w, h, cx, cy, count);
    const read = strandReader(memory, world, strandFields());
    return {step: () => world.step(DT), draw: () => drawSmoke(screen, read(), world.time()), free: () => world.free()};
  },
};

const nextFrame = () => new Promise(requestAnimationFrame);
const pause = () => new Promise(resolve => setTimeout(resolve, 30));

async function measureFps(make, screen, count){
  const game = make(screen, count);
  const {ctx, W, H, DPR} = screen;
  let start = await nextFrame(), frames = 0, now = start, measuring = false;
  for (;;){
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.fillStyle = '#f5f2eb'; ctx.fillRect(0,0,W,H);
    game.step(); game.draw();
    now = await nextFrame();
    if (document.hidden) { game.free(); throw new Error('測試中途離開了這一頁，請重新開始'); }
    if (measuring) frames++;
    if (!measuring && now - start >= SETTLE_MS){ measuring = true; start = now; }
    else if (measuring && now - start >= MEASURE_MS) break;
  }
  game.free();
  return frames*1000/(now - start);
}

/** 先一路放大到撐不住，再用二分法縮小範圍。回傳 0 代表連一縷都撐不住。 */
async function findLimit(make, screen, report){
  let good = 0, bad = START_COUNT;
  const holds = async count => {
    report(count);
    // 偶爾會被其他程式干擾，所以兩次都不到才算撐不住。
    return await measureFps(make, screen, count) >= TARGET_FPS
        || await measureFps(make, screen, count) >= TARGET_FPS;
  };
  while (bad <= MAX_COUNT && await holds(bad)){ good = bad; bad = Math.round(bad*GROWTH); }
  if (bad > MAX_COUNT) return good;
  while (bad - good > Math.max(1, good*0.05)){
    const middle = Math.round((good + bad)/2);
    if (await holds(middle)) good = middle; else bad = middle;
  }
  return good;
}

/** 只算不畫，回傳每一格平均幾毫秒。 */
function computeTime(make, screen){
  const game = make(screen, COMPUTE_COUNT);
  for (let i=0;i<COMPUTE_STEPS;i++) game.step();      // 先暖身，讓瀏覽器完成最佳化
  const start = performance.now();
  for (let i=0;i<COMPUTE_STEPS;i++) game.step();
  const ms = (performance.now() - start)/COMPUTE_STEPS;
  game.free();
  return ms;
}

/** 顯示卡名稱。畫圖快不快主要看它；寫著 SwiftShader 或 Basic Render 代表沒有用到顯示卡。 */
const gpu = (() => {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return '無法取得';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
})();
const device = () => `${window.innerWidth}×${window.innerHeight}，像素比 ${window.devicePixelRatio}，顯示卡：${gpu}，${navigator.userAgent}`;
$('device').textContent = device();

let summary = '';
$('run').addEventListener('click', async () => {
  $('run').disabled = true; $('copy').hidden = true; $('result').hidden = true;
  document.body.classList.add('running');
  const progress = text => { $('progress').textContent = text; };
  try {
    const screen = setup(), limits = {}, compute = {};
    for (const [key, name] of [['original', '原版 JS'], ['wasm', 'Rust wasm']]){
      progress(`${name}：測量運算時間`); await pause();
      compute[key] = computeTime(versions[key], screen);
      limits[key] = await findLimit(versions[key], screen, count => progress(`${name}：測試 ${count} 縷`));
    }
    const rows = [
      ['60fps 下最多幾縷', String(limits.original), String(limits.wasm)],
      [`${COMPUTE_COUNT} 縷時，每格運算（毫秒）`, compute.original.toFixed(3), compute.wasm.toFixed(3)],
    ];
    $('rows').replaceChildren(...rows.map(cells => {
      const tr = document.createElement('tr');
      for (const cell of cells) tr.insertCell().textContent = cell;
      return tr;
    }));
    $('device').textContent = device();
    summary = [...rows.map(([label, a, b]) => `${label}：原版 JS ${a}，Rust wasm ${b}`), device()].join('\n');
    $('result').hidden = false; $('copy').hidden = false;
    progress('完成。60fps 的一格是 16.7 毫秒，扣掉運算，剩下的時間要用來畫圖。');
  } catch (err){
    progress(err.message);
  } finally {
    $('run').disabled = false;
    document.body.classList.remove('running');
  }
});

$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(summary); $('copy').textContent = '已複製'; }
  catch { $('copy').textContent = '複製失敗，請截圖'; }
});
