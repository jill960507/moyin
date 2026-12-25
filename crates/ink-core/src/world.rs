//! 整個墨煙世界：時間、滋生、長按引力，以及所有墨煙。

use rand::rngs::Xoshiro256PlusPlus;
use rand::{RngExt, SeedableRng};

use crate::strand::Surroundings;
use crate::tuning::*;
use crate::{Node, Strand, can_spawn};

/// 墨煙活動的範圍，左上角是 (0, 0)，單位是像素。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Area {
    pub(crate) width: f64,
    pub(crate) height: f64,
    pub(crate) center: Node,
    /// 墨心的半徑。
    pub(crate) heart_radius: f64,
}

impl Area {
    /// `center` 是墨心的位置。墨心半徑由範圍大小決定，和原版一樣。
    ///
    /// # Panics
    ///
    /// 任何一個數字是 NaN 或無限大時會 panic，因為之後所有座標都會跟著壞掉。
    pub fn new(width: f64, height: f64, center: Node) -> Self {
        assert!(
            [width, height, center.x, center.y]
                .iter()
                .all(|v| v.is_finite()),
            "範圍和墨心位置必須是有限的數字"
        );
        Self {
            width,
            height,
            center,
            heart_radius: (width.min(height) * HEART_RADIUS_RATIO)
                .clamp(HEART_RADIUS_MIN, HEART_RADIUS_MAX),
        }
    }

    pub fn center(&self) -> Node {
        self.center
    }

    pub fn heart_radius(&self) -> f64 {
        self.heart_radius
    }
}

/// 整個墨煙世界。同一個 seed、同樣的操作，結果完全一樣。
#[derive(Debug, Clone, PartialEq)]
pub struct World {
    pub(crate) area: Area,
    rng: Xoshiro256PlusPlus,
    pub(crate) strands: Vec<Strand>,
    pub(crate) time: f64,
    pub(crate) since_spawn: f64,
    pressing: bool,
    /// 這次長按持續了幾秒。
    press_time: f64,
    gravity: f64,
    boost: f64,
    absorbed: usize,
}

impl World {
    /// 開場就有五縷已經拖著煙尾的墨煙。
    pub fn new(seed: u64, area: Area) -> Self {
        let mut world = Self {
            area,
            rng: Xoshiro256PlusPlus::seed_from_u64(seed),
            strands: Vec::new(),
            time: 0.0,
            since_spawn: 0.0,
            pressing: false,
            press_time: 0.0,
            gravity: 0.0,
            boost: 0.0,
            absorbed: 0,
        };
        for _ in 0..OPENING_STRANDS {
            world.spawn();
        }
        for _ in 0..WARM_UP_STEPS {
            world.time += WARM_UP_DT;
            world.move_strands(WARM_UP_DT);
        }
        // 預演完再讓它們從淡到濃浮現。
        for strand in &mut world.strands {
            strand.born = OPENING_BORN;
        }
        world
    }

    /// 目前所有的墨煙。
    pub fn strands(&self) -> &[Strand] {
        &self.strands
    }

    /// 到目前為止收服了幾縷墨煙。
    pub fn absorbed(&self) -> usize {
        self.absorbed
    }

    /// 按下（`true`）或放開（`false`）墨心。每一格都用同樣的值呼叫也沒關係。
    pub fn set_pressing(&mut self, pressing: bool) {
        if pressing && !self.pressing {
            self.press_time = 0.0;
        }
        self.pressing = pressing;
    }

    /// 推進 `dt` 秒。負數、NaN 和無限大都當作 0，太大的值會縮到 0.05 秒。
    pub fn step(&mut self, dt: f64) {
        let dt = if dt.is_finite() {
            dt.clamp(0.0, MAX_DT)
        } else {
            0.0
        };
        self.time += dt;
        self.update_gravity(dt);

        // 長按時暫停滋生。
        if !self.pressing {
            self.since_spawn += dt;
        }
        if self.since_spawn >= SPAWN_INTERVAL {
            self.since_spawn = 0.0;
            if can_spawn(self.strands.len()) {
                self.spawn();
            }
        }

        self.move_strands(dt);
        let before = self.strands.len();
        self.strands.retain(|strand| !strand.is_gone());
        self.absorbed += before - self.strands.len();
    }

    /// 引力不會瞬間開關，而是逐漸靠近目標值。
    fn update_gravity(&mut self, dt: f64) {
        if self.pressing {
            self.press_time += dt;
            self.gravity += (1.0 - self.gravity) * (dt * GRAVITY_RISE).min(1.0);
            self.boost = self.press_time.min(BOOST_MAX_SECONDS) * BOOST_PER_SECOND;
        } else {
            self.gravity -= self.gravity * (dt * GRAVITY_FALL).min(1.0);
            self.boost *= (1.0 - dt * BOOST_FALL).max(0.0);
        }
    }

    fn move_strands(&mut self, dt: f64) {
        let around = Surroundings {
            area: self.area,
            time: self.time,
            gravity: self.gravity,
            boost: self.boost,
        };
        for strand in &mut self.strands {
            strand.step(dt, &around);
        }
    }

    /// 在範圍內隨機找個位置長出一縷墨煙，盡量離墨心遠一點，偏向下半部。
    fn spawn(&mut self) {
        let Area {
            width,
            height,
            center,
            heart_radius,
        } = self.area;
        let mut head = center;
        for _ in 0..SPAWN_TRIES {
            head.x = SPAWN_MARGIN
                + self.rng.random_range(0.0..1.0)
                    * (width - SPAWN_MARGIN * 2.0).max(SPAWN_MIN_SPAN);
            let (top, span) = if self.rng.random_bool(SPAWN_LOWER_CHANCE) {
                (
                    height * SPAWN_LOWER_TOP,
                    height * SPAWN_LOWER_SPAN - SPAWN_BOTTOM_MARGIN,
                )
            } else {
                (SPAWN_MARGIN, height * SPAWN_UPPER_SPAN - SPAWN_MARGIN)
            };
            head.y = top + self.rng.random_range(0.0..1.0) * span.max(SPAWN_MIN_SPAN);
            if (head.x - center.x).hypot(head.y - center.y) >= heart_radius * SPAWN_CLEAR_RADII {
                break;
            }
        }
        self.strands.push(Strand::new(head, &mut self.rng));
    }
}
