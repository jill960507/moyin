# 9. 同步

[目錄](README.md)

到上一章為止，網頁版和桌面版各自記自己的待辦。這一章把它們接到同一個後端：在網頁寫一筆，桌面版也看得到。後端沒開的時候，兩邊照常能用。

這裡用桌面版的程式說明，因為它多了一個新主題：**同時做兩件事**。

## 離線優先：網路只是在旁邊幫忙

最直覺的做法是每次操作都去問後端。但後端沒開就不能用，網路慢畫面也會卡住。

這個專案反過來做：

- 畫面**只讀寫自己電腦上的檔案**，永遠很快。
- 另外有人在旁邊慢慢和後端核對。連不上就算了，下次再試。

這叫**離線優先**。

## 怎麼知道離線時改了什麼

不用記下每個動作，只要多留一份舊的：

出處：[scroll-types/src/sync.rs](../../crates/scroll-types/src/sync.rs) 的 `LocalScroll`

```rust
pub struct LocalScroll {
    pub todos: Vec<Todo>,
    /// 上次和後端一致時的樣子。
    pub base: Vec<Todo>,
```

把現在的 `todos` 和上次的 `base` 放在一起比：

- `todos` 有、`base` 沒有：新增的。
- `base` 有、`todos` 沒有：刪掉的。
- 兩邊都有，但完成狀態不同：改過的。

如果只有 `todos`，看到後端多出一筆時，就分不出是「別台新增的」還是「我這台刪掉的」。

合併的規則放在 `scroll-types`，所以網頁、桌面和後端用的是同一份。各種情況怎麼處理，寫在[待辦同步規則](../sync.md)。

## 包一層，多一個功能

上一章的 `JsonStore` 已經會存檔了。要加上同步，不用改寫它，把它包起來就好：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `SyncedStore`

```rust
pub struct SyncedStore {
    local: JsonStore,
    changed: Sender<()>,
    news: Receiver<News>,
}
```

存檔的事都轉交給裡面的 `local`，成功後再通知一聲「待辦改了」：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `SyncedStore::set_done`

```rust
fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError> {
    self.change(|local| local.set_done(id, done))
}
```

`SyncedStore` 也實作了 `TodoStore`，所以上一章的 `Desk<S>` 可以直接換用它。當初把「存待辦」寫成 trait，好處在這裡兌現了。

## trait 可以附上預設做法

畫面想知道同步的結果，所以 `TodoStore` 多了一個函式 `news`。但不會同步的存法根本沒有消息可以回報，怎麼辦？

出處：[ink-desktop/src/store.rs](../../crates/ink-desktop/src/store.rs) 的 `TodoStore`

```rust
fn news(&mut self) -> Option<News> {
    None
}
```

trait 裡的函式可以直接寫好內容，當作**預設做法**。`JsonStore` 什麼都不用加，問它就回答「沒有消息」；`SyncedStore` 再寫自己的版本。

## 執行緒：另外請一個人

畫面每秒要畫 60 次，不能停下來等網路。所以開另一條**執行緒**，就像另外請一個人專門跑腿：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `SyncedStore::start`

```rust
thread::spawn(move || keep_syncing(&store, backend, &changes, &reporter));
```

`thread::spawn` 會開始一條新的執行緒，執行傳進去的閉包。

閉包平常是**借用**外面的變數。但新的執行緒可能活得比這個函式久，等函式結束，借來的東西就不在了。加上 **`move`**，閉包會把用到的變數**整個搬走**，成為它們的主人。這就是第 2 章的所有權。

忘記寫 `move` 時編譯不會過。很多語言裡，這種錯要等到執行時偶爾當機才會發現。

## channel：兩條執行緒怎麼說話

**channel** 像一條單向的傳送帶：一端 `Sender` 放東西，另一端 `Receiver` 拿東西。這裡用了兩條：

- `changed`：畫面告訴執行緒「待辦改了」。內容是 `()`，因為只要知道有這件事就夠了。
- `news`：執行緒告訴畫面「同步的結果」。

畫面這邊問一下就走，沒有消息也不等：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `SyncedStore::news`

```rust
fn news(&mut self) -> Option<News> {
    self.news.try_recv().ok()
}
```

執行緒那邊則可以安心地等：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `keep_syncing`

```rust
match changes.recv_timeout(SYNC_EVERY) {
    // 等到停下來一會兒才送。
    Ok(()) => while changes.recv_timeout(AFTER_CHANGE).is_ok() {},
    Err(RecvTimeoutError::Timeout) => {}
    Err(RecvTimeoutError::Disconnected) => return,
}
```

`recv_timeout` 是「等消息，但最多等這麼久」。`match` 列出三種結果：

1. **有人改了待辦。** 再等到 0.3 秒內都沒有新動作才繼續，連續勾好幾筆就只送一次。
2. **10 秒到了。** 什麼都不用做，直接進入下一輪同步，看看別台有沒有改變。
3. **另一端不在了。** 視窗關掉時 `Sender` 會被清掉，執行緒收到這個結果就自己結束。

一行等待，同時做到「有改變就同步」、「定時同步」和「該收工時收工」。

## 等網路時，不要鎖著門

同步一次的步驟是這樣：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `exchange`

```rust
let turn = store.sync_turn()?;
// 先存檔再送。
let outgoing = store.change(|scroll| {
    scroll.prepare();
    Ok(scroll.clone())
})?;
let reply = send(&outgoing)?;
// ……
store.change(|scroll| {
    scroll.receive(&outgoing.todos, reply);
    Ok(())
})?;
```

上一章說過，`change` 會先鎖住檔案再修改。如果從頭鎖到尾，等後端回覆的那幾秒，使用者就不能存檔。所以這裡有**兩個鎖**：

