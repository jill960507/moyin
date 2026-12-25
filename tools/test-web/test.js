// 對原版和網頁版跑同一組操作。由 run.sh 呼叫，說明見 README.md。
'use strict';
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const PAGES = { 原版: 'reference/zen-ink-scroll.html', 網頁版: 'docs/index.html' };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
// iPhone SE 在 Claude app 裡看預覽時的大小。
const SHORT_PHONE = { viewport: { width: 375, height: 593 }, hasTouch: true, isMobile: true };
const PHONE = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true };

const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;

const text = (page, id) => page.textContent(`#${id}`);
const waitText = (page, id, value) =>
  page.waitForFunction(([id, value]) => document.getElementById(id).textContent === value, [id, value]);
const press = async page => { await page.mouse.move(200, 200); await page.mouse.down(); };

/** 每個測試都用全新的瀏覽器資料，互不影響。 */
const TESTS = {
  async 墨煙會自動滋生(page) {
    assert.equal(await text(page, 'nThought'), '5');
    await page.waitForFunction(() => Number(document.getElementById('nThought').textContent) >= 7);
  },
  async 長按收服所有墨煙和已完成的待辦(page) {
    assert.equal(await text(page, 'count'), '6 / 10');
    assert.equal(await text(page, 'doneCount'), '1');
    await press(page);
    await waitText(page, 'nThought', '0');
    await waitText(page, 'count', '5 / 10');
    assert.equal(await text(page, 'doneCount'), '0');
    assert.match(await text(page, 'toast'), /已將 1 件圓滿之事化煙收服/);
    // 待辦化成的墨煙不算進已收服。
    await page.waitForTimeout(500);
    const absorbed = Number(await text(page, 'nAbsorbed'));
    assert.ok(absorbed === 5 || absorbed === 6, `已收服 ${absorbed} 縷`);
    await page.mouse.up();
    await waitText(page, 'nThought', '1');
  },
  async 短按不會收走待辦(page) {
    await press(page);
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(1200);
    assert.equal(await text(page, 'count'), '6 / 10');
  },
  async 卷軸最多十筆而且重新整理後還在(page) {
    const add = async name => { await page.fill('#taskInput', name); await page.press('#taskInput', 'Enter'); };
    for (const name of ['七', '八', '九', '十']) await add(name);
    assert.equal(await text(page, 'count'), '10 / 10');
    await add('十一');
    assert.equal(await text(page, 'count'), '10 / 10');
    assert.equal(await page.locator('li.task').count(), 10);
    assert.match(await text(page, 'toast'), /最多容納 10 事/);
    await page.reload();
    assert.equal(await text(page, 'count'), '10 / 10');
    assert.equal(await page.locator('li.task').last().locator('.txt').textContent(), '十');
  },
  async 可以完成和刪除待辦(page) {
    await page.locator('li.task .check').first().click();
    assert.equal(await text(page, 'doneCount'), '2');
    await page.locator('li.task').first().hover();
    await page.locator('li.task .del').first().click();
    assert.equal(await text(page, 'count'), '5 / 10');
    assert.equal(await text(page, 'doneCount'), '1');
  },
  async 視窗改變大小後仍能長按收服(page) {
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForTimeout(500);
    await press(page);
    await waitText(page, 'nThought', '0');
  },
  async 手機尺寸觸控長按(page) {
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 200 }] });
    await waitText(page, 'nThought', '0');
    await waitText(page, 'count', '5 / 10');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitText(page, 'nThought', '1');
  },
};

/** 墨心附近有多少接近黑色的點。太極有一半是黑的，看不到墨心時會接近 0。 */
const heartPixels = page => page.evaluate(() => {
  const canvas = document.getElementById('ink'), k = canvas.width / canvas.clientWidth;
  const top = document.getElementById('scroll').offsetTop;
  const cx = canvas.clientWidth / 2, cy = (top - 6) * 0.54;
  const { data } = canvas.getContext('2d').getImageData((cx - 30) * k, (cy - 30) * k, 60 * k, 60 * k);
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] < 60) dark++;
  return dark / (data.length / 4);
});

