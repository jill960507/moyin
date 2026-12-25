//! 待辦卷軸的後端：P4 會用 axum 提供 `/todos`，目前只在終端機印出上限。

fn banner() -> String {
    format!("卷軸後端：最多 {} 筆待辦", scroll_types::MAX_TODOS)
}

fn main() {
    println!("{}", banner());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn banner_uses_shared_limit() {
        assert_eq!(banner(), "卷軸後端：最多 10 筆待辦");
    }
}
