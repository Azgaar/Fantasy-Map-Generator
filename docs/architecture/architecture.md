# Architecture

How the Fantasy Map Generator is built and where it is heading: the layers, the rules between them and the reasons.
It describes the target, a modular, typed and testable system with clear separation of concerns; some code has not
reached it yet (see the [migration plan](#migration-plan)).

This is a general guide. How one subsystem or feature works, with its modules and gotchas, belongs in its own document:

| Topic                                           | Document                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| Writing a module: placement, imports, skeletons | [module-guide.md](./module-guide.md)                               |
| The world data, field by field                  | [data-model.md](./data-model.md)                                   |
| The order of generation                         | [generation-pipeline.md](./generation-pipeline.md)                 |
| Options: scopes, storage, validation            | [configuration.md](./configuration.md)                             |
| Map layers, canvas layers, sizes under zoom     | [map-layers.md](./map-layers.md)                                   |
| The style record, presets, the Style editor     | [style.md](./style.md)                                             |
| Icon sets, custom icons, emblems                | [icons.md](./icons.md)                                             |
| Dialogs, tables, tokens, components             | [ui-style-guide.md](./ui-style-guide.md)                           |
| Interface text and languages                    | [translation.md](./translation.md)                                 |
| Lazy modules and their registries               | [lazy-loading.md](./lazy-loading.md)                               |
| Performance and memory rules, measuring         | [performance.md](./performance.md), [benchmark.md](./benchmark.md) |
| One feature: economy, battles, 3D view, atlas   | [docs/domain/](../domain/), [glossary](../domain/glossary.md)      |
| Why a feature was built the way it is           | [docs/prd/](../prd/), such as the [Assistant](../prd/assistant.md) |

## Goals

- Stay fast and responsive in the browser, even on large maps (100k cells)
- Keep memory bounded: build UI on demand and release it on close
- Separate procedural generation from rendering and UI logic
- Make world data independent from SVG / DOM manipulation
- Keep every module typed, imported and explicit: no ambient state beyond the world data
- Keep renderers replaceable: SVG, WebGL, 3D
- Enable easier contribution and onboarding
- Improve maintainability without breaking existing `.map` files

---

# Core Architectural Vision

```
                 settings
                    │
                    ▼
                GENERATORS
                    │
                    ▼
                  WORLD
           (state: data + style)
                    │
      ┌─────────────┴─────────────┐
      ▼                           ▼
   EDITORS                    RENDERERS
      │                           │
      ▼                           ▼
data mutations            SVG or WebGL Canvas
```

All map-related state should be one `map` object. Saving a `.map` file turns that object into a single JSON file.

## The Edit Model

Users should control generation freely, the map data should stay minimal, and an edit should be
clean and never break what depends on it. One idea serves all three: **generation is a pure
function of editable inputs.** The inputs are settings and local overrides, and the same inputs
always produce the same result. To change a result, the user changes an input.

This is a guiding concept, applied per kind of data, not a recipe for every change.

- **The file stores what the map is.** Whatever the user would notice changing is data and is
  saved. Loading never reruns a generator over saved data.
- **What follows from stored data may be derived at runtime** when it is cheap and never edited
  directly, such as the Voronoi geometry from its points.
- **Each aspect picks its side.** Where the user cares about the character of a result (the
  climate), they edit its inputs and nothing is painted over the output. Where they care about the
  exact result (a border, a burg, a name), the result is the data and is edited directly.

What an aspect on the inputs side needs:

- **All its inputs are map config**, overrides included: recalculation reads them long after
  generation (see [the test](./configuration.md#the-test)).
- **Overrides are addressed by position, not by id.** One placed at coordinates with a reach
  survives a new graph; one keyed to a cell or an entity does not.
- **A random stream of its own**, seeded from the map seed and the aspect's name, so a small change
  of input stays a small change of result.

---

# The Four Layers

Every module, whatever its layer, should be:

- **Simple and concise.** The shortest code that reads clearly. Fewer moving parts beat a clever framework.
- **Expressive.** Names and structure state intent; a reader should not have to run the code in their head.
- **Plainly abstracted.** Introduce an abstraction to remove real duplication or to name a real concept.
- **Clean.** One clear responsibility, explicit inputs and outputs, side effects pushed to the edges.

## State (World Data)

The central source of truth: cells, entities (burgs, states, cultures, rivers…), map settings and style.

- Pure, normalized, serializable data with minimal or no business logic
- No rendering code, DOM elements or SVG: even the style says what to render, not how
- Changed only by generators and editors, in controlled ways

## Generators (Model)

Procedural simulation and content creation:

```text
seed → terrain → climate → hydrology → cultures → states → burgs → routes → economy
```

The stages are composable and, ideally, run independently, which enables partial regeneration.

- **Explicit in, explicit out.** Take the state to read plus a seed and options; produce the data to
  write. The fewer ambient globals a generator reads, the easier it is to test, and new ones ship with tests.
- **Deterministic.** The same inputs reproduce the same result. Never depend on wall-clock time,
  unspecified iteration order or someone else's random stream.
- **No view, no UI.** A generator never reads the DOM, builds SVG or opens a dialog.
- **Model classes own their edits.** An edit to an entity (`Burgs.rename`, `States.recolor`) is a public
  method of the class that owns the data. It validates its arguments, keeps dependent data consistent
  and never redraws. Editors and the Assistant call the same method, so each edit has one implementation.
- **Keep the data out.** Lookup tables and constants are data, not algorithm; what a user might want to
  change is [configuration](#generation-is-configuration-driven).

## Editors (Controllers)

The thin seam between a user action and the state. An editor is an interactive generator:

```text
User action → editor mutates world state → renderer reacts to the updated state
```

- **Thin.** Translate intent into one explicit state mutation, then ask the renderer to redraw.
  Validation and constraints live here; simulation and drawing do not.
- **Editors mutate, overviews don't.** An overview presents state read-only. Keep the two honest.
- **Safe to re-enter.** Opening a panel twice is harmless; per-session state is minimal and local.
- **Transient.** The UI is [built on open and destroyed on close](#transient-ui).

## Renderers (View)

A pure projection of state into visuals.

- **Idempotent and stateless.** Build the layer from the current state and replace it; re-running
  never accumulates.
- **Read-only, no business logic.** A renderer never mutates world data or decides what is _true_ about
  the world. If drawing needs such a fact, a generator computes it into the state. Data only the
  drawing needs is derived per render and never stored.
- **Split the path math from the DOM write.** Turning coordinates into path data is a pure, seeded,
  argument-driven module, tested without a DOM.
- **Framework-free, direct injection.** Assemble a markup string and write it once: no virtual DOM, no
  component runtime. d3 is for geometry, scales and colors, not for building nodes.
- **Isolate the exceptions.** An animation engine encapsulates its runtime state and has an explicit
  reset. An overlay (a highlight, the brush circle, fogging) is drawn from what the user is _doing_, not
  from world state, so it lives apart and removes its own nodes.

---

# Project Structure

The four layers are the _conceptual_ core, but a real application also needs code that is none of
those: persistence, app lifecycle, reusable UI, static content and shared helpers.

| Folder             | Role        | Holds                                                                      |
| ------------------ | ----------- | -------------------------------------------------------------------------- |
| `src/model/`       | Model       | world data definitions, generators, model classes and their edits, options |
| `src/renderers/`   | View (map)  | code that draws SVG / WebGL layers, the layers registry, the viewport      |
| `src/ui/`          | View (UI)   | reusable UI: dialogs, tables, tooltips, web components, map interaction    |
| `src/controllers/` | Controller  | transient editors, tools, dialogs, panels, overviews                       |
| `src/app/`         | Application | composition root: boot, lifecycle, shell, hotkeys, always-on chrome        |
| `src/services/`    | —           | serialization, migrations, app-shell & platform infra                      |
| `src/data/`        | —           | static content / reference data                                            |
| `src/utils/`       | —           | pure helpers: no ambient state, min 2 consumers                            |
| `src/types/`       | Shape       | shared TypeScript interfaces / domain models                               |

Folders are named by **role**, never by vague importance: a generic `core/` or `components/` becomes a
junk drawer where unrelated code accretes. The [module guide](./module-guide.md#where-the-file-goes) says
where a given file goes.

## Domains inside a role

The role is always the top-level folder, so the layer a file belongs to stays visible in its path.
Inside the two large role folders, `model/` and `controllers/`, files are grouped by **domain**:

| Domain         | Covers                                                                      |
| -------------- | --------------------------------------------------------------------------- |
| `graph/`       | the grid and packed Voronoi graph, and the tools that rebuild it            |
| `physical/`    | heightmap, climate, features, coastline, lakes, rivers, ice, biomes, relief |
| `society/`     | population, cultures, religions, names                                      |
| `political/`   | states, provinces, burgs, diplomacy, military, zones, emblems               |
| `economy/`     | goods, production, markets and trade, state economies, routes               |
| `story/`       | markers, notes, lore, journeys and their transports, events and dates       |
| `annotations/` | labels, rulers, the legend: what the map adds on top of the world           |
| `styles/`      | the style record, its schema and formats (`model/` only)                    |
| `style/`       | the Style editor and presets (`controllers/` only)                          |

- An entity gets its own folder inside a domain once it has **three or more files** there.
- A module that serves the whole map rather than one domain stays at the role's root.
- The other role folders stay flat, with a subject folder only for a cluster of files. In `renderers/`, all
  that draws the map layers is in `layers/`, what canvas layers share in `canvas/`, and the 3D view in `view-3d/`.
- A feature that spans layers is split by role: its data, generator, editor and renderer each stay
  under their own folder, in the same domain.

## Imports point down, never up

Code **imports what it calls** and never reads a module through `window`. But an import is also a
dependency, and dependencies only run **downhill**:

```text
             app                          ← may import anything
              ↑
   controllers / services                 ← ui, renderers, model, below
              ↑
              ui                          ← renderers, model, below
              ↑
          renderers                       ← model, utils, types, data
              ↑
            model                         ← utils, types, data
              ↑
        utils / types / data              ← only each other
```

Type-only imports carry no runtime dependency and may cross. When a lower layer needs something from
above, move the call to the caller that owns the interaction, or let the caller pass the behavior down.
A few seams carry what still has to travel up:

- **Notices** (`utils/notices.ts`): a message for the user from the model or a renderer, shown by the UI
  at once (`notify`) or at the end of a generation run (`report`).
- **App commands** (`ui/app-commands.ts`): what the composition root offers to controllers and services,
  such as regenerating the map.
- **Lazy registries**: `Controllers` and `Services` are handles, not dependencies, so `ui/` may dispatch
  through them; the model and renderers may not.

## Eager and lazy modules

Controllers and services load on first use. Callers never import them directly but go through a typed
registry, `Controllers.StatesOverview.open()`, which fetches the module's chunk and returns a Promise.
Each registered module exports one named object with its public methods. The model, renderers, `ui/` and
`app/` are eager and imported directly. See [lazy-loading.md](./lazy-loading.md).

## Scripting surface

`window.FMG`, built in `src/app/fmg.ts`, is how a person at the browser console and the Assistant's
scripts reach the app: the map state, the model singletons, the layers, the registries and the helpers.

- **One-way.** The app never reads `window.FMG`, and TypeScript does not declare it.
- **Add, don't bridge.** A new public singleton or command is one line in `fmg.ts`.

## Libraries

Third-party code comes from **npm** and is tree-shaken into the bundle; there is no vendored `libs/`. A large
library used by one feature loads with that feature's lazy chunk. A few dozen lines are kept in
`utils/` as typed source rather than added as a dependency.

---

# Beyond the Layers

## Configurations and data

Static content: lookup tables, templates, tuning constants, reference lists.

- **Data, not behaviour.** Plain values with no logic or side effects: a small generic algorithm reads the
  data, and the data describes the world.
- **Co-locate, then extract.** A table serving one module lives at the top of that file. It moves to
  `data/` once it obscures the logic or is shared.

## Services

- **No world state.** Services handle platform and app-shell concerns (install, fonts, preferences).
  One that reads or writes the world is mis-filed, unless it is IO.
- **IO is a service.** Save, load and export turn state into bytes and back, and own no state themselves.

## IO and migrations

- **The serialized shape is a contract.** A saved `.map` must reload identically: every field written
  is a field read back. A silently dropped field corrupts saves.
- **Older shapes live in one folder.** Only `src/services/migrations/` knows what an older version stored.
  Everything else assumes the current shape, with no fallbacks or back-filling. When a format changes, add
  a migration, not a guard in the code that reads the field.
- **Migrations run once and keep the user's data.** They convert what the file holds and never rerun a
  generator over it.

See [Migrations](./module-guide.md#migrations) for how to add one.

## Map layers

A layer is one slot in the map's z-order: an element, the code that draws it, and whether it is on.
All layers are declared once, in one ordered registry (`src/renderers/layers/layers.ts`), which owns their identity,
order and visibility; that order is also the draw order. Layers are application state: neither style nor
world data. Most are SVG; the ones that repeat many drawings or paint large pictures are on a canvas. Code
reaches a layer through the registry, never by element id. See [map-layers.md](./map-layers.md).

## Map styling

Map appearance is map state. One plain `styles` object holds everything needed to reproduce how the map
looks; the SVG is a projection of it, and nothing reads a style value back from the DOM.

The record is declared once, as a schema. Its type, defaults, validation and the Style tab's form all
derive from that declaration, so a style field cannot exist without a type, a default and a control.
Per-entity overrides (one label's own size) stay with the entity as exceptions, not a second style
system. See [style.md](./style.md).

---

# Configuration

Configuration is **state**, and the panels that edit it are **controllers**. Every option is a field in one
typed object. A panel is only an editor over it, so any panel can be destroyed without losing a value.

## Two scopes of configuration

Every configurable value is either something true about **this map** or something this **browser** wants:

| Scope              | Section                             | Persisted to                 | Examples                                                            |
| ------------------ | ----------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| **Map config**     | `options.map`                       | `localStorage` + the `.map`  | seed, extent, world position, climate, units, lore, definition sets |
| **App preference** | `options.generation`, `options.app` | `localStorage` (per browser) | requests for the next map, viewer preferences, UI prefs             |

- **Map config travels with the map**: opened on another machine, the map must look identical.
- **App preferences never enter the `.map`**: they are this browser's choices.
- **`options.generation` holds requests; `options.map` holds what happened.** They are different values
  with different names, never two copies of one.

See [configuration.md](./configuration.md) for the test each section applies and the lifecycle of a value.

## Generation is configuration-driven

Every significant lever of generation — counts, rates, thresholds, weights — should be changeable by the
user **without editing code**. Many advanced users treat the tool as a sandbox, so configurability is
a feature in its own right.

- **Promote meaningful constants to config.** The test is _would a user plausibly want to change this?_
  A fixed property of the domain stays a [reference constant](#configurations-and-data).
- **One flat, self-describing config.** "Advanced" is at most a presentation hint, never a separate
  structure.
- **Defaults are part of the schema.** A new map starts from them; a loaded map restores its own.
- **A count is data, not configuration.** How many states a map has is answered by the world, not by the
  request that produced it.

---

# Performance Is a Constraint

The whole tool runs in the browser, on maps of up to hundreds of thousands of cells. Speed and a low memory
footprint are **architectural constraints, not a polish step**. The rule of thumb is _touch fewer things_:
fewer objects, fewer DOM nodes, fewer redraws, fewer listeners.

- **State**: typed arrays for per-cell data; store the source of truth and derive the rest.
- **Generators**: re-run only what an edit touches; pick the right structure for the query.
- **Renderers**: element count is the biggest lever. Few merged paths, reused glyphs, one write per layer;
  a layer that is off costs nothing.
- **Memory**: the world is replaced wholesale on every generation and load, so no cache may outlive it. Every
  long-lived reference has an owner and a hook that releases it.
- **Measure, don't guess**: profile large maps and optimise the measured bottleneck.

The full list, by layer, is in [performance.md](./performance.md).

## Transient UI

This applies to **every** controller, settings panels most of all, because they are large and numerous.
At rest the app holds the map plus a thin shell; the only heavy UI in memory is what is on screen now.

- **Minimal static DOM.** `index.html` holds only the always-present shell: map, toolbars, layer buttons.
- **Build on open.** A controller builds its DOM and wires its listeners when opened.
- **Destroy on close.** Closing removes the DOM and releases listeners, timers and references. **Hiding is
  not closing**: a hidden panel still costs its full DOM. The one exception is the Assistant panel, which
  is hidden so an answer in flight survives.
- **Symmetric ownership.** If `open` created it, `close` destroys it.

---

# Migration Plan

1. **One world object and its `.map` file.** `pack`, `grid`, `options` and `styles` are still ambient
   globals. They become the single `map` object of [future-data-model.md](./future-data-model.md), and
   the `.map` file becomes that object as JSON instead of today's line-based format. Rendering no
   longer depends on the file's SVG part, so the format can change on its own schedule.
2. **Model code that touches the DOM.** The style store writes attributes to the map's SVG, the icon
   library mounts `#icons-library`, the cultures generator opens a message dialog and the heightmap
   image import draws to a canvas. Each moves to the renderer or controller that owns it.
