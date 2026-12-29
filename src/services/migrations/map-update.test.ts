// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/model/annotations/added-labels";
import "@/model/physical/biomes-generator"; // the 1.139 step reads the default biomes
import { Features } from "@/model/physical/features-generator";
import "@/model/political/burgs-generator"; // the burg sets that tell style icon references from text
import { Goods } from "@/model/economy/goods-generator"; // also the goods icon namespace the 1.154 step migrates into
import "@/model/physical/relief-generator"; // the relief set namespace the 1.154 step migrates into
import { getDefaultBiomes } from "@/data/biomes";
import { GOODS_DATA } from "@/data/goods";
import { NAME_BASES, readNameBase } from "@/data/name-bases";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Pack } from "@/model/graph/pack-generator";
import { buildHexGraph } from "@/model/graph/voronoi.testing";
import { Options } from "@/model/options/options-model";
import { Military } from "@/model/political/military-generator";
import { getDefaultMilitaryUnits } from "@/model/political/military-units";
import { NameBases } from "@/model/society/names/name-bases";
import { Names } from "@/model/society/names/names-generator";
import { SoundRules } from "@/model/society/names/sound-rules";
import { Styles } from "@/model/styles/styles";
import { Csv } from "@/services/io/csv";
import * as versioning from "@/services/versioning";
import { VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { safeParseJSON } from "@/utils/string-utils";
import { MapUpdate } from "./map-update";

/** the record an old map keeps its svg in: the migrations read it, never the live map */
const savedSvg = (markup: string, data: string[] = []): string[] => {
  data[5] = markup;
  return data;
};

beforeEach(() => {
  document.body.innerHTML = /* html */ `<svg id="map"><g id="viewbox"></g></svg>`;
  localStorage.clear();
  options.map.labels.groups = [];
  options.map.style.preset = "default";
  options.map.biomes = getDefaultBiomes();
  options.map.goods = Options.getDefaultOptions().map.goods; // a loaded file brings its own
  globalThis.pack = { features: [] } as unknown as typeof globalThis.pack; // migrations run against a loaded map
});

// a debounced options save would fire after jsdom is gone
afterEach(() => Options.persist());

vi.mock("@/services/style-presets", () => ({
  StylePresetsService: { load: async () => ({ name: "default", styles: {} }) }
}));

it.each([18, 180])("keeps legacy custom labels after saving and reloading a font size of %s", async fontSize => {
  const data = readFileSync("tests/fixtures/1.139.4.map", "utf8").split("\r\n");
  MapUpdate.updateSettings("1.139.4", data);
  Options.applyLoaded(JSON.parse(data[1]));
  data[5] = data[5].replace(
    'letter-spacing="0" data-size="18" font-size="9.45" font-family="Cinzel"',
    'letter-spacing="0" font-size="9.45" font-family="Cinzel"'
  );
  data[5] = data[5].replace('id="forests" opacity="1"', `id="forests" data-size="${fontSize}" opacity="1"`);
  globalThis.pack = {
    states: JSON.parse(data[14]),
    burgs: JSON.parse(data[15]),
    addedLabels: []
  } as unknown as typeof pack;

  // Exercise the label migration without unrelated versions' graph and DOM setup.
  const compare = vi.spyOn(versioning, "compareVersions");
  compare.mockImplementation((_a, b) => ({
    isOlder: b === "1.140.0" || b === "1.156.0",
    isNewer: false,
    isEqual: false
  }));
  try {
    await MapUpdate.resolveVersionConflicts("1.139.4", data);
  } finally {
    compare.mockRestore();
  }

  const group = structuredClone(options.map.labels.groups.find(group => group.name === "forests"));
  expect(group?.zoom.min).toBe(0);
  expect(group?.zoom.max).toBeGreaterThanOrEqual(0);
  expect(pack.addedLabels.some(label => label.label.group === "forests")).toBe(true);
  Options.applyLoaded(JSON.parse(JSON.stringify(options.map)));
  expect(options.map.labels.groups.find(group => group.name === "forests")).toEqual(group);
});

describe("v1.144 layer id migration", () => {
  it("maps exceptional legacy toggle ids and preserves unknown dependencies", async () => {
    const groups = ["toggleHeight", "toggleMarketsLayer", "toggleBurgIcons", "toggleScaleBar", "customLayer"].map(
      (layerDependency, index) => ({
        name: `group-${index}`,
        type: "added",
        layerDependency,
        zoom: { min: null, max: null }
      })
    );
    const settings = Array<string>(20).fill("");
    settings[19] = JSON.stringify({ labels: { groups } });
    const data = ["1.143.0||||1280|800", settings.join("|")];

    MapUpdate.updateSettings("1.143.0", data);
    await MapUpdate.resolveVersionConflicts("1.143.0", data);

    const migratedGroups: { layerDependency: string }[] = JSON.parse(data[1]).labels.groups;
    expect(migratedGroups.map(group => group.layerDependency)).toEqual([
      "heightmap",
      "markets",
      "burgIcons",
      "scaleBar",
      "customLayer"
    ]);
    expect(data[50]).toBeUndefined(); // no saved svg, so no layer state to recover: the current one stays
  });

  it("recovers the layer state from the saved svg", async () => {
    const data = savedSvg(/* html */ `<svg id="map"><g id="viewbox">
      <g id="rivers"><path></path></g><g id="biomes"></g><g id="ruler" style="display: none;"></g>
    </g></svg>`);

    await MapUpdate.resolveVersionConflicts("1.143.0", data);

    const { order, active } = JSON.parse(data[50]);
    expect(order).toEqual(["rivers", "koppen", "biomes", "rulers"]);
    expect(active).toEqual(["rivers"]);
  });

  // the presets outlive the map file in localStorage, so they carry the old ids until this pass rewrites them
  it("remaps the stored layers presets, passing ids it does not know through", async () => {
    localStorage.setItem(
      "presets",
      JSON.stringify({
        political: ["toggleStates", "toggleBorders", "toggleScaleBar"],
        mine: ["toggleBiomes", "customLayer"]
      })
    );

    await MapUpdate.resolveVersionConflicts("1.143.0", []);

    expect(JSON.parse(localStorage.getItem("presets")!)).toEqual({
      political: ["states", "borders", "scaleBar"],
      mine: ["biomes", "customLayer"]
    });
  });

  it("rewrites already-current presets to themselves, so a repeated pass is harmless", async () => {
    localStorage.setItem("presets", JSON.stringify({ mine: ["biomes", "states"] }));

    await MapUpdate.resolveVersionConflicts("1.143.0", []);
    await MapUpdate.resolveVersionConflicts("1.143.0", []);

    expect(JSON.parse(localStorage.getItem("presets")!)).toEqual({ mine: ["biomes", "states"] });
  });

  it("leaves unparsable stored presets alone instead of failing the load", async () => {
    localStorage.setItem("presets", "{not json");

    await expect(MapUpdate.resolveVersionConflicts("1.143.0", [])).resolves.not.toThrow();
    expect(localStorage.getItem("presets")).toBe("{not json");
  });
});

describe("v1.145 svg layer cleanup", () => {
  it("harvests the styles of the one non-empty group of duplicated ids", async () => {
    const data = savedSvg(/* html */ `<svg id="map"><g id="viewbox">
      <g id="routes">
        <g id="roads" stroke="#999999"> </g>
        <g id="roads" stroke="#123456"><path id="road1"></path></g>
      </g>
    </g></svg>`);

    await MapUpdate.resolveVersionConflicts("1.144.0", data);

    expect(styles.routes.groups.roads.attrs.stroke).toBe("#123456");
  });

  it("keeps an empty group that is the only one with its id", async () => {
    const data = savedSvg(/* html */ `<svg id="map"><g id="viewbox">
      <g id="routes">
        <g id="roads" stroke="#d06324" stroke-width="0.35"><path id="road1"></path></g>
        <g id="searoutes" stroke="#ffffff" stroke-width="0.35" stroke-dasharray="1 2"></g>
      </g>
      <g id="texture" data-href="./images/textures/marble-big.jpg" mask="url(#land)" style="display: none;"></g>
    </g></svg>`);

    await MapUpdate.resolveVersionConflicts("1.144.0", data);

    expect(styles.routes.groups.searoutes.attrs.stroke).toBe("#ffffff");
    expect(styles.routes.groups.searoutes.attrs["stroke-width"]).toBe(0.35);
    expect(styles.texture.options.href).toBe("./images/textures/marble-big.jpg");
  });
});

describe("v1.145.2 moved vertices recovery", () => {
  // a ring of 4 vertices around the central one, each connected to its two neighbors and to the center
  const createGraph = () => ({
    features: [],
    vertices: {
      p: [
        [10, 10],
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20]
      ],
      v: [
        [1, 2, 3],
        [4, 2, 0],
        [1, 3, 0],
        [2, 4, 0],
        [3, 1, 0]
      ]
    }
  });

  const withStates = (d: string) => /* html */ `<svg id="map"><g id="viewbox"><g id="regions"><g id="statesBody">
    <path fill="#aaa" d="${d}"></path></g></g></g></svg>`;

  beforeEach(() => {
    globalThis.pack = createGraph() as unknown as typeof globalThis.pack;
  });

  it("recovers a vertex dragged out of its generated position", async () => {
    const data = savedSvg(withStates("M0,0 L20,0 24.5,21 0,20 Z")); // vertex 3 was dragged

    await MapUpdate.resolveVersionConflicts("1.145.1", data);

    expect(JSON.parse(data[51])).toEqual({
      pack: {
        vertices: {
          p: {
            3: [
              [20, 20],
              [24.5, 21]
            ]
          }
        }
      }
    });
  });

  it("keeps out of the way when nothing was dragged", async () => {
    const data = savedSvg(withStates("M0,0 L20,0 20,20 0,20 Z"));

    await MapUpdate.resolveVersionConflicts("1.145.1", data);

    expect(data[51]).toBeUndefined();
  });

  it("ignores an svg that does not match the graph", async () => {
    const data = savedSvg(withStates("M1,1 L2,2 3,3 4,4 5,5 6,6 7,7 8,8 Z"));

    await MapUpdate.resolveVersionConflicts("1.145.1", data);

    expect(data[51]).toBeUndefined();
  });

  it("does not touch maps that carry the data", async () => {
    const data = savedSvg(withStates("M0,0 L20,0 24.5,21 0,20 Z"));
    data[51] = "{}";

    await MapUpdate.resolveVersionConflicts("1.145.1", data);
    await MapUpdate.resolveVersionConflicts("1.146.0", data);

    expect(data[51]).toBe("{}");
  });
});

