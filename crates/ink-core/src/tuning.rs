//! 所有可調的數值都集中在這裡，註解標明對應原版 `reference/zen-ink-scroll.html` 的哪一段。
//!
//! 速度和力都以「60fps 的一格」為單位，距離是像素，時間是秒。
//! 名稱有 `RADII` 的距離以墨心半徑的倍數表示。

use crate::Ink;

// ---- 基本設定（原版「基本設定」，191–192 行）----

/// 預設每隔幾秒滋生一縷墨煙（`SPAWN_INTERVAL`）。
pub(crate) const SPAWN_INTERVAL: f64 = 2.5;
/// 滋生間隔可以調整的範圍，單位是秒（原版沒有，固定是 2.5 秒）。
pub(crate) const SPAWN_INTERVAL_RANGE: std::ops::RangeInclusive<f64> = 0.5..=10.0;
/// 畫面上最多同時存在幾縷墨煙（`MAX_WISPS`）。
pub const MAX_STRANDS: usize = 42;

// ---- 墨心大小（原版 `computeArea`，225 行）----

/// 墨心半徑是範圍短邊的幾倍，以及半徑的下限和上限。
pub(crate) const HEART_RADIUS_RATIO: f64 = 0.105;
pub(crate) const HEART_RADIUS_MIN: f64 = 36.0;
pub(crate) const HEART_RADIUS_MAX: f64 = 92.0;

// ---- 氣流（原版 `flowAngle`，330–334 行）----

/// 三組正弦波，每組是 [位置係數, 時間係數, 強度]。
pub(crate) const FLOW_X: [f64; 3] = [0.0042, 0.23, 1.7];
pub(crate) const FLOW_Y: [f64; 3] = [0.0051, -0.19, 1.7];
pub(crate) const FLOW_DIAGONAL: [f64; 3] = [0.0023, 0.11, 1.2];
/// 第二組波的個別偏移倍數，讓兩組波不會同步。
pub(crate) const FLOW_Y_PHASE: f64 = 1.3;

// ---- 新墨煙的隨機範圍（原版 `createWisp`，342–352 行）----

/// 初始方向偏離正上方的最大弧度。
pub(crate) const START_ANGLE_SPREAD: f64 = 0.8;
pub(crate) const START_SPEED: std::ops::Range<f64> = 0.4..0.8;
pub(crate) const PHASE: std::ops::Range<f64> = 0.0..100.0;
/// 一縷墨煙最多幾個節點。
pub(crate) const MAX_NODES: std::ops::Range<u32> = 42..64;
/// 隔幾格長出一個新節點。
pub(crate) const NODE_GAP: std::ops::Range<u32> = 5..7;
pub(crate) const DRIFT_SPEED: std::ops::Range<f64> = 0.7..1.3;
/// 煙身最寬的地方有多寬（`base`）。
pub(crate) const WIDTH: std::ops::Range<f64> = 16.0..34.0;
/// 墨色，每縷隨機挑一種（原版 `INKS`，339 行）。
pub(crate) const INKS: [Ink; 5] = [
    Ink(20, 19, 18),
    Ink(32, 33, 38),
    Ink(44, 40, 38),
    Ink(26, 30, 36),
    Ink(38, 34, 30),
];

// ---- 待辦化成的墨煙（原版 `spawnTaskWisp` 377–396 行、`createWisp` 356–359 行）----

/// 一件待辦化成幾縷墨煙。
pub(crate) const TODO_STRANDS: usize = 2;
/// 從範圍邊緣往內多少開始，以及沿著邊緣至少離兩端多遠。
pub(crate) const TODO_INSET: f64 = 2.0;
pub(crate) const TODO_MARGIN: f64 = 30.0;
/// 第二縷沿著範圍的高度方向錯開多少。
pub(crate) const TODO_SCATTER: f64 = 8.0;
/// 大致朝墨心飛，偏離的最大弧度和速度。
pub(crate) const TODO_ANGLE_SPREAD: f64 = 0.4;
pub(crate) const TODO_SPEED: std::ops::Range<f64> = 2.5..4.0;
pub(crate) const TODO_WIDTH: std::ops::Range<f64> = 12.0..20.0;
pub(crate) const TODO_INK: Ink = Ink(56, 34, 28);
/// 一出現就有的節點數、節點往範圍外排開的間隔，以及側向歪斜的最大值。
pub(crate) const TODO_NODES: usize = 12;
pub(crate) const TODO_NODE_SPACING: f64 = 5.0;
pub(crate) const TODO_NODE_SLANT: f64 = 1.0;
/// 一出現就有的浮現程度。
pub(crate) const TODO_BORN: f64 = 0.7;
/// 不用長按也會每秒消散這麼多（`updateWisp`，460 行）。
pub(crate) const DISSOLVE_TODO: f64 = 0.3;

