//! 把卷軸存在 SQLite。

use std::collections::HashSet;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use scroll_types::{LocalScroll, Scroll, SyncReply, Todo, TodoText, merge, new_id};
use sqlx::SqliteExecutor;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqlitePool, SqlitePoolOptions};

use crate::ApiError;

const CREATE_TODOS: &str = "CREATE TABLE IF NOT EXISTS todos (
    id   INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    done BOOLEAN NOT NULL DEFAULT FALSE
)";

/// 刪除過的編號。裝置送來這些編號時，就知道是刪掉的，不是新增的。
const CREATE_REMOVED: &str = "CREATE TABLE removed (id INTEGER PRIMARY KEY)";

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
        prepare_tables(&pool).await?;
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
        // 卷軸照編號排，最後一筆就是最大的。
        let newest = scroll.todos().last().map_or(0, |todo| todo.id);
        let todo = Todo {
            id: new_id(now_ms(), random(), newest),
            text,
            done: false,
        };
        // 能不能放進去由 Scroll 決定，放不進去就提早離開。
        scroll.push(todo.clone())?;
        save(&mut tx, &todo).await?;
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
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        if !delete(&mut tx, id).await? {
            return Err(ApiError::NotFound);
        }
        tx.commit().await?;
        Ok(())
    }

    /// 把裝置送來的卷軸併進來。全部成功才會寫入，中途出錯就完全不變。
    pub async fn sync(&self, device: &LocalScroll) -> Result<SyncReply, ApiError> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let before = load(&mut *tx).await?;
        let gone: HashSet<i64> = sqlx::query_scalar("SELECT id FROM removed")
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();
        let merged = merge(before.clone(), |id| gone.contains(&id), device);
        for id in merged.removed {
            delete(&mut tx, id).await?;
        }
        for todo in merged.reply.scroll.todos() {
            if !before.todos().contains(todo) {
                save(&mut tx, todo).await?;
            }
        }
        tx.commit().await?;
        Ok(merged.reply)
    }
}

/// 建立資料表。沒有 `removed` 的是還不能同步的舊資料庫，待辦編號是 1、2、3……，
/// 換了資料庫就會重複，所以把它們移到 [`new_id`] 的範圍，順序不變。
async fn prepare_tables(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query(CREATE_TODOS).execute(&mut *tx).await?;
    let ready: Option<i64> =
        sqlx::query_scalar("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'removed'")
            .fetch_optional(&mut *tx)
            .await?;
    if ready.is_none() {
        sqlx::query(CREATE_REMOVED).execute(&mut *tx).await?;
        sqlx::query("UPDATE todos SET id = id + ?")
            .bind(new_id(now_ms(), random(), 0))
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await
}

/// 新增一筆，已經有同編號的就更新完成狀態。
async fn save(db: &mut SqliteConnection, todo: &Todo) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO todos (id, text, done) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET done = excluded.done",
    )
    .bind(todo.id)
    .bind(todo.text.as_str())
    .bind(todo.done)
    .execute(db)
    .await?;
    Ok(())
}

/// 刪除一筆並記下編號。回傳原本有沒有這一筆。
async fn delete(db: &mut SqliteConnection, id: i64) -> Result<bool, sqlx::Error> {
    sqlx::query("INSERT OR IGNORE INTO removed (id) VALUES (?)")
        .bind(id)
        .execute(&mut *db)
        .await?;
    let result = sqlx::query("DELETE FROM todos WHERE id = ?")
        .bind(id)
        .execute(db)
        .await?;
    Ok(result.rows_affected() > 0)
}

fn now_ms() -> i64 {
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH);
    elapsed.map_or(0, |time| time.as_millis() as i64)
}

/// 只用來避免撞號，不需要很隨機，所以用現在時間的奈秒，不另外加亂數套件。
fn random() -> u32 {
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH);
    elapsed.map_or(0, |time| time.subsec_nanos() / 100)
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
