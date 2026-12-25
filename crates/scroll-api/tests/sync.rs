//! 用真的 HTTP 請求測同步，以及哪些網頁可以連進來。合併規則的細節在 `scroll-types` 測。

use std::path::Path;

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, Response, StatusCode, header};
use http_body_util::BodyExt;
use scroll_api::{Origins, Store, app};
use scroll_types::{LocalScroll, SyncReply, Todo, TodoText, new_id};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool};
use tower::ServiceExt;

const PAGE: &str = "http://localhost:8000";

async fn send(app: &Router, request: Request<Body>) -> Response<Body> {
    app.clone().oneshot(request).await.unwrap()
}

fn sync_request(device: &LocalScroll) -> Request<Body> {
    Request::post("/sync")
        .header(header::CONTENT_TYPE, "application/json")
        .body(serde_json::to_string(device).unwrap().into())
        .unwrap()
}

async fn sync(app: &Router, device: &mut LocalScroll) {
    device.prepare();
    let sent = device.todos.clone();
    let response = send(app, sync_request(device)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let reply: SyncReply = serde_json::from_slice(&bytes).unwrap();
    device.receive(&sent, reply);
}

async fn open(path: &Path) -> Router {
    app(Store::open(path).await.unwrap(), Origins::default())
}

fn add(device: &mut LocalScroll, text: &str) -> i64 {
    let newest = device.todos.last().map_or(0, |todo| todo.id);
    let id = new_id(1_800_000_000_000, 0, newest);
    device.todos.push(Todo {
        id,
        text: TodoText::try_from(text.to_owned()).unwrap(),
        done: false,
    });
    id
}

#[tokio::test]
async fn deletions_are_remembered_after_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("todos.db");
    let (mut a, mut b) = (LocalScroll::default(), LocalScroll::default());
    {
        let app = open(&path).await;
        add(&mut a, "抄寫心經");
        add(&mut a, "泡一壺茶");
        sync(&app, &mut a).await;
        sync(&app, &mut b).await;
        assert_eq!(a, b);
        a.todos[0].done = true;
        a.todos.remove(1);
        sync(&app, &mut a).await;
    }
    let app = open(&path).await;
    sync(&app, &mut b).await;
    assert_eq!(b, a);
    assert_eq!(b.todos.len(), 1);
    assert!(b.todos[0].done);
}

/// 用 `DELETE /todos/{id}` 刪除的，裝置同步時也不能加回來。
#[tokio::test]
async fn todos_deleted_through_the_rest_api_stay_deleted() {
    let app = app(Store::in_memory().await.unwrap(), Origins::default());
    let mut device = LocalScroll::default();
    let id = add(&mut device, "散步");
    sync(&app, &mut device).await;
    let delete = Request::delete(format!("/todos/{id}")).body(Body::empty());
    let status = send(&app, delete.unwrap()).await.status();
    assert_eq!(status, StatusCode::NO_CONTENT);
    sync(&app, &mut device).await;
    assert!(device.todos.is_empty());
}

/// 加上同步之前的資料庫用 1、2、3 編號，要換成不會重複的編號，內容和順序不變。
#[tokio::test]
async fn old_databases_get_unique_ids() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("todos.db");
    let options = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true);
    let pool = SqlitePool::connect_with(options).await.unwrap();
    for sql in [
        "CREATE TABLE todos (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
         done BOOLEAN NOT NULL DEFAULT FALSE)",
        "INSERT INTO todos (text, done) VALUES ('甲', TRUE), ('乙', FALSE)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let first = Store::open(&path).await.unwrap().list().await.unwrap();
    let todos: Vec<_> = first
        .todos()
        .iter()
        .map(|todo| (todo.text.as_str(), todo.done))
        .collect();
    assert_eq!(todos, [("甲", true), ("乙", false)]);
    assert!(first.todos()[0].id > 1 << 40);
    // 只換一次。
    let again = Store::open(&path).await.unwrap().list().await.unwrap();
    assert_eq!(again, first);
}

#[tokio::test]
async fn a_bad_sync_changes_nothing() {
    let app = app(Store::in_memory().await.unwrap(), Origins::default());
    let mut device = LocalScroll::default();
    add(&mut device, "睡前感恩");
    sync(&app, &mut device).await;

    let body = r#"{"todos":[{"id":5,"text":" ","done":false}],"base":[]}"#;
    let bad = Request::post("/sync")
        .header(header::CONTENT_TYPE, "application/json")
        .body(body.into())
        .unwrap();
    assert_eq!(
        send(&app, bad).await.status(),
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let before = device.clone();
    sync(&app, &mut device).await;
    assert_eq!(device, before);
}

async fn allowed_origin(app: &Router, origin: &str) -> Option<String> {
    let preflight = Request::builder()
        .method(Method::OPTIONS)
        .uri("/sync")
        .header(header::ORIGIN, origin)
        .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
        .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
        .body(Body::empty())
        .unwrap();
    let response = send(app, preflight).await;
    let allowed = response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN);
    allowed.map(|origin| origin.to_str().unwrap().to_owned())
}

#[tokio::test]
async fn only_listed_pages_may_connect() {
    let store = Store::in_memory().await.unwrap();
    let default = app(store.clone(), Origins::default());
    assert_eq!(allowed_origin(&default, PAGE).await.as_deref(), Some(PAGE));
    for origin in ["https://example.com", "http://localhost:8001", "null"] {
        assert_eq!(allowed_origin(&default, origin).await, None);
    }

    let custom = "http://localhost:8001";
    let list = format!("{custom}, http://127.0.0.1:8001");
    let custom_app = app(store, Origins::parse(&list).unwrap());
    let allowed = allowed_origin(&custom_app, custom).await;
    assert_eq!(allowed.as_deref(), Some(custom));
    assert_eq!(allowed_origin(&custom_app, PAGE).await, None);
}

#[test]
fn wildcards_and_malformed_origins_are_rejected() {
    for list in [
        "*",
        "",
        "http://*",
        "localhost:8000",
        "http://localhost:8000/",
        "null",
    ] {
        assert!(Origins::parse(list).is_err(), "{list}");
    }
}

/// 別的網域就算指到 127.0.0.1，也不能用。
#[tokio::test]
async fn requests_for_other_hosts_are_rejected() {
    let app = app(Store::in_memory().await.unwrap(), Origins::default());
    for (host, expected) in [
        ("127.0.0.1:3000", StatusCode::OK),
        ("localhost:3000", StatusCode::OK),
        ("[::1]:3000", StatusCode::OK),
        ("evil.example:3000", StatusCode::FORBIDDEN),
        ("127.0.0.1.evil.example", StatusCode::FORBIDDEN),
    ] {
        let request = Request::get("/todos").header(header::HOST, host);
        let response = send(&app, request.body(Body::empty()).unwrap()).await;
        assert_eq!(response.status(), expected, "{host}");
    }
}
