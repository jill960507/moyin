//! 網頁版的外層：用 wasm-bindgen 把 `ink-core` 匯出給 JavaScript。
//!
//! 每一格 [`InkWorld::step`] 會把墨煙整理成兩塊連續的 `f32`。JavaScript 用指標和長度
//! 直接在 wasm 的記憶體上開 `Float32Array` 來讀，不用再複製一次。
//! 記憶體變大時舊的 `Float32Array` 會失效，所以 JavaScript 每一格都要重新開。

mod incense;
mod ink_raster;
mod ribbon;
mod scroll;

use incense::PaintBuffer;
use ink_core::{Area, Edge, IncensePaintPoint, Node, Strand, World};
use ribbon::{RIBBON_FIELDS, RibbonBuffer};
use wasm_bindgen::prelude::*;

/// 每縷墨煙在 `strands` 裡佔幾個數字，順序見 [`InkWorld::strands_ptr`]。
const STRAND_FIELDS: usize = 9;
const INCENSE_WIDTH: f64 = 640.0;
const INCENSE_HEIGHT: f64 = 600.0;

#[wasm_bindgen(js_name = strandFields)]
pub fn strand_fields() -> usize {
    STRAND_FIELDS
}

#[wasm_bindgen(js_name = ribbonFields)]
pub fn ribbon_fields() -> usize {
    RIBBON_FIELDS
}

/// 給 JavaScript 操作的墨煙世界。
#[wasm_bindgen]
pub struct InkWorld {
    world: World,
    display: Area,
    strands: Vec<f32>,
    nodes: Vec<f32>,
    incense_points: Vec<IncensePaintPoint>,
    incense_paint: PaintBuffer,
    ribbon: RibbonBuffer,
}

