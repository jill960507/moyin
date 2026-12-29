//! 線香煙的自然飄升，依照 `docs/perf/incense-reference.js` 的基準公式。
//! 以煙的年齡取樣，同一段煙的出發時間固定，隨著上升逐漸受到側風並翻捲。

mod motion;

pub(crate) use motion::LivePlume;
pub use motion::{IncensePaintPoint, IncenseScene, IncenseSource};

use crate::Node;

/// 一縷煙在自然飄升時的形狀參數。長度、速度單位為像素與像素／秒。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IncensePlume {
    source: Node,
    phase: f64,
    height: f64,
    speed: f64,
    sample_gap: f64,
    brush_scale: f64,
    orientation: Option<FloatingShape>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct FloatingShape {
    axis: Node,
    bend: f64,
}

impl FloatingShape {
    fn rotate(self, x: f64, y: f64) -> Node {
        Node {
            x: -self.axis.y * x - self.axis.x * y,
            y: self.axis.x * x - self.axis.y * y,
        }
    }
}

/// 煙絲取樣。濃度是局部值，繪製時還可乘上整縷煙的可見度。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IncenseSample {
    pub position: Node,
    pub velocity: Node,
    pub age: f64,
    pub density: f64,
    pub radius: f64,
    pub openness: f64,
    pub fold: f64,
    pub split_offset: f64,
}

// 只存與時間、煙源座標及朝向無關的值。動態座標與速度仍逐步計算。
#[derive(Debug, Clone, Copy, PartialEq)]
struct FixedSample {
    along: f64,
    height: f64,
    age: f64,
    openness: f64,
    open_rate: f64,
    density: f64,
    split: f64,
}

impl IncensePlume {
    /// `phase` 和 `width` 來自該縷煙，`trail_nodes` 決定剛出現時煙能長多高。
    /// 無效的輸入回傳 None，避免將異常的座標或長度送進繪圖緩衝區。
    pub fn new(source: Node, phase: f64, width: f64, trail_nodes: usize) -> Option<Self> {
        if ![source.x, source.y, phase, width]
            .into_iter()
            .all(f64::is_finite)
            || !(0.0..=128.0).contains(&width)
            || trail_nodes < 3
        {
            return None;
        }
        let phase = phase % (std::f64::consts::TAU * 100.0);
        Some(Self {
            source,
            phase,
            height: (172.0 + 0.96 * width + 31.0 * (phase * 3.0).sin())
                * (trail_nodes.min(40) as f64 / 40.0),
            speed: 47.0 + 8.0 * phase.cos(),
            sample_gap: 0.85,
            brush_scale: 1.0,
            orientation: None,
        })
    }

    /// 沿著煙絲逐點取樣，保留約 0.85 像素的垂直間隔。
    pub fn samples(&self, time: f64) -> impl Iterator<Item = IncenseSample> + '_ {
        self.fixed_samples()
            .take(if valid_time(time) { usize::MAX } else { 0 })
            .map(move |fixed| self.sample(time, fixed))
    }

    fn fixed_samples(&self) -> impl ExactSizeIterator<Item = FixedSample> + '_ {
        let count = (self.height / self.sample_gap).ceil() as usize + 1;
        (0..count).map(move |i| self.fixed(i as f64 / (count - 1) as f64))
    }

    fn fixed(&self, along: f64) -> FixedSample {
        let height = self.height * along;
        let opening = ((along - 0.08) / 0.61).clamp(0.0, 1.0);
        let openness = smooth(opening);
        FixedSample {
            along,
            height,
            age: height / self.speed,
            openness,
            open_rate: 6.0 * opening * (1.0 - opening) * (self.speed / self.height) / 0.61,
            density: (0.53 + 0.21 * openness)
                * smooth(along / 0.16)
                * (1.0 - smooth((along - 0.38) / 0.62))
                * (1.0 + 0.45 * (self.brush_scale - 1.0)),
            split: openness * (13.0 + 6.0 * self.phase.cos()),
        }
    }

    fn sample(&self, time: f64, fixed: FixedSample) -> IncenseSample {
        let FixedSample {
            along,
            height,
            age,
            openness,
            open_rate,
            density,
            split,
        } = fixed;
        let phase = self.phase;
        let birth = time - age;
        let wave = (birth * 1.19 + phase).sin() + 0.45 * (birth * 2.16 + 0.7 * phase).sin();
        let bend = birth * 2.54 + phase * 1.7;
        let breeze = if self.orientation.is_some() {
            (birth * 0.55 + phase * 1.31).sin()
        } else {
            crosswind(self.source.x, birth)
        };
        let sway = 29.0 * wave + 16.0 * (birth * 0.68 + phase).sin();
        let (roll_y, roll_x) = bend.sin_cos();
        let roll = 7.0 + 9.0 * (0.73 * birth + phase).sin();
        let mut position = Node {
            x: self.source.x
                + 7.0 * (birth * 0.29 + phase).sin()
                + along * 24.0 * breeze
                + openness * (sway + roll * roll_x),
            y: self.source.y + 5.0 * (birth * 0.31 + phase).cos() - height
                + openness * roll * roll_y,
        };
        // 對同一段煙求速度：出發時間不變，沿煙絲的比例隨著高度增加。
        let along_rate = self.speed / self.height;
        let mut velocity = Node {
            x: along_rate * 24.0 * breeze + open_rate * (sway + roll * roll_x),
            y: -self.speed + open_rate * roll * roll_y,
        };
        if let Some(shape) = self.orientation {
            // 煙身以中段為支點。煙尾有額外彎曲，轉向時仍能舒展。
            let offset = shape.rotate(
                position.x - self.source.x + shape.bend * along * (along - 0.2),
                position.y - self.source.y + self.height * 0.43,
            );
            position.x = self.source.x + offset.x;
            position.y = self.source.y + offset.y;
            velocity = shape.rotate(
                velocity.x + shape.bend * (2.0 * along - 0.2) * along_rate,
                velocity.y,
            );
        }
        let fold = (birth * 1.74 + phase + wave).sin();
        IncenseSample {
            position,
            velocity,
            age,
            density,
            radius: (2.25 + 2.1 * along + openness * (8.0 + 4.5 * fold)) * self.brush_scale,
            openness,
            fold,
            split_offset: split * (bend * 0.68 + wave).sin() * self.brush_scale,
        }
    }
}

