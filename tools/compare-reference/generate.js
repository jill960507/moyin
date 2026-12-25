// 直接執行原版遊戲的墨煙程式碼，每 10 格印出一次座標，給 compare.rs 比對。
// 由 run.sh 呼叫，不用單獨執行。
'use strict';
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../../reference/zen-ink-scroll.html'), 'utf8');
function between(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`原版裡找不到「${start}」到「${end}」`);
  return html.slice(from, to);
}

// 固定 seed 的亂數（mulberry32），讓每次產生的檔案都一樣。
let state = 7;
Math.random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const start = new Function('area', `
  const rand = (a, b) => a + Math.random() * (b - a);
  let holding = false, holdTime = 0;
  ${between('function flowAngle', '/* ====')}
  ${between('const INKS', '// 由卷軸中已完成的任務')}
  ${between('let G = 0, boost = 0, T = 0;', '/* ---------- 帶狀幾何')}
  return {
    wisps, spawnRandom, createWisp,
    press(on) { holding = on; if (on) holdTime = 0; },
    step(dt) {
      T += dt;
      ${between('if (holding) holdTime += dt;', 'ringA +=')}
      for (let i = wisps.length - 1; i >= 0; i--) {
        if (!updateWisp(wisps[i], dt, T)) wisps.splice(i, 1);
      }
    },
  };
`);

// [格數, 有沒有按著]：飄動、短按、放開、再按到全部消散。
const PLAN = [[400, false], [40, true], [30, false], [200, true]];
const AREAS = [
  { x: 0, y: 0, w: 1000, h: 900, cx: 500, cy: 450, R: 92 },
  { x: 0, y: 0, w: 390, h: 450, cx: 195, cy: 243, R: 390 * 0.105 },
];

for (const area of AREAS) {
  const game = start(area);
  for (let i = 0; i < 6; i++) game.spawnRandom();
  console.log('area', area.w, area.h, area.cx, area.cy);
  const printStrand = (w, n, dx, dy) => console.log('strand', w.hx, w.hy, w.hvx, w.hvy, w.seed, w.max, w.gap, w.spd,
    w.born, w.task ? 1 : 0, n, dx, dy);
  for (const w of game.wisps) printStrand(w, 1, 0, 0);
  for (const [steps, on] of PLAN) {
    // 每一段開始時都加入一縷由待辦化成的墨煙，讓飄動和長按都比對得到。
    const trail = { n: 12, dx: 5, dy: 0.5 };
    printStrand(game.createWisp(area.w - 2, area.h / 2, { angle: 3, speed: 3, task: true, trail }),
      trail.n, trail.dx, trail.dy);
    console.log('press', on ? 1 : 0);
    game.press(on);
    for (let i = 1; i <= steps; i++) {
      game.step(1 / 60);
      if (i % 10) continue;
      console.log('after', 10, game.wisps.length);
      for (const w of game.wisps) {
        const picks = [w.nodes[0], w.nodes[w.nodes.length >> 1], w.nodes[w.nodes.length - 1]];
        console.log('expect', w.nodes.length, w.dissolve, ...picks.flatMap(n => [n.x, n.y]));
      }
    }
  }
}
