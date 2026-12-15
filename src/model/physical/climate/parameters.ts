// The fixed parameters of the climate model. Distances are in degrees, climbs in metres, speeds in
// units of the prevailing wind. See docs/prd/climate.md

export const PLANET = {
  warmestDay: 195, // 15 July, counted from 0
  yearDays: 365,
  lapseRate: 6.5, // °C per km of altitude
  coriolis: 5, // f = coriolis * sin(latitude), against a friction of 1
  beta: 1 // northward change of f, at the equator
};

export const RASTER = {
  maxSamples: 200, // on the longer side of the Map
  padding: 0.3, // of the longer side, on every side
  seaArea: 16, // square degrees: smaller enclosed water is a lake without currents
  lakeArea: 900 // square degrees: smaller enclosed water is a giant lake, larger is a sea like the open one
};

export const HEAT = {
  tropics: [20, -20], // where the latitude profile is flatter
  tropicalGradient: 0.07, // °C per degree inside the tropics
  seaSwing: 4.5, // °C between the annual mean and an extreme, at 60° and beyond
  landSwing: 25, // the same deep inland
  swingLatitude: 60, // the swing grows from the equator up to here
  enclosed: 18, // °C the summer of a sea with nothing but land around is above the open sea's
  enclosedFrom: 30, // latitude from which on it is so in full
  enclosedRadius: 12, // degrees around a sea that tell how far the land shuts it in
  // latitude and °C: how far the year of deep inland stands off the sea's
  continental: [
    [0, 0],
    [25, 7],
    [40, 0],
    [60, -8],
    [90, -8]
  ],
  inlandRadius: 8, // how far the sea is felt in the share of land around a sample
  airReach: 10, // sea air drifts to the land's own temperature over this distance at wind speed 1
  seaFelt: 5, // degrees of sea around whose warmth or cold the air over a water has
  coastStrip: 2, // degrees inland over which the sea's warmth or cold is felt whatever the wind, falling to 37%
  coastReach: 30, // degrees inland over which a coast's share of its sea's warmth or cold falls to 37%
  warmthReach: 200, // the wind carries a sea's warmth or cold this far inland at speed 1
  sunShare: 0.2 // of that distance, what is left at the equator, where the ground heats the air soonest
};

// °C between the average night and day of a month, fitted to January and July of some fifty cities
export const DAILY_RANGE = {
  least: 1,
  dry: 6.5, // more under a sky without rain
  wet: 150, // mm a month that leave 37% of that
  sun: 4.5, // more under a sun overhead at noon
  sunShift: 21, // degrees the noon sun stands north of the equator in July and south of it in January
  thinAir: 1.3 // more per km of altitude
};

export const WINDS = {
  shiftSea: 3, // degrees the belts follow the sun over the sea
  shiftLand: 5, // and deep inland
  landSlow: 0.65, // wind over land against wind over sea
  barrier: 1500, // metres of climb that leave the wind 37% of its strength
  recovery: 10, // degrees of open ground over which a wind gets its strength back
  steepSlope: 1500, // metres per degree: the upslope wind is turned along a slope this steep
  slopeTurn: 0.7,
  // the winds high above, which carry the heat over the middle latitudes
  aloft: 2, // of the prevailing wind's speed, the mean of the year
  aloftSeason: 0.5, // more of it in winter, less in summer
  aloftLean: 0.9, // their belts lie nearer the poles: the wind over 50° is the prevailing one of 45°
  aloftFrom: [25, 45], // latitudes they begin at and are in full at
  diverts: 1, // share of the air a climb holds back that goes round the high ground instead
  detour: 400, // metres of height that leave a way round 37% as open as one over the sea
  seeps: 0.003, // and the least any height leaves, or air shut in by peaks bursts out through one gap
  landTurn: 20, // degrees the rougher land turns the wind further towards low pressure than the sea does
  turnFade: 10, // degrees of latitude from the equator over which that turn grows to full
  replaces: 2, // of the trade winds, what a seasonal low of strength 100 replaces in its summer, at half its height
  monsoon: [25, 45], // latitudes: the trades give way in full up to the first, the westerlies not at all from the second
  centre: 1.3, // makes a pressure centre of strength 100 blow about as fast as the prevailing winds
  // the centres the model places itself
  thermal: 2.5, // pressure per °C the land's seasons stand off the sea's
  heatLow: 5, // and per °C the year of hot land stands off the sea's: the heat that draws a monsoon
  pressureRadius: 10, // degrees the land's heat is felt over
  ownContrast: 15, // °C: land that stands off the sea less has no centre of its own
  ownReach: [8, 20], // degrees north and south: a taller monsoon dries the equator
  ownSpan: 40, // degrees east and west: one centre for a wide land, not several side by side
  ownCentres: 8,
  ownSea: 40, // degrees: a narrower sea has no centre of its own
  ownSeaStrength: 0.8 // of the strength of the sea's gyre
};

