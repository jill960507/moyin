// 測試用的靜態網頁伺服器，根目錄是整個 repo。
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };

/** 讀 repo 裡的檔案；沒有就回傳 null。 */
function readFile(url) {
  const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(url, 'http://x').pathname)));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return null;
  return { body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' };
}

/** 開一個伺服器，回傳 `{base, close}`，base 是網址開頭，結尾有斜線。 */
async function serve() {
  const server = http.createServer((req, res) => {
    const file = readFile(req.url);
    if (!file) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', file.contentType);
    res.end(file.body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { base: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

module.exports = { ROOT, readFile, serve };
