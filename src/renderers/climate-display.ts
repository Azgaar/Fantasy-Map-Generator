// What the climate displays show: the year, the Map's current date or a month; the biomes or the Köppen classes
import { BEAUFORT } from "@/data/beaufort";
import { Climate } from "@/model/physical/climate/climate";
import { KOPPEN_CLASSES, Koppen } from "@/model/physical/climate/koppen";
import { Winds } from "@/model/physical/climate/winds";
import { Dates } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import type { LegendItem } from "@/types/legend";
import { t } from "@/utils/i18n";

const NOTICEABLE = 1; // °C off its latitude from which a current is warm or cold, as its trails are coloured

class ClimateDisplayView {
  readonly koppenLegend = "Köppen classes"; // the legend box of the Köppen display
  preview: number | null = null; // a month, or 0 for the year, shown in place of the chosen one: looked at, never saved

  /** the month Temperature, Precipitation and Winds show, 0 for the year */
  getMonth(): number {
    const { mode } = options.app.climate;
    if (this.preview !== null || mode === "annual") return this.preview ?? 0;
    return mode === "date" ? options.map.lore.calendar.month : mode;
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

  /** the sea current at a Map point: warm or cold, and where it flows; empty where the water is still */
  getCurrent(x: number, y: number): string {
    const current = Climate.getCurrent(x, y);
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
