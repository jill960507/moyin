// 太極墨心與圓相（ensō），畫法和原版相同。

export const HOLD_CLEAR = 1.2;    // 長按多久後一併收服已完成任務
const BREATH = 8;                 // 呼吸週期（吸 4 秒、呼 4 秒）
const KAI_FONT = '"LXGW WenKai TC","BiauKai","DFKai-SB","STKaiti","KaiTi",serif';
const rand = (a, b) => a + Math.random()*(b - a);

/** 圓相的筆觸，墨心大小改變時重畫一次。 */
export function buildEnso(R){
  const rad = R*1.45, seg = 150, span = Math.PI*1.84, thick = R*0.15;
  const path = new Path2D(), outer = [], inner = [];
  for (let i=0;i<=seg;i++){
    const u = i/seg, a = u*span;
    const w = thick*Math.pow(Math.sin(Math.PI*Math.min(0.999,u*0.98+0.01)),0.45)
              *(0.8 + 0.2*Math.sin(a*3+1.3) + 0.1*Math.sin(a*9.7))*(1.3 - u*0.75);
    const rr = rad*(1 + 0.018*Math.sin(a*2.1+0.4));
    outer.push([Math.cos(a)*(rr+w/2), Math.sin(a)*(rr+w/2)]);
    inner.push([Math.cos(a)*(rr-w/2), Math.sin(a)*(rr-w/2)]);
  }
  path.moveTo(outer[0][0],outer[0][1]);
  for (const p of outer) path.lineTo(p[0],p[1]);
  for (let i=inner.length-1;i>=0;i--) path.lineTo(inner[i][0],inner[i][1]);
  path.closePath();
  // 飛白：筆尾的乾筆絲痕
  const streaks = new Path2D();
  for (let k=0;k<5;k++){
    const off = (k-2)*thick*0.16 + rand(-1,1);
    const u0 = rand(0.45,0.65);
    for (let u=u0;u<=0.995;u+=0.01){
      const a = u*span, rr = rad*(1 + 0.018*Math.sin(a*2.1+0.4)) + off;
      if (u === u0) streaks.moveTo(Math.cos(a)*rr, Math.sin(a)*rr);
      else streaks.lineTo(Math.cos(a)*rr, Math.sin(a)*rr);
    }
  }
  return {path, streaks};
}

let rot = 0;

/**
 * 畫墨心、圓相、長按進度和提示文字。
 * G 是引力強度，boost 是額外引力，holdTime 是按住的秒數，
 * ringA 是進度環的濃淡，calmT 是「心如止水」還要顯示幾秒。
 */
