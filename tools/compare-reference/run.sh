#!/usr/bin/env bash
# 比對 ink-core 和原版 JavaScript 算出的墨煙座標。說明見同資料夾的 README.md。
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"

# 在暫存資料夾裡的副本上執行，不會改到 repo 的檔案。
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -r "$root/Cargo.toml" "$root/Cargo.lock" "$root/crates" "$work/"

node "$here/generate.js" > "$work/original.txt"
cat "$here/compare.rs" >> "$work/crates/ink-core/src/tests.rs"

cd "$work"
REFERENCE_DATA="$work/original.txt" CARGO_TARGET_DIR="$root/target/compare-reference" \
    cargo test -p ink-core --lib --locked movement_matches_the_original_game -- --nocapture
