# Lore fork version

This repository is the Lore and Roll fork of Azgaar's Fantasy Map Generator. It is served at `https://map-generator.loreandroll.com/`.

## Current base

The Azgaar base is **1.162.0**. The current Lore revision is **1.162.0.1** in `src/services/versioning.ts`.

## Fork revisions

A change on `master` (or on the Lore branches `azgaar` and `lore-n-roll`) and every deploy of this generator must bump the fourth number:

| Event | Version |
|---|---|
| Azgaar 1.162.0, no Lore revision yet | `1.162.0` |
| First Lore change or deploy | `1.162.0.1` |
| Next Lore change or deploy | `1.162.0.2` |
| After taking Azgaar 1.163.0 | `1.163.0` |
| First Lore change on that new base | `1.163.0.1` |

Edit `VERSION` by hand. The pre-commit hook runs `scripts/sync-version.js`, which copies the three-part base into `package.json` and `package-lock.json`. npm rejects a fourth part, so those files stay at `1.162.0` while the app and `.map` files can report `1.162.0.1`.

Map load compares the first three numbers. A fork revision does not auto-update an existing `.map`.

Do not add Lore fork revisions to Azgaar's `docs/wiki/Changelog.md` release headers. Those headers stay three-part Azgaar versions.
