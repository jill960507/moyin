# 墨煙獨立效能實驗

本目錄只含研究資料。以實驗當時的 Git 物件為準。請在隔離的暫存目錄跑，CSV 會覆寫。model.md 是查閱舊分析前的預測。Linux x86-64 AMD EPYC 9V74 雲端，Node 24.24.0、@napi-rs/canvas 0.1.100、GCC 14.2、Mesa 25.0.7 llvmpipe LLVM 19.1.7，無實體顯示裝置。所有時間單位 ms。完整評估與決策見同名研究 Issue。

## 重現

從已取得兩個版本及證據分支的 repo 根目錄執行。需要 Bash、Node、Python 3、GCC 與 Mesa EGL/GLES3。可分開跑。下載依賴只供重現，研究機直接使用預裝套件。

```bash
set -eu
repo=$(git rev-parse --show-toplevel)
work=$(mktemp -d)
cp "$repo"/tools/ink-audit/{audit.mjs,cpu.c,gl.py,scenarios.py,summary.py,prior.csv} "$work/"
cd "$work"
mkdir a b prior
git -C "$repo" archive e8209e1 docs | tar -x -C a
git -C "$repo" archive b737339 docs | tar -x -C b
git -C "$repo" archive 3687791 tools/perf16/AD | tar -x -C prior
npm install --no-save @napi-rs/canvas@0.1.100
for trial in home sweep pair serial direct long export; do node audit.mjs "$trial"; done
gcc -O3 -ffp-contract=off cpu.c -lm -o cpu
./cpu > cpu.csv
python3 gl.py
python3 summary.py prior/tools/perf16/AD
python3 scenarios.py
```

SHA256 依序為 a/docs/pkg、b/docs/pkg、a/docs/perf 內的 ink_web_bg.wasm。

```
03eb5d34e57a699d6a162d49e5916394284f1a8238724c6e83bbb16012541664
d536c87528f0c8934c5d81eaa1003405e885e1ed108d404b423b25f93cfaefb4
c33905b2f973f8ac5b824cf7aa3aa63b12a35f9edd97e9b6c5f26b1a2d9a01c2
```

## 讀數與邊界

- direct 是主要單世界離屏控制。每組暖一輪後五輪，逐幀交替 on/off，40 步，10–19、30–39 按住。on 用正式 createIncenseDisplay 和 drawHeart，紙底純色、ringA 簡化、無 DOM，最後讀一像素作同步代理。off 略過模擬、煙層與其合成，沿用最近的墨心狀態。兩次繪心都推進裝飾旋轉，並非像素驗收對。compose 包含延後執行。每幀讀回會改變成本。
- home 用同一尺寸與實際模組逐幀插入診斷。完整路徑只到 drawImage 返回，未強制末端讀回。warm 1 + 3×36，每輪第 10–19 與 29 起按住。stepOnly 是同輸入第二個 world.step，含必要匯出。frozen 重畫同一世界不再 step，含收集、展開、貼圖、挖心和適用時的待辦。generate 只建線香批次。fixed 重用同一批次做 render、set、put。render 單獨計時。copy 與 put 各取 3、2 次均值。empty 強制空批次清空與 pack。額外測具物件使 pages 不能當產品記憶體。
- serial 每八步切換按放，逐段強制 1 px 讀回，put 含挖心及同步，compose 含最後同步。fused 是同一狀態第二次只末端同步加之前的 step。direct、serial、home 禁止相減拼接。scenarios 只用 serial 的相對權重拆 direct 的 display。
- 三者固定單世界 82、640×600、1/60、q=1，初期用合法 0.5 秒間隔增至指定數，改 10 秒再走 65 步。62 額外從右側放十件再走十步。不同 N 有不同煙齡，勿當成純 N 線性回歸。
- pair 與 long 使用 e8209e1 的 frozen world 和兩版對應的 rustMotion、遮罩與 Canvas。v=0 舊，1 新。7 用 82，42 用 82–87 各七，交替先後，按住 [300,360)、[720,780)、[960,1320)。每步比原始筆數、收服數。pair 只在六窗口計時及檢查，非窗口只前進，暖機輪逐畫面讀回。long 每輪全 1800 步，j=0 暖機，其後五輪，原始觀測單位為每輪各段累計，total/count 為每幀均值，raw 為累計筆數，absorbed 為末值，checks 為每 30 步讀回一次的比對數。差異直接拋錯。讀回在計時外。兩者到 putImageData 返回，無心、合成與呈現。
- sweep 原始批次另存後只改實驗實例記憶體，固定 37492 筆、alpha .125，同一中心或循環平鋪，scale 只向上。export 重產二進位輸入，無須提交二進位。cpu 0 覆寫、1 標準、2 逐點判零，後兩者每輪與 WASM alpha 比。gl 取正式 shader，使用相同遮罩留存筆數與重建預乘筆刷，EGL pbuffer、每次 glFinish，swap 不接螢幕。discard 開 rasterizer discard，opaque 關混合，stream 含上傳。prior 是舊分支 20 個完整 JSON 的重新彙總。summary.py 可帶資料夾驗證。
- foreground.py 是額外的實機前景採集工具，僅完成 Python 編譯與參數檢查，尚未於瀏覽器驗證。需 Python 3.12+、Playwright、桌面 Chrome。例 `python foreground.py --repo . --chrome /path/to/chrome --out trial.json --n 42`。臨時 origin 攔截首頁 JS 固定 seed、起始數及 q，拒絕外部請求。以牆鐘驅動真實 rAF，記錄更新前後資料，與固定步離屏成績分開。不得以 viewport 代真機，rAF 也不等於顯示完成時間。

### 本次長跑的程序邊界

第一程序在 42 的 j=2 完成後以 137 結束，原因未確認。partial.csv 為已完成的原始輪次。第二程序使用 `node audit.mjs long resume` 另暖一輪再測 42 的 j=3–5，原始資料見 resume.csv。long.csv 是 partial.csv 接上 resume.csv 第 4 行起。重現若單一程序成功，直接用 long.csv。不得把未完成輪次當零。兩程序時間漂移請看逐輪值。各次讀回或原始筆數、收服數檢查若失敗會中止，不會寫入該輪。
