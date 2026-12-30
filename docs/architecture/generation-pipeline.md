# Generation Pipeline

Building a world is one long, strictly ordered sequence of generator calls. The generators talk to
each other almost entirely through the two shared globals — `grid` (the raw graph on a sampling lattice,
typed as [`GridGraph`](../../src/types/grid-graph.ts)) and `pack` (the repacked graph everything
downstream is indexed against) — so **the execution order _is_ the dependency graph**: a step depends
on every earlier step that last wrote a global it reads.

That order used to live as a hardcoded call list in `generate()`, retyped by hand at every site that
rebuilds part of a map. It is now declared once, as data:

| File                                                                                                                            | Role                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`src/model/pipeline.ts`](../../src/model/pipeline.ts)                                                                          | The runner. Generic, knows nothing about generators, `pack` or `grid`                              |
| [`src/model/graph/grid-generator.ts`](../../src/model/graph/grid-generator.ts)                                                  | The `Grid` module and its siblings `Climate` and `Pack` (see below)                                  |
| [`src/model/generation-pipeline.ts`](../../src/model/generation-pipeline.ts)                                                    | The configuration: `GenerationPipeline` and `ErasePipeline` step lists                             |
| [`src/app/lifecycle.ts`](../../src/app/lifecycle.ts) → `generate()`                                                             | Drives `GenerationPipeline` and owns everything around it (seed, sizing, statistics, error dialog) |
| [`src/controllers/physical/heightmap-editor.ts`](../../src/controllers/physical/heightmap-editor.ts) → `regenerateErasedData()` | Drives `ErasePipeline`                                                                             |

## The runner

```ts
interface PipelineStep<Id extends string = string, TContext = void> {
  id: Id;
  run: (context: TContext) => unknown;
}

new Pipeline<Id, TContext>(name, steps).run(context): Promise<void>;
```

- **Registration order is the execution order** — the same rule `mapLayers`/`Layers` uses for z-order.
  `run()` iterates the array, nothing is computed or reordered behind it.
- **Steps may be async.** A step's return value is awaited, so `heightmap` (the only async step today)
  works the same as the sync ones without forcing anything else to become async.
- **Per-call parameters arrive through `context`**, not through closure state — see `GenerationContext`
  and `EraseContext`. A step that behaves differently between paths reads a flag off the context
  instead of being conditionally omitted from the list.
- **Logging and timing belong to the runner.** Each run is a `log.group(name)` with a `log.time` timer
  per step id, and every step is recorded as a `performance.measure` (the DevTools
  Performance panel shows them). Generators no longer time themselves at the top level; the timers
  that remain inside them (`expandStates`, `generateTrails`, `calculateVoronoi`, …) are sub-phase
  detail nested under their step.
- **Failures name the phase.** A throwing step is rethrown as
  `` `${pipelineName} failed at step "${id}": ${reason}` `` with the original error as `cause`.
  [`parseError`](../../src/utils/common-utils.ts) walks the `cause` chain, so the generation error
  dialog shows both the phase and the underlying stack.
- **Messages wait for the end.** A step tells the user something with `report` (`utils/notices.ts`);
  a run starts by dropping stale reports, and the caller of a run that succeeded shows its reports in
  one window once the map is drawn (`showReports` in `ui/dialog/dialog-helpers.ts`).

There is deliberately no declared dependency graph. An earlier design gave each step a `dependsOn`
list; in practice it always named the immediately preceding step — the real sequence has never been
anything but a straight line — so it added validation logic and API surface without doing any work.

## `GenerationPipeline` — build a world from scratch

Full generation builds a fresh grid from the resolved seed and extent; it never reuses the previous
map implicitly. A grid explicitly selected in the heightmap gallery is used as supplied, with its
heights cleared before terrain generation. The map and its era are named in the `lore` step, in the
bases the cultures use; a pinned name stays.

