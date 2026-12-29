//! 自然飄升、受到墨心牽引、自由漂浮與收服。

use super::{FloatingShape, IncensePlume, IncenseSample, smooth};
use crate::Node;
use std::sync::Arc;

// 自然飄升與牽引共用唯讀取樣表。移動時只更新 geometry 的座標和朝向。
#[derive(Debug, Clone, PartialEq)]
struct CachedPlume {
    geometry: IncensePlume,
    fixed: Arc<[super::FixedSample]>,
}

impl CachedPlume {
    fn new(geometry: IncensePlume) -> Self {
        Self {
            geometry,
            fixed: geometry.fixed_samples().collect(),
        }
    }

    fn samples(&self, time: f64) -> impl Iterator<Item = IncenseSample> + '_ {
        let fixed = if super::valid_time(time) {
            &self.fixed[..]
        } else {
            &[]
        };
        fixed
            .iter()
            .map(move |&point| self.geometry.sample(time, point))
    }
}

/// 同一時間在基準場景裡最多七縷，包含已離開煙源但尚未收服的煙。
const SOURCES: [(f64, f64); 7] = [
    (90.0, 298.0),
    (240.0, 242.0),
    (410.0, 307.0),
    (542.0, 230.0),
    (152.0, 540.0),
    (341.0, 493.0),
    (520.0, 562.0),
];
const DT: f64 = 1.0 / 60.0;
const CENTER: Node = Node { x: 320.0, y: 300.0 };

/// 由煙霧世界提供的煙源資訊。在同一場景裡，每縷的 phase 是固定的識別值。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IncenseSource {
    pub phase: f64,
    pub width: f64,
    pub trail_nodes: usize,
    pub visibility: f64,
}

impl IncenseSource {
    fn plume(self, at: Node) -> Option<IncensePlume> {
        (self.visibility > 0.01 && self.visibility <= 1.0)
            .then(|| IncensePlume::new(at, self.phase, self.width, self.trail_nodes))
            .flatten()
    }
}

/// 繪製一個煙霧節點所需的資料。釋放後，局部寬度會受回流影響。
pub struct IncensePaintPoint {
    pub sample: IncenseSample,
    pub spread: f64,
}

#[derive(Debug, Clone, PartialEq)]
enum Motion {
    Pulling { seconds: f64, moved: bool },
    Drifting { seconds: f64 },
    Absorbed,
}

impl Motion {
    fn is_absorbed(&self) -> bool {
        matches!(self, Self::Absorbed)
    }
}

#[derive(Debug, Clone, PartialEq)]
struct Parcel {
    shape: IncenseSample,
    position: Node,
    velocity: Node,
    alpha: f64,
    spread: f64,
    release_phase: f64,
    release_cross: f64,
    delay_offset: f64,
    swirl_scale: f64,
}

#[derive(Debug, Clone, PartialEq)]
struct PlumeMotion {
    source: IncenseSource,
    plume: CachedPlume,
    parcels: Vec<Parcel>,
    clock: f64,
    state: Motion,
}

impl PlumeMotion {
    fn new(source: IncenseSource, plume: CachedPlume, time: f64) -> Self {
        let parcels = plume
            .samples(time)
            .zip(plume.fixed.iter())
            .map(|(shape, fixed)| Parcel {
                delay_offset: 0.09 * (1.0 + (source.phase + fixed.along * 3.0).sin()),
                swirl_scale: 0.85 + 0.25 * (source.phase + fixed.along).cos(),
                position: shape.position,
                shape,
                velocity: Node { x: 0.0, y: 0.0 },
                alpha: 1.0,
                spread: 0.0,
                release_phase: 0.0,
                release_cross: 0.0,
            })
            .collect();
        Self {
            source,
            plume,
            parcels,
            clock: time,
            state: Motion::Pulling {
                seconds: 0.0,
                moved: false,
            },
        }
    }

