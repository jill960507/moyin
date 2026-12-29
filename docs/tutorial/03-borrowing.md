# 3. 借來看，借來改

[目錄](README.md)

如果每次使用資料都要換主人，程式會很難寫。所以 Rust 可以**借用**：用一下就還，主人不變。

## 三種拿法

方法的第一個參數決定它怎麼拿這個世界：

- `&self`：借來**看**，不能改。
- `&mut self`：借來**改**，用完會還。
- `self`：直接**拿走**，呼叫的人手上就沒有了。

看兩個實際的方法：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::strands` 和 `World::set_area`

```rust
pub fn strands(&self) -> &[Strand] {
    &self.strands
}
// ……
pub fn set_area(&mut self, area: Area) {
    self.area = area;
}
```

`strands` 把墨煙借給畫面看，回傳的 `&[Strand]` 是「一串墨煙，只能看」。`set_area` 會改內容，所以用 `&mut self`。

看第一個參數就知道一個方法會不會動到資料，不用讀完內容。

## 一條重要的規則

同一時間，一份資料只能是下面其中一種：

- 很多人一起**看**，或
- 只有一個人在**改**。

所以畫面不可能讀到「改到一半」的墨煙。寫錯了不是執行時才出事，而是根本編譯不過。

## 一邊走一邊刪會撞到規則

消散的墨煙要移除。直覺的寫法是跑迴圈，看到就刪：

例子：這段編譯不過

```rust
for (i, strand) in self.strands.iter().enumerate() {
    if strand.is_gone() {
        self.strands.remove(i);
    }
}
```

迴圈正在借 `strands` 來看，`remove` 又要借它來改，違反剛才的規則。

這不是在刁難人。刪掉第 3 個之後，原本的第 4 個會往前補，迴圈接著看第 4 個位置，就漏看了一個。JavaScript 版是「從後面往前刪」來避開，但忘了這樣做也不會有人提醒。

## 分成兩步，每步只借一次

專案的做法是先全部移動，再決定留下誰：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::move_strands`

```rust
for strand in &mut self.strands {
    // ……
        strand.step(dt, &around);
    // ……
}
```

`for strand in &mut …` 表示逐一借來改。省略的部分處理線香墨煙，[第 10 章](10-incense.md)會講。

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::step`

```rust
let absorbed = &mut self.absorbed;
self.strands.retain(|strand| {
    if strand.is_gone() && !strand.is_from_todo() {
        *absorbed += 1;
    }
    !strand.is_gone() && !strand.has_faded()
});
```

**`retain`** 會走過整串，問你「這個要不要留？」回答 `true` 就留下，刪除和往前補都由它處理。

- `|strand| { … }` 是**閉包**，也就是可以當成參數傳進去的小函式，兩條直線中間是它收到的東西。
- `!` 是「不是」，`&&` 是「而且」。最後一行說的是：沒有被收服，而且也沒有淡完，就留下。
- `*absorbed += 1` 的 `*` 表示「借來的那個數字本身」，順便數收服了幾縷。

## 先抄下需要的數字

每縷墨煙移動時，都要知道現在的時間和引力。但迴圈正在借 `self.strands` 來改，不能再把整個 `self` 借給它。所以先把需要的幾個值抄出來：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::move_strands`

```rust
let around = Surroundings {
    area: self.area,
    time: self.time,
    gravity: self.gravity,
    boost: self.boost,
};
```

以後碰到借用衝突，這招很常用：**先抄出需要的小東西，再開始改大東西。**

## 迭代器：像流水線一樣接起來

煙頭自己會飄，後面的節點另外處理：

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `Strand::move_trail`

```rust
for (i, node) in self.nodes.iter_mut().enumerate().skip(1) {
```

從左讀到右：

1. `iter_mut()`：逐一借來改。
2. `enumerate()`：附上編號 0、1、2……
3. `skip(1)`：跳過第一個，因為煙頭已經移動過了。

閒置省電時要讓多出來的墨煙慢慢淡掉，也是同樣的寫法：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::fade_extra_strands`

```rust
let thoughts = self.strands.iter_mut().filter(|s| !s.is_from_todo());
let mut thoughts: Vec<_> = thoughts.collect();
```

`filter` 挑出不是待辦化成的墨煙，`collect` 把它們收成一串。收集到的是**借用**，不是複本，所以改了它就是改到原本的墨煙。`Vec<_>` 的底線是「裡面裝什麼，請編譯器自己判斷」。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=fn%20main%28%29%20%7B%0A%20%20%20%20%2F%2F%20%E6%AF%8F%E7%B8%B7%E5%A2%A8%E7%85%99%E7%9A%84%E6%B6%88%E6%95%A3%E7%A8%8B%E5%BA%A6%EF%BC%8C%E5%88%B0%201.0%20%E5%B0%B1%E8%A6%81%E7%A7%BB%E9%99%A4%0A%20%20%20%20let%20mut%20smoke%20%3D%20vec%21%5B0.2%2C%201.0%2C%201.0%2C%200.7%5D%3B%0A%0A%20%20%20%20smoke.retain%28%7Cgone%7C%20%2Agone%20%3C%201.0%29%3B%0A%0A%20%20%20%20%2F%2F%20for%20%28i%2C%20gone%29%20in%20smoke.iter%28%29.enumerate%28%29%20%7B%0A%20%20%20%20%2F%2F%20%20%20%20%20if%20%2Agone%20%3E%3D%201.0%20%7B%0A%20%20%20%20%2F%2F%20%20%20%20%20%20%20%20%20smoke.remove%28i%29%3B%0A%20%20%20%20%2F%2F%20%20%20%20%20%7D%0A%20%20%20%20%2F%2F%20%7D%0A%0A%20%20%20%20println%21%28%22%7Bsmoke%3A%3F%7D%22%29%3B%0A%7D%0A)

```rust
fn main() {
    // 每縷墨煙的消散程度，到 1.0 就要移除
    let mut smoke = vec![0.2, 1.0, 1.0, 0.7];

    smoke.retain(|gone| *gone < 1.0);

    // for (i, gone) in smoke.iter().enumerate() {
    //     if *gone >= 1.0 {
    //         smoke.remove(i);
    //     }
    // }

    println!("{smoke:?}");
}
```

1. 執行，看看哪些數字留下來。
2. 把 `retain` 那一行換成下面註解裡的迴圈，看看編譯器怎麼說。

<details>
<summary>會發生什麼事</summary>

1. 印出 `[0.2, 0.7]`，已經到 1.0 的都移除了。
2. 編譯失敗，訊息是 `cannot borrow smoke as mutable because it is also borrowed as immutable`，意思是「已經有人借去看了，不能同時借來改」。

</details>

## 重點

- `&` 借來看，`&mut` 借來改，不能同時發生。
- 要邊走邊刪，用 `retain`。
- 碰到借用衝突，先把需要的小值抄出來。

上一章：[資料長什麼樣子](02-ownership.md)
下一章：[數字的陷阱和測試](04-numbers-and-tests.md)
