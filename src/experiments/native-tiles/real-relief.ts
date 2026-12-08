import { Icons } from "@/model/icons";
import { Relief, type ReliefIcon } from "@/model/physical/relief-generator";
import { drawRelief, removeRelief } from "@/renderers/draw-relief-icons";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { onViewportChange, zoomTo } from "@/ui/map/zoom";
import { ensureEl } from "@/utils/node-utils";
import { symbolSvg } from "./relief-artwork";
import { ReliefPreparation } from "./relief-preparation";
import type { PreparedRelief } from "./relief-prepare-protocol";
import { reliefFragment, reliefVertex } from "./relief-shaders";

type Backend = "svg" | "webgl";
interface TextureOptions {
  storage: "atlas" | "array";
  resolution: 256 | 512;
  mipmaps: boolean;
  antialias: boolean;
  lodBias?: number;
}
let textureOptions: TextureOptions = {
  storage: "array",
  resolution: 512,
  mipmaps: true,
  antialias: false,
  lodBias: -0.5
};
let native: NativeRelief | undefined;
let backend: Backend = "svg";
let unsubscribe: (() => void) | undefined;
let drawTimes: number[] = [];
const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
const settle = async () => {
  await frame();
  await frame();
};

export function configureTextures(next: TextureOptions) {
  if (next.storage === "atlas" && (next.resolution !== 512 || next.mipmaps))
    throw new Error("The legacy atlas comparison requires 512-pixel artwork without mipmaps");
  native?.destroy();
  native = undefined;
  textureOptions = { ...next };
}

export async function prepare() {
  dispose();
  Layers.set(["relief"]);
  if (!pack.relief?.length) Relief.generate();
  await Icons.require(Relief.requiredIconSets(pack.relief, styles.relief.options.set));
  if (styles.relief.attrs.filter || styles.relief.attrs.mask || styles.map.attrs.filter) {
    throw new Error("This isolated relief experiment does not implement masks or filters");
  }
  const css = document.createElement("style");
  css.id = "relief-benchmark-style";
  css.textContent = `body { background: white !important; }
    body > :not(#map):not(#defElements):not(#native-relief) { visibility: hidden !important; }
    #map { background: white !important; }
    #viewbox > :not(#relief), #map > g:not(#viewbox) { display: none !important; }`;
  document.head.append(css);
  await drawRelief();
  await settle();
  return {
    cells: pack.cells.i.length,
    gridCells: grid.cells.i.length,
    relief: pack.relief.length,
    styles: structuredClone(styles.relief)
  };
}

export async function selectBackend(next: Backend, rebuild = false) {
  const start = performance.now();
  backend = next;
  if (next === "svg") {
    if (native) native.canvas.style.display = "none";
    await drawRelief();
  } else {
    removeRelief(Layers.get("relief"));
    if (rebuild) {
      native?.destroy();
      native = undefined;
    }
    if (!native) {
      native = await NativeRelief.create();
      unsubscribe ??= onViewportChange(() => {
        if (backend !== "webgl") return;
        const start = performance.now();
        native?.draw();
        drawTimes.push(performance.now() - start);
      });
    }
    native.canvas.style.display = "block";
    native.draw();
  }
  const setupMs = performance.now() - start;
  await settle();
  return { setupMs, readyMs: performance.now() - start, native: native?.info() };
}

export async function position(x: number, y: number, scale: number) {
  zoomTo(x, y, scale, 0);
  await settle();
  return { ...viewport, svgNodes: ensureEl("relief").childElementCount };
}

export async function gesture(kind: "pan" | "zoom", steps = 48) {
  const target = ensureEl("map");
  const [x, y] = [viewport.width / 2, viewport.height / 2];
  const times: number[] = [];
  const longTasks: number[] = [];
  const observer = new PerformanceObserver(list => longTasks.push(...list.getEntries().map(entry => entry.duration)));
  observer.observe({ type: "longtask" });
  drawTimes = [];
  let changes = 0;
  const stop = onViewportChange(() => changes++);
  const startView = { ...viewport };
  const start = performance.now();
  let previous = await frame();
  if (kind === "pan")
    target.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, view: window, buttons: 1, clientX: x, clientY: y })
    );
  for (let i = 0; i < steps; i++) {
    const progress = Math.sin((i / (steps - 1)) * Math.PI * 2);
    if (kind === "pan")
      window.dispatchEvent(
        new MouseEvent("mousemove", {
          bubbles: true,
          view: window,
          buttons: 1,
          clientX: x + progress * 240,
          clientY: y + progress * 120
        })
      );
    else
      target.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          deltaY: i < steps / 2 ? -10 : 10
        })
      );
    const now = await frame();
    times.push(now - previous);
    previous = now;
  }
  if (kind === "pan")
    window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, view: window, clientX: x, clientY: y }));
  const gestureMs = performance.now() - start;
  // d3's wheel-end timer is 150 ms; include end-of-gesture culling in a separate tail.
  await new Promise(resolve => setTimeout(resolve, 180));
  await settle();
  const completedMs = performance.now() - start;
  stop();
  observer.disconnect();
  return {
    backend,
    kind,
    times,
    drawTimes,
    longTasks,
    changes,
    gestureMs,
    completedMs,
    startView,
    endView: { ...viewport },
    svgNodes: ensureEl("relief").childElementCount
  };
}

