// 整段煙帶：把沿線密集墨點的疊加換成沿線積分（查表），每段只畫一次。
export function lut(brush){ // brush: 64*64 alpha
  const N=64, L=257, out=new Float32Array(N*L), S=64;
  for(let l=0;l<L;l++) for(let i=0;i<N;i++){
    const d=(i+.5)/N; let t=0;
    for(let k=0;k<S;k++){ const s=((k+.5)/S)*2-1;
      const bx=Math.min(63,Math.floor((s+1)*32)), by=Math.min(63,Math.floor((d+1)*32));
      const c=Math.min(254,Math.floor((brush[by*64+bx]*l+10)/256));
      t+=-Math.log(1-c/255)*2/S; }
    out[l*N+i]=t; }
  return out;
}
const F=10;
let buf=new Float32Array(1<<17);
export function build(sizes,v,k){ // 回傳點數；每點 F 個 f32
  let o=0,n=0,p=0;
  for(const size of sizes){
    let first=true;
    for(let i=0;i<size;){
      const j=Math.min(size-1,i+k), a=p+i*8;
      let mass=0,steps=0,len=0;
      for(let m=i;m<j;m++){ const b=p+m*8, l=Math.hypot(v[b+8]-v[b],v[b+9]-v[b+1]);
        if(l>0){const s=Math.ceil(l/1.15); mass+=v[b+10]*Math.min(l,1.75); steps+=s; len+=l;} }
      if((n+3)*F>buf.length){const x=new Float32Array(buf.length*2);x.set(buf);buf=x;}
      const pa=p+Math.max(0,i-1)*8, pb=p+Math.min(size-1,i+1)*8;
      let tx=v[pb]-v[pa],ty=v[pb+1]-v[pa+1]; const tl=Math.hypot(tx,ty)||1;
      buf[o++]=v[a];buf[o++]=v[a+1];buf[o++]=-ty/tl;buf[o++]=tx/tl;
      buf[o++]=v[a+3];buf[o++]=v[a+4];buf[o++]=v[a+5];buf[o++]=v[a+6];buf[o++]=v[a+7];
      buf[o++]= i<j&&len>0 ? mass/steps : 0; // 每筆墨量
      n++; if(i===size-1)break; i=j;
    }
    p+=size*8;
  }
  return n;
}
export const data=n=>buf.subarray(0,n*F);
const vs=`#version 300 es
precision highp float;
layout(location=0) in vec4 A; layout(location=1) in vec4 B; layout(location=2) in vec2 C;
layout(location=3) in vec4 D; layout(location=4) in vec4 E; layout(location=5) in vec2 G;
uniform vec2 res; uniform float gapk; uniform bool caps;
flat out vec4 seg; out vec2 pos; out vec2 ra; flat out float spl;
vec3 layerOf(int i,float rad,float open,float fold,float gap,float spread){
  if(i==0) return vec3(0.,rad*2.7+spread,.30);
  if(i==1) return vec3(0.,rad+spread,.38+.1*fold);
  if(i==2) return vec3(gap*.38,1.6+open*(2.1+1.45*fold)+spread,.25*(1.-.45*open));
  if(i==3) return vec3(-gap,2.1+open*3.5+spread,.45*open);
  return vec3(gap*.82,3.5+open*7.+spread,.32*open);
}
void main(){
  int q=gl_VertexID%6, l=gl_VertexID/6;
  int c=q<3?q:(q==3?2:(q==4?1:3));
  vec3 a=layerOf(l,B.x,B.y,B.z,B.w,C.x), b=layerOf(l,E.x,E.y,E.z,E.w,G.x);
  float mass=C.y; vec2 qa=A.xy+A.zw*a.x, qb=D.xy+D.zw*b.x;
  float len=distance(qa,qb), plen=distance(A.xy,D.xy);
  seg=vec4(qa,qb); 
  // 每單位長度幾筆：原本每筆墨量 mass 對應 steps/plen，再換到偏移後的長度
  float steps=max(1.,ceil(plen/gapk/1.15))*gapk;
  spl=len>0.?steps/len:0.;
  bool e=(c&1)==1; float side=(c>>1)==1?1.:-1.;
  vec3 s=e?b:a; vec2 base=e?qb:qa, n=e?D.zw:A.zw;
  pos=base+n*side*s.y*1.3; ra=vec2(s.y,mass*s.z/s.y);
  if(caps){vec2 t=len>0.?(qb-qa)/len:vec2(0); float R=max(a.y,b.y); pos=base+t*(e?R:-R)+vec2(-t.y,t.x)*side*R; ra=vec2(.5*(a.y+b.y),mass*.5*(a.z+b.z)/(.5*(a.y+b.y)));}
  gl_Position=(mass<=0.||len<=0.||s.z<=0.)?vec4(2,2,2,1):vec4(pos/res*vec2(2,-2)+vec2(-1,1),0,1);
}`;
const fs=`#version 300 es
precision highp float; uniform highp sampler2D lut; uniform bool caps;
float cdf(float s){s*=2.236068;float a=abs(s),u=1.+a*(.278393+a*(.230389+a*(.000972+a*.078108)));u*=u;u*=u;return sign(s)*(1.-1./u)*.5;}
flat in vec4 seg; in vec2 pos; in vec2 ra; flat in float spl; out vec4 o;
void main(){
  vec2 t=normalize(seg.zw-seg.xy), w=pos-seg.xy; float d=abs(w.x*t.y-w.y*t.x)/ra.x;
  if(d>=1.) discard;
  float level=clamp(ra.y*256.,0.,256.);
  float tau=texelFetch(lut,ivec2(int(d*64.),int(level)),0).r*ra.x*spl;
  if(caps){float h=sqrt(1.-d*d),L=length(seg.zw-seg.xy),s=dot(w,t)/ra.x; float hi=clamp(s,-h,h),lo=clamp(s-L/ra.x,-h,h); if(hi<=lo) discard; tau*=(cdf(hi)-cdf(lo))/(2.*cdf(h));}
  o=vec4(31./255.,32./255.,35./255.,1.)*(1.-exp(-tau));
}`;
export function makeRibbon(canvas,brush){
  const gl=canvas.getContext('webgl2',{antialias:false,powerPreference:'low-power'});
  if(!gl) return null;
  const P=gl.createProgram();
  for(const [t,s] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);
    if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(P,h);}
  gl.linkProgram(P);gl.useProgram(P);
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,64,257,0,gl.RED,gl.FLOAT,lut(brush));
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
  const st=F*4; [[0,4,0],[1,4,16],[2,2,32],[3,4,st],[4,4,st+16],[5,2,st+32]].forEach(([i,s,o])=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,s,gl.FLOAT,false,st,o);gl.vertexAttribDivisor(i,1);});
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const M=gl.createProgram();
  for(const [t,c] of [[gl.VERTEX_SHADER,`#version 300 es
uniform vec2 res; uniform vec4 heart; out vec2 p;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;p=c*heart.w;gl_Position=vec4((heart.xy+p)/res*vec2(2,-2)+vec2(-1,1),0,1);}`],[gl.FRAGMENT_SHADER,`#version 300 es
precision highp float; uniform vec4 heart; in vec2 p; out vec4 o;
void main(){o=vec4(0,0,0,1.-clamp((length(p)-heart.z)/(heart.w-heart.z),0.,1.));}`]]){const h=gl.createShader(t);gl.shaderSource(h,c);gl.compileShader(h);
    if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(M,h);}
  gl.linkProgram(M);const mr=gl.getUniformLocation(M,'res'),mh=gl.getUniformLocation(M,'heart'),cp=gl.getUniformLocation(P,'caps');
  const res=gl.getUniformLocation(P,'res'),gk=gl.getUniformLocation(P,'gapk');
  return {gl,draw(n,k,caps,heart){gl.useProgram(P);gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);if(n<2)return;
    gl.uniform2f(res,640,600);gl.uniform1f(gk,k);gl.uniform1i(cp,+caps);
    gl.bufferData(gl.ARRAY_BUFFER,data(n),gl.STREAM_DRAW);gl.drawArraysInstanced(gl.TRIANGLES,0,30,n-1);
    gl.useProgram(M);gl.uniform2f(mr,640,600);gl.uniform4f(mh,...heart);gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);}};
}