// ---- 滋生位置（原版 `spawnRandom`，364–374 行）----

/// 離左、右、上緣至少多遠。
pub(crate) const SPAWN_MARGIN: f64 = 60.0;
/// 離下緣至少多遠。
pub(crate) const SPAWN_BOTTOM_MARGIN: f64 = 50.0;
/// 範圍很小時，隨機位置仍保留的最小寬度和高度。
pub(crate) const SPAWN_MIN_SPAN: f64 = 10.0;
/// 長在下方區域的機率，以及下方區域從多高開始、上方區域到多高為止（高度的比例）。
pub(crate) const SPAWN_LOWER_CHANCE: f64 = 0.6;
pub(crate) const SPAWN_LOWER_TOP: f64 = 0.55;
pub(crate) const SPAWN_LOWER_SPAN: f64 = 0.45;
pub(crate) const SPAWN_UPPER_SPAN: f64 = 0.5;
/// 離墨心太近就重選位置，最多選幾次。
pub(crate) const SPAWN_CLEAR_RADII: f64 = 2.6;
pub(crate) const SPAWN_TRIES: usize = 24;

// ---- 生命週期（原版 `updateWisp` 401、459、461 行，`drawWisps` 540 行）----

/// 從出現到完全浮現要幾秒。
pub(crate) const BIRTH_SECONDS: f64 = 1.6;
/// 收服距離：煙頭進到這個範圍內，消散會快很多。
pub(crate) const ABSORB_RADII: f64 = 1.1;
/// 長按時每秒的消散量：基本值、隨按住時間增加的值、進入收服距離後多加的值。
pub(crate) const DISSOLVE_BASE: f64 = 0.2;
pub(crate) const DISSOLVE_BOOST: f64 = 0.14;
pub(crate) const DISSOLVE_ABSORBED: f64 = 1.6;
/// 消散量到這裡就算被收服，從畫面移除。
pub(crate) const DISSOLVED: f64 = 1.0;
/// 越大，墨煙消散時淡得越快。
pub(crate) const FADE_POWER: f64 = 1.4;

// ---- 時間換算（原版 `updateWisp`，400 行）----

/// 把秒數換算成「60fps 的幾格」，速度和力都以一格為單位。
pub(crate) const FRAMES_PER_SECOND: f64 = 60.0;

// ---- 煙頭（原版 `updateWisp`「煙頭」，405–429 行）----

/// 引力或自由飄動的強度低於這個值，就當作沒有作用。
pub(crate) const NEGLIGIBLE: f64 = 0.002;
/// 拉向中心的力：基本值和隨按住時間增加的值。
pub(crate) const HEAD_PULL: f64 = 0.07;
pub(crate) const HEAD_PULL_BOOST: f64 = 0.06;
/// 漩渦力（和拉力垂直），靠近墨心時減弱。
pub(crate) const HEAD_SWIRL: f64 = 0.055;
pub(crate) const HEAD_SWIRL_NEAR_RADII: f64 = 1.5;
pub(crate) const HEAD_SWIRL_NEAR_FACTOR: f64 = 0.5;
pub(crate) const HEAD_DAMPING: f64 = 0.035;
/// 隨氣流飄動的速度，以及固定往上飄的量。
pub(crate) const DRIFT_X: f64 = 0.55;
pub(crate) const DRIFT_Y: f64 = 0.42;
pub(crate) const DRIFT_RISE: f64 = 0.16;
/// 煙頭多快跟上氣流。
pub(crate) const DRIFT_FOLLOW: f64 = 0.02;
/// 離邊緣多近會被推回來。上緣有題字，所以留得比較寬。
pub(crate) const EDGE_MARGIN: f64 = 70.0;
pub(crate) const EDGE_MARGIN_TOP: f64 = 110.0;
pub(crate) const EDGE_PUSH_LEFT: f64 = 0.02;
pub(crate) const EDGE_PUSH_RIGHT: f64 = 0.025;
pub(crate) const EDGE_PUSH_TOP: f64 = 0.03;
pub(crate) const EDGE_PUSH_BOTTOM: f64 = 0.02;
/// 沒有長按時，墨煙會避開墨心。
pub(crate) const HEART_AVOID_RADII: f64 = 2.2;
pub(crate) const HEART_AVOID_PUSH: f64 = 0.03;
/// 速度上限：平常的值，和引力全開時多加的值。
pub(crate) const MAX_SPEED: f64 = 1.3;
pub(crate) const MAX_SPEED_GRAVITY: f64 = 9.0;

