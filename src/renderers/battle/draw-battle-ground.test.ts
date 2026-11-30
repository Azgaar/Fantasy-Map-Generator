import { hcl } from "d3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Biomes } from "@/model/physical/biomes-generator";
import { COLS, ROWS } from "@/model/political/battle/battle-scale";
import { type Battlefield, Battlefields } from "@/model/political/battle/battlefield";
import { BattleGroundView } from "./draw-battle-ground";

const [GRASSLAND, TAIGA, HOT_DESERT] = [4, 9, 1];

/** A field of one biome, its west half wooded */
function getField(biome: number, change: (field: Battlefield) => void = () => {}): Battlefield {
  const field = Battlefields.createEmpty();
  field.site = [120, 80];
  field.biome = biome;
  field.biomes = new Array(COLS * ROWS).fill(biome);
  field.wood = field.wood.map((_, i) => +(i % COLS < 40));
  change(field);
  return field;
}

describe("battle ground", () => {
  beforeEach(() => vi.stubGlobal("pack", { biomes: Biomes.getDefault() }));
  afterEach(() => vi.unstubAllGlobals());

  it("tints every biome pale, dark ones too", () => {
    for (const biome of [GRASSLAND, TAIGA, HOT_DESERT])
      expect(hcl(BattleGroundView.getTint(biome)).l).toBeGreaterThan(90);
    expect(BattleGroundView.getTint(GRASSLAND)).not.toBe(BattleGroundView.getTint(TAIGA));
  });

  it("draws the same props for the same place", () => {
    expect(BattleGroundView.getPropsMarkup(getField(TAIGA))).toBe(BattleGroundView.getPropsMarkup(getField(TAIGA)));
  });

  it("keeps props off roads, burgs and water", () => {
    const field = getField(GRASSLAND, field => {
      field.wood.fill(0);
      field.road = field.road.map((_, i) => +(i % COLS < 30));
      field.burg = field.burg.map((_, i) => +(i % COLS >= 30 && i % COLS < 60));
      field.water = field.water.map((_, i) => +(i % COLS >= 60));
    });
    expect(BattleGroundView.getPropsMarkup(field)).not.toContain("<path");
  });
});
