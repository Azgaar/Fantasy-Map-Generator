export interface ReliefSprite {
  x: number;
  y: number;
  s: number;
  symbol: string;
}

export interface ReliefCamera {
  sequence: number;
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
  dpr: number;
  size: number;
}

export interface WorkerStats {
  renderer: string;
  instanceBytes: number;
  atlasBytes: number;
  uploads: { instanceCalls: number; instanceBytes: number; textureLayers: number };
  draws: number;
  sceneRevision: number;
  submitted?: ReliefCamera;
  prepareMs: number;
  submitMs: number;
}

export type ReliefWorkerRequest =
  | { type: "init"; canvas: OffscreenCanvas; symbols: string[] }
  | { type: "artwork"; offset: number; images: ImageBitmap[] }
  | { type: "scene"; sprites: ReliefSprite[]; revision: number; initial: boolean }
  | { type: "camera"; camera: ReliefCamera };

export type ReliefWorkerReply =
  | { type: "artwork" | "initialized" }
  | { type: "ready" | "submitted"; stats: WorkerStats }
  | { type: "error"; message: string };

export function packSprites(sprites: ReliefSprite[], symbols: Map<string, number>): Float32Array<ArrayBuffer> {
  const values = new Float32Array(sprites.length * 4);
  for (let i = 0; i < sprites.length; i++) {
    const sprite = sprites[i];
    const layer = symbols.get(sprite.symbol);
    if (layer === undefined) throw new Error(`Missing relief symbol ${sprite.symbol}`);
    values.set([sprite.x, sprite.y, sprite.s, layer], i * 4);
  }
  return values;
}

export function changedRange(previous: Float32Array, next: Float32Array) {
  if (previous.length !== next.length) return { first: 0, end: next.length, replace: true };
  let first = next.length;
  let end = 0;
  for (let i = 0; i < next.length; i++) {
    if (previous[i] === next[i]) continue;
    first = Math.min(first, i);
    end = i + 1;
  }
  return { first, end, replace: false };
}

export function latestFrame<T>(
  schedule: (run: () => void) => number,
  cancel: (id: number) => void,
  draw: (value: T) => void
) {
  let frame = 0;
  let latest: T;
  return {
    push(value: T) {
      latest = value;
      frame ||= schedule(() => {
        frame = 0;
        draw(latest);
      });
    },
    stop() {
      cancel(frame);
      frame = 0;
    }
  };
}
