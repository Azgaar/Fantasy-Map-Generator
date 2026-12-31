// @vitest-environment jsdom
import { expect, test } from "vitest";
import { IconArt } from "./icon-art";

test("a glyph nothing has drawn yet gets its symbol, and room for a text wider than its box", () => {
  document.body.innerHTML = `<svg id="defElements"><defs><g id="icons-library"></g></defs></svg>`;
  const { side } = IconArt.ofSymbol("glyph-2622", [0, 0, 10, 10]);
  expect(document.getElementById("glyph-2622")).not.toBeNull();
  expect(side).toBeGreaterThan(10);
});
