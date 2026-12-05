# PRD — Tooltips, Status Line, Toasts and Errors

## Status

Implemented. All five slices are done: the hover tooltip, status line, toasts and error dialog replace `tip()`, which is removed with `FMG.tip` (scripts use `FMG.toast` and `FMG.StatusLine`).

## Problem Statement

FMG has one channel for everything it tells the user: the tip line at the bottom of the screen (`#tooltip`). It shows:

- what a hovered control does
- what the hovered map element or cell is
- the hint of the current edit mode
- progress such as "Loading…"
- the result of an action, such as "Data is updated"
- input mistakes, such as "Please fill in the biome name"
- caught exceptions

All of these compete for one line, and each kind breaks the others:

- **Hover help is far from the cursor.** The user hovers a button in a dialog on the left and reads its help at the bottom centre. On a wide screen that is a long eye movement for every control.
- **Results vanish on the next mouse move.** An unpinned `tip(…, "success")` is replaced by the next hover tip, so moving to the next control erases "Data is updated" before it is read. Callers work around this by pinning (`main = true`) a timed message. This is about 40 of the 99 pinned calls, and a pinned message then hides every map hover tip until it times out.
- **Mode hints hide hover help.** While a pinned hint is shown, the map stops showing what is under the cursor (`handleMouseMove` yields to `dataset.main`).
- **Errors are not reported.** A caught exception becomes a red line for a few seconds, with no detail to copy into a bug report. An uncaught exception is silent.
- **The API is opaque.** `tip(message, main, type, time)` takes positional flags. The same intent is written several ways: `tip(x, true, "error", 5000)`, `tip(x, false, "error")`, `notify(x, "error", 5000)`.

### Current usage

Measured on master, 2026-12-05 (non-test `src/**/*.ts`).

| What | Count |
| --- | --- |
| `data-tip` attributes (markup in 113 files) | ~1,680 |
| dynamic `dataset.tip` / `attr("data-tip")` writes | ~60 |
| `tip()` calls | ~365 |
| typed `"error"` | 198, of which ~27 show a caught exception and the rest are input or state feedback |
| typed `"success"` / `"warn"` | 30 / 30, mostly timed (4–8 s) |
| pinned (`main = true`) | 99: ~55 edit-mode hints, ~40 timed results pinned to survive hovering, a few progress lines |
| plain `tip(message)`, untyped and unpinned | ~67: hover text set from d3 handlers and short action feedback |
| `notify()` (model and renderers) | 10 |

## Solution

Split the tip line into four surfaces, each with one job and its own small interface:

