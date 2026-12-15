Fantasy Map Generator works out a climate for every map: winds, ocean currents, temperature and precipitation, with seasons. The climate decides where the rivers run and which biomes cover the land, so it shapes everything that follows. This page explains how it works and how to change it.

The climate is **calculated, not simulated over time**. It is solved once for the middle of winter and once for the middle of summer; any other day lies between the two. It changes only when you change the terrain or a climate setting.

# The climate in brief

- **The map sits on a globe.** Its size and position decide which latitudes it covers, from the equator to the poles.
- **Latitude and altitude set the temperature.** It falls from the equator to the poles and by 6.5 °C for every kilometre of height.
- **Winds blow in belts.** Each latitude has its prevailing wind. Mountains stop it or send it round, land turns it, and pressure centres bend it.
- **Winds turn the seas.** Between two winds that blow against each other the sea turns in a loop, a gyre. A current running from the equator is warm, one running back is cold.
- **The sea warms and cools its coasts.** A coast takes the warmth or cold of the current that passes it, and the wind carries it inland.
- **Winds carry the rain.** Air picks up water over the sea and drops it where it rises: on the windward side of mountains, where winds meet, in lows. Land behind mountains and under highs is dry.
- **Land has seasons.** Far from the sea, summers are hot and winters cold. Hot land draws a monsoon: wet winds from the sea in summer, dry winds in winter.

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
- **A pressure centre bends the wind.** Winds blow out of a **high** and into a **low**, turning as they go.

**How hard it blows** is told on the **Beaufort scale**, from 0 (calm) to 12 (hurricane). With the Winds layer on, move the pointer over the map to read the wind, for example _NE, force 4, moderate breeze_; the _Cell Details_ panel shows it too. To see it all over the map, set **Color by** to **Wind force** in _Style_ → _Winds_.

| Force | Colour | Where it is usual |
| --- | --- | --- |
| 1–2, light | dark blue, blue | inland, behind mountains |
| 3, gentle | teal | open plains, the calm belts near 30° |
| 4, moderate | green | the trade winds |
| 5, fresh | yellow | strong trade winds, the westerlies in summer |
| 6, strong | orange | the westerlies in winter |
| 7 and more | pink | beside strong lows |

This is the usual wind of the month shown, so a storm or a calm day does not show in it. The middle latitudes are windier than their trails suggest: their wind is mostly passing storms that blow from every side.

## Currents and gyres

Where two prevailing winds blow against each other, the sea between them turns in a **gyre**. The water runs fastest along the western side of the sea. On its way from the equator it is warmer than the sea around it; on its way back it is colder. So a gyre has a **warm side and a cold side**, and the coasts beside them are warmer or colder than their latitude.

- The **stronger** a gyre, the warmer its warm side and the colder its cold side: at strength 100 a coast changes by about 10 °C. The gyres the generator places have a strength of about 65.
- A **giant lake**, about half the size of the Caspian Sea or larger, has a weak gyre of its own. It changes the lake's shores by 2 °C at most. Smaller lakes have no currents.
- Where the wind pushes the surface water off a coast, **cold deep water rises** to replace it and cools that coast further.
- A warm sea gives more water to the air, a cold sea less: a warm current brings rain to its coast, a cold current leaves it dry.

Every coast feels the current off it, whatever the wind. Where the wind blows from the sea, it carries the warmth or cold much further inland, hundreds of kilometres in the middle and high latitudes; near the equator the strong sun soon makes the air the land's own again.

## Rain

Air takes up water over the sea and carries it along the wind. It rains where the air rises:

- **On mountains.** The side facing the wind is wet. The far side is dry: a rain shadow.
- **Where winds meet**, as the trade winds do near the equator.
- **Under a low**, and in the storms of the middle latitudes. The storms come nearer the equator in winter and draw back in summer, so coasts at 30–40° can have wet winters and dry summers.

It stays dry where the air sinks: under a **high**, and where winds part. Far inland the air has lost most of its water, though wet land gives much of it back.

**Precipitation** in the editor scales all of it: 100% is an Earth-like world, less makes the whole map drier, more makes it greener. New maps are wetter than Earth, mostly 150–200%: set 100% if you want Earth's deserts and grasslands.

## Seasons and monsoons

Each cell has a warmest and a coldest month. Land that heats up strongly in summer draws air in from the sea: a **monsoon**. In summer it is a low that turns the trade winds onto the land and brings the rain; in winter it is a high that sends dry winds out. The generator places a few large monsoons over the hot lands.

The map's date is set in the _Lore Editor_ (_Options_ → _Configure_ → _Lore_). Temperature, Precipitation and Winds show the yearly average until you pick something else under **Month** in the _Style_ of any of the three:

- **Year**: the average of the whole year.
- **Current date**: the map's date, which the layers then follow.
- **January** to **December**: the month you want to look at. The map's date stays as it is.

The three layers always show the same month, and their tooltips name it. The choice is kept in your browser for every map. Biomes and rivers always use the yearly average.

# The World Editor

Open it from _Options_ → _Configure_ → _World_, _Tools_ → _World_ or the globe button of the Climate Editor. It sets where the map sits on the globe: **Map size**, **Latitudes** and **Longitudes**, each a slider with a note under it in degrees and, for the size, in distance units. **Preset** sets the map size and the latitudes at once: Whole world, Northern, Tropical or Southern. The globe under the sliders is an **Earth reference**: real Earth's continents with the map's frame on them, to judge its size and place against shapes you know. Drag on the globe to move the map.