describe("v1.146 rendering groups", () => {
  let placement = "";

  beforeEach(() => {
    globalThis.pack = {
      cells: { culture: [0], p: [[10, 10]] },
      cultures: [{ i: 0, base: 0 }],
      features: [
        0,
        { i: 1, type: "island", group: "continent", firstCell: 0 },
        { i: 2, type: "island", group: "lake_island", firstCell: 0 },
        { i: 3, type: "lake", group: "salt", firstCell: 0 },
        { i: 4, type: "lake", group: "freshwater", firstCell: 0 } // the old group is the classification
      ]
    } as unknown as typeof globalThis.pack;
    Object.assign(Names, { getStem: () => "Named" });

    placement = /* html */ `<svg id="map"><g id="viewbox">
      <g id="coastline">
        <g id="sea_island"><use data-f="1"></use></g>
        <g id="lake_island"><use data-f="2"></use></g>
      </g>
      <g id="lakes">
        <g id="freshwater"><use data-f="4"></use></g>
        <g id="my_lakes"><use data-f="3"></use></g>
      </g>
    </g></svg>`;
  });

  it("adopts the svg placement of every feature", async () => {
    await MapUpdate.resolveVersionConflicts("1.145.1", savedSvg(placement));

    expect(pack.features.slice(1).map(feature => feature.group)).toEqual([
      "sea_island",
      "lake_island",
      "my_lakes", // the subtype says salt, the svg says the user moved it
      "freshwater"
    ]);
    expect(pack.features.slice(1).map(feature => feature.subtype)).toEqual([
      "continent",
      "lake_island",
      "salt",
      "freshwater"
    ]);
  });

  it("derives a group for features the svg does not place", async () => {
    await MapUpdate.resolveVersionConflicts("1.145.1", savedSvg('<svg id="map"><g id="viewbox"></g></svg>')); // nothing was drawn

    expect(pack.features.slice(1).map(feature => feature.group)).toEqual([
      "sea_island",
      "lake_island",
      "salt",
      "freshwater"
    ]);
  });

  it("leaves current maps alone", async () => {
    await MapUpdate.resolveVersionConflicts(VERSION, []);

    expect(pack.features.slice(1).every(feature => !feature.subtype)).toBe(true);
  });
});

// the .map file carries the whole #map svg, so its defs are only what the file was saved with
describe("v1.151.2 label group display cleanup", () => {
  // v1.140-1.151 harvested the zoom auto-visibility display: none into the persisted label group
  // style, and since v1.150 the store is re-applied over the saved svg, so the record has to be cleaned
  function stylesRecord(style: string | null) {
    const record = structuredClone(Styles.defaults) as {
      labels: { groups: Record<string, { attrs: { style: string | null } }> };
    };
    record.labels.groups.hamlet = {
      ...record.labels.groups.city,
      attrs: { ...record.labels.groups.city.attrs, style }
    };
    return record;
  }

  it("strips display from stored label group styles, keeping the rest of the labels", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(
      stylesRecord("text-shadow: white 0px 0px 4px; display: none; transform: translate(0em, -0.4em)")
    );

    await MapUpdate.resolveVersionConflicts("1.151.1", data);

    const expected = stylesRecord("text-shadow: white 0px 0px 4px; transform: translate(0em, -0.4em)");
    expect(JSON.parse(data[48]).labels).toEqual(expected.labels);
  });

  it("stores null when display was the only declaration", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(stylesRecord("display: none"));

    await MapUpdate.resolveVersionConflicts("1.151.1", data);

    expect(JSON.parse(data[48]).labels.groups.hamlet.attrs.style).toBeNull();
  });

  it("leaves current maps alone", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(stylesRecord("display: none"));

    await MapUpdate.resolveVersionConflicts(VERSION, data);

    expect(JSON.parse(data[48]).labels.groups.hamlet.attrs.style).toBe("display: none");
  });
});

describe("v1.153.0 empty burg style groups", () => {
  /** the pre-v1.154 shape: two records keyed by the same burg group names */
  function legacyBurgRecord() {
    const record = JSON.parse(JSON.stringify(Styles.defaults));
    delete record.burgIcons;
    record.burgIcons = { burgIcons: { groups: {} }, anchors: { groups: {} } };
    return record;
  }

  it("recovers empty records from the saved SVG and preserves them across saving", async () => {
    const data = savedSvg(`<svg id="map">
      <g id="burgIcons"><g id="cities" font-size="18"></g></g>
      <g id="anchors"><g id="cities" font-size="18"></g><g id="towns" font-size="12"></g></g>
    </svg>`);
    data[48] = JSON.stringify(legacyBurgRecord());

    await MapUpdate.resolveVersionConflicts("1.152.0", data);
    const parsed = Styles.parse(JSON.parse(data[48]));
    expect(parsed.burgIcons.groups.cities.groups.icons.options.size).toBe(18);
    expect(parsed.burgIcons.groups.cities.groups.anchors.options.size).toBe(18);
    expect(parsed.burgIcons.groups.towns.groups.anchors.options.size).toBe(12);
    parsed.burgIcons.groups.cities.groups.icons.options.size = 6;
    data[48] = JSON.stringify(parsed);

    await MapUpdate.resolveVersionConflicts(VERSION, data);
    expect(Styles.parse(JSON.parse(data[48])).burgIcons.groups.cities.groups.icons.options.size).toBe(6);
  });

  it("uses parser defaults when empty groups have no saved SVG styles", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(legacyBurgRecord());

    await MapUpdate.resolveVersionConflicts("1.152.0", data);

    expect(Styles.parse(JSON.parse(data[48])).burgIcons).toEqual(Styles.defaults.burgIcons);
  });
});

describe("v1.154.0 style record normalization", () => {
  it("restores the anchor icon on port groups that carry the burg default", async () => {
    const record = JSON.parse(JSON.stringify(Styles.defaults));
    const icons = structuredClone(record.burgIcons.groups.town.groups.icons);
    icons.options.icon = "#icon-circle";
    const anchors = structuredClone(record.burgIcons.groups.town.groups.anchors);
    anchors.options = { size: 2, icon: "#icon-circle" };
    delete record.burgIcons;
    record.burgIcons = { burgIcons: { groups: { town: icons } }, anchors: { groups: { town: anchors } } };
    const data: string[] = [];
    data[48] = JSON.stringify(record);

    await MapUpdate.resolveVersionConflicts("1.153.0", data);
    const parsed = Styles.parse(JSON.parse(data[48]));
    expect(parsed.burgIcons.groups.town.groups.anchors.options).toEqual({ size: 2, icon: "ports-anchor" });
    expect(parsed.burgIcons.groups.town.groups.icons.options.icon).toBe("burgs-atlas-circle");
  });

  it("halves the outline of groups drawn with the icons that were half scale", async () => {
    const record = JSON.parse(JSON.stringify(Styles.defaults));
    const icons = structuredClone(record.burgIcons.groups.town.groups.icons);
    icons.options.icon = "#icon-circle-dotted";
    icons.attrs["stroke-width"] = 1.5;
    const anchors = structuredClone(record.burgIcons.groups.town.groups.anchors);
    anchors.options.icon = "#icon-harbor";
    anchors.attrs["stroke-width"] = null;
    const circle = structuredClone(icons);
    circle.options.icon = "#icon-circle";
    delete record.burgIcons;
    record.burgIcons = {
      burgIcons: { groups: { town: icons, city: circle } },
      anchors: { groups: { town: anchors } }
    };
    const data: string[] = [];
    data[48] = JSON.stringify(record);

    await MapUpdate.resolveVersionConflicts("1.153.0", data);
    const { groups } = Styles.parse(JSON.parse(data[48])).burgIcons;
    expect(groups.town.groups.icons.attrs["stroke-width"]).toBe(0.75);
    expect(groups.town.groups.anchors.attrs["stroke-width"]).toBe(0.5);
    expect(groups.city.groups.icons.attrs["stroke-width"]).toBe(1.5);
  });
});

