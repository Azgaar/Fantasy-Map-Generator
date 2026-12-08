import { describe, expect, it } from "vitest";
import { makeSprites, SpriteIndex } from "./tiles";

describe("native tile candidates", () => {
  it("matches a full scan including the one-pixel gutter, without duplicating spanning sprites", () => {
    const sprites = makeSprites(10000);
    sprites.push({ x: -50, y: -50, size: 1000, symbol: 0 });
    const index = new SpriteIndex(sprites);
    for (const tile of [
      { x: 0, y: 0, size: 512, pixels: 512 },
      { x: 512, y: 512, size: 256, pixels: 1024 },
      { x: -128, y: -128, size: 128, pixels: 512 },
      { x: 5000, y: 5000, size: 64, pixels: 512 }
    ]) {
      const gutter = tile.size / tile.pixels;
      const expected = sprites.filter(
        ({ x, y, size }) =>
          x <= tile.x + tile.size + gutter &&
          y <= tile.y + tile.size + gutter &&
          x + size >= tile.x - gutter &&
          y + size >= tile.y - gutter
      );
      expect(index.query(tile)).toEqual(expected);
    }
  });

  it("keeps painter order even when bucket traversal sees a later sprite first", () => {
    const sprites = [
      { x: 200, y: 0, size: 40, symbol: 0 },
      { x: 0, y: 0, size: 300, symbol: 1 },
      { x: 0, y: 20, size: 40, symbol: 2 }
    ];
    expect(new SpriteIndex(sprites).query({ x: 0, y: 0, size: 512, pixels: 512 })).toEqual(sprites);
  });
});
