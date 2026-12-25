// 宣紙和遠山，畫法和原版相同。只在開場和視窗大小改變時畫一次。

const rand = (a, b) => a + Math.random()*(b - a);

/** 畫一張宣紙背景。`mountainWidth` 是遠山的寬度，寬螢幕時不會延伸到卷軸後面。 */
export function buildPaper(paper, w, h, mountainWidth){
  paper.width = w; paper.height = h;
  const p = paper.getContext('2d');
  p.fillStyle = '#f5f2eb'; p.fillRect(0,0,w,h);

  // 淡淡的水漬與纖維團
  for (let i=0;i<28;i++){
    const x = Math.random()*w, y = Math.random()*h, r = rand(80,280);
    const g = p.createRadialGradient(x,y,0,x,y,r);
    const a = rand(0.015,0.045);
    g.addColorStop(0,`rgba(176,152,112,${a})`);
    g.addColorStop(1,'rgba(176,152,112,0)');
    p.fillStyle = g; p.fillRect(x-r,y-r,r*2,r*2);
  }

  drawMountains(p, mountainWidth, h);

  // 細顆粒雜訊
  const img = p.getImageData(0,0,w,h), d = img.data;
  for (let i=0;i<d.length;i+=4){
    const n = (Math.random()-0.5)*10;
    d[i]+=n; d[i+1]+=n; d[i+2]+=n*0.9;
  }
  p.putImageData(img,0,0);

  // 宣紙纖維
  p.lineCap = 'round';
  const count = Math.round(w*h/1400);
  for (let i=0;i<count;i++){
    const x = Math.random()*w, y = Math.random()*h;
    const len = rand(4,20), ang = Math.random()*Math.PI*2, bend = rand(-0.9,0.9);
    const light = Math.random() < 0.25;
    p.strokeStyle = light ? `rgba(255,255,250,${rand(0.25,0.5)})`
                          : `rgba(${125+(Math.random()*30|0)},${102+(Math.random()*24|0)},70,${rand(0.035,0.1)})`;
    p.lineWidth = rand(0.3,0.9);
    p.beginPath(); p.moveTo(x,y);
    p.quadraticCurveTo(x+Math.cos(ang+bend)*len*0.5, y+Math.sin(ang+bend)*len*0.5,
                       x+Math.cos(ang)*len, y+Math.sin(ang)*len);
    p.stroke();
  }

  // 四周暗角
  const vg = p.createRadialGradient(w*0.42,h*0.5,Math.min(w,h)*0.3,w*0.42,h*0.5,Math.max(w,h)*0.82);
  vg.addColorStop(0,'rgba(120,95,60,0)');
  vg.addColorStop(1,'rgba(120,95,60,0.14)');
  p.fillStyle = vg; p.fillRect(0,0,w,h);
}

function drawMountains(p, mw, h){
  const tmp = document.createElement('canvas');
  tmp.width = Math.max(1, Math.ceil(mw)); tmp.height = h;
  const m = tmp.getContext('2d');
  const layers = [
    {base:0.80, amp:0.13, alpha:0.055, f:0.0036},
    {base:0.90, amp:0.09, alpha:0.085, f:0.0062},
  ];
  for (const L of layers){
    const s = Math.random()*1000;
    m.beginPath(); m.moveTo(0,h);
    for (let x=0;x<=mw;x+=5){
      const n = Math.sin(x*L.f+s)*0.5 + Math.sin(x*L.f*2.3+s*1.7)*0.3 + Math.sin(x*L.f*5.3+s*0.3)*0.13 + 0.5;
      m.lineTo(x, h*L.base - n*h*L.amp);
    }
    m.lineTo(mw,h); m.closePath();
    const g = m.createLinearGradient(0,h*(L.base-L.amp*1.1),0,h);
    g.addColorStop(0,`rgba(55,60,66,${L.alpha})`);
    g.addColorStop(0.45,`rgba(55,60,66,${L.alpha*0.5})`);
    g.addColorStop(1,'rgba(55,60,66,0)');
    m.shadowColor = `rgba(55,60,66,${L.alpha})`; m.shadowBlur = 24;
    m.fillStyle = g; m.fill();
  }
  // 左右淡出，讓遠山像暈開的淡墨
  m.globalCompositeOperation = 'destination-in';
  const hg = m.createLinearGradient(0,0,mw,0);
  hg.addColorStop(0,'rgba(0,0,0,0.2)'); hg.addColorStop(0.25,'rgba(0,0,0,1)');
  hg.addColorStop(0.75,'rgba(0,0,0,0.8)'); hg.addColorStop(1,'rgba(0,0,0,0)');
  m.fillStyle = hg; m.fillRect(0,0,mw,h);
  p.drawImage(tmp,0,0);
}
