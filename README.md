# 靜心墨引（moyin）

把單檔 HTML 水墨靜心小遊戲改寫成 Rust 的學習專案，一路練到 WebAssembly、桌面程式和 web 後端。三個方向共用同一個核心，每一步都能單獨開 PR、單獨驗收。

- 完整規劃：[docs/plan.md](docs/plan.md)
- Rust 教學：[docs/tutorial](docs/tutorial/README.md)，照專案順序講解用到的觀念，手機就能讀
- 原版遊戲：[reference/zen-ink-scroll.html](reference/zen-ink-scroll.html)，用瀏覽器直接打開就能玩。它是功能和效能的對照組，不會修改。

## 目前進度

P2：網頁版可以玩了。墨煙怎麼動由 Rust 編成的 wasm 計算，墨煙的樣子照原版，但暈染改成共用小圖放大，不再逐縷做模糊。題字和中心太極改成毛筆字體和筆墨風格（`docs/js/brush.js`），卷軸改成破舊的古卷（`docs/js/aging.js`）。

P4：待辦卷軸的後端 `scroll-api` 可以單獨執行了。

P5：後端開著時，網頁版和桌面版會同步待辦；後端沒開時，各自存在瀏覽器和本機檔案裡，照常能用。規則和試用方法在 [docs/sync.md](docs/sync.md)。

P6-4：網頁版的雜念改為線香墨煙。長按時逐段牽引，放開後從當下位置繼續飄。Rust 計算運動，WASM 遮罩合成墨點，瀏覽器依幀率調整墨煙畫布的解析度。可在 [效能對照頁](docs/perf/README.md) 單獨重播這套運動。

有顯示卡時，網頁改用 WebGL2 把整段煙帶一次畫完（`crates/ink-web/src/ribbon.rs`、`docs/js/incense-ribbon.js`），運動不變。沒有真的顯示卡或顯示卡中斷時，自動用回上面的墨點遮罩。實測數字在 [tools/smoke-ribbon](tools/smoke-ribbon/README.md)。

P6-5：桌面版共用網頁版的線香煙場景與固定步長。macroquad 用同一張柔邊筆刷批次繪製墨點，太極周圍保留漸淡的空間，待辦化煙仍從卷軸邊緣進入。

P3：桌面版 `ink-desktop` 可以執行了，和網頁版用同一個墨煙核心，畫面是簡單版。待辦存在自己電腦上的檔案。

墨煙的數值（滋生間隔、數量上限、收服距離等）集中在 `crates/ink-core/src/tuning.rs`，註解標明對應原版的哪一段。

## 各 crate 的用途

| crate | 用途 | 引用的內部 crate | 開始實作 |
| --- | --- | --- | --- |
| `ink-core` | 墨煙的運算規則，不畫圖 | 無 | P1 |
| `scroll-types` | 待辦的資料型別和規則 | 無 | P4 |
| `ink-web` | 把核心編成 wasm 給網頁用 | `ink-core`、`scroll-types` | P2 |
| `ink-desktop` | 桌面版 | `ink-core`、`scroll-types` | P3 |
| `scroll-api` | 待辦卷軸的後端 | `scroll-types` | P4 |

核心只管規則，畫面、瀏覽器和網路都放在外層。

## 網頁版

`docs/` 就是整個網站：

| 位置 | 內容 |
| --- | --- |
| `docs/index.html`、`docs/style.css`、`docs/js/` | 手寫的畫面和操作 |
| `docs/perf.html` | 效能頁，保留原版和舊版網頁的畫法基準，附線香墨煙對照 |
| `docs/pkg/` | 由 `scripts/build-web.sh` 產生，不要手動修改 |

改了 `ink-core`、`scroll-types` 或 `ink-web` 之後要重新建置：

```bash
cargo install wasm-pack --locked   # 只需要裝一次
scripts/build-web.sh
```

畫面上的「疏—密」滑桿調整墨煙多久生成一縷，從 10 秒到 0.5 秒，預設是原版的 2.5 秒，選擇會存在瀏覽器裡。

放著 20 秒沒有操作會進入閒置省電：每秒約畫 30 格，墨煙慢慢減到 14 縷，一操作就恢復 60 格，墨煙再照滑桿的速度長回來。多久算閒置寫在 `docs/js/rest.js`，留幾縷寫在 `tuning.rs` 的 `RESTING_STRANDS`。

想在自己的電腦上看，要經過一個本機伺服器，直接點開檔案不行，因為瀏覽器不讓本機檔案載入 wasm：