describe("v1.153.0 feature subtype and lake group styles", () => {
  let lakesSvg = "";

  function stylesRecord() {
    const record = structuredClone(Styles.defaults) as unknown as { lakes: Record<string, unknown> };
    const groups = record.lakes.groups as Record<string, { attrs: { fill: string } }>;
    groups.freshwater.attrs.fill = "#0000ff";
    record.lakes = groups; // v1.150-1.152 kept the stock groups directly under lakes
    return record;
  }

  beforeEach(() => {
    globalThis.pack = {
      cells: {
        i: [0, 1],
        f: [1, 2],
        area: [30, 20],
        culture: [1, 1],
        p: [
          [10, 10],
          [20, 20]
        ]
      },
      features: [
        0,
        { i: 1, type: "ocean", subtype: "ocean", group: "sea_island", firstCell: 0, cells: 500, area: 0 }, // v1.146 gave oceans both
        { i: 2, type: "island", subtype: "isle", group: "sea_island", firstCell: 1 },
        { i: 3, type: "lake", subtype: "my_lakes", group: "my_lakes", firstCell: 1, name: "My Lake" }, // the old lake editor copied the group name
        { i: 4, type: "lake", subtype: "salt", group: "freshwater", firstCell: 1 }
      ],
      cultures: [
        { i: 0, base: 0 },
        { i: 1, base: 1 }
      ]
    } as unknown as typeof globalThis.pack;
    globalThis.grid = { cells: { i: new Array(1000) } } as unknown as typeof grid;
    Object.assign(Names, { getStem: () => "Named" });

    lakesSvg = /* html */ `<svg id="map"><g id="viewbox">
      <g id="lakes">
        <g id="freshwater" data-group="freshwater"><use data-f="4"></use></g>
        <g id="my_lakes" fill="#123456" opacity="0.3"><use data-f="3"></use></g>
      </g>
    </g></svg>`;
  });

  it("keeps stock subtypes, resets invented ones and clears the ocean group", async () => {
    await MapUpdate.resolveVersionConflicts("1.152.0", []);

    expect(pack.features.slice(1).map(feature => feature.subtype)).toEqual(["ocean", "isle", "freshwater", "salt"]);
    expect(pack.features.slice(1).map(feature => feature.group)).toEqual([
      undefined,
      "sea_island",
      "my_lakes", // the rendering group is untouched
      "freshwater"
    ]);
    expect(pack.features[1].area).toBe(30); // summed from its cells: the ocean ring is open at the border
  });

  it("names the features that had no name and keeps the existing ones", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5); // no adjective roll
    await MapUpdate.resolveVersionConflicts("1.152.0", []);
    random.mockRestore();

    expect(pack.features[1].name).toBeTruthy();
    expect(pack.features[2].name).toBe("Named");
    expect(pack.features[3].name).toBe("My Lake");
    expect(pack.features[4].name).toBe("Named");
  });

  it("names a feature by an adjective when its cell points at a dropped culture", async () => {
    pack.cells.culture = [0, 7] as unknown as typeof pack.cells.culture; // no such culture in the map
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    await MapUpdate.resolveVersionConflicts("1.152.0", []);
    random.mockRestore();

    expect(pack.features[2].name).toBeTruthy();
    expect(pack.features[2].name).not.toBe("Named");
  });

  it("nests the stock lake styles under groups and harvests custom groups from the svg", async () => {
    const data = savedSvg(lakesSvg);
    data[48] = JSON.stringify(stylesRecord());

    await MapUpdate.resolveVersionConflicts("1.152.0", data);

    const { groups } = JSON.parse(data[48]).lakes;
    expect(Object.keys(groups)).toEqual([...Object.keys(Styles.defaults.lakes.groups), "my_lakes"]);
    expect(groups.freshwater.attrs.fill).toBe("#0000ff");
    expect(groups.my_lakes.attrs.fill).toBe("#123456");
    expect(groups.my_lakes.attrs.opacity).toBe(0.3);
    expect(groups.my_lakes.attrs.stroke).toBe(groups.freshwater.attrs.stroke); // the rest follows freshwater
  });

  it("is harmless on a record already in the new shape", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(Styles.defaults);

    await MapUpdate.resolveVersionConflicts("1.152.0", data);

    const { lakes } = JSON.parse(data[48]);
    expect(Object.keys(lakes)).toEqual(["groups"]);
    expect(lakes.groups.freshwater).toEqual(Styles.defaults.lakes.groups.freshwater);
  });

  it("leaves current maps alone", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(stylesRecord());

    await MapUpdate.resolveVersionConflicts(VERSION, data);

    expect(pack.features[3].subtype).toBe("my_lakes");
    expect(JSON.parse(data[48]).lakes.groups).toBeUndefined();
  });
});

describe("v1.61 ocean pattern migration", () => {
  it("writes an empty href for a map that had no pattern", async () => {
    const data = savedSvg(
      /* html */ `<svg id="map"><defs><pattern id="oceanic"><rect></rect></pattern></defs><g id="viewbox"></g></svg>`
    );
    const steps = ["1.61.0", "1.150.0", "1.156.0"];
    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({ isOlder: steps.includes(b ?? ""), isNewer: false, isEqual: false }));
    try {
      await MapUpdate.resolveVersionConflicts("1.60.0", data);
    } finally {
      compare.mockRestore();
    }

    expect(Styles.parse(JSON.parse(data[48])).ocean.groups.pattern.attrs.href).toBe("");
  });

  it.each([
    ['width="100"', ""],
    ["./images/pattern3.png", "./images/pattern3.png"]
  ])("v1.153.2 heals the stored pattern %s to %s", async (pattern, expected) => {
    // a pre-1.154.0 record kept the pattern in the ocean options; the 1.154.0 step moves it to the pattern group
    const record = structuredClone(Styles.defaults) as unknown as { ocean: { options: Record<string, unknown> } };
    record.ocean.options.pattern = pattern;
    const data: string[] = [];
    data[48] = JSON.stringify(record);

    await MapUpdate.resolveVersionConflicts("1.153.1", data);

    expect(JSON.parse(data[48]).ocean.groups.pattern.attrs.href).toBe(expected);
  });
});

vi.mock("@/ui/dialog/dialog", async importOriginal => {
  const { Dialog } = await importOriginal<typeof import("@/ui/dialog/dialog")>();
  return { Dialog: Object.assign(Dialog, { confirm: vi.fn(), destroy: vi.fn() }) };
});
vi.mock("@/services/io/csv", () => ({ Csv: { download: vi.fn() } }));

