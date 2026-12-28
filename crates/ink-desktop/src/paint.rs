//! 把整個畫面畫出來。只讀取狀態來畫，不改變墨煙和待辦。

use std::f32::consts::{FRAC_PI_2, PI, TAU};

use ink_core::{Area, World};
use macroquad::prelude::*;

use crate::desk::Desk;
use crate::incense_paint::IncensePainter;
use crate::layout::{CHECK_WIDTH, DELETE_WIDTH, LINE_HEIGHT, Layout, ROW_FONT, Row};
use crate::ribbon::{self, Point};
use crate::{HOLD_CLEAR, store::TodoStore};

// 顏色照網頁版的 `docs/style.css`。
const PAPER: Color = Color::from_hex(0xf5f2eb);
const INK: Color = Color::from_hex(0x1c1a18);
const FADED_INK: Color = Color::from_hex(0x7a6f62);
const VERMILION: Color = Color::from_hex(0xa8321f);
const SCROLL_PAPER: Color = Color::from_hex(0xefe6d1);
const ROD: Color = Color::from_hex(0x3b2b1c);
const GOLD: Color = Color::from_hex(0xc9a35c);
/// 和後端同步時，筆數旁邊的小綠點。
const SYNCED: Color = Color::from_hex(0x55755a);
const SEAL_TEXT: Color = Color::from_hex(0xf6e9dc);

/// 墨煙的暈染，依序是淡霧和淡墨：[寬度倍數, 每個圓點的濃度]。
const SMOKE_WASHES: [[f32; 2]; 2] = [[3.4, 0.06], [1.6, 0.15]];
/// 暈染的圓點隔多遠蓋一個，以煙身寬度的倍數表示。
const STAMP_SPACING: f32 = 0.35;
/// 墨煙中央的濃墨芯：寬度倍數和濃度。
const SMOKE_CORE: [f32; 2] = [0.5, 0.55];

/// 呼吸一次幾秒（吸 4 秒、呼 4 秒）。
const BREATH_SECONDS: f64 = 8.0;
/// 墨煙全部收服後，「心如止水」顯示幾秒，以及按住多久才算。
const CALM_SECONDS: f32 = 3.4;
const CALM_AFTER: f64 = 0.9;

const INPUT_FONT: f32 = 17.0;
// 煙多時在低解析度的紙上混色。回到原解析度的門檻較低，避免反覆切換。
const REDUCE_SMOKE_AT: usize = 18;
const RESTORE_SMOKE_AT: usize = 14;
const SMOKE_RESOLUTION: f32 = 0.375;

/// 記住字型和需要跨格累積的動畫狀態。
pub struct Painter {
    font: Font,
    incense: IncensePainter,
    soft_dot: Texture2D,
    smoke_target: Option<RenderTarget>,
    reduced_smoke: bool,
    /// 太極轉到幾度（弧度）。
    turn: f32,
    /// 長按進度環的濃淡。
    ring: f32,
    calm_left: f32,
    /// 這次長按已經顯示過「心如止水」。
    calm_shown: bool,
    caret: Vec2,
}

impl Painter {
    pub fn new(font: Font) -> Result<Self, macroquad::Error> {
        Ok(Self {
            font,
            incense: IncensePainter::new()?,
            soft_dot: soft_dot(),
            smoke_target: None,
            reduced_smoke: false,
            turn: 0.0,
            ring: 0.0,
            calm_left: 0.0,
            calm_shown: false,
            caret: Vec2::ZERO,
        })
    }

    pub fn char_width(&self, c: char, size: f32) -> f32 {
        self.text_width(c.encode_utf8(&mut [0; 4]), size)
    }

    /// 輸入框游標的左下角。
    pub fn caret(&self) -> Vec2 {
        self.caret
    }

    pub fn draw<S: TodoStore>(
        &mut self,
        world: &World,
        desk: &Desk<S>,
        layout: &Layout,
        holding: bool,
        mouse: Vec2,
        dt: f32,
    ) {
        clear_background(PAPER);
        let display = crate::ink_area(layout);
        self.draw_smoke(world, display);
        self.draw_heart(world, display, holding, dt);
        self.draw_title(world, layout);
        self.draw_scroll(desk, layout, mouse);
    }