    /// 回傳本步是否剛收服，讓世界只加一次。
    fn pull(&mut self, center: Node, dt: f64) -> bool {
        let (seconds, moved) = match self.state {
            Motion::Pulling { seconds, moved } => (seconds + dt, moved),
            Motion::Drifting { .. } => (dt, true),
            Motion::Absorbed => return false,
        };
        self.clock += dt;
        let phase = self.source.phase;
        let response = 1.0 + 0.17 * (phase * 3.7).sin();
        let follow = 1.0 - (-dt * 8.0).exp();
        let narrow = (-dt * 2.0).exp();
        let mut moved = moved;
        for (parcel, shape) in self.parcels.iter_mut().zip(self.plume.samples(self.clock)) {
            let dx = center.x - parcel.position.x;
            let dy = center.y - parcel.position.y;
            let distance = dx.hypot(dy).max(1.0);
            let delay = distance / 820.0 + parcel.delay_offset;
            let reach = smooth((seconds - delay) / 0.39);
            moved |= reach > 0.08;
            let speed =
                (128.0 + 145.0 / (1.0 + distance / 110.0) + 70.0 * seconds.min(2.0)) * response;
            let swirl = (24.0 + 155.0 * (-distance / 105.0).exp()) * parcel.swirl_scale;
            let force = reach * smooth(distance / 37.0) / distance;
            parcel.velocity.x += ((dx * speed - dy * swirl) * force - parcel.velocity.x) * follow;
            parcel.velocity.y += ((dy * speed + dx * swirl) * force - parcel.velocity.y) * follow;
            let free = 1.0 - reach * 0.85;
            parcel.position.x +=
                parcel.velocity.x * dt + (shape.position.x - parcel.shape.position.x) * free;
            parcel.position.y +=
                parcel.velocity.y * dt + (shape.position.y - parcel.shape.position.y) * free;
            parcel.shape = shape;
            parcel.spread *= narrow;
            parcel.alpha = parcel
                .alpha
                .min(1.0 - reach * (1.0 - smooth((distance - 10.0) / 50.0)));
        }
        let absorbed = self.parcels.iter().all(|parcel| parcel.alpha < 0.001);
        self.state = if absorbed {
            Motion::Absorbed
        } else {
            Motion::Pulling { seconds, moved }
        };
        if absorbed {
            self.parcels = Vec::new();
        }
        absorbed
    }

    fn drift(&mut self, center: Node, time: f64, dt: f64) {
        let phase = self.source.phase;
        let seconds = match self.state {
            Motion::Drifting { seconds } => seconds + dt,
            Motion::Pulling { .. } => {
                for parcel in &mut self.parcels {
                    let Node { x, y } = parcel.position;
                    parcel.release_phase = y * 0.033 + x * 0.012 + phase;
                    parcel.release_cross = x * 0.028 - y * 0.017 + phase * 0.37;
                }
                dt
            }
            Motion::Absorbed => return,
        };
        self.state = Motion::Drifting { seconds };
        let (x, y, weight) = self
            .parcels
            .iter()
            .fold((0.0, 0.0, 0.0), |(x, y, weight), parcel| {
                (
                    x + parcel.position.x * parcel.alpha,
                    y + parcel.position.y * parcel.alpha,
                    weight + parcel.alpha,
                )
            });
        if weight == 0.0 {
            return;
        }
        let (x, y) = (x / weight, y / weight);
        // 靠近邊界時緩慢回流，讓放開的煙可以一直留在場景中。
        let model_air = || Node {
            x: 12.0 * (time * 0.47 + phase).sin()
                + 8.0 * (time * 0.27 + y * 0.012).cos()
                + 23.0 * (smooth((135.0 - x) / 100.0) - smooth((x - 505.0) / 100.0)),
            y: -12.0
                + 7.0 * (time * 0.51 + phase).cos()
                + 6.0 * (x * 0.019 + time * 0.38).sin()
                + 30.0 * smooth((180.0 - y) / 110.0)
                - 18.0 * smooth((y - 460.0) / 100.0),
        };
        let air = if self.plume.geometry.orientation.is_some() {
            let at = Node { x, y };
            skirt_heart(floating_air(at, phase, time), at, center)
        } else {
            model_air()
        };
        let free = smooth(seconds / 0.45);
        let drag = (-dt / 0.085).exp();
        self.clock += dt;
        for (parcel, shape) in self.parcels.iter_mut().zip(self.plume.samples(self.clock)) {
            let sway = 16.0 * (parcel.release_phase + seconds * 1.12).cos()
                + 7.0 * (parcel.release_cross - seconds * 0.79).sin();
            let curl = 8.0 * (parcel.release_cross + seconds * 0.94).sin()
                - 4.0 * (parcel.release_phase - seconds).cos();
            parcel.velocity.x *= drag;
            parcel.velocity.y *= drag;
            parcel.position.x += dt * (parcel.velocity.x + free * (air.x + sway));
            parcel.position.y += dt * (parcel.velocity.y + free * (air.y + curl));
            parcel.spread +=
                (1.3 + 0.6 * (parcel.release_phase + seconds).sin() - parcel.spread) * dt * 2.1;
            parcel.shape = shape;
        }
    }

