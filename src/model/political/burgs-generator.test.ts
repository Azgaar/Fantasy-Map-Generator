import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Routes } from "@/model/economy/routes-generator";
import type { Burg } from "./burgs-generator";
import { Burgs } from "./burgs-generator";

// ---------------------------------------------------------------------------
// Minimal pack geometry used across all scenarios
// ---------------------------------------------------------------------------
//
// Cell layout (index = cell id):
//   0 – dummy land cell
//   1 – land cell, burg 1 lives here; voronoi-adjacent to lake cell 4
//   2 – land cell, burg 2 lives here; voronoi-adjacent to lake cell 4
//   3 – unused
//   4 – lake water cell (belongs to whichever lake feature the test sets up)
//   5 – ocean water cell (feature 2 – ocean)
//
// Vertices shared between land and lake cells (required by getCloseToEdgePoint):
//   v0, v1  →  shared by cell 1 and cell 4
//   v2, v3  →  shared by cell 2 and cell 4
//
// River 10 is the outlet river that flows [cell 4 → cell 5] (lake → ocean)
// and is used in the "open lake draining to ocean" scenario.

const BASE_CELLS = {
  haven: [0, 4, 4, 0, 0, 0], // cells 1 & 2 look onto lake cell 4
  harbor: [0, 1, 1, 0, 0, 0], // safe harbour on both land cells
  f: [0, 0, 0, 0, 1, 2], // cell 4 → feature 1 (lake); cell 5 → feature 2 (ocean)
  g: [0, 0, 0, 0, 0, 0], // grid-cell index for temperature lookup
  r: [0, 0, 0, 0, 0, 0], // no rivers on land cells
  fl: [0, 0, 0, 0, 0, 0], // no flux
  p: [
    [0, 0],
    [0, 5],
    [10, 5],
    [0, 0],
    [5, 5],
    [20, 5]
  ] as [number, number][],
  v: [[], [0, 1], [2, 3], [], [], []] // cell 1 → vertices 0,1; cell 2 → vertices 2,3
};

const BASE_VERTICES = {
  // c[v] = cells that share vertex v
  c: [
    [1, 4],
    [1, 4],
    [2, 4],
    [2, 4]
  ],
  // p[v] = [x, y] of vertex v
  p: [
    [5, 0],
    [5, 10],
    [15, 0],
    [15, 10]
  ] as [number, number][]
};

function makeBurgs() {
  return [
    0 as any, // index 0 is the dummy placeholder
    { i: 1, cell: 1, x: 0, y: 5, capital: 0 },
    { i: 2, cell: 2, x: 10, y: 5, capital: 0 }
  ];
}

// ---------------------------------------------------------------------------

