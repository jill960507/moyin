//! 啟動卷軸後端。
//!
//! - `MOYIN_DB`：資料庫檔的位置，預設是目前資料夾的 `moyin.db`
//! - `MOYIN_ADDR`：監聽的位址，預設 `127.0.0.1:3000`，只有這台電腦連得到
//! - `MOYIN_ORIGINS`：哪些網頁可以連進來，用逗號分開，預設是本機 8000 埠的網頁

use std::env;
use std::error::Error;
use std::net::SocketAddr;
use std::path::PathBuf;

use scroll_api::{Origins, Store, app};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let db = env::var_os("MOYIN_DB").map_or_else(|| PathBuf::from("moyin.db"), PathBuf::from);
    let addr = env::var("MOYIN_ADDR").unwrap_or_else(|_| "127.0.0.1:3000".to_owned());
    let addr: SocketAddr = addr
        .parse()
        .map_err(|_| "MOYIN_ADDR 要寫成 127.0.0.1:3000 這種格式")?;
    // 後端沒有登入機制，開放給其他電腦等於任何人都能改待辦。
    if !addr.ip().is_loopback() {
        return Err("MOYIN_ADDR 只能用本機位址，例如 127.0.0.1:3000".into());
    }
    let origins = match env::var("MOYIN_ORIGINS") {
        Ok(list) => Origins::parse(&list)?,
        Err(_) => Origins::default(),
    };

    let store = Store::open(&db).await?;
    let listener = TcpListener::bind(addr).await?;
    println!(
        "卷軸後端啟動：http://{}/todos，資料存在 {}",
        listener.local_addr()?,
        db.display()
    );
    axum::serve(listener, app(store, origins)).await?;
    Ok(())
}
