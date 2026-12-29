//! 將同色筆刷疊到單一透明度遮罩，由 Canvas 一次貼出。

use crate::incense::{PaintBuffer, expand_points};
use wasm_bindgen::prelude::*;

const BRUSH_SIZE: usize = 64;
const BRUSH_PIXELS: usize = BRUSH_SIZE * BRUSH_SIZE;
const OPACITY_LEVELS: usize = 257;
// A small rounding bias retains faint marks close to the Canvas reference.
const COVERAGE_BIAS: usize = 10;
const INK: [u8; 3] = [31, 32, 35];

#[wasm_bindgen]
pub struct InkRaster {
    brush: Vec<u8>,
    coverage: Vec<u8>,
    insets: [usize; OPACITY_LEVELS],
    stamps: Vec<[f32; 4]>,
    clip: Option<Clip>,
    transparent: usize,
    outside: usize,
    alpha: Vec<u8>,
    pixels: Vec<u32>,
}

#[wasm_bindgen]
impl InkRaster {
    #[wasm_bindgen(constructor)]
    pub fn new(brush_alpha: &[u8]) -> Self {
        let coverage: Vec<u8> = (0..OPACITY_LEVELS)
            .flat_map(|level| {
                (0..=255).map(move |alpha| ((alpha * level + COVERAGE_BIAS) / 256) as u8)
            })
            .collect();
        let mut insets = [BRUSH_SIZE / 2; OPACITY_LEVELS];
        if brush_alpha.len() == BRUSH_PIXELS {
            for (level, inset) in insets.iter_mut().enumerate() {
                for (i, &alpha) in brush_alpha.iter().enumerate() {
                    if coverage[level * 256 + usize::from(alpha)] != 0 {
                        let (x, y) = (i % BRUSH_SIZE, i / BRUSH_SIZE);
                        *inset =
                            (*inset).min(x.min(BRUSH_SIZE - 1 - x).min(y).min(BRUSH_SIZE - 1 - y));
                    }
                }
            }
        }
        Self {
            brush: brush_alpha.to_vec(),
            coverage,
            insets,
            stamps: Vec::new(),
            clip: None,
            transparent: 0,
            outside: 0,
            alpha: Vec::new(),
            pixels: Vec::new(),
        }
    }

    /// 每幀只重設一次，讓多組煙源依序附加。傳入實際像素尺寸及光柵倍率。
    pub fn begin(&mut self, width: usize, height: usize, scale: f32, webgl: bool, cull: bool) {
        self.stamps.clear();
        self.transparent = 0;
        self.outside = 0;
        self.clip = cull.then_some(Clip {
            width,
            height,
            scale,
            webgl,
        });
    }

    #[wasm_bindgen(js_name = stampPtr)]
    pub fn stamp_ptr(&self) -> *const f32 {
        self.stamps.as_ptr().cast()
    }

    #[wasm_bindgen(js_name = stampCount)]
    pub fn stamp_count(&self) -> usize {
        self.stamps.len()
    }

    pub fn transparent(&self) -> usize {
        self.transparent
    }
    pub fn outside(&self) -> usize {
        self.outside
    }

    /// scale 為渲染像素相對於場景座標的比例。
    pub fn render(&mut self, width: usize, height: usize, scale: f32) -> *const u32 {
        self.alpha.resize(width * height, 0);
        self.alpha.fill(0);
        if self.brush.len() == BRUSH_PIXELS && scale.is_finite() && scale > 0.0 {
            for &[x, y, diameter, alpha] in &self.stamps {
                let level = (alpha * 256.0).clamp(0.0, 256.0) as usize;
                let inset = self.insets[level];
                if inset >= BRUSH_SIZE / 2 || diameter <= 0.0 {
                    continue;
                }
                let coverage = &self.coverage[level * 256..][..256];
                let stamp = Stamp {
                    x: x * scale,
                    y: y * scale,
                    diameter: diameter * scale,
                };
                stamp.blend(&self.brush, coverage, inset, &mut self.alpha, width, height);
            }
        }
        pack_pixels(&self.alpha, &mut self.pixels);
        self.pixels.as_ptr()
    }
}