/** 只測網頁版：手機版面的問題，以及原版沒有的功能。 */
const WEB_ONLY_TESTS = {
  async 矮的手機畫面看得到墨心和至少三件待辦(page) {
    await page.waitForTimeout(2300);   // 等卷軸展開
    assert.ok(await heartPixels(page) > 0.2, '看不到墨心');
    const visible = await page.evaluate(() => {
      const list = document.getElementById('list').getBoundingClientRect();
      return [...document.querySelectorAll('li.task')]
        .filter(li => li.getBoundingClientRect().bottom <= list.bottom + 1).length;
    });
    assert.ok(visible >= 3, `只看得到 ${visible} 件待辦`);
  },
  async 縮放時版面晚一步更新也看得到墨心(page) {
    await page.setViewportSize({ width: 375, height: 1334 });
    await page.waitForTimeout(400);
    await page.setViewportSize({ width: 375, height: 593 });
    await page.waitForTimeout(800);
    assert.ok(await heartPixels(page) > 0.2, '看不到墨心');
  },
  async 滑桿可以調整墨煙生成速度而且會記住(page) {
    assert.equal(await text(page, 'paceText'), '每 2.5 秒一縷');
    // 用真的觸控點最右端，確認滑桿沒有被畫布或卷軸蓋住。
    const box = await page.locator('#pace').boundingBox();
    await page.touchscreen.tap(box.x + box.width - 3, box.y + box.height / 2);
    assert.equal(await text(page, 'paceText'), '每 0.5 秒一縷');
    // 原本的速度 5 秒只會多 2 縷。
    const before = Number(await text(page, 'nThought'));
    await page.waitForFunction(n => Number(document.getElementById('nThought').textContent) >= n,
      before + 5, { timeout: 5000 });
    await page.reload();
    assert.equal(await page.inputValue('#pace'), '8');
    await page.waitForFunction(() => document.getElementById('paceText').textContent === '每 0.5 秒一縷');
    await page.focus('#pace');
    await page.keyboard.press('Home');
    assert.equal(await text(page, 'paceText'), '每 10 秒一縷');
    // 文字長短改變時，滑桿不能在手指底下移動。
    // 瀏覽器排版的小數會有不到 0.1 像素的差異，看不出來。
    const moved = Math.abs((await page.locator('#pace').boundingBox()).x - box.x);
    assert.ok(moved < 0.5, `滑桿移動了 ${moved} 像素`);
  },
};

/** 數 `seconds` 秒內畫了幾格，換算成每秒幾格。同一次螢幕更新裡畫幾次都算一格。 */
const drawnPerSecond = (page, seconds) => page.evaluate(async seconds => {
  const proto = CanvasRenderingContext2D.prototype, original = proto.drawImage;
  let drawn = false, frames = 0;
  proto.drawImage = function (...args) {
    if (this.canvas.id === 'ink') drawn = true;
    return original.apply(this, args);
  };
  const start = performance.now();
  while (performance.now() - start < seconds * 1000) {
    await new Promise(requestAnimationFrame);
    if (drawn) frames++;
    drawn = false;
  }
  proto.drawImage = original;
  return frames / seconds;
}, seconds);

/** 閒置 20 秒後變慢、墨煙變少，一操作就恢復。 */
WEB_ONLY_TESTS.閒置時省電而且一操作就恢復 = async page => {
  const count = async id => Number(await text(page, id));
  await page.focus('#pace');
  await page.keyboard.press('End');
  await page.waitForTimeout(17000);
  const crowded = await count('nThought');
  assert.ok(crowded >= 30, `還沒閒置就只有 ${crowded} 縷`);
  await page.waitForFunction(() => Number(document.getElementById('nThought').textContent) <= 33);
  const resting = await drawnPerSecond(page, 2);
  assert.ok(resting > 20 && resting < 32, `閒置時每秒 ${resting} 格`);
  assert.equal(await count('nAbsorbed'), 0);
  await page.mouse.move(100, 100);
  const awake = await drawnPerSecond(page, 2);
  assert.ok(awake > resting * 1.4, `操作後每秒 ${awake} 格，閒置時 ${resting} 格`);
};

