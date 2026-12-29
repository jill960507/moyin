# 2. 資料長什麼樣子

[目錄](README.md)

墨煙核心 `ink-core` 只做運算，不畫圖。這一章先看它怎麼用資料描述一縷墨煙。

第 2 到 4 章講的是最早的墨煙，待辦化成的煙到現在還是用它。網頁版平常飄的煙後來換成線香墨煙，等這些觀念熟了，[第 10 章](10-incense.md)再講。

## struct：把相關的資料放在一起

一縷墨煙是一串點，每個點叫做節點：

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `Node`

```rust
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Node {
    pub x: f64,
    pub y: f64,
}
```

**struct** 就是自己定義的資料形狀。`Node` 有兩個欄位：`x` 和 `y`。

## 一層包一層

節點組成墨煙，墨煙組成整個世界：

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `Strand`

```rust
pub struct Strand {
    /// `nodes[0]` 是煙頭，越後面越靠近煙尾。至少有一個節點。
    pub(crate) nodes: Vec<Node>,
    pub(crate) vx: f64,
    pub(crate) vy: f64,
```

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World`

```rust
pub struct World {
    pub(crate) area: Area,
    rng: Xoshiro256PlusPlus,
    /// 有這麼多縷墨煙時就不再滋生。
    limit: usize,
    pub(crate) strands: Vec<Strand>,
```

（兩段都只放了前幾個欄位。）

**`Vec<Node>`** 是「一串 `Node`」，可以變長變短。角括號裡寫的是裡面裝什麼。

## 所有權：每份資料都有一個主人

Rust 規定每份資料同一時間只有**一個主人**，這叫**所有權**：

- `World` 擁有一串 `Strand`。
- 每個 `Strand` 擁有自己的一串 `Node`。

主人不在了，它擁有的東西就會一起清掉。所以一縷墨煙從畫面移除時，它的節點會自動釋放。不用像 C 那樣自己歸還記憶體，也不用像 JavaScript 那樣由一個背景工作（垃圾回收）定期來清。

## 搬走和複製

把資料交給別的變數時，有兩種可能：

- **搬走（move）**：主人換人，原本的變數不能再用。`Vec` 是這樣，因為它可能很大，偷偷複製一份會很慢。
- **複製（Copy）**：兩邊各有一份。`Node` 只有兩個數字，複製很便宜，所以標上了 `Copy`。

標記寫在 struct 上面的 `derive`，意思是「請編譯器幫我寫好這些功能」：

- `Debug`：可以印出來看。
- `Clone`：可以用 `.clone()` 明確地複製一份。
- `Copy`：指定給別人時自動複製。
- `PartialEq`：可以用 `==` 比較。

`Strand` 有 `Clone` 但沒有 `Copy`，因為它裡面有 `Vec`。想複製可以，但要明確寫出 `.clone()`，讓看程式的人知道這裡有成本。

## 建立一個新的

Rust 沒有特別的建構語法，習慣上寫一個叫 `new` 的函式。範圍 `Area` 是這樣建立的：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `Area::new`

```rust
Self {
    width,
    height,
    center,
    heart_radius: (width.min(height) * HEART_RADIUS_RATIO)
        .clamp(HEART_RADIUS_MIN, HEART_RADIUS_MAX),
}
```

- `Self` 就是「正在定義的這個型別」，這裡是 `Area`。
- 欄位和變數同名時，寫一次 `width` 就好，不用寫 `width: width`。
- 最後一行沒有分號，表示「這就是函式要回傳的值」，不用寫 `return`。

外面不能自己填 `heart_radius`，因為它沒有公開。墨心大小一定照公式算出來，不可能對不上。

## 只寫不一樣的欄位

待辦化成的墨煙和一般墨煙大致相同，只有幾個欄位不一樣：

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `Strand::from_todo`

```rust
    ink: TODO_INK,
    from_todo: true,
    // 其餘的性質和一般墨煙一樣隨機。
    ..Self::new(head, rng)
}
```

`..` 的意思是「其他欄位都照這一個」。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=%23%5Bderive%28Debug%2C%20Clone%2C%20Copy%29%5D%0Astruct%20Node%20%7B%0A%20%20%20%20x%3A%20f64%2C%0A%20%20%20%20y%3A%20f64%2C%0A%7D%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20let%20a%20%3D%20Node%20%7B%20x%3A%201.0%2C%20y%3A%202.0%20%7D%3B%0A%20%20%20%20let%20mut%20b%20%3D%20a%3B%0A%20%20%20%20b.x%20%3D%209.0%3B%0A%20%20%20%20println%21%28%22a%20%3D%20%7Ba%3A%3F%7D%22%29%3B%0A%20%20%20%20println%21%28%22b%20%3D%20%7Bb%3A%3F%7D%22%29%3B%0A%0A%20%20%20%20let%20trail%20%3D%20vec%21%5Ba%2C%20b%5D%3B%0A%20%20%20%20let%20moved%20%3D%20trail%3B%0A%20%20%20%20println%21%28%22%7B%7D%20%E5%80%8B%E7%AF%80%E9%BB%9E%22%2C%20moved.len%28%29%29%3B%0A%20%20%20%20%2F%2F%20println%21%28%22%7B%7D%22%2C%20trail.len%28%29%29%3B%0A%7D%0A)

```rust
#[derive(Debug, Clone, Copy)]
struct Node {
    x: f64,
    y: f64,
}

fn main() {
    let a = Node { x: 1.0, y: 2.0 };
    let mut b = a;
    b.x = 9.0;
    println!("a = {a:?}");
    println!("b = {b:?}");

    let trail = vec![a, b];
    let moved = trail;
    println!("{} 個節點", moved.len());
    // println!("{}", trail.len());
}
```

1. 直接執行，看看 `a` 有沒有跟著 `b` 改變。
2. 拿掉最後一行開頭的 `//` 再執行，讀讀看錯誤訊息。

<details>
<summary>會發生什麼事</summary>

1. `a` 還是 1.0。`Node` 有 `Copy`，所以 `b` 是另一份。
2. 編譯失敗，訊息是 `borrow of moved value: trail`。這串節點已經搬給 `moved` 了，`trail` 不再是主人。

</details>

## 重點

- struct 描述資料的形狀，`Vec` 裝一串同類的東西。
- 每份資料只有一個主人，主人不在就自動清掉。
- 小東西可以自動複製，大東西預設是搬走。

上一章：[專案骨架](01-workspace.md)
下一章：[借來看，借來改](03-borrowing.md)