describe("v1.152.0 notes moved onto entities", () => {
  async function migrate(notes: object[], versions = ["1.152.0"], svg = "") {
    const data = Array<string>(52).fill("");
    data[4] = JSON.stringify(notes);
    data[5] = svg;

    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({
      isOlder: [...versions, "1.156.0"].includes(b ?? ""),
      isNewer: false,
      isEqual: false
    }));
    try {
      await MapUpdate.resolveVersionConflicts("1.151.2", data);
    } finally {
      compare.mockRestore();
    }
    return data;
  }

  beforeEach(() => {
    vi.mocked(Dialog.confirm).mockClear();
    vi.mocked(Csv.download).mockClear();
    globalThis.pack = {
      burgs: [0, { i: 1, name: "Vaeltown" }],
      states: [
        { i: 0, name: "Neutrals" },
        { i: 1, name: "Ardenia", fullName: "Duchy of Ardenia", military: [{ i: 0, name: "1st Cavalry" }] }
      ],
      markers: [
        { i: 4, type: "hot-springs" },
        { i: 5, type: "volcanoes" }
      ],
      rivers: [0, { i: 1, name: "Ald", type: "River" }],
      features: [],
      routes: [],
      provinces: [],
      zones: [],
      journeys: [],
      markets: [],
      addedLabels: [],
      cultures: [],
      religions: [],
      biomes: []
    } as unknown as typeof pack;
    options.map.goods = [];
  });

  it("attaches a note to its entity and empties the legacy slot", async () => {
    const data = await migrate([{ id: "burg1", name: "Vaeltown", legend: "A river port" }]);

    expect(pack.burgs[1].note).toBe("A river port");
    expect(data[4]).toBe("");
    expect(Dialog.confirm).not.toHaveBeenCalled();
  });

  it("collides the two notes of a river, the element note first", async () => {
    await migrate([
      { id: "riverLabel1", name: "Ald River", legend: "<p>Named for the elder trees</p>" },
      { id: "river1", name: "Ald River", legend: "<p>Fed by three lakes</p>" }
    ]);

    expect(pack.rivers[1].note).toBe("<p>Fed by three lakes</p><p>Named for the elder trees</p>");
  });

  it("preserves lore attached to legacy lake and road ids", async () => {
    pack.features = [{ i: 9, name: "Mirror Lake" }] as typeof pack.features;
    pack.routes = [{ i: 5, name: "Old Road" }] as typeof pack.routes;

    const data = await migrate([
      { id: "lake_9", name: "Mirror Lake", legend: "<p>The drowned city lies below.</p>" },
      { id: "road5", name: "The King's March", legend: "<p>The king never returned.</p>" }
    ]);

    expect(pack.features[0].note).toBe("<p>The drowned city lies below.</p>");
    expect(pack.routes[0].note).toBe("<h3>The King's March</h3><p>The king never returned.</p>");
    expect(data[4]).toBe("");
    expect(Dialog.confirm).not.toHaveBeenCalled();
  });

  it("follows renumbered roads and offers lore from a road that cannot be migrated", async () => {
    const roads = /* html */ `<svg id="map"><g id="viewbox"><g id="routes"><g id="roads">
      <path id="road0"></path><path id="road7"></path><path id="road1"></path>
    </g></g></g></svg>`;
    // jsdom measures no geometry
    const element = SVGElement.prototype as unknown as Record<string, unknown>;
    element.getTotalLength = function (this: Element) {
      return this.id === "road0" ? 0 : 10;
    };
    element.getPointAtLength = (length: number) => ({ x: length, y: 0 });
    pack.cells = { f: new Uint16Array([1, 1]) } as typeof pack.cells;
    vi.stubGlobal("grid", { spacing: 10 });
    Object.assign(Pack, { findCell: (x: number) => (x < 5 ? 0 : 1) });
    try {
      await migrate(
        [
          { id: "road0", name: "Lost Road", legend: "Lost lore" },
          { id: "road7", name: "road7", legend: "First road lore" },
          { id: "road1", name: "road1", legend: "Second road lore" }
        ],
        ["1.99.0", "1.152.0"],
        roads
      );
    } finally {
      vi.unstubAllGlobals();
      delete element.getTotalLength;
      delete element.getPointAtLength;
    }

    expect(pack.routes.map(({ i, note }) => ({ i, note }))).toEqual([
      { i: 0, note: "First road lore" },
      { i: 1, note: "Second road lore" }
    ]);
    expect(Dialog.confirm).toHaveBeenCalledOnce();
    const [dialog] = vi.mocked(Dialog.confirm).mock.calls[0];
    expect(dialog.message).toContain("cannot be kept: 1");
    dialog.onConfirm?.();
    expect(Csv.download).toHaveBeenCalledWith(
      "Unattached notes",
      ["id", "name", "note"],
      [["road0", "Lost Road", "Lost lore"]]
    );
  });

  it("keeps a note title that differs from the entity name as a heading", async () => {
    await migrate([{ id: "burg1", name: "The Siege of Vaeltown", legend: "<p>It held.</p>" }]);

    expect(pack.burgs[1].note).toBe("<h3>The Siege of Vaeltown</h3><p>It held.</p>");
  });

  it("moves a marker note title onto the marker and names the rest from their type", async () => {
    await migrate([{ id: "marker4", name: "Steaming Pools", legend: "Warm all year" }]);

    expect(pack.markers[0]).toMatchObject({ name: "Steaming Pools", note: "Warm all year" });
    expect(pack.markers[1].name).toBe("Volcanoes"); // no note to take a name from
    expect(pack.markers[1].note).toBeUndefined();
  });

  it("drops an empty legacy note rather than turning its title into a heading", async () => {
    await migrate([
      { id: "river1", name: "river1", legend: "" }, // old maps title an untitled note with its element id
      { id: "burg1", name: "Vaeltown", legend: "" }
    ]);

    expect(pack.rivers[1].note).toBeUndefined();
    expect(pack.burgs[1].note).toBeUndefined();
    expect(Dialog.confirm).not.toHaveBeenCalled();
  });

  it("does not turn an untitled note's element id into a heading", async () => {
    await migrate([{ id: "river1", name: "river1", legend: "<p>Fed by three lakes</p>" }]);

    expect(pack.rivers[1].note).toBe("<p>Fed by three lakes</p>");
  });

  it("keeps the marker name of an empty note", async () => {
    await migrate([{ id: "marker4", name: "Steaming Pools", legend: "" }]);

    expect(pack.markers[0].name).toBe("Steaming Pools");
    expect(pack.markers[0].note).toBeUndefined();
  });

  it("does not offer an empty note whose element is gone", async () => {
    await migrate([{ id: "burg99", name: "Lost Town", legend: "" }]);

    expect(Dialog.confirm).not.toHaveBeenCalled();
  });

  it("does not repeat the short name the labels editor titled a state note with", async () => {
    await migrate([{ id: "stateLabel1", name: "Ardenia", legend: "<p>Founded in 500</p>" }]);

    expect(pack.states[1].note).toBe("<p>Founded in 500</p>");
  });

  it("gives the second note of a duplicated marker id to the second marker", async () => {
    pack.markers = [
      { i: 4, type: "hot-springs" },
      { i: 4, type: "volcanoes" }
    ] as unknown as typeof pack.markers;

    await migrate([
      { id: "marker4", name: "Steaming Pools", legend: "Warm all year" },
      { id: "marker4", name: "Ash Cone", legend: "Last erupted a century ago" }
    ]);

    expect(pack.markers[0]).toMatchObject({ name: "Steaming Pools", note: "Warm all year" });
    expect(pack.markers[1]).toMatchObject({ name: "Ash Cone", note: "Last erupted a century ago" });
  });

  it("does not name a marker after its own element id", async () => {
    await migrate([{ id: "marker4", name: "marker4", legend: "Warm all year" }]);

    expect(pack.markers[0]).toMatchObject({ name: "Hot springs", note: "Warm all year" });
  });

  it("attaches a regiment note through its state", async () => {
    await migrate([{ id: "regiment1-0", name: "1st Cavalry", legend: "Formed in 900 AD" }]);

    expect(pack.states[1].military![0].note).toBe("Formed in 900 AD");
  });

  it.each(["regiment1-99", "regiment99-0", "regiment0-0", "regiment2-0"])(
    "silently drops an unmatched regiment note (%s)",
    async id => {
      pack.states.push({ i: 2, name: "Unarmed State" } as (typeof pack.states)[number]);
      const data = await migrate([{ id, name: "Old Regiment", legend: "Formed in 900 AD" }]);

      expect(data[4]).toBe("");
      expect(Dialog.confirm).not.toHaveBeenCalled();
      expect(Csv.download).not.toHaveBeenCalled();
      expect(pack.states[1].military![0].note).toBeUndefined();
    }
  );

  it("offers notes whose element is gone as a csv, and keeps the rest", async () => {
    await migrate([
      { id: "burg1", name: "Vaeltown", legend: "kept" },
      { id: "regiment1-0", name: "1st Cavalry", legend: "Formed in 900 AD" },
      { id: "regiment1-99", name: "Old Regiment", legend: "stale generated description" },
      { id: "burg99", name: "Lost Town", legend: 'dropped, with a "quote"' },
      { id: "someLegacyThing", name: "Older still", legend: "dropped too" }
    ]);

    expect(pack.burgs[1].note).toBe("kept");
    expect(pack.states[1].military![0].note).toBe("Formed in 900 AD");
    expect(Dialog.confirm).toHaveBeenCalledOnce();

    const [dialog] = vi.mocked(Dialog.confirm).mock.calls[0];
    expect(dialog.message).toContain("cannot be kept: 2");

    dialog.onConfirm?.();
    expect(vi.mocked(Csv.download).mock.calls[0][2]).toEqual([
      ["burg99", "Lost Town", 'dropped, with a "quote"'],
      ["someLegacyThing", "Older still", "dropped too"]
    ]);
  });
});

