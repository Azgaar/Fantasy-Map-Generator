import { describe, expect, it } from "vitest";
import { BattleTime } from "./time";

describe("battle time", () => {
  it("shows the time of day from the start hour", () => {
    expect(BattleTime.formatClock(14, 0)).toBe("14:00:00");
    expect(BattleTime.formatClock(6, 8)).toBe("06:01:04");
    expect(BattleTime.formatClock(23, 600)).toBe("00:20:00");
  });
});
