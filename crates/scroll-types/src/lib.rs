//! 待辦卷軸的共用型別和規則，網頁、桌面和後端都引用這裡。
//!
//! 規則寫在型別裡：拿得到 [`TodoText`] 就代表內容合格，拿得到 [`Scroll`] 就代表沒有超過
//! [`MAX_TODOS`] 筆。外層不用再各自檢查一次。

use std::fmt;

use serde::{Deserialize, Serialize};

mod sync;

pub use sync::{LocalScroll, Merged, SyncReply, default_todos, merge, new_id};

#[cfg(test)]
mod tests;

/// 卷軸最多容納幾筆待辦（原版的 `MAX_TASKS` 是 10）。
pub const MAX_TODOS: usize = 30;

/// 一筆待辦最多幾個字（原版輸入框的 `maxlength="24"`）。
pub const MAX_TEXT_CHARS: usize = 24;

/// 目前有 `current` 筆待辦時，還能不能再新增一筆。
pub fn can_add(current: usize) -> bool {
    current < MAX_TODOS
}

/// 待辦的內容。只能用 `TodoText::try_from(字串)` 建立，所以一定不是空白，也不會太長。
///
/// 和原版的 `addTask` 一樣，會去掉頭尾空白，並把中間連續的空白併成一個。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct TodoText(String);

impl TodoText {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for TodoText {
    type Error = TextError;

    fn try_from(raw: String) -> Result<Self, Self::Error> {
        let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty() {
            Err(TextError::Empty)
        } else if text.chars().count() > MAX_TEXT_CHARS {
            Err(TextError::TooLong)
        } else {
            Ok(Self(text))
        }
    }
}

impl From<TodoText> for String {
    fn from(text: TodoText) -> Self {
        text.0
    }
}

/// 待辦內容不合格的原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextError {
    Empty,
    TooLong,
}

impl fmt::Display for TextError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Empty => write!(f, "待辦內容不能是空白"),
            Self::TooLong => write!(f, "待辦內容最多 {MAX_TEXT_CHARS} 個字"),
        }
    }
}

impl std::error::Error for TextError {}

/// 一筆待辦。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Todo {
    /// 用 [`new_id`] 產生，在每台裝置上都不重複。
    pub id: i64,
    pub text: TodoText,
    pub done: bool,
}

/// 整個卷軸。裡面的 `Vec` 不公開，只能用 [`Scroll::push`] 加入，所以不可能超過上限。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "Vec<Todo>", into = "Vec<Todo>")]
pub struct Scroll(Vec<Todo>);

impl Scroll {
    /// 在最後面加一筆；已經滿了就回傳錯誤，內容不變。
    pub fn push(&mut self, todo: Todo) -> Result<(), ScrollFull> {
        if !can_add(self.0.len()) {
            return Err(ScrollFull);
        }
        self.0.push(todo);
        Ok(())
    }

    pub fn todos(&self) -> &[Todo] {
        &self.0
    }
}

impl TryFrom<Vec<Todo>> for Scroll {
    type Error = ScrollFull;

    fn try_from(todos: Vec<Todo>) -> Result<Self, Self::Error> {
        if todos.len() > MAX_TODOS {
            return Err(ScrollFull);
        }
        Ok(Self(todos))
    }
}

impl From<Scroll> for Vec<Todo> {
    fn from(scroll: Scroll) -> Self {
        scroll.0
    }
}

/// 卷軸已滿。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScrollFull;

impl fmt::Display for ScrollFull {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "卷軸最多容納 {MAX_TODOS} 事，請先完成並收服舊念")
    }
}

impl std::error::Error for ScrollFull {}
