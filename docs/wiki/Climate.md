Fantasy Map Generator works out a climate for every map: winds, ocean currents, temperature and precipitation, with seasons. The climate decides where the rivers run and which biomes cover the land, so it shapes everything that follows. This page explains how to change it and how it works.

The climate is **calculated, not simulated over time**. It is solved once for the middle of winter and once for the middle of summer; any other day lies between the two. It changes only when you change the terrain or a climate setting.

# The climate in brief

- **The map sits on a globe.** Its size and position decide which latitudes it covers, from the equator to the poles.
- **Latitude and altitude set the temperature.** It falls from the equator to the poles and by 6.5 °C for every kilometre of height.
- **Winds blow in belts.** Each latitude has its prevailing wind. Mountains stop it or send it round, and hot land draws it in from the sea in summer.
- **Winds turn the seas.** Between two winds that blow against each other the sea turns in a loop, a gyre. A current running from the equator is warm, one running back is cold. Where there is no gyre, the water drifts with the wind.
- **The sea warms and cools its coasts.** A coast takes the warmth or cold of the current that passes it, and the wind carries it inland.
- **Winds carry the rain.** Air picks up water over the sea and drops it where it rises: on the windward side of mountains, where winds meet and in storms. Land behind mountains and far inland is dry.
- **Land has seasons.** Far from the sea, summers are hot and winters cold. Hot land draws a monsoon: wet winds from the sea in summer, dry winds in winter.

# How to control the climate

You never paint the climate. You change what causes it, and the generator works out the rest. Everything below is in the **Climate Editor** (_Tools_ → _Climate_), except the map's place on the globe, which is in the **World Editor** (_Tools_ → _World_).

Pick the control by what you want to change:

| I want to change… | Use | What it does |
| --- | --- | --- |
| where in the world the map lies | **Map size** and **Latitudes** in the World Editor | Moves the map towards the equator or a pole |
| how warm the whole world is | **North pole**, **Equator**, **South pole** | Set the temperature at sea level; the latitudes between follow |
| how wet the whole world is | **Precipitation** | Scales all rain: less for deserts, more for forests and rivers |
| which coasts and mountain sides are wet | **Prevailing winds** | The side the wind reaches from the sea is wet, the far side is dry |
| the seasons of a hot land | **Monsoons** | Bring it rain in summer and keep its winter dry |
| how warm a coast is | **Gyres** | Turn the sea, so one coast gets a warm current and the other a cold one |
| one place, exactly as I like | **Anomalies** | Add °C and mm of rain a year around one point |

**Work from wide to local.** A wide control changes everything below it, so set them in this order:

1. Place the map on the globe, then set the temperatures and the precipitation.
2. Turn the prevailing winds. This is the strongest control: turning them round changes the rain on most of the land.
3. Look at the monsoons and gyres the generator placed. Change one, remove one or add your own.
4. Finish with anomalies where the result is still not what you want.

**Good to know before you start:**

- A change also redraws the rivers and defines the biomes anew. Biomes you painted by hand are replaced, so paint them last. Rivers you locked stay.
- To try several changes at once, untick **auto-apply changes** and press **Apply** when you are ready.
- Temperatures, precipitation and winds you set are locked and used for your next maps too, until you click their lock. Monsoons, gyres and anomalies belong to this map only.

## Recipes

**Make a region wetter or drier.** Open **Anomalies**, press **Add**, click the region and set its **mm**: +500 adds 500 mm of rain a year at the centre, −500 takes it away. Set **Radius** to the size of the region; the effect fades to nothing at its edge.

**Make a desert.** Add an anomaly and take away as much rain as the place gets: open _Tools_ → _Cells_ and point at the place to read its precipitation. Hot deserts get less than about 250 mm a year. To let the world make one instead, turn the wind so that a mountain range stands between the land and the sea it blows from. For a drier world altogether, lower **Precipitation**.

**Make a place warmer or colder.** Add an anomaly and set its **°C**. It changes every month by the same amount.

**Change which side of a mountain range is wet.** Open **Prevailing winds** and turn the wind of that latitude with its dial. The side the wind climbs gets the rain. The wind circles the whole globe, so everything at that latitude changes with it.

**Bring rain to a dry coast.** Turn the wind of its latitude so that it blows from the sea onto the coast.

