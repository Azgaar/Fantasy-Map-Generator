# UI Style Guide

How the app's interface looks and where its styles live. The map's look is a separate system: see
[style.md](./style.md).

## Where styles live

A style lives with the markup it styles, so reading an element tells you how it looks and the
devtools show its styles on the element itself.

1. **Inline in the markup** for a one-off: `<div style="display: flex; gap: 0.3em">`, written in the
   html or the template string that makes the element.
2. **A class and a `<style>` block** when several elements share a look, or for what inline can't
   say: `:hover`, `:checked + label`, `::before`, scrollbars, `@media`, `@keyframes`. The block goes
   in the component's own markup, so it is created and removed with it: at the top of a dialog's
   root, every selector under the dialog's id — or a map element that only exists while the dialog
   is open (the brushes panel's line tool); first in an SVG group built in code
   (`#controlPoints`, `#regimentBase`). A widget built in code does the same under its root id — the
   omnibar (`controllers/omnibar.ts`) is the reference case. A single SVG element built in code
   carries presentation attributes (`fill`, `stroke`), as the renderers do.
3. **`addStyle(name, css)`** (`utils/node-utils.ts`) is the last resort: a stylesheet that inline
   styles and a `<style>` in the markup can't give — rules shared by every instance of a component
   (checkbox, the dialog rows in `ui/dialog/table.ts`, `fill-box`), or the `:hover`/`@media`/keyframes
   of a static shell element. Its tag stays in `<head>` for the session, so anything drawn, created
   or opened carries its style in its own markup instead: the coordinates layer redraws with its
   `<style>`, the drop overlay is created with its inline style. The stylesheet holds only that
   component's ids and classes, and lives in the module that builds the markup: no style-only modules.
4. **Static shell markup** (`src/index.html`) stays bare: ids, classes and data attributes. It keeps
   only the loading screen, start states (`display: none`, `opacity: 0`) and the map's SVG `<defs>`
   (patterns, masks, markers); no new styles go there. The module that runs an element owns its stylesheet —
   the options panel in `app/chrome/options-panel.ts`, the status line in `ui/status-line.ts` and the notes
   box in `ui/map/map-tooltip.ts`; an element only one module uses is created there, as `app/shell.ts`
   does with the drop overlay.
5. **`src/index.css`** holds the theme tokens, element defaults (`input`, `select`, `button`…), the
   `.hidden`, `.pointer` and `.italic` utilities, the page shell (`#map`, `#canvas`, view-only, print
   and dark-mode rules) and the map layer rules (`[data-layer=…]`, pending their own move). A few
   shared rules wait for their components: `.tab` / `button.options`, `.draggable`, `i.icon-lock`,
   `text.drag`, `div.textual`, `#errorBox`. Nothing new goes there.

**Styles are CSS, never code.** No style strings in constants (`const LABEL = "width: 4em"` spliced in
as `style="${LABEL}"`), no d3 `.style(…)` / `.attr("style", …)`, no `element.style.x = …` or
`Object.assign(element.style, …)` for a fixed look: give the element a class or id and write the rule
in a `<style>` block or its component's stylesheet. Code sets a style only for a value it computes
(a position, a size from data) or to show and hide.

Not CSS files: a co-located `.css` import is for third-party sheets (`quill`).

### Moving a rule

An inline style beats every stylesheet rule, and a rule under a dialog id outranks a bare class. A
declaration that lost to a more specific rule used to be harmless and becomes live once it moves, so
check the property applied before moving it (devtools' computed panel), and drop it if it didn't.

## Tokens

Theme colors are CSS variables, set on `:root` from the UI theme option (`app/chrome/tabs/options-tab.ts`).
Use them in inline styles: `style="border-bottom: 1px solid var(--dark-solid)"`.

| variable          | use                                         |
| ----------------- | ------------------------------------------- |
| `--header`        | titlebars, active tab, accents, checkboxes  |
| `--header-active` | hover on header-colored controls            |
| `--dark-solid`    | rules, outlines, fieldset borders           |
| `--light-solid`   | light solid fills                           |
| `--bg-main`       | options panel background                    |
| `--bg-light`, `--bg-lighter` | panel buttons and inputs         |
| `--bg-disabled`   | disabled panel controls                     |
| `--bg-dialogs`    | dialog background                           |
| `--sans-serif`, `--serif`, `--monospace` | font stacks          |

Layout variables: `--px` is the unit of the map's editing handles and measurers, a screen pixel at scale 1
([map layers](./map-layers.md#sizes-under-zoom)); `--table-columns` is an editor table's
grid tracks, set by `ui/dialog/table.ts`.

Fixed colors: text `#333`, secondary text `#666`, money gained `#1b7a43` and spent `#a34a14`
(`ECONOMY_COLORS` in `ui/economy-view.ts`, the `.positive` and `.negative` classes). Battle sides are fixed red and blue.

## Look

- **Flat, compact, native.** Native inputs and selects with the element defaults, thin borders,
  no shadows or rounded cards. A new dialog should look like the dialogs beside it.
- **Sizes in `em`.** The UI size option scales the whole interface through the root font size, so
  `px` only for hairlines (1px borders) and the map's `--px`.
- **Secondary text** is `font-size: 0.9em`, often italic and `#666`: totals, hints, units.
- **Icons** are the `icon-*` font classes (`assets/icons.css`). A clickable icon is a `<span>` with
  `class="icon-x pointer"` and a `data-tip`.
- **Tooltips** are `data-tip="…"` on the element or an ancestor (`ui/hover-tooltip.ts`), never `title`.
- **Labels and values** in an entity editor are rows of `<div class="label">` then the value; the
  dialog's `<style>` sets the label width: `#lakeEditor div.label { display: inline-block; width: 7em }`.

## Components

### Dialog

`Dialog.open(id, options)` (`ui/dialog/dialog.ts`) wraps a content element in the app's window:
titlebar, dragging, resizing, buttons. The window chrome is `ui/dialog/dialog.css`. Content markup
is the controller's: it is built on open and removed on close unless `persistent`.

### Dialog rows

`ui/dialog/table.ts`, loaded with the dialog module. The entity lists of every editor and overview
share one class contract:

| class                   | element                                                               |
| ----------------------- | --------------------------------------------------------------------- |
| `.dialog`               | the dialog content root                                               |
| `.table`                | the scrolling body that holds the rows                                |
| `.header`               | the header row; `.sortable` on a sortable cell                        |
| `.states`               | one entity row; `.hovered`, `.selected`, `.active` mark its state; `.Self` the diplomacy self row |
| `.before`, `.small`, `.inactive` | in a row: a muted prefix, smaller text, a dimmed toggle icon |
| `.totalLine`            | the footer line with totals                                           |
| `.editorLine`           | a plain line of text between rows (river and route creators)          |
| `.editorFilters`        | the filter block above the table: `<label>` text then control         |
| `.editorToolbar`        | the button row; `.editorToolbarPanel` is a full-width panel inside it |
| `.editorDialog`         | on the root: header and rows become a grid by `--table-columns`       |
| `.hiddenIcon`           | an icon shown only while its row is hovered                           |
| `.placeholder`          | keeps a cell's place without showing it                               |
| `.coaIcon`              | an emblem `<svg>` in a row                                            |
| `.positive`, `.negative` | money gained and paid out                                           |

Tables with columns are built with the same module (`initEditorTable`, `renderEditorHeader`,
`EditorColumn`), which sets the grid tracks and column visibility.

#### Actions column

The column controls (the `icon-sliders` button) sit in the header of the last visible column, so
the last column of every table is a separate short one, never a data column:

- `width: "1.4em"` and `permanent: true`, so it cannot be hidden and the controls never move onto a
  data column;
- it holds a row action (`remove`, `locate`, `note`, `edit`…) when the rows have one;
- when the rows have no action it is still there, empty: `{ key: "actions", width: "1.4em", permanent: true }`
  with no cell in the rows.

```ts
const columns: EditorColumn<Era>[] = [
  { key: "name", label: t("Era"), width: "14em", permanent: true },
  { key: "levels", label: t("Levels"), width: "5em" },
  { key: "actions", width: "1.4em", permanent: true }
];
```

### Markup helpers

`ui/dialog/dialog-helpers.ts`: `noteButton`, `noteIcon` and `nameEditButton` return the markup of
buttons every entity dialog has. Add a helper here once the same markup appears in a third dialog.

### Checkbox

`ui/elements/checkbox.ts`. `checkbox(id, label, attrs?)` returns the input and the label that draws
the box:

```ts
`${checkbox("showLabels", t("Show all labels"), "checked")}`
```

`class="native"` on a checkbox input keeps the browser's box in the theme color, for checkboxes in
table cells. A checkbox input with neither is hidden.

### Messages

- `toast(message, type?)` (`ui/toasts.ts`): action results, warnings and input mistakes; errors stay until clicked.
- `showError(error, context?)` (`ui/error-dialog.ts`): a failed operation.
- `StatusLine.pin(key, …)` / `unpin(key)` (`ui/status-line.ts`): the hint of the mode that is on. The line at the
  bottom otherwise tells what the pointer is over on the map.
- `data-tip` on an element outside the map: the floating tooltip by the pointer (`ui/hover-tooltip.ts`).

### Map editing handles

`ui/map/control-points.ts`: `addControlPoints()` and `addControlCells()` add the path editors'
draggable points and the cells their path crosses on the controls layer.

### Custom elements

- `<fill-box fill="#ccc" size="1em">` — a clickable swatch of a fill (`ui/elements/fill-box.ts`).
- `<slider-input min max step value>` — a range slider paired with a number input
  (`ui/elements/slider-input.ts`).

## A dialog, start to end

```ts
function renderDialog(): void {
  const html = /* html */ `<div id="lakeEditor" class="dialog">
    <style>
      #lakeEditor div.label { display: inline-block; width: 7em }
      #lakeEditor .swatch:hover { outline: 1px solid var(--dark-solid) }
    </style>
    <div style="padding-bottom: 0.3em">
      <div>
        <div class="label">${t("Name")}:</div>
        <span id="lakeName"></span>
        ${nameEditButton("lakeNameEdit")}
      </div>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}
```