    fn paint(&self, visibility: f64) -> impl Iterator<Item = IncensePaintPoint> + '_ {
        self.parcels.iter().map(move |parcel| {
            let mut sample = parcel.shape;
            sample.position = parcel.position;
            sample.density *= parcel.alpha * visibility;
            IncensePaintPoint {
                sample,
                spread: parcel.spread,
            }
        })
    }
}

/// 一般墨煙隨氣流漂移，受牽引後才保留逐段位置與速度。
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct LivePlume {
    source: IncenseSource,
    plume: CachedPlume,
    velocity: Node,
    motion: Option<PlumeMotion>,
}

impl LivePlume {
    pub(crate) fn new(at: Node, phase: f64, width: f64) -> Option<Self> {
        let source = IncenseSource {
            phase,
            width,
            trail_nodes: 40,
            visibility: 1.0,
        };
        let mut plume = source.plume(at)?;
        // 正式場景可同時有 42 縷。筆刷會在取樣點之間補點。
        plume.sample_gap = 1.5;
        plume.brush_scale = 1.0 + 0.62 * smooth(((phase * 1.73).sin() - 0.25) / 0.75);
        plume.orientation = Some(floating_shape(phase, 0.0));
        Some(Self {
            source,
            plume: CachedPlume::new(plume),
            velocity: Node { x: 0.0, y: 0.0 },
            motion: None,
        })
    }

    fn float(&mut self, time: f64, dt: f64, clear_heart: bool, center: Node) {
        let phase = self.source.phase;
        let at = self.plume.geometry.source;
        let mut air = floating_air(at, phase, time);
        if clear_heart {
            air = skirt_heart(air, at, center);
        }
        let follow = 1.0 - (-dt * 2.2).exp();
        self.velocity.x += (air.x - self.velocity.x) * follow;
        self.velocity.y += (air.y - self.velocity.y) * follow;
        self.plume.geometry.source.x += self.velocity.x * dt;
        self.plume.geometry.source.y += self.velocity.y * dt;
        self.plume.geometry.orientation = Some(floating_shape(phase, time));
    }

    pub(crate) fn step(&mut self, time: f64, center: Node, dt: f64, held: bool) -> bool {
        if dt == 0.0 {
            return false;
        }
        let before = self.plume.geometry;
        self.float(time, dt, !held, center);
        if held {
            let motion = self.motion.get_or_insert_with(|| {
                let start = CachedPlume {
                    geometry: before,
                    fixed: self.plume.fixed.clone(),
                };
                PlumeMotion::new(self.source, start, time - dt)
            });
            // pull 會依各段被拉動的程度，逐漸減少來自原曲線的位移。
            motion.plume.geometry = self.plume.geometry;
            return motion.pull(center, dt);
        }
        if self
            .motion
            .as_ref()
            .is_some_and(|motion| matches!(motion.state, Motion::Pulling { moved: false, .. }))
        {
            self.motion = None;
        }
        if let Some(motion) = &mut self.motion {
            motion.plume.geometry = self.plume.geometry;
            motion.drift(center, time, dt);
        }
        false
    }

