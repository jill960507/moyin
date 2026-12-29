import {InkRaster} from '../pkg/ink_web.js';
import {dab} from './incense-paint.js';

// 一幀共用一個 WASM 批次。遮罩直接讀取，WebGL2 在收集完所有煙源後才取視圖。
export function canvasInkRaster(ctx, memory, width){
  const {data} = dab.getContext('2d').getImageData(0, 0, dab.width, dab.height);
  const alpha = new Uint8Array(dab.width * dab.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i*4+3];
  const raster = new InkRaster(alpha);
  let imageData;
  return {
    image: dab,
    begin(w, h, webgl = false, cull = true){
      raster.begin(w, h, w / width, webgl, cull);
    },
    appendInk(ink, spacing = 1.15){
      ink.appendStamps(raster, spacing);
    },
    get data(){
      const ptr = raster.stampPtr();
      return new Float32Array(memory.buffer, ptr, raster.stampCount() * 4);
    },
    get total(){
      return raster.stampCount() + raster.transparent() + raster.outside();
    },
    get transparent(){ return raster.transparent(); },
    get outside(){ return raster.outside(); },
    draw(){
      const {canvas} = ctx;
      if (!raster.stampCount()){
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      const output = raster.render(canvas.width, canvas.height, canvas.width / width);
      const rgba = new Uint8ClampedArray(memory.buffer, output, canvas.width * canvas.height * 4);
      if (imageData?.width !== canvas.width || imageData.height !== canvas.height){
        imageData = ctx.createImageData(canvas.width, canvas.height);
      }
      imageData.data.set(rgba);
      ctx.putImageData(imageData, 0, 0);
    },
  };
}
