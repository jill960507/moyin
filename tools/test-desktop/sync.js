// 桌面版、網頁版和後端一起執行的測試。由 sync.sh 呼叫。
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { chromium } = require('playwright');
const { Backend, freePort } = require('../test-web/backend.js');
const { ROOT, serve } = require('../test-web/serve.js');

const DEFAULTS = ['整理書案，物歸其位', '飲水一盞，潤身靜心'];
const WAIT_MS = 25000;   // 桌面版每 10 秒同步一次，多留一點時間

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const xdo = (...args) => execFileSync('xdotool', args.map(String), { encoding: 'utf8' }).trim();
const windows = () => { try { return xdo('search', '--name', '靜心墨引').split('\n'); } catch { return []; } };

/** 一直試到 `check` 不再丟出錯誤。 */
async function until(check) {
  for (const end = Date.now() + WAIT_MS; ; await sleep(100)) {
    try { return await check(); } catch (err) { if (Date.now() > end) throw err; }
  }
}

/** 桌面版的一個視窗。 */
class Desktop {
  constructor(file, port) { Object.assign(this, { file, port }); }
  async open() {
    const before = windows();
    const target = process.env.CARGO_TARGET_DIR || path.join(ROOT, 'target');
    this.process = spawn(path.join(target, 'release/ink-desktop'), [], {
      stdio: ['ignore', 'inherit', 'inherit'],
      // 故意設一個壞的代理伺服器，確認待辦不會送過去。
      env: { ...process.env, MOYIN_TODOS: this.file, MOYIN_ADDR: `127.0.0.1:${this.port}`, HTTP_PROXY: 'http://127.0.0.1:9', http_proxy: 'http://127.0.0.1:9', NO_PROXY: '', no_proxy: '' },
    });
    this.window = await until(() => {
      const added = windows().find(id => !before.includes(id));
      assert.ok(added, '視窗沒有打開');
      return added;
    });
    await sleep(1000);
  }
  close() { this.process.kill(); }
  // 沒有視窗管理員，操作前要自己把視窗移到最前面並取得鍵盤焦點。
  focus() { xdo('windowmove', this.window, 0, 0, 'windowraise', this.window, 'windowfocus', this.window, 'sleep', 0.3); }
  add(text) { this.focus(); xdo('type', '--delay', 200, text); xdo('sleep', 0.2, 'key', 'Return', 'sleep', 0.3); }
  /** 點第幾列（從 0 開始）。座標對應 src/layout.rs 在 1120×720 時的位置，每筆都只有一行。 */
  click(row, x) { this.focus(); xdo('mousemove', x, 143 + row * 38, 'sleep', 0.1, 'mousedown', 1, 'sleep', 0.15, 'mouseup', 1, 'sleep', 0.3); }
  toggle(row) { this.click(row, 900); }
  remove(row) { this.click(row, 1060); }
  todos() { return JSON.parse(fs.readFileSync(this.file, 'utf8')).todos; }
  shot(file) { this.focus(); execFileSync('import', ['-window', 'root', file]); }
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moyin-'));
  const shots = process.argv[2] || dir;
  fs.mkdirSync(shots, { recursive: true });
  const server = await serve();
  const backend = new Backend(await freePort(), dir, new URL(server.base).origin);
  const desktop = new Desktop(path.join(dir, 'todos.json'), backend.port);
  const second = new Desktop(desktop.file, backend.port);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 }, deviceScaleFactor: 2 });

  /** 模擬使用者切回網頁，會立刻同步一次。 */
  const comeBack = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const add = async text => { await page.fill('#taskInput', text); await page.press('#taskInput', 'Enter'); };
  const item = text => page.locator('li.task:not(.out)', { hasText: text });
  const onPage = () => page.$$eval('li.task:not(.out)', items => items.map(li =>
    [li.querySelector('.txt').textContent, li.classList.contains('done')]));
  const inFile = todos => todos.map(({ text, done }) => [text, done]);
  /** 網頁、桌面版的檔案和後端都要是 `expected`：[文字, 完成了沒]。 */
  const everywhere = (step, expected) => until(async () => {
    await comeBack();
    assert.deepEqual(inFile(desktop.todos()), expected);
    assert.deepEqual(await onPage(), expected);
    assert.deepEqual(inFile(await backend.todos()), expected);
  }).then(() => console.log(`通過　${step}`));
  const shoot = async name => {
    await sleep(500);
    await page.screenshot({ path: path.join(shots, `${name}-web.png`) });
    desktop.shot(path.join(shots, `${name}-desktop.png`));
  };

  try {
    await backend.start();
    await desktop.open();
    await page.goto(`${server.base}docs/index.html?port=${backend.port}`);
    await page.waitForSelector('#synced:not([hidden])');

    const [first, water] = [[DEFAULTS[0], false], [DEFAULTS[1], true]];
    await add('網頁寫的');
    await everywhere('網頁新增，桌面版拿到', [first, water, ['網頁寫的', false]]);
    // 點得到第三列，代表畫面上真的有這一筆。
    await sleep(1000);
    desktop.toggle(2);
    await everywhere('桌面版完成網頁寫的那一筆', [first, water, ['網頁寫的', true]]);
    desktop.add('桌面寫的');
    await everywhere('桌面版新增，網頁拿到', [first, water, ['網頁寫的', true], ['桌面寫的', false]]);
    await shoot('1-synced');
    await item(DEFAULTS[1]).hover();
    await item(DEFAULTS[1]).locator('.del').click();
    await everywhere('網頁刪除，桌面版跟著刪', [first, ['網頁寫的', true], ['桌面寫的', false]]);

    await backend.stop();
    await add('網頁離線寫的');
    desktop.add('桌面離線寫的');
    await sleep(1000);
    desktop.remove(0);
    assert.deepEqual(inFile(desktop.todos()), [['網頁寫的', true], ['桌面寫的', false], ['桌面離線寫的', false]]);
    assert.equal((await onPage()).length, 4);
    await page.waitForSelector('#synced', { state: 'hidden' });
    await shoot('2-offline');
    console.log('通過　後端關掉，兩邊都還能用');
    await backend.start();
    const merged = [['網頁寫的', true], ['桌面寫的', false], ['網頁離線寫的', false], ['桌面離線寫的', false]];
    await everywhere('後端重開，兩邊自己接上並合併', merged);
    await sleep(1000);
    await shoot('3-reconnected');

    // 中文鍵盤輸入已在前面的情境檢查。多視窗情境用 ASCII，
    // 避免 xdotool 暫時改寫 X11 鍵位時干擾同步測試。
    await second.open();
    const leftText = 'First window';
    const rightText = 'Second window';
    desktop.add(leftText);
    second.add(rightText);
    await add('同時在網頁寫的');
    second.toggle(1);
    await until(async () => {
      await comeBack();
      const texts = desktop.todos().map(todo => todo.text);
      assert.deepEqual(texts.slice(0, 4), merged.map(([text]) => text));
      assert.deepEqual(texts.slice(4).sort(), [rightText, '同時在網頁寫的', leftText].sort());
      assert.ok(desktop.todos()[1].done);
      assert.deepEqual(await backend.todos(), desktop.todos());
      assert.deepEqual(await onPage(), inFile(desktop.todos()));
    });
    console.log('通過　同時開兩個視窗，加上網頁，都沒有弄丟');
    for (const { process } of [desktop, second]) assert.equal(process.exitCode, null, '桌面版中途關閉了');
    console.log(`全部通過，截圖在 ${shots}`);
  } finally {
    desktop.close();
    if (second.process) second.close();
    await browser.close();
    await backend.stop();
    server.close();
    if (shots !== dir) fs.rmSync(dir, { recursive: true });
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
