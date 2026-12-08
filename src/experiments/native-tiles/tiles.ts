export interface Tile {
  x: number;
  y: number;
  size: number;
  pixels: number;
}

export interface Sprite {
  x: number;
  y: number;
  size: number;
  symbol: number;
}

export type Request =
  | { type: "init"; atlas: ImageBitmap; sprites: Sprite[] }
  | { type: "tile"; id: number; tile: Tile; sink: "svg" | "bitmap" };

export type Reply =
  | { type: "ready"; renderer: string }
  | { type: "error"; message: string }
  | {
      type: "tile";
      id: number;
      image: Blob | ImageBitmap;
      candidates: number;
      queryMs: number;
      submitMs: number;
      exportMs: number;
    };

/** Buckets contain original indices so queries preserve transparent sprite painter order. */
export class SpriteIndex {
  private buckets = new Map<string, number[]>();

  constructor(
    private sprites: Sprite[],
    private bucketSize = 128
  ) {
    if (!(bucketSize > 0) || !Number.isFinite(bucketSize)) throw new Error("Invalid bucket size");
    sprites.forEach((sprite, index) => {
      const { x, y, size } = sprite;
      if (![x, y, size].every(Number.isFinite) || size <= 0) throw new Error("Invalid sprite bounds");
      this.visit(x, y, x + size, y + size, key => {
        const bucket = this.buckets.get(key);
        if (bucket) bucket.push(index);
        else this.buckets.set(key, [index]);
      });
    });
  }

  query(tile: Tile): Sprite[] {
    const gutter = tile.size / tile.pixels;
    const [x0, y0] = [tile.x - gutter, tile.y - gutter];
    const [x1, y1] = [tile.x + tile.size + gutter, tile.y + tile.size + gutter];
    const indices = new Set<number>();
    this.visit(x0, y0, x1, y1, key => {
      for (const index of this.buckets.get(key) ?? []) {
        const { x, y, size } = this.sprites[index];
        if (x <= x1 && y <= y1 && x + size >= x0 && y + size >= y0) indices.add(index);
      }
    });
    return [...indices].sort((a, b) => a - b).map(index => this.sprites[index]);
  }

  private visit(x0: number, y0: number, x1: number, y1: number, apply: (key: string) => void): void {
    for (let y = Math.floor(y0 / this.bucketSize); y <= Math.floor(y1 / this.bucketSize); y++) {
      for (let x = Math.floor(x0 / this.bucketSize); x <= Math.floor(x1 / this.bucketSize); x++) apply(`${x},${y}`);
    }
  }
}

export function makeSprites(count: number): Sprite[] {
  let seed = 1352;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    x: random() * 4096,
    y: random() * 4096,
    size: 12 + random() * 32,
    symbol: Math.floor(random() * 4)
  })).sort((a, b) => a.y + a.size - b.y - b.size);
}
