# 8. 桌面版

[目錄](README.md)

`ink-desktop` 用 **macroquad** 套件開視窗。墨煙怎麼動用的是同一個 `ink-core`，待辦規則用的是同一個 `scroll-types`，這裡沒有重寫任何一條規則。

## 遊戲迴圈

網頁版由瀏覽器通知「該畫下一格了」，桌面版則自己跑一個迴圈。每一格依序做四件事：讀輸入、推進、畫圖、等下一格。

出處：[ink-desktop/src/main.rs](../../crates/ink-desktop/src/main.rs) 的 `run`

```rust
loop {
    let dt = get_frame_time();
    // ……
    world.set_pressing(hold.active);
    // ……
    painter.draw(&world, &desk, &layout, hold.active, mouse, dt);
    // ……
    next_frame().await;
}
```

- `loop` 是沒有終點的迴圈，直到視窗關閉。
- `dt` 是距離上一格過了幾秒。墨煙照時間移動，不照格數，所以電腦快慢不會影響飄動的速度。怎麼把 `dt` 換成墨煙的步數，[第 10 章](10-incense.md)會講。
- `next_frame().await` 是「這一格做完了，下一格再叫我」。又看到上一章的 `.await` 了。

`painter.draw` 收到的都是 `&world` 這種借用，所以從參數就看得出來：畫圖不會改到墨煙。

## 帶資料的 enum

滑鼠點下去，可能點到好幾種東西：

出處：[layout.rs](../../crates/ink-desktop/src/layout.rs) 的 `Hit`

```rust
pub enum Hit {
    Ink,
    Toggle(i64),
    Delete(i64),
    Submit,
    Nothing,
}
```

enum 的每一種可以**帶著資料**。`Delete(i64)` 同時說明「點到刪除」和「是哪一筆」，不會出現「要刪除，但不知道刪哪筆」。

出處：[ink-desktop/src/main.rs](../../crates/ink-desktop/src/main.rs) 的 `run`

```rust
match layout.hit(mouse) {
    Hit::Ink => hold.start(),
    Hit::Toggle(id) => desk.toggle(id),
    Hit::Delete(id) => desk.delete(id),
    Hit::Submit => submit(&mut desk, &mut layout),
    Hit::Nothing => {}
}
```

`match` 順便把裡面的編號拿出來用。

## Option：可能沒有

很多語言用 `null` 表示「沒有」，忘記檢查就會出錯。Rust 用 **`Option`**，也是一個 enum：

- `Some(…)`：有，裡面是值。
- `None`：沒有。

出處：[desk.rs](../../crates/ink-desktop/src/desk.rs) 的 `Desk::toggle`

```rust
pub fn toggle(&mut self, id: i64) {
    if let Some(todo) = self.todos.iter().find(|todo| todo.id == id) {
        let result = self.store.set_done(id, !todo.done);
        self.report(result);
    }
}
```

`find` 不一定找得到，所以回傳 `Option`。`if let Some(todo)` 是「如果有，就取名為 `todo`，做裡面的事」。找不到就什麼都不做。

## trait：只說能做什麼

待辦可以只存成檔案，也可以再和後端同步。操作卷軸的程式不該在意這件事，所以先列出「能存待辦的東西」要會做什麼：

出處：[ink-desktop/src/store.rs](../../crates/ink-desktop/src/store.rs) 的 `TodoStore`

```rust
pub trait TodoStore {
    /// 全部的待辦。和別台裝置合併後可能暫時超過上限，所以不是 `Scroll`。
    fn list(&self) -> Result<Vec<Todo>, StoreError>;
    /// 新增一筆未完成的待辦，編號由存放的地方決定。
    fn add(&mut self, text: TodoText) -> Result<Todo, StoreError>;
    fn set_done(&mut self, id: i64, done: bool) -> Result<(), StoreError>;
    fn delete(&mut self, id: i64) -> Result<(), StoreError>;
```

**trait** 像一份工作說明：只寫要會做哪些事，不管怎麼做。`JsonStore` 用檔案做到這些事，所以它可以上工。

前面看過的 `From`、`TryFrom`、`Display` 其實也都是 trait，只是由 Rust 標準函式庫定義。

## 泛型：任何符合條件的都可以

出處：[desk.rs](../../crates/ink-desktop/src/desk.rs) 的 `impl<S: TodoStore> Desk<S>`

```rust
impl<S: TodoStore> Desk<S> {
```

讀作「`S` 可以是任何型別，只要它做得到 `TodoStore` 列的事」。這叫**泛型**。

馬上就有好處：正式執行時用會存檔也會同步的 `SyncedStore`（下一章會講），測試時換成只放在記憶體的 `MemoryStore`，`Desk` 一行都不用改。測試還可以讓它假裝故障，檢查出錯時畫面怎麼反應。

## 閉包：把「要怎麼改」傳進去

每次修改待辦檔，都要做同一套動作：鎖住、讀出、修改、存回去。只有「修改」那一步不一樣，所以專案把共同的部分寫成 `change`，不同的部分用閉包傳進去：

出處：[ink-desktop/src/store.rs](../../crates/ink-desktop/src/store.rs) 的 `JsonStore::set_done`

```rust
self.change(|scroll| {
    let todo = scroll.todos.iter_mut().find(|todo| todo.id == id);
    todo.ok_or(StoreError::NotFound)?.done = done;
    Ok(())
})
```

