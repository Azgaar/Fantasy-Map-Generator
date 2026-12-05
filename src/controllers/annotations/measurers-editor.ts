import { type D3DragEvent, drag, type Selection, select } from "d3";
import { type Measurer, Measurers, type MeasurerType } from "@/model/annotations/measurers-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { Dialog } from "@/ui/dialog/dialog";
import { highlightElement } from "@/ui/map/highlight";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { zoomTo } from "@/ui/map/zoom";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { last } from "@/utils/array-utils";
import { getSegmentId } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

type MeasurerEl = Selection<SVGGElement, unknown, null, undefined>;
type MeasurerDragEvent<E extends Element = SVGGElement> = D3DragEvent<E, unknown, unknown>;

const rulerLayer = () => Layers.get("rulers").getEl();
function measurerDrag<E extends Element>() {
  return drag<E, unknown>().container(rulerLayer);
}

function open(): void {
  if (options.app.mode) return;

  Dialog.closeAll("#measurersEditor, .stable");
  Layers.show("rulers");

  renderDialog();
  select(Layers.get("rulers").find()).classed("editable", true); // interactive cursor while the editor is open
  redraw();

  Dialog.open("measurersEditor", {
    title: t("Measurers Editor"),
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: onClose
  });
}

function renderDialog(): void {
  Dialog.destroy("measurersEditor");

  const html = /* html */ `<div id="measurersEditor" class="dialog">
    <div id="measurersBody" class="table" style="margin-bottom: 0.3em"></div>
    <div id="measurersBottom">
      <button id="addLinearRuler" data-tip="${t("Click to place a linear measurer (ruler)")}" class="icon-ruler"></button>
      <button id="addOpisometer" data-tip="${t("Drag to measure a curve length (opisometer)")}" class="icon-drafting-compass"></button>
      <button id="addRouteOpisometer" data-tip="${t("Drag to measure a curve length that sticks to routes (route opisometer)")}">
        <svg viewBox="0 0 512 512" width="0.88em" height="0.88em"><path d="M416 320h-96c-17.6 0-32-14.4-32-32s14.4-32 32-32h96s96-107 96-160-43-96-96-96-96 43-96 96c0 25.5 22.2 63.4 45.3 96H320c-52.9 0-96 43.1-96 96s43.1 96 96 96h96c17.6 0 32 14.4 32 32s-14.4 32-32 32H185.5c-16 24.8-33.8 47.7-47.3 64H416c52.9 0 96-43.1 96-96s-43.1-96-96-96zm0-256c17.7 0 32 14.3 32 32s-14.3 32-32 32-32-14.3-32-32 14.3-32 32-32zM96 256c-53 0-96 43-96 96s96 160 96 160 96-107 96-160-43-96-96-96zm0 128c-17.7 0-32-14.3-32-32s14.3-32 32-32 32 14.3 32 32-14.3 32-32 32z"/></svg>
      </button>
      <button id="addPlanimeter" data-tip="${t("Drag to measure a polygon area (planimeter)")}" class="icon-draw-polygon"></button>
      <button id="removeMeasurers" data-tip="${t("Remove all measurers")}" class="icon-trash"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  ensureEl("measurersBody").addEventListener("click", onListClick);
  ensureEl("addLinearRuler").addEventListener("click", addRuler);
  ensureEl("addOpisometer").addEventListener("click", toggleOpisometerMode);
  ensureEl("addRouteOpisometer").addEventListener("click", toggleRouteOpisometerMode);
  ensureEl("addPlanimeter").addEventListener("click", togglePlanimeterMode);
  ensureEl("removeMeasurers").addEventListener("click", removeAllMeasurers);
}

function onClose(): void {
  if (ensureEl("measurersBottom").querySelector(".pressed")) exitDrawingMode();
  select(Layers.get("rulers").find()).classed("editable", false);
  Layers.draw("rulers");
  Dialog.destroy("measurersEditor");
}

// every data change goes through a full redraw
function redraw(): void {
  Layers.draw("rulers");

  const groups = Layers.get("rulers").find()?.querySelectorAll<SVGGElement>(":scope > g") ?? [];
  groups.forEach((node, index) => {
    const measurer = pack.measurers[index];
    if (measurer) WIRERS[measurer.type](measurer, select(node));
  });

  const rows = pack.measurers.map((measurer, index) => {
    const value = groups[index]?.querySelector("text")?.textContent || "—";
    return /* html */ `<div class="states" data-index="${index}" style="display: flex; align-items: center; gap: 0.4em; padding: 1px 0.2em">
      <div style="width: 9em">${measurer.type}</div>
      <div style="width: 6em">${value}</div>
      <span data-tip="${t("Zoom to the measurer")}" data-zoom class="icon-dot-circled pointer"></span>
      <span data-tip="${t("Remove")}" data-remove class="icon-trash-empty pointer"></span>
    </div>`;
  });
  ensureEl("measurersBody").innerHTML = rows.join("");
}

function onListClick(event: Event): void {
  const target = event.target as HTMLElement;
  const row = target.closest<HTMLElement>("[data-index]");
  if (!row) return;
  const index = Number(row.dataset.index);
  const measurer = pack.measurers[index];
  if (!measurer) return;

  if (target.matches("[data-remove]")) {
    Measurers.remove(measurer);
    redraw();
  } else if (target.matches("[data-zoom]")) {
    const [x, y] = measurer.points[Math.floor(measurer.points.length / 2)];
    zoomTo(x, y, viewport.scale, 800);
    highlightElement(rulerLayer().children[index], 2);
  }
}

function removeAllMeasurers(): void {
  if (!pack.measurers.length) return;
  Dialog.confirm({
    title: t("Remove all measurers"),
    message: `${t("Are you sure you want to remove all placed measurers?")}<br>${t("If you just want to hide them, toggle the Rulers layer off in Menu")}`,
    confirm: t("Remove"),
    onConfirm: () => {
      pack.measurers = [];
      redraw();
    }
  });
}

// measurer creation tools

function addRuler(): void {
  const width = Math.min(options.map.graph.width, viewport.width);
  const height = Math.min(options.map.graph.height, viewport.height);
  const svgEl = ensureEl<HTMLElement>("map") as unknown as SVGSVGElement;
  const pt = svgEl.createSVGPoint();
  pt.x = width / 2;
  pt.y = height / 4;
  const p = pt.matrixTransform((select("#viewbox").node() as SVGGraphicsElement).getScreenCTM()!.inverse());

  const dx = width / 4 / viewport.scale;
  const dy = (pack.measurers.length * 40) % (height / 2);
  Measurers.create("Ruler", [
    [(p.x - dx) | 0, (p.y + dy) | 0],
    [(p.x + dx) | 0, (p.y + dy) | 0]
  ]);
  redraw();
}

type StrokeEvent = D3DragEvent<SVGElement, unknown, unknown>;

function toggleOpisometerMode(this: HTMLElement): void {
  startDrawingMode(
    this,
    sentences(t("Draw a curve to measure length"), t("Hold Shift to disallow path optimization")),
    (event: StrokeEvent) => {
      const opisometer = Measurers.create("Opisometer", [[event.x, event.y]]);
      redraw();
      event.on("drag", (dragEvent: StrokeEvent) =>
        addPoint(opisometer, [dragEvent.x, dragEvent.y], dragEvent.sourceEvent.shiftKey)
      );
      event.on("end", (endEvent: StrokeEvent) => finishStroke(opisometer, 2, endEvent));
    }
  );
}

function togglePlanimeterMode(this: HTMLElement): void {
  startDrawingMode(
    this,
    sentences(t("Draw a curve to measure its area"), t("Hold Shift to disallow path optimization")),
    (event: StrokeEvent) => {
      const planimeter = Measurers.create("Planimeter", [[event.x, event.y]]);
      redraw();
      event.on("drag", (dragEvent: StrokeEvent) =>
        addPoint(planimeter, [dragEvent.x, dragEvent.y], dragEvent.sourceEvent.shiftKey)
      );
      event.on("end", (endEvent: StrokeEvent) => finishStroke(planimeter, 3, endEvent));
    }
  );
}

function toggleRouteOpisometerMode(this: HTMLElement): void {
  const tipText = t("Draw a curve along routes to measure length. Hold Shift to measure away from roads.");
  startDrawingMode(this, tipText, (event: StrokeEvent) => {
    const cell = Pack.findCell(event.x, event.y)!;
    if (!Routes.isConnected(cell) && !event.sourceEvent.shiftKey) {
      exitDrawingMode();
      toast(t("Must start in a cell with a route in it"), "error");
      return;
    }

    const routeOpisometer = Measurers.create("RouteOpisometer", [getCellCoord(cell)]);
    redraw();
    event.on("drag", (dragEvent: StrokeEvent) => {
      const c = Pack.findCell(dragEvent.x, dragEvent.y)!;
      if (Routes.isConnected(c) || dragEvent.sourceEvent.shiftKey) trackCell(routeOpisometer, c, true);
    });
    event.on("end", () => finishStroke(routeOpisometer, 2));
  });
}

function startDrawingMode(button: HTMLElement, tipText: string, onStart: (event: StrokeEvent) => void): void {
  if (button.classList.contains("pressed")) {
    exitDrawingMode();
    return;
  }

  StatusLine.pin("measurer", tipText);
  exitPressedButtons();
  button.classList.add("pressed");
  select<SVGElement, unknown>("#viewbox")
    .style("cursor", "crosshair")
    .call(measurerDrag<SVGElement>().on("start", onStart));
}

function exitDrawingMode(): void {
  applyDefaultViewboxEvents();
  StatusLine.unpin("measurer");
  exitPressedButtons();
}

function exitPressedButtons(): void {
  ensureEl("measurersBottom")
    .querySelectorAll(".pressed")
    .forEach(button => {
      button.classList.remove("pressed");
    });
}

function finishStroke(measurer: Measurer, minPoints: number, endEvent?: StrokeEvent): void {
  exitDrawingMode();
  if (measurer.points.length < minPoints) {
    Measurers.remove(measurer);
    redraw();
  } else if (endEvent && !endEvent.sourceEvent.shiftKey) {
    optimizePoints(measurer);
  }
}

// point mutations

function addPoint(measurer: Measurer, point: Point, isShiftPressed = false): void {
  const MIN_DIST = isShiftPressed ? 9 : 100;
  const prev = last(measurer.points);
  const next: Point = [point[0] | 0, point[1] | 0];
  const dist2 = (prev[0] - next[0]) ** 2 + (prev[1] - next[1]) ** 2;
  if (dist2 < MIN_DIST) return;
  measurer.points.push(next);
  redraw();
}

function optimizePoints(measurer: Measurer): void {
  const MIN_DIST2 = 900;
  const optimized: Point[] = [];

  for (let i = 0, p1 = measurer.points[0]; i < measurer.points.length; i++) {
    const p2 = measurer.points[i];
    const dist2 = !i || i === measurer.points.length - 1 ? Infinity : (p2[0] - p1[0]) ** 2 + (p2[1] - p1[1]) ** 2;
    if (dist2 < MIN_DIST2) continue;
    optimized.push(p2);
    p1 = p2;
  }

  measurer.points = optimized;
  redraw();
}

function trackCell(measurer: Measurer, cell: number, right: boolean): void {
  // cell per point, derived on demand: points are cell/burg coordinates, so findCell restores them
  const cellStops = measurer.points.map(p => Pack.findCell(p[0], p[1])!);
  const foundIndex = cellStops.indexOf(cell);

  if (right) {
    if (last(cellStops) === cell) return;
    if (cellStops.length > 1 && foundIndex !== -1) measurer.points.splice(foundIndex + 1);
    else measurer.points.push(getCellCoord(cell));
  } else {
    if (cellStops[0] === cell) return;
    if (cellStops.length > 1 && foundIndex !== -1) measurer.points.splice(0, foundIndex);
    else measurer.points.unshift(getCellCoord(cell));
  }
  redraw();
}

function getCellCoord(cell: number): Point {
  const burg = pack.cells.burg[cell];
  if (burg) return [pack.burgs[burg].x, pack.burgs[burg].y];
  const [x, y] = pack.cells.p[cell];
  return [x, y];
}

// interaction wiring: user gestures → point mutations → redraw

const WIRERS: Record<MeasurerType, (measurer: Measurer, el: MeasurerEl) => void> = {
  Ruler: wireRuler,
  Opisometer: wireOpisometer,
  RouteOpisometer: wireRouteOpisometer,
  Planimeter: wirePlanimeter
};

function wireRuler(measurer: Measurer, el: MeasurerEl): void {
  wireTranslate(measurer, el);
  el.select<SVGPolylineElement>("polyline.white").call(
    measurerDrag<SVGPolylineElement>().on("start", (event: MeasurerDragEvent<SVGPolylineElement>) => {
      const pointId = getSegmentId(measurer.points, [rn(event.x, 1), rn(event.y, 1)]);
      measurer.points.splice(pointId, 0, [rn(event.x, 1), rn(event.y, 1)]);
      redraw();
      dragRulerPoint(measurer, event, pointId);
    })
  );
  el.select(".rulerPoints")
    .selectAll<SVGCircleElement, unknown>("circle")
    .each(function (_, pointId) {
      select(this)
        .on("click", () => removeRulerPoint(measurer, pointId))
        .call(
          measurerDrag<SVGCircleElement>()
            .clickDistance(3)
            .on("start", (event: MeasurerDragEvent<SVGCircleElement>) => dragRulerPoint(measurer, event, pointId))
        );
    });
}

function wireOpisometer(measurer: Measurer, el: MeasurerEl): void {
  wireTranslate(measurer, el);
  wireEndpoints(measurer, el, dragEndpoint);
}

function wireRouteOpisometer(measurer: Measurer, el: MeasurerEl): void {
  wireEndpoints(measurer, el, dragRouteEndpoint);
}

function wirePlanimeter(measurer: Measurer, el: MeasurerEl): void {
  wireTranslate(measurer, el);
}

// translate the whole measurer by shifting every point by the drag delta
function wireTranslate(measurer: Measurer, el: MeasurerEl): void {
  el.call(
    measurerDrag<SVGGElement>().on("start", (event: MeasurerDragEvent) => {
      event.on("drag", (dragEvent: MeasurerDragEvent) => {
        for (const point of measurer.points) {
          point[0] = rn(point[0] + dragEvent.dx, 1);
          point[1] = rn(point[1] + dragEvent.dy, 1);
        }
        redraw();
      });
    })
  );
}

type EndpointDragHandler = (measurer: Measurer, event: MeasurerDragEvent<SVGCircleElement>, right: boolean) => void;

function wireEndpoints(measurer: Measurer, el: MeasurerEl, handler: EndpointDragHandler): void {
  el.select<SVGCircleElement>(".rulerPoints > circle:first-child").call(
    measurerDrag<SVGCircleElement>().on("start", (event: MeasurerDragEvent<SVGCircleElement>) =>
      handler(measurer, event, false)
    )
  );
  el.select<SVGCircleElement>(".rulerPoints > circle:last-child").call(
    measurerDrag<SVGCircleElement>().on("start", (event: MeasurerDragEvent<SVGCircleElement>) =>
      handler(measurer, event, true)
    )
  );
}

function removeRulerPoint(measurer: Measurer, pointId: number): void {
  if (measurer.points.length < 3) return;
  measurer.points.splice(pointId, 1);
  redraw();
}

function dragRulerPoint<E extends Element>(measurer: Measurer, event: MeasurerDragEvent<E>, pointId: number): void {
  const isEdgePoint = pointId === 0 || pointId === measurer.points.length - 1;
  let addPointOnEdge = isEdgePoint && event.sourceEvent.ctrlKey;

  let x0 = rn(event.x, 1);
  let y0 = rn(event.y, 1);
  let axis: "x" | "y" | null = null;

  event.on("drag", (dragEvent: MeasurerDragEvent<E>) => {
    if (addPointOnEdge) {
      if (dragEvent.dx < 0.1 && dragEvent.dy < 0.1) return;
      const [x, y] = measurer.points[pointId];
      if (pointId) measurer.points.push([x, y]);
      else measurer.points.unshift([x, y]);
      if (pointId) pointId++;
      addPointOnEdge = false;
    }

    const shiftPressed = dragEvent.sourceEvent.shiftKey;
    if (shiftPressed && !axis) axis = Math.abs(dragEvent.dx) > Math.abs(dragEvent.dy) ? "x" : "y";

    const x = axis === "y" ? x0 : rn(dragEvent.x, 1);
    const y = axis === "x" ? y0 : rn(dragEvent.y, 1);

    if (!shiftPressed) {
      axis = null;
      x0 = x;
      y0 = y;
    }

    measurer.points[pointId] = [x, y];
    redraw();
  });
}

function dragEndpoint(measurer: Measurer, event: MeasurerDragEvent<SVGCircleElement>, right: boolean): void {
  const MIN_DIST = event.sourceEvent.shiftKey ? 9 : 100;

  event.on("drag", (dragEvent: MeasurerDragEvent<SVGCircleElement>) => {
    const point: Point = [dragEvent.x | 0, dragEvent.y | 0];
    const prev = right ? last(measurer.points) : measurer.points[0];
    const dist2 = (prev[0] - point[0]) ** 2 + (prev[1] - point[1]) ** 2;
    if (dist2 < MIN_DIST) return;

    if (right) measurer.points.push(point);
    else measurer.points.unshift(point);
    redraw();
  });

  event.on("end", (endEvent: MeasurerDragEvent<SVGCircleElement>) => {
    if (!endEvent.sourceEvent.shiftKey) optimizePoints(measurer);
  });
}

function dragRouteEndpoint(measurer: Measurer, event: MeasurerDragEvent<SVGCircleElement>, right: boolean): void {
  event.on("drag", (dragEvent: MeasurerDragEvent<SVGCircleElement>) => {
    const cell = Pack.findCell(dragEvent.x | 0, dragEvent.y | 0);
    if (cell === undefined) return;
    if (!Routes.isConnected(cell) && !dragEvent.sourceEvent.shiftKey) return;
    trackCell(measurer, cell, right);
  });
}

export const MeasurersEditor = { open };