// 預設建置維持純量。只有明確啟用 simd128 的 WASM 才會包含向量指令。
fn pack_pixels(alpha: &[u8], pixels: &mut Vec<u32>) {
    pixels.clear();
    pixels.reserve(alpha.len());
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    let alpha = {
        use std::arch::wasm32::*;
        let (groups, tail) = alpha.as_chunks::<4>();
        let ink = u32x4_splat(u32::from_le_bytes([INK[0], INK[1], INK[2], 0]));
        for &group in groups {
            // 從第二個向量的前四個 byte 各取一個 alpha，交錯放入四個 RGBA。
            let values = u32x4_splat(u32::from_le_bytes(group));
            let rgba =
                i8x16_shuffle::<0, 1, 2, 16, 0, 1, 2, 17, 0, 1, 2, 18, 0, 1, 2, 19>(ink, values);
            pixels.extend([
                u32x4_extract_lane::<0>(rgba),
                u32x4_extract_lane::<1>(rgba),
                u32x4_extract_lane::<2>(rgba),
                u32x4_extract_lane::<3>(rgba),
            ]);
        }
        tail
    };
    pixels.extend(
        alpha
            .iter()
            .map(|&a| u32::from_le_bytes([INK[0], INK[1], INK[2], a])),
    );
}

struct Clip {
    width: usize,
    height: usize,
    scale: f32,
    webgl: bool,
}

impl InkRaster {
    pub(crate) fn append(&mut self, paint: &PaintBuffer, spacing: f64) {
        expand_points(&paint.points, &paint.lengths, spacing, |stamp| {
            self.push(stamp)
        });
    }

    fn push(&mut self, stamp: [f32; 4]) {
        if let Some(clip) = &self.clip {
            let [x, y, diameter, alpha] = stamp;
            // 僅在 f32 量化後判定。遮罩沿用含 COVERAGE_BIAS 的筆刷查表。
            let level = (alpha * 256.0).clamp(0.0, 256.0) as usize;
            let invisible = if clip.webgl {
                level == 0
            } else {
                self.insets[level] >= BRUSH_SIZE / 2
            };
            if invisible {
                self.transparent += 1;
                return;
            }
            // 只排除整個方形都在外面的筆刷，保留跨邊的大筆刷。
            let x = x * clip.scale;
            let y = y * clip.scale;
            let d = diameter * clip.scale;
            if x >= clip.width as f32 || y >= clip.height as f32 || x + d <= 0.0 || y + d <= 0.0 {
                self.outside += 1;
                return;
            }
        }
        self.stamps.push(stamp);
    }
}

struct Stamp {
    x: f32,
    y: f32,
    diameter: f32,
}

