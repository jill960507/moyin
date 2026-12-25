//! 網頁版的外層：P2 會用 wasm-bindgen 把 `ink-core` 匯出給 JavaScript。

/// 網頁版啟動時要顯示的上限說明，數字來自兩個共用 crate。
pub fn limits_label() -> String {
    format!(
        "墨煙上限 {} 縷，卷軸上限 {} 筆",
        ink_core::MAX_STRANDS,
        scroll_types::MAX_TODOS
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn label_uses_shared_limits() {
        assert_eq!(limits_label(), "墨煙上限 42 縷，卷軸上限 10 筆");
    }
}
