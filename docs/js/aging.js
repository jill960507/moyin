// 把卷軸變舊：破損的紙邊、水漬、摺痕、磨損的錦緞和木軸。只在開場和視窗大小改變時算一次。

import { clamp, fbm, mix, noise, smooth } from './brush.js';

const FADED = [203, 184, 146];   // 錦緞磨破後露出的底色
const STAIN = [112, 76, 36];
const WOOD = [128, 101, 71];
const BRASS = [150, 133, 88];
const SHADE = [52, 38, 26];
const TEARS = [                  // 紙邊的裂口：左邊或右邊、高度（0 到 1）、深度、開口的一半（像素）
  {right: false, at: 0.31, deep: 17, half: 7},
  {right: true,  at: 0.12, deep: 13, half: 9},
  {right: true,  at: 0.63, deep: 20, half: 6},
  {right: false, at: 0.86, deep: 12, half: 10},
];
const STAINS = [                 // 水漬：中心 x、y（0 到 1）和半徑（像素）
  {x: 0.93, y: 0.27, r: 74}, {x: 0.08, y: 0.68, r: 92}, {x: 0.72, y: 0.92, r: 60},
];
const FOLDS = [0.24, 0.47, 0.71];

const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h});

/** 紙的形狀：不透明的地方留下，透明的地方就是破掉的。 */
function paperShape(w, h, scale){
  const canvas = newCanvas(Math.ceil(w*scale), Math.ceil(h*scale)), c = canvas.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height);
  const band = Math.ceil(24*scale);
  for (const right of [false, true]){
    const x0 = right ? canvas.width - band : 0;
    const img = c.getImageData(x0, 0, band, canvas.height), px = img.data;
    for (let j=0, o=3;j<canvas.height;j++){
      const y = j/scale, seed = right ? 90 : 10;
      let edge = 5*smooth(0.42, 0.8, fbm(y/46, seed)) + 2.6*fbm(y/5, seed + 7);
      for (const t of TEARS) if (t.right === right){
        const off = Math.abs(y - t.at*h - 4*(noise(y/6, seed) - 0.5));
        edge = Math.max(edge, t.deep*Math.pow(clamp(1 - off/t.half), 1.5));
      }
      for (let i=0;i<band;i++, o+=4){
        const x = (right ? band - 1 - i : i)/scale;
        px[o] = 255*smooth(-0.6, 0.6, x - edge - (noise(x*1.3, y*1.3 + seed) - 0.5)*1.6);
      }
    }
    c.putImageData(img, x0, 0);
  }
  return canvas;
}

/** 紙上的舊痕跡。`brocade` 是上下錦緞的高度，那裡畫磨損，中間畫水漬和摺痕。 */
function wearMarks(w, h, brocade){
  const canvas = newCanvas(Math.ceil(w), Math.ceil(h)), c = canvas.getContext('2d');
  const img = c.createImageData(canvas.width, canvas.height), px = img.data;
  for (let y=0, o=0;y<canvas.height;y++) for (let x=0;x<canvas.width;x++, o+=4){
    const side = Math.min(x, w - x);
    let color = STAIN, a;
    if (y < brocade || y > h - brocade){
      color = FADED;
      const worn = fbm(x/26, y/13 + (y < brocade ? 0 : 60)) + 0.16*smooth(30, 0, side);
      a = 0.16 + 0.62*smooth(0.56, 0.7, worn)*(0.55 + 0.45*noise(x*0.9, y/5));
    } else {
      // 泛黃：四邊深、中間淺，加上深淺不一的斑
      a = 0.05 + 0.3*Math.exp(-side/17) + 0.17*smooth(0.45, 0.8, fbm(x/70, y/70 + 20));
      a += 0.12*Math.exp(-Math.min(y - brocade, h - brocade - y)/26);
      for (const s of STAINS){
        const r = Math.hypot(x - s.x*w, y - s.y*h)/s.r + (fbm(x/30 + 5, y/30) - 0.5)*0.55;
        a += 0.07*smooth(1.02, 0.9, r) + 0.17*Math.exp(-(((r - 0.97)/0.035)**2));   // 乾掉後外圈較深
      }
      for (const f of FOLDS){
        const d = y - f*h - 5*(fbm(x/60, f*50) - 0.5), strong = smooth(0.25, 0.6, fbm(x/38, f*90));
        a += 0.2*strong*Math.exp(-((d/0.9)**2)) + 0.07*Math.exp(-Math.abs(d)/7)*(d > 0);
        const light = strong*Math.exp(-(((d + 1.8)/0.9)**2));       // 摺痕上緣磨白
        if (light > 0.3){ color = [255, 250, 236]; a = mix(a, 0.3, light); }
      }
    }
    for (let k=0;k<3;k++) px[o+k] = color[k];
    px[o+3] = 255*clamp(a);
  }
  c.putImageData(img, 0, 0);

  // 霉點：大小不一的褐色小圓點，靠邊的比較多，不擋到中間的字
  for (let i=0;i<46;i++){
    const right = noise(i*3.7, 71) > 0.5, inward = noise(i*5.3, 83)**2*w*0.62;
    const x = right ? w - inward : inward, y = brocade + noise(i*7.9, 97)*(h - brocade*2);
    c.fillStyle = `rgba(122,80,38,${0.14 + 0.2*noise(i*2.3, 113)})`;
    c.beginPath(); c.arc(x, y, 0.7 + 2.3*noise(i*4.1, 127)**3, 0, Math.PI*2); c.fill();
  }
  return canvas;
}

