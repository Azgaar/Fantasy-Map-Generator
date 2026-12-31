import { minmax } from "@/utils/number-utils";

interface Blend {
  from: number;
  to: number;
  share: number; // of `to`
}

/** for every pixel of an enlarged line: the two source pixels it lies between */
export function getBlends(pixels: number, sourcePixels: number): Blend[] {
  return Array.from({ length: pixels }, (_, pixel) => {
    const position = minmax(((pixel + 0.5) * sourcePixels) / pixels - 0.5, 0, sourcePixels - 1);
    const from = Math.floor(position);
    return { from, to: Math.min(from + 1, sourcePixels - 1), share: position - from };
  });
}