fn valid_time(time: f64) -> bool {
    time.abs() <= f64::MAX / 4.0
}

/// 同一時刻的側風只取決於位置，因此相鄰煙源感受到的風接近。
fn crosswind(x: f64, time: f64) -> f64 {
    (time * 0.55 + x * 0.009).sin()
}

fn smooth(value: f64) -> f64 {
    let x = value.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plume() -> IncensePlume {
        IncensePlume::new(Node { x: 90.0, y: 298.0 }, 3.0, 22.0, 42).unwrap()
    }

    #[test]
    fn natural_plume_rises_and_opens_as_it_ages() {
        let plume = plume();
        let points: Vec<_> = plume.samples(4.0).collect();
        let root = points[0];
        let middle = points[points.len() / 2];
        let tip = *points.last().unwrap();
        assert_eq!(root.age, 0.0);
        assert_eq!(root.velocity.y, -plume.speed);
        assert!(root.velocity.x.abs() < plume.speed * 0.25);
        assert_eq!(root.radius, 2.25);
        assert!(root.position.y > middle.position.y && middle.position.y > tip.position.y);
        assert!(root.age < middle.age && middle.age < tip.age);
        assert!(middle.radius > root.radius && tip.openness > middle.openness);
        assert!(middle.density > 0.0 && tip.density == 0.0);
        assert_eq!(points, plume.samples(4.0).collect::<Vec<_>>());
    }

    #[test]
    fn velocity_follows_a_parcel_of_smoke() {
        let plume = plume();
        let time = 8.0;
        let along = 0.48;
        let dt = 0.00001;
        let point = plume.sample(time, plume.fixed(along));
        let later = plume.sample(
            time + dt,
            plume.fixed(along + plume.speed / plume.height * dt),
        );
        for (delta, velocity) in [
            (later.position.x - point.position.x, point.velocity.x),
            (later.position.y - point.position.y, point.velocity.y),
        ] {
            assert!((delta / dt - velocity).abs() < 0.001);
        }
    }

    #[test]
    fn nearby_sources_sample_a_similar_crosswind() {
        for time in [0.0, 1.0, 100.0] {
            assert!((crosswind(140.0, time) - crosswind(141.0, time)).abs() <= 0.009);
        }
    }

    #[test]
    fn long_running_plume_stays_finite() {
        let plume = plume();
        for tick in 0..100_000 {
            let time = tick as f64 / 60.0;
            for point in plume.samples(time) {
                assert!(
                    [
                        point.position.x,
                        point.position.y,
                        point.velocity.x,
                        point.velocity.y,
                        point.age,
                        point.density,
                        point.radius,
                        point.openness,
                        point.fold,
                        point.split_offset,
                    ]
                    .into_iter()
                    .all(f64::is_finite)
                );
            }
        }
        assert_eq!(plume.samples(f64::NAN).count(), 0);
    }
}
