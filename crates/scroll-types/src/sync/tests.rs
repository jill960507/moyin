//! 用一個假後端和幾台假裝置，照使用者會遇到的情況測同步規則。

use std::collections::HashSet;

use super::*;

#[derive(Default)]
struct Server {
    scroll: Scroll,
    removed: HashSet<i64>,
}

impl Server {
    fn handle(&mut self, device: &LocalScroll) -> SyncReply {
        let merged = merge(self.scroll.clone(), |id| self.removed.contains(&id), device);
        self.scroll = merged.reply.scroll.clone();
        self.removed.extend(merged.removed);
        merged.reply
    }
}

fn sync(device: &mut LocalScroll, server: &mut Server) -> SyncReply {
    device.prepare();
    let sent = device.todos.clone();
    let reply = server.handle(device);
    device.receive(&sent, reply.clone());
    reply
}

fn todo(id: i64) -> Todo {
    Todo {
        id,
        text: TodoText::try_from(format!("功課 {id}")).unwrap(),
        done: false,
    }
}

fn device(ids: impl IntoIterator<Item = i64>) -> LocalScroll {
    LocalScroll {
        todos: ids.into_iter().map(todo).collect(),
        ..LocalScroll::default()
    }
}

fn ids(todos: &[Todo]) -> Vec<i64> {
    todos.iter().map(|todo| todo.id).collect()
}

fn set_done(device: &mut LocalScroll, id: i64, done: bool) {
    find_mut(&mut device.todos, id).unwrap().done = done;
}

fn remove(device: &mut LocalScroll, id: i64) {
    device.todos.retain(|todo| todo.id != id);
}

/// 兩台裝置，各有同樣的待辦 10、20、30，都和後端一致。
fn synced_pair() -> (LocalScroll, LocalScroll, Server) {
    let mut server = Server::default();
    let mut a = device([10, 20, 30]);
    let mut b = device([]);
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    assert_eq!(a, b);
    (a, b, server)
}

#[test]
fn todos_added_offline_on_both_sides_are_all_kept() {
    let mut server = Server::default();
    let (mut a, mut b) = (device([10, 40]), device([20, 30]));
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    sync(&mut a, &mut server);
    assert_eq!(ids(&a.todos), [10, 20, 30, 40]);
    assert_eq!(a, b);
}

#[test]
fn changes_to_different_todos_are_combined() {
    let (mut a, mut b, mut server) = synced_pair();
    set_done(&mut a, 10, true);
    remove(&mut b, 20);
    b.todos.push(todo(40));
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    sync(&mut a, &mut server);
    assert_eq!(ids(&a.todos), [10, 30, 40]);
    assert!(a.todos[0].done);
    assert_eq!(a, b);
}

#[test]
fn the_device_that_changed_a_todo_wins_over_the_one_that_did_not() {
    let (mut a, mut b, mut server) = synced_pair();
    set_done(&mut a, 10, true);
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    assert!(b.todos[0].done);
    // 改回未完成也一樣傳得過去。
    set_done(&mut b, 10, false);
    sync(&mut b, &mut server);
    sync(&mut a, &mut server);
    assert!(!a.todos[0].done);
}

#[test]
fn deletion_wins_over_a_change_and_does_not_come_back() {
    let (mut a, mut b, mut server) = synced_pair();
    remove(&mut a, 10);
    set_done(&mut b, 10, true);
    sync(&mut a, &mut server);
    for _ in 0..2 {
        sync(&mut b, &mut server);
        sync(&mut a, &mut server);
    }
    assert_eq!(ids(&a.todos), [20, 30]);
    assert_eq!(a, b);
}