    pub(crate) fn paint(&self, time: f64, visibility: f64, points: &mut Vec<IncensePaintPoint>) {
        points.clear();
        if let Some(motion) = &self.motion {
            points.extend(motion.paint(visibility));
        } else {
            points.extend(self.plume.samples(time).map(|mut sample| {
                sample.density *= visibility;
                IncensePaintPoint {
                    sample,
                    spread: 0.0,
                }
            }));
        }
    }
}

fn floating_heading(phase: f64, time: f64) -> (f64, f64) {
    // 每縷有自己的初始方位、轉向速度與擺幅。
    let turn = 0.24 * (phase * 0.79).sin();
    let heading = phase * 2.4
        + time * turn
        + 1.1 * (time * (0.41 + 0.16 * phase.cos()) + phase * 1.63).sin()
        + 0.32 * (time * 0.83 + phase * 0.91).sin();
    heading.sin_cos()
}

fn floating_air(at: Node, phase: f64, time: f64) -> Node {
    let (y, x) = floating_heading(phase, time);
    let speed = 31.0 + 11.0 * (time * 0.66 + phase * 1.23).sin();
    Node {
        x: x * speed + 52.0 * (smooth((130.0 - at.x) / 102.0) - smooth((at.x - 510.0) / 102.0)),
        y: y * speed + 52.0 * (smooth((135.0 - at.y) / 102.0) - smooth((at.y - 465.0) / 102.0)),
    }
}

fn skirt_heart(air: Node, at: Node, center: Node) -> Node {
    // 平時減慢朝墨心前進的速度，保留沿圓周的分量。
    let x = at.x - center.x;
    let y = at.y - center.y;
    let distance = x.hypot(y);
    let strength = smooth((149.0 - distance) / 90.0);
    let nx = x / distance.max(1.0);
    let ny = y / distance.max(1.0);
    let inward = (air.x * nx + air.y * ny).min(0.0);
    let push = strength * (34.0 - inward);
    Node {
        x: air.x + nx * push,
        y: air.y + ny * push,
    }
}

fn floating_shape(phase: f64, time: f64) -> FloatingShape {
    let (y, x) = floating_heading(phase, time - 0.45);
    FloatingShape {
        axis: Node { x, y },
        bend: 35.0 * (time * 0.47 + phase * 1.37).sin(),
    }
}

/// 640 × 600 基準場景的線香煙運動。每次推進固定 1/60 秒。
#[derive(Default)]
pub struct IncenseScene {
    origins: [Option<f64>; SOURCES.len()],
    cached: [Option<CachedPlume>; SOURCES.len()],
    plumes: Vec<PlumeMotion>,
    paint: Vec<IncensePaintPoint>,
    absorbed: usize,
}

impl IncenseScene {
    pub fn absorbed(&self) -> usize {
        self.absorbed
    }

    fn plume(&mut self, source: IncenseSource) -> Option<CachedPlume> {
        let phase = source.phase;
        let slot = self
            .origins
            .iter()
            .position(|&id| id == Some(phase))
            .or_else(|| self.origins.iter().position(Option::is_none))?;
        self.origins[slot] = Some(phase);
        let (x, y) = SOURCES[slot];
        let geometry = source.plume(Node {
            x: x + 24.0 * phase.sin(),
            y: y + 21.0 * phase.cos(),
        })?;
        let cached = &mut self.cached[slot];
        if cached.as_ref().is_none_or(|p| p.geometry != geometry) {
            *cached = Some(CachedPlume::new(geometry));
        }
        cached.clone()
    }

    fn available(&self) -> usize {
        SOURCES.len().saturating_sub(
            self.plumes
                .iter()
                .filter(|p| !p.state.is_absorbed())
                .count(),
        )
    }

