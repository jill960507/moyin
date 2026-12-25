# 瀏覽器測試

用 Chromium 打開網頁版，確認原版的功能都還在。同一組測試也會對原版 `reference/zen-ink-scroll.html` 跑一次：兩邊都通過，才代表行為一樣。另外會把同一批墨煙用兩版的畫法各畫一次，確認暈染的濃淡沒有走樣。

同步測試（`sync.js`）會啟動真的後端，資料庫放在暫存資料夾，並模擬兩台裝置、後端關掉再打開。

需要 Node.js 和 Playwright，同步測試還需要 Rust。在 repo 根目錄執行：

```bash
tools/test-web/run.sh                  # 功能測試
tools/test-web/run.sh --sync           # 只測和後端同步，約二十秒
tools/test-web/run.sh --perf           # 只跑效能頁，約一分鐘
tools/test-web/run.sh --shots 資料夾   # 順便存下兩版的截圖
```

測試的是 `docs/` 裡建好的成品，所以改了 Rust 要先跑 `scripts/build-web.sh`。它不在 `scripts/check.sh` 裡，因為不是每台電腦都有 Playwright。

雲端環境沒有顯示卡，這裡量到的 fps 不能代表真實裝置。
