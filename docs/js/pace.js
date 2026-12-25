// 墨煙生成速度的滑桿（原版沒有）。間隔的預設值和合理範圍由 Rust 的 ink-core 決定。

const STORE_KEY = 'zen-ink-spawn-interval-v1';

/** 滑桿每一格代表幾秒一縷，由疏到密。每格約差 1.4 倍，拉起來的感覺才平均。 */
const INTERVALS = [10, 7, 5, 3.5, 2.5, 1.8, 1.2, 0.8, 0.5];

function load(){
  try { return INTERVALS.indexOf(Number(localStorage.getItem(STORE_KEY))); } catch(_){ return -1; }
}
function save(seconds){ try { localStorage.setItem(STORE_KEY, String(seconds)); } catch(_){} }

export function setupPace(world){
  const slider = document.getElementById('pace');
  const textEl = document.getElementById('paceText');

  const apply = () => {
    world.setSpawnInterval(INTERVALS[slider.value]);
    const text = `每 ${world.spawnInterval()} 秒一縷`;
    textEl.textContent = text;
    slider.setAttribute('aria-valuetext', text);
  };

  const saved = load();
  slider.min = 0; slider.max = INTERVALS.length - 1; slider.step = 1;
  slider.value = saved >= 0 ? saved : INTERVALS.indexOf(world.spawnInterval());
  apply();
  slider.addEventListener('input', () => { apply(); save(INTERVALS[slider.value]); });
}
