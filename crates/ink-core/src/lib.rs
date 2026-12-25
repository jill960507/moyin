//! 墨煙核心：只做運算，不知道自己跑在網頁還是桌面。
//!
//! 墨煙的模擬在 P1 實作，目前只有從原版遊戲搬來的上限。

/// 畫面上最多同時存在幾縷墨煙（原版的 `MAX_WISPS`）。
pub const MAX_STRANDS: usize = 42;

/// 目前有 `current` 縷墨煙時，還能不能再滋生一縷。
pub fn can_spawn(current: usize) -> bool {
    current < MAX_STRANDS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spawning_stops_at_the_limit() {
        assert!(can_spawn(MAX_STRANDS - 1));
        assert!(!can_spawn(MAX_STRANDS));
    }
}
