# 11. 交給顯示卡畫

[目錄](README.md)

這一章講網頁版怎麼畫煙，最後再看桌面版。

線香墨煙一開始是這樣畫的：沿著煙絲蓋上很多半透明的小墨點，像用印章慢慢疊出濃淡。42 縷煙一格要蓋幾萬個，全部由處理器一點一點算。

在一台筆電（顯示卡是 Iris Xe）上量，光是畫煙就要約 20 毫秒。每秒 60 格的話，一格只有 16.7 毫秒，所以畫面會變慢。

## 處理器和顯示卡

- **處理器（CPU）** 像幾位很能幹的師傅，什麼都會做，但人手少。
- **顯示卡（GPU）** 像一大群學徒，每個人只會做簡單的事，但可以同時動手。

「每個像素各自算出有多濃」正好適合顯示卡。前提是要換個方式交代工作：不要說「蓋這幾萬個點」，而是說「這裡有一段煙，從這到那，總共這麼多墨」。

所以分工變成這樣：

- **Rust** 算煙怎麼動，再把取樣點併成一段一段。
- **JavaScript** 把整理好的數字交給顯示卡，使用的是瀏覽器的 **WebGL2**。
- **著色器**（shader）是在顯示卡上執行的小程式，用另一種語言寫成，負責算每個像素多濃。

## 每 6 點併成一段

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `RibbonBuffer::push`

```rust
let Some(last) = plume.len().checked_sub(1) else {
    return;
};
for start in (0..last).step_by(EVERY) {
    let end = (start + EVERY).min(last);
    let (ink, stamps) = stamps_along(&plume[start..=end]);
    self.nodes.extend(node(plume, start, ink, stamps));
}
```

- **`checked_sub`** 是第 4 章 `saturating_sub` 的親戚。減出負數時，它不是停在 0，而是回傳 `None`。
- **`let … else`** 是「拿得到就繼續，拿不到就離開」。空的煙沒有最後一點，直接結束，後面的程式就不用再擔心。
- `step_by(EVERY)` 每次跳 6 個。最後一段可能不足 6 點，所以用 `min` 停在最後一點。
- `&plume[start..=end]` 借出其中一小段，叫做**切片**，沒有複製。`..=` 包含最後一個，所以相鄰兩段共用一個端點，中間不會斷開。

## 每次看相鄰兩點

一段煙有多少墨，要看相鄰的點離多遠：

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `stamps_along`

```rust
for pair in points.windows(2) {
    let (from, to) = (pair[0].sample.position, pair[1].sample.position);
    let length = (to.x - from.x).hypot(to.y - from.y);
    ink += pair[1].sample.density * length.min(MAX_INKED_LENGTH);
    stamps += (length / STAMP_GAP).ceil();
}
```

**`windows(2)`** 像一個寬度 2 的窗框往右滑：第 1、2 點，第 2、3 點，第 3、4 點……它只是借來看，也不用自己寫 `i + 1`，所以不會讀過頭。

`stamps` 是「原本的畫法在這一段會蓋幾筆」。新畫法不再真的蓋，但要知道筆數，才能算出一樣濃的結果。

## 固定長度的陣列

每個節點整理成 11 個數字，排成一排交給顯示卡：

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `node`

```rust
fn node(plume: &[IncensePaintPoint], i: usize, ink: f64, stamps: f64) -> [f32; RIBBON_FIELDS] {
```

`[f32; RIBBON_FIELDS]` 是**陣列**，長度寫在型別裡，不能增減。少填一個數字，編譯就不會過。`Vec` 則是執行中可以變長變短。

顯示卡這邊用的是 `f32`，比核心的 `f64` 粗略一點，但只占一半空間。函式最後一次轉換 11 個：

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `node`

```rust
.map(|value| value as f32)
```

編譯器只能保證「有 11 個」。第幾個是半徑、第幾個是濃度，Rust 和 JavaScript 兩邊要靠註解和測試對齊，這又是第 5 章說的「跨語言的地方要自己小心」。

## 一次請顯示卡畫完

出處：[incense-ribbon.js](../js/incense-ribbon.js) 的 `draw`

```js
const nodes = new Float32Array(memory.buffer, world.ribbonPtr(), count*ribbonFields());
gl.bufferData(gl.ARRAY_BUFFER, nodes, gl.STREAM_DRAW);
gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, count - 1);
```

1. 在 Rust 的記憶體上開一扇窗口，和第 5 章的做法一樣。
2. 把這些數字交給顯示卡。
3. 說一次「全部畫出來」。

