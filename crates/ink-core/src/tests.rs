//! P1 的驗收測試對應 docs/plan.md 的 P1，後半是 P2 網頁版需要的行為。

use std::panic::catch_unwind;

use crate::tuning::MAX_DT;
use crate::{Area, Edge, MAX_STRANDS, Node, RESTING_STRANDS, Strand, World};

const DT: f64 = 1.0 / 60.0;

fn desktop() -> Area {
    Area::new(1000.0, 900.0, Node { x: 500.0, y: 450.0 })
}

fn phone() -> Area {
    Area::new(390.0, 450.0, Node { x: 195.0, y: 243.0 })
}

/// 推進 `seconds` 秒，每一格之後都執行一次 `check`。
fn run(world: &mut World, seconds: f64, mut check: impl FnMut(&World)) {
    for _ in 0..(seconds / DT).round() as usize {
        world.step(DT);
        check(world);
    }
}

/// 每縷墨煙到中心的距離（一縷的距離取它所有節點的平均），再除以 `total` 縷。
/// 已經被收服的墨煙算 0，否則近的先消失、剩下遠的，平均反而會變大。
fn mean_distance(world: &World, total: usize) -> f64 {
    let center = world.area.center();
    let sum: f64 = world
        .strands()
        .iter()
        .map(|strand| {
            let nodes = strand.nodes();
            let sum: f64 = nodes
                .iter()
                .map(|n| (n.x - center.x).hypot(n.y - center.y))
                .sum();
            sum / nodes.len() as f64
        })
        .sum();
    sum / total as f64
}

/// 放著不管，直到墨煙滿 42 縷。
fn full_world(seed: u64, area: Area) -> World {
    let mut world = World::new(seed, area);
    // 這裡只是準備，用最大的一格來推進，測試才不會太慢。
    for _ in 0..(100.0 / MAX_DT) as usize {
        world.step(MAX_DT);
    }
    assert_eq!(world.strands().len(), MAX_STRANDS);
    world
}

#[test]
fn same_seed_gives_identical_worlds() {
    let play = |seed| {
        let mut world = World::new(seed, desktop());
        run(&mut world, 20.0, |_| {});
        world.set_pressing(true);
        run(&mut world, 0.8, |_| {});
        world.set_pressing(false);
        run(&mut world, 10.0, |_| {});
        world
    };
    assert_eq!(play(1), play(1));
    assert_ne!(play(1).strands(), play(2).strands());
}

#[test]
fn spawning_stops_at_the_limit() {
    let mut world = World::new(3, desktop());
    let mut most = 0;
    run(&mut world, 150.0, |w| most = most.max(w.strands().len()));
    assert_eq!(most, MAX_STRANDS);
}

#[test]
fn a_strand_spawns_every_two_and_a_half_seconds_unless_pressing() {
    let mut world = World::new(4, desktop());
    assert_eq!(world.strands().len(), 5);
    run(&mut world, 2.4, |_| {});
    assert_eq!(world.strands().len(), 5);
    run(&mut world, 0.2, |_| {});
    assert_eq!(world.strands().len(), 6);
    run(&mut world, 2.5, |_| {});
    assert_eq!(world.strands().len(), 7);

    world.set_pressing(true);
    run(&mut world, 10.0, |w| assert!(w.strands().len() <= 7));
    assert_eq!(world.strands().len(), 0);
}

#[test]
fn live_incense_releases_the_same_smoke_and_counts_only_thoughts() {
    let mut world = World::incense(82, Area::new(640.0, 600.0, Node { x: 320.0, y: 324.0 }));
    let mut scratch = Vec::new();
    let mut positions = |world: &World| {
        let mut points = Vec::new();
        world.paint_incense(&mut scratch, |plume| {
            points.extend(plume.iter().map(|point| point.sample.position));
        });
        points
    };
    world.set_spawn_interval(10.0);
    run(&mut world, 2.0, |_| {});
    world.set_pressing(true);
    run(&mut world, 1.0, |_| {});
    let before = positions(&world);
    assert!(!before.is_empty());
    let retained = world.strands()[0].phase();
    world.set_pressing(false);
    world.step(DT);
    let after = positions(&world);
    assert_eq!(before.len(), after.len());
    assert!(
        before
            .iter()
            .zip(after)
            .all(|(a, b)| (a.x - b.x).hypot(a.y - b.y) < 10.0)
    );
    run(&mut world, 30.0, |_| {});
    assert_eq!(world.strands()[0].phase(), retained);
    assert_ne!(positions(&world)[0], before[0]);
    assert_eq!(world.absorbed(), 0);

    let expected = world.strands().len();
    world.release_todo(Edge::Bottom, 100.0);
    assert_eq!(world.strands().len(), expected + 2);
    world.set_pressing(true);
    run(&mut world, 8.0, |_| {});
    assert!(world.strands().is_empty());
    assert_eq!(world.absorbed(), expected);
}

