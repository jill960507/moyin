// 用真的瀏覽器和真的後端測同步。由 run.sh 呼叫，說明見 README.md。
'use strict';
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const { ROOT, readFile, serve } = require('./serve.js');

const DEFAULTS = ['整理書案，物歸其位', '飲水一盞，潤身靜心'];
const LIMIT = 30;

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

/** 一個可以開關的後端。資料庫檔在暫存資料夾，關掉再開資料還在。 */
class Backend {
  constructor(port, dir, origin) { Object.assign(this, { port, dir, origin, db: 'moyin.db' }); }
  async start() {
    const target = process.env.CARGO_TARGET_DIR || path.join(ROOT, 'target');
    this.process = spawn(path.join(target, 'debug/scroll-api'), [], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        ...process.env, MOYIN_ADDR: `127.0.0.1:${this.port}`,
        MOYIN_DB: path.join(this.dir, this.db), MOYIN_ORIGINS: this.origin,
      },
    });
    await new Promise((resolve, reject) => {
      this.process.stdout.once('data', resolve);
      this.process.once('error', reject);
      this.process.once('exit', code => reject(new Error(`後端沒有啟動：${code}`)));
    });
  }
  async stop() {
    if (!this.process) return;
    const ended = new Promise(resolve => this.process.once('exit', resolve));
    this.process.kill();
    await ended;
    this.process = null;
  }
  async todos() { return (await fetch(`http://127.0.0.1:${this.port}/todos`)).json(); }
}

const listed = page => page.locator('li.task:not(.out) .txt').allTextContents();
const waitTodos = (page, expected) => page.waitForFunction(expected => {
  const texts = [...document.querySelectorAll('li.task:not(.out) .txt')].map(el => el.textContent);
  return JSON.stringify(texts) === expected;
}, JSON.stringify(expected)).catch(async () => assert.deepEqual(await listed(page), expected));
const waitSynced = (page, synced) =>
  page.waitForFunction(synced => document.getElementById('synced').hidden === !synced, synced);
const item = (page, text) => page.locator('li.task:not(.out)', { hasText: text });
/** 模擬使用者切回這一頁，斷線後會立刻重試。 */
const comeBack = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));

async function add(page, ...texts) {
  for (const text of texts) {
    await page.fill('#taskInput', text);
    await page.press('#taskInput', 'Enter');
  }
}
async function remove(page, text) {
  await item(page, text).hover();
  await item(page, text).locator('.del').click();
}

