import conifer from "@/assets/icons/relief/colored/conifer-1.svg?url";
import hill from "@/assets/icons/relief/colored/hill-1.svg?url";
import mountain from "@/assets/icons/relief/colored/mount-1.svg?url";
import palm from "@/assets/icons/relief/colored/palm-1.svg?url";
import { makeSprites, type Reply, type Request, type Tile } from "./tiles";

const run = document.querySelector<HTMLButtonElement>("#run")!;
const status = document.querySelector<HTMLElement>("#status")!;
const results = document.querySelector<HTMLElement>("#results")!;
const preview = document.querySelector<HTMLDivElement>("#preview")!;
const number = (id: string) => Number(document.querySelector<HTMLSelectElement>(`#${id}`)!.value);
const ns = "http://www.w3.org/2000/svg";
let urls: string[] = [];

interface BenchmarkOptions {
  count: number;
  pixels: number;
  zoom: number;
  rounds?: number;
  sink?: "svg" | "bitmap";
}

declare global {
  interface Window {
    nativeTileBenchmark: typeof benchmark;
    nativeTileVerify: typeof verifyPixels;
  }
}

window.nativeTileBenchmark = benchmark;
window.nativeTileVerify = verifyPixels;

async function verifyPixels() {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  try {
    const atlas = await makeAtlas();
    await request(worker, { type: "init", atlas, sprites: makeSprites(100000) }, [atlas]);
    const pixels: Uint8ClampedArray[] = [];
    for (const sink of ["svg", "bitmap"] as const) {
      const reply = await request(worker, {
        type: "tile",
        id: 1,
        tile: { x: 1536, y: 1536, size: 512, pixels: 512 },
        sink
      });
      if (reply.type !== "tile") throw new Error("Unexpected verification response");
      const bitmap = reply.image instanceof Blob ? await createImageBitmap(reply.image) : reply.image;
      const canvas = new OffscreenCanvas(514, 514);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      pixels.push(context.getImageData(0, 0, 514, 514).data);
    }
    let maxDifference = 0;
    let sum = 0;
    let changedChannels = 0;
    for (let i = 0; i < pixels[0].length; i++) {
      const difference = Math.abs(pixels[0][i] - pixels[1][i]);
      maxDifference = Math.max(maxDifference, difference);
      sum += difference;
      if (difference) changedChannels++;
    }
    return { maxDifference, meanDifference: sum / pixels[0].length, changedChannels, channels: pixels[0].length };
  } finally {
    worker.terminate();
  }
}

run.onclick = () => {
  void benchmark({ count: number("count"), pixels: number("pixels"), zoom: number("zoom") }).catch(() => {});
};

