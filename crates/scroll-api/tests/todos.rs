//! 用真的 HTTP 請求測整個 API，資料庫放在記憶體裡，每個測試各用一個。

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use http_body_util::BodyExt;
use scroll_api::{ApiError, Origins, Store};
use scroll_types::{MAX_TODOS, TodoText};
use serde_json::{Value, json};
use tower::ServiceExt;

fn app(store: Store) -> Router {
    scroll_api::app(store, Origins::default())
}

async fn new_app() -> Router {
    app(Store::in_memory().await.unwrap())
}

/// 送出一個請求，回傳狀態碼和 JSON 內容（沒有內容時是 null）。
async fn send(
    app: &Router,
    method: Method,
    path: &str,
    body: impl Into<Body>,
) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(method)
        .uri(path)
        .header(header::CONTENT_TYPE, "application/json")
        .body(body.into())
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let json = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).expect("回應應該是 JSON")
    };
    (status, json)
}

async fn add(app: &Router, text: &str) -> (StatusCode, Value) {
    let body = json!({ "text": text }).to_string();
    send(app, Method::POST, "/todos", body).await
}

async fn list(app: &Router) -> Value {
    let (status, todos) = send(app, Method::GET, "/todos", "").await;
    assert_eq!(status, StatusCode::OK);
    todos
}

async fn fill(app: &Router) {
    for i in 0..MAX_TODOS {
        assert_eq!(add(app, &format!("功課 {i}")).await.0, StatusCode::CREATED);
    }
}

#[tokio::test]
async fn new_scroll_is_empty() {
    assert_eq!(list(&new_app().await).await, json!([]));
}

#[tokio::test]
async fn added_todos_are_listed_in_order() {
    let app = new_app().await;
    let (status, first) = add(&app, "  晨起靜坐  ").await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(first["text"], "晨起靜坐");
    assert_eq!(first["done"], false);
    let (_, second) = add(&app, "抄寫心經").await;

    assert_eq!(list(&app).await, json!([first, second]));
}

#[tokio::test]
async fn todo_can_be_completed_and_reopened() {
    let app = new_app().await;
    let (_, other) = add(&app, "別動我").await;
    let (_, todo) = add(&app, "泡一壺茶").await;
    let path = format!("/todos/{}", todo["id"]);

    for done in [true, false] {
        let body = json!({ "done": done }).to_string();
        let (status, updated) = send(&app, Method::PATCH, &path, body).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(updated["done"], done);
        assert_eq!(list(&app).await, json!([other, updated]));
    }
}

#[tokio::test]
async fn todo_can_be_deleted_and_its_id_is_not_reused() {
    let app = new_app().await;
    let (_, keep) = add(&app, "留下").await;
    let (_, gone) = add(&app, "刪掉").await;
    let path = format!("/todos/{}", gone["id"]);

    let (status, _) = send(&app, Method::DELETE, &path, "").await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(list(&app).await, json!([keep]));

    let (_, next) = add(&app, "新的").await;
    assert_ne!(next["id"], gone["id"]);
}

#[tokio::test]
async fn todo_beyond_the_limit_is_rejected() {
    let app = new_app().await;
    fill(&app).await;
    let before = list(&app).await;

    let (status, body) = add(&app, "多一件").await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert!(
        body["error"]
            .as_str()
            .unwrap()
            .contains(&MAX_TODOS.to_string())
    );
    assert_eq!(list(&app).await, before);
}

#[tokio::test]
async fn deleting_makes_room_again() {
    let app = new_app().await;
    fill(&app).await;
    let path = format!("/todos/{}", list(&app).await[0]["id"]);
    send(&app, Method::DELETE, &path, "").await;

    assert_eq!(add(&app, "補上").await.0, StatusCode::CREATED);
    assert_eq!(add(&app, "又滿了").await.0, StatusCode::CONFLICT);
}

/// 兩個後端開同一個檔案、同時搶著新增，也不能超過上限。
#[tokio::test(flavor = "multi_thread")]
async fn simultaneous_adds_cannot_exceed_the_limit() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("todos.db");
    let stores = [
        Store::open(&path).await.unwrap(),
        Store::open(&path).await.unwrap(),
    ];

    let tasks: Vec<_> = (0..MAX_TODOS * 3)
        .map(|i| {
            let store = stores[i % 2].clone();
            let text = TodoText::try_from(format!("功課 {i}")).unwrap();
            tokio::spawn(async move { store.add(text).await })
        })
        .collect();
    let mut added = 0;
    for task in tasks {
        match task.await.unwrap() {
            Ok(_) => added += 1,
            Err(ApiError::Full(_)) => {}
            Err(other) => panic!("不該出現的錯誤：{other:?}"),
        }
    }

    assert_eq!(added, MAX_TODOS);
    assert_eq!(stores[0].list().await.unwrap().todos().len(), MAX_TODOS);
}

#[tokio::test]
async fn todos_survive_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("todos.db");
    let before = {
        let app = app(Store::open(&path).await.unwrap());
        add(&app, "睡前感恩").await;
        list(&app).await
    };

    let restarted = app(Store::open(&path).await.unwrap());
    assert_eq!(list(&restarted).await, before);
}

#[tokio::test]
async fn invalid_text_is_rejected_with_a_reason() {
    let app = new_app().await;
    for text in ["", " 　 ", &"靜".repeat(25)] {
        let (status, body) = add(&app, text).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert!(body["error"].is_string());
    }
    assert_eq!(list(&app).await, json!([]));
}

#[tokio::test]
async fn unknown_todo_is_not_found() {
    let app = new_app().await;
    let (status, _) = send(&app, Method::PATCH, "/todos/404", r#"{"done":true}"#).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = send(&app, Method::DELETE, "/todos/404", "").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn malformed_requests_get_json_errors() {
    let app = new_app().await;
    let (_, todo) = add(&app, "散步").await;
    let path = format!("/todos/{}", todo["id"]);

    for (method, path, body, expected) in [
        (Method::POST, "/todos", "{", StatusCode::BAD_REQUEST),
        (
            Method::POST,
            "/todos",
            "{}",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (Method::PATCH, &path, "{}", StatusCode::UNPROCESSABLE_ENTITY),
        (Method::DELETE, "/todos/abc", "", StatusCode::BAD_REQUEST),
    ] {
        let (status, reply) = send(&app, method, path, body).await;
        assert_eq!(status, expected);
        assert!(reply["error"].is_string());
    }
    assert_eq!(list(&app).await, json!([todo]));
}
