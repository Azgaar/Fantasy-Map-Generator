Version 1.153.0 adds engraved terrain and water effects, illustrated icons and more label styling. These controls change the map's appearance and are saved with its style.

## Start with a preset

Choose a preset at the top of the **Style** tab:

- **Ink** uses a black-and-white engraved look.
- **Cinderwood** combines warm parchment, illustrated relief and settlement icons.
- **Terracotta** is painted like an ancient Greek vase: clay land in a black glaze sea, with chiselled lettering. Turn on the **Frame** layer to see its Greek key border.
- **Frostbite** uses a cold palette, straight strokes over the sea and shadowed labels.

A preset replaces the map's style settings. Use **+** beside the preset selector to save your current style first if you want to return to it. You can adjust the following controls with any preset.

## Hachures

1. Enable the **Heightmap** layer in the Layers tab.
2. Open **Style → Heightmap** and select **landHeights** or **oceanHeights**.
3. Set **Hachures** to **Over colors** or **Strokes only**. Choose **Off** to remove them.

Hachures are short strokes running down slopes. Steeper slopes produce denser, heavier strokes. Adjust Density, Length, Stroke color, Stroke width and Opacity to change their appearance. For ocean hachures, enable **Render ocean heights** as well.

Hachures and contour lines are display options; neither changes cell elevations. Hachure placement is stable for the same map and settings.

## Ocean waves and coastal bands

Open **Style → Ocean**:

- Enable **Ocean embellishment** and choose **Waves** or **Straight strokes**. Density and Length control the strokes; Reach controls how far they fade into the sea; Coastal gap leaves clear water beside the shore or coastal bands. Stroke color, width, dash pattern and opacity control the line style.
- Enable **Coastline bands** for bands extending out from the shores. Adjust Band count, Band spacing, Outline color and Band opacity. Nearshore color and Shading add a tint over the ocean. Nearby bands merge across narrow straits.

These are drawing effects; they do not move the coastline or change water depth.

## Lake ripples

Open **Style → Lakes**, select a lake group, and set **Embellishment** to **Ripples** or **Straight strokes**. Choose **None** to remove it. Density, Length, Shore gap, Stroke width, Stroke opacity and Stroke color control the effect.

The setting applies to every lake in the group. To style one lake separately, create a group in its Lake Editor and assign the lake to it. See [Geographical Features Overview](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Geographical-Features-Overview#lake-groups).

## Illustrated relief and settlements

- In **Style → Relief**, choose the **Illustrated** set alongside Simple, Colored, Gray and Stickers.
- In **Style → Icons**, select a burg group and pick an icon from **Settlements · Illustrated** in the icon picker, such as Palace, Burgh, Castle, Abbey, Caravanserai, Camp or one of the regional capitals, cities and forts. The group's fill and stroke recolor its icon.
- In the **Anchors** card of the same group, choose **Anchor** or **Harbor** for its port symbols. Adjust their size and horizontal/vertical shift independently of the burg icon. Shift is measured in icon-size units; positive values move right and down.

These symbol choices style existing settlements and ports. They do not turn a burg into a port or alter its population. The picker is the same one every icon uses, so a burg group can also take an emoji or your own uploaded art; see [Icons](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Icons).

## Map frame

Turn on the **Frame** layer in the Layers tab to put a border around the map. It stays at the edge of the window as you zoom and move the map, and it is included in image exports. Maps get a frame that suits their style preset.

Open **Style → Frame** to change it. Click the preset button at the top for a gallery of 30 ready-made frames, from a single line to rich bands: click one to try it, and the gallery stays open. The shuffle button next to it makes up a random frame; press it until you like one.

Then adjust the parts. Each has a card of its own: its checkbox turns the part on or off, and a click on its name opens the settings. From the outside in:

- **Outer line** and **Inner line** are the plain lines on both sides of the frame: single, double, triple or a mix of thick and thin. **Dash array** makes them dashed. The outer line can also be **Torn paper**: the ragged edge of a sheet, the wider the rougher.
- **Band** is the wide pattern in the middle, such as Scale bars, Greek key, Braid, Laurel or Runes. Runes spell the name of the map. Length stretches or spaces out the pattern.
- **Trim** is a narrow pattern beside the band, such as Lace, on the outside, the inside or both sides.
- **Scale bars** is one more narrow pattern, next to the map inside the inner line.
- **Corners** puts an ornament in each corner. It can stand on a square or round plate. The shape of the corners themselves is in the **Frame** card; in a **Crossed** one the inner line goes on to a square corner and crosses the rest of the frame.
- **Title** shows the name of the map. Type your own **Text** to replace it; clear the field to return to the map name. Choose where it stands, its font, and the line and shape of its box: a plain square, an oval, a nameplate, a ribbon, a scroll and more. **Shift** moves it further into the map or out to the edge of the window.

Every pattern has a few settings of its own: **Second color** paints some of its figures, **Shading** makes it look round, as a rod or a row of pearls, and **Corner gap** ends it before the corners.

**Scale** in the Frame card changes the size of the whole frame, and **Margin** its distance from the window edge.

## Label appearance

Open **Style → Labels** and select a label group:

- **Font weight** offers Normal and weights from 100 to 950.
- **Font style** selects Normal or Italic.
- **Text transform** selects None, Uppercase, Lowercase or Capitalize.

Text transform changes the displayed letters while retaining the original name. Cinzel, Iceberg and Snowburst One are available in the font list. Font appearance depends on the selected font and the variants it provides.

Save the `.map` file to keep the finished map. To reuse the style on another map, save a custom preset with **+** and use **Download** in the Style Saver to export its `.json` file.