/// 這台收服已完成的待辦時，不知道別台剛把它改回未完成。
#[test]
fn a_todo_reopened_elsewhere_is_not_released() {
    let (mut a, mut b, mut server) = synced_pair();
    set_done(&mut a, 10, true);
    set_done(&mut a, 20, true);
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    set_done(&mut b, 10, false);
    set_done(&mut b, 20, false);
    sync(&mut b, &mut server);

    // 一件在同步前收服，一件在等回覆時收服。
    remove(&mut a, 10);
    a.prepare();
    let sent = a.todos.clone();
    let reply = server.handle(&a);
    remove(&mut a, 20);
    a.receive(&sent, reply);
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    assert_eq!(ids(&a.todos), [10, 20, 30]);
    assert!(a.todos.iter().all(|todo| !todo.done));
    assert_eq!(a, b);
}

#[test]
fn todos_that_do_not_fit_wait_on_the_device_until_there_is_room() {
    let mut server = Server::default();
    let max = MAX_TODOS as i64;
    let mut a = device(1..=max - 1);
    sync(&mut a, &mut server);
    let mut b = device(101..=103);
    let reply = sync(&mut b, &mut server);
    assert_eq!(server.scroll.todos().len(), MAX_TODOS);
    assert_eq!(ids(&reply.waiting), [102, 103]);
    assert_eq!(b.todos.len(), MAX_TODOS + 2);
    // 再同步一次也不會弄丟。
    sync(&mut b, &mut server);
    assert_eq!(b.todos.len(), MAX_TODOS + 2);

    remove(&mut a, 1);
    remove(&mut a, 2);
    sync(&mut a, &mut server);
    assert!(sync(&mut b, &mut server).waiting.is_empty());
    sync(&mut a, &mut server);
    assert_eq!(ids(&a.todos)[MAX_TODOS - 3..], [101, 102, 103]);
}

#[test]
fn deleting_makes_room_in_the_same_sync() {
    let mut server = Server::default();
    let mut a = device(1..=MAX_TODOS as i64);
    sync(&mut a, &mut server);
    remove(&mut a, 1);
    a.todos.push(todo(99));
    assert!(sync(&mut a, &mut server).waiting.is_empty());
    assert_eq!(a.todos.last().unwrap().id, 99);
}

#[test]
fn a_new_or_older_database_does_not_wipe_the_device() {
    let (mut a, _, _) = synced_pair();
    let before = a.todos.clone();
    let mut fresh = Server::default();
    sync(&mut a, &mut fresh);
    assert_eq!(a.todos, before);
    assert_eq!(fresh.scroll.todos(), before);
}

#[test]
fn default_todos_are_not_duplicated_or_brought_back() {
    let mut server = Server::default();
    let (mut a, mut b) = (LocalScroll::first_time(), LocalScroll::first_time());
    sync(&mut a, &mut server);
    sync(&mut b, &mut server);
    assert_eq!(b.todos, default_todos());

    // 第二件原本是完成的。別台裝置改掉、刪掉之後，剛開始用的裝置不能把它改回來。
    set_done(&mut a, 2, false);
    remove(&mut a, 1);
    sync(&mut a, &mut server);
    let mut new_device = LocalScroll::first_time();
    sync(&mut new_device, &mut server);
    assert_eq!(new_device, a);
    assert_eq!(ids(&a.todos), [2]);
    assert!(!a.todos[0].done);
}

#[test]
fn changes_made_while_waiting_for_the_reply_are_kept() {
    let (mut a, mut b, mut server) = synced_pair();
    b.todos.push(todo(40));
    remove(&mut b, 30);
    sync(&mut b, &mut server);

    a.prepare();
    let sent = a.todos.clone();
    let reply = server.handle(&a);
    set_done(&mut a, 10, true);
    remove(&mut a, 20);
    a.todos.push(todo(50));
    a.receive(&sent, reply);
    assert_eq!(ids(&a.todos), [10, 40, 50]);
    assert!(a.todos[0].done);

    sync(&mut a, &mut server);
    assert_eq!(server.scroll.todos(), a.todos);
}