/** 每個測試拿到 `open(設定)`，每次呼叫都像一台新的裝置，localStorage 各自獨立。 */
const TESTS = {
  async 沒有後端時照常能用而且不會一直連線({ open }) {
    const page = await open();
    await add(page, '抄寫心經');
    await page.waitForTimeout(1500);
    assert.equal(page.attempts.length, 1);
    assert.ok(!await page.isVisible('#synced'));
    assert.ok(!await page.locator('#toast.show').count());
    await page.reload();
    await waitTodos(page, [...DEFAULTS, '抄寫心經']);
  },
  async 放在網路上的版本完全不連本機({ open, backend }) {
    await backend.start();
    const page = await open({ url: 'https://moyin.example/docs/index.html' });
    await add(page, '抄寫心經');
    await comeBack(page);
    await page.waitForTimeout(1000);
    assert.equal(page.attempts.length, 0);
    await waitTodos(page, [...DEFAULTS, '抄寫心經']);
  },
  async 兩台裝置互相同步新增完成和刪除({ open, backend }) {
    await backend.start();
    const a = await open(), b = await open();
    await waitSynced(a, true);
    await waitSynced(b, true);
    await waitTodos(b, DEFAULTS);
    await add(a, '抄寫心經', '泡一壺茶');
    await item(a, DEFAULTS[0]).locator('.check').click();
    await remove(a, DEFAULTS[1]);
    await a.waitForTimeout(800);
    await b.reload();
    await waitTodos(b, [DEFAULTS[0], '抄寫心經', '泡一壺茶']);
    assert.equal(await b.textContent('#doneCount'), '1');
    // 收服也是刪除。
    await b.mouse.move(200, 200);
    await b.mouse.down();
    await waitTodos(b, ['抄寫心經', '泡一壺茶']);
    await b.mouse.up();
    await b.waitForTimeout(800);
    await comeBack(a);
    await waitTodos(a, ['抄寫心經', '泡一壺茶']);
  },
  async 後端關掉再打開會重新接上並合併({ open, backend }) {
    await backend.start();
    const a = await open(), b = await open();
    await waitSynced(a, true);
    await waitSynced(b, true);
    await backend.stop();
    await add(a, '甲');
    await remove(a, DEFAULTS[0]);
    await add(b, '乙');
    await waitSynced(a, false);
    await a.reload();
    await waitTodos(a, [DEFAULTS[1], '甲']);
    assert.ok(!await a.locator('#toast.show').count());
    await backend.start();
    for (const page of [a, b, a]) { await comeBack(page); await waitSynced(page, true); await page.waitForTimeout(300); }
    for (const page of [a, b]) await waitTodos(page, [DEFAULTS[1], '甲', '乙']);
    assert.deepEqual((await backend.todos()).map(todo => todo.text), [DEFAULTS[1], '甲', '乙']);
  },
  async 換了資料庫不會清掉網頁上的待辦({ open, backend }) {
    await backend.start();
    const page = await open();
    await add(page, '甲');
    await waitSynced(page, true);
    await page.waitForTimeout(800);
    await backend.stop();
    backend.db = 'another.db';
    await backend.start();
    await page.reload();
    await waitSynced(page, true);
    await waitTodos(page, [...DEFAULTS, '甲']);
    assert.equal((await backend.todos()).length, 3);
  },
  async 合併後放不下的留在原本的裝置({ open, backend }) {
    const a = await open(), b = await open();
    await add(a, ...Array.from({ length: LIMIT - 2 }, (_, i) => `甲 ${i}`));
    await add(b, '乙 1', '乙 2');
    await backend.start();
    await comeBack(a);
    await waitSynced(a, true);
    await comeBack(b);
    await waitSynced(b, true);
    assert.match(await b.textContent('#toast'), /有 2 件先留在這裡/);
    assert.equal((await listed(b)).length, LIMIT + 2);
    await b.reload();
    await waitSynced(b, true);
    assert.equal((await listed(b)).length, LIMIT + 2);
    // 空出位置後補上。
    await remove(b, DEFAULTS[0]);
    await remove(b, DEFAULTS[1]);
    await b.waitForTimeout(800);
    await comeBack(a);
    await a.waitForFunction(() => document.getElementById('list').textContent.includes('乙 2'));
    assert.deepEqual((await listed(a)).length, LIMIT);
  },
  async 同一個瀏覽器的兩個分頁不會互相蓋掉({ open }) {
    const a = await open(), b = await open({ sameBrowser: a });
    await add(a, '甲');
    await waitTodos(b, [...DEFAULTS, '甲']);
    await comeBack(b);
    await add(b, '乙');
    await remove(b, DEFAULTS[0]);
    await waitTodos(a, [DEFAULTS[1], '甲', '乙']);
    await comeBack(a);
    await a.reload();
    await waitTodos(a, [DEFAULTS[1], '甲', '乙']);
  },
  async 原版格式的待辦會帶過來({ open, backend }) {
    await backend.start();
    const old = [{ id: 'mk1abc', text: '舊的功課', done: true }, { id: 'mk1abd', text: '另一件', done: false }];
    const page = await open({ storage: { 'zen-ink-scroll-tasks-v1': JSON.stringify(old) } });
    await waitSynced(page, true);
    await waitTodos(page, ['舊的功課', '另一件']);
    assert.deepEqual((await backend.todos()).map(({ text, done }) => [text, done]), [['舊的功課', true], ['另一件', false]]);
  },
};

(async () => {
  const server = await serve();
  const browser = await chromium.launch();
  let failed = 0;
  const run = async ([name, test]) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moyin-'));
    const backend = new Backend(await freePort(), dir, new URL(server.base).origin);
    const contexts = [], errors = [];
    const open = async ({ url = `${server.base}docs/index.html?port=${backend.port}`, storage = {}, sameBrowser } = {}) => {
      const context = sameBrowser?.context() ?? await browser.newContext({ viewport: { width: 1280, height: 800 } });
      contexts.push(context);
      await context.route('https://moyin.example/**', route => {
        const file = readFile(route.request().url());
        return file ? route.fulfill(file) : route.fulfill({ status: 404 });
      });
      await context.addInitScript(storage => {
        for (const [key, value] of Object.entries(storage)) localStorage.getItem(key) ?? localStorage.setItem(key, value);
      }, storage);
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.attempts = [];   // 連到後端的請求
      page.on('request', request => { if (request.url().endsWith('/sync')) page.attempts.push(request.url()); });
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('nThought').textContent !== '0');
      return page;
    };
    try {
      await test({ open, backend });
      assert.deepEqual(errors, []);
      console.log(`通過　同步　${name}`);
    } catch (err) {
      failed++;
      console.log(`失敗　同步　${name}\n${err.message}`);
    }
    for (const context of contexts) await context.close();
    await backend.stop();
    fs.rmSync(dir, { recursive: true });
  };
  const tests = Object.entries(TESTS);
  while (tests.length) await Promise.all(tests.splice(0, 2).map(run));
  await browser.close();
  server.close();
  console.log(failed ? `${failed} 個同步測試失敗` : '同步測試全部通過');
  process.exitCode = failed ? 1 : 0;
})();
