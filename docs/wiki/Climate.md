Fantasy Map Generator works out a climate for every map: winds, ocean currents, temperature and precipitation, with seasons. The climate decides where the rivers run and which biomes cover the land, so it shapes everything that follows. This page explains how to change it and how it works.

The climate is **calculated, not simulated over time**. It is solved once for the middle of winter and once for the middle of summer; any other day lies between the two. It changes only when you change the terrain or a climate setting.

# The climate in brief

- **The map sits on a globe.** Its size and position decide which latitudes it covers.
- **Latitude and altitude set the temperature.** It falls from the equator to the poles and with height.
- **Winds blow in belts.** Each latitude has its prevailing wind. Mountains stop it or send it round.
- **Winds turn the seas.** Between two winds that blow against each other the sea turns in a loop, a gyre, warm on one side and cold on the other.
- **The sea warms and cools its coasts**, and the wind carries that inland.
- **Winds carry the rain.** Air picks up water over the sea and drops it where it rises. Land behind mountains and far inland is dry.
- **Land has seasons.** Far from the sea, summers are hot and winters cold, and a hot land draws a monsoon: wet winds in summer, dry winds in winter.

Each of these is explained under [How the climate works](#how-the-climate-works).

# Quick tour

1. Open the _Layers_ tab. The four **Climate** presets show one thing at a time: temperature, precipitation, winds or currents. Pick **Climate: Winds**, then **Climate: Currents**. Moving trails show where the air and the water go.
2. Pick **Climate: Temperature**. Bands of colour run between lines of equal temperature. The lines bend towards the pole along a warm current and towards the equator along a cold one.
3. Pick **Climate: Precipitation** to see where the rain falls, and **Climate: Biomes** to see what grows there.
4. Open _Tools_ → _Climate_ for the **Climate Editor**.
5. Move the **Month** slider from January to July and watch the temperature, the winds and the rain change.
6. Open the **Gyres** section. The gyres appear on the map and the map is shaded by what they change. Move the pointer down the list to see what each gyre does on its own.

# How to control the climate

You never paint the climate. You change what causes it, and the generator works out the rest. Everything below is in the [Climate Editor](#the-climate-editor), except the map's place on the globe, which is in the [World Editor](#the-world-editor).

Pick the control by what you want to change:

| I want to change…                       | Use                                                | What it does                                                            |
| --------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| where in the world the map lies         | **Map size** and **Latitudes** in the World Editor | Moves the map towards the equator or a pole                             |
| how warm the whole world is             | **North pole**, **Equator**, **South pole**        | Set the temperature at sea level; the latitudes between follow          |
| how wet the whole world is              | **Precipitation**                                  | Scales all rain: less for deserts, more for forests and rivers          |
| which coasts and mountain sides are wet | **Prevailing winds**                               | The side the wind reaches from the sea is wet, the far side is dry      |
| the seasons of a hot land               | **Monsoons**                                       | Bring it rain in summer and keep its winter dry                         |
| how warm a coast is                     | **Gyres**                                          | Turn the sea, so one coast gets a warm current and the other a cold one |
| one place, exactly as I like            | **Anomalies**                                      | Add °C and mm of rain a year around one point                           |

**Work from wide to local.** A wide control changes everything below it, so set them in this order:

1. Place the map on the globe, then set the temperatures and the precipitation.
2. Turn the prevailing winds. This is the strongest control: turning them round changes the rain on most of the land.
3. Look at the monsoons and gyres the generator placed. Change one, remove one or add your own.
4. Finish with anomalies where the result is still not what you want.

## Applying and keeping changes

The Climate Editor and the World Editor work alike:

- **A change applies at once** while **auto-apply changes** is ticked. Untick it to make several changes and press **Apply** when you are ready. Until then nothing changes on the map, and changes you did not apply are dropped when you close the dialog.
- **Applying recalculates** the temperature and the precipitation, then redraws the rivers, the biomes and the ice. Biomes you painted by hand are replaced, so paint them last. Rivers you locked stay.
- **A setting you change by hand is locked**: your next maps keep it until you click its lock. This goes for the map's place on the globe, the temperatures, the precipitation and the winds. Monsoons, gyres and anomalies belong to this map only.

## What to expect

- **Features have their size on the globe.** A gyre spans an ocean and some 30° of latitude. A whole-world map shows many small ones; a small map shows a part of one or two.
- **Some maps have no features, and that is correct.** A small map on the equator lies between the two trade winds, which blow the same way: no gyre turns there. A map with no large hot land has no [monsoon](#seasons-and-monsoons). Such a map still has its winds, its rain and its seasons, and you can add features by hand.
- **Currents change the sea most.** A current moves the land by fewer degrees than the sea it passes, most at the coast and less inland. The Temperature layer shows both.
- **Reach is measured on the globe.** A current's warmth reaches as many degrees inland on a whole-world map as on a map of one country, so on a world map it looks like a narrow band and on a small map like a wide one.

## Recipes

**Make one place warmer, colder, wetter or drier.** Open **Anomalies**, press **Add**, click the place and set its **°C** and its **mm** of rain a year. Set **Radius** to the size of the region; the effect fades at its edge. The °C change every month by the same amount.

**Make a desert.** Add an anomaly and take away as much rain as the place gets: open _Tools_ → _Cells_ and point at the place to read its precipitation. Hot deserts get less than about 250 mm a year. To let the world make one instead, turn the wind so that a mountain range stands between the land and the sea it blows from. For a drier world altogether, lower **Precipitation**.

**Change which coast or side of a mountain range is wet.** Open **Prevailing winds** and turn the wind of that latitude with its dial. A coast the wind reaches from the sea gets the rain, and so does the side of a range the wind climbs. The wind circles the whole globe, so everything at that latitude changes with it.

**Make a coast warmer or colder.** Open **Gyres**, click the one beside that coast and raise its strength. To swap its warm and its cold side, change the sign of the strength. If there is no gyre, press **Add** and click the sea.

**Give a land a rainy season.** Open **Monsoons**, press **Add** and click a hot land near a sea, best within 30° of the equator. Move the **Month** slider between January and July to see the rain come and go. The row shows how much rain the monsoon brings and how much the land around it loses.

**Undo it all.** Press **Restore** under **Prevailing winds** for Earth's winds, and under **Monsoons** or **Gyres** for the ones the generator placed. The button at the end of a row in **Planet** resets its value. Remove anomalies with their bin.

# How the climate works

## Position on the globe

The map covers a part of a globe, and its size and position decide which latitudes it spans. A small map near a pole is cold everywhere; the same land placed on the equator is a jungle. Both are set in the [World Editor](#the-world-editor).

## Temperature

The temperature at sea level follows the latitude, between the values you set for the **Equator** and the two **Poles**. From there:

- **Height** makes it colder: 6.5 °C for every kilometre.
- **The sea** keeps a mild year. Land far from the sea swings much further between summer and winter, the more the nearer the pole.
- **Currents** move the sea off the temperature of its latitude, and the coasts with it.
- **Wind** carries the air of the sea inland, where it slowly takes the land's own temperature. In the middle latitudes it blows hardest in winter, so west coasts have mild winters and east coasts cold ones.
- **A sea shut in by land** is warmer in summer than the open ocean.

## Winds

Every latitude has a **prevailing wind**. A new map starts from Earth's: easterly trade winds near the equator, westerlies in the middle latitudes, easterlies near the poles, each turned a little so that no two maps are alike. The belts follow the sun: they move a few degrees towards the summer pole.

- **Mountains stop the wind.** The higher the range, the less gets over it: after a climb of 1500 m about half of the wind is left, after 3000 m about a fifth. Past the range the wind slowly gets its strength back. The air that cannot climb goes round the range, so the wind parts ahead of it and runs faster past its ends.
- **Land turns the wind.** Over land the wind turns towards low pressure: to the left in the northern hemisphere, to the right in the southern, not at all at the equator.
- **Hot land draws the wind in** from the sea in summer: a [monsoon](#seasons-and-monsoons).

The wind of a month is its usual wind, so a single storm or calm day does not show in it. But some places are stormy and some are calm all season:

- **Storms** of the middle latitudes are the harder, the sharper warm air turns to cold: colder poles, a warm current or a cold coast in winter make them worse, and warm poles calm them.
- **Hurricanes** rise over warm open seas, but not at the equator itself nor in a gulf shut in by land.
- **Calms** lie where winds meet or part: in the belts near the equator and around 30°.

[Disasters](#disasters) follow them. How to find them on the map is under [Storms and calms](#storms-and-calms).

## Currents and gyres

Where two prevailing winds blow against each other, the sea between them turns in a **gyre**. The water runs fastest along the western side of the sea. On its way from the equator it is warmer than the sea around it; on its way back it is colder. So a gyre has a **warm side and a cold side**, and the coasts beside them are warmer or colder than their latitude.

Every sea has a current. Where no gyre reaches, the water **drifts slowly with the wind** and along the coasts it meets; this drift changes the climate far less than a gyre does. It turns with the wind of the month shown, so the current off a monsoon coast runs one way in summer and the other in winter; the gyres and what is warm or cold stay the same all year.

- The **stronger** a gyre, the warmer its warm side and the colder its cold side: at strength 100 a coast changes by about 10 °C. The gyres the generator places have a strength of about 65.
- A **giant lake**, about half the size of the Caspian Sea or larger, has a weak gyre of its own. It changes the lake's shores by 2 °C at most. Smaller lakes have no currents.
- Where the wind pushes the surface water off a coast, **cold deep water rises** to replace it and cools that coast further.
- A warm sea gives more water to the air, a cold sea less: a warm current brings rain to its coast, a cold current leaves it dry.

Every coast feels the current off it, whatever the wind. Where the wind blows from the sea, it carries the warmth or cold much further inland, hundreds of kilometres in the middle and high latitudes; near the equator the strong sun soon makes the air the land's own again.

## Rain

Air takes up water over the sea and carries it along the wind. It rains where the air rises:

- **On mountains.** The side facing the wind is wet. The far side is dry: a rain shadow.
- **Where winds meet**, as the trade winds do near the equator.
- **In the storms** of the middle latitudes. They come nearer the equator in winter and draw back in summer, so coasts at 30–40° can have wet winters and dry summers.

It stays dry where winds part and the air sinks, as it does near 30°. Far inland the air has lost most of its water, though wet land gives much of it back.

**Precipitation** in the editor scales all of it: 100% is an Earth-like world, less makes the whole map drier, more makes it greener. New maps are wetter than Earth, mostly 150–200%: set 100% if you want Earth's deserts and grasslands.

## Seasons and monsoons

Each cell has a warmest and a coldest month. Land that heats up strongly in summer draws air in from the sea: a **monsoon**. In summer it turns the trade winds onto the land and brings the rain; in winter the land cools and sends dry winds out.

- A monsoon works best up to about 30° from the equator, where summer rain can triple. Beyond 45° it turns the winds a little and brings no rain.
- Land around a monsoon can lose rain, as the wind no longer carries it there.
- The generator places up to eight large monsoons, over the hottest lands first, and none beyond 45° from the equator.

## Disasters

New zones of disasters strike where the climate allows them: storms on stormy coasts, hurricanes on the shores of warm open seas, tornadoes on warm, moist plains, droughts where the rain is only just enough, wildfires after hot dry seasons, blight in mild, damp lands, floods on big rivers with a wet season, avalanches on snowy mountain roads. Diseases follow it too: malaria, cholera and fevers are common in hot, wet lands, coughs and flu where winters freeze. Earthquakes, eruptions and tsunamis have nothing to do with the climate.

Storms and hurricanes strike only where the yearly wind is at least a moderate breeze (force 4).

Zones already on the map stay as they are when you change the climate.

# The climate on the map

## Winds and currents

The **Winds** and **Currents** layers draw moving trails; **Display** in the _Style_ of each layer turns them into still arrows.

- A wind is drawn in one colour where it is wet and in another where it is dry; a current in one colour where it is warm and in another where it is cold.
- _Style_ → _Currents_ → **Shading** shades the sea in the same two colours, deeper the more the currents warm or cool it.
- Move the pointer over the sea to read the current, for example _Warm current, flowing NE_.

## Wind force

How hard the wind blows is told on the **Beaufort scale**, from 0 (calm) to 12 (hurricane). With the Winds layer on, move the pointer over the map to read the wind, for example _NE, force 4, moderate breeze_; the _Cell Details_ panel shows it too. To see it all over the map, set **Color by** to **Wind force** in _Style_ → _Winds_.

| Force        | Colour          | Where it is usual                                                    |
| ------------ | --------------- | -------------------------------------------------------------------- |
| 1–2, light   | dark blue, blue | inland, behind mountains, the calm belts at the equator and near 30° |
| 3, gentle    | teal            | open plains, the edges of the trade winds                            |
| 4, moderate  | green           | the trade winds, windy coasts                                        |
| 5, fresh     | yellow          | strong trade winds, the edges of the westerlies, stormy coasts       |
| 6, strong    | orange          | the westerlies in summer                                             |
| 7, near gale | pink            | the westerlies in winter                                             |
| 8 and more   | purple          | gales on the open sea, where the storms are worst                    |

## Storms and calms

The Winds layer shades the stormy and the calm places; **Shading** in _Style_ → _Winds_ turns the shading off and sets its colours.

- **Storms and hurricanes.** The stormiest parts of the map are shaded, in one colour for the storms of the middle latitudes and in another for hurricanes, deeper the more of them, for the year or the month shown. Only strong storms are shaded: a place with no shade can still have some. The trails of the storms run as fast as the wind blows there, along the prevailing wind, though storms blow from every side.
- **Calms.** A third colour shades the calm seas, where the usual wind is light air (force 1) or less and sailing ships are often becalmed.

Over a shaded place the line at the bottom adds its name to the wind: _Storms_, _Hurricanes_ or _Calms_.

## The month shown

The map's date is set in the _Lore Editor_ (_Options_ → _Configure_ → _Lore_). Temperature, Precipitation, Winds and Currents show the map's current date, and follow it when you change it, until you pick something else under **Month** in the _Style_ of any of them:

- **Current date**: the map's date, which the layers follow. This is the default.
- **Year**: the average of the whole year.
- **January** to **December**: the month you want to look at. The map's date stays as it is.

The four layers always show the same month, and the line at the bottom says what a value is for: _Year_, a month such as _July_, or the date, _15 July_. The choice is kept in your browser for every map. Rivers always use the yearly average, and biomes and climate classes the whole year.

## The climate of a burg

Open the _Burg Editor_: its **Climate** line shows the temperature on the map's current date. Press the thermometer button in that line for the chart of day, mean and night temperatures and the precipitation of every month, with the annual mean temperature and precipitation above it.

## Climate classes

Turn on the **Köppen** layer to see the Köppen climate class of the land: tropical rainforest, hot desert, Mediterranean, tundra and the rest, 30 classes in all. _Tools_ → **Köppen** opens the overview of the classes: the cells, area and population each has on your map, as numbers or percentages, with buttons to show the legend and to save the table as CSV. Hover a line to outline the class on the map. A class is told from the twelve months of a place by the standard Köppen–Geiger definitions (Beck et al., 2023). It is a standard, so it cannot be edited.

Biomes follow the classes, and the rain of the year tells the dry and the wet end of a climate apart. A hot desert climate is a hot desert and a tundra climate is tundra. A tropical climate is seasonal forest, savanna below about 1300 mm a year and rainforest from 2000 mm, or from 2500 mm where there is a dry season. A temperate or continental climate is deciduous forest, grassland where it is dry (below 450 mm in a cool climate, 800 mm in a hot one) and temperate rainforest from 1500 mm. The coldest continental land is taiga. Wetland is the lowest wet ground that is not frozen, and the warmer it is, the more rain it takes. To change which biome a climate gets, or to place a biome of your own, use the **Biome Rules** in the _Biomes Editor_. The **Types** column there says what a biome is: water, desert, forest, wetland, ice or nomadic. Nomadic and hunting peoples, battlefields and place names ask the types, never a biome by its name, so a biome of your own behaves as its types say. What lives and grows somewhere follows the climate class instead: goods, unit limits and burg groups name Köppen classes.

# The World Editor

Open it from _Options_ → _Configure_ → _World_, _Tools_ → _World_ or the globe button of the Climate Editor. It sets where the map sits on the globe:

- **Map size** is the share of the globe the map covers from north to south: 100% is pole to pole, 30% is about 54° of latitude.
- **Latitudes** moves the map north or south, **Longitudes** east or west.
- **Preset** sets the map size and the latitudes at once: Whole world, Northern, Tropical or Southern.

Each slider has a note under it in degrees and, for the size, in distance units. The globe under the sliders is an **Earth reference**: real Earth's continents with the map's frame on them, to judge its size and place against shapes you know. Drag on the globe to move the map.

See [Applying and keeping changes](#applying-and-keeping-changes) for **Apply** and the locks.

# The Climate Editor

Open it from _Tools_ → _Climate_. See [Applying and keeping changes](#applying-and-keeping-changes) for **Apply** and the locks.

On top is a **globe** seen from the equator, coloured by the sea-level temperature of each latitude, with the map's frame and the prevailing winds as streaks running across its surface. Beside it are the **Layers** buttons: Temperature, Precipitation, Winds, Currents, Köppen and Biomes. The **Month** slider under it previews any month on the globe and on those layers while the editor is open; it does not change the map's date.

Below are folding sections; only **Planet** is open at first. **Wiki** at the bottom of the editor opens this page.

## Planet

- **North pole**, **Equator**, **South pole**: the temperature at sea level there.
- **Precipitation**: how wet the world is, in percent of [Earth's](#rain).
- **Map** shows the map's latitudes. The globe button beside it opens the World Editor.

The button at the end of a row resets the value to its default and unlocks it.

## Prevailing winds

One row for each wind, north to south:

- **Latitude**: type it, or press the N or S button to move the wind to the other hemisphere.
- **Direction**: drag the dial to turn the wind, in steps of 5°, or type the degrees it comes from: 0 is north, 90 east. Beside them is the compass point. The arrow on the dial points where the wind blows to.
- The bin removes the wind.

Under the list, **Add** puts a new wind in the widest gap and **Restore** brings Earth's winds back.

While the section is open the winds that cross the map lie on it as dashed lines with arrows. Drag a line north or south to move its wind; click it to turn the wind clockwise by one compass point of eight, Shift+click to turn it back.

## Monsoons, Gyres, Anomalies

Each kind of local feature that shapes the climate has its own section:

| Kind        | Symbol                                     | What it is                                                                                                                                                                                      |
| ----------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monsoon** | red **L** or blue **H** in a dashed circle | The seasonal wind of a hot land. The letter follows the month shown, as on a weather map: **L** (low pressure) while it draws wet winds in, **H** (high pressure) while it sends dry winds out. |
| **Gyre**    | turning arrow                              | A loop of sea current with a warm side and a cold side. Positive turns clockwise, negative counter-clockwise.                                                                                   |
| **Anomaly** | tinted disc                                | A place you make warmer, colder, wetter or drier by hand.                                                                                                                                       |

The generator places monsoons and gyres itself, from the land, the seas and the winds, and moves them when you edit the heightmap, turn a wind or move the map. One you change becomes yours and stays as you set it; the rest still follow the map. Anomalies are always yours: a new map has none.

**Open a section to see its features.** They appear on the map, and the map is shaded by what they change: warmer red, colder blue, wetter land dotted green, drier land dotted brown. Fold the section and they are gone.

The header of a section tells how many features it has. Each feature has a row: its **Active** box, its symbol, its strength (or what an anomaly adds), and what it alone changes in temperature and precipitation. Move the pointer over a row to shade the map with that feature alone.

**To edit a feature**, click its row or its symbol on the map. You can then:

- type its **Strength** (0 to 100 for a monsoon, −100 to 100 for a gyre), or for an anomaly its change in °C and mm;
- type its **X**, **Y** and **Radius**, in map pixels;
- drag its centre on the map to move it, or its outline to resize it.

**To add a feature**, press **Add** under the list and click the map.

**To leave a feature out**, untick its **Active** box. It keeps its place and its values, is drawn grey, and the climate is calculated without it: the quickest way to see what it does. **All active** under the list sets the whole section.

**To remove a feature** you added, press the bin at the end of its row. The generator's own monsoons and gyres have no bin. Once you change one, the button at the end of its row gives it back to the generator, and **Restore** under the list does so for the whole section.