export async function benchmark({ count, pixels, zoom, rounds = 5, sink: onlySink }: BenchmarkOptions) {
  run.disabled = true;
  results.textContent = "";
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const rows: object[] = [];
  try {
    status.textContent = "Loading four unique symbols and preparing the spatial index…";
    const coldStart = performance.now();
    const atlas = await makeAtlas();
    const atlasMs = performance.now() - coldStart;
    const dataStart = performance.now();
    const sprites = makeSprites(count);
    const dataMs = performance.now() - dataStart;
    const initStart = performance.now();
    const ready = await request(worker, { type: "init", atlas, sprites }, [atlas]);
    const initMs = performance.now() - initStart;
    if (ready.type !== "ready") throw new Error("Worker failed to initialize");
    const size = 512 / zoom;
    const tiles = Array.from(
      { length: 4 },
      (_, i): Tile => ({
        x: 2048 - size + (i % 2) * size,
        y: 2048 - size + Math.floor(i / 2) * size,
        size,
        pixels
      })
    );
    results.textContent = `Renderer: ${ready.renderer}\n`;
    let id = 0;
    for (let round = -1; round < rounds; round++) {
      const sinks = onlySink ? [onlySink] : round % 2 ? (["bitmap", "svg"] as const) : (["svg", "bitmap"] as const);
      for (const sink of sinks) {
        status.textContent = `${round < 0 ? "Warmup" : `Round ${round + 1}/${rounds}`}: ${sink}`;
        const stage = document.createElement("div");
        stage.style.display = "contents";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 1024 1024");
        if (sink === "svg") stage.append(svg);
        const nextUrls: string[] = [];
        const start = performance.now();
        try {
          for (const [position, tile] of tiles.entries()) {
            const tileStart = performance.now();
            const response = await request(worker, { type: "tile", id: ++id, tile, sink });
            if (response.type !== "tile") throw new Error("Unexpected worker reply");
            const received = performance.now();
            const { image, ...timing } = response;
            if (image instanceof Blob) {
              const url = URL.createObjectURL(image);
              nextUrls.push(url);
              const decoded = new Image();
              decoded.src = url;
              await decoded.decode();
              const viewport = document.createElementNS(ns, "svg");
              viewport.setAttribute("x", String((position % 2) * 512));
              viewport.setAttribute("y", String(Math.floor(position / 2) * 512));
              viewport.setAttribute("width", "512");
              viewport.setAttribute("height", "512");
              viewport.setAttribute("overflow", "hidden");
              viewport.setAttribute("viewBox", `1 1 ${pixels} ${pixels}`);
              const element = document.createElementNS(ns, "image");
              element.setAttribute("width", String(pixels + 2));
              element.setAttribute("height", String(pixels + 2));
              element.setAttribute("href", url);
              viewport.append(element);
              svg.append(viewport);
            } else {
              const canvas = document.createElement("canvas");
              canvas.width = canvas.height = pixels + 2;
              canvas.style.width = canvas.style.height = `${(100 * (pixels + 2)) / pixels}%`;
              canvas.style.left = canvas.style.top = `${-100 / pixels}%`;
              const context = canvas.getContext("bitmaprenderer");
              if (!context) {
                image.close();
                throw new Error("Bitmap renderer unavailable");
              }
              context.transferFromImageBitmap(image);
              const wrapper = document.createElement("div");
              wrapper.className = "tile";
              wrapper.append(canvas);
              stage.append(wrapper);
            }
            if (round >= 0)
              rows.push({
                round,
                sink,
                ...timing,
                bytes: image instanceof Blob ? image.size : null,
                roundTripMs: received - tileStart,
                sinkMs: performance.now() - received
              });
          }
          preview.replaceChildren(...Array.from(stage.children));
          urls.forEach(URL.revokeObjectURL);
          urls = nextUrls;
          const batchInstallMs = performance.now() - start;
          // Two animation frames allow presentation; this interval is not GPU execution time.
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          if (round >= 0) rows.push({ round, sink, batchInstallMs, batchReadyMs: performance.now() - start });
        } catch (error) {
          nextUrls.forEach(URL.revokeObjectURL);
          throw error;
        }
      }
    }
    const measurement = { count, pixels, zoom, renderer: ready.renderer, atlasMs, dataMs, initMs, rows };
    results.textContent += JSON.stringify(measurement, null, 2);
    status.textContent =
      "Complete. Export time includes pending GPU work. These are transport timings, not pan/zoom FPS.";
    return measurement;
  } catch (error) {
    status.textContent = String(error);
    throw error;
  } finally {
    worker.terminate();
    run.disabled = false;
  }
}

function request(worker: Worker, data: Request, transfer: Transferable[] = []): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const clean = () => {
      clearTimeout(timeout);
      worker.onmessage = null;
      worker.onerror = null;
    };
    const timeout = setTimeout(() => {
      clean();
      reject(new Error("Worker timed out"));
    }, 30000);
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      clean();
      if (data.type === "error") reject(new Error(data.message));
      else resolve(data);
    };
    worker.onerror = event => {
      clean();
      reject(new Error(event.message));
    };
    worker.postMessage(data, transfer);
  });
}

async function makeAtlas(): Promise<ImageBitmap> {
  const canvas = document.createElement("canvas");
  canvas.width = 528;
  canvas.height = 132;
  const context = canvas.getContext("2d")!;
  for (const [i, url] of [mountain, conifer, hill, palm].entries()) {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.drawImage(image, i * 132 + 2, 2, 128, 128);
  }
  return createImageBitmap(canvas, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
}

addEventListener("pagehide", () => urls.forEach(URL.revokeObjectURL));
