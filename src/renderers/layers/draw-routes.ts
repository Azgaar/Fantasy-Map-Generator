import type { Route, RoutePoint } from "@/model/economy/routes-generator";
import { Routes } from "@/model/economy/routes-generator";
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import {
  boundsIntersect,
  Scene,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { syncStyleGroups } from "./style-groups";

interface RouteShape {
  id: string;
  group: string;
  path: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const scene = new Scene<RouteShape>();
const viewportLayer = ViewportLayers.register({ id: "routes", render: reconcileRoutes });
const rendered = new WeakMap<Element, RouteShape>();

let editedRouteId: string | null = null; // edited route is rendered even when off-screen
let tempRoute: RouteShape | null = null; // route being drawn in the Route Creator

export function drawRoutes(layer: Layer): void {
  log.time("drawRoutes");
  const shapes: RouteShape[] = [];
  for (const route of pack.routes) {
    const shape = buildShape(route);
    if (shape) shapes.push(shape);
  }
  scene.replace(shapes);
  syncStyleGroups(layer.getEl(), styles.routes.groups);
  viewportLayer.render();
  log.timeEnd("drawRoutes");
}

/** drop the paths, keeping the route groups: they are user data carrying the group styles */
export function removeRoutes(layer: Layer): void {
  scene.invalidate();
  for (const path of Array.from(layer.getEl().querySelectorAll("path"))) path.remove();
}

/** Re-render a single edited route, keeping its element (and its editor handlers) in place */
export function redrawRoute(route: Route): void {
  const shape = buildShape(route);
  if (!shape || !scene.valid) return;
  scene.set(shape);
  viewportLayer.render();
}

/** Bounding box of the rendered route, available whether or not the route is currently materialized */
export function getRouteBox(routeId: number): DOMRect | null {
  const shape = scene.get(`route${routeId}`);
  return shape ? new DOMRect(shape.x0, shape.y0, shape.x1 - shape.x0, shape.y1 - shape.y0) : null;
}

export function setEditedRoute(routeId: number | null): void {
  editedRouteId = routeId === null ? null : `route${routeId}`;
  viewportLayer.render();
}

const TEMP_ID = "routeTemp";
export function setTempRoute(route: { group: string; points: RoutePoint[] } | null): void {
  tempRoute = route && route.points.length > 1 ? buildShape({ ...route, i: -1 } as Route, TEMP_ID) : null;
  viewportLayer.render();
}

function buildShape(route: Route, id = `route${route.i}`): RouteShape | null {
  const { group, points } = route;
  if (!points || points.length < 2) return null;

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }

  const padding = styles.routes.groups[group]?.attrs["stroke-width"] ?? 1;
  return {
    id,
    group,
    path: Routes.getPath(route),
    x0: x0 - padding,
    y0: y0 - padding,
    x1: x1 + padding,
    y1: y1 + padding
  };
}

function reconcileRoutes({ root, bounds }: ViewportRenderContext): void {
  if (!scene.valid || !Layers.isOn("routes")) return;
  const container = Layers.get("routes").find(root);
  if (!container) return;
  container.setAttribute("fill", "none");

  const visibleByGroup = new Map<string, RouteShape[]>();
  const show = (shape: RouteShape) => {
    const shapes = visibleByGroup.get(shape.group);
    if (shapes) shapes.push(shape);
    else visibleByGroup.set(shape.group, [shape]);
  };

  for (const shape of scene.values()) {
    if (shape.id === editedRouteId || boundsIntersect(shape, bounds)) show(shape);
  }
  if (tempRoute && root === document) show(tempRoute);

  for (const group of Array.from(container.querySelectorAll<SVGGElement>(":scope > g"))) {
    const shapes = visibleByGroup.get(group.dataset.group!) ?? [];
    const shapeIds = new Set(shapes.map(shape => shape.id));

    const elements = new Map<string, Element>();
    for (const child of Array.from(group.children)) {
      if (shapeIds.has(child.id)) elements.set(child.id, child);
      else child.remove();
    }

    for (const shape of shapes) {
      let element = elements.get(shape.id);
      if (!element) {
        element = container.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
        element.id = shape.id;
        group.appendChild(element);
      }
      if (rendered.get(element) !== shape) {
        element.setAttribute("d", shape.path);
        rendered.set(element, shape);
      }
    }
  }
}
