export type Point = [number, number];

/** A map-space box drawn into an image of the given pixel size */
export interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  height: number;
}
