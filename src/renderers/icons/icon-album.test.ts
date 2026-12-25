import { expect, test, vi } from "vitest";
import { IconAlbum } from "./icon-album";
import type { Art } from "./icon-art";

const arrivals = vi.hoisted(() => [] as (() => void)[]);
vi.mock("@/utils/node-utils", () => ({ findEl: () => null }));
vi.mock("./icon-art", () => ({
  IconArt: { load: () => new Promise<void>(resolve => arrivals.push(resolve)) }
}));

const art: Art = { symbol: "mount", markup: "<g/>", left: 0, top: 0, side: 1 };

test("a picture that comes after its album was deleted goes nowhere: another texture is bound by then", async () => {
  vi.stubGlobal("OffscreenCanvas", class { getContext = () => ({ canvas: {} }); }); // biome-ignore format: a stub
  const gl = {
    getParameter: () => 256,
    createTexture: vi.fn(),
    deleteTexture: vi.fn(),
    bindTexture: vi.fn(),
    texStorage3D: vi.fn(),
    texParameteri: vi.fn(),
    pixelStorei: vi.fn(),
    texSubImage3D: vi.fn()
  };
  const collect = async (isDeleted: boolean) => {
    const album = new IconAlbum(gl as never, 1, 1, "");
    const collected = album.collect([art]);
    if (isDeleted) album.delete();
    arrivals.pop()!();
    await collected;
    return gl.texSubImage3D.mock.calls.length;
  };
  expect(await collect(true)).toBe(0);
  expect(await collect(false)).toBe(1);
});
