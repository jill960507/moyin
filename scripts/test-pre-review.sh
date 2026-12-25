#!/usr/bin/env bash
# 測試 pre-review.sh 有沒有選對步驟。在暫存的假 repo 裡跑，每個步驟都換成空殼，一秒左右就跑完。
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/pre-review.sh"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TMPDIR="$work" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
# 從 git hook 執行時會有這些變數，不清掉會改到真的 repo。
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

BUILD=scripts/build-web.sh CHECK=scripts/check.sh WEB=tools/test-web/run.sh
DESKTOP=tools/test-desktop/run.sh SYNC=tools/test-desktop/sync.sh

fail() { printf '失敗：%s\n' "$1" >&2; exit 1; }
write() { mkdir -p "$(dirname "$1")"; echo "$2" >>"$1"; }
stub() { mkdir -p "$(dirname "$1")"; printf '#!/bin/sh\n%s\n' "$2" >"$1"; chmod +x "$1"; }

git init -q --bare -b main "$work/origin"
git init -q -b main "$work/repo"
cd "$work/repo"
git remote add origin "$work/origin"
for step in $BUILD $CHECK $WEB $DESKTOP $SYNC; do stub "$step" 'echo "通過　空殼"'; done
# 假的指紋就是 ink-core 的內容。
stub scripts/web-source-hash.sh 'cat crates/ink-core/lib.rs'
cp "$script" scripts/pre-review.sh
write crates/ink-core/lib.rs v1
write docs/pkg/source.sha256 v1
write docs/pkg/ink.js x
write crates/ink-desktop/main.rs x
git add -A && git commit -qm base && git push -q origin main

reset() { git reset -q --hard origin/main; git clean -fdq; }
# 用法：expect 說明 步驟…，比對目前的改動會跑哪些步驟，再復原。
expect() {
    local name=$1 now
    shift
    now=$(scripts/pre-review.sh --plan | tr '\n' ' ')
    [ "$now" = "$* " ] || fail "$name：應該跑「$*」，實際是「$now」"
    reset
}

expect "沒有改動" $CHECK
write docs/tutorial/01.md x; write README.md x
expect "只改文件" $CHECK
write docs/js/main.js x
expect "改網頁" $CHECK $WEB $SYNC
write crates/ink-desktop/main.rs y
expect "改桌面版" $CHECK $DESKTOP $SYNC
write crates/scroll-api/main.rs x
expect "改後端" $CHECK $WEB $SYNC
write crates/ink-core/lib.rs v2
expect "改核心，網頁版要重建" $BUILD $CHECK $WEB $DESKTOP $SYNC
write docs/pkg/ink.js y
expect "只改了建置成品" $BUILD $CHECK $WEB $SYNC
write 沒見過的檔案.txt x
expect "不認得的檔案全部跑" $CHECK $WEB $DESKTOP $SYNC
write crates/ink-desktop/main.rs y; git commit -qam change
expect "已提交的改動" $CHECK $DESKTOP $SYNC
git mv crates/ink-desktop/main.rs 筆記.md
expect "搬走的檔案算在原本的位置" $CHECK $DESKTOP $SYNC
git remote set-url origin "$work/none"
expect "拿不到 main 就全部跑" $CHECK $WEB $DESKTOP $SYNC 2>/dev/null
git remote set-url origin "$work/origin"

# 失敗時停下來、回傳非 0，只印出錯的那一段。
stub $CHECK 'echo "==> 前一步"; echo 無關的輸出; echo "==> 出錯的一步"; echo "test a ... ok"; echo 錯誤原因; exit 1'
write docs/js/main.js x
if out=$(scripts/pre-review.sh); then fail "步驟失敗時應該回傳非 0"; fi
grep -q 錯誤原因 <<<"$out" || fail "沒有印出錯誤原因"
if grep -qE '無關的輸出|test a|test-web' <<<"$out"; then fail "印了不需要的內容，或沒有停下來：$out"; fi
reset

# main 有新的內容時要先併入。
write new.md x; git add -A; git commit -qm new; git push -q origin main
git reset -q --hard HEAD~1
if scripts/pre-review.sh --plan >/dev/null 2>&1; then fail "落後 main 時應該停下來"; fi

echo "通過　pre-review.sh 會選對步驟"
