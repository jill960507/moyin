// 從原版 HTML 取出墨煙的運算和畫圖，包成一個模組給效能頁用。
// 由 build-web.sh 呼叫。直接取用原始碼，才能確定比的是原版，而不是改寫過的版本。
'use strict';
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../reference/zen-ink-scroll.html'), 'utf8');
function between(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`原版裡找不到「${start}」到「${end}」`);
  return html.slice(from, to).trimEnd();
}

process.stdout.write(`// 由 scripts/extract-original.js 從 reference/zen-ink-scroll.html 產生，不要手動修改。
export function createOriginal({ ctx, smoke, sctx, W, H, DPR, area }) {
const SMOKE_SCALE = 0.5;
const rand = (a,b) => a + Math.random()*(b-a);
${between('function flowAngle', '/* ====')}
${between('const INKS', '// 由卷軸中已完成的任務')}
${between('let G = 0, boost = 0, T = 0;', '/* ====')}
return {
  wisps, spawnRandom,
  step(dt) { T += dt; for (const wp of wisps) updateWisp(wp, dt, T); },
  draw() { drawWisps(T); },
};
}
`);