/// 不長按，數 `seconds` 秒內多了幾縷。
fn spawned_in(world: &mut World, seconds: f64) -> usize {
    let before = world.strands().len();
    run(world, seconds, |_| {});
    world.strands().len() - before
}

#[test]
fn the_spawn_interval_can_be_changed() {
    for (interval, expected) in [(0.5, 20), (1.0, 10), (5.0, 2), (10.0, 1)] {
        let mut world = World::new(13, desktop());
        world.set_spawn_interval(interval);
        // 滋生只會發生在某一格上，所以每一縷最多會晚一格。
        let seconds = (interval + DT) * expected as f64;
        assert_eq!(
            spawned_in(&mut world, seconds),
            expected,
            "間隔 {interval} 秒"
        );
    }
}

#[test]
fn a_shorter_interval_counts_the_time_already_waited() {
    let mut world = World::new(14, desktop());
    world.set_spawn_interval(10.0);
    assert_eq!(spawned_in(&mut world, 8.0), 0);
    // 已經等了 8 秒，改短後馬上來一縷，但不會把之前的份一次補齊。
    world.set_spawn_interval(1.0);
    assert_eq!(spawned_in(&mut world, 0.5), 1);
}

#[test]
fn fast_spawning_still_stops_at_the_limit() {
    let mut world = World::new(15, desktop());
    world.set_spawn_interval(0.5);
    let mut most = 0;
    run(&mut world, 40.0, |w| most = most.max(w.strands().len()));
    assert_eq!(most, MAX_STRANDS);
}

#[test]
fn odd_spawn_intervals_are_kept_reasonable() {
    let mut world = World::new(16, desktop());
    let default = world.spawn_interval();
    world.set_spawn_interval(f64::NAN);
    assert_eq!(world.spawn_interval(), default);
    for (odd, same_as) in [(0.0, 0.5), (-3.0, 0.5), (1e9, 10.0), (f64::INFINITY, 10.0)] {
        world.set_spawn_interval(odd);
        assert_eq!(world.spawn_interval(), same_as);
    }
}

/// 長按到全部收服為止：每 0.25 秒平均距離都要下降，而且 5 秒內每一縷都被收服。
fn assert_pulled_in_and_absorbed(world: &mut World) {
    let total = world.strands().len();
    let absorbed_before = world.absorbed();
    let mut last = mean_distance(world, total);
    world.set_pressing(true);
    for quarter in 1..=20 {
        run(world, 0.25, |_| {});
        let now = mean_distance(world, total);
        assert!(
            now < last,
            "第 {quarter} 次取樣，平均距離從 {last} 變成 {now}"
        );
        last = now;
        if world.strands().is_empty() {
            break;
        }
    }
    assert_eq!(world.strands().len(), 0);
    assert_eq!(world.absorbed() - absorbed_before, total);
}

#[test]
fn a_long_press_pulls_in_and_absorbs_every_strand() {
    for area in [desktop(), phone()] {
        for seed in 0..10 {
            // 開場不久只有幾縷，和放到滿 42 縷，兩種都要成立。
            assert_pulled_in_and_absorbed(&mut World::new(seed, area));
            assert_pulled_in_and_absorbed(&mut full_world(seed, area));
        }
    }
}

#[test]
fn pressing_again_after_a_short_release_still_absorbs_everything() {
    for seed in 0..10 {
        let mut world = full_world(seed, desktop());
        world.set_pressing(true);
        run(&mut world, 0.6, |_| {});
        world.set_pressing(false);
        run(&mut world, 0.3, |_| {});
        assert_pulled_in_and_absorbed(&mut world);
    }
}

