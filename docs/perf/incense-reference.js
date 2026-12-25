// 一縷香煙由同一個源頭連續升起。每個高度讀取煙離開源頭時的風，
// 同一個彎會隨煙向上移動，靠近源頭則維持細直。
const smooth = x => {
  x = Math.max(0, Math.min(1,x));
  return x*x*(3-2*x);
};
const {sin,cos,PI} = Math;
const origins = new Map();
const places = [[90,298],[240,242],[410,307],[542,230],[152,540],[341,493],[520,562]];
export function resetIncense(){
  origins.clear();
  flows.clear();

}
function origin(phase){
  if(!origins.has(phase)){
    const occupied=new Set([...origins.values()].map(o=>o[2]));
    const slot=places.findIndex((_,i)=>!occupied.has(i));
    const [x,y]=places[slot];
    origins.set(phase,[x+24*sin(phase),y+21*cos(phase),slot]);
  }
  return origins.get(phase);
}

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

function positions(s,t,source=origin(s.phase)){
  const p=s.phase;
  const [ox,oy]=source;
  const height=(172+0.96*s.width+31*sin(p*3))*Math.min(1,s.n/40);
  const speed=47+8*cos(p);
  const count=Math.ceil(height/0.85);
  const points=[];
  for(let i=0;i<=count;i++){
    const a=i/count, h=height*a;
    const birth=t-h/speed;
    const open=smooth((a-0.08)/0.61);
    const wave=sin(birth*1.19+p)+0.45*sin(birth*2.16+0.7*p);
    const breeze=sin(birth*0.55+ox*0.009);
    let x=ox+7*sin(birth*0.29+p)+a*24*breeze+open*(29*wave+16*sin(birth*0.68+p));
    let y=oy+5*cos(birth*0.31+p)-h;
    // 上段隨氣流局部回捲。
    const bend=birth*2.54+p*1.7;
    const roll=open*(7+9*sin(0.73*birth+p));
    x+=roll*cos(bend);
    y+=roll*sin(bend);
    points.push({x,y,a,open,birth,wave,bend});
  }
  return points;
}

const flows=new Map();
const dt=1/60;
// 放手後，殘留速度短暫延續。用釋放位置記錄每段的局部風向，
// 讓彎曲隨時間傳遞。取波形的差值，避免長時間累積造成煙絲無限拉長。
function drift(f,time){
  if(f.loose===0){
    for(const m of f.motion){
      m.phase=m.y*0.033+m.x*0.012+f.s.phase;
      m.cross=m.x*0.028-m.y*0.017+f.s.phase*0.37;
    }
  }
  f.loose+=dt;
  const drag=Math.exp(-dt/0.085);
  const free=smooth(f.loose/0.45);
  const p=f.s.phase;
  let x=0, y=0, weight=0;
  for(const m of f.motion){
    x+=m.x*m.alpha;
    y+=m.y*m.alpha;
    weight+=m.alpha;
  }
  if(!weight)return;
  x/=weight;
  y/=weight;
  // 近上緣時隨緩慢回流轉向，讓煙留在紙面上。
  const airX=12*sin(time*0.47+p)+8*cos(time*0.27+y*0.012)
    +23*(smooth((135-x)/100)-smooth((x-505)/100));
  const airY=-12+7*cos(time*0.51+p)+6*sin(x*0.019+time*0.38)
    +30*smooth((180-y)/110)-18*smooth((y-460)/100);
  const t=f.loose;
  for(const m of f.motion){
    m.vx*=drag;
    m.vy*=drag;
    const sway=16*cos(m.phase+t*1.12)+7*sin(m.cross-t*0.79);
    const curl=8*sin(m.cross+t*0.94)-4*cos(m.phase-t);
    m.x+=dt*(m.vx+free*(airX+sway));
    m.y+=dt*(m.vy+free*(airY+curl));
    m.spread+=(1.3+0.6*sin(m.phase+t)-m.spread)*dt*2.1;
  }
  f.clock+=dt;
  for(const q of f.points){
    q.birth+=dt;
    q.wave=sin(q.birth*1.19+p)+0.45*sin(q.birth*2.16+0.7*p);
    q.bend=q.birth*2.54+p*1.7;
  }
}

