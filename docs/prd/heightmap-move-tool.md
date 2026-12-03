# PRD — Heightmap Move Tool

Updated: 2026-12-03.

## Problem Statement

The Heightmap Editor can raise, lower, smooth and draw terrain, but it cannot move terrain that already
exists. An island in the wrong place, a mountain range a little too far north, or a continent that should
be a copy of another has to be erased and painted again by hand. Raster image editors solve this with a
selection that is cut and dragged elsewhere; the heightmap is a raster of heights, so the same gesture fits.

## Solution

A **Move** tool in the Paint Brushes panel. The user selects an area of the map, then drags it to a new
place. On drag end the heights are written to the grid and the seams are stitched: the vacated area is
filled from its surroundings and the pasted area's rim blends into the ground it lands on.

The grid is a lattice (square, hex, diamond or triangle), and a lattice maps onto itself under a shift by
a whole lattice step. The drag offset snaps to such a step, so every selected cell lands on exactly one
cell. Nothing is resampled: the moved terrain is cell-exact.

## User Stories

1. As a map author, I want to drag a rectangle over the map to select the cells inside it.
2. As a map author, I want Shift + drag to draw a freehand lasso, so that I can select an irregular island.
3. As a map author, I want to see the selection border, so that I know what a drag will move.
4. As a map author, I want to drag the selection and see it follow the pointer, so that I can place it.
5. As a map author, I want the moved terrain written to the map when I release the mouse, with clean seams.
6. As a map author, I want Alt + drag to leave the original in place and move a copy.
7. As a map author, I want several drags in a row to give the same result as one long drag, so that
   nudging a selection does not wear its edges away.
8. As a map author, I want a Feather slider, so that I choose between a hard edge and a soft blend.
9. As a map author, I want each drag to be one undo step.
10. As a map author, I want Escape to cancel a drag in progress, and to clear the selection otherwise.
11. As a map author, I want the "Cells to change" filter to apply, so that Keep mode still protects the
    coastline.

## Implementation Decisions

### Where it lives

- A `brushMove` button in `#brushesButtons`, next to Line. It shows a Feather slider (0–5 rings, default 1)
  in place of the radius and power sliders.
- **Hidden in Risk mode.** The tool moves heights only. Burgs, rivers, routes and labels stay where they
  are, so moving a continent in Risk mode would strand everything on it. Erase and Keep have no such
  entities to strand.
- In Keep mode the existing land filter applies through `updateHeightmap`, which reverts any cell crossing
  height 20: terrain moves within land, the coastline holds.

### Gestures

The tool uses a d3 drag on `#viewbox`, like the other heightmap brushes; the wheel still zooms.

| Gesture                        | Effect                                                     |
| ------------------------------ | ---------------------------------------------------------- |
| Drag outside the selection     | Rectangle selection of the cells whose points fall inside  |
| Shift + drag outside           | Lasso selection                                            |
| Click outside the selection    | Clears the selection                                       |
| Drag inside the selection      | Moves it; written to the map on drag end                   |
| Alt + drag inside              | Leaves the current terrain in place and moves a copy       |
| Escape                         | Cancels a drag in progress, otherwise clears the selection |

During a drag only an SVG group is translated: the selected cells' polygons and the selection border. The
area being vacated is shaded. No heights change until the drag ends.

### Floating selection

The selection keeps the heights it was lifted from and the heights of the map before the lift. Each drag
end recomputes the map from those two at the total offset, so ten nudges give the same map as one drag.

Any other change to the heights (undo, redo, another brush, a rescale) makes the float stale. At the start
of a move the tool compares the grid's heights with the ones it last wrote; if they differ, it lifts the
selection again from the current heights at its current place. No undo hook is needed.

Alt + drag lifts again from the current heights as a copy: the terrain under the selection stays, and the
lifted copy moves. Plain drags after that keep moving the copy.

### Stitching

`moveHeights(base, neighbors, sources, targets, { feather, copy })` in `src/controllers/physical/heightmap/move-heights.ts`
is a pure function over typed arrays:

1. **Fill the vacated cells** (cut only). A breadth-first pass from the ring of unselected cells around the
   hole gives each hole cell the mean of its already filled neighbours, then a few smoothing passes remove
   the streaks. A cut island leaves sea at the surrounding depth; a cut mountain leaves the surrounding
   plain. Hole cells the pass cannot reach (the whole map was selected) take the lowest selected height.
2. **Paste.** Each target cell takes the height of its source cell. Cells shifted off the map are dropped.
3. **Feather.** Pasted cells within `feather` rings of the pasted area's edge blend linearly toward the
   height under them (after the fill). The map border is not an edge. At 0 the paste is a hard replace.

### Lattice shifts

`Lattice.snapShift(x, y, graph)` returns the nearest whole lattice shift to a pixel offset, and
`Lattice.shiftSlot(cell, shift, graph)` returns the cell a lattice shift moves a cell to, or `-1` off the
map. Rows shift by whole rows; on offset lattices (hex, diamond) an odd row shift moves half a column; on
the triangle lattice a shift keeps triangle orientation (rows + columns even).

### Files

- `src/model/graph/lattice.ts` — `snapShift`, `shiftSlot`.
- `src/controllers/physical/heightmap/move-heights.ts` — the stitching.
- `src/renderers/overlays/cell-selection.ts` — the selection border, the floating preview, the hole shade.
- `src/controllers/physical/heightmap/heightmap-move-tool.ts` — gestures, floating state, commit through a callback
  the editor passes in, so the tool does not import the editor.
- `src/controllers/physical/heightmap-editor.ts` — the button, the slider, mode visibility.

## Testing Decisions

- `lattice.test.ts`: on every sampling at zero jitter, a shifted slot sits exactly at the source slot plus
  the snapped offset.
- `move-heights.test.ts`: a cut moves heights exactly at feather 0; a copy leaves the source; vacated cells
  fall within the range of the ring around them.

## Out of Scope

- Moving burgs, rivers, routes or labels with the terrain.
- Rotation, scaling, flipping.
- Blend modes other than replace (a "keep higher ground" option can follow if users ask).
- Click to select a whole island.
- Arrow-key nudging.
