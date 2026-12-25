// 橫截面的濃度平滑過渡，中心保留一條清楚的煙絲。
const dab=document.createElement('canvas');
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
export function paintIncense(ctx, samples){
  let previous;
  for(const point of samples){
    const {x,y,spread,density,open,fold,radius,gap}=point;
    const last=previous;
    previous=point;
    if(!last) continue;
    const dx=x-last.x,dy=y-last.y;
    const length=Math.hypot(dx,dy);
    const steps=Math.ceil(length/1.15);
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
