// Cut-and-paste of heights: moves cells onto their targets and stitches the seams, see docs/prd/heightmap-move-tool.md

const SMOOTH_PASSES = 4; // remove the streaks the layer-by-layer fill leaves in a vacated area

interface MoveOptions {
  feather: number; // rings of the pasted edge blended into the ground under them
  copy: boolean; // leave the sources as they are
}

/** heights after moving each source cell onto its target (-1 = off the map) */
export function moveHeights(
  base: Uint8Array,
  neighbors: number[][],
  sources: ArrayLike<number>,
  targets: ArrayLike<number>,
  { feather, copy }: MoveOptions
): Uint8Array {
  const under = Float32Array.from(base);
  if (!copy) fillHole(under, base, neighbors, sources);

  const pasted = new Uint8Array(base.length);
  const pastedCells: number[] = [];
  const values = new Uint8Array(base.length);
  for (let i = 0; i < sources.length; i++) {
    const target = targets[i];
    if (target < 0) continue;
    pasted[target] = 1;
    pastedCells.push(target);
    values[target] = base[sources[i]];
  }

  const rings = getEdgeRings(pasted, pastedCells, neighbors, feather);
  const heights = new Uint8Array(base.length);
  for (let cell = 0; cell < base.length; cell++) {
    if (!pasted[cell]) heights[cell] = Math.round(under[cell]);
    else if (!rings[cell]) heights[cell] = values[cell];
    else heights[cell] = Math.round(under[cell] + ((values[cell] - under[cell]) * rings[cell]) / (feather + 1));
  }
  return heights;
}

/** vacated cells take the mean of their filled neighbours, ring by ring from the cells around them */
function fillHole(values: Float32Array, base: Uint8Array, neighbors: number[][], hole: ArrayLike<number>): void {
  const UNFILLED = 1;
  const QUEUED = 2;
  const FILLED = 3;
  const state = new Uint8Array(values.length);
  for (let i = 0; i < hole.length; i++) state[hole[i]] = UNFILLED;

  const known = (cell: number) => state[cell] === 0 || state[cell] === FILLED;
  let layer: number[] = [];
  for (let i = 0; i < hole.length; i++) {
    if (!neighbors[hole[i]].some(known)) continue;
    state[hole[i]] = QUEUED;
    layer.push(hole[i]);
  }

  const filled: number[] = [];
  const average = (cell: number, isUsed: (neighbor: number) => boolean): number => {
    let sum = 0;
    let count = 0;
    for (const neighbor of neighbors[cell]) {
      if (!isUsed(neighbor)) continue;
      sum += values[neighbor];
      count++;
    }
    return count ? sum / count : values[cell];
  };

  while (layer.length) {
    const layerValues = layer.map(cell => average(cell, known)); // a ring reads only the rings outside it
    const next: number[] = [];
    layer.forEach((cell, i) => {
      values[cell] = layerValues[i];
      state[cell] = FILLED;
      filled.push(cell);
    });
    for (const cell of layer) {
      for (const neighbor of neighbors[cell]) {
        if (state[neighbor] !== UNFILLED) continue;
        state[neighbor] = QUEUED;
        next.push(neighbor);
      }
    }
    layer = next;
  }

  if (filled.length < hole.length) {
    let lowest = 100;
    for (let i = 0; i < hole.length; i++) lowest = Math.min(lowest, base[hole[i]]);
    for (let i = 0; i < hole.length; i++) if (state[hole[i]] === UNFILLED) values[hole[i]] = lowest;
  }

  const any = () => true;
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    for (const cell of filled) values[cell] = average(cell, any);
  }
}

/** distance in rings from the edge of the pasted area, up to `count`; 0 deeper inside and outside */
function getEdgeRings(inside: Uint8Array, cells: number[], neighbors: number[][], count: number): Uint8Array {
  const rings = new Uint8Array(inside.length);
  if (!count) return rings;

  let layer = cells.filter(cell => neighbors[cell].some(neighbor => !inside[neighbor]));
  for (let ring = 1; ring <= count && layer.length; ring++) {
    for (const cell of layer) rings[cell] = ring;
    const next: number[] = [];
    for (const cell of layer) {
      for (const neighbor of neighbors[cell]) {
        if (!inside[neighbor] || rings[neighbor]) continue;
        rings[neighbor] = ring + 1; // claimed now, written again when its ring is reached
        next.push(neighbor);
      }
    }
    layer = next;
  }
  // the last claimed layer is past the feather
  for (const cell of layer) rings[cell] = 0;
  return rings;
}