#[test]
fn a_lost_reply_neither_duplicates_nor_loses_anything() {
    let (mut a, mut b, mut server) = synced_pair();
    a.todos.extend([todo(40), todo(50)]);
    a.prepare();
    server.handle(&a); // 回覆沒有送到
    remove(&mut a, 40);
    sync(&mut b, &mut server);
    set_done(&mut b, 50, true);
    sync(&mut b, &mut server);

    sync(&mut a, &mut server);
    assert_eq!(ids(&a.todos), [10, 20, 30, 50]);
    assert!(a.todos[3].done);

    // 請求沒有送到。
    a.todos.push(todo(60));
    set_done(&mut a, 10, true);
    a.prepare();
    sync(&mut a, &mut server);
    assert_eq!(ids(server.scroll.todos()), [10, 20, 30, 50, 60]);
    assert!(server.scroll.todos()[0].done);
}

/// 完成後送出，後端收下了但回覆沒送到，這時又改回未完成：以最後的決定為準。
#[test]
fn undoing_a_change_after_a_lost_reply_is_kept() {
    let (mut a, _, mut server) = synced_pair();
    set_done(&mut a, 10, true);
    a.prepare();
    server.handle(&a);
    set_done(&mut a, 10, false);
    sync(&mut a, &mut server);
    assert!(!a.todos[0].done);
    assert!(!server.scroll.todos()[0].done);
    assert!(a.unsure.is_empty());
}

/// 等回覆時，另一個分頁同步了一件新的待辦又把它刪掉，這一頁收到的回覆裡卻還有它。
#[test]
fn a_deletion_made_in_another_tab_while_waiting_is_kept() {
    let (mut a, _, mut server) = synced_pair();
    a.prepare();
    let sent = a.todos.clone();

    let mut other_tab = a.clone();
    other_tab.todos.push(todo(40));
    sync(&mut other_tab, &mut server);
    let reply = server.handle(&a);
    remove(&mut other_tab, 40);

    a = other_tab; // 兩個分頁共用同一份存檔
    a.receive(&sent, reply);
    assert_eq!(ids(&a.todos), [10, 20, 30]);
    sync(&mut a, &mut server);
    assert_eq!(ids(server.scroll.todos()), [10, 20, 30]);
}

/// 和上一個測試一樣，但另一個分頁做的是改變完成狀態。
#[test]
fn completion_changed_in_another_tab_while_waiting_is_kept() {
    let (mut a, _, mut server) = synced_pair();
    a.prepare();
    let sent = a.todos.clone();

    let mut other_tab = a.clone();
    other_tab.todos.push(todo(40));
    set_done(&mut other_tab, 10, true);
    sync(&mut other_tab, &mut server);
    let reply = server.handle(&a);
    set_done(&mut other_tab, 10, false);
    set_done(&mut other_tab, 40, true);

    a = other_tab;
    a.receive(&sent, reply);
    sync(&mut a, &mut server);
    assert_eq!(server.scroll.todos(), a.todos);
    let done: Vec<bool> = a.todos.iter().map(|todo| todo.done).collect();
    assert_eq!(done, [false, false, false, true]);
}

#[test]
fn new_ids_are_unique_ordered_and_safe_in_javascript() {
    let year_2039 = 2_177_452_800_000;
    let first = new_id(year_2039, u32::MAX, 0);
    assert!(first < 1 << 53);
    assert!(new_id(year_2039 + 1, 0, 0) > first);
    // 時鐘倒退時也比較大，而且刪掉最新的再新增，不會用到同一個編號。
    let deleted = new_id(0, 5, first);
    assert!(deleted > first);
    assert_ne!(new_id(0, 6, first), deleted);
}

#[test]
fn a_reply_over_the_limit_is_not_accepted() {
    let todos: Vec<Todo> = (0..=MAX_TODOS as i64).map(todo).collect();
    let json = serde_json::json!({ "scroll": todos, "waiting": [] }).to_string();
    assert!(serde_json::from_str::<SyncReply>(&json).is_err());
}
