# 10. 線香墨煙

[目錄](README.md)

前面的墨煙像一條拖著尾巴的線：煙頭往前飄，後面的點跟著走。後來平常飄的煙換成了**線香墨煙**：像線香冒出來的煙，會展開、翻捲，長按時一段一段被吸進太極，放開後從原地繼續飄。

網頁版和桌面版用的是同一套動作，待辦化成的煙則沒有換。這一章看新舊兩種煙怎麼放在同一個核心裡，以及怎麼記住一縷煙「正在做什麼」。

## 新舊並存：Option 和 Box

出處：[strand.rs](../../crates/ink-core/src/strand.rs) 的 `Strand`

```rust
pub(crate) incense: Option<Box<LivePlume>>,
```

從裡面往外讀：

- `LivePlume` 是線香煙的資料。
- **`Box`** 把資料放到另一塊記憶體，自己只留下位置。`LivePlume` 比較大，用了 `Box`，沒有線香的墨煙就不用替它留空間。
- `Option` 是第 8 章看過的「可能沒有」。`None` 就是原本的煙。

`Box` 一樣只有一個主人。墨煙移除時，它指到的資料也會一起清掉。

移動時看有沒有線香，決定走哪條路：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::move_strands`

```rust
if let Some(incense) = &mut strand.incense {
    strand.born = (strand.born + dt / BIRTH_SECONDS).min(1.0);
    if incense.step(self.time, self.area.center, dt, self.pressing) {
        strand.dissolve = DISSOLVED;
    }
} else {
    strand.step(dt, &around);
}
```

第一行已經把 `strand.incense` 借來改了，為什麼還能改 `strand.born`？因為它們是**不同的欄位**。編譯器分得出來，兩邊不會互相干擾，所以放行。

`incense.step` 回傳 `true` 表示這縷煙剛被吸完。接著只要把 `dissolve` 設成「已消散」，第 3 章的 `retain` 就會照舊移除它並加上收服數，不用另外寫一套。

## 用 enum 記住現在的狀態

被長按過的煙會經歷三種狀態：

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `Motion`

```rust
enum Motion {
    Pulling { seconds: f64, moved: bool },
    Drifting { seconds: f64 },
    Absorbed,
}
```

- `Pulling`：正在被吸。記著吸了幾秒，以及有沒有真的被拉動。
- `Drifting`：放開了，自己飄。記著飄了幾秒。
- `Absorbed`：吸完了，不需要再記什麼。

如果改用三個 `bool`，就可能出現「同時在吸、又已經吸完」這種不合理的組合。enum 一次只能是其中一種，而且每種只帶自己需要的資料。

這種「在幾個狀態之間切換」的寫法叫**狀態機**。

## 換狀態時，match 逼你想清楚

長按的每一格都從這裡開始：

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `PlumeMotion::pull`

```rust
let (seconds, moved) = match self.state {
    Motion::Pulling { seconds, moved } => (seconds + dt, moved),
    Motion::Drifting { .. } => (dt, true),
    Motion::Absorbed => return false,
};
```

一行回答一種情況：

1. 本來就在吸：時間繼續累加。
2. 放開後又按下：時間重新算，但煙的位置沒有動，所以會從當下的地方再被牽走。
3. 已經吸完：直接結束。

`{ .. }` 表示「裡面的資料我用不到」。以後如果多加一種狀態，像這樣逐一列出的 `match` 都會編譯失敗，提醒你把新的情況補上。

## 第一次長按才建立

沒被按過的煙，形狀可以直接用公式算出來。按下去之後，每一段的位置和速度都不同，才需要逐段記錄：

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `LivePlume::step`

```rust
let motion = self
    .motion
    .get_or_insert_with(|| PlumeMotion::new(self.source, before, time - dt));
```

**`get_or_insert_with`** 的意思是「有就拿出來，沒有就用這個閉包做一個放進去」。閉包只在真的沒有時才執行，所以第二格之後不會重做。

如果只是輕點一下，煙還沒被拉動，就把這份記錄丟掉：

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `LivePlume::step`

```rust
.is_some_and(|motion| matches!(motion.state, Motion::Pulling { moved: false, .. }))
```

- `is_some_and`：有值，而且值符合條件。
- `matches!`：是不是長這個樣子。這裡問的是「在吸，但還沒拉動」。

## 需要時才算：回傳迭代器

一縷煙有一百多個取樣點。產生它們的函式沒有回傳 `Vec`：

出處：[incense.rs](../../crates/ink-core/src/incense.rs) 的 `IncensePlume::samples`

```rust
pub fn samples(&self, time: f64) -> impl Iterator<Item = IncenseSample> + '_ {
```

`impl Iterator<Item = IncenseSample>` 是「某一種迭代器，會一個一個給你 `IncenseSample`」。它像一條還沒開動的流水線，有人來拿才算下一個，不必先用一個 `Vec` 裝滿全部。

最後的 `'_` 表示這條流水線還借著 `self`，所以用完之前，那縷煙不能被改掉或清掉。

