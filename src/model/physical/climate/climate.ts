// The climate of the Map: a pure function of heights and of the inputs in `options.map.climate`.
// Only the annual baseline is stored, in `grid.cells.temp` and `grid.cells.prec`; winds, currents and
// the climate of a date are derived when asked. See docs/prd/climate.md

import { least } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { Pins } from "@/model/options/pins";
import { Dates, MIDSUMMER, YEAR_DAYS } from "@/model/story/dates";
import { heightToMeters } from "@/model/units";
import type {
  Anomaly,
  ClimateChange,
  ClimateInputs,
  ClimateOfDay,
  ClimateResult,
  PlacedInput,
  PlacedInputs,
  PrevailingWind,
  Raster,
  SeasonStorms
} from "@/types/climate";
import { minmax, rn } from "@/utils/number-utils";
import { gauss } from "@/utils/probability-utils";
import { Currents } from "./currents";
import { Heat } from "./heat";
import { Moisture } from "./moisture";
import { DAILY_RANGE, MOISTURE, PLANET } from "./parameters";
import { ClimateRaster } from "./raster";
import { Storms } from "./storms";
import { DEFAULT_WINDS, Winds } from "./winds";

const MID_MONTH = Array.from({ length: 12 }, (_, month) => Dates.midMonth(month + 1));
const MAX_ROLL = { world: 10, region: 30, shift: 5 }; // degrees a new Map turns and moves its winds
const STEADY = 0.05; // of the prevailing wind: a mean wind slower than this has no direction
const STILL = 0.01; // of the fastest current of a strong gyre: slower water has no current to tell of
const KEPT_CHANGES = 60; // solves kept, the Map's part of each, to tell what placed inputs change

type WindOfDay = Pick<ClimateOfDay, "wind" | "windSpeed" | "fronts" | "hurricanes" | "current">;
type PlacedKind = "monsoons" | "gyres";
type Placed = Record<PlacedKind, PlacedInput[]>;

/** the air and the rain of January and July over the Map */
interface Extremes {
  air: [Float32Array, Float32Array];
  rain: [Float32Array, Float32Array];
}

class ClimateModule {
  private result: ClimateResult | null = null;
  private resultKey: unknown[] = [];
  private swings: { swing: Float32Array; january: Float32Array; july: Float32Array } | null = null;
  private storms: SeasonStorms[] | null = null; // of January and July
  private day: { day: number | null; climate: ClimateOfDay } | null = null;
  private wind: { day: number; solved: WindOfDay } | null = null; // the last day solved
  private cells: { day: number; temp: Float32Array; prec: Float32Array } | null = null; // the last day asked for
  private changes: { key: unknown[]; solved: Map<string, Extremes> } | null = null;
  private placed: { raster: Raster; key: string; own: Placed; all: Placed } | null = null;
  private held = false; // the Map keeps the climate it was generated with while its inputs are edited
  private readonly midMonths = MID_MONTH.map(day => this.getPhase(day));

  /** write the annual temperature and precipitation of every grid cell */
  generate(): void {
    const result = this.solveHeights(grid.cells.h);
    this.keep(result);
    const { temp, prec } = this.getBaseline(result, grid.cells.h);
    grid.cells.temp = temp;
    grid.cells.prec = prec;
  }

  /** the baseline the given heights would get: the grid and the random sequence stay untouched */
  compute(heights: ArrayLike<number>, coarse = false): { temp: Int8Array; prec: Uint8Array } {
    return this.getBaseline(this.solveHeights(heights, coarse), heights);
  }

