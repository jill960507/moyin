// Inserted into the isolated replay. This pass deliberately reads pixels.
// It is never part of CPU/rAF or upload timing.
function changes(image,old,w,h){
  const sizes=[8,16,32,64];
  const grids=sizes.map(s=>new Uint8Array(Math.ceil(w/s)*Math.ceil(h/s)));
  const areas=[0,0,0,0],blocks=[0,0,0,0];
  let pixels=0,cleared=0,left=w,right=-1,top=h,bottom=-1;
  const a=new Uint32Array(image.buffer,image.byteOffset,image.byteLength/4);
  const b=new Uint32Array(old.buffer,old.byteOffset,old.byteLength/4);
  for(let i=0;i<a.length;i++){
    if(a[i]===b[i])continue;
    pixels++;
    if(!a[i]&&b[i])cleared++;
    const x=i%w,y=Math.floor(i/w);
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
    for(let k=0;k<sizes.length;k++){
      const s=sizes[k],tx=Math.floor(x/s),ty=Math.floor(y/s);
      const index=ty*Math.ceil(w/s)+tx;
      if(grids[k][index])continue;
      grids[k][index]=1;
      blocks[k]++;
      areas[k]+=Math.min(s,w-tx*s)*Math.min(s,h-ty*s);
    }
  }
  return {w,h,pixels,cleared,bbox:pixels?(right-left+1)*(bottom-top+1):0,areas,blocks};
}
