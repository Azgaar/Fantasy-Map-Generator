// Heightmap Editor's Move tool: select cells, drag them elsewhere, see docs/prd/heightmap-move-tool.md

import { type D3DragEvent, drag, polygonContains, select } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { Lattice, type LatticeShift } from "@/model/graph/lattice";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { drawFloat, drawMarquee, drawSelection, moveFloat, removeSelection } from "@/renderers/overlays/cell-selection";
import type { Point } from "@/types/global";
import { findEl, getPointer } from "@/utils/node-utils";
import { moveHeights } from "./move-heights";

type DragEvent = D3DragEvent<SVGElement, unknown, unknown>;

/** the lifted terrain: each drag end rebuilds the map from `base` at the total `shift` */
interface Float {
  base: Uint8Array; // heights before the lift
  sources: number[];
  shift: LatticeShift;
  copy: boolean;
  written: Uint8Array; // heights after the last commit, to tell a stale float
}

const NO_SHIFT: LatticeShift = { rows: 0, x: 0, y: 0 };
let float: Float | null = null;
let selected = new Set<number>(); // the cells the selection covers now
let commit: ((heights: Uint8Array) => void) | null = null;
let dragging = false;
let cancelled = false;
let swallowEscape = false;
let events: AbortController | null = null;

/** take over the map's drag; `onCommit` writes the heights and records history */
function start(onCommit: (heights: Uint8Array) => void): void {
  stop();
  commit = onCommit;
  swallowEscape = false;
  events = new AbortController();
  const { signal } = events;
  const viewbox = findEl("viewbox");
  if (!viewbox) return;

  viewbox.style.cursor = "crosshair";
  select<SVGElement, unknown>("#viewbox").call(drag<SVGElement, unknown>().on("start", dragStart));
  viewbox.addEventListener("mousemove", updateCursor, { signal });
  document.addEventListener("keydown", keydown, { signal, capture: true });
  document.addEventListener("keyup", keyup, { signal, capture: true });
}

function stop(): void {
  events?.abort();
  events = null;
  commit = null;
  clear();
}

function clear(): void {
  float = null;
  selected = new Set();
  dragging = false;
  removeSelection();
}

function updateCursor(event: MouseEvent): void {
  if (dragging || !selected.size) return;
  const viewbox = event.currentTarget as SVGElement;
  const [x, y] = getPointer(event, viewbox);
  viewbox.style.cursor = selected.has(Grid.findCell(x, y)) ? "move" : "crosshair";
}

function dragStart(this: SVGElement, event: DragEvent): void {
  const [x, y] = getPointer(event, this);
  const { shiftKey, altKey } = event.sourceEvent as MouseEvent;
  dragging = true;
  cancelled = false;
  if (selected.has(Grid.findCell(x, y))) startMove(this, event, [x, y], altKey);
  else startSelection(this, event, [x, y], shiftKey);
}

function startSelection(node: SVGElement, event: DragEvent, from: Point, lasso: boolean): void {
  const polygon: Point[] = [from];
  const step = (grid.spacing / 2) ** 2; // lasso points closer than half a cell add nothing but work
  const getRectangle = ([x0, y0]: Point, [x1, y1]: Point): Point[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1]
  ];

  event.on("drag", (dragEvent: DragEvent) => {
    if (cancelled) return;
    const point = getPointer(dragEvent, node);
    if (!lasso) polygon[1] = point;
    else {
      const [lastX, lastY] = polygon[polygon.length - 1];
      if ((point[0] - lastX) ** 2 + (point[1] - lastY) ** 2 < step) return;
      polygon.push(point);
    }
    drawMarquee(lasso ? polygon : getRectangle(from, point));
  });

  event.on("end", () => {
    dragging = false;
    if (cancelled) return;
    const area = lasso ? polygon : polygon.length > 1 ? getRectangle(from, polygon[1]) : [];
    const cells = area.length > 2 ? findCellsInside(area, !lasso) : [];
    if (!cells.length) {
      clear();
      return;
    }

    const heights = grid.cells.h.slice();
    float = { base: heights, sources: cells, shift: NO_SHIFT, copy: false, written: heights };
    selected = new Set(cells);
    drawSelection(cells);
  });
}

function findCellsInside(polygon: Point[], isRectangle: boolean): number[] {
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of polygon) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  const cells: number[] = [];
  grid.points.forEach((point: Point, cell: number) => {
    const [x, y] = point;
    if (x < minX || x > maxX || y < minY || y > maxY) return;
    if (isRectangle || polygonContains(polygon, point)) cells.push(cell);
  });
  return cells;
}

function startMove(node: SVGElement, event: DragEvent, [x0, y0]: Point, copy: boolean): void {
  if (!float) return;
  // another edit since the last commit (undo, a brush) leaves the float stale: lift what is there now
  if (copy || !isSame(grid.cells.h, float.written)) lift(copy);
  const current = float;
  const from = current.shift;
  let shift = from;

  // water too, even with ocean hidden: it replaces the ground it lands on
  drawFloat([...selected], cell => HeightmapColorSchemes.getColor(grid.cells.h[cell]), !copy);

  event.on("drag", (dragEvent: DragEvent) => {
    if (cancelled) return;
    const [x, y] = getPointer(dragEvent, node);
    shift = Lattice.snapShift(from.x + x - x0, from.y + y - y0, grid);
    moveFloat(shift.x - from.x, shift.y - from.y);
  });

  event.on("end", () => {
    dragging = false;
    if (cancelled || float !== current || (shift.rows === from.rows && shift.x === from.x)) {
      drawSelection([...selected]);
      return;
    }
    place(current, shift);
  });
}

/** start a float from the current heights at the current place */
function lift(copy: boolean): void {
  const heights = grid.cells.h.slice();
  float = { base: heights, sources: [...selected], shift: NO_SHIFT, copy, written: heights };
}

function place(current: Float, shift: LatticeShift): void {
  const targets = current.sources.map(cell => Lattice.shiftSlot(cell, shift, grid));
  const feather = findEl<HTMLInputElement>("heightmapMoveFeather")?.valueAsNumber ?? 0;
  const isBack = shift.rows === 0 && shift.x === 0; // dragged back to where it was lifted: no seams to stitch
  const heights = isBack
    ? current.base.slice()
    : moveHeights(current.base, grid.cells.c, current.sources, targets, { feather, copy: current.copy });

  current.shift = shift;
  commit?.(heights);
  current.written = grid.cells.h.slice();

  const cells = targets.filter(cell => cell >= 0);
  if (!cells.length) {
    clear();
    return;
  }
  selected = new Set(cells);
  drawSelection(cells);
}

function isSame(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function keydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || (!dragging && !float)) return;
  if (dragging) {
    cancelled = true;
    dragging = false;
    drawSelection([...selected]);
  } else clear();

  swallowEscape = true; // the hotkeys close dialogs on keyup
  event.preventDefault();
  event.stopImmediatePropagation();
}

function keyup(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !swallowEscape) return;
  swallowEscape = false;
  event.stopImmediatePropagation();
}

export const HeightmapMoveTool = { start, stop, clear };