**Make a coast warmer or colder.** Open **Gyres**, click the one beside that coast and raise its strength: its warm side gets warmer and its cold side colder. To swap the sides, change the sign of the strength. If there is no gyre, press **Add** and click the sea.

**Give a land a rainy season.** Open **Monsoons**, press **Add** and click a hot land near a sea. Move the **Month** slider between January and July to see the rain come and go. It works best up to about 30° from the equator, where summer rain can triple; beyond 45° a monsoon turns the winds a little and brings no rain. Land around it can lose rain, as the wind no longer carries it there: the row shows the range.

**See what one feature does.** Open its section and move the pointer over its row: the map is shaded by what that feature alone changes. Or untick its box and watch the map.

**Undo it all.** Press **Restore** under **Prevailing winds** for Earth's winds, and under **Monsoons** or **Gyres** to bring back both as the generator placed them. The button at the end of a row in **Planet** resets its value. Remove anomalies with their bin.

**See the climate of a place through the year.** Open the _Burg Editor_: its **Climate** line shows the temperature on the map's current date. Press the thermometer button in that line for the chart of day, mean and night temperatures and the precipitation of every month, with the annual mean temperature and precipitation above it.

**See climate classes.** Tick **Köppen classes** in _Style_ → _Biomes_. To change which biome a climate gets, use the **Biomes Matrix** in the _Biomes Editor_.

# Quick tour

1. Open the _Layers_ tab and pick the **Climate** preset, or turn on **Winds** and **Currents**. Moving trails show where the air and the water go; **Display** in the _Style_ of each layer turns them into still arrows. A wind is drawn in one colour where it is wet and in another where it is dry; a current in one colour where it is warm and in another where it is cold. Move the pointer over the sea to read the current, for example _Warm current, flowing NE_. Turn on _Style → Currents → Shading_ to shade the sea in the same two colours, deeper the more the currents warm or cool it.
2. Turn on **Temperature**. Bands of colour run between lines of equal temperature. The lines bend towards the pole along a warm current and towards the equator along a cold one.
3. Turn on **Precipitation** to see where the rain falls, and **Biomes** to see what grows there.
4. Open _Tools_ → _Climate_ for the **Climate Editor**.
5. Move the **Month** slider from January to July and watch the temperature, the winds and the rain change.
6. Open the **Gyres** section. The gyres appear on the map and the map is shaded by what they change. Move the pointer down the list to see what each gyre does on its own.

# What shapes the climate

## Position on the globe