    fn draw_smoke(&mut self, world: &World, display: Area) {
        let count = world.strands().len();
        self.reduced_smoke =
            count >= REDUCE_SMOKE_AT || (self.reduced_smoke && count > RESTORE_SMOKE_AT);
        let (width, height) = display.size();
        let size = vec2(width as f32, height as f32);
        let target = if self.reduced_smoke {
            let scaled = (size * SMOKE_RESOLUTION).ceil().max(Vec2::ONE);
            if self
                .smoke_target
                .as_ref()
                .is_none_or(|target| target.texture.size() != scaled)
            {
                let target = render_target(scaled.x as u32, scaled.y as u32);
                target.texture.set_filter(FilterMode::Linear);
                self.smoke_target = Some(target);
            }
            self.smoke_target.as_ref()
        } else {
            None
        };
        if let Some(target) = target {
            let mut camera = Camera2D::from_display_rect(Rect::new(0.0, 0.0, size.x, size.y));
            camera.render_target = Some(target.clone());
            set_camera(&camera);
            clear_background(PAPER);
        }

        let scale = self.incense.draw(world, display, self.reduced_smoke);
        draw_todo_smoke(world, &self.soft_dot, scale);
        gl_use_default_material();
        if let Some(target) = target {
            set_default_camera();
            draw_texture_ex(
                &target.texture,
                0.0,
                0.0,
                WHITE,
                DrawTextureParams {
                    dest_size: Some(size),
                    flip_y: true,
                    ..Default::default()
                },
            );
        }
    }

    // ---- 文字 ----

    /// 照螢幕的縮放比例描字再縮回來，高解析度螢幕上才不會糊。
    fn text_width(&self, text: &str, size: f32) -> f32 {
        let dpi = screen_dpi_scale();
        let pixels = (size * dpi).round();
        measure_text(text, Some(&self.font), pixels as u16, size / pixels).width
    }

    /// `y` 是文字的垂直中央。
    fn text(&self, text: &str, x: f32, y: f32, size: f32, color: Color) {
        let pixels = (size * screen_dpi_scale()).round();
        draw_text_ex(
            text,
            x,
            y + size * 0.36,
            TextParams {
                font: Some(&self.font),
                font_size: pixels as u16,
                font_scale: size / pixels,
                color,
                ..Default::default()
            },
        );
    }

    fn text_centered(&self, text: &str, center: Vec2, size: f32, color: Color) {
        let x = center.x - self.text_width(text, size) / 2.0;
        self.text(text, x, center.y, size, color);
    }

    // ---- 題字和墨心 ----

    fn draw_title(&self, world: &World, layout: &Layout) {
        for (i, c) in "靜心墨引".chars().enumerate() {
            let center = vec2(58.0, 66.0 + i as f32 * 48.0);
            let c = c.encode_utf8(&mut [0; 4]).to_owned();
            self.text_centered(&c, center, 42.0, INK.with_alpha(0.85));
        }
        let thoughts = world.strands().iter().filter(|s| !s.is_from_todo()).count();
        let status = format!("雜念 {thoughts} 縷　已收服 {} 縷", world.absorbed());
        let bottom = layout.ink().h;
        self.text(&status, 34.0, bottom - 58.0, 15.0, FADED_INK);
        let hint = "長按滑鼠左鍵，引墨歸心；已圓滿之事將一併化煙";
        self.text(hint, 34.0, bottom - 34.0, 14.0, FADED_INK);
    }