A setting you change by hand is locked: the next maps you generate keep it. Click its lock to let it vary again. A change reruns the climate, then the rivers and the biomes, as a change in the Climate Editor does; untick **auto-apply changes** to wait for **Apply**.

# The Climate Editor

Open it from _Tools_ → _Climate_. A change applies at once while **auto-apply changes** is ticked; untick it and press **Apply** when you are ready. Applying recalculates temperature and precipitation, then the rivers and the biomes.

On top is a **globe** seen from the equator, coloured by the sea-level temperature of each latitude, with the map's frame and the prevailing winds as streaks running across its surface. Beside it are the **Layers** buttons: Temperature, Precipitation, Winds, Currents and Biomes. The **Month** slider under it previews any month on the globe and on those layers while the editor is open; it does not change the map's date.

Below are folding sections; only **Planet** is open at first.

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

## Pressure centres, Monsoons, Gyres, Anomalies

Each kind of local feature that shapes the climate has its own section:

| Kind | Symbol | What it does |
| --- | --- | --- |
| **Pressure centre** | blue **H**, red **L** | A high sends dry winds out and keeps the land under it dry. A low draws wet winds in and brings rain. |
| **Monsoon** | **H** or **L** in a dashed circle | A pressure centre the seasons reverse: a low in summer, a high in winter. |
| **Gyre** | turning arrow | A loop of sea current with a warm side and a cold side. Positive turns clockwise, negative counter-clockwise. |
| **Anomaly** | tinted disc | A place you make warmer, colder, wetter or drier by hand. |

The generator places gyres, pressure centres and monsoons itself, from the seas, the land and the winds. You can change or remove any of them and add your own.

**Open a section to see its features.** They appear on the map, and the map is shaded by what they change: warmer red, colder blue, wetter land dotted green, drier land dotted brown. Fold the section and they are gone. Nothing is shown when the editor opens.

The header of a section tells how many features it has. Each feature has a row: its **Active** box, its symbol, its strength (or what an anomaly adds), and what it alone changes in temperature and precipitation. Move the pointer over a row to shade the map with that feature alone.

**Active** decides whether a feature takes part in the climate. An inactive feature keeps its place and its values, is drawn grey, and the climate is calculated without it: the quickest way to see what it does. **All active** under the list sets all of its features.

**To edit a feature**, click its row or its symbol on the map. You can then:

- type its **Strength** (−100 to 100), or for an anomaly its change in °C and mm;
- type its **X**, **Y** and **Radius**, in map pixels;
- drag its centre on the map to move it, or its outline to resize it;
- untick **Active**, or press the bin to remove it.

**To add a feature**, press **Add** under its section's list and click the map.

**Restore**, beside it, brings back the pressure centres and gyres the generator places.

**Wiki** at the bottom of the editor opens this page.

# How do I…

**…make a coast warmer or colder?** Open **Gyre**, pick the gyre beside that coast and raise its strength. Its warm side gets warmer and its cold side colder. To swap the sides, change the sign of the strength. If no gyre is near, add one in that sea. For a small local change, add an **Anomaly**.

**…make a desert?** Place a **Pressure centre** with a positive strength (a high) over the land: it dries what lies under it. A cold current along the coast and a mountain range on the windward side dry the land too. For a drier world altogether, lower **Precipitation**.

**…make a region wetter?** Place a low (a pressure centre with a negative strength), turn the prevailing wind so that it comes from the sea, or put a warm current beside the coast.

**…get a monsoon?** Press the plus in the **Monsoon** row and click the hot land that should get summer rain. Move the **Month** slider between January and July to see it turn.

**…change which side of a mountain range is wet?** Turn the prevailing wind of that latitude with its dial in the Climate Editor. The side the wind climbs gets the rain.

**…see what one feature does?** Open its kind and move the pointer over its row, or untick its **Active** box and watch the map.

**…see the climate of a place through the year?** Open the _Burg Editor_ and press the thermometer button in its **Climate** line. The chart shows day, mean and night temperatures and the precipitation of every month.

**…see climate classes?** Tick **Köppen classes** in _Style_ → _Biomes_. To change which biome a climate gets, use the **Biomes Matrix** in the _Biomes Editor_.

# Good to know

- **Features have their size on the globe.** A gyre spans an ocean and some 30° of latitude. A whole-world map shows many small ones; a small map shows a part of one or two.
- **Some maps have no features, and that is correct.** A small map on the equator lies between the two trade winds, which blow the same way: no gyre turns there. A monsoon needs a large land that gets hot in summer, and a lasting high needs a wide sea. Such a map still has its winds, its rain and its seasons, and you can add features by hand.
- **Currents change the sea most.** A current moves the land by fewer degrees than the sea it passes, most at the coast and less inland. The Temperature layer shows both.
- **Reach is measured on the globe.** A current's warmth reaches as many degrees inland on a whole-world map as on a map of one country, so on a world map it looks like a narrow band and on a small map like a wide one.
- **Biomes follow the climate.** After a change the biomes are defined anew, and biomes you painted by hand are replaced.
- **Saved maps keep their climate.** A map made before v1.163 loads with the temperature, precipitation and biomes it was saved with. Its climate is recalculated only when you apply a change in the Climate Editor or edit the heightmap.
