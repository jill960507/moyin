// 用顯示卡畫線香煙：把沿線密集墨點的疊加，換成每段煙帶一次算完。
// 煙怎麼動、每段有多少墨都由 Rust 決定（crates/ink-web/src/ribbon.rs）。

import { ribbonFields } from '../pkg/ink_web.js';
import { dab } from './incense-paint.js';

// 模擬用的場景大小。
const W = 640, H = 600;
const RADII = 64, LEVELS = 257;

const ribbonVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 from;        // x、y、法線
layout(location=1) in vec4 fromShape;   // 半徑、展開、翻捲、分絲偏移
layout(location=2) in vec3 fromInk;     // 擴散、每筆墨量、筆數
layout(location=3) in vec4 to;
layout(location=4) in vec4 toShape;
layout(location=5) in float toSpread;
uniform vec2 scene;
flat out vec4 line;
flat out vec3 brush;                    // 半徑、每筆濃度、每單位長度幾筆
out vec2 at;

// 五種筆刷：偏移、半徑、濃度。和 incense-paint.js 的 paintIncense 相同。
vec3 bristle(int i, vec4 shape, float spread){
  float radius = shape.x, open = shape.y, fold = shape.z, gap = shape.w;
  if (i == 0) return vec3(0, radius*2.7 + spread, 0.30);
  if (i == 1) return vec3(0, radius + spread, 0.38 + 0.1*fold);
  if (i == 2) return vec3(gap*0.38, 1.6 + open*(2.1 + 1.45*fold) + spread, 0.25*(1.0 - 0.45*open));
  if (i == 3) return vec3(-gap, 2.1 + open*3.5 + spread, 0.45*open);
  return vec3(gap*0.82, 3.5 + open*7.0 + spread, open > 0.01 ? 0.32*open : 0.0);
}