export async function editOne(index: number) {
  const icon = pack.relief[index];
  const before = icon.x;
  const start = performance.now();
  icon.x += 3;
  if (backend === "svg") await drawRelief();
  else {
    native!.update(index, icon);
    native!.draw();
  }
  const submitMs = performance.now() - start;
  await settle();
  const readyMs = performance.now() - start;
  icon.x = before;
  if (backend === "svg") await drawRelief();
  else {
    native!.update(index, icon);
    native!.draw();
  }
  await settle();
  return { submitMs, readyMs };
}

export function dispose() {
  unsubscribe?.();
  unsubscribe = undefined;
  native?.destroy();
  native = undefined;
  document.querySelector("#relief-benchmark-style")?.remove();
}

export class NativeRelief {
  private static sequence = 0;
  readonly id = ++NativeRelief.sequence;
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private buffer: WebGLBuffer;
  private quad: WebGLBuffer;
  private texture: WebGLTexture;
  private camera: WebGLUniformLocation | null;
  private screen: WebGLUniformLocation | null;
  private size: WebGLUniformLocation | null;
  private instances: Float32Array;
  private atlasPixels = 0;
  private preparation?: ReliefPreparation;
  private preparedRevision = 0;
  private destroyed = false;
  private lastView?: typeof viewport;
  private draws = 0;
  readonly maxSurfaceSize: number;
  private readonly config = { ...textureOptions };
  private readonly stride = this.config.storage === "array" ? 4 : 7;
  private symbols = new Map<string, number>();
  private readonly stroke = styles.relief.attrs.stroke;
  private scratch: Float32Array = new Float32Array(0);
  private uploads = { instanceCalls: 0, instanceBytes: 0, textureLayers: 0 };
  private timings = {
    contextAndProgramMs: 0,
    artworkMs: 0,
    decodeMs: 0,
    textureSubmitMs: 0,
    mipmapSubmitMs: 0,
    instanceSubmitMs: 0,
    totalMs: 0
  };

  static async create(detached = false, preparationSignal?: AbortSignal) {
    const start = performance.now();
    const renderer = new NativeRelief(detached);
    renderer.timings.contextAndProgramMs = performance.now() - start;
    const abort = () => renderer.destroy();
    preparationSignal?.addEventListener("abort", abort, { once: true });
    try {
      preparationSignal?.throwIfAborted();
      if (preparationSignal) {
        if (renderer.config.storage !== "array") throw new Error("Preparation worker requires array textures");
        renderer.preparation = new ReliefPreparation();
        renderer.canvas.dataset.renderer = "prepared";
      }
      await renderer.load();
      preparationSignal?.throwIfAborted();
      renderer.timings.totalMs = performance.now() - start;
      return renderer;
    } catch (error) {
      renderer.destroy();
      throw error;
    } finally {
      preparationSignal?.removeEventListener("abort", abort);
    }
  }

