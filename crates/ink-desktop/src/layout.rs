//! 各個東西擺在哪裡，以及滑鼠點到了什麼。只算位置，不畫圖。
//!
//! 卷軸固定在右邊，左邊剩下的空間都給墨煙。

use macroquad::math::{Rect, Vec2, vec2};
use scroll_types::Todo;

/// 待辦文字的大小和行高。
pub const ROW_FONT: f32 = 18.0;
pub const LINE_HEIGHT: f32 = 24.0;
/// 待辦左邊的勾選框和右邊的「刪」各佔多寬。
pub const CHECK_WIDTH: f32 = 34.0;
pub const DELETE_WIDTH: f32 = 34.0;

const PANEL_WIDTH: f32 = 310.0;
const PANEL_MARGIN: f32 = 28.0;
const PANEL_PADDING: f32 = 16.0;
/// 卷首（標題和筆數）和卷尾（輸入框）的高度。
const HEADER_HEIGHT: f32 = 96.0;
const FOOTER_HEIGHT: f32 = 96.0;
const INPUT_HEIGHT: f32 = 36.0;
const BUTTON_WIDTH: f32 = 54.0;
/// 一筆待辦上下留白的總和。
const ROW_PADDING: f32 = 14.0;
/// 墨煙和卷軸之間的距離，以及視窗很窄時墨煙仍保留的寬度。
const INK_GAP: f32 = 12.0;
const MIN_INK_WIDTH: f32 = 220.0;

/// 一筆待辦的位置。`top` 從清單的開頭算起，還沒扣掉捲動。
pub struct Row {
    pub todo: Todo,
    /// 文字太長時折成幾行。
    pub lines: Vec<String>,
    top: f32,
    height: f32,
}

/// 滑鼠點到的東西，數字是待辦的編號。
#[derive(Debug, PartialEq)]
pub enum Hit {
    Ink,
    Toggle(i64),
    Delete(i64),
    Submit,
    Nothing,
}

pub struct Layout {
    size: Vec2,
    rows: Vec<Row>,
    /// 清單往下捲了多少。
    scroll: f32,
}

impl Layout {
    pub fn new(width: f32, height: f32) -> Self {
        Self {
            size: vec2(width, height),
            rows: Vec::new(),
            scroll: 0.0,
        }
    }

    /// 換成新的視窗大小，回傳有沒有改變。
    pub fn resize(&mut self, width: f32, height: f32) -> bool {
        let size = vec2(width, height);
        let changed = size != self.size;
        if changed {
            self.size = size;
            self.scroll_by(0.0);
        }
        changed
    }

    /// 更新清單。`char_width` 回答一個字有多寬。內容沒變就不用重新折行。
    pub fn set_rows(&mut self, todos: &[Todo], char_width: impl Fn(char) -> f32) {
        if self.rows.iter().map(|row| &row.todo).eq(todos) {
            return;
        }
        let text_width = self.list().w - CHECK_WIDTH - DELETE_WIDTH;
        let mut top = 0.0;
        self.rows.clear();
        for todo in todos {
            let lines = wrap(todo.text.as_str(), text_width, &char_width);
            let height = lines.len() as f32 * LINE_HEIGHT + ROW_PADDING;
            self.rows.push(Row {
                todo: todo.clone(),
                lines,
                top,
                height,
            });
            top += height;
        }
        self.scroll_by(0.0);
    }

    /// 往下（正）或往上（負）捲，不會捲過頭。
    pub fn scroll_by(&mut self, distance: f32) {
        let hidden = (self.content_height() - self.list().h).max(0.0);
        self.scroll = (self.scroll + distance).clamp(0.0, hidden);
    }

    /// 下次更新清單後捲到最後面，讓剛新增的待辦看得到。
    pub fn scroll_to_end(&mut self) {
        self.scroll = f32::MAX;
    }

    fn content_height(&self) -> f32 {
        self.rows.last().map_or(0.0, |row| row.top + row.height)
    }

