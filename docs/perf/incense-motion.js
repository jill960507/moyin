import {IncenseReplay} from '../pkg/ink_web.js';
import {appendIncenseStamps} from '../js/incense-paint.js';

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
    draw(ctx, time, comparison){
      scene.collect(time);
      if (ctx.appendInk) ctx.appendInk(scene);
      else appendIncenseStamps(ctx, memory, scene);
      if (comparison) appendIncenseStamps(comparison, memory, scene);
    },
    absorbed: () => scene.absorbed(),
    free: () => scene.free(),
  };
}