// the speed shown to people: the mean wind with the storms its average cancels out. It drives nothing
export const WIND_SPEED = {
  prevailing: 7, // m/s of a wind of speed 1
  restless: 3, // m/s a wind shifts about its mean everywhere
  storms: 7, // m/s of the storms of the middle latitudes, the year round
  stormsSeason: 2, // more of it in winter, less in summer
  stormsFrom: [25, 45], // latitudes the storms begin at and are in full at
  stormsFade: [60, 80], // and the ones they weaken between
  stormsPolar: 0.4, // what is left of them at the poles
  land: 0.45 // of the storms and shifts, what the rough land leaves
};

export const CURRENTS = {
  boundaryWidth: 4, // degrees, the width of a western boundary current
  drive: 14, // makes the boundary current of a gyre of strength 100 run at about 1
  windDrift: 0.25, // of the wind's speed: how fast the wind carries the surface water
  heat: 14, // °C a gyre of strength 100 warms the water it carries from its middle to its poleward edge
  memory: 100, // degrees a current of speed 1 keeps the temperature it came with; a slower one in proportion
  sunShare: 0.2, // of that distance, what is left at the equator, where the sun warms the water soonest
  mixing: 0.03, // how much carried water mixes with the water beside it
  upwelling: 3, // of the surface water pushed off a coast, how much the deep replaces
  shelf: 3, // degrees off a coast within which the deep water rises
  turns: 10, // degrees from the equator at which the globe's turning pushes the water in full
  deep: 0.4, // how far the water that rises is from the surface's temperature towards the abyss's
  abyss: 2, // °C of the deep sea
  freezes: -2, // °C: a current carries no colder water, whatever the air over the ice
  minIsland: 9, // square degrees: smaller land does not stop the currents
  // the gyres the model places itself
  ownStrength: 75, // between two prevailing winds that blow straight against each other
  ownWeakest: 37, // winds that turn the sea less make no gyre
  ownSmallest: 8, // degrees of reach: a smaller sea has no gyre, and a Map that has half of that of a gyre has this much
  ownWidest: 40, // degrees of reach east and west: a wider sea has several gyres
  ownBeyond: 20, // degrees a sea that runs off the raster is taken to go on
  lakeStrength: 40 // of the gyre every giant lake has, whatever the winds
};

export const MOISTURE = {
  evaporation: 0.2, // per degree at wind speed 1, from the sea
  lake: 0.5, // a lake against the sea
  recycling: 0.95, // share of its rain that land returns to the air
  potential: 0.08, // and the most it can return, against what air at its temperature holds
  background: 0.01, // share of saturated air's moisture that falls where nothing lifts it
  storms: 0.15, // the same under the storms of the middle latitudes
  stormsFrom: 25, // latitude the storms begin at; they are at full strength 20° further
  stormsShift: 8, // degrees they draw back to the pole in summer and come nearer in winter
  liftRadius: 7, // degrees over which meeting winds lift the air
  convergence: 2, // per unit of converging wind
  low: 0.15, // what a low of strength 100 lifts the air by, as converging wind
  high: 3, // how strongly the air sinking in a high of strength 100 holds its rain
  steam: 0.06, // per °C a current takes the sea off its latitude: how much more or less water the sea gives
  subsidence: 0.6, // share of the parting wind that dry air from above replaces
  convection: 0.01, // rain of warm moist air over land, with nothing to lift it
  muggy: 0.35, // moisture, against saturated air at 25 °C, the convection starts at; full at twice that
  slopeRadius: 1.5, // degrees the terrain is smoothed over before the wind climbs it
  steepest: 1, // km per degree: a steeper climb rains no harder
  orographic: 0.8, // per km the wind climbs over a degree
  foehn: 3, // how strongly air coming down a slope holds its rain, per km over a degree
  condensation: 0.3, // how fast air above saturation rains out
  dryAir: 0.5, // humidity below which air rains less, by the square of what it lacks
  mixing: 0.2, // share of the air the storms trade with the region around, per degree at wind speed 1
  stormReach: 6, // degrees, the region a storm mixes
  mixingTropics: 0.15, // the share of it left at the equator
  scale: 300 // model rain to `prec` units of 100 mm a year, at 100% precipitation
};
