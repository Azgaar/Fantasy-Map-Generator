import { type Reply, type Request, SpriteIndex, type Tile } from "./tiles";

const canvas = new OffscreenCanvas(1, 1);
const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
let index: SpriteIndex;
let program: WebGLProgram;
let instances: WebGLBuffer;
let bounds: WebGLUniformLocation | null;
let valid = true;

const send = (reply: Reply, transfer: Transferable[] = []) => postMessage(reply, { transfer });

canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  valid = false;
  send({ type: "error", message: "WebGL context lost. Reload the experiment to recover." });
});

globalThis.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (!gl || !valid) throw new Error("WebGL2 is unavailable");
    if (data.type === "init") {
      index = new SpriteIndex(data.sprites);
      setup(data.atlas);
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      send({ type: "ready", renderer: String(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)) });
      return;
    }
    const start = performance.now();
    const sprites = index.query(data.tile);
    const queried = performance.now();
    const values = new Float32Array(sprites.length * 4);
    sprites.forEach(({ x, y, size, symbol }, i) => {
      values.set([x, y, size, symbol], i * 4);
    });
    draw(data.tile, values);
    const submitted = performance.now();
    const image =
      data.sink === "svg" ? await canvas.convertToBlob({ type: "image/png" }) : canvas.transferToImageBitmap();
    send(
      {
        type: "tile",
        id: data.id,
        image,
        candidates: sprites.length,
        queryMs: queried - start,
        submitMs: submitted - queried,
        exportMs: performance.now() - submitted
      },
      image instanceof ImageBitmap ? [image] : []
    );
  } catch (error) {
    send({ type: "error", message: String(error) });
  }
};

function setup(atlas: ImageBitmap): void {
  if (!gl) return;
  program = gl.createProgram()!;
  const vertex = shader(
    gl.VERTEX_SHADER,
    `#version 300 es
    precision highp float;
    layout(location=0) in vec2 corner;
    layout(location=1) in vec4 sprite;
    uniform vec4 bounds;
    out vec2 uv;
    void main() {
      vec2 p = (sprite.xy + corner * sprite.z - bounds.xy) / bounds.zw;
      gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0, 1);
      uv = vec2((sprite.w * 132.0 + 2.0 + corner.x * 128.0) / 528.0,
                (2.0 + corner.y * 128.0) / 132.0);
    }`
  );
  const fragment = shader(
    gl.FRAGMENT_SHADER,
    `#version 300 es
    precision highp float;
    uniform sampler2D atlas;
    in vec2 uv;
    out vec4 color;
    void main() { color = texture(atlas, uv); }`
  );
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)!);
  gl.useProgram(program);
  bounds = gl.getUniformLocation(program, "bounds");
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  instances = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  atlas.close();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

function shader(type: number, source: string): WebGLShader {
  const compiled = gl!.createShader(type)!;
  gl!.shaderSource(compiled, source);
  gl!.compileShader(compiled);
  if (!gl!.getShaderParameter(compiled, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(compiled)!);
  return compiled;
}

function draw(tile: Tile, values: Float32Array): void {
  if (!gl) return;
  const pixels = tile.pixels + 2;
  if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
  gl.viewport(0, 0, pixels, pixels);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  const gutter = tile.size / tile.pixels;
  gl.uniform4f(bounds, tile.x - gutter, tile.y - gutter, tile.size + 2 * gutter, tile.size + 2 * gutter);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, values.length / 4);
}