  /** the chain: one pure function from heights and inputs to the climate of the two extremes of the year */
  solve(raster: Raster, inputs: ClimateInputs): ClimateResult {
    const inland = Heat.getInland(raster);
    const monsoons = inputs.monsoons ?? Winds.getOwnMonsoons(raster, inland);
    const gyres = inputs.gyres ?? Currents.getOwnGyres(raster, inputs.winds);
    const current = Currents.solve(raster, gyres);
    const heating = Currents.getHeating(raster, gyres, current);

    const [january, july] = [-1, 1].map(phase => {
      const baseline = Heat.getBaseline(raster, inputs.temperature, phase, inland);
      // the wind at the ground, before it goes round what it climbs, lifts the air
      const blowing = { winds: inputs.winds, monsoons };
      const { wind: aloft, meeting, replaced } = Winds.solve(raster, blowing, phase, inland);
      const wind = Winds.getSurface(raster, aloft);
      const lifting = Winds.getSurface(raster, meeting);
      const converging = Winds.getRising(raster, blowing, phase, inland, lifting, replaced);
      const sea = Currents.getSeaTemperature(raster, baseline, current, wind, heating);
      // after the currents: the heat of an enclosed sea is its own, not brought by a current
      const enclosed = Heat.getEnclosed(raster, phase);
      const warmth = new Float32Array(sea.length);
      for (let k = 0; k < sea.length; k++) {
        sea[k] += enclosed[k];
        baseline[k] += enclosed[k];
        if (raster.sea[k]) warmth[k] = sea[k] - baseline[k];
      }
      const air = Heat.getAir(raster, baseline, sea, Winds.getCarrying(raster, inputs.winds, phase, aloft));
      return {
        wind,
        sea,
        air,
        warmth,
        ...Moisture.getPrecipitation(raster, air, sea, wind, lifting, converging, warmth, phase)
      };
    });

    const surface = Currents.getSurface(raster, current, [january.wind, july.wind]);
    return { raster, january, july, current, surface, winds: inputs.winds, monsoons, gyres };
  }

  /** 1 on the warmest day of the north, 15 July, and -1 half a year from it */
  getPhase(day: number): number {
    return Math.cos((2 * Math.PI * (day - MIDSUMMER)) / YEAR_DAYS);
  }

  /** winds, currents, temperature and precipitation of a day of the year, counted from 0; null is the mean of the year */
  at(day: number | null): ClimateOfDay {
    const result = this.derive();
    if (this.day?.day === day) return this.day.climate;

    const { raster, january, july, surface } = result;
    const share = day === null ? 0.5 : (1 + this.getPhase(day)) / 2;
    const [winterStorms, summerStorms] = this.getSeasonStorms();
    const blend = (winter: Float32Array, summer: Float32Array) => {
      const mixed = new Float32Array(winter.length);
      for (let k = 0; k < mixed.length; k++) mixed[k] = winter[k] + (summer[k] - winter[k]) * share;
      return mixed;
    };

    const climate = {
      raster,
      wind: { east: blend(january.wind.east, july.wind.east), south: blend(january.wind.south, july.wind.south) },
      // of the extremes: a monsoon that turns round is no calm in the mean of its year
      windSpeed: blend(winterStorms.speed, summerStorms.speed),
      fronts: blend(winterStorms.fronts, summerStorms.fronts),
      hurricanes: blend(winterStorms.hurricanes, summerStorms.hurricanes),
      current: surface,
      ...(day !== null && this.getWindOf(day, blend(january.air, july.air), blend(january.sea, july.sea))),
      warmth: blend(january.warmth, july.warmth),
      humidity: blend(january.humidity, july.humidity)
    };
    this.day = { day, climate };
    return climate;
  }

  /** the wind of a day, solved for it: its belts and monsoons stand between those of January and July, which no mix of the two shows */
  private getWindOf(day: number, air: Float32Array, sea: Float32Array): WindOfDay {
    if (this.wind?.day === day) return this.wind.solved; // the year and the day are asked for in turn
    const { raster, winds, monsoons, current: gyres } = this.derive();
    const phase = this.getPhase(day);
    const wind = Winds.getSurface(raster, Winds.solve(raster, { winds, monsoons }, phase, Heat.getInland(raster)).wind);
    const { speed, fronts, hurricanes } = Storms.solve(raster, { wind, air, sea }, phase);
    const current = Currents.getSurface(raster, gyres, [wind]); // the gyres keep to the year, the drift follows the day's wind
    this.wind = { day, solved: { wind, windSpeed: speed, fronts, hurricanes, current } };
    return this.wind.solved;
  }

  /** the wind at a Map point on a day of the year, or its mean for null: the angle it blows towards, null if from everywhere, and its Beaufort force */
  getWind(x: number, y: number, day: number | null): { direction: number | null; force: number } {
    const { raster, wind, windSpeed } = this.at(day);
    const at = (field: Float32Array) => ClimateRaster.sample(field, raster, x, y);
    const [east, south] = [at(wind.east), at(wind.south)];
    const direction = Math.hypot(east, south) < STEADY ? null : (Math.atan2(east, -south) * 180) / Math.PI;
    return { direction, force: Math.round(Winds.getForce(at(windSpeed))) };
  }

