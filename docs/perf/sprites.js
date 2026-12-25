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

  drawImage(image, x, y, width){
    this.image = image;
    if (!(this.globalAlpha > 0)) return;
    if (this.#used === this.#buffer.length){
      const bigger = new Float32Array(this.#used * 2);
      bigger.set(this.#buffer);
      this.#buffer = bigger;
    }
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
out vec2 uv;
out float alpha;
void main(){
  uv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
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
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  let image, capacity = 0;
  return {
    renderer,
    draw(sprites){
      if (gl.isContextLost()) throw new Error('WebGL2 已中斷，請重新載入頁面。');
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!sprites.image || !sprites.data.length) return;
      if (image !== sprites.image){
        image = sprites.image;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      }
      gl.uniform2f(resolution, canvas.width, canvas.height);
      const data = sprites.data;
      if (data.byteLength > capacity){
        capacity = 2 ** Math.ceil(Math.log2(data.byteLength));
        gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 4);
    },
  };
}
