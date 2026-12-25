# 靜心墨引（moyin）

Rust 學習專案。各階段的範圍和驗收在 `docs/plan.md`，crate 分工在 `README.md`。

## 固定規則

- 不加 GitHub Actions 或任何 workflow 檔，現階段沒有 CI 額度。
- 不用 Bevy 這類大型套件，桌面版要能在 8GB 的 Windows 筆電上跑。
- 一個對話只做一個 PR：開新分支。Codex 審過最後的版本、沒有未處理的問題，就可以合併；審完又改了程式就再審一次。
- PR 描述要附「學習紀錄」：這一步用到哪些 Rust 觀念，用初學者看得懂的話說明。
- 送審前先併入最新的 main，再跑 `scripts/pre-review.sh`，把印出的摘要貼在 PR 描述裡。它會看改了什麼，自動跑需要的建置和測試，不用自己一支一支跑。
- 新增的檔案或資料夾如果只影響部分測試，要加進 `scripts/pre-review.sh` 的 `classify`；沒加的一律全部跑。
- `reference/` 是原版對照組，不要修改。
- 新增 crate 時，它的 `Cargo.toml` 要寫 `[lints]` 和 `workspace = true`，才會套用共用 lint 規則。

## 規則怎麼長出來

jill 糾正同一件事兩次，就把它變成 `scripts/check.sh` 裡的檢查；沒辦法自動檢查的，才寫成這裡的一條規則。
