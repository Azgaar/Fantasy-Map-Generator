import { expect, test } from "vitest";
import { LetterAtlas } from "./letter-atlas";

test("a full atlas keeps the letters of the frame, a next frame writes over them", () => {
  const gl = new Proxy({}, { get: () => () => undefined }) as WebGL2RenderingContext;
  const atlas = new LetterAtlas(gl);
  const addPage = () => atlas.add({} as OffscreenCanvas, { left: 0, top: 0, width: 512, height: 1024, size: 1000 });

  const first = addPage()!;
  atlas.keep(first);
  for (let page = 1; page < 16; page++) expect(addPage()).toBeDefined();
  expect(addPage()).toBeUndefined();
  expect(atlas.isFull).toBe(true);
  expect(atlas.holds(first)).toBe(true);

  atlas.startFrame();
  expect(addPage()).toBeDefined();
  expect(atlas.holds(first)).toBe(false);
});
