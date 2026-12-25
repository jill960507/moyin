//! 啟動卷軸後端。
//!
//! - `MOYIN_DB`：資料庫檔的位置，預設是目前資料夾的 `moyin.db`
//! - `MOYIN_ADDR`：監聽的位址，預設 `127.0.0.1:3000`，只有這台電腦連得到

use std::env;
use std::error::Error;
use std::path::PathBuf;

use scroll_api::{Store, app};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let db = env::var_os("MOYIN_DB").map_or_else(|| PathBuf::from("moyin.db"), PathBuf::from);
    let addr = env::var("MOYIN_ADDR").unwrap_or_else(|_| "127.0.0.1:3000".to_owned());

    let store = Store::open(&db).await?;
    let listener = TcpListener::bind(&addr).await?;
    println!(
        "卷軸後端啟動：http://{}/todos，資料存在 {}",
        listener.local_addr()?,
        db.display()
    );
    axum::serve(listener, app(store)).await?;
    Ok(())
}
