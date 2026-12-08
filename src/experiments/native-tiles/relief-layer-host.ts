import { dragEnable, select } from "d3";
import { Icons } from "@/model/icons";
import type { ReliefIcon } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import { installReliefPresentation, renderReliefNow } from "@/renderers/draw-relief-icons";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { Dialog } from "@/ui/dialog/dialog";
import { onViewportChange, onViewportSettled } from "@/ui/map/zoom";
import { ensureEl } from "@/utils/node-utils";
import { NativeRelief } from "./real-relief";
import { withReliefTarget } from "./relief-picking";
import { ReliefSurfaceCache } from "./relief-surface-cache";
import { WorkerRelief } from "./worker-relief";
import { createZoomSurface } from "./zoom-surface";

let active: ReturnType<typeof createHost> | undefined;

/** Experimental opt-in; native individual editing, SVG for other modes. */
export function enable({
  retentionMs = 30_000,
  zoomSurface = true,
  backend = "main"
}: {
  retentionMs?: number;
  zoomSurface?: boolean;
  backend?: "main" | "worker" | "prepared" | "cached";
} = {}) {
  if (!Number.isFinite(retentionMs) || retentionMs < 0 || retentionMs > 30_000)
    throw new Error("Invalid retention window");
  active?.stop();
  active = createHost(retentionMs, zoomSurface, backend);
  Layers.show("relief");
  return active;
}

export function inspect() {
  return active?.status();
}

