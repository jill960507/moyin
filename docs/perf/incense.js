import initCurrent, {IncenseProfile, InkWorld, strandFields} from '../pkg/ink_web.js';
import {drawSmoke, strandReader} from '../js/smoke.js';
import initReference, {InkWorld as RefWorld, strandFields as refFields} from './ink_web.js';
import * as incense from './incense-reference.js';
import {Sprites, drawCanvas, makeWebGL} from './sprites.js';
import {rustMotion} from './incense-motion.js';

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
  variant.resetIncense();
  const world = RefWorld.crowded(seed, WIDTH, HEIGHT, WIDTH/2, HEIGHT/2, 7);
  const read = strandReader(memory, world, refFields());
  motion?.setSources(read());
  return {
    step(held){
      step(world, held);
      const strands = read();
      variant.advance(strands, world.time(), held);
      motion?.step(strands, world.time(), held);
    },
    collect(target = sprites, sample){ variant.drawIncense({ctx: target}, read(), world.time(), sample); },
    collectMotion(target){ motion.draw(target, world.time()); },
    absorbed: () => motion.absorbed(),
    free(){ world.free(); variant.resetIncense(); motion?.free(); },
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
  const renderersOption = $('mode').querySelector('[value=renderers]');
  let webgl, glError = '';
  try { webgl = makeWebGL(glCanvas); }
  catch (err){ glError = err.message; }
  if (!webgl) renderersOption.disabled = true;
  glCanvas.addEventListener('webglcontextlost', () => {
    renderersOption.disabled = true;
    webgl = null;
    if ($('mode').value === 'renderers'){
      $('mode').value = 'current';
      if (!measuring) replay();
    }
    $('status').textContent = 'WebGL2 已中斷，可繼續使用 Canvas 2D。';
  });

  let a, b, readCurrent, elapsed, frame, end, previous, raf, paused = false;
  let measuring = false, manual = false, heldManually = false;
  function setViews(mode){
    $('left').closest('figure').hidden = mode === 'bench2d' || mode === 'benchgl';
    const glVisible = mode === 'renderers' || mode === 'benchgl';
    glCanvas.hidden = !glVisible;
    $('right').style.visibility = glVisible ? 'hidden' : 'visible';
    $('left-title').textContent = { current: '現行版', natural: 'JS 原型', motion: 'JS 原型' }[mode] ?? 'Canvas 2D';
    $('right-title').textContent = glVisible ? 'WebGL2' :
      ({ current: '線香原型', natural: 'Rust 自然飄升', motion: 'Rust 吸入與釋放' }[mode] ?? 'Canvas 2D');
    $('manual').hidden = mode !== 'motion';
    $('hold').hidden = mode !== 'motion' || !manual;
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
    setViews(mode);
    end = mode === 'natural' ? PRESS_START : manual ? Infinity : END;
    $('replay').textContent = manual ? '重設煙霧' : `重播 ${end/HZ} 秒`;
    $('manual').textContent = manual ? '回到固定重播' : '手動操作';
    if (mode === 'current'){
      a = InkWorld.crowded(SEED, WIDTH, HEIGHT, WIDTH/2, HEIGHT/2, 7);
      readCurrent = strandReader(current.memory, a, strandFields());
    }
    b = reference(frozen.memory, incense, SEED, mode === 'motion' ? rustMotion(current.memory) : null);
    elapsed = frame = 0;
    previous = undefined;
    paused = false;
    $('pause').textContent = '暫停';
    $('pause').disabled = false;
    raf = requestAnimationFrame(tick);
  }
  function tick(now){
    // 放慢遇到掉幀的片段，避免一次補算過多而失去互動性。
    if (previous !== undefined) elapsed += Math.min(100, now - previous);
    previous = now;
    while (frame < end && frame * FRAME_MS < elapsed){
      const held = manual ? heldManually : pressed(frame);
      frame++;
      if (a) step(a, held);
      b.step(held);
    }
    const mode = $('mode').value;
    sprites.clear();
    b.collect();
    if (mode === 'renderers' && webgl){
      drawCanvas(left, sprites);
      webgl.draw(sprites);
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
    const count = mode === 'motion' ? ` · Rust 已收服 ${b.absorbed()} 縷` : '';
    $('status').textContent = `${clock} · ${action}${count}${!webgl ? ' · 本環境無法使用 WebGL2' : ''}`;
    $('status').title = glError;
    if (frame < end) raf = requestAnimationFrame(tick);
    else $('pause').disabled = true;
  }

  function disableControls(disabled){
    for (const id of ['mode', 'replay', 'pause', 'bench']) $(id).disabled = disabled;
  }
  $('replay').onclick = replay;
  $('mode').onchange = () => { manual = false; replay(); };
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

  // 多組原型各有自己的 seed 與狀態。42 縷是渲染壓力情境，
  // 由 6 組原型重疊而成，兩條渲染路徑收到相同的墨點序列。
  let variants;
  async function measure(groups, useGL){
    variants ??= await Promise.all(Array.from({length: 6}, (_, i) =>
      import(`./incense-reference.js?group=${i}`)));
    const scenes = variants.slice(0, groups).map((v, i) => reference(frozen.memory, v, SEED+i));
    setViews(useGL ? 'benchgl' : 'bench2d');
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
        sprites.clear();
        for (const scene of scenes){
          scene.step(i < warmup + BENCH_HOLD);
          scene.collect();
        }
        const ready = performance.now();
        if (useGL){
          if (!webgl) throw new Error('WebGL2 已中斷，可重測 Canvas 2D。');
          webgl.draw(sprites);
        }else drawCanvas(right, sprites);
        const submitted = performance.now();
        const wallTime = await nextFrame();
        if (interrupted) throw new Error('分頁曾離開前景，請重測。');
        if (i >= warmup){
          frames.push({
            interval: wallTime - previous,
            prepare: ready - start,
            submit: submitted - ready,
            stamps: sprites.data.length / 4,
          });
        }
        previous = wallTime;
        if (frames.length && wallTime - started >= limitMs) break;
      }
      return {
        strands: 7*groups,
        renderer: useGL ? 'WebGL2' : 'Canvas 2D',
        frames,
        jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
        wasmBytes: frozen.memory.buffer.byteLength,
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
      meanStamps: Math.round(mean('stamps')),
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
        for (const useGL of webgl ? [false, true] : [false]){
          $('status').textContent = `測量 ${7*groups} 縷 · ${useGL ? 'WebGL2' : 'Canvas 2D'}`;
          samples.push(await measure(groups, useGL));
        }
      }
    }catch (err){ error = err.message; }
    finally {
      const round = (_, v) => typeof v === 'number' ? Math.round(v*100)/100 : v;
      // 對同一煙量只比較兩條路徑都有跑到的模擬幀。
      const matched = samples.map(run => summarize(run, Math.min(...samples
        .filter(other => other.strands === run.strands).map(other => other.frames.length))));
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
