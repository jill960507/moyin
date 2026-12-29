#!/usr/bin/env bash
set -eu
repo=${REPO:-../moyin}
temp=$(mktemp -d)
cp "$repo"/Cargo.{toml,lock} "$temp/"
cp -r "$repo/crates" "$temp/"
file="$temp/crates/ink-core/src/incense/motion.rs"
cat >> "$file" <<'RS'

#[cfg(test)]
mod measurements {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
    pub(super) static BUILT: AtomicUsize = AtomicUsize::new(0);
    pub(super) static REQUESTS: AtomicUsize = AtomicUsize::new(0);
    #[test]
    fn cache_reuse_replay() {
        use crate::{World, Area};
        let mut world=World::incense(82,Area::new(640.,600.,CENTER));
        let mut points=Vec::new();
        let mut peak=0;
        for f in 0..1800 {
            world.set_pressing(matches!(f,300..360|720..780|960..1320));
            world.step(DT);
            world.paint_incense(&mut points, |_| {});
            let size=world.strands().iter().filter_map(|s|s.incense.as_ref()).map(|p|{
                let fixed=std::mem::size_of_val(p.plume.fixed.as_ref());
                let extra=p.motion.as_ref().map_or(0,|m|16*m.parcels.len());
                fixed+extra
            }).sum::<usize>();
            peak=peak.max(size);
        }
        println!("builds={} sample_calls={} peak_payload_bytes={}",BUILT.load(Relaxed),REQUESTS.load(Relaxed),peak);
    }
}
RS
sed -i '/fn new(geometry: IncensePlume) -> Self {/a\        #[cfg(test)] measurements::BUILT.fetch_add(1,std::sync::atomic::Ordering::Relaxed);' "$file"
sed -i '/fn samples(\&self, time: f64)/a\        #[cfg(test)] measurements::REQUESTS.fetch_add(1,std::sync::atomic::Ordering::Relaxed);' "$file"
(cd "$temp" && cargo test --offline --locked -p ink-core cache_reuse_replay -- --nocapture)
