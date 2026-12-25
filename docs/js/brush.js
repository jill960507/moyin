// 筆墨質感：把字、太極和圓相逐點算成有濃淡的圖。
// 只在開場、字型載入和視窗大小改變時算一次，平常每一格只是貼圖。

const INK = [26, 23, 21];
const PAPER = [244, 239, 228];
export const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
export const smooth = (a, b, v) => { const t = clamp((v - a)/(b - a)); return t*t*(3 - 2*t); };
export const mix = (a, b, t) => a + (b - a)*t;

/* ---------- 雜訊：讓邊緣和濃淡不規則 ---------- */
const TABLE = new Float32Array(65536);
{ let s = 20251; for (let i=0;i<TABLE.length;i++){ s = (s*1103515245 + 12345) & 0x7fffffff; TABLE[i] = (s >> 8 & 0xffff)/65535; } }
export function noise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx*fx*(3 - 2*fx), v = fy*fy*(3 - 2*fy);
  const at = (i, j) => TABLE[((i & 255) << 8) | (j & 255)];
  return mix(mix(at(xi,yi), at(xi+1,yi), u), mix(at(xi,yi+1), at(xi+1,yi+1), u), v);
}
export const fbm = (x, y) => noise(x,y)*0.55 + noise(x*2.1+17, y*2.1+5)*0.3 + noise(x*4.3+41, y*4.3+29)*0.15;

/** 每個點問一次 `shade(x, y)`，座標以墨心半徑為 1，回傳 [墨的濃度, 紙的濃度]。 */
function paint(R, extent, shade){
  const size = Math.ceil(R*extent*2), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d'), img = c.createImageData(size, size), px = img.data;
  for (let j=0, o=0;j<size;j++) for (let i=0;i<size;i++, o+=4){
    const s = shade((i + 0.5 - size/2)/R, (j + 0.5 - size/2)/R);
    if (!s) continue;
    const ink = clamp(s[0]), paper = clamp(s[1])*(1 - ink), a = ink + paper;
    if (a < 0.004) continue;
    for (let k=0;k<3;k++) px[o+k] = (INK[k]*ink + PAPER[k]*paper)/a;
    px[o+3] = a*255;
  }
  c.putImageData(img, 0, 0);
  return {canvas, extent};
}

/* ---------- 太極 ---------- */

/** 到陰魚邊界的距離，負的在裡面。 */
function yinDistance(x, y){
  const head = Math.hypot(x, y + 0.5) - 0.5, bite = Math.hypot(x, y - 0.5) - 0.5;
  return Math.max(Math.min(x, head), -bite, Math.hypot(x, y) - 1);
}

/** 不旋轉的太極圖，R 是實際像素的半徑。墨色飽滿，只有魚尾露出飛白。 */
export function paintTaiji(R){
  return paint(R, 1.3, (x0, y0) => {
    if (Math.hypot(x0, y0) > 1.28) return null;
    const x = x0 + (fbm(x0*4 + 3, y0*4) - 0.5)*0.03 + (noise(x0*24, y0*24) - 0.5)*0.014;
    const y = y0 + (fbm(x0*4, y0*4 + 11) - 0.5)*0.03 + (noise(x0*24 + 7, y0*24) - 0.5)*0.014;
    const r = Math.hypot(x, y);
    const whiteEye = smooth(0.145, 0.115, Math.hypot(x, y + 0.5));
    const blackEye = smooth(0.145, 0.115, Math.hypot(x, y - 0.5));

    const along = Math.atan2(-x, -y)/Math.PI;           // 0 是魚頭，1 是魚尾
    const dry = smooth(0.5, 1.02, along)*0.62;
    const hair = fbm(r*34, along*7 + 3);
    let ink = smooth(0.012, -0.014, yinDistance(x, y))*(0.9 + 0.1*fbm(x*6, y*6))
            * smooth(dry - 0.09, dry + 0.09, hair + 0.06);
    // 陽魚的外緣是一筆細線
    const turn = Math.atan2(x, y)/Math.PI;
    if (turn > 0){
      const line = 0.012 + 0.03*Math.sin(Math.PI*turn)*(0.6 + 0.8*noise(turn*9, 2));
      ink = Math.max(ink, smooth(line, line*0.4, Math.abs(r - 0.98))*(0.55 + 0.45*fbm(r*50, turn*14)));
    }
    return [Math.max(ink*(1 - whiteEye), blackEye*0.95), 0.94*smooth(1.03, 0.97, r)];
  });
}

/* ---------- 圓相 ---------- */

/** 圍在太極外面的一筆，越到筆尾墨越乾。 */
export function paintEnso(R){
  const span = Math.PI*1.84, thick = 0.15;
  return paint(R, 1.8, (x, y) => {
    const r = Math.hypot(x, y);
    if (r < 1.15 || r > 1.78) return null;
    let a = Math.atan2(y, x); if (a < 0) a += Math.PI*2;
    const u = a/span;
    if (u > 1.03) return null;
    const uu = clamp(u);
    const w = thick*Math.pow(Math.sin(Math.PI*Math.min(0.999, uu*0.98 + 0.01)), 0.45)
      *(0.8 + 0.2*Math.sin(a*3 + 1.3) + 0.1*Math.sin(a*9.7))*(1.3 - uu*0.75);
    const mid = 1.45*(1 + 0.018*Math.sin(a*2.1 + 0.4));
    const q = (r - mid + (fbm(x*7, y*7) - 0.5)*0.03)/(w/2 + 0.002);    // 筆寬方向，±1 是邊緣
    const hair = fbm(q*5 + 20, u*9), dry = 0.62*smooth(0.4, 1.05, uu);
    return [smooth(1.08, 0.9, Math.abs(q))*smooth(dry - 0.08, dry + 0.08, hair)*0.85, 0];
  });
}