- 閉包可以直接使用外面的變數，這裡用到了 `id` 和 `done`。
- `ok_or` 把 `Option` 變成 `Result`：找到就是成功，找不到就是 `NotFound` 這個錯誤。接著就能用 `?`。

## 存檔的兩個小心

**寫到一半當機怎麼辦？** 先寫到旁邊的暫存檔，完整寫好再換成正式的名字：

出處：[ink-desktop/src/store.rs](../../crates/ink-desktop/src/store.rs) 的 `JsonStore::save`

```rust
file.sync_all()?;
fs::rename(&draft, &self.path)
```

這樣在換名字之前，舊檔都是完整的。

**同時開兩個視窗怎麼辦？** 甲讀出、乙讀出、甲存回、乙存回，甲的修改就被蓋掉了。所以修改前先鎖住，另一個要等。這和上一章的交易是同一個道理：**讀和寫要當成一件事。**

審查時還抓到一個類似的問題：甲視窗準備收服一筆已完成的待辦，乙視窗剛好把它改回未完成。如果甲相信自己畫面上的舊資料，就會刪掉還沒做完的事。所以 `release` 會在鎖住之後，重新確認檔案裡的狀態。

## 閒置時真的休息

放著 20 秒沒有操作，畫面就從每秒 60 格降到 30 格。迴圈中間多出來的時間，程式會真的睡著：

出處：[ink-desktop/src/rest.rs](../../crates/ink-desktop/src/rest.rs) 的 `wait`

```rust
let fps = if resting { REST_FPS } else { ACTIVE_FPS };
Duration::from_secs_f64(1.0 / fps).saturating_sub(spent + EARLY)
```

`Duration` 是標準函式庫的「一段時間」，用它就不會搞混秒和毫秒。這裡又出現第 4 章的 `saturating_sub`：如果這一格已經花太久，就睡 0 秒，不會變成負的。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=trait%20Store%20%7B%0A%20%20%20%20fn%20count%28%26self%29%20-%3E%20usize%3B%0A%7D%0A%0Astruct%20Memory%20%7B%0A%20%20%20%20todos%3A%20Vec%3CString%3E%2C%0A%7D%0A%0Aimpl%20Store%20for%20Memory%20%7B%0A%20%20%20%20fn%20count%28%26self%29%20-%3E%20usize%20%7B%0A%20%20%20%20%20%20%20%20self.todos.len%28%29%0A%20%20%20%20%7D%0A%7D%0A%0Astruct%20Fixed%28usize%29%3B%0A%0Aimpl%20Store%20for%20Fixed%20%7B%0A%20%20%20%20fn%20count%28%26self%29%20-%3E%20usize%20%7B%0A%20%20%20%20%20%20%20%20self.0%0A%20%20%20%20%7D%0A%7D%0A%0Afn%20welcome%3CS%3A%20Store%3E%28store%3A%20%26S%29%20%7B%0A%20%20%20%20println%21%28%22%E5%8D%B7%E8%BB%B8%E4%B8%8A%E6%9C%89%20%7B%7D%20%E4%BB%B6%E4%BA%8B%22%2C%20store.count%28%29%29%3B%0A%7D%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20let%20memory%20%3D%20Memory%20%7B%0A%20%20%20%20%20%20%20%20todos%3A%20vec%21%5B%22%E6%8A%84%E5%AF%AB%E5%BF%83%E7%B6%93%22.to_owned%28%29%5D%2C%0A%20%20%20%20%7D%3B%0A%20%20%20%20welcome%28%26memory%29%3B%0A%20%20%20%20welcome%28%26Fixed%2830%29%29%3B%0A%7D%0A)

```rust
trait Store {
    fn count(&self) -> usize;
}

struct Memory {
    todos: Vec<String>,
}

impl Store for Memory {
    fn count(&self) -> usize {
        self.todos.len()
    }
}

struct Fixed(usize);

impl Store for Fixed {
    fn count(&self) -> usize {
        self.0
    }
}

fn welcome<S: Store>(store: &S) {
    println!("卷軸上有 {} 件事", store.count());
}

fn main() {
    let memory = Memory {
        todos: vec!["抄寫心經".to_owned()],
    };
    welcome(&memory);
    welcome(&Fixed(30));
}
```

1. 執行，看看同一個 `welcome` 怎麼配合兩種存放方式。
2. 自己加一個 `struct Broken;`，實作 `Store`，讓 `count` 永遠回傳 0，再交給 `welcome`。

<details>
<summary>參考做法</summary>

例子：加在 `fn main` 前面

```rust
struct Broken;

impl Store for Broken {
    fn count(&self) -> usize {
        0
    }
}
```

然後在 `main` 裡加上 `welcome(&Broken);`，會印出「卷軸上有 0 件事」。`welcome` 完全不用改。

</details>

## 重點

- 遊戲迴圈：讀輸入、推進、畫圖、等下一格。
- `Option` 表示可能沒有，逼你先想好沒有時怎麼辦。
- trait 說「能做什麼」，泛型說「符合的都可以」。
- 共用的步驟寫一次，不同的部分用閉包傳進去。

想自己編譯桌面版，看[在 Windows 上編譯和執行](../windows.md)。

上一章：[待辦後端](07-backend.md)
下一章：[同步](09-sync.md)
