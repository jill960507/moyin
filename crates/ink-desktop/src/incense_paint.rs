//! 把共用的煙絲取樣變成同一張筆刷紋理的批次 Mesh。

use ink_core::{Area, INCENSE_HEIGHT, INCENSE_WIDTH, IncensePaintPoint, World};
use macroquad::miniquad::{BlendFactor, BlendState, BlendValue, Equation};
use macroquad::prelude::*;

const INK: Color = Color::from_hex(0x1f2023);
const STAMP_SPACING: f32 = 1.15;
const REDUCED_STAMP_SPACING: f32 = 1.85;
const STAMPS_PER_MESH: usize = 768;

const VERTEX: &str = r#"#version 100
    attribute vec3 position;
    attribute vec2 texcoord;
    attribute vec4 color0;
    uniform mat4 Model;
    uniform mat4 Projection;
    varying mediump vec2 pixel;
    varying lowp vec2 uv;
    varying lowp vec4 tint;

    void main() {
        gl_Position = Projection * Model * vec4(position, 1.0);
        pixel = position.xy;
        uv = texcoord;
        tint = color0 / 255.0;
    }
"#;

const FRAGMENT: &str = r#"#version 100
    precision mediump float;
    varying mediump vec2 pixel;
    varying lowp vec2 uv;
    varying lowp vec4 tint;
    uniform sampler2D Texture;
    uniform vec4 Heart;
    uniform vec2 InkSize;

    void main() {
        if (any(lessThan(pixel, vec2(0.0))) || any(greaterThan(pixel, InkSize))) discard;
        vec4 ink = tint * texture2D(Texture, uv);
        float visible = clamp((distance(pixel, Heart.xy) - Heart.z) / (Heart.w - Heart.z), 0.0, 1.0);
        ink.a = floor(ink.a * 255.0 + 0.04) / 255.0 * visible;
        gl_FragColor = ink;
    }
"#;

pub struct IncensePainter {
    material: Material,
    points: Vec<IncensePaintPoint>,
    batch: Mesh,
    extents: [f32; 256],
}

impl IncensePainter {
    pub fn new() -> Result<Self, macroquad::Error> {
        let material = load_material(
            ShaderSource::Glsl {
                vertex: VERTEX,
                fragment: FRAGMENT,
            },
            MaterialParams {
                pipeline_params: PipelineParams {
                    color_blend: Some(BlendState::new(
                        Equation::Add,
                        BlendFactor::Value(BlendValue::SourceAlpha),
                        BlendFactor::OneMinusValue(BlendValue::SourceAlpha),
                    )),
                    // 煙的顏色混入紙色，紙本身仍是不透明的。
                    alpha_blend: Some(BlendState::new(
                        Equation::Add,
                        BlendFactor::Zero,
                        BlendFactor::One,
                    )),
                    ..Default::default()
                },
                uniforms: vec![
                    UniformDesc::new("Heart", UniformType::Float4),
                    UniformDesc::new("InkSize", UniformType::Float2),
                ],
                ..Default::default()
            },
        )?;

        Ok(Self {
            material,
            points: Vec::new(),
            batch: Mesh {
                vertices: Vec::with_capacity(4 * STAMPS_PER_MESH),
                indices: Vec::with_capacity(6 * STAMPS_PER_MESH),
                texture: Some(brush_texture()),
            },
            extents: std::array::from_fn(stamp_extent),
        })
    }

    /// 筆刷和待辦化煙都用同樣的墨心留白。呼叫端畫完煙後會換回預設材質。
    pub fn draw(&mut self, world: &World, display: Area, reduced: bool) -> Vec2 {
        let (width, height) = display.size();
        let center = display.center();
        let radius = display.heart_radius() as f32;
        let scale = vec2(
            (width / INCENSE_WIDTH) as f32,
            (height / INCENSE_HEIGHT) as f32,
        );
        self.material
            .set_uniform("InkSize", vec2(width as f32, height as f32));
        self.material.set_uniform(
            "Heart",
            vec4(
                center.x as f32,
                center.y as f32,
                radius * 1.08,
                radius * (1.7 - 0.43 * world.gravity() as f32),
            ),
        );
        gl_use_material(&self.material);

        let spacing = if reduced {
            REDUCED_STAMP_SPACING
        } else {
            STAMP_SPACING
        };
        world.paint_incense(&mut self.points, |plume| {
            paint_plume(plume, spacing, |position, radius, opacity| {
                let level = (opacity.clamp(0.0, 1.0) * 255.0) as usize;
                if level == 0 {
                    return;
                }
                push_stamp(
                    &mut self.batch,
                    position * scale,
                    radius * scale,
                    level,
                    self.extents[level],
                );
                if self.batch.vertices.len() == STAMPS_PER_MESH * 4 {
                    flush(&mut self.batch);
                }
            });
        });
        flush(&mut self.batch);
        scale
    }
}