放開後飄動時，兩條流水線會並排走：

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `PlumeMotion::drift`

```rust
for (parcel, shape) in self.parcels.iter_mut().zip(self.plume.samples(self.clock)) {
```

**`zip`** 像拉鍊，把兩邊的第 1 個配第 1 個、第 2 個配第 2 個。這裡左邊是每一段煙目前的狀態，右邊是它這一刻該有的粗細和濃淡。不用自己管編號，也就不會配錯。

## 快慢不同的裝置，追上的速度要一樣

煙的速度不會瞬間改變，而是每一格往目標靠近一點。如果寫成「每格靠近 10%」，每秒 60 格就會比 30 格快很多。

出處：[motion.rs](../../crates/ink-core/src/incense/motion.rs) 的 `PlumeMotion::pull`

```rust
let follow = 1.0 - (-dt * 8.0).exp();
```

`dt` 是這一格過了幾秒，`exp` 是指數函數。目標不變時，用這個公式，走一次 1/30 秒和走兩次 1/60 秒，靠近的程度一樣。記得用途就好，公式不用背。

## 固定步長：把時間存起來再花

目標其實一直在變，所以光靠公式，不同裝置還是會有一點差別。網頁版和桌面版因此都規定：墨煙**每一步固定走 1/60 秒**。

但螢幕不一定剛好每秒 60 格，所以桌面版先把經過的時間存起來，存夠一步才走一步：

出處：[ink-desktop/src/main.rs](../../crates/ink-desktop/src/main.rs) 的 `run`

```rust
accumulated += f64::from(dt).clamp(0.0, 0.05);
while accumulated >= SMOKE_STEP {
    world.step(SMOKE_STEP);
    accumulated -= SMOKE_STEP;
}
```

- 閒置時每秒 30 格，一格大約走兩步。
- 螢幕更快時，有些格存得不夠，就先不走。
- `clamp` 讓一格最多存 0.05 秒。電腦卡住很久再回來，煙不會一口氣補走好幾百步。

`while` 是「條件成立就一直做」，剩下不夠一步的時間會留到下一格。

## 視窗大小不同，煙的世界一樣大

線香墨煙永遠在 640 × 600 的場景裡飄，畫的時候才放大或縮小到實際的視窗。墨心的位置也要跟著換算：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `Area::incense_scene`

```rust
pub fn incense_scene(self) -> Self {
    Self::new(
        INCENSE_WIDTH,
        INCENSE_HEIGHT,
        Node {
            x: self.center.x * INCENSE_WIDTH / self.width.max(1.0),
            y: self.center.y * INCENSE_HEIGHT / self.height.max(1.0),
        },
    )
}
```

這裡的參數是 `self`，也就是第 3 章說的「直接拿走」。不過 `Area` 有 `Copy`，拿走的是一份複本，呼叫的人手上那份還能用。

這段換算原本寫在網頁版。桌面版也需要時，就搬進核心，兩邊共用，不必各寫一份。

## 同一個籃子重複用

核心不知道畫面怎麼畫，所以畫的方法由外面用閉包傳進來：

出處：[world.rs](../../crates/ink-core/src/world.rs) 的 `World::paint_incense`

```rust
pub fn paint_incense(
    &self,
    points: &mut Vec<IncensePaintPoint>,
    mut draw: impl FnMut(&[IncensePaintPoint]),
) {
    for strand in &self.strands {
        let visibility = strand.visibility();
        if let Some(incense) = &strand.incense
            && visibility > 0.01
        {
            incense.paint(self.time, visibility, points);
            draw(points);
        }
    }
}
```

- `points` 是借來的籃子。每縷煙裝進去、交給 `draw`、下一縷再倒掉重裝，不必每次要新的記憶體。
- `FnMut` 是「可以呼叫很多次，而且可以改到外面變數的閉包」。
- `if let … && …` 把「有線香」和「看得見」寫在同一個條件裡。