    /// 墨煙的範圍，左上角一定是 (0, 0)。
    pub fn ink(&self) -> Rect {
        let width = (self.panel().x - INK_GAP).max(MIN_INK_WIDTH);
        Rect::new(0.0, 0.0, width, self.size.y.max(1.0))
    }

    /// 整個卷軸。
    pub fn panel(&self) -> Rect {
        Rect::new(
            self.size.x - PANEL_MARGIN - PANEL_WIDTH,
            PANEL_MARGIN,
            PANEL_WIDTH,
            self.size.y - PANEL_MARGIN * 2.0,
        )
    }

    pub fn header(&self) -> Rect {
        let panel = self.panel();
        Rect::new(panel.x, panel.y, panel.w, HEADER_HEIGHT)
    }

    pub fn footer(&self) -> Rect {
        let panel = self.panel();
        Rect::new(
            panel.x,
            panel.bottom() - FOOTER_HEIGHT,
            panel.w,
            FOOTER_HEIGHT,
        )
    }

    /// 清單看得到的範圍，在卷首和卷尾之間。
    pub fn list(&self) -> Rect {
        let panel = self.panel();
        Rect::new(
            panel.x + PANEL_PADDING,
            panel.y + HEADER_HEIGHT,
            panel.w - PANEL_PADDING * 2.0,
            (panel.h - HEADER_HEIGHT - FOOTER_HEIGHT).max(0.0),
        )
    }

    pub fn input(&self) -> Rect {
        let footer = self.footer();
        Rect::new(
            footer.x + PANEL_PADDING,
            footer.y + 34.0,
            footer.w - PANEL_PADDING * 2.0 - BUTTON_WIDTH - 8.0,
            INPUT_HEIGHT,
        )
    }

    /// 「落筆」按鈕。
    pub fn submit(&self) -> Rect {
        let input = self.input();
        Rect::new(input.right() + 8.0, input.y, BUTTON_WIDTH, input.h)
    }

    /// 至少露出一部分的待辦，以及它們在視窗上的位置。
    pub fn visible_rows(&self) -> impl Iterator<Item = (&Row, Rect)> {
        let list = self.list();
        self.rows
            .iter()
            .map(|row| (row, self.row_rect(row)))
            .filter(move |(_, rect)| rect.bottom() > list.y && rect.y < list.bottom())
    }

    fn row_rect(&self, row: &Row) -> Rect {
        let list = self.list();
        Rect::new(list.x, list.y + row.top - self.scroll, list.w, row.height)
    }

    /// 這筆待辦中央的高度。捲到看不見的，就當作在清單的邊緣。
    pub fn row_center(&self, id: i64) -> Option<f32> {
        let row = self.rows.iter().find(|row| row.todo.id == id)?;
        let list = self.list();
        let center = self.row_rect(row).center().y;
        Some(center.clamp(list.y, list.bottom()))
    }

    pub fn hit(&self, point: Vec2) -> Hit {
        if self.submit().contains(point) {
            return Hit::Submit;
        }
        if self.list().contains(point) {
            let row = self.visible_rows().find(|(_, rect)| rect.contains(point));
            return match row {
                Some((row, rect)) if point.x >= rect.right() - DELETE_WIDTH => {
                    Hit::Delete(row.todo.id)
                }
                Some((row, _)) => Hit::Toggle(row.todo.id),
                None => Hit::Nothing,
            };
        }
        // 視窗很窄時卷軸會蓋住墨煙，所以要先排除卷軸。
        if !self.panel().contains(point) && self.ink().contains(point) {
            return Hit::Ink;
        }
        Hit::Nothing
    }
}

