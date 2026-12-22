import { expect, it } from "vitest";
import { GeographyErasePipeline, GeographyPipeline } from "./generation-pipeline";
import { Burgs } from "./political/burgs-generator";
import { States } from "./political/states-generator";
import { circle, generateMap, violations } from "./real-map.testing";
import { Cultures } from "./society/cultures-generator";
import { Religions } from "./society/religions-generator";

for (const ocean of [false, true])
  it(ocean ? "builds a hand-painted continent" : "builds uninhabited terrain", async () => {
    await generateMap({ seed: "worldbuilding", points: 1200 });
    expect(pack.burgs.length).toBeGreaterThan(1);
    const original = grid.cells.h.slice();
    await GeographyPipeline.run({});
    expect(grid.cells.h).toEqual(original);
    if (ocean) {
      grid.cells.h.fill(0);
      circle(0.5, 0.5, 200, 45)(grid.cells.h);
      await GeographyErasePipeline.run({ erosion: true });
    }
    for (const list of [pack.states, pack.cultures, pack.religions, pack.burgs, pack.provinces])
      expect(list).toHaveLength(1);
    for (const list of [pack.routes, pack.zones, pack.markers, pack.journeys]) expect(list).toHaveLength(0);
    expect(pack.cells.pop.some(Boolean)).toBe(false);
    expect([...violations().values()]).toEqual([]);
    const land = pack.cells.i.filter(i => pack.cells.h[i] >= 20);
    expect(States.add(...pack.cells.p[land[0]])).toBe(1);
    expect(Burgs.add(...pack.cells.p[land[1]])).toBe(2);
    expect(Cultures.add(...pack.cells.p[land[2]])).toBe(1);
    expect(Religions.add(...pack.cells.p[land[2]])).toBe(1);
  }, 60000);
