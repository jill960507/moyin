# 靜心墨引（moyin）

把單檔 HTML 水墨靜心小遊戲改寫成 Rust 的學習專案，一路練到 WebAssembly、桌面程式和 web 後端。三個方向共用同一個核心，每一步都能單獨開 PR、單獨驗收。

- 完整規劃：[docs/plan.md](docs/plan.md)
- 原版遊戲：[reference/zen-ink-scroll.html](reference/zen-ink-scroll.html)，用瀏覽器直接打開就能玩。它是功能和效能的對照組，不會修改。

## 目前進度

P1：`ink-core` 已經能模擬墨煙的滋生、飄動、長按收服和消散，還沒有畫面。其他 crate 仍是骨架，外部套件（macroquad、axum 等）等用到的階段再加。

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

## 驗收方式

這個 repo 沒有 CI，每個 PR 都要先跑：

```bash
scripts/check.sh
```

它會依序檢查：

1. 沒有 workflow 檔，也沒有 Bevy
2. `cargo fmt --check`：格式一致
3. `cargo clippy`：警告視為錯誤，規則統一寫在根目錄 `Cargo.toml` 的 `[workspace.lints]`
4. `cargo test`：所有測試通過

全部通過才會印出「全部通過」，並把結果貼在 PR 描述裡。每個階段另外的驗收條件寫在 [docs/plan.md](docs/plan.md)。

調整墨煙公式後，如果想知道和原版差多少，可以另外執行 [tools/compare-reference](tools/compare-reference/README.md)。它不屬於 `check.sh`。
