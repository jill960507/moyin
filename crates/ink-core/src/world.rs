//! 整個墨煙世界：時間、滋生、長按引力，以及所有墨煙。

use rand::rngs::Xoshiro256PlusPlus;
use rand::{RngExt, SeedableRng};

use crate::incense::{IncensePaintPoint, LivePlume};
use crate::strand::Surroundings;
use crate::tuning::*;
use crate::{Node, Strand};

pub const INCENSE_WIDTH: f64 = 640.0;
pub const INCENSE_HEIGHT: f64 = 600.0;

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

    pub fn size(&self) -> (f64, f64) {
        (self.width, self.height)
    }

    pub fn heart_radius(&self) -> f64 {
        self.heart_radius
    }

    /// 把顯示區的墨心換算到共用的線香煙場景，讓縮放視窗時保留已有的煙絲位置。
    pub fn incense_scene(self) -> Self {
        Self::new(
            INCENSE_WIDTH,
            INCENSE_HEIGHT,
            Node {
                x: self.center.x * INCENSE_WIDTH / self.width.max(1.0),
                y: self.center.y * INCENSE_HEIGHT / self.height.max(1.0),
            },
        )
    }
}

/// 待辦卷軸在墨煙範圍的哪一側，待辦化成的墨煙就從那一側飄進來。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Edge {
    Right,
    Bottom,
}

/// 整個墨煙世界。同一個 seed、同樣的操作，結果完全一樣。
#[derive(Debug, Clone, PartialEq)]
pub struct World {
    pub(crate) area: Area,
    rng: Xoshiro256PlusPlus,
    /// 有這麼多縷墨煙時就不再滋生。
    limit: usize,
    pub(crate) strands: Vec<Strand>,
    pub(crate) time: f64,
    pub(crate) since_spawn: f64,
    /// 每隔幾秒滋生一縷墨煙。
    spawn_interval: f64,
    pressing: bool,
    /// 沒有人在操作，墨煙少一點以省電。
    resting: bool,
    /// 這次長按持續了幾秒。
    press_time: f64,
    gravity: f64,
    boost: f64,
    absorbed: usize,
    incense: bool,
}

impl World {
    /// 開場就有五縷已經拖著煙尾的墨煙。
    pub fn new(seed: u64, area: Area) -> Self {
        Self::opening(seed, area, false)
    }

    /// 用線香煙的自然飄升與逐段牽引。場景座標為 640 × 600。
    pub fn incense(seed: u64, area: Area) -> Self {
        Self::opening(seed, area, true)
    }

    fn opening(seed: u64, area: Area, incense: bool) -> Self {
        let warm_up = if incense { 0 } else { WARM_UP_STEPS };
        let mut world = Self::with_strands(seed, area, OPENING_STRANDS, warm_up, incense);
        // 預演完再讓它們從淡到濃浮現。
        for strand in &mut world.strands {
            strand.born = OPENING_BORN;
        }
        world
    }

    /// 給效能測試用：一開始就有 `count` 縷長到最長的墨煙，上限也改成 `count`。
    pub fn crowded(seed: u64, area: Area, count: usize) -> Self {
        let mut world = Self::with_strands(seed, area, count, CROWDED_WARM_UP_STEPS, false);
        world.limit = count;
        world
    }

    /// 放進 `count` 縷墨煙，再預演 `warm_up` 格讓它們長出煙尾。
    fn with_strands(seed: u64, area: Area, count: usize, warm_up: usize, incense: bool) -> Self {
        let mut world = Self {
            area,
            rng: Xoshiro256PlusPlus::seed_from_u64(seed),
            limit: MAX_STRANDS,
            strands: Vec::new(),
            time: 0.0,
            since_spawn: 0.0,
            spawn_interval: SPAWN_INTERVAL,
            pressing: false,
            resting: false,
            press_time: 0.0,
            gravity: 0.0,
            boost: 0.0,
            absorbed: 0,
            incense,
        };
        for _ in 0..count {
            world.spawn();
        }
        for _ in 0..warm_up {
            world.time += WARM_UP_DT;
            world.move_strands(WARM_UP_DT);
        }
        world
    }

    /// 目前所有的墨煙。
    pub fn strands(&self) -> &[Strand] {
        &self.strands
    }

    pub fn uses_incense(&self) -> bool {
        self.incense
    }

    /// 每縷寫進同一個取樣緩衝區，由繪圖端在覆寫前讀取。
    pub fn paint_incense(
        &self,
        points: &mut Vec<IncensePaintPoint>,
        mut draw: impl FnMut(&[IncensePaintPoint]),
    ) {
        for strand in &self.strands {
            let visibility = strand.visibility();
            if let Some(incense) = &strand.incense
                && visibility > 0.01
            {
                incense.paint(self.time, visibility, points);
                draw(points);
            }
        }
    }

    pub fn area(&self) -> Area {
        self.area
    }

    /// 視窗大小改變時換成新的範圍，墨煙留在原本的位置。
    pub fn set_area(&mut self, area: Area) {
        self.area = area;
    }

    /// 開場到現在的秒數。
    pub fn time(&self) -> f64 {
        self.time
    }

    /// 墨心引力的強度，0 是放開，1 是完全作用。
    pub fn gravity(&self) -> f64 {
        self.gravity
    }

    /// 按住越久越強的額外引力。
    pub fn boost(&self) -> f64 {
        self.boost
    }

    /// 最近一次長按持續了幾秒，放開後停在最後的值。
    pub fn press_time(&self) -> f64 {
        self.press_time
    }

    /// 到目前為止收服了幾縷墨煙，不含待辦化成的。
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

    /// 每隔幾秒滋生一縷墨煙。
    pub fn spawn_interval(&self) -> f64 {
        self.spawn_interval
    }

