set -e
export DISPLAY=:78
Xvfb :78 -screen 0 1440x900x24 -nolisten tcp &
xp=$!
trap 'kill "$xp"' EXIT
sleep 1
python -u run.py measure