/* ---------- 題字 ---------- */

/** 每個點往左右（或上下）連續有墨的長度，和它在其中的位置，用來猜筆劃方向。 */
function runs(mask, w, h, horizontal){
  const len = new Float32Array(w*h), pos = new Float32Array(w*h);
  const [lines, cells, step] = horizontal ? [h, w, 1] : [w, h, w];
  for (let l=0;l<lines;l++){
    const start = horizontal ? l*w : l;
    for (let i=0;i<cells;){
      if (mask[start + i*step] < 110){ i++; continue; }
      let j = i; while (j < cells && mask[start + j*step] >= 110) j++;
      for (let k=i;k<j;k++){ len[start + k*step] = j - i; pos[start + k*step] = (k - i)/(j - i); }
      i = j;
    }
  }
  return {len, pos};
}

function blur(src, w, h, radius){
  let from = src;
  for (const [step, cells, lines, stride] of [[1,w,h,w],[w,h,w,1],[1,w,h,w],[w,h,w,1]]){
    const to = new Float32Array(w*h);
    for (let l=0;l<lines;l++){
      let sum = 0;
      for (let i=-radius;i<cells;i++){
        if (i + radius < cells) sum += from[l*stride + (i + radius)*step];
        if (i - radius - 1 >= 0) sum -= from[l*stride + (i - radius - 1)*step];
        if (i >= 0) to[l*stride + i*step] = sum/(2*radius + 1);
      }
    }
    from = to;
  }
  return from;
}

/** 把元素裡的字改畫成深淺不一、邊緣暈開的淡墨。原本的文字留著，給螢幕報讀和複製用。 */
export function inkText(el, dpr){
  el.querySelector('canvas')?.remove();
  const text = el.firstChild, css = getComputedStyle(el), em = parseFloat(css.fontSize);
  const box = el.getBoundingClientRect(), pad = Math.ceil(em*0.3);
  const w = Math.ceil((el.offsetWidth + pad*2)*dpr), h = Math.ceil((el.offsetHeight + pad*2)*dpr), E = em*dpr;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h; canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d', {willReadFrequently: true});
  c.font = `${css.fontWeight} ${E}px ${css.fontFamily}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const range = document.createRange();
  for (let i=0;i<text.length;i++){
    range.setStart(text, i); range.setEnd(text, i + 1);
    const g = range.getBoundingClientRect(), vertical = css.writingMode.startsWith('vertical');
    const gx = vertical ? g.left + g.width/2 : g.left + em/2, gy = vertical ? g.top + em/2 : g.top + g.height/2;
    c.fillText(text.data[i], (gx - box.left + pad)*dpr, (gy - box.top + pad)*dpr);
  }
  const img = c.getImageData(0, 0, w, h), px = img.data, mask = new Uint8Array(w*h);
  for (let i=0;i<mask.length;i++) mask[i] = px[i*4 + 3];
  const H = runs(mask, w, h, true), V = runs(mask, w, h, false);
  const near = Math.max(1, Math.round(E*0.03)), flat = blur(H.len, w, h, near), tall = blur(V.len, w, h, near);
  const halo = blur(mask, w, h, Math.max(1, Math.round(E*0.045)));
  const wobble = E*0.035;
  const sample = (x, y) => {                                 // 雙線性取樣，邊緣才不會有鋸齒
    x = Math.min(w - 2, Math.max(0, x)); y = Math.min(h - 2, Math.max(0, y));
    const i = x|0, j = y|0, fx = x - i, fy = y - j, o = j*w + i;
    return mix(mix(mask[o], mask[o+1], fx), mix(mask[o+w], mask[o+w+1], fx), fy)/255;
  };
  for (let j=0, o=0;j<h;j++) for (let i=0;i<w;i++, o++){
    if (halo[o] < 1 && !mask[o]){ px[o*4 + 3] = 0; continue; }
    const x = i/E, y = j/E;
    const m = sample(i + (fbm(x*13, y*13) - 0.5)*wobble, j + (fbm(x*13 + 31, y*13) - 0.5)*wobble);
    // 墨沿著筆劃由濃轉淡：橫劃看左右，直劃看上下，交叉處慢慢換方向
    const across = smooth(0.35, 0.65, flat[o]/(flat[o] + tall[o] + 0.01));
    const pos = mix(V.pos[o], H.pos[o], across), long = smooth(0.12, 0.45, Math.max(flat[o], tall[o])/E);
    const around = halo[o]/255, pool = fbm(x*2.3 + 2, y*2.3);
    // 濃淡隨積墨的位置變化，筆劃邊緣深一點，像水痕
    const body = m*mix(0.95, 0.42, smooth(0.32, 0.68, pool + (pos - 0.5)*0.22*long)) + m*(1 - around)*0.3;
    const a = Math.max(body, around*0.42*smooth(0.25, 0.65, fbm(x*4 + 8, y*4)));
    [px[o*4], px[o*4+1], px[o*4+2]] = INK; px[o*4 + 3] = clamp(a)*255;
  }
  c.putImageData(img, 0, 0);
  Object.assign(canvas.style, {left: `${-pad}px`, top: `${-pad}px`, width: `${w/dpr}px`, height: `${h/dpr}px`});
  el.append(canvas);
  el.classList.add('inked');
}