    /// 太極墨心、圓相、長按進度和提示文字，動作照網頁版的 `docs/js/heart.js`。
    fn draw_heart(&mut self, world: &World, area: Area, holding: bool, dt: f32) {
        let center = vec2(area.center().x as f32, area.center().y as f32);
        let base = area.heart_radius() as f32;
        let gravity = world.gravity() as f32;
        let time = world.time();

        let breath = ((time % BREATH_SECONDS) / BREATH_SECONDS) as f32;
        // 吸氣起點是 -1，吸飽是 1。
        let lungs = -(breath * TAU).cos();
        let shiver = (time * 16.0).sin() as f32 * 0.008;
        let r = base * (1.0 + 0.055 * lungs + gravity * (shiver - 0.06));
        self.turn = (self.turn + dt * (0.12 + gravity * (2.2 + world.boost() as f32 * 1.6))) % TAU;
        self.ring += (f32::from(holding) - self.ring) * (dt * 6.0).min(1.0);

        let halo = 0.10 + 0.03 * (lungs + 1.0) + gravity * 0.2;
        draw_halo(center, r * (3.4 + 0.4 * lungs + gravity * 1.3), halo);
        let slow_turn = (time * 0.05 % f64::from(TAU)) as f32;
        draw_enso(center, r, 0.7 - slow_turn, 0.8 + gravity * 0.2);
        draw_taiji(center, r, self.turn);

        if self.ring > 0.01 {
            let progress = (world.press_time() / HOLD_CLEAR).min(1.0) as f32;
            let r = r * 1.86;
            draw_mesh(&arc(
                center,
                r,
                0.0,
                TAU,
                2.0,
                VERMILION.with_alpha(0.16 * self.ring),
            ));
            let red = VERMILION.with_alpha(0.75 * self.ring);
            draw_mesh(&arc(center, r, -FRAC_PI_2, TAU * progress, 5.0, red));
            let tip = Vec2::from_angle(TAU * progress - FRAC_PI_2) * r + center;
            draw_circle(tip.x, tip.y, 3.2, red);
        }

        if !holding {
            self.calm_shown = false;
        } else if !self.calm_shown && world.press_time() > CALM_AFTER && world.strands().is_empty()
        {
            self.calm_shown = true;
            self.calm_left = CALM_SECONDS;
        }
        self.calm_left = (self.calm_left - dt).max(0.0);

        let quiet = 1.0 - gravity;
        let below = center + vec2(0.0, base * 2.25);
        let half = (breath * 2.0).fract();
        let word = if breath < 0.5 {
            "吸　氣"
        } else {
            "呼　氣"
        };
        let ink = INK.with_alpha((half * PI).sin() * 0.55 * quiet);
        self.text_centered(word, below, (base * 0.34).round(), ink);
        let below = below + vec2(0.0, base * 0.55);
        if self.calm_left > 0.0 {
            let alpha = self.calm_left.min((CALM_SECONDS - self.calm_left) * 2.0);
            let ink = INK.with_alpha(0.75 * alpha.clamp(0.0, 1.0));
            self.text_centered("一念不生　心如止水", below, (base * 0.3).round(), ink);
        } else {
            let ink = FADED_INK.with_alpha(0.5 * quiet);
            self.text_centered("長按　引墨歸心", below, 14.0, ink);
        }
    }

    // ---- 卷軸 ----

    fn draw_scroll<S: TodoStore>(&mut self, desk: &Desk<S>, layout: &Layout, mouse: Vec2) {
        let panel = layout.panel();
        fill(panel, SCROLL_PAPER);
        for (row, rect) in layout.visible_rows() {
            self.draw_row(row, rect, mouse);
        }
        if desk.todos().is_empty() {
            let center = layout.list().center();
            for (i, line) in ["卷中空無一事", "心亦如是"].into_iter().enumerate() {
                let at = center + vec2(0.0, i as f32 * 28.0 - 14.0);
                self.text_centered(line, at, 17.0, FADED_INK);
            }
        }

        // 最上和最下的待辦可能只露出一半，用卷首和卷尾蓋掉超出清單的部分。
        fill(layout.header(), SCROLL_PAPER);
        fill(layout.footer(), SCROLL_PAPER);
        self.draw_header(desk, layout.header());
        self.draw_footer(desk, layout, mouse);

        // 上下兩根木軸。
        for y in [panel.y, panel.bottom()] {
            fill(
                Rect::new(panel.x - 10.0, y - 8.0, panel.w + 20.0, 16.0),
                ROD,
            );
            fill(
                Rect::new(panel.x, y - 1.0, panel.w, 2.0),
                GOLD.with_alpha(0.5),
            );
        }
    }

    fn draw_header<S: TodoStore>(&self, desk: &Desk<S>, header: Rect) {
        let center = header.center();
        self.text_centered("修行卷", vec2(center.x, header.y + 40.0), 28.0, INK);
        let done = desk.todos().iter().filter(|todo| todo.done).count();
        let count = desk.todos().len();
        let meta = format!(
            "今日功課 {count} / {}　已圓滿 {done}",
            scroll_types::MAX_TODOS
        );
        let color = if scroll_types::can_add(count) {
            FADED_INK
        } else {
            VERMILION
        };
        self.text_centered(&meta, vec2(center.x, header.y + 72.0), 14.0, color);
        if desk.synced() {
            let x = center.x + self.text_width(&meta, 14.0) / 2.0 + 10.0;
            draw_circle(x, header.y + 72.0, 3.5, SYNCED);
        }
        rule(header.x + 16.0, header.bottom(), header.w - 32.0);
    }

