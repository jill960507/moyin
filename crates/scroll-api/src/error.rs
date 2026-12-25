//! 後端可能發生的錯誤，以及每種錯誤對應的 HTTP 狀態碼。

use axum::Json;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use scroll_types::{ScrollFull, TextError};
use serde_json::json;

#[derive(Debug)]
pub enum ApiError {
    /// 卷軸已滿。
    Full(ScrollFull),
    /// 待辦內容不合格。
    Text(TextError),
    /// 沒有這筆待辦。
    NotFound,
    /// 網址裡的編號不是整數。
    BadId,
    /// 請求內容不是我們要的 JSON；裡面是 axum 判斷的狀態碼。
    BadBody(StatusCode),
    /// 資料庫出錯，或裡面存了不合規則的資料。
    Database(sqlx::Error),
}

// 有了這些 From，程式裡寫 `?` 就會自動把各種錯誤轉成 ApiError。
impl From<ScrollFull> for ApiError {
    fn from(error: ScrollFull) -> Self {
        Self::Full(error)
    }
}

impl From<TextError> for ApiError {
    fn from(error: TextError) -> Self {
        Self::Text(error)
    }
}

impl From<PathRejection> for ApiError {
    fn from(_: PathRejection) -> Self {
        Self::BadId
    }
}

impl From<JsonRejection> for ApiError {
    fn from(error: JsonRejection) -> Self {
        Self::BadBody(error.status())
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            Self::Full(error) => (StatusCode::CONFLICT, error.to_string()),
            Self::Text(error) => (StatusCode::UNPROCESSABLE_ENTITY, error.to_string()),
            Self::NotFound => (StatusCode::NOT_FOUND, "找不到這筆待辦".to_owned()),
            Self::BadId => (StatusCode::BAD_REQUEST, "待辦編號要是整數".to_owned()),
            Self::BadBody(status) => (status, "請求內容不是正確的 JSON 格式".to_owned()),
            Self::Database(error) => {
                // 細節只留在後端的終端機，不傳給呼叫的人。
                eprintln!("資料庫錯誤：{error}");
                let message = "後端出錯了，請稍後再試".to_owned();
                (StatusCode::INTERNAL_SERVER_ERROR, message)
            }
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}
