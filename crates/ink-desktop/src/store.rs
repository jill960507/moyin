//! 待辦存在哪裡。
//!
//! 畫面只認得 [`TodoStore`] 這個 trait，不知道背後是檔案還是網路。[`JsonStore`] 存成本機檔案；
//! `sync.rs` 的 `SyncedStore` 包住它，再加上和後端同步。

use std::fs::{self, File};
use std::hash::{BuildHasher, Hasher, RandomState};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{env, fmt};

use scroll_types::{LocalScroll, ScrollFull, Todo, TodoText, can_add};

/// 用這個環境變數可以改變待辦檔的位置。
pub const PATH_VAR: &str = "MOYIN_TODOS";

/// 能存放待辦的地方。
pub trait TodoStore {
    /// 全部的待辦。和別台裝置合併後可能暫時超過上限，所以不是 `Scroll`。
    fn list(&self) -> Result<Vec<Todo>, StoreError>;
    /// 新增一筆未完成的待辦，編號由存放的地方決定。
    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError>;
    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError>;
    fn delete(&mut self, id: i64) -> Result<(), StoreError>;
    /// 收服一筆已完成的待辦，回傳有沒有收掉。
    ///
    /// 畫面上的內容可能是舊的，例如另一個視窗剛把它改回未完成，所以要看實際存的狀態。
    fn release(&mut self, id: i64) -> Result<bool, StoreError>;
    /// 和後端同步的最新結果，每次只回報一遍；還沒有新結果就是 `None`。不能等待，因為每一格都會問。
    ///
    /// 不會同步的存法不用寫這個函式，直接用這裡的預設內容。
    fn news(&mut self) -> Option<News> {
        None
    }
}

/// 一次同步的結果。
#[derive(Debug, PartialEq, Eq)]
pub enum News {
    /// 同步好了。共用的卷軸已滿時，有 `waiting` 件還放不進去，只留在這台裝置。
    Synced { waiting: usize },
    /// 沒有連上後端。待辦都還在本機。
    Offline,
}

#[derive(Debug)]
pub enum StoreError {
    Full(ScrollFull),
    NotFound,
    /// 不知道該把檔案放在哪裡。
    NoHome,
    Io(PathBuf, io::Error),
    /// 檔案打得開，但內容不是合格的待辦。
    Broken(PathBuf, serde_json::Error),
}

impl fmt::Display for StoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Full(full) => full.fmt(f),
            Self::NotFound => write!(f, "找不到這筆待辦"),
            Self::NoHome => write!(f, "找不到存放待辦的資料夾，請用 {PATH_VAR} 指定檔案"),
            Self::Io(path, error) => write!(f, "無法讀寫 {}：{error}", path.display()),
            Self::Broken(path, error) => {
                write!(f, "{} 的內容讀不懂：{error}", path.display())
            }
        }
    }
}

impl std::error::Error for StoreError {}

impl From<ScrollFull> for StoreError {
    fn from(full: ScrollFull) -> Self {
        Self::Full(full)
    }
}

/// 待辦檔的預設位置：Windows 是 `%APPDATA%\moyin\todos.json`，其他系統是
/// `~/.local/share/moyin/todos.json`。
pub fn default_path() -> Result<PathBuf, StoreError> {
    if let Some(path) = env::var_os(PATH_VAR) {
        return Ok(path.into());
    }
    let data = if cfg!(windows) {
        env::var_os("APPDATA").map(PathBuf::from)
    } else {
        env::home_dir().map(|home| home.join(".local/share"))
    };
    let data = data.ok_or(StoreError::NoHome)?;
    Ok(data.join("moyin").join("todos.json"))
}

/// 把整個 [`LocalScroll`] 存成一個 JSON 檔，裡面也包含同步要用的紀錄（見 `docs/sync.md`）。
///
/// 每次都從檔案重讀，不在記憶體另外留一份，所以不會有兩份內容對不上的問題。
/// 複製出來的用的是同一個檔案。
#[derive(Debug, Clone)]
pub struct JsonStore {
    path: PathBuf,
}

