# 靜心墨引 · Issue #16 D 差異報告

Codex 已在 [PR #23](https://github.com/jill960507/moyin/pull/23#issuecomment-8182268214) 審查 C 的 5b0b38e，沒有提出問題。D 是其上的獨立分支 p6-d-incense-cache，提交 36b19e9，未包含在該次審查。D 通過功能驗收，42 縷遮罩的 P95 尚未通過效能門檻。建議保留分支供評估。

## 實作

- 沿煙絲的位置比例、高度、年齡、開展與變化率、濃度和分絲係數預先以 f64 計算。煙源幾何改變或移除時替換或釋放表。正式場景的座標和朝向每步更新。牽引另存每個煙段的延遲及旋轉固定項，距離及時間仍逐步計算。
- 預設 docs/pkg 是純量版本。另用 simd128 建置實驗模組，將 4 個 alpha 交錯封裝為 RGBA，餘數走純量。未改逐筆混合順序。SIMD 編譯旗標也可能改變其他函式的編譯結果，不把整個版本差距都歸因於封裝。未向正式頁加入自動選用或額外下載。
- Rust 學習紀錄：Arc 讓同一縷的飄動與牽引共用不可變取樣表。複製 Arc 只增加引用計數，最後一份被釋放時才回收。as_chunks 把完整四筆與尾端分開，不需要越界讀取。

## 數據

Chromium 156.0.8078.79、Linux Xvfb、Mesa llvmpipe 軟體渲染、DPR 1、640×600、100% 畫質。版本 0 為 C，1 為 D 純量，2 為 D SIMD。下表均為毫秒。各版各場景 5 輪輪換，百分位對逐幀資料合併後計算。

|量測|C|D 純量|D SIMD|
|---|---:|---:|---:|
|完整 7 縷 CPU 準備 P95|2.20|1.50|1.50|
|完整 42 縷 CPU 模擬 P95|7.20|5.50|5.90|
|完整 42 縷 CPU 收集 P95|3.00|2.50|2.60|
|完整 42 縷 CPU 準備 P95|9.305|7.20|7.80|
|短測 7 縷遮罩準備至提交 P95|12.21|12.36|9.455|
|短測 42 縷遮罩準備至提交 P95|21.165|29.385|30.92|
|補測 7 縷遮罩準備至提交 P95|15.16|11.12|13.735|
|補測 42 縷遮罩準備至提交 P50|15.60|14.95|14.80|
|補測 42 縷遮罩準備至提交 P95|42.695|45.705|46.140|

7 縷 seed 82，42 縷疊加六組 seed 82–87。完整重播 1,800 步，固定 60 Hz，按住 [5,6)、[12,13)、[16,22) 秒，其他時間放開。暖機後重建世界。cpu 不繪圖，prepare 含模擬、收集及墨點展開。mask 用 3 幀暖機，再按 12 幀、放 18 幀。total 計至 putImageData 返回，未等待螢幕呈現。paired 另做 10 輪同頁補測，每幀輪替三版本執行順序。不能直接對比兩種測試環境的絕對時間。timing.csv 與 pairs.csv 中的 all 列列出各版統計。本輪未量 GPU 完成時間，沒有 10× 結論。

42 縷 CPU 準備 P95 下降 22.6%，但補測遮罩總 P95 增 7.1%，其中 draw P95 為 24.385 → 29.235 ms。量測受排程影響，尚無法確認因果。建議下一輪分開量遮罩光柵、像素封裝和 Canvas 提交，在目標裝置驗證，再決定是否預設採用。完整 42 縷當前 WASM 模組容量由 4.8125 升到 5.375 MiB。cache.sh 在暫存副本插入計數，首頁固定重播中有 8,902 次取樣表使用，建立 13 次，依每次建立對應首次使用估算重用率 99.85%。固定表與牽引新增係數峰值 89,280 bytes，不含容器及配置器開銷。

## 驗收與重跑

兩個 D 版本各自比對 C。7、42 縷及固定首頁各 1,800 步，位置、分組及收服事件相同。基準另比全量墨點與保留筆序，首頁另比取樣八欄。每組 25 個讀回檢查點，兩版共 150 組像素零差異。parity.mjs 另用 12 種含空值、尾端與非標準畫布尺寸對照 WASM 遮罩輸出，648,040,800 bytes 無差異。專案驗收共 175 項，含既有 100,000 步有限值測試、100 次按放、新增快取生命週期與縮放下 30/60/120 FPS 狀態測試。pre-review.txt 以提交前的已測工作區執行，當時 HEAD 為 C。桌面中文輸入使用環境提供的 Xvfb xdotool 輔助程式。

使用乾淨 D checkout，需包含 5b0b38e，或先在 C 套用 stamps-D.patch。以隔離的 Linux 環境、Chromium、Xvfb、Python Playwright、numpy、Pillow、Node、Rust 和 wasm-pack 執行。新目錄避免重用既有量測。

```bash
export REPO=/absolute/path/to/moyin
mkdir -p rerun/images
cp *.py *.js *.mjs cache.sh check-*-0.json rerun/
cp images/*-0.png rerun/images/
cd rerun
out="$PWD/simd"
(cd "$REPO" && RUSTFLAGS='-C target-feature=+simd128' wasm-pack build crates/ink-web --release --target web --no-typescript --no-pack --out-dir "$out" -- --locked)
export DISPLAY=:74
Xvfb :74 -screen 0 1440x900x24 -nolisten tcp &
xp=$!
sleep 1
python run.py check
python run.py homecheck
python diff.py
python simddiff.py
node parity.mjs
python run.py measure
python run.py paired
python stats.py
bash cache.sh
kill "$xp"
```
