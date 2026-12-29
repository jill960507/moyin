//! 將線香取樣寫入連續緩衝區，供正式網頁與對照頁讀取。

use ink_core::{IncensePaintPoint, IncensePlume, IncenseScene, IncenseSource, Node};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct IncenseProfile {
    samples: Vec<f64>,
}

#[wasm_bindgen]
impl IncenseProfile {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            samples: Vec::new(),
        }
    }

    /// 每點七個數字，按 x、y、濃度、半徑、展開程度、翻捲和分絲偏移排列。
    /// 重用同一片緩衝區。取樣完成後要重新取得指標與長度。
    pub fn sample(
        &mut self,
        x: f64,
        y: f64,
        phase: f64,
        width: f64,
        trail_nodes: usize,
        time: f64,
    ) {
        self.samples.clear();
        if let Some(plume) = IncensePlume::new(Node { x, y }, phase, width, trail_nodes) {
            for point in plume.samples(time) {
                self.samples.extend([
                    point.position.x,
                    point.position.y,
                    point.density,
                    point.radius,
                    point.openness,
                    point.fold,
                    point.split_offset,
                ]);
            }
        }
    }

    pub fn ptr(&self) -> *const f64 {
        self.samples.as_ptr()
    }

    #[wasm_bindgen(js_name = sampleLength)]
    pub fn sample_length(&self) -> usize {
        self.samples.len()
    }
}

impl Default for IncenseProfile {
    fn default() -> Self {
        Self::new()
    }
}

/// 線香煙互動對照所用的狀態與平面的繪圖資料。
#[wasm_bindgen]
#[derive(Default)]
pub struct IncenseReplay {
    scene: IncenseScene,
    sources: Vec<IncenseSource>,
    paint: PaintBuffer,
}

#[wasm_bindgen]
impl IncenseReplay {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    /// 一筆煙源資料依序為 phase、寬度、原始尾跡節點數、可見度。
    pub fn set_sources(&mut self, rows: &[f64]) {
        self.sources.clear();
        self.sources
            .extend(rows.as_chunks::<4>().0.iter().map(|row| IncenseSource {
                phase: row[0],
                width: row[1],
                trail_nodes: row[2] as usize,
                visibility: row[3],
            }));
    }

    pub fn step(&mut self, time: f64, held: bool) {
        self.scene.step(&self.sources, time, held);
    }

    /// 依煙縷分組。每點七個 Profile 欄位，再加一個擴散量 spread。
    pub fn collect(&mut self, time: f64) {
        self.paint.clear();
        self.scene
            .paint(&self.sources, time, |plume| self.paint.push(plume));
    }

    /// 把這組煙直接接到同一幀的 WASM 批次，不經過 JS 中轉。
    #[wasm_bindgen(js_name = appendStamps)]
    pub fn append_stamps(&self, target: &mut crate::ink_raster::InkRaster, spacing: f64) {
        target.append(&self.paint, spacing);
    }

    /// 先收集煙絲，再展開。下一次展開或 WASM 記憶體成長後須重新取得視圖。
    #[wasm_bindgen(js_name = expandStamps)]
    pub fn expand_stamps(&mut self, spacing: f64) -> *const f32 {
        self.paint.expand(spacing)
    }

    #[wasm_bindgen(js_name = stampCount)]
    pub fn stamp_count(&self) -> usize {
        self.paint.stamps.len()
    }

    #[wasm_bindgen(js_name = pointPtr)]
    pub fn point_ptr(&self) -> *const f64 {
        self.paint.points.as_ptr().cast()
    }

    #[wasm_bindgen(js_name = lengthsPtr)]
    pub fn lengths_ptr(&self) -> *const u32 {
        self.paint.lengths.as_ptr()
    }

    #[wasm_bindgen(js_name = plumeCount)]
    pub fn plume_count(&self) -> usize {
        self.paint.lengths.len()
    }

    pub fn absorbed(&self) -> usize {
        self.scene.absorbed()
    }
}

#[derive(Default)]
pub(crate) struct PaintBuffer {
    pub points: Vec<[f64; 8]>,
    pub stamps: Vec<[f32; 4]>,
    pub lengths: Vec<u32>,
}

impl PaintBuffer {
    pub fn clear(&mut self) {
        self.points.clear();
        self.stamps.clear();
        self.lengths.clear();
    }

    pub fn push(&mut self, plume: &[IncensePaintPoint]) {
        self.lengths.push(plume.len() as u32);
        for point in plume {
            let sample = point.sample;
            self.points.push([
                sample.position.x,
                sample.position.y,
                sample.density,
                sample.radius,
                sample.openness,
                sample.fold,
                sample.split_offset,
                point.spread,
            ]);
        }
    }

