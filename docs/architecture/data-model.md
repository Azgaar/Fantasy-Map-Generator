**FMG data model** is poorly defined, inconsistent and not well-documented. This page is an attempt to document it. Once everything is documented, it can be used for building a new consistent model. Please note the current document reflect the object model **as is**, so with all its quirks. The model we want to get is covered in the [future-data-model.md](future-data-model.md) page.

The map data lives in the ambient `pack` and `grid` objects; the browser console reaches them as `FMG.pack` and `FMG.grid`.

# Basic objects

FMG has two meta-objects storing most of the map data:

- `grid` contains map data before _repacking_ `GridGraph`
- `pack` contains map data after _repacking_ `PackedGraph`

Repacking is a process of amending an initial voronoi diagram, that is based on points on a sampling lattice (a jittered square grid by default), into a voronoi diagram optimized for the current landmass. So the `pack` object is used for most of the data, but data laid out in lattice rows and columns is available only via the `grid` object.

## Voronoi data

Both `grid` and `pack` contain Voronoi geometry and connectivity. The generated geometry is rebuilt from its points when a map is loaded. User edits are stored separately as graph overrides and applied after rebuilding.

The Wrap Tool records moved packed vertices in `GraphOverride.state.pack.vertices.p`, keyed by vertex id, as `[originalPoint, editedPoint]` pairs. This state is saved in map record `51`. On load, an edit is restored only if the rebuilt vertex still has the recorded original coordinates; edits that no longer fit the graph are discarded. Moving or restoring vertices also refreshes cell and feature areas.

### Grid object

- `grid.sampling`: `string` - the lattice the points sit on (`square`, `hexPointy`, `hexFlat`, `diamond`, `triangle`). Not saved: it is set from `options.map.graph.sampling` when the grid is built or loaded, previews built for the next map carry their own
- `grid.spacing`: `number` - the lattice step that gives each cell an area of `spacing²`, derived from `options.map.graph.points`
- `grid.cellsY`: `number` - number of cells in column
- `grid.cellsX`: `number` - number of cells in row
- `grid.points`: `number[][]` - coordinates `[x, y]`, one per lattice slot, in rows of `cellsX`. Moved off the lattice by `options.map.graph.jitter`. Numbers rounded to 2 decimals
- `grid.boundary`: `number[][]` - off-canvas points used to cut the diagram by the canvas edges: points every two spacings on the classic grid (square at jitter 0.9), two rings of lattice slots outside the map otherwise
- `grid.cells`: `{}` - cells data object, including voronoi data:
- - `grid.cells.i`: `number[]` - cell indexes `Uint16Array` or `Uint32Array` (depending on cells number)
- - `grid.cells.c`: `number[][]` - indexes of cells adjacent to each cell (neighboring cells)
- - `grid.cells.v`: `number[][]` - indexes of vertices of each cell
- - `grid.cells.b`: `number[]` - indicates if cell borders map edge, 1 if `true`, 0 if `false`. Integers, not Boolean

- `grid.vertices`: `{}` - vertices data object, contains only voronoi data:
- - `grid.vertices.p`: `number[][]` - vertices coordinates `[x, y]`, integers
- - `grid.vertices.c`: `number[][]` - indexes of cells adjacent to each vertex, each vertex has 3 adjacent cells
- - `grid.vertices.v`: `number[][]` - indexes of vertices adjacent to each vertex. Most vertices have 3 neighboring vertices, bordering vertices has only 2, while the third is still added to the data as `-1`

### Pack object

- `pack.cells`: `{}` - cells data object, including voronoi data:
- - `pack.cells.i`: `number[]` - cell indexes `Uint16Array` or `Uint32Array` (depending on cells number)
- - `pack.cells.p`: `number[][]` - cells coordinates `[x, y]` after repacking. Numbers rounded to 2 decimals
- - `pack.cells.c`: `number[][]` - indexes of cells adjacent to each cell (neighboring cells)
- - `pack.cells.v`: `number[][]` - indexes of vertices of each cell
- - `pack.cells.b`: `number[]` - indicator whether the cell borders the map edge, 1 if `true`, 0 if `false`. Integers, not Boolean
- - `pack.cells.g`: `number[]` - indexes of a source cell in `grid`. `Uint16Array` or `Uint32Array`. The only way to find correct `grid` cell parent for `pack` cells

- `pack.vertices`: `{}` - vertices data object, contains only voronoi data:
- - `pack.vertices.p`: `number[][]` - vertices coordinates `[x, y]`, integers
- - `pack.vertices.c`: `number[][]` - indexes of cells adjacent to each vertex, each vertex has 3 adjacent cells
- - `pack.vertices.v`: `number[][]` - indexes of vertices adjacent to each vertex. Most vertices have 3 neighboring vertices, bordering vertices has only 2, while the third is still added to the data as `-1`

## Features data

Features represent separate locked areas like islands, lakes and oceans.

### Grid object

- `grid.plates`: `object[]` - tectonic plates, optional. Each has `angle` - drift direction in radians, and `speed` - `0-1`
- `grid.features`: `object[]` - array containing objects for all enclosed entities of original graph: islands, lakes and oceans. Feature object structure:
- - `i`: `number` - feature id starting from `1`
- - `land`: `boolean` - `true` if feature is land (height >= `20`)
- - `border`: `boolean` - `true` if feature touches map border (used to separate lakes from oceans)
- - `type`: `string` - feature type, can be `ocean`, `island` or `lake`

### Pack object

- `pack.features`: `object[]` - array containing objects for all enclosed entities of repacked graph: islands, lakes and oceans. Note: element 0 has no data. Stored in .map file. Feature object structure:
- - `i`: `number` - feature id starting from `1`
- - `land`: `boolean` - `true` if feature is land (height >= `20`)
- - `border`: `boolean` - `true` if feature touches map border (used to separate lakes from oceans)
- - `type`: `string` - feature type, can be `ocean`, `island` or `lake`
- - `subtype`: `string`: feature subtype, the classification generators read. For land it is `continent`, `island`, `isle` or `lake_island`; for lake it is `freshwater`, `salt`, `dry`, `sinkhole`, `frozen` or `lava`; for ocean it is `ocean`, `sea` or `gulf` by cell count. The set is fixed: users pick within it in the Features Overview (and the Lake Editor), but cannot add subtypes
- - `group`: `string`: rendering group, the id of the SVG group the feature is drawn in — a pure rendering choice, independent of the subtype. Defaults to the subtype for lakes, `lake_island` for islands within lakes and `sea_island` for the rest of the land. Lakes can be moved between groups in the Features Overview, and new groups created in the Lake Editor; island groups are derived and fixed. Oceans have no rendering group
- - `cells`: `number` - number of cells in feature
- - `area`: `number` - feature area in map units squared. Islands and lakes use their polygon area; oceans sum the areas of their cells. The Features Overview converts this to display units and estimates the globe-wide area for features touching the map border
- - `firstCell`: `number` - index of the first (top left) cell in feature
- - `vertices`: `number[]` - indexes of vertices around the feature (perimetric vertices)
- - `name`: `string` - generated for every feature. Islands are named in the base of the culture on their first land cell and lakes on a shore cell; see [semantic names](../domain/semantic-names.md). Oceans belong to no culture: their meaning is a describing word or the map side they lie on, said in Human Generic (_Misty_, _West_); the subtype noun is shown separately. Any feature can be renamed in the Features Overview. Empty shows as _Unnamed_
- - `note`: `string` - optional. The user's note (legend) about the feature, as html. Removed with it
- - `meaning`: `object` - what an island's or a lake's name says. Optional. See [Name meanings](#name-meanings)
- - `flux`, `evaporation`: `number` - a lake's water supply and its evaporation, in `prec` units (100 mm a year) summed over cells. The supply is the rain on the lake and the runoff of its shores and inlets: rain less what land evaporates (Fu's form of the Budyko curve), so dry land feeds a lake little while its rivers, which carry a fixed share of the rain (`RAIN_SHARE`), stay as they are. A lake gets an outlet when its supply exceeds evaporation and it is not in a deep depression; without one it is `salt`, or `dry` when evaporation is over 4 times the supply. Lakes only
- - `coastline`: `object` - optional. The feature's own coastline settings (same shape as `options.map.coastline`), set in the Coastline Editor; the map-level settings no longer apply to it. Islands and lakes only

