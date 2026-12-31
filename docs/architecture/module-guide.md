# Module Guide

How to write a module in `src/`: where it goes, how it reaches other code, and the shape each kind of
module takes. See also [architecture.md](./architecture.md), [lazy-loading.md](./lazy-loading.md) and
[data-model.md](./data-model.md).

## Where the file goes

Pick the layer by responsibility, then the domain folder inside it ([architecture.md](./architecture.md#domains-inside-a-role)), name the file `kebab-case.ts`:

| Layer                     | Holds                                                          |
| ------------------------- | -------------------------------------------------------------- |
| `src/model/`              | world data definitions, generators, model classes, options     |
| `src/renderers/`          | code that draws the map and pictures of it                     |
| `src/renderers/layers/`   | the map layers: their registry and what draws each             |
| `src/renderers/overlays/` | transient feedback that removes itself (highlight, fog)        |
| `src/ui/`                 | shared UI: dialog toolkit, tooltips, elements, map interaction |
| `src/controllers/`        | map UI you open and close: editors, tools, overviews           |
| `src/app/`                | boot, lifecycle, shell; always-on chrome in `app/chrome/`      |
| `src/services/`           | io, migrations, app-shell & platform infra, incl. preferences  |
| `src/data/`               | static content / reference lists                               |
| `src/utils/`              | pure helpers — no ambient state, ≥2 consumers                  |
| `src/types/`              | shared interfaces                                              |

Not everything is Model/View/Controller. Before reaching for `controllers/` or `utils/`, apply
these three tests — a large feature usually splits across four or five folders:

- **Does the user open and close it, _and_ is it about the map?** Both yes → `controllers/`.
  Always on screen, or opened but not about the map and loaded with the shell (an About
  dialog) → `app/chrome/`. Shared by several editors → `ui/`. Transient UI loaded only when first opened (such as
  the colour picker) → `controllers/`.
- **Does it read `pack`/`grid`?** Then it is not a `service`, whatever else it is.
- **Does it read an ambient global, or have only one consumer?** Then it is not a `util` —
  put it in the module that uses it, or pass the state in as an argument. Values in the map's own
  units read `options.map.units`, so they are model code (`model/units.ts`); speech and browser storage
  are platform services (`services/speech.ts`, `services/local-db.ts`); the name a download is saved
  under belongs to io (`services/io/file-name.ts`).

The less obvious cases:

- Mutates world state from user input (an editor) or presents it read-only in a dialog (an overview) →
  `controllers/<domain>/`
- Generates, simulates or defines world data → `model/<domain>/`; map options → `model/options/`
- Draws a layer, incl. stateful animation engines like `trade-animation` → `renderers/layers/`, with the layer itself
  declared in the registry in `renderers/layers/layers.ts`
- Turns coordinates into path data for one layer, or derives data only that drawing needs →
  `renderers/layers/<subject>.ts`, no `draw-` prefix (`heightmap-contours.ts`, `lake-ripples.ts`). It is not a `util`: it
  has one consumer and emits SVG
- Shared interaction with the map canvas (zoom, brush, map modes) → `ui/map/`; a dialog helper → `ui/dialog/`;
  an element with no map knowledge → `ui/elements/`
- Serializes, saves, loads or exports state → `services/io/`; knows a shape an older version stored →
  `services/migrations/`
- Talks to the Azgaar server → `services/assistant/azgaar-server/`; to the user's own AI provider →
  `services/assistant/provider/`
- Manages browser or app lifecycle (PWA install, auto-update, preferences) → `services/`
- A constant list or template with no behavior → `data/`
- A shared type or interface → `types/`

See [architecture.md](./architecture.md#project-structure) for the full rationale.

## TypeScript — avoid `any`

- **No `any`.** Biome's `noExplicitAny` fails it outside tests. Use precise types; reach for `unknown`
  (then narrow) when a type is genuinely open. `any` silently disables checking and spreads.
- **Logging goes through `log`** from `utils/logger.ts` (`log.time`, `log.info`, `log.warn`, `log.error`),
  never a bare `console` call gated by a flag. Per-feature diagnostics read `log.debug.<feature>`.
- Prefer **module getters over re-implementing lookups**: `Markets.get(id)`,
  `Goods.get(id)` (both `=> T | undefined`) instead of `pack.markets.find(...)`.
- **Path alias**: `@/*` resolves to `src/*` (configured in `vite.config.ts` and
  `tsconfig.json`). Prefer it to deep `../../` chains — e.g. `@/utils/number-utils`,
  `@/model/economy/markets-generator`. Sibling imports stay relative (`./box`).

## Imports, not globals

- **Import what you call.** A module reaches another module's functions, singletons and
  constants through an `import`, and only downhill (app → controllers/services → ui → renderers →
  model → utils). Never through `window`, and never with a `declare global` for app code.
- **Import from the file that defines it.** There are no barrel `index.ts` files that re-export a
  folder: `import { rn } from "@/utils/number-utils"`, not from `@/utils`. A barrel makes every importer
  load the whole folder and its own imports, which drags unrelated modules into import cycles. The
  `index.ts` of `controllers/` and `services/` are registries, not barrels.
- **App commands go through `App`.** A controller or service that has to regenerate the map, sync the
  options panel or open a tab calls `App.…` from `ui/app-commands.ts`, which `app/index.ts` binds at
  start-up.
- **Messages from below go through `utils/notices.ts`.** `notify` shows a model or renderer message at once. A
  generator uses `report`: its messages are shown in one window when the pipeline run is over and the map is drawn,
  where a toast would be gone before the map appears.
- **A few upward imports are accepted** where a seam would only add indirection: the options model keeps custom
  icons in `services/local-db`, and the legend positions are stored with the dialog layouts in `ui/dialog/state`.
- **The world state is the exception.** `pack`, `grid`, `options` and `styles` are
  read bare; they are declared beside their owners ([`model/globals.ts`](../../src/model/globals.ts),
  [`options-model.ts`](../../src/model/options/options-model.ts), [`styles.ts`](../../src/model/styles/styles.ts)).
  Read them inside functions, never at module top level.
- **`declare global` is for the platform only:** a browser API the DOM typings lack (`showSaveFilePicker`),
  the Electron bridge.
- **The console and the Assistant** reach the app through `window.FMG` ([architecture.md](./architecture.md#scripting-surface)).
  A new public singleton or command is one line in [`src/app/fmg.ts`](../../src/app/fmg.ts). The Assistant's Globals doc is
  generated from that file (`npm run generate:assistant-context`).
- **DOM elements** are never globals: `ensureEl<HTMLInputElement>("brushSize")` when the element must
  exist, `findEl` when it may be missing (`findEl("preview")?.remove()`). Never raw
  `document.getElementById` outside tests. For an element used several times in a function —
  especially one built from a just-assigned `innerHTML` — grab it once into a local `const el = ensureEl(...)`.
- **Markup never calls code.** No `onclick=` or other inline handler in a template: give the element an id
  or a `data-` attribute and wire the listener in the module that renders it.

## D3: v7 named imports only

The project depends on **d3 `^7.9.0`** with `@types/d3`.

- **Import named symbols from `"d3"`**, and prefer named imports over a `* as d3` namespace
  (better tree-shaking, explicit deps):
  ```ts
  import { type Selection, select, scaleLinear, max } from "d3";
  ```
- Selection `.on(type, listener)` passes `(event, datum)`: the datum is the **second** arg.
  Value accessors (`.attr`, `.text`, `.style`) still take the datum first.
- `mean` / `max` / `min` / `extent` return `T | undefined` — handle it (`?? 0`, or `!` only when truly
  guaranteed).
- There is no `d3.event`: drag and zoom handlers take `event` as the listener's first param and use
  `event.transform`, `event.x/y`; read pointers with the touch-safe `getPointer()` from `@/utils`.
- **Select at the point of use.** Never cache a selection at module top level: a map load replaces
  the whole SVG.

## File structure & exports

- **Named exports only — no `default` export.** A module exposes what it does:
  `export const Markets = …`, `export function open() {}`.
- **Export only what another module imports.** Types, helpers and constants used within one module
  stay unexported.
- **Function over class** unless you genuinely need instances with shared state. Most controllers
  are a few exported functions over module-scoped `let` state.

## Canonical module skeletons

Each skeleton below is the shape to aim for — small, explicit, and testable — embodying the principles in [architecture.md](./architecture.md).
Write the real work as plain functions that take their inputs as arguments, so a unit test can call
them without the app.

### Generator

```ts
// src/model/<domain>/module-generator.ts
import Alea from "alea";

export interface Module {
  i: number;
  name: string; /* serializable fields only */
}

// explicit inputs → data out. Deterministic, no DOM, trivially unit-tested
function generate(seed: string): Module[] {
  const random = Alea(`${seed}:modules`); // own stream; same inputs - same result
  return [];
}

export const Modules = { generate };
```

Reach for a `class` (exported as one singleton instance) if the subsystem owns mutable runtime state.

### Data

```ts
// co-located: a const at the top of the generator that consumes it
const MODULE_DATA = [{ name: "Cog", value: 1 } /* … */] as const;

// src/data/<name>.ts once large, or once another layer needs it
export const CULTURE_SETS = {
  /* … */
};
```

No logic here — the data says _what_, the generator decides _how_. Static data that a schema or
another module reads at load time belongs in `data/`: a generator imports half the model, and a
constant read through it at module top level can be caught mid-way through a circular import.

### Renderer

```ts
// src/renderers/layers/draw-module.ts
// a pure projection of state → markup. Same state ⇒ same output; reads only
export function drawModule(layer: Layer): void {
  layer.getEl().innerHTML = buildModule(pack);
}
```

The layer itself is declared in the registry in `renderers/layers/layers.ts`, which calls the draw function with
it. See [map-layers.md](./map-layers.md#reaching-a-layer) for how renderers reach their layer group.

### Controller

```ts
// src/controllers/<domain>/module-editor.ts
// thin: intent → state change/redraw
import { Dialog } from "@/ui/dialog/dialog";
import { ensureEl } from "@/utils/node-utils";

let controllerState: unknown; // optional, for a panel that preserves some UI state across opens

function open(id: number): void {
  render();
  addListeners();

  Dialog.open("moduleEditor", { title: "Module Editor", onClose: cleanup });
}

function render(): void {
  /* insert the dialog markup into #dialogs, set values from pack */
}

function addListeners(): void {
  /* wire event handlers to update pack, redraw, etc. */
}

function cleanup(): void {
  /* remove any DOM this module created, drop listeners, reset module-scoped state */
}

export const ModuleEditor = { open };
```

All controllers are reached through the [`Controllers`](../../src/controllers/index.ts) registry and
lazy-loaded, unless they are needed immediately on app start.

### Own your HTML — create it on open, remove it on close

A module is responsible for the full lifecycle of any DOM it introduces:

- **Create its own markup.** Don't rely on a node hand-authored in
  [`index.html`](../../src/index.html) being present. If the module needs a dialog,
  panel, overlay, or SVG layer, build it (via `innerHTML`, `createElement`, or a
  `Dialog` helper) when `open()` runs — and guard against duplicating it if
  `open()` is called twice.
- **Remove it on close.** The `onClose`/`cleanup` path must delete every node the
  module added (`el.remove()`, `select("#moduleLayer").remove()`), detach event
  listeners it attached to shared/global targets (`window`, `document`, `svg`,
  `body`), and reset module-scoped `let` state. Leave the DOM exactly as the
  module found it — no orphaned nodes, no leaked handlers.

Wiring `cleanup` through the dialog's `onClose` (as above) is the seam that makes
this automatic: opening builds the UI, closing tears it down. A module that only
ever toggles visibility of a pre-existing node is a smell to fix, not preserve.

### Service (app-shell lifecycle)

```ts
// src/services/something.ts — app/browser lifecycle only; never reads or writes pack/grid
function init(event: Event): void {
  /* PWA install, fonts, tour, auto-update … */
}

export const Something = { init };
```

## Migrations

`src/services/migrations/` holds every piece of code that knows a shape an older version stored, and nothing
else does. Each file is one singleton class read top to bottom: the entry points, the version steps in the
order they run, the helpers.

| Class           | Updates              | Entered from                                                                                          |
| --------------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| `MapUpdate`     | an older `.map` file | the map load: `updateRecords` before the records are read, `resolveVersionConflicts` after            |
| `OptionsUpdate` | the options          | the boot, on what this browser kept (`updateStored`), and `MapUpdate`, as a step on a file's settings |
| `StylesUpdate`  | the style record     | the style preset reader (`readPreset`, `updatePreset`) and both classes above                         |

- **A change of format is a step.** Add a method named by the version that changed it (`v1_157_0`) and list it in
  `runSteps`. It runs once, on load of an older file; saving writes the current shape.
- **Convert, don't regenerate.** A generator only fills in what the file lacks.
- The options' side is described in [configuration.md](./configuration.md#migrations), the style's in
  [style.md](./style.md#legacy).

## CSV tables

CSV goes through `Csv` (`services/io/csv.ts`). Downloads quote every value that needs it and carry a UTF-8 BOM, so
spreadsheets keep accented and non-Latin names; uploads are parsed and checked there.

An editor's upload is `Controllers.CsvUpload.update` (`controllers/csv-upload.ts`) with the editor's column list,
shared with its download, and one model setter per column. It owns id checks, blank and unchanged cells and
population splits. It runs the setters on a draft of the map for a preview the user confirms, then on the map itself:

- Setters must only change data, and the row callback reads its entity by id, so it gets the draft one.
- Values another row may change are compared with the map as it was before the upload.

## Load order

[`src/main.ts`](../../src/main.ts) loads the interface strings, then imports
[`app/index.ts`](../../src/app/index.ts), the composition root, and boots on `DOMContentLoaded`.

- **Nothing runs at import time that reaches another module.** A module's top level may declare,
  build its own singleton and wire its own static DOM, but must not call into another module's
  singleton or read the world state: the import graph has cycles, and a module caught mid-way through
  one is not initialized yet (`Cannot access 'X' before initialization`). Do that work in a function
  the boot sequence calls.
- **The world state is filled in order.** `model/globals.ts` and `model/options/options-defaults.ts`
  come first, so `pack`, `grid` and `options` exist from the start, holding placeholders until the boot
  restores the options and the first generation fills the map.

(An `import { … } from "d3"` at top level is always safe — it's a package, outside the app's cycles.)

## Verify

`npx tsc --noEmit` (0 errors) → `npm run lint` → `npm run test` → `npm run build`, then load the app
and use the feature.