`draw` 只借到籃子來看，不能把它留著。下一縷會蓋掉內容，要留就得自己抄一份。這條規則由編譯器把關。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=%23%5Bderive%28Debug%29%5D%0Aenum%20Motion%20%7B%0A%20%20%20%20Pulling%20%7B%20seconds%3A%20f64%20%7D%2C%0A%20%20%20%20Drifting%20%7B%20seconds%3A%20f64%20%7D%2C%0A%20%20%20%20Absorbed%2C%0A%7D%0A%0Afn%20step%28state%3A%20Motion%2C%20held%3A%20bool%2C%20dt%3A%20f64%29%20-%3E%20Motion%20%7B%0A%20%20%20%20match%20%28state%2C%20held%29%20%7B%0A%20%20%20%20%20%20%20%20%28Motion%3A%3APulling%20%7B%20seconds%20%7D%2C%20true%29%20if%20seconds%20%2B%20dt%20%3E%3D%201.0%20%3D%3E%20Motion%3A%3AAbsorbed%2C%0A%20%20%20%20%20%20%20%20%28Motion%3A%3APulling%20%7B%20seconds%20%7D%2C%20true%29%20%3D%3E%20Motion%3A%3APulling%20%7B%20seconds%3A%20seconds%20%2B%20dt%20%7D%2C%0A%20%20%20%20%20%20%20%20%28Motion%3A%3ADrifting%20%7B%20..%20%7D%2C%20true%29%20%3D%3E%20Motion%3A%3APulling%20%7B%20seconds%3A%20dt%20%7D%2C%0A%20%20%20%20%20%20%20%20%28Motion%3A%3ADrifting%20%7B%20seconds%20%7D%2C%20false%29%20%3D%3E%20Motion%3A%3ADrifting%20%7B%20seconds%3A%20seconds%20%2B%20dt%20%7D%2C%0A%20%20%20%20%20%20%20%20%28Motion%3A%3APulling%20%7B%20..%20%7D%2C%20false%29%20%3D%3E%20Motion%3A%3ADrifting%20%7B%20seconds%3A%20dt%20%7D%2C%0A%20%20%20%20%20%20%20%20%28Motion%3A%3AAbsorbed%2C%20_%29%20%3D%3E%20Motion%3A%3AAbsorbed%2C%0A%20%20%20%20%7D%0A%7D%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20let%20mut%20state%20%3D%20Motion%3A%3ADrifting%20%7B%20seconds%3A%200.0%20%7D%3B%0A%20%20%20%20for%20held%20in%20%5Btrue%2C%20false%2C%20true%2C%20true%2C%20false%5D%20%7B%0A%20%20%20%20%20%20%20%20state%20%3D%20step%28state%2C%20held%2C%200.5%29%3B%0A%20%20%20%20%20%20%20%20println%21%28%22%E6%8C%89%E4%BD%8F%EF%BC%9A%7Bheld%7D%EF%BC%8C%7Bstate%3A%3F%7D%22%29%3B%0A%20%20%20%20%7D%0A%7D%0A)

```rust
#[derive(Debug)]
enum Motion {
    Pulling { seconds: f64 },
    Drifting { seconds: f64 },
    Absorbed,
}

fn step(state: Motion, held: bool, dt: f64) -> Motion {
    match (state, held) {
        (Motion::Pulling { seconds }, true) if seconds + dt >= 1.0 => Motion::Absorbed,
        (Motion::Pulling { seconds }, true) => Motion::Pulling { seconds: seconds + dt },
        (Motion::Drifting { .. }, true) => Motion::Pulling { seconds: dt },
        (Motion::Drifting { seconds }, false) => Motion::Drifting { seconds: seconds + dt },
        (Motion::Pulling { .. }, false) => Motion::Drifting { seconds: dt },
        (Motion::Absorbed, _) => Motion::Absorbed,
    }
}

fn main() {
    let mut state = Motion::Drifting { seconds: 0.0 };
    for held in [true, false, true, true, false] {
        state = step(state, held, 0.5);
        println!("按住：{held}，{state:?}");
    }
}
```

這是簡化版：吸滿 1 秒就算收服。

1. 先猜第幾步會變成 `Absorbed`，再執行。
2. 刪掉 `(Motion::Absorbed, _)` 那一行，看看編譯器怎麼說。

<details>
<summary>會發生什麼事</summary>

1. 第 4 步。第 1 步吸了 0.5 秒，第 2 步放開，第 3 步又按下，時間重新算，到第 4 步剛好滿 1 秒。之後不管按不按，都停在 `Absorbed`。
2. 編譯失敗，訊息是 `non-exhaustive patterns`，並指出漏掉了 `Absorbed`。

</details>

## 重點

- `Option<Box<…>>`：可能沒有，而且沒有的時候不占多少空間。
- 用 enum 表示狀態，不合理的組合就寫不出來。
- 迭代器需要時才算，`zip` 讓兩串資料並排走。
- 重複使用同一個 `Vec`，借用規則會擋住「留著舊資料」的錯誤。

上一章：[同步](09-sync.md)
下一章：[交給顯示卡畫](11-gpu.md)
