//! 將線香煙絲整理成煙帶，供顯示卡一段一段畫。
//!
//! 處理器的畫法沿著煙絲每隔約 [`STAMP_GAP`] 蓋一個墨點。煙帶把連續 [`EVERY`] 個取樣點
//! 併成一段，只記錄這一段原本要蓋幾筆、每筆多濃，疊加後的濃度由著色器一次算出。

use ink_core::{IncensePaintPoint, Node};

/// 每個節點佔幾個 `f32`：x、y、法線 x、y、半徑、展開程度、翻捲、分絲偏移、擴散量、
/// 每筆墨量、筆數。最後兩個屬於「這個節點到下一個節點」的那一段。
pub(crate) const RIBBON_FIELDS: usize = 11;
const EVERY: usize = 6;
/// 和 `incense-paint.js` 的 `spacing`、單段長度上限相同，兩種畫法的墨量才會一致。
const STAMP_GAP: f64 = 1.15;
const MAX_INKED_LENGTH: f64 = 1.75;

#[derive(Default)]
pub(crate) struct RibbonBuffer {
    nodes: Vec<f32>,
}

impl RibbonBuffer {
    pub fn clear(&mut self) {
        self.nodes.clear();
    }

    pub fn ptr(&self) -> *const f32 {
        self.nodes.as_ptr()
    }

    pub fn len(&self) -> usize {
        self.nodes.len() / RIBBON_FIELDS
    }

    /// 每縷的最後一個節點沒有墨，所以不會和下一縷連起來。
    pub fn push(&mut self, plume: &[IncensePaintPoint]) {
        let Some(last) = plume.len().checked_sub(1) else {
            return;
        };
        for start in (0..last).step_by(EVERY) {
            let end = (start + EVERY).min(last);
            let (ink, stamps) = stamps_along(&plume[start..=end]);
            self.nodes.extend(node(plume, start, ink, stamps));
        }
        self.nodes.extend(node(plume, last, 0.0, 0.0));
    }
}

/// 這一段平均每筆的墨量，以及總共幾筆。
fn stamps_along(points: &[IncensePaintPoint]) -> (f64, f64) {
    let (mut ink, mut stamps) = (0.0, 0.0);
    for pair in points.windows(2) {
        let (from, to) = (pair[0].sample.position, pair[1].sample.position);
        let length = (to.x - from.x).hypot(to.y - from.y);
        ink += pair[1].sample.density * length.min(MAX_INKED_LENGTH);
        stamps += (length / STAMP_GAP).ceil();
    }
    if stamps > 0.0 {
        (ink / stamps, stamps)
    } else {
        (0.0, 0.0)
    }
}

fn node(plume: &[IncensePaintPoint], i: usize, ink: f64, stamps: f64) -> [f32; RIBBON_FIELDS] {
    let sample = plume[i].sample;
    let normal = normal(
        plume[i.saturating_sub(1)].sample.position,
        plume[(i + 1).min(plume.len() - 1)].sample.position,
    );
    [
        sample.position.x,
        sample.position.y,
        normal.x,
        normal.y,
        sample.radius,
        sample.openness,
        sample.fold,
        sample.split_offset,
        plume[i].spread,
        ink,
        stamps,
    ]
    .map(|value| value as f32)
}

/// 和煙絲方向垂直的單位向量，分絲往這個方向偏移。兩點重疊時沒有方向，回傳零。
fn normal(from: Node, to: Node) -> Node {
    let (dx, dy) = (to.x - from.x, to.y - from.y);
    let length = dx.hypot(dy);
    if length > 0.0 {
        Node {
            x: -dy / length,
            y: dx / length,
        }
    } else {
        Node { x: 0.0, y: 0.0 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ink_core::{Area, World};

    /// 跑一段自然飄動、長按、放開，每一步都檢查所有煙縷。
    fn each_plume(mut check: impl FnMut(&[IncensePaintPoint])) {
        let center = Node { x: 320.0, y: 300.0 };
        let mut world = World::incense(82, Area::new(640.0, 600.0, center));
        let mut scratch = Vec::new();
        for i in 0..360 {
            world.set_pressing((120..200).contains(&i));
            world.step(1.0 / 60.0);
            world.paint_incense(&mut scratch, &mut check);
        }
    }

    fn ribbon(plume: &[IncensePaintPoint]) -> RibbonBuffer {
        let mut ribbon = RibbonBuffer::default();
        ribbon.push(plume);
        ribbon
    }

    #[test]
    fn ribbon_keeps_the_ink_and_the_stamp_count_of_every_plume() {
        let mut seen = 0;
        each_plume(|plume| {
            let (mut ink, mut stamps) = (0.0, 0.0);
            for row in ribbon(plume).nodes.chunks(RIBBON_FIELDS) {
                ink += f64::from(row[9]) * f64::from(row[10]);
                stamps += f64::from(row[10]);
            }
            let (each, expected) = stamps_along(plume);
            assert!((ink - each * expected).abs() < 1e-3);
            assert_eq!(stamps, expected);
            seen += 1;
        });
        assert!(seen > 0);
    }

    #[test]
    fn ribbon_uses_fewer_nodes_and_keeps_both_ends() {
        each_plume(|plume| {
            let ribbon = ribbon(plume);
            let rows: Vec<_> = ribbon.nodes.chunks(RIBBON_FIELDS).collect();
            assert_eq!(ribbon.len(), (plume.len() - 1).div_ceil(EVERY) + 1);
            for (row, point) in [
                (rows[0], &plume[0]),
                (rows[rows.len() - 1], &plume[plume.len() - 1]),
            ] {
                let at = point.sample.position;
                assert_eq!(row[..2], [at.x as f32, at.y as f32]);
            }
            assert!(ribbon.nodes.iter().all(|value| value.is_finite()));
        });
    }

    #[test]
    fn plumes_are_not_joined_to_each_other() {
        let mut both = RibbonBuffer::default();
        each_plume(|plume| {
            both.clear();
            both.push(plume);
            let end = both.len();
            both.push(plume);
            assert_eq!(both.len(), end * 2);
            assert_eq!(both.nodes[(end - 1) * RIBBON_FIELDS..][9..11], [0.0, 0.0]);
        });
    }

    #[test]
    fn overlapping_points_have_no_direction_and_no_ink() {
        let at = Node { x: 3.0, y: 4.0 };
        let normal = normal(at, at);
        assert_eq!((normal.x, normal.y), (0.0, 0.0));
        let mut empty = RibbonBuffer::default();
        empty.push(&[]);
        assert_eq!(empty.len(), 0);
    }
}
