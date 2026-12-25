// 閒置省電（原版沒有）。這個小工具多半放在旁邊看，沒有人操作時就畫慢一點、墨煙少一點。
// 閒置時留幾縷墨煙由 Rust 的 ink-core 決定，這裡只判斷有沒有人在操作，以及多久畫一格。

const REST_AFTER_MS = 20000;      // 多久沒有操作算閒置
const REST_FPS = 30;
// 螢幕更新的時間點不一定剛好，提早幾毫秒就算到了，否則會多等一次螢幕更新。
const REST_FRAME_MS = 1000/REST_FPS - 4;

/** 這些事件代表有人在用，包含切回這一頁。 */
const ACTIONS = ['pointerdown', 'pointerup', 'wheel', 'touchmove', 'keydown', 'input', 'focus', 'resize'];

/** 回傳 `isResting(now)` 和 `isDue(elapsed)`，時間都是毫秒。 */
export function watchRest(){
  let lastAction = performance.now(), x = NaN, y = NaN;
  const act = () => { lastAction = performance.now(); };
  const options = {capture: true, passive: true};
  for (const type of ACTIONS) window.addEventListener(type, act, options);
  document.addEventListener('visibilitychange', act);
  // 滑鼠停著不動時，瀏覽器偶爾也會送出 pointermove，所以要看位置有沒有變。
  window.addEventListener('pointermove', e => {
    if (e.screenX === x && e.screenY === y) return;
    x = e.screenX; y = e.screenY;
    act();
  }, options);

  return {
    isResting: now => now - lastAction >= REST_AFTER_MS,
    /** 閒置時，距離上一格 `elapsed` 毫秒，該不該畫下一格了。 */
    isDue: elapsed => elapsed >= REST_FRAME_MS,
  };
}
