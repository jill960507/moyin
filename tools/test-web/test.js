// 對原版和網頁版跑同一組操作。由 run.sh 呼叫，說明見 README.md。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { serve } = require('./serve.js');

// limit 是卷軸上限，defaults 是第一次打開時有幾件待辦（其中一件已完成）。
const PAGES = {
  原版: { file: 'reference/zen-ink-scroll.html', limit: 10, defaults: 6 },
  網頁版: { file: 'docs/index.html', limit: 30, defaults: 2 },
};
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
const pauseClock = async page => page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 5000)));

/** 新增 `count` 件待辦：功課 1、功課 2…… */
async function addTodos(page, count) {
  for (let i = 1; i <= count; i++) {
    await page.fill('#taskInput', `功課 ${i}`);
    await page.press('#taskInput', 'Enter');
  }
}

/** 每個測試都用全新的瀏覽器資料，互不影響。 */
const TESTS = {
  async 墨煙會自動滋生(page) {
    assert.equal(await text(page, 'nThought'), '5');
    await page.waitForFunction(() => Number(document.getElementById('nThought').textContent) >= 7);
  },
  async 長按收服所有墨煙和已完成的待辦(page, { limit, defaults }) {
    assert.equal(await text(page, 'count'), `${defaults} / ${limit}`);
    assert.equal(await text(page, 'doneCount'), '1');
    await press(page);
    await waitText(page, 'nThought', '0');
    await waitText(page, 'count', `${defaults - 1} / ${limit}`);
    assert.equal(await text(page, 'doneCount'), '0');
    assert.match(await text(page, 'toast'), /已將 1 件圓滿之事化煙收服/);
    // 待辦化成的墨煙不算進已收服。
    await page.waitForTimeout(500);
    const absorbed = Number(await text(page, 'nAbsorbed'));
    assert.ok(absorbed === 5 || absorbed === 6, `已收服 ${absorbed} 縷`);
    await page.mouse.up();
    await waitText(page, 'nThought', '1');
  },
  async 短按不會收走待辦(page, { limit, defaults }) {
    await press(page);
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(1200);
    assert.equal(await text(page, 'count'), `${defaults} / ${limit}`);
  },
  async 卷軸滿了就不能再加而且重新整理後還在(page, { limit, defaults }) {
    await addTodos(page, limit - defaults);
    assert.equal(await text(page, 'count'), `${limit} / ${limit}`);
    await addTodos(page, 1);
    assert.equal(await text(page, 'count'), `${limit} / ${limit}`);
    assert.equal(await page.locator('li.task').count(), limit);
    assert.ok((await text(page, 'toast')).includes(`最多容納 ${limit} 事`));
    await page.reload();
    assert.equal(await text(page, 'count'), `${limit} / ${limit}`);
    assert.equal(await page.locator('li.task').last().locator('.txt').textContent(), `功課 ${limit - defaults}`);
  },
  async 可以完成和刪除待辦(page, { limit, defaults }) {
    await page.locator('li.task .check').first().click();
    assert.equal(await text(page, 'doneCount'), '2');
    await page.locator('li.task').first().hover();
    await page.locator('li.task .del').first().click();
    assert.equal(await text(page, 'count'), `${defaults - 1} / ${limit}`);
    assert.equal(await text(page, 'doneCount'), '1');
  },
  async 視窗改變大小後仍能長按收服(page) {
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForTimeout(500);
    await press(page);
    await waitText(page, 'nThought', '0');
  },
  async 手機尺寸觸控長按(page, { limit, defaults }) {
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 200 }] });
    await waitText(page, 'nThought', '0');
    await waitText(page, 'count', `${defaults - 1} / ${limit}`);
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
  for (let i = 0; i < data.length; i += 4) if (data[i] < 60 && data[i+3] > 180) dark++;
  return dark / (data.length / 4);
});