最後一行的 `count - 1` 是段數。每一段用五種粗細不同的筆刷，每種是一個四邊形，由兩個三角形、共 6 個頂點組成，所以是 30。

## 疊很多次，也能一次算完

一筆墨的濃度是 10%，蓋 20 次有多濃？不是 200%，因為每次只會遮住**剩下的空白**的 10%。

- 蓋 1 次，剩 90% 空白。
- 蓋 2 次，剩 90% 的 90%，也就是 81%。
- 蓋 20 次，剩 0.9 連乘 20 次。

所以不用真的蓋 20 次，算一次乘方就知道結果。著色器用的就是這個道理，只是換成計算上等價的指數寫法。這是新畫法變快的關鍵：**先找出重複的工作，再用一次計算取代它。**

煙本來就柔，所以顯示卡通常只用約一半的寬高來畫，再放大。畫面很大時會自動提高，免得細絲出現顆粒。

## 測試什麼不能變

換畫法之後，圖不會每個像素都相同，那要測什麼？測**不該改變的事**。併成大段後，整縷煙的總墨量要和原本一樣：

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `ribbon_keeps_the_ink_and_the_stamp_count_of_every_plume`

```rust
assert!((ink - each * expected).abs() < 1e-3);
assert_eq!(stamps, expected);
```

- 墨量有小數。電腦存小數會有一點點誤差，加的順序不同，結果就可能差在很後面的位數，所以檢查「差距小於 0.001」（`1e-3`）。
- 筆數都是整數，這裡可以要求完全相等。

## 沒有顯示卡時

有些環境沒有真的顯示卡，瀏覽器會用處理器假裝成顯示卡，這樣反而更慢。所以程式先檢查，有疑慮就用回原本蓋墨點的畫法。使用途中顯示卡中斷，也會自動切換，恢復後再換回來。

原本的畫法也是 Rust 寫的，在 [ink_raster.rs](../../crates/ink-web/src/ink_raster.rs)。它被留下來當**備援**，煙怎麼動則兩邊共用。

## 桌面版：還是蓋墨點，但整批交出去

桌面版沒有用上面的煙帶，仍然一筆一筆蓋墨點。它先把每一筆放進一個清單，最多 768 筆，滿了就一次交給顯示卡：

出處：[incense_paint.rs](../../crates/ink-desktop/src/incense_paint.rs) 的 `IncensePainter::draw`

```rust
if self.batch.vertices.len() == STAMPS_PER_MESH * 4 {
    flush(&mut self.batch);
}
```

一筆是一個四邊形，有 4 個角，所以乘以 4。這叫**批次**：一次送一車，比一件一件送省事。

煙多的時候，還會改用較低的解析度來畫：

出處：[paint.rs](../../crates/ink-desktop/src/paint.rs) 的 `Painter::draw_smoke`

```rust
self.reduced_smoke =
    count >= REDUCE_SMOKE_AT || (self.reduced_smoke && count > RESTORE_SMOKE_AT);
```

到 18 縷就降低，要少到 14 縷才恢復。為什麼不都用 18？因為煙的數量如果在 17 和 18 之間來回，畫面就會一直忽清楚忽模糊。兩個門檻分開，就不會反覆切換。冷氣也是這樣，不會為了差一點點溫度就一直開開關關。

桌面版的新畫法還沒有在 Windows 實機上測過。

## 結果

這是網頁版的數字。42 縷煙，每格畫煙的時間：

- 筆電（Iris Xe）：20.27 降到 2.72 毫秒，整頁從每秒 41 格回到 60 格。
- iPhone：4.72 降到 1.70 毫秒，本來就有每秒 60 格。

看數字時也要看**怎麼量的**：

- 這是試驗版的結果，每台只量一次。正式版還沒有在這兩台上量過。
- 新的數字包含顯示卡的時間，舊的只算處理器，範圍不同，不能說成精確的「快幾倍」。
- 在沒有顯示卡的雲端電腦上，新畫法是 21.0 毫秒，舊的是 11.7 毫秒，反而比較慢。備援就是為了這種情況。