  /** m/s of the storms at a Map point in the season that has the most of them */
  getStorms(x: number, y: number): { fronts: number; hurricanes: number } {
    const { raster } = this.derive();
    const worst = (kind: "fronts" | "hurricanes") =>
      Math.max(...this.getSeasonStorms().map(storms => ClimateRaster.sample(storms[kind], raster, x, y)));
    return { fronts: worst("fronts"), hurricanes: worst("hurricanes") };
  }

  /** the sea current at a Map point on a day of the year, or the year's for null: the angle it flows towards and the °C it takes the water off its latitude's own over the year; null where the water is still */
  getCurrent(x: number, y: number, day: number | null = null): { direction: number; warmth: number } | null {
    const { raster, january, july } = this.derive();
    const { current } = this.at(day);
    const at = (field: Float32Array) => ClimateRaster.sample(field, raster, x, y);
    const [east, south] = [at(current.east), at(current.south)];
    if (Math.hypot(east, south) < STILL) return null;
    const direction = (Math.atan2(east, -south) * 180) / Math.PI;
    return { direction, warmth: (at(january.warmth) + at(july.warmth)) / 2 };
  }

  /** temperature, °C, and precipitation, mm of the month, of every grid cell on a day of the year */
  getDay(day: number): { temp: Float32Array; prec: Float32Array } {
    const { swing, january, july } = this.getSwings();
    if (this.cells?.day === day) return this.cells; // the map tooltip asks on every move

    const phase = this.getPhase(day);
    const temp = new Float32Array(swing.length);
    const prec = new Float32Array(swing.length);
    for (let cell = 0; cell < swing.length; cell++) {
      temp[cell] = grid.cells.temp[cell] + phase * swing[cell];
      prec[cell] = (grid.cells.prec[cell] * 100 * this.getShare(january[cell], july[cell], phase)) / 12;
    }
    this.cells = { day, temp, prec };
    return this.cells;
  }

  /** the twelve monthly temperatures, °C, and precipitations, mm, of a grid cell */
  getMonths(cell: number): { temperature: number[]; precipitation: number[] } {
    return this.getMonthsReader()(cell);
  }

  /** the same for many grid cells: the climate is checked against its inputs once, not for every cell */
  getMonthsReader(): (cell: number) => { temperature: number[]; precipitation: number[] } {
    const { swing, january, july } = this.getSwings();
    return cell => ({
      temperature: this.midMonths.map(phase => grid.cells.temp[cell] + phase * swing[cell]),
      precipitation: this.midMonths.map(
        phase => (grid.cells.prec[cell] * 100 * this.getShare(january[cell], july[cell], phase)) / 12
      )
    });
  }

  /** °C between the average night and day of each month at a grid cell: wide under a dry sky, a high sun and thin air */
  getDailyRanges(cell: number): number[] {
    const { latN, latT } = options.map.geography.coordinates;
    const latitude = latN - (grid.points[cell][1] / options.map.graph.height) * latT;
    const altitude = this.getAltitude(grid.cells.h[cell]) / 1000;
    const { least, dry, wet, sun, sunShift, thinAir } = DAILY_RANGE;
    return this.getMonths(cell).precipitation.map((rain, month) => {
      const fromZenith = latitude - sunShift * this.getPhase(MID_MONTH[month]);
      const sunHeight = Math.max(0, Math.cos((fromZenith * Math.PI) / 180));
      return least + dry * Math.exp(-rain / wet) + sun * sunHeight + thinAir * altitude;
    });
  }

  /** Set the mean annual sea-level temperatures, in °C, at the equator and the poles */
  setTemperature(equator: number, northPole: number, southPole: number): void {
    if (![equator, northPole, southPole].every(Number.isFinite)) throw new Error("The temperatures must be numbers");
    options.map.climate.temperature = { equator, northPole, southPole };
  }

  /** Set the precipitation of the whole map, in percent: 100 is about Earth's, new maps mostly have 150-200 */
  setPrecipitation(percent: number): void {
    if (!Number.isFinite(percent) || percent < 0) throw new Error("The precipitation must be a non-negative number");
    options.map.climate.precipitation = percent;
  }