#[wasm_bindgen]
impl InkWorld {
    /// 範圍的左上角是 (0, 0)，(`cx`, `cy`) 是墨心的位置。
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, width: f64, height: f64, cx: f64, cy: f64) -> Self {
        let display = area(width, height, cx, cy);
        Self::wrap(World::new(seed.into(), display), display)
    }

    /// 正式網頁的線香煙。場景座標與畫布大小分開，重新排版時不重建煙絲。
    pub fn incense(seed: u32, width: f64, height: f64, cx: f64, cy: f64) -> Self {
        let display = area(width, height, cx, cy);
        Self::wrap(World::incense(seed.into(), incense_area(display)), display)
    }

    /// 給效能頁用：一開始就有 `count` 縷墨煙。
    pub fn crowded(seed: u32, width: f64, height: f64, cx: f64, cy: f64, count: usize) -> Self {
        let area = area(width, height, cx, cy);
        Self::wrap(World::crowded(seed.into(), area, count), area)
    }

    /// 推進 `dt` 秒，並更新給 JavaScript 讀的資料。
    pub fn step(&mut self, dt: f64) {
        self.world.step(dt);
        self.export();
    }

    #[wasm_bindgen(js_name = setPressing)]
    pub fn set_pressing(&mut self, pressing: bool) {
        self.world.set_pressing(pressing);
    }

    /// 每隔幾秒滋生一縷墨煙。
    #[wasm_bindgen(js_name = spawnInterval)]
    pub fn spawn_interval(&self) -> f64 {
        self.world.spawn_interval()
    }

    #[wasm_bindgen(js_name = setSpawnInterval)]
    pub fn set_spawn_interval(&mut self, seconds: f64) {
        self.world.set_spawn_interval(seconds);
    }

    /// 進入或結束閒置，閒置時墨煙會少一點。
    #[wasm_bindgen(js_name = setResting)]
    pub fn set_resting(&mut self, resting: bool) {
        self.world.set_resting(resting);
    }

    pub fn resize(&mut self, width: f64, height: f64, cx: f64, cy: f64) {
        self.display = area(width, height, cx, cy);
        let scene = if self.world.uses_incense() {
            incense_area(self.display)
        } else {
            self.display
        };
        self.world.set_area(scene);
    }

    /// 卷軸在右側時，把高度 `y` 的待辦化成墨煙。
    #[wasm_bindgen(js_name = releaseTodoFromRight)]
    pub fn release_todo_from_right(&mut self, y: f64) {
        let y = if self.world.uses_incense() {
            y * INCENSE_HEIGHT / self.display.size().1.max(1.0)
        } else {
            y
        };
        self.world.release_todo(Edge::Right, y);
    }

    /// 卷軸在下方時，把橫向位置 `x` 的待辦化成墨煙。
    #[wasm_bindgen(js_name = releaseTodoFromBottom)]
    pub fn release_todo_from_bottom(&mut self, x: f64) {
        let x = if self.world.uses_incense() {
            x * INCENSE_WIDTH / self.display.size().0.max(1.0)
        } else {
            x
        };
        self.world.release_todo(Edge::Bottom, x);
    }

    /// 每縷墨煙 9 個數字：第一個節點是第幾個、節點數、擺動偏移、寬度、消散程度、
    /// 看得見的程度、紅、綠、藍。
    #[wasm_bindgen(js_name = strandsPtr)]
    pub fn strands_ptr(&self) -> *const f32 {
        self.strands.as_ptr()
    }

    #[wasm_bindgen(js_name = strandsLen)]
    pub fn strands_len(&self) -> usize {
        self.strands.len()
    }

    /// 所有節點的座標，依序是 x, y, x, y……
    #[wasm_bindgen(js_name = nodesPtr)]
    pub fn nodes_ptr(&self) -> *const f32 {
        self.nodes.as_ptr()
    }

    #[wasm_bindgen(js_name = nodesLen)]
    pub fn nodes_len(&self) -> usize {
        self.nodes.len()
    }

    #[wasm_bindgen(js_name = collectIncense)]
    pub fn collect_incense(&mut self) {
        self.incense_paint.clear();
        self.world.paint_incense(&mut self.incense_points, |plume| {
            self.incense_paint.push(plume)
        });
    }

    #[wasm_bindgen(js_name = pointPtr)]
    pub fn point_ptr(&self) -> *const f64 {
        self.incense_paint.points.as_ptr()
    }

    #[wasm_bindgen(js_name = lengthsPtr)]
    pub fn lengths_ptr(&self) -> *const u32 {
        self.incense_paint.lengths.as_ptr()
    }

    #[wasm_bindgen(js_name = plumeCount)]
    pub fn plume_count(&self) -> usize {
        self.incense_paint.lengths.len()
    }

    /// 整理成顯示卡用的煙帶，之後用 `ribbonPtr` 和 `ribbonLen` 讀取。
    #[wasm_bindgen(js_name = collectRibbon)]
    pub fn collect_ribbon(&mut self) {
        self.ribbon.clear();
        self.world
            .paint_incense(&mut self.incense_points, |plume| self.ribbon.push(plume));
    }

    #[wasm_bindgen(js_name = ribbonPtr)]
    pub fn ribbon_ptr(&self) -> *const f32 {
        self.ribbon.ptr()
    }

    /// 節點數，每個節點有 `ribbonFields()` 個數字。
    #[wasm_bindgen(js_name = ribbonLen)]
    pub fn ribbon_len(&self) -> usize {
        self.ribbon.len()
    }

    /// 畫面上所有的墨煙，包含待辦化成的。
    pub fn total(&self) -> usize {
        self.world.strands().len()
    }

    /// 畫面上的雜念，不含待辦化成的墨煙。
    pub fn thoughts(&self) -> usize {
        let strands = self.world.strands().iter();
        strands.filter(|strand| !strand.is_from_todo()).count()
    }

    pub fn absorbed(&self) -> usize {
        self.world.absorbed()
    }

    pub fn time(&self) -> f64 {
        self.world.time()
    }

    pub fn gravity(&self) -> f64 {
        self.world.gravity()
    }

    pub fn boost(&self) -> f64 {
        self.world.boost()
    }

    #[wasm_bindgen(js_name = pressTime)]
    pub fn press_time(&self) -> f64 {
        self.world.press_time()
    }

    #[wasm_bindgen(js_name = heartRadius)]
    pub fn heart_radius(&self) -> f64 {
        self.display.heart_radius()
    }
}

