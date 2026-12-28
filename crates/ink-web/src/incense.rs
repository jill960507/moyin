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

    #[wasm_bindgen(js_name = pointPtr)]
    pub fn point_ptr(&self) -> *const f64 {
        self.paint.points.as_ptr()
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
    pub points: Vec<f64>,
    pub lengths: Vec<u32>,
}

impl PaintBuffer {
    pub fn clear(&mut self) {
        self.points.clear();
        self.lengths.clear();
    }

    pub fn push(&mut self, plume: &[IncensePaintPoint]) {
        self.lengths.push(plume.len() as u32);
        for point in plume {
            let sample = point.sample;
            self.points.extend([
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
}
