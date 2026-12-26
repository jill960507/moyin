//! 一縷墨煙：煙頭帶著速度往前飄，後面拖著一串節點。

use std::f64::consts::FRAC_PI_2;

use rand::RngExt;
use rand::rngs::Xoshiro256PlusPlus;

use crate::Area;
use crate::incense::LivePlume;
use crate::tuning::*;

/// 煙身上的一個點，單位是像素。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Node {
    pub x: f64,
    pub y: f64,
}

/// 墨色，依序是紅、綠、藍（0 到 255）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Ink(pub u8, pub u8, pub u8);

/// 這一格的環境，同一格裡每縷墨煙看到的都一樣。
pub(crate) struct Surroundings {
    pub area: Area,
    /// 開場到現在的秒數，氣流會隨它變化。
    pub time: f64,
    /// 墨心引力的強度，0 是放開，1 是完全作用。
    pub gravity: f64,
    /// 按住越久越強的額外引力。
    pub boost: f64,
}

/// 一縷墨煙。
#[derive(Debug, Clone, PartialEq)]
pub struct Strand {
    /// `nodes[0]` 是煙頭，越後面越靠近煙尾。至少有一個節點。
    pub(crate) nodes: Vec<Node>,
    pub(crate) vx: f64,
    pub(crate) vy: f64,
    /// 讓每縷墨煙感受到不同氣流的偏移量（原版的 `seed`）。
    pub(crate) phase: f64,
    pub(crate) max_nodes: usize,
    /// 隔多久長出一個新節點，單位是 1/60 秒。
    pub(crate) node_gap: f64,
    pub(crate) since_node: f64,
    pub(crate) drift_speed: f64,
    /// 浮現程度，從 0 到 1。
    pub(crate) born: f64,
    /// 消散程度，到 1 就消失。
    pub(crate) dissolve: f64,
    /// 閒置時淡掉的程度，到 1 就消失，和收服造成的 `dissolve` 分開算。
    pub(crate) rest_fade: f64,
    pub(crate) width: f64,
    pub(crate) ink: Ink,
    /// 是不是由完成的待辦化成的。
    pub(crate) from_todo: bool,
    pub(crate) incense: Option<Box<LivePlume>>,
}

impl Strand {
    /// 在 `head` 長出一縷新的墨煙，大致往上飄。
    pub(crate) fn new(head: Node, rng: &mut Xoshiro256PlusPlus) -> Self {
        let angle = -FRAC_PI_2 + rng.random_range(-START_ANGLE_SPREAD..START_ANGLE_SPREAD);
        let speed = rng.random_range(START_SPEED);
        Self {
            nodes: vec![head],
            vx: f64::cos(angle) * speed,
            vy: f64::sin(angle) * speed,
            phase: rng.random_range(PHASE),
            max_nodes: rng.random_range(MAX_NODES) as usize,
            node_gap: f64::from(rng.random_range(NODE_GAP)),
            since_node: 0.0,
            drift_speed: rng.random_range(DRIFT_SPEED),
            born: 0.0,
            dissolve: 0.0,
            rest_fade: 0.0,
            width: rng.random_range(WIDTH),
            ink: INKS[rng.random_range(0..INKS.len())],
            from_todo: false,
            incense: None,
        }
    }

    /// 由完成的待辦化成的墨煙：從 `head` 朝 `angle` 飛出，身後已經拖著一串節點。
    /// `(dx, dy)` 是相鄰兩個節點的間隔。
    pub(crate) fn from_todo(
        head: Node,
        angle: f64,
        (dx, dy): (f64, f64),
        rng: &mut Xoshiro256PlusPlus,
    ) -> Self {
        let angle = angle + rng.random_range(-TODO_ANGLE_SPREAD..TODO_ANGLE_SPREAD);
        let speed = rng.random_range(TODO_SPEED);
        Self {
            nodes: (0..TODO_NODES)
                .map(|i| Node {
                    x: head.x + dx * i as f64,
                    y: head.y + dy * i as f64,
                })
                .collect(),
            vx: angle.cos() * speed,
            vy: angle.sin() * speed,
            born: TODO_BORN,
            width: rng.random_range(TODO_WIDTH),
            ink: TODO_INK,
            from_todo: true,
            // 其餘的性質和一般墨煙一樣隨機。
            ..Self::new(head, rng)
        }
    }