// ---- 煙身（原版 `updateWisp`「尾跡節點」，441–456 行）----

/// 煙身感受到的氣流：位置放大、時間加快、每個節點錯開一點。
pub(crate) const TRAIL_FLOW_SCALE: f64 = 1.25;
pub(crate) const TRAIL_FLOW_TIME: f64 = 1.15;
pub(crate) const TRAIL_FLOW_PHASE: f64 = 0.07;
pub(crate) const TRAIL_DRIFT_X: f64 = 0.28;
pub(crate) const TRAIL_DRIFT_Y: f64 = 0.22;
/// 煙頭端的擴散比例，越靠煙尾擴散越大。
pub(crate) const TRAIL_DRIFT_HEAD: f64 = 0.4;
pub(crate) const TRAIL_RISE: f64 = 0.2;
pub(crate) const TRAIL_PULL: f64 = 0.9;
pub(crate) const TRAIL_PULL_BOOST: f64 = 0.9;
/// 煙尾端的拉力比例，以及煙頭端多加的比例。
pub(crate) const TRAIL_PULL_TAIL: f64 = 0.7;
pub(crate) const TRAIL_PULL_HEAD: f64 = 0.6;
pub(crate) const TRAIL_SWIRL: f64 = 0.9;
pub(crate) const TRAIL_SWIRL_BOOST: f64 = 0.5;
/// 在這個距離內，漩渦力隨距離變小。
pub(crate) const TRAIL_SWIRL_RADII: f64 = 1.2;
/// 進到這個距離內的節點會直接沉入中心，以及每格沉入的比例。
pub(crate) const TRAIL_SINK_RADII: f64 = 0.55;
pub(crate) const TRAIL_SINK: f64 = 0.15;

// ---- 主迴圈（原版 `frame`，907–912 行）----

/// 一格最多推進幾秒。畫面卡住很久時，墨煙才不會一次跳太遠。
pub(crate) const MAX_DT: f64 = 0.05;
/// 按下時引力增強、放開時引力減弱的速度。
pub(crate) const GRAVITY_RISE: f64 = 2.6;
pub(crate) const GRAVITY_FALL: f64 = 1.8;
/// 額外引力：每按住一秒增加多少、最多算幾秒、放開後減弱的速度。
pub(crate) const BOOST_PER_SECOND: f64 = 0.6;
pub(crate) const BOOST_MAX_SECONDS: f64 = 3.0;
pub(crate) const BOOST_FALL: f64 = 2.0;

// ---- 開場（原版「啟動」，947–949 行）----

/// 開場時有幾縷墨煙、先預演幾格讓它們長出煙尾，以及預演後的浮現程度。
pub(crate) const OPENING_STRANDS: usize = 5;
pub(crate) const WARM_UP_STEPS: usize = 320;
pub(crate) const WARM_UP_DT: f64 = 1.0 / 60.0;
pub(crate) const OPENING_BORN: f64 = 0.15;

// ---- 閒置（原版沒有）----

/// 閒置時最多留幾縷墨煙。墨煙越少，每一格要畫的東西越少，也就越省電。
pub const RESTING_STRANDS: usize = 14;
/// 閒置時多出來的墨煙一次淡掉幾縷、每批花幾秒。慢慢來，看起來才像自然散去。
pub(crate) const REST_FADING_AT_ONCE: usize = 3;
pub(crate) const REST_FADE_SECONDS: f64 = 5.0;
/// 結束閒置時，還沒淡完的墨煙要幾秒恢復原本的濃淡。
pub(crate) const REST_RECOVER_SECONDS: f64 = 1.0;

// ---- 效能測試（原版沒有）----

/// 預演幾格，讓每縷墨煙都長到最多節點。
pub(crate) const CROWDED_WARM_UP_STEPS: usize = 400;
