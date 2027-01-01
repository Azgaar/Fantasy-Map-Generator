# Burg preview

A burg is drawn by an outside generator, opened by a link that describes the burg. All generators are used the same way:

```
Burg Editor, Burgs Overview, Atlas  →  BurgPreview.get(burg)  →  PreviewGenerator  ←  Settlemaker, Watabou, Magna Urbis…
```

- `PreviewGenerator` ([`types/burg-preview.ts`](../../src/types/burg-preview.ts)) is the contract: a link for a burg, the
  page to show in a frame, and how that page acts in a frame. The app and the generators depend on it, and neither on
  the other.
- `BurgPreview.get(burg)` ([`burg-preview.ts`](../../src/model/political/burg-preview/burg-preview.ts)) picks the page:
  the link the user gave the burg, else one of the generator its group uses (`preview` of a burg group), else null. A
  link the user gave to a site of a known generator is shown as the pages of that generator are.
- `PREVIEW_GENERATORS` names the generators by the ids stored in groups. A new one is a class that implements the contract
  and a line there. A check of an id or a site anywhere else is a trait missing from the contract.

| Module           | What it does                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `watabou.ts`     | The City, Village and Dwellings generators, a few tags each                      |
| `settlemaker.ts` | A link with all that shapes the town: buildings, roads and water, up to 25 KB    |
| `magna-urbis.ts` | A link with the buildings, climate and culture, and the ways of the shore, river and roads, about 1 KB |
| `water-survey.ts`| The sea, lakes and rivers round a burg as the map draws them, in metres          |

## Preview styles

Each generator can list the styles its links accept. Burg Groups stores the choice as `previewStyle` beside the group's
`preview` generator. The copy button applies the style to all groups using that generator. The Burg Editor changes the
style of the current group immediately. Custom links keep their own appearance.

The first style in each list, Natural, is used when the group has no recognized choice. Watabou City calls it
`style=natural` and Watabou Village calls it `style=default`.

## Settlemaker

The burg goes as deflated JSON after `#`, so it never reaches the server. The contract is in the
[Settlemaker docs](https://github.com/barrulus/settlemaker/tree/master/docs) (`url-api.md`, `water-context-v1.md`): send
only what it reads. The `group` field selects the main building for `fort`, `monastery`, `caravanserai` and `trading_post`.

Generated links include `?theme=<name>` before the survey fragment. FMG sends `theme=natural` for Natural
because Settlemaker uses Medieval when the theme is omitted.

For an Atlas page, `getAtlasLink` adds `atlas=1` and keeps the theme and survey fragment. The Atlas loads the viewer in a hidden
frame and requests the drawing with `settlemaker:export-svg`. It accepts a `settlemaker:svg` reply only from that frame
and origin, then converts the SVG blob to the same JPEG format as other previews. The viewer renders the survey in
the browser, so FMG needs no cross-origin HTTP read permission.

`WaterSurvey` takes a square round the burg. It reaches as far as the town can grow, and on from the shore or river the
burg stands on, as on maps of a large scale a port can be kilometres from its water. Then it

- cuts the drawn outlines of features into straight steps, within half a metre of the curve,
- sweeps the square from the top and joins the water between two shores into pieces that share their sides, as the
  contract allows no holes,
- takes the middle lines of rivers with their width at each point.

It runs on demand, in some 5 ms, so there is nothing to prepare or keep in step with the map. A coast is parsed once and
kept until it changes, as tables make the links of all burgs.

## Gotchas

- **Magna Urbis gives no picture to an Atlas page** (`noAtlas`), so the Atlas skips it rather than wait for the timeout. Once
  the site can send its drawing, give it a `getAtlasLink` instead.
- **Watabou City reads only `tags`.** Old links with switches (`walls=1&size=17`) still open, but always as a medium city.
- **Some pages zoom by themselves** (`resetMessage`). Their frame takes the pointer, and the reset button sends them the
  message. Frames of all other pages are zoomed by the Burg Editor, those drawn on a `canvas` without a resize.
- **A level shore has no height to sweep.** The survey tilts the map by a ten-millionth, so there is none.
- **Coasts go on beyond the edge of the map**, or a town near it would get a false straight shore.
