# Burg preview

A burg is drawn by an outside generator, opened by a link that describes the burg. `BurgPreview`
([`burg-preview.ts`](../../src/model/political/burg-preview/burg-preview.ts)) is the only way to that link:

- `get(burg)` gives the page of the burg and the page to show in a frame, or null.
- `getShortLink(burg)` gives the link at once, for tables. It is null for Settlemaker, whose links run to 25 KB.

The link the user gave the burg comes first, then the generator of its group (`preview` of a burg group, one of
`BURG_PREVIEWS`). A new generator is an id and a name there, and a case in `BurgPreview`.

| Module           | What it does                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `watabou.ts`     | Links to the City, Village and Dwellings generators, a few switches each         |
| `settlemaker.ts` | A link with all that shapes the town: buildings, roads and water                 |
| `water-survey.ts`| The sea, lakes and rivers round a burg as the map draws them, in metres          |

## Settlemaker

The burg goes as deflated JSON after `#`, so it never reaches the server. The contract is in the
[Settlemaker docs](https://github.com/barrulus/settlemaker/tree/master/docs) (`url-api.md`, `water-context-v1.md`): send
only what it reads.

`WaterSurvey` takes a square round the burg. It reaches as far as the town can grow, and on from the shore or river the
burg stands on, as on maps of a large scale a port can be kilometres from its water. Then it

- cuts the drawn outlines of features into straight steps, within half a metre of the curve,
- sweeps the square from the top and joins the water between two shores into pieces that share their sides, as the
  contract allows no holes,
- takes the middle lines of rivers with their width at each point.

It runs on demand, in some 10 ms and at most 0.2 s, so there is nothing to prepare or keep in step with the map.

## Gotchas

- **Settlemaker zooms by itself.** Its frame takes the pointer; the reset button sends it a message. Frames of other
  pages are zoomed by the Burg Editor.
- **A level shore has no height to sweep.** The survey tilts the map by a ten-millionth, so there is none.
- **Coasts go on beyond the edge of the map**, or a town near it would get a false straight shore.