  private constructor(detached: boolean) {
    this.canvas.id = "native-relief";
    this.canvas.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:1";
    this.canvas.style.opacity = String(styles.relief.attrs.opacity ?? 1);
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: this.config.antialias
    });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    const dimensions = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    this.maxSurfaceSize = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), dimensions[0], dimensions[1]);
    this.program = gl.createProgram()!;
    const vertex = this.shader(gl.VERTEX_SHADER, reliefVertex(this.config.storage));
    const fragment = this.shader(gl.FRAGMENT_SHADER, reliefFragment(this.config.storage, this.config.lodBias ?? 0));
    gl.attachShader(this.program, vertex);
    gl.attachShader(this.program, fragment);
    gl.linkProgram(this.program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program)!);
    gl.useProgram(this.program);
    this.camera = gl.getUniformLocation(this.program, "camera");
    this.screen = gl.getUniformLocation(this.program, "screen");
    this.size = gl.getUniformLocation(this.program, "size");
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, this.stride * 4, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, this.stride - 3, gl.FLOAT, false, this.stride * 4, 12);
    gl.vertexAttribDivisor(2, 1);
    this.texture = gl.createTexture()!;
    this.instances = new Float32Array(pack.relief.length * this.stride);
    if (!detached) document.body.append(this.canvas);
  }

  private async load() {
    const start = performance.now();
    if (this.config.storage === "array") await this.loadArray();
    else await this.loadAtlas();
    this.timings.artworkMs = performance.now() - start;
    if (this.destroyed) throw new Error("Relief renderer stopped");
    const gl = this.gl;
    const upload = performance.now();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.instances, gl.DYNAMIC_DRAW);
    this.uploads.instanceCalls++;
    this.uploads.instanceBytes += this.instances.byteLength;
    this.timings.instanceSubmitMs = performance.now() - upload;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`Relief upload failed: WebGL error ${error}`);
  }

  private async loadArray() {
    const gl = this.gl;
    const { resolution, mipmaps } = this.config;
    const symbols = [...new Set(pack.relief.map(icon => Relief.symbolId(icon, styles.relief.options.set)))];
    if (symbols.length > gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) throw new Error("Too many relief symbols");
    if (resolution > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error("Relief texture exceeds GPU limits");
    const levels = mipmaps ? Math.log2(resolution) + 1 : 1;
    this.atlasPixels =
      symbols.length * Array.from({ length: levels }, (_, i) => (resolution / 2 ** i) ** 2).reduce((a, b) => a + b, 0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, resolution, resolution, symbols.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // Bound decoded CPU surfaces to four symbols, and avoid one decode wait per frame.
    for (let offset = 0; offset < symbols.length; offset += 4) {
      if (this.destroyed) throw new Error("Relief renderer stopped");
      const batch = symbols.slice(offset, offset + 4).map(id => {
        const image = new Image();
        const url = URL.createObjectURL(new Blob([symbolSvg(id, resolution)], { type: "image/svg+xml" }));
        image.src = url;
        return { image, url };
      });
      try {
        const decode = performance.now();
        await Promise.all(batch.map(({ image }) => image.decode()));
        if (this.destroyed) throw new Error("Relief renderer stopped");
        this.timings.decodeMs += performance.now() - decode;
        const upload = performance.now();
        for (const [index, { image }] of batch.entries()) {
          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            offset + index,
            resolution,
            resolution,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            image
          );
          this.uploads.textureLayers++;
        }
        this.timings.textureSubmitMs += performance.now() - upload;
      } finally {
        for (const { url } of batch) URL.revokeObjectURL(url);
      }
    }
    const mipmap = performance.now();
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.timings.mipmapSubmitMs = performance.now() - mipmap;
    const indices = new Map(symbols.map((id, index) => [id, index]));
    this.symbols = indices;
    if (this.preparation) {
      const prepared = await this.prepareInstances();
      if (!prepared || this.destroyed) throw new Error("Relief preparation stopped");
      this.instances = prepared.values;
      this.preparedRevision = prepared.id;
      return;
    }
    pack.relief.forEach((icon, index) => {
      this.instances.set(
        [icon.x, icon.y, icon.s, indices.get(Relief.symbolId(icon, styles.relief.options.set))!],
        index * this.stride
      );
    });
  }

  private async loadAtlas() {
    const gl = this.gl;
    const symbols = [...new Set(pack.relief.map(icon => Relief.symbolId(icon, styles.relief.options.set)))];
    const columns = Math.ceil(Math.sqrt(symbols.length));
    const tile = 516;
    const atlas = document.createElement("canvas");
    atlas.width = columns * tile;
    atlas.height = Math.ceil(symbols.length / columns) * tile;
    if (Math.max(atlas.width, atlas.height) > gl.getParameter(gl.MAX_TEXTURE_SIZE))
      throw new Error("Atlas exceeds GPU limits");
    this.atlasPixels = atlas.width * atlas.height;
    const context = atlas.getContext("2d")!;
    for (const [index, id] of symbols.entries()) {
      const image = new Image();
      const url = URL.createObjectURL(new Blob([symbolSvg(id, 512)], { type: "image/svg+xml" }));
      try {
        image.src = url;
        await image.decode();
        context.drawImage(image, (index % columns) * tile + 2, Math.floor(index / columns) * tile + 2, 512, 512);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const indices = new Map(symbols.map((id, index) => [id, index]));
    pack.relief.forEach((icon, index) => {
      const slot = indices.get(Relief.symbolId(icon, styles.relief.options.set))!;
      this.instances.set(
        [
          icon.x,
          icon.y,
          icon.s,
          ((slot % columns) * tile + 2) / atlas.width,
          (Math.floor(slot / columns) * tile + 2) / atlas.height,
          512 / atlas.width,
          512 / atlas.height
        ],
        index * 7
      );
    });
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  }

  draw(view = viewport) {
    if (this.destroyed) return;
    this.lastView = { ...view };
    const gl = this.gl;
    const { width, height, x, y, scale } = view;
    const w = Math.round(width * devicePixelRatio),
      h = Math.round(height * devicePixelRatio);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform3f(this.camera, x, y, scale);
    gl.uniform2f(this.screen, width, height);
    gl.uniform1f(this.size, styles.relief.options.size);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instances.length / this.stride);
    this.draws++;
  }

  update(index: number, icon: ReliefIcon) {
    this.instances.set([icon.x, icon.y, icon.s], index * this.stride);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferSubData(
      this.gl.ARRAY_BUFFER,
      index * this.stride * 4,
      this.instances.subarray(index * this.stride, index * this.stride + 3)
    );
  }

  /** Keep the artwork and context when only instance data changed. */
  syncInstances(): boolean {
    if (this.config.storage !== "array" || this.stroke !== styles.relief.attrs.stroke) return false;
    if (this.preparation) {
      if (pack.relief.some(icon => !this.symbols.has(Relief.symbolId(icon, styles.relief.options.set)))) return false;
      void this.prepareInstances()
        .then(prepared => {
          if (!prepared || this.destroyed) return;
          this.applyPrepared(prepared);
          if (this.lastView) this.draw(this.lastView);
        })
        .catch(error => {
          if (!this.destroyed)
            this.canvas.dispatchEvent(new CustomEvent("webglcontextlost", { detail: String(error) }));
        });
      return true;
    }
    const count = pack.relief.length * this.stride;
    if (this.scratch.length !== count) this.scratch = new Float32Array(count);
    for (let i = 0; i < pack.relief.length; i++) {
      const icon = pack.relief[i];
      const symbol = this.symbols.get(Relief.symbolId(icon, styles.relief.options.set));
      if (symbol === undefined) return false;
      this.scratch.set([icon.x, icon.y, icon.s, symbol], i * this.stride);
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (this.instances.length !== count) {
      [this.instances, this.scratch] = [this.scratch, this.instances];
      gl.bufferData(gl.ARRAY_BUFFER, this.instances, gl.DYNAMIC_DRAW);
      this.uploads.instanceCalls++;
      this.uploads.instanceBytes += this.instances.byteLength;
      return true;
    }
    let first = count,
      last = -1;
    for (let i = 0; i < count; i++) {
      if (this.instances[i] === this.scratch[i]) continue;
      first = Math.min(first, i);
      last = i;
    }
    if (last >= first) {
      const changed = this.scratch.subarray(first, last + 1);
      this.instances.set(changed, first);
      gl.bufferSubData(gl.ARRAY_BUFFER, first * 4, changed);
      this.uploads.instanceCalls++;
      this.uploads.instanceBytes += changed.byteLength;
    }
    return true;
  }

  private prepareInstances() {
    return this.preparation!.prepare(
      pack.relief.map(icon => ({
        x: icon.x,
        y: icon.y,
        s: icon.s,
        symbol: Relief.symbolId(icon, styles.relief.options.set)
      })),
      [...this.symbols.keys()]
    );
  }

  private applyPrepared(prepared: PreparedRelief) {
    if (prepared.base !== this.preparedRevision) throw new Error("Prepared relief buffer revision mismatch");
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (prepared.replace) {
      this.instances = prepared.values;
      gl.bufferData(gl.ARRAY_BUFFER, this.instances, gl.DYNAMIC_DRAW);
    } else if (prepared.values.length) {
      this.instances.set(prepared.values, prepared.first);
      gl.bufferSubData(gl.ARRAY_BUFFER, prepared.first * 4, prepared.values);
    }
    if (prepared.replace || prepared.values.length) {
      this.uploads.instanceCalls++;
      this.uploads.instanceBytes += prepared.values.byteLength;
    }
    this.preparedRevision = prepared.id;
  }

  info() {
    const ext = this.gl.getExtension("WEBGL_debug_renderer_info");
    return {
      id: this.id,
      draws: this.draws,
      preparation: this.preparation?.info(),
      timings: { ...this.timings },
      uploads: { ...this.uploads },
      renderer: this.gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? this.gl.RENDERER),
      instanceBytes: this.instances.byteLength,
      atlasBytes: this.atlasPixels * 4,
      config: this.config,
      contextAttributes: this.gl.getContextAttributes()
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.preparation?.destroy();
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteBuffer(this.quad);
    this.gl.deleteTexture(this.texture);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.remove();
  }

  private shader(type: number, source: string) {
    const shader = this.gl.createShader(type)!;
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) throw new Error(this.gl.getShaderInfoLog(shader)!);
    return shader;
  }
}
