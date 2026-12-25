//! 卷軸的操作：輸入框、新增、完成、刪除、收服。不碰畫面，所以可以直接測試。

use std::collections::VecDeque;

use scroll_types::{MAX_TEXT_CHARS, Todo, TodoText};

use crate::store::{News, StoreError, TodoStore};

/// 提示訊息顯示幾秒。
const NOTICE_SECONDS: f32 = 2.4;
/// 一次收服好幾件時，每件隔幾秒（和網頁版的 `RELEASE_GAP` 相同）。
const RELEASE_GAP: f32 = 0.13;

/// `S` 可以是任何能存待辦的型別，這裡只用得到 [`TodoStore`] 規定的動作。
pub struct Desk<S> {
    store: S,
    /// 上次從 `store` 讀到的內容，讓畫面每一格都有東西畫，不用一直重讀。
    todos: Vec<Todo>,
    draft: String,
    notice: Option<Notice>,
    /// 等著化成墨煙的待辦編號。輪到之前仍留在卷軸上，中途關掉也不會弄丟。
    releasing: VecDeque<i64>,
    release_wait: f32,
    /// 上一次同步有沒有連上後端。
    synced: bool,
    /// 共用的卷軸已滿，有幾件只留在這裡。
    waiting: usize,
}

struct Notice {
    text: String,
    seconds_left: f32,
}

impl<S: TodoStore> Desk<S> {
    pub fn new(store: S) -> Self {
        let mut desk = Self {
            store,
            todos: Vec::new(),
            draft: String::new(),
            notice: None,
            releasing: VecDeque::new(),
            release_wait: 0.0,
            synced: false,
            waiting: 0,
        };
        desk.reload();
        desk
    }

    pub fn todos(&self) -> &[Todo] {
        &self.todos
    }

    /// 輸入框裡還沒送出的字。
    pub fn draft(&self) -> &str {
        &self.draft
    }

    pub fn notice(&self) -> Option<&str> {
        self.notice.as_ref().map(|notice| notice.text.as_str())
    }

    pub fn synced(&self) -> bool {
        self.synced
    }

    /// 在輸入框打一個字。Enter、退格這類控制字元不是內容，超過字數上限的也不收。
    pub fn type_char(&mut self, c: char) {
        if !c.is_control() && self.draft.chars().count() < MAX_TEXT_CHARS {
            self.draft.push(c);
        }
    }

    /// 刪掉輸入框的最後一個字。
    pub fn erase(&mut self) {
        self.draft.pop();
    }

    /// 把輸入框的內容寫進卷軸，回傳有沒有成功。失敗時保留輸入的字，才不用重打。
    pub fn submit(&mut self) -> bool {
        let text = match TodoText::try_from(self.draft.clone()) {
            Ok(text) => text,
            Err(error) => {
                self.notify(error.to_string());
                return false;
            }
        };
        let result = self.store.add(text);
        let added = self.report(result).is_some();
        if added {
            self.draft.clear();
        }
        added
    }

    pub fn toggle(&mut self, id: i64) {
        if let Some(todo) = self.todos.iter().find(|todo| todo.id == id) {
            let result = self.store.set_done(id, !todo.done);
            self.report(result);
        }
    }

    pub fn delete(&mut self, id: i64) {
        let result = self.store.delete(id);
        self.report(result);
    }

    /// 開始收服所有已完成的待辦，之後由 [`Desk::release_next`] 一件件放出來。
    pub fn start_release(&mut self) {
        if !self.releasing.is_empty() {
            return;
        }
        let done = self.todos.iter().filter(|todo| todo.done);
        self.releasing = done.map(|todo| todo.id).collect();
        self.release_wait = 0.0;
        if !self.releasing.is_empty() {
            let count = self.releasing.len();
            self.notify(format!("已將 {count} 件圓滿之事化煙收服"));
        }
    }

    /// 輪到下一件時把它從卷軸移除，回傳編號，讓畫面把它化成墨煙。
    pub fn release_next(&mut self) -> Option<i64> {
        if self.release_wait > 0.0 {
            return None;
        }
        while let Some(id) = self.releasing.pop_front() {
            let result = self.store.release(id);
            match self.report(result) {
                Some(true) => {
                    self.release_wait = RELEASE_GAP;
                    return Some(id);
                }
                // 等待的期間被刪掉或改回未完成，換下一件。
                Some(false) => {}
                None => self.releasing.clear(),
            }
        }
        None
    }

    /// 過了 `dt` 秒。順便看看背景的同步有沒有結果。
    pub fn tick(&mut self, dt: f32) {
        if let Some(news) = self.store.news() {
            self.hear(news);
        }
        self.release_wait -= dt;
        if let Some(notice) = &mut self.notice {
            notice.seconds_left -= dt;
            if notice.seconds_left <= 0.0 {
                self.notice = None;
            }
        }
    }

