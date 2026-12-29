import initCurrent, {IncenseProfile, InkWorld, strandFields} from '../pkg/ink_web.js';
import {drawSmoke, strandReader} from '../js/smoke.js';
import initReference, {InkWorld as RefWorld, strandFields as refFields} from './ink_web.js';
import * as incense from './incense-reference.js';
import {Sprites, drawCanvas, makeWebGL} from '../js/sprites.js';
import {rustMotion} from './incense-motion.js';
import {canvasInkRaster} from '../js/incense-raster.js';
import {RasterResolution} from '../js/raster-resolution.js';

const WIDTH = 640, HEIGHT = 600, HZ = 60, SEED = 82;
const FRAME_MS = 1000 / HZ;
const PRESS_START = 5 * HZ, END = 30 * HZ;
const BENCH_HOLD = 12, BENCH_FRAMES = 30;
const $ = id => document.getElementById(id);
const left = $('left').getContext('2d'), right = $('right').getContext('2d');
const glCanvas = $('canvas-gl');
const sprites = new Sprites();
const nextFrame = () => new Promise(requestAnimationFrame);

function pressed(frame){
  return (frame >= PRESS_START && frame < 6*HZ) ||
    (frame >= 12*HZ && frame < 13*HZ) ||
    (frame >= 16*HZ && frame < 22*HZ);
}
function step(world, held){
  world.setPressing(held);
  world.step(1 / HZ);
}
function reference(memory, variant, seed, motion){
  variant?.resetIncense();
  const world = RefWorld.crowded(seed, WIDTH, HEIGHT, WIDTH/2, HEIGHT/2, 7);
  const read = strandReader(memory, world, refFields());
  motion?.setSources(read());
  return {
    step(held){
      step(world, held);
      const strands = read();
      variant?.advance(strands, world.time(), held);
      motion?.step(strands, world.time(), held);
    },
    collect(target = sprites, sample){ variant.drawIncense({ctx: target}, read(), world.time(), sample); },
    collectMotion(target, comparison){ motion.draw(target, world.time(), comparison); },
    absorbed: () => motion.absorbed(),
    free(){ world.free(); variant?.resetIncense(); motion?.free(); },
  };
}

// 讀取這一縷的取樣結果，畫完才取樣下一縷，以便重用 WASM 緩衝區。
export function* rustPaintSamples(memory, profile, strand, time, [x,y]){
  profile.sample(x, y, strand.phase, strand.width, strand.n, time);
  const values = new Float64Array(memory.buffer, profile.ptr(), profile.sampleLength());
  for(let i = 0; i < values.length; i += 7){
    yield {
      x: values[i], y: values[i+1], spread: 0, density: values[i+2]*strand.vis,
      radius: values[i+3], open: values[i+4], fold: values[i+5], gap: values[i+6],
    };
  }
}

