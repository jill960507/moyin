import {InkRaster} from '../pkg/ink_web.js';

export function canvasInkRaster(ctx, memory, width){
  let raster, image, imageData;
  return {
    draw(sprites){
      const {canvas} = ctx;
      if (!sprites.image || !sprites.data.length){
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      if (image !== sprites.image){
        image = sprites.image;
        const {data} = image.getContext('2d').getImageData(0, 0, image.width, image.height);
        const alpha = new Uint8Array(image.width * image.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = data[i*4+3];
        raster?.free();
        raster = new InkRaster(alpha);
      }
      const data = sprites.data;
      const input = raster.prepareStamps(data.length);
      new Float32Array(memory.buffer, input, data.length).set(data);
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