    /// 同步過了，不管成敗都重讀：別的裝置或另一個視窗可能改過。
    fn hear(&mut self, news: News) {
        self.reload();
        self.synced = news != News::Offline;
        if let News::Synced { waiting } = news {
            if waiting > self.waiting {
                self.notify(format!("共用的卷軸已滿，{waiting} 件先留在這裡"));
            }
            self.waiting = waiting;
        }
    }

    /// 處理存放的結果：失敗就顯示原因，然後不管成敗都重讀，讓畫面和實際內容一致。
    fn report<T>(&mut self, result: Result<T, StoreError>) -> Option<T> {
        self.reload();
        result.map_err(|error| self.notify(error.to_string())).ok()
    }

    fn reload(&mut self) {
        match self.store.list() {
            Ok(todos) => self.todos = todos,
            Err(error) => self.notify(error.to_string()),
        }
    }

    fn notify(&mut self, text: String) {
        self.notice = Some(Notice {
            text,
            seconds_left: NOTICE_SECONDS,
        });
    }
}

#[cfg(test)]
mod tests {
    use scroll_types::{MAX_TODOS, ScrollFull, can_add};

    use super::*;
    use crate::store::JsonStore;

    /// 只存在記憶體裡的版本。測試不用碰檔案，也證明 `Desk` 換一種存法照樣能用。
    #[derive(Default)]
    struct MemoryStore {
        todos: Vec<Todo>,
        next_id: i64,
        broken: bool,
        news: Option<News>,
    }

    impl MemoryStore {
        fn check(&self) -> Result<(), StoreError> {
            if self.broken {
                return Err(StoreError::NoHome);
            }
            Ok(())
        }
    }

    impl TodoStore for MemoryStore {
        fn list(&self) -> Result<Vec<Todo>, StoreError> {
            self.check()?;
            Ok(self.todos.clone())
        }

        fn add(&mut self, text: TodoText) -> Result<Todo, StoreError> {
            self.check()?;
            if !can_add(self.todos.len()) {
                return Err(ScrollFull.into());
            }
            self.next_id += 1;
            let todo = Todo {
                id: self.next_id,
                text,
                done: false,
            };
            self.todos.push(todo.clone());
            Ok(todo)
        }

        fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError> {
            self.check()?;
            let todo = self.todos.iter_mut().find(|todo| todo.id == id);
            todo.ok_or(StoreError::NotFound)?.done = done;
            Ok(())
        }

        fn delete(&mut self, id: i64) -> Result<(), StoreError> {
            self.check()?;
            self.todos.retain(|todo| todo.id != id);
            Ok(())
        }

        fn release(&mut self, id: i64) -> Result<bool, StoreError> {
            self.check()?;
            let before = self.todos.len();
            self.todos.retain(|todo| todo.id != id || !todo.done);
            Ok(self.todos.len() < before)
        }

        fn news(&mut self) -> Option<News> {
            self.news.take()
        }
    }

    fn desk() -> Desk<MemoryStore> {
        Desk::new(MemoryStore::default())
    }

    fn write<S: TodoStore>(desk: &mut Desk<S>, text: &str) -> bool {
        text.chars().for_each(|c| desk.type_char(c));
        desk.submit()
    }

    /// 開始收服並等到全部輪完，回傳收服的順序。
    fn release_all<S: TodoStore>(desk: &mut Desk<S>) -> Vec<i64> {
        desk.start_release();
        let mut released = Vec::new();
        for _ in 0..MAX_TODOS {
            released.extend(desk.release_next());
            desk.tick(RELEASE_GAP);
        }
        released
    }

    fn texts<S: TodoStore>(desk: &Desk<S>) -> Vec<&str> {
        desk.todos().iter().map(|todo| todo.text.as_str()).collect()
    }

    #[test]
    fn typing_erasing_and_submitting_adds_a_todo() {
        let mut desk = desk();
        "晨起靜坐坐\r\u{8}".chars().for_each(|c| desk.type_char(c));
        desk.erase();
        assert_eq!(desk.draft(), "晨起靜坐");
        assert!(desk.submit());
        assert_eq!(texts(&desk), ["晨起靜坐"]);
        assert_eq!(desk.draft(), "");
        assert_eq!(desk.notice(), None);
    }

    #[test]
    fn the_input_stops_at_the_character_limit() {
        let mut desk = desk();
        assert!(write(&mut desk, &"墨".repeat(MAX_TEXT_CHARS + 5)));
        assert_eq!(texts(&desk), ["墨".repeat(MAX_TEXT_CHARS)]);
    }

    #[test]
    fn blank_input_is_refused_with_a_reason() {
        let mut desk = desk();
        assert!(!write(&mut desk, "   "));
        assert!(desk.todos().is_empty());
        assert!(desk.notice().is_some());
    }