export function drawHeart(ctx, {cx, cy, R, enso, DPR, t, dt, G, boost, holdTime, ringA, calmT}){
  const p = (t % BREATH)/BREATH;
  const br = -Math.cos(p*Math.PI*2);              // -1 吸氣起點 … +1 吸飽
  const scale = 1 + 0.055*br - G*0.06 + Math.sin(t*16)*0.008*G;
  const r = R*scale;
  rot += dt*(0.12 + G*(2.2 + boost*1.6));

  // 外圍光暈
  const haloA = 0.10 + 0.06*(br+1)/2 + G*0.2;
  const hr = r*(3.4 + 0.4*br + G*1.3);
  const hg = ctx.createRadialGradient(cx,cy,r*0.6,cx,cy,hr);
  hg.addColorStop(0,`rgba(28,28,32,${haloA})`);
  hg.addColorStop(0.35,`rgba(40,40,46,${haloA*0.42})`);
  hg.addColorStop(1,'rgba(40,40,46,0)');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx,cy,hr,0,Math.PI*2); ctx.fill();

  // 收服時的漩渦引線
  if (G > 0.03){
    ctx.save(); ctx.translate(cx,cy);
    ctx.lineWidth = 1.1; ctx.strokeStyle = `rgba(30,30,34,${0.13*G})`;
    for (let k=0;k<4;k++){
      ctx.beginPath();
      for (let s=0;s<=1.0001;s+=0.025){
        const ang = -rot*1.3 + k*Math.PI/2 + s*4.2;
        const rr = r*(1.15 + 3.4*(1-s));
        const x = Math.cos(ang)*rr, y = Math.sin(ang)*rr;
        s === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 圓相筆觸
  {
    ctx.save(); ctx.translate(cx,cy); ctx.scale(scale,scale);
    ctx.rotate(-t*0.05 - rot*0.12 + 0.7);
    ctx.shadowColor = 'rgba(24,22,21,0.5)'; ctx.shadowBlur = 3*DPR;
    ctx.fillStyle = `rgba(24,22,21,${0.68 + G*0.22})`;
    ctx.fill(enso.path);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(245,242,235,0.6)'; ctx.lineWidth = 0.9;
    ctx.stroke(enso.streaks);
    ctx.restore();
  }

  // 球體投影
  ctx.save(); ctx.translate(cx,cy);
  ctx.shadowColor = 'rgba(20,16,12,0.38)'; ctx.shadowBlur = 26*DPR; ctx.shadowOffsetY = r*0.08*DPR;
  ctx.fillStyle = '#ece5d6'; ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  // 太極（旋轉）
  ctx.save(); ctx.rotate(rot);
  ctx.fillStyle = '#f6f1e6'; ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill();
  const dg = ctx.createRadialGradient(0,0,r*0.05,0,0,r);
  dg.addColorStop(0,'#2e2b2b'); dg.addColorStop(1,'#0e0d0d');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(0,0,r,Math.PI/2,Math.PI*1.5,false);
  ctx.arc(0,-r/2,r/2,-Math.PI/2,Math.PI/2,false);
  ctx.arc(0, r/2,r/2,-Math.PI/2,Math.PI/2,true);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6f1e6'; ctx.beginPath(); ctx.arc(0,-r/2,r*0.13,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = '#141212'; ctx.beginPath(); ctx.arc(0, r/2,r*0.13,0,Math.PI*2); ctx.fill();
  ctx.restore();

  // 立體光影（不隨旋轉）
  ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.save(); ctx.clip();
  const hl = ctx.createRadialGradient(-r*0.38,-r*0.42,0,-r*0.38,-r*0.42,r*1.05);
  hl.addColorStop(0,'rgba(255,255,255,0.42)');
  hl.addColorStop(0.45,'rgba(255,255,255,0.08)');
  hl.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle = hl; ctx.fillRect(-r,-r,r*2,r*2);
  const rim = ctx.createRadialGradient(0,0,r*0.55,0,0,r);
  rim.addColorStop(0,'rgba(0,0,0,0)');
  rim.addColorStop(1,`rgba(10,8,6,${0.32 + G*0.15})`);
  ctx.fillStyle = rim; ctx.fillRect(-r,-r,r*2,r*2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,18,16,0.6)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.stroke();

  // 長按進度（朱砂環）
  if (ringA > 0.01){
    const prog = Math.min(1, holdTime/HOLD_CLEAR);
    const rr = r*1.86;
    ctx.strokeStyle = `rgba(168,50,31,${0.16*ringA})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0,0,rr,0,Math.PI*2); ctx.stroke();
    ctx.strokeStyle = `rgba(168,50,31,${0.75*ringA})`; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    const a0 = -Math.PI/2, a1 = a0 + Math.PI*2*prog;
    ctx.beginPath(); ctx.arc(0,0,rr,a0,a1); ctx.stroke();
    ctx.fillStyle = `rgba(168,50,31,${0.9*ringA})`;
    ctx.beginPath(); ctx.arc(Math.cos(a1)*rr, Math.sin(a1)*rr, 3.2, 0, Math.PI*2); ctx.fill();
  }
  ctx.restore();

  // 呼吸提示文字
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const local = p < 0.5 ? p*2 : (p-0.5)*2;
  const ta = Math.sin(local*Math.PI)*0.55*(1-G);
  const ty = cy + R*2.25;
  if (ta > 0.01){
    ctx.fillStyle = `rgba(36,32,28,${ta})`;
    ctx.font = `${Math.round(R*0.34)}px ${KAI_FONT}`;
    ctx.fillText(p < 0.5 ? '吸　氣' : '呼　氣', cx, ty);
  }
  if (calmT > 0){
    const ca = Math.min(1, calmT, (3.4 - calmT)*2) ;
    ctx.fillStyle = `rgba(36,32,28,${0.75*Math.max(0,ca)})`;
    ctx.font = `${Math.round(R*0.3)}px ${KAI_FONT}`;
    ctx.fillText('一念不生　·　心如止水', cx, ty + R*0.55);
  } else {
    const ia = 0.32*(1-G);
    if (ia > 0.01){
      ctx.fillStyle = `rgba(90,80,68,${ia})`;
      ctx.font = `${Math.max(12,Math.round(R*0.17))}px ${KAI_FONT}`;
      ctx.fillText('— 長按　引墨歸心 —', cx, ty + R*0.55);
    }
  }
}