  /** Replace the prevailing winds, at least one: each blows around its latitude, -90 to 90, towards its direction in degrees, 0 north and 90 east */
  setWinds(winds: PrevailingWind[]): void {
    if (!winds.length) throw new Error("At least one prevailing wind is required");
    if (winds.some(({ latitude }) => !(latitude >= -90 && latitude <= 90))) throw new Error("Latitude is out of range");
    options.map.climate.winds = winds
      .map(({ latitude, direction }) => ({ latitude: rn(latitude, 1), direction: ((rn(direction) % 360) + 360) % 360 }))
      .sort((a, b) => b.latitude - a.latitude);
  }

  /** Put Earth's six prevailing winds back */
  restoreWinds(): void {
    this.setWinds(DEFAULT_WINDS);
  }

  /** a new Map turns Earth's winds gently, further the less of the planet it shows; pinned winds are kept */
  rollWinds(): void {
    if (!Pins.rolls("winds")) {
      this.setWinds(Pins.valueOr("winds", DEFAULT_WINDS));
      return;
    }

    const region = 1 - minmax((options.map.geography.mapSize - 15) / 85, 0, 1); // 0 for a whole world
    const turn = MAX_ROLL.world + (MAX_ROLL.region - MAX_ROLL.world) * region;
    const shift = gauss(0, MAX_ROLL.shift / 2, -MAX_ROLL.shift, MAX_ROLL.shift, 1);
    this.setWinds(
      DEFAULT_WINDS.map(({ latitude, direction }) => ({
        latitude: minmax(latitude + shift, -90, 90),
        direction: direction + gauss(0, turn / 2, -turn, turn, 0)
      }))
    );
  }

  /** the monsoons of the Map: the ones the model places itself, each marked by `replaces`, the user's in place of those they changed, then the ones the user added */
  getMonsoons(): PlacedInput[] {
    return this.getPlaced().all.monsoons;
  }

  /** the same for the gyres */
  getGyres(): PlacedInput[] {
    return this.getPlaced().all.gyres;
  }

  /** Replace the monsoons, so pass the ones of `getMonsoons()` to keep: one the model placed stays the model's until changed, and comes back when left out; to drop it, pass it with `off` */
  setMonsoons(monsoons: PlacedInput[]): void {
    this.setPlaced("monsoons", monsoons, 0);
  }

  /** The same for the gyres; a negative strength turns one counter-clockwise */
  setGyres(gyres: PlacedInput[]): void {
    this.setPlaced("gyres", gyres, -100);
  }

  /** whether any monsoon, or gyre, is the user's: changed or added */
  isPlacedChanged(kind: PlacedKind): boolean {
    return options.map.climate[kind] !== null;
  }

  /** back to the monsoons, or gyres, the model places itself, which follow the heightmap, the winds and the globe */
  restorePlaced(kind: PlacedKind): void {
    options.map.climate[kind] = null;
  }

