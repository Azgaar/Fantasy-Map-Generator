// Review harness, run by hand: the model on the real-world heightmaps, printed as text maps.
// TEMPLATE=europe MAPS=rain,windJul,current npx vitest run --config vitest.scenarios.config.ts climate
// M, W, P, C and H override MOISTURE, WINDS, PLANET, CURRENTS and HEAT parameters as JSON; BARE=1 leaves out
// the monsoons and gyres the model places itself; AT=x,y,x,y places a monsoon and a gyre to see what they change;
// POS=size,shift moves the Map on the globe

import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error no types: comes with the e2e tooling
import { PNG } from "pngjs";
import { it } from "vitest";
import type { KoppenClass } from "@/data/koppen";
import type { ClimateInputs, ClimateResult } from "@/types/climate";
import { Climate } from "./climate";
import { Heat } from "./heat";
import { Koppen } from "./koppen";
import { CURRENTS, HEAT, MOISTURE, PLANET, WINDS } from "./parameters";
import { ClimateRaster } from "./raster";
import { Storms } from "./storms";
import { DEFAULT_WINDS, Winds } from "./winds";

// [size in % of the world, North-South shift in %]: see coordinates.ts
const POSITIONS: Record<string, [number, number]> = {
  world: [78, 27],
  europe: [20, 16],
  "us-mainland": [16, 30],
  "east-asia": [11, 28],
  arabia: [20, 35],
  britain: [7, 20],
  "africa-centric": [45, 53],
  "north-america": [37, 17],
  eurasia: [38, 19]
};

const SIGNS: Partial<Record<KoppenClass, string>> = {
  Af: "F",
  Am: "m",
  Aw: "w",
  BWh: "D",
  BWk: "d",
  BSh: "S",
  BSk: "s",
  ET: "t",
  EF: "i"
}; // prettier-ignore
const sign = (koppen: KoppenClass) =>
  SIGNS[koppen] ??
  (koppen[1] === "s"
    ? "M"
    : koppen[0] === "C"
      ? koppen[1] === "w"
        ? "W"
        : "C"
      : koppen[2] === "a" || koppen[2] === "b"
        ? "k"
        : "b"); // prettier-ignore
const TEMPERATURE = JSON.parse(process.env.T ?? "null") ?? { equator: 27, northPole: -20, southPole: -25 };
const out: string[] = [];
const MID_MONTH = [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];

