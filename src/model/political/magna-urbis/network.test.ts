import { describe, expect, it } from "vitest";
import { fmgCityNetwork } from "./network";

describe("fmgCityNetwork", () => {
  it("exports the rivers within reach in kilometres with their confluence and names", () => {
    const graph: Parameters<typeof fmgCityNetwork>[0] = {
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
    const graph: Parameters<typeof fmgCityNetwork>[0] = {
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
  it("keeps a local tributary guide when the kilometre crop rounds down to its confluence", () => {
    const graph: Parameters<typeof fmgCityNetwork>[0] = {
      cells: { r: [1], area: [4], p: [[0, 0]] as [number, number][] },
      rivers: [
        {
          i: 1,
          parent: 0,
          cells: [],
          points: [
            [-2, 0.5999],
            [2, 0.5999]
          ],
          width: 0.05
        },
        {
          i: 2,
          parent: 1,
          cells: [],
          points: [
            [1.2, 1.2],
            [0.5999, 0.5999]
          ],
          width: 0.01
        }
      ]
    };
    const network = fmgCityNetwork(graph, 0, 0, 0, 1, 0.6);
    const branch = network.rivers!.find(river => river.id === 2)!;
    expect(branch.points).toEqual([[0.6, 0.6]]);
    expect(branch.joins).toBe(1);
    expect(branch.local!.length).toBeGreaterThanOrEqual(2);
    expect(branch.local!.length).toBeLessThanOrEqual(9);
    expect(branch.local![0]).not.toEqual(branch.local!.at(-1));
    expect(network).toEqual(fmgCityNetwork(graph, 0, 0, 0, 1, 0.6));
  });
  it("keeps the burg river's local direction when the world-scale course misses the crop", () => {
    const graph: Parameters<typeof fmgCityNetwork>[0] = {
      cells: { r: [1], area: [1], p: [[0, 0]] },
      rivers: [
        {
          i: 1,
          parent: 0,
          cells: [],
          points: [
            [10, -10],
            [10, 10]
          ],
          width: 0.06
        }
      ]
    };
    const [home] = fmgCityNetwork(graph, 0, 0, 0, 1, 0.6).rivers!;
    expect(home.town).toBe(true);
    expect(home.points).toEqual([]);
    expect(home.local!.length).toBeGreaterThanOrEqual(2);
    expect(home.local![0][0]).toBe(0);
    expect(home.local!.at(-1)![0]).toBe(0);
    expect(home.local![0][1]).toBeLessThan(home.local!.at(-1)![1]);
  });
});