    #[test]
    fn a_full_scroll_keeps_the_draft() {
        let mut desk = desk();
        for i in 0..MAX_TODOS {
            assert!(write(&mut desk, &format!("第 {i} 件")));
        }
        assert!(!write(&mut desk, "多的"));
        assert_eq!(desk.todos().len(), MAX_TODOS);
        assert_eq!(desk.draft(), "多的");
        assert!(desk.notice().is_some());
    }

    #[test]
    fn releasing_takes_only_finished_todos() {
        let mut desk = desk();
        for text in ["一", "二", "三"] {
            write(&mut desk, text);
        }
        let ids: Vec<_> = desk.todos().iter().map(|todo| todo.id).collect();
        desk.toggle(ids[0]);
        desk.toggle(ids[1]);
        desk.toggle(ids[1]);
        desk.toggle(ids[2]);
        assert_eq!(release_all(&mut desk), [ids[0], ids[2]]);
        assert_eq!(texts(&desk), ["二"]);
        assert!(release_all(&mut desk).is_empty());
    }

    #[test]
    fn releasing_goes_one_by_one_and_skips_changed_todos() {
        let mut desk = desk();
        for text in ["一", "二", "三"] {
            write(&mut desk, text);
        }
        let ids: Vec<_> = desk.todos().iter().map(|todo| todo.id).collect();
        ids.iter().for_each(|&id| desk.toggle(id));
        desk.start_release();
        assert_eq!(desk.release_next(), Some(ids[0]));
        // 還沒輪到的要留在卷軸上。
        assert_eq!(desk.release_next(), None);
        assert_eq!(texts(&desk), ["二", "三"]);
        desk.toggle(ids[1]);
        desk.tick(RELEASE_GAP);
        assert_eq!(desk.release_next(), Some(ids[2]));
        assert_eq!(texts(&desk), ["二"]);
    }

    #[test]
    fn a_todo_reopened_in_another_window_is_not_released() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("todos.json");
        std::fs::write(&path, "[]").unwrap();
        let open = || Desk::new(JsonStore::open(path.clone()).unwrap());
        let mut here = open();
        for text in ["一", "二", "三"] {
            write(&mut here, text);
        }
        let ids: Vec<_> = here.todos().iter().map(|todo| todo.id).collect();
        ids.iter().for_each(|&id| here.toggle(id));
        // 另一個視窗把第一件改回未完成、刪掉第二件，這個視窗還不知道。
        let mut there = open();
        there.toggle(ids[0]);
        there.delete(ids[1]);
        assert_eq!(release_all(&mut here), [ids[2]]);
        assert_eq!(texts(&here), ["一"]);
        assert_eq!(texts(&open()), ["一"]);
    }

    #[test]
    fn when_storing_fails_nothing_disappears() {
        let mut desk = desk();
        write(&mut desk, "泡一壺茶");
        let id = desk.todos()[0].id;
        desk.toggle(id);
        desk.store.broken = true;
        desk.delete(id);
        assert!(release_all(&mut desk).is_empty());
        assert!(!write(&mut desk, "散步"));
        assert_eq!(texts(&desk), ["泡一壺茶"]);
        assert_eq!(desk.draft(), "散步");
        assert!(desk.notice().is_some());
    }

    #[test]
    fn syncing_refreshes_the_scroll_and_reports_leftovers_once() {
        let mut desk = desk();
        write(&mut desk, "泡一壺茶");
        let elsewhere = Todo {
            id: 99,
            text: TodoText::try_from("散步".to_owned()).unwrap(),
            done: false,
        };
        desk.store.todos.push(elsewhere);
        desk.store.news = Some(News::Synced { waiting: 2 });
        desk.tick(0.0);
        assert_eq!(texts(&desk), ["泡一壺茶", "散步"]);
        assert!(desk.synced());
        assert!(desk.notice().unwrap().contains("2 件"));

        // 狀況沒變就不用一直提醒，斷線也不打擾。
        desk.tick(NOTICE_SECONDS);
        desk.store.news = Some(News::Synced { waiting: 2 });
        desk.tick(0.0);
        assert_eq!(desk.notice(), None);
        desk.store.news = Some(News::Offline);
        desk.tick(0.0);
        assert!(!desk.synced());
        assert_eq!(desk.notice(), None);
        assert_eq!(texts(&desk), ["泡一壺茶", "散步"]);
    }

    #[test]
    fn notices_go_away_by_themselves() {
        let mut desk = desk();
        desk.submit();
        desk.tick(NOTICE_SECONDS / 2.0);
        assert!(desk.notice().is_some());
        desk.tick(NOTICE_SECONDS);
        assert_eq!(desk.notice(), None);
    }
}
