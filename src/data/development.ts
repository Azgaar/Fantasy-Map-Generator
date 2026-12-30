import type { CultureType } from "@/data/culture-types";

export interface Era {
  level: number; // the level it begins at
  name: string;
  popfactor: number; // Scaling factor for population vs default 33
}

/** The eras, 1–100; 0 is no development, where nobody lives */
export const DEFAULT_ERAS: readonly Era[] = [
  { level: 1, name: "Paleolithic", popfactor: 0.005 },
  { level: 3, name: "Mesolithic", popfactor: 0.02 },
  { level: 6, name: "Neolithic", popfactor: 0.1 },
  { level: 9, name: "Copper Age", popfactor: 0.2 },
  { level: 12, name: "Bronze Age", popfactor: 0.4 },
  { level: 15, name: "Late Bronze Age", popfactor: 0.7 },
  { level: 18, name: "Iron Age", popfactor: 0.75 },
  { level: 21, name: "Classical Age", popfactor: 0.8 },
  { level: 24, name: "Late Antiquity", popfactor: 0.85 },
  { level: 27, name: "Early Middle Ages", popfactor: 0.9 },
  { level: 30, name: "High Middle Ages", popfactor: 0.95 },
  { level: 33, name: "Commercial Revolution", popfactor: 1.0 },
  { level: 36, name: "Late Middle Ages", popfactor: 1.2 },
  { level: 40, name: "Renaissance", popfactor: 1.4 },
  { level: 45, name: "Age of Discovery", popfactor: 1.6 },
  { level: 50, name: "Scientific Revolution", popfactor: 1.8 },
  { level: 60, name: "Enlightenment", popfactor: 2.0 },
  { level: 70, name: "Industrial Revolution", popfactor: 4.0 },
  { level: 80, name: "Machine Age", popfactor: 8.0 },
  { level: 90, name: "Space Age", popfactor: 16.0 },
  { level: 100, name: "Post-human", popfactor: 32.0 }
];

export const DEFAULT_DEVELOPMENT = 33; // a culture's level when none is set: Commercial Revolution
export const WILDLANDS_DEVELOPMENT = 3; // foragers

/** How a way of life adds to its culture's development */
export const CULTURE_TYPE_DEVELOPMENT: Record<CultureType, number> = {
  Generic: 0,
  River: 2,
  Naval: 3,
  Lake: 1,
  Highland: -2,
  Nomadic: -3,
  Hunting: -4
};