## Specific cells data

World data is mainly stored in typed arrays within `cells` object in both `grid` and `pack`.

### Grid object

- `grid.cells.h`: `number[]` - cells elevation in `[0, 100]` range, where `20` is the minimal land elevation. `Uint8Array`
- `grid.cells.f`: `number[]` - indexes of feature. `Uint16Array` or `Uint32Array` (depending on cells number)
- `grid.cells.t`: `number[]` - [distance field](https://prideout.net/blog/distance_fields/) from water level. `1, 2, ...` - land cells, `-1, -2, ...` - water cells, `0` - unmarked cell. `Uint8Array`
- `grid.cells.temp`: `number[]` - cells annual mean temperature in Celsius. `Int8Array`
- `grid.cells.prec`: `number[]` - cells annual precipitation in units of 100 mm. `Uint8Array`. The climate of a date, winds and currents are not stored: `Climate` derives them from `options.map.climate`, see [climate](../prd/climate.md)
- `grid.cells.plate`: `number[]` - indexes in `grid.plates`, optional as they are. `Uint8Array`

### Pack object

- `pack.cells.h`: `number[]` - cells elevation in `[0, 100]` range, where `20` is the minimal land elevation. `Uint8Array`
- `pack.cells.f`: `number[]` - indexes of feature. `Uint16Array` or `Uint32Array` (depending on cells number)
- `pack.cells.t`: `number[]` - distance field. `1, 2, ...` - land cells, `-1, -2, ...` - water cells, `0` - unmarked cell. `Uint8Array`
- `pack.cells.s`: `number[]` - cells score. Scoring is used to define best cells to place a burg. `Uint16Array`
- `pack.cells.biome`: `number[]` - cells biome index. `Uint8Array`
- `pack.cells.burg`: `number[]` - cells burg index. `Uint16Array`
- `pack.cells.culture`: `number[]` - cells culture index. `Uint16Array`
- `pack.cells.state`: `number[]` - cells state index. `Uint16Array`
- `pack.cells.province`: `number[]` - cells province index. `Uint16Array`
- `pack.cells.religion`: `number[]` - cells religion index. `Uint16Array`
- `pack.cells.good`: `number[]` - the good of the deposit on the cell (`0` if none). Marks the special good extracted on the cell. `Uint16Array`
- `pack.cells.market`: `number[]` - cells market index (`0` if unassigned). Filled by the market territory flood-fill. `Uint16Array`
- `pack.cells.prosperity`: `number[]` - cells rural prosperity in percent (`0` where no one lives or the economy has not run), kept by the economy run for quick reads. `Uint8Array`
- `pack.cells.development`: `number[]` - cells technological development, 1–100 where people live (`0`: nobody lives there, or water), generated from cultures and land before markets. Stored in .map file. `Uint8Array`
- `pack.cells.area`: `number[]` - cells area in pixels. `Uint16Array`
- `pack.cells.pop`: `number[]` - cells population in population points (1 point = 1000 people by default). `Float32Array`, not rounded to not lose population of high population rate
- `pack.cells.r`: `number[]` - cells river index. `Uint16Array`
- `pack.cells.fl`: `number[]` - cells flux amount. Defines how much water flow through the cell. Use to get rivers data and score cells. `Uint16Array`
- `pack.cells.conf`: `number[]` - cells flux amount in confluences. Confluences are cells where rivers meet each other. `Uint16Array`
- `pack.cells.harbor`: `number[]` - cells harbor score. Shows how many water cells are adjacent to the cell. Used for scoring. `Uint8Array`
- `pack.cells.haven`: `number[]` - cells haven cells index. Each coastal cell has haven cells defined for correct routes building. `Uint16Array` or `Uint32Array` (depending on cells number)
- `pack.cells.routes`: `object` - cells connections via routes. E.g. `pack.cells.routes[8] = {9: 306, 10: 306}` shows that cell `8` has two route connections - with cell `9` via route `306` and with cell `10` by route `306`

# Secondary data

Secondary data available as a part of the `pack` object.

## Cultures

Cultures (races, language zones) data is stored as an array of objects with strict element order. Element 0 is reserved by the _wildlands_ culture. If culture is removed, the element is not getting removed, but instead a `removed` attribute is added. Object structure:

- `i`: `number` - culture id, always equal to the array index
- `base`: `string` - _nameBase_ id, name base is used for names generation
- `name`: `string` - culture name
- `ancestry`: `string` - optional. Culture ancestry (race), e.g. "Elfish", "Dwarven", "Human"
- `origins`: `number[]` - ids of origin cultures. Used to render cultures tree to show cultures evolution. The first array member is main link, other - supporting out-of-tree links
- `shield`: `string` - shield type. Used for emblems rendering
- `center`: `number` - cell id of culture center (initial cell)
- `code`: `string` - culture name abbreviation. Used to render cultures tree
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `expansionism`: `number` - culture growth multiplier. Used mainly during cultures generation to spread cultures not uniformly
- `popFactor`: `number` - culture population factor, used to scale rural and urban population
- `development`: `number` - technological development at the culture center, 1–100, before its type's adjustment. Set from the predefined culture; `33` when none
- `type`: `string` - culture type, see [culture types](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Culture-types)
- `area`: `number` - culture area in pixels
- `cells`: `number` - number of cells assigned to culture
- `rural`: `number` - rural (non-burg) population of cells assigned to culture. In population points
- `urban`: `number` - urban (burg) population of cells assigned to culture. In population points
- `lock`: `boolean` - `true` if culture is locked (not affected by regeneration)
- `removed`: `boolean` - `true` if culture is removed
- `note`: `string` - optional. The user's note (legend) about the culture, as html. Removed with it

## Burgs

Burgs (settlements) data is stored as an array of objects with strict element order. Element 0 is the number `0`, not an object. If burg is removed, the element is not getting removed, but instead a `removed` attribute is added. Object structure:

- `i`: `number` - burg id, always equal to the array index
- `name`: `string` - burg name
- `cell`: `number` - burg cell id. One cell can have only one burg
- `x`: `number` - x axis coordinate, rounded to two decimals
- `y`: `number` - y axis coordinate, rounded to two decimals
- `culture`: `number` - burg culture id
- `meaning`: `object` - what the name says, apart from any language. Optional: a name without one is a proper name. See [Name meanings](#name-meanings)
- `state`: `number` - burg state id
- `feature`: `number` - burg feature id (id of a landmass)
- `population`: `number` - burg population in population points
- `type`: `string` - the burg's culture type (Generic, River, Lake, Naval, Nomadic, Hunting, Highland), which is about geography, not rank. Capital status is `capital`; size class is `group`. See [culture types](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Culture-types)
- `group`: `string` - Burg classification and rendering group. It is also the default Label Group for the Burg label
- `label`: `Label` - optional Burg-label overrides. Burg labels use the Burg name, coordinates, and `burg.group` by default; `label.group` can override only the label group
- `coa`: `object` - heraldic emblem in [Armoria's COA format](https://github.com/Azgaar/armoria-api#readme), or picture emblem `{ icon: string, shield?: string }` referring to an icon in the library. Both forms may have optional `size`, `x` and `y` fields for map placement. A picture emblem can be clipped to a shield, but cannot be edited as heraldry in Armoria
- `MFCG`: `number` - burg seed in [Medieval Fantasy City Generator](https://watabou.github.io/city-generator) (MFCG). If not provided, seed is combined from map seed and burg id
- `link`: `string` - custom link to burg in MFCG. `MFCG` seed is not used if link is provided
- `capital`: `number` - `1` if burg is a capital, `0` if not (each state has only 1 capital)
- `port`: `number` - if burg is not a port, then `0`, otherwise feature id of the water body the burg trades by. For coastal burgs this is the adjacent sea/lake; for burgs on a navigable river it is the water body the river ultimately drains into (the ocean, or a closed lake for endorheic basins), so river burgs join that body's sea-route network
- `production`: `[good: number, units: number][]` - units of each good made in the last production run, what its deposit yielded included. The burg's trades are its `pack.deals`. Economy debug mode keeps every step of the run in memory, never in the burg (see `EconomyDebug` in the economy domain doc)
- `product`: `number` - net product (gross sell revenue minus ingredient costs) from the last production run
- `treasury`: `number` - cash balance after the last economy run, below zero when the burg is in debt: reset to its adjustments minus its poll tax when production starts, then changed by ingredient purchases, post-tax sale revenue and demand-fill purchases. A market's center also takes the margin on each trade there, less the license fee, which the margin pays as it comes in and the treasury pays for what is left at the day's end.
- `adjustments`: `{ name: string, value: number }[]` - optional, the burg's income or costs a day besides trade, as named lines set by the user (`Burgs.setAdjustments`): rents, gifts; negative for debts or upkeep. Their sum comes at dawn; kept on regeneration
- `pollTaxPaid`: `number` - poll tax paid to its state in the last economy run: its state's `pollTax` × its population, 0 for a burg with no market or of the neutrals
- `citadel`: `number` - `1` if burg has a castle, `0` if not. Used for MFCG
- `plaza`: `number` - `1` if burg has a marketplace, `0` if not. Used for MFCG
- `shanty`: `number` - `1` if burg has a shanty town, `0` if not. Used for MFCG
- `temple`: `number` - `1` if burg has a temple, `0` if not. Used for MFCG
- `walls`: `number` - `1` if burg has walls, `0` if not. Used for MFCG
- `lock`: `boolean` - `true` if burg is locked (not affected by regeneration)
- `removed`: `boolean` - `true` if burg is removed
- `note`: `string` - optional. The user's note (legend) about the burg, as html. Removed with it

## States

States (countries) data is stored as an array of objects with strict element order. Element 0 is reserved for `neutrals`. If state is removed, the element is not getting removed, but instead a `removed` attribute is added. Object structure:

- `i`: `number` - state id, always equal to the array index
- `name`: `string` - short (proper) form of the state name
- `meaning`: `object` - what the name says. Optional. See [Name meanings](#name-meanings)
- `form`: `string` - state form type. Available types are `Monarchy`, `Republic`, `Theocracy`, `Union`, and `Anarchy`
- `formName`: `string` - string form name, used to get state `fullName`
- `fullName`: `string` - full state name. Combination of the proper name and state `formName`
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `center`: `number` - cell id of state center (initial cell)
- `pole`: `number[]` - state pole of inaccessibility (visual center) coordinates, see [the concept description](https://blog.mapbox.com/a-new-algorithm-for-finding-a-visual-center-of-a-polygon-7c77e6492fbc?gi=6bd4fcb9ecc1)
- `culture`: `number` - state culture id (equals to initial cell culture)
- `type`: `string` - state type, see [culture types](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Culture types)
- `expansionism`: `number` - state growth multiplier. Used mainly during state generation to spread states not uniformly
- `area`: `number` - state area in pixels
- `burgs`: `number` - number of burgs within the state
- `cells`: `number` - number of cells within the state
- `rural`: `number` - rural (non-burg) population of state cells. In population points
- `urban`: `number` - urban (burg) population of state cells. In population points
- `neighbors`: `number[]` - ids of neighboring (bordering by land) states
- `provinces`: `number[]` - ids of state provinces
- `diplomacy`: `string[]` - relation to each state by its id: `Ally`, `Friendly`, `Neutral`, `Suspicion`, `Enemy` (at war), `Unknown`, `Rival`, `Vassal` (of that state) or `Suzerain` (to that state); both sides hold the same relation except a vassal pair. 'x' for self and neutrals. Wars, alliances and vassalages are kept as [events](#events)
- `alert`: `number` - state war alert, 0.1–5, set with the forms (`States.defineAlert`) from realized expansionism and relations; its forces and default military spending scale with it. See [military forces page](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Military-Forces)
- `upkeep`: `number` - optional, 0–1, the army upkeep the user fixed (`Military.setUpkeep`); it replaces the computed one (`Military.getComputedUpkeep`) wherever upkeep counts
- `military`: `Regiment[]` - list of state regiments, see [military forces page](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Military-Forces)
- `label`: `Label` - optional state-label data. If absent, the renderer derives the text, path, and relative size from the State data and label mode
- `coa`: `object` - heraldic emblem in [Armoria's COA format](https://github.com/Azgaar/armoria-api#readme), or picture emblem `{ icon: string, shield?: string }` referring to an icon in the library. Both forms may have optional `size`, `x` and `y` fields for map placement. A picture emblem can be clipped to a shield, but cannot be edited as heraldry in Armoria
- `economy`: `StateFinance` - the state's taxes, fees, tariffs, budget and treasury; all zero, with no tariffs and the whole budget to the treasury, for neutrals:
  - `salesTax`: `number` - sales tax rate `0..1` charged on deals where this state is the seller. Generated from `form` (Monarchy 0.1, Union 0.1, Theocracy and Republic 0.05, Anarchy 0), jittered per state. Always `0` for neutrals
  - `pollTax`: `number` - flat poll tax per population point: burgs pay it first from their sales, rural people from what their produce earns, as far as it goes. Generated from `form` (Monarchy 0.1, Theocracy 0.1, Republic 0.05, Union and Anarchy 0), jittered per state. Always `0` for neutrals
  - `marketFee`: `number` - license fee a day the center burg of each market in the state pays it, whatever the market's trade. Generated from `form` (Monarchy 50, Theocracy 100, Republic 20, Union and Anarchy 0), as far above or below the base as the state's sales tax is (¼× to 2×). `0` for neutrals and for states added by hand
  - `adjustments`: `{ name: string, value: number }[]` - the state's income or costs a day besides taxes, as named lines set by the user (`States.setAdjustments`): tribute, crown estates, loans; negative for debts or tribute paid. Their sum is added to what it collects; kept on regeneration. Empty by default
  - `budget`: `{ court, administration, infrastructure, military, corruption }` - each expense in whole percents (0–100) of the taxes the state collects, free to sum past 100 into debt, and `corruption` (0–100, whole), the share of each expense officials pocket. Generated with the forms: corruption by `States.defineCorruption` (the form's share, Monarchy 10, Theocracy 7.5, Republic 5, Union 2.5, Anarchy 0, doubled for despotic form names, plus up to 15 for size in cells and up to 10 for people of other cultures and faiths), the expenses by `States.defineExpenses` (the form's base, grown by the capital's share of the townspeople, the burgs ruled, urbanization and war alert). Set by `States.setBudget` and `States.setCorruption`
  - `collected`: `number` - all the taxes collected in the last economy run, before corruption and expenses, set by `Taxes.collect()`; the tax burden reads it
  - `spent`: `{ court, administration, infrastructure, military }` - what each expense bought in the last economy run, set by `StateOrders`
  - `pocketed`: `number` - what officials pocketed of the taxes collected in the last economy run, set by `Taxes.collect()`. The Taxes panels show it, so a corruption rate changed since stays out of it until the next run. `0` for maps saved before v1.157.0
  - `treasury`: `number` - the treasury balance from the last economy run, the taxes less the expenses, negative for a state spending beyond them. Reset and refilled by `Taxes.collect()` from `deal.tax` (sales tax) plus `deal.tariff` (import tariffs) plus the poll tax its burgs and rural people paid (`Taxes.getPollTax`) plus the market fees of markets centered in it (`Taxes.getMarketFees`), less corruption and what its expenses spent. Always `0` for neutrals
  - `tariffs`: `TariffRule[]` - list of import tariff and embargo rules `{ states: number[] | "all", goods: number[] | "all", rate: number | "embargo" }`. Procedurally seeded from diplomacy relations with a `0.05` baseline for all foreign states and goods. Empty array `[]` for neutrals
- `lock`: `boolean` - `true` if state is locked (not affected by regeneration)
- `removed`: `boolean` - `true` if state is removed
- `note`: `string` - optional. The user's note (legend) about the state, as html. Removed with it

### Regiment

- `i`: `number` - regiment id, equals to the array index of regiment in the `state[x].military` array. Not unique, as unique string `regimentStateId-regimentId` is used
- `x`: `number` - regiment x coordinate
- `y`: `number` - regiment y coordinate
- `bx`: `number` - regiment base x coordinate
- `by`: `number` - regiment base y coordinate
- `angle`: `number` - regiment rotation angle degree
- `icon`: `string` - icon reference: a bare symbol id such as `glyph-2694-fe0f` or `custom-1a2b3c4d` (see [Icons](icons.md)); empty for none
- `cell`: `number` - original regiment cell id
- `state`: `number` - regiment state id
- `name`: `string` - regiment name
- `n`: `number` - `1` if regiment is a separate unit (like naval units), `0` is not
- `u`: `Record<unitName, number>` - regiment content object, in population points like its total `a`; `Military.getTroops` shows them as troops
- `note`: `string` - optional. The user's note (legend) about the regiment, as html. Removed with it

## Provinces

Provinces data is stored as an array of objects with strict element order. Element 0 is not used. If religion is removed, the element is not getting removed, but instead a `removed` attribute is added. Object structure:

- `i`: `number` - province id, always equal to the array index
- `name`: `string` - short (proper) form of the province name
- `formName`: `string` - string form name, used to get province `fullName`
- `fullName`: `string` - full state name. Combination of the proper name and province `formName`
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `center`: `number` - cell id of province center (initial cell)
- `pole`: `number[]` - province pole of inaccessibility (visual center) coordinates, see [the concept description](https://blog.mapbox.com/a-new-algorithm-for-finding-a-visual-center-of-a-polygon-7c77e6492fbc?gi=6bd4fcb9ecc1)
- `area`: `number` - province area in pixels
- `burg`: `number` - id of province capital burg if any
- `burgs`: `number[]` - id of burgs within the province. Optional (added when Province editor is opened)
- `cells`: `number` - number of cells within the province
- `rural`: `number` - rural (non-burg) population of province cells. In population points
- `urban`: `number` - urban (burg) population of state province. In population points
- `coa`: `object` - heraldic emblem in [Armoria's COA format](https://github.com/Azgaar/armoria-api#readme), or picture emblem `{ icon: string, shield?: string }` referring to an icon in the library. Both forms may have optional `size`, `x` and `y` fields for map placement. A picture emblem can be clipped to a shield, but cannot be edited as heraldry in Armoria
- `label`: `Label` - optional Province-label overrides. If absent, the renderer derives the text and path from Province data
- `lock`: `boolean` - `true` if province is locked (not affected by regeneration)
- `removed`: `boolean` - `true` if province is removed
- `note`: `string` - optional. The user's note (legend) about the province, as html. Removed with it
- `meaning`: `object` - what the name says. Optional. See [Name meanings](#name-meanings)

## Religions

Religions data is stored as an array of objects with strict element order. Element 0 is reserved for "No religion". If province is removed, the element is not getting removed, but instead a `removed` attribute is added. Object structure:

- `i`: `number` - religion id, always equal to the array index
- `name`: `string` - religion name
- `type`: `string` - religion type. Available types are `Folk`, `Organized`, `Heresy` and `Cult`
- `form`: `string` - religion form
- `deity`: `string` - religion supreme deity if any
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `code`: `string` - religion name abbreviation. Used to render religions tree
- `origins`: `number[]` - ids of ancestor religions. `[0]` if religion doesn't have an ancestor. Used to render religions tree. The first array member is main link, other - supporting out-of-tree links
- `center`: `number` - cell id of religion center (initial cell)
- `culture`: `number` - religion original culture
- `expansionism`: `number` - religion growth multiplier. Used during religion generation to define competitive size
- `expansion`: `string` - religion expansion type. Can be `culture` so that religion grow only within its culture or `global`
- `area`: `number` - religion area in pixels
- `cells`: `number` - number of cells within the religion
- `rural`: `number` - rural (non-burg) population of religion cells. In population points
- `urban`: `number` - urban (burg) population of state religion. In population points
- `lock`: `boolean` - `true` if religion is locked (not affected by regeneration)
- `removed`: `boolean` - `true` if religion is removed
- `note`: `string` - optional. The user's note (legend) about the religion, as html. Removed with it

## Rivers

Rivers data is stored as an unordered array of objects (so element id is _not_ the array index). Object structure:

- `i`: `number` - river id
- `name`: `string` - river name
- `type`: `string` - river type, used to get river full name only
- `group`: `string` - rendering group, a key of `styles.rivers.groups`: `regular` (default), `frozen`, `dry`, `lava` or a custom one
- `source`: `number` - id of cell at river source
- `mouth`: `number` - id of cell at river mouth
- `parent`: `number` - parent river id. If river doesn't have a parent, the value is self id or `0`
- `basin`: `number` - river basin id. Basin id is a river system main stem id. If river doesn't have a parent, the value is self id
- `cells`: `number[]` - if of river points cells. Cells may not be unique. Cell value `-1` means the river flows off-canvas
- `points`: `number[][]` - river points coordinates. Auto-generated rivers don't have points stored and rely on `cells` for rendering
- `discharge`: `number` - river flux in m3/s
- `length`: `number` - river length in km
- `width`: `number` - river mouth width in km
- `sourceWidth`: `number` - additional width added to river source on rendering. Used to make lake outlets start with some width depending on flux. Can be also used to manually create channels
- `note`: `string` - optional. The user's note (legend) about the river, as html. Removed with it
- `meaning`: `object` - what the name says. Optional. See [Name meanings](#name-meanings)
- `lock`: `boolean` - `true` if river is locked: regeneration (Regenerate rivers, a Climate Editor change, a
  Risk heightmap edit with erosion) keeps its course and data and generates the other rivers around it. Optional

## Markers

Markers data is stored as an unordered array of objects (so element id is _not_ the array index). Object structure:

- `i`: `number` - marker id. `'marker' + i` is used as svg element id
- `name`: `string` - marker name, shown in the notes box header and the markers overview
- `icon`: `string` - icon reference: a bare symbol id such as `glyph-1f30b` or `goods-wine` (see [Icons](icons.md)); empty for none
- `x`: `number` - marker x coordinate
- `y`: `number` - marker y coordinate
- `cell`: `number` - cell id, used to prevent multiple markers generation in the same cell
- `type`: `string` - marker type. If set, style changes will be applied to all markers of the same type. Optional
- `size`: `number` - marker size in pixels. Optional, default value is `30` (30px)
- `fill`: `string` - marker pin fill color. Optional, default is `#fff` (white)
- `stroke`: `string` - marker pin stroke color. Optional, default is `#000` (black)
- `iconFill`, `iconStroke`: `string` - colors of the parts the icon leaves open. Optional, default is the icon's paint (see [Icons](icons.md#icon-paint))
- `pin`: `string`: pin element type. Optional, default is `bubble`. Pin is not rendered if value is set to `no`
- `pinned`: `boolean`: if any marker is pinned, then only markers with `pinned = true` will be rendered. Optional
- `dx`: `number` - icon x shift percent. Optional, default is `50` (50%, center)
- `dy`: `number` - icon y shift percent. Optional, default s `50` (50%, center)
- `px`: `number` - icon box size in pixels. Optional, default is `12` (12px)
- `lock`: `boolean` - `true` if marker is locked (not affected by regeneration). Optional
- `note`: `string` - optional. The user's note (legend) about the marker, as html. Removed with it

## Events

`pack.events`: the map's dated history, kept in order of time (`start`, then the order they were added in). Element id is _not_ the array index. Only the `Events` model (`src/model/story/events.ts`) adds, changes and removes them; it also ends, reopens and drops wars, alliances and vassalages as the states' relations change. See [the PRD](../prd/events.md). Every event has:

- `i`: `number` - event id, the highest id plus one
- `type`: `string` - what it is, chosen once: `war`, `alliance`, `vassalage`, `battle` or `custom` (any other event). The user sorts by `tags`
- `name`: `string` - its name. Generated names are English and are not rebuilt when a state is renamed
- `start`: `string` - when it happened or began, as exact as known: `120`, `120-03`, `120-03-14` or `120-03-14T10:00`. The year is a plain whole number, negative before the era. Read and written by `Dates` (`src/model/story/dates.ts`) only
- `end`: `string` - when it ended, in the same form; none while it goes on. Equal to `start` for something that happened at one time
- `parent`: `number` - the event it is part of, such as a battle's war. Optional
- `note`: `string` - the user's note, as html. Optional
- `tags`: `string[]` - the user's labels; what the app makes comes tagged with its kind (`war`, `battle`…), a battle also with its type (`siege`…). Optional
- `auto`: `true` - made by the app and not touched by the user since; the app removes only such events on its own. Optional

A `war` has `attackers` and `defenders`: `number[]`, state ids, the first of each leading it; `defenders` is empty for a foe now gone. An `alliance` has `states`: `[number, number]`. A `vassalage` has `suzerain` and `vassal`: `number`. A `custom` event may have `states`: `number[]`, the states it concerns, and `act`: `string`, the political act and its subject that wrote it (`cession:12`), dropped once the user edits it or ids are renumbered. A `battle` has:

- `cell`, `x`, `y`: `number` - its place
- `attackers`, `defenders`: `number[]` - the states of each side, the first leading it
- `winner`: `"attackers" | "defenders" | null`
- `status`: `[string, string]` - the outcome as the attackers and the defenders see it, such as `attackers victory`
- `regiments`: `{ state, i }[]` - the regiments that fought, the only record of a regiment's battles. Kept by `Events`: they follow a regiment to its new id when states merge or it is attached to another, and are dropped when it is disbanded or raised anew. Optional
- `replay`: `BattleReplay` - for a battle that was played: the recipe it is played again from (`src/model/political/battle/replay.ts`): its type, seed, hour, approach, ground, settings and units, the regiments of both sides as they joined, every change made on the way with its tick, what the generals settled on and the tick it was applied at. The field is built anew from the map. Its state ids stay as fought: once states are renumbered (regenerated), `fought` maps them to the present ones, `0` for a state gone. Optional

## Labels

Every label of every type is described by the same `Label` record. All fields are optional:

- `text`: `string` - displayed text override. The pipe character (`|`) separates lines
- `group`: `string` - optional Label Group override
- `dx`: `number` - horizontal translation in map coordinates
- `dy`: `number` - vertical translation in map coordinates
- `pathPoints`: `number[][]` - path control points as `[x, y]` pairs the text is curved along. Three states:
  `undefined` means the default geometry for the label type is used (an auto-fitted path for States, the
  river or route line for those, none for Burgs and Provinces), an empty array means the label is explicitly
  rendered as plain text, and a non-empty array is the label's own path
- `startOffset`: `number` - text start position as a percentage along the path; defaults to `50`. Ignored without a path
- `fontSize`: `number` - font size % relative to the label-group size, in percent. Defaults to `100`
- `letterSpacing`: `number` - per-label letter spacing in pixels. Defaults to `0` (attribute is null)

Every label belongs to a map entity, which supplies its identity and its position. The label record itself is
stored on that entity as `pack.states[i].label`, `pack.provinces[i].label`, `pack.burgs[i].label`,
`pack.rivers[i].label`, and `pack.routes[i].label`.

User-added labels have no such entity, so they get one of their own, stored in `pack.addedLabels` as an
unordered `AddedLabel[]`:

- `i`: `number` - stable id
- `x`, `y`: `number` - label position in map coordinates, before the `dx`/`dy` shift
- `label`: `Label` - the label record, as on any other entity. Always present, since carrying a label is the
  entity's only purpose; unlike other entities it has no name to fall back on, so its text lives in `label.text`
- `note`: `string` - optional. The user's note (legend) about the added label, as html. Removed with it

At runtime, Label Group styles are indexed in `style.labels.groups`, keyed by group id. Current `.map` files
serialize the complete global `style` object at data index 48. Pre-1.140 migration reconstructs it from the
legacy SVG group attributes; pre-1.140 zoom auto-visibility wrote `display: none` into the group's inline style,
which the migration strips, and an auto-update pass (1.151.2) strips it from styles records saved by
1.150-1.151.1, so a stored group style never carries `display`. All label types can share a group without changing their rendering primitive:
a label with `pathPoints` is rendered as a `<textPath>`, and any other label as a positioned `<text>`, which
the Label Editor lets the user switch for any label regardless of its type. The fallback groups are `states`,
`provinces`, the configured default Burg group, and `added` respectively.

Ordered Label Group policy is stored in `options.map.labels`, so it travels with the `.map` file:

- `groups`: `LabelGroupOptions[]` - ordered group definitions

`showAll`, the override for per-group active state, zoom bounds and layer dependencies, is a
per-browser preference rather than a map value, so it lives in `options.app.labels.showAll` and is
never saved with the map

The Label and Burg group registries are the user's own sets, carried through `options.map` into every new
map, so a value stored by an older build is repaired rather than trusted: `Options.repairSets` runs on
both map load and new map, and restores the defaults for anything that would leave nothing to draw - an empty
set, a label type with no group of its own (`Labels.restoreMissingTypes`), or a Burg registry with no group
flagged default for assignment to fall back on (`Burgs.ensureDefaultGroup`).

Each `LabelGroupOptions` contains:

- `name`: `string` - globally unique logical group id
- `type`: `states | burgs | provinces | added` - organizational category and default source
- `active`: `boolean` - manual visibility switch
- `layerDependency`: `LayerId | null` - optional layer-toggle id; unknown ids fail closed
- `zoom.min` and `zoom.max`: `number | null` - inclusive map-scale bounds
- `mode`: `auto | short | full` - generated State and Province name policy

The canonical protected groups are `states`, `provinces`, `added`, and every active Burg group. Their SVG
groups carry no id; they are addressed by `data-group`.

Optional group-level `data-dx` and `data-dy` values are retained in style data. Rendering derives one CSS
translation on the parent SVG group, so the offset applies uniformly to every label in that group.

Burg port symbols are styled per Burg group in `styles.burgIcons.groups.<name>.groups.anchors`. Their
`options.icon` selects the SVG symbol, `size` sets its scale, and optional `dx` / `dy` offsets move it
relative to the Burg in icon-size units (positive right / down). Absent offsets mean zero. The same
group entry's `groups.icons` holds the Burg icon's own attrs and options.

## Routes

Routes data is stored as an unordered array of objects (so element id is _not_ the array index). Object structure:

- `i`: `number` - route id. Please note the element with id `0` is a fully valid route, not a placeholder
- `points`: `number[]` - array of control points in format `[x, y, cellId]`
- `feature`: `number` - feature id of the route. Auto-generated routes cannot be place on multiple features
- `group`: `string` - route group. Default groups are: 'roads', 'trails', 'searoutes'
- `length`: `number` - route length in km. Optional
- `name`: `string` - route name. Optional
- `lock`: `boolean` - `true` if route is locked (not affected by regeneration). Optional
- `note`: `string` - optional. The user's note (legend) about the route, as html. Removed with it

## Zones

Zones data is stored as an array of objects with `i` not necessary equal to the element index, but order of element defines the rendering order and is important. Object structure:

- `i`: `number` - zone id. Please note the element with id `0` is a fully valid zone, not a placeholder
- `name`: `string` - zone description
- `type`: `string` - zone type
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `cells`: `number[]` - array of zone cells
- `lock`: `boolean` - `true` if zone is locked (not affected by regeneration). Optional
- `hidden`: `boolean` - `true` if zone is hidden (not displayed). Optional
- `impassable`: `boolean` - `true` if routes and land journeys go around the zone's cells. Optional
- `note`: `string` - optional. The user's note (legend) about the zone, as html. Removed with it

## Ice

Ice data is stored as an array of objects with `i` not necessary equal to the element index, but order of element defines the rendering order and is important. Object structure:

- `i`: `number` - ice element id. Please note the element with id `0` is a fully valid ice element, not a placeholder
- `type`: `glacier | iceberg` - ice type
- `offset`: `[number, number]` - ice position offset in px, optional, only added for manually dragged ice elements
- `points`: `number[][]` - ice element vertices positions

## Relief

Relief icons are stored in `pack.relief: ReliefIcon[]`. Array order determines drawing
order; generation sorts by the box bottom (`y + s`), so a lower icon covers the foot of the ones behind it. Each icon is
`{ type, variant?, set?, x, y, s }` or `{ icon, x, y, s }`, stored as
plain JSON with no parse/serialize step. `Relief.ref` builds every descriptor, so a default `variant`
of 1 is never written. `type` names a logical relief type and `variant` a permanent
variant slot; the renderer resolves an absent `variant` to 1, so stored and drawn data never differ.
`set` is an optional explicit pin; absent means follow the style. `icon` is any icon reference (a Custom
icon, a glyph, another set's art) drawn in place of a type slot; it ignores the style's set.

`styles.relief.options` holds `set` (`simple`, `colored`, `gray`, `illustrated`, `stickers`), `size` and `density`,
serialized with the style store in field 48. `s` is the base size; `size` is a render multiplier that
scales the icon about its anchor at draw time, so neither a set nor a size change edits `pack.relief`
and the array order stays a valid z-order.
`options.map.relief.rules` decides which pool places a land cell's relief: the first **relief rule**
whose inclusive `height` (0–100) and `temperature` (°C, a `null` bound is open) ranges hold the cell,
and whose optional `biomes` ids include the cell's biome (absent: every biome), claims it, else the cell
takes its biome's pool. A rule is `{ name, height, temperature, biomes?, icons, density, size }`: `icons` and `density` as a biome's pool, `size` the icon size at the rule's lowest height,
growing 0.8 per height unit up to `size.max`, before each entry's `size` multiplier. A biome pool's icons are 16–20 units before it. A rule picks one entry and variant per cell, and spends no
roll where it has no choice, so the default rules reproduce the older fixed hills and mountains. Maps
older than v1.154.0 get the default rules.
Every union slot resolves in every set via real artwork or deterministic aliases. See [Icons](icons.md)
for layout, fallback resolution and migration conventions.

## Measurers

Measurers (rulers and other measuring tools drawn on top of the map) are stored in `pack.measurers: Measurer[]`. A default ruler across the largest landmass is created on map generation. Stored in .map file. Before v1.138.0 measurers were serialized as a standalone string (deprecated `rulers` data), auto-updated to `pack.measurers` on load. Object structure:

- `type`: `Ruler | Opisometer | RouteOpisometer | Planimeter` - measurer type
- `points`: `[number, number][]` - array of control points in `[x, y]` format

## Goods

Goods (tradable resources and products) are stored in `options.map.goods: Good[]`, a [definition set](./configuration.md#the-definition-sets). Good `i` starts at `1` and is **not** the array index — use `Goods.get(i)` (backed by a sparse `goodById`) for lookups. The default catalogue is built from `GOODS_DATA` (`src/data/goods.ts`). Stored in .map file. A good is _raw_ if it has a `distribution`, _manufactured_ if it has `recipes`, or _hybrid_ if it has both. Object structure:

- `i`: `number` - good id (starts at 1, not the array index)
- `name`: `string` - good name
- `tags`: `string[]` - free-form classification tags (used for filtering in the Goods Editor)
- `value`: `number` - base price per unit; the anchor for all market pricing
- `carriage`: `number` - price of carrying one unit over a decima (a tenth of the map's diagonal) along routes, in the map's currency
- `unit`: `string` - unit of measure label (e.g. `kg`, `barrel`)
- `icon`: `string` - icon reference used for the good's map/UI icon: usually `goods-<file>` from the goods icon set, or any other icon, including a custom one (see `icons.md`)
- `color`: `string` - good color in hex
- `deposits`: `[number, number]` - deposits on the map, min and max (whole numbers), for goods with a `distribution`. The same on any map size; a deposit's yield scales with the map's cells instead. Optional
- `depositYield`: `number` - multiplier on each deposit's output, to its cell and to a burg working it. Absent = 1. Optional
- `clustering`: `number` - chance, 0–1, a deposit lands beside the previous one of its good: 0 scatters them, 1 keeps them in one patch. Absent = `DEFAULT_CLUSTERING` (0.5). Optional
- `distribution`: `string` - JS expression evaluated per cell to decide where the raw good is placed (see [Deposits and distributions](../wiki/Economy.md#deposits-and-distributions)). Optional
- `koppenOutput`: `Record<KoppenClass, number>` - units produced per rural population point per production cycle, by the [Köppen class](../prd/climate.md#köppen-classification) of the cell. Optional. Before v1.163.0 `biomeOutput`, by biome id
- `recipes`: `Record<goodId, number>[]` - array of alternative recipes; each maps input good id → units consumed per 1 unit of output. Optional
- `development`: `number` - the least cell development, 1–100, needed to produce the good, raw or made. Optional: absent is no tier
- `multipliers`: `object` - per-dimension production scalars, each an optional `Record<id, number>`: `cultureType`, `culture`, `state`, `religion`, `koppen` (by Köppen class), `biome`, `zone`. Absent or `1` = no effect, `0` = fully suppressed; active factors combine multiplicatively. Only the map-independent `cultureType` is present in `GOODS_DATA`; the rest are set per map via the editor. Optional
- `demandCoverage`: `Record<category, number>` - how much one unit of the good covers each demand category (`food`, `utilities`, `construction`, `military`, `luxury`). Optional
- `note`: `string` - optional. The user's note (legend) about the good, as html. Removed with it

## Markets

Markets (regional economic hubs) are stored in `pack.markets: Market[]`. Note the market `i` starts at `1` and is **not** the array index — use `Markets.get(i)` (backed by a sparse `marketById`) for lookups. A `cells.market` value of `0` means the cell is unassigned. A burg belongs to its cell's market (`Markets.ofBurg`). Stored in .map file. Object structure:

- `i`: `number` - market id (starts at 1, not the array index)
- `centerBurgId`: `number` - id of the burg the market is anchored at
- `color`: `string` - market color in hex, used for territory rendering
- `goods`: `Record<goodId, {stock: number; price: number}>` - per-good state. A single midpoint `price` is stored; customer-facing `buyPrice` / `sellPrice` are derived on demand from the market's margin rate (`Markets.getMarginRate`: `MARKET_MARGIN`, raised by its `feePaid`)
- `name`: `string` - optional market name, derived from the center burg's name
- `rural`: `{ earned: number; spent: number; bought: [goodId, units][]; kept?: [goodId, units][]; margin?: number; pollTax?: [stateId, owed, paid][] }` - optional. Its rural people's last day, kept by the economy run: what their produce earned, what they spent and bought, their produce left unsold, the margin the market's center took on their produce sold and their purchases, and the poll tax they owed and paid to the states of their cells. Absent until the economy runs
- `feePaid`: `number` - optional. The license fee its center burg paid its state in the last economy run: the state's `marketFee`, 0 in neutral lands. The market's margin rises with it. Absent until the economy runs
- `note`: `string` - optional. The user's note (legend) about the market, as html. Removed with it

## Biomes

Biomes are stored in `options.map.biomes`, a [definition set](./configuration.md#the-definition-sets): a list where `i` equals the array index. Cells refer to a biome through `pack.cells.biome`. Object structure:

- `i`: `number` - biome id, always equal to the array index
- `name`: `string` - biome name
- `color`: `string` - color in hex (e.g. `#45ff12`) or link to hatching pattern (e.g. `url(#hatch7)`)
- `cost`: `number` - non-negative movement cost used during culture, state and religion growth
- `habitability`: `number` - non-negative suitability value; `0` means uninhabitable
- `development`: `number` - points the biome adds to its people's development: `2` temperate deciduous forest to `-8` glacier, `0` custom. See [development](../domain/development.md)
- `icons`: `Record<string, { weight: number; size?: number }>` - the relief pool: lowland relief entries in insertion order, each with a positive weight and an optional positive `size`, a multiplier of the pool's icon size (absent is 1). A key is a relief type (`dune`) or an icon reference (`custom-1a2b3c4d`). Before v1.154.0 a list of repeated entries
- `iconsDensity`: `number` - how packed the biome's lowland relief is. An integer from `0` (none) to `250`
- `types`: `string[]` - optional. What the biome is to what depends on it, any of `water`, `desert`, `forest`, `wetland`, `ice`, `nomadic`; absent is plain land. A `water` biome is given to cells under the sea level, the others to land. Nothing reads a biome by its id or name: readers ask `Biomes.is(biomeId, type)`, and what follows the climate asks the Köppen class instead
- `removed`: `boolean` - optional marker for a removed biome
- `note`: `string` - optional. The user's note (legend) about the biome, as html. Removed with it
- `rules`: `object[]` - optional. The land the biome is given at generation, by any of the rules; a biome without rules is only painted. A rule holds when all it names holds: `koppen`, a list of [Köppen classes](../prd/climate.md#köppen-classification); `height`, `temp` (°C of the year) and `prec` (mm a year), each `[min, max]` with `null` for an open bound; `water`, any of `ocean`, `lake` (the cell is in it or beside it) and `river` (it flows through the cell). A rule keeps only what it asks for. Land takes the biome of the rule that asks the most of those it meets, the later one of equals, and the first land biome when it meets none; water takes a `water` biome the same way. `Biomes.setRules(biomeId, rules)` edits them

Cell count, area and population statistics are calculated on demand and are not stored on biome objects.

## Deals

A burg's trades with a market, stored in `pack.deals: Deal[]` and rebuilt on regeneration. Each deal sums the run's trades of one burg with one market in one good and kind; its id is its index. A deal is a tuple:

- `burg`: `number` - burg id
- `market`: `number` - market id: the burg's own market, or another market it bought from
- `good`: `number` - good id
- `kind`: `0 | 1 | 2 | 3 | 4` - sale, input purchase for production, purchase for demand, own sale kept back for demand at price 0, or a state's order delivered to the burg and paid by the state (`DEAL_KINDS`)
- `units`: `number` - traded amount, rounded to 2 decimals
- `price`: `number` - average price per unit at the burg's door, rounded to 2 decimals: a purchase includes the carriage from the market's center along routes, a sale is net of it. A purchase is the market's price plus margin, that market's sales tax, the tariff on an import from another state, and carriage
- `tax`: `number` - absolute sales tax: the burg's on a sale, the selling market's on a purchase; none on an order at the ordering state's own market. `Taxes.collect()` sums it into the seller's state treasury
- `tariff`: `number` - absolute import tariff, charged by the importing state: the burg's own market's on a purchase, the deal's market's on a sale to another state's market. `Taxes.collect()` sums it into that state's treasury
- `carriage`: `number` - average cost per unit of carrying the goods between the market's center and the burg, already in `price`: added to a purchase, taken off a sale. 0 for the market's center burg

## Journeys

Journeys are stored in `pack.journeys: Journey[]`. One journey is generated per map by default. Object structure:

- `i`: `number` - journey id, unique but not necessarily the array index (removal does not reindex)
- `name`: `string` - journey name
- `type`: `string` - what kind of travel this is, e.g. `Quest`, `Raid`, `Pilgrimage`. Free-form, set by the generating archetype
- `color`: `string` - journey color in hex; individual segments may override it
- `segments`: `JourneySegment[]` - the legs of the journey, in travel order
- `visible`: `boolean` - optional. `false` hides the journey on the map. Absent means visible
- `lock`: `boolean` - optional. Locked journeys survive "remove all"
- `note`: `string` - optional. The user's note (legend) about the journey, as html. Removed with it

A journey segment is one leg: a stretch of travel, or a halt:

- `i`: `number` - segment id, unique within the journey. Sequential on a generated journey, but editing does not reindex, so it is not reliably the array index
- `name`: `string` - segment name
- `color`: `string` - optional. Overrides the journey color
- `from` / `to`: `number` - optional. Endpoint cell ids. Absent until the user picks them
- `transport`: `string` - transport type **name** (not id): segments reference `options.map.transports` by name, so renaming a type updates every segment, and removing one leaves the segment unresolved
- `speed`: `number` - travel speed in km/h, always, regardless of the user's distance unit. Defaults to the transport's speed; the user may override it per segment
- `distance`: `number` - path length in px. Multiply by `distanceScale` for the user distance unit
- `points`: `[x, y, cellId][]` - the drawn path, from pathfinding or hand-drawn
- `avoidRoads`: `boolean` - optional, land segments only. Routes around the road network and applies the off-road speed penalty
- `duration`: `number` - optional. Travel time in hours; overrides the distance/speed calculation when set. Always set on a halt, which has no speed to derive time from
- `custom`: `boolean` - optional. `true` when the user drew the path cell by cell; the pathfinder will not silently overwrite it
- `visible`: `boolean` - optional. `false` hides the segment. Absent means visible

## Legends

The legend boxes shown on the map are stored in `pack.legends: Legend[]`, in display order. A generated map has none. Where a box sits on the canvas is the viewer's own (`options.app.legends`), not map data. Object structure:

- `name`: `string` - box title, unique among the boxes. Editors address their box by it
- `items`: `[id, color, label][]` - the rows, each a swatch color and its label

## Transports

Transport types are configuration, not map state: they live in `options.map.transports: Transport[]`. Object structure:

- `i`: `number` - transport type id
- `name`: `string` - transport type name. This is the key segments reference, so it must stay unique
- `speed`: `number` - travel speed in km/h
- `domain`: `"land" | "water" | "air" | "stay"` - decides both the pathfinding strategy and which endpoints are valid. `stay` means no movement at all
- `hoursPerDay`: `number` - optional. Hours of travel a day sustains with this transport, used to convert travel hours into days. Absent in maps saved before it became configurable, which fall back to a per-domain default

## Eras

Development eras are configuration, not map state: they live in `options.map.eras: Era[]`, ordered by level. Object structure:

- `level`: `number` - the development level the era begins at, from 1 to 100
- `name`: `string` - era name, for display only

## Name bases

Name generator consumes training sets of real-world town names (with the exception of fantasy name bases) listed by `NameBases.all` (`src/model/society/names/name-bases.ts`). The shipped bases live one per file in `src/data/name-bases/` and are loaded on demand; they are never edited or saved. The bases the user added or edited are kept in full in `options.map.nameBases`, a shipped one edited under its own id, so it stands in the shipped one's place. A shipped base not loaded yet is listed by its `id` and `name` alone. `NameBases.loadUsed()` loads the bases the cultures use and those the burgs' names were coined in, with those they extend: in the generation pipelines, on map load and wherever a culture takes another base. `NameBases.loadAll()` loads every base: before a new map is generated, and where the Namesbases Overview removes, exports or imports bases. The Overview lists bases by what is known before they load, the Name Editor loads a base as it is selected, and the Namesbase Editor loads the base it edits. Naming itself is synchronous: `NameBases.find`, `NameBases.resolve` and `NameBases.random` give loaded bases only. Base structure is:

- `id`: `string` - stable slug of the base, such as `german` or `dark-elven`. A culture stores it as its `base`
- `name`: `string` - what the base is called, the user may change it. A shipped file holds neither id nor name: the id is the file's name, the name is that id in title case, `dark-elven` is Dark Elven
- `description`: `string` - optional, shown in the Namesbase Editor: where the base's data comes from and the idea behind it. Every shipped base has one, in English like the rest of its data
- `length`: `[number, number]` - recommended minimal and maximal length of generated names. Generator adds syllables until the minimum is reached and stops at the maximum
- `places`: `object` - the corpus of place names: `places.names` is the `string[]` a Markov chain is built from; with `mode: "pick"` a burg is named with one of them not taken yet, as it is and with no meaning, and other names still come off the chain; an optional `places.length` sets the length of generated names where it differs from the base's `length`
- `waters`: `object` - optional corpus of river and lake names, `{ names, mode?, length? }`: their proper names come off its chain, or are picked as they are with `mode: "pick"`. Place names stand in when absent
- `people`: `object` - optional corpora of personal names, `people.male` and `people.female`, each `{ names, mode?, length? }`. `mode` is `chain` (generate new names like the listed ones, the default) or `pick` (draw a listed name as it is). They name the founders places are named after
- `rules`: `object[]` - optional sound rules, applied in order to each generated name before the shared ones in `src/data/name-rules.ts`. A rule is `{ match, replace, at?, when?, chance? }`: `match` is a regex source run with the `gu` flags on the lowercase name, `replace` may use `$1` groups. A plain rule shapes the words the base generates and the roots it borrows. One with `at: "join"` runs on a name made of parts instead, where `+` marks each join; one with a `chance` (0 to 1) does the same for a share of names, the same ones every time. One with `when: "long"` runs on a finished name while it is longer than the base allows, and one with `when: "foreign"` adapts a root coined in another base. One with `as` and a noun class makes a noun of that class of a plain one, the first that matches: `$` to `s` as `pl` gives "towers". A counting word written with that class, such as `Three/pl`, makes the noun beside it take the form: Three Towers in English; in Ruthenian Tri Ozera by the rules for a few and Sem Holmov by the rules for many. The letters allowed to stand twice in a row are one such rule: `([^lt])\1+` to `$1` keeps only `l` and `t` doubled

- `joining`: `string[]` - optional words that stay lowercase between two others, such as `de`; one written `-sur-` only between dashes, one written `d'` cut short before the next word, which takes the capital. Inherited from the base it extends where absent
- `extends`: `string` - optional id of the base whose lexicon, patterns, grammar, people, waters and rules stand in where this one has none. Rules are inherited by purpose: word rules, join rules (`at: "join"`, `chance` and `when: "long"`), counting rules (`as`) and `foreign` rules each come whole from the nearest base that writes some (`NameBases.rulesOf`)
- `grammar`: `object` - optional `{ classes, endings, derive }`. `classes` maps a noun class, such as a gender or the plural, to a regex its nouns match; they are tried in order and an empty one takes the rest. `endings` maps a set of endings, `""` the default, to the ending of each class that stands in for `*` (or for `*set`, a named set) in a word beside a noun of that class; the default endings join as parts do, through the join rules, and a named set's are spelled as they stand. `derive` holds `{ match, replace }` rules for `stem` and `first`: the first that matches a form makes a stem of a place's or a modifier's words, or a combining form of a modifier's stems, or of its words where it has none. `Lexicon.formsOf` adds them to the forms written, as heavy as the form they are made of, except where a form of that kind is written for the concept
- `lexicon`: `object` - optional forms of concepts: a concept id from `src/data/name-concepts.ts` to a list of formants `{ form, weight?, position?, short?, class?, hyphen? }`. `weight` is a whole number; `position` is `first`, `last`, `word` or `stem` and says where in a word the form may stand, a stem only before a suffix; `short` is taken when a name runs too long; `class` is the noun class of a noun, or on a describing word the class of nouns it stands beside; `hyphen` marks a word that may follow a dash in a template, written `-Gorodok`. A form stored as `-sk` is a suffix, written `^sk`: it ends a word after a stem or a proper root. One with `*`, such as `nov*`, takes the agreement ending of its noun. `_`, written as a bare class such as `/n`, is a noun left unsaid, whose class the word beside it still follows
- `settled`: `number` - optional share, 0 to 1, of burg names that end in what the burg is by its group; 0.85 when absent. English sets 0.65: an English name is as often what stands at the place
- `caps`: `boolean` - optional; the base writes its names in capitals (`NameBases.capitalize`), as Robotic's SDC-23-L. A name with no lowercase letter is a code, and other bases keep it as it is
- `patterns`: `object` - optional settings per name pattern: `weight` says how often the base coins a name of that pattern, `templates` is a list of `{ parts, weight? }` layouts such as `{root}s{generic}` or `{generic} {root}`. `female` on `owner-generic`, 0 to 1, is the share of founders that are women; absent, they go by the sizes of the two lists of people

A lexicon, a template list, a rule list and a grammar each have a short written form, read and written by `NameNotation` (`src/model/society/names/notation.ts`). The shipped bases in `src/data/name-bases/` may hold any of them as text (`WrittenNameBase` in `src/types/names.ts`), and the Namesbase Editor shows and takes them the same way: `+ton 6, Pristan/f, !qasr, -Gorodok, novo+, berez^, ^sk, /n` for forms, a concept a line in a whole lexicon, `{root}s{generic} 3` for templates, `gorod$ => grad | long` for a rule, and for a grammar `f: a$` for a noun class, `*soft: m iy, f yaya` for a set of endings and `stem: [ao]?$ =>` for a rule that makes forms.

A name is laid out first and its forms are drawn after: of the pattern's templates that some combination of forms can fill, one is drawn by its own weight, then one combination of forms that may stand there, such as a suffix after a stem and a describing word of the noun's class, by the forms' weights. Where a concept has suffixes, a proper root takes only those: its full forms stand apart from the name, as in the template `{root}-{generic}` for David-Gorodok, which only a word marked `hyphen` fills. So a base steers how often a name is one word or two by its template weights alone.

A base with no form for a concept falls back to the shared lexicon in `src/data/name-rules.ts`, then to forms made of its own corpus: its commonest endings for settlements, three each, and words of its Markov chain for the rest.

A `.map` file keeps the bases as a JSON array. A shipped base the user left as it is goes by `{ id }` alone and takes the shipped data on load, so it follows later updates; an edited or custom base is stored in full.

## Name meanings

A burg, state, province, river, lake or island keeps what its name says in `meaning`, apart from the `name` itself. See [semantic names](../domain/semantic-names.md) for how a meaning is picked and rendered. Both are editable and neither overwrites the other, so a name may differ from what its meaning renders to; a rename by the Assistant or a CSV that brings no new meaning makes it a `proper` meaning in the base of the place (`Toponyms.properOf`), so the name keeps the base it belongs to. `Meanings.render(meaning, baseId)` in `src/model/society/names/meanings.ts` gives the name a meaning takes in a name base: the same meaning and base always give the same name. It takes the forms and templates from `Lexicon` (`names/lexicon.ts`): the ones written for the base, for a base it extends or for all bases, or forms coined from its corpus. `Toponyms` in `names/toponyms-generator.ts` picks a meaning that fits the place. Every burg has one, and most end in a settlement concept, `city`, `town`, `village` or `hamlet`, or the like of `fort` and `abbey`, taken from the burg's group by `settlementOf` in `src/data/name-concepts.ts`: what a base makes of `birch` + `town` is its name for a town, such as Berezov, and of `birch` + `village` for a village, such as Berezovka. A `compound` builds on the lie of the land, as in Red-hill-city: Krasnogorsk in Ruthenian, Redhill or Deepwood Keep in English. The vocabulary in `src/data/name-concepts.ts` holds some 400 concepts, among them numerals, which stand where a describing word does when the place has something there may be several of. Each but the settlements has a whole-number `weight` from 1 to 10, how common it is in names against the others of its kind: 10 for `new` and `ford`, 1 for `kraken`. A concept is drawn by that weight times how well it fits the place: what the place offers of its site tags, 2 to 4, or 1 for one that fits anywhere. Whether a concept may stand for a landmark or the lie of the land goes by the fit alone. A burg is therefore named in `Burgs.specify`, once its group is known; only capitals, which states are named after, are named in `Burgs.generate`. A root said in a base other than its `origin` is respelled whole by `Appropriation` in `names/appropriation.ts`, to the closest spelling that sounds like the base's own names.

- `pattern`: `string` - the shape of the meaning, which sets its slots: `proper` (root), `feature` (generic), `modifier-generic`, `owner-generic` (root, generic), `generic-of` (generic, root), `compound` (modifier, generic, settlement), `relative` (modifier, root), `description` (modifier), `root-land` (root, generic), `modifier-land` (modifier, generic)
- `tokens`: `string[]` - the slots' values in the pattern's order. A concept id such as `town` or `black`, or a proper root marked with `~`, such as `~Eadric`
- `origin`: `string` - id of the name base the meaning was coined in
- `salt`: `number` - optional, re-rolls the choice between a concept's forms
- `own`: `string` - optional, the name as it was before another people respelled it: it comes back with the base it was coined in
- `after`: `{ type, id }` - optional, the place whose name the root is: a `river` or a lake (`feature`) a burg is named by, the `burg` a `relative` one is told apart from, the `state` or `province` a colony is named after. When that place is renamed in the Name Editor, the places named after it are offered the new name
- `gloss`: `string` - optional, of the `proper` pattern only: what the name means in the user's own words. It never changes the name
