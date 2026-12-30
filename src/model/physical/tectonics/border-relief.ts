// What plates do to the crust at their border: ranges where they close in, rifts where they part.
// Lengths are in map units: see `plate-borders`
import { ease } from "@/utils/number-utils";
import { bell } from "./noise";

/** how strongly plates act on each other, each 0-1 */
export interface Movement {
  push: number;
  pull: number;
  slide: number;
}

interface BorderPoint {
  distance: number; // to the border
  here: number; // 0-1, how much the crust next to the border is land
  there: number; // the same across the border
  isOnTop: boolean; // rides over a plate alike
  strength: number; // varies along the border
  sway: number; // brings the ranges nearer or farther
  wide: number; // old ranges are wider
}

/** `closing` is how fast the plates close in, `sliding` how fast they slip past each other; null if nothing happens */
export function getMovement(closing: number, sliding: number): Movement | null {
  // any collision raises a range, a fast one a higher range
  const push = ease(closing, 0.02, 0.2) * (0.45 + 0.55 * ease(closing, 0.1, 0.8));
  const pull = ease(-closing, 0.05, 0.9);
  // plates slipping past each other crumple a little, unless they also part
  const slide = ease(sliding, 0.4, 1.2) * ease(closing, -0.3, -0.05);
  return push || pull || slide ? { push, pull, slide } : null;
}

export function getBorderRelief({ push, pull, slide }: Movement, point: BorderPoint) {
  const { distance, here, there, isOnTop, strength, sway, wide } = point;
  let uplift = 0;
  let crust = 0;
  if (push) {
    const continents = here * there;
    const coast = here * (1 - there);
    const trench = (1 - here) * there;
    const oceans = (1 - here) * (1 - there);

    // two continents: a high front with a plateau behind it, foothills on the other side
    uplift += isOnTop
      ? push * continents * (1.15 * bell(distance, 1.5, 2.4 * wide) + 0.42 * ease(distance + sway, 13, 5))
      : push * continents * (0.7 * bell(distance, 0, 2.2) + 0.3 * bell(distance + sway, 7, 1.6));
    // ocean under a continent: a coastal chain, a lower one inland, a trench offshore
    uplift += push * coast * 1.15 * bell(distance + sway * 0.5, 3.4, 1.9 * wide);
    uplift += push * coast * 0.5 * bell(distance + sway, 9, 1.7 * wide);
    crust += push * coast * 0.35 * bell(distance, 2.5, 2.5);
    crust -= push * trench * 0.4 * bell(distance, 1, 2.2);
    // two oceans: an island arc along a trench
    if (isOnTop) {
      uplift += push * oceans * 0.7 * bell(distance, 3, 1.5);
      crust += push * oceans * 0.95 * bell(distance, 3, 1.6) * ease(strength, 0.8, 1.15);
    } else crust -= push * oceans * 0.3 * bell(distance, 1, 2.2);
  }

  if (pull) {
    // a sea opens between continents, its shoulders raised; a low ridge runs along the ocean floor
    const land = Math.min(here, there);
    const width = 1.8 + 3.2 * pull;
    crust -= land * pull * 1.25 * bell(distance, 0, width);
    uplift += land * pull * 0.2 * bell(distance, width + 3.5, 1.6);
    crust += (1 - land) * pull * 0.12 * bell(distance, 0, 2.5);
  }

  uplift += slide * (1 - push) * here * 0.4 * bell(distance + sway, 2, 1.8);
  return { uplift, crust };
}
