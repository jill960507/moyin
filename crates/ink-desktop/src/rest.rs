//! 閒置省電：沒有人操作時畫慢一點。做法和數值照網頁版的 `docs/js/rest.js`。

use std::time::Duration;

/// 幾秒沒有操作算閒置。
const REST_AFTER: f32 = 20.0;
const ACTIVE_FPS: f64 = 60.0;
const REST_FPS: f64 = 30.0;
/// 提早一點醒來，剩下的時間交給螢幕同步去等，才不會錯過這次螢幕更新。
const EARLY: Duration = Duration::from_millis(4);

/// 記錄多久沒有人操作。
#[derive(Default)]
pub struct Rest {
    idle: f32,
}

impl Rest {
    /// 過了 `dt` 秒，這段時間有沒有操作（`acted`）。回傳現在算不算閒置。
    pub fn update(&mut self, acted: bool, dt: f32) -> bool {
        self.idle = if acted { 0.0 } else { self.idle + dt };
        self.idle >= REST_AFTER
    }
}

/// 這一格已經花了 `spent`，還要睡多久再畫下一格。
pub fn wait(spent: Duration, resting: bool) -> Duration {
    let fps = if resting { REST_FPS } else { ACTIVE_FPS };
    Duration::from_secs_f64(1.0 / fps).saturating_sub(spent + EARLY)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rests_only_after_a_while_and_wakes_at_once() {
        let mut rest = Rest::default();
        assert!(!rest.update(false, REST_AFTER - 1.0));
        assert!(rest.update(false, 1.5));
        assert!(!rest.update(true, 0.1));
        assert!(!rest.update(false, 0.1));
    }

    #[test]
    fn resting_waits_longer_and_slow_frames_do_not_wait() {
        let spent = Duration::from_millis(2);
        assert!(wait(spent, true) > wait(spent, false));
        assert_eq!(wait(Duration::from_secs(1), true), Duration::ZERO);
    }
}
