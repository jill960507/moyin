//! 墨煙核心：只做運算，不知道自己跑在網頁還是桌面。
//!
//! 公式和數值照原版 `reference/zen-ink-scroll.html`。用法是建立一個 [`World`]，
//! 每一格呼叫 [`World::step`]，再從 [`World::strands`] 讀出墨煙來畫。

mod strand;
mod tuning;
mod world;

pub use strand::{Node, Strand};
pub use tuning::MAX_STRANDS;
pub use world::{Area, World};

/// 目前有 `current` 縷墨煙時，還能不能再滋生一縷。
pub fn can_spawn(current: usize) -> bool {
    current < MAX_STRANDS
}

#[cfg(test)]
mod tests;
