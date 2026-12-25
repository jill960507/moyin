# 在 Windows 上編譯和執行

這份教學帶你在 Windows 筆電上，從零開始執行桌面版 `ink-desktop` 和待辦後端 `scroll-api`。

**哪些試過、哪些沒有：** 這個專案平常在雲端的 Linux 上開發，下面的步驟還沒有在真正的 Windows 電腦上從頭走過一遍。

| 項目 | 狀態 |
| --- | --- |
| 桌面版在 Linux 上打字、新增、完成、刪除、收服、重開 | 試過，見 [tools/test-desktop](../tools/test-desktop/run.sh) |
| 桌面版編成 Windows 的 `.exe` | 試過，在 Linux 上用 `x86_64-pc-windows-gnu` 編成 |
| 那個 `.exe` 能打開、輸入英文並存檔 | 試過，用 Wine（在 Linux 上執行 Windows 程式的工具） |
| 後端編成 Windows 的 `.exe` | 試過，同樣在 Linux 上編成 |
| 安裝 Rust 和 Visual Studio | **沒有試過**，依照官方文件整理 |
| 用微軟注音打字、標楷體的顯示、流暢度 | **沒有試過** |
| 用 PowerShell 操作後端 | **沒有試過** |

## 1. 安裝 Rust

1. 到 <https://rust-lang.org/tools/install> 下載 `rustup-init.exe` 並執行。
2. 它發現沒有 Visual Studio 的 C++ 工具時，會問要不要一起安裝，選「要」。Rust 要靠裡面的連結器，把編好的片段組成一個 `.exe`。這一步下載量有好幾 GB，請先確認硬碟空間。
3. 其他選項都用預設值。裝完後**重新開一個** PowerShell，確認看得到版本：

   ```powershell
   rustc --version
   cargo --version
   ```

如果 rustup 沒有問你，就自己安裝 Visual Studio，並勾選「使用 C++ 的桌面開發」（Desktop development with C++）。細節見 [rustup 的說明](https://rust-lang.github.io/rustup/installation/windows-msvc.html)。

## 2. 下載專案

需要先裝 [Git](https://git-scm.com/downloads/win)。

```powershell
git clone https://github.com/jill960507/moyin.git
cd moyin
```

第一次在這個資料夾執行 `cargo` 時，rustup 可能會先下載 `rust-toolchain.toml` 指定的版本，這是正常的。

## 3. 執行桌面版

```powershell
cargo run --release -p ink-desktop
```

- `cargo run` 會先編譯再執行。第一次要編譯所有用到的套件，之後只編譯改過的部分，會快很多。雲端的 4 核心環境第一次編譯約 20 秒，筆電會久一點。
- `--release` 是最佳化的版本，編譯比較久，但執行比較順。
- `-p ink-desktop` 表示只編譯這一個 crate，不會動到後端。

編好的程式在 `target\release\ink-desktop.exe`，之後可以直接點兩下打開。旁邊會多一個黑色的終端機視窗，出錯的原因會寫在那裡，關掉它程式也會跟著關閉。

### 操作

| 想做的事 | 怎麼做 |
| --- | --- |
| 新增待辦 | 直接打字，不用先點輸入框，再按 Enter 或「落筆」 |
| 貼上文字 | Ctrl + V |
| 完成或取消完成 | 點那一筆待辦 |
| 刪除 | 點右邊的「刪」 |
| 捲動清單 | 滑鼠滾輪 |
| 收服墨煙 | 在左邊按住滑鼠左鍵；按超過 1.2 秒，已完成的待辦也會一起化煙 |

放著 20 秒沒有操作，畫面會改成每秒約 30 格，墨煙也會變少，比較省電。一操作就會恢復。

### 待辦存在哪裡

`%APPDATA%\moyin\todos.json`，用記事本就能打開。換位置或備份時：

```powershell
$env:MOYIN_TODOS = "D:\moyin\todos.json"
cargo run --release -p ink-desktop
```

`$env:` 設定的值只在目前這個 PowerShell 視窗有效。

## 4. 啟動後端

目前桌面版和後端還沒有連在一起，這一步只是單獨試試看後端。

```powershell
cargo run --release -p scroll-api
```

看到程式停在那裡就是正在等人連線，按 Ctrl + C 可以關掉。資料存在目前資料夾的 `moyin.db`。

另外開一個 PowerShell 來試：

```powershell
$url = "http://127.0.0.1:3000/todos"

# 新增一筆。先轉成 UTF-8，中文才不會變成亂碼。
$body = [Text.Encoding]::UTF8.GetBytes('{"text":"抄寫心經"}')
Invoke-RestMethod $url -Method Post -ContentType "application/json" -Body $body

# 列出全部。編號很長，因為要讓不同裝置產生的編號不會重複
Invoke-RestMethod $url

# 把第一筆標成完成，再刪掉它
$id = (Invoke-RestMethod $url)[0].id
Invoke-RestMethod "$url/$id" -Method Patch -ContentType "application/json" -Body '{"done":true}'
Invoke-RestMethod "$url/$id" -Method Delete
```

想讓網頁版和這個後端同步，看[待辦同步規則](sync.md)的「在自己的電腦上試」。

## 遇到問題

| 看到的訊息或狀況 | 原因和做法 |
| --- | --- |
| `linker 'link.exe' not found` | 沒有裝好 C++ 工具，回到第 1 步 |
| 找不到 `cargo` | 安裝後沒有重新開 PowerShell |
| `無法啟動：找不到中文字型` | 桌面版會找標楷體和微軟正黑體。兩個都沒有時，用 `$env:MOYIN_FONT = "字型檔的完整路徑"` 指定一個 `.ttf` 或 `.ttc` |
| `無法啟動：……的內容讀不懂` | `todos.json` 壞了或超過上限。程式不會覆蓋它，請修好內容，或把檔案移到別的地方再重開 |
| 某些很少見的字打不出來 | macroquad 目前收不到輸入法送出的罕用字（Unicode 編號超過 FFFF 的字，例如「𠮷」），可以改用貼上，但字型不一定有這個字 |
| 記憶體用了約 350 MB | 大部分是把整套中文字型讀進來，屬於正常情況 |
| 中文輸入法切不回英文 | macroquad 會讓輸入法保持開啟，請用輸入法自己的中英切換鍵（微軟注音是 Shift） |
