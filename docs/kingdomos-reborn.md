# KingdomOS Reborn — experimental first playable slice

This branch starts from Azgaar 1.159.0, upstream commit 2d954402. The previous iframe/desktop integration is deliberately not carried forward. The standard Azgaar application remains available for world generation, import and editing; a new KingdomOS panel is installed after a native map is generated or loaded.

## Play
1. Run npm ci and npm run dev with Node 24. Open the local app with ?kingdomos=1 added to its URL.
2. Generate a small map or import your existing .map with the normal Azgaar interface. Export a backup before resetting.
3. Choose Play existing world or Reset to frontier (removes states, burgs, markets, routes and chronicle; retains geography, deposits, rural people, cultures and religions; sets populated land to development 3).
4. Click the map to select a land cell, choose a nation or found one with the director action. Use the panel actions. Three actions per nation per turn, three discounted opportunities. Choose brush size; frontier painting claims a connected patch starting adjacent to your border. Map pan and zoom remain native.
5. Inspect native goods output, imports, exports and consumption. Found burgs and markets, connect roads, develop territory, recruit, set tax or diplomatic policy. Markets and goods reflect the last native production run, not a persistent warehouse.
6. Advance turn; simple AI frontier expansion, native economic recalculation, persistent gold credit, population change, refreshed draft and a historical event affecting a world nation. Resolve the event before advancing again.
7. Save campaign JSON (contains native map and game-specific turn state); native .map export remains available separately.

## Intentional limits
First vertical slice, not the complete design. Prototype combat is a single probabilistic border clash based on native land-regiment power with persistent losses and immediate territorial transfer, not the native tactical battle replay or occupation/peace system. No AI war/diplomacy, fleet recruitment, strategic movement, full blank population reset, long-term projects, supply contracts, resource stockpiles, or complete director/ruler permissions. Native editing controls remain accessible, so the panel is not a competitive rules/security boundary. The first pass balances actions using gold, AP and native equipment consumption rather than implementing resource inventory. No historic slave trade mechanic is added. Full map edits outside the panel may invalidate campaign state; export before editing. Economy finance converts representative-day net revenue to a capped turn credit (not historical accounting). Native map reload resets campaign unless loading a campaign file. Test on smaller maps before large worlds.

## Verification
The branch includes pure rule tests and a GitHub Actions build. Runtime browser testing, economy performance, reset round trips and native battle integration are still required before merge.

## Browser deployment
The fork owner must enable GitHub Pages with Source: GitHub Actions in Settings → Pages. Run the existing Deploy static content to Pages workflow from the kingdomos-reborn branch. It builds using /Azgaar-map/ as its asset base and deploys dist. The intended game URL is https://mrektidd.github.io/Azgaar-map/?kingdomos=1. Without the query parameter the native map editor remains available. Pages was disabled when this was prepared; this URL is not live until a successful deployment.

## Guided setup (iteration 2)
Choose a world, name and place a capital, paint connected frontier cells with hover preview, and place a second settlement. Setup is free and saved with the campaign. You can skip the tutorial and continue founding or painting before starting history. Drag pans; click paints one connected patch. Economy and advanced gameplay are deferred until Begin history; experimental systems remain available in a separate drawer. Existing saves default to normal play. The new brush rules have unit tests; browser testing remains necessary.

The KingdomOS prototype workflow now also runs a browser smoke test for founding a named capital, previewing and painting a frontier, and placing a second settlement. Once the tutorial milestone is complete, selecting paint again stays in paint mode.

## Historical director (iteration 3)
One year per turn. A weighted scheduler selects a featured state and avoids immediate repeats when more than one exists. Recent history, frontier and stability affect weighting. A major opportunity and up to two feasible optional actions are drawn from world facts. Only event-granted map actions are available outside setup/god mode; resource and manpower eligibility is based on native output and consumption (not stockpiles). Mandatory minima block advance; unavailable tasks can be rechecked. Non-featured states make independent heuristic choices (expansion, settlement, markets, recruitment, diplomacy, border conflict, secession, annexation, collapse and new nation emergence); all states receive economy/population updates. Wars use simple native-power resolution, not the native tactical battle system. Opportunity progress and scheduler persist in campaign JSON. Previous saves migrate to a newly drawn opportunity. The mode selector in the scheduler supports a fixed ruler ID for future use; ruler mode is not exposed in this iteration. Optional objective: participate in 20 historical years; unlimited sandbox afterwards. Native Layers/Style remain accessible; god mode restores native edit tabs. Native hotkeys and other editor entry points are not a security boundary. No complete balance, deterministic native RNG, or full supply-chain logistics claimed.
