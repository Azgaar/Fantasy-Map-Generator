// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { loadingTip, StatusLine } from "./status-line";

const line = () => document.getElementById("statusLine")!.textContent;

beforeEach(() => {
  document.body.innerHTML = '<div id="statusLine"></div>';
  StatusLine.clear();
});

describe("status line", () => {
  test("shows the last pinned hint and the one before once it goes", () => {
    StatusLine.pin("heightmap", "Heightmap edit mode is active");
    StatusLine.pin("paint", "Click to select, drag to paint");
    expect(line()).toBe("Click to select, drag to paint");

    StatusLine.unpin("paint");
    expect(line()).toBe("Heightmap edit mode is active");
  });

  test("taking away a covered hint keeps the shown one", () => {
    StatusLine.pin("heightmap", "Heightmap edit mode is active");
    StatusLine.pin("paint", "Click to select, drag to paint");
    StatusLine.unpin("heightmap");
    expect(line()).toBe("Click to select, drag to paint");
  });

  test("a hint pinned again changes in place, under a later one", () => {
    StatusLine.pin("annex", "Click a state to annex");
    StatusLine.pin("loading", "Loading…");
    StatusLine.pin("annex", "Annexing Ovis");
    expect(line()).toBe("Loading…");

    StatusLine.unpin("loading");
    expect(line()).toBe("Annexing Ovis");
  });

  test("the map hover shows over the hint, the hint shows without it", () => {
    StatusLine.readout("Biome: Grassland");
    StatusLine.pin("riverCreator", "Click to add river point");
    expect(line()).toBe("Click to add river point"); // the mode may own the map hover now

    StatusLine.readout("Biome: Taiga");
    expect(line()).toBe("Biome: Taiga");
    StatusLine.readout("");
    expect(line()).toBe("Click to add river point");

    StatusLine.readout("Biome: Taiga");
    StatusLine.unpin("riverCreator");
    expect(line()).toBe(""); // stale until the pointer moves
  });

  test("clearing drops every hint", () => {
    StatusLine.pin("firstVisit", "Click the arrow button for options");
    StatusLine.pin("paint", "Click to select, drag to paint");
    StatusLine.clear();
    expect(line()).toBe("");
  });

  test("a lazy load keeps the pinned hint", () => {
    StatusLine.pin("paint", "Click to select, drag to paint");
    loadingTip.start();
    expect(line()).toBe("Loading…");
    loadingTip.end();
    expect(line()).toBe("Click to select, drag to paint");
  });
});
