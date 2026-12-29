# 靜心墨引 · 正式首頁路徑比較

這是 #16、#25 的獨立測具。只從 Git 取出快照，不修改部署入口或帳戶資料。main、B、C、D、D+ 依序固定為 6f696c7、73de22b、5b0b38e、36b19e9、b737339。以單一 InkWorld.incense、正式 WASM、煙層、墨心、紙底、CSS 及卷軸版面比較，不用 perf 的六組 crowded 世界。停用同步、持久化、外部字型、降階及閒置。使用固定種子的紙底與程式控制的操作。以固定模擬步取代首頁實時補步，未重現真實輸入、捲動或所有 DOM 交互。

## 產生測具

需要含五個提交的 Git 儲存庫、Python 3.11+ 及 Node 24。請從本目錄執行。

```bash
python build.py /workspace/diagnostic
python offline.py /workspace/diagnostic /workspace/moyin-audit.html
python -m http.server 3000 --bind 127.0.0.1 --directory /workspace/diagnostic
```

瀏覽器開啟 http://127.0.0.1:3000/audit.html 。也可將單一 HTML 放到私有 HTTPS 靜態站，手機與 Windows 內顯各跑同一份。單檔使用 import map、srcdoc 和內嵌 WASM，不需外部套件。正確性需安全來源支援 crypto.subtle。使用系統瀏覽器、不切換分頁或螢幕方向，填寫實際設備、刷新率、電源和散熱條件。下載 JSON 及 CSV 後再跑下一組。手機若限制下載，請在 Safari 或 Chrome 開啟。所有輸出留在本地。

## 自動驗收

下列命令使用 Linux Xvfb、Chromium 和 Python Playwright，在隔離環境執行可信任的本機版本。輸出目錄應為空，重跑時會跳過已存在的檔案。不同機器與測試設定不可共用目錄。

```bash
bash run.sh /workspace/diagnostic /workspace/home-verify check
node verify.mjs /workspace/home-verify
bash run.sh /workspace/diagnostic /workspace/home-perf compare
bash run.sh /workspace/diagnostic /workspace/home-control control
node analyse.mjs /workspace/home-perf compare compare
node analyse.mjs /workspace/home-control control control
python test_ui.py /workspace/moyin-audit.html
```

## 讀數

- 種子 82、60 Hz 模擬、q=1、間距 1.15。先用 0.5 秒生成到目標，再改 10 秒，走 65 步。62 縷另釋放十件待辦並走十步，確認 42+20。各數量為初始負載，過程會收服或生成。待辦依寬窄從右方或下方進入。暖機四幀，再建立新世界。每個快照用全新頁面。
- 逐步驗證在獨立輪執行。每步核對 8 欄 f64 取樣和分縷長度的 SHA-256，計數、世界時間及引力。27 個檢查點另核對煙層及紙底、墨心、待辦合成的 Canvas RGBA 摘要。非檢查點略過繪圖，因此裝飾旋轉以檢查點進度對照。未驗證隱藏速度欄位、DOM 最終合成或其餘每幀像素。
- compare 每版每場景五輪，五版循環輪換首位。每輪推進 1,800 步，按住 [300,360)、[720,780)、[960,1320)。六個窗口從步 4、300、360、720、960、1320 各繪製 15 幀，每段額外先繪三幀。窗口外只推進狀態。每幀一步，並非 30 秒實時重播，亦非全程 GPU 同步吞吐測試。診斷頁另提供全 1,800 幀模式。
- control 使用 D+，每組五輪，觀察前 90 步自然漂浮。A 完整，B 保留生成但不繪煙，C 保留模擬但不生成，D 預錄狀態只畫心，E 凍結世界重畫，F 沿用已畫煙層，G 只保留紙底與介面。62 縷比較 A 和 T，T 只停用待辦煙繪製及其挖心，保留所有模擬。此輪不與六段取樣直接相減。rAF 受刷新率下限和佇列影響，不能拿關煙與開煙的 rAF 比值宣稱理論上限。
- 每輪以列平均作比較，cpu 為主執行緒從更新到畫心及狀態更新返回的牆鐘時間，非 CPU 使用率。raf 為本次更新至下個回呼的時間戳差，非面板呈現。50/95 為最近秩。summary 各欄取五輪中位數。ratio 為基準除候選的 rAF 平均間隔中位數之比，stepRatio 相對前版，tail 比較 rAF P95，cpuRatio 同理。配對區間在五輪上窮舉 5⁵ 次有放回抽樣後取 2.5%、97.5%，僅供篩選。觀測輪次少且有環境漂移。10% 時間下降需 ratio ≥ 1/0.9，下界須高於 1，P95 亦須不退化。
- samples 為經過毫秒、可得的 JS heap、WASM 線性記憶體容量。非完整程序或 GPU 占用。30 分鐘模式保留逐幀資料本身會增加 heap。無 GPU 計時、無真實輸入至可見反應數據，均填 N/A。實機需另用 OS 記憶體及瀏覽器 trace，配對關煙差值、可見牽引、背景、熱與功耗。不得以此測具單獨宣告 10×。

## 相鄰畫面與資料驗證

```bash
node test_summary.mjs
bash dirty.sh /workspace/dirty-site /workspace/home-dirty
python dirty_stats.py /workspace/home-dirty > dirty.csv
```

dirty-site 必須為新目錄。此輪使用 D+ 及相同六段窗口，額外繪製每段之前三幀，逐對確認為相鄰步，分別讀回煙層、主畫布與紙底合成。記錄 RGBA 實際改變的像素、清除的舊像素、外接矩形與 8、16、32、64 像素方塊覆蓋率，邊緣裁到畫布大小。主畫布含墨心、呼吸字、進度及待辦煙。合成未包含 DOM。讀回輪的 CPU 與 rAF 不納入計時結果。需要先知道新舊像素才能算出的比例，只能代表理想的最小變更面積，無法推定 WebGL、Canvas 或合成器的實際搬移。test_summary.mjs 使用存檔測試摘要、操作時序與缺幀檢查，故意修改的是摘要值，未對產品注入錯誤。
