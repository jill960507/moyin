// 墨煙的畫法：座標從 wasm 的記憶體讀，樣子照原版。
// 原版替每一縷各做五次模糊（shadowBlur），墨煙一多就很慢。這裡不做模糊，改把所有墨煙畫在
// 共用的小圖上再放大，邊緣自然暈開，放大的成本不會隨縷數增加。


/** 沿煙身算出法線和寬度。`nodes` 是 x, y, x, y……，只看這一縷的節點。 */
function computeGeo(strand, t){
  const {nodes, n, phase, width, dissolve} = strand;
  const Nn = new Float32Array(n*2), Wd = new Float32Array(n);
  let pnx = 0, pny = -1;
  const shrink = 1 - dissolve*0.45;
  for (let i=0;i<n;i++){
    const a = 2*Math.max(0,i-1), b = 2*Math.min(n-1,i+1);
    const tx = nodes[a] - nodes[b], ty = nodes[a+1] - nodes[b+1], l = Math.hypot(tx,ty);
    let nx, ny;
    if (l < 0.001){ nx = pnx; ny = pny; } else { nx = -ty/l; ny = tx/l; }
    pnx = nx; pny = ny;
    const k = i/(n-1);
    Nn[2*i] = nx; Nn[2*i+1] = ny;
    Wd[i] = width*(0.1 + 0.9*Math.pow(k,0.75))*(1 + 0.18*Math.sin(t*1.4 + i*0.45 + phase))*shrink;
  }
  return {Nn, Wd};
}

/** 煙身的輪廓，`mul` 是寬度的倍數。同一條路徑可以畫在好幾張畫布上。 */
function ribbonPath({nodes, n}, {Nn, Wd}, mul){
  const L = new Float32Array(n*2), Rt = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const hw = Wd[i]*mul*0.5;
    L[2*i]  = nodes[2*i] + Nn[2*i]*hw;  L[2*i+1]  = nodes[2*i+1] + Nn[2*i+1]*hw;
    Rt[2*i] = nodes[2*i] - Nn[2*i]*hw;  Rt[2*i+1] = nodes[2*i+1] - Nn[2*i+1]*hw;
  }
  const c = new Path2D();
  c.moveTo(L[0],L[1]);
  for (let i=1;i<n-1;i++)
    c.quadraticCurveTo(L[2*i],L[2*i+1],(L[2*i]+L[2*i+2])/2,(L[2*i+1]+L[2*i+3])/2);
  c.lineTo(L[2*n-2],L[2*n-1]);
  // 圓潤的尾端
  const lx = nodes[2*n-2], ly = nodes[2*n-1];
  const tx = lx - nodes[2*n-4], ty = ly - nodes[2*n-3], tl = Math.hypot(tx,ty) || 1;
  const hw = Wd[n-1]*mul*0.5;
  c.quadraticCurveTo(lx + tx/tl*hw*1.3, ly + ty/tl*hw*1.3, Rt[2*n-2], Rt[2*n-1]);
  for (let i=n-2;i>0;i--)
    c.quadraticCurveTo(Rt[2*i],Rt[2*i+1],(Rt[2*i]+Rt[2*i-2])/2,(Rt[2*i+1]+Rt[2*i-1])/2);
  c.lineTo(Rt[0],Rt[1]);
  c.closePath();
  return c;
}

function threadPath({nodes, n, phase}, {Nn, Wd}, t, k){
  const P = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const off = Math.sin(i*0.32 + t*(0.7+k*0.3) + phase + k*2.4)*Wd[i]*0.75;
    P[2*i] = nodes[2*i] + Nn[2*i]*off; P[2*i+1] = nodes[2*i+1] + Nn[2*i+1]*off;
  }
  const c = new Path2D();
  c.moveTo(P[0],P[1]);
  for (let i=1;i<n-1;i++)
    c.quadraticCurveTo(P[2*i],P[2*i+1],(P[2*i]+P[2*i+2])/2,(P[2*i+1]+P[2*i+3])/2);
  c.lineTo(P[2*n-2],P[2*n-1]);
  return c;
}

// 沿煙身由濃轉淡的漸層。整體濃淡另外用 globalAlpha 調，所以每縷只需要一個漸層。
function inkGrad(c, {nodes, n, r, g, b}){
  const hx = nodes[0], hy = nodes[1], tx = nodes[2*n-2], ty = nodes[2*n-1];
  if (Math.hypot(tx-hx, ty-hy) < 2) return `rgba(${r},${g},${b},0.5)`;
  const gr = c.createLinearGradient(hx,hy,tx,ty);
  gr.addColorStop(0,`rgba(${r},${g},${b},1)`);
  gr.addColorStop(0.4,`rgba(${r},${g},${b},0.7)`);
  gr.addColorStop(1,`rgba(${r},${g},${b},0)`);
  return gr;
}

