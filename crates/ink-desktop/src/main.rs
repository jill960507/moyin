//! 桌面版的外層：P3 會用 macroquad 開視窗，目前只在終端機印出上限。

fn banner() -> String {
    format!(
        "靜心墨引桌面版：墨煙上限 {} 縷，卷軸上限 {} 筆",
        ink_core::MAX_STRANDS,
        scroll_types::MAX_TODOS
    )
}

fn main() {
    println!("{}", banner());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn banner_uses_shared_limits() {
        assert_eq!(banner(), "靜心墨引桌面版：墨煙上限 42 縷，卷軸上限 10 筆");
    }
}