it("prints the climate of a real-world template", () => {
  const template = process.env.TEMPLATE ?? "world";
  Object.assign(MOISTURE, JSON.parse(process.env.M ?? "{}"));
  Object.assign(WINDS, JSON.parse(process.env.W ?? "{}"));
  Object.assign(PLANET, JSON.parse(process.env.P ?? "{}"));
  Object.assign(CURRENTS, JSON.parse(process.env.C ?? "{}"));
  Object.assign(HEAT, JSON.parse(process.env.H ?? "{}"));
  const [size, shift] = process.env.POS ? process.env.POS.split(",").map(Number) : POSITIONS[template];
  const png = PNG.sync.read(readFileSync(`public/heightmaps/${template}.png`));
  const [width, height] = [1400, 900];
  const heightAt = (x: number, y: number) => {
    const px = Math.min(png.width - 1, Math.floor((x / width) * png.width));
    const py = Math.min(png.height - 1, Math.floor((y / height) * png.height));
    const lightness = png.data[(py * png.width + px) * 4] / 255;
    return Math.floor((lightness < 0.2 ? lightness : 0.2 + (lightness - 0.2) ** 0.8) * 100);
  };

  const metresAt = (x: number, y: number) => (heightAt(x, y) < 20 ? 0 : (heightAt(x, y) - 18) ** 2);

  const latT = (size / 100) * 180;
  const latN = 90 - (180 - latT) * (shift / 100);
  const frame = { width, height, spacing: Math.sqrt((width * height) / 10000), latN, latT };

  const started = performance.now();
  const raster = ClimateRaster.build(frame, metresAt);
  const built = performance.now();
  const inputs = {
    temperature: TEMPERATURE,
    winds: DEFAULT_WINDS,
    monsoons: process.env.BARE ? [] : null,
    gyres: process.env.BARE ? [] : null
  }; // prettier-ignore
  const result = Climate.solve(raster, inputs);
  const solved = performance.now();
  out.push(
    `${template}: ${latN.toFixed(0)}°..${(latN - latT).toFixed(0)}°, raster ${raster.nx}×${raster.ny} (${raster.cols}×${raster.rows}), ` +
      `${raster.deg.toFixed(2)}°/sample, build ${(built - started).toFixed(0)} ms, solve ${(solved - built).toFixed(0)} ms`
  );

  // the coarse run must tell the same story as the full one
  const half = ClimateRaster.build(frame, metresAt, true);
  const roughStarted = performance.now();
  const rough = Climate.solve(half, inputs);
  const roughSolved = performance.now();
  let difference = 0;
  let temperature = 0;
  let samples = 0;
  for (let y = 5; y < height; y += 10) {
    for (let x = 5; x < width; x += 10) {
      if (heightAt(x, y) < 20) continue;
      const annual = (r: ClimateResult) =>
        (ClimateRaster.sample(r.january.rain, r.raster, x, y) + ClimateRaster.sample(r.july.rain, r.raster, x, y)) / 2;
      const air = (r: ClimateResult) =>
        (ClimateRaster.sample(r.january.air, r.raster, x, y) + ClimateRaster.sample(r.july.air, r.raster, x, y)) / 2;
      difference += Math.abs(annual(result) - annual(rough)) * MOISTURE.scale * 100;
      temperature += Math.abs(air(result) - air(rough));
      samples++;
    }
  }
  out.push(
    `coarse against full: ${(difference / samples).toFixed(0)} mm, ${(temperature / samples).toFixed(2)} °C apart on land, solve ${(roughSolved - roughStarted).toFixed(0)} ms`
  );

  out.push(
    `monsoons: ${result.monsoons.map(m => `${m.x.toFixed(0)},${m.y.toFixed(0)} r${m.reach.toFixed(0)} ${m.strength}`).join(" | ")}`
  );
  out.push(
    `gyres: ${result.gyres.map(g => `${g.x.toFixed(0)},${g.y.toFixed(0)} r${g.reach.toFixed(0)} ${g.strength}`).join(" | ")}`
  );
  describeFlows(result);
  describeInputs(result, inputs);
  print(result, "koppen");
  if (process.env.MAPS) for (const map of process.env.MAPS.split(",")) print(result, map);
  printShares(result);
  writeFileSync(process.env.OUT ?? join(tmpdir(), "climate-review.txt"), out.join("\n"));
});

