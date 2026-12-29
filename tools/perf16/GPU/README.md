# F 第二階段 · WebGPU 有序合成可行性

**判定：讀回樣本一致，資料成本過高，未通過啟用門檻。** 這是獨立實驗，未接入首頁。預設 Chromium 無可用 adapter，僅在隔離的測試程序啟用 SwiftShader 軟體 WebGPU。不可據此推估 Windows 內顯或手機速度。

## 取樣與結果

- 基於 b737339 的正式 WASM 與筆刷。JavaScript 以 Math.fround 保留逐步 f32 取樣，按原筆序分桶，將筆刷、索引、每筆的水平及垂直取樣位置放入 u32 buffer。WGSL 每個 invocation 負責一個像素，按序套用整數 coverage、透明度與取整。8×8 workgroup 與邏輯分塊尺寸互相獨立。
- 單側 640×600，7／42 縷各檢查第 150、330、540、750、1140 幀，涵蓋飄動、長按、放開、再按與清空。16×16 跑全部檢查點，8×8 和 32×32 加測第 150 幀。14 組、21,504,000 bytes 透明層 RGBA 差異為零。無宣紙合成或前景呈現測量。
- 16×16 五個檢查點的上傳總量分別為同批 f32 墨點資料的 4.39×、4.19×。42 縷上傳中位數 2,351,868 bytes，JS 分桶及封裝中位數 23.6 ms。writeBuffer 到 onSubmittedWorkDone 中位數 1094.3 ms，含軟體計算、提交及等待，讀回在計時後。這是含首次執行及空幀的診斷，未量獨立 GPU 時間，不能和 A/D 總時間直接相比。
- fallback 為獨立重繪檢查，主動 destroy 裝置並確認 lost 原因，另注入無 API、null、拒絕與容量不足，15 幀逐次核對同批 WASM 重繪。未驗證正式頁自動恢復、真實裝置意外遺失或系統記憶體壓力。
- 下一個可測假設是壓縮取樣索引、重用筆刷並減少 CPU 分桶資料搬移。需在硬體上比較上傳、合成與呈現成本，維持逐筆取整。未達門檻前維持原路徑。

## 重跑

沿用上層文件的隔離 Linux 測試環境。腳本會在本機測試程序啟用軟體 WebGPU，僅載入可信任的 Git 快照。從本目錄執行，輸出會覆寫同名檔案。

```bash
export REPO="$(git rev-parse --show-toplevel)"
bash adapter.sh
bash measure.sh
bash fallback.sh
python stats.py
```
