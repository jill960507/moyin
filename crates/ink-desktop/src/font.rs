//! 中文字型。macroquad 內建的字型沒有中文字，所以要讀電腦裡已經裝好的。

use std::path::PathBuf;
use std::{env, fs};

use macroquad::text::{Font, load_ttf_font_from_bytes};

/// 用這個環境變數可以指定字型檔（.ttf、.otf 或 .ttc）。
pub const FONT_VAR: &str = "MOYIN_FONT";

/// 依序嘗試的字型，前面的比較接近毛筆字。
fn candidates() -> Vec<PathBuf> {
    if let Some(path) = env::var_os(FONT_VAR) {
        return vec![path.into()];
    }
    if cfg!(windows) {
        let windows = env::var_os("WINDIR").unwrap_or_else(|| r"C:\Windows".into());
        let fonts = PathBuf::from(windows).join("Fonts");
        // 標楷體、微軟正黑體。
        return ["kaiu.ttf", "msjh.ttc"].map(|f| fonts.join(f)).to_vec();
    }
    [
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    ]
    .map(PathBuf::from)
    .to_vec()
}

/// 讀出找得到的字型檔，一個都沒有就回傳說明。
pub fn read_candidates() -> Result<Vec<Vec<u8>>, String> {
    let paths = candidates();
    let fonts: Vec<_> = paths.iter().filter_map(|p| fs::read(p).ok()).collect();
    if fonts.is_empty() {
        let tried: Vec<_> = paths.iter().map(|p| p.display().to_string()).collect();
        return Err(format!(
            "找不到中文字型，請用 {FONT_VAR} 指定字型檔。找過：{}",
            tried.join("、")
        ));
    }
    Ok(fonts)
}

/// 用第一個讀得懂的字型。要先開好視窗才能呼叫。
pub fn load_first(fonts: &[Vec<u8>]) -> Option<Font> {
    fonts
        .iter()
        .find_map(|bytes| load_ttf_font_from_bytes(bytes).ok())
}