// what the land's year would lose without the gyres or the monsoons, or with every wind turned round
function describeInputs(result: ClimateResult, inputs: ClimateInputs): void {
  const { raster, monsoons, gyres } = result;
  const turned = inputs.winds.map(wind => ({ ...wind, direction: (wind.direction + 180) % 360 }));
  // AT places a 12° monsoon and gyre: Map coordinates of each
  const [cx, cy, gx, gy] = (process.env.AT ?? "700,450,700,450").split(",").map(Number);
  const reach = (12 / raster.deg) * raster.stepX;
  const cases = {
    "no gyres": { ...inputs, monsoons, gyres: [] },
    "no monsoons": { ...inputs, monsoons: [], gyres },
    "winds turned": { ...inputs, monsoons, gyres, winds: turned },
    "without a monsoon": { ...inputs, monsoons: [...monsoons, { x: cx, y: cy, reach, strength: 100 }], gyres },
    "without a gyre": { ...inputs, monsoons, gyres: [...gyres, { x: gx, y: gy, reach, strength: 100 }] }
  };
  for (const [name, changed] of Object.entries(cases)) {
    const [px, py] = name.endsWith("gyre") ? [gx, gy] : [cx, cy];
    const near = (i: number, j: number) =>
      !name.includes("out a") ||
      Math.hypot((i - raster.ox + 0.5) * raster.stepX - px, (j - raster.oy + 0.5) * raster.stepY - py) < reach;
    const other = Climate.solve(raster, changed);
    if (name === "no gyres") describeReach(result, other);
    const warmer: number[] = [];
    const wetter: number[] = [];
    const seas: number[] = [];
    for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
      for (let i = raster.ox, k = j * raster.nx + i; i < raster.ox + raster.cols; i++, k++) {
        if (!near(i, j)) continue;
        const { january: a, july: b } = result;
        if (raster.sea[k]) seas.push((a.sea[k] + b.sea[k] - other.january.sea[k] - other.july.sea[k]) / 2);
        if (!raster.land[k]) continue;
        warmer.push((a.air[k] + b.air[k] - other.january.air[k] - other.july.air[k]) / 2);
        const mm = (r: ClimateResult) => ((r.january.rain[k] + r.july.rain[k]) / 2) * MOISTURE.scale * 100;
        wetter.push((mm(result) + 50) / (mm(other) + 50));
      }
    }
    const share = (values: number[], test: (value: number) => boolean) =>
      `${((values.filter(test).length / values.length) * 100).toFixed(0)}%`;
    const spread = (values: number[]) => {
      values.sort((a, b) => a - b);
      return [0, 0.1, 0.5, 0.9, 1].map(q => values[Math.floor(q * (values.length - 1))].toFixed(1)).join(" ");
    };
    out.push(
      `${name}: land by 1 °C ${share(warmer, v => Math.abs(v) >= 1)}, by 2 ${share(warmer, v => Math.abs(v) >= 2)}, ` +
        `by 4 ${share(warmer, v => Math.abs(v) >= 4)} (${spread(warmer)}); rain by a quarter ` +
        `${share(wetter, v => v > 1.25 || v < 0.8)}, by half ${share(wetter, v => v > 1.5 || v < 0.67)} (${spread(wetter)})` +
        `; sea by 2 °C ${share(seas, v => Math.abs(v) >= 2)} (${spread(seas)})`
    );
  }
}

// how far inland the gyres change the year: by degrees from the sea, against what they do to the sea at the coast
function describeReach(result: ClimateResult, bare: ClimateResult): void {
  const { raster } = result;
  const { nx, ny, deg } = raster;
  const steps = new Int32Array(nx * ny).fill(-1);
  const queue: number[] = [];
  for (let k = 0; k < nx * ny; k++) {
    if (!raster.sea[k]) continue;
    queue.push(k);
    steps[k] = 0;
  }
  for (let first = 0; first < queue.length; first++) {
    const k = queue[first];
    const i = k % nx;
    for (const n of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) {
      if (n < 0 || n >= nx * ny || steps[n] >= 0) continue;
      steps[n] = steps[k] + 1;
      queue.push(n);
    }
  }
  const change = (r: ClimateResult, o: ClimateResult, k: number) =>
    Math.abs(r.january.air[k] + r.july.air[k] - o.january.air[k] - o.july.air[k]) / 2;
  const edges = [0, 2, 5, 10, 20, 40, 1000];
  const sums = edges.map(() => [0, 0, 0]); // change, samples, by a degree or more
  const coast = [0, 0];
  for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
    for (let i = raster.ox, k = j * nx + i; i < raster.ox + raster.cols; i++, k++) {
      if (raster.sea[k] && [k - 1, k + 1, k - nx, k + nx].some(n => raster.land[n])) {
        coast[0] += change(result, bare, k);
        coast[1]++;
      }
      if (!raster.land[k]) continue;
      const far = (steps[k] - 0.5) * deg;
      const band = edges.findIndex((_, n) => far < edges[n + 1]);
      sums[band][0] += change(result, bare, k);
      sums[band][1]++;
      if (change(result, bare, k) >= 1) sums[band][2]++;
    }
  }
  const bands = sums
    .slice(0, -1)
    .map(([sum, count, loud], n) =>
      count
        ? `${edges[n]}-${edges[n + 1]}°: ${(sum / count).toFixed(1)} (${((loud / count) * 100).toFixed(0)}%, land ${count})`
        : ""
    );
  // what the gyres change, one digit per °C and 5 for none: the sea, then the land
  const stepX = Math.max(1, Math.round(raster.cols / (Number(process.env.COLS) || 64)));
  const signed = (r: ClimateResult, o: ClimateResult, k: number, of: "air" | "sea") =>
    (r.january[of][k] + r.july[of][k] - o.january[of][k] - o.july[of][k]) / 2;
  for (const of of ["sea", "air"] as const) {
    const lines = [`--- gyres on the ${of === "sea" ? "sea" : "land"}`];
    for (let j = raster.oy; j < raster.oy + raster.rows; j += stepX * 2) {
      let line = `${raster.lat[j].toFixed(0).padStart(4)} `;
      for (let i = raster.ox, k = j * nx + i; i < raster.ox + raster.cols; i += stepX, k += stepX) {
        const mark = "0123456789"[Math.max(0, Math.min(9, Math.floor(signed(result, bare, k, of) + 5.5)))];
        line += of === "sea" ? (raster.land[k] ? "#" : mark) : raster.land[k] ? mark : " ";
      }
      lines.push(line);
    }
    out.push(lines.join("\n"));
  }
  out.push(
    `gyres inland, mean °C (share by a degree): sea at the coast ${(coast[0] / coast[1]).toFixed(1)} | ${bands.filter(Boolean).join(" | ")}`
  );
}