/// 把文字折成每行不超過 `width` 的幾行。中文沒有空格，所以每個字之間都可以換行。
fn wrap(text: &str, width: f32, char_width: impl Fn(char) -> f32) -> Vec<String> {
    let mut lines = vec![String::new()];
    let mut used = 0.0;
    for c in text.chars() {
        let w = char_width(c);
        if used > 0.0 && used + w > width {
            lines.push(String::new());
            used = 0.0;
        }
        lines.last_mut().expect("至少有一行").push(c);
        used += w;
    }
    lines
}

#[cfg(test)]
mod tests {
    use scroll_types::TodoText;

    use super::*;

    fn todos(count: i64) -> Vec<Todo> {
        let todo = |id| Todo {
            id,
            text: TodoText::try_from(format!("第 {id} 件")).unwrap(),
            done: false,
        };
        (1..=count).map(todo).collect()
    }

    fn layout(count: i64) -> Layout {
        let mut layout = Layout::new(1120.0, 720.0);
        layout.set_rows(&todos(count), |_| ROW_FONT);
        layout
    }

    fn row_rect(layout: &Layout, id: i64) -> Option<Rect> {
        let mut rows = layout.visible_rows();
        rows.find(|(row, _)| row.todo.id == id).map(|(_, r)| r)
    }

    #[test]
    fn wrapping_keeps_every_character_within_the_width() {
        let text = "午後散步看一片落葉再回來";
        let lines = wrap(text, 50.0, |_| 10.0);
        assert_eq!(lines.concat(), text);
        assert!(lines.len() > 1);
        assert!(lines.iter().all(|line| line.chars().count() <= 5));
        // 比一行還寬的字也要放得下，不能變成空行或無限迴圈。
        assert_eq!(wrap("墨煙", 5.0, |_| 10.0), ["墨", "煙"]);
    }

    #[test]
    fn clicks_land_on_the_right_thing() {
        let layout = layout(3);
        let row = row_rect(&layout, 2).unwrap();
        assert_eq!(layout.hit(layout.ink().center()), Hit::Ink);
        assert_eq!(layout.hit(layout.submit().center()), Hit::Submit);
        assert_eq!(layout.hit(row.center()), Hit::Toggle(2));
        let delete = vec2(row.right() - DELETE_WIDTH / 2.0, row.center().y);
        assert_eq!(layout.hit(delete), Hit::Delete(2));
        assert_eq!(layout.hit(layout.header().center()), Hit::Nothing);
        assert_eq!(layout.hit(layout.input().center()), Hit::Nothing);
    }

    #[test]
    fn scrolling_reaches_both_ends_and_no_further() {
        let mut layout = layout(40);
        assert!(row_rect(&layout, 40).is_none());
        layout.scroll_by(1e6);
        let last = row_rect(&layout, 40).unwrap();
        assert!((last.bottom() - layout.list().bottom()).abs() < 0.1);
        layout.scroll_by(-1e6);
        assert_eq!(row_rect(&layout, 1).unwrap().y, layout.list().y);
    }

    #[test]
    fn a_new_todo_scrolls_into_view_and_removals_scroll_back() {
        let mut layout = layout(40);
        layout.scroll_to_end();
        // 主迴圈每一格都會先核對視窗大小，大小沒變就不能影響捲動。
        assert!(!layout.resize(1120.0, 720.0));
        layout.set_rows(&todos(41), |_| ROW_FONT);
        assert!(row_rect(&layout, 41).is_some());
        layout.set_rows(&todos(1), |_| ROW_FONT);
        assert_eq!(row_rect(&layout, 1).unwrap().y, layout.list().y);
    }

    #[test]
    fn smoke_from_a_hidden_todo_starts_at_the_edge_of_the_list() {
        let layout = layout(40);
        assert_eq!(layout.row_center(40), Some(layout.list().bottom()));
        assert_eq!(layout.row_center(99), None);
    }

    #[test]
    fn a_tiny_window_still_has_room_for_ink() {
        let layout = Layout::new(100.0, 50.0);
        assert!(layout.ink().w > 0.0 && layout.ink().h > 0.0);
        assert_eq!(layout.list().h, 0.0);
    }
}
