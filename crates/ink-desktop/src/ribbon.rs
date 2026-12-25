//! 把一串點變成有寬度的帶子，中間濃、兩側淡到透明，看起來就像墨在紙上暈開。
//! 寬而淡的部分則是沿著帶子蓋一串圓點。
//!
//! 墨煙的寬度變化照網頁版的 `docs/js/smoke.js`，但網頁版的暈染是把小圖放大，
//! 這裡改由顯示卡補色，做法比較簡單。

use ink_core::Strand;
use macroquad::color::Color;
use macroquad::math::{Vec2, vec2};
use macroquad::models::{Mesh, Vertex};

/// 帶子上的一點：中心位置、寬度和濃淡（0 到 1）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub at: Vec2,
    pub width: f32,
    pub alpha: f32,
}

/// 一縷墨煙的形狀。`time` 讓煙身隨時間微微起伏。節點太少或看不見時回傳 `None`。
pub fn smoke(strand: &Strand, time: f64) -> Option<Vec<Point>> {
    let nodes = strand.nodes();
    let visibility = strand.visibility();
    if nodes.len() < 3 || visibility < 0.01 {
        return None;
    }
    let shrink = 1.0 - strand.dissolve() * 0.45;
    let last = (nodes.len() - 1) as f64;
    let points = nodes.iter().enumerate().map(|(i, node)| {
        let along = i as f64 / last;
        let sway = 1.0 + 0.18 * (time * 1.4 + i as f64 * 0.45 + strand.phase()).sin();
        let width = strand.width() * (0.1 + 0.9 * along.powf(0.75)) * sway * shrink;
        Point {
            at: vec2(node.x as f32, node.y as f32),
            width: width as f32,
            alpha: (visibility * fade_along(along)) as f32,
        }
    });
    Some(points.collect())
}

/// 沿著帶子每隔一小段蓋一個圓點，用來畫寬而淡的暈染。間隔是當地寬度的 `spacing` 倍。
///
/// 不用 [`mesh`] 畫寬的那幾層，是因為急轉彎時寬帶子的兩側會疊成尖刺，圓點就不會。
/// 間隔照走過的距離算，所以煙身縮成一團時也不會越疊越黑。
pub fn stamps(points: &[Point], spacing: f32) -> Vec<Point> {
    let mut stamps = Vec::new();
    let mut walked = f32::INFINITY;
    let mut before = None;
    for point in points {
        walked += before.map_or(0.0, |at| point.at.distance(at));
        before = Some(point.at);
        if walked >= point.width * spacing {
            walked = 0.0;
            stamps.push(*point);
        }
    }
    stamps
}

/// 沿煙身由濃轉淡：煙頭是 1，四成的地方剩 0.7，煙尾是 0。
fn fade_along(along: f64) -> f64 {
    if along < 0.4 {
        1.0 - 0.3 * along / 0.4
    } else {
        0.7 * (1.0 - along) / 0.6
    }
}

/// 把帶子切成三角形。每一點用三個頂點：左側、中央、右側，只有中央有顏色。
/// `width_scale` 和 `alpha_scale` 讓同一條帶子可以疊好幾層。
pub fn mesh(points: &[Point], color: Color, width_scale: f32, alpha_scale: f32) -> Mesh {
    let mut vertices = Vec::with_capacity(points.len() * 3);
    let mut normal = vec2(0.0, -1.0);
    for (i, point) in points.iter().enumerate() {
        // 前後兩點的連線轉 90 度就是帶子的側向。兩點重疊時沿用前一個方向。
        let before = points[i.saturating_sub(1)].at;
        let after = points[(i + 1).min(points.len() - 1)].at;
        normal = (before - after).perp().try_normalize().unwrap_or(normal);
        let side = normal * point.width * width_scale * 0.5;
        let alpha = (point.alpha * alpha_scale).clamp(0.0, 1.0);
        for (at, a) in [
            (point.at + side, 0.0),
            (point.at, alpha),
            (point.at - side, 0.0),
        ] {
            let color = Color { a, ..color };
            vertices.push(Vertex::new(at.x, at.y, 0.0, 0.0, 0.0, color));
        }
    }
    let indices = (1..points.len())
        .flat_map(|i| {
            // a 是前一點的左側頂點，b 是這一點的。
            let (a, b) = ((i as u16 - 1) * 3, i as u16 * 3);
            [
                [a, a + 1, b],
                [a + 1, b + 1, b],
                [a + 1, a + 2, b + 1],
                [a + 2, b + 2, b + 1],
            ]
        })
        .flatten()
        .collect();
    Mesh {
        vertices,
        indices,
        texture: None,
    }
}

#[cfg(test)]
mod tests {
    use ink_core::{Area, Node, World};
    use macroquad::color::BLACK;

    use super::*;

    fn line(points: &[(f32, f32)]) -> Vec<Point> {
        let point = |&(x, y): &(f32, f32)| Point {
            at: vec2(x, y),
            width: 10.0,
            alpha: 1.0,
        };
        points.iter().map(point).collect()
    }

    #[test]
    fn every_strand_becomes_a_valid_mesh() {
        let center = Node { x: 400.0, y: 300.0 };
        let mut world = World::new(5, Area::new(800.0, 600.0, center));
        world.set_pressing(true);
        let mut drawn = 0;
        for _ in 0..600 {
            world.step(1.0 / 60.0);
            for points in world
                .strands()
                .iter()
                .filter_map(|s| smoke(s, world.time()))
            {
                let mesh = mesh(&points, BLACK, 2.6, 0.5);
                let count = mesh.vertices.len();
                assert!(mesh.vertices.iter().all(|v| v.position.is_finite()));
                assert!(mesh.indices.iter().all(|&i| usize::from(i) < count));
                drawn += 1;
            }
        }
        assert!(drawn > 0);
    }

    #[test]
    fn the_ribbon_has_the_asked_width_and_soft_edges() {
        let mesh = mesh(
            &line(&[(0.0, 0.0), (50.0, 0.0), (100.0, 0.0)]),
            BLACK,
            2.0,
            0.5,
        );
        let [left, middle, right] = &mesh.vertices[3..6] else {
            panic!("每一點要有三個頂點");
        };
        assert_eq!(left.position.distance(right.position), 20.0);
        assert_eq!((left.color[3], right.color[3]), (0, 0));
        assert!(middle.color[3] > 0);
    }

    #[test]
    fn stamps_are_spaced_by_distance_not_by_point_count() {
        let far: Vec<_> = (0..=20).map(|i| (i as f32 * 5.0, 0.0)).collect();
        // 寬 10、間隔一半，所以每 5 像素蓋一個。
        assert_eq!(stamps(&line(&far), 0.5).len(), far.len());
        assert_eq!(stamps(&line(&far), 1.0).len(), far.len().div_ceil(2));
        assert_eq!(stamps(&line(&[(5.0, 5.0); 30]), 0.5).len(), 1);
    }

    #[test]
    fn overlapping_points_do_not_break_the_shape() {
        let mesh = mesh(&line(&[(5.0, 5.0); 4]), BLACK, 1.0, 1.0);
        assert!(mesh.vertices.iter().all(|v| v.position.is_finite()));
    }
}
