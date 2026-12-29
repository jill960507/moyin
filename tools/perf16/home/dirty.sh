#!/bin/bash
set -eu
export DISPLAY=:81 EGL_PLATFORM=x11 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=2
Xvfb :81 -screen 0 1440x900x24 -nolisten tcp &
pid=$!
trap 'kill "$pid"' EXIT
sleep 1
python -u dirty.py "$@"