    /// 改變滋生間隔，已經等了多久會保留。超出 0.5 到 10 秒會縮進範圍，NaN 則不改變。
    pub fn set_spawn_interval(&mut self, seconds: f64) {
        if !seconds.is_nan() {
            self.spawn_interval =
                seconds.clamp(*SPAWN_INTERVAL_RANGE.start(), *SPAWN_INTERVAL_RANGE.end());
        }
    }

    /// 進入（`true`）或結束（`false`）閒置。閒置時多出來的墨煙會慢慢淡掉，
    /// 只留 [`RESTING_STRANDS`] 縷；結束後照平常的速度再滋生回來。
    pub fn set_resting(&mut self, resting: bool) {
        self.resting = resting;
    }

    /// 長按就是在操作，不算閒置。
    fn is_resting(&self) -> bool {
        self.resting && !self.pressing
    }

    /// 現在有這麼多縷墨煙時就不再滋生。
    fn current_limit(&self) -> usize {
        if self.is_resting() {
            self.limit.min(RESTING_STRANDS)
        } else {
            self.limit
        }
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
        if self.since_spawn >= self.spawn_interval {
            self.since_spawn = 0.0;
            if self.strands.len() < self.current_limit() {
                self.spawn();
            }
        }

        self.move_strands(dt);
        self.fade_extra_strands(dt);
        let absorbed = &mut self.absorbed;
        self.strands.retain(|strand| {
            if strand.is_gone() && !strand.is_from_todo() {
                *absorbed += 1;
            }
            !strand.is_gone() && !strand.has_faded()
        });
    }

    /// 一件完成的待辦化成兩縷墨煙，從 `edge` 那一側飄向墨心。
    /// `along` 是待辦沿著那一側的位置：右側是 y，下側是 x。
    ///
    /// 和原版一樣不受 [`MAX_STRANDS`] 限制，否則畫面滿的時候完成的待辦就不會化煙。
    /// 它們幾秒內會自己消散，不會越積越多。
    pub fn release_todo(&mut self, edge: Edge, along: f64) {
        let Area {
            width,
            height,
            center,
            ..
        } = self.area;
        let slant = self.rng.random_range(-TODO_NODE_SLANT..TODO_NODE_SLANT);
        // `max` 再 `min`：範圍太小時 `clamp` 會 panic，這樣寫不會；NaN 也會變成有限的數字。
        let keep_inside = |v: f64, length: f64| v.max(TODO_MARGIN).min(length - TODO_MARGIN);
        let (head, spacing) = match edge {
            Edge::Right => (
                Node {
                    x: width - TODO_INSET,
                    y: keep_inside(along, height),
                },
                (TODO_NODE_SPACING, slant),
            ),
            Edge::Bottom => (
                Node {
                    x: keep_inside(along, width),
                    y: height - TODO_INSET,
                },
                (slant, TODO_NODE_SPACING),
            ),
        };
        let angle = (center.y - head.y).atan2(center.x - head.x);
        for i in 0..TODO_STRANDS {
            let scatter = if i == 0 {
                0.0
            } else {
                self.rng.random_range(-TODO_SCATTER..TODO_SCATTER)
            };
            let head = Node {
                y: head.y + scatter,
                ..head
            };
            self.strands
                .push(Strand::from_todo(head, angle, spacing, &mut self.rng));
        }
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

    /// 閒置時從最早的墨煙開始淡掉，一次幾縷，直到剩下的不超過上限。
    /// 待辦化成的墨煙自己會消散，所以不算在內。
    fn fade_extra_strands(&mut self, dt: f64) {
        let resting = self.is_resting();
        let limit = self.current_limit();
        let thoughts = self.strands.iter_mut().filter(|s| !s.is_from_todo());
        let mut thoughts: Vec<_> = thoughts.collect();
        let extra = if resting {
            thoughts
                .len()
                .saturating_sub(limit)
                .min(REST_FADING_AT_ONCE)
        } else {
            0
        };
        for (i, strand) in thoughts.iter_mut().enumerate() {
            strand.rest(dt, i < extra);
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
            if let Some(incense) = &mut strand.incense {
                strand.born = (strand.born + dt / BIRTH_SECONDS).min(1.0);
                if incense.step(self.time, self.area.center, dt, self.pressing) {
                    strand.dissolve = DISSOLVED;
                }
            } else {
                strand.step(dt, &around);
            }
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
        let left = if self.incense {
            width * 0.22
        } else {
            SPAWN_MARGIN
        };
        for _ in 0..SPAWN_TRIES {
            head.x = left
                + self.rng.random_range(0.0..1.0)
                    * (width - left - SPAWN_MARGIN).max(SPAWN_MIN_SPAN);
            let (top, span) = if self.rng.random_bool(SPAWN_LOWER_CHANCE) {
                (
                    height * SPAWN_LOWER_TOP,
                    height * SPAWN_LOWER_SPAN - SPAWN_BOTTOM_MARGIN,
                )
            } else {
                // 線香煙從下往上長，源頭稍微離開上緣才有空間翻捲。
                let top = if self.incense {
                    height * 0.28
                } else {
                    SPAWN_MARGIN
                };
                (top, height * SPAWN_UPPER_SPAN - top)
            };
            head.y = top + self.rng.random_range(0.0..1.0) * span.max(SPAWN_MIN_SPAN);
            if (head.x - center.x).hypot(head.y - center.y) >= heart_radius * SPAWN_CLEAR_RADII {
                break;
            }
        }
        let mut strand = Strand::new(head, &mut self.rng);
        if self.incense {
            strand.incense = LivePlume::new(head, strand.phase, strand.width).map(Box::new);
        }
        self.strands.push(strand);
    }
}
