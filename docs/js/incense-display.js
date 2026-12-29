import {strandFields} from '../pkg/ink_web.js';
import {appendIncenseStamps} from './incense-paint.js';
import {canvasInkRaster} from './incense-raster.js';
import {Sprites} from './sprites.js';
import {drawSmoke, strandReader} from './smoke.js';

// 模擬維持原型座標，畫布依卷軸所在位置調整大小。
const W = 640, H = 600;

// 太極外圍留出漸淡的空間，筆刷的淡邊也不會從太極背後露出。
function clearHeart(ctx, {cx,cy}, radius, gravity){
  const outer = radius * (1.7 - 0.43 * gravity);
  const fade = ctx.createRadialGradient(cx, cy, radius * 1.08, cx, cy, outer);
  fade.addColorStop(0, '#000');
  fade.addColorStop(0.5, 'rgba(0,0,0,0.5)');
  fade.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = fade;
  ctx.fillRect(cx-outer, cy-outer, outer*2, outer*2);
}

export function createIncenseDisplay(memory, world, layer){
  const smoke = layer.getContext('2d');
  const raster = canvasInkRaster(smoke, memory, W);
  const sprites = new Sprites();
  const readTodos = strandReader(memory, world, strandFields());
  let previousArea;

  return (ctx, area, quality, dpr, heartRadius, gravity) => {
    if (area !== previousArea){
      layer.style.width = `${area.w}px`;
      layer.style.height = `${area.h}px`;
      previousArea = area;
    }
    world.collectIncense();
    sprites.clear();
    appendIncenseStamps(sprites, memory, world, 1.15 / quality);
    layer.hidden = sprites.data.length === 0;
    if (!layer.hidden){
      const scale = quality * Math.min(1, dpr * Math.max(area.w / W, area.h / H));
      const width = Math.max(1, Math.round(W * scale));
      const height = Math.max(1, Math.round(H * scale));
      if (layer.width !== width || layer.height !== height){
        layer.width = width;
        layer.height = height;
      }
      raster.draw(sprites);
      smoke.save();
      smoke.scale(width / area.w, height / area.h);
      clearHeart(smoke, area, heartRadius, gravity);
      smoke.restore();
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
      clearHeart(ctx, area, heartRadius, gravity);
      ctx.restore();
    }
  };
}
