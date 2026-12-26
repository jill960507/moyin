import {strandFields} from '../pkg/ink_web.js';
import {drawIncensePoints} from './incense-paint.js';
import {canvasInkRaster} from './incense-raster.js';
import {Sprites} from './sprites.js';
import {drawSmoke, strandReader} from './smoke.js';

// 模擬維持原型座標，畫布依卷軸所在位置調整大小。
const W = 640, H = 600;

export function createIncenseDisplay(memory, world, layer){
  const raster = canvasInkRaster(layer.getContext('2d'), memory, W);
  const sprites = new Sprites();
  const readTodos = strandReader(memory, world, strandFields());
  let previousArea;

  return (ctx, area, quality, dpr) => {
    if (area !== previousArea){
      layer.style.width = `${area.w}px`;
      layer.style.height = `${area.h}px`;
      previousArea = area;
    }
    world.collectIncense();
    sprites.clear();
    drawIncensePoints(sprites, memory, world, 1.15 / quality);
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
    }
  };
}