async function main(){
  const [current, frozen] = await Promise.all([initCurrent(), initReference()]);
  const profile = new IncenseProfile();
  const rustSamples = rustPaintSamples.bind(null, current.memory, profile);
  const mask = canvasInkRaster(right, current.memory, WIDTH);
  const adaptive = new RasterResolution();
  const renderersOption = $('mode').querySelector('[value=renderers]');
  const gpuOption = $('backend').querySelector('[value=gpu]');
  let webgl, glError = '';
  try { webgl = makeWebGL(glCanvas); }
  catch (err){ glError = err.message; }
  if (!webgl) renderersOption.disabled = gpuOption.disabled = true;
  glCanvas.addEventListener('webglcontextlost', () => {
    renderersOption.disabled = gpuOption.disabled = true;
    $('backend').value = 'mask';
    webgl = null;
    if ($('mode').value === 'renderers'){
      $('mode').value = 'current';
      if (!measuring) replay();
    }
    if ($('mode').value === 'optimized' && !measuring) updateOptimizedView();
    $('status').textContent = 'WebGL2 已中斷，可繼續使用 Canvas 2D。';
  });

  let a, b, readCurrent, elapsed, frame, end, previous, raf, paused = false;
  let measuring = false, manual = false, heldManually = false;
  const rendererLabels = {
    canvas: '原 Canvas 2D', mask: 'WASM 遮罩', gpu: '原 WebGL2', trim: 'WebGL2 裁邊',
  };
  const usesGL = path => path === 'gpu' || path === 'trim';
  const optimizedPath = () => webgl && $('backend').value === 'gpu' ? 'trim' : 'mask';
  const currentScale = () => $('scale').value === 'auto' ? ($('solo').checked ? adaptive.scale : 1) : Number($('scale').value);
  function size(canvas, scale){
    const width = WIDTH * scale, height = HEIGHT * scale;
    if (canvas.width !== width || canvas.height !== height){
      canvas.width = width;
      canvas.height = height;
    }
  }
  function setViews(mode, benchmarkPath){
    const optimized = mode === 'optimized';
    const path = benchmarkPath ?? (optimized ? optimizedPath() : null);
    $('left').closest('figure').hidden = Boolean(benchmarkPath) || (optimized && $('solo').checked);
    const glVisible = mode === 'renderers' || usesGL(path);
    glCanvas.hidden = !glVisible;
    $('right').style.visibility = glVisible ? 'hidden' : 'visible';
    $('left-title').textContent = { current: '舊版網頁', natural: 'JS 原型', motion: 'JS 原型', optimized: '原 Canvas 2D' }[mode] ?? 'Canvas 2D';
    $('right-title').textContent = rendererLabels[path] ?? (glVisible ? 'WebGL2' :
      ({ current: '線香原型', natural: 'Rust 自然飄升', motion: 'Rust 吸入與釋放' }[mode] ?? 'Canvas 2D'));
    $('manual').hidden = mode !== 'motion' && !optimized;
    $('hold').hidden = $('manual').hidden || !manual;
    $('solo-label').hidden = $('backend-label').hidden = $('scale-label').hidden = !optimized;
    if (!optimized){
      size($('right'), 1);
      size(glCanvas, 1);
    }
  }
  function beginBatch(path, scale = 1){
    sprites.clear();
    if (path === 'mask' || path === 'trim'){
      mask.begin(WIDTH * scale, HEIGHT * scale, path === 'trim');
      return mask;
    }
    return sprites;
  }
  function render(path, scale = 1){
    size(usesGL(path) ? glCanvas : $('right'), scale);
    if (usesGL(path)) return webgl?.draw(path === 'trim' ? mask : sprites, {trim: path === 'trim', width: WIDTH, height: HEIGHT}) ?? false;
    if (path === 'mask') mask.draw();
    else drawCanvas(right, sprites);
    return true;
  }
  function freeReplay(){
    cancelAnimationFrame(raf);
    a?.free();
    b?.free();
    a = b = null;
  }
  function replay(){
    freeReplay();
    heldManually = false;
    const mode = $('mode').value;
    adaptive.reset();
    setViews(mode);
    end = mode === 'natural' ? PRESS_START : manual ? Infinity : END;
    $('replay').textContent = manual ? '重設煙霧' : `重播 ${end/HZ} 秒`;
    $('manual').textContent = manual ? '回到固定重播' : '手動操作';
    if (mode === 'current'){
      a = InkWorld.crowded(SEED, WIDTH, HEIGHT, WIDTH/2, HEIGHT/2, 7);
      readCurrent = strandReader(current.memory, a, strandFields());
    }
    const compareMotion = mode === 'motion' || mode === 'optimized';
    b = reference(frozen.memory, mode === 'optimized' ? null : incense, SEED,
      compareMotion ? rustMotion(current.memory) : null);
    elapsed = frame = 0;
    previous = undefined;
    paused = false;
    $('pause').textContent = '暫停';
    $('pause').disabled = false;
    raf = requestAnimationFrame(tick);
  }
  function tick(now){
    // 放慢遇到掉幀的片段，避免一次補算過多而失去互動性。
    if (previous !== undefined){
      elapsed += Math.min(100, now - previous);
      if ($('mode').value === 'optimized' && $('solo').checked && $('scale').value === 'auto'){
        adaptive.observe(now - previous);
      }
    }
    previous = now;
    while (frame < end && frame * FRAME_MS < elapsed){
      const held = manual ? heldManually : pressed(frame);
      frame++;
      if (a) step(a, held);
      b.step(held);
    }
    paintReplay();
    if (frame < end) raf = requestAnimationFrame(tick);
    else $('pause').disabled = true;
  }
  function paintReplay(){
    const mode = $('mode').value;
    if (mode !== 'optimized'){
      sprites.clear();
      b.collect();
    }
    if (mode === 'optimized'){
      // 左側 Canvas 仍使用完整筆序，不套用遮罩或 WebGL 的量化規則。
      const path = optimizedPath(), scale = currentScale();
      b.collectMotion(beginBatch(path, scale), $('solo').checked ? null : sprites);
      if (!$('solo').checked) drawCanvas(left, sprites);
      if (!render(path, scale)){
        $('backend').value = 'mask';
        setViews('optimized');
        render('mask', scale);
      }
    }else if (mode === 'renderers'){
      drawCanvas(left, sprites);
      webgl?.draw(sprites);
    }else if (mode === 'natural' || mode === 'motion'){
      drawCanvas(left, sprites);
      sprites.clear();
      if (mode === 'motion') b.collectMotion(sprites);
      else b.collect(sprites, rustSamples);
      drawCanvas(right, sprites);
    }else{
      left.clearRect(0, 0, WIDTH, HEIGHT);
      drawSmoke({ctx: left, W: WIDTH, H: HEIGHT}, readCurrent(), a.time());
      drawCanvas(right, sprites);
    }
    const held = manual ? heldManually : pressed(Math.max(0, frame-1));
    const action = held ? '按住' : (!manual && frame < 6*HZ ? '自然飄動' : '已放開');
    const clock = manual ? '手動操作' : `${(frame/HZ).toFixed(1)} / ${end/HZ} 秒`;
    const count = mode === 'motion' || mode === 'optimized' ? ` · Rust 已收服 ${b.absorbed()} 縷` : '';
    const scale = mode === 'optimized' ? ` · ${currentScale() * 100}%` : '';
    $('status').textContent = `${clock} · ${action}${count}${scale}${!webgl ? ' · 本環境無法使用 WebGL2' : ''}`;
    $('status').title = glError;
  }
  function updateOptimizedView(){
    adaptive.reset();
    setViews('optimized');
    if (b && (paused || frame >= end)) paintReplay();
  }

  function disableControls(disabled){
    for (const id of ['mode', 'replay', 'pause', 'bench', 'backend', 'scale', 'solo']) $(id).disabled = disabled;
  }
  $('replay').onclick = replay;
  $('mode').onchange = () => { manual = false; replay(); };
  $('backend').onchange = $('solo').onchange = $('scale').onchange = updateOptimizedView;
  $('manual').onclick = () => { manual = !manual; replay(); };
  const hold = $('hold');
  hold.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    hold.setPointerCapture(event.pointerId);
    heldManually = true;
  };
  hold.onlostpointercapture = hold.onblur = () => { heldManually = false; };
  hold.onkeydown = hold.onkeyup = event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    heldManually = event.type === 'keydown';
  };
  window.addEventListener('blur', () => { heldManually = false; });
  $('pause').onclick = () => {
    paused = !paused;
    $('pause').textContent = paused ? '繼續' : '暫停';
    if (paused) cancelAnimationFrame(raf);
    else { previous = undefined; raf = requestAnimationFrame(tick); }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused && b && frame < end) $('pause').click();
  });

  // 42 縷是六組 Rust 基準場景疊在同一畫布的壓力情境。
  async function measure(groups, path){
    const scenes = Array.from({length: groups}, (_, i) =>
      reference(frozen.memory, null, SEED+i, rustMotion(current.memory)));
    setViews('bench', path);
    const frames = [];
    const warmup = 3;
    const limitMs = 6000;
    let interrupted = document.hidden;
    const invalidate = () => { interrupted ||= document.hidden; };
    document.addEventListener('visibilitychange', invalidate);
    try {
      let previous = await nextFrame();
      let started = previous;
      for (let i = 0; i < warmup + BENCH_FRAMES; i++){
        if (i === warmup) started = previous;
        const start = performance.now();
        const batch = beginBatch(path);
        for (const scene of scenes){
          scene.step(i < warmup + BENCH_HOLD);
          scene.collectMotion(batch);
        }
        const ready = performance.now();
        if (!render(path)) throw new Error('WebGL2 已中斷，可重測 Canvas 2D。');
        const submitted = performance.now();
        const wallTime = await nextFrame();
        if (interrupted) throw new Error('分頁曾離開前景，請重測。');
        if (i >= warmup){
          frames.push({
            interval: wallTime - previous,
            prepare: ready - start,
            submit: submitted - ready,
            stamps: batch.data.length / 4,
            transparent: batch.transparent ?? 0,
            outside: batch.outside ?? 0,
          });
        }
        previous = wallTime;
        if (frames.length && wallTime - started >= limitMs) break;
      }
      return {
        strands: 7*groups,
        renderer: rendererLabels[path],
        family: usesGL(path) ? 'WebGL2' : 'Canvas 2D',
        frames,
        jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
        wasmBytes: current.memory.buffer.byteLength + frozen.memory.buffer.byteLength,
      };
    }finally{
      document.removeEventListener('visibilitychange', invalidate);
      scenes.forEach(scene => scene.free());
    }
  }
  function summarize({frames, ...run}, count){
    const selected = frames.slice(0, count);
    const intervals = selected.map(frame => frame.interval).sort((a, b) => a-b);
    const mean = key => selected.reduce((sum, frame) => sum+frame[key], 0) / count;
    return {
      ...run,
      frames: count,
      capturedFrames: frames.length,
      complete: count === BENCH_FRAMES,
      includesRelease: count > BENCH_HOLD,
      fps: 1000 / mean('interval'),
      p95: intervals[Math.ceil(count*0.95)-1],
      prepareMs: mean('prepare'),
      submitMs: mean('submit'),
      meanStamps: mean('stamps'),
      meanGenerated: mean('stamps') + mean('transparent') + mean('outside'),
      meanTransparent: mean('transparent'),
      meanOutside: mean('outside'),
      meanUploadBytes: run.family === 'WebGL2' ? mean('stamps') * 16 : null,
    };
  }
  $('bench').onclick = async () => {
    measuring = true;
    manual = false;
    freeReplay();
    disableControls(true);
    $('copy').hidden = $('results').hidden = true;
    const samples = [];
    let error = '';
    try {
      for (const groups of [1, 6]){
        for (const path of webgl ? ['canvas', 'mask', 'gpu', 'trim'] : ['canvas', 'mask']){
          $('status').textContent = `測量 ${7*groups} 縷 · ${rendererLabels[path]}`;
          samples.push(await measure(groups, path));
        }
      }
    }catch (err){ error = err.message; }
    finally {
      const round = (_, v) => typeof v === 'number' ? Math.round(v*100)/100 : v;
      // 對同一煙量只比較兩條路徑都有跑到的模擬幀。
      const matched = samples.map(run => summarize(run, Math.min(...samples
        .filter(other => other.strands === run.strands && other.family === run.family).map(other => other.frames.length))));
      $('results').textContent = JSON.stringify({
        seed: SEED, simulationHz: HZ, raster: [WIDTH, HEIGHT],
        viewport: [innerWidth, innerHeight], devicePixelRatio, webgl: webgl?.renderer ?? null,
        browser: navigator.userAgent, samples: matched, ...(error ? {error} : {}),
      }, round, 2);
      $('copy').hidden = $('results').hidden = false;
      measuring = false;
      disableControls(false);
      replay();
    }
  };
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('results').textContent);
      $('copy').textContent = '已複製';
    }catch{ $('copy').textContent = '請手動複製下方結果'; }
  };
  disableControls(measuring);
  replay();
}

main().catch(err => { $('status').textContent = `載入失敗：${err.message}`; });