// 已脫離來源的煙仍佔一個位置，直至被吸收。
function visibleStrands(strands){
  let slots=places.length;
  for(const f of flows.values())if(!f.consumed)slots--;
  return strands.filter(s=>!flows.has(s.phase)).slice(0,Math.max(0,slots));
}

export function advance(strands,time,held){
  const live=new Set(strands.map(s=>s.phase));

  for(const id of origins.keys())if(!live.has(id))origins.delete(id);
  for(const strand of visibleStrands(strands)){
    if(!held || flows.has(strand.phase))continue;
    const s=strand;
    if(s.n<3 || s.vis<0.01)continue;
    const points=positions(s,time-dt);
    const motion=points.map(({x,y})=>({x,y,vx:0,vy:0,alpha:1,spread:0}));
    flows.set(s.phase,{s,points,motion,age:0,loose:0,moved:false,clock:time-dt,source:origin(s.phase)});
  }
  for(const [id,f] of flows){
    if(f.consumed){
      if(!live.has(id))flows.delete(id);
      continue;
    }
    if(!held){
      // 短觸尚未引動的煙繼續原本的飄升。
      if(!f.moved){
        flows.delete(id);
        continue;
      }
      drift(f,time);
      continue;
    }
    if(f.loose>0){
      f.age=0;
      f.points=positions(f.s,f.clock,f.source);
    }
    f.loose=0;
    f.clock+=dt;
    const next=positions(f.s,f.clock,f.source);
    f.age+=dt;
    const response=1+0.17*sin(id*3.7);
    for(let i=0;i<next.length;i++){
      const m=f.motion[i], old=f.points[i], q=next[i];
      const dx=320-m.x, dy=300-m.y;
      const r=Math.max(1,Math.hypot(dx,dy));
      // 引力由內往外傳開，靠近中心才捲起，外側仍保有上升的速度。
      const delay=r/820+0.09*(1+sin(id+q.a*3));
      const reach=smooth((f.age-delay)/0.39);
      if(reach>0.08)f.moved=true;
      const speed=(128+145/(1+r/110)+70*Math.min(f.age,2))*response;
      const swirl=(24+155*Math.exp(-r/105))*(0.85+0.25*cos(id+q.a));
      const flow=reach*smooth(r/37)/r;
      const follow=1-Math.exp(-dt*8);
      m.vx+=((dx*speed-dy*swirl)*flow-m.vx)*follow;
      m.vy+=((dy*speed+dx*swirl)*flow-m.vy)*follow;
      m.x+=m.vx*dt+(q.x-old.x)*(1-reach*0.85);
      m.y+=m.vy*dt+(q.y-old.y)*(1-reach*0.85);
      m.spread*=Math.exp(-dt*2);
      m.alpha=Math.min(m.alpha,1-reach*(1-smooth((r-10)/50)));
    }
    f.points=next;
    if(held && f.motion.every(m=>m.alpha<0.001)) f.consumed=true;

  }
}

function drawPlume(ctx,s,t,f){
  const p=s.phase;
  const points=f?.points ?? positions(s,t);
  let lastX,lastY;
  for(let i=0;i<points.length;i++){
    const {a,open,birth,wave,bend}=points[i];
    const {x,y,alpha=1,spread=0}=f?.motion[i] ?? points[i];
    const dx=x-lastX,dy=y-lastY;
    lastX=x;lastY=y;
    if(!i)continue;
    const length=Math.hypot(dx,dy);
    const steps=Math.ceil(length/1.15);
    const density=alpha*s.vis*(0.53+0.21*open)*smooth(a/0.16)*(1-smooth((a-0.38)/0.62));
    const fold=sin(birth*1.74+p+wave);
    const radius=2.25+2.1*a+open*(8+4.5*fold);
    const gap=open*(13+6*cos(p))*sin(bend*0.68+wave);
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
export function drawIncense({ctx},strands,time,pull){
  const active=new Set([...strands.map(s=>s.phase),...flows.keys()]);
  for(const id of origins.keys()) if(!active.has(id)) origins.delete(id);
  ctx.save();
  for(const strand of visibleStrands(strands)){
    const s=strand;
    if(!flows.has(s.phase) && s.n>=3 && s.vis>0.01)drawPlume(ctx,s,time);
  }
  for(const f of flows.values()){
    if(f.consumed)continue;
    drawPlume(ctx,f.s,time,f);
  }
  ctx.restore();
}