function createHost(retentionMs: number, zoomSurface: boolean, backend: "main" | "worker" | "prepared" | "cached") {
  let activation:
    | {
        started: number;
        kind: "build" | "update" | "reuse";
        syncMs?: number;
        iconsMs?: number;
        rendererMs?: number;
        replaceMs?: number;
        drawSubmitMs?: number;
        attachedMs?: number;
        firstFrameMs?: number;
        secondFrameMs?: number;
      }
    | undefined;
  let sampleFrame = 0;
  let retentionTimer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let cache: ReliefSurfaceCache | undefined;
  let refinement: ReturnType<typeof setTimeout> | undefined;
  const pointers = new Set<number>();
  let renderer: NativeRelief | WorkerRelief | undefined;
  let buildAbort: AbortController | undefined;
  let lost: (() => void) | undefined;
  let slot: SVGForeignObjectElement | undefined;
  let revision = 0;
  let pending = false;
  let stopped = false;
  let editing = false;
  let ownsEditor = false;
  let nativeEditing = false;
  let entryRevision = 0;
  let forwarding = false;
  let dragging = false;
  let failure = "";
  let reason = "loading";
  let painted = "";
  let artworkIssue = checkArtwork();
  const abort = new AbortController();
  const map = ensureEl<SVGSVGElement>("map");
  const terrain = Layers.get("relief").getEl();
  const surface = zoomSurface && backend !== "cached" ? createZoomSurface(terrain) : undefined;
  let styleKey = JSON.stringify(styles.relief);

  function release() {
    clearTimeout(refinement);
    surface?.suspend();
    cancelDrag();
    clearTimeout(retentionTimer);
    retentionTimer = undefined;
    cancelAnimationFrame(sampleFrame);
    revision++;
    buildAbort?.abort();
    buildAbort = undefined;
    pending = false;
    slot?.remove();
    slot = undefined;
    if (renderer) {
      if (lost) renderer.canvas.removeEventListener("webglcontextlost", lost);
      renderer.destroy();
    }
    lost = undefined;
    renderer = undefined;
    cache = undefined;
    painted = "";
    reason = "svg";
    artworkIssue = checkArtwork();
  }

  function cancelDrag() {
    if (!dragging) return;
    dragging = false;
    select(window).on(".drag", null);
    dragEnable(window, false);
  }

  function clear() {
    entryRevision++;
    cancelDrag();
    if (ownsEditor) {
      ownsEditor = false;
      nativeEditing = false;
      Dialog.close("reliefEditor");
    }
    release();
  }

  function invalidate() {
    clearTimeout(refinement);
    cache?.invalidate();
    surface?.suspend();
    if (pending) release();
    artworkIssue = checkArtwork();
    dirty = true;
    painted = "";
    cancelAnimationFrame(sampleFrame);
    activation = { started: performance.now(), kind: "update" };
  }

  function park() {
    clearTimeout(refinement);
    cache?.invalidate();
    surface?.suspend();
    cancelDrag();
    if (pending) release();
    slot?.remove();
    renderer?.canvas.remove();
    slot = undefined;
    painted = "";
    if (renderer && retentionTimer === undefined) {
      retentionTimer = setTimeout(() => {
        release();
        renderReliefNow();
      }, retentionMs);
    }
  }

  function checkArtwork() {
    if ((pack.relief ?? []).some(icon => "icon" in icon)) return "custom artwork";
    const supported = new Set(["simple", "colored"]);
    if (
      !supported.has(styles.relief.options.set) ||
      (pack.relief ?? []).some(icon => "set" in icon && icon.set && !supported.has(icon.set))
    )
      return "artwork set";
    return "";
  }

  function fallback() {
    if (failure) return failure;
    if (
      cache &&
      renderer instanceof NativeRelief &&
      Math.max(viewport.width, viewport.height) * devicePixelRatio > renderer.maxSurfaceSize
    )
      return "viewport size";
    if (editing || options.app.mode || (Dialog.isOpen("reliefEditor") && !nativeEditing)) return "editing";
    if (styles.map.attrs.filter || styles.relief.attrs.filter || styles.relief.attrs.mask) return "effect";
    return artworkIssue;
  }

  function render(root: SVGGElement): boolean {
    const unsupported = fallback();
    if (unsupported) {
      if (unsupported === "editing") park();
      else if (renderer || pending) release();
      reason = unsupported;
      return false;
    }
    clearTimeout(retentionTimer);
    retentionTimer = undefined;
    if (renderer && dirty) {
      const start = performance.now();
      const compatible = renderer.syncInstances();
      if (activation) activation.syncMs = performance.now() - start;
      dirty = false;
      if (!compatible) release();
    }
    if (!renderer) {
      reason = "loading";
      if (!pending) void build();
      // Keep any existing SVG while loading; an empty layer waits for the GPU build.
      return true;
    }
    if (!slot) {
      slot = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
      slot.dataset.nativeRelief = "";
      slot.style.pointerEvents = "none";
      renderer.canvas.style.cssText = "display:block;pointer-events:none;opacity:1";
      slot.append(renderer.canvas);
    }
    const attaching = root.firstElementChild !== slot || root.childElementCount !== 1;
    if (attaching) {
      const start = performance.now();
      root.replaceChildren(slot);
      if (activation) activation.replaceMs = performance.now() - start;
    }
    const { x, y, scale, width, height } = viewport;
    const camera = `${x},${y},${scale},${width},${height},${devicePixelRatio}`;
    if (camera === painted) {
      reason = "native";
      return true;
    }
    const cached = cache?.plan(viewport, devicePixelRatio);
    const source = cached?.view ?? viewport;
    if (!cached || cached.repaint || attaching) {
      slot.setAttribute(
        "transform",
        `matrix(${1 / source.scale} 0 0 ${1 / source.scale} ${-source.x / source.scale} ${-source.y / source.scale})`
      );
      slot.setAttribute("width", String(source.width));
      slot.setAttribute("height", String(source.height));
    }
    surface?.present(renderer.canvas, slot);
    const draw = performance.now();
    if (!cached || cached.repaint) {
      if (renderer instanceof NativeRelief) renderer.draw(source);
      else renderer.draw();
    }
    if (activation && activation.attachedMs === undefined) {
      const sample = activation;
      sample.drawSubmitMs = performance.now() - draw;
      sample.attachedMs = performance.now() - sample.started;
      sampleFrame = requestAnimationFrame(() => {
        sample.firstFrameMs = performance.now() - sample.started;
        sampleFrame = requestAnimationFrame(() => {
          sample.secondFrameMs = performance.now() - sample.started;
        });
      });
    }
    painted = camera;
    reason = "native";
    return true;
  }

  async function build() {
    cancelAnimationFrame(sampleFrame);
    activation = { started: performance.now(), kind: "build" };
    const sample = activation;
    pending = true;
    const token = ++revision;
    const controller = new AbortController();
    buildAbort = controller;
    let candidate: NativeRelief | WorkerRelief | undefined;
    try {
      await Icons.require(Relief.requiredIconSets(pack.relief, styles.relief.options.set));
      sample.iconsMs = performance.now() - sample.started;
      if (stopped || token !== revision) return;
      candidate =
        backend === "worker"
          ? await WorkerRelief.create(controller.signal)
          : await NativeRelief.create(
              true,
              backend === "prepared" || backend === "cached" ? controller.signal : undefined
            );
      sample.rendererMs = performance.now() - sample.started - sample.iconsMs;
      if (stopped || token !== revision || fallback() || !Layers.isOn("relief")) {
        candidate.destroy();
        return;
      }
      renderer = candidate;
      if (backend === "cached" && candidate instanceof NativeRelief)
        cache = new ReliefSurfaceCache(candidate.maxSurfaceSize);
      dirty = false;
      lost = () => {
        if (renderer !== candidate) return;
        failure = "context lost";
        release();
        renderReliefNow();
      };
      candidate.canvas.addEventListener("webglcontextlost", lost);
    } catch (error) {
      candidate?.destroy();
      if (token === revision) failure = String(error);
    } finally {
      if (!stopped && token === revision) {
        pending = false;
        renderReliefNow();
      }
    }
  }

  const uninstall = installReliefPresentation({ render, invalidate, clear });
  const unsubscribe = onViewportChange(() => {
    cancelDrag();
    const unsupported = fallback();
    if (renderer || (unsupported && reason !== unsupported)) renderReliefNow();
    if (cache) refineWhenQuiet();
  });
  function refineWhenQuiet() {
    clearTimeout(refinement);
    if (pointers.size || !cache?.needsRefinement(viewport, devicePixelRatio) || !Layers.isOn("relief")) return;
    refinement = setTimeout(() => {
      if (stopped || pointers.size || !cache?.needsRefinement(viewport, devicePixelRatio)) return;
      cache.invalidate();
      painted = "";
      renderReliefNow();
    }, 250);
  }
  const unsettled = onViewportSettled(refineWhenQuiet);
  if (backend === "cached") {
    map.addEventListener(
      "pointerdown",
      event => {
        pointers.add(event.pointerId);
        clearTimeout(refinement);
      },
      { capture: true, signal: abort.signal }
    );
    map.addEventListener("wheel", () => clearTimeout(refinement), {
      capture: true,
      passive: true,
      signal: abort.signal
    });
    for (const type of ["pointerup", "pointercancel"] as const)
      window.addEventListener(
        type,
        event => {
          pointers.delete(event.pointerId);
          refineWhenQuiet();
        },
        { capture: true, signal: abort.signal }
      );
    window.addEventListener(
      "blur",
      () => {
        pointers.clear();
        refineWhenQuiet();
      },
      { signal: abort.signal }
    );
  }
  const unlayers = Layers.subscribe(renderReliefNow);
  const attributes = new MutationObserver(() => {
    const key = JSON.stringify(styles.relief);
    if (key !== styleKey) {
      styleKey = key;
      invalidate();
    }
    renderReliefNow();
  });
  attributes.observe(terrain, { attributes: true, attributeFilter: ["opacity", "stroke", "filter", "mask"] });
  attributes.observe(map, { attributes: true, attributeFilter: ["filter", "width", "height"] });

  function enterEditing() {
    editing = true;
    park();
    renderReliefNow();
  }

  async function openPicked(icon: ReliefIcon) {
    const request = ++entryRevision;
    const { ReliefEditor } = await import("@/controllers/physical/relief/relief-editor");
    if (stopped || request !== entryRevision || !Layers.isOn("relief") || !pack.relief.includes(icon)) return;
    ReliefEditor.openIcon(icon, {
      onModeChange: individual => {
        if (stopped || request !== entryRevision) return;
        cancelDrag();
        ownsEditor = true;
        nativeEditing = individual;
        renderReliefNow();
      },
      onClose: () => {
        if (request !== entryRevision) return;
        cancelDrag();
        ownsEditor = false;
        nativeEditing = false;
        if (!stopped) renderReliefNow();
      }
    });
  }

  function interactive() {
    return !stopped && !forwarding && !!renderer && reason === "native" && !fallback() && !options.map.viewOnly;
  }

  map.addEventListener(
    "click",
    event => {
      if (!interactive() || event.defaultPrevented || event.button !== 0) return;
      withReliefTarget(terrain, event.clientX, event.clientY, icon => {
        event.stopImmediatePropagation();
        event.preventDefault();
        void openPicked(icon);
      });
    },
    { capture: true, signal: abort.signal }
  );

  map.addEventListener(
    "mousedown",
    event => {
      if (!interactive() || !nativeEditing || !Dialog.isOpen("reliefEditor") || event.button || event.ctrlKey) return;
      withReliefTarget(terrain, event.clientX, event.clientY, (_icon, target) => {
        event.stopImmediatePropagation();
        event.preventDefault();
        forwarding = true;
        try {
          target.dispatchEvent(
            new MouseEvent("mousedown", {
              bubbles: true,
              cancelable: true,
              view: window,
              clientX: event.clientX,
              clientY: event.clientY,
              button: event.button,
              buttons: event.buttons,
              shiftKey: event.shiftKey,
              altKey: event.altKey,
              metaKey: event.metaKey
            })
          );
          dragging = true;
        } finally {
          forwarding = false;
        }
      });
    },
    { capture: true, signal: abort.signal }
  );
  window.addEventListener(
    "mouseup",
    () => {
      dragging = false;
    },
    { capture: true, signal: abort.signal }
  );
  window.addEventListener("blur", cancelDrag, { signal: abort.signal });

  const session = {
    status: ({ diagnostics = true } = {}) => ({
      reason: Layers.isOn("relief") ? reason : "hidden",
      pending,
      backend,
      nativeEditing,
      zoomSurface: surface?.active ?? false,
      dragging,
      retained: retentionTimer !== undefined && !!renderer,
      native: diagnostics ? renderer?.info() : undefined,
      cache: diagnostics ? cache?.info() : undefined,
      nodes: terrain.childElementCount,
      activation: activation ? { ...activation } : undefined
    }),
    enterEditing,
    resume: () => {
      editing = false;
      failure = "";
      invalidate();
      if (activation) activation.kind = "reuse";
      renderReliefNow();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      surface?.stop();
      abort.abort();
      unsubscribe();
      unsettled();
      unlayers();
      attributes.disconnect();
      uninstall();
      if (active === session) active = undefined;
    }
  };
  return session;
}
