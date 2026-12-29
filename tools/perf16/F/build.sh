#!/usr/bin/env bash
set -euo pipefail
repo=${REPO:-../moyin}
tmp=$(mktemp -d)
git -C "$repo" archive b737339 Cargo.toml Cargo.lock crates rust-toolchain.toml | tar x -C "$tmp"
cp tiles.rs "$tmp/crates/ink-web/src/tiles.rs"
printf '\n#[path="tiles.rs"]\nmod tiles;\n' >> "$tmp/crates/ink-web/src/ink_raster.rs"
out="$PWD/pkg"
(cd "$tmp"; cargo test --locked -p ink-web; wasm-pack build crates/ink-web --release --target web --no-typescript --no-pack --out-dir "$out" -- --locked)
