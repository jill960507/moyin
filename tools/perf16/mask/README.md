# 《靜心墨引》Issue #16 · D 遮罩補測

候選分支 p6-d-mask-blend，b737339。只改 InkRaster 的 CPU 光柵化，將同一墨點各列重複計算的筆刷欄索引存進 64 bytes 的區域陣列。寬筆刷分段時延續 f32 累加值。保留墨點順序、透明度取整、裁切、煙絲運動與牽引時序。未啟用 SIMD 或調整品質。

## D 原版各段耗時

每格為 P50 / P95 毫秒。從 D 的暫存副本分開 render 與 pack，額外 WASM 呼叫及計時有開銷。混合包含清空遮罩、裁切和查表。複製包含建立視圖、必要時建立 ImageData。提交只量 putImageData 返回。

|縷數|筆刷混合|RGBA 封裝|複製|Canvas 提交|
|---|---:|---:|---:|---:|
|7|1.4 / 3.9|0.3 / 0.9|0.1 / 0.5|0.2 / 10.4|
|42|6.9 / 15.6|0.2 / 0.6|0.1 / 0.5|0.2 / 0.7|

## 未插樁版本交替短測

|縷數|版本|遮罩繪製 P50 / P95|準備至提交 P50 / P95|
|---|---|---:|---:|
|7|C|2.7 / 15.0|4.1 / 22.0|
|7|D|2.7 / 11.7|3.9 / 14.1|
|7|候選|2.5 / 11.5|4.0 / 14.5|
|42|C|9.1 / 24.6|15.3 / 41.0|
|42|D|9.5 / 24.3|14.9 / 40.7|
|42|候選|8.8 / 21.5|14.4 / 35.1|

42 縷相對 D 的合併 P95 降 13.8%，逐輪比較 8/10 輪改善，逐輪 P95 差的中位數為 −4.2 ms。7 縷只有 3/10 輪改善，合併 P95 增 0.4 ms。短測尾端波動很大，且未修改的準備階段也有差距。不能將整段差值都歸因於查表。

## 混合迴圈對照

臨時建置 D 與候選，兩者均在混合後立即返回，略過 RGBA、複製和 Canvas。mix.csv 的 draw 欄含 JS 呼叫和 WASM 遮罩清空。每版每組 5 輪、每輪暖機 15 幀再量 120 幀，逐幀交換版本順序。暖機和前 30 幀按住，放開 50 幀，再按住 40 幀。

|縷數|D P50 / P95|候選 P50 / P95|逐輪 P95 改善次數|
|---|---:|---:|---:|
|7|1.2 / 3.9|1.2 / 4.0|4 / 5|
|42|7.3 / 16.4|7.2 / 14.1|4 / 5|

42 縷合併 P95 下降 14.0%，逐輪 P95 差的中位數為 −0.7 ms，P50 僅改善 0.1 ms。7 縷合併 P95 略高，低負載未證明有穩定收益。建議先保留分支。下一步在 Windows 內顯與手機對照 D、候選的正式頁路徑，另測 62 縷與 30 分鐘趨勢。若混合仍占大宗，優先試驗能降低光柵化成本且保持筆序的方案。單獨加速 RGBA 封裝預期收益有限。

本輪 GPU 完成時間為 N/A，Windows 內顯和手機待實測。無法以短測推算 Issue #16 的 10×；驗收仍需同機、同解析度與相同輸入，對照原基準的 1,800 步並等到末幀 GPU 完成。

## 正確性與重跑

- parity.json 在 Node 24 以合成筆刷對照 D 和候選的 WASM RGBA，種子 82，長按區間 [300,360)、[720,780)、[960,1320)。1,800 步輪換 12 種尺寸，含零寬、奇數及 640×600，共 648,040,800 bytes，差異 0。這是邊界測試，未量固定尺寸重播速度。
- canvas.json 在另一輪以正式漸層筆刷讀回 7、42 縷的 50%、75%、100% Canvas，各 33 幀共 198 幀，C、D、候選的墨點數及像素相符。沒有將讀回時間計入效能。Rust 測試涵蓋寬度 63、64、65、多段、負起點及小數直徑。
- Linux x86_64、Chromium 156.0.8078.79、Xvfb、強制 Mesa 軟體渲染、DPR 1。使用專案 perf 場景和 Canvas2D 遮罩，未載入首頁其他圖層。640×600、固定 100%、每步 1/60 秒，7 縷種子 82，42 縷為 82–87 六組。profile 共 5 輪，paired 共 10 輪，每輪暖機 3 幀後量 30 幀，暖機和前 12 幀按住，後 18 幀放開。paired 同頁每幀輪換六種排列。v=0/1/2 對應 C 5b0b38e、D 36b19e9、候選 b737339。百分位由各版各組所有幀按最近秩計算。各段的百分位不能相加。
- 重跑需 Rust 專案工具鏈、wasm-pack、Python Playwright、/usr/bin/chromium、Node 及 Xvfb。從解壓目錄執行，將 REPO 指向候選版的乾淨工作樹。若只有 C，可在獨立的 C 工作樹依序 git am 套用 D.patch 和 blend.patch，並設 D_REF=HEAD~1。重跑會覆寫同名資料，建議解壓新副本。

```bash
export REPO=/workspace/moyin
export D_REF=36b19e9
(cd "$REPO" && scripts/build-web.sh && cargo test -p ink-web)
mkdir -p base
git -C "$REPO" archive "$D_REF" docs/pkg | tar x -C base
bash profile.sh profile
bash profile.sh newprofile
bash paired.sh profile
bash paired.sh paired
bash paired.sh mix
bash paired.sh check
node parity.mjs > parity.json
python stats.py > stats.txt
(cd "$REPO" && scripts/pre-review.sh)
```

## 專案驗收

見 pre-review.txt。Linux 桌面驗收使用 Xvfb 和環境提供的 xdotool 中文輸入輔助。拆測用的暫存 WASM 只供實驗，正式建置未包含計時碼。附帶的兩個 patch 可從 C 依序還原 D 與本次變更。