/**
 * 建立讀取器，把 wasm 裡的資料變成一縷一縷的墨煙。
 * 只開「窗口」看 wasm 的記憶體，不複製座標。記憶體變大時舊窗口會失效，所以每一格都重開。
 * 欄位順序見 crates/ink-web/src/lib.rs 的 `strands_ptr`。
 */
export function strandReader(memory, world, fields){
  return () => {
    const info = new Float32Array(memory.buffer, world.strandsPtr(), world.strandsLen());
    const all = new Float32Array(memory.buffer, world.nodesPtr(), world.nodesLen());
    const strands = [];
    for (let i=0;i<info.length;i+=fields){
      const first = info[i], n = info[i+1];
      strands.push({
        nodes: all.subarray(first*2, (first+n)*2), n,
        phase: info[i+2], width: info[i+3], dissolve: info[i+4], vis: info[i+5],
        r: info[i+6], g: info[i+7], b: info[i+8],
      });
    }
    return strands;
  };
}

/*
 * 暈染的做法：煙身畫在很小的圖上，放大回來邊緣就會糊開，一格越大糊得越開。
 * 每張小圖先疊上比它粗的那張（順便把它放大），再畫自己的部分，最後一起放大到主畫布。
 * cell 是一格佔幾個 CSS 像素，大小是和原版的畫面比對出來的。
 *
 * 陰影的濃度是「煙身濃度 × 陰影顏色的濃度」，陰影顏色又帶著 vis，所以原版的陰影要乘兩次 vis。
 */
const LAYERS = [
  {cell: 20, paint(c, s){ fillBody(c, s, 0, 0.10*s.vis*s.vis); }},        // 原版 shadowBlur 24
  {cell: 8,  paint(c, s){ fillBody(c, s, 1, 0.22*s.vis*s.vis); }},        // 原版 shadowBlur 10
  {cell: 4,  paint(c, s){
    fillBody(c, s, 0, 0.10*s.vis);                                        // 淡霧
    fillBody(c, s, 1, 0.22*s.vis);                                        // 淡墨
    fillBody(c, s, 2, 0.48*0.6*s.vis*s.vis);                              // 原版 shadowBlur 4
    strokeThreads(c, s, 0.34*0.6*s.vis*s.vis);                            // 原版 shadowBlur 1.5
  }},
].map(layer => ({...layer, c: document.createElement('canvas').getContext('2d')}));

const BODY_WIDTHS = [2.6, 1.1, 0.28];   // 三層煙身的寬度倍數：淡霧、淡墨、濃墨芯
const THREAD_WIDTHS = [0.8, 1.2];

function fillBody(c, {ink, bodies}, i, alpha){
  c.globalAlpha = alpha; c.fillStyle = ink;
  c.fill(bodies[i]);
}

function strokeThreads(c, {ink, threads}, alpha){
  c.globalAlpha = alpha; c.strokeStyle = ink;
  c.lineCap = 'round'; c.lineJoin = 'round';
  threads.forEach((path, k) => { c.lineWidth = THREAD_WIDTHS[k]; c.stroke(path); });
}

/** 清空一張小圖，讓它剛好蓋住畫面，之後可以用 CSS 像素當座標。 */
function clearLayer({c, cell}, W, H){
  const w = Math.ceil(W/cell), h = Math.ceil(H/cell), {canvas} = c;
  if (canvas.width !== w || canvas.height !== h){ canvas.width = w; canvas.height = h; }
  c.setTransform(1,0,0,1,0,0);
  c.clearRect(0,0,w,h);
  c.setTransform(1/cell,0,0,1/cell,0,0);
}

/** 把一張小圖放大疊到 `target`，兩邊的座標都是 CSS 像素。 */
function drawLayer(target, {c: {canvas}, cell}){
  target.globalAlpha = 1; target.imageSmoothingEnabled = true;
  target.drawImage(canvas,0,0,canvas.width*cell,canvas.height*cell);
}

/** 把墨煙畫到 `ctx`，座標是 CSS 像素。`W`、`H` 是畫面大小。 */
export function drawSmoke({ctx, W, H}, strands, t){
  const visible = strands.filter(s => s.n >= 3 && s.vis >= 0.01);
  for (const s of visible){
    const geo = computeGeo(s,t);
    s.ink = inkGrad(ctx,s);
    s.bodies = BODY_WIDTHS.map(width => ribbonPath(s,geo,width));
    s.threads = THREAD_WIDTHS.map((_, k) => threadPath(s,geo,t,k));
  }

  // 暈染：從最粗的小圖疊到最細的，再放大到主畫布
  LAYERS.forEach((layer, i) => {
    clearLayer(layer, W, H);
    if (i > 0) drawLayer(layer.c, LAYERS[i-1]);
    for (const s of visible) layer.paint(layer.c, s);
  });
  drawLayer(ctx, LAYERS.at(-1));

  // 主畫布：濃墨芯 + 細絲
  for (const s of visible){
    fillBody(ctx, s, 2, 0.48*s.vis);
    strokeThreads(ctx, s, 0.34*s.vis);
  }
  ctx.globalAlpha = 1;
}
