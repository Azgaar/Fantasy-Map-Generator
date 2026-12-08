import { Relief } from "@/model/physical/relief-generator";
import { viewport } from "@/renderers/viewport/viewport";
import { symbolSvg } from "./relief-artwork";
import type { ReliefSprite, ReliefWorkerReply, ReliefWorkerRequest, WorkerStats } from "./relief-worker-protocol";

export class WorkerRelief {
  private static sequence = 0;
  readonly id = `worker-${++WorkerRelief.sequence}`;
  readonly canvas = document.createElement("canvas");
  private readonly worker = new Worker(new URL("./relief-render.worker.ts", import.meta.url), { type: "module" });
  private readonly stroke = styles.relief.attrs.stroke;
  private readonly symbols: Set<string>;
  private closed = false;
  private ready = false;
  private requested = 0;
  private sceneRevision = 1;
  private stats?: WorkerStats;
  private waiting?: { type: ReliefWorkerReply["type"]; resolve: () => void; reject: (error: Error) => void };
  private totalMs = 0;

  static async create(signal: AbortSignal) {
    const sprites = snapshot();
    const renderer = new WorkerRelief(new Set(sprites.map(sprite => sprite.symbol)));
    const abort = () => renderer.destroy();
    signal.addEventListener("abort", abort, { once: true });
    try {
      signal.throwIfAborted();
      await renderer.load(sprites);
      return renderer;
    } catch (error) {
      renderer.destroy();
      throw error;
    } finally {
      signal.removeEventListener("abort", abort);
    }
  }

  private constructor(symbols: Set<string>) {
    this.symbols = symbols;
    this.canvas.id = "native-relief";
    this.canvas.dataset.renderer = "worker";
    this.worker.onmessage = ({ data }: MessageEvent<ReliefWorkerReply>) => {
      if (this.closed) return;
      if (data.type === "error") return this.fail(new Error(data.message));
      if ("stats" in data) this.stats = data.stats;
      if (this.waiting?.type === data.type) this.waiting.resolve();
    };
    this.worker.onerror = event => {
      event.preventDefault();
      this.fail(new Error(event.message || "Relief worker failed"));
    };
    this.worker.onmessageerror = () => this.fail(new Error("Relief worker message failed"));
  }

  private fail(error: Error) {
    this.waiting?.reject(error);
    if (this.ready) this.canvas.dispatchEvent(new CustomEvent("webglcontextlost", { detail: error.message }));
    this.destroy();
  }

  private send(request: ReliefWorkerRequest, transfer: Transferable[] = []) {
    if (this.closed) throw new Error("Relief worker stopped");
    this.worker.postMessage(request, transfer);
  }

  private exchange(request: ReliefWorkerRequest, reply: ReliefWorkerReply["type"], transfer: Transferable[] = []) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => this.fail(new Error("Relief worker initialization timed out")), 30_000);
      const finish = (error?: Error) => {
        clearTimeout(timer);
        this.waiting = undefined;
        if (error) reject(error);
        else resolve();
      };
      this.waiting = { type: reply, resolve: () => finish(), reject: error => finish(error) };
      try {
        this.send(request, transfer);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private async load(sprites: ReliefSprite[]) {
    const start = performance.now();
    const canvas = this.canvas.transferControlToOffscreen();
    const symbols = [...this.symbols];
    await this.exchange({ type: "init", canvas, symbols }, "initialized", [canvas]);
    for (let offset = 0; offset < symbols.length; offset += 4) {
      const results = await Promise.allSettled(symbols.slice(offset, offset + 4).map(rasterize));
      const images = results.flatMap(result => (result.status === "fulfilled" ? [result.value] : []));
      const failed = results.find(result => result.status === "rejected");
      if (failed || this.closed) {
        images.forEach(image => {
          image.close();
        });
        throw failed?.reason ?? new Error("Relief worker stopped");
      }
      try {
        await this.exchange({ type: "artwork", offset, images }, "artwork", images);
      } finally {
        images.forEach(image => {
          image.close();
        });
      }
    }
    await this.exchange({ type: "scene", sprites, revision: this.sceneRevision, initial: true }, "ready");
    this.totalMs = performance.now() - start;
    this.ready = true;
  }

  syncInstances() {
    if (this.stroke !== styles.relief.attrs.stroke) return false;
    const sprites = snapshot();
    if (sprites.some(sprite => !this.symbols.has(sprite.symbol))) return false;
    this.send({ type: "scene", sprites, revision: ++this.sceneRevision, initial: false });
    return true;
  }

  draw() {
    const { x, y, scale, width, height } = viewport;
    if (this.canvas.style.width !== `${width}px`) this.canvas.style.width = `${width}px`;
    if (this.canvas.style.height !== `${height}px`) this.canvas.style.height = `${height}px`;
    this.send({
      type: "camera",
      camera: {
        sequence: ++this.requested,
        x,
        y,
        scale,
        width,
        height,
        dpr: devicePixelRatio,
        size: styles.relief.options.size
      }
    });
  }

  info() {
    return {
      ...this.stats,
      id: this.id,
      backend: "worker",
      requested: this.requested,
      requestedSceneRevision: this.sceneRevision,
      timings: { totalMs: this.totalMs }
    };
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.waiting?.reject(new Error("Relief worker stopped"));
    this.worker.terminate();
    this.canvas.remove();
  }
}

function snapshot(): ReliefSprite[] {
  return pack.relief.map(icon => ({
    x: icon.x,
    y: icon.y,
    s: icon.s,
    symbol: Relief.symbolId(icon, styles.relief.options.set)
  }));
}

async function rasterize(id: string) {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([symbolSvg(id, 512)], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    return await createImageBitmap(image, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