- **存檔的鎖**：只在兩次 `change` 裡面短暫鎖住，中間等網路時是打開的。
- **同步的鎖**（`sync_turn`）：從頭鎖到尾，但只讓別的視窗晚一點同步，不影響存檔。

那等待期間又改了待辦怎麼辦？`receive` 會拿送出時的內容 `outgoing` 來比，把這段期間的改變留下來。

使用鎖的原則是：**鎖住的時間越短越好，尤其不要鎖著等網路。**

## 把「怎麼送」當成參數

`exchange` 沒有寫死要用什麼方式連線，而是請呼叫的人傳進來：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `exchange`

```rust
send: impl FnOnce(&LocalScroll) -> Result<SyncReply, SyncError>,
```

`impl FnOnce(…) -> …` 的意思是「任何能這樣呼叫的函式或閉包」，`Once` 表示只會呼叫一次。

正式執行時傳入真的連線，測試時傳入假的後端，還可以安排平常很難遇到的時機，例如「剛好在等回覆時新增一筆」：

出處：[sync/tests.rs](../../crates/ink-desktop/src/sync/tests.rs) 的 `changes_made_while_waiting_for_the_reply_are_kept`

```rust
exchange(&store, |outgoing| {
    let reply = backend.handle(outgoing);
    window.add(text("新的")).unwrap();
```

這種問題如果靠手動測試，可能試一百次才碰到一次。

## 錯誤再合一次

同步可能在三個地方失敗：檔案、網路，或看不懂回覆。和第 7 章的 `ApiError` 一樣，用一個 enum 收在一起：

出處：[ink-desktop/src/sync.rs](../../crates/ink-desktop/src/sync.rs) 的 `SyncError`

```rust
enum SyncError {
    Store(StoreError),
    Http(ureq::Error),
    /// 連上了，但回覆不是同步的結果，可能是別的程式佔用了這個埠號。
    Json(serde_json::Error),
}
```

前兩種寫好了 `From`，所以 `exchange` 裡只要寫 `?`。對畫面來說，哪一種失敗都一樣是 `News::Offline`：待辦還在自己的電腦上，之後會自動再試。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=use%20std%3A%3Async%3A%3Ampsc%3A%3Achannel%3B%0Ause%20std%3A%3Athread%3B%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20let%20%28sender%2C%20inbox%29%20%3D%20channel%28%29%3B%0A%0A%20%20%20%20let%20worker%20%3D%20thread%3A%3Aspawn%28move%20%7C%7C%20%7B%0A%20%20%20%20%20%20%20%20while%20let%20Ok%28todo%29%20%3D%20inbox.recv%28%29%20%7B%0A%20%20%20%20%20%20%20%20%20%20%20%20println%21%28%22%E5%90%8C%E6%AD%A5%EF%BC%9A%7Btodo%7D%22%29%3B%0A%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20%20%20println%21%28%22%E6%B2%92%E6%9C%89%E4%BA%BA%E6%9C%83%E5%86%8D%E5%82%B3%E8%A9%B1%EF%BC%8C%E6%94%B6%E5%B7%A5%22%29%3B%0A%20%20%20%20%7D%29%3B%0A%0A%20%20%20%20sender.send%28%22%E6%8A%84%E5%AF%AB%E5%BF%83%E7%B6%93%22%29.unwrap%28%29%3B%0A%20%20%20%20sender.send%28%22%E6%B3%A1%E4%B8%80%E5%A3%BA%E8%8C%B6%22%29.unwrap%28%29%3B%0A%20%20%20%20drop%28sender%29%3B%0A%0A%20%20%20%20worker.join%28%29.unwrap%28%29%3B%0A%7D%0A)

```rust
use std::sync::mpsc::channel;
use std::thread;

fn main() {
    let (sender, inbox) = channel();

    let worker = thread::spawn(move || {
        while let Ok(todo) = inbox.recv() {
            println!("同步：{todo}");
        }
        println!("沒有人會再傳話，收工");
    });

    sender.send("抄寫心經").unwrap();
    sender.send("泡一壺茶").unwrap();
    drop(sender);

    worker.join().unwrap();
}
```

1. 執行，看看兩條執行緒怎麼合作。
2. 刪掉 `move` 再執行，看看編譯器怎麼說。
3. 把 `move` 放回去，改成刪掉 `drop(sender);`。先想想會怎樣，再執行。

<details>
<summary>會發生什麼事</summary>

1. 先印出兩筆同步，最後印出「沒有人會再傳話，收工」。
2. 編譯失敗，訊息裡有 `cannot be shared between threads safely`。沒有 `move` 就只是借用，而 `Receiver` 只能由一條執行緒使用，不能兩邊共用。
3. 兩筆都會印出來，但程式不會結束。`sender` 還在，執行緒就一直等下一句話；`join` 又在等執行緒結束，兩邊互相等。Playground 過一陣子會強制停止它。

</details>

## 重點

- 離線優先：先存在本機，網路在旁邊補上。
- 留一份「上次一致時的樣子」，相比就知道改了什麼。
- `move` 把變數交給新的執行緒，channel 讓兩邊傳話。
- 鎖住的時間越短越好。

## 讀完之後

從一個空的 workspace 到這裡，你看過了 Rust 最常用的觀念，而且每一個都是真的在專案裡解決了問題。想複習時，可以從目錄的[忘記時回來查](README.md#忘記時回來查)找到對應的章節。

想在自己的電腦上試同步，看[待辦同步規則](../sync.md)裡的步驟。

上一章：[桌面版](08-desktop.md)
回到[目錄](README.md)