The `heightmap` step runs a template, reads a precreated image, or builds the terrain from tectonic
plates ([`tectonics/`](../../src/model/physical/tectonics/tectonics.ts)): plates carry continents
grown from crust blocks, their borders raise ranges, arcs and rifts, and rivers erode the result. It
is a pure function of the graph, the seed and `options.generation.tectonics`, where `null` lets the
seed roll the settings and `customPlates` replaces the rolled plates.
Random maps pick it and the templates by the chances in [`heightmap-templates.ts`](../../src/data/heightmap-templates.ts).

Volcanoes, hot springs, faults, earthquakes and tsunamis are placed by plate borders. The tectonic
heightmap leaves its plates with the grid; for any other one
[`Plates`](../../src/model/physical/tectonics/map-plates.ts) estimates them on the first need.
Edited plates ([`PlateDraft`](../../src/model/physical/tectonics/plate-draft.ts)) reshape the heights the map has.

`generate(config)` in `app/lifecycle.ts` resolves what the pipeline doesn't own (`setSeed`, `Options.randomize`, `applyGraphSize`), calls `await GenerationPipeline.run({graph})`, then registers the map (`registerMap` logs its summary and fires `map:generated`,
`TOTAL` timing) or shows the generation error dialog.

| Phase                    | Step ids                                        | Writes (selection)                                                              |
| ------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| Grid + heightmap         | `grid`, `heightmap`                             | `grid`, `grid.cells.h`; resets `pack`                                           |
| Hydrology base           | `markupGrid`, `depressionLakes`, `nearSeaLakes` | `grid.cells.f/t/b`, lake and ocean topology                                     |
| World position & climate | `mapSize`, `winds`, `climate`                   | `options.map.geography.*` (incl. `coordinates`), `options.map.climate.winds`, `grid.cells.temp/prec` |
| Repack                   | `regraph`, `markupPack`, `defaultRuler`         | `pack.cells.*` (**invalidates every earlier `pack` cell index**), default ruler |
| Rivers & biomes          | `rivers`, `biomes`, `featureGroups`             | `pack.rivers`, `cells.r/fl/conf`, `cells.biome`                                 |
| Climate art              | `ice`                                           | `pack.ice`                                                                      |
| Goods catalogue          | `goods`                                         | `options.map.goods`, `cells.good`                                    |
| Ranking habitability     | `rankCells`                                     | `cells.s`                        |
| Cultures                 | `cultures`, `culturesExpand`                    | `pack.cultures`, `cells.culture`                        |
| Name bases & lore        | `nameBases`, `cultureNames`, `lore`             | loads the name bases the cultures use, before anything is named; names of the cultures drawn without one; `options.map.lore`: map name and era |
| Water names              | `riversSpecify`, `featureNames`                 | river and feature (island, ocean, lake) names, which burgs are named after      |
| Settlement               | `burgs`                                         | `pack.burgs` with capitals named
| Development              | `development`                                   | `cells.development` (see [development](../domain/development.md))               |
| Population               | `populateCells`                                 | `cells.pop`
| Settlement & politics    | `states`, `routes`                              | `pack.states` with names from burgs, `pack.routes` |
| Religions                | `religions`                                     | `pack.religions`                                                                |
| Specification            | `burgsSpecify`, `routeNames`, `stateStatistics`, `stateForms` | burg types and groups, then burg names, which say what a burg's group is, and route names after them; state stats and forms (tribal titles read `cells.development`) |
| Provinces                | `provinces`, `provincePoles`                    | `pack.provinces`                                                                |
| Economy                  | `markets`, `production`, `taxes`                | `pack.markets`, `cells.market`, `pack.deals`, burg/state treasuries             |
| Overlays                 | `military`, `markers`, `zones`, `addedLabels`   | regiments, markers, zones, labels                                               |
| Finalise                 | `journeys`, `legends`                           | journeys, empty legend boxes                                                    |

Three constraints are easy to break when replicating a slice of this:

- **Goods depend on nothing pack-side** but must exist before `markets`. `Goods.generate()` keeps an
  existing catalogue (it restores the defaults only when `options.map.goods` is empty) and places deposits
  on the cells; `Goods.regenerate()` reshuffles that placement with a fresh random seed.
