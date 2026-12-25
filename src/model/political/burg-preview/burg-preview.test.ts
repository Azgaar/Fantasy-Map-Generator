import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Burg } from "@/types/burg";
import { BurgPreview, PREVIEW_GENERATORS } from "./burg-preview";

const burg = { i: 1, group: "city" } as Burg;

beforeEach(() => {
  vi.stubGlobal("options", { map: { burgs: { groups: [{ name: "city" }] } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(Object.entries(PREVIEW_GENERATORS))(
  "treats a link to %s as its page, made here or given",
  async (id, generator) => {
    const link = `https://${generator.site}/?town=1`;
    vi.spyOn(generator, "getLink").mockReturnValue(link);
    options.map.burgs.groups[0].preview = id;
    expect(await BurgPreview.get(burg)).toEqual({ link, frame: generator.getFrameLink(link), generator });

    const given = await BurgPreview.get({ ...burg, link });
    expect(given).toMatchObject({ link, frame: link });
    expect(given?.generator?.site).toBe(generator.site);
  }
);

it("knows no generator for other sites and for groups without one", async () => {
  expect(await BurgPreview.get(burg)).toBeNull();
  const link = "https://example.com/?from=watabou.github.io";
  expect(await BurgPreview.get({ ...burg, link })).toEqual({ link, frame: link, generator: undefined });
});

it("keeps the survey fragment for Atlas and only uses the dedicated endpoint", () => {
  const generator = PREVIEW_GENERATORS.settlemaker;
  const url = `https://${generator.site}`;
  expect(generator.getAtlasLink?.(`${url}?theme=night#i=abc`)).toBe(`${url}?theme=night&atlas=1#i=abc`);
  expect(generator.getAtlasLink?.(`${url}-other#i=abc`)).toBeUndefined();
  expect(generator.getAtlasLink?.("https://example.com/fmg#i=abc")).toBeUndefined();
});
