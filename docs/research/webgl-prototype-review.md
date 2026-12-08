# WebGL layer prototype for review

This branch brings the relief, precipitation and population experiments onto upstream **1.161.0**, based on master `2f7c7742e2bb2058bb58a3535bc195c5acc32412` fetched on 8 December 2026. It is a renderer comparison prototype, not a proposed switch of the release default.

## Try the Netlify preview

The existing Netlify build command and publish directory stay unchanged. The `deploy-preview` context sets `VITE_WEBGL_PROTOTYPE=true`, which includes and starts the comparison panel in the production bundle. Open the PR's Netlify Deploy Preview normally; no query parameter is required. Ordinary production builds retain SVG. Append `?renderer=svg` to a preview URL to boot without the prototype.

The relief row provides:

| Mode | Preparation | Camera and drawing |
| --- | --- | --- |
| WebGL | Main thread | Main-thread WebGL drawing, integrated with the SVG camera |
| Prepared | Worker packs instance data and calculates deltas | Main-thread WebGL drawing; the worker never advances the camera |
| Cached | Same preparation worker | Overscanned canvas moves with its SVG parent; reuse during pan, refill near edges, sharpen after zoom settles |
| SVG | Upstream renderer | Current upstream SVG behavior, including retained visible relief nodes |

WebGL is the prototype's initial relief selection. Precipitation and population bars have separate WebGL/SVG/Hide controls. Their visibility follows the existing map layer state. Population's shaded-cell mode stays SVG.

For comparison, load the same map, use the Colored or Simple relief set, zoom to about 15–20×, then pan rapidly immediately after zooming. Switch modes on that map. Try selecting, dragging, resizing, copying and deleting relief icons, and switching between individual and bulk editing. Also compare export, saved-map reload, layer ordering and styles. Record the browser, GPU, display scale and map point count with observations.

## Implementation and limits

The source is under `src/experiments/native-tiles/`. Small presentation hooks in the ordinary renderers allow a native live view while exports materialize vectors from canonical map data. The integration uses current upstream layer IDs, `Layer.find`/`getChild`, and the style writer; it preserves upstream's newer SVG relief reconciliation. No production dependencies or map-format changes are added.

Prepared sends geometry packing and range calculation to a dedicated worker. It transfers the resulting arrays back; artwork extraction, texture uploads and GL command submission remain on the main thread. Stale preparation results cannot replace newer data. A preparation reply redraws using the last submitted render camera.

Cached anchors an overscanned foreignObject to its render camera. Its common SVG parent transforms both relief pixels and other map layers. Pans inside its margin need no new relief draw. Zoom temporarily scales pixels, followed by refinement after 250 ms of quiet and no active pointer. Overscan is bounded by GPU dimensions and a 16-million-pixel budget for additional margin. At 1200 × 800 and DPR 2, its 4800 × 3200 color buffer alone occupies about 61 MB, excluding textures and browser buffering. A base viewport larger than the budget gets no extra margin.

Unsupported artwork, custom relief icons, unsupported SVG effects, bulk editing and context loss use SVG fallback. The status beside each control states the active path. The earlier experiment that independently rendered in a worker remains diagnostic-only behind `?workerDiagnostics=1`; it is excluded from ordinary controls because asynchronous layer movement was uncomfortable.

The branch also retains two fixes encountered while testing: stop the invisible loading overlay after its fade, and start Dropbox authentication before serialization consumes user activation. These are covered separately from renderer behavior; no cloud credentials or test maps are included.

Cached substantially reduced relief draw calls in the earlier 1.158.0 experiment, but those automated timing runs did not establish a consistent smoothness win. Interactive feedback was more promising for both Prepared and Cached. Upstream's SVG implementation has since changed, so the old timing results are not a performance comparison against this rebased branch. A browser paint/compositing trace remains useful if deep-pan stalls persist. Physical display synchronization and comfort require interactive review.

## Local reproduction

Use Node 24 or later and the repository lockfile:

```sh
npm ci
npm run dev
```

The development server shows the prototype automatically. To reproduce the Netlify production bundle locally (POSIX shell):

```sh
NETLIFY=true VITE_WEBGL_PROTOTYPE=true npm run build
NETLIFY=true npm run preview -- --host 127.0.0.1
```

For a release control, build with `VITE_WEBGL_PROTOTYPE=false` instead. The preview URL is rooted at `/`, as it is on Netlify. Workers use Vite's bundled asset URLs; no development `.ts` imports are needed by the deployed app.

## Validation on 1.161.0

- All 2,684 unit tests in 232 files passed, including the preparation, cache geometry, relief presentation, editor and save tests.
- Production builds passed with the prototype both enabled and disabled. Scoped source lint passed.
- Prepared and Cached each passed 29 browser lifecycle checks, including real clicking/dragging, occlusion, ordering, incremental updates, editing transitions, exports, cancellation, context loss and resource release.
- The built-preview check passed all four relief modes at 20× on a 99,846-point map with 30,491 relief icons. It verified nontransparent WebGL output and loading of the compiled preparation worker.
- Built-preview precipitation/population switching passed. Full SVG export contained all 30,491 relief vectors, population lines and precipitation circles, without native canvases. Saved data contained no transient native presentation.
- The preview's SVG escape URL and the ordinary release build both booted without prototype controls. No page errors or failed local assets were recorded.

Browser checks ran sequentially in Chromium 158 with hardware ANGLE; the production check used 1200 × 800 CSS pixels at DPR 2. This verifies a local build matching the Netlify environment, not an actual hosted deploy. A hosted preview will be available after the branch is pushed and a PR triggers upstream's deployment integration.

The portable production smoke test starts its own local preview server against an existing `dist/`:

```sh
node scripts/native-tiles/check-preview.mjs --fixture=/absolute/path/to/test.map --output=/tmp/webgl-preview
```

It uses Playwright's installed Chromium by default; `--chromium=/path/to/chromium` selects a system browser. `--url=https://your-preview.example/` tests an already running preview instead of starting a server. Omit `--fixture` to use a generated map, or add `--svg-only` when testing a normal release build. Diagnostic development scripts accept `CHROMIUM_PATH` for a system browser; for example:

```sh
node scripts/native-tiles/check-layer-host.mjs --prepared --output=/tmp/webgl-prepared
node scripts/native-tiles/check-layer-host.mjs --cached --output=/tmp/webgl-cached
```

The `native-tiles` directory also preserves the earlier experimental harnesses. Some use local fixture paths or a development server on a fixed port; the production smoke test above is the review entry point. Screenshots, generated maps and raw local recovery archives are deliberately outside this branch.
