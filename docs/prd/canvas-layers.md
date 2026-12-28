# PRD — Canvas Layers

**Status: done (v1.164.0, 2026-12-22).** Relief, burg icons, markers and the ocean are canvas layers. What relief alone
brought: [Results](#results). The other three came with a [second pass](#4-second-pass-done) over the whole zoom frame.

## Recommended Implementation

What the experiments so far conclude ([Done](#done)), the zoom measurements of
[2026-12-21](#relief-canvas-in-the-layer-stack) most of all.

- **Relief first, and alone.** It is the only layer whose move to a canvas was measured to change what the user
  sees. With relief on a canvas, hiding the whole ocean gained nothing on Frostbite.
- **One element per layer.** The map is a stack of elements, one per layer: an SVG root, or a canvas for a GPU
  layer. Never a canvas in a `foreignObject` (#1352, #2066).
- **Judge by what reaches the screen:** frames shown during the gesture and lag after it. Not GPU time, not CPU
  sums, not frame intervals.
- **Then one layer at a time.** Another layer moves only if zooming is measurably better with it on a canvas, or its
  code gets simpler at no cost in speed.
- **Cull first, keep SVG where culling works.** Labels, routes and rivers stay SVG (barrulus's fork).
- **GPU from map data, never from SVG bitmaps.** Producing bitmaps from SVG stays slow (raster view); a CSS
  camera only wins when the CPU rasters.
- **Raw WebGL2 in one small module.** Every working prototype is raw WebGL2; #2066's relief is one instanced
  draw ([R3](#r3-gpu-api-and-library)).
- **Main thread, in the camera frame.** `Camera` writes the SVG transforms and draws the canvases in the same
  callback. No worker-owned canvas, no overscanned pixel cache (#2066).
- **Precipitation and population stay SVG:** they are cheap there (#2066).
- **Clicks from data.** Relief icons through #2066's `<use>` stand-ins and `elementFromPoint`, which keep the
  editors' drag.
- **Export from the SVG renderers** (R7): the one place a GPU layer has a second renderer.
- **Not to repeat:** per-style SVG fallbacks for a GPU layer, mode switches and comparison panels in shipped
  code (#2066); unculled CPU work per frame and an order-dependent split of `#map` (barrulus's fork); a mesh
  rebuilt on every draw and pre-baked atlases (#1352); speed judged on CPU raster or by frame intervals.

## Problem Statement

Big maps with heavy styles are slow to navigate, and zoom with relief on is the worst of it: on an Apple M1 Pro
at DPR 2, a 10k-cell map on Frostbite zooms in at 7 frames a second and stops 5 seconds after the hand does.

The cost is the browser's main thread. The map is one SVG root whose camera is a transform on `#viewbox`, so every
frame of a gesture lays out and paints every element on screen again. Viewport culling keeps labels, burg icons,
markers, routes and rivers cheap, but it cannot help relief when zoomed out: 12,000–20,000 icons are all in view.
Full-map masks, filters and textured fills add a cost on heavy styles, but a smaller one: with relief off the SVG,
hiding the ocean gained nothing.

What users judge is perceived performance: the map follows the hand during a gesture and never stalls.

## Solution

**Canvas Layers.** The map is drawn per layer: a layer is either SVG, as today, or drawn on the GPU straight
from map data. Relief moves first; any other layer has to earn it.

- **One element per layer.** A container holds one child per layer in z-order: an SVG root or a canvas.
  Reordering moves one element, toggling shows or hides one. Alternatives: [R2](#r2-layer-composition).
- **The container owns the camera and the events.** Zoom, clicks, the context menu and tooltips are bound to the
  container, not to `#map` and `#viewbox`: an event no longer bubbles from one layer's root to another's.
- **One camera.** Each camera frame writes the transform to every visible SVG root and redraws every visible
  canvas.
- **Raw WebGL2.** One small module, no library. It runs on every browser FMG supports. Alternatives:
  [R3](#r3-gpu-api-and-library).
- **Editing.** Editors keep their SVG feedback in `#debug`, the top SVG layer. A canvas layer answers clicks
  from map data, not from the DOM ([R6](#r6-hit-testing-from-data)).

## Dependencies

### Saving and export

Since v1.156.0 loading draws every layer from the map data into the live map, and record 5 (the saved SVG) is read
only by the migrations of older files. So the map's DOM can change shape without migrating a file. Two places cloned
`#map` as one root and changed together with the stack:

- **Saving** wrote the clone as record 5, a temporary safety measure no current map reads. It is empty now.
- **Export** (`getMapURL`) assembles one SVG from the layers, in layer order. The viewport layers, relief
  included, already redraw themselves from data into the clone.

The rest of the FMG 2.0 goal "make world data independent from SVG / DOM manipulation"
([architecture](../architecture/architecture.md)) is worth doing for its own sake, but nothing here waits for it.

### Other dependencies

- **The layers registry** as the single owner of layer identity, order and visibility
  ([layers management](layers-management.md)). It gains the choice of element per layer.

## Investigation

### Done

| Attempt                                                        | Where                                                                                          | Result                                                                                                                                   |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Ocean bands and waves cached as an `<image>`                   | [#1967](https://github.com/Azgaar/Fantasy-Map-Generator/pull/1967), merged                     | Pan frame 53–164 ms → 22–31 ms on five presets (SwiftShader). Ocean-only. Stays for Vector                                               |
| Camera as a CSS transform with `will-change` during pans       | Local experiment, not kept                                                                     | −70% pan painting in `npm run benchmark`, which rasters on the CPU. On a GPU: no gain, and Atlas and Cinderwood pans at 2× twice as slow |
| Raster view: whole map and tiles rasterized from SVG snapshots | Branch `raster-view` (local), reverted from master                                             | Pans at display rate once bitmaps exist (8.8 ms vs 33.8 ms on Frostbite), but producing them stays slow. Worse than Vector in practice   |
| Relief through three.js in a `foreignObject`                   | [#1352](https://github.com/Azgaar/Fantasy-Map-Generator/pull/1352), draft                      | Stale. Dropped `foreignObject` after a day for one canvas above the whole SVG; pre-baked PNG atlases; the mesh rebuilt on every draw     |
| GPU burg icons, SDF burg labels, `LayerHost`                   | barrulus's fork, June–August 2026                                                              | All removed; see below                                                                                                                   |
| Relief, precipitation, population on raw WebGL2                | [#2066](https://github.com/Azgaar/Fantasy-Map-Generator/pull/2066), prototype                  | Works on 30k icons with editing and export; no consistent smoothness win measured; see below                                             |
| One fragment shader over per-cell data textures                | [khalidibnwalid/map-generator](https://github.com/khalidibnwalid/map-generator), measured live | Feels instant. Main thread about 1 ms a frame, GPU 4–5 ms at 1×; forced to DPR 2, 16–19 ms. The speed comes mostly from rendering at 1×  |
| Relief on a WebGL2 canvas between SVG roots                    | Local prototype, 2026-12-21, not kept                                                          | Zoom on the default style 24 → 104 frames a second, on Frostbite 7 → 35–40; see below                                                    |
| One element per layer, relief on WebGL2                        | v1.164.0, kept                                                                                 | [Results](#results)                                                                                                                      |

#### Raster view, in more detail

The cost is making pixels from SVG, not showing them.

- The snapshot export (`getMapURL`) blocks the main thread: 219 ms per zoom level at 10k cells on
  Cinderwood, seconds at 100k.
- `drawImage` of a 512 px tile from a decoded SVG image costs about 190 ms on Cinderwood, almost as much as the
  whole map (516 ms), because full-map masks are re-rendered for every crop.
- `createImageBitmap` with a crop rasterizes an SVG image off the main thread (about 20 ms of main thread out
  of 224 ms) and stays vector-sharp. Useful elsewhere; not enough here.
- A hidden SVG still costs about 11 ms a frame in hit testing, style, layout and paint; `display: none` during
  gestures removes it. `opacity: 0` does not: Chromium still paints transparent SVG.
- WebGL or three.js textures of the same bitmaps would not help: display was never the bottleneck.

#### Barrulus's fork

[barrulus/Fantasy-Map-Generator](https://github.com/barrulus/Fantasy-Map-Generator) built the most complete
GPU attempt, then removed it after measuring. The record is in its
`docs/superpowers/specs/2026-08-19-webgl-layers-keep-or-kill.md`.

- **What it had:** raw WebGL2 burg icons (instanced sprites from an atlas), SDF burg labels (glyph atlas,
  layout, collision), and `LayerHost`, which split `#map` into SVG, canvas and a second SVG root `#mapTop`
  wherever a GPU layer had SVG layers above it. About 2,900 lines plus 1,100 lines of label sizing and
  collision.
- **GPU labels were slower than culled SVG** in 5 of 6 cases on a 75k-burg map, up to 37×. Each frame ran
  sizing and collision on the CPU over all 74,729 labels; the SVG path only materialises the visible few
  (54 at zoom 1). Removed 2026-08-19.
- **GPU icons were 10× faster, but only against unculled SVG icons.** Once burg icons became a
  `ViewportLayers` pass (16–61 nodes instead of 2,251 on a probe map), the GPU layer stopped paying for itself
  and had also drifted out of sync with the zoom handler. Removed with `LayerHost` on 2026-08-22
  (`a66dbb95`): "The GPU path's speed came from its min-zoom culling, not the GPU".
- **Lessons:**
  - Cull before anything else, on every path; a GPU layer with unculled CPU work loses to culled SVG.
  - Measure against the current SVG path, on a real GPU, with interleaved rounds and medians.
  - A second renderer for the same layer is a permanent tax: every feature built twice and kept consistent.
  - `LayerHost`'s conditional split collided with the layers registry and doubled code paths.

#### khalidibnwalid's map generator

[khalidibnwalid/map-generator](https://github.com/khalidibnwalid/map-generator)
([live](https://khalidibnwalid.github.io/map-generator/)) feels exceptionally fast: pan and zoom follow the hand
from the whole world down to single trees, with no stall and no blank frame. Measured 2026-10-23 on an M1 Pro in
Chrome, 1024×768 viewport at DPR 2, with GPU timer queries around its draw call.

- **How it draws.** The world is a regular grid of 800×450 to 3200×1800 cells, and each cell is one texel of
  RGBA data textures: climate, a 16-bit signed distance to the coast, nation and province ids, a thematic color,
  night lights. One full-screen fragment shader computes biomes, ocean bands, coastline, borders, hover, ice,
  seasons, weather and night per pixel. Layer toggles and the three styles are uniforms. Rivers, roads, cities
  and labels go on one Canvas 2D overlay above it. Raw WebGL2, about 550 lines plus a 970-line shader, no
  dependencies.
- **Why it feels fast.**
  - It renders at 1×: canvases are sized in CSS pixels, and `devicePixelRatio` is ignored outside poster export.
  - Little main-thread work: 0.5–1.5 ms a frame. Input only updates the camera; one render per animation frame
    reads it.
  - Gestures trade detail for time. A 150 ms debounced `isInteracting` drops fine detail in the shader and
    reuses the overlay bitmap, transformed, while the zoom stays within 0.4–2.5× of it. Full detail redraws on
    settle.
  - Hover is a uniform; an edit uploads only the changed rows of a texture.
  - Zoom is quick: continent to street in a few wheel flicks, anchored at the cursor.
- **Measured.**

  | Backing store             | GPU per frame, moving | GPU, settled | Main thread |
  | ------------------------- | --------------------- | ------------ | ----------- |
  | 1024×768 (1×, as shipped) | 4–5 ms                | 4–9 ms       | 0.5–1.5 ms  |
  | 2048×1536 (DPR 2, forced) | 16–19 ms              | 11–17 ms     | under 1 ms  |

  GPU cost is per pixel, about 5.6 ns per device pixel at both scales, and flat across zoom levels. Dropping
  detail while moving saves little. In a 1600×900 window at DPR 2 the same shader would take about 32 ms: no
  faster than FMG's SVG today.

- **What it gives up.** Cell squares show in biome patches at regional zoom; text and lines are soft on high-DPR
  screens; layer order is fixed; three fixed styles instead of editable ones; export is raster only.
- **Lessons.**
  - Perceived speed is decided by gesture frames: a cheap main thread, a frame on every animation frame,
    quality refined on settle.
  - A shader is not free: GPU cost is per pixel and adds up with every full-screen pass. Render scale is the
    biggest lever.
  - Data as textures makes frame cost independent of cell count and edits cheap.
  - Frame intervals can hide GPU cost: in a hidden browser pane they stayed at 8.3 ms while the draw took 18 ms
    of GPU. Measure GPU time with timer queries.
  - Ocean bands as a shader over a coast distance texture work. The field comes from a CPU distance transform;
    no compute shader was needed.

#### Relief prototype (#2066)

barrulus's comparison panel on 1.161.0, checked by its author on a 99,846-point map with 30,491 relief icons
(Chromium 158, 1200×800 at DPR 2). Its timings predate the keyed SVG relief reconcile of 2026-11-30 (zoom long
frames 1,610 → 194 ms), so they do not compare with today's SVG.

- **How it draws.** Raw WebGL2, one instanced draw call for every icon (x, y, size, texture layer), no CPU
  culling. Each `<symbol>` in use is rasterized at startup into a 512 px mipmapped texture array; a relief stroke
  color change rebuilds it. Simple and Colored sets only; custom icons, other sets, filters and masks fall back
  to SVG.
- **Four modes compared.**

  | Mode     | How                                                                                 | Result                                                                          |
  | -------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
  | WebGL    | Main thread draws in the camera callback, in the same frame as the SVG              | The default                                                                     |
  | Worker   | A worker owns the canvas and draws on its own                                       | Relief trailed the SVG layers; dropped                                          |
  | Prepared | A worker packs instance data, the main thread draws                                 | Felt promising; no measured gain                                                |
  | Cached   | A 2× overscanned canvas (61 MB) moved as pixels while panning, redrawn after settle | Fewer draws; felt promising, but timed runs showed no consistent smoothness win |

- **`foreignObject` cost.** The canvas sat in the relief slot inside `#viewbox`, its transform rewritten every
  frame to cancel the camera. Smooth wheel zoom needed a "zoom surface" that moved every layer above relief into
  a temporary fixed SVG for the gesture; profiling also tried forcing the canvas onto its own compositing layer.
- **Hit testing.** A click scans icon bounds, inserts temporary `<use>` stand-ins in the layer slot and asks
  `elementFromPoint`: hits follow the artwork's shape, and the stand-in takes the editor's drag. Bulk brushes
  fell back to SVG.
- **Precipitation and population.** Circles and bars as analytic shapes in the shader (distance with `fwidth`
  antialiasing), no textures. They work, but neither layer is expensive in SVG.
- **Export.** Clones get vectors built from data, never the canvas: R7's shape.
- **Lessons.**
  - A GPU layer draws on the main thread, in the camera frame. A worker-owned canvas moves out of step with the
    SVG layers.
  - Worker preparation and pixel caching added code without a measured win over one instanced call.
  - `foreignObject` needs DOM surgery to zoom smoothly.
  - Each SVG fallback is a second renderer to keep aligned, as barrulus's fork found.

#### Relief canvas in the layer stack

A throwaway prototype on 1.163.1, 2026-12-21: the live map's layers moved into separate SVG roots, relief drawn on a
WebGL2 canvas in its slot. Seed 42, 10k cells, 1600×1000 at DPR 2, headless Chrome 159 on an M1 Pro GPU, zooming in
from 1× by the [gesture below](#testing-decisions). One to three runs per case.

| Style      | Relief icons | Relief in SVG                | Relief on canvas                   |
| ---------- | ------------ | ---------------------------- | ---------------------------------- |
| Default    | 12,400       | 24 frames/s, 0.7 s of lag    | 104 frames/s, 0.03 s               |
| Cinderwood | 6,600        | 17 frames/s, 1.8 s of lag    | 57 frames/s, 0.05 s                |
| Frostbite  | 20,000       | 7 frames/s, 5 s of lag       | 35–40 frames/s, 0.2 s              |

- Zooming out gains less: nothing on the default style, about 2× on the two heavy ones.
- **One element per layer costs nothing.** 13 SVG roots with the canvas among them ran as fast as a split in two.
  Splitting alone, with relief still SVG, gained little beyond removing the [stalls](#stalls-between-layers).
- **GPU time says the opposite of the screen.** On the default style it rose from 12 to 14 ms a frame while the
  frames shown went from 24 to 104 a second: the gain is main-thread work that no longer happens.
- **The ocean is not the next bottleneck.** With relief on the canvas, hiding the ocean layer on Frostbite changed
  nothing (35 frames/s both ways). What holds that style at 35–40 is not known yet.
- **A lower render scale while moving gained nothing** for relief.
- **Canvas 2D is a weaker option:** 59 frames/s on the default style, 16 ms of main thread a frame against 9.
- All icons went up once and were drawn in one instanced call, with no culling and no work per icon per frame.
- The SVG column leaves out the [rivers stall](#stalls-between-layers), which is fixed.
- Not covered: 100k cells, panning, Safari, Firefox, clicks on relief.

#### Stalls between layers

In one SVG root, a layer or group with an opacity, a mask or a filter can make Chrome sort every icon drawn above it one
by one. Milliseconds a frame at 1×, default style, 12,400 relief icons (2026-12-21):

| Case                                                        | One root | Without the effect | One root per layer |
| ----------------------------------------------------------- | -------- | ------------------ | ------------------ |
| Rivers under relief: a group opacity inside the layer mask  | 1,312    | 75                 | 65                 |
| Emblems (opacity 0.9) with relief dragged above them        | 218–329  | 57–70              | 60                 |
| Goods (groups at 0.9) with relief dragged above them        | 311      | 62                 | not measured       |
| Emblems in the default order, relief off                    | 37       | 20                 | not measured       |

- Rivers were the only stall in the default layer order. It is fixed: the land mask sits on the river groups.
- Emblems and goods are fixed by phase 1, which removes the cause.
- No other layer stalls with relief directly above it, whatever opacity its style sets, and no preset does.

#### Settled

| Question                  | Options                                                                | Choice                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First GPU layer           | Ocean bands and waves; terrain fills; relief                           | Relief: the only one with a gain on screen (2026-12-21)                                                                                                               |
| Layer composition         | [R2](#r2-layer-composition)'s options                                  | A, one element per layer: no measured cost, and no split that depends on the layer order                                                                              |
| What decides a move       | GPU time per layer; frames shown and lag in a real gesture             | Frames shown and lag: GPU time rose where the screen got four times faster                                                                                            |
| Raster or GPU-native      | SVG raster caching; textures of SVG bitmaps; GPU rendering from data   | GPU from data, per layer                                                                                                                                              |
| WebGPU only               | WebGPU only; WebGPU with a WebGL2 fallback; WebGL2 only                | WebGL2 only: WebGPU is missing on older Safari, parts of Firefox and older tablets, and gains little on these passes. WebGPU returns only with a measured gain        |
| Speed or quality          | Full quality every frame; speed first, quality on settle               | Speed first. Gesture frames may drop render scale and detail; full quality returns on settle                                                                          |
| Parity with SVG           | Pixel parity; visual parity                                            | Visual parity at settled views, within a tolerance. A GPU layer may look simpler than its SVG renderer while speed is the priority                                    |
| Where a GPU layer draws   | A worker's `OffscreenCanvas`; the main thread in the camera frame      | The main thread, in the camera frame: a worker-drawn layer trails the SVG ones (#2066)                                                                                |
| Canvas in `foreignObject` | One SVG root with canvases inside; separate elements                   | Separate elements: #1352 dropped it after a day, #2066 needed DOM surgery to zoom smoothly                                                                            |
| Icon artwork              | Pre-baked PNG atlases; textures built at runtime from the icon symbols | Runtime from symbols: custom icons cannot be pre-baked, and one path serves built-in and custom icons alike. A style change that alters the art rebuilds the textures |

### Investigations

R1 is answered for relief and R2 is settled. The others are options for a layer after relief and block nothing.

#### R1. Cost per layer

For each layer after relief: the zoom gesture with that layer hidden, against the same map with it shown. No
difference on screen, no GPU version. The table holds the expected reasons, not measurements, except for relief.

| Layer                      | Why SVG is slow                                           | GPU approach                                                                 |
| -------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Ocean bands and waves      | Full-map masks re-rendered every frame                    | A shader over a distance-to-coast texture                                    |
| Texture, heightmap, biomes | Large textured or filtered fills                          | A pass over the cell-id raster and attribute textures (below)                |
| Relief, zoomed out         | Thousands of icons on screen at once; culling cannot help | Instanced sprites from a texture array built from the symbols in use (#2066) |

Not expected: labels, burg icons, markers, routes and rivers. Culling already keeps them cheap.

**Map data on the GPU,** if a cell layer ever moves. FMG's `pack` cells are irregular Voronoi polygons, not a grid, so per-cell data needs a
lookup per pixel:

- A **cell-id raster**: pack polygons drawn once into an integer texture, rebuilt only when the map is
  regenerated.
- **Attribute textures** indexed by cell id (height, biome, state, province), and **palettes** indexed by
  entity id (state colors). Recoloring a state changes one texel; painting changes a few.
- A **coast distance texture** from a CPU distance transform of the land mask.

The grid textures that `draw-satellite-texture.ts` builds for the 3D view are prior art. To measure: raster
size against the cell edges' look when zoomed in, and the cost of rebuilding the raster. Triangulated polygons
with per-vertex attributes stay the alternative when the raster looks blocky up close.

#### R2. Layer composition

How SVG and GPU layers share one z-order that users reorder freely.

| Option                                 | How                                                                           | For                                                                                                                   | Against                                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A. One element per layer (chosen)      | A container with one SVG root or canvas per layer                             | No grouping logic; reorder moves one element; the browser merges consecutive SVG roots into shared compositing layers | One backing store per visible canvas (about 23 MB at 1600×900, DPR 2); in WebGL2 one context per canvas, at most about 16  |
| B. Grouped runs                        | Consecutive layers of one kind share an element; regroup on reorder or toggle | Fewest canvases and contexts                                                                                          | The `LayerHost` problem: a split that depends on order, two code paths, reconciliation on every reorder                    |
| C. GPU layers in one canvas, SVG above | All GPU layers in one canvas at the bottom, one SVG root on top               | One canvas, one context, simplest compositing                                                                         | Constrains order: no SVG layer may sit between GPU layers, so users cannot reorder freely                                  |
| D. Everything on the GPU               | One canvas for the whole map; SVG only for editor feedback and export         | Fastest; one renderer, shareable with the 3D view                                                                     | Every layer and style option rewritten; the end state of many iterations, not a start                                      |
| E. `foreignObject` (ruled out)         | A canvas inside the SVG at the layer's slot                                   | Keeps one SVG root                                                                                                    | Safari bugs with transformed `foreignObject`, pointer quirks, export special cases (#1352); zoom needs DOM surgery (#2066) |
| F. three.js DOM overlays               | `CSS3DRenderer` or `SVGRenderer` around one canvas                            | Comes with three.js                                                                                                   | Overlays sit wholly above or below the canvas; no interleaving                                                             |

A is chosen: with relief on the only canvas it needs one context, and its cost was not measurable. If more GPU layers
follow, measure canvas memory and contexts again; adjacent ones may then share a canvas inside the renderer (B), never
as a system-wide split.

Every full-screen pass pays the per-pixel cost again, so adjacent GPU layers drawn as one pass are likely: the
bottom run (ocean, lakes, landmass, texture, heightmap, biomes) is rarely split by users. khalidibnwalid's
generator draws all its terrain layers in one pass, toggled by uniforms.

#### R3. GPU API and library

| Option                     | For                                                                                                                                                        | Against                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Raw WebGL2 (preferred)     | Small, stable, no dependency, runs everywhere; every working prototype used it (barrulus, khalidibnwalid, #2066)                                           | No WebGPU; one context per canvas, textures not shared between canvases; a second backend later means a rewrite        |
| three.js `WebGPURenderer`  | Already a dependency (3D view); WebGPU with an automatic WebGL2 fallback; `CanvasTarget` lets one renderer draw many canvases; can serve the 3D view later | 3D scene graph for 2D work; adds about 150 KB gzipped to startup (it loads lazily today); its WebGPU API still changes |
| Raw WebGPU plus raw WebGL2 | Full control on both                                                                                                                                       | Two renderers to write and keep consistent                                                                             |
| PixiJS v8                  | 2D-first; WebGPU and WebGL backends; sprites, polygons and text built in                                                                                   | A new production dependency; not shareable with the 3D view                                                            |
| Thin wrappers (regl, TWGL) | Less boilerplate over WebGL2                                                                                                                               | WebGL2 only                                                                                                            |

A pass over data textures needs little from a library: texture uploads, one quad, uniforms. khalidibnwalid's
whole map is about 550 lines of raw WebGL2, #2066's relief one instanced draw, and WebGPU gains little for a
fragment-bound pass. three.js becomes worth its startup cost only once the 3D view shares the renderer.

To verify: instancing and polygon throughput for R1's candidates; whether the GPU module loads lazily on first
use.

#### R4. Text

Labels stay SVG unless R1 shows they dominate after culling.

| Option                                                  | Quality                                                                                                   | Cost at scale                                                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| SVG text (today)                                        | Best: native shaping, kerning, right-to-left, CJK, any CSS font                                           | Re-layout when the zoom changes; curved text is the most expensive part                         |
| Canvas 2D `fillText`                                    | Native shaping for straight text; curved text glyph by glyph loses kerning and breaks scripts like Arabic | Fast, but redraws every frame                                                                   |
| GPU SDF text (`troika-three-text` with three.js)        | Sharp at any zoom; small sizes and large glyph sets need care; needs font files, not CSS font names       | Shaped once, scaled freely; cheap per frame, provided layout is culled first                    |
| Polotno's [render-tag](https://polotno.com/render-tag/) | Rich HTML/CSS text into Canvas 2D, including text on a path                                               | A layout engine per block: suits the legend or notes, not thousands of labels re-sized per zoom |

#### R5. WebGL2 across many canvases

Part of R2 and R3, measured on its own: one WebGL2 context per GPU canvas, each with its own programs and
textures. Frame time, memory and context limits as canvases are added, on Chrome, Safari and Firefox. Adjacent
GPU layers sharing one canvas keep the count low.

#### R6. Hit testing from data

A canvas layer has no DOM nodes to click. A spatial index over its features answers the same clicks,
tooltips and drags the SVG did, with the same priority between layers. Cell layers need little: the pack
quadtree already finds the cell under the cursor, and the hovered or selected cell, state or province reaches
the shader as a uniform. Icon layers can follow #2066: temporary `<use>` stand-ins under the cursor and
`elementFromPoint` give hits shaped like the artwork, and the stand-in carries the editor's drag.

#### R7. Export from renderers

SVG and PNG export assembled from every layer's SVG renderer into one document, in layer order, matching
today's output. Needed by the FMG 2.0 dependency anyway. A PNG can instead draw GPU layers directly, in tiles at
the export resolution, as khalidibnwalid's poster export does: faster and sharper than rasterizing SVG.

#### R8. Gesture frames

Not needed for relief: drawing its canvas at 1× while moving gained nothing. Options for a per-pixel-heavy layer,
combinable:

| Option                       | How                                                                                                                  | For                                                         | Against                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lower render scale           | GPU layers draw at 1× or below while moving, at full scale on settle                                                 | 4× fewer pixels at DPR 2; khalidibnwalid's main lever       | Softer image while moving; a visible refine on settle                                                                                                                 |
| Less detail                  | Shaders skip fine noise and small features while moving                                                              | Free to add                                                 | Small gain in khalidibnwalid's shader                                                                                                                                 |
| Reproject the last frame     | Keep the settled frame as a texture and transform it while moving; redraw on settle or when the zoom leaves 0.4–2.5× | Constant cost per frame, however heavy the layer            | Empty edges when panning past the frame; stale when zooming. For cheap layers no gain: #2066's 2× overscan cost 61 MB with no consistent smoothness win in timed runs |
| Adaptive scale               | Pick the gesture scale from the last frames' GPU time to hold the display rate                                       | Holds the frame rate on weak GPUs; full quality where cheap | A feedback loop to tune; scale may flicker                                                                                                                            |

To measure: GPU time and felt smoothness of each at DPR 2 on the heavy presets; the settle delay
(khalidibnwalid uses 150 ms); whether the settled frame needs full DPR or a cap.

## Results

Measured 2026-12-22 by [the gesture](#testing-decisions): seed 42, 1600×1000 at DPR 2, headless Chrome 159 on an M1 Pro
GPU, relief on, one run each. Before is v1.163.2, except for the 100k map.

| Map                               | Zoom in before      | Zoom in after       | Zoom out before     | Zoom out after      |
| --------------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Default, 10k cells, 12,400 icons  | 24 frames/s, 0.9 s  | 79 frames/s, 0.03 s | 67 frames/s, 0.11 s | 77 frames/s, 0.10 s |
| Cinderwood, 10k, 6,700 icons      | 20 frames/s, 1.3 s  | 54 frames/s, 0.05 s | 45 frames/s, 0.65 s | 56 frames/s, 0.14 s |
| Frostbite, 10k, 19,900 icons      | 9 frames/s, 3.3 s   | 34 frames/s, 0.5 s  | 30 frames/s, 0.74 s | 49 frames/s, 0.09 s |
| Cinderwood, 100k, 15,000 icons    | 3 frames/s, 13.7 s  | 27 frames/s, 0.7 s  | 16 frames/s, 1.7 s  | 43 frames/s, 0.3 s  |

Seconds are the lag after the last wheel event. The 100k map before is `884247687`, so its gain includes the rivers fix
of v1.163.2. Its longest freeze went from 2.1 to 0.26 s.

- **Relief costs nothing to zoom any more.** With the layer off, the default style and Frostbite run as fast as with it on
  (72–83 and 33 frames/s). The prototype's 104 on the default style was not reached with relief off either.
- **The stall is gone.** Relief dragged above emblems and goods zoomed in at 2.3 frames/s; one root per layer made it 18.6
  with relief still in SVG.
- **Phase 1 alone changed nothing else:** 23.8 against 23.7 frames/s on the default style.
- **Looks the same,** with softer edges on icons of a few pixels: SVG drew them without antialiasing by default. Art is
  512 px; 256 px was visibly soft at 20×.
- **Memory:** about 1.4 MB of GPU memory for each symbol in use, some 60 MB for a full set.
- Relief does not need culling at 100k cells.

What differs on purpose: without WebGL2 relief is not drawn, and a blur or shadow filter on relief keeps its size on the
screen instead of growing with the zoom.

### After the second pass

The same gesture on the same machine, the median of three rounds (two with the slowed CPU and at 100k). These are whole frames, the
ones in which the map had moved. The table above also counts partial ones, so its figures are too high and the two do
not compare. This display shows about 55–60 whole frames a second at most.

| Map, 10k cells if not said | Zoom in before      | Zoom in after       | Zoom out before     | Zoom out after      |
| -------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Default                    | 43 frames/s, 0.03 s | 56 frames/s, 0.02 s | 47 frames/s, 0.09 s | 56 frames/s, 0.03 s |
| Cinderwood                 | 28 frames/s, 0.04 s | 33 frames/s, 0.04 s | 32 frames/s, 0.06 s | 49 frames/s, 0.05 s |
| Frostbite                  | 17 frames/s, 0.55 s | 31 frames/s, 0.04 s | 28 frames/s, 0.06 s | 46 frames/s, 0.05 s |
| Default, 100k cells        | 25 frames/s, 0.21 s | 34 frames/s, 0.04 s | 41 frames/s, 0.12 s | 47 frames/s, 0.08 s |
| Default, CPU 4× slower     | 13 frames/s, 1.3 s  | 40 frames/s, 0.03 s | 22 frames/s, 0.30 s | 50 frames/s, 0.06 s |
| Frostbite, CPU 4× slower   | 4 frames/s, 5.1 s   | 19 frames/s, 0.36 s | 9 frames/s, 1.5 s   | 42 frames/s, 0.09 s |

Before is the map with relief alone on a canvas. The stop after the gesture, when the view settles, went from 160–880 ms
to 8–80 ms at full CPU speed. Without WebGL2 burg icons and markers are not drawn, as relief is not.

Not covered: Safari, Firefox and panning on a GPU.

## Implementation Plan

Each phase ships on its own and leaves the map working. The [100k map](#testing-decisions) is measured before the
first and after the last.

### 1. One element per layer, all SVG (done)

- The layers registry creates one SVG root per layer inside one container, keeps their order and toggles them.
  `defs` stay in one place: `url(#…)` references work across the roots of a document.
- The container takes over from `#map` and `#viewbox`:
  - the d3 zoom, the click, context menu and hover handlers, and the editors' and brushes' own handlers;
  - the camera: `Camera` writes one transform to every root;
  - pointer to map coordinates, computed from the camera rather than from an element's matrix;
  - the whole-map style filter.
- An empty part of a root lets the pointer through to the layers under it.
- Saving drops record 5 and export assembles the layers ([Dependencies](#saving-and-export)).
- About 150 `#viewbox` references in 46 files move over.
- Done when the map looks, exports and edits as before, zooms no slower, and relief dragged above emblems or goods no
  longer [stalls](#stalls-between-layers). No pixel changes, so a regression here is
  a structure problem, not a rendering one.

### 2. Relief on WebGL2 (done)

- The relief layer's element becomes a canvas. One instanced draw takes every icon (position, size, texture
  layer) from a buffer that changes only when relief or its style does; the camera is a uniform.
- Icon textures are rasterized at runtime from every symbol in use, built-in or custom, and rebuilt when a style
  changes the art.
- No culling to begin with: the prototype drew 20,000 icons without it. Cull only if the 100k map needs it.
- Clicks, tooltips and the Relief Editor's drag and brushes work from `pack.relief`
  ([R6](#r6-hit-testing-from-data)).
- The SVG renderer stays for export only.
- A lost WebGL context is restored and redrawn.
- Done when relief looks the same at a settled view, edits as before, and the frames shown match the table
  [above](#relief-canvas-in-the-layer-stack).

### 3. Stop and try it by hand (done)

- Zoom and pan the default style, Cinderwood and Frostbite on a real screen, and measure the 100k map.
- If it feels right, the work ends here.
- If lag can still be felt, find the layer by hiding layers one at a time in the same gesture (R1), and move only that
  one. Cell textures, the coast distance field, a shared terrain pass and gesture frames (R8) are built only for a
  layer that needs them.

### 4. Second pass (done)

What was left in a zoom frame after relief, each step timed against the build before it:

- **Hit testing** took half of the main thread's time: with every wheel tick the browser looks for the element under the
  pointer through all the layers. A [shield](../architecture/map-layers.md#the-shield) covers them while the map moves.
- **Burg icons and markers** share the painter relief had to itself. Markers gain nothing on a map with a hundred of them;
  with 500 they no longer cost anything.
- **The ocean** is a canvas alone: it paints pictures of an svg that is never in the page, in place of the `<image>` that
  held the waves and bands inside the layer's svg (#1967). The base, the pattern and the outline rings moved too, for
  one structure rather than speed. No picture is taken while the map moves; there were up to four in one zoom.
- **A colour filter on relief** (Frostbite) goes into the icons: over the canvas it was a pass over the whole screen.
- **Population bars** are one path for each group, not 6,400 lines.
- **Sizes that follow the zoom** are written once they are 1% off: a write lays out all the labels again.

Emblems, goods, regiments and labels stayed SVG here: each is a drawing of its own, with nothing to share (labels and
emblems moved to canvases later, see [map layers](../architecture/map-layers.md#canvas-layers)). With any one layer
hidden, Cinderwood gains 5 frames a second at best, so no layer dominates any more.

## User Stories

1. As a map author with a large map and a heavy style, I want panning and zooming to stay smooth, so that I can
   explore the whole map.
2. As a map author, I want the map to follow my gestures at once, even if detail fills in a moment later, so
   that navigation feels instant.
3. As a map author, I want every layer to look like before once the view settles, so that moving a layer to
   the GPU changes speed, not my map.
4. As a map author, I want to reorder and toggle layers freely, so that a layer's renderer never limits the
   order I choose.
5. As a map author, I want clicks, tooltips and editors to work on every layer, so that editing does not
   depend on how a layer is drawn.
6. As a map author, I want my old `.map` files to open and my SVG exports to look the same, so that the change
   costs me nothing.
7. As a map author on an older browser or a weak GPU, I want the map to work, so that nobody is locked out.

## Implementation Decisions

- **The layers registry decides the element.** A layer declares whether it is drawn as SVG or on the GPU. The
  registry creates the element, keeps the order and toggles visibility; nothing else touches the stack.
- **The camera** is one object, `Camera`. Per frame it writes the SVG transforms and asks the canvas layers to draw.
  Input handlers only update the camera; drawing happens once per animation frame.
- **One icon painter, one context for each layer.** `IconPainter` draws any layer of icons on that layer's own canvas, so
  layers keep any order. That is three WebGL contexts; Chrome allows about 16.
- **No migration.** Nothing in a `.map` describes the DOM, so old files open through the same data path as new ones.
- **A GPU layer keeps an SVG renderer** for SVG export only. That is the one place two renderers of a layer
  coexist, and export tests keep them visually aligned.
- **No work per icon per frame.** A gesture frame changes uniforms, never buffers.

## Testing Decisions

- **The gesture.** Real wheel input on a GPU at DPR 2, zooming in from 1×, where all relief is in view: 80 wheel events
  of 20 px, one every 8 ms, sent on time whether or not the page keeps up. Input that waits for the page hides the lag.
- **The measure.** Whole frames that reached the screen a second (`PipelineReporter` in a Chrome trace) and lag: the time
  from the last event sent to the last one handled. A partial frame shows the map where it was, so it does not count;
  the phase 2 figures still count them. Main-thread and GPU time explain a result, they never decide it.
- **The maps.** 10k cells on the default style, Cinderwood and Frostbite, relief on, against the SVG path in the same
  run.
- **100k cells, twice only:** once before any of this work (`884247687`) and once after all of it, on Cinderwood with
  relief on. A 100k map is too slow to test in between.
- **The hand decides.** A number that cannot be felt on a real screen is not a gain.
- `npm run benchmark` rasters on the CPU and only guards page work.
- The browser stays visible during a headed run: a hidden or occluded page throttles animation frames.
- One browser and one preset per run: the measurements are heavy enough to stall the machine.
- A GPU layer is compared with its SVG renderer at settled views by a perceptual diff with a tolerance.
- Unit tests cover the stack: order, toggling, reordering, the camera reaching every root, events reaching the
  container, export assembling one SVG in layer order.

## Out of Scope

- Raster caching of SVG in any form, and textures made from SVG bitmaps of the map. Icon artwork rasterized
  once into sprite textures is not caching and stays in scope.
- GPU labels, terrain fills and data textures: none of them is what a zoom waits for.
- Rendering the 3D view with the same renderer. Planned later, not in this work.

## Further Notes

- **WebGPU compute** fits jobs the CPU does slowly today: heightmap contours and hachures, the erosion bake.
  The distance-to-coast field is likely not one: khalidibnwalid computes it with a CPU distance transform.
- **Raster view findings** worth reusing, on the local `raster-view` branch: `createImageBitmap` rasterizes SVG
  off the main thread; an export clone must be mounted off-screen, or it flashes on screen while the export
  awaits; the ocean cache needs a way to be suspended when another renderer draws the ocean.
