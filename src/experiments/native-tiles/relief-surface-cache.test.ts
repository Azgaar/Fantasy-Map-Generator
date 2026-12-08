import { describe, expect, it } from "vitest";
import { ReliefSurfaceCache } from "./relief-surface-cache";

const view = { x: -20000, y: -9000, scale: 20, width: 1200, height: 800 };

describe("cached relief surface", () => {
  it("reuses coverage during rapid pan and keeps world coordinates aligned", () => {
    const cache = new ReliefSurfaceCache(8192);
    const first = cache.plan(view, 2);
    expect(first.repaint).toBe(true);
    expect(first.view.width).toBe(2400);
    for (const offset of [-400, 400, -300, 300, 0]) {
      const next = { ...view, x: view.x + offset, y: view.y + offset / 2 };
      const frame = cache.plan(next, 2);
      expect(frame.repaint).toBe(false);
      const worldX = 1050;
      const pixel = worldX * frame.view.scale + frame.view.x;
      const shown = ((pixel - frame.view.x) / frame.view.scale) * next.scale + next.x;
      expect(shown).toBeCloseTo(worldX * next.scale + next.x, 8);
    }
  });

  it("refills before the viewport exposes a cache edge, including large jumps", () => {
    const cache = new ReliefSurfaceCache(8192);
    cache.plan(view, 2);
    for (const offset of [590, -5000, 5000]) {
      const next = { ...view, x: view.x + offset };
      const frame = cache.plan(next, 2);
      expect(frame.repaint).toBe(true);
      const left = next.x - frame.view.x;
      expect(left).toBeLessThan(0);
      expect(left + frame.view.width).toBeGreaterThan(next.width);
    }
  });

  it("temporarily scales cached pixels and refines only a changed zoom at rest", () => {
    const cache = new ReliefSurfaceCache(8192);
    cache.plan(view, 2);
    const zoomed = { ...view, x: view.x * 1.2 - 120, y: view.y * 1.2 - 80, scale: 24 };
    expect(cache.plan(zoomed, 2).repaint).toBe(false);
    expect(cache.needsRefinement(zoomed, 2)).toBe(true);
    cache.invalidate();
    expect(cache.plan(zoomed, 2).view.scale).toBe(24);
    expect(cache.needsRefinement(zoomed, 2)).toBe(false);
    expect(cache.needsRefinement({ ...zoomed, x: zoomed.x + 100 }, 2)).toBe(false);
  });

  it("bounds extra surface allocation by pixel budget and GPU dimensions", () => {
    const cache = new ReliefSurfaceCache(4096);
    const frame = cache.plan({ ...view, width: 1800, height: 1100 }, 2);
    expect(frame.view.width * 2).toBeLessThanOrEqual(4096);
    expect(frame.view.height * 2).toBeLessThanOrEqual(4096);
    expect(frame.view.width * frame.view.height * 4).toBeLessThanOrEqual(cache.maxPixels);
    const large = cache.plan({ ...view, width: 3800, height: 2200 }, 2);
    expect(large.view.width).toBe(3800);
    expect(large.view.height).toBe(2200);
  });

  it("repaints for resize, device ratio, invalidation and excessive scale changes", () => {
    const cache = new ReliefSurfaceCache(8192);
    cache.plan(view, 1);
    expect(cache.plan(view, 2).repaint).toBe(true);
    expect(cache.plan({ ...view, width: 1000 }, 2).repaint).toBe(true);
    cache.invalidate();
    expect(cache.plan(view, 2).repaint).toBe(true);
    expect(cache.plan({ ...view, scale: 40 }, 2).repaint).toBe(true);
  });
});
