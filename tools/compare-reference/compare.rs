// 這不是獨立的程式。run.sh 會把它接在 crates/ink-core/src/tests.rs 的副本後面，
// 這樣才能設定墨煙的起點，又不用為了對照而公開 ink-core 的內部欄位。

/// 從同樣的起點出發，Rust 和原版 JavaScript 算出的座標要一樣。
/// 對照資料由 `generate.js` 執行原版程式碼產生。
#[test]
fn movement_matches_the_original_game() {
    let close = |ours: f64, original: f64| {
        assert!(
            (ours - original).abs() < 1e-6,
            "Rust 是 {ours}，原版是 {original}"
        );
    };
    let path = std::env::var("REFERENCE_DATA").expect("請用 run.sh 執行");
    let data = std::fs::read_to_string(path).unwrap();
    let mut world = World::new(0, desktop());
    let mut row = 0;
    let mut compared = 0;

    for line in data.lines() {
        let mut words = line.split(' ');
        let kind = words.next().unwrap();
        let v: Vec<f64> = words.map(|w| w.parse().unwrap()).collect();
        match kind {
            "area" => {
                world = World::new(0, Area::new(v[0], v[1], Node { x: v[2], y: v[3] }));
                world.strands.clear();
                world.time = 0.0;
                // 對照資料裡沒有新滋生的墨煙。
                world.since_spawn = f64::NEG_INFINITY;
            }
            // 欄位依序是：座標、速度、各縷的性質、浮現程度、是否由待辦化成、節點數和間隔。
            "strand" => world.strands.push(Strand {
                nodes: (0..v[10] as usize)
                    .map(|i| Node {
                        x: v[0] + v[11] * i as f64,
                        y: v[1] + v[12] * i as f64,
                    })
                    .collect(),
                vx: v[2],
                vy: v[3],
                phase: v[4],
                max_nodes: v[5] as usize,
                node_gap: v[6],
                since_node: 0.0,
                drift_speed: v[7],
                born: v[8],
                dissolve: 0.0,
                rest_fade: 0.0,
                width: 20.0,
                ink: crate::Ink(0, 0, 0),
                from_todo: v[9] == 1.0,
            }),
            "press" => world.set_pressing(v[0] == 1.0),
            "after" => {
                for _ in 0..v[0] as usize {
                    world.step(DT);
                }
                assert_eq!(world.strands().len(), v[1] as usize);
                row = 0;
            }
            "expect" => {
                let strand = &world.strands()[row];
                let nodes = strand.nodes();
                assert_eq!(nodes.len(), v[0] as usize);
                close(strand.dissolve, v[1]);
                let picks = [nodes[0], nodes[nodes.len() / 2], nodes[nodes.len() - 1]];
                for (node, original) in picks.iter().zip(v[2..].chunks(2)) {
                    close(node.x, original[0]);
                    close(node.y, original[1]);
                }
                row += 1;
                compared += 1;
            }
            other => panic!("看不懂的對照資料：{other}"),
        }
    }
    assert!(compared > 500, "只比對了 {compared} 筆");
    assert_eq!(world.strands().len(), 0);
    println!("和原版相符：比對了 {compared} 個取樣點");
}
