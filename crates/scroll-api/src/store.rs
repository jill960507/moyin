//! 把卷軸存在 SQLite。

use std::path::Path;

use scroll_types::{Scroll, Todo, TodoText};
use sqlx::SqliteExecutor;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions};

use crate::ApiError;

// AUTOINCREMENT 保證刪掉的編號不會再發給別筆待辦。
const CREATE_TABLE: &str = "CREATE TABLE IF NOT EXISTS todos (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    done BOOLEAN NOT NULL DEFAULT FALSE
)";

/// 資料表的一列，還沒檢查過規則。
type Row = (i64, String, bool);

/// 卷軸的儲存處。複製很便宜，每個複本用的是同一個資料庫連線。
#[derive(Clone)]
pub struct Store {
    pool: SqlitePool,
}

impl Store {
    /// 打開資料庫檔，沒有就建立一個。
    pub async fn open(path: &Path) -> Result<Self, sqlx::Error> {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        Self::connect(options).await
    }

    /// 只存在記憶體裡的資料庫，給測試用。
    pub async fn in_memory() -> Result<Self, sqlx::Error> {
        Self::connect(SqliteConnectOptions::new().in_memory(true)).await
    }

    async fn connect(options: SqliteConnectOptions) -> Result<Self, sqlx::Error> {
        // 只有一個人用、最多 30 筆，一條連線就夠。記憶體資料庫會跟著連線一起消失，
        // 所以也不能讓連線因為閒置或太舊而被關掉。
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .idle_timeout(None)
            .max_lifetime(None)
            .connect_with(options)
            .await?;
        sqlx::query(CREATE_TABLE).execute(&pool).await?;
        Ok(Self { pool })
    }

    pub async fn list(&self) -> Result<Scroll, ApiError> {
        load(&self.pool).await
    }

    /// 新增一筆。滿了就回傳錯誤，資料庫不會留下任何東西。
    pub async fn add(&self, text: TodoText) -> Result<Todo, ApiError> {
        // IMMEDIATE 會先鎖住寫入，避免兩個請求同時看到「還有空位」而一起寫進去。
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let mut scroll = load(&mut *tx).await?;
        let row = sqlx::query_as("INSERT INTO todos (text) VALUES (?) RETURNING id, text, done")
            .bind(text.as_str())
            .fetch_one(&mut *tx)
            .await?;
        let todo = to_todo(row)?;
        // 能不能放進去由 Scroll 決定。放不進去就提早離開，沒有 commit 的寫入會自動取消。
        scroll.push(todo.clone())?;
        tx.commit().await?;
        Ok(todo)
    }

    pub async fn set_done(&self, id: i64, done: bool) -> Result<Todo, ApiError> {
        let row = sqlx::query_as("UPDATE todos SET done = ? WHERE id = ? RETURNING id, text, done")
            .bind(done)
            .bind(id)
            .fetch_optional(&self.pool)
            .await?;
        to_todo(row.ok_or(ApiError::NotFound)?)
    }

    pub async fn remove(&self, id: i64) -> Result<(), ApiError> {
        let result = sqlx::query("DELETE FROM todos WHERE id = ?")
            .bind(id)
            .execute(&self.pool)
            .await?;
        if result.rows_affected() == 0 {
            return Err(ApiError::NotFound);
        }
        Ok(())
    }
}

async fn load(db: impl SqliteExecutor<'_>) -> Result<Scroll, ApiError> {
    let rows: Vec<Row> = sqlx::query_as("SELECT id, text, done FROM todos ORDER BY id")
        .fetch_all(db)
        .await?;
    let todos = rows
        .into_iter()
        .map(to_todo)
        .collect::<Result<Vec<_>, _>>()?;
    Scroll::try_from(todos).map_err(corrupt)
}

fn to_todo((id, text, done): Row) -> Result<Todo, ApiError> {
    let text = TodoText::try_from(text).map_err(corrupt)?;
    Ok(Todo { id, text, done })
}

/// 資料庫裡的東西不合規則，代表檔案被別的程式改過。這是後端的問題，不是呼叫者的錯。
fn corrupt(error: impl std::error::Error + Send + Sync + 'static) -> ApiError {
    ApiError::Database(sqlx::Error::Decode(Box::new(error)))
}