fn paint_plume(points: &[IncensePaintPoint], spacing: f32, mut draw: impl FnMut(Vec2, f32, f32)) {
    // 五層墨跡的濃淡和寬度沿用網頁 docs/js/incense-paint.js 的筆刷。
    for [last, current] in points.array_windows::<2>() {
        let sample = &current.sample;
        let at = vec2(sample.position.x as f32, sample.position.y as f32);
        let from = vec2(last.sample.position.x as f32, last.sample.position.y as f32);
        let travel = at - from;
        let length = travel.length();
        if length <= 0.0 || sample.density <= 0.0 {
            continue;
        }
        let count = (length / spacing).ceil() as usize;
        let mass = sample.density as f32 * length.min(1.75) / count as f32;
        let side = travel.perp() / length;
        let (open, fold, gap, radius) = (
            sample.openness as f32,
            sample.fold as f32,
            sample.split_offset as f32,
            sample.radius as f32,
        );
        for i in 0..count {
            let position = at - travel * (i as f32 / count as f32);
            let mut stamp = |offset, radius: f32, alpha| {
                let radius = radius + current.spread as f32;
                draw(position + side * offset, radius, mass * alpha / radius);
            };
            stamp(0.0, radius * 2.7, 0.30);
            stamp(0.0, radius, 0.38 + 0.1 * fold);
            stamp(
                gap * 0.38,
                1.6 + open * (2.1 + 1.45 * fold),
                0.25 * (1.0 - 0.45 * open),
            );
            stamp(-gap, 2.1 + open * 3.5, 0.45 * open);
            if open > 0.01 {
                stamp(gap * 0.82, 3.5 + open * 7.0, 0.32 * open);
            }
        }
    }
}

fn push_stamp(mesh: &mut Mesh, center: Vec2, radius: Vec2, opacity: usize, extent: f32) {
    let first = mesh.vertices.len() as u16;
    let color = INK.with_alpha(opacity as f32 / 255.0);
    for corner in [
        vec2(-1.0, -1.0),
        vec2(1.0, -1.0),
        vec2(1.0, 1.0),
        vec2(-1.0, 1.0),
    ] {
        let offset = corner * extent;
        let at = center + radius * offset;
        let uv = vec2(0.5, 0.5) + offset * 0.5;
        mesh.vertices
            .push(Vertex::new(at.x, at.y, 0.0, uv.x, uv.y, color));
    }
    mesh.indices
        .extend([first, first + 1, first + 2, first, first + 2, first + 3]);
}

fn flush(mesh: &mut Mesh) {
    if !mesh.indices.is_empty() {
        draw_mesh(mesh);
        mesh.vertices.clear();
        mesh.indices.clear();
    }
}

// 裁掉量化後全透明的筆刷外圍，保留兩個紋素的雙線性取樣空間。
fn stamp_extent(level: usize) -> f32 {
    let cutoff = (0.96 / (level.max(1) as f32) + 0.007).min(1.0);
    ((-cutoff.ln() / 5.0).sqrt() + 4.0 / 64.0).min(1.0)
}

fn brush_texture() -> Texture2D {
    const SIZE: u16 = 64;
    let half = f32::from(SIZE) / 2.0;
    let center = vec2(half - 0.5, half - 0.5);
    let mut image = Image::gen_image_color(SIZE, SIZE, WHITE.with_alpha(0.0));
    for y in 0..SIZE {
        for x in 0..SIZE {
            let r2 = ((vec2(x.into(), y.into()) - center) / half).length_squared();
            let opacity = if r2 < 1.0 {
                ((-5.0 * r2).exp() - 0.007).max(0.0)
            } else {
                0.0
            };
            image.set_pixel(x.into(), y.into(), WHITE.with_alpha(opacity));
        }
    }
    Texture2D::from_image(&image)
}

#[cfg(test)]
mod tests {
    use ink_core::Node;

    use super::*;

    #[test]
    fn live_plumes_make_a_finite_indexed_batch() {
        let world = World::incense(82, Area::new(640.0, 600.0, Node { x: 320.0, y: 300.0 }));
        let mut points = vec![];
        let mut mesh = Mesh {
            vertices: vec![],
            indices: vec![],
            texture: None,
        };
        let mut batches = 0;
        world.paint_incense(&mut points, |plume| {
            paint_plume(plume, STAMP_SPACING, |at, radius, alpha| {
                let level = (alpha.clamp(0.0, 1.0) * 255.0) as usize;
                if level > 0 {
                    push_stamp(
                        &mut mesh,
                        at,
                        Vec2::splat(radius),
                        level,
                        stamp_extent(level),
                    );
                }
                if mesh.vertices.len() == STAMPS_PER_MESH * 4 {
                    assert_batch(&mesh);
                    mesh.vertices.clear();
                    mesh.indices.clear();
                    batches += 1;
                }
            });
        });
        assert_batch(&mesh);
        assert!(batches > 0 || !mesh.indices.is_empty());
    }

    fn assert_batch(mesh: &Mesh) {
        assert_eq!(mesh.indices.len() * 2, mesh.vertices.len() * 3);
        assert!(
            mesh.indices
                .iter()
                .all(|&index| usize::from(index) < mesh.vertices.len())
        );
        assert!(
            mesh.vertices
                .iter()
                .all(|vertex| vertex.position.is_finite() && vertex.uv.is_finite())
        );
    }
}
