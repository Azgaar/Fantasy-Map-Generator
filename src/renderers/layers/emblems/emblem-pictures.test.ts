// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadIcons = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/model/icons", () => ({ Icons: { loadAll: loadIcons } }));
vi.mock("@/renderers/svg-picture", () => ({ loadSvgPicture: async (_svg: unknown, side: number) => side }));

import { EmblemPictures } from "./emblem-pictures";

const close = vi.fn();
const settle = () => new Promise(resolve => setTimeout(resolve));
const needs = (side: number, atRest = false) => ({ side, ink: "", atRest });
const addDrawing = (id: string, coa = "{}") =>
  document.body.insertAdjacentHTML("beforeend", `<svg id="${id}" data-coa='${coa}'></svg>`);
let pictures: EmblemPictures;
const side = (id: string) => pictures.get(id)?.width;

beforeEach(() => {
  document.body.innerHTML = "";
  close.mockClear();
  Object.assign(globalThis, { createImageBitmap: async (width: number) => ({ width, close }) });
  pictures = new EmblemPictures(() => {});
});

describe("emblem pictures", () => {
  it("draws another size only once the map is at rest", async () => {
    addDrawing("a");
    pictures.request("a", needs(50));
    await settle();
    expect(side("a")).toBe(128);

    pictures.request("a", needs(200));
    await settle();
    expect(side("a")).toBe(128);

    pictures.request("a", needs(200, true));
    await settle();
    expect(side("a")).toBe(512);
    expect(close).toHaveBeenCalledOnce();
  });

  it("does not keep a blank for a drawing freed while it waited", async () => {
    addDrawing("a");
    loadIcons.mockImplementationOnce(async () => document.getElementById("a")!.remove());
    pictures.request("a", needs(50));
    await settle();
    expect(pictures.get("a")).toBeNull();

    addDrawing("a");
    pictures.request("a", needs(50));
    await settle();
    expect(side("a")).toBe(128);
  });

  it("shows the old emblem until the edited one is drawn", async () => {
    addDrawing("a");
    pictures.request("a", needs(50));
    await settle();
    const old = pictures.get("a");

    document.getElementById("a")!.dataset.coa = '{"t1":"or"}';
    pictures.request("a", needs(50));
    expect(pictures.get("a")).toBe(old);
    await settle();
    expect(pictures.get("a")).not.toBe(old);
  });
});
