// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { IconPainter } from "./icon-painter";

const albums = vi.hoisted(() => [] as { delete: () => void }[]);
vi.mock("./icon-album", () => ({
  IconAlbum: class {
    suits = () => false;
    collect = async (arts: unknown[]) => new Map(arts.map((art, i) => [art, i]));
    bind = vi.fn();
    delete = vi.fn();
    constructor() {
      albums.push(this);
    }
  }
}));
vi.mock("./coast-stencil", () => ({ CoastStencil: class { stop = vi.fn(); } })); // biome-ignore format: a stub
vi.mock("@/renderers/canvas/webgl", async importOriginal => ({
  ...(await importOriginal<typeof import("@/renderers/canvas/webgl")>()),
  openFrame: () => undefined,
  Mesh: class {
    isEmpty = true;
    draw = vi.fn();
    fill = (data: Float32Array) => {
      this.isEmpty = !data.length;
    };
  }
}));
HTMLCanvasElement.prototype.getContext = (() => ({ enable: vi.fn(), blendFunc: vi.fn() })) as never;

test("a cleared layer lets go of the art on screen and of the art on its way", async () => {
  const canvas = document.createElement("canvas");
  const painter = new IconPainter(canvas, vi.fn(), () => 1);
  const sprites = [{ id: 1, x: 0, y: 0, scale: 1, art: { symbol: "", markup: "", left: 0, top: 0, side: 1 } }];
  const look = { ink: "", clip: null };

  await painter.show(sprites, look);
  const late = painter.show(sprites, look);
  painter.clear();
  await late;
  expect(albums).toHaveLength(2);
  for (const album of albums) expect(album.delete).toHaveBeenCalledOnce();

  await painter.show(sprites, look); // it draws again with new art
  expect(albums).toHaveLength(3);
  expect(albums[2].delete).not.toHaveBeenCalled();
});