**Map size** is the share of the globe the map covers from north to south: 100% is pole to pole, 30% is about 54° of latitude. **Latitudes** moves the map north or south, **Longitudes** east or west. A small map near a pole is cold everywhere; the same land placed on the equator is a jungle. All three are set in the [World Editor](#the-world-editor).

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
- **Hot land draws the wind in.** In summer the wind turns from the sea onto a hot land, in winter it blows back out: a [monsoon](#seasons-and-monsoons).

**How hard it blows** is told on the **Beaufort scale**, from 0 (calm) to 12 (hurricane). With the Winds layer on, move the pointer over the map to read the wind, for example _NE, force 4, moderate breeze_; the _Cell Details_ panel shows it too. To see it all over the map, set **Color by** to **Wind force** in _Style_ → _Winds_.

| Force | Colour | Where it is usual |
| --- | --- | --- |
| 1–2, light | dark blue, blue | inland, behind mountains, the calm belts at the equator and near 30° |
| 3, gentle | teal | open plains, the edges of the trade winds |
| 4, moderate | green | the trade winds, windy coasts |
| 5, fresh | yellow | strong trade winds, the edges of the westerlies, stormy coasts |
| 6, strong | orange | the westerlies in summer |
| 7, near gale | pink | the westerlies in winter |
| 8 and more | purple | gales on the open sea, where the storms are worst |

This is the usual wind of the month shown, so a single storm or calm day does not show in it. But some places are stormy and some are calm all season:

- **Storms** of the middle latitudes are the harder, the sharper warm air turns to cold: colder poles, a warm current or a cold coast in winter make them worse, and warm poles calm them. Their trails run as fast as the wind blows there, along the prevailing wind, though storms blow from every side.
- **Hurricanes** rise over warm open seas, but not at the equator itself nor in a gulf shut in by land.
- **Calms** lie where winds meet or part.

The Winds layer shades where they are (**Shading** in _Style_ → _Winds_ turns it off): the stormiest parts of the map are shaded, in one colour for the storms of the middle latitudes and in another for hurricanes, deeper the more of them, for the year or the month shown. Only strong storms are shaded: a place with no shade can still have some. A third colour shades the calm seas, where the usual wind is light air (force 1) or less and sailing ships are often becalmed: the belts near the equator and around 30°. The colours are set there. Over a shaded place the line at the bottom adds its name to the wind: _Storms_, _Hurricanes_ or _Calms_.

[Disasters](#disasters) follow them.

## Currents and gyres

Where two prevailing winds blow against each other, the sea between them turns in a **gyre**. The water runs fastest along the western side of the sea. On its way from the equator it is warmer than the sea around it; on its way back it is colder. So a gyre has a **warm side and a cold side**, and the coasts beside them are warmer or colder than their latitude.

Every sea has a current. Where no gyre reaches, the water **drifts slowly with the wind** and along the coasts it meets; this drift follows the winds and changes the climate far less than a gyre does. The drift turns with the wind of the month shown, so the current off a monsoon coast runs one way in summer and the other in winter; the gyres and what is warm or cold stay the same all year.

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

Each cell has a warmest and a coldest month. Land that heats up strongly in summer draws air in from the sea: a **monsoon**. In summer it turns the trade winds onto the land and brings the rain; in winter the land cools and sends dry winds out. The generator places up to eight large monsoons, over the hottest lands first, and none beyond 45° from the equator, where they bring no rain.

The map's date is set in the _Lore Editor_ (_Options_ → _Configure_ → _Lore_). Temperature, Precipitation, Winds and Currents show the map's current date, and follow it when you change it, until you pick something else under **Month** in the _Style_ of any of them:

- **Current date**: the map's date, which the layers follow. This is the default.
- **Year**: the average of the whole year.
- **January** to **December**: the month you want to look at. The map's date stays as it is.

The four layers always show the same month, and the line at the bottom says what a value is for: _Year_, a month such as _July_, or the date, _15 July_. The choice is kept in your browser for every map. Biomes and rivers always use the yearly average.

# The World Editor

Open it from _Options_ → _Configure_ → _World_, _Tools_ → _World_ or the globe button of the Climate Editor. It sets where the map sits on the globe: **Map size**, **Latitudes** and **Longitudes**, each a slider with a note under it in degrees and, for the size, in distance units. **Preset** sets the map size and the latitudes at once: Whole world, Northern, Tropical or Southern. The globe under the sliders is an **Earth reference**: real Earth's continents with the map's frame on them, to judge its size and place against shapes you know. Drag on the globe to move the map.

A setting you change by hand is locked: the next maps you generate keep it. Click its lock to let it vary again. A change reruns the climate, then the rivers and the biomes, as a change in the Climate Editor does; untick **auto-apply changes** to wait for **Apply**.

# The Climate Editor

Open it from _Tools_ → _Climate_. A change applies at once while **auto-apply changes** is ticked; untick it and press **Apply** when you are ready. Applying recalculates temperature and precipitation, then the rivers and the biomes.

On top is a **globe** seen from the equator, coloured by the sea-level temperature of each latitude, with the map's frame and the prevailing winds as streaks running across its surface. Beside it are the **Layers** buttons: Temperature, Precipitation, Winds, Currents and Biomes. The **Month** slider under it previews any month on the globe and on those layers while the editor is open; it does not change the map's date.

Below are folding sections; only **Planet** is open at first.

## Disasters

New zones of disasters strike where the climate allows them: storms on stormy coasts, hurricanes on the shores of warm open seas, tornadoes on warm, moist plains, droughts where the rain is only just enough, wildfires after hot dry seasons, blight in mild, damp lands, floods on big rivers with a wet season, avalanches on snowy mountain roads. Diseases follow it too: malaria, cholera and fevers are common in hot, wet lands, coughs and flu where winters freeze. Earthquakes, eruptions and tsunamis have nothing to do with the climate.

Storms and hurricanes strike only where the yearly wind is at least a moderate breeze (force 4).

Zones already on the map stay as they are when you change the climate.

## Planet

- **North pole**, **Equator**, **South pole**: the temperature at sea level there.
- **Precipitation**: how wet the world is, in percent.
- **Map** shows the map's latitudes. The globe button beside it opens the [World Editor](#the-world-editor).

The button at the end of a row resets the value to its default. A setting you change by hand is locked: the next maps you generate keep it. Click its lock to let it vary again; a reset unlocks it too.

## Prevailing winds

One row for each wind, north to south: its **Latitude** with an N or S button that moves it to the other hemisphere, a dial with its **Direction** and the compass point it comes from.

- Type a latitude, or switch N and S.
- Drag the dial to turn the wind.
- Press the bin to remove a wind. Under the list, **Add** puts a new one in the widest gap and **Restore** brings Earth's winds back.

While the section is open the winds that cross the map lie on it as dashed lines with arrows. Drag a line north or south to move its wind; click it to turn the wind clockwise by one compass point of eight, Shift+click to turn it back.

## Monsoons, Gyres, Anomalies

Each kind of local feature that shapes the climate has its own section:

| Kind | Symbol | What it does |
| --- | --- | --- |
| **Monsoon** | red **L** or blue **H** in a dashed circle | Wet winds from the sea in summer, dry winds from the land in winter. The letter follows the month shown, as on a weather map: **L** (low pressure) while it draws wet winds in, **H** (high pressure) while it sends dry winds out. |
| **Gyre** | turning arrow | A loop of sea current with a warm side and a cold side. Positive turns clockwise, negative counter-clockwise. |
| **Anomaly** | tinted disc | A place you make warmer, colder, wetter or drier by hand. |

The generator places monsoons and gyres itself, from the land, the seas and the winds, and moves them when you edit the heightmap, turn a wind or move the map. Anomalies are always yours: a new map has none. You can change or remove any feature and add your own. Once you change a monsoon, the monsoons of this map stay as you set them and no longer follow the map; the same goes for gyres.

**Open a section to see its features.** They appear on the map, and the map is shaded by what they change: warmer red, colder blue, wetter land dotted green, drier land dotted brown. Fold the section and they are gone. Nothing is shown when the editor opens.

The header of a section tells how many features it has. Each feature has a row: its **Active** box, its symbol, its strength (or what an anomaly adds), and what it alone changes in temperature and precipitation. Move the pointer over a row to shade the map with that feature alone.

**Active** decides whether a feature takes part in the climate. An inactive feature keeps its place and its values, is drawn grey, and the climate is calculated without it: the quickest way to see what it does. **All active** under the list sets all of its features.

**To edit a feature**, click its row or its symbol on the map. You can then:

- type its **Strength** (0 to 100 for a monsoon, −100 to 100 for a gyre), or for an anomaly its change in °C and mm;
- type its **X**, **Y** and **Radius**, in map pixels;
- drag its centre on the map to move it, or its outline to resize it;
- untick **Active**, or press the bin to remove it.

**To add a feature**, press **Add** under its section's list and click the map.

**Restore**, beside it, drops your changes to both monsoons and gyres and brings back the ones the generator places.

**Wiki** at the bottom of the editor opens this page.

# Good to know

- **Features have their size on the globe.** A gyre spans an ocean and some 30° of latitude. A whole-world map shows many small ones; a small map shows a part of one or two.
- **Some maps have no features, and that is correct.** A small map on the equator lies between the two trade winds, which blow the same way: no gyre turns there. A monsoon needs a large land that gets hot in summer and lies within 45° of the equator. Such a map still has its winds, its rain and its seasons, and you can add features by hand.
- **Currents change the sea most.** A current moves the land by fewer degrees than the sea it passes, most at the coast and less inland. The Temperature layer shows both.
- **Reach is measured on the globe.** A current's warmth reaches as many degrees inland on a whole-world map as on a map of one country, so on a world map it looks like a narrow band and on a small map like a wide one.
- **Biomes follow the climate.** After a change the biomes are defined anew, and biomes you painted by hand are replaced.
- **Saved maps keep their climate.** A map made before v1.163 loads with the temperature, precipitation and biomes it was saved with. Its climate is recalculated only when you apply a change in the Climate Editor or edit the heightmap.