    fn draw_row(&self, row: &Row, rect: Rect, mouse: Vec2) {
        let middle = rect.center().y;
        let hovered = rect.contains(mouse);
        let (check_x, r) = (rect.x + 12.0, 8.0);
        draw_circle_lines(check_x, middle, r, 1.5, FADED_INK);
        let ink = if row.todo.done {
            draw_circle(check_x, middle, r - 3.0, VERMILION);
            FADED_INK.with_alpha(0.75)
        } else {
            INK
        };
        let first = middle - (row.lines.len() - 1) as f32 * LINE_HEIGHT / 2.0;
        for (i, line) in row.lines.iter().enumerate() {
            let (x, y) = (rect.x + CHECK_WIDTH, first + i as f32 * LINE_HEIGHT);
            self.text(line, x, y, ROW_FONT, ink);
            if row.todo.done {
                let end = x + self.text_width(line, ROW_FONT);
                draw_line(x, y, end, y, 1.5, ink);
            }
        }
        let delete = vec2(rect.right() - DELETE_WIDTH / 2.0, middle);
        let on_delete = hovered && mouse.x >= rect.right() - DELETE_WIDTH;
        let color = if on_delete {
            VERMILION
        } else {
            FADED_INK.with_alpha(0.8)
        };
        self.text_centered("刪", delete, 15.0, color);
        rule(rect.x, rect.bottom(), rect.w);
    }

    fn draw_footer<S: TodoStore>(&mut self, desk: &Desk<S>, layout: &Layout, mouse: Vec2) {
        let footer = layout.footer();
        rule(footer.x + 16.0, footer.y, footer.w - 32.0);
        if let Some(notice) = desk.notice() {
            self.draw_notice(notice, footer);
        }

        let input = layout.input();
        let middle = input.center().y;
        fill(input, PAPER.with_alpha(0.7));
        draw_line(
            input.x,
            input.bottom(),
            input.right(),
            input.bottom(),
            1.5,
            INK,
        );
        // 字太長時只顯示最後面，游標才不會跑出輸入框。
        let room = input.w - 16.0;
        let mut shown = desk.draft();
        while self.text_width(shown, INPUT_FONT) > room {
            let mut rest = shown.chars();
            rest.next();
            shown = rest.as_str();
        }
        let x = input.x + 6.0;
        if shown.is_empty() {
            let hint = if scroll_types::can_add(desk.todos().len()) {
                "今日欲修何事……"
            } else {
                "卷已滿，先了舊課"
            };
            self.text(hint, x + 4.0, middle, INPUT_FONT, FADED_INK.with_alpha(0.6));
        }
        self.text(shown, x, middle, INPUT_FONT, INK);
        let caret_x = x + 1.0 + self.text_width(shown, INPUT_FONT);
        if get_time() % 1.0 < 0.6 {
            draw_line(caret_x, middle - 10.0, caret_x, middle + 10.0, 1.5, INK);
        }
        self.caret = vec2(caret_x, input.bottom());

        let button = layout.submit();
        let strength = if button.contains(mouse) { 1.0 } else { 0.88 };
        fill(button, VERMILION.with_alpha(strength));
        self.text_centered("落筆", button.center(), 17.0, SEAL_TEXT);
    }

    /// 提示訊息可能包含很長的檔案路徑，太寬就縮小。完整內容在終端機也看得到。
    fn draw_notice(&self, notice: &str, footer: Rect) {
        let room = footer.w - 24.0;
        let size = (14.0 * room / self.text_width(notice, 14.0)).min(14.0);
        let at = vec2(footer.center().x, footer.y + 18.0);
        self.text_centered(notice, at, size, VERMILION);
    }
}

fn fill(rect: Rect, color: Color) {
    draw_rectangle(rect.x, rect.y, rect.w, rect.h, color);
}

/// 一條淡墨橫線。
fn rule(x: f32, y: f32, width: f32) {
    draw_line(x, y, x + width, y, 1.0, FADED_INK.with_alpha(0.25));
}

/// 待辦化煙延用棕墨暈染，從卷軸邊緣進入。
fn draw_todo_smoke(world: &World, soft_dot: &Texture2D, scale: Vec2) {
    let smokes: Vec<_> = world
        .strands()
        .iter()
        .filter(|strand| strand.is_from_todo())
        .filter_map(|strand| {
            let ink = strand.ink();
            let color = Color::from_rgba(ink.0, ink.1, ink.2, 255);
            Some((ribbon::smoke(strand, world.time())?, color))
        })
        .collect();
    for (points, color) in &smokes {
        for stamp in ribbon::stamps(points, STAMP_SPACING) {
            for [width, alpha] in SMOKE_WASHES {
                let size = stamp.width * width * scale;
                let corner = stamp.at * scale - size / 2.0;
                draw_texture_ex(
                    soft_dot,
                    corner.x,
                    corner.y,
                    color.with_alpha(stamp.alpha * alpha),
                    DrawTextureParams {
                        dest_size: Some(size),
                        ..Default::default()
                    },
                );
            }
        }
    }
    let [width, alpha] = SMOKE_CORE;
    for (points, color) in &smokes {
        let mut mesh = ribbon::mesh(points, *color, width, alpha);
        for vertex in &mut mesh.vertices {
            vertex.position.x *= scale.x;
            vertex.position.y *= scale.y;
        }
        draw_mesh(&mesh);
    }
}

