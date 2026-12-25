use super::*;

fn text(raw: &str) -> Result<TodoText, TextError> {
    TodoText::try_from(raw.to_owned())
}

fn todo(id: i64) -> Todo {
    Todo {
        id,
        text: text("抄寫心經").unwrap(),
        done: false,
    }
}

fn full_scroll() -> Scroll {
    let mut scroll = Scroll::default();
    for id in 0..MAX_TODOS as i64 {
        scroll.push(todo(id)).unwrap();
    }
    scroll
}

#[test]
fn todo_beyond_the_limit_is_rejected() {
    let mut scroll = full_scroll();
    let before = scroll.clone();
    assert_eq!(scroll.push(todo(99)), Err(ScrollFull));
    assert_eq!(scroll, before);
}

#[test]
fn can_add_agrees_with_scroll() {
    assert!(can_add(MAX_TODOS - 1));
    assert!(!can_add(MAX_TODOS));
}

#[test]
fn json_cannot_bypass_the_limit() {
    let mut todos: Vec<Todo> = full_scroll().into();
    let full = serde_json::to_string(&todos).unwrap();
    assert_eq!(
        serde_json::from_str::<Scroll>(&full).unwrap(),
        full_scroll()
    );

    todos.push(todo(99));
    let too_many = serde_json::to_string(&todos).unwrap();
    assert!(serde_json::from_str::<Scroll>(&too_many).is_err());
}

#[test]
fn text_is_tidied_like_the_original() {
    assert_eq!(
        text("  泡一壺茶 \n　品香 ").unwrap().as_str(),
        "泡一壺茶 品香"
    );
}

#[test]
fn blank_text_is_rejected() {
    assert_eq!(text(""), Err(TextError::Empty));
    assert_eq!(text(" 　\n"), Err(TextError::Empty));
}

#[test]
fn text_length_counts_characters_not_bytes() {
    assert!(text(&"靜".repeat(MAX_TEXT_CHARS)).is_ok());
    assert_eq!(
        text(&"靜".repeat(MAX_TEXT_CHARS + 1)),
        Err(TextError::TooLong)
    );
}

#[test]
fn json_cannot_bypass_the_text_rules() {
    let blank = r#"{"id":1,"text":"  ","done":false}"#;
    assert!(serde_json::from_str::<Todo>(blank).is_err());
}