/** 只測網頁版：手機版面的問題，以及原版沒有的功能。 */
const WEB_ONLY_TESTS = {
  async 預覽限制表單時仍能落筆和用Enter新增待辦(page) {
    const preview = new URL('sandbox-preview.html', page.url()).href;
    await page.route(preview, route => route.fulfill({
      contentType: 'text/html',
      body: '<iframe title="試玩" sandbox="allow-scripts allow-same-origin" src="index.html" style="width:100%;height:90vh;border:0"></iframe>',
    }));
    await page.goto(preview);
    const app = page.frameLocator('iframe');
    const input = app.getByRole('textbox', {name: '新增待辦事項'});
    const button = app.getByRole('button', {name: '落筆，新增待辦事項'});
    await app.locator('li.task').first().waitFor();
    await input.fill('滑鼠落筆測試');
    await button.click();
    assert.equal(await app.getByText('滑鼠落筆測試', {exact:true}).count(), 1);

    await input.fill('鍵盤落筆測試');
    await input.dispatchEvent('keydown', {key:'Enter', isComposing:true, bubbles:true, cancelable:true});
    assert.equal(await app.getByText('鍵盤落筆測試', {exact:true}).count(), 0);
    await input.press('Enter');
    assert.equal(await app.getByText('鍵盤落筆測試', {exact:true}).count(), 1);
    await page.reload();
    await app.getByText('鍵盤落筆測試', {exact:true}).waitFor();
    assert.equal(await app.getByText('滑鼠落筆測試', {exact:true}).count(), 1);
    assert.equal(await app.getByText('鍵盤落筆測試', {exact:true}).count(), 1);
  },
  async 切到背景時停止繪圖並在回來時恢復(page) {
    await page.waitForFunction(() => {
      const layer = document.querySelector('#incense');
      if (layer.hidden) return false;
      const {data} = layer.getContext('2d').getImageData(0, 0, layer.width, layer.height);
      return data.some((alpha, i) => i % 4 === 3 && alpha > 12);
    });
    const drawn = await page.evaluate(async () => {
      const html = document.querySelector('#ink');
      const ctx = html.getContext('2d');
      const drawImage = ctx.drawImage.bind(ctx);
      let frames = 0;
      ctx.drawImage = (...args) => { frames++; return drawImage(...args); };
      const visibility = async hidden => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
        document.dispatchEvent(new Event('visibilitychange'));
        frames = 0;
        for(let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
        return frames;
      };
      try { return [await visibility(true), await visibility(false)]; }
      finally { delete document.hidden; delete ctx.drawImage; }
    });
    assert.equal(drawn[0], 0, '背景不應重繪');
    assert.ok(drawn[1] > 0, '回到頁面後應恢復繪圖');
  },
  async 矮的手機畫面看得到墨心和至少三件待辦(page, { defaults }) {
    await addTodos(page, 3 - defaults);
    await page.waitForTimeout(2300);   // 等卷軸展開
    assert.ok(await heartPixels(page) > 0.2, '看不到墨心');
    const visible = await page.evaluate(() => {
      const list = document.getElementById('list').getBoundingClientRect();
      return [...document.querySelectorAll('li.task')]
        .map(li => li.getBoundingClientRect())
        .filter(item => item.top >= list.top - 1 && item.bottom <= list.bottom + 1).length;
    });
    assert.ok(visible >= 3, `只看得到 ${visible} 件待辦`);
  },
  async 縮放時版面晚一步更新也看得到墨心(page) {
    await page.setViewportSize({ width: 375, height: 1334 });
    await page.waitForTimeout(400);
    await page.setViewportSize({ width: 375, height: 593 });
    await page.waitForTimeout(800);
    assert.ok(await heartPixels(page) > 0.2, '看不到墨心');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => {
      const layer = document.querySelector('#incense');
      return layer.clientHeight === innerHeight &&
        layer.clientWidth === document.querySelector('#scroll').offsetLeft - 12;
    });
  },
  async 滑桿可以調整墨煙生成速度而且會記住(page) {
    assert.equal(await text(page, 'paceText'), '每 2.5 秒一縷');
    // 用真的觸控點最右端，確認滑桿沒有被畫布或卷軸蓋住。
    const box = await page.locator('#pace').boundingBox();
    await page.touchscreen.tap(box.x + box.width - 3, box.y + box.height / 2);
    assert.equal(await text(page, 'paceText'), '每 0.5 秒一縷');
    // 原本的速度 5 秒只會多 2 縷。
    await pauseClock(page);
    const before = Number(await text(page, 'nThought'));
    await page.clock.runFor(4000);
    assert.ok(Number(await text(page, 'nThought')) >= before + 5);
    await page.clock.resume();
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

/** 數虛擬時鐘每秒觸發幾格繪圖。同一次螢幕更新裡畫幾次都算一格。 */
async function drawnPerSecond(page, seconds) {
  await page.evaluate(() => {
    const ctx = document.getElementById('ink').getContext('2d');
    const draw = ctx.drawImage.bind(ctx);
    let last, frames = 0;
    ctx.drawImage = (...args) => {
      const now = performance.now();
      if (now !== last) frames++;
      last = now;
      return draw(...args);
    };
    window.finishDrawCount = () => { delete ctx.drawImage; return frames; };
  });
  await page.clock.runFor(seconds * 1000);
  return await page.evaluate(() => window.finishDrawCount()) / seconds;
}

/** 閒置 20 秒後變慢、墨煙變少，一操作就恢復。 */
WEB_ONLY_TESTS.閒置時省電而且一操作就恢復 = async page => {
  const count = async id => Number(await text(page, id));
  await pauseClock(page);
  await page.focus('#pace');
  await page.keyboard.press('End');
  await page.clock.runFor(17000);
  const crowded = await count('nThought');
  assert.ok(crowded >= 30, `還沒閒置就只有 ${crowded} 縷`);
  await page.clock.runFor(19000);
  assert.ok(await count('nThought') <= 33, '閒置後墨煙應逐漸減少');
  const resting = await drawnPerSecond(page, 2);
  assert.ok(resting > 20 && resting < 32, `閒置時每秒 ${resting} 格`);
  assert.equal(await count('nAbsorbed'), 0);
  await page.mouse.move(100, 100);
  const awake = await drawnPerSecond(page, 2);
  assert.ok(awake > resting * 1.4, `操作後每秒 ${awake} 格，閒置時 ${resting} 格`);
};

/** 測試環境只有軟體模擬的顯示卡，網頁平常會避開，這裡假裝它是真的。 */
async function pretendRealGpu(page) {
  await page.addInitScript(() => {
    const getParameter = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function(name) {
      const UNMASKED_RENDERER = 0x9246;
      return name === UNMASKED_RENDERER ? '測試用顯示卡' : getParameter.call(this, name);
    };
  });
  await page.reload();
}

/** `#incense` 現在用哪一種畫法，以及有沒有看得見的煙。要和繪圖在同一格讀，否則 WebGL 已清空。 */
const incenseLayer = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => {
  const layer = document.querySelector('#incense');
  const copy = new OffscreenCanvas(layer.width, layer.height).getContext('2d');
  copy.drawImage(layer, 0, 0);
  const { data } = copy.getImageData(0, 0, layer.width, layer.height);
  done({
    kind: layer.getContext('webgl2') ? '顯示卡' : '處理器',
    visible: !layer.hidden && data.some((alpha, i) => i % 4 === 3 && alpha > 12),
  });
})));