// how fast the currents run and how far they and the winds move the temperature
function describeFlows(result: ClimateResult): void {
  const { raster, current, january, july } = result;
  const speeds: number[] = [];
  const seas: number[] = [];
  const lands: number[] = [];
  for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
    const own = Heat.getAnnual(raster.lat[j], TEMPERATURE);
    for (let i = raster.ox; i < raster.ox + raster.cols; i++) {
      const k = j * raster.nx + i;
      const off = Math.abs((january.air[k] + july.air[k]) / 2 - own);
      if (raster.sea[k]) {
        speeds.push(Math.hypot(current.east[k], current.south[k]));
        seas.push(off);
      } else if (raster.land[k]) lands.push(off);
    }
  }
  const quantiles = (values: number[]) => {
    values.sort((a, b) => a - b);
    return [0.5, 0.75, 0.9, 0.99, 1].map(q => (values[Math.floor(q * (values.length - 1))] ?? 0).toFixed(2)).join(" ");
  };
  out.push(`current speed (50 75 90 99 100%): ${quantiles(speeds)}`);
  out.push(`sea off its latitude, °C: ${quantiles(seas)}; land: ${quantiles(lands)}`);

  // water is never warmer than everywhere it could have come from, nor colder than the deep under it
  const top = Heat.getAnnual(raster.lat[raster.oy], TEMPERATURE);
  const bottom = Heat.getAnnual(raster.lat[raster.oy + raster.rows - 1], TEMPERATURE);
  const equator = raster.lat[raster.oy] * raster.lat[raster.oy + raster.rows - 1] < 0 ? TEMPERATURE.equator : -99;
  const warmest = Math.max(top, bottom, equator);
  const coldest = Math.min(top, bottom) - CURRENTS.deep * Math.max(0, Math.min(top, bottom) - CURRENTS.abyss);
  let [low, high, beyond, count] = [99, -99, 0, 0];
  for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
    for (let i = raster.ox; i < raster.ox + raster.cols; i++) {
      const k = j * raster.nx + i;
      if (!raster.sea[k]) continue;
      const sea = (january.sea[k] + july.sea[k]) / 2;
      low = Math.min(low, sea);
      high = Math.max(high, sea);
      if (sea < coldest - 1 || sea > warmest + 1) beyond++;
      count++;
    }
  }
  out.push(
    `sea on the Map: its latitudes and the deep give ${coldest.toFixed(1)}..${warmest.toFixed(1)} °C, the currents make it ` +
      `${low.toFixed(1)}..${high.toFixed(1)} °C, ${((100 * beyond) / count).toFixed(0)}% of it beyond that`
  );
}

