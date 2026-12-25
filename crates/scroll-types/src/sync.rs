//! 同步規則：裝置（網頁版、桌面版）和後端各有一份卷軸時，怎麼合成一份。
//!
//! 裝置除了目前的待辦，還記得「上次和後端一致時的樣子」（`base`）。兩者相比就知道
//! 這段期間在這台裝置上新增、改變、刪除了什麼，不必另外記錄每個動作。
//! 後端則記得刪除過的編號。完整說明在 `docs/sync.md`。

use serde::{Deserialize, Serialize};

use crate::{MAX_TODOS, Scroll, Todo, TodoText};

/// 同一毫秒內可以分出幾個編號。毫秒乘上它之後，到 2039 年都還在 JavaScript 能精確表示的
/// 整數範圍（2^53）內。
const IDS_PER_MS: i64 = 4096;

/// 時間派不上用場時，從接下來的幾個編號裡隨機挑一個。
const CATCH_UP_IDS: i64 = 1 << 20;

/// 產生一個新編號：前段是時間，後段是亂數，所以各裝置離線時也能自己產生，不會撞號。
///
/// `now_ms` 是 1970 年起的毫秒數，`newest` 是目前最大的編號（沒有就填 0）。結果一定比 `newest`
/// 大，所以照編號排就是新增的順序。
pub fn new_id(now_ms: i64, random: u32, newest: i64) -> i64 {
    let random = i64::from(random);
    let id = now_ms * IDS_PER_MS + random % IDS_PER_MS;
    if id > newest {
        return id;
    }
    // 時鐘倒退，或是別台裝置的時鐘比較快。不能只加 1，否則會用到剛刪除的編號，
    // 新的待辦就會被當成已經刪除。
    newest + 1 + random % CATCH_UP_IDS
}

/// 第一次打開時的參考，第二件已完成，長按就能看到它化煙。
///
/// 編號固定，所以每台裝置放的是「同一件」，合併後不會變成好幾份。
pub fn default_todos() -> Vec<Todo> {
    [
        (1, "整理書案，物歸其位", false),
        (2, "飲水一盞，潤身靜心", true),
    ]
    .into_iter()
    .map(|(id, text, done)| Todo {
        id,
        text: TodoText(text.to_owned()),
        done,
    })
    .collect()
}

/// 裝置上存的卷軸，也是同步時送給後端的內容。
///
/// `todos` 用 `Vec` 而不是 [`Scroll`]，因為離線時新增的待辦和後端合併後可能超過上限，
/// 放不下的要先留在裝置上，不能丟掉。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocalScroll {
    pub todos: Vec<Todo>,
    /// 上次和後端一致時的樣子。
    pub base: Vec<Todo>,
    /// 改過完成狀態、也送出過，但還沒收到回覆的編號。後端可能已經改了，也可能沒有，
    /// 所以不能再和 `base` 比，要以裝置現在的狀態為準。
    #[serde(default)]
    pub unsure: Vec<i64>,
}

/// 後端合併後的結果。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SyncReply {
    /// 大家共用的卷軸。
    pub scroll: Scroll,
    /// 卷軸滿了，放不進去的待辦。裝置要留著，下次同步會再試。
    pub waiting: Vec<Todo>,
}

impl LocalScroll {
    /// 從來沒用過的裝置。預設待辦也放進 `base`，代表使用者還沒動過它們，
    /// 後端若已經有不同的狀態，就以後端為準。
    pub fn first_time() -> Self {
        Self {
            todos: default_todos(),
            base: default_todos(),
            unsure: Vec::new(),
        }
    }

    /// 準備送出。先存檔再送，送出的內容要留著，收到回覆時交給 [`LocalScroll::receive`]。
    ///
    /// 新的待辦會先記進 `base`。就算後端收下了、回覆卻沒送到，之後在這裡刪除它時，
    /// 後端也會知道要刪。後端其實沒收到也沒關係：[`merge`] 只有在看到刪除紀錄時才會丟掉待辦。
    pub fn prepare(&mut self) {
        for todo in &self.todos {
            match find(&self.base, todo.id) {
                None => self.base.push(todo.clone()),
                Some(base) if base.done != todo.done && !self.unsure.contains(&todo.id) => {
                    self.unsure.push(todo.id);
                }
                Some(_) => {}
            }
        }
    }

