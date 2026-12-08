import { describe, expect, it, vi } from "vitest";
import { changedRange, latestFrame, packSprites } from "./relief-worker-protocol";

describe("worker relief scene updates", () => {
  it("preserves sprite order and detects a one-coordinate edit", () => {
    const symbols = new Map([
      ["mount", 1],
      ["tree", 0]
    ]);
    const sprites = [
      { x: 1, y: 2, s: 3, symbol: "mount" },
      { x: 4, y: 5, s: 6, symbol: "tree" }
    ];
    const before = packSprites(sprites, symbols);
    expect([...before]).toEqual([1, 2, 3, 1, 4, 5, 6, 0]);
    sprites[1].x = 7;
    expect(changedRange(before, packSprites(sprites, symbols))).toEqual({ first: 4, end: 5, replace: false });
    expect(changedRange(before, before).end).toBe(0);
    expect(changedRange(before, packSprites([], symbols))).toEqual({ first: 0, end: 0, replace: true });
  });

  it("rejects missing artwork instead of uploading an invalid layer", () => {
    expect(() => packSprites([{ x: 1, y: 2, s: 3, symbol: "unknown" }], new Map())).toThrow("Missing relief symbol");
  });
});

describe("worker relief scheduling", () => {
  it("draws only the newest camera and schedules no idle frames", () => {
    let run = () => {};
    const schedule = vi.fn((callback: () => void) => {
      run = callback;
      return 1;
    });
    const draw = vi.fn();
    const frames = latestFrame<number>(schedule, vi.fn(), draw);
    for (let i = 0; i < 100; i++) frames.push(i);
    expect(schedule).toHaveBeenCalledTimes(1);
    run();
    expect(draw).toHaveBeenCalledExactlyOnceWith(99);
    expect(schedule).toHaveBeenCalledTimes(1);
    frames.push(100);
    run();
    expect(draw).toHaveBeenLastCalledWith(100);
  });

  it("cancels a scheduled frame when the context fails", () => {
    const cancel = vi.fn();
    const frames = latestFrame<number>(() => 42, cancel, vi.fn());
    frames.push(1);
    frames.stop();
    expect(cancel).toHaveBeenCalledWith(42);
  });
});