impl JsonStore {
    /// 先讀一次，檔案壞掉時在這裡就會回傳錯誤，不會等到存檔才把它蓋掉。
    pub fn open(path: PathBuf) -> Result<Self, StoreError> {
        let store = Self { path };
        store.list()?;
        Ok(store)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// 讀出全部、交給 `edit` 修改、再存回去。`edit` 失敗時檔案不會變，沒有改變就不寫檔。
    pub fn change<T>(
        &self,
        edit: impl FnOnce(&mut LocalScroll) -> Result<T, StoreError>,
    ) -> Result<T, StoreError> {
        // 同時開兩個視窗時，要等另一個存完才能讀，否則會蓋掉它的修改。
        // `lock` 是檔案，離開這個函式就會關閉，鎖也跟著解開；失敗提早離開時也一樣。
        let lock = self.lock("json.lock")?;
        let before = self.read()?;
        let mut scroll = before.clone();
        let result = edit(&mut scroll)?;
        if scroll != before {
            self.save(&scroll)?;
        }
        drop(lock);
        Ok(result)
    }

    /// 排隊等著同步，拿到的檔案關閉後才輪到下一個視窗。
    ///
    /// 和存檔用的是不同的鎖：等後端回覆可能要好幾秒，這段時間仍然要能存檔。
    pub fn sync_turn(&self) -> Result<File, StoreError> {
        self.lock("json.sync")
    }

    /// 鎖住待辦檔旁邊、副檔名是 `extension` 的檔案。不直接鎖待辦檔，因為存檔時它會被新檔案換掉。
    fn lock(&self, extension: &str) -> Result<File, StoreError> {
        let lock = || {
            if let Some(folder) = self.path.parent() {
                fs::create_dir_all(folder)?;
            }
            let file = File::create(self.path.with_extension(extension))?;
            file.lock()?;
            Ok(file)
        };
        lock().map_err(|error| StoreError::Io(self.path.clone(), error))
    }

    fn read(&self) -> Result<LocalScroll, StoreError> {
        match fs::read(&self.path) {
            Ok(json) => parse(&json).map_err(|error| StoreError::Broken(self.path.clone(), error)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(LocalScroll::first_time()),
            Err(error) => Err(StoreError::Io(self.path.clone(), error)),
        }
    }

    /// 先寫到旁邊的暫存檔再換名字，寫到一半當機時，舊檔還是完整的。
    fn save(&self, scroll: &LocalScroll) -> Result<(), StoreError> {
        let write = || {
            let draft = self.path.with_extension("json.tmp");
            let mut file = File::create(&draft)?;
            serde_json::to_writer_pretty(&file, scroll)?;
            file.write_all(b"\n")?;
            file.sync_all()?;
            fs::rename(&draft, &self.path)
        };
        write().map_err(|error| StoreError::Io(self.path.clone(), error))
    }
}

/// 還不能同步的舊版只存了待辦的清單。不知道上次和後端一致時的樣子，所以 `base` 留空，
/// 第一次同步時全部當成新增的。
fn parse(json: &[u8]) -> Result<LocalScroll, serde_json::Error> {
    if json.trim_ascii_start().starts_with(b"[") {
        let todos = serde_json::from_slice(json)?;
        return Ok(LocalScroll {
            todos,
            ..LocalScroll::default()
        });
    }
    serde_json::from_slice(json)
}

impl TodoStore for JsonStore {
    fn list(&self) -> Result<Vec<Todo>, StoreError> {
        Ok(self.read()?.todos)
    }

    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError> {
        self.change(|scroll| {
            if !can_add(scroll.todos.len()) {
                return Err(ScrollFull.into());
            }
            let todo = Todo {
                id: new_id(&scroll.todos),
                text,
                done: false,
            };
            scroll.todos.push(todo.clone());
            Ok(todo)
        })
    }

    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError> {
        self.change(|scroll| {
            let todo = scroll.todos.iter_mut().find(|todo| todo.id == id);
            todo.ok_or(StoreError::NotFound)?.done = done;
            Ok(())
        })
    }

    fn delete(&mut self, id: i64) -> Result<(), StoreError> {
        self.change(|scroll| {
            let index = scroll.todos.iter().position(|todo| todo.id == id);
            scroll.todos.remove(index.ok_or(StoreError::NotFound)?);
            Ok(())
        })
    }

    fn release(&mut self, id: i64) -> Result<bool, StoreError> {
        self.change(|scroll| {
            let before = scroll.todos.len();
            scroll.todos.retain(|todo| todo.id != id || !todo.done);
            Ok(scroll.todos.len() < before)
        })
    }
}

/// 用現在的時間和亂數產生新待辦的編號，規則在 `scroll-types`。
fn new_id(todos: &[Todo]) -> i64 {
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    let millis = now.map_or(0, |time| time.as_millis() as i64);
    // 標準函式庫沒有亂數函式，但每個 `RandomState` 都帶著隨機的起點。
    let random = RandomState::new().build_hasher().finish() as u32;
    let newest = todos.iter().map(|todo| todo.id).max().unwrap_or(0);
    scroll_types::new_id(millis, random, newest)
}

#[cfg(test)]
mod tests {
    use scroll_types::{MAX_TODOS, default_todos};

    use super::*;

    fn text(raw: &str) -> TodoText {
        TodoText::try_from(raw.to_owned()).unwrap()
    }

    fn todo(id: i64) -> Todo {
        Todo {
            id,
            text: text(&format!("第 {id} 件")),
            done: false,
        }
    }

    fn todo_file(folder: &tempfile::TempDir) -> PathBuf {
        folder.path().join("todos.json")
    }

    /// 裡面有 `count` 筆待辦的存檔，用的是舊版的格式。
    fn store_with(folder: &tempfile::TempDir, count: usize) -> JsonStore {
        let todos: Vec<_> = (1..=count as i64).map(todo).collect();
        let path = todo_file(folder);
        fs::write(&path, serde_json::to_string(&todos).unwrap()).unwrap();
        JsonStore::open(path).unwrap()
    }

    #[test]
    fn changes_survive_a_restart() {
        let folder = tempfile::tempdir().unwrap();
        // 資料夾還不存在，和第一次使用時一樣。
        let path = folder.path().join("moyin").join("todos.json");
        let mut store = JsonStore::open(path.clone()).unwrap();
        assert_eq!(store.list().unwrap(), default_todos());
        let sutra = store.add(text("抄寫《心經》")).unwrap();
        let tea = store.add(text("泡一壺茶")).unwrap();
        let walk = store.add(text("午後散步")).unwrap();
        store.set_done(sutra.id, true).unwrap();
        store.delete(tea.id).unwrap();

        let reopened = JsonStore::open(path).unwrap();
        let sutra = Todo {
            done: true,
            ..sutra
        };
        assert_eq!(reopened.list().unwrap()[2..], [sutra, walk]);
    }

    #[test]
    fn a_file_from_before_syncing_is_carried_over() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = store_with(&folder, 3);
        let added = store.add(text("新的")).unwrap();
        let scroll = JsonStore::open(todo_file(&folder)).unwrap().read().unwrap();
        assert_eq!(scroll.todos, [todo(1), todo(2), todo(3), added]);
        // 留空才會在第一次同步時全部送給後端。
        assert!(scroll.base.is_empty());
    }

    #[test]
    fn ids_keep_growing_and_differ_between_devices() {
        let folders = [tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap()];
        let mut ids = Vec::new();
        for folder in &folders {
            let mut store = store_with(folder, 0);
            let added: Vec<_> = (0..MAX_TODOS)
                .map(|i| store.add(text(&format!("第 {i} 件"))).unwrap().id)
                .collect();
            assert!(added.is_sorted_by(|a, b| a < b));
            ids.extend(added);
        }
        ids.sort();
        assert!(ids.is_sorted_by(|a, b| a < b), "兩台裝置的編號重複了");
    }

    #[test]
    fn two_windows_saving_at_once_lose_nothing() {
        let folder = tempfile::tempdir().unwrap();
        let store = store_with(&folder, 0);
        let add_many = |who: &str| {
            let mut store = store.clone();
            for i in 0..MAX_TODOS / 2 {
                store.add(text(&format!("{who} {i}"))).unwrap();
            }
        };
        std::thread::scope(|scope| {
            scope.spawn(|| add_many("甲"));
            scope.spawn(|| add_many("乙"));
        });
        assert_eq!(store.list().unwrap().len(), MAX_TODOS / 2 * 2);
    }

    /// 和別台裝置合併後可能超過上限：不能再加，但其他操作都要照常，也不能截掉。
    #[test]
    fn an_overfull_scroll_refuses_one_more_and_keeps_the_rest() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = store_with(&folder, MAX_TODOS + 2);
        assert!(matches!(store.add(text("多的")), Err(StoreError::Full(_))));
        assert_eq!(store.list().unwrap().len(), MAX_TODOS + 2);
        store.set_done(1, true).unwrap();
        assert!(store.release(1).unwrap());
        store.delete(2).unwrap();
        assert!(store.add(text("還是滿的")).is_err());
        store.delete(3).unwrap();
        store.add(text("有空位了")).unwrap();
        assert_eq!(store.list().unwrap().len(), MAX_TODOS);
    }

    #[test]
    fn unknown_ids_are_reported() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = store_with(&folder, 0);
        assert!(matches!(store.set_done(7, true), Err(StoreError::NotFound)));
        assert!(matches!(store.delete(7), Err(StoreError::NotFound)));
    }

    #[test]
    fn a_broken_file_is_an_error_and_is_not_overwritten() {
        let folder = tempfile::tempdir().unwrap();
        let path = todo_file(&folder);
        for broken in ["", "[{\"id\": 1, ", "{\"todos\": []}"] {
            fs::write(&path, broken).unwrap();
            assert!(matches!(
                JsonStore::open(path.clone()),
                Err(StoreError::Broken(..))
            ));
            let mut store = JsonStore { path: path.clone() };
            assert!(store.add(text("新的")).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), broken);
        }
    }
}
