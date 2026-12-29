// Experimental module compiled only into a temporary copy of b737339.
use super::*;

struct Span {
    x0: usize,
    y0: usize,
    x1: usize,
    y1: usize,
    level: usize,
    step: f32,
    first: f32,
    y: f32,
}

#[wasm_bindgen]
pub struct Tiles {
    side: usize,
    width: usize,
    height: usize,
    bins: Vec<Vec<u32>>,
    spans: Vec<Span>,
    count: usize,
    ready: bool,
}

#[wasm_bindgen]
impl Tiles {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            side: 0,
            width: 0,
            height: 0,
            bins: vec![],
            spans: vec![],
            count: 0,
            ready: false,
        }
    }

    pub fn entries(&self) -> usize {
        self.count
    }

    // False means discard the incomplete bins and render the original batch with D.
    pub fn bin(
        &mut self,
        src: &InkRaster,
        w: usize,
        h: usize,
        scale: f32,
        side: usize,
        limit: usize,
    ) -> bool {
        self.ready = false;
        self.count = 0;
        self.spans.clear();
        if !matches!(side, 8 | 16 | 32)
            || w > 4096
            || h > 4096
            || !scale.is_finite()
            || scale <= 0.0
            || src.brush.len() != BRUSH_PIXELS
            || src.stamps.len() > 500_000
        {
            return false;
        }
        self.width = w;
        self.height = h;
        self.side = side;
        let cols = w.div_ceil(side);
        self.bins.resize_with(cols * h.div_ceil(side), Vec::new);
        for bin in &mut self.bins {
            bin.clear();
        }
        for &[x, y, d, a] in &src.stamps {
            let level = (a * 256.).clamp(0., 256.) as usize;
            let inset = src.insets[level];
            if inset >= BRUSH_SIZE / 2 || d <= 0. {
                continue;
            }
            let (x, y, d) = (x * scale, y * scale, d * scale);
            let margin = d * inset as f32 / BRUSH_SIZE as f32;
            let bounds = |v: f32, max: usize| {
                (
                    ((v + margin - 0.5).ceil() as usize).min(max),
                    ((v + d - margin - 0.5).ceil() as usize).min(max),
                )
            };
            let (x0, x1) = bounds(x, w);
            let (y0, y1) = bounds(y, h);
            if x0 >= x1 || y0 >= y1 {
                continue;
            }
            let step = BRUSH_SIZE as f32 / d;
            let id = self.spans.len() as u32;
            self.spans.push(Span {
                x0,
                x1,
                y0,
                y1,
                step,
                first: (x0 as f32 + 0.5 - x) * step,
                y,
                level,
            });
            for row in y0 / side..=(y1 - 1) / side {
                for col in x0 / side..=(x1 - 1) / side {
                    if self.count >= limit.min(2_000_000) {
                        return false;
                    }
                    self.bins[row * cols + col].push(id);
                    self.count += 1;
                }
            }
        }
        self.ready = true;
        true
    }

    pub fn composite(&mut self, src: &mut InkRaster) -> bool {
        if !self.ready {
            return false;
        }
        self.ready = false;
        let (w, h, s) = (self.width, self.height, self.side);
        src.alpha.resize(w * h, 0);
        src.alpha.fill(0);
        let cols = w.div_ceil(s);
        for (idx, bin) in self.bins.iter().enumerate() {
            if bin.is_empty() {
                continue;
            }
            let (left, top) = ((idx % cols) * s, (idx / cols) * s);
            for &id in bin {
                let b = &self.spans[id as usize];
                let start = b.x0.max(left);
                let end = b.x1.min(left + s);
                let mut x = b.first;
                // Preserve the sequential f32 additions before the tile boundary.
                for _ in b.x0..start {
                    x += b.step;
                }
                let mut columns = [0u8; 32];
                for c in &mut columns[..end - start] {
                    *c = (x as usize).min(BRUSH_SIZE - 1) as u8;
                    x += b.step;
                }
                let table = &src.coverage[b.level * 256..][..256];
                for y in b.y0.max(top)..b.y1.min(top + s) {
                    let by = (((y as f32 + 0.5 - b.y) * b.step) as usize).min(BRUSH_SIZE - 1);
                    let brush = &src.brush[by * BRUSH_SIZE..][..BRUSH_SIZE];
                    for (dst, &col) in src.alpha[y * w + start..y * w + end]
                        .iter_mut()
                        .zip(&columns)
                    {
                        let opacity = u16::from(table[brush[col as usize] as usize]);
                        *dst += ((opacity * (255 - u16::from(*dst)) + 127) / 255) as u8;
                    }
                }
            }
        }
        true
    }

    pub fn pack(&self, src: &mut InkRaster) -> *const u32 {
        pack_pixels(&src.alpha, &mut src.pixels);
        src.pixels.as_ptr()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edges_order_and_overflow() {
        let mut raster = InkRaster::new(
            &(0..4096)
                .map(|i| (i * 119 + i / 64) as u8)
                .collect::<Vec<_>>(),
        );
        let mut tiles = Tiles::new();
        for s in [16, 8, 32] {
            for (w, h) in [(0, 0), (1, 1), (17, 19), (131, 65), (641, 599)] {
                raster.stamps.clear();
                assert!(tiles.bin(&raster, w, h, 1., s, 0));
                assert!(tiles.composite(&mut raster));
                assert!(raster.alpha.iter().all(|&a| a == 0));
                raster.stamps = vec![
                    [-9.25, -2.75, 201.5, 0.47],
                    [0.5, 0.5, 192., 1.],
                    [w as f32 - 2., h as f32 - 2., 4., 0.3],
                ];
                for n in 0..4096 {
                    raster.stamps.push([1., 2., 5., (n % 5 + 1) as f32 / 256.]);
                }
                if w == 0 {
                    continue;
                }
                raster.render(w, h, 1.);
                let expected = raster.pixels.clone();
                assert!(tiles.bin(&raster, w, h, 1., s, 2_000_000));
                let entries = tiles.entries();
                assert!(tiles.composite(&mut raster));
                tiles.pack(&mut raster);
                assert_eq!(raster.pixels, expected);
                assert!(!tiles.bin(&raster, w, h, 1., s, entries - 1));
                assert!(!tiles.composite(&mut raster));
                raster.render(w, h, 1.);
                assert_eq!(raster.pixels, expected);
            }
        }
    }
}