function monthsAt(result: ClimateResult, k: number) {
  const { january, july, raster } = result;
  const drop = (PLANET.lapseRate * raster.metres[k]) / 1000;
  const temperature = MID_MONTH.map(
    day => (january.air[k] + july.air[k]) / 2 + (Climate.getPhase(day) * (july.air[k] - january.air[k])) / 2 - drop
  ); // prettier-ignore
  const precipitation = MID_MONTH.map(
    day =>
      (((january.rain[k] + july.rain[k]) / 2 + (Climate.getPhase(day) * (july.rain[k] - january.rain[k])) / 2) *
        MOISTURE.scale *
        100) /
      12
  ); // prettier-ignore
  return { temperature, precipitation };
}

function print(result: ClimateResult, map: string): void {
  const { raster, january, july } = result;
  const stepX = Math.max(1, Math.round(raster.cols / (Number(process.env.COLS) || 64)));
  const stepY = stepX * 2;
  const digit = (value: number, unit: number) => "0123456789"[Math.max(0, Math.min(9, Math.floor(value / unit)))];
  const arrows = "→↘↓↙←↖↑↗";
  const arrow = (east: number, south: number) =>
    Math.hypot(east, south) < 0.15 ? "·" : arrows[(Math.round(Math.atan2(south, east) / (Math.PI / 4)) + 8) % 8]; // prettier-ignore

  const storms = map.startsWith("force") ? [Storms.solve(raster, january, -1), Storms.solve(raster, july, 1)] : [];
  const lines = [`--- ${map}`];
  for (let j = raster.oy; j < raster.oy + raster.rows; j += stepY) {
    let line = `${raster.lat[j].toFixed(0).padStart(4)} `;
    for (let i = raster.ox; i < raster.ox + raster.cols; i += stepX) {
      const k = j * raster.nx + i;
      const land = raster.land[k];
      if (map === "koppen") {
        const { temperature, precipitation } = monthsAt(result, k);
        line += land ? sign(Koppen.classify(temperature, precipitation)) : raster.sea[k] ? " " : "~";
      } else if (map === "rain")
        line += land ? digit(((january.rain[k] + july.rain[k]) / 2) * MOISTURE.scale * 100, 250) : " "; // prettier-ignore
      else if (map === "rainJan") line += land ? digit(january.rain[k] * MOISTURE.scale * 100, 250) : " ";
      else if (map === "rainJul") line += land ? digit(july.rain[k] * MOISTURE.scale * 100, 250) : " ";
      else if (map === "seaRain") line += digit(((january.rain[k] + july.rain[k]) / 2) * MOISTURE.scale * 100, 250);
      else if (map === "windJan") line += arrow(january.wind.east[k], january.wind.south[k]);
      else if (map === "windJul") line += arrow(july.wind.east[k], july.wind.south[k]);
      else if (map === "forceJan" || map === "forceJul")
        line += digit(Winds.getForce(storms[map === "forceJan" ? 0 : 1].speed[k]) + 0.5, 1);
      else if (map === "current") line += land ? "#" : arrow(result.current.east[k] * 3, result.current.south[k] * 3);
      else if (map === "seaTemp")
        line += land
          ? "#"
          : "-=+*"[
              Math.max(0, Math.min(3, Math.floor(((january.sea[k] + july.sea[k]) / 2 - seaNorm(result, j)) / 2.5 + 2)))
            ]; // prettier-ignore
      else if (map === "anomaly") {
        // how far winds and currents move the annual temperature from its latitude's: one sign per 2 °C
        const off = (january.air[k] + july.air[k]) / 2 - Heat.getAnnual(raster.lat[j], TEMPERATURE);
        const mark = "≡=-·+*#"[Math.max(0, Math.min(6, Math.round(off / 2) + 3))];
        line += land ? mark : raster.sea[k] ? (mark === "·" ? " " : mark.replace("#", "@")) : "~";
      } else if (map === "seaOff") {
        // the sea against its latitude's own temperature, one digit per °C: 5 is no change
        const off = (january.sea[k] + july.sea[k]) / 2 - Heat.getAnnual(raster.lat[j], TEMPERATURE);
        line += land ? "#" : digit(off + 5.5, 1);
      } else if (map === "speed")
        line += land ? "#" : digit(Math.hypot(result.current.east[k], result.current.south[k]), 0.1);
      else if (map === "tempJan") line += land ? digit(january.air[k] + 30, 6) : " ";
      else if (map === "tempJul") line += land ? digit(july.air[k] + 30, 6) : " ";
    }
    lines.push(line);
  }
  out.push(lines.join("\n"));
}

