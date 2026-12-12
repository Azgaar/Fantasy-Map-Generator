# PRD — Climate: Winds, Ocean Currents and Seasons

**Status: ready to build.** The [decisions](#decisions) were settled on 2026-12-12. Nothing is released until all of it is done; the [phases](#phases-of-work) only order the work.

## Problem Statement

The climate of a Map is three independent rules. Temperature depends on latitude and altitude only. Precipitation is carried by winds that blow along the rows and columns of the Grid, one direction per 30° of latitude. Biomes are a lookup on the two. Nothing connects the sea to the land except "wind picks up water over water cells", and nothing moves heat at all.

The result is plausible at a glance and wrong in every way a worldbuilder checks against Earth:

- A west coast and an east coast at the same latitude have the same temperature. There is no mild oceanic west, no harsh continental interior, no ice-free port kept open by a warm current.
- Deserts appear where the Map is hottest, on the equator, and never where Earth has them: the 20–30° belts and the cold-current west coasts.
- Rain shadows form only behind ranges that face a cardinal wind. A range running diagonally shadows nothing.
- There are no monsoons, no dry summers, no seasons of any kind in the data. The burg climate graph draws seasons from a small neural net fed with latitude and annual precipitation.
- The wind belts sit at Earth's latitudes, 30° each, and a typical Map shows only two of them. Each blows one way across the whole Map, so the climate has one gradient, wet to dry along the wind, and little else.
- The winds themselves are invisible apart from a few arrows on the Map edge, and ocean currents do not exist.

Users ask for two things: a climate that stands up to scrutiny, and a way to see it move, the way windy.com and earth.nullschool.net show Earth.

## Analysis

### Starting point

What exists on `v1.162.0`:

- **Temperature** (`temperature-generator.ts`, 64 lines). Sea-level temperature is a function of latitude alone: straight lines through three options (equator, north pole, south pole), flatter between 16°N and 20°S. Altitude takes 6.5 °C per km off. One value per Grid row before altitude. Stored as `grid.cells.temp`, whole °C in an `Int8Array`.
- **Precipitation** (`precipitation-generator.ts`, 149 lines). `options.map.climate.winds` holds one direction per 30° tier. Each direction is sorted into westerly, easterly, northerly or southerly, and a wind walks the lattice from the matching Map edge, one row or column at a time. It starts with a humidity set by a per-latitude table, gains over water, rains on land, rains more going uphill and stops at heights above 85. Rows never mix. Frozen cells (below −5 °C) are skipped. Stored as `grid.cells.prec`, a `Uint8Array` in units of 100 mm.
- **Biomes** (`biomes-generator.ts`). A 5 × 26 matrix over moisture (precipitation plus a river bonus, averaged with neighbours) and annual temperature, with three special rules: glacier below −5 °C, hot desert at 25 °C and above with moisture under 8, wetland by moisture and height.
- **Readers of `temp` and `prec`.** Rivers (flux, arid lakes), lakes (evaporation), biomes, ice (glaciers at −8 °C, icebergs at 0 °C), relief rules, goods (temperature limits), burgs (frozen ports), sea routes (impassable cold seas), cultures (preferred temperature), markers, battle weather, the satellite texture, the drainage preview of the Heightmap Editor, the charts, the burg editor and climate graph, the cell tooltip, JSON export, resample and save/load.
- **Controls.** The World Configurator sets the three temperatures, the precipitation percent, the six wind directions and the Map's size and position on the globe. Each change reruns temperature, precipitation, rivers and biomes.
- **Layers.** `temperature` draws filled isotherms; `precipitation` draws one circle per land cell and the wind arrows on the Map edge. Both are SVG.
- **Cost.** At 10,000 cells temperature takes 0.05 ms and precipitation 0.3–0.5 ms, out of about 700 ms for a whole Map.

### What the current model gets wrong, measured

Three whole-world Maps (seeds 202, 404, 606; 10,000 cells; land cells pooled by latitude):

| Latitude      | Mean precipitation | Desert share of land | Earth                                    |
| ------------- | ------------------ | -------------------- | ---------------------------------------- |
| 0–10° N and S | 8.0–8.5            | 10–11%               | wettest belt, rainforest                 |
| 10–20°        | 8.8–9.1            | 2–3%                 | wet season and dry season                |
| 20–30°        | 7.6–8.2            | 0%                   | driest belt: deserts in the west and inland, wet east coasts |
| 30–50°        | 9.5–14.4           | 0%                   | dry summers in the west, wet in the east |
| 50–60°        | 13.4–14.6          | 0%                   | wet                                      |
| above 60° N   | 0.0                | 0%                   | dry but not rainless                     |

- **Precipitation is nearly flat from 30°N to 30°S.** The belts that define Earth's climate, the wet equator and the dry subtropics, do not show. The latitude table only scales how much humidity a wind starts with.
- **Deserts sit on the equator.** The hot desert rule needs 25 °C, and only the equator is that hot. Hot desert covers 0–3% of the land on these Maps; arid climates cover about 30% of Earth's land (Peel et al., 2007).
- **Wind directions are quantized to four.** A direction of 225° runs one wind from the east and one from the north; they never combine into a north-easterly, and each row keeps to itself.
- **Frozen land gets no precipitation at all**, so nothing feeds the glaciers the ice step then draws.

### Most Maps are regions, and regions come out plain

32 random Maps on the continents template at 1400 × 900. Variety is the effective number of biomes: the exponent of the entropy of their shares of the land.

| Maps | Share of the globe | Latitude span | Wind tiers on the Map | Effective biomes |
|---|---|---|---|---|
| 14 whole worlds | 100% | 180° | 6 | 7.7 |
| 18 partial Maps | 15–85% | 27–153° | 2–6 | 5.4 |
| of them, the 9 smallest | 15–22% | 27–40° | 2 | 5.0 |

- **The typical partial Map is a continent, not a planet.** At 15–22% of the globe it is the size of Australia or the United States. On Earth a region that size holds a desert, a monsoon coast, a dry-summer corner and a humid east coast side by side.
- **One wind per tier, for the whole width of the Map.** On a third of the partial Maps a single biome covers 45% of the land or more.
- **A world in miniature.** The wind loses its moisture per lattice step, whatever distance a step stands for. An island 500 km across dries out towards its lee coast the way a continent does.
- **The precipitation roll flattens what is left.** The six Maps rolled above 160% hold 3.9 effective biomes: forest and wetland nearly throughout.

The measurement above this one looked at whole worlds only. They are the case the old model serves best.

### What a believable climate needs

| Mechanism                                 | What it produces on the Map                                                                                      | Today                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Circulation cells (Hadley, Ferrel, polar) | Trade winds, westerlies, polar easterlies; wet equator and 60°, dry 30°                                          | wind directions as an option, belts as a weak table |
| Coriolis turning                          | Winds and currents that curve; flow around highs and lows                                                        | none                                                |
| Land–sea contrast                         | Hot summers and cold winters inland, mild coasts                                                                 | none                                                |
| Pressure cells over seas and continents | Belts broken into cells: at 30° a desert on the west coast of a continent and a forest on its east coast | none |
| Storms that mix the air | Rain on coasts the mean wind blows away from, as on the east coasts of the mid-latitudes | none |
| Seasons                                   | Monsoons, dry-summer coasts, the limit of trees                                                                  | none                                                |
| Wind-driven gyres                         | In the subtropics, warm currents along east coasts and cold ones along west coasts; the reverse nearer the poles | none                                                |
| Heat carried by currents and winds        | Mild western Europe, cold Labrador, ice-free northern ports                                                      | none                                                |
| Moisture carried by vector winds          | Rain shadows at any angle, wet windward coasts, dry interiors                                                    | cardinal directions only, at the scale of the lattice and not of the land |
| Evaporation by sea temperature            | Coastal deserts beside cold currents                                                                             | none                                                |

### Constraints the Map imposes

- **A Map is a window, usually not a world.** Most random Maps cover a part of the globe; only some templates roll a whole world. Gyres and wind systems are larger than most Maps, so the model must take the part outside the Map from latitude alone.
- **A Map never wraps.** At full size a 1400 × 900 Map spans 180° of latitude and 280° of longitude. East and west edges are open, not joined.
- **Distances are flat.** A Map does not shrink towards the poles. Latitude sets the physics (Coriolis, sun), not the geometry.
- **The Grid has five samplings.** Rows-and-columns code survives on all of them only because every sampling keeps `cellsY` rows of `cellsX` points; a vector model should not depend on that.
- **Cell counts range from 1,000 to 100,000**, and the Heightmap Editor's drainage preview recomputes the climate while the user edits.
- **Randomness.** Precipitation reseeds `Math.random` from the Map seed and then rolls once per coastal cell. Its `compute`, which the drainage preview calls, reseeds it too.
- **Seeds.** Everything after the heightmap reads `temp` or `prec`. A new climate changes the rivers, biomes, burgs and states of every seed.
- **Old files.** A loaded `.map` keeps the climate it was saved with; nothing is regenerated on load.
- **One SVG root.** The Map is a single SVG. A canvas can sit above or below all of it, not between two layers, until [Canvas Layers](canvas-layers.md) lands.

## Solution

One **Climate** model replaces the temperature and precipitation generators; there is no classic mode. It works on a small raster laid over the Map and derives everything in one chain: sun and land make temperature, temperature and rotation make winds, winds make currents, currents and winds move heat and moisture, moisture makes precipitation.

The model answers for any date of the year. It runs the chain for the two extremes, midwinter and midsummer, and blends them for every date in between. The Map saves only the annual baseline; winds, currents and the climate of a date are derived when something asks for them.

```mermaid
flowchart LR
  h[heights, latitude] --> base[baseline temperature<br/>per extreme]
  base --> winds[winds<br/>per extreme]
  pw([prevailing winds]) --> winds
  pc([pressure centres]) --> winds
  winds --> currents[ocean currents]
  gy([gyres]) --> currents
  base --> sea[sea temperature]
  currents --> sea
  sea --> air[air temperature]
  winds --> air
  air --> rain[precipitation]
  winds --> rain
  sea --> rain
  air --> temp[(grid.cells.temp)]
  rain --> prec[(grid.cells.prec)]
  an([anomalies]) --> temp
  an --> prec
```

Rounded boxes are the inputs the user sets.

```

What the user sees:

- **Winds and Currents layers.** Two new layers draw the flow as moving particles with fading trails, the windy.com look. Wind trails brighten with speed. Current trails run red where the water is warmer than its latitude and blue where it is colder, so warm and cold currents read at a glance.
- **A climate that follows the land.** Isotherms bend along coasts and currents. Deserts form in the dry belts, behind ranges and beside cold currents. Windward coasts are wet at any wind angle. Northern ports stay open where a warm current reaches them.
- **Variety at every size.** A world shows its belts, a continent its coasts and interiors, an island its windward and lee sides. No Map is a world in miniature, and none is one flat gradient.
- **A date.** Lore keeps the current date to the day, 15 July on a new Map. The winds, and on request the temperature and precipitation, are shown for that date. The burg climate graph shows the Map's own year instead of an estimate.
- **Köppen climates.** One option switches the biomes display from the Map's own biomes, a Whittaker scheme of temperature against moisture, to the Köppen climate classification, derived from the same year. Biomes stay the data everything else reads; Köppen is a way to look at the climate, never stored.
- **Biomes that are the user's.** The biomes and the matrix that turns temperature and moisture into a biome become a definition set, like goods: editable, kept for the next Map, and returned to the defaults only when the user asks.
- **A climate the user controls through its inputs.** The climate is a pure function of its inputs: the same inputs always give the same climate, and nothing is ever painted over the result. The user gets more inputs instead, all in one Climate Editor:
  - *Prevailing winds.* The six fixed arrows become a list: any number of winds, each at its own latitude and blowing at any angle.
  - *Pressure centres.* A high or a low placed on the Map. The winds turn around it as they do on a weather map, and the rain follows them.
  - *Gyres.* A loop of current placed on a sea, turning the way the user chooses.
  - *Anomalies.* A place made warmer or colder, wetter or drier, by a set amount.
  - The three temperatures and the precipitation percent stay as they are.

`grid.cells.temp` and `grid.cells.prec` keep their meaning, type and scale: annual mean in °C and annual precipitation in units of 100 mm. Their readers keep working unchanged.

A Map saved before this feature loads as it was: its temperature, precipitation and biomes stay until the user regenerates them. `auto-update.ts` converts whatever changes shape.

## User Stories

A believable climate:

1. As a worldbuilder, I want deserts where a real planet has them, so that my world passes a geographer's glance.
2. As a worldbuilder, I want a mountain range to cast a rain shadow whatever way it runs, so that the dry side of my continent makes sense.
3. As a worldbuilder, I want west and east coasts at the same latitude to differ, so that my oceanic kingdoms and my continental steppes feel different.
4. As a map author of a region, I want its climate to be as varied as a real region of that size, so that a Map of one continent is not one band of forest.
5. As a map author, I want the climate to follow when I edit the heightmap or move the Map on the globe, so that it never goes stale.

Winds and currents:

6. As a writer, I want to see the prevailing winds over any sea, so that I can tell which way my ships sail easily.
7. As a writer, I want to see warm and cold currents, so that I know where fog, fishing grounds and ice-free harbours lie.
8. As a map author, I want the flow animation to look as good as the rest of the Map, so that I can show it to my players.
9. As a map author, I want an exported Map to show the winds and currents as arrows, so that the printed Map carries them too.
10. As a user on a slow device, I want the animation to cost nothing while its layers are off, so that the Map stays as fast as today.
11. As a map author, I want to set where the prevailing winds blow and at what angle, so that I can build a world that is not Earth.

Dates:

12. As a writer, I want to set the day of the year in Lore, so that the Map shows the winds and weather of the day my story is at.
13. As a game master, I want to see the temperature and rain of that date, so that I can describe the season.
14. As a map author, I want the burg climate graph to show that burg's real seasons, so that two burgs at one latitude no longer share a curve.

Biomes and Köppen:

15. As a worldbuilder, I want to see my world in Köppen climate classes, so that I can compare it with Earth and describe its climates in the usual terms.
16. As a map author, I want Köppen to be a view only, so that switching to it changes nothing in my Map.
17. As a map author, I want to change which biome a temperature and moisture give, so that my world can have its own rules, such as forests in the cold or no deserts at all.
18. As a map author, I want my own biomes and my changes to them to stay when I generate a new Map, so that I set up my world's biomes once.
19. As a map author, I want one button that brings the default biomes back, so that I can undo my changes when I choose to.

Control:

20. As a map author, I want to place a low or a high over a region, so that the winds turn and the rain falls or fails there the way my story needs.
21. As a map author, I want to place a gyre in an ocean, so that a warm stream reaches the harbour I need ice-free.
22. As a map author, I want to make a part of the Map warmer, colder, wetter or drier by a set amount, so that a warm valley, a cursed frozen land or an oasis can exist.
23. As a map author, I want everything I set to stay when the climate is rerun or the heightmap edited, so that one change never undoes another.
24. As a map author, I want to remove what I set and get the model's climate back exactly, so that trying things costs nothing.

Older Maps:

25. As a user of an older Map, I want it to load exactly as I saved it, so that an update does not redraw my world.
26. As a user of an older Map, I want the Winds and Currents layers to work on it, so that I do not have to regenerate it.

## Implementation Decisions

### A pure function of its inputs

The climate is computed from inputs and from nothing else. The same inputs give the same climate.

| Input | Where | Set in |
|---|---|---|
| Heights | `grid.cells.h` | Heightmap Editor |
| The height exponent, which turns a height into metres | `options.map.units.height` | units editor |
| The Map's size and place on the globe | `options.map.geography` | Climate Editor |
| Temperatures at the equator and the poles | `options.map.climate.temperature` | Climate Editor |
| Precipitation percent | `options.map.climate.precipitation` | Climate Editor |
| [Prevailing winds](#prevailing-winds) | `options.map.climate.winds` | Climate Editor |
| [Pressure centres](#pressure-centres) | `options.map.climate.pressure` | Climate Editor |
| [Gyres](#gyres) | `options.map.climate.gyres` | Climate Editor |
| [Anomalies](#anomalies) | `options.map.climate.anomalies` | Climate Editor |

- **Nothing edits the result.** No editor writes `temp`, `prec`, a wind or a current. To change the climate the user changes an input.
- **A change reruns the climate** and what is derived from it, the way a World Configurator change does today: rivers and biomes follow. The height exponent is the exception it is today: it moves the temperature only, and rivers and biomes do not follow.
- **Edits cannot break.** An input is never stale, never lost when the climate is rerun and never out of step with the rest. Removing one gives back exactly the climate there was before it.
- **Each input drives one thing.** Prevailing winds and pressure centres make the winds, gyres the currents, anomalies the temperature and the precipitation. No input is a patch over another's result, so they can be set in any order.
- **The data stays small.** Every input is a handful of numbers. Nothing new is stored per cell.
- **One home.** All of them sit in `options.map.climate`, the block that already holds what the climate is derived from. A new Map starts it afresh, as it does today: the temperatures, precipitation and winds rolled or pinned, nothing placed. A heightmap edit leaves it alone, and it travels with the file.
- **The date is not an input.** It only picks which day of the result is shown.
- **Plain arithmetic on the CPU.** The model is never computed on the GPU, whose results differ between devices. Only drawing may use it.

### Variety at every Map size

Climate varies at three scales. The model has a source of variety at each, so a Map of any size shows at least one.

| Scale | Size | What varies | Where it comes from | Seen on |
|---|---|---|---|---|
| Planet | 30° and more | The belts: wet equator, dry subtropics, wet mid-latitudes, cold poles | Prevailing winds, the sun | Worlds and large Maps |
| Continent | 10–40° | West and east coasts, coast and interior, monsoon and dry-summer corners, warm and cold coasts | Pressure cells, currents, storms, the belts' move with the seasons | The typical Map |
| Relief | under 10° | Windward and lee, valley and plateau, altitude | Terrain turning the wind, rain by metres climbed, cold by metres of height | Every Map; alone on the smallest |

The rules that keep it realistic, logical and gentle:

- **True scale.** Every distance in the model is in degrees and every climb in metres. Nothing is per sample or per cell. An island a few degrees across is wet to its middle; a continent 40° across is dry there. Heights do not shrink with the Map, so the smaller the Map, the more of its variety is relief.
- **Belts are broken into cells.** A belt in the prevailing winds is the planet's average. Over each sea and each continent the thermal flow of step 2 bends it into a cell. At 30° the dry belt becomes a dry west coast and a dry interior beside a wet east coast, and never a stripe of desert across the Map.
- **Storms mix.** Moisture also spreads against the mean wind (step 6), so no coast is rainless only because the wind blows offshore. The wind decides which coast is wetter, not which one gets rain at all.
- **The seasons move the belts**, further over land than over sea (step 2). On a Map of 30° that move is a large part of the Map: it is what makes a wet season and a dry one.
- **What the Map does not show is taken from the Map.** Beyond a water edge the sea goes on; beyond a land edge the continent does. A Map whose land runs off its western edge has a continent upwind, and is dry for it.
- **The unseen world turns the winds a little.** A region's winds stand off the planet's average, bent by continents and seas the Map does not show. Each new Map [rolls its prevailing winds](#prevailing-winds) around Earth's, further the smaller it is.
- **Gentle.** Each source bends the one above it and does not replace it. Thermal flow turns the prevailing wind, and reverses it only where a large land meets a warm sea, which is a monsoon. A rolled wind keeps its side: an easterly stays an easterly. No source draws a ring or a hard edge on the Map.

### The climate raster

The model does not run on Grid cells. It runs on a regular raster over the Map: one sample per Grid spacing, at most 200 samples on the longer side, padded on every side.

- **In.** Heights are read from the Grid with the exact cell lookup.
- **Out.** Sea-level temperature and precipitation go back to cells by bilinear sampling at each cell's point. Altitude is taken off per cell, from the cell's own height, so a peak narrower than a raster sample keeps its cold.
- **Water.** The raster tells seas from lakes itself, by size, so the model needs nothing but heights.
- **The padding** is what lies outside the Map. Where the edge is water it is open sea; where land touches the edge the land continues at the edge height. Winds, currents and moisture enter the Map through it already formed.

What this buys:

- The model is the same on every sampling and never reads `cellsX`.
- Its cost has a ceiling: a 100,000-cell Map costs what a 25,000-cell Map costs.
- The renderers read the flow straight from the raster.

### Dates

The year is the common calendar the `Dates` module already keeps: 365 days, twelve months, July the northern summer. A date enters the model as its day of the year and becomes a **phase**: `cos(2π · (day − warmest day) / 365)`, +1 on 15 July and −1 on 15 January.

- **Two extremes.** The chain runs twice, at phase −1 and +1. That is the whole simulation.
- **Any date is a blend.** The climate of a date is the two extremes blended by its phase: temperatures, precipitation rates and wind vectors alike. It costs one pass over the raster, not a run of the chain. The price is that nothing happens twice a year: the equator gets one wet season, not two.
- **Months.** A month is its middle day. The twelve months of a cell follow from the same blend, which is all the burg climate graph and Köppen need.
- **The baseline.** The annual temperature is the mean of the extremes; the annual precipitation is their mean rate over the year.
- **One rule for every Map.** A date's value at a cell is the saved baseline moved by the model's swing: temperature by an offset, precipitation by a share. On a Map generated by this model that is the model's own value. On an older Map the seasons still fit what is saved. Where the model has no precipitation to take a share of, the saved amount is spread evenly over the year.

**The current date.** `options.map.lore.calendar` gains `month` and `day` beside `year`; a new Map starts on 15 July. The Lore Editor edits them next to the year through `Lore.setDay(month, day)`. Displays that show a date read it from there and redraw when it changes.

**Fixed parameters** sit in one object in the model: the axial tilt (23.5°), the warmest day, how far the wind belts follow the sun, how much more land swings than sea. The planet turns the way Earth does. These are constants, not options; one becomes an option when users ask for it.

### The chain

Each step is one pass or a short fixed loop over the raster. Nothing in it is random. Steps 1, 2 and 4–6 run for each extreme; "season" below is the phase.

1. **Baseline temperature.** Today's latitude profile through the three temperature options gives the annual value at sea level. The season moves it: little over the sea, more over land, most deep inland and far from the equator. Inland depth is the blurred share of land around a sample.
2. **Winds.** Three parts added together:
   - *Prevailing flow.* Each [prevailing wind](#prevailing-winds) is a vector at its latitude, and the flow between two of them is interpolated smoothly. Where neighbours oppose each other the flow fades to calm, which gives the horse latitudes; where they meet across the equator they converge, which gives its rains. Neither needs a rule. Beyond the outermost wind the flow holds its direction. The whole pattern shifts towards the summer hemisphere: a few degrees over the sea, up to three times as far deep inland, where the land pulls the rains after the sun.
   - *Thermal flow.* Warm air is low pressure, cold air high. The pressure field is the blurred difference between the baseline temperature and what open sea would have at that latitude and date, plus the user's [pressure centres](#pressure-centres). Wind follows from the balance of pressure, friction `k` and Coriolis `f = 2Ω sin φ`: `u = −(k·pₓ + f·p_y) / (k² + f²)`, `v = −(k·p_y − f·pₓ) / (k² + f²)`, with `x` to the east and `y` to the north. One formula gives the monsoon blowing onto a hot continent, the outflow from a cold one, and the turn around each. Over a summer sea it builds the oceanic high: its eastern side blows cool dry air along the west coast of a continent, its western side warm wet air onto the east coast.
   - *Terrain.* Wind slows over land, and the part of it that runs up a steep slope is turned along the slope.
3. **Currents.** The mean wind of the two extremes drives the seas through the Stommel model: a stream function `ψ` with `r∇²ψ + β·∂ψ/∂x = curl τ`, zero on land, solved by relaxation on the sea samples. It gives closed gyres, flow along coasts, none through them, and the fast narrow current on the western side of every basin. The user's [gyres](#gyres) are added to `ψ`. Lakes carry no current. Currents are computed once and are the same on every date.
4. **Sea temperature.** The baseline is carried along the currents and pulled back towards its latitude value at a fixed rate. In a subtropical gyre warm water runs poleward on the western side and cold water equatorward on the eastern. The departure from latitude is capped.
5. **Air temperature.** Over the sea it follows the sea. Over land the winds carry sea air inland, where it drifts towards the land's own seasonal value. Altitude then takes its 6.5 °C per km, as today, per Grid cell.
6. **Precipitation.** Moisture is carried along the winds to a steady state, and spread by the storms the model does not draw: from wet air to dry in every direction, little near the equator and most in the middle latitudes. It rises from the sea in step with sea temperature, and a little from land and lakes. It falls where air climbs a slope, where winds converge, where air cools as it moves, and it is held back where winds diverge. The wet equator, the dry 30° belts and the wet 60° belts come from the convergence of the prevailing flow; the latitude table goes. Frozen land gets its share like any other.
7. **Output.** `temp` and `prec` are the baseline. Precipitation is scaled by one fixed constant, found in R4, so that Maps at 100% keep about today's mean over land. It is never fitted to the Map at hand: a dry Map stays dry. The user's [anomalies](#anomalies) are added last.

### What is stored

| Data | Where | Saved |
|---|---|---|
| The baseline: annual temperature and precipitation, as the model gave them | `grid.cells.temp`, `grid.cells.prec` | yes, as today |
| The [inputs](#a-pure-function-of-its-inputs) | `options.map`, the Grid heights | yes; the winds list, pressure centres, gyres and anomalies are new |
| The current date | `options.map.lore.calendar` | yes, new `month` and `day` |
| The biomes and their matrix | `options.map.biomes` | yes, moved from `pack.biomes` |
| The two extremes: winds, air and sea temperature, precipitation; the currents | the model's result, held in memory | no |
| The climate of a date, the twelve months of a cell, Köppen classes | derived from the extremes when asked | no |

The baseline is saved although it follows from the inputs: every other module reads it, an old file has no other source for it, and a later version of the model must not quietly change a saved Map. The unsaved part is derived on demand from the saved inputs. It is dropped when the climate is generated, an input is set or another Map is opened. It works on files saved before this feature; there the winds and currents come from the new model while `temp` and `prec` stay as saved.

### `Climate` model

A singleton in `src/model/physical/climate/`, with its steps as sibling modules (raster, winds, currents, moisture, Köppen). `Temperature` and `Precipitation` are deleted.

- `generate()` writes `grid.cells.temp` and `grid.cells.prec`. One `climate` step replaces the `temperatures` and `precipitation` steps of both pipelines, and `generate()` replaces the direct calls to the old generators: the Climate Editor, map restoration after a heightmap edit, and the height exponent in the units editor.
- `compute(heights, coarse)` returns `{ temp, prec }` for the given heights and touches nothing: not the Grid, not `Math.random`. The drainage preview asks for the coarse answer, at half the raster's resolution.
- `at(day)` returns the raster fields of a day of the year: wind, current, temperature and precipitation, with the raster's frame. The flow layers read it.
- `getDay(day)` returns the temperature and precipitation of that day per Grid cell, by the [one rule](#dates). The Temperature and Precipitation layers read it.
- `getMonths(cell)` returns the twelve monthly temperatures, in °C, and precipitations, in mm, of a Grid cell.
- `setWinds(winds)` and `restoreWinds()` edit the prevailing winds; `setPressure(centres)`, `setGyres(gyres)` and `setAnomalies(anomalies)` edit the inputs placed on the Map. Each takes its whole list and checks it; they change the input only, and the caller reruns the climate.
- **Resample** carries `temp` and `prec` from the parent Map, as it carries precipitation today, and no longer recomputes temperature: a part of a Map keeps the climate of the whole, which the part alone could not reproduce. It moves the inputs placed on the Map with everything else.
- **Randomness.** `generate()` still reseeds `Math.random` from the Map seed, so the steps after it do not depend on how many rolls the heightmap took, as today. The chain itself draws none.

### Prevailing winds

`options.map.climate.winds` changes from six directions to a list of prevailing winds, each `{ latitude, direction }`: a latitude from 90 to −90 and the angle the wind blows towards, any whole degree. The list holds at least one and is kept sorted by latitude. The default is today's six, at the centres of the old 30° tiers.

- **Control.** In the wind column beside the [Climate Editor](#climate-editor)'s globe an arrow turns to any angle by dragging its head and moves to another latitude by dragging its base. A click in the column adds a wind at that latitude; an arrow dragged out of it is removed. "Restore winds" brings Earth's six back, unrolled. A change applies when the drag ends.
- **Model edit.** `Climate.setWinds(winds)` takes the whole list, sorts it and refuses an empty one or a latitude out of range. The control and the Assistant both go through it.
- **Rolled for each new Map.** A new Map starts from Earth's six and turns them gently: each by up to 10° on a whole world and up to 30° on the smallest Maps, the hemispheres apart, and all moved north or south together by up to 5°. No wind changes sides. The roll is made once, when the Map is placed on the globe; a rerun of the climate never rolls. The amounts are settled in R6.
- **Lock.** The winds get a lock like the temperatures: locked, they are kept for the next Map as the user set them.
- **Not included.** Strength: every prevailing wind weighs the same.

A prevailing wind circles the planet at its latitude. Winds of one region are shaped with pressure centres.

### Inputs placed on the Map

Three lists in `options.map.climate`, each empty by default. Every entry is a point in Map coordinates with a reach: its effect is full at the point and fades smoothly to nothing at the reach. Each list adds to one of the fields the model itself works with: pressure, the stream function, the result.

#### Pressure centres

`pressure`: `{ x, y, reach, strength }`. A positive strength is a high, a negative one a low, from −100 to 100. At 100 the wind it raises is as fast as the prevailing winds.

- **What it does.** It is added to the pressure field of step 2. The same formula that turns the model's own pressure into wind turns it into wind: air spirals into a low and out of a high, turning one way north of the equator and the other way south of it. Winds converge on a low, so it rains there; they diverge from a high, so it is dry. The winds change within the reach only; the rain they carry changes downwind as well. On the equator, where nothing turns the air, it blows straight in or out.
- **What it is for.** Every local wind pattern: a wet low off a coast, a desert under a high, a steady wind through a strait between a high and a low.

#### Gyres

`gyres`: `{ x, y, reach, strength }`. A positive strength turns clockwise, a negative one counter-clockwise, from −100 to 100. At 100 its current is as fast as the fastest the winds drive.

- **What it does.** It is a stream function of its own: a loop of the given reach and strength, held to zero on land like the wind's, and added to it in step 3. On open sea it is exactly that loop and nothing beyond it. Near land it bends along the coast and never crosses it. Sea temperature follows the new currents, and with it the temperature and rain of the coasts.
- **Why not a push on the wind's term.** Forcing added to `curl τ` would not stay where it is put: the `β` term stretches every response west to the nearest coast, which is how the planet's own gyres get their shape. A loop the user places must stay under the user's hand.
- **What it is for.** A warm or cold current where the winds alone do not make one, or the opposite of the one they make.

#### Anomalies

`anomalies`: `{ x, y, reach, temperature, precipitation }`: degrees and mm a year, plus or minus, either of which may be zero.

- **What it does.** It is added to the result per Grid cell, as the last step. At the centre of a 5 °C anomaly a cell is 5 °C warmer in every month. Precipitation is spread over the year as the cell's own is, and never goes below zero. The result is stored as `temp` and `prec` are: whole degrees and steps of 100 mm.
- **What it is for.** A place whose climate is not the model's to explain: a warm valley, a cursed waste, an oasis.
- **It stays where it is put.** An anomaly does not move the winds or the rain around it.

#### Common rules

- **Points, not cells.** An entry is four or five numbers and does not depend on the Grid, so a heightmap edit leaves it where it was put. A resample moves it with the Map and scales its reach.
- **Land and sea.** An entry can sit anywhere. A gyre does nothing on land, and one left there by a heightmap edit comes back to life when the sea does.
- **Several at one place** add up.
- **No season.** An input holds through the whole year.

### Climate Editor

One editor holds every input of the climate. It is today's World Configurator, grown and renamed: the same dialog, opened from the same places (the Climate button in Options, the command list, the 3D options) and from Tools. A second editor beside it would split one function's inputs over two dialogs.

- **Planet.** What the dialog holds today: the three temperatures, the precipitation percent, the Map's size and place on the globe, and the globe, with the prevailing winds dragged in the column beside it.
- **Map.** One table of the inputs placed on the Map (kind, values, reach). While this part is open each entry is drawn on the Map with its reach: **H** or **L** for a pressure centre, a turning arrow for a gyre, a circle with its values for an anomaly. An Add button arms the next click on the Map to place an entry of the chosen kind, the way a marker is added. An entry is moved by its centre and resized by its reach circle; the table edits its values and removes it.
- **Date.** The editor shows the current date; it is set in the Lore Editor and nowhere else. If work on a season proves to need it, the editor gets a preview of another date, which changes nothing saved.
- **Layers follow the work.** The editor turns on the layer that shows what is being edited: Winds for prevailing winds and pressure centres, Currents for gyres, Temperature or Precipitation for an anomaly.
- **Applying.** As today: a change applies at once while "auto-apply changes" is ticked, on the Update button otherwise. A drag applies when it ends.

The Biomes Editor stays apart: it edits the biome set and its matrix, which read the climate and are not its inputs.

### Layers

The climate is shown by four layers, each registered like any other with its own toggle, style and place in the order:

| Layer | Shows | Status |
|---|---|---|
| `temperature` | filled isotherms | exists |
| `precipitation` | a circle per land cell | exists; loses its edge arrows |
| `winds` | moving wind trails | new |
| `currents` | moving current trails, warm and cold | new |

- **Why not one Climate layer with sublayers.** A layer here is one toggle, one place in the order and one style. The climate displays sit at different places in the order (fills low, circles and trails high) and are used in combinations: temperature under winds, currents alone on a political map. A sublayer would be a new mechanism in the registry, the Layers tab, the presets and the file, for this feature only, and every saved `temperature` and `precipitation` layer and preset would have to be converted into it.
- **One click still gives the whole view.** A new "Climate map" layers preset turns on Temperature, Winds and Currents over the coastline and rivers.
- **The flow layers** differ from the rest in how they draw:
  - **Live.** One shared canvas above the Map SVG, ignoring the pointer, drawn by one animation loop. Particles live in Map coordinates and are advanced by the flow at their position; the previous frame fades and new trail segments are drawn on top. Particle count follows the visible area. Current particles live on the ocean only.
  - **Always on top.** Until Canvas Layers lands, the live flow draws above every other layer, whatever its place in the layer order.
  - **Camera.** A zoom or pan clears the trails and reseeds the particles when the view settles.
  - **Idle cost.** The loop runs only while a flow layer is on, the tab is visible, the Map is in its flat view and no edit mode is active. It is capped at 30 frames a second.
  - **Canvas 2D first.** A few thousand particles and one fade per frame are within reach of a 2D canvas, as earth.nullschool.net shows. The particle step knows nothing about the canvas, so a WebGL2 draw replaces it if R5 shows the look needs more particles than a 2D canvas can move.
  - **Style.** Each has colour, opacity, density, trail length and speed in the Style panel. Currents take a warm and a cold colour.
  - **Date.** The Winds layer shows the Map's current date. Currents do not change with the date.
  - **Reduced motion.** Where the system asks for reduced motion, a flow layer draws its export form and does not move.
  - **Export.** SVG and PNG export draw each flow layer as streamlines with arrowheads into the layer's group, in its place in the layer order: the atlas form of the same data.

### Dates in other displays

- The burg climate graph draws the twelve months of the burg's cell and marks the current date. The neural-net weights are deleted.
- The Temperature and Precipitation layers show the annual baseline, as today, or the current date. One option serves both and the cell tooltip: `options.app.climate.mode`, `"annual"` or `"date"`, a preference of the app like the [biomes mode](#köppen-classification), with its control in the style of either layer. A date's precipitation is its month's total.
- Anything else that wants the climate of a day asks `Climate.at(Dates.dayOfYear(date))`.

### Biomes

Biomes stay the data: ids in `pack.cells.biome`, read by relief, goods, population and the rest. The scheme stays what it is, a Whittaker diagram: a biome is looked up by temperature and moisture. Their inputs improve, and their definitions become a definition set, under the rules in [configuration](../architecture/configuration.md#the-definition-sets).

- **The set.** `options.map.biomes` holds `list`, the biomes that are `pack.biomes` today with the same ids and fields, and `matrix`, the 5 × 26 table of biome ids by moisture band and temperature band that is a constant in `biomes-generator.ts` today. Every reader of `pack.biomes`, about 80 places, reads the list instead. Save stops writing the biomes record.
- **No reset on generation.** `Options.randomize` carries the set to the next Map as it carries goods: renamed, recoloured and custom biomes, their habitability and relief, and the matrix. `Biomes.generate` fills the set only when it is empty and then defines the cells. A biome's id is its place in the list. A removed custom biome keeps its place, as today, and an entry the schema cannot repair is marked removed where another set would drop it, so ids never shift.
- **Reset on request.** `Biomes.restore()`, the Biomes Editor's restore button, is the only way back to the default list and matrix. It re-defines the cells, as today.
- **The matrix can name any living biome**, custom ones included, so a custom biome can be generated and not only painted. The band edges and the three special rules (glacier, hot desert, wetland) stay in code.
- **Model edit and editor.** `Biomes.setMatrix(moistureBand, temperatureBand, biomeId)` changes one entry; the Assistant and the console can use it at once. The Biomes Editor gets a matrix view over the same call.
- **Seeds.** Biomes feed population, so an edited set changes what a seed generates, as an edited goods set does.

### Köppen classification

The second mode of the biomes display, not data and not a layer.

- **Derived.** A pure function takes the twelve monthly temperatures and precipitations of a cell and its hemisphere, and returns one of the 30 Köppen–Geiger classes by the definitions in Peel et al. (2007). It is also the yardstick for R1.
- **One option.** `options.app.biomes.mode` is `"whittaker"`, the Map's own biomes and the default, or `"koppen"`. It is a preference of the app: it holds for every Map opened in this browser and is not saved in the file. Its control sits in the Biomes layer's style, as "show all emblems" sits in the Emblems style.
- **What follows it.** Everything that displays biomes: the fills of the Biomes layer, in the standard colours of the Köppen–Geiger map; its legend; the cell tooltip, which names the class by its code and usual name, "Csa, hot-summer Mediterranean". Classes are computed per packed land cell when they are drawn and dropped when the layer is turned off. They describe the whole year, so the date does not change them.
- **View only.** No generator reads a Köppen class or the mode. `pack.cells.biome` and everything that reads it are untouched. The Biomes Editor always works in the Whittaker mode and draws it while it is open.

### Migration

Old files are converted in `auto-update.ts` only, and only in shape:

- `temp`, `prec` and `pack.cells.biome` are left as saved. Nothing is regenerated on load.
- The saved biomes move from the biomes record to `options.map.biomes` with their ids, custom biomes included, and gain the default matrix, which is the one they were made with.
- The six wind directions become six prevailing winds at 75°, 45°, 15°, −15°, −45° and −75° with the same angles.
- The calendar gains 15 July as its day.
- The pressure centres, gyres and anomalies start as empty lists.

What follows for an older Map:

- **The first rerun replaces its climate.** A change of any climate input or a heightmap edit reruns the climate, as it does today, and from then on the Map has the new model's temperature and precipitation, with the rivers and biomes that follow from them. This is the regeneration D1 speaks of. Until then "removing an input gives back the climate there was" does not hold: the climate there was came from the old model.
- **The browser's stored options** need no conversion. New keys are filled from the defaults at boot; a stored list of six directions fails the schema and is replaced by the default winds, and a new Map rolls its own anyway.

### Docs

`generation-pipeline.md`, `data-model.md` (which also lists `temp` as `Uint8Array`), `configuration.md` (biomes join the definition sets), the glossary, the wiki pages on climate, layers and biomes, the Assistant's context, and the changelog note about seeds.

### Phases of work

The phases only group the work. Nothing is released until all are done, none has to be complete before another starts, and the order below is the one that lets each result be looked at as early as possible.

1. **Winds.** The raster, dates, baseline temperature, the wind field; the `winds` layer with its animation. Until phase 6 the model reads today's six directions as six prevailing winds, so the old generator and the old control keep working beside it.
2. **Currents.** The stream function and sea temperature; the `currents` layer.
3. **Temperature and precipitation.** Air temperature, precipitation and the baseline; the Köppen function; `Climate` in place of the old generators; calibration.
4. **Biomes.** The biome set in `options.map.biomes`, the matrix edit and its view in the Biomes Editor.
5. **Dates and Köppen.** The day in Lore, the annual or date mode of the layers, the burg climate graph; the Köppen mode of the biomes and the "Climate map" preset.
6. **Climate Editor.** The World Configurator becomes it: the prevailing winds list, its roll, and its control beside the globe, the table and Map handles of pressure centres, gyres and anomalies.
7. **Finish.** Migration, export streamlines, docs and wiki, one translation pass.

## Required investigations

Each is a question the build has to answer, in the phase it names, before the feature is released.

- **R1 — Does it look like Earth?** *Phase 3.* Run the model on the `world` heightmap template, where the answer is known. Look for the Sahara, Arabian, Namib, Atacama and Australian deserts; rain on the Amazon, Congo and Indonesia; a monsoon over India; western Europe warmer than eastern Canada at the same latitude; at 25–35° a dry west coast and a wet east coast on every continent. Then the regional templates, which test what the Map does not show: `europe` (mild wet west, dry-summer south, continental east), `us-mainland` (wet north-west, desert south-west, humid south-east), `east-asia` (summer monsoon), `arabia` (desert), `britain` (wet west, drier east). If the cold west coasts do not show from currents alone, add upwelling where the wind blows along a coast. Put the Köppen map of the template beside Earth's, and compare land shares with Peel et al.: arid about 30%, tropical about 19%. The aim is to resemble, not to match.
- **R2 — The open edge and the islands.** *Phase 2.* On a Map that shows part of an ocean, check that currents enter and leave through the padding without running along the Map frame. Decide the padding width, and whether the far side of the padding is a wall or wraps. `ψ = 0` on all land forbids any net flow between two landmasses: check whether that shows in straits and island chains, and whether islands under a set size should be left out of the solve.
- **R3 — Cost.** *Phase 3.* The whole chain within 150 ms at any cell count, against about 700 ms for a Map today; the half-resolution preview within 30 ms. If the moisture loop or the stream function misses, solve it at half resolution.
- **R4 — Calibration.** *Phase 3.* At 100% precipitation the mean over land, the number of rivers and the share of each biome on ten reference Maps stay in today's range, except where the new pattern is the point (deserts, rainforest). The matrix calls land a desert only under about 50 mm a year, and the hot desert rule under about 350 mm at 25 °C: check that the dry belts reach those, and whether the hot desert rule still earns its place. Frozen land now gets precipitation, so rivers can start there, which none do today: look at them under the glaciers and decide whether flux should skip glacier cells. Run the [economy KPIs](../domain/economy.md#kpis) on the same Maps: they were tuned on today's biomes.
- **R5 — The look and the frame.** *Phase 1.* Particle count, trail length, fade and colours judged on real Maps in light and dark styles; frame cost under 4 ms on an integrated GPU at DPR 2, measured headed.

- **R6 — Variety on a typical Map.** *Phase 3.* Thirty random partial Maps against today's numbers: 5.4 effective biomes, and one Map in three with a biome over 45% of the land. The aim is more variety on partial Maps with whole worlds keeping theirs (7.7), and by eye at least two of these on every Map of 15% and more: a wet and a dry coast, a rain shadow, a dry interior, a warm and a cold coast. Settle here how far the winds are rolled. Check the gentle side too: no rings, no hard edges, no Map that reads as random. Check that a wet roll no longer drowns a Map: at 180% precipitation the lee of a range is still clearly drier than its windward side.

## Decisions

Settled with the author on 2026-12-12.

| # | Question | Decision |
|---|---|---|
| D1 | Keep the old model as an option? | No, the new model only. Old `.map` data is converted in `auto-update.ts`; saved temperature, precipitation and biomes stay until the user regenerates them. Seeds change. |
| D2 | Seasons | The model answers for any date of the year from fixed parameters. The date shown is the Map's current date, which Lore keeps to the day; midsummer by default. The saved baseline comes from both extremes, so that neither hemisphere's winter is frozen into its biomes. |
| D3 | The wind arrows | Kept, less restricted and the user's to define: any number of prevailing winds, at any latitude and angle, rolled gently for each new Map and lockable. The six directions are converted in `auto-update.ts`. |
| D4 | Save winds and currents? | No. Only the baseline is saved; the model derives the rest when asked, including a date's climate. |
| D5 | Particles | Canvas 2D first. WebGL2 is free to use where it is needed. |
| D6 | Biomes | The matrix stays and becomes editable data. Biomes and matrix are a definition set: kept across Maps, reset only on request. The biomes display has two modes under one app option, `options.app.biomes.mode`: Whittaker, the Map's own biomes, and Köppen, derived and never stored. Biomes stay the data other modules read. |
| D7 | Control | The climate is a pure function of editable inputs: the same inputs always give the same result, and nothing edits the result. Each input drives one thing: prevailing winds and pressure centres the winds, gyres the currents, anomalies the temperature and precipitation. The data stays minimal. |
| D8 | Editors and layers | One Climate Editor for every input of the climate, grown from the World Configurator. Separate layers (Temperature, Precipitation, Winds, Currents) with a "Climate map" preset, not one layer with sublayers. The date is set in the Lore Editor only. Temperature and Precipitation show the year or the current date by one app option, `options.app.climate.mode`. The Biomes Editor and the Biomes layer stay apart. |
| D9 | Variety | A source of variety at each scale: planet, continent, relief. Everything in true scale, belts broken into cells, storms mixing moisture, and each new Map's winds rolled gently around Earth's, further on smaller Maps. Realistic first: nothing is added that a real region would not have. |

## Testing Decisions

Tests check physics on small hand-made rasters, never a pinned Map.

The model:

- **Winds.** On open sea with the default winds the wind blows from the east at 15° and from the west at 45°, in both hemispheres. A hot continent in July draws wind inland. A single prevailing wind gives the same flow at every latitude; two opposed ones give calm halfway between them.
- **Currents.** In a closed northern basin the subtropical gyre turns clockwise and is fastest on the western side. No current crosses a coast; the flow has no sources or sinks.
- **Heat.** In a northern basin the western side is warmer than the eastern at 30°, inside the subtropical gyre, and colder at 55°, inside the subpolar one.
- **Precipitation.** A range across the wind is wetter on the windward side than on the lee, at 0°, 45° and 90° to the lattice. A coast downwind of the sea is wetter than one upwind.
- **West and east.** On a continent between two seas the east coast is wetter than the west at 30°, and the west coast is warmer in winter than the east at 50°.
- **Mixing.** A coast the wind blows away from still gets rain, less than the coast it blows onto.
- **True scale.** With the same heights, an island 5° across is wet at its middle and a continent 40° across is dry there.
- **Dates.** The phase is +1 on 15 July and −1 on 15 January; `at()` on those days returns the extremes, and the twelve months of a cell average to its annual temperature within half a degree.
- **Samplings.** Results on a hex Grid and a square Grid of the same heightmap agree within the raster's resolution.
- **Köppen.** The function returns the known class for the monthly records of real places: Singapore Af, Cairo BWh, Rome Csa, London Cfb, Moscow Dfb, Yakutsk Dfd, the South Pole EF.

The inputs:

- **Purity.** The same inputs give the same arrays on every run. Adding any input and removing it again gives back the arrays there were before. No model call but `generate()` writes `temp` or `prec`, and `compute` leaves `Math.random` untouched.
- **Round trip.** On a freshly generated Map, deriving the climate again reproduces the stored `temp` and `prec`.
- **Winds list.** `setWinds` sorts by latitude and refuses an empty list or a latitude out of range. A rolled wind keeps its side; locked winds are kept for the next Map; a rerun does not roll.
- **Pressure centres.** Around a low the wind turns counter-clockwise north of the equator and clockwise south of it, and blows inwards; around a high the reverse. Over the same sea a low is wetter than a high. Beyond its reach the winds are unchanged.
- **Gyres.** A positive gyre turns clockwise and a negative one the other way. On open sea there is no current beyond its reach. Beside a coast the flow still has no sources or sinks and crosses no coast. On land it changes nothing.
- **Anomalies.** At the centre of a 5 °C anomaly a cell is 5 °C warmer in every month, beyond its reach nothing changes, and the winds are the same everywhere. A precipitation anomaly never takes a cell below zero.
- **Persistence.** All inputs survive `Climate.generate()`, a save and a load and a heightmap edit; a resample moves the placed ones with the Map; a new Map starts without the placed ones.

The data:

- **Biome set.** With the default matrix `Biomes.getId` returns what the constant returned for every band. A renamed biome, a custom biome and an edited matrix entry are all there after a regeneration and gone after `Biomes.restore()`. A matrix entry cannot name a removed biome.
- **Migration.** An old file loads with its `temp`, `prec` and cell biomes byte for byte, its biomes in `options.map.biomes` under the same ids, the default matrix, six prevailing winds at the old angles, and 15 July as its day.

R1 and R4 stay review harnesses run by hand, not tests.

## Out of Scope

- Weather: storms, fronts, anything shorter than a season.
- Deep ocean circulation, salinity, tides and the movement of sea ice.
- Planet options in the interface: axial tilt, day length, retrograde rotation.
- Other calendars: a year is 365 days with its warmest day in July.
- Anything that happens twice a year, such as the two wet seasons of the equator.
- Events dated by the current day: the present of an event stays its year.
- Wind strength as an input.
- Flow particles in the 3D and globe views.
- New default biomes; editable band edges and special rules of the matrix.
- Sea routes, sailing speed or trade that follow winds and currents.
- Battle weather by season.
- Painting any result of the model: temperature, precipitation, winds and currents change through inputs only. Biomes can still be painted.
- A wind or a current drawn as an arrow or a path: a pair of pressure centres or a gyre gives one.
- Inputs shaped as an area, and inputs for one season only.

## Further Notes

- Once winds and currents are data, sea routes that favour them, windmills as a good and battle weather by date become small follow-ups.
- A smooth colour field for the Temperature layer (sea temperature under the current trails) is the other half of the NASA look. It fits the first GPU pass of Canvas Layers better than an SVG layer.
- Sources: Stommel (1948) for the gyre model; Peel, Finlayson and McMahon (2007) for the Köppen definitions and the land shares by climate; Beccario's earth.nullschool.net and Agafonkin's webgl-wind for the particle technique.
```