    /// 從煙頭到煙尾的節點。
    pub fn nodes(&self) -> &[Node] {
        &self.nodes
    }

    /// 煙頭的位置。
    pub fn head(&self) -> Node {
        self.nodes[0]
    }

    /// 看得見的程度，從 0（看不見）到 1（最濃）。
    pub fn visibility(&self) -> f64 {
        self.born * (1.0 - self.dissolve).max(0.0).powf(FADE_POWER) * (1.0 - self.rest_fade)
    }

    /// 消散程度，從 0 到 1。
    pub fn dissolve(&self) -> f64 {
        self.dissolve.min(1.0)
    }

    /// 每縷墨煙各自的偏移量，畫面用它讓每縷的擺動錯開。
    pub fn phase(&self) -> f64 {
        self.phase
    }

    /// 煙身最寬的地方有多寬，單位是像素。
    pub fn width(&self) -> f64 {
        self.width
    }

    pub fn ink(&self) -> Ink {
        self.ink
    }

    /// 是不是由完成的待辦化成的。
    pub fn is_from_todo(&self) -> bool {
        self.from_todo
    }

    pub(crate) fn is_gone(&self) -> bool {
        self.dissolve >= DISSOLVED
    }

    /// 閒置時淡完了。這不算被收服。
    pub(crate) fn has_faded(&self) -> bool {
        self.rest_fade >= 1.0
    }

    /// 閒置時逐漸淡掉（`fading`），否則逐漸恢復。
    pub(crate) fn rest(&mut self, dt: f64, fading: bool) {
        let change = if fading {
            dt / REST_FADE_SECONDS
        } else {
            -dt / REST_RECOVER_SECONDS
        };
        self.rest_fade = (self.rest_fade + change).clamp(0.0, 1.0);
    }

    /// 推進一格。`dt` 是秒數。
    pub(crate) fn step(&mut self, dt: f64, around: &Surroundings) {
        let frames = dt * FRAMES_PER_SECOND;
        self.born = (self.born + dt / BIRTH_SECONDS).min(1.0);

        let distance = self.move_head(frames, around);
        self.grow_trail(frames);
        self.move_trail(frames, around);

        if around.gravity > NEGLIGIBLE {
            let near_heart = if distance < around.area.heart_radius * ABSORB_RADII {
                DISSOLVE_ABSORBED
            } else {
                0.0
            };
            self.dissolve +=
                dt * around.gravity * (DISSOLVE_BASE + around.boost * DISSOLVE_BOOST + near_heart);
        }
        if self.from_todo {
            self.dissolve += dt * DISSOLVE_TODO;
        }
    }

    /// 移動煙頭，回傳移動前到中心的距離。
    fn move_head(&mut self, frames: f64, around: &Surroundings) -> f64 {
        let Surroundings {
            area,
            time,
            gravity,
            boost,
        } = *around;
        let free = 1.0 - gravity;
        let head = self.head();
        let (ux, uy, distance) = toward_center(head, &area);

        if gravity > NEGLIGIBLE {
            // 一股力拉向中心，另一股和它垂直，合起來就是漩渦。
            let pull = gravity * (HEAD_PULL + boost * HEAD_PULL_BOOST);
            let swirl = gravity
                * HEAD_SWIRL
                * if distance > area.heart_radius * HEAD_SWIRL_NEAR_RADII {
                    1.0
                } else {
                    HEAD_SWIRL_NEAR_FACTOR
                };
            self.vx += (ux * pull - uy * swirl) * frames;
            self.vy += (uy * pull + ux * swirl) * frames;
            let damping = (1.0 - HEAD_DAMPING * gravity * frames).max(0.0);
            self.vx *= damping;
            self.vy *= damping;
        }

        if free > NEGLIGIBLE {
            let angle = flow_angle(head.x, head.y, time, self.phase);
            let target_x = angle.cos() * DRIFT_X * self.drift_speed;
            let target_y = (angle.sin() * DRIFT_Y - DRIFT_RISE) * self.drift_speed;
            let follow = DRIFT_FOLLOW * frames * free;
            self.vx += (target_x - self.vx) * follow;
            self.vy += (target_y - self.vy) * follow;

            // 靠近邊緣或墨心時輕輕推開。
            let push = frames * free;
            if head.x < EDGE_MARGIN {
                self.vx += EDGE_PUSH_LEFT * push;
            }
            if head.x > area.width - EDGE_MARGIN {
                self.vx -= EDGE_PUSH_RIGHT * push;
            }
            if head.y < EDGE_MARGIN_TOP {
                self.vy += EDGE_PUSH_TOP * push;
            }
            if head.y > area.height - EDGE_MARGIN {
                self.vy -= EDGE_PUSH_BOTTOM * push;
            }
            if distance < area.heart_radius * HEART_AVOID_RADII {
                self.vx -= ux * HEART_AVOID_PUSH * push;
                self.vy -= uy * HEART_AVOID_PUSH * push;
            }
        }

        let speed = self.vx.hypot(self.vy);
        let max_speed = MAX_SPEED + gravity * MAX_SPEED_GRAVITY;
        if speed > max_speed {
            self.vx *= max_speed / speed;
            self.vy *= max_speed / speed;
        }
        self.nodes[0] = Node {
            x: head.x + self.vx * frames,
            y: head.y + self.vy * frames,
        };
        distance
    }