impl Stamp {
    fn blend(
        &self,
        brush: &[u8],
        coverage: &[u8],
        inset: usize,
        frame: &mut [u8],
        width: usize,
        height: usize,
    ) {
        let margin = self.diameter * inset as f32 / BRUSH_SIZE as f32;
        let x0 = ((self.x + margin - 0.5).ceil() as usize).min(width);
        let y0 = ((self.y + margin - 0.5).ceil() as usize).min(height);
        let x1 = ((self.x + self.diameter - margin - 0.5).ceil() as usize).min(width);
        let y1 = ((self.y + self.diameter - margin - 0.5).ceil() as usize).min(height);
        if x0 >= x1 || y0 >= y1 {
            return;
        }
        let step = BRUSH_SIZE as f32 / self.diameter;
        // 同一筆刷的各列共用水平取樣位置。分段限制暫存空間，跨段仍逐次
        // 累加 f32，避免重算座標時的捨入差異改變取樣點。
        let mut columns = [0u8; BRUSH_SIZE];
        let mut texel = (x0 as f32 + 0.5 - self.x) * step;
        for start in (x0..x1).step_by(BRUSH_SIZE) {
            let end = (start + BRUSH_SIZE).min(x1);
            let indices = &mut columns[..end - start];
            for index in indices.iter_mut() {
                *index = (texel as usize).min(BRUSH_SIZE - 1) as u8;
                texel += step;
            }
            for y in y0..y1 {
                let brush_y = (((y as f32 + 0.5 - self.y) * step) as usize).min(BRUSH_SIZE - 1);
                let brush_row = &brush[brush_y * BRUSH_SIZE..][..BRUSH_SIZE];
                let row = &mut frame[y * width + start..y * width + end];
                for (pixel, &index) in row.iter_mut().zip(indices.iter()) {
                    let opacity = u16::from(coverage[usize::from(brush_row[usize::from(index)])]);
                    *pixel += ((opacity * (255 - u16::from(*pixel)) + 127) / 255) as u8;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wide_stamps_keep_incremental_sampling_across_chunks() {
        let brush: Vec<_> = (0..BRUSH_PIXELS).map(|i| i as u8).collect();
        let mut raster = InkRaster::new(&brush);
        for (x, diameter) in [
            (0.5, 63.),
            (0.5, 64.),
            (0.5, 65.),
            (0.5, 192.),
            (-7.25, 211.5),
        ] {
            raster.begin(193, 4, 1., false, true);
            raster.push([x, -3., diameter, 1.]);
            raster.render(193, 4, 1.);
            let step = BRUSH_SIZE as f32 / diameter;
            for (y, row) in raster.alpha.as_chunks::<193>().0.iter().enumerate() {
                let brush_y = ((y as f32 + 3.5) * step) as usize;
                let mut texel = (0.5 - x) * step;
                for (i, &pixel) in row.iter().enumerate() {
                    let expected = if (i as f32 + 0.5) < x + diameter {
                        brush[brush_y * BRUSH_SIZE + (texel as usize).min(BRUSH_SIZE - 1)]
                    } else {
                        0
                    };
                    assert_eq!(pixel, expected, "diameter={diameter}, x={i}, y={y}");
                    texel += step;
                }
            }
        }
    }

    #[test]
    fn rgba_packing_keeps_order_and_discards_stale_tail() {
        let mut pixels = Vec::new();
        let alpha: Vec<_> = (0..=255).collect();
        for len in [256, 0, 1, 3, 4, 5, 15, 16, 17, 255] {
            pack_pixels(&alpha[..len], &mut pixels);
            assert_eq!(pixels.len(), len);
            for (&pixel, &a) in pixels.iter().zip(&alpha) {
                assert_eq!(pixel.to_le_bytes(), [31, 32, 35, a]);
            }
        }
    }

    #[test]
    fn culling_respects_backend_quantization_and_order() {
        let mut raster = InkRaster::new(&[200; BRUSH_PIXELS]);
        let edge = 1.0_f32 / 256.0;
        let input = [0.0, edge.next_down(), edge, edge.next_up(), 1.0].map(|a| [1.0, 1.0, 2.0, a]);
        for (webgl, skipped) in [(true, 2), (false, 4)] {
            raster.begin(4, 4, 1.0, webgl, true);
            for stamp in input {
                raster.push(stamp);
            }
            assert_eq!(raster.transparent(), skipped);
            assert_eq!(raster.stamps, input[skipped..]);
        }

        // COVERAGE_BIAS 讓 level 1 在筆刷 alpha 246 時剛好有貢獻。
        let mut biased = InkRaster::new(&[246; BRUSH_PIXELS]);
        biased.begin(4, 4, 1.0, false, true);
        biased.push(input[2]);
        assert_eq!(biased.stamp_count(), 1);
    }

    #[test]
    fn clipping_retains_partial_brushes_and_matches_unculled_pixels() {
        let mut raster = InkRaster::new(&[255; BRUSH_PIXELS]);
        let mut expected = Vec::new();
        for scale in [0.5, 0.75, 1.0, 2.0] {
            let size = (8.0 * scale) as usize;
            for cull in [false, true] {
                raster.begin(size, size, scale, false, cull);
                assert_eq!(raster.stamp_count(), 0);
                for (x, y) in [
                    (-4., 1.),
                    (8., 1.),
                    (1., -4.),
                    (1., 8.),
                    (-3., -3.),
                    (7., -3.),
                    (-3., 7.),
                    (7., 7.),
                ] {
                    raster.push([x, y, 4., 0.5]);
                }
                raster.push([-90., -90., 100., 0.2]);
                raster.push([0., 0., 4., 0.0001]);
                raster.render(size, size, scale);
                if cull {
                    assert_eq!(
                        (raster.outside(), raster.transparent(), raster.stamp_count()),
                        (4, 1, 5)
                    );
                    assert_eq!(raster.pixels, expected);
                } else {
                    expected.clone_from(&raster.pixels);
                }
            }
        }
    }

    #[test]
    fn same_color_stamps_composite_over_the_previous_alpha() {
        let mut raster = InkRaster::new(&[255; BRUSH_PIXELS]);
        raster.stamps.extend([[1.0, 1.0, 2.0, 0.5]; 2]);
        raster.render(4, 4, 1.0);
        assert_eq!(
            raster.alpha,
            [0, 0, 0, 0, 0, 191, 191, 0, 0, 191, 191, 0, 0, 0, 0, 0]
        );
        assert_eq!(raster.pixels[5].to_le_bytes(), [31, 32, 35, 191]);
    }

    #[test]
    fn raster_reuses_and_clears_pixels_between_frames_and_sizes() {
        let mut raster = InkRaster::new(&[200; BRUSH_PIXELS]);
        raster.stamps.push([-4.0, -4.0, 6.0, 1.0]);
        raster.render(4, 4, 0.5);
        assert!(raster.alpha[0] > 0);
        assert!(raster.alpha[1..].iter().all(|&pixel| pixel == 0));
        raster.begin(3, 3, 0.5, false, true);
        raster.push([0.0, 0.0, 6.0, 0.0001]);
        raster.render(3, 3, 0.5);
        assert_eq!(raster.alpha, [0; 9]);
        assert_eq!(raster.pixels.len(), 9);
    }
}
