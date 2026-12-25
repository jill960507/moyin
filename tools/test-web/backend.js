// 測試用：啟動和關閉真的卷軸後端。
'use strict';
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT } = require('./serve.js');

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

module.exports = { Backend, freePort };
