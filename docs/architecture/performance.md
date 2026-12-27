# Performance and Memory

The rules behind [Performance is a constraint](./architecture.md#performance-is-a-constraint), by layer. Review a
change against them. To measure one, see [benchmark.md](./benchmark.md).

## State

- **Structure-of-arrays with typed arrays.** Per-cell data lives in parallel typed arrays
  (`pack.cells.h`, `cells.biome`, …), not an array of cell objects.
- **Canonical data only; derived data is disposable.** Store the source of truth; rebuild
  lookups on demand instead of holding and serializing them. Smaller saves, no stale duplicates.
- **Don't copy the world.** Mutate in place through the owning generator; reserve
  `structuredClone`/spread of large arrays for genuine snapshots (e.g. restoring defaults).

## Generators (compute)

- **Work once, at the right granularity.** Full `generate()` for the first build; targeted
  re-runs (`regeneratePlacement(id)`) for an edit — never regenerate the world to change one
  thing.
- **Right structure for the query.** Spatial lookups use a quadtree; cheapest-path growth
  uses a priority queue (`FlatQueue`). An O(n²) scan over cells is a bug at map scale.
- **Iterate arrays, don't materialize objects.** Loop `cells.i` and index the parallel
  arrays; avoid building throwaway object arrays just to walk them.
- **Keep heavy bakes off the interaction path** so a long computation never freezes input.

## Renderers (DOM / SVG — the usual bottleneck)

Every SVG node is a live DOM element; thousands of them slow styling, hit-testing, and
reflow. **Minimising element count is the single biggest rendering lever.**

- **Build once, attach once.** Assemble a layer as one string and write it with a single
  injection, rather than appending nodes in a loop — one parse, one reflow.
- **Don't build DOM with d3.** A data join (`.data()` / `.datum()`) stores each datum on its node
  as `__data__`, and `.on()` keeps its handlers on `__on`: both live as long as the node, so a
  joined layer holds a second copy of its data in memory. A plain `.append().attr()` chain retains
  nothing, but it is one live-DOM call per node and per attribute plus a throwaway selection per
  step. Assemble the layer's markup as a string and write it once (`el.innerHTML = markup`), as
  `drawBiomes` and `drawHeightmap` do; d3 stays for the pure helpers (`line` and curves, `color`,
  scales, `quadtree`).
- **Fewer, bigger paths.** Merge adjacent same-valued cells into a few region polygons /
  isolines instead of one path per cell.
- **But a dashed path is cut into dashes whole**, in every frame, however little of it is in view. The borders of a 100k
  map as one path took 8 of the 19 ms of GPU time a frame. Give each line its own path, so those out of view are
  skipped; in one group their opacity and filter still apply to all of them at once.
- **A clip path per shape is dear, one mask for all of them is not.** The state halos, each clipped by its state, took 3 ms
  of GPU time a frame on a 100k map, and up to 13 in some styles. As the states in a darker color under one mask of all
  their borders (`draw-states.ts`) they take about 1.
- **Reuse, don't duplicate.** Define a glyph once in `<defs>` and stamp it with
  `<use href>`; share gradients, filters, and clip-paths by id. The DOM keeps one
  definition, not N copies.
- **No svg text on the map.** Chrome caches letters per angle and scale, so in a zoom every letter is drawn anew in each
  frame: labels took up to 600 ms a frame on a 100k map. They are [drawn on a canvas](./map-layers.md#labels).
- **A `<g>` with `display: none` still has its text laid out**, at every new scale: Chrome keeps the group as a hidden
  container. Hide the `text` elements, or the whole `<svg>`.
- **Many copies of a few drawings go on a canvas**: see [canvas layers](./map-layers.md#canvas-layers).
- **Off costs nothing.** A hidden layer is hidden with `display: none` on its group and its content
  is dropped, not kept as thousands of hidden nodes — the registry does both. Only content that is
  expensive to rebuild or holds user edits opts out (`keepContent`). Re-render only the layers a
  change actually touches, through `Layers.draw(...)`.
- **Round coordinates** (`rn`) in path data — shorter strings parse and paint faster and
  shrink saved SVG.

## Controllers (listeners and cleanup)

The biggest leak risk in a long-lived single-page session is handlers and detached nodes
that are never released.

- **Listeners are born with the DOM and die with it.** Wire them when the dialog is built. Setup that
  truly happens once is gated behind an init flag, so reopening a panel never stacks duplicates.
- **Clean up on close.** A dialog's `close` handler clears what it generated and
  tears down what it started — timers, observers, animation loops, listeners — so no large
  detached subtree stays referenced.
- **Delegate for many similar targets.** One listener on a parent that reads
  `event.target`/`dataset` beats one listener per row or cell: fewer retained closures, less
  to remove.
- **Bound large lists.** A panel over N entities must not materialize N rows when N is large:
  render only the visible window (windowing — not a virtual DOM) or page, and rebuild on scroll.
- **Cancel async on teardown.** An in-flight animation or timer checks a generation token
  (or is cleared) so it stops touching the DOM after the user has moved on.

## Memory

The app is a long-lived SPA and the world (`grid` / `pack`) is replaced wholesale on every
generation, load, transform and heightmap edit. Almost every leak is one of a few shapes and new code
must not add another.

- **A cache must not outlive its world.** Any module-level reference to `pack`, `grid` or a large
  derived copy must be released when the world is replaced. An identity check
  (`sourcePack !== pack`) only rebuilds on the next draw — until then it keeps the whole previous
  world alive. Pair it with a teardown.
- **`clear()` drops.** A module that tracks "the current graph" must null
  that reference on clear; pointing it at the new object while caches still describe the old one
  keeps the old graph reachable.
- **The Layers registry is the teardown seam.** A layer that caches derived data or starts work
  declares an `erase(layer)` that drops both its SVG content and its module state — the registry
  must not know about scenes, and callers must not call per-feature cleanup. At a
  world-replacement point call `Layers.eraseAll()` (or `undraw()`) and let the registry run every
  teardown. Erase **before** the new map is adopted, or you erase what was just loaded.
- **Guard self-perpetuating loops.** A `requestAnimationFrame` / `setTimeout` chain is idempotent
  (a running flag) with a single cancellation point; teardown resets the flag, cancels the handle
  and releases what the loop touched. Async work that can resolve after teardown checks an
  `active` flag before touching the scene.
- **Close dialogs, don't remove them.** `Dialog.close(id)` runs the dialog's `onClose` and removes
  its window with the content; `Dialog.destroy(id)` drops one silently before it is rendered anew.
  Markup built once and reused is opened `persistent`, so closing only hides it.
- **One listener per element, owned by the module.** Bind with property assignment, `.on(...)` or
  an `AbortController` — never `addEventListener` on a page-lifetime element from code that runs
  per open. Create transient inputs in the module that uses them (`createFileInput`) instead of
  parking them in `index.html`.
- **Cap unbounded history.** Undo stacks, session logs and caches store deltas or a fixed-length
  window; nothing on a hot path grows one entry per action, load or map.
- **Release on close.** Editors null their last-viewed entity / detached SVG slots and clear their
  timers when the dialog closes; populated `<select>`s and `document.fonts` are diffed before
  appending, not appended blindly.
- **Dispose resources with a lifetime.** `<script>` tags, object URLs, `FontFace`s, `<defs>` copies,
  and three.js geometry / material / texture / render targets are released by the code that created
  them; a WebGL context is freed with `forceContextLoss()` after `dispose()`.

Name the owner of every long-lived reference a change adds, and the hook that releases it.

## Load time

Split rarely-used features into on-demand chunks so the initial bundle stays small — see
[lazy-loading.md](./lazy-loading.md).

## Measure, don't guess

Time hot paths with `log.time(…)` / `log.timeEnd(…)` from `utils/logger.ts` and keep the timers.
Profile real maps at large cell counts and optimise the measured bottleneck.