  /**
   * what the climate owes to some placed inputs: how it changes from `without` to `placed`, on a day of the year
   * or over the whole of it
   */
  getChange(placed: PlacedInputs, without: PlacedInputs, day: number | null): ClimateChange {
    const [now, before] = [this.solvePlaced(placed), this.solvePlaced(without)];
    const { raster } = this.derive();
    const { nx, ox, oy, cols, rows, stepX, stepY } = raster;
    const share = day === null ? 0.5 : (1 + this.getPhase(day)) / 2;
    const mm = this.getRainScale() * 100;
    const added = (anomalies: Anomaly[], x: number, y: number, value: "temperature" | "precipitation") =>
      anomalies.reduce(
        (sum, anomaly) =>
          anomaly.off
            ? sum
            : sum + anomaly[value] * ClimateRaster.bump(Math.hypot(x - anomaly.x, y - anomaly.y) / anomaly.reach),
        0
      );

    const land = new Uint8Array(cols * rows);
    const temperature = new Float32Array(cols * rows);
    const precipitation = new Float32Array(cols * rows);
    for (let j = 0, n = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, n++) {
        const [x, y] = [(i + 0.5) * stepX, (j + 0.5) * stepY];
        const of = ([january, july]: Float32Array[]) => january[n] + (july[n] - january[n]) * share;
        land[n] = raster.land[(oy + j) * nx + ox + i];
        temperature[n] =
          of(now.air) -
          of(before.air) +
          added(placed.anomalies, x, y, "temperature") -
          added(without.anomalies, x, y, "temperature");
        precipitation[n] =
          (of(now.rain) - of(before.rain)) * mm +
          added(placed.anomalies, x, y, "precipitation") -
          added(without.anomalies, x, y, "precipitation");
      }
    }
    return { cols, rows, stepX, stepY, land, temperature, precipitation };
  }

  /** while on, the Map keeps the climate last generated whatever its inputs become; `generate()` brings it up to date */
  hold(on: boolean): void {
    this.held = on;
  }

  /** drop the climate kept: its inputs and the grid were written as data, not generated */
  forget(): void {
    this.result = null;
    this.swings = this.storms = this.day = this.cells = null;
  }

  /** drop the solves kept to tell what placed inputs change */
  forgetChanges(): void {
    this.changes = null;
  }

  /** Replace the local anomalies, so pass the ones to keep too: each adds its °C and mm of rain a year at a map point, fading to nothing at its reach in map units */
  setAnomalies(anomalies: Anomaly[]): void {
    options.map.climate.anomalies = anomalies.map(({ x, y, reach, temperature, precipitation, off }) => {
      if (![x, y, reach, temperature, precipitation].every(Number.isFinite)) throw new Error("Anomaly is not a number");
      if (reach <= 0) throw new Error("Reach must be positive");
      return {
        x: rn(x, 1),
        y: rn(y, 1),
        reach: rn(reach, 1),
        temperature: rn(temperature, 1),
        precipitation: rn(precipitation),
        ...(off && { off: true })
      };
    });
  }

  /** the placed inputs follow the Map when it is resampled: moved, resized and, by a quarter turn, as tall as they were wide */
  movePlaced(projection: (x: number, y: number) => [number, number]): void {
    const { climate } = options.map;
    const at = (x: number, y: number) => projection(x, y).map(value => rn(value, 1)) as [number, number];
    const [east, south] = projection(1, 0).map((value, axis) => value - projection(0, 0)[axis]);
    const scale = Math.hypot(east, south);
    const turned = Math.abs(south) > Math.abs(east);

    const move = <T extends { x: number; y: number; reach: number }>(input: T): T => {
      const [x, y] = at(input.x, input.y);
      return { ...input, x, y, reach: rn(input.reach * scale, 1) };
    };
    const shape = ({ span, replaces, ...input }: PlacedInput): PlacedInput => {
      const [tall, wide] = turned ? [span ?? input.reach, input.reach] : [input.reach, span ?? input.reach];
      return {
        ...move(input),
        reach: rn(tall * scale, 1),
        ...(wide !== tall && { span: rn(wide * scale, 1) }),
        ...(replaces && { replaces: at(...replaces) })
      };
    };
    climate.monsoons &&= climate.monsoons.map(shape);
    climate.gyres &&= climate.gyres.map(shape);
    climate.anomalies = climate.anomalies.map(move);
  }

  /** annual precipitation of a raster sample to the stored unit of 100 mm, at the Map's precipitation percent */
  private getRainScale(): number {
    return (MOISTURE.scale * options.map.climate.precipitation) / 100;
  }

  /** share of the year's precipitation rate a day has, against the mean of the two extremes */
  private getShare(january: number, july: number, phase: number): number {
    const mean = (january + july) / 2;
    return mean > 0 ? 1 + (phase * (july - january)) / 2 / mean : 1; // nothing to take a share of: spread evenly
  }

  /** only the user's are saved: one the model placed and nobody changed is left to the model */
  private setPlaced(kind: PlacedKind, inputs: PlacedInput[], weakest: number): void {
    const own = this.getPlaced().own[kind];
    const isOwn = (input: PlacedInput) =>
      own.some(one => one.x === input.replaces?.[0] && one.y === input.replaces[1] && isSame(one, input));
    const users = inputs.map(input => this.checkPlaced(input, weakest)).filter(input => !isOwn(input));
    options.map.climate[kind] = users.length ? users : null;
  }

  private checkPlaced({ x, y, reach, span, strength, off, replaces }: PlacedInput, weakest: number): PlacedInput {
    if (![x, y, reach, strength].every(Number.isFinite)) throw new Error("Input is not a number");
    if (reach <= 0) throw new Error("Reach must be positive");
    const wider = span !== undefined && span > 0 && rn(span, 1) !== rn(reach, 1);
    const stands = replaces?.length === 2 && replaces.every(Number.isFinite);
    return {
      x: rn(x, 1),
      y: rn(y, 1),
      reach: rn(reach, 1),
      ...(wider && { span: rn(span, 1) }),
      strength: minmax(rn(strength), weakest, 100),
      ...(off && { off: true }),
      ...(stands && { replaces: [replaces[0], replaces[1]] })
    };
  }

  /** the monsoons and gyres of the Map, and the ones among them the model places itself */
  private getPlaced(): { own: Placed; all: Placed } {
    const { raster } = this.derive();
    const { winds, monsoons, gyres } = options.map.climate;
    const key = JSON.stringify([winds, monsoons, gyres]);
    if (this.placed?.raster !== raster || this.placed.key !== key) this.placed = { raster, key, ...this.place(raster) };
    return this.placed;
  }

  private place(raster: Raster): { own: Placed; all: Placed } {
    const { winds, monsoons, gyres } = options.map.climate;
    const own = {
      monsoons: Winds.getOwnMonsoons(raster, Heat.getInland(raster)),
      gyres: Currents.getOwnGyres(raster, winds)
    };
    return { own, all: { monsoons: merge(own.monsoons, monsoons ?? []), gyres: merge(own.gyres, gyres ?? []) } };
  }

  private getRaster(heights: ArrayLike<number>, coarse: boolean): Raster {
    const { width, height } = options.map.graph;
    const { latN, latT } = options.map.geography.coordinates;
    const frame = { width, height, spacing: grid.spacing, latN, latT };
    return ClimateRaster.build(frame, (x, y) => this.getAltitude(heights[Grid.findCell(x, y)]), coarse);
  }

  private solveHeights(heights: ArrayLike<number>, coarse = false): ClimateResult {
    const { temperature, winds } = options.map.climate;
    const raster = this.getRaster(heights, coarse);
    const { monsoons, gyres } = this.place(raster).all;
    return this.solve(raster, { temperature, winds, monsoons: monsoons.filter(isOn), gyres: gyres.filter(isOn) });
  }

  /** the Map's part of the climate of other placed inputs than the Map's: kept, to tell what each of them changes */
  private solvePlaced({ monsoons, gyres }: PlacedInputs): Extremes {
    const current = this.derive();
    const { temperature, winds } = options.map.climate;
    const inputs = { temperature, winds, monsoons: monsoons.filter(isOn), gyres: gyres.filter(isOn) };
    const id = JSON.stringify([inputs.monsoons, inputs.gyres]);

    const key = [grid, grid.cells.h, JSON.stringify([temperature, winds]), current.raster];
    if (!this.changes || key.some((part, index) => part !== this.changes?.key[index])) {
      this.changes = { key, solved: new Map() };
    }
    const { solved } = this.changes;
    const kept = solved.get(id);
    if (kept) return kept;

    if (solved.size >= KEPT_CHANGES) solved.clear();
    const same = this.isKept() && id === JSON.stringify([current.monsoons, current.gyres]);
    const { raster, january, july } = same ? current : this.solve(current.raster, inputs);
    const { nx, ox, oy, cols, rows } = raster;
    const onMap = (field: Float32Array) => {
      const part = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) part.set(field.subarray((oy + j) * nx + ox, (oy + j) * nx + ox + cols), j * cols);
      return part;
    };
    const extremes: Extremes = {
      air: [onMap(january.air), onMap(july.air)],
      rain: [onMap(january.rain), onMap(july.rain)]
    };
    solved.set(id, extremes);
    return extremes;
  }

  /** the unsaved part of the climate, derived once from the saved inputs and kept until one of them changes */
  private derive(): ClimateResult {
    if (this.result && (this.isKept() || (this.held && this.isSameMap()))) return this.result;
    const result = this.solveHeights(grid.cells.h);
    this.keep(result);
    return result;
  }

  private getKey(): unknown[] {
    const { climate, geography, units } = options.map;
    const { temperature, winds, monsoons, gyres } = climate;
    const inputs = JSON.stringify([temperature, winds, monsoons, gyres, geography.coordinates, units.height.exponent]);
    return [grid, grid.cells.h, inputs];
  }

  /** the kept climate is of this grid and heightmap: one held is never another Map's */
  private isSameMap(): boolean {
    return this.resultKey[0] === grid && this.resultKey[1] === grid.cells.h;
  }

  private isKept(): boolean {
    return this.getKey().every((part, index) => part === this.resultKey[index]);
  }

  private keep(result: ClimateResult): void {
    this.result = result;
    this.resultKey = this.getKey();
    this.swings = null;
    this.storms = null;
    this.day = null;
    this.wind = null;
    this.cells = null;
  }

  private getSeasonStorms(): SeasonStorms[] {
    const { raster, january, july } = this.derive();
    this.storms ??= [Storms.solve(raster, january, -1), Storms.solve(raster, july, 1)];
    return this.storms;
  }

  /** the model's swing of every grid cell: what moves the saved baseline to a date */
  private getSwings() {
    const result = this.derive();
    if (this.swings) return this.swings;

    const { raster, january, july } = result;
    const at = (field: Float32Array, x: number, y: number) => ClimateRaster.sample(field, raster, x, y);
    const size = grid.points.length;
    const swings = { swing: new Float32Array(size), january: new Float32Array(size), july: new Float32Array(size) };
    for (let cell = 0; cell < size; cell++) {
      const [x, y] = grid.points[cell];
      swings.swing[cell] = (at(july.air, x, y) - at(january.air, x, y)) / 2;
      swings.january[cell] = at(january.rain, x, y);
      swings.july[cell] = at(july.rain, x, y);
    }
    this.swings = swings;
    return swings;
  }

  /** metres above the sea of a height */
  private getAltitude(height: number): number {
    return Math.max(heightToMeters(height), 0);
  }

  /** the annual mean of the two extremes per grid cell, with altitude and the user's anomalies */
  private getBaseline(result: ClimateResult, heights: ArrayLike<number>) {
    const { raster, january, july } = result;
    const size = grid.points.length;
    const temp = new Int8Array(size);
    const prec = new Uint8Array(size);
    const rainScale = this.getRainScale();
    const { anomalies } = options.map.climate;
    const at = (field: Float32Array, x: number, y: number) => ClimateRaster.sample(field, raster, x, y);

    for (let cell = 0; cell < size; cell++) {
      const [x, y] = grid.points[cell];
      const seaLevel = (at(january.air, x, y) + at(july.air, x, y)) / 2;
      let temperature = seaLevel - (this.getAltitude(heights[cell]) / 1000) * PLANET.lapseRate;
      let precipitation = ((at(january.rain, x, y) + at(july.rain, x, y)) / 2) * rainScale;

      for (const anomaly of anomalies) {
        if (anomaly.off) continue;
        const share = ClimateRaster.bump(Math.hypot(x - anomaly.x, y - anomaly.y) / anomaly.reach);
        if (!share) continue;
        temperature += anomaly.temperature * share;
        precipitation += (anomaly.precipitation / 100) * share;
      }

      temp[cell] = minmax(Math.round(temperature), -128, 127);
      prec[cell] = minmax(Math.floor(precipitation), 0, 255); // 0 is a desert: under 100 mm a year
    }
    return { temp, prec };
  }
}

