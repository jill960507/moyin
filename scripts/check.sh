#!/usr/bin/env bash
# 這個 repo 沒有 CI，每個 PR 開出去之前都要跑這支腳本（由 pre-review.sh 一起執行）。
# 任何一步失敗就會停下來，並回傳非 0。
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n==> %s\n' "$1"; }

step "規則：沒有 workflow 檔"
if [ -e .github/workflows ]; then
    echo "錯誤：現階段沒有 CI 額度，請移除 .github/workflows" >&2
    exit 1
fi

step "規則：沒有 Bevy"
if grep -nE '^name = "bevy' Cargo.lock; then
    echo "錯誤：桌面版要能在 8GB 筆電上跑，不使用 Bevy" >&2
    exit 1
fi

step "pre-review.sh 會選對步驟"
scripts/test-pre-review.sh

step "cargo fmt --check"
cargo fmt --all --check

step "cargo clippy（警告視為錯誤）"
cargo clippy --workspace --all-targets --locked -- -D warnings

step "cargo clippy（wasm 目標，只檢查網頁版）"
cargo clippy -p ink-web --target wasm32-unknown-unknown --locked -- -D warnings

step "規則：docs/pkg 是用目前的原始碼建置的"
if [ "$(scripts/web-source-hash.sh)" != "$(cat docs/pkg/source.sha256)" ]; then
    echo "錯誤：Rust 改過但網頁版還是舊的，請執行 scripts/build-web.sh" >&2
    exit 1
fi

step "cargo test"
cargo test --workspace --locked

printf '\n全部通過\n'