```bash
python3 -m http.server 8000 --bind 127.0.0.1 -d docs
```

然後打開 <http://localhost:8000>。

## 桌面版

```bash
cargo run --release -p ink-desktop
```

- 在 Windows 上從安裝 Rust 開始的完整步驟、操作方式和常見問題，寫在 [docs/windows.md](docs/windows.md)。
- 待辦存成 JSON 檔：Windows 在 `%APPDATA%\moyin\todos.json`，其他系統在 `~/.local/share/moyin/todos.json`。可以用環境變數 `MOYIN_TODOS` 改掉。
- 中文字用電腦裡已經裝好的字型，可以用環境變數 `MOYIN_FONT` 指定字型檔。

「存待辦」是 `crates/ink-desktop/src/store.rs` 裡的 trait `TodoStore`，`JsonStore` 存成檔案，`sync.rs` 的 `SyncedStore` 再加上和後端同步，位址用環境變數 `MOYIN_ADDR` 設定，預設 `127.0.0.1:3000`。

## 卷軸後端

```bash
cargo run -p scroll-api
```

預設在 <http://127.0.0.1:3000/todos>，只有同一台電腦連得到；資料存在目前資料夾的 `moyin.db`。可以用環境變數 `MOYIN_ADDR` 和 `MOYIN_DB` 改掉，但位址只能是本機的。

| 請求 | 用途 | 成功 | 可能的錯誤 |
| --- | --- | --- | --- |
| `GET /todos` | 列出全部待辦 | 200 | |
| `POST /todos`，內容 `{"text":"抄寫心經"}` | 新增一筆 | 201 | 409 卷軸已滿、422 內容空白或超過 24 字 |
| `PATCH /todos/{id}`，內容 `{"done":true}` | 改變完成狀態 | 200 | 404 沒有這筆 |
| `DELETE /todos/{id}` | 刪除一筆 | 204 | 404 沒有這筆 |
| `POST /sync` | 裝置送出自己的卷軸，取回合併結果，見 [docs/sync.md](docs/sync.md) | 200 | 422 內容不合規則 |

錯誤的回應是 `{"error":"原因"}`。「最多 30 筆」和字數規則寫在 `scroll-types` 的型別裡，後端只負責轉成 HTTP 回應。

## 驗收方式

這個 repo 沒有 CI，每個 PR 送審前先併入最新的 main，再跑：

```bash
scripts/pre-review.sh          # 加上 --plan 只列出會跑哪些步驟
```

它會看和 main 相比改了哪些檔案，只跑需要的步驟：

| 步驟 | 什麼時候跑 |
| --- | --- |
| `scripts/build-web.sh` | `docs/pkg/` 和目前的原始碼對不上 |
| `scripts/check.sh` | 每次 |
| `tools/test-web/run.sh` | 改了網頁、後端或共用的 crate |
| `tools/test-desktop/run.sh` | 改了桌面版或共用的 crate |
| `tools/test-desktop/sync.sh` | 上面兩種測試有任何一種要跑 |

遇到不認得的檔案就全部跑。成功時只印摘要，貼在 PR 描述裡；失敗時只印出錯的部分，並告訴你完整輸出放在哪裡。

`scripts/check.sh` 也可以單獨執行，它會依序檢查：

1. 沒有 workflow 檔，也沒有 Bevy
2. `pre-review.sh` 會選對步驟
3. `cargo fmt --check`：格式一致
4. `cargo clippy`：警告視為錯誤，規則統一寫在根目錄 `Cargo.toml` 的 `[workspace.lints]`
5. `docs/pkg/` 是用目前的原始碼建置的，避免改了 Rust 卻忘記更新網頁
6. `cargo test`：所有測試通過

全部通過才會印出「全部通過」。每個階段另外的驗收條件寫在 [docs/plan.md](docs/plan.md)。

調整墨煙公式後，如果想知道和原版差多少，可以另外執行 [tools/compare-reference](tools/compare-reference/README.md)。它不屬於 `check.sh`。

[tools/test-web](tools/test-web/README.md) 用真的瀏覽器對原版和網頁版跑同一組測試。它需要 Playwright，所以也不屬於 `check.sh`。

`tools/test-desktop/run.sh` 要在 Linux 上執行，它會在虛擬螢幕上打開桌面版，實際打字、點擊和長按，再檢查存下來的待辦。它需要 Xvfb、xdotool、ImageMagick 和 jq，所以也不屬於 `check.sh`。
