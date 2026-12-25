// 墨煙的畫法，步驟和原版相同，只是座標改從 wasm 的記憶體讀。

export const SMOKE_SCALE = 0.5;   // 霧氣層低解析度渲染，放大後自然羽化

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

function ribbonPath(c, {nodes, n}, {Nn, Wd}, mul){
  const L = new Float32Array(n*2), Rt = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const hw = Wd[i]*mul*0.5;
    L[2*i]  = nodes[2*i] + Nn[2*i]*hw;  L[2*i+1]  = nodes[2*i+1] + Nn[2*i+1]*hw;
    Rt[2*i] = nodes[2*i] - Nn[2*i]*hw;  Rt[2*i+1] = nodes[2*i+1] - Nn[2*i+1]*hw;
  }
  c.beginPath();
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
}

function threadPath(c, {nodes, n, phase}, {Nn, Wd}, t, k){
  const P = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const off = Math.sin(i*0.32 + t*(0.7+k*0.3) + phase + k*2.4)*Wd[i]*0.75;
    P[2*i] = nodes[2*i] + Nn[2*i]*off; P[2*i+1] = nodes[2*i+1] + Nn[2*i+1]*off;
  }
  c.beginPath(); c.moveTo(P[0],P[1]);
  for (let i=1;i<n-1;i++)
    c.quadraticCurveTo(P[2*i],P[2*i+1],(P[2*i]+P[2*i+2])/2,(P[2*i+1]+P[2*i+3])/2);
  c.lineTo(P[2*n-2],P[2*n-1]);
}

// 沿煙身由濃轉淡的漸層
function inkGrad(c, {nodes, n, r, g, b}, alpha){
  const hx = nodes[0], hy = nodes[1], tx = nodes[2*n-2], ty = nodes[2*n-1];
  if (Math.hypot(tx-hx, ty-hy) < 2) return `rgba(${r},${g},${b},${alpha*0.5})`;
  const gr = c.createLinearGradient(hx,hy,tx,ty);
  gr.addColorStop(0,`rgba(${r},${g},${b},${alpha})`);
  gr.addColorStop(0.4,`rgba(${r},${g},${b},${alpha*0.7})`);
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

/** `screen` 是 {ctx, smoke, sctx, W, H, DPR}，smoke 是低解析度的霧氣層。 */
export function drawSmoke({ctx, smoke, sctx, W, H, DPR}, strands, t){
  // 霧氣層（低解析度 + shadowBlur 羽化）
  sctx.setTransform(1,0,0,1,0,0);
  sctx.clearRect(0,0,smoke.width,smoke.height);
  sctx.setTransform(SMOKE_SCALE,0,0,SMOKE_SCALE,0,0);
  const visible = strands.filter(s => s.n >= 3 && s.vis >= 0.01);
  for (const s of visible){
    s.geo = computeGeo(s,t);
    const {r, g, b, vis} = s;
    sctx.shadowColor = `rgba(${r},${g},${b},${vis})`;
    sctx.shadowBlur = 24*SMOKE_SCALE;
    ribbonPath(sctx,s,s.geo,2.6); sctx.fillStyle = inkGrad(sctx,s,0.10*vis); sctx.fill();
    sctx.shadowBlur = 10*SMOKE_SCALE;
    ribbonPath(sctx,s,s.geo,1.1); sctx.fillStyle = inkGrad(sctx,s,0.22*vis); sctx.fill();
  }
  sctx.shadowBlur = 0;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(smoke,0,0,W,H);

  // 主畫布：濃墨芯 + 細絲
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of visible){
    const {r, g, b, vis} = s;
    ctx.shadowColor = `rgba(${r},${g},${b},${0.6*vis})`;
    ctx.shadowBlur = 4*DPR;
    ribbonPath(ctx,s,s.geo,0.28); ctx.fillStyle = inkGrad(ctx,s,0.48*vis); ctx.fill();
    ctx.shadowBlur = 1.5*DPR;
    for (let k=0;k<2;k++){
      threadPath(ctx,s,s.geo,t,k);
      ctx.strokeStyle = inkGrad(ctx,s,0.34*vis);
      ctx.lineWidth = 0.8 + k*0.4;
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}
