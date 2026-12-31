// Seeded gradient noise and the bell curve the tectonic relief is drawn with
import Alea from "alea";

export interface Noise {
  /** octaves of noise, about -1..1 */
  fbm(x: number, y: number, octaves: number): number;
  /** about 0..1, high along thin crests */
  ridged(x: number, y: number, octaves: number): number;
}

export function createNoise(seed: string): Noise {
  const random = Alea(seed);
  const permutation = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
  }
  const gradientX = new Float64Array(256);
  const gradientY = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const angle = random() * 2 * Math.PI;
    gradientX[i] = Math.cos(angle);
    gradientY[i] = Math.sin(angle);
  }

  const corner = (ix: number, iy: number, fx: number, fy: number) => {
    const gradient = permutation[(permutation[ix & 255] + iy) & 255];
    return gradientX[gradient] * fx + gradientY[gradient] * fy;
  };
  const fade = (v: number) => v * v * v * (v * (v * 6 - 15) + 10);

  const noise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const top = corner(ix, iy, fx, fy);
    const upper = top + (corner(ix + 1, iy, fx - 1, fy) - top) * u;
    const bottom = corner(ix, iy + 1, fx, fy - 1);
    const lower = bottom + (corner(ix + 1, iy + 1, fx - 1, fy - 1) - bottom) * u;
    return (upper + (lower - upper) * fade(fy)) * 1.5;
  };

  return {
    fbm(x, y, octaves) {
      let sum = 0;
      for (let octave = 0, weight = 0.5; octave < octaves; octave++, weight /= 2) {
        sum += noise(x, y) * weight;
        x = x * 2 + 17.3;
        y = y * 2 + 9.1;
      }
      return sum;
    },
    ridged(x, y, octaves) {
      let sum = 0;
      for (let octave = 0, weight = 0.55; octave < octaves; octave++, weight /= 2) {
        sum += (1 - Math.abs(noise(x, y))) ** 2 * weight;
        x = x * 2 + 5.7;
        y = y * 2 + 3.3;
      }
      return sum;
    }
  };
}

/** a bell curve: 1 at the centre, about a third at `width` from it */
export const bell = (distance: number, centre: number, width: number): number =>
  Math.exp(-(((distance - centre) / width) ** 2));
