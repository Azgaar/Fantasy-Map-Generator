# Lore fork version

This repository is the Lore and Roll fork of Azgaar's Fantasy Map Generator. It is served at `https://map-generator.loreandroll.com/`.

## Current version

The Azgaar base is **1.164.0**. Our `VERSION` is **1.164.0.7** in `src/services/versioning.ts`.

We always have fork changes. A new Azgaar release is never left as the bare three-part number:

| Azgaar release | Our version |
|---|---|
| `1.162.0` | `1.162.0.1` |
| `1.163.0` | `1.163.0.1` |
| later `1.163.0` Lore change or deploy | `1.163.0.2`, `1.163.0.3`, … `1.163.0.11` |
| `1.163.2` | `1.163.2.1` |
| later `1.163.2` Lore change or deploy | `1.163.2.2` |
| `1.164.0` | `1.164.0.1` |
| later `1.164.0` Lore change or deploy | `1.164.0.2`, `1.164.0.3`, `1.164.0.4`, `1.164.0.5`, `1.164.0.6`, `1.164.0.7` |

Edit `VERSION` by hand. The pre-commit hook runs `scripts/sync-version.js`, which copies the three-part base into `package.json` and `package-lock.json`. npm rejects a fourth part, so those files stay at `1.164.0` while the app and `.map` files report `1.164.0.7`.

Map load compares the first three numbers. A fork revision does not auto-update an existing `.map`.

Do not add Lore fork revisions to Azgaar's `docs/wiki/Changelog.md` release headers. Those headers stay three-part Azgaar versions.

When merging Azgaar `master`, keep Lore features: embedded Backup/Export, parent save, parent PNG export, language query, About credits, and the four-part version.

An embedded open (`parentOrigin`) fits the map to the iframe on load and again whenever that frame changes size, including when the frame shrinks. A stored location pin keeps its zoom or area focus across those resizes. A burg pin zooms to the burg and opens the burg panel and its city map. When Focus is a containing zone, state, or province, the map still zooms to the burg and fogs everything outside that area. Zoom and pan still work inside the frame. The Layers menu and dialogs stay at normal text size, cap to the iframe, and scroll when they are taller or wider than that frame.
