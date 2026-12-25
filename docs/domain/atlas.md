# Atlas

Export Atlas page makes printable sheets about states, provinces and burgs, one or all of a list. It is a model, a
renderer and a controller, each one class:

- `Atlas` ([`model/atlas.ts`](../../src/model/atlas.ts)) is what one page tells of a state, province or burg: the parts
  it can hold, and its figures as plain rows (`getRows`).
- `AtlasRenderer` ([`renderers/atlas-renderer.ts`](../../src/renderers/atlas-renderer.ts)) turns it into one HTML string
  (`draw`) or a picture (`toImage`): it lays out the parts, then draws the main map to fit the room left.
- `AtlasExporter` ([`controllers/atlas-exporter.ts`](../../src/controllers/atlas-exporter.ts), `open(type, id)`) has the
  dialog and the files, and passes the renderer the services that make pictures of the map and of emblems.

`options.app.export.atlas` holds the parts the user chose, null for the default ones.

## Adding a part

- A figure is an id in `ATLAS_PARTS`, its label and a method of `Atlas` named by the id.
- A small map is an id, its label and its colors in `getColorings`.

## Gotchas

- **One page at a time.** `getRegionImage` puts a copy of the map in the document, and the ids of two copies mix up, so
  never prepare two map images at once. Pages are kept as Blobs, so an export of hundreds stays out of memory.
- **Clip paths, not SVG masks.** Chrome loses parts of a mask in print.
- **The picture of a burg comes from its preview link.** An image is taken as it is; a page runs in a sandboxed frame
  with no access to the app until its canvas is drawn. Browsers draw no frames in a hidden tab, so there it waits.
  A generator with `getAtlasLink`, as [Settlemaker](burg-preview.md#settlemaker), sends its drawing as an SVG instead.
  Any other site that lets no other site read it leaves the page without the picture.
