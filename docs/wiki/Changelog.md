_The current stable version is available [here](https://azgaar.github.io/Fantasy-Map-Generator)._

Notable user-facing changes to the project should be documented in this file. The purpose of a changelog entry is to document only the noteworthy difference and communicate it clearly to end users. Keep the updates very short (oneliners) and simple.

Compatible `.gz` and `.map` files from `v0.70.0` onward are checked and auto-updated when loaded. Maps older than `v0.70.0` are considered ancient and require the matching old Generator version. To use an old version click on a link to download an archive. Unzip all files and [run the Tool locally](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Run-FMG-locally).

For older maps use the [old version](https://azgaar.github.io/Fantasy-Map-Generator-old).

Check out [Dev board](https://github.com/users/Azgaar/projects/3/views/1?sumFields=&hideItemsCount=true) to see what is planned.

# Current version

Current version of the Fantasy Map Generator is the latest `master` branch. You can download it here: https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/heads/master.zip. Also see [the wiki](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Q&A#can-i-use-the-generator-offline).

**Unreleased**

- Choose a preview style per burg group for Settlemaker, Watabou City and Watabou Village
- Culture-specific population scaling factor, applied for rural and urban populations

**[1.165.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.165.0) - 2026-12-31**:

- Tectonics: heightmap source that builds heightmap from drifting plates
- Labels, Emblems and Trade animation: rendered on the GPU for faster zoom and pan
- State halo: faster rendering, enabled by default
- 3D view: faster labels rendering
- 3D view: borders, rivers and routes improvement
- Compass: customizable wind rose
- Layer: tectonic plates with their borders and drift
- Plates Editor: move and turn the plates of a map to reshape its land
- Volcanoes, hot springs, faults, earthquakes and tsunamis follow tectonic plates
- Export to Obsidian: the map pane with map data working in FMG Obsidian plugin
- Submap and Transform: draw a box around the area to select
- River generator: rivers no longer stop inland in depressions
- River generator: fewer rivers on new maps
- Settlemaker carries Köppen climate class and biome separately
- Autosave reconnects if the browser closes the connection

**[1.164.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.164.0) - 2026-12-26**:

- Faster zoom: relief, ocean, icons and markers are drawn on the GPU
- Smaller files: .map doesn't contain rendered map anymore
- Frame layer: a decorative border around the map
- Fifteen new style presets
- Biome rules can ask for land by an ocean, a lake or a river
- Goods: distribution and multipliers can be set by biome again
- Notes: links can open Obsidian notes
- Data Charts: Köppen climate classes
- Exportable Atlas page for states, provinces and burgs
- State budget: expenses and balance are estimated as you edit
- Control points and other editing handles grow with zoom, set in the Style tab
- Burg preview: Settlemaker by _[barrulus](https://github.com/barrulus)_, now default for burg preview
- Burg preview: Magna Urbis by _[dunkean](https://github.com/dunkean)_
- Burg preview: fixed Watabou's cities size preview
- Fixed a crash on maps with overlapping coastal points
- Fixed origins editing in the culture and religion trees

**[1.163.2](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.163.2) - 2026-12-21**:

- Coastline Editor: choose the curve, including straight lines
- Assistant: a reasoning model's thoughts show while it works and stay folded above its answer, kept out of the answer itself
- Cell Details: exact X/Y, Ctrl/Cmd + click to pin a point and copy its coordinates
- Export to JSON: Köppen climate class of land cells, monthly temperature and precipitation
- Relief icons: much faster zoom on maps with rivers

**[1.163.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.163.0) - 2026-12-19**:

- Climate rework: winds, currents, temperature and precipitation change with the seasons
- Climate Editor: prevailing winds, monsoons, ocean gyres and anomalies
- World Editor replaces the World Configurator
- Biomes follow the Köppen climate by editable rules
- Layers: Winds and Currents, animated or as static arrows
- Layers: Temperature redesign
- Layer: Köppen climate classes
- Winds: force on the Beaufort scale
- Zones: storms, droughts, floods and other disasters strike where the climate allows
- Style: show temperature, precipitation and winds for the year or any month
- Style: Precipitation can be drawn as a color fill
- Goods, military unit limits and burg groups follow Köppen classes, not biomes
- Azgaar Assistant can change climate
- Lore Editor: day of the year
- Data Charts: sort grouped segments along the x-axis by value, name, or natural order

**[1.162.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.162.0) - 2026-12-12**:

- Tooltips redesign
- State Editor
- Chronicle: events can be set ongoing or ended by hand
- Color picker: multi-color hatchings
- Zones Editor: mark a zone as impassable so routes go around it
- Grid: tile numbers for hex and square grids
- Startup message improvement and UI tour rework

**[1.161.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.161.0) - 2026-12-03**:

- Heightmap Editor: Move tool
- Transform Tool: ability to change map size
- River generator: depression fill performance improvement
- Generator: faster routes, icebergs and culture placement on big maps
- Burgs: towns keep their distance from each other, not only from capitals
- Precipitation: no wet stripe along the map edge
- Routes: roads prefer lowlands to low hills; fewer split routes
- Religions: every cult and organized religion spreads beyond its center
- Cultures: rare cultures stay rare when many are generated; kept cultures keep their origins on regeneration
- Rebels: rise anywhere along the border, not at its north-western end
- Generator: much faster lake placement on big maps
- Coastline: correct distance to the coast for all land cells
- Precipitation: the wettest cells no longer turn dry at high precipitation
- Routes: named after burgs along the way, not only at the ends
- Population: regeneration sizes burgs the same way as a new map
- Generator: faster rivers, lakes and provinces on big maps; faster adding and moving of burgs
- Burgs: an icebound island gets a port if it would have none
- Markers: the same seed gives the same markers within a session
- States: recalculation keeps the provinces of locked states; regenerated capitals stay apart
- Provinces: ratio 0 makes no provinces
- Religions: organized religions grow from the folk religion of kin cultures
- Cultures: an added culture does not repeat one already on the map
- Cultures: culture names generation fix
- Burgs: towns settle along rivers and coasts

**[1.160.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.160.0) - 2026-11-30**:

- Names: built of meaning, such as Blackwater or Raven's Rest
- Names: 37 new namesbases with cultures of their own
- Namesbases Overview: all namesbases and cultures that use them
- Editors: see what a name means and how other namesbases render it
- Namesbase Editor: edit names, lexicon, patterns and sound rules, with live examples
- Namesbase Editor: JSON download and upload; older TXT still loads

**[1.159.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.159.0) - 2026-11-23**:

- Battle Simulator: animated battles on the map's ground, fought by battalions led by generals
- Battle Simulator: tactics, field works, sieges, landings, weather, day and night
- Battle Simulator: orders to battalions or a whole side, before and during the battle
- Battle Simulator: export a battle as GIF, animated SVG or battle report
- Chronicle: the map's history of wars, battles, alliances and vassalages, replaces Relations history
- Chronicle: rewatch battles
- Military units: attack, defense, speed, range and morale parameters
- Military units editor: sortable table with optional columns
- Goods Editor: deposit distribution function UX improvement
- Goods Editor: control deposit by min/max population
- Goods Editor: control deposit clustering

**[1.158.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.158.0) - 2026-11-12**:

- Autosafe slots
- Style: zoom size option for labels, markers and burg icons
- Economy: tariffs and embargoes follow the burg's state
- Economy: optional deposit yield multiplier
- Economy: download the economy overview as CSV
- Military: recalculate forces of a single state
- Military: unit changes update troops without regenerating regiments
- Limitation Picker: sort items alphabetically

**[1.157.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.157.0) - 2026-11-09**:

- Development: technology level of every cell
- Zones and markers driven by the economy
- Economy: prices follow demand and supply
- Economy: most developed burgs trade first
- Economy: prosperity of burgs, provinces and states
- Economy: state budgets, corruption and stability
- Economy: state and province overview
- Economy: army strength depends on upkeep
- Goods: your goods carry over to new maps
- Trade: traffic sublayer
- Military: regiments moved to frontlines
- Rivers: tributaries bend gently into the downstream flow
- River style groups: regular, frozen, dry, lava and custom
- Emblems: Armoria pictures in older maps become COAs where possible
- The tour button on the map is removed: start the tour from the update window or the About tab
- Update window: the latest releases info; F1 opens it again
- Image Converter: fit, zoom and move the image before converting it
- Measurers, regiment controls and editing handles keep their size on zoom
- Heightmap: contours are spaced in round height units
- Heightmap: elevation labels
- Trade animation follows edited and custom routes
- Hovering a cut value shows its text in the tooltip
- Editors: cut too long column names
- Options: the interface size slider no longer jumps while dragged
- Military units: the limit picker stays on screen with long lists

# Releases

**[1.156.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.156.0) - 2026-10-25**:

- Migration: folders are reworked
- Migration: libraries are loaded from NPM
- Migration: jQuery is no longer used
- Loading draws the map from its data; the stored SVG is read only to update older maps
- Legend boxes are saved as map data

**[1.155.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.155.0) - 2026-10-23**:

- Interface translation: 29 languages besides English
- The Google Translate widget removed
- Map context menu
- Options: Advanced options dialog
- Advanced options: configurable map lattice
- Trade tariffs and embargoes
- View-only mode for saved maps
- Free-text tags for states and other entities
- CSV upload for most entities
- Color picker rework
- Regenerate provinces for selected states
- Heightmap Risk mode: map restoration algorithm rework
- Rivers: lock a river to keep it through regeneration
- Submap and Transform fixes,
- Save to machine creates a new file each time
- Population layer: Shading land by population density by _[inviktos](https://github.com/inviktos)_
- Altitude legend: heightmap colors by _[Avengium](https://github.com/Avengium)_
- Rulers style: line and dash colors and a toggle to hide the measured values by _[Avengium](https://github.com/Avengium)_
- Confirmations: Enter to confirm; Shift+Click on the button to act immediately without the confirmation dialog
- Labels style: underlined parameter in label style editor
- Cells layer: optionally render cell indexes with their own style (color, halo, font, size, shift, clip), and show cell/grid IDs in map tooltip
- Travel Builder: directional arrow markers on journey paths and per-segment notes editable in Notes Editor
- Paint editor: lock elements from being painted over
- Military forces: hide/show individual regiments and toggle to show regiment names below units
- Population layer: adjustable 3D bar height multiplier
- Journey arrows and per-segment notes
- Enter or Shift+Click to delete
- Underlined labels
- Cell id display

**[1.154.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.154.0) - 2026-10-05**:

- Azgaar Assistant can read map data and propose changes when your own AI key is provided
- Icons: unified icon picker and uploader for goods, markers, regiments, burgs and emblems
- Style: the Style tab is reworked
- Atlas preset reworked
- Relief: any icon can be a relief icon
- Relief: new relief icons pack
- Biome editor: editable relief icon pools
- Emblems: live updates on edit in Armoria
- Saving: choose the map file destination by _[spencerpruitt](https://github.com/spencerpruitt)_
- States Editor: merged states can be kept as provinces by _[barrulus](https://github.com/barrulus)_
- Diplomacy Overview: set relations on map click by _[WebHead89](https://github.com/WebHead89)_

**[1.153.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.153.0) - 2026-09-16**:

- Omnibar: global map search, press Space to open [1.153.0]
- Style presets: Ink, Cinderwood and Frostbite [1.153.0]
- Heightmap: hachures alongside contour lines [1.153.0]
- Ocean: coastal waves and coastal bands [1.153.0]
- Lakes: shore ripples [1.153.0]
- Labels: font weight, font style and text transform settings [1.153.0]
- Burg icons: Illustrated set; port icons pick a symbol [1.153.0]
- Performance: a preset on the Options tab and a settings dialog [1.153.0]
- Geographical Features Overview [1.153.0]
- Coastline Editor: customizable per feature [1.153.0]
- Wrap Tool: reshape cells with a brush [1.153.0]
- Dialogs: titlebar button to restore the default position, columns and sorting [1.153.0]
- Coastlines: local roughness instead of global [1.153.0]
- Heightmap Editor: "Show drainage" overlay [1.153.0]
- Features: generated names for islands and oceans; lake subtype and rendering group are independent
- Relief icons: Illustrated set; new Cinzel, Iceberg and Snowburst One fonts
- Overview tables: cascading sorting keeps earlier column sorts as tie-breakers
- Production: manufacturing chains use available stock before budgeting workers for missing ingredients
- Burg icons and anchors: restore missing style groups so edited sizes survive saving and loading
- Diplomacy: regenerating relations no longer fails when a state has been removed
- Legends: empty legends no longer redraw as an "undefined" row
- Fog of war: the cover spans the full map, including areas outside the viewport
- Memory: closing editors releases their listeners, detached elements and retained map references

**[1.152.1](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.152.1) - 2026-09-11**:

- Legend boxes for States, Cultures, Religions, Biomes and Zones can be shown at the same time by _[esullivan9](https://github.com/esullivan9)_
- Diplomacy: click states on the map to select relation targets
- States and Provinces: state creation and province recolouring refresh
- Goods editor: Show all respects the tag filter across pages

**[1.152.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.152.0.zip)**:

- Options full rework [1.152.0]
- Map name and era moved to the Set Lore dialog [1.152.0]
- Notes rework: notes as entities param [1.152.0]
- Preserve dialog positions between sessions [1.152.0]
- Ability to override a burg's treasury [1.152.0]
- Goods: moved to viewport renderer [1.152.0]
- Burg icons: moved to viewport renderer [1.152.0]
- Markers and markets: moved to viewport renderer [1.152.0]
- Rivers and Routes: moved to viewport renderer [1.152.0]
- Heightmap: option to render contour lines [1.152.0]
- Notes Editor: TinyMCE replaced with Quill 2 by _[barrulus](https://github.com/barrulus)_ [1.152.0]
- Help assistant: ask questions about FMG by _[barrulus](https://github.com/barrulus)_ [1.151.2]
- Annex states and provinces by clicking on the map by _[barrulus](https://github.com/barrulus)_ [1.151.2]
- Option to redraw labels, icons and relief only after a zoom by _[barrulus](https://github.com/barrulus)_ [1.151.2]
- Brushes stamp by distance travelled by _[barrulus](https://github.com/barrulus)_ [1.151.1]

**[1.150.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.150.0.zip) - 2026-09-05**:

- Journey Editor and new Journeys layer [1.150.0]
- Styles migration from DOM to global store by _[barrulus](https://github.com/barrulus)_ [1.150.0]
- Desktop App fixes [1.150.0]

**[1.149.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.149.0.zip) - 2026-08-27**:

- Desktop App support [1.149.0]
- SVG export fixes by _[barrulus](https://github.com/barrulus)_ [1.149.0]
- URL params to open specific layers or preset by _[AlistairHeus](https://github.com/AlistairHeus)_ [1.149.0]
- Generation Pipeline by _[StempunkDev](https://github.com/StempunkDev)_ [1.149.0]
- Emblems rendering optimization [1.148.0]
- Dialogs state preserved between sessions [1.148.0]
- Paint Area dialogs rework [1.147.0]
- Coastline Editor: manually moved vertices are preserved [1.146.0]
- Layers: unified registry, layer state saved with the map [1.144.0]
- Configurable table columns in the overview editors by _[barrulus](https://github.com/barrulus)_ [1.143.0]
- Relief icons: improved performance [1.142.0]
- Burg Editor: zoom and pan in the preview by _[barrulus](https://github.com/barrulus)_ [1.141.0]

**[1.140](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.140.zip) - 2026-06-12**:

- Label update [1.140.0]
- Overview editors: pagination for large datasets by _[barrulus](https://github.com/barrulus)_ [1.139.12]
- Reload prompt when the Generator is updated mid-session by _[barrulus](https://github.com/barrulus)_ [1.139.10]
- Party location marker with travel range rings by _[msuyar](https://github.com/msuyar)_ [1.139.7]
- Markers Overview: filter by state, culture and type by _[msuyar](https://github.com/msuyar)_ [1.139.4]
- Measurers Editor [1.138.0]
- Economy charts [1.125.0]

**[1.124](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.124.zip) - 2026-06-17**:

- Economy [1.124.0]

**[1.123](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.123.zip) - 2026-06-12**:

- Eroded Terrain and Satellite Texture [1.123.0]
- Adding UI Tour feature by _[JoeMcMahon87](https://github.com/JoeMcMahon87)_ [1.122.0]
- Province merging in the Provinces Editor [1.122.9]
- Elevation profile improvement [1.119.0]

**[1.119](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.119.zip) - 2026-04-27**:

- Jagged coastlines [1.118.0]
- Minimap [1.117.0]
- Heightmap “Fill” brush [1.116.0]
- Undo functionality to some Editors [1.116.0]
- Lakes layer: toggle and reorder lakes independently [1.114.6]
- Ice Layer Data Model by _[StempunkDev](https://github.com/StempunkDev)_
- Dropbox authentication fix
- Refactor: modules migrations by _[SheepFromHeaven](https://github.com/SheepFromHeaven)_

**[1.110](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.110.zip) - 2026-01-22**:

- Overview dialogs search
- Codebase migration to Vite by _[SheepFromHeaven](https://github.com/SheepFromHeaven)_

From now on the tool CANNOT be run without the build step and uses Typescript for some files.

**[1.109](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.109.zip) - 2026-01-09**:

- Burg Groups configuration and related logic [1.109.0]
- Significantly reduce amount of ocean ice generated [1.108.3]
- Ability to set custom image as Marker or Regiment icon (started by _[Issac411](https://github.com/Issac411)_) [1.107.00]
- Submap and Transform tools rework [1.106.00]
- AI Assistant Bot [1.105.00]
- Layers rendering major refactoring [1.104.00]
- Cell info: Geozone by _[Avengium](https://github.com/Avengium)_ [1.103.00]
- Grid overlay: new types by _[Avengium](https://github.com/Avengium)_ [1.102.00]
- Style: ability to set letter spacing by _[oriolowsky](https://github.com/oriolowsky)_ [1.101.00]
- Zones refactoring and data collection [1.100.00]
- AI text generation for notes [1.99.06]
- `slider-input` web component [1.99.05]
- New style preset - Dark Seas by _[deuzeksmckinna](https://github.com/deuzeksmckinna)_ [1.99.03]

**[1.99](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.99.zip) - 2024-08-15**:

- New routes generation algorithm [1.99.00]
- Routes overview tool [1.99.00]
- Configurable longitude [1.98.01]
- Auto-apply changes checkbox for World Configurator [1.98.00]
- Renamed windrose element [1.98.00]
- Village map preview [1.97.00]
- Ocean heightmap rendering [1.96.00]
- Scale bar styling [1.96.00]
- Vignette layer [1.95.00]
- Fit loaded maps to the current canvas size [1.94.00]
- Ability to define custom heightmap color scheme [1.93.12]
- Random encounter markers - integration with [Deorum](https://deorum.vercel.app) [1.93.04]
- Auto-load of the last saved map is back to optional [1.93.00]
- Save files compression (file extension is changed to `.gz`) by _[yldrefruz](https://github.com/yldrefruz)_ [1.93.00]
  <br>-> Rolled back in [1.93.02] due to the time the compression takes on big maps and limited browser support
- State Labels placement 'raycasting' algorithm [1.92.00]
- Emblems data model change and positioning fixes [1.91.00]
- Texture format change from base64 to url [1.90.02]

**[1.9](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.9.zip) - 2023-08-06**:

- North and South Poles temperature can be set independently by _[StempunkDev](https://github.com/StempunkDev)_
- More than 70 new heraldic charges by _[Blipz](https://github.com/Blipz)_
- Multi-color heraldic charges support by _[Blipz](https://github.com/Blipz)_
- New 3D scene options and improvements by _[yldrefruz](https://github.com/yldrefruz)_
- Type selection for marker placement by _[elad-haviv](https://github.com/elad-haviv)_
- Autosave [1.89.29]
- Google translation support
- Religions can be edited and redrawn like cultures
- Lock states, provinces, cultures, and religions from regeneration by _[Minivera](https://github.com/Minivera)_ [1.89.00]
- Heightmap brushes: linear edit option [1.88.00]
- Simplify style on 'optimizeSpeed' rendering [1.87.15]
- Levantine names base and culture changes [1.87.14]
- Data charts screen [1.87.00]
- Hierarchy tree UX improvement [1.86.06]
- Multi-parental cultures and religions hierarchy trees [1.86.00]
- Load from cloud: change format and order in dropdown [1.85.00]
- Adjective generation rules improvement [1.84.12]
- Heightmap selection screen [1.84.0]
- Dialogs optimization for mobile [1.84.0]
- New heightmap template - Fractious [1.83.0]
- Template Editor - mask and invert steps [1.83.0]
- Cultures editor - load script dynamically [1.82.2]
- States editor - load script dynamically [1.82.0]
- PWA Installation [1.81.1]
- 14 new fonts [1.81.0]
- Caching [1.81.0]

**[1.8](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.8.zip) - 2022-04-26**:

- Submap tool by _Goteguru_ [1.732]
- Resample tool by _Goteguru_ [1.732]
- Pre-defined heightmaps [1.732]
- Advanced notes editor [1.731]
- Zones editor: filter by type by _Avengium_ and _Azgaar_ [1.73]
- Color picker: new hatches by _Avengium_ and _evolvedexperiment_ [1.73]
- New style preset: Atlas by _LordGnome_ [1.722]
- New style preset: Cyberpunk by _Terraria Eyeball with Salt in it_ [1.721]
- Disallow local usage without server [1.721]
- Burg temperature graph by _Kerravitarr_ [1.72]
- 4 new textures [1.71]
- Province capture logic rework [1.71]
- Button to release all provinces [1.71]
- Limit military units by biome, state, culture and religion [1.71]

**[1.7](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.7.zip) - 2021-10-06**:

- New marker types
- New markers editor
- Markers overview screen
- Markers regeneration menu
- Burg editor update
- Theme color option
- Add font dialog
- Save to Dropbox via SDK

**[1.66](https://github.com/Azgaar/Fantasy-Map-Generator/archive/fe330ede3a27a2792766e7b53b0f5b72a8211b74.zip) - 2021-09-01**:

- Save and load .map files to Dropbox
- Ability to add control points on river edit
- New heightmap template: Taklamakan
- Option to not scale labels on zoom

**[1.65](https://github.com/Azgaar/Fantasy-Map-Generator/archive/ad1a8cf17edc89ffce45e7e8ff654520140edfb8.zip) - 2021-07-28**:

- Refactoring river rendering
- River data is now stored in object, not svg
- Keep river course on edit
- Ability to add river selecting its cells

**[1.64](https://github.com/Azgaar/Fantasy-Map-Generator/archive/6405b442a545fb47ca343772cf8bf1159781eb3d.zip) - 2021-07-10**:

- 3d labels in 3d view
- Refactoring states rendering
- State halo styling
- New styles: Light and Watercolor

**[1.63](https://github.com/Azgaar/Fantasy-Map-Generator/archive/05700cc338b43d575cdfa03dc368722918c7e89f.zip) - 2021-07-1**:

- Ability to style label shadow
- Save map as tiles

**[1.62](https://github.com/Azgaar/Fantasy-Map-Generator/archive/820cb22463b454882877f26a3b8a2a05eaac1aa5.zip) - 2021-06-09**:

- Rivers generation refactoring
- Lake handling for river generation change
- Creating lakes in deep depression areas
- Options to control lakes generation in Heightmap Edit

**[1.61](https://github.com/Azgaar/Fantasy-Map-Generator/archive/354830d4ec054122e262a13c0c8b5db59f0bffd7.zip) - 2021-03-06**:

- Ability to lock burgs from regeneration
- Polyline ruler
- Route ruler
- New ocean pattern: Kiwiroo

**[1.6](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.6.zip) - 2021-03-02**:

- River overview and River editor rework
- River generation code refactoring
- Rivers flux calculation
- Lake editor rework
- Lake type defined dynamically based on river system
- Lake flux, inlets and outlet tracked properly
- Lake evaporation calculated using simplified Penman formula: evaporation depends on surface, temperature and elevation
- Lake outlet rendered with starting width depending on flux
- Lake name generation

**[1.5](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.5.zip) - 2021-02-23**:

- State, province and burg Emblems generation
- Emblem editor integrated with Armoria
- Burg editor screen update
- Speak name functionality

**[1.4](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.4.zip) - 2020-06-21**:

- Battle simulation
- Ice layer and ice editor
- Route Elevation profile
- Image Converter enhancement
- Name generator improvement
- Fogging style change
- Improved integration with MFCG
- New lake style: Dry lake
- Bug fixes

**[1.3](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.3.zip) - 2020-04-01**:

- Military Forces generation
- Military Forces Overview
- Military Units Editor
- Regiments Editor
- Bug fixes

**[1.2](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.2.zip) - 2019-10-23**:

- 3d scene
- Globe view
- Save as JPEG
- Physical layer preset
- Diplomacy Editor enhancements
- Rivers Overview
- Bug fixes

**[1.1](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.1.zip) - 2019-09-28**:

- Color picker enhancement
- Religions Editor enhancement
- Map loading from URL
- Map quick save and quick load
- Data export in geojson format
- Error handling
- Religions tree
- Provinces, states and burgs graphs
- Culture presets
- Lake Editor
- Coastline Editor
- New Lake groups (types)

**[1.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.0.zip) - 2019-08-31**:

- Provinces and Provinces Editor
- Religions Layer and Religions Editor
- Full state names (state types)
- Multi-lined labels
- State relations (diplomacy)
- Custom layers (zones)
- Places of interest (auto-added markers)
- New color picker and hatching fill
- Legend boxes
- World Configurator presets
- Improved state labels placement
- Relief icons sets
- Fogging
- Custom layer presets
- Custom biomes
- State, province and burg COAs

**[0.9b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.9b.zip) - 2019-06-09**:

- Relief icons by Arzak Rubin
- Ability to re-generate Burgs
- Ability to re-generate States

**[0.8b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.8b.zip) - 2019-04-21**:

- 0.7a changes moved to production
- Bug fixes
- UI improvement

**[0.7a](https://github.com/Azgaar/Fantasy-Map-Generator-alpha/archive/v0.7-alpha.zip) - 2019-04-14**:

- World size and climate configuration
- Biomes layer and biomes editor
- Temperature and precipitation layers
- Reworked population model (now depends on biome)
- New states and cultures spread algorithm
- 15 new cultures
- Texture layer and ability to link a custom texture
- Seed history (to open previously generated maps)
- Optimization (faster generation and smoother edit experience)
- UI and usability changes
- Reworked hotkeys

**[0.61b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/707913f630a79a37e6f2a0c86cf311e929055bdb.zip) - 2018-11-18**:

- New Relief Icons editor
- Updated Relief Icons
- UI controls for Relief icons density and size
- 2 new cultures
- Remove selected element on "Delete" key press
- Changed cultures editor behavior
- Bug fixes

**[0.60b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.60-beta.zip) - 2018-09-23**:

- Map Markers
- Legend Editor (text notes)
- Curved Labels
- User-friendly overlay size display (e.g. "50 mi", not just "10")
- Bug fixes

**[0.59b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.59-beta.zip) - 2018-08-28**:

- Random seed support
- New heightmap templates
- Integration with Medieval Fantasy City Generator
- Relocate Burg option
- Dialogs style changes, optional transparency
- Ability to toggle Label groups separately
- Bug fixes

**[0.58b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.58-beta.zip) - 2018-07-28**:

- Cultures editor
- Namesbase editor
- Reworked lakes
- Options preservation
- New filters
- Non-island maps (wip)
- Bug fixes

**[0.57b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.57-beta.zip) - 2018-06-17**:

- Unified burg editor
- Relief icons editor
- New Options
- Bug fixes

**[0.56b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.56-beta.zip) - 2018-05-06**:

- Performance improvement
- Route editor
- Countries and River editors fixes
- Map saving and loading fixes
- New loading screen

**[0.55b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.55-beta.zip) - 2018-03-30**:

- Demo version is moved to azgaar.github.io
- Default map resolution is set to full-screen
- 'About' tab in Options with project description and links
- 'Share' buttons in 'About' tab
- 'The version is obsolete' message to display on gist version

**[0.54b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/70ab7efaa966b91670d218cc3659c865ff900bbc) - 2018-03-30**:

- Countries editor
- Burgs editor
- Scale editor
- Scale bar (depends on set scales, auto-rounded and auto-sized)
- Overlays: hex grid, square grid, wind rose
- Change population calculation logic
- Remember editors position
- River rendering method is simplified, now it works much faster

**[0.53b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/f217163cee6b662eddc20b7bab75296587008723) - 2018-03-07**:

- 'Graph size' option is usable now
- 'Add River' button (click to auto-add a new River)
- 'Paint Brushes' window is re-worked, Undo-Redo buttons added
- 'Perspective view' for Heightmap (looks weak, should I try real 3D?)
- Heightmap Templates improvement
- River Editor improvement
- 'Print Map' button
- Active zooming (resclale labels on zooming)
- Options randomization
- New modal windows
- Web-safe fonts added to default fonts list
- Save/load buttons are moved to option footer

**[0.52b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/187961af7c4373567cbb726436281a2bf12393dd) - 2018-02-26**:

- Image to Heightmap Converter
- Roll back to Heightmap option
- Rescale Dialog for Heightmap customization (draft)
- Edges connection bug fix (can still rarely occur)
- Version control for updates and save/load function
- Save/load function support for Firefox (direct Chrome dependency is removed)
- Downloaded .png resolution is increased from 960x540 to 1920x1080

**[0.51b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/77a6076e5a7c6788bc66b5b8f8d0e664a888b782) - 2018-02-10** ([offline version](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Working-offline) is [here](https://yadi.sk/d/utFHCBE33SJCzF)) - Style Editor update:

- Stroke-width, stroke-dasharray, stroke-linecap for routes/borders
- Size for burgs/labels
- Color for cultures
- Color scheme for heightmap
- SVG filters

**[0.50b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/9ceb5b2d3adc820b02831bdb3e35b3231650e0aa) - 2018-02-06**:

- Heightmap templates
- Template Editor
- New CSS filters
- UI improvements
- Polygonal rivers
- River Editor

**[0.49b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/be7a5f7647421256b302444b264ca618cc4c8b00) - 2018-01-10**:

- Ocean layers selection

**[0.43b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/be7a5f7647421256b302444b264ca618cc4c8b00) - 2018-01-03**:

- Save map
- Load map
- Graph size option

**[0.1b](https://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/581c7172035ed41f0bcf2403943e6a1852683c6d) - 2017-03-20**:

- First published version