完整的數字在[試驗紀錄](../../tools/smoke-ribbon/README.md)。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=fn%20main%28%29%20%7B%0A%20%20%20%20let%20ink%3A%20f64%20%3D%200.1%3B%0A%20%20%20%20let%20times%20%3D%2020%3B%0A%0A%20%20%20%20%2F%2F%20%E4%B8%80%E7%AD%86%E4%B8%80%E7%AD%86%E8%93%8B%EF%BC%9A%E6%AF%8F%E6%AC%A1%E9%81%AE%E4%BD%8F%E5%89%A9%E4%B8%8B%E7%A9%BA%E7%99%BD%E7%9A%84%2010%25%0A%20%20%20%20let%20mut%20stamped%20%3D%200.0%3B%0A%20%20%20%20for%20_%20in%200..times%20%7B%0A%20%20%20%20%20%20%20%20stamped%20%2B%3D%20ink%20%2A%20%281.0%20-%20stamped%29%3B%0A%20%20%20%20%7D%0A%0A%20%20%20%20%2F%2F%20%E4%B8%80%E6%AC%A1%E7%AE%97%E5%AE%8C%0A%20%20%20%20let%20at_once%20%3D%201.0%20-%20%281.0%20-%20ink%29.powi%28times%29%3B%0A%0A%20%20%20%20println%21%28%22%E4%B8%80%E7%AD%86%E4%B8%80%E7%AD%86%E8%93%8B%EF%BC%9A%7Bstamped%3A.6%7D%22%29%3B%0A%20%20%20%20println%21%28%22%E4%B8%80%E6%AC%A1%E7%AE%97%E5%AE%8C%EF%BC%9A%E3%80%80%7Bat_once%3A.6%7D%22%29%3B%0A%20%20%20%20println%21%28%22%E5%AE%8C%E5%85%A8%E7%9B%B8%E7%AD%89%EF%BC%9F%7B%7D%22%2C%20stamped%20%3D%3D%20at_once%29%3B%0A%20%20%20%20println%21%28%22%E5%A4%A0%E6%8E%A5%E8%BF%91%EF%BC%9F%E3%80%80%7B%7D%22%2C%20%28stamped%20-%20at_once%29.abs%28%29%20%3C%201e-9%29%3B%0A%0A%20%20%20%20let%20points%20%3D%20%5B0.0%2C%201.0%2C%203.0%2C%206.0%5D%3B%0A%20%20%20%20for%20pair%20in%20points.windows%282%29%20%7B%0A%20%20%20%20%20%20%20%20println%21%28%22%7B%7D%20%E5%88%B0%20%7B%7D%EF%BC%8C%E8%B7%9D%E9%9B%A2%20%7B%7D%22%2C%20pair%5B0%5D%2C%20pair%5B1%5D%2C%20pair%5B1%5D%20-%20pair%5B0%5D%29%3B%0A%20%20%20%20%7D%0A%7D%0A)

```rust
fn main() {
    let ink: f64 = 0.1;
    let times = 20;

    // 一筆一筆蓋：每次遮住剩下空白的 10%
    let mut stamped = 0.0;
    for _ in 0..times {
        stamped += ink * (1.0 - stamped);
    }

    // 一次算完
    let at_once = 1.0 - (1.0 - ink).powi(times);

    println!("一筆一筆蓋：{stamped:.6}");
    println!("一次算完：　{at_once:.6}");
    println!("完全相等？{}", stamped == at_once);
    println!("夠接近？　{}", (stamped - at_once).abs() < 1e-9);

    let points = [0.0, 1.0, 3.0, 6.0];
    for pair in points.windows(2) {
        println!("{} 到 {}，距離 {}", pair[0], pair[1], pair[1] - pair[0]);
    }
}
```

1. 執行，比較兩種算法，再看看「完全相等」和「夠接近」的答案。
2. 四個點會印出幾段距離？把 `windows(2)` 改成 `chunks(2)`，看看差在哪裡。

<details>
<summary>會發生什麼事</summary>

1. 兩種算法都印出 `0.878423`，但「完全相等」是 `false`，「夠接近」是 `true`。兩邊計算的順序不同，最後面的小數就差了一點點。
2. `windows(2)` 印出三段：0 到 1、1 到 3、3 到 6。`chunks(2)` 是兩個兩個切開，只有 0 到 1 和 3 到 6，漏掉了中間那一段。

</details>

## 重點

- 顯示卡適合「很多小事同時做」，前提是把工作整理成它看得懂的樣子。
- `windows(2)` 看相鄰的兩個，`step_by` 跳著走，`let … else` 先擋掉沒有的情況。
- 小數比「夠接近」，整數才比「完全相等」。
- 換做法時，先想清楚什麼不能變，再替它寫測試。

## 讀完之後

從一個空的 workspace 到這裡，你看過了 Rust 最常用的觀念，而且每一個都是真的在專案裡解決了問題。想複習時，可以從目錄的[忘記時回來查](README.md#忘記時回來查)找到對應的章節。

上一章：[線香墨煙](10-incense.md)
回到[目錄](README.md)
