import { describe, expect, it } from "vitest";
import { BattleScale } from "./battle-scale";

describe("battle scale", () => {
  it("turns km/h into metres a tick of eight seconds and back to m/s", () => {
    expect(BattleScale.toMetresPerTick(3.6)).toBe(8);
    expect(BattleScale.toMetresPerSecond(BattleScale.toMetresPerTick(12.6))).toBeCloseTo(3.5, 5);
    expect(BattleScale.minutesToTicks(8)).toBe(60);
  });
});