describe("BurgsModule.assignPorts — open-lake port promotion", () => {
  beforeEach(async () => {
    globalThis.window = globalThis.window || ({} as any);
    globalThis.grid = { cells: { temp: new Array(10).fill(20) } } as any;

    // Modules are cached by Vitest; re-import is a no-op after the first run,
    // so we re-wire the globals each time instead.
    await import("@/model/graph/pack-generator"); // the river-bank shift is checked against the cell under it
    await import("@/model/physical/river-generator");
    await import("./burgs-generator");
  });

  // -------------------------------------------------------------------------
  it("gives lake-shore burgs burg.port = oceanFeatureId when the lake drains to the sea", () => {
    // Feature 1 = open lake (outlet → river 10); feature 2 = ocean.
    // River 10: lake cell 4 → ocean cell 5.
    globalThis.pack = {
      burgs: makeBurgs(),
      cells: { ...BASE_CELLS },
      features: [null, { i: 1, type: "lake", cells: 3, outlet: 10 }, { i: 2, type: "ocean" }],
      vertices: BASE_VERTICES,
      rivers: [{ i: 10, cells: [4, 5] }]
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(2); // ocean feature id
    expect(burgs[2].port).toBe(2);
  });

  // -------------------------------------------------------------------------
  it("keeps burg.port = lakeFeatureId for burgs on a closed lake (no outlet)", () => {
    // Feature 1 = closed lake (no outlet property).
    globalThis.pack = {
      burgs: makeBurgs(),
      cells: { ...BASE_CELLS },
      features: [
        null,
        { i: 1, type: "lake", cells: 3 }, // no outlet
        { i: 2, type: "ocean" }
      ],
      vertices: BASE_VERTICES,
      rivers: []
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(1); // lake feature id
    expect(burgs[2].port).toBe(1);
  });

  // -------------------------------------------------------------------------
  it.each(["dry", "frozen", "lava"])("does not make ports on a %s lake (cannot be sailed)", subtype => {
    globalThis.pack = {
      burgs: makeBurgs(),
      cells: { ...BASE_CELLS },
      features: [null, { i: 1, type: "lake", cells: 3, subtype }, { i: 2, type: "ocean" }],
      vertices: BASE_VERTICES,
      rivers: []
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBeUndefined();
    expect(burgs[2].port).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  it("keeps burg.port = lakeFeatureId when the outlet river exits the map", () => {
    // River 10's last cell is -1 (off-map), so resolveLakeDrainFeature returns null.
    globalThis.pack = {
      burgs: makeBurgs(),
      cells: { ...BASE_CELLS },
      features: [null, { i: 1, type: "lake", cells: 3, outlet: 10 }, { i: 2, type: "ocean" }],
      vertices: BASE_VERTICES,
      rivers: [{ i: 10, cells: [4, -1] }] // -1 = exits map
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(1); // stays on lake, not promoted to ocean
    expect(burgs[2].port).toBe(1);
  });

  // -------------------------------------------------------------------------
  it("promotes lake-shore burgs to a downstream closed lake when the chain ends there", () => {
    // Feature 1 = open lake (outlet → river 10).
    // River 10 ends in cell 6 which belongs to feature 3 = closed lake.
    const cells = {
      ...BASE_CELLS,
      f: [0, 0, 0, 0, 1, 2, 3], // cell 6 → feature 3 (closed downstream lake)
      haven: [0, 4, 4, 0, 0, 0, 0],
      harbor: [0, 1, 1, 0, 0, 0, 0],
      g: [0, 0, 0, 0, 0, 0, 0],
      r: [0, 0, 0, 0, 0, 0, 0],
      fl: [0, 0, 0, 0, 0, 0, 0],
      p: [
        [0, 0],
        [0, 5],
        [10, 5],
        [0, 0],
        [5, 5],
        [20, 5],
        [30, 5]
      ] as [number, number][],
      v: [[], [0, 1], [2, 3], [], [], [], []]
    };

    globalThis.pack = {
      burgs: makeBurgs(),
      cells,
      features: [
        null,
        { i: 1, type: "lake", cells: 3, outlet: 10 }, // open lake
        { i: 2, type: "ocean" },
        { i: 3, type: "lake", cells: 2 } // closed downstream lake
      ],
      vertices: BASE_VERTICES,
      rivers: [{ i: 10, cells: [4, 6] }] // drains into closed lake cell 6
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(3); // closed-lake feature id
    expect(burgs[2].port).toBe(3);
  });

  // -------------------------------------------------------------------------
  it("does not assign a port when fewer than 2 candidates share a feature", () => {
    // Only burg 1 qualifies (burg 2 has no harbour).
    const cells = {
      ...BASE_CELLS,
      harbor: [0, 1, 0, 0, 0, 0] // only cell 1 has a safe harbour
    };

    globalThis.pack = {
      burgs: makeBurgs(),
      cells,
      features: [null, { i: 1, type: "lake", cells: 3, outlet: 10 }, { i: 2, type: "ocean" }],
      vertices: BASE_VERTICES,
      rivers: [{ i: 10, cells: [4, 5] }]
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBeUndefined(); // single candidate → no port
    expect(burgs[2].port).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  it("does not alter locked burgs", () => {
    globalThis.pack = {
      burgs: [
        0 as any,
        { i: 1, cell: 1, x: 0, y: 5, capital: 0, lock: true, port: 99 },
        { i: 2, cell: 2, x: 10, y: 5, capital: 0 }
      ],
      cells: { ...BASE_CELLS },
      features: [null, { i: 1, type: "lake", cells: 3, outlet: 10 }, { i: 2, type: "ocean" }],
      vertices: BASE_VERTICES,
      rivers: [{ i: 10, cells: [4, 5] }]
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(99); // locked — unchanged
    expect(burgs[2].port).toBeUndefined(); // alone after locking → no port
  });

  // -------------------------------------------------------------------------
  // Two islands share ocean feature 2. Island A's burg has a safe harbour;
  // island B's burg only has an exposed coast (harbor = 2, not a capital).
  // Both must become ports so neither island is cut off from sea trade.
  it("promotes an exposed coastal burg so its island is not left portless", () => {
    globalThis.pack = {
      burgs: [0 as any, { i: 1, cell: 1, x: 5, y: 5, capital: 0 }, { i: 2, cell: 2, x: 15, y: 5, capital: 0 }],
      cells: {
        haven: [0, 3, 3, 0],
        harbor: [0, 1, 2, 0], // burg 1 safe harbour, burg 2 exposed coast
        f: [0, 10, 11, 2], // burg 1 → island 10, burg 2 → island 11, cell 3 → ocean 2
        g: [0, 0, 0, 0],
        r: [0, 0, 0, 0],
        fl: [0, 0, 0, 0],
        p: [
          [0, 0],
          [5, 5],
          [15, 5],
          [10, 5]
        ] as [number, number][],
        v: [[], [0, 1], [2, 3], []]
      },
      features: [null, null, { i: 2, type: "ocean", cells: 5 }],
      vertices: {
        c: [
          [1, 3],
          [1, 3],
          [2, 3],
          [2, 3]
        ],
        p: [
          [5, 0],
          [5, 10],
          [15, 0],
          [15, 10]
        ] as [number, number][]
      },
      rivers: []
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(2); // safe-harbour island
    expect(burgs[2].port).toBe(2); // exposed-coast island — now reachable
  });

  // -------------------------------------------------------------------------
  // A single island borders its own sea with two exposed coastal burgs and no
  // safe harbour. Both should become ports so an internal sea route can form.
  it("gives a lone island two ports when it has no safe harbour", () => {
    globalThis.pack = {
      burgs: [0 as any, { i: 1, cell: 1, x: 5, y: 5, capital: 0 }, { i: 2, cell: 2, x: 15, y: 5, capital: 0 }],
      cells: {
        haven: [0, 3, 3, 0],
        harbor: [0, 2, 2, 0], // both exposed, neither a safe harbour
        f: [0, 10, 10, 2], // both burgs on island 10; cell 3 → ocean 2
        g: [0, 0, 0, 0],
        r: [0, 0, 0, 0],
        fl: [0, 0, 0, 0],
        p: [
          [0, 0],
          [5, 5],
          [15, 5],
          [10, 5]
        ] as [number, number][],
        v: [[], [0, 1], [2, 3], []]
      },
      features: [null, null, { i: 2, type: "ocean", cells: 5 }],
      vertices: {
        c: [
          [1, 3],
          [1, 3],
          [2, 3],
          [2, 3]
        ],
        p: [
          [5, 0],
          [5, 10],
          [15, 0],
          [15, 10]
        ] as [number, number][]
      },
      rivers: []
    } as any;

    Burgs.assignPorts();

    const burgs = globalThis.pack.burgs;
    expect(burgs[1].port).toBe(2);
    expect(burgs[2].port).toBe(2);
  });
});

describe("BurgsModule.assignPorts — river-bank shift", () => {
  beforeEach(async () => {
    globalThis.window = globalThis.window || ({} as any);
    globalThis.grid = { cells: { temp: new Array(10).fill(20) } } as any;

    await import("@/model/graph/pack-generator"); // the river-bank shift is checked against the cell under it
    await import("@/model/physical/river-generator");
    await import("./burgs-generator");
  });

  it("falls back to an axis nudge for a single-cell river (no course direction)", () => {
    globalThis.pack = {
      burgs: [0 as any, { i: 1, cell: 1, x: 5, y: 5, capital: 0 }],
      cells: {
        h: [20, 25],
        r: [0, 10],
        fl: [0, 150],
        f: [0, 0],
        g: [0, 0],
        haven: [0, 0],
        harbor: [0, 0],
        v: [[], []],
        p: [
          [0, 0],
          [5, 5]
        ] as [number, number][]
      },
      features: [null],
      vertices: { c: [], p: [] },
      rivers: [{ i: 10, cells: [1] }] // single cell → no tangent
    } as any;

    Burgs.assignPorts();

    const burg = globalThis.pack.burgs[1];
    // Still shifted (axis-aligned fallback), just not crashing on the missing course.
    expect(burg.x === 5 && burg.y === 5).toBe(false);
  });

  it("keeps the burg on its cell centre when the shift would cross into a neighbor", () => {
    // cell 3 is 0.4 away from cell 2, closer than the 0.6 shift: the shifted burg would lie in cell 3
    globalThis.pack = {
      burgs: [0 as any, { i: 1, cell: 2, x: 10, y: 10, capital: 0 }],
      cells: {
        h: [20, 25, 25, 25],
        r: [0, 10, 10, 0],
        fl: [0, 300, 300, 0],
        f: [0, 0, 0, 0],
        g: [0, 0, 0, 0],
        haven: [0, 0, 0, 0],
        harbor: [0, 0, 0, 0],
        v: [[], [], [], []],
        p: [
          [0, 0],
          [10, 0],
          [10, 10],
          [10.4, 10]
        ] as [number, number][]
      },
      features: [null],
      vertices: { c: [], p: [] },
      rivers: [{ i: 10, cells: [1, 2] }]
    } as any;

    Burgs.assignPorts();

    const burg = globalThis.pack.burgs[1];
    expect([burg.x, burg.y]).toEqual([10, 10]);
  });
});

describe("ensureBurgGroupStyles", () => {
  it("seeds icon and anchor styles for custom groups from the fallback group, keeping existing entries", async () => {
    globalThis.window = globalThis.window || ({} as any);
    await import("./burgs-generator");

    options.map.burgs.groups = [{ name: "town" }, { name: "fortresses" }] as never;
    const town = { attrs: { fill: "#aaa" }, options: { size: 1, icon: "#burgs-burg" } };
    const townAnchor = { attrs: { fill: "#bbb" }, options: { size: 2 } };
    (globalThis as any).styles = {
      burgIcons: {
        groups: { town: { groups: { icons: structuredClone(town), anchors: structuredClone(townAnchor) } } }
      }
    };

    Burgs.ensureBurgGroupStyles();

    const { groups } = (globalThis as any).styles.burgIcons;
    expect(groups.town.groups.icons).toEqual(town);
    expect(groups.fortresses.groups.icons).toEqual(town);
    expect(groups.fortresses.groups.icons).not.toBe(groups.town.groups.icons);
    expect(groups.fortresses.groups.anchors).toEqual(townAnchor);
  });
});

describe("BurgsModule.parseStoredGroups", () => {
  beforeEach(async () => {
    globalThis.window = globalThis.window || ({} as any);
    await import("./burgs-generator");
  });

  it("falls back to the defaults when the stored value holds no usable group", () => {
    const defaults = Burgs.getDefaultGroups();
    expect(Burgs.parseStoredGroups(null)).toEqual(defaults);
    expect(Burgs.parseStoredGroups("[]")).toEqual(defaults);
    expect(Burgs.parseStoredGroups("not json")).toEqual(defaults);
    expect(Burgs.parseStoredGroups(JSON.stringify([{ order: 1 }]))).toEqual(defaults);
  });

  it("keeps usable stored groups and drops the rest", () => {
    const usable = { name: "outpost", order: 3 };
    const stored = JSON.stringify([usable, { order: 4 }, { name: "noOrder" }]);
    const groups = Burgs.parseStoredGroups(stored);
    expect(groups.map((group: any) => group.name)).toEqual(["outpost"]);
  });

  it("always leaves a default group for burg assignment to fall back on", () => {
    const groups = Burgs.parseStoredGroups(JSON.stringify([{ name: "outpost", order: 3 }]));
    expect(groups.filter((group: any) => group.isDefault).length).toBe(1);
  });
});

describe("BurgsModule.defineGroup", () => {
  it("assigns burgs only to groups whose state, culture and religion limits they meet", async () => {
    await import("./burgs-generator");
    globalThis.pack = { cells: { biome: [0, 0, 0], religion: [0, 1, 2] } } as any;
    options.map.burgs.groups = [
      { name: "elven", order: 4, active: true, cultures: [1] },
      { name: "royal", order: 3, active: true, states: [2] },
      { name: "pious", order: 2, active: true, religions: [2] },
      { name: "town", order: 1, active: true, isDefault: true }
    ];

    const groupOf = (burg: object) => {
      const target = { i: 1, population: 1, ...burg } as any;
      Burgs.defineGroup(target, [1]);
      return target.group;
    };

    expect(groupOf({ cell: 1, culture: 1, state: 2 })).toBe("elven");
    expect(groupOf({ cell: 1, culture: 2, state: 2 })).toBe("royal");
    expect(groupOf({ cell: 2, culture: 2, state: 1 })).toBe("pious");
    expect(groupOf({ cell: 1, culture: 2, state: 1 })).toBe("town");
  });
});

describe("BurgModule.rename", () => {
  it("renames a burg and its label, and rejects missing burgs and empty names", async () => {
    await import("./burgs-generator");
    const burgs = Burgs;
    globalThis.pack = {
      burgs: [
        0,
        { i: 1, name: "Vel", label: { text: "Vel" } },
        { i: 2, name: "Orn", removed: true },
        { i: 3, name: "Ash" }
      ]
    } as any;
    burgs.rename(1, " Saltmere ");
    expect(pack.burgs[1]).toMatchObject({ name: "Saltmere", label: { text: "Saltmere" } });
    burgs.rename(3, "Elm");
    expect(pack.burgs[3]).toEqual({ i: 3, name: "Elm" });
    expect(() => burgs.rename(2, "X")).toThrow("Burg 2 does not exist");
    expect(() => burgs.rename(0, "X")).toThrow("does not exist");
    expect(() => burgs.rename(1, "  ")).toThrow("must not be empty");
  });
});

describe("BurgsModule.generate", () => {
  it("leaves an empty burg list when no cell is habitable", async () => {
    globalThis.pack = { burgs: undefined, cells: { i: [0, 1, 2], s: [0, 0, 0], culture: [0, 0, 0] } } as any;
    await import("./burgs-generator");

    Burgs.generate();

    expect(globalThis.pack.burgs).toEqual([0]);
  });
});

describe("BurgsModule.getPreview — Watabou river and coast", () => {
  const params = (burg: Pick<Burg, "cell"> & Partial<Burg>) => {
    const { link, preview } = Burgs.getPreview({
      i: 1,
      x: 0,
      y: 0,
      name: "Vel",
      population: 10,
      group: "city",
      ...burg
    });
    expect(preview).toBe(`${link}&preview=1`);
    return new URL(link!).searchParams;
  };

  beforeEach(async () => {
    vi.stubGlobal("options", {
      map: {
        seed: "1",
        nameBases: [{ id: "fmg-test", name: "English" }],
        units: {
          population: { scale: 1000, urbanization: { rate: 1, density: 10 } },
          distance: { scale: 1, unit: "km" },
          height: { exponent: 2 }
        },
        burgs: {
          groups: [
            { name: "city", preview: "watabou-city" },
            { name: "village", preview: "watabou-village" },
            { name: "magna", preview: "magna-urbis" }
          ]
        }
      }
    });
    Object.assign(Routes, { isCrossroad: () => false, getConnectivityRate: () => 0 });
    vi.stubGlobal("grid", { cells: { temp: [20], prec: [9] } });
    // River 5 passes coastal cell 1 and meets the sea at cell 2; cell 4 is a riverless coast.
    vi.stubGlobal("pack", {
      cells: {
        r: [5, 5, 5, 0, 0],
        t: [2, 1, 1, -1, 1],
        h: [38, 38, 38, 10, 38],
        haven: [0, 3, 3, 0, 3],
        biome: [6, 6, 6, 0, 6],
        f: [0, 0, 0, 1, 0],
        g: [0, 0, 0, 0, 0],
        conf: [0, 0, 0, 0, 0],
        p: [
          [0, 0],
          [0, 0],
          [1, 0],
          [1, 1],
          [2, 0]
        ]
      },
      features: [{ cells: 4 }, { type: "ocean" }],
      vertices: {},
      cultures: [{ name: "Velian", base: "fmg-test", type: "River" }],
      rivers: [
        {
          i: 5,
          mouth: 2,
          cells: [],
          points: [
            [-4, 0],
            [4, 0]
          ],
          width: 0.06
        }
      ]
    });
    await import("./burgs-generator");
  });

  afterEach(() => vi.unstubAllGlobals());

  it("uses a bounded fragment for Magna Urbis and surveys only when the editor asks for it", () => {
    const burg: Burg = { i: 1, cell: 0, x: 0, y: 0, name: "Île & Co", group: "magna", population: 2.5, MFCG: "00101" };
    const shallow = Burgs.getPreview(burg);
    const detailed = Burgs.getPreview(burg, { localGeometry: true });
    const link = new URL(detailed.link!);
    const preview = new URL(detailed.preview!);
    expect(detailed.interactive).toBe(true);
    expect(link.origin + link.pathname).toBe("https://magna-urbis.org/embed.html");
    expect(link.searchParams.has("burg")).toBe(false);
    expect(link.searchParams.has("preview")).toBe(false);
    expect(preview.searchParams.get("preview")).toBe("1");
    expect(preview.hash).toBe(link.hash);
    const payload = new URLSearchParams(link.hash.slice(1)).get("burg")!;
    expect(payload.length).toBeLessThan(65_536);
    expect(JSON.parse(payload)).toMatchObject({
      format: "fmg-burg-v1",
      i: 1,
      name: "Île & Co",
      population: 2500,
      mfcgSeed: "00101",
      precipitation: 900,
      culture: { name: "Velian", base: "English", type: "River" },
      river: true,
      network: { rivers: [{ id: 5, town: true }] }
    });
    const shallowPayload = new URLSearchParams(new URL(shallow.link!).hash.slice(1)).get("burg")!;
    expect(JSON.parse(shallowPayload)).not.toHaveProperty("network");

    const custom = "https://example.com/preview.png";
    expect(Burgs.getPreview({ ...burg, link: custom }, { localGeometry: true })).toEqual({
      link: custom,
      preview: custom
    });
  });

  it.each([
    { name: "coastal port before the river mouth", cell: 1, port: 3, river: "1", coast: "1" },
    { name: "coastal port at the river mouth", cell: 2, port: 3, river: "1", coast: "1" },
    { name: "inland river port", cell: 0, port: 3, river: "1", coast: "0" },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, river: "1", coast: "0" },
    { name: "coastal port without a river", cell: 4, port: 3, river: "0", coast: "1" },
    { name: "riverless burg with its harbor disabled", cell: 4, port: 0, river: "0", coast: "0" }
  ])("keeps city water features for a $name", ({ cell, port, river, coast }) => {
    const query = params({ cell, port });
    expect(query.get("river")).toBe(river);
    expect(query.get("coast")).toBe(coast);
    expect(query.has("sea")).toBe(coast === "1");
  });

  it.each([
    { name: "coastal port before the river mouth", cell: 1, port: 3, water: "estuary" },
    { name: "coastal port at the river mouth", cell: 2, port: 3, water: "estuary" },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, water: "estuary" },
    { name: "inland river port", cell: 0, port: 3, water: "river" },
    { name: "coastal port without a river", cell: 4, port: 3, water: "coast" }
  ])("keeps village water features for a $name", ({ cell, port, water }) => {
    const tags = params({ cell, port, group: "village" }).get("tags")!.split(",");
    expect(tags.filter(tag => ["estuary", "river", "coast"].includes(tag))).toEqual([water]);
  });
});
