# 7. 待辦後端

[目錄](README.md)

`scroll-api` 是一個網路服務：別的程式送來請求，它就新增、修改或刪除待辦，存進資料庫。

規則已經在上一章寫好了，這裡只要把規則接上網路和資料庫。

## 哪個網址做什麼事

出處：[scroll-api/src/lib.rs](../../crates/scroll-api/src/lib.rs) 的 `app`

```rust
.route("/todos", get(list).post(create))
.route("/todos/{id}", patch(set_done).delete(remove))
```

`GET /todos` 交給 `list`，`POST /todos` 交給 `create`，以此類推。這裡用的是 **axum** 套件。

## 處理一個請求

出處：[scroll-api/src/lib.rs](../../crates/scroll-api/src/lib.rs) 的 `create`

```rust
async fn create(
    State(store): State<Store>,
    body: Result<Json<NewTodo>, JsonRejection>,
) -> Result<(StatusCode, Json<Todo>), ApiError> {
    let Json(new) = body?;
    let text = TodoText::try_from(new.text)?;
    Ok((StatusCode::CREATED, Json(store.add(text).await?)))
}
```

只有三行，卻處理了好幾種失敗。先看參數：axum 會照型別準備好資料，`State` 是共用的儲存處，`Json<NewTodo>` 是解析好的請求內容。

`let Json(new) = …` 是**拆開**外面那層 `Json`，把裡面的東西取名為 `new`。

## `?`：失敗就往外交

每個 `?` 的意思都一樣：

- 成功：拿出裡面的值，繼續往下。
- 失敗：立刻離開這個函式，把錯誤交給呼叫的人。

所以這三行可以讀成：解析內容，不行就離開；檢查文字，不行就離開；存起來，不行就離開；最後回傳「已建立」。

## 不同的錯誤怎麼合在一起

三個 `?` 遇到的錯誤型別都不同，函式卻只回傳 `ApiError`。因為專案寫好了轉換的方式：

出處：[error.rs](../../crates/scroll-api/src/error.rs) 的 `impl From<TextError> for ApiError`

```rust
impl From<TextError> for ApiError {
    fn from(error: TextError) -> Self {
        Self::Text(error)
    }
}
```

`?` 看到型別不一樣，就會自動使用這個 `From` 來轉換。

最後在同一個地方，把每種錯誤變成網路上通用的狀態碼：

出處：[error.rs](../../crates/scroll-api/src/error.rs) 的 `impl IntoResponse for ApiError`

```rust
Self::Full(error) => (StatusCode::CONFLICT, error.to_string()),
Self::Text(error) => (StatusCode::UNPROCESSABLE_ENTITY, error.to_string()),
Self::NotFound => (StatusCode::NOT_FOUND, "找不到這筆待辦".to_owned()),
```

`NOT_FOUND` 就是網頁上常見的 404。如果是資料庫出錯，細節只印在後端的終端機，不會傳給對方，以免洩漏內部資訊。

## async：等待時先讓別人做事

讀寫資料庫要等一下。如果傻傻地等，這段時間其他請求都會卡住。

- `async fn` 表示「這個函式中途可能要等」。
- `.await` 表示「在這裡等結果，等的時候可以先去處理別的請求」。

像餐廳的服務生：點完餐把單子送進廚房，不會站在廚房門口等，而是先去服務下一桌。

負責安排這些工作的是 **tokio** 套件，`main` 上面的 `#[tokio::main]` 就是在啟動它：

出處：[scroll-api/src/main.rs](../../crates/scroll-api/src/main.rs) 的 `main`

```rust
#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
```

`Box<dyn Error>` 是「隨便哪一種錯誤都可以」，適合用在程式最外層。

## 交易：要嘛全部成功，要嘛當作沒發生

假設卷軸有 29 筆，兩個請求同時進來。兩邊都先看到「還有一個空位」，然後都寫進去，就變成 31 筆了。

所以「看有沒有空位」和「寫進去」必須當成**一件事**，這叫**交易**：

出處：[store.rs](../../crates/scroll-api/src/store.rs) 的 `Store::add`