void main(){
  int corner = gl_VertexID % 6;
  corner = corner < 3 ? corner : 6 - corner == 3 ? 2 : corner == 4 ? 1 : 3;
  vec3 a = bristle(gl_VertexID / 6, fromShape, fromInk.x);
  vec3 b = bristle(gl_VertexID / 6, toShape, toSpread);
  line = vec4(from.xy + from.zw*a.x, to.xy + to.zw*b.x);
  vec2 along = line.zw - line.xy;
  float size = length(along), radius = 0.5*(a.y + b.y);
  brush = vec3(radius, fromInk.y * 0.5*(a.z + b.z) / radius, size > 0.0 ? fromInk.z/size : 0.0);
  // 兩端各多一個半徑，相鄰的段落各畫自己那一份，彎曲處才不會有縫。
  vec2 t = size > 0.0 ? along/size : vec2(0);
  bool end = (corner & 1) == 1;
  float side = corner > 1 ? 1.0 : -1.0;
  at = (end ? line.zw + t*radius : line.xy - t*radius) + vec2(-t.y, t.x)*side*radius;
  bool empty = size <= 0.0 || brush.y <= 0.0;
  gl_Position = empty ? vec4(2, 2, 2, 1) : vec4(at/scene*vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const ribbonFragment = `#version 300 es
precision highp float;
uniform highp sampler2D depths;
flat in vec4 line;
flat in vec3 brush;
in vec2 at;
out vec4 color;

// 常態分布的累積量（erf 的近似式），對應筆刷 exp(-5r²) 的濃淡。
float gathered(float s){
  s *= 2.236068;
  float a = abs(s), u = 1.0 + a*(0.278393 + a*(0.230389 + a*(0.000972 + a*0.078108)));
  u *= u; u *= u;
  return sign(s)*(1.0 - 1.0/u);
}

void main(){
  vec2 along = line.zw - line.xy, away = at - line.xy;
  float size = length(along);
  vec2 t = along/size;
  float d = abs(away.x*t.y - away.y*t.x)/brush.x;
  if (d >= 1.0) discard;
  // 這一點只收得到弦長範圍內、而且落在這一段上的墨。
  float reach = sqrt(1.0 - d*d), s = dot(away, t)/brush.x;
  float near = clamp(s, -reach, reach), far = clamp(s - size/brush.x, -reach, reach);
  if (near <= far) discard;
  float share = (gathered(near) - gathered(far)) / (2.0*gathered(reach));
  int level = int(clamp(brush.y*256.0, 0.0, 256.0));
  float depth = texelFetch(depths, ivec2(int(d*${RADII}.0), level), 0).r * brush.x * brush.z * share;
  color = vec4(31.0/255.0, 32.0/255.0, 35.0/255.0, 1) * (1.0 - exp(-depth));
}`;

// 太極外圍漸淡的留白，和 incense-display.js 的 clearHeart 相同。
const heartVertex = `#version 300 es
uniform vec2 area;
uniform vec4 heart;                     // 中心、內圈、外圈
out vec2 away;
void main(){
  away = (vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.0 - 1.0)*heart.w;
  gl_Position = vec4((heart.xy + away)/area*vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;
const heartFragment = `#version 300 es
precision highp float;
uniform vec4 heart;
in vec2 away;
out vec4 color;
void main(){
  color = vec4(0, 0, 0, 1.0 - clamp((length(away) - heart.z)/(heart.w - heart.z), 0.0, 1.0));
}`;

/**
 * 每個「離中線多遠、每筆多濃」的組合，沿線疊起來有多厚。
 * 筆刷的取整方式和 InkRaster 相同，極淡的墨才會在同樣的地方消失。
 */
function strokeDepths(){
  const size = dab.width, half = size/2;
  const { data } = dab.getContext('2d').getImageData(0, 0, size, size);
  const depths = new Float32Array(RADII*LEVELS);
  for (let level = 0; level < LEVELS; level++){
    for (let r = 0; r < RADII; r++){
      const y = Math.min(size - 1, Math.floor(((r + 0.5)/RADII + 1)*half));
      let depth = 0;
      for (let x = 0; x < size; x++){
        const alpha = Math.floor((data[(y*size + x)*4 + 3]*level + 10)/256);
        depth -= Math.log(1 - Math.min(254, alpha)/255);
      }
      depths[level*RADII + r] = depth/half;
    }
  }
  return depths;
}

function link(gl, vertex, fragment){
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]){
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function setup(gl, depths){
  const ribbon = link(gl, ribbonVertex, ribbonFragment);
  const heart = link(gl, heartVertex, heartFragment);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, RADII, LEVELS, 0, gl.RED, gl.FLOAT, depths);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const stride = ribbonFields()*4;
  // 每一段同時讀這個節點和下一個節點。
  [[4, 0], [4, 16], [3, 32], [4, stride], [4, stride + 16], [1, stride + 32]].forEach(([size, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(i, 1);
  });
  gl.enable(gl.BLEND);
  const at = (program, name) => gl.getUniformLocation(program, name);
  return { ribbon, heart, scene: at(ribbon, 'scene'), area: at(heart, 'area'), ring: at(heart, 'heart') };
}

const CONTEXT = { antialias: false, depth: false, failIfMajorPerformanceCaveat: true, powerPreference: 'low-power' };

/**
 * 有沒有真的顯示卡。用處理器模擬時，這個畫法反而比較慢。
 * 有些瀏覽器不理會 failIfMajorPerformanceCaveat，所以再看一次名稱。
 * 另外開一張畫布來問，正式的畫布才能留著改用 2D。
 */
function hasRealGpu(){
  const gl = document.createElement('canvas').getContext('webgl2', CONTEXT);
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);
}

/**
 * 在 `canvas` 上建立顯示卡畫法。沒有真的顯示卡時回傳 null，此時畫布還能改用 2D。
 * `onChange(ready)` 在顯示卡中斷或恢復時呼叫。
 */
export function createRibbon(canvas, memory, world, onChange){
  const gl = hasRealGpu() && canvas.getContext('webgl2', CONTEXT);
  if (!gl) return null;
  const depths = strokeDepths();
  let parts = setup(gl, depths);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); onChange(false); });
  canvas.addEventListener('webglcontextrestored', () => {
    try { parts = setup(gl, depths); }
    catch (err) { console.error(err); return; }
    onChange(true);
  });

  return {
    /** 整理這一格的煙，回傳有沒有東西要畫。 */
    collect(){
      world.collectRibbon();
      return world.ribbonLen() > 1;
    },
    /** `ring` 是太極留白的內圈和外圈半徑，單位和 `area` 相同。 */
    draw(area, ring){
      const count = world.ribbonLen();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(parts.ribbon);
      gl.uniform2f(parts.scene, W, H);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const nodes = new Float32Array(memory.buffer, world.ribbonPtr(), count*ribbonFields());
      gl.bufferData(gl.ARRAY_BUFFER, nodes, gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, count - 1);

      gl.useProgram(parts.heart);
      gl.uniform2f(parts.area, area.w, area.h);
      gl.uniform4f(parts.ring, area.cx, area.cy, ring.inner, ring.outer);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
