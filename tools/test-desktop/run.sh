#!/usr/bin/env bash
# 在虛擬螢幕上打開桌面版，用滑鼠和鍵盤實際操作一遍，檢查存下來的待辦並截圖。
# 需要 Linux、Xvfb、xdotool、ImageMagick 和 jq。用法：run.sh [放截圖的資料夾]
# 和後端、網頁版同步的測試在 sync.sh。
set -euo pipefail
cd "$(dirname "$0")/../.."

# xdotool 要在 UTF-8 環境才能輸入中文。
export LC_ALL=C.UTF-8
work=$(mktemp -d)
shots=${1:-$work}
mkdir -p "$shots"
export MOYIN_TODOS="$work/todos.json"
# 從空的卷軸開始，不放預設的兩項。
echo '[]' >"$MOYIN_TODOS"
# 這裡不測同步，用一個沒有後端的埠號，免得連到真的待辦。
export MOYIN_ADDR=127.0.0.1:9

cargo build --release --locked -p ink-desktop
exe="${CARGO_TARGET_DIR:-target}/release/ink-desktop"

# -displayfd 讓 Xvfb 自己挑沒人用的螢幕編號，並等它準備好才寫出來。
mkfifo "$work/display"
Xvfb -displayfd 3 -screen 0 1120x720x24 3>"$work/display" 2>/dev/null &
xvfb=$!
app=
trap 'kill $app $xvfb 2>/dev/null || true; rm -rf "$work"' EXIT
DISPLAY=":$(cat "$work/display")"
export DISPLAY

fail() { echo "失敗：$1" >&2; cat "$MOYIN_TODOS" >&2 || true; exit 1; }
start() {
    "$exe" &
    app=$!
    # 等視窗真的顯示出來；只是建立了還不能接受焦點。
    window=$(timeout 20 xdotool search --sync --onlyvisible --name 靜心墨引 | tail -1)
    # 沒有視窗管理員，所以要自己把鍵盤焦點交給視窗。
    xdotool windowmove "$window" 0 0 windowfocus "$window"
    sleep 1
}
click() { xdotool mousemove "$1" "$2" sleep 0.1 mousedown 1 sleep 0.15 mouseup 1 sleep 0.2; }
write() { xdotool type --delay 200 "$1"; sleep 0.2; xdotool key Return; sleep 0.3; }
shot() { import -window root "$shots/$1.png"; }
# 檢查待辦檔：內容要和預期的「文字:完成」清單相同。
expect() {
    local now
    now=$(jq -r '.todos | map("\(.text):\(.done)") | join(" ")' "$MOYIN_TODOS")
    [ "$now" = "$1" ] || fail "應該是「$1」，實際是「$now」"
    echo "通過：$2"
}

start
shot 1-open
write 晨起靜坐
write 抄寫《心經》
write 泡一壺茶，專注品其香，再慢慢收拾茶席
expect "晨起靜坐:false 抄寫《心經》:false 泡一壺茶，專注品其香，再慢慢收拾茶席:false" "輸入中文並新增三筆"

# 卷軸在右邊，三筆待辦從上往下排。座標對應 src/layout.rs 在 1120×720 時的位置。
click 900 143
expect "晨起靜坐:true 抄寫《心經》:false 泡一壺茶，專注品其香，再慢慢收拾茶席:false" "點一下標記完成"
click 1060 181
expect "晨起靜坐:true 泡一壺茶，專注品其香，再慢慢收拾茶席:false" "刪除一筆"
shot 2-todos

kill "$app"
wait "$app" 2>/dev/null || true
start
expect "晨起靜坐:true 泡一壺茶，專注品其香，再慢慢收拾茶席:false" "重開後待辦還在"

xdotool mousemove 385 360 mousedown 1
sleep 1.6
shot 3-hold
sleep 5
shot 4-calm
xdotool mouseup 1
expect "泡一壺茶，專注品其香，再慢慢收拾茶席:false" "長按收服已完成的待辦"
kill -0 "$app" || fail "程式中途關閉了"
echo "全部通過"