export const Climate = new ClimateModule();

function isOn(input: { off?: boolean }): boolean {
  return !input.off;
}

function isSame(a: PlacedInput, b: PlacedInput): boolean {
  const same = a.x === b.x && a.y === b.y && a.reach === b.reach && (a.span ?? a.reach) === (b.span ?? b.reach);
  return same && a.strength === b.strength && !a.off === !b.off;
}

/** the model's own, the user's in place of the ones they stand for, then what the user added */
function merge(own: PlacedInput[], users: PlacedInput[]): PlacedInput[] {
  const changed = new Map<PlacedInput, PlacedInput>(); // the model's and the user's that stands for it
  for (const user of users) {
    if (!user.replaces) continue;
    const [x, y] = user.replaces;
    const covers = (one: PlacedInput) =>
      !changed.has(one) && Math.abs(one.x - x) <= (one.span ?? one.reach) && Math.abs(one.y - y) <= one.reach;
    const nearest = least(own.filter(covers), one => Math.hypot(one.x - x, one.y - y));
    if (nearest) changed.set(nearest, user);
  }
  const standing = new Set(changed.values());
  return [
    ...own.map((one): PlacedInput => changed.get(one) ?? { ...one, replaces: [one.x, one.y] }),
    ...users.filter(user => !standing.has(user))
  ];
}