- **Economy depends on the whole settlement chain.** Production reads `state.culture`,
  `state.provinces`, `cells.biome`, `cells.pop`, `cells.market` and `pack.routes`. Anything that
  rebuilds burgs, states or provinces must rebuild the economy too, or markets, deals and treasuries
  reference stale or removed entities. See [`economy.md`](../domain/economy.md).
- **Population depends on development, and development depends on burgs.** Cell habitability must be ranked in order to place cultures and burgs. Once these are placed, development can be determined. Development is then used to determine rural population and also burg population, during the second `specify` stage of burg development. Population is also needed to generate states for the `generateDiplomacy` sub-step; if this was separated, it could be pushed past state generation.

```mermaid
flowchart TD
    subgraph pre["generate() — inline setup"]
        seed["setSeed<br/><i>writes: seed, Math.random</i>"]
        size["applyGraphSize<br/><i>sizes the full-map covers to options.generation.graph</i>"]
        rnd["Options.randomize<br/><i>writes: options</i>"]
    end
    seed --> size --> rnd --> gg

    gg["grid<br/><i>Grid.prepare: fresh grid, or explicit preview grid</i>"]
    hm["heightmap<br/><i>writes: grid.cells.h; resets pack</i>"]
    mg["markupGrid<br/><i>writes: grid.cells.f/t/b</i>"]
    lakes["addLakesInDeepDepressions +<br/>openNearSeaLakes<br/><i>writes: grid.cells.h/f</i>"]
    coord["Coordinates.generate<br/><i>writes: options.map.geography.*</i>"]
    winds["winds<br/><i>Climate.rollWinds; writes: options.map.climate.winds</i>"]
    climate["climate<br/><i>writes: grid.cells.temp, grid.cells.prec</i>"]
    repack["regraph + markupPack<br/><i>writes: pack.* (new graph)</i>"]
    ruler["defaultRuler"]
    rivers["rivers<br/><i>writes: pack.rivers, cells.r/fl/conf</i>"]
    biomes["biomes<br/><i>writes: pack.cells.biome</i>"]
    fg["featureGroups"]
    ice["ice"]
    goods["goods<br/><i>writes: cells.good</i>"]
    rank["rankCells<br/><i>writes: cells.s</i>"]
    cult["cultures + culturesExpand<br/><i>writes: pack.cultures, cells.culture</i>"]
    bases["nameBases + cultureNames + lore<br/><i>loads name bases; writes: options.map.lore</i>"]
    names["riversSpecify + featureNames"]
    burgs["burgs<br/><i>writes: pack.burgs</i>"]
    dev["development<br/><i>writes: cells.development</i>"]
    populate["populateCells<br/><i>writes: cells.pop</i>"]
    states["states<br/><i>writes: pack.states</i>"]
    routes["routes<br/><i>writes: pack.routes</i>"]
    relig["religions<br/><i>writes: pack.religions</i>"]
    spec["burgsSpecify + routeNames + stateStatistics + stateForms"]
    prov["provinces + provincePoles<br/><i>writes: pack.provinces</i>"]
    econ["markets + production + taxes<br/><i>writes: pack.markets, deals, cells.market</i>"]
    mil["military + markers + zones + addedLabels"]
    journeys["journeys + legends"]

    gg --> hm --> mg --> lakes --> coord --> winds --> climate --> repack --> ruler --> rivers --> biomes --> fg --> ice --> goods --> rank --> cult --> bases --> names --> burgs --> dev --> populate --> states --> routes --> relig --> spec --> prov --> econ --> mil --> journeys

    %% cross-step (non-adjacent) global dependencies
    hm -. "grid.cells.h" .-> climate
    hm -. "grid.cells.h" .-> repack
    coord -. "options.map.geography.coordinates" .-> climate
    climate -. "grid.cells.temp" .-> biomes
    climate -. "grid.cells.temp" .-> ice
    climate -. "grid.cells.prec" .-> biomes
    climate -. "grid.cells.prec" .-> rivers
    repack -. "pack.*" .-> rivers
    repack -. "pack.*" .-> rank
    biomes -. "cells.biome" .-> rank
    biomes -. "cells.biome" .-> econ
    rank -. "cells.s" .-> cult
    rank -. "cells.s" .-> burgs
    rank -. "cells.s" .-> populate
    cult -. "pack.cultures" .-> burgs
    cult -. "pack.cultures" .-> populate
    cult -. "pack.cultures" .-> states
    burgs -. "pack.burgs" .-> populate
    burgs -. "pack.burgs" .-> states
    burgs -. "pack.burgs" .-> routes
    burgs -. "pack.burgs" .-> econ
    states -. "pack.states" .-> prov
    states -. "pack.states" .-> econ
    goods -. "options.map.goods" .-> econ
    routes -. "pack.routes" .-> econ
```

