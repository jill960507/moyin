//! 將同色筆刷疊到單一透明度遮罩，由 Canvas 一次貼出。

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
    stamps: Vec<f32>,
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
            alpha: Vec::new(),
            pixels: Vec::new(),
        }
    }

    /// 每筆墨點包含 x、y、直徑與透明度。JS 直接填寫同一段 WASM 緩衝區。
    #[wasm_bindgen(js_name = prepareStamps)]
    pub fn prepare_stamps(&mut self, len: usize) -> *mut f32 {
        self.stamps.resize(len, 0.0);
        self.stamps.as_mut_ptr()
    }

    /// scale 為渲染像素相對於場景座標的比例。
    pub fn render(&mut self, width: usize, height: usize, scale: f32) -> *const u32 {
        self.alpha.resize(width * height, 0);
        self.alpha.fill(0);
        if self.brush.len() == BRUSH_PIXELS && scale.is_finite() && scale > 0.0 {
            for &[x, y, diameter, alpha] in self.stamps.as_chunks::<4>().0 {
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
        self.pixels.clear();
        self.pixels.extend(
            self.alpha
                .iter()
                .map(|&alpha| u32::from_le_bytes([INK[0], INK[1], INK[2], alpha])),
        );
        self.pixels.as_ptr()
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
        for y in y0..y1 {
            let brush_y = (((y as f32 + 0.5 - self.y) * step) as usize).min(BRUSH_SIZE - 1);
            let brush_row = &brush[brush_y * BRUSH_SIZE..][..BRUSH_SIZE];
            let row = &mut frame[y * width + x0..y * width + x1];
            let mut texel = (x0 as f32 + 0.5 - self.x) * step;
            for pixel in row {
                let brush_x = (texel as usize).min(BRUSH_SIZE - 1);
                let opacity = u16::from(coverage[usize::from(brush_row[brush_x])]);
                *pixel += ((opacity * (255 - u16::from(*pixel)) + 127) / 255) as u8;
                texel += step;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_color_stamps_composite_over_the_previous_alpha() {
        let mut raster = InkRaster::new(&[255; BRUSH_PIXELS]);
        raster
            .stamps
            .extend([1.0, 1.0, 2.0, 0.5, 1.0, 1.0, 2.0, 0.5]);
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
        raster.stamps.extend([-4.0, -4.0, 6.0, 1.0]);
        raster.render(4, 4, 0.5);
        assert!(raster.alpha[0] > 0);
        assert!(raster.alpha[1..].iter().all(|&pixel| pixel == 0));
        raster.prepare_stamps(4);
        raster.stamps.copy_from_slice(&[0.0, 0.0, 6.0, 0.0001]);
        raster.render(3, 3, 0.5);
        assert_eq!(raster.alpha, [0; 9]);
        assert_eq!(raster.pixels.len(), 9);
    }
}
