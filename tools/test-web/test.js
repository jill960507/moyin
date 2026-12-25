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

async function open(browser, url, options) {
  const context = await browser.newContext(options);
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
  const perfOnly = args.includes('--perf');
  for (const [name, test] of Object.entries(perfOnly ? {} : TESTS)) {
    // 原版和網頁版同時跑，省一半時間。
    await Promise.all(Object.entries(PAGES).map(async ([version, file]) => {
      let game;
      try {
        game = await open(browser, base + file, name.startsWith('手機') ? PHONE : DESKTOP);
        await test(game.page);
        assert.deepEqual(game.errors, []);
        console.log(`通過　${version}　${name}`);
      } catch (err) {
        failed++;
        console.log(`失敗　${version}　${name}\n${err.message}`);
      }
      await game?.close();
    }));
  }
  if (perfOnly) await testPerf(browser, base);
  else if (shots) await takeShots(browser, base);
  await browser.close();
  server.close();
  console.log(failed ? `${failed} 個測試失敗` : '瀏覽器測試全部通過');
  process.exitCode = failed ? 1 : 0;
})();
