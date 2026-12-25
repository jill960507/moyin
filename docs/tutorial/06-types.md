# 6. 把規則寫進型別

[目錄](README.md)

待辦有兩條規則：內容不能空白、最多 24 個字；整個卷軸最多 30 筆。

最容易想到的做法，是在每個用到的地方都檢查一次。但只要漏掉一個地方，壞資料就溜進去了。`scroll-types` 換一個做法：**讓不合格的資料根本建立不出來。**

## 包一層，把門關起來

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `TodoText`

```rust
pub struct TodoText(String);
```

`TodoText` 裡面就只有一個字串，但這個字串**沒有公開**，別的 crate 不能直接塞東西進去。這種「包一層」的寫法叫 **newtype**。

所以只要看到 `TodoText`，就知道內容一定檢查過了，後面的程式不用再查一次。

## enum：把所有可能列出來

內容不合格的原因只有兩種：

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `TextError`

```rust
pub enum TextError {
    Empty,
    TooLong,
}
```

**enum** 表示「一定是其中一種」，不會出現第三種。

要處理時用 `match`，一種一種列出來：

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `impl fmt::Display for TextError`

```rust
match self {
    Self::Empty => write!(f, "待辦內容不能是空白"),
    Self::TooLong => write!(f, "待辦內容最多 {MAX_TEXT_CHARS} 個字"),
}
```

漏掉任何一種就編譯不過。以後多加一種原因，編譯器會帶你找到每一個要補的地方。

墨煙核心也用了 enum：待辦的墨煙從 `Edge::Right` 或 `Edge::Bottom` 飄進來，不可能傳進別的方向。

## Result：成功或失敗，一定要處理

唯一的入口長這樣：

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `impl TryFrom<String> for TodoText`

```rust
fn try_from(raw: String) -> Result<Self, Self::Error> {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        Err(TextError::Empty)
    } else if text.chars().count() > MAX_TEXT_CHARS {
        Err(TextError::TooLong)
    } else {
        Ok(Self(text))
    }
}
```

**`Result`** 也是一個 enum，只有兩種可能：

- `Ok(…)`：成功，裡面是結果。
- `Err(…)`：失敗，裡面是原因。

想拿到裡面的 `TodoText`，就要先處理失敗的情況，不會默默漏掉。

其他細節：

- `split_whitespace` 用空白切開，再用一個空格接回去。所以頭尾空白會消失，中間連續的空白會變成一個。
- 數字數用 `chars().count()`，不是 `len()`。`len()` 算的是**位元組**，一個常見的中文字佔 3 個，24 個字會被當成 72。
- `TryFrom` 是 Rust 表示「可能失敗的轉換」的標準寫法。一定會成功的轉換則用 `From`。

## 卷軸也關起來

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `Scroll::push`

```rust
pub fn push(&mut self, todo: Todo) -> Result<(), ScrollFull> {
    if !can_add(self.0.len()) {
        return Err(ScrollFull);
    }
    self.0.push(todo);
    Ok(())
}
```

`Scroll` 裡面是一串待辦，同樣不公開，只能用 `push` 一筆一筆加入。滿了就回傳 `ScrollFull`，內容不變。

- `self.0` 是「第一個欄位」，因為 `Scroll` 的欄位沒有名字。
- `Result<(), ScrollFull>` 的 `()` 表示「成功了，但沒有東西要給你」。

上限從 10 改成 30 時，這個函式一行都不用動。

## 從 JSON 進來也要檢查

待辦會存成 **JSON**，一種程式之間交換資料的文字格式。用 **serde** 這個套件，轉換的程式可以自動產生：

出處：[scroll-types/src/lib.rs](../../crates/scroll-types/src/lib.rs) 的 `TodoText`

```rust
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct TodoText(String);
```

`Serialize` 是轉成 JSON，`Deserialize` 是從 JSON 讀進來。

關鍵在第二行：`try_from` 要求讀進來時，**一定要經過剛才那個檢查**。沒有它的話，任何人改一下檔案，就能繞過規則放進空白的待辦。測試也確認了這件事：

出處：[scroll-types/src/tests.rs](../../crates/scroll-types/src/tests.rs) 的 `json_cannot_bypass_the_text_rules`

```rust
let blank = r#"{"id":1,"text":"  ","done":false}"#;
assert!(serde_json::from_str::<Todo>(blank).is_err());
```

