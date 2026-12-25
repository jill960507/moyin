//! 待辦存在哪裡。
//!
//! 畫面只認得 [`TodoStore`] 這個 trait，不知道背後是檔案還是網路。目前只有存成本機檔案的
//! [`JsonStore`]；P5 要連後端時，再寫一個實作同一個 trait 的型別就好。

use std::fs::{self, File};
use std::hash::{BuildHasher, Hasher, RandomState};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{env, fmt};

use scroll_types::{Scroll, ScrollFull, Todo, TodoText};

/// 用這個環境變數可以改變待辦檔的位置。
pub const PATH_VAR: &str = "MOYIN_TODOS";

/// 能存放待辦的地方。前四個動作剛好對應後端 `scroll-api` 的 GET、POST、PATCH、DELETE。
pub trait TodoStore {
    fn list(&self) -> Result<Scroll, StoreError>;
    /// 新增一筆未完成的待辦，編號由存放的地方決定。
    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError>;
    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError>;
    fn delete(&mut self, id: i64) -> Result<(), StoreError>;
    /// 收服一筆已完成的待辦，回傳有沒有收掉。
    ///
    /// 畫面上的內容可能是舊的，例如另一個視窗剛把它改回未完成，所以要看實際存的狀態。
    fn release(&mut self, id: i64) -> Result<bool, StoreError>;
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

/// 把待辦存成一個 JSON 檔，格式和後端 `GET /todos` 的回應相同。
///
/// 每次都從檔案重讀，不在記憶體另外留一份，所以不會有兩份內容對不上的問題。
#[derive(Debug)]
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

    /// 讀出全部、交給 `edit` 修改、再存回去。`edit` 失敗或改完超過上限，檔案都不會變。
    fn change<T>(
        &self,
        edit: impl FnOnce(&mut Vec<Todo>) -> Result<T, StoreError>,
    ) -> Result<T, StoreError> {
        // 同時開兩個視窗時，要等另一個存完才能讀，否則會蓋掉它的修改。
        // `lock` 是檔案，離開這個函式就會關閉，鎖也跟著解開；失敗提早離開時也一樣。
        let lock = self.lock()?;
        let mut todos = Vec::from(self.list()?);
        let result = edit(&mut todos)?;
        self.save(&Scroll::try_from(todos)?)?;
        drop(lock);
        Ok(result)
    }

    /// 鎖住旁邊的 `todos.json.lock`。不直接鎖待辦檔，因為存檔時它會被新檔案換掉。
    fn lock(&self) -> Result<File, StoreError> {
        let lock = || {
            if let Some(folder) = self.path.parent() {
                fs::create_dir_all(folder)?;
            }
            let file = File::create(self.path.with_extension("json.lock"))?;
            file.lock()?;
            Ok(file)
        };
        lock().map_err(|error| StoreError::Io(self.path.clone(), error))
    }

    /// 先寫到旁邊的暫存檔再換名字，寫到一半當機時，舊檔還是完整的。
    fn save(&self, scroll: &Scroll) -> Result<(), StoreError> {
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

impl TodoStore for JsonStore {
    fn list(&self) -> Result<Scroll, StoreError> {
        match fs::read(&self.path) {
            Ok(json) => serde_json::from_slice(&json)
                .map_err(|error| StoreError::Broken(self.path.clone(), error)),
            // 第一次使用時還沒有檔案，就是空的卷軸。
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Scroll::default()),
            Err(error) => Err(StoreError::Io(self.path.clone(), error)),
        }
    }

    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError> {
        self.change(|todos| {
            let todo = Todo {
                id: new_id(todos),
                text,
                done: false,
            };
            todos.push(todo.clone());
            Ok(todo)
        })
    }

    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError> {
        self.change(|todos| {
            let todo = todos.iter_mut().find(|todo| todo.id == id);
            todo.ok_or(StoreError::NotFound)?.done = done;
            Ok(())
        })
    }

    fn delete(&mut self, id: i64) -> Result<(), StoreError> {
        self.change(|todos| {
            let index = todos.iter().position(|todo| todo.id == id);
            todos.remove(index.ok_or(StoreError::NotFound)?);
            Ok(())
        })
    }

    fn release(&mut self, id: i64) -> Result<bool, StoreError> {
        self.change(|todos| {
            let before = todos.len();
            todos.retain(|todo| todo.id != id || !todo.done);
            Ok(todos.len() < before)
        })
    }
}

/// 新待辦的編號：現在的毫秒數接上 0 到 4095 的亂數，至少比現有的都大。
///
/// 不用 1、2、3 往上數，是因為之後同步時，別台裝置也會產生編號，兩邊不能撞在一起。
/// 照編號排序仍然是新增的順序。
fn new_id(todos: &[Todo]) -> i64 {
    const RANDOM_IDS: u64 = 4096;
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    let millis = now.map_or(0, |time| time.as_millis() as u64);
    // 標準函式庫沒有亂數函式，但每個 `RandomState` 都帶著隨機的起點。
    let random = RandomState::new().build_hasher().finish() % RANDOM_IDS;
    let last = todos.iter().map(|todo| todo.id).max().unwrap_or(0);
    ((millis * RANDOM_IDS + random) as i64).max(last + 1)
}

#[cfg(test)]
mod tests {
    use scroll_types::MAX_TODOS;

