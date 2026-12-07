import { describe, expect, it } from "vitest";
import { fmgCityNetwork } from "./network";

describe("fmgCityNetwork", () => {
  it("exports the rivers within reach in kilometres with their confluence and names", () => {
    const graph = {
      cells: { r: [1], area: [1], p: [[0, 0]] as [number, number][] },
      rivers: [
        {
          i: 3,
          parent: 1,
          cells: [],
          points: [
            [5, -10],
            [5, 0.1]
          ] as [number, number][],
          width: 0.01,
          name: "Far",
          type: "Creek"
        },
        {
          i: 2,
          parent: 1,
          cells: [],
          points: [
            [0.3, -10],
            [0.3, 0.1]
          ] as [number, number][],
          width: 0.01,
          name: "Bram",
          type: "Creek"
        },
        {
          i: 1,
          parent: 0,
          cells: [],
          points: [
            [-10, 0.1],
            [10, 0.1]
          ] as [number, number][],
          width: 0.05,
          name: "Saltwater",
          type: "River"
        }
      ]
    };
    // 2 km per map unit: the creek joins 600 m east, the far creek lies 10 km east.
    const network = fmgCityNetwork(graph, 0, 0, 0, 2, 1.65);
    expect(network.rivers?.map(r => [r.id, r.name, r.type, r.joins])).toEqual([
      [1, "Saltwater", "River", undefined],
      [2, "Bram", "Creek", 1]
    ]);
    const creek = network.rivers![1].points;
    expect(creek[0]).toEqual([0.6, -1.65]);
    expect(creek.at(-1)).toEqual([0.6, 0.2]);
    expect(fmgCityNetwork(graph, 0, 0, 0).rivers).toBeUndefined();
  });

  it("exports the course FMG draws and its width there", () => {
    const graph = {
      cells: { r: [1], area: [1], p: [[0, 0]] as [number, number][] },
      rivers: [{ i: 1, parent: 0, cells: [7, 8], width: 3 }]
    };
    // The drawn course bends through the burg's square; its full width is 0.1 map units at the burg.
    const meander = () => ({
      points: [
        [-1, 0.1],
        [0, 0.3],
        [1, 0.1]
      ] as [number, number][],
      widths: [0.05, 0.1, 0.2]
    });
    const [river] = fmgCityNetwork(graph, 0, 0, 0, 1, 0.5, meander).rivers!;
    expect(river.points).toEqual([
      [-0.5, 0.2],
      [0, 0.3],
      [0.5, 0.2]
    ]);
    expect(river.widthKm).toBe(0.1);
  });
});
