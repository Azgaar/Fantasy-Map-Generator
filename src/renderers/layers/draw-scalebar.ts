import { range, select } from "d3";
import { FrameView } from "@/renderers/layers/frame/draw-frame";
import { Layers } from "@/renderers/layers/layers";
import { redrawWithFont } from "@/renderers/layers/redraw-with-font";
import { viewport } from "@/renderers/viewport/viewport";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";

export function drawScaleBar(
  parent?: SVGSVGElement,
  scaleLevel = viewport.scale,
  width = viewport.width,
  height = viewport.height
): void {
  const layer = Layers.get("scaleBar");
  const scaleBarEl = layer.find(parent ?? document);
  if (!scaleBarEl) return;
  const scaleBar = select(scaleBarEl);

  const renderedContent = scaleBar.select("#scaleBarContent");
  const isRendered = Boolean(renderedContent.size());
  !isRendered && log.time("drawScaleBar");

  const unit = options.map.units.distance.unit;
  const { barSize: size, barColor, secondColor, label, x: posX, y: posY } = styles.scaleBar.options;

  renderedContent?.remove(); // redraw content every time, but not scaleBarBack
  const content = scaleBar.append("g").attr("id", "scaleBarContent");

  const length = getLength();
  const lines = content.append("g").attr("class", "scaleBarLines");
  lines
    .append("line")
    .attr("x1", 0.5)
    .attr("y1", 0)
    .attr("x2", length + size - 0.5)
    .attr("y2", 0)
    .attr("stroke-width", size)
    .attr("stroke", secondColor);
  lines
    .append("line")
    .attr("x1", 0)
    .attr("y1", size)
    .attr("x2", length + size)
    .attr("y2", size)
    .attr("stroke-width", size)
    .attr("stroke", barColor);
  lines
    .append("line")
    .attr("x1", 0)
    .attr("y1", 0)
    .attr("x2", length + size)
    .attr("y2", 0)
    .attr("stroke-width", rn(size * 3, 2))
    .attr("stroke-dasharray", `${size} ${rn(length / 5 - size, 2)}`)
    .attr("stroke", barColor);

  const texts = content.append("g").attr("class", "scaleBarLabels").attr("text-anchor", "middle");
  texts
    .selectAll("text")
    .data(range(0, 6))
    .enter()
    .append("text")
    .attr("text-rendering", "optimizeSpeed")
    .attr("x", (d: number) => rn((d * length) / 5, 2))
    .attr("y", 0)
    .attr("dy", "-.6em")
    .text(
      (d: number) =>
        rn((((d * length) / 5) * options.map.units.distance.scale) / scaleLevel) + (d < 5 ? "" : ` ${unit}`)
    );

  if (label) {
    texts
      .append("text")
      .attr("text-rendering", "optimizeSpeed")
      .attr("x", (length + 1) / 2)
      .attr("dy", ".6em")
      .attr("dominant-baseline", "text-before-edge")
      .text(label);
  }

  const scaleBarBack = scaleBar.select<SVGRectElement>("#scaleBarBack");
  if (scaleBarBack.size()) {
    const bbox = (content.node() as SVGGElement).getBBox();
    const {
      top: paddingTop,
      left: paddingLeft,
      right: paddingRight,
      bottom: paddingBottom
    } = styles.scaleBar.groups.back.options;

    const [backWidth, backHeight] = [bbox.width + paddingRight, bbox.height + paddingBottom];
    scaleBarBack.attr("x", -paddingLeft).attr("y", -paddingTop).attr("width", backWidth).attr("height", backHeight);

    const { side, corner } = FrameView.getInset();
    const x = rn(corner + ((width - corner * 2) * posX) / 100 - backWidth + 10);
    const y = rn(side + ((height - side * 2) * posY) / 100 - backHeight + 20);
    scaleBar.attr("transform", `translate(${x},${y})`);
    const covered = getCoveredHeight(scaleBarEl, Layers.get("frame").find(parent ?? document, "title"));
    if (covered) scaleBar.attr("transform", `translate(${x},${rn(y - covered)})`);
    redrawWithFont(styles.scaleBar.attrs["font-family"], `0123456789 ${unit}${label}`, layer);
  }

  !isRendered && log.timeEnd("drawScaleBar");

  function getLength(): number {
    const init = 100;

    let val = (init * size * options.map.units.distance.scale) / scaleLevel; // bar length in distance unit
    if (val > 900)
      val = rn(val, -3); // round to 1000
    else if (val > 90)
      val = rn(val, -2); // round to 100
    else if (val > 9)
      val = rn(val, -1); // round to 10
    else val = rn(val); // round to 1
    const length = (val * scaleLevel) / options.map.units.distance.scale; // actual length in pixels on this scale
    return length;
  }
}

/** How far the frame title at the bottom reaches up over the bar: they meet in a narrow window */
function getCoveredHeight(scaleBar: SVGGElement, title: SVGGElement | null | undefined): number {
  if (!title?.firstChild || !styles.frame.groups.title.options.position.startsWith("bottom")) return 0;
  const [bar, plate] = [scaleBar.getBoundingClientRect(), title.getBoundingClientRect()];
  const isCovered =
    bar.right > plate.left && bar.left < plate.right && bar.bottom > plate.top && bar.top < plate.bottom;
  return isCovered ? bar.bottom - plate.top + 4 : 0;
}

export function removeScaleBar() {
  select("#scaleBarContent").remove();
}
