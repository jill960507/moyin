# 用靜心墨引學 Rust

這份教學照這個專案實際完成的順序，從空資料夾講到網頁版、後端、桌面版和同步，再到線香墨煙和顯示卡。每一章都用專案裡真正在跑的程式碼說明，寫給第一次學 Rust 的人看。

## 怎麼讀

- **不用安裝 Rust。** 用手機看就可以。
- **照順序讀。** 後面的章節會用到前面講過的觀念，每章大約 5 到 10 分鐘。
- **想動手的時候：** 每章最後的「試試看」有一小段獨立的程式，點連結會在 [Rust Playground](https://play.rust-lang.org/)（官方的線上執行網頁）打開，按 RUN 就能執行，改壞了也沒關係。出現 `warning` 只是提醒，程式照樣會執行；`error` 才是編譯失敗。
- **想看完整程式：** 每段程式碼上面都有「出處」，點檔名打開檔案，再搜尋旁邊寫的名稱。這裡不寫行號，因為程式一改行號就不準了。

程式碼裡的 `// ……` 表示中間省略了幾行。內容對照的是 2026-12-30 桌面版也換成線香墨煙之後的版本。

## 章節

1. [專案骨架](01-workspace.md)：五個 crate 怎麼放在一起、怎麼互相使用
2. [資料長什麼樣子](02-ownership.md)：struct、Vec、所有權、複製和搬走
3. [借來看，借來改](03-borrowing.md)：`&self`、`&mut self`，以及怎麼一邊走一邊刪
4. [數字的陷阱和測試](04-numbers-and-tests.md)：NaN、負數、固定的亂數、寫測試
5. [把 Rust 放進網頁](05-wasm.md)：WebAssembly、和 JavaScript 共用記憶體
6. [把規則寫進型別](06-types.md)：enum、Result、讓不合格的資料建立不出來
7. [待辦後端](07-backend.md)：`?`、async、資料庫交易
8. [桌面版](08-desktop.md)：trait、閉包、遊戲迴圈
9. [同步](09-sync.md)：離線優先、執行緒、channel、鎖
10. [線香墨煙](10-incense.md)：用 enum 記住狀態、`Box`、需要時才算的迭代器、固定步長
11. [交給顯示卡畫](11-gpu.md)：切片、`windows`、比較小數，換畫法時怎麼測試，以及桌面版的批次畫法

## 先認識專案

畫面上有墨煙慢慢飄，長按會把墨煙吸進中心的太極，旁邊的卷軸可以寫待辦。程式分成兩層：

- **裡面這層只管規則。** `ink-core` 決定墨煙怎麼動，`scroll-types` 決定待辦怎樣才合格。它們不知道自己在網頁還是桌面上執行。
- **外面這層負責和世界打交道。** `ink-web` 接瀏覽器，`ink-desktop` 開視窗，`scroll-api` 接網路和資料庫。

後面每一章都會看到這個分法帶來的好處。

## 忘記時回來查

- `?`：[第 7 章](07-backend.md)
- `&`、`&mut`：[第 3 章](03-borrowing.md)
- 陣列 `[f32; 11]`、切片 `&[…]`：[第 11 章](11-gpu.md)
- `async`、`.await`：[第 7 章](07-backend.md)
- `Box`：[第 10 章](10-incense.md)
- channel、執行緒、`move`：[第 9 章](09-sync.md)
- `clamp`、`saturating_sub`：[第 4 章](04-numbers-and-tests.md)
- `const`、`pub`、`pub(crate)`：[第 1 章](01-workspace.md)
- `derive`、`Copy`、`Clone`：[第 2 章](02-ownership.md)
- `checked_sub`、`let … else`：[第 11 章](11-gpu.md)
- `enum`、`match`：[第 6 章](06-types.md)、[第 10 章](10-incense.md)
- `impl Iterator`、`zip`：[第 10 章](10-incense.md)
- `iter_mut`、`enumerate`、`skip`：[第 3 章](03-borrowing.md)
- `Option`、`Some`、`None`：[第 8 章](08-desktop.md)、[第 10 章](10-incense.md)
- `Result`、`Ok`、`Err`：[第 6 章](06-types.md)
- `retain`：[第 3 章](03-borrowing.md)
- `TryFrom`、`From`：[第 6 章](06-types.md)、[第 7 章](07-backend.md)
- `windows`、`step_by`：[第 11 章](11-gpu.md)
- `trait`、泛型 `<S>`：[第 8 章](08-desktop.md)
- `|x| …`（閉包）：[第 3 章](03-borrowing.md)、[第 8 章](08-desktop.md)、[第 9 章](09-sync.md)

## 其他文件

- 想在 Windows 上編譯和執行：[在 Windows 上編譯和執行](../windows.md)
- 待辦怎麼同步、怎麼試用：[待辦同步規則](../sync.md)
- 每個階段的範圍和驗收：[開發規劃](../plan.md)