    use super::*;

    fn text(raw: &str) -> TodoText {
        TodoText::try_from(raw.to_owned()).unwrap()
    }

    /// 資料夾還不存在，和第一次使用時一樣。
    fn todo_file(folder: &tempfile::TempDir) -> PathBuf {
        folder.path().join("moyin").join("todos.json")
    }

    #[test]
    fn changes_survive_a_restart() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = JsonStore::open(todo_file(&folder)).unwrap();
        assert_eq!(store.list().unwrap(), Scroll::default());
        let sutra = store.add(text("抄寫《心經》")).unwrap();
        let tea = store.add(text("泡一壺茶")).unwrap();
        let walk = store.add(text("午後散步")).unwrap();
        store.set_done(sutra.id, true).unwrap();
        store.delete(tea.id).unwrap();

        let reopened = JsonStore::open(todo_file(&folder)).unwrap();
        let sutra = Todo {
            done: true,
            ..sutra
        };
        assert_eq!(reopened.list().unwrap().todos(), [sutra, walk]);
    }

    #[test]
    fn ids_keep_growing_and_differ_between_devices() {
        let folders = [tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap()];
        let mut ids = Vec::new();
        for folder in &folders {
            let mut store = JsonStore::open(todo_file(folder)).unwrap();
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
    fn a_new_id_is_larger_even_if_the_clock_went_back() {
        let future = Todo {
            id: i64::MAX - 1,
            text: text("未來"),
            done: false,
        };
        assert_eq!(new_id(&[future]), i64::MAX);
    }

    #[test]
    fn a_file_with_too_many_todos_is_refused_not_cut_short() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("todos.json");
        let todo = |id| Todo {
            id,
            text: text("事"),
            done: false,
        };
        let todos: Vec<_> = (0..=MAX_TODOS as i64).map(todo).collect();
        let json = serde_json::to_string(&todos).unwrap();
        fs::write(&path, &json).unwrap();
        assert!(JsonStore::open(path.clone()).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), json);
    }

    #[test]
    fn two_windows_saving_at_once_lose_nothing() {
        let folder = tempfile::tempdir().unwrap();
        let add_many = |who: &str| {
            let mut store = JsonStore::open(todo_file(&folder)).unwrap();
            for i in 0..MAX_TODOS / 2 {
                store.add(text(&format!("{who} {i}"))).unwrap();
            }
        };
        std::thread::scope(|scope| {
            scope.spawn(|| add_many("甲"));
            scope.spawn(|| add_many("乙"));
        });
        let store = JsonStore::open(todo_file(&folder)).unwrap();
        assert_eq!(store.list().unwrap().todos().len(), MAX_TODOS / 2 * 2);
    }

    #[test]
    fn a_full_scroll_refuses_one_more_and_keeps_the_rest() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = JsonStore::open(todo_file(&folder)).unwrap();
        for i in 0..MAX_TODOS {
            store.add(text(&format!("第 {i} 件"))).unwrap();
        }
        assert!(matches!(store.add(text("多的")), Err(StoreError::Full(_))));
        assert_eq!(store.list().unwrap().todos().len(), MAX_TODOS);
    }

    #[test]
    fn unknown_ids_are_reported() {
        let folder = tempfile::tempdir().unwrap();
        let mut store = JsonStore::open(todo_file(&folder)).unwrap();
        assert!(matches!(store.set_done(7, true), Err(StoreError::NotFound)));
        assert!(matches!(store.delete(7), Err(StoreError::NotFound)));
    }

    #[test]
    fn a_broken_file_is_an_error_and_is_not_overwritten() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("todos.json");
        fs::write(&path, "[{\"id\": 1, ").unwrap();
        assert!(matches!(
            JsonStore::open(path.clone()),
            Err(StoreError::Broken(..))
        ));
        assert_eq!(fs::read_to_string(&path).unwrap(), "[{\"id\": 1, ");
    }
}