describe("v1.154 relief descriptors", () => {
  const stylesPayload = (set: string, size = 1): string => {
    const record = JSON.parse(JSON.stringify(Styles.parse(undefined)));
    record.relief.options.set = set;
    record.relief.options.size = size;
    return JSON.stringify(record);
  };

  // isolate one version step: the migration runs after the style steps, without unrelated DOM setup
  const runMigration = async (mapVersion: string, data: string[], versions: string[]): Promise<void> => {
    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({
      isOlder: !!b && [...versions, "1.156.0"].includes(b),
      isNewer: false,
      isEqual: false
    }));
    try {
      await MapUpdate.resolveVersionConflicts(mapVersion, data);
    } finally {
      compare.mockRestore();
    }
  };

  const migrate = async (icons: unknown[], set: string, size = 1): Promise<typeof pack.relief> => {
    const data: string[] = [];
    data[48] = stylesPayload(set, size);
    globalThis.pack = { relief: structuredClone(icons) } as unknown as typeof pack;
    await runMigration("1.153.1", data, ["1.154.0"]);
    return pack.relief;
  };

  it("turns a biome's list of repeated relief entries into weights, in order of first appearance", async () => {
    const data: string[] = [];
    data[48] = stylesPayload("colored");
    globalThis.pack = { relief: [] } as unknown as typeof pack;
    options.map.biomes = [
      { icons: [] },
      { icons: ["dune", "cactus", "dune", "deadTree", "dune"] },
      { icons: { grass: { weight: 1 } } }
    ] as unknown as typeof options.map.biomes;
    await runMigration("1.153.1", data, ["1.154.0"]);
    expect(options.map.biomes.map(biome => biome.icons)).toEqual([
      {},
      { dune: { weight: 3 }, cactus: { weight: 1 }, deadTree: { weight: 1 } },
      { grass: { weight: 1 } }
    ]);
    expect(Object.keys(options.map.biomes[1].icons)).toEqual(["dune", "cactus", "deadTree"]);
  });

  it("renames goods symbols into the set namespace and uploads into the reserved custom one", async () => {
    const data: string[] = [];
    data[48] = stylesPayload("colored");
    globalThis.pack = {
      relief: []
    } as unknown as typeof pack;
    options.map.goods = [
      { icon: "good-wood" },
      { icon: "good-salted-fish" },
      { icon: "good-custom-ab12" },
      { icon: "goods-tea" }
    ] as never;
    await runMigration("1.153.1", data, ["1.154.0"]);
    expect(options.map.goods.map(good => good.icon)).toEqual([
      "goods-wood",
      "goods-salted-fish",
      "custom-goods-ab12",
      "goods-tea"
    ]);
  });

  it("moves goods uploads and inline images into custom icons, and text into glyphs", async () => {
    const data: string[] = [];
    const legacyStyles = JSON.parse(stylesPayload("colored"));
    legacyStyles.markets.options.icon = "⚖️";
    legacyStyles.burgIcons.groups.city.groups.icons.options.icon = "#burgs-atlas-circle";
    data[48] = JSON.stringify(legacyStyles);
    data[45] =
      '<svg id="good-custom-ab12" viewBox="0 0 20 20" fill="navy"><script>x()</script><path id="leaf" d="M0 0"/></svg>' +
      '<svg id="custom-goods-img" viewBox="0 0 200 200"><image width="200" height="200" href="data:image/png;base64,AA"/></svg>';
    options.map.customIcons = [];
    options.map.military.units = [{ ...options.map.military.units[0], icon: "⚔️" }];
    globalThis.pack = {
      relief: [],
      markers: [{ icon: "https://a.b/c.png" }, { icon: "https://a.b/c.png" }, { icon: "🌋" }, { icon: "hq-2" }],
      states: [{ i: 0 }, { i: 1, military: [{ icon: "XIV" }] }]
    } as unknown as typeof pack;
    options.map.goods = [{ icon: "good-custom-ab12" }, { icon: "custom-goods-img" }] as never;
    await runMigration("1.153.1", data, ["1.154.0"]);

    expect(options.map.customIcons.map(icon => [icon.id, icon.kind])).toEqual([
      ["custom-goods-ab12", "svg"],
      ["custom-goods-img", "image"],
      [pack.markers[0].icon, "image"] // markers sharing an image point at one icon
    ]);
    const [vector, raster] = options.map.customIcons;
    expect(vector.viewBox).toBe("0 0 20 20");
    expect(vector.content).toContain('fill="navy"'); // the root's paint, on the wrapping group
    expect(vector.content).toContain('id="custom-goods-ab12-leaf"');
    expect(vector.content).not.toContain("script");
    expect(raster).toMatchObject({ content: "data:image/png;base64,AA", viewBox: "0 0 100 100" });
    expect(options.map.goods.map(good => good.icon)).toEqual(["custom-goods-ab12", "custom-goods-img"]);
    expect(pack.markers[1].icon).toBe(pack.markers[0].icon);
    expect(pack.markers[2].icon).toBe("glyph-1f30b");
    expect(pack.markers[3].icon).toBe("glyph-68-71-2d-32"); // looks like an id, but no icon set owns it
    expect(pack.states[1].military![0].icon).toBe("glyph-58-49-56");
    expect(options.map.military.units[0].icon).toBe("glyph-2694-fe0f");
    const styles = JSON.parse(data[48]);
    expect(styles.markets.options.icon).toBe("glyph-2696-fe0f");
    expect(styles.burgIcons.groups.city.groups.icons.options.icon).toBe("burgs-atlas-circle");
  });

  it("renumbers variants and recovers pins against the incoming map's set", async () => {
    const relief = await migrate(
      [
        { icon: "relief-mount-1", x: 1, y: 2, s: 3 },
        { icon: "relief-mount-7", x: 1, y: 2, s: 3 },
        { icon: "relief-hill-5-bw", x: 1, y: 2, s: 3 },
        { icon: "relief-mount-3-illustrated", x: 1, y: 2, s: 3 },
        { icon: "relief-mountSnow-6-bw", x: 1, y: 2, s: 3 },
        { icon: "relief-cactus-3", x: 1, y: 2, s: 3 },
        { icon: "relief-swamp-3", x: 1, y: 2, s: 3 }
      ],
      "colored"
    );

    expect(relief).toEqual([
      { type: "mount", set: "simple", x: 1, y: 2, s: 3 }, // an absent variant means 1, so it is not stored
      { type: "mount", variant: 6, x: 1, y: 2, s: 3 },
      { type: "hill", variant: 4, set: "gray", x: 1, y: 2, s: 3 },
      { type: "mount", variant: 3, set: "illustrated", x: 1, y: 2, s: 3 },
      { type: "mountSnow", variant: 6, set: "gray", x: 1, y: 2, s: 3 },
      { type: "cactus", variant: 3, x: 1, y: 2, s: 3 },
      { type: "swamp", variant: 2, x: 1, y: 2, s: 3 }
    ]);
  });

  it("uses the incoming map's set, not the previously open map's style", async () => {
    globalThis.styles = Styles.parse(undefined);
    styles.relief.options.set = "simple";
    const relief = await migrate([{ icon: "relief-mount-2", x: 0, y: 0, s: 1 }], "colored");
    expect(relief).toEqual([{ type: "mount", x: 0, y: 0, s: 1 }]);
  });

  it("lifts SVG relief out of #terrain and resolves its descriptor", async () => {
    const data = savedSvg(
      '<svg id="map"><defs id="deftemp"/><g id="viewbox"><g id="terrain" set="gray" size="1" density="0.4"><use href="#relief-mount-3-bw" x="12" y="23" width="14"/></g></g></svg>'
    );
    data[48] = stylesPayload("gray");
    globalThis.pack = { relief: [], features: [] } as unknown as typeof pack;
    await runMigration("1.141.0", data, ["1.142.0", "1.154.0"]);
    expect(pack.relief).toEqual([{ type: "mount", variant: 2, x: 12, y: 23, s: 14 }]);
  });

  it("recovers a pre-1.142 map's set and size through the whole chain, with no style record to read", async () => {
    // the 1.142 step lifts the terrain attributes into the styles global, the 1.150 step serializes that into
    // data[48], and the 1.154 step must read the record rather than the global the previously open map left
    globalThis.styles = Styles.parse(undefined);
    styles.relief.options.set = "simple";
    const data = savedSvg(
      '<svg id="map"><defs id="deftemp"/><g id="viewbox"><g id="terrain" set="colored" size="2" density="0.4"><use href="#relief-mount-3" x="10" y="20" width="12"/><use href="#relief-mount-1" x="0" y="0" width="4"/></g></g></svg>'
    );
    globalThis.pack = { relief: [], features: [] } as unknown as typeof pack;
    await runMigration("1.141.0", data, ["1.142.0", "1.150.0", "1.154.0"]);
    expect(Styles.parse(safeParseJSON(data[48])).relief.options).toMatchObject({ set: "colored", size: 2 });
    expect(pack.relief).toEqual([
      { type: "mount", set: "simple", x: 1, y: 1, s: 2 },
      { type: "mount", variant: 2, x: 13, y: 23, s: 6 }
    ]);
  });

  it("compensates old simple grass exactly once", async () => {
    const once = await migrate([{ icon: "relief-grass-1", x: 12.25, y: 33.76, s: 12 }], "simple");
    expect(once[0]).toEqual({ type: "grass", x: 13.25, y: 34.76, s: 10 });
    const twice = await migrate(structuredClone(once), "simple");
    expect(twice).toEqual(once);
  });

  it("gives the old style size back to the data, now that size is a render multiplier", async () => {
    const relief = await migrate([{ icon: "relief-mount-3", x: 10, y: 20, s: 12 }], "colored", 2);
    expect(relief).toEqual([{ type: "mount", variant: 2, x: 13, y: 23, s: 6 }]);
  });

  it("keeps an unrecognised legacy id from failing the load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const relief = await migrate([{ icon: "relief-mystery-1", x: 0, y: 0, s: 1 }], "simple");
    expect(relief).toEqual([]);
    warn.mockRestore();
  });
});

describe("v1.154.1 relief pool density", () => {
  const load = async (version: string) => {
    globalThis.pack = {
      cells: { i: [0, 1, 2, 3], h: [30, 30, 30, 10], area: [124, 124, 124, 124] },
      features: []
    } as unknown as typeof globalThis.pack;
    const data: string[] = [];
    data[3] = JSON.stringify([0, 3, 20, 120].map(iconsDensity => ({ iconsDensity }))); // the biomes record of a file that old
    data[48] = JSON.stringify(Styles.defaults);
    await MapUpdate.resolveVersionConflicts(version, data);
    return options.map.biomes.map(biome => biome.iconsDensity);
  };

  it("raises sparse pools to place as many icons as their old per-cell placement did", async () => {
    expect(await load("1.154.0")).toEqual([0, 27, 69, 120]);
  });

  it("leaves current maps alone", async () => {
    expect(await load("1.154.1")).toEqual([0, 3, 20, 120]);
  });
});

describe("an old map with an empty svg record", () => {
  it("migrates its data without failing on the steps that read the svg", async () => {
    globalThis.pack = { features: [], cultures: [] } as unknown as typeof pack;
    const steps = ["1.11.0", "1.64.0", "1.96.0", "1.139.0", "1.144.0", "1.156.0"];
    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({ isOlder: steps.includes(b ?? ""), isNewer: false, isEqual: false }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const data: string[] = [];
    data[3] = "||"; // the pre-1.139 biomes record
    try {
      await MapUpdate.resolveVersionConflicts("1.10.0", data);
    } finally {
      compare.mockRestore();
      warn.mockRestore();
    }

    expect(data[50]).toBeUndefined(); // no layer state to recover: the current one stays
    expect(pack.legends).toEqual([]);
  });
});

describe("v1.156 legend migration", () => {
  const load = async (version: string, legend: string) => {
    const data: string[] = [];
    data[5] = /* html */ `<svg id="map"><g id="viewbox"></g>${legend}</svg>`;
    await MapUpdate.resolveVersionConflicts(version, data);
    return pack.legends;
  };

  it("moves the legend boxes out of the saved svg", async () => {
    const legends = await load(
      "1.155.0",
      /* html */ `<g id="legend">
        <g data-legend="States" data="state1,#ff0000,Alpha|state2,#00ff00,Beta"></g>
        <g data-legend="Zones" data=""></g>
      </g>`
    );
    expect(legends).toEqual([
      {
        name: "States",
        items: [
          ["state1", "#ff0000", "Alpha"],
          ["state2", "#00ff00", "Beta"]
        ]
      },
      { name: "Zones", items: [] }
    ]);
  });

  it("keeps the commas of a label and leaves the 1.155 Altitude box to its toggle", async () => {
    const legends = await load(
      "1.155.0",
      /* html */ `<g id="legend">
        <g data-legend="Zones" data="zone1,#0000ff,Gamma, delta"></g>
        <g data-legend="Altitude" data="0,rgb(1, 2, 3),0–100m"></g>
      </g>`
    );
    expect(legends).toEqual([{ name: "Zones", items: [["zone1", "#0000ff", "Gamma, delta"]] }]);
  });

  it("moves the single box of a map saved before the legend could hold several", async () => {
    const legends = await load(
      "1.143.0",
      /* html */ `<g id="legend" data="state1,#ff0000,Alpha"><g><text id="legendLabel">States</text></g></g>`
    );
    expect(legends).toEqual([{ name: "States", items: [["state1", "#ff0000", "Alpha"]] }]);
  });

  it("never mounts the saved svg of a current map", async () => {
    pack.legends = [];
    await load(VERSION, /* html */ `<g id="legend"><g data-legend="States" data="state1,#ff0000,Alpha"></g></g>`);
    expect(pack.legends).toEqual([]);
    expect(document.querySelector("#legend")).toBeNull(); // the live map is the beforeEach one
  });
});

describe("v1.109 burg groups", () => {
  it("limits the legacy cities group to the capitals it held", async () => {
    globalThis.pack = { burgs: [{}] } as unknown as typeof globalThis.pack;
    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({
      isOlder: b === "1.109.0" || b === "1.156.0",
      isNewer: false,
      isEqual: false
    }));
    const svg = /* html */ `<svg id="map"><g id="viewbox"><g id="burgIcons"><g id="cities"></g><g id="towns"></g></g></g></svg>`;
    await MapUpdate.resolveVersionConflicts("1.108.0", savedSvg(svg));
    compare.mockRestore();

    const [cities, towns] = options.map.burgs.groups;
    expect(cities).toMatchObject({ name: "cities", features: { capital: true } });
    expect(towns).toMatchObject({ name: "towns", isDefault: true });
    expect(towns.features).toBeUndefined();
  });
});

