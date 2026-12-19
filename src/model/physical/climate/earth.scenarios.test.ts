// Review harness, run by hand: the model on a plain Earth, two straight-edged continents, against real places.
// OUT=earth.txt npx vitest run --config vitest.scenarios.config.ts earth
// T sets the temperatures; M, W, P, C and H override MOISTURE, WINDS, PLANET, CURRENTS and HEAT parameters as JSON;
// SP sets the cell spacing, to compare raster resolutions

import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { Climate } from "./climate";
import { Heat } from "./heat";
import { CURRENTS, HEAT, MOISTURE, PLANET, WINDS } from "./parameters";
import { ClimateRaster } from "./raster";
import { DEFAULT_WINDS } from "./winds";

const [WIDTH, HEIGHT] = [1400, 545];
const [LAT_N, LAT_T, LON_T] = [80, 140, 360];
const TEMPERATURE = JSON.parse(process.env.T ?? "null") ?? { equator: 27, northPole: -20, southPole: -25 };

// America from 60° to 110°, an Atlantic of 50°, the Old World from 160° to 310°, the Pacific round the edges
const isLand = (lon: number, lat: number) =>
  (lon > 60 && lon < 110 && lat > -55 && lat < 72) || (lon > 160 && lon < 310 && lat > -35 && lat < 75);

// name, longitude, latitude, then the real year, coldest month, warmest month (°C) and precipitation (mm)
const PLACES: [string, number, number, number, number, number, number][] = [
  ["Ireland (W coast 53°)", 162, 53, 10, 5.5, 15.5, 1000],
  ["Bergen (W coast 58°)", 162, 58, 7.7, 2, 15, 2250],
  ["Porto (W coast 40°)", 162, 40, 15, 9.5, 20.5, 1200],
  ["Dakhla (W coast 24°)", 162, 24, 20.5, 17.5, 23.5, 40],
  ["In Salah (inland 27°)", 195, 27, 26, 13.5, 37.5, 15],
  ["Warsaw (20° inland, 52°)", 182, 52, 8.5, -2, 19, 550],
  ["Novosibirsk (deep inland 55°)", 245, 55, 1.5, -17, 19.5, 450],
  ["Yakutsk (deep inland 62°)", 280, 62, -8.8, -38.6, 19.5, 240],
  ["Vladivostok (E coast 43°)", 308, 43, 5, -12, 20, 840],
  ["Shanghai (E coast 31°)", 308, 31, 16.5, 4.5, 28, 1200],
  ["Cartwright (E coast 53°)", 108, 53, -0.3, -14, 12.5, 1000],
  ["New York (E coast 40°)", 108, 40, 12.5, 0.5, 25, 1200],
  ["Jacksonville (E coast 30°)", 108, 30, 20.5, 12, 28, 1300],
  ["Victoria (W coast 48°)", 62, 48, 10, 4.5, 16.5, 700],
  ["Los Angeles (W coast 34°)", 62, 34, 17.5, 14, 21.5, 360],
  ["Minneapolis (inland 45°)", 85, 45, 7.5, -9, 23.5, 780],
  ["Manaus (inland 3°S)", 85, -3, 27, 26, 28, 2300],
  ["Utqiagvik (N coast 71°)", 85, 71, -11, -25, 5, 110],
  ["Buenos Aires (E coast 35°S)", 108, -35, 18, 11, 25, 1200],
  ["Lima (W coast 12°S)", 62, -12, 19.5, 16.5, 23, 15]
];

it("prints the climate of a plain Earth against real places", () => {
  Object.assign(MOISTURE, JSON.parse(process.env.M ?? "{}"));
  Object.assign(WINDS, JSON.parse(process.env.W ?? "{}"));
  Object.assign(PLANET, JSON.parse(process.env.P ?? "{}"));
  Object.assign(CURRENTS, JSON.parse(process.env.C ?? "{}"));
  Object.assign(HEAT, JSON.parse(process.env.H ?? "{}"));

  const toMap = (lon: number, lat: number): [number, number] => [
    (lon / LON_T) * WIDTH,
    ((LAT_N - lat) / LAT_T) * HEIGHT
  ];
  const raster = ClimateRaster.build(
    { width: WIDTH, height: HEIGHT, spacing: Number(process.env.SP ?? 12), latN: LAT_N, latT: LAT_T },
    (x, y) => (isLand((x / WIDTH) * LON_T, LAT_N - (y / HEIGHT) * LAT_T) ? 16 : 0)
  );
  const inputs = { temperature: TEMPERATURE, winds: DEFAULT_WINDS };
  const full = Climate.solve(raster, { ...inputs, monsoons: null, gyres: null });
  const drift = CURRENTS.windDrift;
  CURRENTS.windDrift = 0;
  const still = Climate.solve(raster, { ...inputs, monsoons: full.monsoons, gyres: [] });
  CURRENTS.windDrift = drift;

  const out = [
    `${"model, and how far off the real".padEnd(30)}         year      coldest      warmest          mm | currents add`
  ];
  const off = [0, 0, 0];
  for (const [name, lon, lat, ...real] of PLACES) {
    const at = (field: Float32Array) => ClimateRaster.sample(field, raster, ...toMap(lon, lat));
    const [january, july] = [at(full.january.air), at(full.july.air)];
    const model = [(january + july) / 2, Math.min(january, july), Math.max(january, july)];
    const rain = ((at(full.january.rain) + at(full.july.rain)) / 2) * MOISTURE.scale * 100;
    const adds = model[0] - (at(still.january.air) + at(still.july.air)) / 2;
    const cells = model.map((value, n) => {
      off[n] += (value - real[n]) ** 2;
      return `${value.toFixed(1).padStart(6)} (${(value - real[n]).toFixed(1).padStart(5)})`;
    });
    out.push(
      `${name.padEnd(30)} ${cells.join("")} ${rain.toFixed(0).padStart(5)} (${String(real[3]).padStart(4)}) | ${adds.toFixed(1).padStart(5)}`
    );
  }
  const [year, coldest, warmest] = off.map(sum => Math.sqrt(sum / PLACES.length).toFixed(1));
  out.push(`off the real, root mean square: year ${year}, coldest ${coldest}, warmest ${warmest} °C`);

  // the year of the Atlantic against its latitude's own
  const row = (lon: number) =>
    [60, 50, 40, 30, 20, 10, 0, -10, -20, -30]
      .map(lat => {
        const at = (field: Float32Array) => ClimateRaster.sample(field, raster, ...toMap(lon, lat));
        const sea = (at(full.january.sea) + at(full.july.sea)) / 2;
        return (sea - Heat.getAnnual(lat, TEMPERATURE)).toFixed(1).padStart(5);
      })
      .join(" ");
  out.push(`sea off its latitude, 60°N to 30°S: west ${row(114)} | middle ${row(135)} | east ${row(156)}`);

  if (process.env.OUT) writeFileSync(process.env.OUT, `${out.join("\n")}\n`);
  else console.info(out.join("\n"));
});
