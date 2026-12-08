import { color } from "d3";
import { getPopulationBars, populationPresentation } from "@/renderers/draw-population";
import { getPrecipitationCircles, precipitationPresentation } from "@/renderers/draw-precipitation";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { onViewportChange } from "@/ui/map/zoom";
import { NativePrimitives, type PrimitiveBatch } from "./native-primitives";

type Id = "precipitation" | "population";
const active = new Map<Id, ReturnType<typeof createHost>>();

export function enableAnalytical(id: Id, { show = true } = {}) {
  active.get(id)?.stop();
  const host = createHost(id);
  active.set(id, host);
  if (Layers.isOn(id)) Layers.draw(id);
  else if (show) Layers.show(id);
  return host;
}

function createHost(id: Id) {
  const root = Layers.get(id).getEl();
  const circles = id === "precipitation";
  let renderer: NativePrimitives | undefined;
  let slot: SVGForeignObjectElement | undefined;
  let frame = 0;
  let started = 0;
  let preserveAnimation = false;
  let stopped = false;
  let failure = "";
  let reason = "waiting";
  let activation: Record<string, number> = {};
  const duration = circles ? 800 : 2500;
  const observed = [
    root,
    ...root.querySelectorAll('[data-group="rural"], [data-group="urban"]'),
    document.querySelector("#map")!,
    document.querySelector("#viewbox")!
  ];
  const attributeNames = [
    "fill",
    "fill-opacity",
    "stroke",
    "stroke-opacity",
    "stroke-width",
    "stroke-dasharray",
    "stroke-linecap",
    "opacity",
    "filter",
    "mask",
    "clip-path"
  ];
  const attributeKey = () =>
    JSON.stringify(observed.map(group => attributeNames.map(name => group.getAttribute(name))));
  let lastAttributes = attributeKey();

  function release() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (renderer) {
      renderer.canvas.removeEventListener("webglcontextlost", contextLost);
      renderer.destroy();
      renderer = undefined;
    }
    slot?.remove();
    slot = undefined;
  }

  function clear() {
    release();
    reason = "hidden or erased";
  }

  function contextLost(event: Event) {
    event.preventDefault();
    failure = "context lost";
    release();
    Layers.draw(id);
  }

  function paint() {
    frame = 0;
    if (!renderer || !slot || stopped) return;
    if (!Layers.isOn(id)) return clear();
    const { x, y, scale, width, height } = viewport;
    slot.setAttribute("transform", `matrix(${1 / scale} 0 0 ${1 / scale} ${-x / scale} ${-y / scale})`);
    slot.setAttribute("width", String(width));
    slot.setAttribute("height", String(height));
    const elapsed = performance.now() - started;
    renderer.draw(elapsed);
    if (elapsed < duration) frame = requestAnimationFrame(paint);
  }

  function schedule() {
    if (!renderer) return;
    cancelAnimationFrame(frame);
    paint();
  }

  function render(): boolean {
    cancelAnimationFrame(frame);
    frame = 0;
    const start = performance.now();
    lastAttributes = attributeKey();
    if (!Layers.isOn(id)) {
      clear();
      return false;
    }
    const unsupported = failure || fallback();
    if (unsupported) {
      release();
      reason = unsupported;
      return false;
    }
    try {
      const batches = buildBatches();
      activation = { geometryMs: performance.now() - start };
      const buildStart = performance.now();
      if (!renderer) {
        renderer = new NativePrimitives(circles);
        renderer.canvas.id = `native-${id}`;
        renderer.canvas.addEventListener("webglcontextlost", contextLost);
        slot = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
        slot.dataset.nativePrimitives = id;
        slot.style.pointerEvents = "none";
        slot.append(renderer.canvas);
      }
      activation.rendererMs = performance.now() - buildStart;
      const uploadStart = performance.now();
      renderer.update(batches);
      activation.uploadMs = performance.now() - uploadStart;
      if (renderer.canvas.parentNode !== slot) slot!.append(renderer.canvas);
      root.append(slot!);
      if (!preserveAnimation) started = performance.now();
      paint();
      reason = "native";
      activation.submitMs = performance.now() - start;
      return true;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
      reason = failure;
      release();
      return false;
    }
  }

  function fallback(): string {
    if (!circles && styles.population.options.type !== "bars") return "shaded cells";
    const groups = circles
      ? [root]
      : [root, ...root.querySelectorAll<SVGGElement>('[data-group="rural"], [data-group="urban"]')];
    for (const group of [...groups, document.querySelector("#map")!, document.querySelector("#viewbox")!]) {
      const style = getComputedStyle(group);
      if (style.filter !== "none" || style.maskImage !== "none" || style.clipPath !== "none") return "SVG effect";
    }
    for (const group of groups) {
      const style = getComputedStyle(group);
      if ([style.stroke, ...(circles ? [style.fill] : [])].some(value => value !== "none" && !color(value)))
        return "SVG paint";
      if (style.strokeDasharray !== "none") return "dashed stroke";
      if (!circles && style.strokeLinecap !== "butt") return "line caps";
      if (style.vectorEffect !== "none") return "vector effect";
      if (!Number.isFinite(parseFloat(style.strokeWidth)) || style.strokeWidth.includes("%")) return "stroke width";
    }
    return "";
  }

  function paintColor(value: string, opacity = 1): number[] {
    if (value === "none") return [0, 0, 0, 0];
    const parsed = color(value)?.rgb();
    if (!parsed) throw new Error("SVG paint");
    if (!parsed.opacity) return [0, 0, 0, 0];
    return [parsed.r / 255, parsed.g / 255, parsed.b / 255, parsed.opacity * opacity];
  }

  function buildBatches(): PrimitiveBatch[] {
    if (circles) {
      const style = getComputedStyle(root);
      return [
        {
          geometry: new Float32Array(getPrecipitationCircles().flatMap(([x, y, radius]) => [x, y, radius, 0])),
          fill: paintColor(style.fill, Number(style.fillOpacity)),
          stroke: paintColor(style.stroke, Number(style.strokeOpacity)),
          width: parseFloat(style.strokeWidth)
        }
      ];
    }
    const { rural, urban } = getPopulationBars();
    return (
      [
        ["rural", rural, 0],
        ["urban", urban, 500]
      ] as const
    ).map(([name, bars, delay]) => {
      const style = getComputedStyle(Layers.get("population").getChild(name)!);
      return {
        geometry: new Float32Array(bars.flatMap(([x, base, top]) => [x, base, top, delay])),
        fill: [0, 0, 0, 0],
        stroke: paintColor(style.stroke, Number(style.strokeOpacity) * Number(style.opacity)),
        width: parseFloat(style.strokeWidth)
      };
    });
  }

  const presentation = circles ? precipitationPresentation : populationPresentation;
  const uninstall = presentation.install({ render, clear });
  const unviewport = onViewportChange(schedule);
  const resize = new ResizeObserver(schedule);
  resize.observe(document.querySelector("#map")!);
  const unlayers = Layers.subscribe(() => {
    if (!Layers.isOn(id)) clear();
  });
  // Observe attributes only: animation and camera updates must not restart the data upload.
  const observer = new MutationObserver(() => {
    if (!Layers.isOn(id) || stopped || attributeKey() === lastAttributes) return;
    preserveAnimation = true;
    try {
      Layers.draw(id);
    } finally {
      preserveAnimation = false;
    }
  });
  for (const group of observed) observer.observe(group, { attributes: true, attributeFilter: attributeNames });

  return {
    status: ({ diagnostics = true } = {}) => ({
      reason,
      activation,
      animating: !!frame,
      native: diagnostics ? renderer?.info() : undefined
    }),
    stop() {
      if (stopped) return;
      stopped = true;
      observer.disconnect();
      resize.disconnect();
      unviewport();
      unlayers();
      uninstall();
      if (active.get(id) === this) active.delete(id);
    }
  };
}
