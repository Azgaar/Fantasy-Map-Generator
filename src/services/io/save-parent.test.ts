// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const writeQuick = vi.fn();
const writeAuto = vi.fn();

vi.mock("@/services/io/browser-saves", () => ({
  BrowserSaves: {
    writeQuick: (...args: unknown[]) => writeQuick(...args),
    writeAuto: (...args: unknown[]) => writeAuto(...args)
  }
}));

import { Save } from "./save";

afterEach(() => {
  vi.restoreAllMocks();
  writeQuick.mockReset();
  writeAuto.mockReset();
  options.map.viewOnly = false;
  window.history.replaceState({}, "", "/");
});

describe("browser save posts to the parent", () => {
  it("posts the stored text after the browser write resolves", async () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    writeQuick.mockResolvedValue(undefined);
    const post = vi.spyOn(window.parent, "postMessage");

    await Save.writeToStorage("MAP-TEXT", "quick");

    expect(writeQuick).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledExactlyOnceWith(
      { type: "lore-n-roll:azgaar-save", map: "MAP-TEXT" },
      "https://app.loreandroll.com"
    );
  });

  it("does not post when the browser write rejects", async () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    writeAuto.mockRejectedValue(new Error("full"));
    const post = vi.spyOn(window.parent, "postMessage");

    await expect(Save.writeToStorage("MAP-TEXT", "auto")).rejects.toThrow("full");
    expect(post).not.toHaveBeenCalled();
  });
});
