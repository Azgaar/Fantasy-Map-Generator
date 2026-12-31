import { geoEquirectangular, geoGraticule, geoPath, select } from "d3";
import { FrameView } from "@/renderers/layers/frame/draw-frame";
import type { Layer } from "@/renderers/layers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import { rn } from "@/utils/number-utils";
import { round } from "@/utils/string-utils";

const STEPS = [0.5, 1, 2, 5, 10, 15, 30]; // possible distances between the graticule lines, in degrees

export function drawCoordinates(layer: Layer): void {
  const coordinates = select(layer.getEl());
  // redraw every time: the label size depends on the zoom level
  coordinates.html(/* html */ `<style>
    #coordinateLabels {
      fill: #333333;
      font-family: var(--monospace);
      text-shadow: 0 0 4px white;
      stroke-width: 0;
      dominant-baseline: central;
      text-anchor: middle;
    }
  </style>`);

  const { lonT, lonW, lonE, latN, latS } = options.map.geography.coordinates;
  const goal = lonT / viewport.scale / 10;
  const step = STEPS.reduce((prev, curr) => (Math.abs(curr - goal) < Math.abs(prev - goal) ? curr : prev));

  const desiredSize = Number.parseFloat(styles.coordinates.attrs["font-size"]);
  coordinates.attr("font-size", Math.max(rn(desiredSize / viewport.scale ** 0.8, 2), 0.1));

  const graticule = geoGraticule()
    .extent([
      [lonW, latN],
      [lonE + 0.1, latS + 0.1]
    ])
    .stepMajor([400, 400])
    .stepMinor([step, step]);
  const projection = geoEquirectangular().fitSize([options.map.graph.width, options.map.graph.height], graticule());

  // labels are placed at the top left corner of the screen, inside the frame, in map coordinates
  const inset = viewport.scale + FrameView.getInset().side;
  const [cornerX, cornerY] = viewport.toMapPoint(inset + desiredSize + 2, inset + desiredSize / 2);

  const labels = graticule.lines().map(line => {
    const isLatitude = line.coordinates[0][1] === line.coordinates[1][1];
    const [lon, lat] = line.coordinates[0];
    const position = projection([lon, lat])!;
    const [x, y] = isLatitude ? [rn(cornerX, 2), rn(position[1], 2)] : [rn(position[0], 2), rn(cornerY, 2)];

    const value = isLatitude ? lat : lon;
    let text = "";
    if (Number.isInteger(value) && value) {
      if (isLatitude) text = lat < 0 ? `${-lat}°S` : `${lat}°N`;
      else text = lon < 0 ? `${-lon}°W` : `${lon}°E`;
    } else if (!value) text = String(value);

    return { x, y, text };
  });

  coordinates
    .append("g")
    .attr("id", "coordinateGrid")
    .append("path")
    .attr("d", round(geoPath(projection)(graticule())!))
    .attr("vector-effect", "non-scaling-stroke");

  coordinates
    .append("g")
    .attr("id", "coordinateLabels")
    .selectAll("text")
    .data(labels)
    .enter()
    .append("text")
    .attr("text-rendering", "optimizeSpeed")
    .attr("x", label => label.x)
    .attr("y", label => label.y)
    .text(label => label.text);
}
