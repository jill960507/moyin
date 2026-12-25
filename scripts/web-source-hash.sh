#!/usr/bin/env bash
# 印出網頁版所有來源檔的指紋。build-web.sh 把它存進 docs/pkg/，
# check.sh 再算一次來比對，就知道改了 Rust 之後有沒有忘記重新建置。
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
{
    find crates/ink-core crates/scroll-types crates/ink-web -type f ! -name tests.rs
    printf '%s\n' Cargo.toml Cargo.lock reference/zen-ink-scroll.html \
        scripts/build-web.sh scripts/extract-original.js
} | sort | xargs sha256sum | sha256sum | cut -d' ' -f1