```rust
let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
let mut scroll = load(&mut *tx).await?;
// ……
scroll.push(todo.clone())?;
// ……
tx.commit().await?;
Ok(todo)
```

1. `BEGIN IMMEDIATE`：先鎖住，別人要寫就得排隊。
2. 讀出目前的卷軸。
3. 用上一章的 `push` 判斷放不放得下。滿了的話，`?` 會直接離開。
4. `commit`：確定寫入。

如果在 `commit` 之前離開，交易會自動取消，資料庫就像什麼都沒發生。這也是**所有權**的功勞：`tx` 的主人是這個函式，函式一結束它就會被清掉，清掉時順便取消交易。

## 測試時不用真的開伺服器

出處：[tests/todos.rs](../../crates/scroll-api/tests/todos.rs) 的 `new_scroll_is_empty`

```rust
#[tokio::test]
async fn new_scroll_is_empty() {
    assert_eq!(list(&new_app().await).await, json!([]));
}
```

`new_app` 會準備一個只存在記憶體裡的資料庫。每個測試各用一個，互不影響，也不會在電腦上留下檔案。

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=use%20std%3A%3Anum%3A%3AParseIntError%3B%0A%0A%23%5Bderive%28Debug%29%5D%0Aenum%20OrderError%20%7B%0A%20%20%20%20NotNumber%2C%0A%20%20%20%20TooMany%2C%0A%7D%0A%0Aimpl%20From%3CParseIntError%3E%20for%20OrderError%20%7B%0A%20%20%20%20fn%20from%28_%3A%20ParseIntError%29%20-%3E%20Self%20%7B%0A%20%20%20%20%20%20%20%20Self%3A%3ANotNumber%0A%20%20%20%20%7D%0A%7D%0A%0Afn%20cups%28input%3A%20%26str%29%20-%3E%20Result%3Cu32%2C%20OrderError%3E%20%7B%0A%20%20%20%20let%20n%3A%20u32%20%3D%20input.parse%28%29%3F%3B%0A%20%20%20%20if%20n%20%3E%2030%20%7B%0A%20%20%20%20%20%20%20%20return%20Err%28OrderError%3A%3ATooMany%29%3B%0A%20%20%20%20%7D%0A%20%20%20%20Ok%28n%29%0A%7D%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20cups%28%223%22%29%29%3B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20cups%28%22%E4%B8%89%22%29%29%3B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20cups%28%2299%22%29%29%3B%0A%7D%0A)

```rust
use std::num::ParseIntError;

#[derive(Debug)]
enum OrderError {
    NotNumber,
    TooMany,
}

impl From<ParseIntError> for OrderError {
    fn from(_: ParseIntError) -> Self {
        Self::NotNumber
    }
}

fn cups(input: &str) -> Result<u32, OrderError> {
    let n: u32 = input.parse()?;
    if n > 30 {
        return Err(OrderError::TooMany);
    }
    Ok(n)
}

fn main() {
    println!("{:?}", cups("3"));
    println!("{:?}", cups("三"));
    println!("{:?}", cups("99"));
}
```

1. 執行，看看三筆輸入各得到什麼。
2. 刪掉 `impl From<ParseIntError> for OrderError` 那一段，看看編譯器怎麼說。

<details>
<summary>會發生什麼事</summary>

1. `"3"` 得到 `Ok(3)`；`"三"` 不是數字，得到 `Err(NotNumber)`；`"99"` 得到 `Err(TooMany)`。
2. 編譯失敗，訊息裡有 `` expected `OrderError`, found `ParseIntError` ``，意思是「這裡要的是 `OrderError`，你給的卻是 `ParseIntError`」。沒有 `From`，`?` 就不知道怎麼轉換。

</details>

## 重點

- `?` 讓主要流程保持乾淨，失敗就往外交。
- 寫好 `From`，不同的錯誤就能合成一種。
- `.await` 等待時會讓出位置。
- 要一起成功的事，放進同一個交易。

想在自己的電腦上啟動後端，看[在 Windows 上編譯和執行](../windows.md)。

上一章：[把規則寫進型別](06-types.md)
下一章：[桌面版](08-desktop.md)
