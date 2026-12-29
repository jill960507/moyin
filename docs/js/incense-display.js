import {strandFields} from '../pkg/ink_web.js';
import {drawIncensePoints} from './incense-paint.js';
import {canvasInkRaster} from './incense-raster.js';
import {createRibbon} from './incense-ribbon.js';
import {Sprites} from './sprites.js';
import {drawSmoke, strandReader} from './smoke.js';

// 模擬維持原型座標，畫布依卷軸所在位置調整大小。
const W = 640, H = 600;
// 煙本來就柔，顯示卡用一半的解析度畫再放大，省下大部分的工作。
// 畫面很大時，放大超過 3 倍細絲會出現顆粒，所以跟著提高解析度，最多到原本的大小。
const RIBBON_SCALE = 0.5, MAX_ENLARGE = 3;
const ribbonScale = enlarge => Math.min(1, Math.max(RIBBON_SCALE, enlarge / MAX_ENLARGE));

// 太極外圍留出漸淡的空間，筆刷的淡邊也不會從太極背後露出。
const heartRing = (radius, gravity) => ({inner: radius * 1.08, outer: radius * (1.7 - 0.43 * gravity)});

function clearHeart(ctx, {cx,cy}, {inner,outer}){
  const fade = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
  fade.addColorStop(0, '#000');
  fade.addColorStop(0.5, 'rgba(0,0,0,0.5)');
  fade.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = fade;
  ctx.fillRect(cx-outer, cy-outer, outer*2, outer*2);
}

/** 沒有顯示卡時，由處理器在 WASM 裡疊墨點。 */
function createRaster(layer, memory, world){
  const smoke = layer.getContext('2d');
  const raster = canvasInkRaster(smoke, memory, W);
  const sprites = new Sprites();
  return {
    collect(quality){
      world.collectIncense();
      sprites.clear();
      drawIncensePoints(sprites, memory, world, 1.15 / quality);
      return sprites.data.length > 0;
    },
    draw(area, ring){
      raster.draw(sprites);
      smoke.save();
      smoke.scale(layer.width / area.w, layer.height / area.h);
      clearHeart(smoke, area, ring);
      smoke.restore();
    },
  };
}

export function createIncenseDisplay(memory, world, layer){
  const readTodos = strandReader(memory, world, strandFields());
  let previousArea, painter, ribbon, raster;

  // 一張畫布只能選一種畫法，所以換畫法時整張換掉。
  const use = next => {
    if (next === painter) return;
    painter?.layer.replaceWith(next.layer);
    painter = next;
    previousArea = undefined;
  };
  const useRaster = blank => {
    if (!raster){
      const canvas = blank ?? layer.cloneNode();
      raster = {...createRaster(canvas, memory, world), layer: canvas, scale: (enlarge, quality) => quality};
    }
    use(raster);
  };
  try {
    const made = createRibbon(layer, memory, world, ready => ready ? use(ribbon) : useRaster());
    if (made) ribbon = {...made, layer, scale: ribbonScale};
    if (ribbon) use(ribbon);
    else useRaster(layer);
  } catch (err) {
    // 顯示卡可用但著色器編不過。這張畫布已經綁定 WebGL，要換一張新的。
    console.error(err);
    const canvas = layer.cloneNode();
    layer.replaceWith(canvas);
    useRaster(canvas);
  }

  return (ctx, area, quality, dpr, heartRadius, gravity) => {
    const {layer} = painter;
    if (area !== previousArea){
      layer.style.width = `${area.w}px`;
      layer.style.height = `${area.h}px`;
      previousArea = area;
    }
    const ring = heartRing(heartRadius, gravity);
    layer.hidden = !painter.collect(quality);
    if (!layer.hidden){
      const enlarge = dpr * Math.max(area.w / W, area.h / H);
      const scale = painter.scale(enlarge, quality) * Math.min(1, enlarge);
      const width = Math.max(1, Math.round(W * scale));
      const height = Math.max(1, Math.round(H * scale));
      if (layer.width !== width || layer.height !== height){
        layer.width = width;
        layer.height = height;
      }
      painter.draw(area, ring);
    }
    if (world.strandsLen()){
      // 卷中化出的墨煙沿用棕墨筆觸，從卷軸邊緣進入。
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, area.w, area.h);
      ctx.clip();
      ctx.scale(area.w / W, area.h / H);
      drawSmoke({ctx, W, H}, readTodos(), world.time());
      ctx.restore();
      ctx.save();
      clearHeart(ctx, area, ring);
      ctx.restore();
    }
  };
}
