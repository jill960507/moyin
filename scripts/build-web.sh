#!/usr/bin/env bash
# 把 Rust 編成 wasm，放進 docs/pkg/。改了 ink-core、scroll-types 或 ink-web 之後都要跑。
# 需要 wasm-pack（cargo install wasm-pack --locked）和 Node.js。
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v wasm-pack >/dev/null; then
    echo "錯誤：找不到 wasm-pack，請先執行 cargo install wasm-pack --locked" >&2
    exit 1
fi

rm -rf docs/pkg
wasm-pack build crates/ink-web --release --target web --no-typescript --no-pack \
    --out-dir ../../docs/pkg -- --locked
# wasm-pack 會放一個忽略全部檔案的 .gitignore，但成品要跟著 repo 一起上線。
rm -f docs/pkg/.gitignore
node scripts/extract-original.js > docs/pkg/original.js
scripts/web-source-hash.sh > docs/pkg/source.sha256

printf '\n建置完成：\n'
ls -l docs/pkg
