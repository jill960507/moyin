// 由 scripts/extract-original.js 從 reference/zen-ink-scroll.html 產生，不要手動修改。
export function createOriginal({ ctx, smoke, sctx, W, H, DPR, area }) {
const SMOKE_SCALE = 0.5;
const rand = (a,b) => a + Math.random()*(b-a);
function flowAngle(x,y,t,s){
  return Math.sin(x*0.0042 + t*0.23 + s) * 1.7
       + Math.cos(y*0.0051 - t*0.19 + s*1.3) * 1.7
       + Math.sin((x - y)*0.0023 + t*0.11) * 1.2;
}
const INKS = [[20,19,18],[32,33,38],[44,40,38],[26,30,36],[38,34,30]];
const wisps = [];

function createWisp(x,y,o={}){
  const ang = o.angle ?? (-Math.PI/2 + rand(-0.8,0.8));
  const sp = o.speed ?? rand(0.4,0.8);
  const wp = {
    hx:x, hy:y, hvx:Math.cos(ang)*sp, hvy:Math.sin(ang)*sp,
    nodes:[{x,y}], seed:Math.random()*100,
    base: o.base ?? rand(16,34),
    max: 42 + (Math.random()*22|0),
    gap: 5 + (Math.random()*2|0),
    spd: rand(0.7,1.3),
    born:0, dissolve:0, emit:0,
    ink: o.ink || INKS[Math.random()*INKS.length|0],
    task: !!o.task, _geo:null, _vis:0
  };
  if (o.trail){
    for (let i=1;i<o.trail.n;i++) wp.nodes.push({x:x+o.trail.dx*i, y:y+o.trail.dy*i});
    wp.born = 0.7;
  }
  wisps.push(wp);
  return wp;
}

function spawnRandom(){
  const {x,y,w,h,cx,cy,R} = area;
  let px, py, tries = 0;
  do {
    px = x + 60 + Math.random()*Math.max(10,w-120);
    py = Math.random() < 0.6 ? y + h*0.55 + Math.random()*Math.max(10,h*0.45-50)
                             : y + 60 + Math.random()*Math.max(10,h*0.5-60);
    tries++;
  } while (Math.hypot(px-cx,py-cy) < R*2.6 && tries < 24);
  createWisp(px,py);
}
let G = 0, boost = 0, T = 0;

function updateWisp(wp, dt, t){
  const s = dt*60;
  wp.born = Math.min(1, wp.born + dt/1.6);
  const {cx,cy,R} = area;
  const free = 1 - G;

  // ---- 煙頭 ----
  const dx = cx - wp.hx, dy = cy - wp.hy, d = Math.hypot(dx,dy) || 1;
  if (G > 0.002){
    const kr = G*(0.07 + boost*0.06);
    const kt = G*0.055*(d > R*1.5 ? 1 : 0.5);
    wp.hvx += ((dx/d)*kr + (-dy/d)*kt)*s;
    wp.hvy += ((dy/d)*kr + ( dx/d)*kt)*s;
    const damp = Math.max(0, 1 - 0.035*G*s);
    wp.hvx *= damp; wp.hvy *= damp;
  }
  if (free > 0.002){
    const a = flowAngle(wp.hx,wp.hy,t,wp.seed);
    const tx = Math.cos(a)*0.55*wp.spd, ty = (Math.sin(a)*0.42 - 0.16)*wp.spd;
    const k = 0.02*s*free;
    wp.hvx += (tx - wp.hvx)*k; wp.hvy += (ty - wp.hvy)*k;
    const m = 70;
    if (wp.hx < area.x+m)          wp.hvx += 0.02*s*free;
    if (wp.hx > area.x+area.w-m)   wp.hvx -= 0.025*s*free;
    if (wp.hy < area.y+m+40)       wp.hvy += 0.03*s*free;
    if (wp.hy > area.y+area.h-m)   wp.hvy -= 0.02*s*free;
    if (d < R*2.2){ wp.hvx -= dx/d*0.03*s*free; wp.hvy -= dy/d*0.03*s*free; }
  }
  const spd = Math.hypot(wp.hvx,wp.hvy), mx = 1.3 + G*9;
  if (spd > mx){ wp.hvx *= mx/spd; wp.hvy *= mx/spd; }
  wp.hx += wp.hvx*s; wp.hy += wp.hvy*s;

  // ---- 尾跡節點 ----
  const ns = wp.nodes;
  ns[0].x = wp.hx; ns[0].y = wp.hy;
  wp.emit += s;
  if (wp.emit >= wp.gap){
    wp.emit = 0;
    ns.unshift({x:wp.hx, y:wp.hy});
    if (ns.length > wp.max) ns.pop();
  }
  const n = ns.length;
  for (let i=1;i<n;i++){
    const nd = ns[i], k = i/n;
    if (free > 0.002){
      const na = flowAngle(nd.x*1.25, nd.y*1.25, t*1.15, wp.seed + i*0.07);
      nd.x += (Math.cos(na)*0.28*(0.4+k))*s*free;
      nd.y += (Math.sin(na)*0.22*(0.4+k) - 0.2)*s*free;
    }
    if (G > 0.002){
      const ddx = cx - nd.x, ddy = cy - nd.y, dd = Math.hypot(ddx,ddy) || 1;
      const pull  = G*(0.9 + boost*0.9)*(0.7 + (1-k)*0.6);
      const swirl = G*(0.9 + boost*0.5)*Math.min(1, dd/(R*1.2));
      nd.x += ((ddx/dd)*pull + (-ddy/dd)*swirl)*s;
      nd.y += ((ddy/dd)*pull + ( ddx/dd)*swirl)*s;
      if (dd < R*0.55){ nd.x += ddx*Math.min(1,0.15*s); nd.y += ddy*Math.min(1,0.15*s); }
    }
  }

  // ---- 消散 ----
  if (G > 0.002) wp.dissolve += dt*G*(0.2 + boost*0.14 + (d < R*1.1 ? 1.6 : 0));
  if (wp.task)   wp.dissolve += dt*0.3;
  return wp.dissolve < 1;
}

/* ---------- 帶狀幾何 ---------- */
function computeGeo(wp,t){
  const ns = wp.nodes, n = ns.length;
  const Nn = new Float32Array(n*2), Wd = new Float32Array(n);
  let pnx = 0, pny = -1;
  const shrink = 1 - wp.dissolve*0.45;
  for (let i=0;i<n;i++){
    const a = ns[Math.max(0,i-1)], b = ns[Math.min(n-1,i+1)];
    const tx = a.x - b.x, ty = a.y - b.y, l = Math.hypot(tx,ty);
    let nx, ny;
    if (l < 0.001){ nx = pnx; ny = pny; } else { nx = -ty/l; ny = tx/l; }
    pnx = nx; pny = ny;
    const k = i/(n-1);
    Nn[2*i] = nx; Nn[2*i+1] = ny;
    Wd[i] = wp.base*(0.1 + 0.9*Math.pow(k,0.75))*(1 + 0.18*Math.sin(t*1.4 + i*0.45 + wp.seed))*shrink;
  }
  return {Nn, Wd};
}

function ribbonPath(c, wp, geo, mul){
  const ns = wp.nodes, n = ns.length, {Nn, Wd} = geo;
  const L = new Float32Array(n*2), Rt = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const hw = Wd[i]*mul*0.5;
    L[2*i]  = ns[i].x + Nn[2*i]*hw;  L[2*i+1]  = ns[i].y + Nn[2*i+1]*hw;
    Rt[2*i] = ns[i].x - Nn[2*i]*hw;  Rt[2*i+1] = ns[i].y - Nn[2*i+1]*hw;
  }
  c.beginPath();
  c.moveTo(L[0],L[1]);
  for (let i=1;i<n-1;i++)
    c.quadraticCurveTo(L[2*i],L[2*i+1],(L[2*i]+L[2*i+2])/2,(L[2*i+1]+L[2*i+3])/2);
  c.lineTo(L[2*n-2],L[2*n-1]);
  // 圓潤的尾端
  const last = ns[n-1], prev = ns[n-2];
  const tx = last.x - prev.x, ty = last.y - prev.y, tl = Math.hypot(tx,ty) || 1;
  const hw = Wd[n-1]*mul*0.5;
  c.quadraticCurveTo(last.x + tx/tl*hw*1.3, last.y + ty/tl*hw*1.3, Rt[2*n-2], Rt[2*n-1]);
  for (let i=n-2;i>0;i--)
    c.quadraticCurveTo(Rt[2*i],Rt[2*i+1],(Rt[2*i]+Rt[2*i-2])/2,(Rt[2*i+1]+Rt[2*i-1])/2);
  c.lineTo(Rt[0],Rt[1]);
  c.closePath();
}