#[test]
fn ten_thousand_steps_never_produce_a_broken_coordinate() {
    for area in [desktop(), phone()] {
        let mut world = World::new(5, area);
        for i in 0..10_000 {
            // 每 1000 格的最後 100 格長按，其餘時間放開。
            world.set_pressing(i % 1000 >= 900);
            // 混入卡頓和不合理的時間間隔。
            world.step(match i % 97 {
                0 => 3.0,
                1 => f64::NAN,
                2 => -1.0,
                _ => DT,
            });
            for strand in world.strands() {
                assert!((0.0..=1.0).contains(&strand.visibility()));
                assert!(
                    strand
                        .nodes()
                        .iter()
                        .all(|n| n.x.is_finite() && n.y.is_finite())
                );
            }
        }
        assert!(world.absorbed() > 0);
    }
}

#[test]
fn a_strand_exactly_at_the_center_stays_finite() {
    let mut world = World::new(6, desktop());
    for strand in &mut world.strands {
        strand.nodes.fill(world.area.center);
    }
    world.set_pressing(true);
    run(&mut world, 0.5, |w| {
        for node in w.strands().iter().flat_map(Strand::nodes) {
            assert!(node.x.is_finite() && node.y.is_finite());
        }
    });
}

#[test]
fn calling_set_pressing_every_frame_changes_nothing() {
    let mut once = World::new(7, desktop());
    let mut every_frame = once.clone();
    once.set_pressing(true);
    for _ in 0..60 {
        once.step(DT);
        every_frame.set_pressing(true);
        every_frame.step(DT);
    }
    assert_eq!(once, every_frame);
}

#[test]
fn an_area_rejects_broken_numbers() {
    let center = Node { x: 0.0, y: 0.0 };
    assert!(catch_unwind(|| Area::new(f64::NAN, 900.0, center)).is_err());
    assert!(catch_unwind(|| Area::new(1000.0, f64::INFINITY, center)).is_err());
}

#[test]
fn finished_todos_turn_into_smoke_even_when_the_screen_is_full() {
    for (area, edge) in [(desktop(), Edge::Right), (phone(), Edge::Bottom)] {
        let mut world = full_world(8, area);
        for i in 0..10 {
            world.release_todo(edge, f64::from(i) * 40.0);
        }
        let from_todo = |w: &World| w.strands().iter().filter(|s| s.is_from_todo()).count();
        assert_eq!(from_todo(&world), 20);
        assert_eq!(world.strands().len(), MAX_STRANDS + 20);
        // 沒有長按也會自己消散，一般墨煙仍然留著，而且不算收服。
        let absorbed = world.absorbed();
        run(&mut world, 4.0, |_| {});
        assert_eq!(from_todo(&world), 0);
        assert_eq!(world.strands().len(), MAX_STRANDS);
        assert_eq!(world.absorbed(), absorbed);
    }
}

#[test]
fn todo_smoke_heads_for_the_heart() {
    for (area, edge) in [(desktop(), Edge::Right), (phone(), Edge::Bottom)] {
        let mut world = World::new(9, area);
        world.strands.clear();
        world.release_todo(edge, 200.0);
        let before = mean_distance(&world, 2);
        world.set_pressing(true);
        run(&mut world, 0.5, |_| {});
        assert!(mean_distance(&world, 2) < before);
    }
}

#[test]
fn todo_smoke_stays_finite_in_odd_places() {
    let tiny = Area::new(10.0, 10.0, Node { x: 5.0, y: 5.0 });
    for area in [tiny, desktop()] {
        for along in [-1e9, 1e9, f64::NAN] {
            let mut world = World::new(10, area);
            world.release_todo(Edge::Right, along);
            world.release_todo(Edge::Bottom, along);
            run(&mut world, 1.0, |w| {
                for node in w.strands().iter().flat_map(Strand::nodes) {
                    assert!(node.x.is_finite() && node.y.is_finite());
                }
            });
        }
    }
}

#[test]
fn resizing_keeps_the_smoke_and_moves_the_heart() {
    let mut world = World::new(11, desktop());
    let before = world.strands().to_vec();
    world.set_area(phone());
    assert_eq!(world.strands(), before);
    assert_eq!(world.area(), phone());
    // 就算墨煙一開始在新範圍外面，長按還是會被新的墨心收服。
    assert_pulled_in_and_absorbed(&mut world);
}