## `ErasePipeline` — heightmap edited, everything downstream regenerated

Exiting the heightmap editor in **erase** mode clears `pack.cultures/burgs/states/provinces/religions`
and runs `ErasePipeline.run({erosion})`. It is a second generate over the freshly edited
`grid.cells.h`: the same steps, in the same order, from `markupGrid` to `zones`.

It is a separate list, not a slice of `GenerationPipeline` — the ids are typed as `PipelineStepId`, so
a step id that does not exist in the canonical list is a compile error, but the two lists are kept in
sync by hand. Differences, all deliberate:

- **Dropped:** `grid`, `heightmap` (the user just edited the heights), `mapSize`
  and `defaultRuler` (map bounds don't change on an edit), `lore` (the map keeps its name), `addedLabels`, `journeys` and `legends` (not touched).
- **`erosion` context:** `addLakesInDeepDepressions` and `openNearSeaLakes` run only when erosion is
  allowed; `rivers` calls `Rivers.generate(erosion)` and, when it isn't, snaps `pack.cells.h` back to
  the grid heights wherever the land/water side didn't flip.
- **`winds` is dropped:** the prevailing winds are rolled once, for a new map; `climate` reruns with the
  winds the map has.
- Redrawing is not part of the pipeline: `finalizeHeightmap()` draws `ocean`, `landmass`, `lakes` and
  `coastline` after the mode handler returns, for all three modes.

## Paths that are not pipelines

Three other places rebuild a large slice of a map by hand. They are not (yet) expressed as pipelines,
and each one is a site that can silently fall behind when a generation step is added.

| Concern                       | Full generate              | Erase                      | [Keep](../../src/controllers/physical/heightmap-editor.ts) | [Risk](../../src/controllers/physical/heightmap-editor.ts) | [Resample](../../src/model/resample.ts) |
| ----------------------------- | -------------------------- | -------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------- |
| Driver                        | `GenerationPipeline`       | `ErasePipeline`            | `restoreKeptData()`                                        | `MapRestoration.applyHeights()`                            | `Resampler.process()`                   |
| Grid rebuilt                  | ✅                         | ❌                         | ❌                                                         | ❌                                                         | ✅ (new dimensions)                     |
| `markupGrid`                  | ✅                         | ✅                         | ❌                                                         | ✅                                                         | ✅                                      |
| `regraph` (pack rebuilt)      | ✅                         | ✅                         | ❌                                                         | ✅                                                         | ✅                                      |
| Rivers                        | generate                   | generate (parameterized)   | keep                                                       | generate _or_ restore                                      | restore                                 |
| Biomes                        | `define`                   | `define`                   | keep                                                       | restore, compute where new                                 | restore, compute where new              |
| Cultures / burgs / states / … | generate                   | generate                   | keep                                                       | restore                                                    | restore                                 |
| Economy                       | generate                   | generate                   | keep                                                       | rebuild                                                    | rebuild                                 |
| Coastline can change          | ✅                         | ✅                         | ❌                                                         | ✅                                                         | ✅                                      |

- **Keep** is the minimal path: it copies edited grid heights into the existing pack cells via
  `pack.cells.g` and touches nothing else, which is why the coastline cannot change.
- **Risk** and **Resample** rebuild the graph, so every stored pack cell id becomes meaningless. Both
  take a `MapRestoration.snapshot()` before the rebuild and hand it to `MapRestoration.restore()`
  after it ([`map-restoration.ts`](../../src/model/map-restoration.ts)). Both run inside
  `MapRestoration.transaction()`: if anything throws, `grid`, `pack`, `options.map` and the graph
  overrides are put back as they were, and the caller tells the user the map is unchanged. A rebuild
  must therefore build a new `pack` object, never change the old one. Risk restores with the
  identity projection on the same grid; Resample generates a fresh grid for the target size,
  resamples height/temp/prec from the parent by inverse projection and restores through the
  transform or submap projection.

### Map restoration

`restore` finds every cell id again by position, never by index:

- **Heights**: in Risk mode without water erosion, a cell whose grid height the edit did not change
  keeps the snapshot's eroded height at its place; edited cells take the heights as drawn.
- **Cells**: a cell takes its data from the nearest snapshot cell of the same land/water type within
  two cell spacings. New land too far from old land is left unclaimed and gets a computed biome.
- **Matching**: features and regenerated rivers are matched to old ones by shared cells, one to one and
  best overlap first. A pair matches when the overlap is most of the old one as it lies now or most of
  the new one, so an entity that shrank or grew is found again, and of a split one the biggest part.
- **Features**: a new feature takes the user data (name, note, coastline, tags, chosen subtype and
  group) of the matched old feature of its type. The matches map old feature ids to new ones for the
  entities that refer to a feature.
- **Burgs** keep their place or move to the nearest free land cell, capitals first; a burg is removed
  only when no land is left for it. Feature and port water are found again.
- **Centers**: states and provinces center on their capital. One whose capital left the map takes its
  most populous burg as the new capital. A state with no burg left founds one at its center; a province
  with none keeps its center while it is its own, else moves to its pole. Cultures and religions
  keep their origin while it is land on the map. An entity left without cells is removed, but a culture
  or religion that held none before stays, its origin moved to the nearest land if it is not on land.
- **Paths**: route and journey points keep the cell they were routed through while it is under or next
  to the point, else they take the cell under it. Where two consecutive cells are no longer neighbors,
  the cells between are filled in, on the line the path is drawn along where it crosses them. Rivers keep
  their anchors and pass each cell once. They start and end where their course leaves and reaches the sea,
  so a river whose land sank ends at the new coast; one with no land left is dropped. A river ends with -1
  only off the map: an old outlet the map now shows becomes its last cell. With `rivers: "generate"`
  they are generated for the new graph around the locked ones, which keep their course up to where it
  now runs into the sea; each generated river takes the name, type, note, tags and label of the matched
  old river.
- **Labels**: a custom label path and offset follow the projection; a default label stays default.
- **Relief**: icons stay, except where land went under the sea, unless the icon is in the marine biome's
  pool; land raised from the sea gets relief placed. Resample places all relief anew for its scale.
- **Zones** take every cell whose snapshot cell was in the zone, markers the cell under them and regiments
  the cell under their old one.
- **Economy**: goods and markets with a living center burg are kept, everything cell-bound is rebuilt.

Partial regenerations triggered from the UI (`regenerate` methods on the generator modules,
[`map-update.ts`](../../src/services/migrations/map-update.ts) migrations,
[`update-climate.ts`](../../src/model/physical/climate/update-climate.ts) for the World and Climate Editors and the Assistant) do not
replicate the pipeline, but they belong to the same dependency graph — check whether their scope
reaches a phase you change.

## Adding a new generation step

1. Add a `{id, run}` entry to `pipelineSteps` in `generation-pipeline.ts`, at the correct phase
   boundary. `generate()` in `app/lifecycle.ts` does not sequence generator calls any more.
2. If the step runs **after `regraph`**, add it to `erasePipelineSteps` at the matching boundary —
   otherwise the feature is missing from every map that went through the heightmap editor.
3. If the step's output is cell-indexed or stores a cell id, restore it in `MapRestoration.restore()`:
   per-cell arrays in `restoreCells`, entities in their own step, each id found again by position.
   Call the generator directly only when the output cannot be recovered from the snapshot, and prefer
   a partial method (cf. `Markets.expand`) over a full regeneration.
4. Teach [`MapIntegrity`](../../src/model/map-integrity.ts) the step's ids and run
   `map-restoration.scenarios.test.ts`, which restores real maps and fails on any id the restore breaks: a
   missed id does not throw, it silently points at an unrelated cell. See
   [the test plan](../prd/map-restoration-tests.md).
5. Add a version-bump migration in [`map-update.ts`](../../src/services/migrations/map-update.ts) so older
   saves gain the new fields on load.
6. Update the phase table above.

## The grid modules

Everything that builds or reads the raw graph lives in five sibling modules, each an exported
singleton like `Features`, `Rivers` and the other generators:

### `Grid` — [`grid-generator.ts`](../../src/model/graph/grid-generator.ts)

| Method                                                        | Role                                                                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `prepare(graph?)`                                             | set the generation grid, creating a fresh graph or clearing a supplied preview's heights                |
| `generate(seed, settings?)`                                   | lattice points, boundary and Voronoi diagram for a fresh graph; settings default to `options.map.graph` |
| `rebuildGraph(graph)`                                         | restore cells and vertices of a saved graph from its points                                             |
| `resetHeights(graph)`                                         | blank the heightmap, keeping the graph                                                                  |
| `getCellsDesired()`                                           | the cell count requested in the options                                                                 |
| `findCell(x, y)` / `findAll(x, y, radius)` / `getPolygon(id)` | exact Voronoi lookups, starting from the lattice slot; all take an optional graph                       |
| `addDeepDepressionLakes()` / `openNearSeaLakes()`             | lake topology over `grid.cells.h/t/f` and `grid.features`                                               |

### `Climate` — [`climate/climate.ts`](../../src/model/physical/climate/climate.ts)

The climate is a pure function of the heights and of the inputs in `options.map.climate` (see
[the PRD](../prd/climate.md)). `rollWinds()` is the `winds` step: it turns Earth's prevailing winds
gently for a new map, or keeps the pinned ones. `generate()` is the `climate` step: it solves winds,
currents, temperature and precipitation on a raster and writes the annual baseline to
`grid.cells.temp` and `grid.cells.prec`. It rolls nothing: it reseeds `Math.random` from the map seed,
so the steps after it roll the same whatever the heightmap took.

Nothing else of the climate is stored. `at(day)` gives winds, currents and the climate of a day of the
year for the renderers, `getDay(day)` and `getMonths(cell)` the same per grid cell; all derive from the
saved inputs on first use and are kept until an input changes. `compute(heights, coarse)` returns the
baseline other heights would get, for previews, and touches neither the grid nor the random sequence.
The model never touches the DOM.

### `Coordinates` — [`coordinates.ts`](../../src/model/physical/coordinates.ts)

`generate()` is the `mapSize` pipeline step. It combines `options.generation.geography` with
the template and terrain, writes `options.map.geography`, then calls `calculate()` to derive
the latitude/longitude box before climate generation. A nullable request means automatic selection;
a numeric request fixes the value. Pins have already been resolved by `Options.randomize()`, so
the generator depends only on generation inputs and world data. `calculate()` also serves map
edits and loading a file that has no coordinate box.

### `Pack` — [`pack-generator.ts`](../../src/model/graph/pack-generator.ts)

`generate()` is the `regraph` step: it repacks the grid into `pack`, dropping deep ocean points and
splitting coastal cells so the packed graph is denser exactly where the map needs it.

It also owns the spatial lookups against the packed graph, mirroring `Grid`'s: `findCell(x, y, radius?)`
and `findAll(x, y, radius)` (both backed by one cached quadtree per graph, rebuilt when the cell points
are replaced) and `getPolygon(cellId)`. Each takes an optional graph, defaulting to the global `pack`.

## `Population` — [`population-generator.ts`](../../src/model/society/population-generator.ts)

`rankCells()` is the `rankCells` step: it scores every land cell — biome habitability, river flux,
elevation, what it is coastal to and the goods around it — into `cells.s`. Everything placed by habitability score (cultures, burgs, states) reads it, so it has to run after `biomes` and `goods` and before `cultures`.

It runs outside the pipeline too:
`Burgs.regenerate()` and `Population.regenerate()` re-rank the cells before replacing burgs.

Actual populations are determined based on cultures and development levels, along with the habitability score serving as a population *density*.
