// @vitest-environment jsdom
import { expect, it } from "vitest";
import "@/model/story/journeys/transports-generator";
import { MapRepair } from "./map-repair";

it("unassigns each invalid cell owner from its own array only", () => {
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      state: [0, 1, 9],
      province: [0, 2, 0],
      culture: [0, 5, 1],
      religion: [0, 0, 7],
      burg: [0, 0, 0],
      r: [0, 3, 0],
      f: [1, 1, 1],
      routes: {}
    },
    vertices: { p: [] },
    features: [0, { i: 1 }],
    states: [{ i: 0 }, { i: 1 }],
    provinces: [0],
    cultures: [{ i: 0 }, { i: 1 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [],
    routes: [],
    markers: [],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  const { state, province, culture, religion, r } = pack.cells;
  expect([state, province, culture, religion, r]).toEqual([
    [0, 1, 0],
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, 0],
    [0, 0, 0]
  ]);
  expect(repairs).toHaveLength(5);
});

it("removes rivers with less than 2 cells and frees their cells and lakes", () => {
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      state: [0, 0, 0],
      province: [],
      culture: [],
      religion: [],
      burg: [],
      r: [1, 2, 2],
      f: [1, 1, 1],
      h: [20, 20, 20],
      routes: {}
    },
    vertices: { p: [] },
    features: [0, { i: 1, type: "lake", height: 20, inlets: [1, 2] }],
    states: [{ i: 0 }],
    provinces: [0],
    cultures: [{ i: 0 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [
      { i: 1, cells: [0] },
      { i: 2, cells: [1, 2] }
    ],
    routes: [],
    markers: [],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  expect(pack.rivers.map(river => river.i)).toEqual([2]);
  expect(pack.cells.r).toEqual([0, 2, 2]);
  expect(pack.features[1].inlets).toEqual([2]);
  expect(repairs).toHaveLength(2);
});

it("marks the cells of a river's course the river is missing from", () => {
  globalThis.grid = { cells: { prec: [5, 5, 5] } } as unknown as typeof grid;
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      state: [0, 0, 0],
      province: [],
      culture: [],
      religion: [],
      burg: [],
      r: [1, 0, 1],
      fl: [150, 5, 200],
      conf: [0, 0, 0],
      g: [0, 1, 2],
      f: [1, 1, 1],
      h: [20, 20, 20],
      routes: {}
    },
    vertices: { p: [] },
    features: [0, { i: 1 }],
    states: [{ i: 0 }],
    provinces: [0],
    cultures: [{ i: 0 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [{ i: 1, cells: [0, 1, 2] }],
    routes: [],
    markers: [],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  expect(pack.cells.r).toEqual([1, 1, 1]);
  expect(pack.cells.fl).toEqual([150, 150, 200]);
  expect(repairs).toHaveLength(1);
});

it("drops river points that no longer match the river cells", () => {
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      state: [0, 0, 0],
      province: [],
      culture: [],
      religion: [],
      burg: [],
      r: [1, 1, 2],
      f: [1, 1, 1],
      h: [20, 20, 20],
      routes: {}
    },
    vertices: { p: [] },
    features: [0, { i: 1 }],
    states: [{ i: 0 }],
    provinces: [0],
    cultures: [{ i: 0 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [
      {
        i: 1,
        cells: [0, 1, 2],
        points: [
          [1, 1],
          [2, 2]
        ]
      },
      {
        i: 2,
        cells: [2, 1],
        points: [
          [3, 3],
          [2, 2]
        ]
      }
    ],
    routes: [],
    markers: [],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  expect(pack.rivers.map(river => river.points)).toEqual([
    undefined,
    [
      [3, 3],
      [2, 2]
    ]
  ]);
  expect(repairs).toHaveLength(1);
});

it("relinks routes, markers and regiments whose cells are left from another graph", () => {
  globalThis.grid = { spacing: 8 } as unknown as typeof grid;
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      p: [
        [5, 5],
        [15, 5],
        [25, 5]
      ],
      state: [0, 1, 1],
      province: [],
      culture: [],
      religion: [],
      burg: [],
      r: [],
      f: [1, 1, 1],
      routes: { 0: { 1: 0 }, 1: { 0: 0, 9: 0 }, 9: { 1: 0 } }
    },
    vertices: { p: [] },
    features: [0, { i: 1 }],
    states: [{ i: 0 }, { i: 1, military: [{ i: 0, cell: 9, bx: 25, by: 5, children: [{ cell: 0, bx: 25, by: 5 }] }] }],
    provinces: [0],
    cultures: [{ i: 0 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [],
    routes: [
      {
        i: 0,
        points: [
          [5, 5, 1],
          [15, 5, 2],
          [25, 5, 9]
        ]
      }
    ],
    markers: [{ i: 0, x: 25, y: 5, cell: 0 }],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  expect(pack.routes[0].points.map(point => point[2])).toEqual([0, 1, 2]);
  expect(pack.cells.routes).toEqual({ 0: { 1: 0 }, 1: { 0: 0, 2: 0 }, 2: { 1: 0 } });
  expect(pack.markers[0].cell).toBe(2);
  const [regiment] = pack.states[1].military!;
  expect([regiment.cell, regiment.children![0].cell]).toEqual([2, 0]); // a valid cell away from the base is kept
  expect(repairs).toHaveLength(3);
});

it("removes route links to missing cells when the route points are sound", () => {
  globalThis.grid = { spacing: 8 } as unknown as typeof grid;
  globalThis.pack = {
    cells: {
      i: [0, 1],
      p: [
        [5, 5],
        [15, 5]
      ],
      state: [0, 0],
      province: [],
      culture: [],
      religion: [],
      burg: [],
      r: [],
      f: [1, 1],
      routes: { 0: { 1: 0, 999: 0 }, 1: { 0: 0 }, 999: { 0: 0 } }
    },
    vertices: { p: [] },
    features: [0, { i: 1 }],
    states: [{ i: 0 }],
    provinces: [0],
    cultures: [{ i: 0 }],
    religions: [{ i: 0 }],
    burgs: [{ i: 0 }],
    rivers: [],
    routes: [
      {
        i: 0,
        points: [
          [5, 5, 0],
          [15, 5, 1]
        ]
      }
    ],
    markers: [],
    events: [],
    journeys: []
  } as unknown as typeof pack;

  const repairs = MapRepair.repair();

  expect(pack.cells.routes).toEqual({ 0: { 1: 0 }, 1: { 0: 0 } });
  expect(repairs).toHaveLength(2);
});

it("puts grid heights back on their side of the coastline", () => {
  globalThis.grid = {
    cells: { h: Uint8Array.from([5, 13, 30, 25]), f: [1, 2, 2, 1] },
    features: [0, { i: 1, land: false }, { i: 2, land: true }]
  } as unknown as typeof grid;

  expect(MapRepair.repairCoastline()).toHaveLength(1);
  expect([...grid.cells.h]).toEqual([5, 20, 30, 19]);
  expect(MapRepair.repairCoastline()).toEqual([]);
});
