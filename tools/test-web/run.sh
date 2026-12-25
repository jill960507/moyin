#!/usr/bin/env bash
# 用真的瀏覽器測試網頁版。說明見同資料夾的 README.md。
set -euo pipefail
exec node "$(dirname "$0")/test.js" "$@"
