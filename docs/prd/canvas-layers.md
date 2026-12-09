# PRD — Canvas Layers

**Status: draft.**

## Recommended Implementation

What the experiments so far conclude ([Done](#done)). The evidence is below; R1, R2 and R8 still set the numbers.

- **Cull first, keep SVG where culling works.** Labels, burg icons, markers, routes and rivers stay SVG
  (barrulus's fork). The ocean `<image>` cache (#1967) stays until a GPU ocean replaces it.
- **GPU from map data, never from SVG bitmaps.** Producing bitmaps from SVG stays slow (raster view); a CSS
  camera only wins when the CPU rasters.
- **Raw WebGL2 in one small module.** Every working prototype is raw WebGL2: khalidibnwalid's whole terrain in
  about 550 lines, #2066's relief in one instanced draw. WebGPU gains little on fragment-bound passes, and
  three.js waits until the 3D view shares the renderer ([R3](#r3-gpu-api-and-library)).
- **Main thread, in the camera frame.** `zoom.ts` writes the SVG transforms and draws the GPU layers in the
  same callback. No worker-owned canvas, no overscanned pixel cache (#2066).
- **One element per layer.** A GPU layer is its own canvas in the layer stack, never in a `foreignObject`
  (#1352, #2066). Adjacent terrain layers share one canvas and one pass, toggled by uniforms (khalidibnwalid).
- **Render scale is the gesture lever.** While the camera moves, GPU layers draw at 1×; full DPR returns on
  settle, after about 150 ms.
- **Cell layers read data textures:** the cell-id raster, attribute textures and a coast distance field from a
  CPU distance transform. Edits update texels; hover and selection are uniforms.
- **Layers in order**, each behind a switch and kept only if it beats SVG in GPU time:
  1. Ocean bands and waves: a shader over the coast distance field.
  2. Texture, heightmap and biomes, in the same pass over the cell-id raster.
  3. Relief: #2066's draw (instanced sprites, one call), culled on the CPU first, with a texture array
     rasterized at runtime from every symbol in use, built-in or custom, and rebuilt when a style changes the
     art. It must beat the keyed SVG reconcile, not #2066's older baseline.
- **Precipitation and population stay SVG:** they are cheap there (#2066).
- **Clicks from data.** Cells through the pack quadtree; icons through #2066's `<use>` stand-ins and
  `elementFromPoint`, which keep the editors' drag.
- **Export from the SVG renderers** (R7): the one place a GPU layer has a second renderer.
- **Not to repeat:** per-style SVG fallbacks for a GPU layer, mode switches and comparison panels in shipped
  code (#2066); unculled CPU work per frame and an order-dependent split of `#map` (barrulus's fork); a mesh
  rebuilt on every draw and pre-baked atlases (#1352); speed judged on CPU raster or by frame intervals.

## Problem Statement

Big maps with heavy styles are slow to navigate. On an Apple M1 Pro at DPR 2, a 10k-cell map on Frostbite
pans at 30–48 ms a frame when zoomed out; a 100k-cell map with relief on Cinderwood is far worse. The cost is
the browser painting SVG on the main thread: full-map masks (ocean bands and waves), filters (halos, shadows),
large textured fills and dense icons. The map is one SVG root whose camera is a transform on `#viewbox`, so
every frame of a gesture repaints all of it.

Node count is no longer the main problem: labels, relief, burg icons, markers, routes and rivers are already
viewport-culled. What is left is the per-pixel cost of the layers that culling cannot reduce.

What users judge is perceived performance: the map follows the hand during a gesture and never stalls. For now speed comes first and rendering quality second: a gesture frame may be coarser as long as it arrives on time, and full quality returns when the view settles.

## Solution

**Canvas Layers.** The map is drawn per layer: a layer is either SVG, as today, or drawn on the GPU straight
from map data. Layers move to the GPU one at a time, heaviest per-pixel cost first; the rest stay SVG.

The preferred shape, to be confirmed by the [required investigations](#required-investigations):

- **One element per layer.** A container holds one child per layer in z-order: an SVG root or a canvas.
  Reordering moves one element, toggling shows or hides one. Alternatives: [R2](#r2-layer-composition).
- **One camera.** Each camera frame writes the transform to every visible SVG root and redraws every visible
  canvas.
- **Speed over quality during gestures.** While the camera moves, GPU layers draw at a lower render scale and with less detail; on settle they redraw at full scale. Alternatives: [R8](#r8-gesture-frames).
- **Data as textures.** A GPU layer reads map data from textures: a cell-id raster and per-cell attributes. Its frame cost depends on pixels, not on cell count; an edit updates a few texels; hover is a uniform.
- **Raw WebGL2.** One small map renderer module draws every canvas layer, one context per canvas, with no
  library. It runs on every browser FMG supports, and a pass over data textures gains little from WebGPU.
  Alternatives: [R3](#r3-gpu-api-and-library).
- **Editing.** Editors keep their SVG feedback in `#debug`, the top SVG layer. A canvas layer answers clicks
  from map data, not from the DOM ([R6](#r6-hit-testing-from-data)).

## Dependencies

### FMG 2.0: map data separated from rendering

Canvas Layers lands only once a `.map` no longer depends on its stored SVG. Then the map's DOM is not part of
the file format and can change shape without migrating a single file.

Since v1.156.0 a current file no longer does: loading draws every layer from the map data into the live `#map`, and
record 5 is read only by the auto-update migration of older files. Saving still writes it as a temporary safety
measure for the next few versions.
Splitting `#map` into per-layer roots while that holds would mean migrating every old file's SVG into the new
structure, and keeping that migration forever.

Done when:

1. Every layer has a stateless renderer that draws it from map data and styles, and loading redraws every
   layer instead of adopting stored SVG.
2. Loading ignores record 5; saving stops writing it (or writes it only for older generator versions to read).
3. `auto-update.ts` migrates data and styles only, never SVG.
4. SVG and PNG exports are built from the renderers, not by cloning `#map`.

This is the FMG 2.0 goal "make world data independent from SVG / DOM manipulation"
([architecture](../architecture/architecture.md)). It is worth doing for its own sake: smaller files, no
SVG-shaped migrations, and alternative renderers become possible.

### Other dependencies

- **Viewport culling everywhere it applies.** GPU layers must cull before they draw (barrulus's lesson), using
  the same bounds as the viewport renderer.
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

#### Settled

| Question                  | Options                                                                | Choice                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Raster or GPU-native      | SVG raster caching; textures of SVG bitmaps; GPU rendering from data   | GPU from data, per layer                                                                                                                                              |
| WebGPU only               | WebGPU only; WebGPU with a WebGL2 fallback; WebGL2 only                | WebGL2 only: WebGPU is missing on older Safari, parts of Firefox and older tablets, and gains little on these passes. WebGPU returns only with a measured gain        |
| Speed or quality          | Full quality every frame; speed first, quality on settle               | Speed first. Gesture frames may drop render scale and detail; full quality returns on settle                                                                          |
| Parity with SVG           | Pixel parity; visual parity                                            | Visual parity at settled views, within a tolerance. A GPU layer may look simpler than its SVG renderer while speed is the priority                                    |
| Where a GPU layer draws   | A worker's `OffscreenCanvas`; the main thread in the camera frame      | The main thread, in the camera frame: a worker-drawn layer trails the SVG ones (#2066)                                                                                |
| Canvas in `foreignObject` | One SVG root with canvases inside; separate elements                   | Separate elements: #1352 dropped it after a day, #2066 needed DOM surgery to zoom smoothly                                                                            |
| Icon artwork              | Pre-baked PNG atlases; textures built at runtime from the icon symbols | Runtime from symbols: custom icons cannot be pre-baked, and one path serves built-in and custom icons alike. A style change that alters the art rebuilds the textures |

### Required investigations

#### R1. Cost per layer

Frame time on a 100k-cell map with relief, Cinderwood and Frostbite, at 2× and 8× zoom, with each layer
turned off in turn: headed Chromium on a GPU at DPR 2, one preset per run. Picks the first GPU layers. Each
candidate's GPU approach then gets a GPU-time budget in nanoseconds per device pixel.

Expected first candidates:

| Layer                      | Why SVG is slow                                           | GPU approach                                                                 |
| -------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Ocean bands and waves      | Full-map masks re-rendered every frame                    | A shader over a distance-to-coast texture                                    |
| Texture, heightmap, biomes | Large textured or filtered fills                          | A pass over the cell-id raster and attribute textures (below)                |
| Relief, zoomed out         | Thousands of icons on screen at once; culling cannot help | Instanced sprites from a texture array built from the symbols in use (#2066) |

Not expected: labels, burg icons, markers, routes and rivers. Culling already keeps them cheap.

**Map data on the GPU.** FMG's `pack` cells are irregular Voronoi polygons, not a grid, so per-cell data needs a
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
| A. One element per layer (preferred)   | A container with one SVG root or canvas per layer                             | No grouping logic; reorder moves one element; the browser merges consecutive SVG roots into shared compositing layers | One backing store per visible canvas (about 23 MB at 1600×900, DPR 2); in WebGL2 one context per canvas, at most about 16  |
| B. Grouped runs                        | Consecutive layers of one kind share an element; regroup on reorder or toggle | Fewest canvases and contexts                                                                                          | The `LayerHost` problem: a split that depends on order, two code paths, reconciliation on every reorder                    |
| C. GPU layers in one canvas, SVG above | All GPU layers in one canvas at the bottom, one SVG root on top               | One canvas, one context, simplest compositing                                                                         | Constrains order: no SVG layer may sit between GPU layers, so users cannot reorder freely                                  |
| D. Everything on the GPU               | One canvas for the whole map; SVG only for editor feedback and export         | Fastest; one renderer, shareable with the 3D view                                                                     | Every layer and style option rewritten; the end state of many iterations, not a start                                      |
| E. `foreignObject` (ruled out)         | A canvas inside the SVG at the layer's slot                                   | Keeps one SVG root                                                                                                    | Safari bugs with transformed `foreignObject`, pointer quirks, export special cases (#1352); zoom needs DOM surgery (#2066) |
| F. three.js DOM overlays               | `CSS3DRenderer` or `SVGRenderer` around one canvas                            | Comes with three.js                                                                                                   | Overlays sit wholly above or below the canvas; no interleaving                                                             |

To measure for A, B and C: frame time and GPU memory with 1, 4, 8 and 15 canvases; context behaviour of the
WebGL2 fallback; reorder and toggle cost; GPU time of adjacent GPU layers as separate full-screen passes against
one merged pass. A is preferred unless canvas memory, contexts or per-pixel cost rule it out; then B only for
adjacent GPU layers, inside the renderer, not as a system-wide split.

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

Perceived speed is decided while the camera moves. Options, combinable:

| Option                       | How                                                                                                                  | For                                                         | Against                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lower render scale (default) | GPU layers draw at 1× or below while moving, at full scale on settle                                                 | 4× fewer pixels at DPR 2; khalidibnwalid's main lever       | Softer image while moving; a visible refine on settle                                                                                                                 |
| Less detail                  | Shaders skip fine noise and small features while moving                                                              | Free to add                                                 | Small gain in khalidibnwalid's shader                                                                                                                                 |
| Reproject the last frame     | Keep the settled frame as a texture and transform it while moving; redraw on settle or when the zoom leaves 0.4–2.5× | Constant cost per frame, however heavy the layer            | Empty edges when panning past the frame; stale when zooming. For cheap layers no gain: #2066's 2× overscan cost 61 MB with no consistent smoothness win in timed runs |
| Adaptive scale               | Pick the gesture scale from the last frames' GPU time to hold the display rate                                       | Holds the frame rate on weak GPUs; full quality where cheap | A feedback loop to tune; scale may flicker                                                                                                                            |

To measure: GPU time and felt smoothness of each at DPR 2 on the heavy presets; the settle delay
(khalidibnwalid uses 150 ms); whether the settled frame needs full DPR or a cap.

## Implementation Plan

| Phase              | Work                                                                                                                                                                                                                                         | Depends on              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 0. Investigate     | R1–R8, as spikes outside the main code                                                                                                                                                                                                       | Nothing; can start now  |
| 1. Data-only maps  | Every layer redrawn from data on load; record 5 ignored; exports built from renderers (R7)                                                                                                                                                   | FMG 2.0 work            |
| 2. Layer stage     | The registry creates one element per layer (or R2's choice), all SVG; single-root assumptions migrated (46 files, about 146 `#viewbox` references, 21 to `#map`); the whole-map style filter moves to the container. Same pixels, same speed | Phase 1, R2             |
| 3. Map renderer    | The GPU renderer singleton (R3's choice), the shared camera, gesture frames (R8), map data as textures, hit testing from data (R6). No layer moved yet                                                                                       | Phase 2, R3, R5, R6, R8 |
| 4. First GPU layer | R1's top candidate, likely ocean bands and waves, behind a per-layer switch; visual parity with its SVG renderer; measured against it in GPU time                                                                                            | Phase 3, R1             |
| 5. More layers     | One at a time, each kept only if the measurement shows a clear gain                                                                                                                                                                          | Phase 4                 |
| Later              | three.js or WebGPU once the 3D view shares the renderer; WebGPU compute for fields the CPU makes slowly                                                                                                                                      | Phase 3                 |

Each phase ships on its own and leaves the map working. Phase 2 changes no pixels, so a regression there is a
structure problem, not a rendering one.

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
- **A map renderer singleton** owns the WebGL2 contexts, one per GPU canvas, and the shared camera. A GPU
  layer gives it a draw function and its data; it does not own a context.
- **The camera** stays in `zoom.ts`. Per frame it writes the SVG transforms and asks the map renderer to draw.
  Input handlers only update the camera; drawing happens once per animation frame.
- **Speed first.** The map renderer owns the render scale: lower while the camera moves, full on settle
  ([R8](#r8-gesture-frames)). A GPU layer may also skip detail while moving.
- **Map data as textures.** The map renderer owns the cell-id raster and the attribute textures, rebuilt on
  regenerate and updated texel by texel on edits. Hover and selection are uniforms, never uploads.
- **No migration.** Nothing in a `.map` describes the DOM once the FMG 2.0 dependency is met, so old files open
  through the same data path as new ones.
- **A GPU layer keeps an SVG renderer** for SVG export only. That is the one place two renderers of a layer
  coexist, and export tests keep them visually aligned.
- **Culling first.** A GPU layer culls on the CPU before it uploads or draws, with the viewport renderer's
  bounds.

## Testing Decisions

- Every performance claim comes from headed Chromium on a GPU at DPR 2, against the current SVG path, with
  interleaved rounds and medians. `npm run benchmark` rasters on the CPU and only guards page work.
- Perceived performance is judged on gesture frames: the 95th-percentile frame during pan and zoom, main-thread
  time per frame, and GPU time per layer from timer queries (`EXT_disjoint_timer_query_webgl2`). Frame intervals alone can hide GPU cost.
- The browser stays visible during a run: a hidden or occluded page throttles animation frames.
- One browser and one preset per run: the measurements are heavy enough to stall the machine.
- A GPU layer is compared with its SVG renderer at settled views by a perceptual diff with a tolerance.
  Gesture frames are not compared.
- Unit tests cover the stack: order, toggling, reordering, the camera reaching every root, export assembling
  one SVG in layer order.

## Out of Scope

- Raster caching of SVG in any form, and textures made from SVG bitmaps of the map. Icon artwork rasterized
  once into sprite textures is not caching and stays in scope.
- GPU labels and burg icons, unless R1 shows they dominate after culling.
- Rendering the 3D view with the same renderer. Planned later, not in this work.

## Further Notes

- **WebGPU compute** fits jobs the CPU does slowly today: heightmap contours and hachures, the erosion bake.
  The distance-to-coast field is likely not one: khalidibnwalid computes it with a CPU distance transform.
- **Raster view findings** worth reusing, on the local `raster-view` branch: `createImageBitmap` rasterizes SVG
  off the main thread; an export clone must be mounted off-screen, or it flashes on screen while the export
  awaits; the ocean cache needs a way to be suspended when another renderer draws the ocean.