function threadPath(c, wp, geo, t, k){
  const ns = wp.nodes, n = ns.length, {Nn, Wd} = geo;
  const P = new Float32Array(n*2);
  for (let i=0;i<n;i++){
    const off = Math.sin(i*0.32 + t*(0.7+k*0.3) + wp.seed + k*2.4)*Wd[i]*0.75;
    P[2*i] = ns[i].x + Nn[2*i]*off; P[2*i+1] = ns[i].y + Nn[2*i+1]*off;
  }
  c.beginPath(); c.moveTo(P[0],P[1]);
  for (let i=1;i<n-1;i++)
    c.quadraticCurveTo(P[2*i],P[2*i+1],(P[2*i]+P[2*i+2])/2,(P[2*i+1]+P[2*i+3])/2);
  c.lineTo(P[2*n-2],P[2*n-1]);
}

// 沿煙身由濃轉淡的漸層
function inkGrad(c, wp, alpha){
  const ns = wp.nodes, h = ns[0], tl = ns[ns.length-1];
  const [r,g,b] = wp.ink;
  if (Math.hypot(tl.x-h.x, tl.y-h.y) < 2) return `rgba(${r},${g},${b},${alpha*0.5})`;
  const gr = c.createLinearGradient(h.x,h.y,tl.x,tl.y);
  gr.addColorStop(0,`rgba(${r},${g},${b},${alpha})`);
  gr.addColorStop(0.4,`rgba(${r},${g},${b},${alpha*0.7})`);
  gr.addColorStop(1,`rgba(${r},${g},${b},0)`);
  return gr;
}