/* 軸的外形：離軸端多遠（以軸身粗細為 1），那裡的半徑是多少。中間用平滑曲線接起來。 */
const PROFILE = [[0, 0.5], [0.1, 0.74], [0.42, 0.76], [0.92, 0.42], [1.02, 0.55], [1.24, 0.55], [1.3, 0.49]];
function radiusAt(u){
  for (let i=1;i<PROFILE.length;i++){
    const [u0, r0] = PROFILE[i-1], [u1, r1] = PROFILE[i];
    if (u < u1) return mix(r0, r1, smooth(u0, u1, u));
  }
  return PROFILE.at(-1)[1];
}

/** 一根軸，連兩端的軸頭。顏色和磨損的算法跟紙、錦緞相同，看起來才像同一件舊物。 */
function woodRod(w, thick, scale, seed){
  const canvas = newCanvas(Math.ceil((w + thick*2)*scale), Math.ceil(thick*1.7*scale));
  const c = canvas.getContext('2d'), img = c.createImageData(canvas.width, canvas.height), px = img.data;
  const W = canvas.width/scale, middle = canvas.height/scale/2;
  for (let j=0, o=0;j<canvas.height;j++) for (let i=0;i<canvas.width;i++, o+=4){
    const x = (i + 0.5)/scale, y = (j + 0.5)/scale - middle, u = Math.min(x, W - x)/thick;
    const radius = radiusAt(u)*thick - 1.1*smooth(0.45, 0.8, fbm(x/17, seed + (y > 0 ? 8 : 0))) - 0.5*noise(x/2.2, seed);
    const alpha = smooth(0.5, -0.5, Math.abs(y) - radius);
    if (!alpha) continue;
    const v = y/radius, band = u > 1.02 && u < 1.24;
    const color = band ? BRASS : WOOD, grain = fbm(x/34, y/1.7 + seed);
    const worn = fbm(x/24, y/11 + seed*3) + 0.05*smooth(0.5, 0, u);
    const faded = 0.1 + (band ? 0.25 : 0.62)*smooth(0.54, 0.7, worn)*(0.6 + 0.4*noise(x/6, y*0.9 + seed));
    let dark = 0.34*smooth(0.4, 0.75, grain) + 0.2*smooth(0.45, 0.75, fbm(x/60, y/40 + seed*7));
    dark += 0.42*smooth(0.1, 1.05, v) + 0.2*smooth(0.55, 1.05, -v) + 0.2*smooth(0.86, 1, Math.abs(v));   // 圓柱的明暗，邊緣像淡墨勾線
    for (const groove of [0.2, 0.3, 1.02, 1.13, 1.24]) dark += 0.4*Math.exp(-(((u - groove)*thick/0.55)**2));
    for (let k=0;k<3;k++) px[o+k] = mix(mix(color[k], FADED[k], faded), SHADE[k], clamp(dark)*0.8);
    px[o+3] = 255*alpha;
  }
  c.putImageData(img, 0, 0);
  Object.assign(canvas.style, {width: `${W}px`, height: `${canvas.height/scale}px`});
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

/** 替卷軸套上破損和舊痕，尺寸沒變就不重算。 */
export function ageScroll(scrollEl){
  const paper = scrollEl.querySelector('.paper'), rod = scrollEl.querySelector('.rod');
  const rodWidth = rod.offsetWidth, thick = rod.offsetHeight;
  // 展開動畫進行中紙還沒全開，所以從卷軸高度減去兩根軸。
  const w = paper.offsetWidth, h = scrollEl.offsetHeight - rod.offsetHeight*2, size = `${w}x${h}x${thick}`;
  if (paper.dataset.aged === size) return;
  paper.dataset.aged = size;
  const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const mask = `url(${paperShape(w, h, scale).toDataURL()}) 0 0/${w}px ${h}px no-repeat`;
  paper.style.webkitMask = mask; paper.style.mask = mask;
  const marks = wearMarks(w, h, scrollEl.querySelector('.brocade').offsetHeight);
  marks.className = 'wear'; marks.setAttribute('aria-hidden', 'true');
  paper.querySelector('.wear')?.remove();
  paper.prepend(marks);
  scrollEl.querySelectorAll('.rod').forEach((el, i) => el.replaceChildren(woodRod(rodWidth, thick, scale, 13 + i*29)));
}
