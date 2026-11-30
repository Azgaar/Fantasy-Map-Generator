// Browser-mode tests (vitest.browser.config.ts): what a style card's header preview draws
import { afterEach, expect, test } from "vitest";
import { cardPreview, type PreviewValues } from "./preview";

afterEach(() => document.body.replaceChildren());

const preview = (values: Partial<PreviewValues>) =>
  cardPreview(
    { attrs: values.attrs ?? {}, options: values.options ?? {} },
    { sample: "Sample", off: false, neutral: "#3b3b3b" }
  );

const shapeOf = (nodes: Element[]) => nodes[0].firstElementChild!;

test("one chip carries both the fill and the stroke of a card", () => {
  const nodes = preview({ attrs: { fill: "#4a7a52", "fill-opacity": 0.5, stroke: "#22331f", "stroke-width": 2 } });

  expect(nodes).toHaveLength(1);
  const shape = shapeOf(nodes);
  expect(shape.tagName).toBe("rect");
  expect(shape.getAttribute("fill")).toBe("#4a7a52");
  expect(shape.getAttribute("fill-opacity")).toBe("0.5");
  expect(shape.getAttribute("stroke")).toBe("#22331f");
  expect(shape.getAttribute("stroke-width")).toBe("2");
});