function drawWisps(t){
  // 霧氣層（低解析度 + shadowBlur 羽化）
  sctx.setTransform(1,0,0,1,0,0);
  sctx.clearRect(0,0,smoke.width,smoke.height);
  sctx.setTransform(SMOKE_SCALE,0,0,SMOKE_SCALE,0,0);
  for (const wp of wisps){
    wp._geo = null;
    if (wp.nodes.length < 3) continue;
    const vis = wp.born * Math.pow(Math.max(0,1-wp.dissolve),1.4);
    if (vis < 0.01) continue;
    const geo = computeGeo(wp,t);
    wp._geo = geo; wp._vis = vis;
    const [r,g,b] = wp.ink;
    sctx.shadowColor = `rgba(${r},${g},${b},${vis})`;
    sctx.shadowBlur = 24*SMOKE_SCALE;
    ribbonPath(sctx,wp,geo,2.6); sctx.fillStyle = inkGrad(sctx,wp,0.10*vis); sctx.fill();
    sctx.shadowBlur = 10*SMOKE_SCALE;
    ribbonPath(sctx,wp,geo,1.1); sctx.fillStyle = inkGrad(sctx,wp,0.22*vis); sctx.fill();
  }
  sctx.shadowBlur = 0;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(smoke,0,0,W,H);

  // 主畫布：濃墨芯 + 細絲
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const wp of wisps){
    const geo = wp._geo; if (!geo) continue;
    const vis = wp._vis, [r,g,b] = wp.ink;
    ctx.shadowColor = `rgba(${r},${g},${b},${0.6*vis})`;
    ctx.shadowBlur = 4*DPR;
    ribbonPath(ctx,wp,geo,0.28); ctx.fillStyle = inkGrad(ctx,wp,0.48*vis); ctx.fill();
    ctx.shadowBlur = 1.5*DPR;
    for (let k=0;k<2;k++){
      threadPath(ctx,wp,geo,t,k);
      ctx.strokeStyle = inkGrad(ctx,wp,0.34*vis);
      ctx.lineWidth = 0.8 + k*0.4;
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}
return {
  wisps, spawnRandom,
  step(dt) { T += dt; for (const wp of wisps) updateWisp(wp, dt, T); },
  draw() { drawWisps(T); },
};
}
