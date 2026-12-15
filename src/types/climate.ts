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
  strength: number; // -100..100
  off?: boolean; // kept in its place, and left out of the climate
}

/** a high (positive strength) or a low */
export interface PressureCentre extends PlacedInput {
  seasonal?: boolean; // the strength is the summer's, and the winter has the opposite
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
  pressure: PressureCentre[];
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
  pressure: PressureCentre[];
}

/** what the climate is solved with */
export interface ClimateInputs {
  temperature: Temperatures;
  winds: PrevailingWind[];
  pressure: PressureCentre[] | null; // null: the centres the model places itself
  gyres: PlacedInput[] | null; // the same for the gyres
}

/** the climate of one date, per raster sample */
interface ClimateFields {
  wind: Flow;
  sea: Float32Array; // sea temperature
  warmth: Float32Array; // °C the currents take the sea off its latitude's own
  air: Float32Array; // air temperature at sea level
  rain: Float32Array; // precipitation rate, model units
  humidity: Float32Array; // water in the air, against what it can hold
}

export interface ClimateResult {
  raster: Raster;
  january: ClimateFields;
  july: ClimateFields;
  current: Flow; // the same on every date
  pressure: PressureCentre[]; // the centres and gyres it was solved with
  gyres: PlacedInput[];
}

/** the climate of one day of the year on the raster */
export interface ClimateOfDay {
  raster: Raster;
  wind: Flow;
  windSpeed: Float32Array; // m/s, storms included
  current: Flow;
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
