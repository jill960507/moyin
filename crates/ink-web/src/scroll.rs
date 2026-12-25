//! 把 `scroll-types` 的待辦規則交給 JavaScript 用。
//!
//! 一次最多幾十筆，所以直接用 JSON 字串交換，不另外定義 JavaScript 看得到的型別。
//! 名稱是 `state` 的參數都是 [`LocalScroll`] 的 JSON：`{todos, base, unsure}`。

use scroll_types::{LocalScroll, MAX_TEXT_CHARS, SyncReply, Todo, TodoText};
use wasm_bindgen::prelude::*;

/// 卷軸最多幾筆待辦。
#[wasm_bindgen(js_name = maxTodos)]
pub fn max_todos() -> usize {
    scroll_types::MAX_TODOS
}

/// 已經有 `current` 筆待辦時，還能不能再新增。
#[wasm_bindgen(js_name = canAddTodo)]
pub fn can_add_todo(current: usize) -> bool {
    scroll_types::can_add(current)
}

/// 整理待辦內容的空白，太長就截短；整段都是空白時回傳 `undefined`。
#[wasm_bindgen(js_name = tidyTodoText)]
pub fn tidy_todo_text(raw: &str) -> Option<String> {
    let words = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = words.chars().take(MAX_TEXT_CHARS).collect::<String>();
    TodoText::try_from(text).ok().map(String::from)
}

/// 從來沒用過的裝置，一開始的 `state`。
#[wasm_bindgen(js_name = firstScroll)]
pub fn first_scroll() -> String {
    to_json(&LocalScroll::first_time())
}

/// 產生新待辦的編號。`now_ms` 用 `Date.now()`，`random` 是任意亂數，`newest` 是目前最大的編號。
///
/// 回傳 `f64`，因為 Rust 的 `i64` 會變成 JavaScript 的 `BigInt`，不能放進 JSON。
/// 編號小於 2^53，用 `f64` 存不會失真。
#[wasm_bindgen(js_name = newTodoId)]
pub fn new_todo_id(now_ms: f64, random: u32, newest: f64) -> f64 {
    scroll_types::new_id(now_ms as i64, random, newest as i64) as f64
}

/// 同步前呼叫。回傳的 `state` 要先存檔，再整份送給後端。
#[wasm_bindgen(js_name = prepareSync)]
pub fn prepare_sync(state: &str) -> Result<String, JsError> {
    let mut scroll: LocalScroll = serde_json::from_str(state)?;
    scroll.prepare();
    Ok(to_json(&scroll))
}

/// 收到後端回覆時呼叫。`state` 是現在的樣子，`sent` 是當時送出的 `todos`。
#[wasm_bindgen(js_name = receiveSync)]
pub fn receive_sync(state: &str, sent: &str, reply: &str) -> Result<String, JsError> {
    let mut scroll: LocalScroll = serde_json::from_str(state)?;
    let sent: Vec<Todo> = serde_json::from_str(sent)?;
    let reply: SyncReply = serde_json::from_str(reply)?;
    scroll.receive(&sent, reply);
    Ok(to_json(&scroll))
}

fn to_json(scroll: &LocalScroll) -> String {
    serde_json::to_string(scroll).expect("待辦只有文字、整數和布林，一定能轉成 JSON")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn todo_limit_comes_from_the_shared_rules() {
        assert!(can_add_todo(max_todos() - 1));
        assert!(!can_add_todo(max_todos()));
    }

    #[test]
    fn tidied_text_is_always_accepted_by_the_backend() {
        assert_eq!(
            tidy_todo_text(" 泡一壺茶 \n　品香 ").unwrap(),
            "泡一壺茶 品香"
        );
        assert_eq!(tidy_todo_text(" 　\u{85}"), None);
        // 截斷的地方剛好是空白時，尾巴的空白也要去掉。
        let long = format!("{} 尾", "靜".repeat(MAX_TEXT_CHARS - 1));
        assert_eq!(tidy_todo_text(&long).unwrap().chars().count(), 23);
    }
}
