// What the climate displays show: the year, the Map's current date or a month; the biomes or the Köppen classes
import { blur2 } from "d3";
import { BEAUFORT } from "@/data/beaufort";
import { Climate } from "@/model/physical/climate/climate";
import { KOPPEN_CLASSES, Koppen } from "@/model/physical/climate/koppen";
import { STORMS } from "@/model/physical/climate/parameters";
import { ClimateRaster } from "@/model/physical/climate/raster";
import { Winds } from "@/model/physical/climate/winds";
import { Dates } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import type { Raster } from "@/types/climate";
import type { LegendItem } from "@/types/legend";
import { t } from "@/utils/i18n";

/** m/s of storms from which the Winds shading and the tooltip tell of them: 0.6 of the most a season has */
export const STORMY = { fronts: 0.6 * STORMS.fronts * STORMS.sharpest, hurricanes: 0.6 * STORMS.hurricanes };
export const CALM = 0.5; // 2 less the wind force, from which a sea is calm: force 1.5, which reads as 1
const SMOOTH = 1; // raster samples the sea is blurred over, enough to reach the coast

const NOTICEABLE = 1; // °C off its latitude from which a current is warm or cold, as its trails are coloured

class ClimateDisplayView {
  readonly koppenLegend = "Köppen classes"; // the legend box of the Köppen display
  preview: number | null = null; // a month, or 0 for the year, shown in place of the chosen one: looked at, never saved
  private calm: { of: Float32Array; calm: Float32Array } | null = null; // the calm of the sea, and the wind speeds it was told from

  /** the month Temperature, Precipitation and Winds show, 0 for the year */
  getMonth(): number {
    const { mode } = options.app.climate;
    if (this.preview !== null || mode === "annual") return this.preview ?? 0;
    return mode === "date" ? options.map.lore.calendar.month : mode;
  }

  /** what they show, worded for a tooltip: "Year", "July", or "15 July" for the current date */
  getPeriod(): string {
    const month = this.getMonth();
    if (!month) return t("Year");
    const isDate = this.preview === null && options.app.climate.mode === "date";
    return `${isDate ? `${options.map.lore.calendar.day} ` : ""}${Dates.monthName(month)}`;
  }

  /** the day of the year they show: the current date, or the middle of the month; null for the year */
  getDay(): number | null {
    if (this.preview === null && options.app.climate.mode === "date") return Lore.getDay();
    const month = this.getMonth();
    return month ? Dates.dayOfYear(Dates.write({ year: 0, month, day: 15 })) : null;
  }

  /** Biomes show the Köppen class of each cell */
  isKoppenShown(): boolean {
    return options.app.biomes.mode === "koppen";
  }

  /** temperature, °C, and precipitation, in the stored unit of 100 mm a year, of every grid cell */
  getClimate(): { temp: Int8Array; prec: Uint8Array | Float32Array } {
    const day = this.getDay();
    if (day === null) return grid.cells;
    const { temp, prec } = Climate.getDay(day);
    return { temp: Int8Array.from(temp, Math.round), prec: prec.map(mm => (mm * 12) / 100) };
  }

  /** the same of one grid cell */
  getCell(cell: number): { temp: number; prec: number } {
    const day = this.getDay();
    if (day === null) return { temp: grid.cells.temp[cell], prec: grid.cells.prec[cell] };
    const { temp, prec } = Climate.getDay(day);
    return { temp: Math.round(temp[cell]), prec: (prec[cell] * 12) / 100 };
  }

  /** the wind at a Map point: where it comes from and how hard it blows */
  getWind(x: number, y: number, day = this.getDay()): string {
    const { direction, force } = Climate.getWind(x, y, day);
    const strength = t("force {{force}}, {{name}}", { force, name: BEAUFORT[force] });
    return direction === null ? strength : `${Winds.getCompass(direction)}, ${strength}`;
  }

  /** what the Winds shading marks at a Map point, in a pack cell: storms, hurricanes, a calm sea */
  getWindZones(x: number, y: number, cell: number, day = this.getDay()): string[] {
    const { raster, fronts, hurricanes } = Climate.at(day);
    const at = (field: ArrayLike<number>) => ClimateRaster.sample(field, raster, x, y);
    const water = pack.features[pack.cells.f[cell]]?.type;
    const isSea = water === "ocean" || (water === "lake" && at(raster.lakes) > 0.5); // a giant lake has currents and calms
    const onMap = { ...raster, nx: raster.cols, ny: raster.rows, ox: 0, oy: 0 };
    return [
      at(fronts) >= STORMY.fronts && t("Storms"),
      at(hurricanes) >= STORMY.hurricanes && t("Hurricanes"),
      isSea && ClimateRaster.sample(this.getCalm(day), onMap, x, y) >= CALM && t("Calms")
    ].filter(zone => !!zone) as string[];
  }

  /** how calm the sea is, per sample of the Map's part of the raster: 2 less the wind force over the sea alone, 0 far from it */
  getCalm(day = this.getDay()): Float32Array {
    const { raster, windSpeed } = Climate.at(day);
    if (this.calm?.of !== windSpeed) {
      const calm = this.overSea(raster, windSpeed.map(Winds.getForce)).map(force => (force ? 2 - force : 0));
      this.calm = { of: windSpeed, calm };
    }
    return this.calm.calm;
  }

  /** a field over the Map's part of the raster, blurred over the sea alone: it runs on under the coast, where a mask cuts it */
  overSea(raster: Raster, field: Float32Array): Float32Array {
    const { nx, ox, oy, cols, rows } = raster;
    const values = new Float32Array(cols * rows);
    const sea = new Float32Array(cols * rows);
    for (let j = 0, n = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, n++) {
        const k = (j + oy) * nx + i + ox;
        sea[n] = raster.sea[k];
        values[n] = raster.sea[k] ? field[k] : 0;
      }
    }
    blur2({ data: values, width: cols, height: rows }, SMOOTH);
    blur2({ data: sea, width: cols, height: rows }, SMOOTH);
    return values.map((sum, n) => (sea[n] > 0.01 ? sum / sea[n] : 0));
  }

  /** the sea current at a Map point: warm or cold, and where it flows; empty where the water is still */
  getCurrent(x: number, y: number, day = this.getDay()): string {
    const current = Climate.getCurrent(x, y, day);
    if (!current) return "";
    const direction = Winds.getCompass(current.direction + 180); // named by where it goes, unlike a wind
    if (current.warmth > NOTICEABLE) return t("Warm current, flowing {{direction}}", { direction });
    if (current.warmth < -NOTICEABLE) return t("Cold current, flowing {{direction}}", { direction });
    return t("Current, flowing {{direction}}", { direction });
  }

  /** the Köppen classes the Map has, largest first */
  getKoppenLegend(): LegendItem[] {
    return Koppen.getClasses().map(code => {
      const { color, name } = KOPPEN_CLASSES[code];
      return [code, color, `${code}: ${name}`];
    });
  }
}

export const ClimateDisplay = new ClimateDisplayView();