    pub fn step(&mut self, sources: &[IncenseSource], time: f64, held: bool) {
        if !time.is_finite() || time.abs() > f64::MAX / 8.0 {
            return;
        }
        let live = |phase| sources.iter().any(|source| source.phase == phase);
        for (origin, cached) in self.origins.iter_mut().zip(&mut self.cached) {
            if origin.is_some_and(|phase| !live(phase)) {
                *origin = None;
                *cached = None;
            }
        }
        self.plumes
            .retain(|plume| !plume.state.is_absorbed() || live(plume.source.phase));
        if held {
            let slots = self.available();
            let mut candidates = 0;
            for &source in sources {
                if candidates == slots {
                    break;
                }
                if self.plumes.iter().any(|p| p.source.phase == source.phase) {
                    continue;
                }
                candidates += 1;
                if source.trail_nodes < 3 || !source.phase.is_finite() || source.visibility <= 0.01
                {
                    continue;
                }
                if let Some(plume) = self.plume(source) {
                    self.plumes.push(PlumeMotion::new(source, plume, time - DT));
                }
            }
            for plume in &mut self.plumes {
                self.absorbed += usize::from(plume.pull(CENTER, DT));
            }
        } else {
            // 極短的點按還沒牽動任何一段煙，可以直接沿原本的途徑飄升。
            self.plumes
                .retain(|plume| !matches!(plume.state, Motion::Pulling { moved: false, .. }));
            for plume in &mut self.plumes {
                plume.drift(CENTER, time, DT);
            }
        }
    }

