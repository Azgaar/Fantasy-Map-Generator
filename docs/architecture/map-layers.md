# Map Layers

How the map is put together on screen: the layers registry, the elements it creates, canvas layers and
sizes that follow the zoom. The general rules for renderers are in
[architecture.md](./architecture.md#renderers-view); how a layer looks is in [style.md](./style.md).

## The registry

A map layer is one slot in the map's z-order: its element, the code that draws it, and whether it
is currently on. Layers are the unit the user toggles, reorders and saves, so they are **application
state**, not style and not world data. They live in one registry — `src/renderers/layers/layers.ts` —
which is the single source of truth for layer identity, order and visibility.

Each layer is declared exactly once, as a value in one ordered list. **Registration order is the
z-order, the init order and the draw order**, so the SVG, the Layers tab and the draw sequence
cannot drift apart. A declaration names the layer's id, whether it moves with the map (`viewbox`) or
stays on the screen (`map`), any permanent child elements and static attributes, and the `draw` /
`erase` functions.

## The stack

**One element per layer.** The map is a stack in two containers, and reordering or toggling a layer
touches its element alone. The element is named after the layer, `<id>Layer`:

```
div#map                              zoom, the whole-map filter
├─ svg#mapDefs                       every def: url(#…) works across the svg roots of a page
├─ div#viewbox                       clicks, hover, the context menu, brushes
│  ├─ div#oceanLayer.layer           a canvas layer
│  │  └─ canvas#oceanCanvas
│  ├─ svg#landmassLayer.layer        an svg layer
│  │  └─ g.camera[transform]         written by Layers.setCamera
│  │     └─ g#landmass               the layer group, which a renderer draws into
│  ├─ div#reliefLayer.layer          a canvas layer with things to point at
│  │  ├─ canvas#reliefCanvas
│  │  └─ svg#reliefStandIns
│  │     └─ g.camera > g#relief
│  └─ …
└─ svg#scaleBarLayer.layer           a layer that stays on the screen has no camera
   └─ g#scaleBar
```

- An event does not travel from one layer's root to another's: listen on the containers. An empty part
  of a layer lets the pointer through.
- What stays on the screen (the scale bar, legend boxes, coordinate labels) keeps inside the frame:
  `FrameView.getInset()` (`renderers/layers/frame/draw-frame.ts`), zero when that layer is off.
- No element carries the map's coordinates: `getMapPoint(event)` (`ui/map/map-pointer.ts`) takes them
  from the camera.
- An opacity, a mask or a filter on one layer cannot slow the ones above it down, as it does within a
  single svg root ([measurements](../prd/canvas-layers.md#stalls-between-layers)).

## Reaching a layer

Code reaches a layer's group through its `Layer`, never by a hand-written element id:

- `draw` and `erase` use the `Layer` they are given; any other code asks `Layers.get(id)`.
- `getEl()` and `getChild(id)` return the live group or a declared child and throw when it is missing;
  `find(root?, child?)` returns `null` instead, and also searches another root, such as an export
  clone, by `data-layer` and `data-group`. On the live map each is a hash lookup.
- Selectors that stay strings — `closest()`, CSS, queries on an export clone — use
  `[data-layer="…"]` and `[data-group="…"]`. In live code, get the group first and query inside it:
  an attribute selector at the document root walks the whole map.

## Canvas layers

Svg pays for every element in view in every frame, so a layer that repeats a few drawings many times,
or paints the same large picture again, is drawn on a canvas:

- **Relief, burg icons and markers** (`renderers/layers/icons/`), with WebGL2. `IconLayer` is what they share; a
  layer says which icons it has, how large they are and what they look like as svg. Buffers change only
  in `draw`; a camera frame is one draw call. A layer filter that only changes colours goes into the
  pictures of the icons: over the canvas it is a pass over the whole screen in every frame.
- **Emblems** (`renderers/layers/emblems/map-emblems.ts`), as pictures on a 2D canvas: each is a drawing of its own, so there
  is nothing for WebGL to share. `SvgPictures` draws the ones in view, a step larger than needed, and draws them for
  a new size once the map is at rest. The drawings themselves stay in `#coas`, for exports and dialogs to link.
  `MapEmblems` is the only way in: after an edit of the data, `redraw` follows it and the other emblems keep their places.
- **Trade** (`renderers/layers/trade/trade-markers.ts`), as pictures of a ship and a wagon on a 2D canvas: markers that move in
  svg have the whole map painted again with every frame. `TradeMarkers` moves them, `TradeAnimation` finds the deals and their ways.
- **The ocean** (`renderers/layers/ocean/ocean-canvas.ts`), as pictures: the whole map, and a sharp one of the view
  once the camera rests. They are taken of the svg that `getOceanVectors` writes, which is never in the page.
- **[Labels](#labels)** (`renderers/layers/labels/`), with WebGL2, letter by letter.

A layer declares `canvas` for that, and nothing else about its drawing. A `CanvasDrawing` is what the rest of the app needs
from it:

- `draw` draws the layer from the map data, `clear` turns it off, `getIconSets` names the icons to load first.
- `paint` draws a frame; `Layers.setCamera` calls it.
- `getPicture` gives the minimap an image of the whole map; a layer without it, as labels, is not on the minimap.
- `standIn` puts svg copies of what is drawn at a point, or under an id, into the layer's group, unseen,
  so a click, a tooltip or a drag finds an element as on any layer. `getMapTarget(event)` and
  `Layers.findElement(id)` ask for them.
  A layer without it, as the ocean, has no svg in the page at all.

`CanvasLayer` (`renderers/canvas/canvas-layer.ts`) is the base of the layers made of items, as icons and labels. A layer says
which items it has at a point and in a part of the map, and writes any of them as svg; the base does the rest:

- **Stand-ins** (`StandIns`). An item keeps its element while its data changes, so an editor can hold on to it. An element
  of the class `draggable` or `drag` stays wherever the pointer goes; the editor that adds the class removes it.
- **Exports.** They assemble one svg from all the layers (`Layers.toSvg`); the layer writes its items into that copy.

- **`redraw`.** After an edit of the data, it means the same on every layer: the layer shows the data as it is by the next frame.
  It does nothing while the layer is off. `draw` belongs to `Layers`.

A canvas is drawn at three times, all in `renderers/canvas/timing.ts`: with the camera (`paint`), on the next frame after a
change (`FrameTask`), and once the map is at rest (`RestTask`). `announceDrawn` tells the minimap that a canvas shows something new.

`WebGlPainter` (`renderers/canvas/webgl.ts`) is the base of what draws with WebGL2: it starts again after a lost context.
`viewport.ratio` and `fitCanvas` size every canvas over the map.

### Labels

A label is letters, and each letter is a picture the GPU puts in its place, so a zoom draws no text. `MapLabels`
(`renderers/layers/labels/map-labels.ts`) is the layer: it picks the labels to show and hands them to a `LabelCanvas`.

- A letter is drawn upright, once per 15% of size, half as large again as on the screen; the GPU shrinks and turns it.
  That keeps it sharp at any size and angle, so nothing is redrawn when the map stops: a redraw shows as a jump.
- New letters are spread over frames (`FrameBudget`); a letter not drawn yet shows its last picture.
- The outlines and shadows of a label lie under all of its letters. In svg, letters on a curve cover each other, so an
  export has the letters of an outlined label once more, over the outlines.
- A frame never loses a letter it shows: when the atlas has no room left, it is emptied and the frame drawn again, with
  smaller pictures if the letters do not fit even then.
- A group's css is its style (`InkStyle`): fonts, colors, outlines, shadows, underlines; not gradients or filters.
- Scripts that join their letters, as Arabic, are drawn word by word.
- `snapAngles` bends a label at multiples of 4°, on the map as in exports, where the browser caches letters per angle.

The parts are in `renderers/layers/labels/sprites/`: a `LabelInk` draws the letters of a group, a `LabelSetting` knows where the
letters of a label go, a `LetterAtlas` holds the drawn ones and a `LetterPainter` puts them on the canvas.

## Printing

A print is the map alone, on one page of its size; paper of another size gets it whole, scaled. `ui/map/print.ts` prepares
it: the canvases are drawn once more with the px paper needs (`viewport.isPrinting`), the labels in one go. In Chrome the
map goes into the PDF as one picture: macOS applies the svg masks of its PDFs to a corner of the page only.

## The shield

With every wheel tick the browser looks for the element under the pointer, through all the layers, which
took half of the main thread's time in a zoom frame. `Camera` covers the layers with `#mapShield` while the
map moves. A click then hides it and looks again (`getMapTarget`). It is hidden, never removed: a click
whose first element has left the page is lost.

## Saving and loading

The active set and the layer order are serialized with the map (`data[50]`) and re-applied with
`Layers.restore` on load; the load then draws every layer from the map data, as generation does.
`restore` tolerates version skew in both directions: unknown ids are ignored, and layers
the file predates slot in after their registration-order predecessor. A layer id never changes, and
it is also the id of the layer's svg group; a file carries no groups for the load to adopt. The ids
older files gave some groups (`terrs`, `regions`, `ruler`, …) live only in the migrations that read
those files (`legacyGroupId` in `services/migrations/styles-update.ts`).

## Sizes under zoom

The camera scales every map layer, so a size in map units grows with the zoom. That is
the default, and right for most content. Two kinds of drawing should not grow fully, and each has one
mechanism, both driven from `Camera` (`ui/map/camera.ts`):

- **Content that grows slower than the map**: labels, markers and burg icons. The zoom writes each
  layer's `font-size` along its curve in `ZOOM_CURVES` (`renderers/viewport/viewport.ts`), and the
  content sizes in `%` or `em` under it; an icon on a canvas takes the size from the curve. It follows
  the zoom per frame or once the gesture settles, as `viewportRedraw` says, because these layers are
  big: within a gesture a change under 1% waits. See [the style record](./style.md#the-record).
- **UI drawn over the map**: editing handles and measurers. CSS or the renderer sizes them as
  `calc(N * var(--px))`, and the zoom sets `--px`, in map units, on their containers (`CONTROL_UNITS`).
  For measurer lines and labels it is one screen pixel (`1 / scale`). For the handles — the `controls`
  layer, the measurers' points, the regiment base and rotation control, the journey overlay — it
  follows `styles.controls.options.zoomSize` on the same curves, so they grow with the content they
  edit. It updates every frame, since it restyles only those few nodes. Measurer dashes stay in map
  units: stripes that hold still on screen look like they slide while you zoom.

Both values are inherited, so the cost of a change is the subtree under the element it is set on.
Never divide by `viewport.scale` while drawing: the value is out of date after the next zoom. An export
that rescales the map sets both values on its clone for the export scale.
