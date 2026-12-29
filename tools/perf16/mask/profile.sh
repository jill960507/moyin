set -eu
repo=${REPO:-../moyin}
tmp=$(mktemp -d)
if [ "$1" = profile ]; then
 git -C "$repo" archive "${D_REF:-36b19e9}" Cargo.toml Cargo.lock crates rust-toolchain.toml | tar x -C "$tmp"
else
 cp -r "$repo"/{Cargo.toml,Cargo.lock,crates,rust-toolchain.toml} "$tmp/"
fi
sed -i '/^        pack_pixels(\&self.alpha/i\        self.pixels.as_ptr()\n    }\n    pub fn pack(\&mut self) -> *const u32 {' "$tmp/crates/ink-web/src/ink_raster.rs"
out="$PWD/$1"
(cd "$tmp"; CARGO_TARGET_DIR="$tmp/target" wasm-pack build crates/ink-web --release --target web --no-typescript --no-pack --out-dir "$out" -- --locked)
