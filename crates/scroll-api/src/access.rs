//! 誰可以連進來。後端沒有登入機制，所以要擋住「使用者剛好打開的其他網站」。

use std::fmt;

use axum::Json;
use axum::extract::Request;
use axum::http::uri::Authority;
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde_json::json;
use tower_http::cors::CorsLayer;

/// 可以從瀏覽器連進來的網頁來源，也就是網址開頭的「協定、主機、埠號」。
#[derive(Debug, Clone)]
pub struct Origins(Vec<HeaderValue>);

impl Default for Origins {
    /// README 教的 `python3 -m http.server` 開出來的網頁。
    fn default() -> Self {
        Self(vec![
            HeaderValue::from_static("http://127.0.0.1:8000"),
            HeaderValue::from_static("http://localhost:8000"),
        ])
    }
}

impl Origins {
    /// 讀取用逗號分開的來源。不接受 `*`，否則任何網站都能讀寫待辦。
    pub fn parse(list: &str) -> Result<Self, BadOrigin> {
        list.split(',')
            .map(|origin| parse_origin(origin.trim()))
            .collect::<Result<_, _>>()
            .map(Self)
    }

    pub(crate) fn into_layer(self) -> CorsLayer {
        CorsLayer::new()
            .allow_origin(self.0)
            .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE])
            .allow_headers([header::CONTENT_TYPE])
    }
}

fn parse_origin(origin: &str) -> Result<HeaderValue, BadOrigin> {
    let bad = || BadOrigin(origin.to_owned());
    let host = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
        .ok_or_else(bad)?;
    if host.contains('*') || host.parse::<Authority>().is_err() {
        return Err(bad());
    }
    HeaderValue::from_str(origin).map_err(|_| bad())
}

/// 來源的格式不對。
#[derive(Debug)]
pub struct BadOrigin(String);

impl fmt::Display for BadOrigin {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "來源「{}」不對，要寫成 http://localhost:8000 這種格式，結尾沒有斜線，也不能用 *",
            self.0
        )
    }
}

impl std::error::Error for BadOrigin {}

/// 只回應網址主機是本機的請求。
///
/// 惡意網站可以讓自己的網域指向 127.0.0.1（DNS rebinding），瀏覽器會當成同一個網站，
/// 不檢查跨來源規則。這時 `Host` 仍是那個網域，所以在這裡擋下。
pub(crate) async fn require_local_host(request: Request, next: Next) -> Response {
    let is_local = match request.headers().get(header::HOST) {
        Some(host) => host
            .to_str()
            .ok()
            .and_then(|host| host.parse::<Authority>().ok())
            .is_some_and(|host| matches!(host.host(), "127.0.0.1" | "localhost" | "[::1]")),
        // 瀏覽器一定會送 Host，沒有的是測試或其他程式。
        None => true,
    };
    if is_local {
        return next.run(request).await;
    }
    let body = Json(json!({ "error": "只接受本機網址的請求" }));
    (StatusCode::FORBIDDEN, body).into_response()
}
