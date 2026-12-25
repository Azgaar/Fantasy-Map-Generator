import { SUBARCTIC_CODES } from "@/data/koppen";
import { Routes } from "@/model/economy/routes-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import { Burgs } from "@/model/political/burgs-generator";
import type { Burg } from "@/types/burg";
import type { PreviewGenerator } from "@/types/burg-preview";
import { minmax, normalize, rn } from "@/utils/number-utils";
import { each } from "@/utils/probability-utils";

type Params = Record<string, string | number>;

/** What the generators of Watabou have in common: a few switches in the address and a page drawn on a canvas */
abstract class WatabouGenerator implements PreviewGenerator {
  readonly site = "watabou.github.io";
  readonly canvas = true;

  constructor(
    readonly name: string,
    private readonly page: string
  ) {}

  protected abstract getParams(burg: Burg): Params;

  getLink(burg: Burg): string {
    const query = Object.entries(this.getParams(burg)).map(([name, value]) => [name, String(value)]);
    return `https://${this.site}/${this.page}/?${new URLSearchParams(query)}`;
  }

  getFrameLink(link: string): string {
    return `${link}&preview=1`;
  }

  protected getSeed(burg: Burg): string {
    return options.map.seed + String(burg.i).padStart(4, "0");
  }

  /** Farmed land: not too cold, and not too dry unless a river waters it */
  protected isArable(cell: number): boolean {
    if (Koppen.is(cell, "E", ...SUBARCTIC_CODES)) return false;
    return Boolean(pack.cells.r[cell]) || !Koppen.is(cell, "B");
  }
}

class CityGenerator extends WatabouGenerator {
  protected getParams(burg: Burg): Params {
    const { i, name, cell } = burg;
    const { r, haven } = pack.cells;
    const { scale, urbanization } = options.map.units.population;
    const size = Math.ceil(2.13 * ((burg.population! * scale) / urbanization.density) ** 0.385);
    const coast = Boolean(burg.port && haven[cell]); // a river port inland has no coast

    return {
      name: name || "",
      population: Burgs.getPeople(burg),
      size: minmax(size, 6, 100),
      seed: burg.MFCG || this.getSeed(burg),
      river: Number(Boolean(r[cell])),
      coast: Number(coast),
      farms: Number(this.isArable(cell)),
      citadel: Number(burg.citadel ?? 0),
      urban_castle: Number(Boolean(burg.citadel) && each(2)(i)),
      hub: Number(Routes.isCrossroad(cell)),
      plaza: Number(burg.plaza ?? 0),
      greens: burg.plaza ? 1 : 0,
      temple: Number(burg.temple ?? 0),
      walls: Number(burg.walls ?? 0),
      shantytown: Number(burg.shanty ?? 0),
      style: "natural",
      ...(coast && { sea: this.getSeaDirection(cell) })
    };
  }

  /** 0 = east, 0.5 = north, 1 = west, 1.5 = south */
  private getSeaDirection(cell: number): number {
    const { p, haven } = pack.cells;
    const [x1, y1] = p[cell];
    const [x2, y2] = p[haven[cell]];
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    if (angle <= 0) return rn(normalize(Math.abs(angle), 0, 180), 2);
    return rn(2 - normalize(angle, 0, 180), 2);
  }
}

class VillageGenerator extends WatabouGenerator {
  protected getParams(burg: Burg): Params {
    const people = Burgs.getPeople(burg);
    const width = this.getWidth(people);
    return {
      pop: people,
      name: burg.name || "",
      seed: this.getSeed(burg),
      width,
      height: rn(width / 2.05),
      style: this.getStyle(burg.cell),
      tags: this.getTags(burg, people).join(",")
    };
  }

  private getTags(burg: Burg, people: number): string[] {
    const { cells, features } = pack;
    const { cell } = burg;
    const tags = [];

    if (cells.r[cell] && cells.haven[cell]) tags.push("estuary");
    else if (cells.haven[cell] && features[cells.f[cell]].cells === 1) tags.push("island,district");
    else if (burg.port && cells.haven[cell]) tags.push("coast");
    else if (cells.conf[cell]) tags.push("confluence");
    else if (cells.r[cell]) tags.push("river");
    else if (people < 200 && each(4)(cell)) tags.push("pond");

    const connectivityRate = Routes.getConnectivityRate(cell);
    tags.push(connectivityRate > 1 ? "highway" : connectivityRate === 1 ? "dead end" : "isolated");

    if (!this.isArable(cell)) tags.push("uncultivated");
    else if (each(6)(cell)) tags.push("farmland");

    const temperature = grid.cells.temp[cells.g[cell]];
    if (temperature <= 0 || temperature > 28 || (temperature > 25 && each(3)(cell))) tags.push("no orchards");

    if (!burg.plaza) tags.push("no square");
    if (burg.walls) tags.push("palisade");

    if (people < 100) tags.push("sparse");
    else if (people > 300) tags.push("dense");
    return tags;
  }

  private getWidth(people: number): number {
    if (people > 1500) return 1600;
    if (people > 1000) return 1400;
    if (people > 500) return 1000;
    if (people > 200) return 800;
    if (people > 100) return 600;
    return 400;
  }

  private getStyle(cell: number): string {
    if (Koppen.is(cell, "BW")) return "sand";
    if (grid.cells.temp[pack.cells.g[cell]] <= 5) return "snow";
    return "default";
  }
}

class DwellingGenerator extends WatabouGenerator {
  protected getParams(burg: Burg): Params {
    const people = Burgs.getPeople(burg);
    const tags = (() => {
      if (people > 200) return "large,tall";
      if (people > 100) return "large";
      if (people > 50) return "tall";
      if (people > 20) return "low";
      return "small";
    })();
    return { pop: people, name: "", seed: this.getSeed(burg), tags };
  }
}

export const WatabouCity = new CityGenerator("Watabou City", "city-generator");
export const WatabouVillage = new VillageGenerator("Watabou Village", "village-generator");
export const WatabouDwelling = new DwellingGenerator("Watabou Dwelling", "dwellings");
