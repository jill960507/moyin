//! 將自然飄升的煙絲取樣寫入連續緩衝區，供網頁對照頁讀取。

use ink_core::{IncensePlume, Node};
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
