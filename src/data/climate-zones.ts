import { t } from "@/utils/i18n";

interface ClimateZone {
  name: string;
  color: string;
  minTemperature: number; // °C, mean annual; the bands follow the biome matrix
}

// warmest first
export const CLIMATE_ZONES: ClimateZone[] = [
  { name: t("Tropical"), color: "#d7573b", minTemperature: 20 },
  { name: t("Subtropical"), color: "#efa648", minTemperature: 14 },
  { name: t("Temperate"), color: "#a7c060", minTemperature: 4 },
  { name: t("Boreal"), color: "#4f9a72", minTemperature: -2 },
  { name: t("Tundra"), color: "#8fc3cf", minTemperature: -5 },
  { name: t("Permafrost"), color: "#d6e4f0", minTemperature: -Infinity }
];

/** The zone of a temperature, as an index into CLIMATE_ZONES plus one: 0 stays free for "no zone" */
export const getClimateZone = (temperature: number): number =>
  CLIMATE_ZONES.findIndex(zone => temperature >= zone.minTemperature) + 1;