/// 中央不透明、往外平滑淡掉的白色圓點，畫的時候再染色。
fn soft_dot() -> Texture2D {
    const SIZE: u16 = 64;
    let center = f32::from(SIZE - 1) / 2.0;
    let mut image = Image::gen_image_color(SIZE, SIZE, WHITE.with_alpha(0.0));
    for y in 0..SIZE {
        for x in 0..SIZE {
            let from_center = vec2(f32::from(x) - center, f32::from(y) - center).length() / center;
            let inside = (1.0 - from_center).max(0.0);
            let alpha = inside * inside * (3.0 - 2.0 * inside);
            image.set_pixel(x.into(), y.into(), WHITE.with_alpha(alpha));
        }
    }
    Texture2D::from_image(&image)
}

/// 沿著圓弧的帶子，兩側一樣會暈開。
fn arc(center: Vec2, r: f32, start: f32, sweep: f32, width: f32, color: Color) -> Mesh {
    let points = arc_points(center, r, start, sweep, |_| (width, 1.0));
    ribbon::mesh(&points, color, 1.0, color.a)
}

/// 圓弧上的點。`brush` 用「走了多遠」（0 到 1）決定那裡的寬度和濃淡。
fn arc_points(
    center: Vec2,
    r: f32,
    start: f32,
    sweep: f32,
    brush: impl Fn(f32) -> (f32, f32),
) -> Vec<Point> {
    const SEGMENTS: u8 = 96;
    let point = |i| {
        let along = f32::from(i) / f32::from(SEGMENTS);
        let (width, alpha) = brush(along);
        Point {
            at: center + Vec2::from_angle(start + sweep * along) * r,
            width,
            alpha,
        }
    };
    (0..=SEGMENTS).map(point).collect()
}

/// 墨心外圍的光暈：中央濃，往外淡到透明。
fn draw_halo(center: Vec2, r: f32, alpha: f32) {
    const STOPS: [(f32, f32); 4] = [(0.0, 1.0), (0.18, 1.0), (0.45, 0.42), (1.0, 0.0)];
    const SPOKES: u16 = 64;
    let mut vertices = Vec::new();
    for (radius, strength) in STOPS {
        for spoke in 0..=SPOKES {
            let angle = TAU * f32::from(spoke) / f32::from(SPOKES);
            let at = center + Vec2::from_angle(angle) * r * radius;
            let color = INK.with_alpha(alpha * strength);
            vertices.push(Vertex::new(at.x, at.y, 0.0, 0.0, 0.0, color));
        }
    }
    let row = SPOKES + 1;
    let indices = (0..STOPS.len() as u16 - 1)
        .flat_map(|ring| (0..SPOKES).map(move |spoke| ring * row + spoke))
        .flat_map(|a| [a, a + 1, a + row, a + 1, a + row + 1, a + row])
        .collect();
    draw_mesh(&Mesh {
        vertices,
        indices,
        texture: None,
    });
}

/// 圓相：一筆畫的圓，起筆粗、收筆細，留一個缺口。
fn draw_enso(center: Vec2, r: f32, start: f32, alpha: f32) {
    let brush = |along: f32| {
        let width = r * (0.30 - 0.20 * along) * (along * 14.0).min(1.0);
        (width, (1.0 - 0.6 * along) * ((1.0 - along) * 8.0).min(1.0))
    };
    let points = arc_points(center, r * 1.42, start, TAU * 0.93, brush);
    draw_mesh(&ribbon::mesh(&points, INK, 1.0, alpha));
    draw_mesh(&ribbon::mesh(&points, INK, 0.5, alpha * 0.7));
}

/// 太極：黑圓上疊一個白色半圓，再用四個圓點做出兩條魚。
fn draw_taiji(center: Vec2, r: f32, turn: f32) {
    let axis = Vec2::from_angle(turn);
    let disc = |at: Vec2, r: f32, color| draw_poly(at.x, at.y, 64, r, 0.0, color);
    disc(center, r, INK);
    let half = |i: u8| center + Vec2::from_angle(turn + PI * f32::from(i) / 48.0) * (r * 0.965);
    for i in 0..48 {
        draw_triangle(center, half(i), half(i + 1), PAPER);
    }
    for (sign, body, eye) in [(1.0, PAPER, INK), (-1.0, INK, PAPER)] {
        let at = center + axis * r * 0.4825 * sign;
        disc(at, r * 0.4825, body);
        disc(at, r * 0.13, eye);
    }
}
