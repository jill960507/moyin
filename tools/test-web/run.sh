#!/usr/bin/env bash
# 用真的瀏覽器測試網頁版。說明見同資料夾的 README.md。
set -euo pipefail
cd "$(dirname "$0")"

if [ "${1:-}" != "--sync" ]; then
    node test.js "$@"
fi
if [ "${1:-}" != "--perf" ]; then
    cargo build --quiet --locked -p scroll-api
    node sync.js
fi