async function waitForIncense(page, kind) {
  let now;
  for (let i = 0; i < 100; i++) {
    now = await incenseLayer(page);
    if (now.kind === kind && now.visible) return;
    await page.waitForTimeout(50);
  }
  assert.fail(`應該看到${kind}畫的煙，實際是 ${JSON.stringify(now)}`);
}

WEB_ONLY_TESTS.沒有真的顯示卡時由處理器畫煙 = page => waitForIncense(page, '處理器');

WEB_ONLY_TESTS.顯示卡中斷時換成處理器畫而且恢復後換回來 = async page => {
  await pretendRealGpu(page);
  await waitForIncense(page, '顯示卡');
  await page.evaluate(() => {
    window.gpu = document.querySelector('#incense').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.gpu.loseContext();
  });
  await waitForIncense(page, '處理器');
  await page.evaluate(() => window.gpu.restoreContext());
  await waitForIncense(page, '顯示卡');
  assert.equal(await page.locator('#incense').count(), 1);
};

/** 同一個煙的狀態交給兩種畫法，飄動、長按、放開都要看起來一樣。 */
WEB_ONLY_TESTS.顯示卡和處理器畫的煙接近 = async page => {
  await pretendRealGpu(page);
  const errors = await page.evaluate(async () => {
    const { default: init, InkWorld } = await import('./pkg/ink_web.js');
    const { createIncenseDisplay } = await import('./js/incense-display.js');
    const { memory } = await init();
    const area = { w: 960, h: 600, cx: 480, cy: 300 };
    const world = InkWorld.incense(82, area.w, area.h, area.cx, area.cy);
    const host = document.createElement('div');
    const make = webgl => {
      const canvas = document.createElement('canvas');
      if (!webgl) canvas.getContext('2d');       // 先選 2D，就拿不到 WebGL
      host.append(canvas);
      return createIncenseDisplay(memory, world, canvas);
    };
    const paints = [make(true), make(false)];
    const other = document.createElement('canvas').getContext('2d');
    const opacity = canvas => {
      const copy = new OffscreenCanvas(640, 600).getContext('2d');
      copy.drawImage(canvas, 0, 0, 640, 600);
      return copy.getImageData(0, 0, 640, 600).data;
    };
    world.setSpawnInterval(0.5);
    const errors = {};
    for (let i = 1; i <= 600; i++) {
      world.setPressing(i > 400 && i <= 460);
      world.step(1 / 60);
      const name = { 400: '飄動', 440: '長按', 600: '放開' }[i];
      if (!name) continue;
      for (const paint of paints) paint(other, area, 1, 1, world.heartRadius(), world.gravity());
      const [gpu, cpu] = [...host.children].map(opacity);
      let mass = 0, delta = 0;
      for (let k = 3; k < cpu.length; k += 4) { mass += cpu[k]; delta += Math.abs(cpu[k] - gpu[k]); }
      errors[name] = mass > 0 ? delta / mass : Infinity;
    }
    if (!host.children[0].getContext('webgl2') || host.children[1].getContext('webgl2')) throw new Error('兩邊用了同一種畫法');
    return errors;
  });
  for (const [name, error] of Object.entries(errors)) assert.ok(error < 0.25, `${name}時透明度誤差 ${error}`);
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

const isInside = (page, nth) => page.waitForFunction(nth => {
  const list = document.getElementById('list').getBoundingClientRect();
  const item = [...document.querySelectorAll('li.task')].at(nth).getBoundingClientRect();
  return item.left >= list.left - 1 && item.right <= list.right + 1
      && item.top >= list.top - 1 && item.bottom <= list.bottom + 1;
}, nth);

/** 寬螢幕的項目是直書，後面的要捲到左邊才看得到。 */
WEB_ONLY_TESTS.直書寫滿時新項目看得到也捲得回去 = async (page, { limit, defaults }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(2300);
  await addTodos(page, limit - defaults - 1);
  await page.fill('#taskInput', '這一件的字數比較多會折成兩行才寫得完整件事情');
  await page.click('#addForm button');
  await isInside(page, -1);
  if (shots) await page.screenshot({ path: path.join(shots, '直書寫滿.png') });
  await page.locator('#list').hover();
  await page.mouse.wheel(0, -5000);
  await isInside(page, 0);
};

/** 手機是橫書，用手指滑動。 */
WEB_ONLY_TESTS.手機寫滿時新項目看得到也滑得回去 = async (page, { limit, defaults }) => {
  await page.waitForTimeout(2300);
  await addTodos(page, limit - defaults);
  await isInside(page, -1);
  if (shots) await page.screenshot({ path: path.join(shots, '手機寫滿.png') });
  const box = await page.locator('#list').boundingBox();
  const touch = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2, swipe = (type, y) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  for (let i = 0; i < 12; i++) {
    await swipe('touchStart', box.y + 10);
    for (let step = 1; step <= 6; step++) await swipe('touchMove', box.y + 10 + (box.height - 20) * step / 6);
    await swipe('touchEnd');
    await page.waitForTimeout(100);
  }
  await isInside(page, 0);
};

/** 三十件待辦會化成六十縷墨煙，要陸續飄出來。很快就放開時煙散得慢，最容易擠在一起。 */
WEB_ONLY_TESTS.寫滿又全部完成時一件件化煙不會擠在一起 = async (page, { limit, defaults }) => {
  await addTodos(page, limit - defaults);
  await page.evaluate(() => document.querySelectorAll('li.task:not(.done) .check').forEach(check => check.click()));
  assert.equal(await text(page, 'doneCount'), String(limit));
  await page.mouse.move(180, 150);
  await page.mouse.down();
  await page.waitForFunction(() => document.querySelector('li.out'));
  await page.mouse.up();
  // 過了原版全部放完的時間，還有幾件在等。中途改回未完成的那件要留下來。
  await page.waitForTimeout(limit * 130);
  assert.ok(Number(await text(page, 'doneCount')) > 0, '全部一口氣放完了');
  await page.evaluate(() => document.querySelector('li.task:last-child .check').click());
  await waitText(page, 'doneCount', '0');
  assert.equal(await text(page, 'count'), `1 / ${limit}`);
  await page.reload();
  assert.equal(await text(page, 'count'), `1 / ${limit}`);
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

async function open(browser, url, options, initScript, installClock = false) {
  const context = await browser.newContext(options);
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  if (installClock) await page.clock.install();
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
  for (const [name, { file }] of Object.entries(PAGES)) {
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

async function testIncenseReplay(browser, base) {
  const context = await browser.newContext(SHORT_PHONE);
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args);
      };
    });
    await page.goto(`${base}docs/perf.html`);
    await page.getByRole('link', { name: '線香墨煙與渲染效能對照' }).click();
    const replay = page.getByRole('button', { name: '重播 30 秒' });
    await replay.click();
    await page.getByRole('button', { name: '暫停', exact: true }).click();
    assert.ok(await page.getByRole('button', { name: '繼續', exact: true }).isVisible());
    assert.match(await text(page, 'status'), /自然飄動.*無法使用 WebGL2/);
    assert.ok(await page.locator('#mode option[value=renderers]').evaluate(option => option.disabled));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), SHORT_PHONE.viewport.width);
    const ink = await page.locator('#right').evaluate(canvas => {
      const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return data.some((value, index) => index % 4 === 3 && value > 20);
    });
    assert.ok(ink, '線香原型的畫布應該有煙');
    await page.selectOption('#mode', 'natural');
    assert.ok(await page.getByRole('button', { name: '重播 5 秒' }).isVisible());
    await page.getByRole('button', { name: '暫停', exact: true }).click();
    assert.equal(await text(page, 'right-title'), 'Rust 自然飄升');

    const delta = await page.evaluate(async () => {
      const { default: init, IncenseProfile } = await import('../pkg/ink_web.js');
      const { default: initFrozen, InkWorld, strandFields } = await import('./ink_web.js');
      const { strandReader } = await import('../js/smoke.js');
      const { drawIncense, resetIncense } = await import('./incense-reference.js?comparison');
      const { rustPaintSamples } = await import('./incense.js');
      const { Sprites } = await import('../js/sprites.js');
      const [current, frozen] = await Promise.all([init(), initFrozen()]);
      const world = InkWorld.crowded(82, 640, 600, 320, 300, 7);
      const read = strandReader(frozen.memory, world, strandFields());
      const profile = new IncenseProfile();
      const js = new Sprites(), rust = new Sprites();
      let max = 0;
      try {
        for (let frame = 0; frame < 300; frame++) {
          if ([0, 60, 180, 299].includes(frame)) {
            js.clear();
            rust.clear();
            drawIncense({ ctx: js }, read(), world.time());
            drawIncense({ ctx: rust }, read(), world.time(), rustPaintSamples.bind(null, current.memory, profile));
            const expected = js.data, actual = rust.data;
            if (!expected.length || expected.length !== actual.length) throw new Error('墨點數量不同');
            for (let i = 0; i < expected.length; i++){
              max = Math.max(max, Math.abs(expected[i] - actual[i]));
            }
          }
          world.step(1 / 60);
        }
        return max;
      } finally {
        profile.free();
        world.free();
        resetIncense();
      }
    });
    assert.ok(delta <= 0.0001, `Rust 與 JS 的墨點數值差距為 ${delta}`);

    await page.selectOption('#mode', 'motion');
    await page.getByRole('button', { name: '手動操作', exact: true }).click();
    await page.getByRole('button', { name: '按住引墨', exact: true }).focus();
    await page.keyboard.down('Space');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('手動操作 · 按住'));
    await page.keyboard.up('Space');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('手動操作 · 已放開'));
    await page.getByRole('button', { name: '回到固定重播' }).click();
    await page.getByRole('button', { name: '暫停', exact: true }).click();

    const absorbed = await page.evaluate(async () => {
      const { default: init } = await import('../pkg/ink_web.js');
      const { default: initFrozen, InkWorld, strandFields } = await import('./ink_web.js');
      const { strandReader } = await import('../js/smoke.js');
      const prototype = await import('./incense-reference.js?motion-comparison');
      const { rustMotion } = await import('./incense-motion.js');
      const { Sprites } = await import('../js/sprites.js');
      const [current, frozen] = await Promise.all([init(), initFrozen()]);
      const world = InkWorld.crowded(82, 640, 600, 320, 300, 7);
      const read = strandReader(frozen.memory, world, strandFields());
      const rust = rustMotion(current.memory);
      const left = new Sprites(), right = new Sprites();
      const checkpoints = [0, 330, 360, 600, 750, 800, 1000, 1120, 1320, 1650, 1800];
      rust.setSources(read());
      try {
        for(let frame = 0; frame <= 1800; frame++){
          if (checkpoints.includes(frame)) {
            left.clear();
            right.clear();
            prototype.drawIncense({ ctx: left }, read(), world.time());
            rust.draw(right, world.time());
            const js = left.data, wasm = right.data;
            if (js.length !== wasm.length || js.some((value, i) => !Number.isFinite(wasm[i]) || Math.abs(value - wasm[i]) > 0.001)) {
              throw new Error(`第 ${frame} 幀在吸入／釋放對照中不相符`);
            }
            if ((frame === 600 || frame === 1650) && wasm.length === 0){
              throw new Error('釋放後的煙或新生煙沒有畫出來');
            }
            if (frame === 1320 && wasm.length > 0) throw new Error('持續長按未完全收服');
          }
          const held = (frame >= 300 && frame < 360) || (frame >= 720 && frame < 780) ||
            (frame >= 960 && frame < 1320);
          world.setPressing(held);
          world.step(1 / 60);
          const strands = read();
          prototype.advance(strands, world.time(), held);
          rust.step(strands, world.time(), held);
        }
        return rust.absorbed();
      } finally {
        rust.free();
        world.free();
        prototype.resetIncense();
      }
    });
    assert.equal(absorbed, 8, '固定重播中的各縷煙只收服一次');
    await page.selectOption('#mode', 'optimized');
    assert.ok(await page.locator('#backend option[value=gpu]').evaluate(option => option.disabled));
    assert.equal(await text(page, 'right-title'), 'WASM 遮罩');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('100%'));
    await page.getByRole('button', { name: '暫停', exact: true }).click();
    const opacityError = await page.evaluate(() => {
      const opacity = id => {
        const canvas = document.getElementById(id);
        return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const before = opacity('left'), after = opacity('right');
      let mass = 0, delta = 0;
      for (let i = 3; i < before.length; i += 4){
        mass += before[i];
        delta += Math.abs(before[i] - after[i]);
      }
      return mass > 0 ? delta / mass : Infinity;
    });
    assert.ok(opacityError < 0.25, `WASM 遮罩與原畫法的透明度誤差 ${opacityError}`);
    await page.getByLabel('只看最佳化').check();
    assert.ok(await page.locator('#left').isHidden());
    await page.selectOption('#scale', '0.5');
    assert.ok(await page.getByRole('button', { name: '繼續', exact: true }).isVisible());
    assert.ok(await page.locator('#right').evaluate(canvas => {
      const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return canvas.width === 320 && data.some((alpha, i) => i % 4 === 3 && alpha > 20);
    }), '暫停時切換解析度也應該保留可見的煙');
    assert.equal(await page.evaluate(async () => {
      const { RasterResolution } = await import('../js/raster-resolution.js');
      const resolution = new RasterResolution();
      for (let i = 0; i < 16; i++) resolution.observe(40);
      if (resolution.scale !== 0.5) return resolution.scale;
      for (let i = 0; i < 180; i++) resolution.observe(16);
      return resolution.scale;
    }), 1);

  } finally { await context.close(); }
}

