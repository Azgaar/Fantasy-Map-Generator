import { reliefFragment, reliefVertex } from "./relief-shaders";
import {
  changedRange,
  latestFrame,
  packSprites,
  type ReliefCamera,
  type ReliefWorkerReply,
  type ReliefWorkerRequest,
  type WorkerStats
} from "./relief-worker-protocol";

let canvas: OffscreenCanvas;
let gl: WebGL2RenderingContext;
let program: WebGLProgram;
let buffer: WebGLBuffer;
let camera: WebGLUniformLocation | null;
let screen: WebGLUniformLocation | null;
let size: WebGLUniformLocation | null;
let symbols: Map<string, number>;
let instances = new Float32Array(0);
let valid = true;
const resolution = 512;
const stats: WorkerStats = {
  renderer: "",
  instanceBytes: 0,
  atlasBytes: 0,
  uploads: { instanceCalls: 0, instanceBytes: 0, textureLayers: 0 },
  draws: 0,
  sceneRevision: 0,
  prepareMs: 0,
  submitMs: 0
};
const send = (reply: ReliefWorkerReply) => postMessage(reply);
const frames = latestFrame<ReliefCamera>(requestAnimationFrame, cancelAnimationFrame, view => {
  try {
    draw(view);
  } catch (error) {
    fail(error);
  }
});

function fail(error: unknown) {
  valid = false;
  frames.stop();
  send({ type: "error", message: String(error) });
}

globalThis.onmessage = ({ data }: MessageEvent<ReliefWorkerRequest>) => {
  if (!valid) {
    if (data.type === "artwork")
      data.images.forEach(image => {
        image.close();
      });
    return;
  }
  try {
    if (data.type === "init") {
      canvas = data.canvas;
      const context = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
      if (!context) throw new Error("Worker WebGL2 unavailable");
      gl = context;
      canvas.addEventListener("webglcontextlost", () => fail("Worker WebGL context lost"));
      setup(data.symbols);
      send({ type: "initialized" });
    } else if (data.type === "artwork") {
      try {
        data.images.forEach((image, index) => {
          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            data.offset + index,
            resolution,
            resolution,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            image
          );
          stats.uploads.textureLayers++;
        });
        checkError();
      } finally {
        data.images.forEach(image => {
          image.close();
        });
      }
      send({ type: "artwork" });
    } else if (data.type === "scene") {
      const start = performance.now();
      const next = packSprites(data.sprites, symbols);
      const range = changedRange(instances, next);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (range.replace || data.initial) {
        gl.bufferData(gl.ARRAY_BUFFER, next, gl.DYNAMIC_DRAW);
        stats.uploads.instanceCalls++;
        stats.uploads.instanceBytes += next.byteLength;
      } else if (range.end > range.first) {
        const changed = next.subarray(range.first, range.end);
        gl.bufferSubData(gl.ARRAY_BUFFER, range.first * 4, changed);
        stats.uploads.instanceCalls++;
        stats.uploads.instanceBytes += changed.byteLength;
      }
      instances = next;
      stats.instanceBytes = next.byteLength;
      stats.sceneRevision = data.revision;
      stats.prepareMs += performance.now() - start;
      if (data.initial) gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      checkError();
      if (data.initial) send({ type: "ready", stats });
    } else frames.push(data.camera);
  } catch (error) {
    fail(error);
  }
};

function setup(ids: string[]) {
  if (!ids.length || ids.length > gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS))
    throw new Error("Unsupported relief symbol count");
  if (resolution > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error("Relief texture exceeds GPU limits");
  symbols = new Map(ids.map((id, index) => [id, index]));
  program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, reliefVertex("array")],
    [gl.FRAGMENT_SHADER, reliefFragment("array", -0.5)]
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)!);
  gl.useProgram(program);
  camera = gl.getUniformLocation(program, "camera");
  screen = gl.getUniformLocation(program, "screen");
  size = gl.getUniformLocation(program, "size");
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 16, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, resolution, resolution, ids.length);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  stats.atlasBytes =
    ids.length * 4 * Array.from({ length: 10 }, (_, i) => (resolution / 2 ** i) ** 2).reduce((a, b) => a + b, 0);
  const extension = gl.getExtension("WEBGL_debug_renderer_info");
  stats.renderer = String(gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
}

function checkError() {
  const error = gl.getError();
  if (error !== gl.NO_ERROR) throw new Error(`Worker relief WebGL error ${error}`);
}

function draw(view: ReliefCamera) {
  const start = performance.now();
  const w = Math.max(1, Math.round(view.width * view.dpr));
  const h = Math.max(1, Math.round(view.height * view.dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  gl.uniform3f(camera, view.x, view.y, view.scale);
  gl.uniform2f(screen, view.width, view.height);
  gl.uniform1f(size, view.size);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, instances.length / 4);
  stats.submitMs += performance.now() - start;
  stats.draws++;
  stats.submitted = view;
  send({ type: "submitted", stats });
}
