// 和本機的卷軸後端同步待辦（原版沒有）。怎麼合併由 Rust 的 scroll-types 決定，規則見 docs/sync.md。
// 後端沒開時什麼都不顯示，待辦照常存在瀏覽器裡。

import { prepareSync, receiveSync } from '../pkg/ink_web.js';

const DEFAULT_PORT = 3000;
const AFTER_CHANGE_MS = 300;        // 改了待辦後多久送出，連續的動作會合成一次
const POLL_MS = 30000;              // 連上後多久看一次別的裝置有沒有改變
const MAX_RETRY_MS = 10*60000;      // 斷線後越試越慢，最久隔這麼久
const TIMEOUT_MS = 5000;

/**
 * 後端網址；不該連線時是 null。
 *
 * 只有從這台電腦的 http 網頁打開才連。從 https 網站連本機，Safari 會擋下，Chrome 會跳出權限提示，
 * 所以放在網路上的版本完全不嘗試。網址可以用 ?port= 換埠號，但不能換主機，
 * 免得別人給的連結把待辦送到其他地方。
 */
function syncUrl(){
  if (location.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(location.hostname)) return null;
  const port = Number(new URLSearchParams(location.search).get('port')) || DEFAULT_PORT;
  return `http://127.0.0.1:${port}/sync`;
}

export function startSync(scroll){
  const url = syncUrl();
  if (!url) return;

  const syncedEl = document.getElementById('synced');
  let connected = false;     // 這次打開網頁後有沒有連上過
  let failures = 0, waiting = 0, timer = 0, busy = false, changed = false;

  // 同一個瀏覽器的分頁輪流同步，免得兩個回覆交錯。有些瀏覽器在 http 網頁沒有這個功能，就直接同步。
  const inTurn = work => navigator.locks ? navigator.locks.request('moyin-sync', work) : work();

  async function exchange(){
    const state = prepareSync(JSON.stringify(scroll.getState()));
    scroll.setState(JSON.parse(state));      // 先存檔再送
    const sent = JSON.stringify(scroll.getState().todos);
    const response = await fetch(url, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: state,
      credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`後端回應 ${response.status}`);
    const reply = await response.text();
    scroll.setState(JSON.parse(receiveSync(JSON.stringify(scroll.getState()), sent, reply)));
    return JSON.parse(reply).waiting.length;
  }

  async function sync(){
    if (busy) return;
    busy = true; changed = false;
    clearTimeout(timer);
    try {
      const count = await inTurn(exchange);
      if (count > waiting) scroll.toast(`共用的卷軸已滿，有 ${count} 件先留在這裡，有空位再同步`);
      waiting = count; connected = true; failures = 0;
    } catch(_){
      failures++;
    }
    busy = false;
    syncedEl.hidden = failures > 0;
    // 從來沒連上過，多半是沒有要用後端，就不定時重試，等下次回到這一頁再看。
    if (connected) schedule(changed && !failures ? AFTER_CHANGE_MS : Math.min(MAX_RETRY_MS, POLL_MS * 2**failures));
  }
  function schedule(delay){
    clearTimeout(timer);
    timer = setTimeout(() => { if (!document.hidden) sync(); }, delay);
  }

  scroll.onChange(() => {
    changed = true;
    if (connected && !busy) schedule(AFTER_CHANGE_MS);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('focus', sync);
  sync();
}
