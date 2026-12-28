//! 墨煙核心：只做運算，不知道自己跑在網頁還是桌面。
//!
//! 公式和數值照原版 `reference/zen-ink-scroll.html`。用法是建立一個 [`World`]，
//! 每一格呼叫 [`World::step`]，再從 [`World::strands`] 讀出墨煙來畫。

mod incense;
mod strand;
mod tuning;
mod world;

pub use incense::{IncensePaintPoint, IncensePlume, IncenseSample, IncenseScene, IncenseSource};
pub use strand::{Ink, Node, Strand};
pub use tuning::{MAX_STRANDS, RESTING_STRANDS};
pub use world::{Area, Edge, INCENSE_HEIGHT, INCENSE_WIDTH, World};

#[cfg(test)]
mod tests;