(async () => {
  const server = await serve();
  const { base } = server;
  const browser = await chromium.launch();
  let failed = 0;
  const clockTests = ['滑桿可以調整墨煙生成速度而且會記住', '閒置時省電而且一操作就恢復'];
  const run = async (version, name, test, options, initScript) => {
    let game;
    try {
      game = await open(browser, base + PAGES[version].file, options, initScript, clockTests.includes(name));
      await test(game.page, PAGES[version]);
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
    // 一次只跑幾個，全部同時跑會讓電腦太忙，量時間的測試就不準。
    const webOnly = Object.entries(WEB_ONLY_TESTS).filter(([name]) => !clockTests.includes(name));
    while (webOnly.length)
      await Promise.all(webOnly.splice(0, 3).map(([name, test]) =>
        run('網頁版', name, test, SHORT_PHONE, delayLayoutOnResize)));
    for (const name of clockTests) await run('網頁版', name, WEB_ONLY_TESTS[name], SHORT_PHONE, delayLayoutOnResize);
    for (const [name, test] of Object.entries(TESTS)) {
      // 原版和網頁版同時跑，省一半時間。
      const options = name.startsWith('手機') ? PHONE : DESKTOP;
      await Promise.all(Object.keys(PAGES).map(version => run(version, name, test, options)));
    }
  }
  try {
    await testIncenseReplay(browser, base);
    console.log('通過　線香墨煙對照頁可重播、暫停及在手機寬度顯示，Rust 與 JS 墨點相符，支援手動吸入與放開、WASM 降級繪製與解析度切換');
  } catch (err) {
    failed++;
    console.log(`失敗　線香墨煙對照頁\n${err.message}`);
  }
  if (perfOnly) await testPerf(browser, base);
  else if (shots) await takeShots(browser, base);
  await browser.close();
  server.close();
  console.log(failed ? `${failed} 個測試失敗` : '瀏覽器測試全部通過');
  process.exitCode = failed ? 1 : 0;
})();
