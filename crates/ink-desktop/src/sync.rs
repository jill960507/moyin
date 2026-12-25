//! 在背景和卷軸後端同步待辦。怎麼合併由 `scroll-types` 決定，規則見 `docs/sync.md`。
//!
//! 畫面永遠只讀寫本機的檔案，所以後端沒開、很慢或中途斷線，都不會卡住或弄丟待辦。
//! 連線全部在另一條執行緒裡，兩邊用 channel 傳話：畫面說「待辦改了」，執行緒說「同步的結果」。

use std::env;
use std::fmt;
use std::net::SocketAddr;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::thread;
use std::time::Duration;

use scroll_types::{LocalScroll, SyncReply, Todo, TodoText};
use ureq::Agent;

use crate::store::{JsonStore, News, StoreError, TodoStore};

/// 後端的位址，和啟動 `scroll-api` 時用的是同一個環境變數。
const ADDR_VAR: &str = "MOYIN_ADDR";
const DEFAULT_ADDR: &str = "127.0.0.1:3000";

/// 改了待辦後多久送出，連續的動作會合成一次（和網頁版的 `AFTER_CHANGE_MS` 相同）。
const AFTER_CHANGE: Duration = Duration::from_millis(300);
/// 多久看一次別的裝置有沒有改變。斷線時也是隔這麼久再試，本機連線很省，不用越試越慢。
const SYNC_EVERY: Duration = Duration::from_secs(10);
/// 後端超過這麼久沒有回覆，就當作沒連上。
const TIMEOUT: Duration = Duration::from_secs(5);

/// 後端的位址。待辦不能送到別台電腦，所以只接受本機。
pub fn backend() -> Result<SocketAddr, String> {
    parse_backend(&env::var(ADDR_VAR).unwrap_or_else(|_| DEFAULT_ADDR.to_owned()))
}

fn parse_backend(raw: &str) -> Result<SocketAddr, String> {
    raw.parse()
        .ok()
        .filter(|addr: &SocketAddr| addr.ip().is_loopback())
        .ok_or_else(|| format!("{ADDR_VAR} 只能用本機位址，例如 {DEFAULT_ADDR}"))
}

/// 存在本機檔案，並在背景和後端同步。
pub struct SyncedStore {
    local: JsonStore,
    changed: Sender<()>,
    news: Receiver<News>,
}

impl SyncedStore {
    /// 馬上開始第一次同步。這個 `SyncedStore` 被丟掉後，執行緒會自己結束。
    pub fn start(local: JsonStore, backend: SocketAddr) -> Self {
        let (changed, changes) = channel();
        let (reporter, news) = channel();
        let store = local.clone();
        thread::spawn(move || keep_syncing(&store, backend, &changes, &reporter));
        Self {
            local,
            changed,
            news,
        }
    }

    /// 改本機的檔案，成功就叫醒執行緒。
    fn change<T>(
        &mut self,
        edit: impl FnOnce(&mut JsonStore) -> Result<T, StoreError>,
    ) -> Result<T, StoreError> {
        let result = edit(&mut self.local)?;
        // 只有執行緒已經結束才會失敗。待辦已經存好，下次打開會再同步。
        let _ = self.changed.send(());
        Ok(result)
    }
}

impl TodoStore for SyncedStore {
    fn list(&self) -> Result<Vec<Todo>, StoreError> {
        self.local.list()
    }

    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError> {
        self.change(|local| local.add(text))
    }

    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError> {
        self.change(|local| local.set_done(id, done))
    }

    fn delete(&mut self, id: i64) -> Result<(), StoreError> {
        self.change(|local| local.delete(id))
    }

    fn release(&mut self, id: i64) -> Result<bool, StoreError> {
        self.change(|local| local.release(id))
    }

    fn news(&mut self) -> Option<News> {
        self.news.try_recv().ok()
    }
}

/// 執行緒的主迴圈：同步、回報，然後等到待辦改變或時間到。
fn keep_syncing(
    store: &JsonStore,
    backend: SocketAddr,
    changes: &Receiver<()>,
    reporter: &Sender<News>,
) {
    let url = format!("http://{backend}/sync");
    let agent = agent();
    // 上次印出來的狀況。一樣的話就不重複印。
    let mut last = String::new();
    loop {
        let result = exchange(store, |outgoing| post(&agent, &url, outgoing));
        let status = match &result {
            Ok(_) => format!("已和後端 {backend} 同步"),
            Err(error) => format!("沒有同步，待辦先存在本機，之後會自動再試：{error}"),
        };
        if status != last {
            println!("{status}");
            last = status;
        }
        let news = result.map_or(News::Offline, |waiting| News::Synced { waiting });
        if reporter.send(news).is_err() {
            return;
        }
        match changes.recv_timeout(SYNC_EVERY) {
            // 等到停下來一會兒才送。
            Ok(()) => while changes.recv_timeout(AFTER_CHANGE).is_ok() {},
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

/// 照 `docs/sync.md` 的步驟同步一次，`send` 負責把內容送給後端。回傳有幾件放不進共用的卷軸。
///
/// 等待回覆時沒有鎖住待辦檔，使用者可以繼續改，`receive` 會保留這段期間的改變。
fn exchange(
    store: &JsonStore,
    send: impl FnOnce(&LocalScroll) -> Result<SyncReply, SyncError>,
) -> Result<usize, SyncError> {
    // 同時開兩個視窗時輪流同步，免得兩個回覆交錯。
    let turn = store.sync_turn()?;
    // 先存檔再送。
    let outgoing = store.change(|scroll| {
        scroll.prepare();
        Ok(scroll.clone())
    })?;
    let reply = send(&outgoing)?;
    let waiting = reply.waiting.len();
    store.change(|scroll| {
        scroll.receive(&outgoing.todos, reply);
        Ok(())
    })?;
    drop(turn);
    Ok(waiting)
}

fn agent() -> Agent {
    Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        // 待辦只能送到本機：不經過電腦設定的代理伺服器，也不跟著轉址走。
        .proxy(None)
        .max_redirects(0)
        // 每次都重新連線。後端重開過的話，留著的舊連線已經不能用了。
        .max_idle_connections(0)
        .build()
        .into()
}

fn post(agent: &Agent, url: &str, scroll: &LocalScroll) -> Result<SyncReply, SyncError> {
    let body = serde_json::to_string(scroll).map_err(SyncError::Json)?;
    let mut response = agent
        .post(url)
        .content_type("application/json")
        .send(body)?;
    let reply = response.body_mut().read_to_string()?;
    serde_json::from_str(&reply).map_err(SyncError::Json)
}

#[derive(Debug)]
enum SyncError {
    Store(StoreError),
    Http(ureq::Error),
    /// 連上了，但回覆不是同步的結果，可能是別的程式佔用了這個埠號。
    Json(serde_json::Error),
}

impl fmt::Display for SyncError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Store(error) => error.fmt(f),
            Self::Http(error) => write!(f, "連不上後端（{error}）"),
            Self::Json(error) => write!(f, "看不懂後端的回覆（{error}）"),
        }
    }
}

impl std::error::Error for SyncError {}

impl From<StoreError> for SyncError {
    fn from(error: StoreError) -> Self {
        Self::Store(error)
    }
}

impl From<ureq::Error> for SyncError {
    fn from(error: ureq::Error) -> Self {
        Self::Http(error)
    }
}

#[cfg(test)]
mod tests;