1. **Hover tooltip.** A small floating box next to the pointer. It describes the control under the pointer from its `data-tip`, so the ~1,680 attributes need no change. Over the map a box would cover what the user looks at, so map tips go to the status line.
2. **Status line.** The existing bottom line, but only for ongoing state: what the pointer is over on the map (a burg, a label, the scale bar, or the active data layer's value in the cell), else the current mode's hint, progress or the first-visit hint. It no longer shows transient messages.
3. **Toasts.** Short messages: action results, warnings, and input mistakes. They stay 6 s and leave by themselves, except errors, which stay until clicked. Several can be shown at once, and hovering does not erase them.
4. **Error dialog.** A window for real failures: a caught exception or an uncaught one. It shows a readable message, the technical detail behind a disclosure, and a button to copy it for a bug report.

Input mistakes ("Add at least 2 points") are **not** errors in this sense. They become error-coloured toasts. A modal window for a validation message would be worse than today.

The migration ships in slices. Each slice leaves the app working, and `tip()` remains as a shim until the last call site is moved.

## User Stories

### Hover tooltip

1. As a map editor, I want a control's help shown next to my pointer, so that I read it without looking away from the control.
2. As a map editor, I want the tooltip to wait a moment before it appears, so that moving across a dialog does not flash a box at every control.
3. As a map editor, I want the next tooltip to appear at once while one is already showing, so that I can scan a row of buttons quickly.
4. As a map editor, I want the tooltip to disappear when I click, scroll, type or leave the control, so that it never covers what I am working on.
5. As a map editor, I want the tooltip to stay inside the window, flipping to the other side of the pointer near an edge, so that it is never cut off.
6. As a map editor, I want long help text wrapped to a readable width, so that a paragraph does not become one very long line.
7. As a map editor, I want a cut-off value (a long name in a narrow input) shown in full at the start of the tooltip, so that I can read it without widening the column.
8. As a keyboard user, I want the shortcut of a control shown in its tooltip, so that I learn it.
9. As a map editor, I want the Shift+Click hint on remove buttons, so that I know about fast deletion.
10. As a map editor, I want the lock and unlock explanation on lock icons, so that I know what locking protects against.
11. As a map editor, I want the hovered burg, label, route, marker, regiment or other map element described in the status line, so that I can identify it before I click without a box covering the map.
12. As a map editor, I want the "Click to edit" hint on hovered map elements, so that I know they are editable.
13. As a viewer of a view-only map, I want map elements described without an edit hint, so that the map does not promise what it cannot do.
14. As a map editor in an edit mode, I want hover descriptions to keep working, so that the mode's hint and the hovered element's description do not hide each other.
15. As a map editor, I want formatting (bold, line breaks, good badges) kept in tooltips, so that rich tips such as market or goods tips stay readable.
16. As a map editor, I want names from a loaded map shown as text, never as markup, so that a crafted map cannot inject content into the page.
17. As a touch user, I want tapping a control to show its help near the control for a few seconds, so that help is still available without hover.
18. As a user who changed "Tooltip size", I want the tooltip to follow that setting, so that it stays readable for me.
19. As a user of a custom UI theme, I want the tooltip to use the theme's colours, so that it matches the dialogs.
20. As a map editor, I want the tooltip above every dialog and panel, so that it is never hidden behind the window it describes.
21. As a map editor, I want controls in any part of the UI to show their `data-tip` (dialogs, options panel, omnibar, context menu, battle screen), so that help does not depend on which container the control sits in.
22. As a map editor, I want an SVG chart's bar or a heightmap preview to show its own hover text, so that charts and previews explain themselves like any control.

### Status line

23. As a map editor in an edit mode, I want the mode's instructions in the bottom line for as long as the mode is on, so that I can always look them up.
24. As a map editor, I want the previous hint restored when a nested mode ends, so that leaving a sub-tool does not erase the outer tool's instructions.
25. As a map editor, I want the hint cleared when a mode ends, so that stale instructions never stay behind.
26. As a map editor viewing a data layer, I want the value of that layer for the hovered cell in the status line, so that I can read the layer as I move.
27. As a map editor, I want progress ("Loading…", "Baking eroded terrain…") in the status line while it runs, so that I know the app is working.
28. As a first-time visitor, I want the "Click the arrow button for options" hint until I open the options, so that I find the menu.
29. As a map editor, I want the status line hidden on the loading screen and faded in with the map, as today, so that the splash stays clean.
30. As a user taking the UI tour, I want the tour to point at the hover tooltip and the status line and explain each, so that I learn the new layout.

### Toasts

31. As a map editor, I want the result of an action ("Data is updated", "Style preset is saved") to stay for a few seconds whatever I hover, so that I actually read it.
32. As a map editor, I want success, warning and error toasts in distinct colours, so that I can tell them apart at a glance.
33. As a map editor, I want error toasts to stay until I click them, so that I never miss what went wrong.
34. As a map editor, I want a toast to stay while my pointer is on it, so that I can finish reading a long one.
35. As a map editor, I want to dismiss a toast with a click, so that it stops covering the map.
36. As a map editor, I want several toasts stacked rather than replacing each other, so that a quick series of actions reports each result.
37. As a map editor, I want a repeated identical message shown once with its timer restarted, so that a repeated action does not stack copies.
38. As a map editor, I want at most a few toasts at once, with the oldest leaving first, so that toasts never fill the screen.
39. As a map editor, I want input mistakes such as "Add at least 2 points" shown as error toasts, so that I see them without dismissing a window.
40. As a map editor, I want toasts placed where they do not cover dialogs or the notes box, so that they do not block my work.
41. As a map editor, I want messages from generators and renderers (`notify`) shown as toasts, so that they look like every other message.
42. As a screen-reader user, I want toasts announced politely and errors assertively, so that I hear them without moving focus.

### Error dialog

43. As a map editor, I want a failed operation (a file that fails to load, an import that throws, an AI request that fails) to open an error window, so that I notice it and know the operation did not happen.
44. As a map editor, I want the error window to say what I was doing and what failed in plain words, so that I understand the failure without reading a stack trace.
45. As a map editor reporting a bug, I want the technical detail (message, stack, app version) behind a disclosure with a copy button, so that I can paste it into a report.
46. As a map editor, I want uncaught exceptions to open the same error window, so that silent failures become visible.
47. As a map editor, I want the same uncaught error shown once, not once per mouse move, so that a failing handler does not flood the screen.
48. As a map editor, I want errors that come from browser extensions or third-party scripts ignored, so that the app does not blame itself for others' faults.
49. As a map editor, I want the error window to be a normal FMG dialog (draggable, closable with Escape), so that it behaves like every other window.

### Developers

50. As a developer, I want one obvious function per surface (`toast`, `showError`, a status pin, `data-tip`), so that I do not choose among positional flags.
51. As a developer, I want a status hint keyed by its mode, so that a mode takes away exactly its own hint and nothing else.
52. As a developer, I want the model and the renderers to keep using `notify` and `report`, so that the layering rules stay unchanged.
53. As a developer, I want the formatting sanitizer shared by all surfaces, so that every surface is equally safe for map-provided names.
54. As a developer, I want `tip()` kept as a deprecated shim until the last call is migrated, so that slices can land independently.
55. As a developer, I want the classification rules written down, so that migrated call sites land on the right surface consistently.

## Implementation Decisions

### Modules

All four surfaces live in `ui/`, since controllers, services and `app/` all use them and none belongs to one editor.

**Tip markup (extracted, deep).** The formatting-only HTML renderer moves out of the tip line into its own module, used by all surfaces. Interface: render a message into an element, keeping formatting tags, SVG badges and `<use>` references to the page's own defs, and dropping everything else. Plain text skips parsing. This is the security boundary for map-provided names, so it has its own tests.

**Hover tooltip (new, deep).** A singleton, `Tooltip`, owning one floating element:

- `Tooltip.show(message, owner)`: show formatted text by the pointer while it stays over the owner (chart bars, graphs, the hierarchy tree).
- `Tooltip.hide()`.
- Automatic `data-tip` handling: one delegated pointer listener on the document replaces the per-container `mousemove` listeners and the explicit `showDataTip` wiring. It builds the tip text as today: the clipped value first, then `data-tip` (or the parent's), the shortcut on desktop, the Shift+Click hint on remove controls, the lock explanation on lock icons. `data-no-clipped-tip` still opts out.
- Timing: 500 ms delay while no tooltip is shown; a shown tooltip changes at once to the next control's. After the pointer leaves the control the tooltip stays where it is for 500 ms, so a brief slip off the control does not hide it; reaching another control in that time changes it at once. Once hidden, the next control waits again.
- Placement: 14 px right and 18 px below the pointer. It flips horizontally or vertically if it would leave the viewport, and follows the pointer while over the same element.
- Hidden on `pointerdown`, `wheel`, `keydown`, window `blur`, 500 ms after leaving the element, and when the element is removed from the page.
- Not shown inside the map (`#map`): a `data-tip` there (legend, scale bar, regiment handles, culture centres) goes to `StatusLine.readout`.
- Look: quiet, like a native tooltip: `--bg-dialogs` background, a faint grey border and shadow, max width 20 em, `pointer-events: none`, above dialogs. Font size is 85% of "Tooltip size".
- Touch: a tap on a `data-tip` element shows the tooltip anchored above the element for 3 s, or until the next tap.

**Status line (refactored from the tip line).** A singleton, `StatusLine`, owning the bottom element. It keeps the bottom-centre look and the gradient colours by type:

- `StatusLine.pin(key, message, type?)` and `StatusLine.unpin(key)`. The key names the mode (`"paint"`, `"riverCreator"`, `"placement"`…). Pins form a stack: the newest is shown, and unpinning one shows the one before. Unpinning a covered pin removes it without changing what is shown. Pinning a key again changes its hint in place, so a mode that updates its hint (annex mode, journey path, measurer) keeps its place under a later pin. This replaces `tip(…, true)`, `clearMainTip`, `overlayMainTip`, `showMainTip` and the `data-main` / `data-color` attributes.
- `StatusLine.readout(message)`: what the pointer is over on the map: the hovered element's description, else the active data layer's value in the cell. Map hover writes it on every move. It shows over the pins; an empty readout shows the newest pin, so a mode's hint is the fallback while the pointer is over nothing to describe. Pinning and unpinning drop the readout, which is stale by then, since a mode may take over the map hover.
- `StatusLine.clear()`: drops all pins and the readout. Used when a map is replaced, as `clearMainTip` is in the lifecycle today.
- Progress, such as lazy-module loading, is a pin unpinned when the work ends.
- The element is renamed `#statusLine`. The loading fade, the "Tooltip size" option and the UI tour follow the rename.

**Toasts (new).** A function `toast(message, type = "info")` and a column at the bottom centre, just above the status line, where users already look for messages. The bottom-right corner holds the scale bar and the Assistant bubble, and the top right the notes box:

- Types: `info`, `success`, `warn`, `error`, with the existing colours.
- One time for all: 6 s. Errors have no timer and stay until clicked.
- Hovering pauses the timer. A click dismisses. At most 4 are visible; a fifth removes the oldest, errors included. An identical visible message restarts its timer instead of stacking.
- `role="status"` for info and success, `role="alert"` for warn and error.
- `notify()` from `utils/notices` is routed to `toast`. `report()` is unchanged.

**Error dialog (new).** `showError(error, context?)` opens a `Dialog.message` titled "Error":

- Body: `context` (what the user was doing, translated) and the error's message.
- A `<details>` block with the stack, app version and user agent, plus a "Copy details" button.
- A global handler for `error` and `unhandledrejection`, installed by `app/` at boot. It ignores errors whose source is another origin or an extension URL, and `ResizeObserver` loop notices. It shows each distinct message once per session.

### Call-site classification

The rules every migrated `tip()` call follows:

| Today | Becomes |
| --- | --- |
| `data-tip` / `dataset.tip` | unchanged: hover tooltip |
| `tip(x)` inside a hover handler (d3 `mouseover` / `mousemove` / `mouseenter`) | a `data-tip` on the element; `Tooltip.show` only when the text depends on the pointer position |
| `tip(x, true)` set when an edit mode starts | `StatusLine.pin(key, x)`, `unpin(key)` when the mode ends |
| `tip(x, *, "success" \| "warn" \| "info", time)` after an action | `toast(x, type)`, the time dropped |
| `tip(x, *, "error")` for an input or state mistake | `toast(x, "error")` |
| `tip(errorText(error), …)` in a `catch` | `showError(error, context)` |
| progress with a known end ("Preparing for download…") | `StatusLine.pin`, unpinned when done |
| progress with no end signal | `toast(x)` |
| `clearMainTip()` at a mode's end | `StatusLine.unpin(key)` |
| `clearMainTip()` in the lifecycle | `StatusLine.clear()` |

### Map hover

`showMapTooltip` writes one answer to `StatusLine.readout`: the element's `data-tip`, else its description (burg, label, route, emblem, market, goods, traffic…), else the layer value. A pinned hint no longer suppresses it. Editors with their own map hover (paint, labels) write the readout too. The notes box is unchanged.

### Slices

1. **Hover tooltip.** Extract the markup renderer, build `Tooltip`, delegate `data-tip` from the document, and move map element descriptions and the hover-handler `tip()` calls to it. The layer readout keeps using the bottom line.
2. **Status line.** `StatusLine` with pins and the readout; migrate pinned hints, `overlayMainTip`, `loadingTip`, the first-visit hint, the lifecycle clears, the rename, the tour and the size option. Hover hints that were pinned on `mouseenter` (culture and religion centres) become `data-tip`. `FMG.clearMainTip` becomes `FMG.StatusLine`.
3. **Toasts.** `toast()`; migrate typed and timed `tip()` calls and route `notify`. An explicit time is kept only when longer than the type's default. The untyped calls were hover text in disguise (charts, hierarchy tree, slider values, lock icons, fill boxes, the 3D canvas) and became `data-tip` or `Tooltip.show`.
4. **Error dialog.** `showError()`, the global handler, and the caught-exception sites. Most caught exceptions were a model refusing a user action (`Burgs.add`, `setPopulation`, `moveCenter`, a pasted blazon, an icon link) and became error toasts; only failures the user cannot fix by acting differently open the dialog: exports, autosave, icon archive export, broken hierarchy data. The app version reaches the report through `reportUncaughtErrors(version)` at boot, since the versioning service sits above the UI.
5. **Removal.** Delete `tip()` and update `architecture.md`, `ui-style-guide.md`, `lazy-loading.md` and the wiki pages that describe the tip line.

## Testing Decisions

Tests check what the user sees: the text and position of the surface, and when it appears or goes. They do not check internal state. Test files sit next to the module and use jsdom, as `ui/tooltips.test.ts` and `ui/map/map-tooltip.test.ts` already do. Timers use Vitest's fake timers.

- **Tip markup:** keeps formatting and badges; drops scripts, event attributes, `url()` styles, foreign `<use>` references, and unknown tags (keeping their text). Ported from the current tooltip tests.
- **Hover tooltip:** the text built for a `data-tip` element (clipped value first, shortcut, remove hint, lock tip); the show delay with no tooltip shown and the instant change of a shown one; the hide delay; hidden on `pointerdown`; map tips sent to the status line; flipped near the right and bottom edges.
- **Status line:** pin and unpin order, including unpinning a covered pin and re-pinning in place; the readout shown over the pins; `clear`.
- **Toasts:** errors staying until clicked, hover pause, the cap of 4, de-duplication of a repeated message.
- **Error dialog:** the global handler ignores other-origin errors and shows a repeated message once.
- Tests that assert on `#tooltip` text (paint editor, relief editor, icon picker, save, the layers round-trip e2e spec) are updated to the surface their message moves to, in the slice that moves it.

## Out of Scope

- Rewording messages. A migrated call keeps its text and translation key. The few messages that read differently as a toast are reworded in the final slice, together with the locale pass.
- Inline validation on form fields. Input mistakes become toasts. Marking the field itself is a later improvement.
- The notes box (the hovered entity's notes, top right).
- The generation reports window (`report` / `showReports`).
- Rich tooltips with interactive content (links, buttons). The tooltip never takes pointer events.

## Further Notes

- `title` attributes stay banned for help text (`ui-style-guide.md`): `data-tip` is the only way to give a control a tooltip.
- New interface strings ("Copy details", "Error", the tour texts) follow the translation rules. Existing keys are reused where they exist, and the locale pass runs once the feature is done.
- The pinned-hint workaround (pinning a timed result so hovering does not erase it) disappears with toasts. That is the main reason most pinned calls are not status hints.
