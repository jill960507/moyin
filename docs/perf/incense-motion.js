import {IncenseReplay} from '../pkg/ink_web.js';
import {paintIncense} from './incense-paint.js';

function* paintPoints(values, start, length){
  for(let i = start; i < start + length * 8; i += 8){
    yield {
      x: values[i], y: values[i+1], density: values[i+2], radius: values[i+3],
      open: values[i+4], fold: values[i+5], gap: values[i+6], spread: values[i+7],
    };
  }
}

export function rustMotion(memory){
  const scene = new IncenseReplay();
  let inputs = new Float64Array(7 * 4);
  function setSources(strands){
    const length = 4 * strands.length;
    if (inputs.length < length) inputs = new Float64Array(length);
    let offset = 0;
    for(const {phase,width,n,vis} of strands){
      inputs[offset++] = phase;
      inputs[offset++] = width;
      inputs[offset++] = n;
      inputs[offset++] = vis;
    }
    scene.set_sources(inputs.subarray(0, length));
  }

  return {
    setSources,
    step(strands, time, held){
      setSources(strands);
      scene.step(time, held);
    },
    draw(ctx, time){
      scene.collect(time);
      const sizes = new Uint32Array(memory.buffer, scene.lengthsPtr(), scene.plumeCount());
      const length = sizes.reduce((sum, size) => sum + size * 8, 0);
      const values = new Float64Array(memory.buffer, scene.pointPtr(), length);
      ctx.save();
      let offset = 0;
      for(const size of sizes){
        paintIncense(ctx, paintPoints(values, offset, size));
        offset += size * 8;
      }
      ctx.restore();
    },
    absorbed: () => scene.absorbed(),
    free: () => scene.free(),
  };
}
