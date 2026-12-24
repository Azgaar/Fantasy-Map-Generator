import { Koppen } from "@/model/physical/climate/koppen";
import type { Burg } from "@/model/political/burgs-generator";
import { heightToMeters } from "@/model/units";
import { rn } from "@/utils/number-utils";
import { surveyBurgWater } from "./burg-water-survey";
import { readRoads } from "./roads";
import { burgWaterfront } from "./waterfront";

export { prepareWater } from "./burg-water-survey";

function burgSeed(id: number): number {
  const key = options.map.seed + String(id).padStart(4, "0");
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function artworkBiome(cell: number) {
  const biome = options.map.biomes[pack.cells.biome[cell]];
  // Settlemaker gives wetlands coastal artwork even on polar ground.
  if (biome?.types?.includes("wetland")) {
    const climate = Koppen.getClass(cell);
    if (climate === "ET") return "Tundra";
    if (climate === "EF") return "Glacier";
  }
  return biome?.name;
}

function surveyRadius(population: number): number {
  if (population <= 1000) return 6000;
  // Allow room for development on both banks after waterfront alignment.
  return 2 * Math.max(4000, Math.ceil((Math.sqrt(population * 240) + 1500) / 1000) * 1000);
}

function water(burg: Burg, population: number) {
  const required = burgWaterfront(burg);
  return surveyBurgWater(
    burg,
    pack.cells.c[burg.cell].map(id => pack.cells.r[id]).filter(Boolean),
    surveyRadius(population),
    required?.riverId,
    required?.shoreKind ? { kind: required.shoreKind, featureId: required.shoreFeatureId } : undefined
  );
}

type Survey = Awaited<ReturnType<typeof surveyBurgWater>>;
const encoded = new WeakMap<Survey, { key: string; value: Promise<string> }>();

function describeWater(burg: Burg, population: number, seaRoute: boolean, survey: Survey) {
  const waterfront = burgWaterfront(burg, survey);
  const harbourWaterKind = burg.port
    ? (waterfront?.shoreKind ?? (waterfront?.riverId ? "river" : undefined))
    : undefined;
  return {
    waterfront,
    harbourWaterKind,
    harbourRiverId: harbourWaterKind === "river" ? waterfront?.riverId : undefined,
    harbourSize: burg.port ? (seaRoute && population >= 5000 ? "large" : "small") : undefined,
    waterContext: survey.waterContext
  };
}

function geometry(survey: Survey) {
  if (!("coastlineGeometry" in survey)) return {};
  const point = ({ x, y }: { x: number; y: number }) => [x, y];
  return {
    coastlineGeometry: survey.coastlineGeometry.map(polygon => polygon.map(point)),
    rivers: survey.rivers?.map(river => ({ ...river, centreline: river.centreline.map(point) }))
  };
}

export async function encodeBurg(burg: Burg): Promise<string> {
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
    biome: artworkBiome(cell),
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
    roadBearings
  };
  const seed = burgSeed(burg.i);
  const survey = await water(burg, population);
  const context = describeWater(burg, population, seaRoute, survey);
  const key = JSON.stringify([input, seed, context.waterfront, context.harbourSize]);
  const cached = encoded.get(survey);
  if (cached?.key === key) return cached.value;
  const value = encodePayload({ ...input, ...context, ...geometry(survey) }, seed);
  encoded.set(survey, { key, value });
  value.catch(() => {
    if (encoded.get(survey)?.value === value) encoded.delete(survey);
  });
  return value;
}

async function encodePayload(burg: object, seed: number) {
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
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const compressed = new Response(stream.readable).arrayBuffer();
  const [buffer] = await Promise.all([compressed, writer.write(new TextEncoder().encode(json)), writer.close()]);
  const bytes = new Uint8Array(buffer);
  if ("toBase64" in bytes && typeof bytes.toBase64 === "function")
    return String(bytes.toBase64({ alphabet: "base64url", omitPadding: true }));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
