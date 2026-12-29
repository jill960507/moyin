# 1. 專案骨架

[目錄](README.md)

寫功能之前，專案先決定了一件事：把程式切成五塊，每塊只負責一件事。

## crate：一塊積木

**crate** 是 Rust 的一個程式單位。分成兩種：

- 有 `src/lib.rs` 的是**函式庫**，給別人使用。`ink-core`、`scroll-types`、`ink-web` 是這種。
- 有 `src/main.rs` 的是**可以執行的程式**。`ink-desktop` 是這種。

`scroll-api` 兩個檔案都有：主要內容放在函式庫，`main.rs` 只負責啟動。這樣測試就能直接使用函式庫，不用真的開一個伺服器。

## workspace：把積木收在同一個盒子

五個 crate 放在同一個 **workspace** 裡，由最外層的 `Cargo.toml` 列出來：

出處：[Cargo.toml](../../Cargo.toml) 的 `[workspace]`

```toml
[workspace]
resolver = "3"
members = [
    "crates/ink-core",
    "crates/scroll-types",
    "crates/ink-web",
    "crates/ink-desktop",
    "crates/scroll-api",
]
```

好處是一個指令就能編譯和測試全部，而且大家用的外部套件版本一致，因為共用同一份 `Cargo.lock`。

**cargo** 是 Rust 的管家：下載套件、編譯、執行測試都由它負責，`Cargo.toml` 就是寫給它看的說明書。

## 一個 crate 使用另一個

桌面版要用墨煙核心，就在自己的 `Cargo.toml` 寫上：

出處：[ink-desktop/Cargo.toml](../../crates/ink-desktop/Cargo.toml) 的 `[dependencies]`

```toml
[dependencies]
ink-core.workspace = true
scroll-types.workspace = true
```

`.workspace = true` 的意思是「位置寫在最外層，照那邊的」。接著程式裡就能拿來用：

出處：[ink-desktop/src/main.rs](../../crates/ink-desktop/src/main.rs) 開頭

```rust
use ink_core::{Area, Edge, INCENSE_HEIGHT, Node, World};
```

名稱裡的 `-` 在程式裡要寫成 `_`，所以 `ink-core` 變成 `ink_core`。

## 預設都是私有的

Rust 的東西預設只有自己看得到，要公開就加 `pub`。看看這兩個常數：

出處：[tuning.rs](../../crates/ink-core/src/tuning.rs) 的 `SPAWN_INTERVAL` 和 `MAX_STRANDS`

```rust
pub(crate) const SPAWN_INTERVAL: f64 = 2.5;
// ……
pub const MAX_STRANDS: usize = 42;
```

- `const` 是編譯時就固定的值，執行中不會變。
- `f64` 是有小數的數字；`usize` 是不會有負數的整數，常用來表示「有幾個」。
- `pub(crate)` 表示**只有同一個 crate 看得到**。滋生間隔是核心自己的事，外面不能直接碰。
- `pub` 表示可以對外公開，所以其他 crate 看得到「最多 42 縷」。

公開得越少，以後能放心修改的地方就越多。

## 同一條規則只寫一次

待辦的上限也是一個常數：

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `MAX_TODOS`

```rust
pub const MAX_TODOS: usize = 30;
```

它本來是 10，後來改成 30。網頁、桌面和後端都使用這個常數，所以**上限本身只改了這一行**，三邊就一起變了。如果當初每個地方各寫一個 10，很容易漏改。

## 三個檢查工具

這個專案每次修改都會跑 [`scripts/check.sh`](../../scripts/check.sh)，主要是三件事：

- `cargo fmt --check`：排版是否一致。
- `cargo clippy`：找出可疑或不建議的寫法，像一位很有耐心的前輩。
- `cargo test`：執行所有測試，確認行為正確。

clippy 的規則寫在最外層的 `[workspace.lints]`，每個 crate 再用 `[lints]` 和 `workspace = true` 表示要套用。少寫這兩行就不會套用，也不會有人提醒，所以專案把它列為新增 crate 時的固定規則。

## 重點

- crate 是積木，workspace 是裝積木的盒子。
- 預設私有，需要時才加 `pub`。
- 會重複用到的規則寫成一個常數，大家都來引用。

下一章：[資料長什麼樣子](02-ownership.md)