    /// 逐縷輸出可見的煙絲，重用緩衝區且保留基準的疊墨順序。
    pub fn paint(
        &mut self,
        sources: &[IncenseSource],
        time: f64,
        mut draw: impl FnMut(&[IncensePaintPoint]),
    ) {
        let slots = self.available();
        let mut candidates = 0;
        for &source in sources {
            if candidates == slots {
                break;
            }
            if self.plumes.iter().any(|p| p.source.phase == source.phase) {
                continue;
            }
            candidates += 1;
            if source.trail_nodes < 3 || !source.phase.is_finite() || source.visibility <= 0.01 {
                continue;
            }
            if let Some(plume) = self.plume(source) {
                self.paint.clear();
                self.paint.extend(plume.samples(time).map(|mut sample| {
                    sample.density *= source.visibility;
                    IncensePaintPoint {
                        sample,
                        spread: 0.0,
                    }
                }));
                draw(&self.paint);
            }
        }
        for plume in self
            .plumes
            .iter()
            .filter(|plume| !plume.state.is_absorbed())
        {
            self.paint.clear();
            self.paint.extend(plume.paint(plume.source.visibility));
            draw(&self.paint);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_follows_geometry_and_source_lifetime() {
        let mut scene = IncenseScene::default();
        let mut source = IncenseSource {
            phase: 3.0,
            width: 22.0,
            trail_nodes: 12,
            visibility: 1.0,
        };
        let first = scene.plume(source).unwrap();
        source.visibility = 0.4;
        assert!(Arc::ptr_eq(
            &first.fixed,
            &scene.plume(source).unwrap().fixed
        ));
        source.width += 1.0;
        let wider = scene.plume(source).unwrap();
        assert!(!Arc::ptr_eq(&first.fixed, &wider.fixed));
        source.trail_nodes = 40;
        let taller = scene.plume(source).unwrap();
        assert!(taller.fixed.len() > wider.fixed.len());
        scene.step(&[], DT, false);
        assert!(scene.cached.iter().all(Option::is_none));
        assert!(!Arc::ptr_eq(
            &taller.fixed,
            &scene.plume(source).unwrap().fixed
        ));
    }

    #[test]
    fn moving_plume_reuses_only_static_values() {
        let mut live = LivePlume::new(CENTER, 2.0, 18.0).unwrap();
        let initial = live.plume.fixed.clone();
        for step in 1..=240 {
            let t = step as f64 * DT;
            live.step(t, CENTER, DT, step % 60 < 15);
            assert!(Arc::ptr_eq(&initial, &live.plume.fixed));
            assert!(live.plume.samples(t).eq(live.plume.geometry.samples(t)));
            if let Some(motion) = &live.motion {
                assert!(Arc::ptr_eq(&initial, &motion.plume.fixed));
            }
        }
        assert_eq!(live.plume.samples(f64::NAN).count(), 0);
    }

    #[test]
    fn nearby_live_plumes_can_have_opposing_shapes_and_velocities() {
        let mut a = LivePlume::new(Node { x: 315.0, y: 452.0 }, 0.2, 24.0).unwrap();
        let mut b = LivePlume::new(Node { x: 325.0, y: 452.0 }, 1.1, 24.0).unwrap();
        for frame in 1..=24 {
            let time = frame as f64 * DT;
            a.step(time, CENTER, DT, false);
            b.step(time, CENTER, DT, false);
        }
        assert!(a.velocity.x > 8.0 && a.velocity.y > 8.0);
        assert!(b.velocity.x < -8.0 && b.velocity.y < -8.0);

        let mut points = Vec::new();
        let mut direction = |plume: &LivePlume| {
            plume.paint(24.0 * DT, 1.0, &mut points);
            let start = points[0].sample.position;
            let middle = points[points.len() * 2 / 3].sample.position;
            Node {
                x: middle.x - start.x,
                y: middle.y - start.y,
            }
        };
        let a = direction(&a);
        let b = direction(&b);
        assert!(a.x > 25.0 && a.y > 25.0);
        assert!(b.x < -25.0 && b.y < -25.0);
    }

    #[test]
    fn smoke_near_the_heart_keeps_its_sideways_motion() {
        let air = Node { x: -32.0, y: 18.0 };
        let nearby = Node {
            x: CENTER.x + 62.0,
            y: CENTER.y,
        };
        let steered = skirt_heart(air, nearby, CENTER);
        assert!(steered.x > 0.0);
        assert_eq!(steered.y, air.y);
        assert_eq!(skirt_heart(air, Node { x: 540.0, y: 300.0 }, CENTER), air);
    }

    #[test]
    fn live_plume_floats_and_keeps_moving_during_a_brief_press() {
        let start = Node { x: 320.0, y: 420.0 };
        let mut plume = LivePlume::new(start, 2.5, 24.0).unwrap();
        let mut directions = [false; 4];
        let mut farthest = 0.0_f64;
        for frame in 1..=3600 {
            let previous = plume.plume.geometry.source;
            plume.step(frame as f64 * DT, CENTER, DT, false);
            let at = plume.plume.geometry.source;
            directions[0] |= at.x < previous.x - 0.1;
            directions[1] |= at.x > previous.x + 0.1;
            directions[2] |= at.y < previous.y - 0.1;
            directions[3] |= at.y > previous.y + 0.1;
            farthest = farthest.max((at.x - start.x).hypot(at.y - start.y));
            assert!((0.0..640.0).contains(&at.x) && (100.0..600.0).contains(&at.y));
        }
        assert!(directions.into_iter().all(|moves| moves));
        assert!(farthest > 60.0);

        let mut points = Vec::new();
        plume.step(3601.0 * DT, CENTER, DT, true);
        plume.paint(3601.0 * DT, 1.0, &mut points);
        let before = points[0].sample.position;
        plume.step(3602.0 * DT, CENTER, DT, false);
        plume.paint(3602.0 * DT, 1.0, &mut points);
        let after = points[0].sample.position;
        assert!(plume.motion.is_none());
        assert!((before.x - after.x).hypot(before.y - after.y) < 2.0);
    }

    const SOURCE: IncenseSource = IncenseSource {
        phase: 0.0,
        width: 24.0,
        trail_nodes: 44,
        visibility: 1.0,
    };

    fn points(scene: &mut IncenseScene, time: f64) -> Vec<IncenseSample> {
        let mut points = Vec::new();
        scene.paint(&[SOURCE], time, |plume| {
            points.extend(plume.iter().map(|point| point.sample));
        });
        points
    }

    #[test]
    fn a_near_parcel_is_pulled_before_a_far_one() {
        let mut scene = IncenseScene::default();
        for frame in 1..=26 {
            scene.step(&[SOURCE], frame as f64 * DT, true);
        }
        let parcels = &scene.plumes[0].parcels;
        assert!(parcels.first().unwrap().velocity.x > 1.0);
        assert!(parcels.last().unwrap().velocity.x < 1.0);
        assert_eq!(scene.absorbed(), 0);
    }

    #[test]
    fn release_and_second_press_follow_the_same_smoke() {
        let mut scene = IncenseScene::default();
        for frame in 1..=61 {
            scene.step(&[SOURCE], frame as f64 * DT, true);
        }
        let before = points(&mut scene, 61.0 * DT);
        scene.step(&[SOURCE], 62.0 * DT, false);
        let after = points(&mut scene, 62.0 * DT);
        assert_eq!(before.len(), after.len());
        assert!(before.iter().zip(&after).all(|(a, b)| {
            let dx = a.position.x - b.position.x;
            let dy = a.position.y - b.position.y;
            dx.hypot(dy) < 10.0
        }));
        let alpha: Vec<_> = scene.plumes[0]
            .parcels
            .iter()
            .map(|parcel| parcel.alpha)
            .collect();
        for frame in 63..=1862 {
            scene.step(&[SOURCE], frame as f64 * DT, false);
        }
        let after_drift = points(&mut scene, 1862.0 * DT);
        assert_ne!(after, after_drift);
        assert_eq!(before.len(), after_drift.len());
        assert_eq!(scene.absorbed(), 0);
        assert!(
            scene.plumes[0]
                .parcels
                .iter()
                .zip(alpha)
                .all(|(p, a)| p.alpha == a)
        );
        scene.step(&[SOURCE], 1863.0 * DT, true);
        let resumed = points(&mut scene, 1863.0 * DT);
        assert!(
            after_drift
                .iter()
                .zip(&resumed)
                .all(
                    |(a, b)| (a.position.x - b.position.x).hypot(a.position.y - b.position.y)
                        < 10.0
                )
        );
        assert_ne!(resumed, points(&mut IncenseScene::default(), 1863.0 * DT));

        for frame in 1864..=2300 {
            scene.step(&[SOURCE], frame as f64 * DT, true);
        }
        assert_eq!(scene.absorbed(), 1);
        assert!(points(&mut scene, 2300.0 * DT).is_empty());
        scene.step(&[SOURCE], 2301.0 * DT, false);
        assert!(points(&mut scene, 2301.0 * DT).is_empty());
        assert_eq!(scene.absorbed(), 1);
    }

    #[test]
    fn repeated_presses_and_releases_are_deterministic_and_finite() {
        let run = || {
            let mut scene = IncenseScene::default();
            for frame in 0..(100 * 74) {
                scene.step(&[SOURCE], frame as f64 * DT, frame % 74 < 46);
                assert!(
                    scene
                        .plumes
                        .iter()
                        .flat_map(|plume| &plume.parcels)
                        .all(|parcel| {
                            [
                                parcel.position.x,
                                parcel.position.y,
                                parcel.velocity.x,
                                parcel.velocity.y,
                                parcel.spread,
                                parcel.alpha,
                            ]
                            .into_iter()
                            .all(f64::is_finite)
                        })
                );
            }
            (scene.absorbed(), points(&mut scene, 2800.0 * DT))
        };
        assert_eq!(run(), run());
    }

    #[test]
    fn brief_click_does_not_detach_the_incense() {
        let mut scene = IncenseScene::default();
        scene.step(&[SOURCE], DT, true);
        scene.step(&[SOURCE], 2.0 * DT, false);
        assert!(scene.plumes.is_empty());
        assert_eq!(
            points(&mut scene, 2.0 * DT),
            points(&mut IncenseScene::default(), 2.0 * DT)
        );
    }
}
