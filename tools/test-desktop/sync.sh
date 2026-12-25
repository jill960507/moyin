#!/usr/bin/env bash
# 同時執行後端、網頁版和桌面版，實際操作一遍，確認三邊的待辦一致。
# 除了 run.sh 需要的工具，還要 Node.js 和 Playwright。用法：sync.sh [放截圖的資料夾]
set -euo pipefail
cd "$(dirname "$0")/../.."

# xdotool 要在 UTF-8 環境才能輸入中文。
export LC_ALL=C.UTF-8
cargo build --release --locked -p ink-desktop
cargo build --locked -p scroll-api
xvfb-run -a -s "-screen 0 1120x720x24" node tools/test-desktop/sync.js "$@"
