Every map in the Fantasy Map Generator lies on **tectonic plates**: large pieces of crust that drift, collide and part. They can shape the land of a new map, and on any map they decide where volcanoes and earthquakes are likely. This page explains how to use them and how they work.

![Tectonic plates layer: coloured plates, their borders and drift arrows](Tectonics-plates.png)

# Tectonics in brief

- **Plates drift.** Each has its own direction and speed.
- **Where plates collide, mountains rise.** The faster they collide, the higher the range.
- **Where plates part, the land splits** and a sea opens.
- **Where plates slide past each other**, low hills crumple up at most.
- **Rivers wear the mountains down.** Old land is lower and smoother than young land.

# See the plates of your map

Open the _Layers_ tab and pick the **Tectonic plates** preset, or turn on the **Plates** layer over any other map.

- Each plate has its own colour
- An arrow shows where the plate drifts: the longer the arrow, the faster the plate
- The colour of a border tells what the plates do there: **red** is colliding, **blue** is parting, **grey** is sliding

Ctrl + click the layer button to change the colours, the width of the borders and the fill, or to hide the arrows.

# Edit the plates

_Tools_ → **Plates** opens the Plates Editor. It lists the plates of the map:

| Column                          | What it shows                                                     |
| ------------------------------- | ----------------------------------------------------------------- |
| **Area**                        | The size of the plate                                             |
| **Land**                        | The share of the plate above the sea                              |
| **Direction**                   | Where it drifts, in degrees clockwise from north                  |
| **Speed**                       | How fast it drifts; 100 is the fastest                            |
| **Colliding, Parting, Sliding** | What the plate does along its borders, as a share of their length |

Point at a line to see the plate on the map. The download button saves the table as a CSV file.

To change a plate:

- **Drag the dot** of its arrow to move it. Its land moves with it
- **Drag the tip** of its arrow to change where and how fast it drifts, or type the values in the table
- **Click the layers icon** of a line to split the plate in two. The halves drift alike, so the land stays as it is until you change one of them
- **Click the trash icon** to merge the plate into the one it has the longest border with. Ranges between the two wear down

A map can have up to 20 plates, and merging stops at 3. To set their number for a new map, use the **Plates** slider [described below](#settings).

The map shows the new land at once, but nothing is changed until you press **Apply**. The return button drops the changes, and so does saving the map, as it closes the editor.

Apply asks what to do with the map:

- **Keep** changes the plates only. The land, burgs and states stay as they are. Use it to correct plates the generator guessed wrong
- **Risk** changes the land and keeps your data as much as possible. Burgs stay in place, they do not move with the plate, and the land under a burg is never flooded. Rivers are made anew for the new land; lock the ones you want to keep
- **Erase** changes the land and generates everything else anew

Save the map before Risk or Erase: they cannot be undone. This works on any map, but on a map made without plates the result may be less realistic, as its plates are a guess.

# Make a tectonic map

1. Open _Options_ → _Heightmap_. **Tectonics** is the first section of the dialog.
2. The left picture shows the plates, the right one the heights. Click the refresh icon until you like the world.
3. Change it if you wish: move the sliders or drag the plates.
4. Press **New Map**.

A quarter of random maps are tectonic, unless you lock another heightmap.

![The Tectonics section: plates, heights and settings](Tectonics-section.png)

## Drag the plates

- **Drag a plate** to move it. The land is built anew around it.
- **Drag the tip of an arrow** to turn the plate or change its speed.
- The return icon under the picture brings the original plates back. Changing the number of plates, the share of continental ones or the layout does so too.

To raise a range, point two continental plates at each other. To open a sea, point them apart.

## Settings

| Setting                | What it does                                                                   |
| ---------------------- | ------------------------------------------------------------------------------ |
| **Random settings**    | Every new map gets its own settings. Change any setting to use yours instead   |
| **Land**               | How much of the map is land                                                    |
| **Plates**             | More plates give more and smaller pieces of land, and more borders             |
| **Mountains**          | How high the ranges are                                                        |
| **Age**                | Young land is sharp and high, old land is worn down                            |
| **Continental plates** | How many of the plates carry land. The rest are ocean floor                    |
| **Border roughness**   | How winding the borders are, and the ranges and coasts along them              |
| **Layout**             | How the continents are placed: scattered, gathered, around a sea, on two sides |
| **Land at map edges**  | Whether land can continue beyond the map                                       |

If the map has less land than you asked for, there was no room for more: add continental plates or let land reach the map edges.

# What the plates change

- **Volcanoes** and **hot springs** stand mostly near colliding or parting plates
- **Earthquakes** strike most often where plates move against each other
- **Faults** run along the borders of plates
- **Tsunamis** are likelier on coasts near colliding plates

# How it works

The generator builds a tectonic map in this order:

1. It places the plates and gives each a drift. Some are continental, the others oceanic.
2. Each continental plate gets several blocks of land, so continents are not round. Where two old blocks meet, there may be a low old range far from any border.
3. It looks at every border and shapes the land along it:

   | Plates    | Between                  | Result                                |
   | --------- | ------------------------ | ------------------------------------- |
   | Colliding | two continents           | A high range with a plateau behind it |
   | Colliding | an ocean and a continent | Mountains along the coast             |
   | Colliding | two oceans               | A chain of islands                    |
   | Parting   | two continents           | A new sea                             |

4. It adds a few hotspots: volcanic islands away from the borders.
5. It floods the lowest land until the share of land is right.
6. Rivers cut valleys into the mountains.

# Maps made without plates

Templates, heightmap images and maps from older versions have no plates of their own. The generator then **guesses** them from the heights: it runs the borders along mountain ranges and across seas, and picks the drifts that explain them best. It is a likely story, not the only one, so a range or two may have no border next to it.

The plates are saved with the map. A small heightmap edit keeps them. After a large one, over about a tenth of the map, they are guessed again.
