// The climate's data shapes, free of the model that works on them. See docs/prd/climate.md

/** the inputs saved in `options.map.climate` */
export interface Temperatures {
  equator: number;
  northPole: number;
  southPole: number;
}

export interface PrevailingWind {
  latitude: number;
  direction: number; // the angle the wind blows towards: 0 is north, 90 east
}

/** a point input the user placed on the Map */
export interface PlacedInput {
  x: number; // Map coordinates
  y: number;
  reach: number;
  span?: number; // its reach east and west, where that is not the same
  strength: number; // of a gyre -100..100, clockwise above zero; of a monsoon 0..100
  off?: boolean; // kept in its place, and left out of the climate
}

export interface Anomaly {
  x: number;
  y: number;
  reach: number;
  temperature: number; // °C
  precipitation: number; // mm a year
  off?: boolean; // kept in its place, and left out of the climate
}

/** everything placed on the Map */
export interface PlacedInputs {
  monsoons: PlacedInput[];
  gyres: PlacedInput[];
  anomalies: Anomaly[];
}

/** the Map the raster is laid over */
export interface Frame {
  width: number; // of the Map, in pixels
  height: number;
  spacing: number; // of the Grid
  latN: number; // latitude of the top edge
  latT: number; // degrees of latitude the Map spans
}

/** a regular grid of samples over the Map and a padding around it */
export interface Raster {
  nx: number; // samples in a row, padding included
  ny: number;
  ox: number; // padding samples before the Map
  oy: number;
  cols: number; // samples over the Map
  rows: number;
  stepX: number; // Map pixels per sample
  stepY: number;
  deg: number; // degrees per sample
  lat: Float32Array; // latitude of each row
  metres: Float32Array; // altitude, 0 over water
  land: Uint8Array;
  sea: Uint8Array; // water that carries currents: small lakes are neither land nor sea
  lakes: Uint8Array; // the giant lake a sample of the sea belongs to, counted from 1; 0 for the open sea and land
}

/** a wind or a current: its east and south components per raster sample */
export interface Flow {
  east: Float32Array;
  south: Float32Array;
}

export interface WindInputs {
  winds: PrevailingWind[];
  monsoons: PlacedInput[];
}

/** what the climate is solved with */
export interface ClimateInputs {
  temperature: Temperatures;
  winds: PrevailingWind[];
  monsoons: PlacedInput[] | null; // null: the ones the model places itself
  gyres: PlacedInput[] | null; // the same for the gyres
}

/** the climate of one date, per raster sample */
export interface ClimateFields {
  wind: Flow;
  sea: Float32Array; // sea temperature
  warmth: Float32Array; // °C the currents take the sea off its latitude's own
  air: Float32Array; // air temperature at sea level
  rain: Float32Array; // precipitation rate, model units
  humidity: Float32Array; // water in the air, against what it can hold
}

/** the storms of a season, per raster sample, which its mean wind leaves out */
export interface SeasonStorms {
  fronts: Float32Array; // m/s of the storms of the middle latitudes
  hurricanes: Float32Array; // m/s of the storms a warm sea raises
  speed: Float32Array; // m/s of the wind with both
}

export interface ClimateResult {
  raster: Raster;
  january: ClimateFields;
  july: ClimateFields;
  current: Flow; // of the gyres alone, the same on every date
  surface: Flow; // with the drift of the year's mean wind: the current that is shown for the year
  winds: PrevailingWind[]; // the winds, monsoons and gyres it was solved with
  monsoons: PlacedInput[];
  gyres: PlacedInput[];
}

/** the climate of one day of the year on the raster */
export interface ClimateOfDay {
  raster: Raster;
  wind: Flow;
  windSpeed: Float32Array; // m/s, storms included
  fronts: Float32Array; // m/s of the storms of the middle latitudes
  hurricanes: Float32Array; // m/s of the storms a warm sea raises
  current: Flow; // the surface one: the gyres of the year with the drift of the day's wind
  sea: Float32Array; // sea temperature, °C
  warmth: Float32Array; // °C the currents take the sea off its latitude's own
  air: Float32Array; // air temperature at sea level, °C
  rain: Float32Array; // precipitation, mm a year at that day's rate
  humidity: Float32Array; // water in the air, against what it can hold
}

/** what the climate owes to some placed inputs, per sample of a lattice over the Map, row by row from the top left */
export interface ClimateChange {
  cols: number;
  rows: number;
  stepX: number; // Map px between samples; the first one is half a step in
  stepY: number;
  land: Uint8Array;
  temperature: Float32Array; // °C
  precipitation: Float32Array; // mm a year
}