describe("v1.157.0 contour spacing in height units", () => {
  function stylesRecord(land: number, ocean: number) {
    const record = structuredClone(Styles.defaults) as any;
    record.heightmap.groups.landHeights.options.contours.interval = land;
    record.heightmap.groups.oceanHeights.options.contours.interval = ocean;
    return record;
  }
  const intervals = (data: string[]) => {
    const { landHeights, oceanHeights } = JSON.parse(data[48]).heightmap.groups;
    return [landHeights.options.contours.interval, oceanHeights.options.contours.interval];
  };

  beforeEach(() => {
    globalThis.grid = { cells: { h: Uint8Array.from([5, 20, 70]) } } as unknown as typeof globalThis.grid;
    options.map.units.height = { unit: "m", exponent: 2 };
  });

  it("turns generator-height spacing into the round height that draws about as many lines", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(stylesRecord(5, 5)); // 9 land levels up to 2704 m, 2 ocean levels down to 150 m
    await MapUpdate.resolveVersionConflicts("1.156.0", data);
    expect(intervals(data)).toEqual([200, 100]);
  });

  it("leaves current maps alone", async () => {
    const data: string[] = [];
    data[48] = JSON.stringify(stylesRecord(20, 10));
    await MapUpdate.resolveVersionConflicts(VERSION, data);
    expect(intervals(data)).toEqual([20, 10]);
  });
});

describe("v1.157.0 economy", () => {
  it("moves state finances and drops burg markets, keeping the last run", async () => {
    globalThis.pack = {
      features: [],
      cells: { i: [0], state: [1], culture: [1], religion: [1], pop: [1], burg: [1] },
      burgs: [0, { i: 1, cell: 0, state: 1, population: 1, market: 1 }],
      states: [
        { i: 0, name: "Neutrals" },
        { i: 1, capital: 1, form: "Monarchy", salesTax: 0.15, pollTax: 0.2, treasury: 40, tariffs: [] }
      ],
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: {} }],
      deals: []
    } as unknown as typeof pack;
    options.map.goods = [{ i: 1, name: "Wood", value: 1, carriage: 0.5 }] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(pack.burgs[1]).not.toHaveProperty("market");
    expect(pack.states[1]).not.toHaveProperty("treasury");
    expect(pack.states[1].economy).toMatchObject({
      salesTax: 0.15,
      pollTax: 0.2,
      tariffs: [],
      collected: 40,
      treasury: 40
    });
  });

  it("sums old deals by burg, market, good and kind, dropping what has no burg or good", async () => {
    const deal = (
      seller: number,
      sellerType: string,
      buyer: number,
      buyerType: string,
      good: number,
      rest: object
    ) => ({
      seller,
      sellerType,
      buyer,
      buyerType,
      good,
      ...rest
    });
    globalThis.pack = {
      features: [],
      burgs: [0, { i: 1 }, { i: 2, removed: true }],
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: {} }],
      deals: [
        deal(1, "market", 1, "burg", 1, { units: 1, price: 2, tax: 0 }), // an input, bought in its turn
        deal(1, "burg", 1, "market", 2, { units: 1, price: 2, tax: 0.1 }),
        deal(1, "burg", 1, "market", 2, { units: 3, price: 4, tax: 0.3 }),
        deal(2, "burg", 1, "market", 2, { units: 9, price: 9, tax: 9 }), // of a removed burg
        deal(1, "burg", 1, "market", 9, { units: 9, price: 9, tax: 9 }), // of a removed good
        deal(1, "market", 1, "market", 1, { units: 9, price: 9, tax: 9, tariff: 9 }), // between markets
        deal(1, "market", 1, "burg", 1, { units: 2, price: 3, tax: 0 }) // a need, bought once all had sold
      ]
    } as unknown as typeof pack;
    options.map.goods = [
      { i: 1, name: "Wood", value: 1, carriage: 0.5 },
      { i: 2, name: "Iron", value: 2, carriage: 0.5 }
    ] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(pack.deals).toEqual([
      [1, 1, 1, DEAL_KINDS.input, 1, 2, 0, 0, 0],
      [1, 1, 2, DEAL_KINDS.sale, 4, 3.5, 0.4, 0, 0],
      [1, 1, 1, DEAL_KINDS.demand, 2, 3, 0, 0, 0]
    ]);
  });

  it("sums a burg's old production records by good", async () => {
    globalThis.pack = {
      features: [],
      markets: [],
      burgs: [
        { i: 0 },
        {
          i: 1,
          product: 7,
          treasury: 12,
          production: [
            { goodId: 1, units: 2 }, // the deposit's
            { dealId: 0 },
            { goodId: 2, units: 1.5, recipe: [] },
            { goodId: 1, units: 1, recipe: [] },
            { goodId: 9, units: 1 } // a removed good's
          ]
        }
      ]
    } as unknown as typeof pack;
    options.map.goods = [
      { i: 1, name: "Wood", value: 1, carriage: 0.5 },
      { i: 2, name: "Iron", value: 2, carriage: 0.5 }
    ] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(pack.burgs[1].production).toEqual([
      [1, 3],
      [2, 1.5]
    ]);
    expect(pack.burgs[1]).toMatchObject({ product: 7, treasury: 12 });
  });
});

describe("v1.157.0 armies", () => {
  it("counts saved armies as fully kept until the next run, with no goods to equip them", async () => {
    globalThis.pack = {
      features: [],
      cells: { i: [0], state: [1], culture: [1], religion: [1], pop: [1], burg: [1] },
      cultures: [{ i: 0 }, { i: 1, type: "Generic" }],
      religions: [{ i: 0 }, { i: 1, type: "Folk" }],
      burgs: [{ i: 0 }, { i: 1, cell: 0, state: 1 }],
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: {} }],
      states: [
        { i: 0, name: "Neutrals" },
        { i: 1, name: "Old", form: "Monarchy", capital: 1, salesTax: 0.1, military: [{ u: { infantry: 500 } }] }
      ],
      deals: [{ seller: 1, sellerType: "burg", buyer: 1, buyerType: "market", good: 1, units: 1, price: 1 }]
    } as unknown as typeof pack;
    options.map.goods = [{ i: 1, name: "Wood", value: 1, carriage: 0.5 }] as never;
    options.map.military.units = getDefaultMilitaryUnits(); // an earlier test leaves only levies

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(pack.deals.length).toBe(1);
    expect(Military.getUpkeepNeed(1)).toBeGreaterThan(0);
    expect(Military.getUpkeep(1)).toBe(1);
  });
});

describe("v1.157.0 regiments in population points", () => {
  it("converts saved troops from people at the map's own rate", async () => {
    const regiment = { a: 300, u: { infantry: 200, archers: 100 }, children: [{ a: 50, u: { infantry: 50 } }] };
    globalThis.pack = {
      features: [],
      cells: { i: [0], state: [1], culture: [1], religion: [1], pop: [1], burg: [0] },
      cultures: [{ i: 0 }, { i: 1, type: "Generic" }],
      religions: [{ i: 0 }, { i: 1, type: "Folk" }],
      burgs: [{ i: 0 }],
      markets: [],
      states: [
        { i: 0, name: "Neutrals" },
        { i: 1, name: "Old", form: "Monarchy", military: [regiment] }
      ]
    } as unknown as typeof pack;
    const { scale } = options.map.units.population;
    options.map.units.population.scale = 100;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(regiment).toEqual({ a: 3, u: { infantry: 2, archers: 1 }, children: [{ a: 0.5, u: { infantry: 0.5 } }] });
    expect(Military.getTroops(regiment.a)).toBe(300);
    options.map.units.population.scale = scale;
  });
});

describe("v1.157.0 carriage per good", () => {
  it("gives goods saved without a carriage price the default by name, or a tenth of their value", async () => {
    globalThis.pack = {
      features: []
    } as unknown as typeof pack;
    options.map.goods = [
      { i: 1, name: "Wood", value: 1 },
      { i: 2, name: "Dragon scales", value: 30 },
      { i: 3, name: "Gold", value: 15, carriage: 2 }
    ] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(options.map.goods.map(good => good.carriage)).toEqual([0.5, 3, 2]);
  });

  it("gives default goods their development tier by name", async () => {
    globalThis.pack = {
      features: []
    } as unknown as typeof pack;
    options.map.goods = [
      { i: 1, name: "Tools", value: 16 },
      { i: 2, name: "Wood", value: 1 },
      { i: 3, name: "Dragon scales", value: 30 }
    ] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(options.map.goods.map(good => good.development)).toEqual([15, undefined, undefined]);
  });
});

