// Review harness, run by hand: the model on Earth's real coasts, without relief, against Earth's Köppen classes.
// OUT=koppen.txt npx vitest run --config vitest.scenarios.config.ts earth-koppen
// T sets the temperatures; M, W, P, C and H override MOISTURE, WINDS, PLANET, CURRENTS and HEAT parameters as JSON

import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Climate } from "./climate";
import { Koppen } from "./koppen";
import { CURRENTS, HEAT, MOISTURE, PLANET, WINDS } from "./parameters";
import { ClimateRaster } from "./raster";
import { DEFAULT_WINDS } from "./winds";

const [WIDTH, HEIGHT] = [1400, 545];
const [LAT_N, LAT_T] = [80, 140]; // 80°N to 60°S: the Map leaves Antarctica out
const TEMPERATURE = JSON.parse(process.env.T ?? "null") ?? { equator: 27, northPole: -20, southPole: -25 };
const MID_MONTH = [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
const SYMBOLS = "abcdefghijklmnopqrstuvwxyzABCD"; // a class by its place in KOPPEN_CODES
const CELL = 2; // degrees a cell of the fixture spans

it("prints the Köppen classes of a flat Earth against the real ones", () => {
  Object.assign(MOISTURE, JSON.parse(process.env.M ?? "{}"));
  Object.assign(WINDS, JSON.parse(process.env.W ?? "{}"));
  Object.assign(PLANET, JSON.parse(process.env.P ?? "{}"));
  Object.assign(CURRENTS, JSON.parse(process.env.C ?? "{}"));
  Object.assign(HEAT, JSON.parse(process.env.H ?? "{}"));

  const earth = readFileSync("tests/fixtures/earth-koppen.txt", "utf8")
    .split("\n")
    .filter(line => line && !line.startsWith("#"));
  const getReal = (lon: number, lat: number): KoppenClass | undefined =>
    KOPPEN_CODES[SYMBOLS.indexOf(earth[Math.floor((90 - lat) / CELL)]?.[Math.floor((lon + 180) / CELL)] ?? ".")];
  const toLon = (x: number) => (x / WIDTH) * 360 - 180;
  const toLat = (y: number) => LAT_N - (y / HEIGHT) * LAT_T;

  const raster = ClimateRaster.build(
    { width: WIDTH, height: HEIGHT, spacing: Number(process.env.SP ?? 8), latN: LAT_N, latT: LAT_T },
    (x, y) => (getReal(toLon(x), toLat(y)) ? 16 : 0)
  );
  const { january, july } = Climate.solve(raster, {
    temperature: TEMPERATURE,
    winds: DEFAULT_WINDS,
    monsoons: null,
    gyres: null
  });
  const getClass = (k: number): KoppenClass => {
    const at = (field: "air" | "rain", day: number) =>
      (january[field][k] + july[field][k]) / 2 + (Climate.getPhase(day) * (july[field][k] - january[field][k])) / 2;
    const drop = (PLANET.lapseRate * raster.metres[k]) / 1000;
    return Koppen.classify(
      MID_MONTH.map(day => at("air", day) - drop),
      MID_MONTH.map(day => (at("rain", day) * MOISTURE.scale * 100) / 12)
    );
  };

  // land shares by area: a sample counts by the cosine of its latitude
  const real: Record<string, number> = {};
  const model: Record<string, number> = {};
  const hits: Record<string, number> = {};
  const picture: string[] = [];
  let land = 0;
  for (let j = 0; j < raster.rows; j++) {
    const lat = raster.lat[j + raster.oy];
    const weight = Math.cos((lat * Math.PI) / 180);
    let line = `${lat.toFixed(0).padStart(4)} `;
    for (let i = 0; i < raster.cols; i++) {
      const k = (j + raster.oy) * raster.nx + i + raster.ox;
      const actual = getReal(toLon(((i + 0.5) / raster.cols) * WIDTH), lat);
      if (!actual || !raster.land[k]) {
        line += " ";
        continue;
      }
      const given = getClass(k);
      land += weight;
      for (const [counts, key] of [
        [real, actual],
        [model, given],
        [real, actual[0]],
        [model, given[0]]
      ] as const)
        counts[key] = (counts[key] ?? 0) + weight; // prettier-ignore
      if (given === actual) hits[actual] = (hits[actual] ?? 0) + weight;
      if (given[0] === actual[0]) hits[actual[0]] = (hits[actual[0]] ?? 0) + weight;
      line += given[0] === actual[0] ? "·" : given[0];
    }
    if (j % 2 === 0) picture.push(line);
  }

  const percent = (value = 0, of = land) => (of ? (100 * value) / of : 0).toFixed(1).padStart(6);
  const row = (key: string) =>
    `${key.padEnd(5)} ${percent(real[key])} ${percent(model[key])} ${percent(hits[key], real[key])}`; // prettier-ignore
  const sum = (keys: readonly string[]) => keys.reduce((total, key) => total + (hits[key] ?? 0), 0);
  const groups = ["A", "B", "C", "D", "E"];
  const out = [
    "% of land  Earth  model  model right, % of the Earth's",
    ...groups.map(row),
    "",
    ...KOPPEN_CODES.filter(code => real[code] || model[code]).map(row),
    "",
    `right group on ${percent(sum(groups)).trim()}% of land, right class on ${percent(sum(KOPPEN_CODES)).trim()}%`,
    "",
    "the group the model gives where it is wrong, · where it is right",
    ...picture
  ];
  if (process.env.OUT) writeFileSync(process.env.OUT, `${out.join("\n")}\n`);
  else console.info(out.join("\n"));
});
