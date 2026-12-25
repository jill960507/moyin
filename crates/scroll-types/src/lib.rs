//! 待辦卷軸的共用型別和規則，網頁、桌面和後端都引用這裡。
//!
//! `Todo` 型別在 P4 實作，目前只有「最多 10 筆」這條規則。

/// 卷軸最多容納幾筆待辦（原版的 `MAX_TASKS`）。
pub const MAX_TODOS: usize = 10;

/// 目前有 `current` 筆待辦時，還能不能再新增一筆。
pub fn can_add(current: usize) -> bool {
    current < MAX_TODOS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eleventh_todo_is_rejected() {
        assert!(can_add(9));
        assert!(!can_add(10));
    }
}