// mean sea temperature of a row: what a current is warmer or colder than
function seaNorm(result: ClimateResult, j: number): number {
  const { raster, january, july } = result;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < raster.nx; i++) {
    const k = j * raster.nx + i;
    if (!raster.sea[k]) continue;
    sum += (january.sea[k] + july.sea[k]) / 2;
    count++;
  }
  return count ? sum / count : 0;
}

function printShares(result: ClimateResult): void {
  const { raster } = result;
  const counts: Record<string, number> = {};
  let land = 0;
  let rain = 0;
  const bands = [0, 0, 0, 0, 0]; // the moisture bands of the biome matrix, land that is not frozen
  for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
    for (let i = raster.ox; i < raster.ox + raster.cols; i++) {
      const k = j * raster.nx + i;
      if (!raster.land[k]) continue;
      const { temperature, precipitation } = monthsAt(result, k);
      const koppen = Koppen.classify(temperature, precipitation);
      counts[koppen] = (counts[koppen] ?? 0) + 1;
      const annual = precipitation.reduce((a, b) => a + b, 0);
      rain += annual;
      land++;
      if (temperature.reduce((a, b) => a + b, 0) / 12 >= -5) bands[Math.min(4, Math.floor((annual / 100 + 4.5) / 5))]++;
    }
  }
  const shares = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const groups: Record<string, number> = {};
  for (const [koppen, count] of shares) groups[koppen[0]] = (groups[koppen[0]] ?? 0) + count / land;
  const entropy = -shares.reduce((sum, [, count]) => sum + (count / land) * Math.log(count / land), 0);
  const tropical: number[] = [];
  for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
    if (Math.abs(raster.lat[j]) > 15) continue;
    for (let i = raster.ox; i < raster.ox + raster.cols; i++) {
      const k = j * raster.nx + i;
      if (raster.land[k]) tropical.push(((result.january.rain[k] + result.july.rain[k]) / 2) * MOISTURE.scale * 100);
    }
  }
  tropical.sort((a, b) => a - b);
  if (tropical.length)
    out.push(
      `land within 15° of the equator, mm: ${[0.1, 0.25, 0.5, 0.75, 0.9, 0.99].map(q => tropical[Math.floor(q * (tropical.length - 1))].toFixed(0)).join(" ")}`
    );
  const thawed = bands.reduce((a, b) => a + b, 0);
  out.push(
    `moisture bands: ${bands.map(count => `${((count / thawed) * 100).toFixed(0)}%`).join(" ")}, frozen ${(100 - (thawed / land) * 100).toFixed(0)}%`
  );
  out.push(
    `mean land precipitation ${(rain / land).toFixed(0)} mm, effective classes ${Math.exp(entropy).toFixed(1)}\n` +
      `groups: ${Object.entries(groups)
        .map(([group, share]) => `${group} ${(share * 100).toFixed(0)}%`)
        .join(", ")}\n` +
      shares.map(([koppen, count]) => `${koppen} ${((count / land) * 100).toFixed(0)}%`).join(", ")
  );
}