// 這裡的函式只給 Rust 用，所以不加 `#[wasm_bindgen]`。
impl InkWorld {
    fn wrap(world: World, display: Area) -> Self {
        let mut wrapped = Self {
            world,
            display,
            strands: Vec::new(),
            nodes: Vec::new(),
            incense_points: Vec::new(),
            incense_paint: PaintBuffer::default(),
            ribbon: RibbonBuffer::default(),
        };
        wrapped.export();
        wrapped
    }

    /// `clear` 只清內容、保留空間，所以數量穩定後不會再要新的記憶體。
    fn export(&mut self) {
        self.strands.clear();
        self.nodes.clear();
        for strand in self.world.strands() {
            if self.world.uses_incense() && !strand.is_from_todo() {
                continue;
            }
            let first_node = self.nodes.len() / 2;
            self.strands.extend(strand_row(strand, first_node));
            for node in strand.nodes() {
                self.nodes.extend([node.x as f32, node.y as f32]);
            }
        }
    }
}

fn strand_row(strand: &Strand, first_node: usize) -> [f32; STRAND_FIELDS] {
    let ink = strand.ink();
    [
        first_node as f32,
        strand.nodes().len() as f32,
        strand.phase() as f32,
        strand.width() as f32,
        strand.dissolve() as f32,
        strand.visibility() as f32,
        ink.0.into(),
        ink.1.into(),
        ink.2.into(),
    ]
}

fn area(width: f64, height: f64, cx: f64, cy: f64) -> Area {
    Area::new(width, height, Node { x: cx, y: cy })
}

fn incense_area(display: Area) -> Area {
    let (width, height) = display.size();
    let center = display.center();
    area(
        INCENSE_WIDTH,
        INCENSE_HEIGHT,
        center.x * INCENSE_WIDTH / width.max(1.0),
        center.y * INCENSE_HEIGHT / height.max(1.0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn world() -> InkWorld {
        InkWorld::new(1, 1000.0, 900.0, 500.0, 450.0)
    }

    /// 照 JavaScript 的讀法從兩塊資料拼回座標，要和核心裡的一樣。
    fn assert_export_matches(ink: &InkWorld) {
        let rows: Vec<_> = ink.strands.chunks(STRAND_FIELDS).collect();
        assert_eq!(rows.len(), ink.world.strands().len());
        let mut nodes_seen = 0;
        for (row, strand) in rows.iter().zip(ink.world.strands()) {
            let (first, count) = (row[0] as usize, row[1] as usize);
            assert_eq!(count, strand.nodes().len());
            for (xy, node) in ink.nodes[first * 2..].chunks(2).zip(strand.nodes()) {
                assert_eq!(xy, [node.x as f32, node.y as f32]);
            }
            assert_eq!(row[5], strand.visibility() as f32);
            nodes_seen += count;
        }
        assert_eq!(ink.nodes.len(), nodes_seen * 2);
    }

    #[test]
    fn exported_data_matches_the_world() {
        let mut ink = world();
        assert_export_matches(&ink);
        for i in 0..600 {
            ink.set_pressing(i > 400);
            ink.step(1.0 / 60.0);
            assert_export_matches(&ink);
        }
    }

    #[test]
    fn todo_smoke_is_not_counted_as_thoughts() {
        let mut ink = world();
        ink.release_todo_from_right(300.0);
        ink.release_todo_from_bottom(300.0);
        assert_eq!(ink.thoughts(), 5);
        assert_eq!(ink.total(), 9);
    }
}