describe("v1.157.0 deposit counts", () => {
  it("keeps every old deposit and reads the good's range off the map", async () => {
    const cells = Array.from({ length: 900 }, (_, i) => i);
    const deposits = Uint16Array.from(cells, i => (i < 400 ? 1 : i < 800 ? 2 : i < 850 ? 4 : 0));
    globalThis.pack = {
      features: [],
      cells: { i: cells, good: deposits.slice() }
    } as unknown as typeof pack;
    options.map.goods = [
      { i: 1, name: "Rare ore", value: 5, carriage: 1, chance: 3, distribution: "true" },
      { i: 2, name: "Common clay", value: 1, carriage: 1, chance: 18, distribution: "true" },
      { i: 3, name: "Gold", value: 15, carriage: 2, chance: 2, distribution: "true" }, // none on the map
      { i: 4, name: "Painted", value: 1, carriage: 1, chance: null }, // placed by hand only
      { i: 5, name: "Custom", value: 1, carriage: 1, chance: 1, distribution: "true" } // none on the map
    ] as never;

    await MapUpdate.resolveVersionConflicts("1.156.0", []);

    expect(pack.cells.good).toEqual(deposits);
    expect(options.map.goods[0].deposits).toEqual([300, 500]);
    expect(options.map.goods[1].deposits).toEqual([300, 500]);
    expect(options.map.goods[2].deposits).toEqual(Goods.getDefaultDeposits("Gold"));
    expect(options.map.goods[3].deposits).toBeUndefined();
    expect(options.map.goods[4].deposits).toEqual([1, 2]);
    expect(options.map.goods.some(good => "chance" in good)).toBe(false);
  });
});

describe("v1.159.0 history as events", () => {
  const campaignsPack = () => {
    const ongoing = { name: "Angria-Tirian War", start: 995, attacker: 1, defender: 2 };
    const diplomacy = (relations: string[]) => ["x", ...relations];
    globalThis.pack = {
      features: [],
      states: [
        { i: 0, name: "Neutrals", diplomacy: [["War declaration", "Angria declared a war on Tiria", "<b>loud</b>"]] },
        {
          i: 1,
          name: "Angria",
          diplomacy: diplomacy(["x", "Enemy", "Neutral", "Suzerain"]),
          campaigns: [{ name: "Old Conquest", start: 900, end: 905, attacker: 1, defender: 0 }, ongoing]
        },
        { i: 2, name: "Tiria", diplomacy: diplomacy(["Enemy", "x", "Ally", "Neutral"]), campaigns: [ongoing] },
        {
          i: 3,
          name: "Vel",
          diplomacy: diplomacy(["Neutral", "Ally", "x", "Enemy"]),
          campaigns: [{ name: "Vel-Tirian War", start: 990, attacker: 3, defender: 2 }] // peace was made long ago
        },
        { i: 4, name: "Mor", diplomacy: diplomacy(["Vassal", "Neutral", "Enemy", "x"]), campaigns: [] }
      ],
      events: []
    } as unknown as typeof pack;
    options.map.lore.calendar.year = 1000;
  };

  it("turns campaigns into wars, merging the ongoing copies, and the chronicle into one note", async () => {
    campaignsPack();
    await MapUpdate.resolveVersionConflicts("1.158.0", []);

    expect(pack.states.some(state => "campaigns" in state)).toBe(false);
    expect(pack.states[0].diplomacy).toBeUndefined();
    const wars = pack.events.filter(event => event.type === "war");
    expect(wars).toContainEqual(
      expect.objectContaining({
        name: "Old Conquest",
        start: "900",
        end: "905",
        attackers: [1],
        defenders: [],
        tags: ["war"]
      })
    );
    // a state at war with one leader joins the other's side; one at war with both stays out
    expect(wars).toContainEqual(
      expect.objectContaining({ name: "Angria-Tirian War", start: "995", attackers: [1], defenders: [2], auto: true })
    );
    expect(wars.filter(war => war.name === "Angria-Tirian War")).toHaveLength(1);
    expect(wars).toContainEqual(expect.objectContaining({ name: "Vel-Tirian War", start: "990", end: "1000" }));
    expect(wars).toContainEqual(expect.objectContaining({ attackers: [3], defenders: [4] })); // Enemy with no war
    expect(pack.events.filter(event => event.type === "vassalage")).toMatchObject([{ suzerain: 1, vassal: 4 }]);
    expect(pack.events.some(event => event.type === "alliance")).toBe(false);
    const history = pack.events.find(event => event.name === "Relations history")!;
    expect(history).toMatchObject({ type: "custom", tags: ["relations"], start: "1000", end: "1000" });
    expect(history.note).toBe(
      "<p><b>War declaration</b><br>Angria declared a war on Tiria<br>&lt;b&gt;loud&lt;/b&gt;</p>"
    );
    expect(history.auto).toBeUndefined();
  });

  it("gives the same years when run twice on the same data", async () => {
    campaignsPack();
    await MapUpdate.resolveVersionConflicts("1.158.0", []);
    const first = JSON.stringify(pack.events);
    campaignsPack();
    await MapUpdate.resolveVersionConflicts("1.158.0", []);
    expect(JSON.stringify(pack.events)).toBe(first);
  });
});

describe("v1.160 name bases migration", () => {
  const shipped = NAME_BASES.slice(0, 43); // of the time
  /** the record older maps keep: a base a slash, names left out where they are the default ones */
  const legacyRecord = (edit: (fields: (string | number)[], index: number) => (string | number)[] = fields => fields) =>
    shipped.map((base, index) => edit([base.name, 4, 12, "lt", 0, ""], index).join("|")).join("/");
  const setCultures = (...bases: (number | string)[]) => {
    globalThis.pack = { cultures: bases.map((base, i) => ({ i, base })), features: [] } as unknown as typeof pack;
  };
  const cultureBases = () => pack.cultures.map(culture => culture.base);
  const migrate = (record?: string) => {
    const data: string[] = [];
    if (record) data[31] = record;
    return MapUpdate.updateNameBases(data);
  };

  afterEach(() => {
    options.map.nameBases = [];
  });

  it("turns bases with the shipped names into the shipped ones and culture bases into ids", async () => {
    setCultures(1, 5, 42, 99);
    await migrate(legacyRecord());
    for (const base of cultureBases()) expect(NameBases.find(base)).toBeDefined();
    expect(NameBases.find("english")!.length).toEqual((await readNameBase("english")).length); // not the map's own
    expect(options.map.nameBases).toEqual([]);
    expect(cultureBases()).toEqual(["english", "ruthenian", "levantine", "german"]); // a base out of range was the first one
  });

  it("gives a base with names of its own an id of its own", async () => {
    setCultures(1, 2);
    const record = legacyRecord((fields, index) => {
      if (index === 1) return ["German", 5, 9, "", 0, "Aaa,Bbb,Ccc"]; // a custom base named as a shipped one
      if (index === 2) return ["My Base", 5, 9, "ab", 0, "Xaa,Xbb,Xcc"];
      return fields;
    });
    await migrate(record);

    const [custom, own] = ["german-2", "my-base"].map(id => NameBases.find(id)!);
    expect(custom).toMatchObject({ id: "german-2", name: "German", places: { names: ["Aaa", "Bbb", "Ccc"] } });
    expect(own).toMatchObject({ id: "my-base", length: [5, 9] });
    expect(SoundRules.getDoubles(own)).toBe("ab");
    expect(cultureBases()).toEqual(["german-2", "my-base"]);
    expect(options.map.nameBases).toEqual([custom, own]);
  });

  it("keeps a base whole when its doubled letters hold the record's slash", async () => {
    setCultures(43, 44);
    const record = [legacyRecord(), "Hausa|3|22|-/m|0|Aaa,Bbb,Ccc", "Igbo|5|9||0|Xaa,Xbb,Xcc"].join("/");
    await migrate(record);
    expect(options.map.nameBases.map(({ id }) => id)).toEqual(["hausa", "igbo"]);
    expect(SoundRules.getDoubles(NameBases.find("hausa")!)).toBe("-/m");
    expect(cultureBases()).toEqual(["hausa", "igbo"]);
  });

  it("gives cultures the shipped ids when a map holds no bases", async () => {
    setCultures(2);
    await migrate();
    expect(cultureBases()).toEqual(["french"]);
    expect(NameBases.find("french")).toBeDefined();
  });

  it("keeps a shipped base edited in its place, and one called as a base shipped since apart from it", async () => {
    setCultures(0, 43);
    const old = legacyRecord().split("/");
    old[0] = "German|5|9||0|Aaa,Bbb,Ccc";
    await migrate([...old, "Polish|5|9||0|Aaa,Bbb,Ccc"].join("/"));
    expect(options.map.nameBases.map(({ id }) => id)).toEqual(["german", "polish-2"]);
    expect(NameBases.isChanged(NameBases.find("german")!)).toBe(true);
    expect(cultureBases()).toEqual(["german", "polish-2"]);
    expect(NameBases.ids()).toHaveLength(NAME_BASES.length + 1);
  });

  it("runs on older maps only", async () => {
    setCultures(1);
    await MapUpdate.resolveVersionConflicts(VERSION, []);
    expect(cultureBases()).toEqual([1]);
    await MapUpdate.resolveVersionConflicts("1.158.0", []);
    expect(cultureBases()).toEqual(["english"]);
  });

  it.each(["1.112.1", "1.139.4", "1.143.1", "1.154.0"])("migrates the %s fixture", async version => {
    const data = readFileSync(`tests/fixtures/${version}.map`, "utf8").split("\r\n");
    const indexes: number[] = JSON.parse(data[13]).map((culture: { base: number }) => culture.base);

    setCultures(...indexes);
    await migrate(data[31]);

    expect(options.map.nameBases).toEqual([]);
    expect(cultureBases()).toEqual(indexes.map(index => shipped[index].id));
    expect(cultureBases().every(id => NameBases.find(id))).toBe(true);
  });
});

