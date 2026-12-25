//! 合併規則在 `scroll-types` 測過了，這裡測的是檔案、執行緒和網路接起來之後的情況。

use std::collections::HashSet;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use scroll_api::{Origins, Store, app};
use scroll_types::{MAX_TODOS, Scroll, default_todos, merge};
use tempfile::TempDir;
use tokio::runtime::Runtime;

use super::*;

/// 只在記憶體裡的後端，用來安排「回覆送到之前剛好發生什麼事」。
#[derive(Default)]
struct FakeBackend {
    scroll: Scroll,
    removed: HashSet<i64>,
}

impl FakeBackend {
    fn handle(&mut self, device: &LocalScroll) -> SyncReply {
        let merged = merge(self.scroll.clone(), |id| self.removed.contains(&id), device);
        self.scroll = merged.reply.scroll.clone();
        self.removed.extend(merged.removed);
        merged.reply
    }
}

/// 真的後端，資料存在 `folder`。丟掉就等於關掉它。
struct Backend {
    addr: SocketAddr,
    _runtime: Runtime,
}

impl Backend {
    fn start(folder: &Path, addr: &str) -> Self {
        let runtime = Runtime::new().unwrap();
        let listener = runtime
            .block_on(tokio::net::TcpListener::bind(addr))
            .unwrap();
        let addr = listener.local_addr().unwrap();
        let store = runtime
            .block_on(Store::open(&folder.join("moyin.db")))
            .unwrap();
        let app = app(store, Origins::default());
        runtime.spawn(async move { axum::serve(listener, app).await });
        Self {
            addr,
            _runtime: runtime,
        }
    }
}

fn text(raw: &str) -> TodoText {
    TodoText::try_from(raw.to_owned()).unwrap()
}

fn open(folder: &TempDir) -> JsonStore {
    JsonStore::open(folder.path().join("todos.json")).unwrap()
}

fn texts(store: &impl TodoStore) -> Vec<String> {
    let todos = store.list().unwrap();
    todos.into_iter().map(|todo| todo.text.into()).collect()
}

/// 兩項預設待辦，後面接上 `more`。
fn defaults_and(more: &[&str]) -> Vec<String> {
    let defaults = default_todos().into_iter().map(|todo| todo.text.into());
    defaults
        .chain(more.iter().map(|&text| text.to_owned()))
        .collect()
}

/// 等到 `check` 成立。同步在背景進行，不知道剛好要多久。
fn wait_until(what: &str, mut check: impl FnMut() -> bool) {
    let start = Instant::now();
    while !check() {
        assert!(start.elapsed() < SYNC_EVERY * 3, "等不到：{what}");
        thread::sleep(Duration::from_millis(20));
    }
}

fn wait_for_news(store: &mut SyncedStore, expected: &News) {
    wait_until(&format!("{expected:?}"), || {
        store.news().as_ref() == Some(expected)
    });
}

const SYNCED: News = News::Synced { waiting: 0 };

/// 等回覆的時候照常能存檔（卡住的話這個測試不會結束），而且那段期間的改變都留著。
#[test]
fn changes_made_while_waiting_for_the_reply_are_kept() {
    let folder = tempfile::tempdir().unwrap();
    let store = open(&folder);
    let mut backend = FakeBackend::default();
    let mut window = store.clone();
    let old = window.add(text("舊的")).unwrap();
    exchange(&store, |outgoing| {
        let reply = backend.handle(outgoing);
        window.add(text("新的")).unwrap();
        window.set_done(1, true).unwrap();
        window.delete(old.id).unwrap();
        Ok(reply)
    })
    .unwrap();
    assert_eq!(texts(&store), defaults_and(&["新的"]));

    exchange(&store, |outgoing| Ok(backend.handle(outgoing))).unwrap();
    assert_eq!(backend.scroll.todos(), store.list().unwrap());
    assert!(backend.scroll.todos()[0].done);
}

#[test]
fn a_failed_sync_changes_nothing_and_the_next_one_catches_up() {
    let folder = tempfile::tempdir().unwrap();
    let mut store = open(&folder);
    let mut backend = FakeBackend::default();
    store.add(text("抄寫心經")).unwrap();
    // 後端收下了，但回覆沒有送到。
    let lost = exchange(&store, |outgoing| {
        backend.handle(outgoing);
        Err(SyncError::Http(ureq::Error::ConnectionFailed))
    });
    assert!(lost.is_err());
    assert_eq!(texts(&store), defaults_and(&["抄寫心經"]));
    // 重開程式之後再試。
    exchange(&open(&folder), |outgoing| Ok(backend.handle(outgoing))).unwrap();
    assert_eq!(texts(&store), defaults_and(&["抄寫心經"]));
    assert_eq!(backend.scroll.todos(), store.list().unwrap());
}

