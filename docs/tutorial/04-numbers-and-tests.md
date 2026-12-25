# 4. 數字的陷阱和測試

[目錄](README.md)

墨煙核心整天都在算數字。這一章看幾個容易出錯的地方，以及怎麼用測試守住。

## NaN：會傳染的壞數字

0.0 除以 0.0 會得到 **NaN**，意思是「不是一個數字」。麻煩的是，任何計算碰到它，結果也變成 NaN。墨煙的座標只要壞一次，之後就一直是壞的。

墨煙剛好在中心時，距離是 0，算方向就會除以 0。所以先避開：

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `toward_center`

```rust
let distance = dx.hypot(dy);
let distance = if distance == 0.0 { 1.0 } else { distance };
(dx / distance, dy / distance, distance)
```

這幾行還有三個小觀念：

- `hypot` 用兩個方向的差算出直線距離，也就是畢氏定理。
- Rust 的 `if` 本身就有值，可以直接放在 `=` 右邊。
- 可以用同一個名字再宣告一次 `distance`，後面就用新的值。這叫**遮蔽**。

最後一行用小括號一次回傳三個值，叫做 **tuple**。

## clamp：壓回合理範圍

使用者可以調整墨煙多久生成一縷，但最快 0.5 秒、最慢 10 秒：

出處：[tuning.rs](../../crates/ink-core/src/tuning.rs) 的 `SPAWN_INTERVAL_RANGE`

```rust
pub(crate) const SPAWN_INTERVAL_RANGE: std::ops::RangeInclusive<f64> = 0.5..=10.0;
```

`0.5..=10.0` 是一個**範圍**，`=` 表示包含最後的 10.0。

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::set_spawn_interval`

```rust
pub fn set_spawn_interval(&mut self, seconds: f64) {
    if !seconds.is_nan() {
        self.spawn_interval =
            seconds.clamp(*SPAWN_INTERVAL_RANGE.start(), *SPAWN_INTERVAL_RANGE.end());
    }
}
```

`clamp` 會把太小的變成 0.5，太大的變成 10。但 **NaN 經過 `clamp` 還是 NaN**，而且 NaN 和任何數字比較都是 `false`，墨煙就永遠不會再生成。所以要先擋掉。

`spawn_interval` 這個欄位沒有公開，外面只能透過這個方法修改。規則只寫一次，沒有人繞得過去。

## usize 不能是負的

閒置時最多留 14 縷。要算「多出幾縷」，直覺是相減，但如果現在只有 5 縷，5 - 14 就會出問題，因為 `usize` 沒有負數。平常開發時程式會直接停下來（Rust 叫做 **panic**）。

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::fade_extra_strands`

```rust
thoughts
    .len()
    .saturating_sub(limit)
    .min(REST_FADING_AT_ONCE)
```

**`saturating_sub`** 是「減到 0 為止」。5 減 14 得到 0，剛好就是「沒有多出來的」。後面的 `min` 表示一次最多淡掉 3 縷。

## 可以重複的亂數

墨煙出現的位置是隨機的，那要怎麼測試？

電腦的亂數其實是照公式算出來的。起點（**seed**）一樣，整串數字就一樣：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::with_strands`

```rust
rng: Xoshiro256PlusPlus::seed_from_u64(seed),
```

平常玩的時候每次給不同的 seed，測試時給固定的 seed，就能得到一模一樣的過程。

程式指定了 `Xoshiro256PlusPlus` 這個公式，而不是套件的預設值，因為預設的公式可能隨套件更新而改變。

## 寫一個測試

有了固定的 seed，就能測試「同樣的 seed，結果完全一樣」：

出處：[tests.rs](../../crates/ink-core/src/tests.rs) 的 `same_seed_gives_identical_worlds`

```rust
assert_eq!(play(1), play(1));
assert_ne!(play(1).strands(), play(2).strands());
```

`play` 會跑一整段遊戲再回傳世界。`assert_eq!` 要求兩邊相等，`assert_ne!` 要求不相等。只要不符合，測試就失敗。

再看一個，確認墨煙不會超過上限：

出處：[tests.rs](../../crates/ink-core/src/tests.rs) 的 `spawning_stops_at_the_limit`

```rust
#[test]
fn spawning_stops_at_the_limit() {
    let mut world = World::new(3, desktop());
    let mut most = 0;
    run(&mut world, 150.0, |w| most = most.max(w.strands().len()));
    assert_eq!(most, MAX_STRANDS);
}
```

- `#[test]` 標記這是測試，`cargo test` 會自動找到它。
- `let mut` 表示這個變數之後會改變。Rust 的變數預設不能改。
- 測試推進了 150 秒的遊戲時間，記下最多出現幾縷。核心不用等畫面，所以很快就跑完。

這些測試檢查的是**行為**，沒有寫死「第 3 縷的座標應該是 123.4」。以後調整飄動的公式時，只要行為沒壞，測試就不用改。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=fn%20main%28%29%20%7B%0A%20%20%20%20let%20too_fast%3A%20f64%20%3D%200.1%3B%0A%20%20%20%20let%20too_slow%3A%20f64%20%3D%2099.0%3B%0A%20%20%20%20println%21%28%22%7B%7D%22%2C%20too_fast.clamp%280.5%2C%2010.0%29%29%3B%0A%20%20%20%20println%21%28%22%7B%7D%22%2C%20too_slow.clamp%280.5%2C%2010.0%29%29%3B%0A%20%20%20%20println%21%28%22%7B%7D%22%2C%20f64%3A%3ANAN.clamp%280.5%2C%2010.0%29%29%3B%0A%0A%20%20%20%20let%20waited%20%3D%203.0%3B%0A%20%20%20%20println%21%28%22%7B%7D%22%2C%20waited%20%3E%3D%20f64%3A%3ANAN%29%3B%0A%0A%20%20%20%20let%20few%3A%20usize%20%3D%205%3B%0A%20%20%20%20println%21%28%22%7B%7D%22%2C%20few.saturating_sub%2814%29%29%3B%0A%7D%0A)

```rust
fn main() {
    let too_fast: f64 = 0.1;
    let too_slow: f64 = 99.0;
    println!("{}", too_fast.clamp(0.5, 10.0));
    println!("{}", too_slow.clamp(0.5, 10.0));
    println!("{}", f64::NAN.clamp(0.5, 10.0));

    let waited = 3.0;
    println!("{}", waited >= f64::NAN);

    let few: usize = 5;
    println!("{}", few.saturating_sub(14));
}
```

1. 先猜每一行會印出什麼，再執行。
2. 把 `few` 改成 20，再看最後一行。

<details>
<summary>會發生什麼事</summary>

1. 依序是 `0.5`、`10`、`NaN`、`false`、`0`。編譯器還會主動警告你：和 NaN 比大小沒有意義。
2. 最後一行變成 `6`，因為 20 減 14 是 6。

</details>

## 重點

- NaN 會傳染，要在入口擋掉。
- `usize` 相減前，先想想會不會變成負的。
- 固定 seed，隨機的東西也能測試。

上一章：[借來看，借來改](03-borrowing.md)
下一章：[把 Rust 放進網頁](05-wasm.md)