    /// 收下後端的結果，並保留送出 `sent` 之後才在這台裝置上做的改變。
    pub fn receive(&mut self, sent: &[Todo], reply: SyncReply) {
        let base: Vec<Todo> = reply.scroll.into();
        let mut todos = base.clone();
        todos.extend(reply.waiting);
        // 送出之後才刪除的。也要看 `base`，因為等回覆時，同一個瀏覽器的另一個分頁可能已經
        // 同步過，`sent` 裡沒有的待辦也可能是在這裡看過又刪掉的。
        todos.retain(|todo| {
            let deleted = find(sent, todo.id)
                .or_else(|| find(&self.base, todo.id))
                .filter(|before| find(&self.todos, todo.id).is_none() && !reopened(before, todo));
            deleted.is_none()
        });
        for mine in &self.todos {
            let before = [find(sent, mine.id), find(&self.base, mine.id)];
            if let Some(todo) = find_mut(&mut todos, mine.id) {
                // 送出之後才改變完成狀態的就保留，其餘以後端為準。
                if before.iter().flatten().any(|todo| todo.done != mine.done) {
                    todo.done = mine.done;
                }
            } else if before[0].is_none() {
                // 送出之後才新增的。送出過卻不在結果裡的，已經在別的裝置刪除了。
                todos.push(mine.clone());
            }
        }
        todos.sort_by_key(|todo| todo.id);
        *self = Self {
            todos,
            base,
            unsure: Vec::new(),
        };
    }
}

/// [`merge`] 的結果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Merged {
    pub reply: SyncReply,
    /// 這次在裝置上刪除、後端要記下來的編號。
    pub removed: Vec<i64>,
}

/// 後端把裝置送來的卷軸併進自己的卷軸。`was_removed` 回答某個編號以前有沒有被刪除過。
pub fn merge(server: Scroll, was_removed: impl Fn(i64) -> bool, device: &LocalScroll) -> Merged {
    let mut todos: Vec<Todo> = server.into();
    let removed: Vec<i64> = device
        .base
        .iter()
        .filter(|base| find(&device.todos, base.id).is_none() && !was_removed(base.id))
        .filter(|base| !find(&todos, base.id).is_some_and(|todo| reopened(base, todo)))
        .map(|todo| todo.id)
        .collect();

    // 先刪再加，空出來的位置才能馬上用。
    todos.retain(|todo| !removed.contains(&todo.id));

    let mut waiting = Vec::new();
    for mine in &device.todos {
        if was_removed(mine.id) {
            continue;
        }
        let Some(todo) = find_mut(&mut todos, mine.id) else {
            // 後端沒有、也沒有刪除紀錄：可能是新的，也可能是後端換了資料庫。兩種都要留下。
            if todos.len() < MAX_TODOS {
                todos.push(mine.clone());
            } else {
                waiting.push(mine.clone());
            }
            continue;
        };
        match find(&device.base, mine.id) {
            // 只有裝置改過才蓋掉後端的。
            Some(base) if base.done != mine.done || device.unsure.contains(&mine.id) => {
                todo.done = mine.done;
            }
            Some(_) => {}
            // 不知道原本是什麼狀態，只要有一邊完成就算完成。
            None => todo.done |= mine.done,
        }
    }
    todos.sort_by_key(|todo| todo.id);
    Merged {
        // 上面只在有空位時才加，所以筆數不會超過上限。
        reply: SyncReply {
            scroll: Scroll(todos),
            waiting,
        },
        removed,
    }
}

/// 裝置看到時已完成，後端卻已經改回未完成。
///
/// 裝置是因為完成了才收服（刪除）它，別處改回來就代表還要做，所以不能刪。
fn reopened(seen: &Todo, now: &Todo) -> bool {
    seen.done && !now.done
}

fn find(todos: &[Todo], id: i64) -> Option<&Todo> {
    todos.iter().find(|todo| todo.id == id)
}

fn find_mut(todos: &mut [Todo], id: i64) -> Option<&mut Todo> {
    todos.iter_mut().find(|todo| todo.id == id)
}

#[cfg(test)]
mod tests;