describe("v1.162.1 relief and goods icon lines", () => {
  const migrate = async (relief: string | null, goodsIcons: string | null) => {
    const record = structuredClone(Styles.defaults) as any;
    record.relief.attrs.stroke = relief;
    record.goods.groups.goodsIcons.attrs.stroke = goodsIcons;
    const data: string[] = [];
    data[48] = JSON.stringify(record);
    await MapUpdate.resolveVersionConflicts("1.162.0", data);
    const { relief: migrated, goods } = JSON.parse(data[48]);
    return [migrated.attrs.stroke, goods.groups.goodsIcons.attrs.stroke];
  };

  it("gives the lines an old map was saved without the default colour", async () => {
    const defaults = [Styles.defaults.relief.attrs.stroke, Styles.defaults.goods.groups.goodsIcons.attrs.stroke];
    expect(await migrate(null, null)).toEqual(defaults);
  });

  it("keeps the colours a map sets", async () => {
    expect(await migrate("#123456", "#654321")).toEqual(["#123456", "#654321"]);
  });
});

describe("v1.163.0 climate", () => {
  it("doubles the Temperature fill opacity the file saved, up to full", async () => {
    const migrate = async (opacity: number) => {
      const record = structuredClone(Styles.defaults) as any;
      record.temperature.attrs["fill-opacity"] = opacity;
      const data: string[] = [];
      data[48] = JSON.stringify(record);
      await MapUpdate.resolveVersionConflicts("1.162.0", data);
      return JSON.parse(data[48]).temperature.attrs["fill-opacity"];
    };
    expect(await migrate(0.3)).toBe(0.6);
    expect(await migrate(0.7)).toBe(1);
  });

  it("turns the six wind tiers into prevailing winds at the old angles and dates the map 15 July", () => {
    const data = ["", JSON.stringify(Options.getDefaultOptions().map)];
    const old = JSON.parse(data[1]);
    old.climate = { temperature: old.climate.temperature, precipitation: 100, winds: [225, 45, 180, 315, 135, 0] };
    delete old.lore.calendar.month;
    delete old.lore.calendar.day;
    delete old.biomes;
    data[1] = JSON.stringify(old);

    MapUpdate.updateSettings("1.162.0", data);
    Options.applyLoaded(JSON.parse(data[1]));

    expect(options.map.climate.winds.map(wind => wind.direction)).toEqual([225, 45, 180, 315, 135, 0]);
    expect(options.map.climate.winds.map(wind => wind.latitude)).toEqual([75, 45, 15, -15, -45, -75]);
    expect(options.map.climate).toMatchObject({ monsoons: null, gyres: null, anomalies: [] });
    expect(options.map.lore.calendar).toMatchObject({ month: 7, day: 15 });
  });

  it("moves the biomes of the file into the settings under the same ids, with the default rules", async () => {
    globalThis.pack = { cells: { i: [0], h: [30], area: [124] }, features: [] } as unknown as typeof globalThis.pack;
    const biomes = getDefaultBiomes().map(({ rules, ...biome }) => ({ ...biome, cells: 5, area: 9 })); // old files kept statistics, and had no rules
    biomes[4].name = "Steppe";
    biomes.push({ ...biomes[4], i: 13, name: "Fungal forest" });
    const data: string[] = [];
    data[3] = JSON.stringify(biomes);
    data[48] = JSON.stringify(Styles.defaults);

    await MapUpdate.resolveVersionConflicts("1.162.0", data);

    expect(options.map.biomes.map(biome => biome.name).slice(4)).toContain("Steppe");
    expect(options.map.biomes[13]).toMatchObject({ i: 13, name: "Fungal forest" });
    expect(options.map.biomes[4]).not.toHaveProperty("cells");
    expect(options.map.biomes.slice(0, 13).map(biome => biome.rules)).toEqual(
      getDefaultBiomes().map(biome => biome.rules)
    );
    expect(options.map.biomes[13]).not.toHaveProperty("rules");
  });

  it("keeps the biomes of a pre-1.139 file through a save and reload", async () => {
    globalThis.pack = { features: [], cultures: [] } as unknown as typeof pack;
    const compare = vi.spyOn(versioning, "compareVersions");
    compare.mockImplementation((_a, b) => ({
      isOlder: ["1.139.0", "1.163.0"].includes(b ?? ""),
      isNewer: false,
      isEqual: false
    }));
    const names = getDefaultBiomes().map(biome => biome.name);
    names[4] = "Steppe";
    const data: string[] = [];
    data[3] = `||${names.join(",")}`;
    try {
      await MapUpdate.resolveVersionConflicts("1.112.1", data);
    } finally {
      compare.mockRestore();
    }

    Options.applyLoaded(JSON.parse(JSON.stringify(options.map)));
    expect(options.map.biomes[4].name).toBe("Steppe");
  });
});

describe("v1.163.1 Köppen layer order", () => {
  const migrate = async (version: string, order: string[]) => {
    const data: string[] = [];
    data[50] = JSON.stringify({ order, active: [] });
    await MapUpdate.resolveVersionConflicts(version, data);
    return JSON.parse(data[50]).order;
  };

  it("puts the layer under Biomes when the file lacks it or has it under the land", async () => {
    const expected = ["ocean", "lakes", "landmass", "relief", "koppen", "biomes"];
    expect(await migrate("1.162.0", ["ocean", "lakes", "landmass", "relief", "biomes"])).toEqual(expected);
    expect(await migrate("1.163.0", ["ocean", "lakes", "koppen", "landmass", "relief", "biomes"])).toEqual(expected);
  });

  it("keeps a visible place the user chose", async () => {
    const order = ["ocean", "landmass", "lakes", "biomes", "relief", "koppen"];
    expect(await migrate("1.163.0", order)).toEqual(order);
  });
});

it("v1.164.0 keeps the place of the debug layer for the controls one", async () => {
  const data: string[] = [];
  data[50] = JSON.stringify({ order: ["rulers", "landmass", "biomes", "debug"], active: [] });
  await MapUpdate.resolveVersionConflicts("1.163.2", data);
  expect(JSON.parse(data[50]).order.at(-1)).toBe("controls");
});

it("v1.163.2 gives the map's coastline settings and a feature's own ones the default curve", async () => {
  const { curve, ...old } = Options.getDefaultOptions().map.coastline;
  const data = ["", JSON.stringify({ coastline: old })];
  MapUpdate.updateSettings("1.163.1", data);
  expect(JSON.parse(data[1]).coastline.curve).toBe("default");

  globalThis.pack = { features: [0, { i: 1 }, { i: 2, coastline: old }] } as unknown as typeof pack;
  await MapUpdate.resolveVersionConflicts("1.163.1", data);
  expect(pack.features[1].coastline).toBeUndefined();
  expect(pack.features[2].coastline).toEqual({ ...old, curve: "default" });
});

it("v1.165.0 outlines a lake by its outer shore, not by the island within it", async () => {
  const SIZE = 9;
  const graph = buildHexGraph(SIZE);
  const island = 4 * SIZE + 4;
  const lakeCells = graph.cells.c[island];
  const h = graph.cells.h.map((height, cell) => (lakeCells.includes(cell) ? 19 : height));
  const cells = { ...graph.cells, h, area: h.map(() => 100), b: h.map(() => 0) };
  globalThis.pack = { ...graph, cells } as unknown as typeof pack;
  Features.markupPack();
  const sound = structuredClone(pack.features);

  const lake = pack.features[pack.cells.f[lakeCells[0]]];
  const { vertices, area } = pack.features[pack.cells.f[island]];
  Object.assign(lake, { vertices, area, shoreline: [island], name: "Mere" });
  await MapUpdate.resolveVersionConflicts("1.164.0", []);

  sound[lake.i].name = "Mere";
  expect(pack.features).toEqual(sound);
});

describe("v1.163.0 biome references", () => {
  const oldSettings = () => {
    const old = structuredClone(Options.getDefaultOptions().map) as unknown as Record<string, any>;
    old.military.units[0] = { ...old.military.units[0], biomes: [1, 2] };
    old.burgs.groups[0] = { ...old.burgs.groups[0], biomes: "1,2,3" };
    old.goods = [
      { i: 0, name: "Figs", distribution: "biome(1)", biomeOutput: { 1: 0.1 }, multipliers: { biome: { 1: 2 } } },
      { i: 1, name: "Peat", distribution: "biome(1, 2) || (biome(12) && nth(10))" },
      { i: 2, name: "Dates", distribution: "biome(1)", biomeOutput: { 1: 0.1 } },
      { i: 3, name: "Olives", distribution: "shore(1, 2)", biomeOutput: { 3: 0.1 } }
    ];
    return old;
  };

  const expectUpgraded = (map: Record<string, any>) => {
    expect(map.military.units[0].koppen).toEqual(["BWh", "BWk"]);
    expect(map.military.units[0]).not.toHaveProperty("biomes");
    expect(map.burgs.groups[0].koppen).toEqual(["Aw", "BWh", "BWk", "BSh"]);
    expect(map.goods[0]).toMatchObject({ distribution: 'koppen("BWh")', koppenOutput: { BWh: 0.1 } });
    expect(map.goods[0]).not.toHaveProperty("biomeOutput");
    expect(map.goods[0].multipliers).toEqual({ koppen: { BWh: 2 } });
    expect(map.goods[1].distribution).toBe('koppen("BW") || (koppen() && nth(10))'); // the wetland had no climate
    const preset = (name: string) => GOODS_DATA.find(good => good.name === name)!;
    expect(map.goods[2]).toMatchObject({
      distribution: preset("Dates").distribution,
      koppenOutput: preset("Dates").koppenOutput
    }); // a default good takes its new rules
    expect(map.goods[3]).toMatchObject({ distribution: "shore(1, 2)", koppenOutput: preset("Olives").koppenOutput }); // an edited rule is kept
  };

  it("turns the biome limits and outputs of a file's settings into Köppen classes before they are read", () => {
    const data = ["", JSON.stringify(oldSettings())];
    MapUpdate.updateSettings("1.162.0", data);
    Options.applyLoaded(JSON.parse(data[1]));
    expectUpgraded(options.map);
  });
});
