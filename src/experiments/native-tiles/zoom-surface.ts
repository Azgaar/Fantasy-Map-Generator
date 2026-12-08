import { Layers } from "@/renderers/layers";
import { onBeforeMapSnapshot } from "@/renderers/map-snapshot";
import { viewport } from "@/renderers/viewport/viewport";
import { onViewportSettled } from "@/ui/map/zoom";
import { ensureEl } from "@/utils/node-utils";

/** Separate the canvas from SVG painting only for wheel / trackpad zoom. */
export function createZoomSurface(terrain: SVGGElement) {
  const map = ensureEl<SVGSVGElement>("map");
  const viewbox = ensureEl<SVGGElement>("viewbox");
  const abort = new AbortController();
  let armed = false;
  let blocked = false;
  let surface: SVGSVGElement | undefined;
  let upper: SVGGElement | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let slot: SVGForeignObjectElement | undefined;
  let canvasStyle = "";
  const moved: { node: Element; parent: Element; next: Element | null; temporary: Element }[] = [];

  function restore() {
    for (const { node, parent, next, temporary } of moved.splice(0).reverse()) {
      // Registry reordering may already have returned a group to its canonical parent.
      if (node.parentElement !== temporary) continue;
      if (parent.isConnected) parent.insertBefore(node, next?.parentElement === parent ? next : null);
      else node.remove();
    }
    if (canvas && slot) {
      canvas.style.cssText = canvasStyle;
      if (slot.isConnected && canvas.isConnected) slot.append(canvas);
    }
    surface?.remove();
    surface = undefined;
    upper = undefined;
    canvas = undefined;
    slot = undefined;
  }

  function suspend() {
    if (armed) blocked = true;
    armed = false;
    restore();
  }

  function moveFollowing(anchor: Element, destination: Element) {
    let next = anchor.nextElementSibling;
    while (next) {
      const node = next;
      next = node.nextElementSibling;
      moved.push({ node, parent: node.parentElement!, next, temporary: destination });
      destination.append(node);
    }
  }

  function present(target: HTMLCanvasElement, original: SVGForeignObjectElement) {
    if (!armed || blocked) return;
    if (!surface) {
      // Other native layers retain their normal host until a shared multi-layer surface is measured.
      if (document.querySelector("[data-native-primitives]")) return;
      canvas = target;
      slot = original;
      canvasStyle = canvas.style.cssText;
      surface = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      surface.dataset.nativeZoom = "";
      surface.setAttribute("width", String(viewport.width));
      surface.setAttribute("height", String(viewport.height));
      surface.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:2";
      const computed = getComputedStyle(map);
      for (const name of [
        "fill",
        "fill-rule",
        "color",
        "font-family",
        "font-size",
        "shape-rendering",
        "text-rendering",
        "image-rendering"
      ])
        surface.style.setProperty(name, computed.getPropertyValue(name));
      upper = viewbox.cloneNode(false) as SVGGElement;
      upper.removeAttribute("id");
      surface.append(upper);
      moveFollowing(terrain, upper);
      moveFollowing(viewbox, surface);
      canvas.style.position = "fixed";
      canvas.style.left = "0";
      canvas.style.top = "0";
      canvas.style.zIndex = "1";
      canvas.style.opacity = String(styles.relief.attrs.opacity ?? 1);
      document.body.append(canvas, surface);
    }
    upper!.setAttribute("transform", viewbox.getAttribute("transform") ?? "");
  }

  map.addEventListener(
    "wheel",
    () => {
      if (!blocked) armed = true;
    },
    { capture: true, passive: true, signal: abort.signal }
  );
  // Restore the original event targets before clicks, drags, shortcuts and resizing.
  document.addEventListener("pointerdown", suspend, { capture: true, signal: abort.signal });
  document.addEventListener("keydown", suspend, { capture: true, signal: abort.signal });
  window.addEventListener("resize", suspend, { signal: abort.signal });
  const unlayers = Layers.subscribe(suspend);
  const unsnapshot = onBeforeMapSnapshot(suspend);
  const unsettled = onViewportSettled(() => {
    armed = false;
    blocked = false;
    restore();
  });

  return {
    present,
    suspend,
    get active() {
      return !!surface;
    },
    stop() {
      suspend();
      abort.abort();
      unlayers();
      unsnapshot();
      unsettled();
    }
  };
}
