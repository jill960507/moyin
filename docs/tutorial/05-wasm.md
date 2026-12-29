# 5. 把 Rust 放進網頁

[目錄](README.md)

瀏覽器會執行 JavaScript，也會執行 **WebAssembly**（簡稱 wasm），一種給瀏覽器用的執行檔。Rust 可以直接編成 wasm，所以同一個墨煙核心，不用為網頁重寫。

## 分工

- **Rust 負責算**：每縷墨煙現在在哪裡、多濃。
- **JavaScript 負責畫**：把座標變成畫面上的水墨，也處理滑鼠和手指。

中間由 `ink-web` 這個 crate 接起來。

## 告訴 cargo 要編成什麼

出處：[ink-web/Cargo.toml](../../crates/ink-web/Cargo.toml) 的 `[lib]`

```toml
[lib]
# cdylib 給網頁用（編成 .wasm），rlib 讓 cargo test 也能測。
crate-type = ["cdylib", "rlib"]
```

同一份程式編成兩種樣子：一種給網頁載入，一種給 Rust 的測試使用。

## 讓 JavaScript 看得到

出處：[ink-web/src/lib.rs](../../crates/ink-web/src/lib.rs) 的 `InkWorld`

```rust
#[wasm_bindgen]
pub struct InkWorld {
    world: World,
    strands: Vec<f32>,
    nodes: Vec<f32>,
}
```

`#[wasm_bindgen]` 貼在哪裡，工具就替它產生 JavaScript 可以用的版本。沒貼的，只有 Rust 看得到。

`InkWorld` 把核心的 `World` 包起來，再多準備兩串數字，專門給 JavaScript 讀。

方法也一樣：

出處：[ink-web/src/lib.rs](../../crates/ink-web/src/lib.rs) 的 `InkWorld::step` 和 `InkWorld::set_pressing`

```rust
pub fn step(&mut self, dt: f64) {
    self.world.step(dt);
    self.export();
}

#[wasm_bindgen(js_name = setPressing)]
pub fn set_pressing(&mut self, pressing: bool) {
    self.world.set_pressing(pressing);
}
```

這一層很薄，幾乎都是轉交給核心。`js_name` 只是換個名字，因為 Rust 習慣寫 `set_pressing`，JavaScript 習慣寫 `setPressing`。

在 JavaScript 那邊，用起來就像普通的物件：

出處：[main.js](../js/main.js) 的 `start`

```js
const world = new InkWorld(seed, area.w, area.h, area.cx, area.cy);
```

## 共用記憶體，不要搬來搬去

每一格都有上千個座標要給 JavaScript。如果每次都複製過去，就做了白工。

wasm 的記憶體在 JavaScript 眼中是一大塊位元組，所以 Rust 只要說「從哪裡開始、有多長」：

出處：[ink-web/src/lib.rs](../../crates/ink-web/src/lib.rs) 的 `InkWorld::nodes_ptr` 和 `InkWorld::nodes_len`

```rust
pub fn nodes_ptr(&self) -> *const f32 {
    self.nodes.as_ptr()
}
// ……
pub fn nodes_len(&self) -> usize {
    self.nodes.len()
}
```

`*const f32` 是**指標**，也就是記憶體裡的位置。JavaScript 就在那個位置開一扇「窗口」直接讀：

出處：[smoke.js](../js/smoke.js) 的 `strandReader`

```js
const all = new Float32Array(memory.buffer, world.nodesPtr(), world.nodesLen());
```

## 窗口會失效

`Vec` 裝不下時，會搬到更大的地方；wasm 的記憶體也可能變大。這時舊的窗口就指到錯的地方，所以 JavaScript **每一格都要重新開窗口**。

在純 Rust 裡，這種錯誤會被第 3 章的借用規則擋下來。一旦跨到 JavaScript，編譯器就幫不上忙，要靠人記得，所以專案在兩邊的註解都寫了這件事。

Rust 這邊也盡量不搬家：

出處：[ink-web/src/lib.rs](../../crates/ink-web/src/lib.rs) 的 `InkWorld::export`

```rust
self.strands.clear();
self.nodes.clear();
```

`clear` 只清掉內容，**空間會留著**，下一格繼續用，不必一直跟系統要記憶體。

## 先量，再決定改哪裡

第一版做好後，墨煙一多就會變慢。直覺可能是「把 Rust 算得更快」，但效能頁量出來，運算不到一格時間的 2%，慢的是畫圖：每縷墨煙都做五次模糊，42 縷就要 210 次。

後來改成把全部墨煙畫在共用的小圖上再放大，不管幾縷，都固定放大三次。這次修改**一行 Rust 都沒動**。

後來題字和太極換成水墨風格時也一樣，Rust 不用改。這就是核心不知道畫面長什麼樣子的好處。

線香墨煙又往前一步：與其一格蓋幾萬個小墨點，不如先把連續幾個取樣點併成一段，再請顯示卡一次畫完。Rust 用 `windows(2)` 每次看相鄰的兩點，算出這一段有多少墨：

出處：[ink-web/src/ribbon.rs](../../crates/ink-web/src/ribbon.rs) 的 `stamps_along`

```rust
for pair in points.windows(2) {
    let (from, to) = (pair[0].sample.position, pair[1].sample.position);
    // ……
}
```

`windows(2)` 只是借來看，不會複製，也不用自己算 `i + 1`，所以不會讀過頭。

寫任何程式都用得到這兩件事：

- 覺得慢的時候，先量出慢在哪裡。
- 把昂貴的工作搬到迴圈外面，能做一次就不要做很多次。

## 重點

- 同一份 Rust 可以編成不同的執行檔。
- `#[wasm_bindgen]` 決定 JavaScript 看得到什麼。
- 共用記憶體很快，但窗口會失效，跨語言的地方要自己小心。

這一章需要瀏覽器配合，Playground 跑不了，所以沒有「試試看」。

上一章：[數字的陷阱和測試](04-numbers-and-tests.md)
下一章：[把規則寫進型別](06-types.md)