/** 墨心圖和題字是 brush.js 算出來的，確認有描上去，而且文字還讀得到。 */
WEB_ONLY_TESTS.題字描成筆墨後文字還在 = async page => {
  await page.waitForSelector('.title h1.inked canvas');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(1500);
  for (const [selector, words] of [['.title h1', '靜心墨引'], ['.inner h2', '修行卷']]) {
    assert.equal(await page.textContent(selector), words);
    assert.equal(await page.locator(`${selector} canvas`).count(), 1);
    const ink = await page.evaluate(selector => {
      const canvas = document.querySelector(`${selector} canvas`);
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 60) dark++;      // 淡墨很淺，有墨就算
      return dark / (data.length / 4);
    }, selector);
    assert.ok(ink > 0.02, `${selector} 只有 ${ink} 的墨`);
  }
};

/** 寬螢幕的項目是直書，第十筆要捲到左邊才看得到。 */
WEB_ONLY_TESTS.直書時新項目看得到也捲得回去 = async page => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(2300);
  for (const name of ['七', '八', '九', '這一件的字數比較多會折成兩行才寫得完整件事情']) {
    await page.fill('#taskInput', name);
    await page.click('#addForm button');
  }
  const inside = nth => page.waitForFunction(nth => {
    const list = document.getElementById('list').getBoundingClientRect();
    const item = [...document.querySelectorAll('li.task')].at(nth).getBoundingClientRect();
    return item.left >= list.left - 1 && item.right <= list.right + 1 && item.bottom <= list.bottom + 1;
  }, nth);
  await inside(-1);
  if (shots) await page.screenshot({ path: path.join(shots, '直書十筆.png') });
  await page.locator('#list').hover();
  await page.mouse.wheel(0, -2000);
  await inside(0);
};

/** 模擬 resize 事件發生時，卷軸的位置還是舊的。 */
function delayLayoutOnResize() {
  let rect = null, top = 0, stale = false;
  const proto = Element.prototype, original = proto.getBoundingClientRect;
  const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop');
  proto.getBoundingClientRect = function () {
    return this.id === 'scroll' && stale ? rect : original.call(this);
  };
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    get() { return this.id === 'scroll' && stale ? top : offset.get.call(this); },
  });
  setInterval(() => {
    const el = document.getElementById('scroll');
    if (el && !stale) { rect = original.call(el); top = offset.get.call(el); }
  }, 50);
  window.addEventListener('resize', () => { stale = true; }, true);
  // 這個計時器排在頁面自己的 resize 處理之後，才恢復正確的位置。
  window.addEventListener('resize', () => setTimeout(() => { stale = false; }), true);
}

async function open(browser, url, options, initScript) {
  const context = await browser.newContext(options);
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('nThought')?.textContent !== '0');
  return { page, errors, close: () => context.close() };
}

/** 兩版在同樣的時間點各拍一張：開場、長按中。 */
async function takeShots(browser, base) {
  fs.mkdirSync(shots, { recursive: true });
  for (const [name, file] of Object.entries(PAGES)) {
    for (const [size, options] of Object.entries({ 桌面: DESKTOP, 手機: PHONE })) {
      const { page, close } = await open(browser, base + file, options);
      await page.waitForTimeout(3500);
      await page.screenshot({ path: path.join(shots, `${name}-${size}-飄動.png`) });
      await press(page);
      await page.waitForTimeout(1600);
      await page.screenshot({ path: path.join(shots, `${name}-${size}-長按.png`) });
      await close();
    }
  }
}