（`r#"…"#` 是裡面可以直接寫雙引號的字串。）

## 試試看

例子：獨立的小程式，[在 Playground 打開](https://play.rust-lang.org/?version=stable&mode=debug&edition=2024&code=const%20MAX%3A%20usize%20%3D%2010%3B%0A%0A%23%5Bderive%28Debug%29%5D%0Astruct%20TodoText%28String%29%3B%0A%0A%23%5Bderive%28Debug%29%5D%0Aenum%20TextError%20%7B%0A%20%20%20%20Empty%2C%0A%20%20%20%20TooLong%2C%0A%7D%0A%0Aimpl%20TryFrom%3C%26str%3E%20for%20TodoText%20%7B%0A%20%20%20%20type%20Error%20%3D%20TextError%3B%0A%0A%20%20%20%20fn%20try_from%28raw%3A%20%26str%29%20-%3E%20Result%3CSelf%2C%20TextError%3E%20%7B%0A%20%20%20%20%20%20%20%20let%20words%3A%20Vec%3C_%3E%20%3D%20raw.split_whitespace%28%29.collect%28%29%3B%0A%20%20%20%20%20%20%20%20let%20text%20%3D%20words.join%28%22%20%22%29%3B%0A%20%20%20%20%20%20%20%20if%20text.is_empty%28%29%20%7B%0A%20%20%20%20%20%20%20%20%20%20%20%20Err%28TextError%3A%3AEmpty%29%0A%20%20%20%20%20%20%20%20%7D%20else%20if%20text.chars%28%29.count%28%29%20%3E%20MAX%20%7B%0A%20%20%20%20%20%20%20%20%20%20%20%20Err%28TextError%3A%3ATooLong%29%0A%20%20%20%20%20%20%20%20%7D%20else%20%7B%0A%20%20%20%20%20%20%20%20%20%20%20%20Ok%28Self%28text%29%29%0A%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%7D%0A%7D%0A%0Afn%20main%28%29%20%7B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20TodoText%3A%3Atry_from%28%22%20%20%E6%B3%A1%E4%B8%80%E5%A3%BA%E8%8C%B6%20%20%20%E5%93%81%E9%A6%99%20%22%29%29%3B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20TodoText%3A%3Atry_from%28%22%20%20%20%22%29%29%3B%0A%20%20%20%20println%21%28%22%7B%3A%3F%7D%22%2C%20TodoText%3A%3Atry_from%28%22%E4%B8%80%E4%BA%8C%E4%B8%89%E5%9B%9B%E4%BA%94%E5%85%AD%E4%B8%83%E5%85%AB%E4%B9%9D%E5%8D%81%E5%A4%9A%22%29%29%3B%0A%7D%0A)

```rust
const MAX: usize = 10;

#[derive(Debug)]
struct TodoText(String);

#[derive(Debug)]
enum TextError {
    Empty,
    TooLong,
}

impl TryFrom<&str> for TodoText {
    type Error = TextError;

    fn try_from(raw: &str) -> Result<Self, TextError> {
        let words: Vec<_> = raw.split_whitespace().collect();
        let text = words.join(" ");
        if text.is_empty() {
            Err(TextError::Empty)
        } else if text.chars().count() > MAX {
            Err(TextError::TooLong)
        } else {
            Ok(Self(text))
        }
    }
}

fn main() {
    println!("{:?}", TodoText::try_from("  泡一壺茶   品香 "));
    println!("{:?}", TodoText::try_from("   "));
    println!("{:?}", TodoText::try_from("一二三四五六七八九十多"));
}
```

1. 執行，看看三個內容各得到什麼。
2. 把 `chars().count()` 改成 `len()`，再執行一次。

<details>
<summary>會發生什麼事</summary>

1. 第一個是 `Ok(TodoText("泡一壺茶 品香"))`，多餘的空白不見了；第二個是 `Err(Empty)`；第三個是 `Err(TooLong)`。
2. 第一個也變成 `Err(TooLong)`。它只有 7 個字（含一個空格），但有 19 個位元組，超過了這個例子的上限 10。

</details>

## 重點

- 把欄位藏起來，只留一個會檢查的入口，規則就繞不過去。
- enum 列出所有可能，`match` 確保每種都處理。
- `Result` 讓「可能失敗」寫在型別上，看得見也躲不掉。

上一章：[把 Rust 放進網頁](05-wasm.md)
下一章：[待辦後端](07-backend.md)