    pub fn expand(&mut self, spacing: f64) -> *const f32 {
        self.stamps.clear();
        expand_points(&self.points, &self.lengths, spacing, |stamp| {
            self.stamps.push(stamp)
        });
        self.stamps.as_ptr().cast()
    }
}

pub(crate) fn expand_points(
    mut points: &[[f64; 8]],
    lengths: &[u32],
    spacing: f64,
    mut emit: impl FnMut([f32; 4]),
) {
    // 正式頁間距為 1.15 / quality。拒絕過小的外部輸入，避免無界插值。
    if spacing.is_finite() && spacing >= 1.15 {
        for &len in lengths {
            let (plume, rest) = points.split_at(len as usize);
            points = rest;
            for [last, point] in plume.array_windows() {
                expand_segment(last, point, spacing, &mut emit);
            }
        }
    }
}

// 與 docs/js/incense-paint.js 的 paintIncense 保持相同運算順序。
// 每一段從當前點往上一點插值，不重複畫終點。只在寫入時轉為 f32。
fn expand_segment(
    last: &[f64; 8],
    point: &[f64; 8],
    spacing: f64,
    emit: &mut impl FnMut([f32; 4]),
) {
    let &[x, y, density, radius, open, fold, gap, spread] = point;
    let dx = x - last[0];
    let dy = y - last[1];
    // 比照 Chromium Math.hypot 先用較大分量正規化。
    let scale = dx.abs().max(dy.abs());
    if scale == 0.0 || density <= 0.0 {
        return;
    }
    let a = dx / scale;
    let b = dy / scale;
    let length = (a * a + b * b).sqrt() * scale;
    let steps = (length / spacing).ceil() as usize;
    let mass = density * length.min(1.75) / steps as f64;
    let nx = -dy / length;
    let ny = dx / length;
    for j in 0..steps {
        let u = j as f64 / steps as f64;
        let px = x - dx * u;
        let py = y - dy * u;
        let mut stamp = |offset: f64, r: f64, alpha: f64| {
            let r = r + spread;
            let opacity = mass * alpha / r;
            // 沿用 Sprites.drawImage 的條件，交給各後端決定是否保留淡墨。
            if opacity > 0.0 {
                emit([
                    (px + nx * offset - r) as f32,
                    (py + ny * offset - r) as f32,
                    (2.0 * r) as f32,
                    opacity.min(1.0) as f32,
                ]);
            }
        };
        stamp(0.0, radius * 2.7, 0.30);
        stamp(0.0, radius, 0.38 + 0.1 * fold);
        stamp(
            gap * 0.38,
            1.6 + open * (2.1 + 1.45 * fold),
            0.25 * (1.0 - 0.45 * open),
        );
        stamp(-gap, 2.1 + open * 3.5, 0.45 * open);
        if open > 0.01 {
            stamp(gap * 0.82, 3.5 + open * 7.0, 0.32 * open);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::PaintBuffer;

    fn point(x: f64, open: f64) -> [f64; 8] {
        [x, 0.0, 1.0, 2.0, open, 0.0, 1.0, 0.0]
    }

    #[test]
    fn interpolation_and_split_boundaries() {
        let mut paint = PaintBuffer::default();
        paint.lengths.push(2);
        for (distance, open, count) in [
            (0.0, 0.1, 0),
            (1e-12, 0.01, 4),
            (1.15_f64.next_down(), 0.01, 4),
            (1.15, 0.01, 4),
            (1.15_f64.next_up(), 0.01, 8),
            (2.3, 0.01_f64.next_up(), 10),
            (2.3, 0.0, 6),
        ] {
            paint.points = vec![point(0.0, open), point(distance, open)];
            paint.expand(1.15);
            assert_eq!(paint.stamps.len(), count);
            assert!(paint.stamps.iter().flatten().all(|x| x.is_finite()));
        }
        paint.expand(2.3);
        assert_eq!(paint.stamps.len(), 3);
        paint.expand(0.0);
        assert!(paint.stamps.is_empty());
    }

    #[test]
    fn no_segments_between_plumes_or_frames() {
        let mut paint = PaintBuffer {
            points: vec![point(20.0, 0.5), point(0.0, 0.5), point(1.0, 0.5)],
            lengths: vec![1, 0, 2],
            ..PaintBuffer::default()
        };
        paint.expand(1.15);
        assert_eq!(paint.stamps.len(), 5);
        assert_eq!(paint.stamps[1], [-1.0, -2.0, 4.0, 0.19]);
        paint.clear();
        paint.expand(1.15);
        assert!(paint.stamps.is_empty());
    }
}