/** 同一批墨煙分別用原版和網頁版的畫法各畫一次，回傳差多少。 */
const compareLook = page => page.evaluate(async () => {
  const { createOriginal } = await import('./pkg/original.js');
  const { drawSmoke } = await import('./js/smoke.js');
  const W = 900, H = 600, DT = 1 / 60, STEPS = 400, PAPER = 245;
  const context = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
  const sctx = context(W / 2, H / 2);
  const area = { x: 0, y: 0, w: W, h: H, cx: W / 2, cy: H / 2, R: 63 };
  const before = { ctx: context(W, H), smoke: sctx.canvas, sctx, W, H, DPR: 1, area };
  const after = { ctx: context(W, H), W, H };
  const game = createOriginal(before);
  for (let i = 0; i < 12; i++) game.spawnRandom();
  for (let i = 0; i < STEPS; i++) game.step(DT);
  const strands = game.wisps.map(w => ({
    nodes: Float32Array.from(w.nodes.flatMap(({ x, y }) => [x, y])), n: w.nodes.length,
    phase: w.seed, width: w.base, dissolve: w.dissolve, vis: w.born * (1 - w.dissolve) ** 1.4,
    r: w.ink[0], g: w.ink[1], b: w.ink[2],
  }));
  for (const { ctx } of [before, after]) { ctx.fillStyle = `rgb(${PAPER},${PAPER},${PAPER})`; ctx.fillRect(0, 0, W, H); }
  game.draw();
  drawSmoke(after, strands, STEPS * DT);
  const [a, b] = [before, after].map(({ ctx }) => ctx.getImageData(0, 0, W, H).data);
  let difference = 0, inkBefore = 0, inkAfter = 0;
  for (let i = 0; i < a.length; i += 4) {
    difference += Math.abs(a[i] - b[i]); inkBefore += PAPER - a[i]; inkAfter += PAPER - b[i];
  }
  return { difference: difference / inkBefore, ink: inkAfter / inkBefore };
});

async function testLook(browser, base) {
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  await page.goto(`${base}docs/perf.html`);
  const { difference, ink } = await compareLook(page);
  await context.close();
  const percent = x => `${(x * 100).toFixed(1)}%`;
  const detail = `每一點的濃淡差 ${percent(difference)}，總墨量是原版的 ${percent(ink)}`;
  assert.ok(difference < 0.12 && Math.abs(ink - 1) < 0.08, detail);
  return detail;
}

async function testPerf(browser, base) {
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  await page.goto(`${base}docs/perf.html`);
  await page.click('#run');
  await page.waitForFunction(() => !document.getElementById('run').disabled, null, { timeout: 180000 });
  assert.ok(await page.isVisible('#result'), await text(page, 'progress'));
  console.log(await page.locator('#rows tr').allInnerTexts());
  if (shots) await page.screenshot({ path: path.join(shots, '效能頁.png') });
  await context.close();
}

(async () => {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  let failed = 0;
  const run = async (version, name, test, options, initScript) => {
    let game;
    try {
      game = await open(browser, base + PAGES[version], options, initScript);
      await test(game.page);
      assert.deepEqual(game.errors, []);
      console.log(`通過　${version}　${name}`);
    } catch (err) {
      failed++;
      console.log(`失敗　${version}　${name}\n${err.message}`);
    }
    await game?.close();
  };
  const perfOnly = args.includes('--perf');
  if (!perfOnly) {
    try {
      console.log(`通過　暈染和原版接近（${await testLook(browser, base)}）`);
    } catch (err) {
      failed++;
      console.log(`失敗　暈染和原版接近\n${err.message}`);
    }
    await Promise.all(Object.entries(WEB_ONLY_TESTS).map(([name, test]) =>
      run('網頁版', name, test, SHORT_PHONE, delayLayoutOnResize)));
    for (const [name, test] of Object.entries(TESTS)) {
      // 原版和網頁版同時跑，省一半時間。
      const options = name.startsWith('手機') ? PHONE : DESKTOP;
      await Promise.all(Object.keys(PAGES).map(version => run(version, name, test, options)));
    }
  }
  if (perfOnly) await testPerf(browser, base);
  else if (shots) await takeShots(browser, base);
  await browser.close();
  server.close();
  console.log(failed ? `${failed} 個測試失敗` : '瀏覽器測試全部通過');
  process.exitCode = failed ? 1 : 0;
})();
