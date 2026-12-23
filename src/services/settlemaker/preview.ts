import type { Burg } from "@/model/political/burgs-generator";
import { heightToMeters } from "@/model/units";
import { rn } from "@/utils/number-utils";
import { surveyBurgWater } from "./burg-water-survey";
import { readRoads } from "./roads";
import { burgWaterfront } from "./waterfront";

function burgSeed(id: number): number {
  const key = options.map.seed + String(id).padStart(4, "0");
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function surveyRadius(population: number): number {
  if (population <= 1000) return 6000;
  // Allow room for development on both banks after waterfront alignment.
  return 2 * Math.max(4000, Math.ceil((Math.sqrt(population * 240) + 1500) / 1000) * 1000);
}

function water(burg: Burg, population: number, seaRoute: boolean) {
  const required = burgWaterfront(burg);
  const survey = surveyBurgWater(
    burg,
    pack.cells.c[burg.cell].map(id => pack.cells.r[id]).filter(Boolean),
    surveyRadius(population),
    required?.riverId,
    required?.shoreKind ? { kind: required.shoreKind, featureId: required.shoreFeatureId } : undefined
  );
  const waterfront = burgWaterfront(burg, survey);
  const harbourWaterKind = burg.port
    ? (waterfront?.shoreKind ?? (waterfront?.riverId ? "river" : undefined))
    : undefined;
  const point = ({ x, y }: { x: number; y: number }) => [x, y];
  return {
    waterfront,
    harbourWaterKind,
    harbourRiverId: harbourWaterKind === "river" ? waterfront?.riverId : undefined,
    harbourSize: burg.port ? (seaRoute && population >= 5000 ? "large" : "small") : undefined,
    waterContext: survey.waterContext,
    ...("coastlineGeometry" in survey && {
      coastlineGeometry: survey.coastlineGeometry.map(polygon => polygon.map(point)),
      rivers: survey.rivers?.map(river => ({ ...river, centreline: river.centreline.map(point) }))
    })
  };
}

export async function createSettlemakerPreview(burg: Burg) {
  if ("flying" in burg && burg.flying) throw new Error("Settlemaker previews are unavailable for flying settlements");
  if (!burg.name?.trim()) throw new Error("Settlemaker requires a settlement name");
  const { scale, urbanization } = options.map.units.population;
  const population = rn((burg.population ?? 0) * scale * urbanization.rate);
  if (!Number.isSafeInteger(population) || population < 1)
    throw new Error("Settlemaker requires a positive whole population");

  const { cell } = burg;
  const { cells, cultures } = pack;
  const { roadBearings, seaRoute } = readRoads(cell);
  const input = {
    name: burg.name,
    population,
    culture: burg.culture === undefined ? undefined : cultures[burg.culture]?.name,
    biome: options.map.biomes[cells.biome[cell]]?.name,
    elevation: heightToMeters(cells.h[cell]),
    temperature: grid.cells.temp[cells.g[cell]],
    port: Boolean(burg.port),
    citadel: Boolean(burg.citadel),
    walls: Boolean(burg.walls),
    plaza: Boolean(burg.plaza),
    temple: Boolean(burg.temple),
    shanty: Boolean(burg.shanty),
    capital: Boolean(burg.capital),
    ...("tradeRole" in burg && burg.tradeRole === "hub" && { trade: true }),
    roadBearings,
    ...water(burg, population, seaRoute)
  };
  const link = await encodeUrl(input, burgSeed(burg.i));
  return { link, preview: link };
}

async function encodeUrl(burg: object, seed: number) {
  if (typeof CompressionStream === "undefined")
    throw new Error("Settlemaker previews require browser compression support");
  const json = JSON.stringify(
    { v: 1, geometryEncoding: "coastlineGeometry" in burg ? "xy-tuples" : undefined, burg, seed },
    (key, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value))
        throw new Error(`Invalid number in Settlemaker input (${key})`);
      return value;
    }
  );
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const encoded = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `https://settlemaker.com/fmg${encoded.length > 8192 ? "#" : "?"}i=${encoded}`;
}
