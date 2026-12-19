import { describe, expect, it } from "vitest";
import { ClimateRaster } from "@/model/physical/climate/raster";
import { FlowField } from "./flow-field";

// a Map with land on its western half and a steady flow to the east
function getField(seaOnly: boolean): FlowField {
  const frame = { width: 400, height: 200, spacing: 10, latN: 40, latT: 20 };
  const raster = ClimateRaster.build(frame, x => (x < 200 ? 484 : 0));
  const east = new Float32Array(raster.nx * raster.ny).fill(2);
  const south = new Float32Array(raster.nx * raster.ny);
  return new FlowField(raster, { east, south }, { seaOnly });
}

describe("flow field", () => {
  it("tells the flow against the pace and nothing off the Map", () => {
    const field = getField(false);
    expect(field.at(100, 100)).toEqual([1, 0]);
    expect(field.at(-1, 100)).toBeNull();
    expect(field.at(100, 201)).toBeNull();
  });

  it("carries a sea flow under the coast and no further inland", () => {
    const field = getField(true);
    expect(field.at(100, 100)).toBeNull();
    expect(field.at(190, 100)).toEqual([1, 0]);
    expect(field.at(300, 100)).toEqual([1, 0]);
    for (const { points } of field.trace(20, 60)) {
      for (const [x] of points) expect(x).toBeGreaterThan(150);
    }
  });

  it("ends the lines where the way is closed", () => {
    const lines = getField(false).trace(20, 60, x => x < 303);
    const ends = lines.map(({ points }) => points[points.length - 1][0]);
    expect(Math.max(...ends)).toBeGreaterThan(302);
    expect(Math.max(...ends)).toBeLessThan(303);
  });

  it("traces lines along the flow that keep apart", () => {
    const lines = getField(false).trace(20, 60);
    expect(lines.length).toBeGreaterThan(20);
    for (const { points } of lines) {
      const [first, last] = [points[0], points[points.length - 1]];
      expect(last[0]).toBeGreaterThan(first[0]);
      expect(last[1]).toBeCloseTo(first[1]);
      expect(last[0] - first[0]).toBeLessThanOrEqual(64);
    }
    const starts = new Set(
      lines.map(({ points }) => `${Math.round(points[0][0] / 10)} ${Math.round(points[0][1] / 10)}`)
    );
    expect(starts.size).toBe(lines.length);
  });
});
