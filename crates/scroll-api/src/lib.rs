//! 待辦卷軸的後端：把 `/todos` 的 HTTP 請求轉成對 [`Store`] 的操作。
//!
//! 待辦的規則（最多幾筆、內容怎樣才合格）都在 `scroll-types`，這裡只負責轉成 HTTP 回應。

mod access;
mod error;
mod store;

use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{get, patch, post};
use axum::{Json, Router, middleware};
use scroll_types::{LocalScroll, Scroll, SyncReply, Todo, TodoText};
use serde::Deserialize;

pub use access::{BadOrigin, Origins};
pub use error::ApiError;
pub use store::Store;

/// 組出整個 API，只有 `origins` 裡的網頁可以從瀏覽器連進來。測試和正式執行用的是同一個。
pub fn app(store: Store, origins: Origins) -> Router {
    Router::new()
        .route("/todos", get(list).post(create))
        .route("/todos/{id}", patch(set_done).delete(remove))
        .route("/sync", post(sync))
        .with_state(store)
        .layer(origins.into_layer())
        .layer(middleware::from_fn(access::require_local_host))
}

/// `POST /todos` 的內容。`text` 先收成一般字串，再轉成 `TodoText`，錯誤訊息才會清楚。
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewTodo {
    text: String,
}

/// `PATCH /todos/{id}` 的內容。原版只能切換完成狀態，不能改字，這裡也一樣。
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TodoPatch {
    done: bool,
}

async fn list(State(store): State<Store>) -> Result<Json<Scroll>, ApiError> {
    Ok(Json(store.list().await?))
}

async fn create(
    State(store): State<Store>,
    body: Result<Json<NewTodo>, JsonRejection>,
) -> Result<(StatusCode, Json<Todo>), ApiError> {
    let Json(new) = body?;
    let text = TodoText::try_from(new.text)?;
    Ok((StatusCode::CREATED, Json(store.add(text).await?)))
}

/// 裝置送來自己的卷軸，後端合併後回傳結果。規則在 `scroll_types::merge`。
async fn sync(
    State(store): State<Store>,
    body: Result<Json<LocalScroll>, JsonRejection>,
) -> Result<Json<SyncReply>, ApiError> {
    let Json(device) = body?;
    Ok(Json(store.sync(&device).await?))
}

async fn set_done(
    State(store): State<Store>,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<TodoPatch>, JsonRejection>,
) -> Result<Json<Todo>, ApiError> {
    let Path(id) = id?;
    let Json(change) = body?;
    Ok(Json(store.set_done(id, change.done).await?))
}

async fn remove(
    State(store): State<Store>,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    let Path(id) = id?;
    store.remove(id).await?;
    Ok(StatusCode::NO_CONTENT)
}