/// 兩個視窗共用一個檔案，一邊新增一邊同步；同時還有另一台裝置也在同步。
#[test]
fn two_windows_and_another_device_syncing_at_once_lose_nothing() {
    const EACH: usize = 8;
    let folders = [tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap()];
    let backend = Mutex::new(FakeBackend::default());
    let sync = |store: &JsonStore| {
        exchange(store, |outgoing| {
            let reply = backend.lock().unwrap().handle(outgoing);
            thread::sleep(Duration::from_millis(2));
            Ok(reply)
        })
        .unwrap()
    };
    let work = |who: &str, folder: &TempDir| {
        let mut store = open(folder);
        for i in 0..EACH {
            store.add(text(&format!("{who} {i}"))).unwrap();
            let extra = store.add(text("多寫的")).unwrap();
            sync(&store);
            store.delete(extra.id).unwrap();
        }
    };
    let [desktop, web] = &folders;
    thread::scope(|scope| {
        scope.spawn(|| work("左窗", desktop));
        scope.spawn(|| work("右窗", desktop));
        scope.spawn(|| work("網頁", web));
    });
    let stores = folders.each_ref().map(open);
    for store in [&stores[0], &stores[1], &stores[0]] {
        sync(store);
    }
    let todos = stores[0].list().unwrap();
    assert_eq!(todos, stores[1].list().unwrap());
    let found: HashSet<_> = texts(&stores[0]).into_iter().collect();
    let expected = ["左窗", "右窗", "網頁"]
        .iter()
        .flat_map(|who| (0..EACH).map(move |i| format!("{who} {i}")))
        .chain(defaults_and(&[]))
        .collect();
    assert_eq!(found, expected);
    assert_eq!(todos.len(), found.len());
}

#[test]
fn syncs_with_a_real_backend_and_reconnects_after_it_restarts() {
    let folders = [(); 3].map(|()| tempfile::tempdir().unwrap());
    let [server, here, there] = &folders;
    let backend = Backend::start(server.path(), "127.0.0.1:0");
    let addr = backend.addr;
    let mut here = SyncedStore::start(open(here), addr);
    wait_for_news(&mut here, &SYNCED);

    let there = open(there);
    let url = format!("http://{addr}/sync");
    let sync_there = || exchange(&there, |outgoing| post(&agent(), &url, outgoing));
    here.add(text("這裡新增")).unwrap();
    wait_for_news(&mut here, &SYNCED);
    sync_there().unwrap();
    assert_eq!(texts(&there), defaults_and(&["這裡新增"]));

    drop(backend);
    here.add(text("離線新增")).unwrap();
    wait_for_news(&mut here, &News::Offline);
    there.clone().add(text("那裡新增")).unwrap();
    assert!(sync_there().is_err());
    assert_eq!(texts(&here), defaults_and(&["這裡新增", "離線新增"]));

    // 沒有任何操作，也會自己重新接上。
    let _backend = Backend::start(server.path(), &addr.to_string());
    sync_there().unwrap();
    wait_until("兩邊的內容相同", || {
        sync_there().unwrap();
        here.list().unwrap() == there.list().unwrap()
    });
    let all = defaults_and(&["這裡新增", "離線新增", "那裡新增"]);
    assert_eq!(texts(&here), all);
}

#[test]
fn leftovers_stay_here_when_the_shared_scroll_is_full() {
    let folder = tempfile::tempdir().unwrap();
    let mut store = open(&folder);
    let mut backend = FakeBackend::default();
    let mut other = LocalScroll::default();
    for id in 101..=100 + MAX_TODOS as i64 {
        other.todos.push(Todo {
            id,
            text: text("別台的"),
            done: false,
        });
    }
    backend.handle(&other);
    store.add(text("放不下的")).unwrap();
    let mut sync = || exchange(&store, |outgoing| Ok(backend.handle(outgoing))).unwrap();
    assert_eq!(sync(), 1 + default_todos().len());
    assert_eq!(sync(), 1 + default_todos().len());
    assert_eq!(texts(&store).len(), MAX_TODOS + 3);
}

/// 後端收下連線卻一直不回覆，操作待辦也不能跟著等。
#[test]
fn a_silent_backend_does_not_hold_up_the_window() {
    let folder = tempfile::tempdir().unwrap();
    let silent = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut store = SyncedStore::start(open(&folder), silent.local_addr().unwrap());
    let _connection = silent.accept().unwrap();
    let start = Instant::now();
    let todo = store.add(text("抄寫心經")).unwrap();
    store.set_done(todo.id, true).unwrap();
    assert!(store.release(todo.id).unwrap());
    assert_eq!(store.news(), None);
    assert!(start.elapsed() < TIMEOUT / 2);
    wait_for_news(&mut store, &News::Offline);
}

/// 同一個埠號上是別的程式。
#[test]
fn an_unrelated_server_is_treated_as_offline() {
    let folder = tempfile::tempdir().unwrap();
    let other = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut store = SyncedStore::start(open(&folder), other.local_addr().unwrap());
    let (mut connection, _) = other.accept().unwrap();
    let _ = connection.read(&mut [0; 4096]).unwrap();
    let page = "HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\n<html>";
    connection.write_all(page.as_bytes()).unwrap();
    wait_for_news(&mut store, &News::Offline);
    assert_eq!(texts(&store), defaults_and(&[]));
}

#[test]
fn syncing_again_without_changes_does_not_rewrite_the_file() {
    let folder = tempfile::tempdir().unwrap();
    let mut store = open(&folder);
    let mut backend = FakeBackend::default();
    store.add(text("抄寫心經")).unwrap();
    let mut sync = || exchange(&store, |outgoing| Ok(backend.handle(outgoing))).unwrap();
    sync();
    let modified = || fs::metadata(store.path()).unwrap().modified().unwrap();
    let before = modified();
    thread::sleep(Duration::from_millis(20));
    sync();
    assert_eq!(modified(), before);
}

#[test]
fn only_this_computer_can_be_the_backend() {
    assert!(parse_backend(DEFAULT_ADDR).is_ok());
    assert!(parse_backend("[::1]:3001").is_ok());
    for bad in ["192.168.1.5:3000", "0.0.0.0:3000", "example.com:80", "3000"] {
        assert!(parse_backend(bad).is_err(), "{bad}");
    }
}
