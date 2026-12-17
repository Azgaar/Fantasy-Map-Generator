**Military forces** allow you to view auto-generated regiments and set up custom units. Generation is based on population, land possession and cultural specific, climate, diplomacy and other factors. The process is cell-based, but aggregated to Regiments level for usability purposes.

Generation rules, unit types and regiments themselves are editable and customizable. You can add fantasy, modern or ancient units, change parameters and re-generate military to let the system automatically recreate regiments. Changes specific to state or culture can be done manually on regiments level.

Regiments are displayed as state-colored boxes in a separate layer called _Military_ (<kbd>M</kbd> to toggle). To edit specific Regiment click on its box. To open Military overview screen go to _Tools_ and click on _Military_ (hotkey: <kbd>Shift</kbd> + <kbd>M</kbd>).

## Military overview

![](https://cdn.discordapp.com/attachments/587406457725779968/719203701180596779/military_overview.png)

Military overview shows the army each state has. _Total_ is the sum of all military personnel, taking unit crew into account. _Power_ is the military power as the forces fight: the number of each unit multiplied by its power and by the state's _Upkeep_, how well its military spending keeps them, as in the [Battle Simulator](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Battle-Simulator). _Population_ is the state population, and _Rate_ is the percentage of military personnel to it (militarization index), normally about 1–2%. _War Alert_ defines how willing a state is to wage a war and acts as a multiplier to the unit numbers; it is editable here. The icon in the last column shows the list of the state's regiments and allows adding new ones.

The footer sums up states number, total and average forces, average rate and average alert. The bottom toolbar lets you refresh the screen, open the Units Editor (cog icon), show the regiments list, toggle between absolute and percentage values, recalculate the military forces, export the data as a `.csv` file and open this wiki page.

## Military units editor

![](https://cdn.discordapp.com/attachments/587406457725779968/720368676360028252/military_options.png)

Military units used for generation are customizable. To open the units editor click the _cog_ icon in the Military overview screen. Here you can add new units and specify their features. The number of units is not limited, but having many of them makes the overview screens hard to read. Units are listed in a table: click a column header to sort by it, and use the sliders button in the header to show or hide columns. Sorting changes the view only, the units keep their order. What a unit is in a battle is set by its own parameters; its _type_ defines the rules applied on generation, described in the next section, and the phases of a battle it is good in. Type variants are hard-coded.

Applying the changes keeps the regiments. A renamed unit keeps its troops, a removed unit's troops are disbanded, and a new icon, crew or power applies at once. For a new unit, or one whose goods, limitations, rural or urban share, type or separate flag changed, the recalculation dialog opens. _Update_ raises the changed units again, with the levies their equipment leaves: the troops join the nearest regiment, so regiments keep their names, places, notes and other troops, and new regiments form only where a state has none nearby. _Regenerate_ rebuilds all regiments from scratch. _Keep_ changes nothing until the next recalculation.

Every recalculate button (Tools, the Military overview, the Regiments overview) opens the same dialog; there _Update_ covers all units.

Customizable parameters are:

- **Icon** - unit symbol, chosen in the icon picker: an emoji or short text (the defaults), a built-in icon or a custom icon linked or uploaded to the map. Emoji look different in different systems and browsers. See [Icons](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Icons)
- **Name** - a unique unit name. Regiments follow a renamed unit
- **Goods** - goods that equip the unit, such as arms for infantry or horses for cavalry. Click the cell to pick them; `none` means the unit needs no goods. A state fields only as many troops of the unit as its goods can equip, the rest serve as levies. See [Goods and levies](#goods-and-levies) below
- **Köppen**, **States**, **Cultures**, **Religions** - optional limitations. By default a unit is generated everywhere (`all`); click the cell to restrict the unit to selected Köppen climate classes, states, cultures or religions. The cell then shows how many are allowed, or the emblems of the allowed states. A cell or burg that fails any active limitation produces no troops of that unit
- **Rural** - the most of the rural population, in percent, that can be raised to the unit. It defines how many troops of this unit are generated per cell population point at most: the number is then adjusted by the rules described in the next section, and a state lacking the unit's goods raises fewer. Set to 0 if you want the unit to be generated in burgs only
- **Urban** - the most of the urban population, in percent, that can be raised to the unit. Works the same as _rural_, but for burg population
- **Crew** - average number of people in one unit. Like tank crew is usually 4. This number is used for total people calculation and does not affect unit _power_ at all
- **Attack** - what one unit strikes and shoots with in a battle. It is per unit, not per man: a ship with a crew of a hundred has one attack
- **Defense** - what one unit stands blows and shots with. Artillery hits hard and stands little, so in a battle it is struck first by those who can reach it
- **Speed** - how fast the unit marches in battle, in km/h: 4.3 on foot, 12.6 mounted, 1.8 for engines. It charges at three times its speed, and the faster a unit charges, the more men its blows cut down
- **Range** - how far the unit shoots in battle, in metres: 160 for archers, 380 for artillery, 270 for fleets. Further from higher ground. Set 0 for a unit that fights hand to hand
- **Morale** - how steady the unit is: 1 is ordinary. Its losses of morale in a battle are divided by it, its gains are not, and it does not change the morale a battle starts with: levies at 0.5 lose heart twice as fast and crumble under pressure, an elite unit at 2 holds twice as long
- **Power** - not set but worked out from the five above: `(attack + defense) / 2 × √((speed + 4.3) / 8.6) × (1 + range / 680) × morale`, speed in km/h and range in metres. It is the weight of the unit outside battles: the upkeep it costs and its share in the power of forces
- **Type** - a set of rules to be applied for the unit, see the details in the next section
- **Sep.** - check if the unit is _separate_ and can only be stacked with the same unit. This is why e.g. the naval _fleet_ is not merged into a mixed land regiment by default

Any change has to be confirmed with _Apply_, which triggers a full military regeneration. There is currently no way to change unit definitions without regenerating the forces.

The default unit set is:

| Icon | Name      | Goods                | Rural % | Urban % | Crew | Attack | Defense | Speed | Range | Morale | Power | Type      | Separate |
| ---- | --------- | -------------------- | ------- | ------- | ---- | ------ | ------- | ----- | ----- | ------ | ----- | --------- | -------- |
| 🪓   | levies    | none                 | 0       | 0       | 1    | 0.5    | 0.5     | 4.3   | 0     | 0.5    | 0.25  | levies    | no       |
| ⚔️   | infantry  | Arms                 | 0.25    | 0.2     | 1    | 1      | 1       | 4.3   | 0     | 1      | 1     | melee     | no       |
| 🏹   | archers   | Arms                 | 0.12    | 0.2     | 1    | 1.1    | 0.42    | 4.3   | 160   | 0.8    | 0.75  | ranged    | no       |
| 🐴   | cavalry   | Horses, Camels, Tack | 0.12    | 0.03    | 1    | 1.5    | 1.4     | 12.6  | 0     | 1.2    | 2.4   | mounted   | no       |
| 💣   | artillery | Artillery, Gunpowder | 0       | 0.03    | 8    | 16     | 3.1     | 1.8   | 380   | 0.8    | 10    | machinery | no       |
| 🌊   | fleet     | Boats                | 0       | 0.015   | 100  | 46     | 31.2    | 3.1   | 270   | 1      | 50    | naval     | yes      |

Speeds are in km/h and ranges in metres, whatever the map's units; the tooltip of a value shows it in the map's units when they differ.

A unit of a map saved before these parameters existed had a single power. On load it gets the speed, range and morale of the default unit of its type (of infantry for armored, aviation and magical units), and its attack and defense are split in that unit's proportion so that the power stays what it was.

The available types are melee, ranged, mounted, machinery, naval, armored, aviation, magical and levies. In battle the type sets how a unit fights, whatever its speed: mounted and aviation units fight as riders, ranged units as shooters, machinery units and naval units with a range as engines, and all the other types, naval units with no range among them, as line troops. Range only lets a unit shoot: mounted units with a range, such as horse archers, keep to the wings like other riders, shoot and ride off from foot that comes at them, and line troops with a short range, such as javelin men, throw and still close. Levies are a normal unit, just weak: poorly armed conscripts with a third of an infantryman's power, who lose heart twice as fast. By default their rural and urban percentages are 0, so they only take in troops other units could not equip, but they can be raised directly like any other unit.

## Generation logic

Fantasy Map Generator regiments creation logic is pretty advanced and considers different aspects such as state diplomacy, type, culture and religion, cell biome and elevation, as well as military unit specific.

For each state a _War Alert_ is calculated. It shows how much the state is willing to wage a war and acts as a multiplier to all its military forces — a state with 1000 infantry and a War Alert of 2 ends up with 2000. It is the product of three factors, and the result is clamped to the `0.1 – 5` range:

`War Alert = Expansion rate × Diplomacy rate × Neighbors rate`

- **Expansion rate** — how much of the state expansionism is realized: `(state expansionism / total expansionism) / (state area / total area)`, clamped to `0.25 – 4`. Expansionist states with a relatively small area get a higher rate than big states with moderate expansionism
- **Diplomacy rate** — the state's own peacefulness, based on the most hostile relation it holds: `1` if it has any Enemy, otherwise `0.8` with any Rival, `0.5` with any Suspicion, `0.1` otherwise
- **Neighbors rate** — how the neighbors feel about this state. Start from `0.5` and add the modifier for each neighbor's stance, then clamp to `0.3 – 3`:

`Ally: -0.2, Friendly: -0.1, Neutral: 0, Suspicion: 0.1, Enemy: 1, Unknown: 0, Rival: 0.5, Vassal: 0.5, Suzerain: -0.5`

War Alert can be overridden manually in the Military overview. Recalculating the forces keeps the alert set; regenerating states defines it anew.

War Alert is not the only state-specific modifier. The other one depends on _State Type_ and getting applied based on hard-coded matrix:

|          | Melee | Ranged | Mounted | Machinery | Naval | Armored | Aviation | Magical |
| -------- | ----- | ------ | ------- | --------- | ----- | ------- | -------- | ------- |
| Generic  | 1     | 1      | 1       | 1         | 1     | 1       | 1        | 1       |
| Nomadic  | 0.5   | 0.9    | 2.3     | 0.8       | 0.5   | 1       | 0.5      | 1       |
| Highland | 1.2   | 1.3    | 0.6     | 1.4       | 0.5   | 0.5     | 0.5      | 2       |
| Lake     | 1     | 1      | 0.7     | 1.1       | 1.2   | 1       | 1.2      | 1       |
| Naval    | 0.7   | 0.8    | 0.3     | 1.4       | 1.8   | 1       | 1.2      | 1       |
| Hunting  | 1.2   | 2      | 0.7     | 0.4       | 0.7   | 0.7     | 0.6      | 1       |
| River    | 1.1   | 0.8    | 0.8     | 1.1       | 1.2   | 1.1     | 1.2      | 1       |

The matrix above is keyed by the state _type_, which is inherited from the state's culture type, not by its government form. Two form-based modifiers are applied on top: states whose form name contains _Horde_ get ×2 mounted units, and states with the _Republic_ form get ×1.2 naval units.

The next step is to calculate the troops number for each cell and burg. The calculation is done separately for each unit and considers the possession-specific divider, the unit percentage set in the military options, the state modifier calculated above and a hard-coded cell type matrix. For example mounted units get a ×3 modifier in nomadic cells, while their number is cut in highlands. The formula is:

`Troops = Base / Possession_divider × Unit_percentage × Cell_type_mod × State_mod × War_Alert × Population_rate`

`Base` is `cell population / 100` for rural cells and `burg population × urbanization / 100` for burgs. Capital burgs get an extra ×1.2 for household troops.

The possession-specific divider is applied in 3 cases only:

- Cell culture is not the state's dominant culture: divider is 1.2 for _Unions_ and 2 for other states
- Cell religion is not the religion of the state center: divider is 2.2 for _Theocracies_ and 1.4 for other states
- Cell is on a different landmass than the state center: divider is 1.2 for _Naval_ states and 1.8 for others

The cell type is determined by biome first, elevation second:

- **Nomadic** — a biome of the _nomadic_ type: Hot desert, Cold desert and Grassland by default
- **Wetland** — any other biome that is hard to cross, with a movement cost of 80 or more: the rainforests, Taiga and Wetland by default
- **Highland** — any other biome at height 70 or above
- **Generic** — everything else, all modifiers are 1

Cell type modifiers:

|               | Melee | Ranged | Mounted | Machinery | Armored | Magical | Naval | Aviation |
| ------------- | ----- | ------ | ------- | --------- | ------- | ------- | ----- | -------- |
| Nomadic cell  | 0.2   | 0.5    | 3       | 0.4       | 1.6     | 0.5     | 0.3   | 1        |
| Wetland cell  | 0.8   | 2      | 0.3     | 1.2       | 0.2     | 0.5     | 1     | 0.5      |
| Highland cell | 1.2   | 1.6    | 0.3     | 3         | 0.8     | 2       | 1     | 0.3      |
| Nomadic burg  | 0.3   | 0.8    | 3       | 0.4       | 1.6     | 0.5     | 1     | 1        |
| Wetland burg  | 1     | 1.6    | 0.2     | 1.2       | 0.2     | 0.5     | 1     | 0.5      |
| Highland burg | 1.2   | 2      | 0.3     | 3         | 0.8     | 2       | 1     | 0.3      |

Here is the resulting troops number per 10 000 population points with the default units, a state modifier of 1, a War Alert of 1 and a population rate of 1. Multiply by the actual population rate to get the numbers shown on the map:

|               | Melee | Ranged | Mounted | Machinery | Naval |
| ------------- | ----- | ------ | ------- | --------- | ----- |
| Generic cell  | 25    | 12     | 12      | 0         | 0     |
| Nomadic cell  | 5     | 6      | 36      | 0         | 0     |
| Wetland cell  | 20    | 24     | 4       | 0         | 0     |
| Highland cell | 30    | 19     | 4       | 0         | 0     |
| Generic burg  | 20    | 20     | 3       | 3         | 2     |
| Nomadic burg  | 6     | 16     | 9       | 1         | 2     |
| Wetland burg  | 20    | 32     | 1       | 4         | 2     |
| Highland burg | 24    | 40     | 1       | 9         | 2     |

Rural cells produce no machinery or naval troops with the default units, since both have a rural percentage of 0. Burg naval troops only appear in port burgs.

Please also note that rural naval units are generated only in cells that have a haven (an adjacent water cell), while burg naval units require the burg to be a port _and_ to have a haven. Naval platoons are placed on the haven water cell rather than on the land cell itself.

### Goods and levies

Once the economy has run, a unit with goods is fielded only as far as the state can equip it. The state's stock of a good follows what it consumes of it, its townspeople's and rural people's purchases and what the state buys with its budget, times how much of the military need one unit of the good covers (1 for a good that covers none, such as a custom one):

`Stock = daily consumption × 365 × military coverage`

So one unit of a good a day equips 365 troops × its military coverage: 730 troops for arms (coverage 2), 329 for horses (0.9). The 365 holds at the default population rate of 1 000 people per point; troops scale with the rate, so at 2 000 one unit a day equips 730 troops × coverage. The good's military coverage is in its Demand Coverage, in the Goods editor.

- **Any of the unit's goods will do, and they add up.** A unit listing several goods does not need all of them: cavalry is equipped by horses, camels or tack, and a state with some of each sums their stocks.
- **Units share the stock.** A good several units need is split between them by their troops, so infantry and archers both drawing on arms are equipped in the same proportion. Goods are not unlimited per unit.
- **Consumption counts, not production.** Imported goods equip the state's troops, while goods it makes and sells abroad do not. A state that makes no arms but buys them is equipped; one that exports all its arms is not.
- **Equipping uses up nothing.** The army reads the state's consumption, it does not buy goods of its own, so the economy is the same with or without an army. Troops are paid for separately, by the state's military spending.

A unit's equipped share is its goods' stock against its troops, at most 1:

`Equipped = min(1, Σ goods stock / troops)`

For example, a state consuming 4 horses a day has 4 × 365 × 0.9 = 1 314 horses' worth of mounts, so 2 000 conscripted cavalry are 66% equipped: 1 314 serve as cavalry and the other 686 as levies.

Equipment is worked out when troops are raised: on a new map, when the military is recalculated (Update or Regenerate in the recalculation dialog, or Recalculate in the Regiments Overview) and after regenerating states. Regenerating the economy alone leaves the regiments as they are, so recalculate the military to equip them from the new economy.

Conscripts a state cannot equip are not lost: they serve as **levies** in the cell or burg where they were raised, joining its land regiments. Unequipped sailors become levies on land too. Levies have half an infantryman's power, and an army's starting morale follows its power, so a state short of arms, horses, cannons or boats fields an army as large but weaker. With the default units, where nobody is raised to levies directly, a well-supplied state has none. If no unit has the _levies_ type, unequipped conscripts are not raised.

Units that need no goods, such as the default levies, are always fully equipped, and so is every unit before the economy has run or in a map made before this rule.

Troops for each cell and burg form a _platoon_. As the number of platoons is far too high, they are sorted starting from the smallest and merged into _regiments_ based on the distance between platoons and an expected regiment size of `3 × Population rate`. Platoons of a _separate_ unit can only merge with platoons of the same unit. Once a regiment reaches the expected size it stops absorbing others. The system then generates names, emblems and legends for the regiments and places them on the map at their bases.

A state at war marches its land regiments from their bases to the front: its own land cells bordering an enemy, then up to two lines of cells behind them. Its fleets sail to the water cells next to that border, on either side, or up to two cells offshore. Fleets deploy first, as land regiments on the coast would crowd them out. About 30% of the regiments, and of the fleets, that can reach the front stay at their bases as a reserve: those farthest from it. The largest regiments go first, each to the free cell nearest its base on its landmass or water body, foremost line first, so regiment boxes never overlap, an enemy's included. Regiments that find no free cell stay at their bases. The base stays where the regiment was raised.

## Regiment Editor

![](https://cdn.discordapp.com/attachments/587406457725779968/720385818694254602/regiment_editor.png)

If you click on a regiment box, a Regiment Editor will pop up at the top left corner. Once editor is displayed, you can drag regiment boxes to move them around. A circle shows regiment's base and can be dragged as well.

From the Regiment Editor screen you can rename the regiment or restore its original name, hear the name spoken, toggle its visibility on the map (eye icon), change the regiment emblem and edit the number of troops of each unit. Below the units it shows the regiment's _Power_, which is not editable: the number of each unit multiplied by its power and by the square root of the state's upkeep, as in the Military overview; the upkeep shown beside it is the state's own. The regiments overview has the same _Power_ column, and its _Recalculate_ button recalculates the forces of the state selected in the filter, or of all states. You can also switch the regiment type between _land_ and _naval_. Naval regiments look almost the same as land ones, the only visual difference is the box size. Hidden regiments can also be toggled from the regiments overview table.

Under them are the battles the regiment fought, with the year and the outcome for its side; click one to open it in the [Chronicle](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Chronicle), where its play button [replays it](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Battle-Simulator#watching-a-battle-again). A regiment keeps its battles when its state is merged into another.

The buttons at the bottom let you attack a foreign regiment (see [Battle Simulator](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Battle-Simulator) for the details), create a new regiment or fleet, split the regiment into two, attach it to another regiment, regenerate or edit the regiment legend, and remove the regiment.

In the _Style_ tab under _Military forces_, you can also toggle _Show names_ to display regiment names below units on the map.
