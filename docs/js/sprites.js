// 讓兩種畫法共用一幀的墨點位置、大小、濃度和繪製順序。
export class Sprites {
  #buffer = new Float32Array(4096 * 4);
  #used = 0;
  globalAlpha = 1;
  image = null;

  get data(){ return this.#buffer.subarray(0, this.#used); }
  clear(){ this.#used = 0; }
  save(){ this.savedAlpha = this.globalAlpha; }
  restore(){ this.globalAlpha = this.savedAlpha; }

  #reserve(extra){
    const required = this.#used + extra;
    if (required <= this.#buffer.length) return;
    const bigger = new Float32Array(Math.max(required, this.#buffer.length * 2));
    bigger.set(this.#buffer.subarray(0, this.#used));
    this.#buffer = bigger;
  }

  append(image, data){
    this.image = image;
    this.#reserve(data.length);
    this.#buffer.set(data, this.#used);
    this.#used += data.length;
  }

  drawImage(image, x, y, width){
    this.image = image;
    if (!(this.globalAlpha > 0)) return;
    this.#reserve(4);
    this.#buffer[this.#used++] = x;
    this.#buffer[this.#used++] = y;
    this.#buffer[this.#used++] = width;
    this.#buffer[this.#used++] = this.globalAlpha;
  }
}

export function drawCanvas(ctx, sprites){
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!sprites.image) return;
  const data = sprites.data;
  for (let i = 0; i < data.length; i += 4){
    const size = data[i+2];
    ctx.globalAlpha = data[i+3];
    ctx.drawImage(sprites.image, data[i], data[i+1], size, size);
  }
  ctx.globalAlpha = 1;
}

const vertex = `#version 300 es
layout(location=0) in vec4 stamp;
uniform vec2 resolution;
uniform sampler2D brushInsets;
uniform bool trimmed;
out vec2 uv;
out float alpha;
void main(){
  uv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  if (trimmed){
    int level = int(min(256.0, floor(stamp.w * 256.0)));
    float inset = texelFetch(brushInsets, ivec2(level, 0), 0).r * (255.0 / 128.0);
    uv = mix(vec2(inset), vec2(1.0 - inset), uv);
  }
  vec2 position = (stamp.xy + uv * stamp.z) / resolution;
  gl_Position = vec4(position * vec2(2, -2) + vec2(-1, 1), 0, 1);
  alpha = stamp.w;
}`;

const fragment = `#version 300 es
precision mediump float;
uniform sampler2D brush;
in vec2 uv;
in float alpha;
out vec4 color;
void main(){
  vec4 sampled = texture(brush, uv);
  // 小透明度重疊數百次時，先量化濃度以接近 Canvas 2D 的累積墨量。
  float opacity = floor(sampled.a * floor(alpha * 256.0)) / 255.0;
  color = sampled * (opacity / max(sampled.a, 0.0001));
}`;

function shader(gl, type, source){
  const handle = gl.createShader(type);
  gl.shaderSource(handle, source);
  gl.compileShader(handle);
  if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)){
    throw new Error(gl.getShaderInfoLog(handle));
  }
  return handle;
}

export function makeWebGL(canvas){
  const gl = canvas.getContext('webgl2');
  if (!gl) return null;
  const program = gl.createProgram();
  const vs = shader(gl, gl.VERTEX_SHADER, vertex);
  const fs = shader(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const resolution = gl.getUniformLocation(program, 'resolution');
  const trimmed = gl.getUniformLocation(program, 'trimmed');
  gl.uniform1i(gl.getUniformLocation(program, 'brushInsets'), 1);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const insets = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, insets);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  let image, capacity = 0;
  return {
    renderer,
    draw(sprites, {trim = false, width = canvas.width, height = canvas.height} = {}){
      if (gl.isContextLost()) return false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!sprites.image || !sprites.data.length) return !gl.isContextLost();
      if (image !== sprites.image){
        image = sprites.image;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        updateInsets(gl, image);
      }
      gl.uniform2f(resolution, width, height);
      gl.uniform1i(trimmed, Number(trim));
      const data = sprites.data;
      if (data.byteLength > capacity){
        capacity = 2 ** Math.ceil(Math.log2(data.byteLength));
        gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 4);
      return !gl.isContextLost();
    },
  };
}

// 裁去著色器量化後完全透明的外圍，並留一格給紋理雙線性取樣。
function updateInsets(gl, image){
  const {width, height} = image;
  const {data} = image.getContext('2d').getImageData(0, 0, width, height);
  const bounds = new Uint8Array(257).fill(64);
  for(let y = 0; y < height; y++){
    for(let x = 0; x < width; x++){
      const alpha = data[(y * width + x) * 4 + 3];
      if (!alpha) continue;
      const threshold = Math.ceil(255 / alpha);
      const inset = Math.max(0, Math.floor(128 * Math.min(
        (x - 1) / width, (width - x - 2) / width,
        (y - 1) / height, (height - y - 2) / height)));
      bounds[threshold] = Math.min(bounds[threshold], inset);
    }
  }
  for(let level = 1; level < bounds.length; level++){
    bounds[level] = Math.min(bounds[level], bounds[level-1]);
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, bounds.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, bounds);
  gl.activeTexture(gl.TEXTURE0);
}