#[test]
fn a_crowded_world_starts_full_and_stays_full() {
    let mut world = World::crowded(12, desktop(), 300);
    assert_eq!(world.strands().len(), 300);
    assert!(world.strands().iter().all(|s| s.nodes().len() >= 42));
    run(&mut world, 5.0, |w| assert_eq!(w.strands().len(), 300));
}

/// 閒置夠久，多出來的墨煙都淡完了。
const REST_SECONDS: f64 = 80.0;

#[test]
fn resting_slowly_thins_the_smoke_without_counting_it_as_absorbed() {
    let mut world = full_world(17, desktop());
    world.set_resting(true);
    // 剛進入閒置時不能突然少掉一大片。
    run(&mut world, 3.0, |_| {});
    assert_eq!(world.strands().len(), MAX_STRANDS);
    let mut before = world.strands().len();
    run(&mut world, REST_SECONDS, |w| {
        let now = w.strands().len();
        assert!(now <= before && now >= RESTING_STRANDS);
        before = now;
    });
    assert_eq!(world.strands().len(), RESTING_STRANDS);
    assert_eq!(world.absorbed(), 0);
}

#[test]
fn resting_smoke_fades_without_a_visible_jump() {
    let mut world = full_world(18, desktop());
    world.set_resting(true);
    let ink = |w: &World| w.strands().iter().map(Strand::visibility).sum::<f64>();
    let mut before = ink(&world);
    run(&mut world, REST_SECONDS, |w| {
        let now = ink(w);
        assert!(
            (now - before).abs() < 0.05,
            "一格之內從 {before} 變成 {now}"
        );
        before = now;
    });
}

#[test]
fn smoke_still_grows_up_to_the_resting_limit() {
    let mut world = World::new(19, desktop());
    world.set_resting(true);
    let mut most = 0;
    run(&mut world, REST_SECONDS, |w| {
        most = most.max(w.strands().len());
    });
    assert_eq!(most, RESTING_STRANDS);
    assert_eq!(world.strands().len(), RESTING_STRANDS);
}

#[test]
fn waking_up_brings_back_fading_smoke_and_normal_spawning() {
    let mut world = full_world(20, desktop());
    world.set_resting(true);
    run(&mut world, 3.0, |_| {});
    let faintest = |w: &World| {
        let all = w.strands().iter().map(Strand::visibility);
        all.fold(1.0, f64::min)
    };
    assert!(faintest(&world) < 0.5);
    world.set_resting(false);
    run(&mut world, 1.5, |_| {});
    assert_eq!(world.strands().len(), MAX_STRANDS);
    assert_eq!(faintest(&world), 1.0);

    world.set_resting(true);
    run(&mut world, REST_SECONDS, |_| {});
    world.set_resting(false);
    assert_eq!(spawned_in(&mut world, 10.1), 4);
}

#[test]
fn a_long_press_absorbs_everything_even_if_still_marked_as_resting() {
    let mut world = full_world(21, desktop());
    world.set_resting(true);
    run(&mut world, 3.0, |_| {});
    world.set_pressing(true);
    run(&mut world, 10.0, |_| {});
    assert_eq!(world.strands().len(), 0);
    assert_eq!(world.absorbed(), MAX_STRANDS);
}

#[test]
fn paint_frequency_does_not_change_incense_after_resize_or_release() {
    let mut worlds = [30, 60, 120].map(|_| World::incense(82, desktop()));
    let mut points = Vec::new();
    for step in 0..1800 {
        for (world, hz) in worlds.iter_mut().zip([30, 60, 120]) {
            match step {
                450 => world.set_area(phone()),
                780 => world.set_area(desktop()),
                _ => {}
            }
            world.set_pressing(matches!(step, 300..360 | 720..780 | 960..1320));
            world.step(DT);
            for _ in 0..(hz * (step + 1) / 60 - hz * step / 60) {
                world.paint_incense(&mut points, |_| {});
            }
        }
        if step % 60 == 59 {
            assert!(worlds.windows(2).all(|pair| pair[0] == pair[1]));
        }
    }
}
