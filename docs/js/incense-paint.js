// 橫截面的濃度平滑過渡，中心保留一條清楚的煙絲。
export const dab=document.createElement('canvas');
dab.width=dab.height=64;
const ink=dab.getContext('2d');
const gradient=ink.createRadialGradient(32,32,0,32,32,32);
for(let i=0;i<=32;i++){
  const r=i/32;
  gradient.addColorStop(r,'rgba(31,32,35,'+Math.max(0,Math.exp(-5*r*r)-0.007)+')');
}
ink.fillStyle=gradient;
ink.fillRect(0,0,64,64);

// 用同一把筆刷比較 JS 基準與 Rust 取樣。
export function paintIncense(ctx, samples, spacing = 1.15){
  let previous;
  for(const point of samples){
    const {x,y,spread,density,open,fold,radius,gap}=point;
    const last=previous;
    previous=point;
    if(!last) continue;
    const dx=x-last.x,dy=y-last.y;
    const length=Math.hypot(dx,dy);
    const steps=Math.ceil(length/spacing);
    const mass=density*Math.min(length,1.75)/steps;
    for(let j=0;j<steps;j++){
      const u=j/steps;
      const px=x-dx*u,py=y-dy*u;
      const stamp=(offset,r,alpha)=>{
        r+=spread;
        ctx.globalAlpha=Math.min(1,mass*alpha/r);
        ctx.drawImage(dab,px-dy/length*offset-r,py+dx/length*offset-r,2*r,2*r);
      };
      stamp(0,radius*2.7,0.30);
      stamp(0,radius,0.38+0.1*fold);
      stamp(gap*0.38,1.6+open*(2.1+1.45*fold),0.25*(1-0.45*open));
      stamp(-gap,2.1+open*3.5,0.45*open);
      if(open>0.01) stamp(gap*0.82,3.5+open*7,0.32*open);
    }
  }
}

function* paintPoints(values, start, length){
  for(let i = start; i < start + length * 8; i += 8){
    yield {
      x: values[i], y: values[i+1], density: values[i+2], radius: values[i+3],
      open: values[i+4], fold: values[i+5], gap: values[i+6], spread: values[i+7],
    };
  }
}

export function drawIncensePoints(ctx, memory, ink, spacing){
  const sizes = new Uint32Array(memory.buffer, ink.lengthsPtr(), ink.plumeCount());
  const length = sizes.reduce((sum, size) => sum + size * 8, 0);
  const values = new Float64Array(memory.buffer, ink.pointPtr(), length);
  ctx.save();
  let offset = 0;
  for(const size of sizes){
    paintIncense(ctx, paintPoints(values, offset, size), spacing);
    offset += size * 8;
  }
  ctx.restore();
}

// Rust 與上面的 JS 對照版使用同一把筆刷。展開可能讓 WASM 記憶體成長，
// 要等展開後再取得 buffer，並在下一組煙源開始前保存這一組。
export function appendIncenseStamps(sprites, memory, ink, spacing = 1.15){
  const ptr = ink.expandStamps(spacing);
  const data = new Float32Array(memory.buffer, ptr, ink.stampCount() * 4);
  sprites.append(dab, data);
}
