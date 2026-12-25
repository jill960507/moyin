# 靜心墨引 Rust 延伸開發規劃

2026-12-25 · 從「東方水墨風・靜心墨引與修行卷軸」單檔 HTML 延伸

## 目標

把原本的單檔 HTML 小工具，改成一個 Rust 專案，一路練到 WebAssembly、桌面程式和 web 後端。三個方向共用同一個核心，每一步都能單獨開一個 PR、單獨驗收。

- 原版保留不動，當作功能和效能的對照組。
- 全程零成本：網頁版放 GitHub Pages，後端先只在本機跑。
- 筆電是 8GB 記憶體，所以避開 Bevy 這類大型引擎，選輕量的 macroquad。

**現階段沒有 CI 額度：** 不設 GitHub Actions，也不加任何 workflow 檔。所有測試、格式檢查（cargo fmt、cargo clippy）都在本機跑完才推。PR 描述裡貼上本機測試結果當作驗證紀錄。GitHub Pages 用「從分支部署」，把建好的檔案放在 docs/ 資料夾，不用寫 workflow 檔。不過 Pages 每次部署仍會由 GitHub 自動跑一次 Actions，所以等額度重置後再決定要不要啟用。

## 架構

一個 Cargo workspace，分成五個 crate：

| crate | 負責 | 依賴 |
| --- | --- | --- |
| ink-core | 墨煙節點、流場、自動滋生、長按引力、生命週期。純運算，不畫圖 | 只用 rand（固定 seed） |
| scroll-types | 待辦資料型別和規則（最多 30 筆、完成狀態） | serde |
| ink-web | 把 ink-core 編成 wasm，給原本的 Canvas 畫 | ink-core、scroll-types、wasm-bindgen |
| ink-desktop | 用 macroquad 畫同一個 ink-core | ink-core、scroll-types、macroquad |
| scroll-api | 待辦卷軸的後端 | scroll-types、axum、sqlx（SQLite） |

原則：核心只管規則，畫面、瀏覽器、網路都放在外層。核心不知道自己跑在哪裡，所以可以直接用 cargo test 驗證。

## P0 準備

- **交付：** 新 repo、workspace 骨架、原版 HTML 放進 reference/ 當對照組、README 寫下目標和驗收方式。
- **驗收：** `cargo build` 和 `cargo test` 在雲端環境通過。
- **學到：** Cargo workspace、crate 怎麼互相引用。

## P1 ink-core（墨煙核心）

- **交付：** `World`、`Strand`（一縷墨煙）、`Node`（節點）三個 struct；`World::step(dt)` 推進一格；每 2.5 秒滋生一縷；`set_pressing(bool)` 開關墨心引力；被捲入中心的墨煙會消散。
- **驗收測試：**
  - 同一個 seed 跑同樣步數，結果完全一樣。
  - 墨煙數量不會超過上限。
  - 長按期間，每 0.25 秒取一次所有墨煙到中心的平均距離，要一直下降（已被收服的算 0）。原版是螺旋捲入，所以不要求每一步都更近。
  - 長按夠久，每一縷墨煙都會被收服。
  - 跑一萬步，沒有任何座標變成 NaN。
- **學到：** struct、Vec、所有權和 `&mut`、迭代器、`cargo test`。

## P2 ink-web（WebAssembly 版）

- **交付：** 用 wasm-bindgen 匯出 `World`；JS 每一格呼叫 `step()`，再讀取節點座標陣列（Float32Array，不複製）畫貝茲曲線。卷軸和其餘畫面沿用原版。
- **驗收：**
  - 原版的功能都還在：自動滋生、長按收服、收服已完成的待辦、卷軸上限 30 筆（原版是 10 筆）。
  - 做一個效能頁：同樣維持 60fps，原版 JS 和 wasm 版各撐得住幾縷墨煙。
  - 用 `scripts/build-web.sh` 建好放進 docs/，並用手機打開過（用 Claude 的私人預覽頁測，不經過 Actions）。
- **學到：** wasm-pack、wasm-bindgen、Rust 和 JS 怎麼共用記憶體。

## P3 ink-desktop（桌面版）

- **交付：** macroquad 視窗，畫墨煙、太極墨心和簡易卷軸；滑鼠長按收服；待辦存成本機 JSON。
- **驗收：**
  - 用的是同一個 ink-core，沒有複製任何墨煙邏輯。
  - 在雲端執行並截圖。Windows 的部分只是學習，編譯和執行方式寫成 [教學文件](windows.md)，不在筆電上驗收。
- **學到：** 遊戲迴圈、輸入事件、trait（把「存待辦」抽成介面，P5 再接後端）。

## P4 scroll-api（卷軸後端）

- **交付：** scroll-types 定義 `Todo`，「最多 30 筆」寫在型別或建構函式裡，不靠前端檢查；axum 提供 GET、POST、PATCH、DELETE `/todos`，資料存在 SQLite。
- **驗收測試：** 用記憶體內的 SQLite 跑整合測試，涵蓋新增、完成、刪除，以及第 11 筆一定會被擋下。
- **學到：** async 和 tokio、自訂錯誤型別、serde、sqlx。這一段跟 ticket-duel 最接近。

## P5 同步

- **交付：** 網頁版和桌面版在後端開著時同步待辦；後端沒開時退回本機儲存（localStorage 或 JSON）。
- **驗收：** 在網頁新增一筆，桌面版重新整理後看得到；關掉後端，兩邊都還能用。
- **學到：** HTTP client、離線優先的設計。

## 模型分工

- **Opus：** 每個階段開頭，定資料結構、寫驗收測試和完成標準。
- **Sonnet：** 照測試實作，本機跑到全綠。
- **Codex：** 審 PR。
- **升級規則：** Sonnet 同一個問題修兩次還沒過，就換 Opus。

## 用到的心法

- **先建驗證迴圈：** 每個階段都先寫測試或效能頁，再寫實作。
- **錯一次就補一道檢查：** Codex 審出的問題，盡量改寫成測試，不要只加一條提示。
- **把檢查集中在邊界：** 核心只管規則；「最多 30 筆」放在型別裡，前端和後端都不用各自檢查。
- **學習紀錄：** 每個 PR 寫下這一步學到的 Rust 觀念。

## 還要你決定

- repo 名稱，要不要公開。
- 原版 HTML 的程式碼要放進 reference/ 當對照，還是只留連結。
- P3 和 P4 的順序可以對調：想先練後端，就先做 P4。
