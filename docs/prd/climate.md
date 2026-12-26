# PRD — Climate: Winds, Ocean Currents and Seasons

**Status: built, not released.** The [decisions](#decisions) were settled on 2026-12-12; [Implementation notes](#implementation-notes) lists where the build departs from this text and what the investigations found.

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

The model answers for any date of the year. It runs the chain for the two extremes, midwinter and midsummer, and blends them for every date in between. The wind of a date is the exception: it is solved for the date itself. The Map saves only the annual baseline; winds, currents and the climate of a date are derived when something asks for them.

```mermaid
flowchart LR
  h[heights, latitude] --> base[baseline temperature<br/>per extreme]
  base --> winds[winds<br/>per extreme]
  pw([prevailing winds]) --> winds
  mo([monsoons]) --> winds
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

- **Winds and Currents layers.** Two new layers draw the flow as moving particles with fading trails, the windy.com look. Wind trails brighten with speed. Current trails take one colour where the water is warmer than its latitude and another where it is colder, so warm and cold currents read at a glance.
- **A climate that follows the land.** Isotherms bend along coasts and currents. Deserts form in the dry belts, behind ranges and beside cold currents. Windward coasts are wet at any wind angle. Northern ports stay open where a warm current reaches them.
- **Variety at every size.** A world shows its belts, a continent its coasts and interiors, an island its windward and lee sides. No Map is a world in miniature, and none is one flat gradient.
- **A date.** Lore keeps the current date to the day, 15 July on a new Map. The winds, the temperature and the precipitation are shown for that date on request, or for any month. The burg climate graph shows the Map's own year instead of an estimate.
- **Köppen climates.** A layer shows the Köppen climate class of the land, derived from the Map's year. Köppen is a standard the user cannot change: the way to look at the climate, and what the biomes are told from. It is never stored.
- **Biomes that are the user's.** The biomes become a definition set, like goods: editable, kept for the next Map, and returned to the defaults only when the user asks. Each biome carries the rules of the land it is given. By default a biome follows the Köppen class; its rules can ask for a height, a temperature or a precipitation too.
- **A climate the user controls through its inputs.** The climate is a pure function of its inputs: the same inputs always give the same climate, and nothing is ever painted over the result. The user gets more inputs instead, all in one Climate Editor:
  - *Prevailing winds.* The six fixed arrows become a list: any number of winds, each at its own latitude and blowing at any angle.
  - *Monsoons.* A land that draws the sea's wet winds in in summer and sends dry ones out in winter.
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
16. As a map author, I want Köppen to be a view only, so that turning its layer on changes nothing in my Map.
17. As a map author, I want to change which biome a climate gives, so that my world can have its own rules, such as forests in the cold or no deserts at all.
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
| The Map's size and place on the globe | `options.map.geography` | World Editor |
| Temperatures at the equator and the poles | `options.map.climate.temperature` | Climate Editor |
| Precipitation percent | `options.map.climate.precipitation` | Climate Editor |
| [Prevailing winds](#prevailing-winds) | `options.map.climate.winds` | Climate Editor |
| [Monsoons](#monsoons) | `options.map.climate.monsoons` | Climate Editor |
| [Gyres](#gyres) | `options.map.climate.gyres` | Climate Editor |
| [Anomalies](#anomalies) | `options.map.climate.anomalies` | Climate Editor |

- **Nothing edits the result.** No editor writes `temp`, `prec`, a wind or a current. To change the climate the user changes an input.
- **A change reruns the climate** and what is derived from it, the way a World Configurator change does today: rivers, biomes and ice follow. Events that the climate set off stay until they are regenerated. The height exponent is the exception: the Units Editor reruns the climate alone, so temperature and precipitation follow it, and rivers, biomes and ice do not.
- **Edits cannot break.** An input is never stale, never lost when the climate is rerun and never out of step with the rest. Removing one gives back exactly the climate there was before it.
- **Each input drives one thing.** Prevailing winds and monsoons make the winds, gyres the currents, anomalies the temperature and the precipitation. No input is a patch over another's result, so they can be set in any order.
- **The data stays small.** Every input is a handful of numbers. Nothing new is stored per cell.
- **One home.** All of them sit in `options.map.climate`, the block that already holds what the climate is derived from. A new Map starts it afresh, as it does today: the temperatures, precipitation and winds rolled or pinned, the gyres and monsoons the model's own, no anomalies. A heightmap edit leaves it alone, and it travels with the file.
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
- **Gentle.** Each source bends the one above it and does not replace it. A monsoon reverses the prevailing wind only where a large hot land meets a warm sea. A rolled wind keeps its side: an easterly stays an easterly. No source draws a ring or a hard edge on the Map.

### The climate raster

The model does not run on Grid cells. It runs on a regular raster over the Map: one sample per Grid spacing, at most 200 samples on the longer side, padded on every side.

- **In.** Heights are read from the Grid with the exact cell lookup.
- **Out.** Sea-level temperature and precipitation go back to cells by bilinear sampling at each cell's point. Altitude is taken off per cell, from the cell's own height, so a peak narrower than a raster sample keeps its cold. The raster and the cells read a height in metres the same way, by the Units' height exponent.
- **Water.** The raster tells seas from lakes itself, by size, so the model needs nothing but heights. Enclosed water from 16 to 900 square degrees is a giant lake: a sea in everything, with a current of its own. Smaller is a lake, larger a sea like the open one.
- **The padding** is what lies outside the Map. Where the edge is water it is open sea; where land touches the edge the land continues at the edge height. Winds, currents and moisture enter the Map through it already formed.

What this buys:

- The model is the same on every sampling and never reads `cellsX`.
- Its cost has a ceiling: a 100,000-cell Map costs what a 25,000-cell Map costs.
- The renderers read the flow straight from the raster.

### Dates

The year is the common calendar the `Dates` module already keeps: 365 days, twelve months, July the northern summer. A date enters the model as its day of the year and becomes a **phase**: `cos(2π · (day − warmest day) / 365)`, +1 on 15 July and −1 on 15 January.

- **Two extremes.** The chain runs twice, at phase −1 and +1. That is the whole simulation.
- **Any date is a blend.** The climate of a date is the two extremes blended by its phase: temperatures and precipitation rates alike. It costs one pass over the raster, not a run of the chain. The price is that nothing happens twice a year: the equator gets one wet season, not two.
- **The wind of a date is solved.** A mix of two winds is no wind where a belt or a monsoon stands between its January and July places, so the wind of a date is solved for its phase, and its storms and calms over the blended temperatures. It takes some 20 ms, and the last date solved is kept. The year's wind is the mean of the two extremes.
- **The current shown follows the date.** The gyres are of the year, and so is the heat they carry. The drift the wind raises on top of them (step 3) is that of the date's wind, so the current off a monsoon coast turns with its monsoon; for the year it is the mean of the two extremes' winds. Shown only: nothing in the chain reads it.
- **Months.** A month is its middle day. The twelve months of a cell follow from the same blend, which is all the burg climate graph and Köppen need.
- **The baseline.** The annual temperature is the mean of the extremes; the annual precipitation is their mean rate over the year.
- **One rule for every Map.** A date's value at a cell is the saved baseline moved by the model's swing: temperature by an offset, precipitation by a share. On a Map generated by this model that is the model's own value. On an older Map the seasons still fit what is saved. Where the model has no precipitation to take a share of, the saved amount is spread evenly over the year.

**The current date.** `options.map.lore.calendar` gains `month` and `day` beside `year`; a new Map starts on 15 July. The Lore Editor edits them next to the year through `Lore.setDay(month, day)`. Displays that show a date read it from there and redraw when it changes.

**Fixed parameters** sit in one object in the model: the axial tilt (23.5°), the warmest day, how far the wind belts follow the sun, how much more land swings than sea. The planet turns the way Earth does. These are constants, not options; one becomes an option when users ask for it.

### The chain

Each step is one pass or a short fixed loop over the raster. Nothing in it is random. Steps 1, 2 and 4–6 run for each extreme; "season" below is the phase.

1. **Baseline temperature.** A latitude profile through the three temperature options gives the annual value at sea level: nearly flat between 20°N and 20°S, then a straight line to each pole, as Earth's is. The open sea keeps to it and land stands off it: deep inland the year is hotter in the subtropics, by 7 °C at 25°, and colder towards the poles, by 8 °C from 60°. Deep inland the warmest and coldest months stand 25 °C off the year at 60° and beyond, over the sea 4.5 °C. The season moves it: little over the sea, more over land, most deep inland and far from the equator. Inland depth is the blurred share of land around a sample.
2. **Winds.** Three parts added together:
   - *Prevailing flow.* Each [prevailing wind](#prevailing-winds) is a vector at its latitude, and the flow between two of them is interpolated smoothly. Where neighbours oppose each other the flow fades to calm, which gives the horse latitudes; where they meet across the equator they converge, which gives its rains. Neither needs a rule. Beyond the outermost wind the flow holds its direction. The whole pattern shifts towards the summer hemisphere: 3° over the sea and 5° deep inland, where the land pulls the rains after the sun. The model solves the two extreme months only, and a wider shift left the equator, which has its rains between them, dry in both.
   - *Pressure.* Warm air is low pressure, cold air high. All of it comes from the listed [monsoons](#monsoons): the user's, or the ones [the model places itself](#what-the-model-places-itself). Wind follows from the balance of pressure, friction `k` and Coriolis `f = 2Ω sin φ`: `u = −(k·pₓ + f·p_y) / (k² + f²)`, `v = −(k·p_y − f·pₓ) / (k² + f²)`, with `x` to the east and `y` to the north. A monsoon is a low over a hot land in its summer, and there it takes the place of the trade winds under it, so the wind turns onto the land from the sea: all of them where the low is at half its height or more, at strength 100, and less towards its edge. It does so in full up to 25° of latitude and not at all from 45°: the westerlies only bend to it. In winter it is a high and the trades blow out over the sea again, faster. The lasting highs and lows over the seas are not inputs: the prevailing winds already blow round them.
   - *Terrain.* Wind slows over land. A climb takes its strength: `exp(−climb / 1500 m)` of it passes, so a range of 1500 m lets a third over and the highest ground next to none. The strength comes back over about 10° of low ground behind the range, and not on high ground. The air a climb holds back goes round the high ground: the flow keeps the divergence it had before the climb, and the air that makes up for it takes the low ways, so a range parts the wind and it runs faster past its ends. High ground is all but closed to that air (`exp(−height / 400 m)`, never under 0.3%): at 1000 m most of the air a long range held back went over it after all, and with no least share the air shut in by peaks burst out through one gap. All told, about half of the wind passes a long range of 1500 m and a fifth one of 3000 m. Lift, convergence and the rain of a climb are told by the wind as it meets the ground, before it goes round. What is left of the part running uphill is turned along a steep slope.
   - *Friction.* At the ground, land turns the wind 20° further towards low pressure than the sea does, to the left of its way in the north, fading to nothing at the equator. The wind at the ground carries the moisture and the sea's drift; the flow above it, out of the ground's reach, carries the heat.
   - *Aloft.* Outside the tropics the winds high above carry heat too: the user's prevailing winds at twice their speed, half as strong again in winter and half as strong in summer, in full from 45° of latitude, along the latitudes only, and held back by high ground. So in winter the cold of a continent reaches its east coast and the mild air of the sea goes far inland from the west one.
3. **Currents.** The listed [gyres](#gyres), the user's or the model's own, drive the seas through the Stommel model: a stream function `ψ` with `r∇²ψ + β·∂ψ/∂x = curl`, zero on land, solved by relaxation on the sea samples. Each gyre is a hill of `curl`. The solution gives closed loops, flow along coasts, none through them, and the fast narrow current on the western side of every basin: the warm stream that runs poleward along an east coast. A gyre in a giant lake turns that lake alone and one in the sea no lake; small lakes carry no current. Currents are computed once and are the same on every date. The current that is shown has the wind's drift added, a quarter of the year's mean wind turned along the coasts it meets, so no sea is without one; the sea temperature takes the drift of its season.
4. **Sea temperature.** The sea's temperature is the currents': water keeps the temperature of where it came from and takes its latitude's own only with time. A fast stream carries what it set out with far downstream, so the long stretches that run along a latitude are still warm or cold; a slow drift has time to take each latitude's own. The time is the same for every current, so a stream half as fast keeps its warmth half as far: enough for the drift across a sea to reach the far coast still warm. Under a strong sun the water takes its latitude's own sooner, five times sooner at the equator than at 60° and beyond: warm water sent to the pole stays warm, cold water sent to the equator does not stay cold for a whole gyre. A current carries no water colder than -2 °C, whatever the air over the ice it came from. **A gyre's heat.** A gyre also warms the water it carries to the pole and cools the water it brings back, by its strength: 14 °C over its half-height at strength 100, the same whatever its size and its latitude. Without it a current carries only the difference between the latitudes it spans, which in the tropics is next to nothing. A gyre the model places, about 65 strong on Earth's winds, keeps the sea within what the latitudes of the Map give; one turned up to 100 moves the sea by some 15 °C and the coast beside it by about 10 °C. **Upwelling** makes the cold currents: the turning globe pushes surface water to the right of its way in the north and to the left in the south, and where that is away from a coast, cold water rises in its place. So the eastern side of a sea is cold where the water or the wind runs towards the equator along it, and a coast that looks to the equator is cold under a wind from the west. The water that rises is colder than the surface by two fifths of what the surface stands above the deep sea's 2 °C: much in the tropics, nothing in a cold sea. A stream running to the pole draws none up. In a subtropical gyre warm water runs poleward up the western side and on to the east, and cold water comes down the eastern coast. The wind drags the surface along, so what a stream brought goes on downwind: across the sea with the westerlies, as a cold tongue along the trades.
5. **Air temperature.** Over the sea it follows the sea. A sea shut in by land is warmer than the open one in its summer, up to 18 °C with nothing but land within some 12°: a thin layer of it warms in summer, but all its depth cools in winter. Over land the winds carry sea air inland, where it drifts towards the land's own value over some 10° at full wind, and sooner under a strong sun: at the equator over a fifth of that, so the trade winds do not carry one hemisphere's winter into the other. The coast the wind comes ashore on has the sea's mild year, the coast it leaves the land's: a turned wind moves the annual temperature, not only the seasons. A coast also takes the warmth or cold of the current off it, whichever way the wind blows: what the sea within some 5° is off its latitude's value is drawn into the coast's air, so a coast feels a current that passes it at a distance. The first 2° inland have it in full whatever the wind, it fades over some 30° inland, and the wind carries it further, over 200° at full wind. All of it is in degrees of the globe, so a coast changes the same on a whole world and on a Map of one country; a whole world shows it as a narrow band, a small Map as a wide one. Altitude then takes its 6.5 °C per km, as today, per Grid cell.
6. **Precipitation.** Moisture is carried along the winds to a steady state, and spread by the storms the model does not draw: from wet air to dry in every direction, little near the equator and most in the middle latitudes. The storms begin at 25° on average, 8° nearer the pole in summer and 8° nearer the equator in winter, so the west coasts at 30–40° have wet winters and dry summers. Moisture rises from the sea in step with sea temperature, and from lakes; land gives nearly all of its rain back, as far as its warmth allows, which is what keeps the interiors of continents from being dry throughout. A warm current steams and wets the coast downwind, a cold one gives little and leaves it dry. It falls where air climbs a slope, where winds converge, where air cools as it moves, and it is held back where winds diverge. The winds of a monsoon are too shallow to lift the air: its rain is what the sea air it draws in gives up over warm land, most of it within some 10° of the coast. Under a monsoon in its summer the dry air of the subtropics does not come down. The wet equator, the dry 30° belts and the wet 60° belts come from the convergence of the prevailing flow; the latitude table goes. Frozen land gets its share like any other.
7. **Output.** `temp` and `prec` are the baseline. Precipitation is scaled by one fixed constant, found in R4, so that Earth at 100% has its real mean over land, about 800 mm. It is never fitted to the Map at hand: a dry Map stays dry. A new Map rolls about 170%, two in three between 150 and 200%: users found Earth's rain too arid for a fantasy Map. The user's [anomalies](#anomalies) are added last.

### What is stored

| Data | Where | Saved |
|---|---|---|
| The baseline: annual temperature and precipitation, as the model gave them | `grid.cells.temp`, `grid.cells.prec` | yes, as today |
| The [inputs](#a-pure-function-of-its-inputs) | `options.map`, the Grid heights | yes; the winds list, monsoons, gyres and anomalies are new |
| The current date | `options.map.lore.calendar` | yes, new `month` and `day` |
| The biomes, with their rules | `options.map.biomes` | yes, moved from `pack.biomes` |
| The two extremes: winds, air and sea temperature, precipitation; the currents | the model's result, held in memory | no |
| The climate of a date, the twelve months of a cell, Köppen classes | derived from the extremes when asked | no |

The baseline is saved although it follows from the inputs: every other module reads it, an old file has no other source for it, and a later version of the model must not quietly change a saved Map. The unsaved part is derived on demand from the saved inputs. It is dropped when the climate is generated, an input is set or another Map is opened. It works on files saved before this feature; there the winds and currents come from the new model while `temp` and `prec` stay as saved.

### `Climate` model

A singleton in `src/model/physical/climate/`, with its steps as sibling singletons: `ClimateRaster`, `Heat`, `Winds`, `Currents`, `Moisture`, `Storms` and `Koppen`. Its data shapes are in `src/types/climate.ts`. `Temperature` and `Precipitation` are deleted.

- `solve(raster, inputs)` is the chain: a pure function from the raster and the inputs to the two extremes of the year, with the monsoons and gyres it was solved with. `getPhase(day)` is 1 on the warmest day of the north and −1 half a year from it.
- `generate()` writes `grid.cells.temp` and `grid.cells.prec`. One `climate` step replaces the `temperatures` and `precipitation` steps of both pipelines, and `generate()` replaces the direct calls to the old generators: the Climate Editor, map restoration after a heightmap edit, and the height exponent in the units editor.
- `compute(heights, coarse)` returns `{ temp, prec }` for the given heights and touches nothing: not the Grid, not `Math.random`. The drainage preview asks for the coarse answer, at half the raster's resolution.
- `at(day)` returns the raster fields of a day of the year that are shown: wind with its storms, current, the warmth the currents bring and the air's humidity, with the raster's frame. The flow layers read it.
- `getWind(x, y, day)` returns the wind at a Map point: the angle it blows towards and its [Beaufort force](#wind-force).
- `getDay(day)` returns the temperature and precipitation of that day per Grid cell, by the [one rule](#dates). The Temperature and Precipitation layers read it.
- `getMonths(cell)` returns the twelve monthly temperatures, in °C, and precipitations, in mm, of a Grid cell.
- `setWinds(winds)` and `restoreWinds()` edit the prevailing winds; `setMonsoons(monsoons)`, `setGyres(gyres)` and `setAnomalies(anomalies)` edit the inputs placed on the Map. Each takes its whole list and checks it; they change the input only, and the caller reruns the climate. `getMonsoons()` and `getGyres()` return the lists in force: the model's own, each marked by `replaces`, with the user's in place of the ones they changed, then the ones the user added. `setMonsoons()` and `setGyres()` save only what differs from the model's own; `restorePlaced(kind)` hands one kind back to the model, and `isPlacedChanged(kind)` tells whether any of it is the user's.
- **Resample** carries `temp` and `prec` from the parent Map, as it carries precipitation today, and no longer recomputes temperature: a part of a Map keeps the climate of the whole, which the part alone could not reproduce. It moves the inputs placed on the Map with everything else.
- **Randomness.** `generate()` still reseeds `Math.random` from the Map seed, so the steps after it do not depend on how many rolls the heightmap took, as today. The chain itself draws none.

### Wind force

The wind of the model is the mean of a season, in units of a prevailing wind. Read as a speed it is too low where storms pass, for they blow from every side and cancel out in a mean, and too high where the winds meet or part. So `Storms` (`storms.ts`) tells the storms and the calms from what feeds them, and the speed shown to people is `√((7·wind·c)² + (2.5·c)² + fronts² + hurricanes²)` m/s.

- **Fronts**, the storms of the middle latitudes: 10 m/s where the air changes by 0.75 °C a degree, by the square of that, 16 at most; a fifth more in winter and less in summer. They begin at 25°, are in full at 45° and fall to two fifths between 60° and 80°. So a cold pole, a warm current or a cold coast in winter makes a stormy sea, and a planet as warm at its poles as at its equator has none.
- **Hurricanes**: up to 9 m/s over a sea warmer than 24.5 °C, in full at 27, and in full up to its coasts. None within 4° of the equator and beyond 38°, nor over a gulf: less than 40% of sea within some 12° raises none.
- **Calms**: `c` falls to 0.35 where the winds meet or part, as at the equator and 30°, and in front of a range.
- **Land** leaves 70% of the storms near the sea and 30% deep inland.

A season's mean runs from force 1 inland and in the calms to force 8 in the winter westerlies of an open sea; the trades have 4, the equator 2.

- **Never drives the climate.** Nothing in the chain reads it, so it does not touch the calibration. The storms that mix moisture (step 6) are still told by latitude alone.
- **Beaufort.** Force is `(speed / 0.836)^⅔`, rounded. It needs no unit, and a "fresh breeze" reads well on a fantasy Map.

### Disasters

The [Zones](../../src/model/political/zones-generator.ts) generator asks the climate for the twelve months, the wind force and the storms of a Cell, and tells from them the risk of each disaster, 0 to 1. Nothing is stored.

Storms, hurricanes and tornadoes need force 4 or more, by the year's wind the Map shows: no hurricane strikes where people read a light breeze.

| Disaster | At home |
|---|---|
| Storms | under the fronts, at the coast more than inland |
| Hurricane | on the windy coasts of a warm open sea off the equator |
| Tornadoes | on warm, moist lowlands under fronts |
| Drought | on land that has about the rain it needs, by Köppen's threshold: a desert has none to lose |
| Wildfires | where the summer is hot and dry and the year has rain enough to grow something to burn |
| Blight | where the summer is mild and damp |
| Flood | on big rivers, the likelier the wetter the wettest month |
| Avalanche | on mountain roads with a month of frost |
| Disease | breaks out where trade is busiest, and the climate there weighs which one: malaria, cholera and fevers where it is hot and wet, typhoid where it is hot, coughs and flu where winters freeze, smallpox where it is dry |

A disaster zone is one draw over every Burg and disaster together, so a stormy Map gets storms and a dry one droughts, and it spreads only through Cells with at least a third of the risk of its first. Earthquakes, faults, tsunamis and eruptions are no matter of climate and strike as before.

### Prevailing winds

`options.map.climate.winds` changes from six directions to a list of prevailing winds, each `{ latitude, direction }`: a latitude from 90 to −90 and the angle the wind blows towards, any whole degree. The list holds at least one and is kept sorted by latitude. The default is Earth's six, at 80°, 45° and 15° north and south.

- **Control.** The [Climate Editor](#climate-editor)'s Prevailing winds section lists the winds north to south: a latitude with an N or S button that moves the wind to the other hemisphere, a dial dragged to any angle (snapping to 5°) with the compass point the wind comes from, and a remove button. Add puts a wind in the widest gap between two, blowing as its nearest neighbour; "Restore" brings Earth's six back, unrolled. While the section is open each wind that crosses the Map lies on it as a dashed line with arrows and no text, dragged north or south to move it; a click turns it clockwise to the next of the eight compass directions, Shift+click back. A change applies when the drag ends.
- **Model edit.** `Climate.setWinds(winds)` takes the whole list, sorts it and refuses an empty one or a latitude out of range. The control and the Assistant both go through it.
- **Rolled for each new Map.** A new Map starts from Earth's six and turns them gently. Earth's six are nearer its real winds than the old 45° steps: polar easterlies at 80° blowing towards the west and a little towards the equator (240° in the north, 300° in the south), westerlies at 45° towards the east and a little towards the pole (65° and 115°), trades at 15° towards the west and the equator (240° and 300°). Winds that blow less across the latitudes carry less warm air to the east coasts and less rain to the poles. The roll turns each by up to 10° on a whole world and up to 30° on the smallest Maps, the hemispheres apart, and all moved north or south together by up to 5°. No wind changes sides. The roll is made once, when the Map is placed on the globe; a rerun of the climate never rolls. The amounts are settled in R6.
- **Lock.** The winds get a lock like the temperatures: locked, they are kept for the next Map as the user set them.
- **Not included.** Strength: every prevailing wind weighs the same.

A prevailing wind circles the planet at its latitude. The only wind of one region the user places is a monsoon.

### Inputs placed on the Map

Three lists in `options.map.climate`. Every entry is a point in Map coordinates with a reach: its effect is full at the point and fades smoothly to nothing at the reach. An entry wider than tall has a `span` too, its reach to the east and west: it is flat along its middle and round at its ends. Monsoons make the pressure, gyres drive the currents, anomalies are added to the result.

#### What the model places itself

`monsoons` and `gyres` hold the user's entries only, and are `null` while there are none: the model places its own, and they are entries like any other. They are derived on every run from the heightmap, the prevailing winds and the Map's place on the globe, so they follow a heightmap edit or a turned wind.

- **Only what is changed is saved.** An entry the user changes, or switches off, is saved with `replaces`, the point where the model placed it: it stands for the model's entry that covers that point, and the others stay the model's. An entry the user adds has no `replaces`. Left out of the list, a changed entry is the model's again. "Restore" sets its kind back to `null`.
- **On the Map.** The model keeps the centre of each of its own 6% of the Map's shorter side off the edge, so that its symbol can be taken hold of.

- **Gyres.** In each sea between two prevailing winds, turning the way those winds would turn the water: clockwise in the northern subtropics, the other way nearer the pole. A gyre is as tall as the belt between its two winds and as wide as its sea, up to 80°; a wider sea has several side by side. Its strength follows how much the two winds oppose each other, 75 where they blow straight against each other; winds that oppose each other by less than half, and seas a few degrees wide, get none. Earth's winds give about 65. Its sea is the columns that are open water over most of the gyre's height, whatever lies on its middle latitude. A Map that holds only a part of a gyre has that part, and where it holds less than 8° but at least 4°, a gyre of 8°: so a small Map has its currents wherever a gyre reaches it. A small Map on the equator has none: the two trade winds blow the same way.
- **Giant lakes.** One gyre as large as the lake, counter-clockwise in the north and clockwise in the south as in the Caspian and the Black Sea, at strength 40 whatever the winds. It carries the lake's own warmth and cold around and adds none, so its shores change by 2 °C at most.
- **Monsoons.** A seasonal low over each land that is hot in summer for its latitude. The heat of subtropical land, which is hotter than its sea the whole year, counts five times over: it is what draws a monsoon, so the hot lands get theirs first, near 25°. Each is sized to the land, up to 20° north and south and 40° east and west, so a wide land has one and not several side by side. Land whose heat stands off the sea's by less than 15 °C has none, and neither has land beyond 45°, where the westerlies do not give way and a monsoon would bring no rain. There are at most eight: a whole world has about six, a continent one to three. Few and large is the rule: each can then be seen and judged on its own. Its strength is how far the land's heat stands off the sea's: 100 at 35 °C, as over the largest hot lands, and about 45 at the least that has a monsoon. In winter it is a high.
- **Sizes are the globe's.** All of them are measured in degrees, so the Map's size decides how they look: a whole world has many small ones, a Map of 20° of latitude a part of one that is larger than the Map. A sea that runs off the Map is taken to go on for 20°. The middle of each is kept on the Map, so its handle is always there to edit; what is left of one that lies further off is smaller.

#### Monsoons

`monsoons`: `{ x, y, reach, span?, strength, off?, replaces? }`, the strength from 0 to 100. At 100 the wind it raises is as fast as the prevailing winds.

- **What it does.** It is the pressure field of step 2: a low in the summer of its hemisphere, a high in the winter, nothing in between. Air spirals into the low and out of the high, turning one way north of the equator and the other way south of it. In its summer it takes the place of the trade winds and brings the rain of the sea air it draws in. The winds change within the reach only; the rain they carry changes downwind as well.
- **Where it works.** On the real-world templates the generated monsoons near 25° raise the summer rain under them by a third or more, often threefold. One beyond 45° leaves it as it was, so the model places none there; the user still can.
- **What it is for.** A rainy season over a hot land.
- **No lasting highs and lows.** The model had them as pressure centres: placed over the wide seas by itself, or anywhere by the user. Its own were doubles of the gyres: without them no land of eight real-world templates changed by 1 °C and at most 1.5% had its rain change by a quarter, as the prevailing winds already blow round a sea's high. The user's mostly made a place drier or wetter, which an anomaly does in plain numbers, without knowing what a high is.

#### Gyres

`gyres`: `{ x, y, reach, span?, strength, off?, replaces? }`. A positive strength turns clockwise, a negative one counter-clockwise, from −100 to 100. At 100 its current is about twice as fast as the fastest on Earth's seas, and the coast it runs to the pole along is about 10 °C warmer for it, the coast it comes back along as much colder. In a giant lake it only carries what the lake's water has.

- **What it does.** It is a hill of the forcing in step 3. The water turns around it, bends along every coast and never crosses one. Sea temperature follows the currents, and with it the temperature and rain of the coasts.
- **It reaches west.** The `β` term stretches the response to the nearest coast in the west, where the loop closes in a narrow fast current, as the planet's own gyres do. Beyond its reach to the north, south and east it fades. A gyre as wide as its sea gives the strongest coastal stream.
- **What it is for.** A warm or cold current where the winds alone do not make one, or the opposite of the one they make.

#### Anomalies

`anomalies`: `{ x, y, reach, temperature, precipitation, off? }`: degrees and mm a year, plus or minus, either of which may be zero.

- **What it does.** It is added to the result per Grid cell, as the last step. At the centre of a 5 °C anomaly a cell is 5 °C warmer in every month. Precipitation is spread over the year as the cell's own is, and never goes below zero. The result is stored as `temp` and `prec` are: whole degrees and steps of 100 mm.
- **What it is for.** A place whose climate is not the model's to explain: a warm valley, a cursed waste, an oasis.
- **It stays where it is put.** An anomaly does not move the winds or the rain around it.

#### Common rules

- **Points, not cells.** An entry is four or five numbers and does not depend on the Grid, so a heightmap edit leaves it where it was put. A resample moves it with the Map and scales its reach; turned by a quarter, a wide entry becomes a tall one. Scale and turn are read from the projection, so Submap and Transform are alike.
- **Land and sea.** An entry can sit anywhere. A gyre does nothing on land, and one left there by a heightmap edit comes back to life when the sea does.
- **Several at one place** add up.
- **No season.** An input holds through the whole year, but a monsoon.
- **Off.** An input that is `off` keeps its place and its values and is left out of the climate: the way to see what it does, and to set one aside without losing it.

### Climate Editor

The World Configurator is split in two. The **World Editor** sets where the Map is: its size on the globe, its latitude and longitude shift, the four presets, the globe with the Map's outline and the size notes; it opens from the World button in Options, the command list, the 3D options and Tools. The **Climate Editor** holds every other input of the climate and opens from Tools and the command list. The Map's place is not only a climate input: the coordinate grid, the scale and the 3D globe read it too. A change in either editor runs one `updateWorld` (`app/lifecycle.ts`, reached through the `App` seam): the climate again, then rivers, biomes and feature names, the layers, the 3D view and an open Climate Editor.

- **Layout.** On top, a globe seen from the equator, so a latitude is a straight line and a vertical gradient of the sea-level temperature (`Heat.getAnnual`, plus the season's swing at a month) is exact, in the Temperature layer's own colours; the Map's frame, and streaks of the prevailing flow (`Winds.getPrevailing`) drawn on the surface with a dash running along each, the only animation (none under reduced motion). Beside it the layer buttons, under it the month slider. Then folding sections in the look of Edit State: Planet, Prevailing winds and one per kind of placed input. Planet starts open, the rest folded; the dialog keeps one width whatever the sections hold, and never grows past the screen: the sections scroll, their headers sticking to the top, while the globe, the month and the buttons stay in place. It opens in the top right corner.
- **Planet.** The three temperatures and the precipitation percent as slider rows, each with its lock and a reset to the default value (which unpins it); the Map's latitudes as one line with a button to the World Editor.
- **Placed inputs.** A section for each kind: monsoons, gyres and anomalies. Its header has the count; under the open list are "All active", Restore where it applies and Add. Every section keeps its buttons at its bottom, never in the header.
  - **Open is shown.** Opening a kind's section puts its symbols on the Map and shades the Map by what it changes; folding it takes them away. It changes nothing in the climate. The editor opens on a clean Map with every kind folded; what is open is not saved.
  - **Active** is the climate's: an input that is not active keeps its place and its values and is left out of the solve (`off`). "All active" sets all of the kind's inputs and is half-set when only some are active; each input has its own.
  - **The rows** carry no names (a number says nothing): the Active tick, the symbol, the strength (or what an anomaly adds), what the land owes to it in temperature and in precipitation, under column headings, and Remove. Add arms the next click on the Map the way a marker is added.
  - **What the land owes** to a kind or to one input is the range of the change over the Map's land with it and without it ("−3…+12 °C", "−700…+1450 mm"), the rarest five-hundredth at each end left out. It is solved on the Map's own raster, so the numbers are the ones the Map gets. An input's is told also where it is not active: what it would change. Each takes a solve, a tenth of a second, so they are worked out one at a time after the sections are drawn, the inputs first; until then a row shows its last numbers faded. The Map's part of each solve is kept until the terrain, the settings or the winds change.
  - **On the Map** each input of an open kind is a weather-map symbol inside its reach: a red **L** in summer or a blue **H** in winter, in a dashed circle with a dashed reach, for a monsoon, a turning arrow in teal for a gyre, a tinted disc with its values for an anomaly. A monsoon's letter is the one of the month shown, and **L** for the year: its rain is what the year shows. An input that is not active is grey. Tips are one line each; what a kind does is told at length in the wiki.
  - **The effect comes with it.** Whatever is open shades the Map by what it changes: land and sea made warmer red and colder blue, a shade deeper at 1, 3, 6 and 10 °C; land made wetter dotted green and drier dotted brown, deeper at 50, 150, 300 and 600 mm a year.
  - **One input at a time.** The pointer over an input's row marks its symbol and shades the Map by that input alone. A click on the row, or on the symbol on the Map, picks it: the shading stays its own, and under its row are its values as number inputs: strength, or temperature and precipitation change, its X and Y on the Map and its radius. It is also moved by its centre and resized by its outline, keeping its shape.
  - A new input is 12° across its reach, whatever the Map's size, and at most half the Map; a new monsoon has strength 100. The gyres and monsoons the model places itself are shown and edited like the rest, and have no bin: one is switched off, not removed. One the user changed has a restore button in the bin's place, which gives it back to the model; "Restore" under the list does so for the whole kind and drops what the user added to it.
- **Layers.** The editor has a button for each layer the climate shows in (Temperature, Precipitation, Winds, Currents, Köppen, Biomes); they are the layers' own toggles. It also turns on the layer that shows what is being edited: Winds for monsoons, Currents for gyres, Temperature or Precipitation for an anomaly.
- **Date.** The Map's date is set in the Lore Editor and nowhere else, and the editor does not show it. The editor has a month slider under the globe: at a month the globe, the Temperature, Precipitation, Winds and Currents layers, the monsoons' letters and the effects show the middle of that month in place of the year; "Year" shows the year. The slider starts at the month the layers show. It is a look, not a setting: nothing is saved, and closing the editor ends it.
- **Applying.** A change applies at once while "auto-apply changes" is ticked, on the Apply button otherwise: until then the Map and its layers keep the climate they have, and ticking the box again applies what waits. Closing the dialog drops what was not applied, with its lock: the Map, and the dialog when it opens again, show what was applied. A drag applies when it ends. A Wiki button beside Apply opens the Climate page.
- **Tips** are one short line each; what a thing does at length is in the wiki.
- **World Editor.** Preset select, then Map size, Latitudes and Longitudes as locked slider rows, each with a note under it (degrees; for the size also distance units, and the meridian against Earth's). Under them an orthographic globe turned to the Map, with Earth's land (`src/data/earth-land.ts`: Natural Earth 110 m, simplified to about 400 points, under 3 KB) as a reference; dragging on it moves the Map's centre. Top right, narrow, Apply and auto-apply as in the Climate Editor. The dialog edits a draft: the Map's place changes on Apply, or at once with auto-apply, and a draft that was not applied is gone when the dialog opens again.

The Biomes Editor stays apart: it edits the biome set and its rules, which read the climate and are not its inputs.

### Layers

The climate is shown by four layers, each registered like any other with its own toggle, style and place in the order:

| Layer | Shows | Status |
|---|---|---|
| `temperature` | filled isotherms | exists |
| `precipitation` | a circle per land cell | exists; loses its edge arrows |
| `winds` | moving wind trails, wet and dry | new |
| `currents` | moving current trails, warm and cold | new |

- **Why not one Climate layer with sublayers.** A layer here is one toggle, one place in the order and one style. The climate displays sit at different places in the order (fills low, circles and trails high) and are used in combinations: temperature under winds, currents alone on a political map. A sublayer would be a new mechanism in the registry, the Layers tab, the presets and the file, for this feature only, and every saved `temperature` and `precipitation` layer and preset would have to be converted into it.
- **One click gives one view.** Four layers presets, "Climate: Temperature", "Climate: Precipitation", "Climate: Winds" and "Climate: Currents", each show one display over the coastline and rivers. All of them at once are too much to read, so no preset combines them.
- **The flow layers** differ from the rest in how they draw:
  - **Live.** A canvas per flow layer above the Map SVG, ignoring the pointer, both drawn by one animation loop. Particles live in Map coordinates and are advanced by the flow at their position; the previous frame fades and new trail segments are drawn on top. Particle count follows the visible area. Current particles live on the ocean only.
  - **Always on top.** Until Canvas Layers lands, the live flow draws above every other layer, whatever its place in the layer order.
  - **Camera.** A zoom or pan clears the trails and reseeds the particles when the view settles.
  - **Idle cost.** The loop runs only while a flow layer is on, the tab is visible, the Map is in its flat view and no edit mode is active. It is capped at 30 frames a second.
  - **Canvas 2D first.** A few thousand particles and one fade per frame are within reach of a 2D canvas, as earth.nullschool.net shows. The particle step knows nothing about the canvas, so a WebGL2 draw replaces it if R5 shows the look needs more particles than a 2D canvas can move.
  - **Style.** Each has two colours, opacity, density, trail length and speed in the Style panel.
  - **Colour is what the flow carries.** A current is warm or cold by what it brings: water that is 1 °C or more off what its latitude would have without currents. A current that brings less, as one running along a latitude does, is drawn in the style's neutral colour, so no current flips between warm and cold on a bend. A style option, off by default, shades the sea under the currents by the same anomaly, from 1 °C to 10 °C, in the colours of the style. A wind is wet or dry: wet from 45% of the water its air can hold, so sea air is wet, and the air behind a range or far inland is dry. A slow flow is drawn fainter and shorter, never left out, or the dry winds of the land would not show.
  - **Or the wind's force.** The style of Winds has `colorBy`: `"humidity"`, as above, or `"force"`, one fixed colour for each [Beaufort force](#wind-force) up to 7. The colours stand for real speeds, so two Maps compare; the pace of the trails stays relative to the Map.
  - **Tooltip.** While Winds is on, the status line names the wind under the pointer, before the value of the data layer under it. Cell Details names the wind of the year, as it gives the year's temperature.
  - **Date.** The Winds layer shows [the month chosen](#dates-in-other-displays). Currents do not change with the date.
  - **Still by choice.** Each layer's style has `display`: `"animation"`, the default, or `"arrows"`, its export form on the Map. The arrows are SVG, so they keep their place in the layer order, grow with the zoom and cost nothing once drawn.
  - **Reduced motion.** Where the system asks for reduced motion, a flow layer draws its export form and does not move.
  - **Export.** SVG and PNG export draw each flow layer as streamlines with arrowheads into the layer's group, in its place in the layer order: the atlas form of the same data.

### Dates in other displays

- The burg climate graph draws the twelve months of the burg's cell and marks the current date. The day and night curves stand half the daily range above and below the mean: a short formula of the month's precipitation, the height of the noon sun and the altitude. The neural-net weights are deleted.
- The Temperature, Precipitation, Winds and Currents layers show the year, the current date or any month, at its middle. One option serves the four and the cell tooltip, so they never show different months: `options.app.climate.mode`, `"date"`, the default, `"annual"` or a month from 1 to 12, a preference of the app like the [biomes mode](#köppen-classification), with its control in the style of each of them. The wind of the year is the mean of the two extremes, and its force the mean of theirs: a monsoon that turns round is no calm. Cell Details always shows the year. A date's precipitation is its month's total.
- Anything else that wants the climate of a day asks `Climate.at(Dates.dayOfYear(date))`.

### Biomes

Biomes stay the data: ids in `pack.cells.biome`, read by relief, goods, population and the rest. A biome is told from the climate by rules, and the default rules follow the Köppen class, so the biomes and the Köppen layer never disagree about a desert or a tundra. The definitions are a definition set, under the rules in [configuration](../architecture/configuration.md#the-definition-sets).

- **The set.** `options.map.biomes` is the list of biomes that is `pack.biomes` today, with the same ids and fields and the `rules` of each. Every reader of `pack.biomes`, about 80 places, reads it instead. Save stops writing the biomes record.
- **Rules** say which land a biome is given. A biome has a list of them, `rules`, and takes the land of any. A rule holds when all it names holds: `koppen`, Köppen classes; `height`; `temp`, °C of the year; `prec`, mm a year, named as the cell fields are; the three are `[min, max]` with `null` for an open bound; `water`, any of `ocean`, `lake`, `river`, for a cell that touches one of them, so a biome can be a shore or a floodplain (no default rule asks for it). So one biome can ask for different rain in different climates: `{ koppen: ["Af"], prec: [2000, null] }` and `{ koppen: ["Am"], prec: [2500, null] }`. A rule keeps only what it asks for, and most are `koppen` alone. Land takes the biome of the rule that asks the most of those it meets, so the particular beats the general, and of equals the later one, so a custom biome beats a default one that asks for as much. Land that meets none takes the first land biome of the set. A biome without rules is never generated, only painted. Water takes a biome of the `water` type by the same rules: the marine biome, with no rules, by default.
- **The default rules** start from the Köppen class and part its dry and wet ends by the rain of the year, so a biome is not a class under another name and one climate holds two or three biomes. A class alone gives the forest of its climate: tropical seasonal forest in the tropical and monsoon subtropical classes, temperate deciduous forest in the temperate and continental ones, taiga in the subarctic ones. The thresholds rise with the warmth of the class, as evaporation does:

  | Biome | Rule beyond the class |
  | --- | --- |
  | Savanna | `BSh`; `Aw` to 1300 mm; `Cwa` to 1000 mm |
  | Grassland | `BSk`; cool continental (`Dfb`, `Dsb`, `Dwb`) to 450 mm; cool temperate and hot continental to 600 mm; hot temperate (`Cfa`, `Csa`) to 800 mm |
  | Tropical rainforest | `Af` from 2000 mm; `Am` from 2500 mm |
  | Temperate rainforest | cool temperate from 1500 mm; `Cfa` from 2000 mm |
  | Taiga | the subarctic classes; cool continental to 3 °C |
  | Wetland | height to 21 with, by the warmth of the year, 0–6 °C from 700 mm, 6–18 °C from 1500 mm, above 18 °C from 2500 mm |

  Deserts, tundra and glacier are their classes alone. Over 24 generated Maps the mean habitability of land stayed where the plain class mapping had it (48.6 against 49.1), a Map held 7.0 effective biomes against 6.9, Maps with one biome on over 40% of land went from 7 to 5, and wetland from 7.2% to 5.6% of land, 20% of a Map at most.
- **No reset on generation.** `Options.randomize` carries the set to the next Map as it carries goods: renamed, recoloured and custom biomes, their habitability, relief and rules. `Biomes.generate` fills the set only when it is empty and then defines the cells. A biome's id is its place in the list. A removed custom biome keeps its place, as today, and an entry the schema cannot repair is marked removed where another set would drop it, so ids never shift. A biome whose rules are broken is kept without them.
- **Reset on request.** `Biomes.restore()`, the Biomes Editor's restore button, is the only way back to the default biomes and rules. It re-defines the cells, as today.
- **Custom biomes** take rules like any other, so a custom biome can be generated and not only painted.
- **Types, not ids.** Nothing depends on a biome by its id or name. A biome carries `types`, any of `water`, `desert`, `forest`, `wetland`, `ice`, `nomadic`, set in the Biomes Editor, and its readers ask `Biomes.is(biomeId, type)`: nomadic and hunting cultures, burgs and states, the cost of forests to nomads, the cover and the ground of a battlefield, the words of names and journeys. A `water` biome is given to cells under the sea level, so a set may hold several. What lives and grows follows the climate and asks the Köppen class: goods (`koppenOutput`, `multipliers.koppen`, `koppen()` in a distribution; `minPrec()` and `maxPrec()` narrow a class by its rain, while `biome()` and `multipliers.biome` are there for a user's own biomes, no default good uses them), the limits of military units and burg groups, culture homelands, markers, the satellite tint. A biome's own numbers stay its own: habitability, cost, development, relief. Auto-update upgrades what was kept before v1.163.0, in a file or in a browser, in one place (`migrateSettings`): a biome id becomes the Köppen classes the default biome stood for (`BIOME_KOPPEN`); the marine and the wetland have none. A default good that named biomes takes its new default rule and rural output instead, written for the classes.
- **Model edit and editor.** `Biomes.setRules(biomeId, rules)` sets the rules of one biome and `Biomes.restoreRules()` brings the default ones back; the Assistant and the console use the same calls. The Biomes Editor opens the Biome Rules dialog over them: a line for each rule, grouped by biome, the Köppen classes as boxes of their colours, with a button to add one more rule and to remove one.
- **Seeds.** Biomes feed population, so an edited set changes what a seed generates, as an edited goods set does.

### Köppen classification

A standard, a layer and an input of the biomes; not data.

- **Derived.** A pure function takes the twelve monthly temperatures and precipitations of a cell and returns one of the 30 Köppen–Geiger classes by table 1 of Beck et al. (2023), the definitions of Peel et al. (2007) with every boundary settled: arid classes are told first, summer is the warmer half of the year, a place dry in both halves is dry in the one with less rain, and a warmest month of exactly 10 °C is polar. The classes keep the order and the colours of Beck's maps. It is also the yardstick for R1. A test holds it to real stations.
- **Not the user's.** Neither the classes nor their thresholds, names or colours can be edited. What the user changes is the biome a class gives.
- **A layer.** `koppen`, "Köppen" in the Layers tab, right before Biomes, with its own preset, "Climate: Köppen classes". It fills the land in the standard colours of the Köppen–Geiger map and is clipped by water, so it ends at the coastline; the clip is its one style choice besides opacity and filter. The cell tooltip names the class by its code and usual name, "Csa, hot-summer Mediterranean". Classes are computed per packed land cell when they are drawn and dropped when the layer is turned off. They describe the whole year, so the date does not change them.
- **An overview.** Tools → Köppen opens the Köppen Classes Overview: the 30 classes of the standard, each with its land cells, area and population on the Map, sortable, with nothing to edit. Hovering a line outlines the class on the layer, and hovering the map marks its line. Its buttons toggle the legend, which lists the classes the Map has and is not shown until asked for, switch the values to percentages, open the layer's style and save the table as CSV. A line links to the article about its climate.
- **View only.** Turning the layer on changes nothing in the Map.

### Migration

Old files are converted in `auto-update.ts` only, and only in shape:

- `temp`, `prec` and `pack.cells.biome` are left as saved. Nothing is regenerated on load.
- The saved biomes move from the biomes record to `options.map.biomes` with their ids, custom biomes included, and the generated ones gain their default rules. Their cells were made by the old scheme and keep their biomes until the user re-defines them.
- The six wind directions become six prevailing winds at 75°, 45°, 15°, −15°, −45° and −75° with the same angles.
- The calendar gains 15 July as its day.
- The monsoons and gyres start as `null`, the model's own; the anomalies as an empty list.

What follows for an older Map:

- **The first rerun replaces its climate.** A change of any climate input or a heightmap edit reruns the climate, as it does today, and from then on the Map has the new model's temperature and precipitation, with the rivers and biomes that follow from them. This is the regeneration D1 speaks of. Until then "removing an input gives back the climate there was" does not hold: the climate there was came from the old model.
- **The browser's stored options.** New keys are filled from the defaults at boot. A stored list of six directions is upgraded by the schema itself (`upgradeWinds`), the conversion old files get: left to fail, it would cost the browser every set it keeps in `options.map`.

### Docs

`generation-pipeline.md`, `data-model.md` (which also lists `temp` as `Uint8Array`), `configuration.md` (biomes join the definition sets), the glossary, the wiki pages on climate, layers and biomes, the Assistant's context, and the changelog note about seeds.

### Phases of work

The phases only group the work. Nothing is released until all are done, none has to be complete before another starts, and the order below is the one that lets each result be looked at as early as possible.

1. **Winds.** The raster, dates, baseline temperature, the wind field; the `winds` layer with its animation. Until phase 6 the model reads today's six directions as six prevailing winds, so the old generator and the old control keep working beside it.
2. **Currents.** The stream function and sea temperature; the `currents` layer.
3. **Temperature and precipitation.** Air temperature, precipitation and the baseline; the Köppen function; `Climate` in place of the old generators; calibration.
4. **Biomes.** The biome set in `options.map.biomes`, the rules and their dialog in the Biomes Editor.
5. **Dates and Köppen.** The day in Lore, the annual or date mode of the layers, the burg climate graph; the Köppen layer and the climate presets.
6. **Climate Editor.** The World Configurator becomes it: the prevailing winds list, its roll and its section, the sections and Map handles of monsoons, gyres and anomalies.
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
| D6 | Biomes | Rules give land its biome, and by default they follow the Köppen class; the matrix of temperature against moisture is gone, as it disagreed with Köppen on a third of the land. Biomes and rules are a definition set: kept across Maps, reset only on request. Köppen is a standard the user cannot edit, shown in a layer of its own, derived and never stored. Biomes stay the data other modules read. |
| D7 | Control | The climate is a pure function of editable inputs: the same inputs always give the same result, and nothing edits the result. Each input drives one thing: prevailing winds and monsoons the winds, gyres the currents, anomalies the temperature and precipitation. The data stays minimal. |
| D8 | Editors and layers | The World Configurator split into a World Editor for the Map's size and place on the globe and a Climate Editor for every other input of the climate (2026-12-14). Separate layers (Temperature, Precipitation, Winds, Currents) with a layers preset for each, not one layer with sublayers. The date is set in the Lore Editor only. Temperature, Precipitation and Winds show the year, the current date or any month by one app option, `options.app.climate.mode`, so that a month can be looked at without changing the Map's date (2026-12-15). The Biomes Editor and the Biomes layer stay apart. |
| D9 | Variety | A source of variety at each scale: planet, continent, relief. Everything in true scale, belts broken into cells, storms mixing moisture, and each new Map's winds rolled gently around Earth's, further on smaller Maps. Realistic first: nothing is added that a real region would not have. |

## Testing Decisions

Tests check physics on small hand-made rasters, never a pinned Map.

The model:

- **Winds.** On open sea with the default winds the wind blows from the east at 15° and from the west at 45°, in both hemispheres. A hot continent in July draws wind inland. A range as high as the heights go stops the wind, a lower one lets more over, and far behind the range the wind is back. A single prevailing wind gives the same flow at every latitude; two opposed ones give calm halfway between them.
- **Wind force.** On open sea it is calm at 30° and near a gale at 47° in winter, and much less so on a planet with warm poles. A warm sea raises hurricanes off the equator alone, a gulf raises none, and none reaches deep inland.
- **Currents.** In a closed northern basin the subtropical gyre turns clockwise and is fastest on the western side. No current crosses a coast; the flow has no sources or sinks.
- **Heat.** In a northern basin the western side is warmer than the eastern at 30°, inside the subtropical gyre, and colder at 55°, inside the subpolar one. The coast a current comes north along is warmer for it by over 1 °C, and the coast it goes south along colder. Under the trade winds the eastern side of a sea is colder than the western. Deep inland the year is colder than the sea's at 60° and hotter at 25°, and at 60° the coast the wind comes ashore on is milder than the coast it leaves.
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
- **Monsoons.** Around one in its summer the wind turns counter-clockwise north of the equator and clockwise south of it, and blows inwards; in its winter the reverse. Beyond its reach the winds are unchanged. A monsoon over land that lies north of a sea in the trade winds turns the July wind onto the coast and more than doubles its July rain; in January the wind blows off the land and the coast is dry. The model places one over the hot south of a large land and none beyond 45°.
- **What the model places.** On a whole world of sea no gyre is wider than 80° and there are more than eight; a Map of 20° of latitude has one to three, each over a third of the Map tall, with its middle on the Map.
- **Gyres.** A positive gyre turns clockwise and a negative one the other way. Far beyond its reach to the east the current fades. Beside a coast the flow still has no sources or sinks and crosses no coast. On land it changes nothing. A gyre of strength 100 that fills a sea 24° wide warms the coast it runs to the pole along by 6 to 16 °C, in the tropics as in the middle latitudes, and one of strength 50 by a quarter to three quarters of that.
- **Anomalies.** At the centre of a 5 °C anomaly a cell is 5 °C warmer in every month, beyond its reach nothing changes, and the winds are the same everywhere. A precipitation anomaly never takes a cell below zero.
- **Persistence.** All inputs survive `Climate.generate()`, a save and a load and a heightmap edit; a resample moves the placed ones with the Map; a new Map starts without the placed ones.
- **The model's own.** Handed back as the user's lists they give the same climate. A changed list is the user's until restored, and restoring gives back the climate there was.

The data:

- **Biome set.** The default rules give every Köppen class a biome. A cell takes the biome of the rule that asks the most of those it meets, the later one of equals. A renamed biome, a custom biome and edited rules are all there after a regeneration and gone after `Biomes.restore()`. A removed biome takes no rules. Land takes a land biome and water a biome of the `water` type; a cell no rule claims takes the first biome of its kind.
- **Köppen.** Real stations get their published class, the worked example of Peel et al. included.
- **Earth's classes.** `tests/fixtures/earth-koppen.txt` holds Earth's Köppen classes of 1991–2020 on a 2° grid, 17 KB of text made from the maps of Beck et al. (2023). No test reads it; `earth-koppen.scenarios.test.ts` does.
- **Migration.** An old file loads with its `temp`, `prec` and cell biomes byte for byte, its biomes in `options.map.biomes` under the same ids, the default rules, six prevailing winds at the old angles, and 15 July as its day.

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
- New default biomes; editable Köppen classes; rule conditions beyond class, height, temperature and precipitation, such as rivers or the coast.
- Sea routes, sailing speed or trade that follow winds and currents.
- Battle weather by season.
- Painting any result of the model: temperature, precipitation, winds and currents change through inputs only. Biomes can still be painted.
- A wind or a current drawn as an arrow or a path: a monsoon or a gyre gives one.
- Inputs shaped as an area, and inputs for one season only.

## Implementation notes

Where the build departs from the text above, and what the required investigations found.

**Departures**

- **Precipitation.** The step grew beyond advection and uplift: storms mix moisture with the mean of the region around a sample, converging winds rain and diverging ones dry, warm humid land gets convective rain, land gives back part of its rain, the rain of rising air too, up to what it can evaporate, and dry air rains less than its share (the square of its humidity). Wind climbing terrain rains more and descending air less; the terrain is smoothed over 1.5° and the climb is capped, because the raw slope made the result depend on the raster's resolution. The constants are in `parameters.ts`.
- **Stored precipitation** is rounded down, so land under 100 mm a year is stored as 0 and reads as desert.
- **Climate Editor.** Folding sections under a temperature globe in place of one table; a kind is shown on the Map while its section is open, with no separate Show switch. The Map's date is not shown; a month slider previews any month without changing it.
- **Winds control.** A wind set by hand is pinned for the next Map, as the other inputs of the dialog are; "Restore winds" unpins.
- **Köppen display and the Biomes Editor.** The editor shows the Map's own biomes: the Köppen display is put aside while it is open and comes back when it closes.
- **Assistant.** It can use `Lore.setDay`, `Biomes.setRules`, `Biomes.restoreRules`, `Biomes.define` and, of the climate inputs, `Climate.setTemperature`, `setPrecipitation`, `setWinds`, `restoreWinds` and `setAnomalies`. A proposal runs `updateClimate` on its draft after them, so the card shows what happens to rivers and biomes and Undo restores it. `setMonsoons` and `setGyres` stay on the console (`FMG.Climate`): a list given by hand stops the model placing its own.
- **Strings.** Köppen class names stay English in every language.
- **Temperature layer.** Bands of colour between isotherms, as on a weather map. The isotherms stand at round numbers of the unit shown (every 1, 2, 5, 10 or 20, the smallest step that leaves at most nine bands), so a label reads 60°F and not 59°F. A temperature has the same colour on every Map, from purple and blue through green and yellow to red. The whole degrees of the cells are smoothed over a cell and a half and contoured, so the lines are curves and an isotherm is never lost where the temperature jumps over it at a coast. No band lies over another, so the layer's opacity is the opacity of every band: the presets give it 0.6, and an older Map's is doubled on load. Labels sit on their lines, some 450 px apart and never closer than 45 px to another, and lines are not drawn along the edge of the Map.
- **Currents carry, they do not multiply.** Water keeps what it came with for 100° at speed 1 and for half of that at half the speed, less under a strong sun; the surface moves with a quarter of the wind. A rule that let a slow current forget by the square of its speed kept the warmth in the western stream and brought the far coast next to none: Ireland half a degree. A version that multiplied the difference between latitudes (4 and then 8 times, capped at 9 and then 20 °C) was louder and made no sense: on a Map of 20° of latitude two fifths of the sea was warmer or colder than any latitude of the Map, a sea of 30 °C beside one of -18 °C. The loudness the user asks for has to come from how far and how fast the water travels, never from a factor on the result.
- **A gyre's strength is its heat.** Carrying alone left a gyre of strength 100 worth 2 °C on a tropical coast, where the latitudes it spans differ by as little, and the strength hardly mattered past 30: the water already kept all it came with. The user asked for about 10 °C at 100. So a gyre heats what it carries by its strength, over its own height, and its size and latitude no longer decide it: on a sea 24° wide a gyre of 100 warms the coast by about 9 °C at 15° of latitude and by about 10 °C at 45°, one of 50 by about half, one of 25 by a quarter. The gyres the model places were lowered from about 75 to about 45 with it, which keeps Earth and the reference Maps where they were and no generated sea beyond the latitudes of its Map. The coast now takes the warmth of the sea within 5°, not of the nearest sample: the water right at a coast hardly moves, and a current a few degrees out did nothing to the land.
- **What each input changes** is printed by the review harness (`climate.scenarios.test.ts`): the land's temperature and rain without the gyres, without the monsoons, with the winds turned round, and under a monsoon and a gyre placed at `AT`.

**Investigations**

- **R1, Earth.** On the `world`, `europe` and `us-mainland` templates the dry and wet sides come out where expected (a dry interior and wet west coast in the US, Europe wetter in the west than the east). Land within 15° of the equator is too wet at its wettest: the top percent passes 8000 mm a year. High ground reads colder than Earth's, as before: FMG heights are taller than the real ones.
- **R3, cost.** In the browser the chain takes about 36 ms on a 10 000-cell Map (ceiling 150 ms) and the coarse run about 11 ms (ceiling 30 ms). The first run after the page loads takes about 95 ms and 30 ms: the browser is still compiling the code. That is why each sweep runs a row at a time in a small function, which the browser compiles far sooner than one long loop.
- **R4, calibration.** The defaults are set against Earth: an equator of 27 °C, a north pole of -20 °C and a south pole of -25 °C at sea level, rolled a little for each new Map. `earth.scenarios.test.ts` solves a plain Earth, two straight-edged continents with an Atlantic between them, and compares twenty real places. The year was 4.2 °C off the real on average (root mean square), the coldest month 6.8 °C and the warmest 4.4 °C; before the defaults were set against Earth it was 5.7, 10.2 and 5.3 °C. Ireland has 11.1 °C a year, 4.2 °C in the coldest month and 18.0 °C in the warmest, against a real 10, 5.5 and 15.5 °C, and 6 °C of it is the currents'. Gyres of strength 50 fit Earth a little better, but the user found the currents of most Maps too weak at two to three degrees on land; at 75 the gyres of a generated world move its coasts by about 5 °C, and the real Maps keep their classes within a point. The user then asked for currents to reach deeper inland and for every coast to feel its sea whatever the wind. Before that, the sea's warmth faded within some 10° inland: the storms traded a gyre's warm side for its cold one and the wind carried it only 60° at full speed, about 15° at the speed of wind over land. With the 2° coastal strip, 30° of fading and 200° of carrying, land 5 to 20° inland on `north-america` takes 1.3 to 1.7 °C from the gyres on average (was 0.7 to 0.9) and 42% of its land changes by a degree or more (was 32%); Earth's year is 4.6 °C off the real, its coldest month 6.7 and its warmest 5.1 °C: winters fit better, while the east coasts of the middle latitudes, already too warm, get hotter summers. On rasters of 3° and 1.8° per sample the land inland differs by half a degree at most; the sea beside a western boundary current differs more, because a coarse raster widens the current. The eastern side of the Atlantic is 6 to 10 °C warmer than its latitude at 50° to 60°N and 4 to 6 °C colder at 10° to 30°; the western side 9 °C warmer at 40°N. What is still off: the east coasts of the middle latitudes have winters 4 to 12 °C too warm (Vladivostok, Shanghai) and the land between a west coast and the deep interior has them too cold (Warsaw by 9 °C); west coasts in the westerlies have about twice Earth's rain, and the far north several times its. Monsoons: on the plain Earth a coast like India's has about 1200 mm a year, nearly all of it in July, against 500 mm without its monsoon, and the wind over it turns with the season; the rain fades to 150–350 mm some 10° inland, where India has 800 mm. The Sahel, northern Australia and the south of Africa get their wet summer and dry winter. On a generated Map of two continents between 49°N and 49°S the seven monsoons the model places halve the hot desert. On the `world` template they take deserts and steppes from 20% of the land samples to 16%; the middle of Africa is still dry there: the template's highlands shut out the sea to the east, and no monsoon reaches the equator, where the Congo has its rain from the west. With lows of 30° of reach the monsoons dried the Amazon and the Congo, which is why they stop at 20° north and south; east and west they run to 40°, which left Earth as it was (root mean square 3.9, 6.7 and 4.1 °C) and took the `world` template from twenty monsoons to six with its classes within two points of where they were. The `world` template at 100% has 1020 mm mean precipitation on land. Its gyres move 30% of its sea by 2 °C or more, between -11 and +8 °C; they change 9% of its land by a degree or more. A high of 12° at strength 100 leaves the land under it about half its rain and a low gives it about 1.5 times as much. Turning every wind round changes three fifths of the land by a degree or more and the rain of four fifths of it by a quarter. The harness prints how much of the sea stands beyond what any latitude of the Map has: it must stay near nothing.
- **R4, real coasts.** The plain Earth hides what real coasts show, so the model was then set against Earth's own outline and 93 cities, and checked on the plain Earth and on 33 generated Maps. Root mean square off the real, before and after:

  | | Before | After |
  |---|---|---|
  | 93 cities: year, January, July, °C | 5.3, 6.5, 5.5 | 4.2, 5.1, 4.5 |
  | Plain Earth: year, coldest, warmest, °C | 4.6, 6.8, 5.2 | 4.4, 5.2, 5.5 |
  | Cities in their Köppen class, in their group | 23, 61 | 38, 63 |
  | Mean rain on land and at sea, mm (Earth 800, 1100) | 1174, 1804 | 765, 966 |
  | Dry-summer land, Earth 2.7% | 0.5% | 3.8% |
  | Dry-summer land of the generated Maps | 0.5% | 7.6% |
  | Arid land of generated whole worlds, mean | 50% | 47% |

  Maps at 100% are drier for it: over 16 generated Maps of eight templates the mean rain on land went from about 1270 to 850 mm and the rivers from 273 to 211, with 11% fewer people; tropical forests and grassland took over from temperate forests and wetland.

  Still off: the subtropical sea is some 5 °C too cold; Shanghai, Vladivostok and Tokyo have winters 8 to 15 °C too warm; the shores of the Mediterranean are too cool and too wet in summer; India and East Asia lack most of their monsoon rain, while Arabia gets one; hot deserts cover 8% of the land against 14%. Moving the storms further in summer dries the Mediterranean but also the east coasts, which the model does not tell apart. The city normals were entered from memory and are approximate.
- **R4, Earth's classes.** `earth-koppen.scenarios.test.ts` solves Earth's real coasts from 80°N to 60°S without relief and sets the class of every land sample against the real one of 1991–2020 (Beck et al., 2023). At the defaults the model gives the right group on 68% of the land and the right class on 35%. Shares of the land in %, Earth's and the model's, and how much of Earth's the model gets right:

  | | Earth | Model | Right |
  |---|---|---|---|
  | A, tropical | 23.3 | 29.4 | 89 |
  | B, arid | 30.6 | 32.3 | 64 |
  | C, temperate | 13.0 | 7.7 | 34 |
  | D, cold | 26.6 | 22.3 | 73 |
  | E, polar | 6.5 | 8.4 | 62 |

  The picture it prints shows where: the Sahel and southern Africa come out tropical where they are arid; India, Indochina and the south of China arid or tropical where they are temperate with a dry winter (Cwa, 3% of the land, none in the model); the east of the United States and of China cold where it is humid subtropical (Cfa, 4.7% against 0.7%); the west of Europe cold in places. Without relief Tibet, the Andes and the Rockies are missing, so the high cold and arid lands are out of its reach.

  Earth's land by class for 1991–2020, Antarctica left out, in %: BWh 15.8, Aw 13.3, Dfc 10.9, Dfb 7.4, BSh 6.2, Af 5.5, ET 5.4, BSk 5.4, Cfa 4.7, BWk 3.8, Am 3.7, Cwa 3.0, Cfb 2.4, Dwc 2.0, Dfa 1.7, Csa 1.3, EF 1.2, Dwb 1.2, Dsc 1.1, Cwb 1.1, and under 1 each for the other ten; Antarctica alone adds 8% of all land as EF.
- **R4, the precipitation roll.** 24 generated Maps of twelve templates at each level, shares in % of the land:

  | | Old model, 100% | 100% | 150% | 175% | 200% | 250% |
  |---|---|---|---|---|---|---|
  | Mean rain on land, mm | 1620 | 972 | 1483 | 1738 | 1994 | 2505 |
  | Effective biomes | 6.7 | 7.1 | 7.1 | 6.8 | 6.6 | 6.1 |
  | Rivers | 152 | 115 | 165 | 186 | 202 | 233 |
  | Grassland | 16 | 18 | 12 | 10 | 9 | 7 |
  | Hot desert | 2.5 | 5.4 | 2.9 | 2.2 | 1.7 | 1.1 |
  | Wetland | 20 | 11 | 23 | 26 | 30 | 35 |

  Past 200% wetland takes over, so the roll is centred at 170%. These are with the old wetland rule, above a moisture of 40 near the coast and 24 off it. At 170% it made 26% of the land wetland, so the rule went up to 50 and 32: 18% wetland, with most of the rest becoming tropical rainforest, and the effective biomes went from 6.9 to 7.1.
- **R5, the look.** A canvas per layer at DPR 2 holds 30 frames a second with up to 12 000 particles; the frame cost was not measured on an integrated GPU.
- **R6, variety.** Measured as effective biomes of the matrix on generated Maps, whole worlds have 6.4 (6.8 with the old model) and partial Maps 5.9 (6.3). The new model is not more varied by this measure; its variety is in where things are: wet and dry coasts, rain shadows, dry interiors. The aim of more variety on partial Maps is open.

## Further Notes

- Once winds and currents are data, sea routes that favour them, windmills as a good and battle weather by date become small follow-ups.
- A smooth colour field for the Temperature layer (sea temperature under the current trails) is the other half of the NASA look. It fits the first GPU pass of Canvas Layers better than an SVG layer.
- Sources: Stommel (1948) for the gyre model; Beck et al. (2023, Scientific Data 10, 724; maps at gloh2o.org/koppen, CC BY 4.0) for the Köppen definitions, colours and Earth's classes, after Peel, Finlayson and McMahon (2007); Beccario's earth.nullschool.net and Agafonkin's webgl-wind for the particle technique.
```
