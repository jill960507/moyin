//! 桌面版的進入點：開視窗，每一格讀輸入、推進墨煙、再畫出來。
//!
//! 墨煙怎麼動由 `ink-core` 決定，待辦的規則由 `scroll-types` 決定，這裡只負責把它們接起來：
//! - [`store`]：待辦存在哪裡
//! - [`sync`]：在背景和卷軸後端同步
//! - [`desk`]：卷軸的操作，不碰畫面，所以可以直接測試
//! - [`layout`]：各個東西擺在哪裡
//! - [`ribbon`]：把一縷墨煙變成可以畫的形狀
//! - [`paint`]、[`font`]：畫圖和中文字型
//! - [`rest`]：閒置省電

mod desk;
mod font;
mod incense_paint;
mod layout;
mod paint;
mod rest;
mod ribbon;
mod store;
mod sync;

use std::process::ExitCode;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use ink_core::{Area, Edge, INCENSE_HEIGHT, Node, World};
use macroquad::miniquad::window::{clipboard_get, set_ime_position};
use macroquad::prelude::*;

use desk::Desk;
use layout::{Hit, Layout};
use paint::Painter;
use rest::Rest;
use store::JsonStore;
use sync::SyncedStore;

/// 長按幾秒後，把已完成的待辦一起收服（和網頁版的 `HOLD_CLEAR` 相同）。
const HOLD_CLEAR: f64 = 1.2;
/// 待辦化成的墨煙同時最多幾縷，更多件就等前面的散了再放（和網頁版相同）。
const MAX_TODO_SMOKE: usize = 20;
const SMOKE_STEP: f64 = 1.0 / 60.0;
/// 滑鼠滾輪轉一格，清單捲動幾像素。
const WHEEL_STEP: f32 = 48.0;
/// 按住退格鍵多久後開始連續刪字，以及之後每隔幾秒刪一個字。
const BACKSPACE_DELAY: f32 = 0.45;
const BACKSPACE_REPEAT: f32 = 0.05;

fn window_conf() -> Conf {
    Conf {
        window_title: "靜心墨引".to_owned(),
        window_width: 1120,
        window_height: 720,
        high_dpi: true,
        sample_count: 4,
        ..Default::default()
    }
}

/// 先確認字型和待辦檔都讀得到再開視窗，出錯時可以在終端機看到原因。
fn main() -> ExitCode {
    let prepared = store::default_path()
        .and_then(JsonStore::open)
        .map_err(|error| error.to_string())
        .and_then(|store| Ok((font::read_candidates()?, store, sync::backend()?)));
    match prepared {
        Ok((fonts, store, backend)) => {
            println!("待辦存在 {}", store.path().display());
            let store = SyncedStore::start(store, backend);
            macroquad::Window::from_config(window_conf(), run(fonts, store));
            ExitCode::SUCCESS
        }
        Err(reason) => {
            eprintln!("無法啟動：{reason}");
            ExitCode::FAILURE
        }
    }
}

