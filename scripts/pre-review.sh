#!/usr/bin/env bash
# 送審前跑這一支就好：看和 main 相比改了哪些檔案，只跑需要的建置和測試。
# 成功只印摘要，失敗只印出錯的部分，完整輸出留在暫存資料夾。
# 用法：pre-review.sh [--plan]，--plan 只列出會跑哪些步驟。
set -euo pipefail
cd "$(dirname "$0")/.."

plan_only=
case "${1:-}" in
    '') ;;
    --plan) plan_only=1 ;;
    *) echo "用法：scripts/pre-review.sh [--plan]" >&2; exit 2 ;;
esac

# 失敗時最多印這麼多行：開頭通常是第一個錯誤，結尾是結論。
HEAD_LINES=60
TAIL_LINES=20

web='' desktop='' sync=''
need_all() { web=1 desktop=1 sync=1; }

# 每個檔案會影響哪些測試。沒列在這裡的檔案一律全部跑，寧可多跑也不要漏跑。
classify() {
    case "$1" in
        crates/ink-core/* | crates/scroll-types/*) need_all ;;
        crates/ink-web/* | crates/scroll-api/*) web=1 sync=1 ;;
        crates/ink-desktop/*) desktop=1 sync=1 ;;
        reference/* | tools/test-web/*) web=1 sync=1 ;;
        tools/test-desktop/*) desktop=1 sync=1 ;;
        # 只和 check.sh 或手動對照有關。
        *.md | scripts/check.sh | scripts/web-source-hash.sh | tools/compare-reference/* | tools/smoke-ribbon/*) ;;
        docs/*) web=1 sync=1 ;;
        *) need_all ;;
    esac
}

if git fetch --quiet origin +refs/heads/main:refs/remotes/origin/main; then
    if ! git merge-base --is-ancestor origin/main HEAD; then
        echo "錯誤：main 有新的內容，請先執行 git merge origin/main" >&2
        exit 1
    fi
    # 包含還沒提交和還沒加入 git 的檔案；搬移的檔案，新舊位置都算。
    changed=$(git -c core.quotePath=false diff --name-only --no-renames origin/main
        git -c core.quotePath=false ls-files --others --exclude-standard)
    while IFS= read -r file; do
        [ -z "$file" ] || classify "$file"
    done <<<"$changed"
else
    echo "注意：拿不到最新的 main，不知道改了什麼，所以全部都跑" >&2
    changed=
    need_all
fi

# 指紋不同，代表網頁版是舊的。指紋沒變但成品變了，代表成品不是照步驟建出來的。
build=
if [ "$(scripts/web-source-hash.sh)" != "$(cat docs/pkg/source.sha256 2>/dev/null)" ]; then
    build=1
elif grep -q '^docs/pkg/' <<<"$changed" && ! grep -qx 'docs/pkg/source.sha256' <<<"$changed"; then
    build=1
fi
[ -z "$build" ] || web=1 sync=1

steps=()
[ -z "$build" ] || steps+=(scripts/build-web.sh)
steps+=(scripts/check.sh)
[ -z "$web" ] || steps+=(tools/test-web/run.sh)
[ -z "$desktop" ] || steps+=(tools/test-desktop/run.sh)
[ -z "$sync" ] || steps+=(tools/test-desktop/sync.sh)

if [ -n "$plan_only" ]; then
    printf '%s\n' "${steps[@]}"
    exit
fi

# 從完整輸出挑出和失敗有關的部分：最後一個「==>」段落，去掉編譯進度和通過的測試。
failed_part() {
    awk '/^==> / { text = "" } { text = text $0 "\n" } END { printf "%s", text }' "$1" |
        grep -vE '^ +(Compiling|Checking|Downloading|Downloaded|Finished|Running|Doc-tests) |^test .* \.\.\. ok$|^running [0-9]+ tests?$|^test result: ok|^通過|^ *$' |
        awk -v head="$HEAD_LINES" -v tail="$TAIL_LINES" '
            { line[NR] = $0 }
            END {
                for (i = 1; i <= NR; i++) {
                    if (i <= head || i > NR - tail) print line[i]
                    else if (i == head + 1) printf "……省略 %d 行……\n", NR - head - tail
                }
            }' || true
}
# 通過幾項：cargo 印「N passed」，其他測試每項印一行「通過」。
passed_count() {
    awk '/^test result: ok/ { n += $4 } /^通過/ { n++ } END { if (n) printf "，%d 項通過", n }' "$1"
}

logs=$(mktemp -d "${TMPDIR:-/tmp}/moyin-pre-review.XXXXXX")
for step in "${steps[@]}"; do
    log="$logs/${step//\//_}.log"
    began=$SECONDS
    if "$step" >"$log" 2>&1 </dev/null; then
        echo "通過　$step（$((SECONDS - began)) 秒$(passed_count "$log")）"
    else
        echo "失敗　$step（$((SECONDS - began)) 秒）"
        failed_part "$log"
        echo "完整輸出：$log"
        exit 1
    fi
done

echo "全部通過，檢查的是 $(git rev-parse --short HEAD)"
dirty=$(git status --short)
if [ -n "$dirty" ]; then
    printf '加上這些還沒提交的修改，送審前記得提交，內容沒再變就不用重跑：\n%s\n' "$dirty"
fi