    /// 時間到了就在煙頭長出新節點，太長就去掉煙尾。
    fn grow_trail(&mut self, frames: f64) {
        self.since_node += frames;
        if self.since_node >= self.node_gap {
            self.since_node = 0.0;
            self.nodes.insert(0, self.head());
            self.nodes.truncate(self.max_nodes);
        }
    }

    /// 煙頭以外的節點隨氣流擴散，長按時被捲向中心。
    fn move_trail(&mut self, frames: f64, around: &Surroundings) {
        let Surroundings {
            area,
            time,
            gravity,
            boost,
        } = *around;
        let free = 1.0 - gravity;
        let count = self.nodes.len() as f64;

        for (i, node) in self.nodes.iter_mut().enumerate().skip(1) {
            let i = i as f64;
            // 0 在煙頭，接近 1 在煙尾。
            let along = i / count;

            if free > NEGLIGIBLE {
                let angle = flow_angle(
                    node.x * TRAIL_FLOW_SCALE,
                    node.y * TRAIL_FLOW_SCALE,
                    time * TRAIL_FLOW_TIME,
                    self.phase + i * TRAIL_FLOW_PHASE,
                );
                node.x += angle.cos() * TRAIL_DRIFT_X * (TRAIL_DRIFT_HEAD + along) * frames * free;
                node.y += (angle.sin() * TRAIL_DRIFT_Y * (TRAIL_DRIFT_HEAD + along) - TRAIL_RISE)
                    * frames
                    * free;
            }

            if gravity > NEGLIGIBLE {
                let (ux, uy, distance) = toward_center(*node, &area);
                let pull = gravity
                    * (TRAIL_PULL + boost * TRAIL_PULL_BOOST)
                    * (TRAIL_PULL_TAIL + (1.0 - along) * TRAIL_PULL_HEAD);
                let swirl = gravity
                    * (TRAIL_SWIRL + boost * TRAIL_SWIRL_BOOST)
                    * (distance / (area.heart_radius * TRAIL_SWIRL_RADII)).min(1.0);
                node.x += (ux * pull - uy * swirl) * frames;
                node.y += (uy * pull + ux * swirl) * frames;
                if distance < area.heart_radius * TRAIL_SINK_RADII {
                    let sink = (TRAIL_SINK * frames).min(1.0) * distance;
                    node.x += ux * sink;
                    node.y += uy * sink;
                }
            }
        }
    }
}

/// 從 `from` 指向中心的單位向量，以及到中心的距離。
/// 剛好在中心時距離當作 1，避免除以 0 產生 NaN。
fn toward_center(from: Node, area: &Area) -> (f64, f64, f64) {
    let dx = area.center.x - from.x;
    let dy = area.center.y - from.y;
    let distance = dx.hypot(dy);
    let distance = if distance == 0.0 { 1.0 } else { distance };
    (dx / distance, dy / distance, distance)
}

/// 某個位置、某個時間的氣流方向，用幾組正弦波疊出不規則的感覺。
fn flow_angle(x: f64, y: f64, time: f64, phase: f64) -> f64 {
    let wave = |position: f64, [scale, rate, _]: [f64; 3]| position * scale + time * rate;
    (wave(x, FLOW_X) + phase).sin() * FLOW_X[2]
        + (wave(y, FLOW_Y) + phase * FLOW_Y_PHASE).cos() * FLOW_Y[2]
        + wave(x - y, FLOW_DIAGONAL).sin() * FLOW_DIAGONAL[2]
}