async fn run(fonts: Vec<Vec<u8>>, store: SyncedStore) {
    let Some(font) = font::load_first(&fonts) else {
        eprintln!("無法啟動：找到的字型都不能用，請用 {} 指定", font::FONT_VAR);
        return;
    };
    // 字型讀進 macroquad 之後，原本的檔案內容就用不到了。
    drop(fonts);

    let mut painter = match Painter::new(font) {
        Ok(painter) => painter,
        Err(error) => {
            eprintln!("無法初始化墨煙畫面：{error}");
            return;
        }
    };
    let mut desk = Desk::new(store);
    let mut layout = Layout::new(screen_width(), screen_height());
    let mut display = ink_area(&layout);
    let mut world = World::incense(seed(), display.incense_scene());
    let mut accumulated = 0.0;
    let mut rest = Rest::default();
    let mut hold = Hold::default();
    let mut backspace_wait = 0.0;
    let mut woke_at = Instant::now();

    loop {
        let dt = get_frame_time();

        // ---- 版面 ----
        let resized = layout.resize(screen_width(), screen_height());
        if resized {
            display = ink_area(&layout);
            world.set_area(display.incense_scene());
        }
        layout.set_rows(desk.todos(), |c| painter.char_width(c, layout::ROW_FONT));

        // ---- 輸入 ----
        let mouse = Vec2::from(mouse_position());
        let typed = type_into(&mut desk, &mut backspace_wait, dt);
        let wheel = mouse_wheel().1;
        if wheel != 0.0 {
            layout.scroll_by(-wheel.signum() * WHEEL_STEP);
        }
        let clicked = is_mouse_button_pressed(MouseButton::Left);
        if clicked {
            match layout.hit(mouse) {
                Hit::Ink => hold.start(),
                Hit::Toggle(id) => desk.toggle(id),
                Hit::Delete(id) => desk.delete(id),
                Hit::Submit => submit(&mut desk, &mut layout),
                Hit::Nothing => {}
            }
        }
        if is_key_pressed(KeyCode::Enter) || is_key_pressed(KeyCode::KpEnter) {
            submit(&mut desk, &mut layout);
        }
        if !is_mouse_button_down(MouseButton::Left) {
            hold.active = false;
        }

        let acted = typed || clicked || resized || hold.active || wheel != 0.0;
        let resting = rest.update(acted || mouse_delta_position() != Vec2::ZERO, dt);

        // ---- 推進 ----
        world.set_pressing(hold.active);
        world.set_resting(resting);
        // 和網頁版用一樣的固定步長，讓繪圖頻率不影響煙絲的運動。
        accumulated += f64::from(dt).clamp(0.0, 0.05);
        while accumulated >= SMOKE_STEP {
            world.step(SMOKE_STEP);
            accumulated -= SMOKE_STEP;
        }
        if hold.active && !hold.cleared && world.press_time() >= HOLD_CLEAR {
            hold.cleared = true;
            desk.start_release();
        }
        let todo_smoke = world.strands().iter().filter(|s| s.is_from_todo()).count();
        if todo_smoke < MAX_TODO_SMOKE
            && let Some(id) = desk.release_next()
            && let Some(y) = layout.row_center(id)
        {
            world.release_todo(
                Edge::Right,
                f64::from(y) * INCENSE_HEIGHT / display.size().1,
            );
        }
        desk.tick(dt);

        // ---- 畫圖 ----
        painter.draw(&world, &desk, &layout, hold.active, mouse, dt);
        // 輸入法的候選字窗要跟著輸入框，它用的是實際像素。
        let caret = painter.caret() * screen_dpi_scale();
        set_ime_position(caret.x as i32, caret.y as i32);

        // 真的睡著讓出 CPU，不是空轉。從上次醒來算起，才會包含上一格送到螢幕的時間。
        std::thread::sleep(rest::wait(woke_at.elapsed(), resting));
        woke_at = Instant::now();
        next_frame().await;
    }
}

/// 這次長按的狀態。
#[derive(Default)]
struct Hold {
    active: bool,
    /// 這次長按已經收服過待辦了，避免按著不放時重複收服。
    cleared: bool,
}

impl Hold {
    fn start(&mut self) {
        *self = Self {
            active: true,
            cleared: false,
        };
    }
}

fn submit(desk: &mut Desk<SyncedStore>, layout: &mut Layout) {
    if desk.submit() {
        layout.scroll_to_end();
    }
}

/// 把這一格的鍵盤輸入放進輸入框，回傳有沒有輸入。中文輸入法選好的字也是從這裡進來。
fn type_into(desk: &mut Desk<SyncedStore>, backspace_wait: &mut f32, dt: f32) -> bool {
    let mut typed = false;
    let command = is_key_down(KeyCode::LeftControl)
        || is_key_down(KeyCode::RightControl)
        || is_key_down(KeyCode::LeftSuper);
    // 就算是快速鍵也要把字讀掉，否則會留到下一格。
    while let Some(c) = get_char_pressed() {
        if !command {
            desk.type_char(c);
        }
        typed = true;
    }
    if command && is_key_pressed(KeyCode::V) {
        clipboard_get()
            .unwrap_or_default()
            .chars()
            .for_each(|c| desk.type_char(c));
        typed = true;
    }
    if is_key_pressed(KeyCode::Backspace) {
        *backspace_wait = BACKSPACE_DELAY;
        desk.erase();
        typed = true;
    } else if is_key_down(KeyCode::Backspace) {
        *backspace_wait -= dt;
        if *backspace_wait <= 0.0 {
            *backspace_wait = BACKSPACE_REPEAT;
            desk.erase();
        }
        typed = true;
    }
    typed
}

/// 墨煙的範圍是卷軸左邊的空間。
fn ink_area(layout: &Layout) -> Area {
    let ink = layout.ink();
    let center = ink.center();
    Area::new(
        ink.w.into(),
        ink.h.into(),
        Node {
            x: center.x.into(),
            y: center.y.into(),
        },
    )
}

/// 用現在的時間當 seed，每次打開的墨煙都不一樣。
fn seed() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_nanos() as u64)
}
