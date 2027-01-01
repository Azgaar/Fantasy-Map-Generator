# Fantasy Map Generator for Obsidian

A map beside the notes of its **Export → Export to Markdown → Obsidian Vault**. Desktop only.

- **Browse:** click a name, icon, emblem or line on the map to open its page. The usual keys open it in a new tab, a split or a window.
- **Preview:** hold Ctrl or Cmd over a link on the map. _Page preview_ in Obsidian's settings can drop the need for the key.
- **Right-click:** everything at a place, territories included, with pages to open or to create.
- **Follow:** the map moves to the page you open. Turn it off in the ⋯ menu of the pane.
- **Find:** search all names of the map with the button above it or the _Find on the map_ command.
- **Layers:** the Generator's presets and layers as a menu.
- **Edit:** the pencil brings back the Generator's own controls, and clicks open its editors.
- **Save:** saving in the Generator, or _Save the map to the vault_ in the ⋯ menu, writes over the map's `.map` file. The version before it is kept beside as `.map.bak`. If the file has changed since the pane loaded or saved it, by a sync for example, the plugin asks first.
- **Map from the vault:** a new pane loads the `.map` file that matches the open page, or the latest one in the vault.

## Install

The export includes the plugin and the map: open the unzipped folder as a vault and choose _Trust author and enable plugins_.

To add it to another vault:

1. Copy `manifest.json`, `main.js` and `styles.css` to `<vault>/.obsidian/plugins/fantasy-map-generator/`.
2. Restart Obsidian and enable _Fantasy Map Generator_ in Settings → Community plugins.
3. Put the `.map` (or `.gz`) file anywhere in the vault.

The address of the Generator can be changed in the settings of the plugin, for example to a local copy.

## Limits

- Only the last version before a save is kept. To go back to it, delete the `.map` file and remove `.bak` from the name of the copy.
- A map with no file in the vault is saved to the vault's root folder, one loaded from a `.gz` to a new `.map` beside it.
- Vaults exported before 0.4.0 of the plugin cannot save: replace the three plugin files as described above.
- If the page belongs to another map than the pane shows, the plugin asks before it loads that one.
- A newer file in the vault is not loaded by itself: choose _Reload the map from its file_ in the ⋯ menu of the pane.
- Files saved by old versions of the Generator may have no map id. Load and save them once more.
- The pane has its own browser storage, so maps saved in your browser are not there.
- Pages match by `fmg_id` and `fmg_map`. The Generator must show the same map; one regenerated or resampled since is another map.
- While browsing, the map is switched to the Generator's view-only mode.
- Changes on the map do not reach the pages.

## How it works

The pane is a `webview` with the Generator opened as `?app=obsidian`. It then makes no map of its own but waits for the plugin, which calls the methods of [`src/services/obsidian.ts`](../src/services/obsidian.ts) through `FMG.Services.Obsidian` and gets clicks and hovers back as console messages.

Every exported vault carries a copy of the plugin that is never updated, while the Generator's site is. So methods and messages of that service may be added, but not renamed or removed.

The export writes the address of the Generator it was made in to the plugin's `data.json`, so the map opens in a version that can read it. `vault-readme.md` is the README of the exported vault.
