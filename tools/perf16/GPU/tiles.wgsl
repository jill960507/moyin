// CPU supplies exact f32-derived brush coordinates and ordered indices.
@group(0) @binding(0) var<storage, read> data: array<u32>;
@group(0) @binding(1) var<storage, read_write> rgba: array<u32>;

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    let width = data[0];
    let side = data[2];
    if (id.x >= width || id.y >= data[1]) { return; }
    let tile = (id.y / side) * ((width + side - 1u) / side) + id.x / side;
    let begin = data[4u + tile];
    let end = data[5u + tile];
    var a = 0u;
    for (var i = begin; i < end; i++) {
        let p = data[i];
        let x = id.x - data[p];
        let y = id.y - data[p+1u];
        let w = data[p+2u];
        if (x >= w || y >= data[p+3u]) { continue; }
        let bx = data[p+5u+x];
        let by = data[p+5u+w+y];
        let alpha = data[data[3] + by*64u + bx];
        let opacity = (alpha * data[p+4u] + 10u) / 256u;
        a += (opacity * (255u-a) + 127u) / 255u;
    }
    rgba[id.y * width + id.x] = 0x0023201fu | (a << 24u);
}
