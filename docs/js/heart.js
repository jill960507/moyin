// 太極墨心與圓相（ensō）。動作和原版相同，筆墨由 brush.js 先畫成圖，每一格只貼圖。

import { paintEnso, paintTaiji } from './brush.js';

export const HOLD_CLEAR = 1.2;    // 長按多久後一併收服已完成任務
const BREATH = 8;                 // 呼吸週期（吸 4 秒、呼 4 秒）
const KAI_FONT = '"Yuji Syuku","LXGW WenKai TC","BiauKai","DFKai-SB","STKaiti","KaiTi",serif';

/** 太極和圓相的圖，墨心大小改變時重畫一次。 */
export const buildHeart = (R, DPR) => ({taiji: paintTaiji(R*DPR), enso: paintEnso(R*DPR)});

/** 以原點為中心貼圖，r 是墨心半徑。 */
function stamp(ctx, {canvas, extent}, r){
  const e = r*extent;
  ctx.drawImage(canvas, -e, -e, e*2, e*2);
}

let rot = 0;

/**
 * 畫墨心、圓相、長按進度和提示文字。
 * G 是引力強度，boost 是額外引力，holdTime 是按住的秒數，
 * ringA 是進度環的濃淡，calmT 是「心如止水」還要顯示幾秒。
 */
export function drawHeart(ctx, {cx, cy, R, art, t, dt, G, boost, holdTime, ringA, calmT}){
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
  ctx.save(); ctx.translate(cx,cy);
  ctx.save();
  ctx.rotate(-t*0.05 - rot*0.12 + 0.7);
  ctx.globalAlpha = 0.8 + G*0.2;
  stamp(ctx, art.enso, r);
  ctx.restore();

  // 太極（旋轉）
  ctx.save(); ctx.rotate(rot); stamp(ctx, art.taiji, r); ctx.restore();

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
