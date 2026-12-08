import { type River, Rivers } from "@/model/physical/river-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { getKmInDistanceUnit, heightToMeters } from "@/model/units";
import { Catalog } from "@/utils/i18n";
import { sampleFmgCurve } from "./curve";
import { fmgCityNetwork } from "./network";
import { fmgWaterShore } from "./shore";

const EMBED_URL = "https://magna-urbis.org/embed.html";
const MAX_PAYLOAD_LENGTH = 65_536;

export function createMagnaUrbisLinks(burg: Burg, cityLink: string, localGeometry: boolean) {
  const { cells } = pack;
  const { i, cell, name, x, y } = burg;
  const gridCell = cells.g[cell];
  const culture = pack.cultures[burg.culture ?? 0];
  const watabou = new URL(cityLink);
  const hints = watabou.searchParams;
  const population = Number(hints.get("population"));
  const mfcgSeed = (hints.get("seed") ?? "").slice(0, 256);
  hints.set("name", (name ?? "").slice(0, 256));
  hints.set("seed", mfcgSeed);

  const coast = fmgWaterShore(pack, cell, x, y, undefined, false) ?? null;
  const base = {
    format: "fmg-burg-v1",
    i,
    name: hints.get("name"),
    population,
    mfcgSeed,
    mfcg: watabou.href,
    capital: Boolean(burg.capital),
    port: Boolean(burg.port),
    citadel: Boolean(burg.citadel),
    walls: Boolean(burg.walls),
    plaza: Boolean(burg.plaza),
    temple: Boolean(burg.temple),
    shanty: Boolean(burg.shanty),
    type: burg.type || null,
    river: Boolean(cells.r[cell]),
    confluence: Boolean(cells.conf?.[cell]),
    coast,
    elevation: heightToMeters(cells.h[cell]),
    temperature: grid.cells.temp[gridCell],
    precipitation: grid.cells.prec[gridCell] * 100,
    biome: { id: cells.biome[cell] },
    culture: culture && {
      name: culture.name?.slice(0, 128),
      base: NameBases.entry(culture.base).name.slice(0, 128),
      type: culture.type
    }
  };

  let payload = JSON.stringify(base);
  if (localGeometry) {
    const unitKm = getKmInDistanceUnit();
    const kmPerUnit = unitKm ? options.map.units.distance.scale * unitKm : undefined;
    // Sample the area around the burg that the v1 receiver can use at full extent.
    const extentKm = Math.min(40, Math.max(1.5, Math.round(6 * (population / 2500) ** 0.45) / 2));
    const survey = JSON.stringify({
      ...base,
      coast: fmgWaterShore(pack, cell, x, y, kmPerUnit) ?? coast,
      network: fmgCityNetwork(pack, cell, x, y, kmPerUnit, extentKm * 0.55, riverCourse, sampleFmgCurve)
    });
    if (survey.length <= MAX_PAYLOAD_LENGTH) payload = survey;
  }

  const url = new URL(EMBED_URL);
  url.searchParams.set("lang", Catalog.language);
  url.hash = new URLSearchParams({ burg: payload }).toString();
  const link = url.href;
  url.searchParams.set("preview", "1");
  return { link, preview: url.href, interactive: true as const };
}

function riverCourse(river: Pick<River, "cells" | "points"> & Partial<Pick<River, "sourceWidth" | "widthFactor">>) {
  const { cells, points, sourceWidth, widthFactor } = river;
  if (cells.length < 2) return;
  const course = Rivers.addMeandering(cells, points?.length === cells.length ? points : null);
  const path = course.map(([x, y]): [number, number] => [x, y]);
  if (widthFactor === undefined || sourceWidth === undefined) return { points: path };
  let flux = 0;
  const widths = course.map(([, , pointFlux], pointIndex) => {
    flux = Math.max(flux, pointFlux);
    return 2 * Rivers.getOffset({ flux, pointIndex, widthFactor, startingWidth: sourceWidth });
  });
  return { points: path, widths };
}
