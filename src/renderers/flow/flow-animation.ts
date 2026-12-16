// The live form of the flow layers: particles carried by a flow, their trails on a canvas over the Map.
// One loop moves every flow; it stops with the last of them.
// A flow of the sea keeps its trails on a canvas of their own: the one shown is their copy with the land wiped off
import { is3dView } from "@/renderers/view-mode";
import { viewport } from "@/renderers/viewport/viewport";
import { addStyle, ensureEl } from "@/utils/node-utils";
import { FlowField } from "./flow-field";

export interface FlowLook {
  colors: readonly string[]; // from a low tone to a high one: dry and wet, cold, neither and warm, or the wind's forces
  opacity: number;
  density: number;
  length: number; // of the trails
  speed: number;
  width: number;
}

interface LiveFlow {
  field: FlowField;
  look: FlowLook;
  canvas: HTMLCanvasElement; // the one shown
  context: CanvasRenderingContext2D; // of the trails: on the canvas shown, or on one of their own under a cover
  x: Float32Array; // particles, in Map coordinates
  y: Float32Array;
  age: Uint16Array; // frames left to live
  alive: number;
  land: Path2D | undefined; // in Map coordinates: where the trails are not shown
  cover: HTMLCanvasElement | undefined; // the land as the view shows it, fading out to the sea
}

interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const FRAME = 1000 / 30; // ms: the loop is capped at 30 frames a second
const SETTLE = 200; // ms the view rests before the particles return
const PARTICLE_AREA = 560; // screen px² a particle has to itself at density 1
const MAX_PARTICLES = 12000;
const LIFE = [50, 140]; // frames
const STEP = 1.1; // screen px a frame at the pace, at speed 1 and scale 1
const LEVELS = [0.5, 0.65, 0.8, 1]; // trail brightness by speed
const MAX_PIXEL_RATIO = 2;
const SHORE = 10; // screen px at scale 1: how far off the shore the trails begin to fade
const FADE = 3; // fills of the land with its blurred shadow: each deepens the fade at the shore

addStyle("flow", /* css */ `.flow { position: absolute; top: 0; left: 0; pointer-events: none; }`);

class FlowAnimationModule {
  private readonly flows = new Map<string, LiveFlow>();
  private frameId: number | null = null;
  private drawnAt = 0;
  private movedAt = 0;
  private view = "";
  private idle = false;

  /** show a flow, or replace the one shown under the same id; its trails fade towards the `land` and leave it clear */
  start(id: string, field: FlowField, look: FlowLook, land?: Path2D): void {
    const canvas = this.flows.get(id)?.canvas ?? this.addCanvas(id);
    const context = (land ? document.createElement("canvas") : canvas).getContext("2d")!;
    const flow: LiveFlow = {
      field,
      look,
      canvas,
      context,
      x: new Float32Array(0),
      y: new Float32Array(0),
      age: new Uint16Array(0),
      alive: 0,
      land,
      cover: undefined
    };
    this.flows.set(id, flow);
    this.fit(flow);
    this.seed(flow);
    this.frameId ??= requestAnimationFrame(this.tick);
  }

  stop(id: string): void {
    this.flows.get(id)?.canvas.remove();
    this.flows.delete(id);
    if (this.flows.size || this.frameId === null) return;
    cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  /** stop the flows of layers that are no longer on: a loaded Map restores its layers without erasing any */
  keepOnly(ids: readonly string[]): void {
    for (const id of [...this.flows.keys()]) if (!ids.includes(id)) this.stop(id);
  }

  isOn(id: string): boolean {
    return this.flows.has(id);
  }

  private readonly tick = (now: number): void => {
    this.frameId = requestAnimationFrame(this.tick);
    if (now - this.drawnAt < FRAME - 2) return;
    this.drawnAt = now;

    // the 3D views and the edit modes show no flow
    const idle = is3dView() || Boolean(options.app.mode);
    if (idle !== this.idle) {
      this.idle = idle;
      for (const flow of this.flows.values()) idle ? this.clear(flow) : this.seed(flow);
    }
    if (idle) return;

    // a moved view clears the trails; the particles return when it settles
    const view = `${viewport.scale} ${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`;
    if (view !== this.view) {
      this.view = view;
      this.movedAt = now;
      for (const flow of this.flows.values()) this.fit(flow);
      return;
    }
    if (this.movedAt) {
      if (now - this.movedAt < SETTLE) return;
      this.movedAt = 0;
      for (const flow of this.flows.values()) this.seed(flow);
    }

    for (const flow of this.flows.values()) this.draw(flow);
  };

  private draw(flow: LiveFlow): void {
    const { field, look, canvas, context, x, y, age } = flow;
    const { scale } = viewport;
    const ratio = canvas.width / viewport.width;
    const trails = context.canvas;

    // the trails fade
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = "destination-in";
    context.fillStyle = `rgba(0, 0, 0, ${Math.max(0.5, 1 - 0.035 / look.length)})`;
    context.fillRect(0, 0, trails.width, trails.height);
    context.globalCompositeOperation = "source-over";

    context.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * viewport.x, ratio * viewport.y);
    context.lineWidth = look.width / scale;
    context.lineCap = "round";

    const stride = (STEP * look.speed) / Math.sqrt(scale);
    const tones = look.colors.length;
    const paths = Array.from({ length: tones * LEVELS.length }, () => new Path2D());
    const bounds = this.getBounds(field);

    for (let p = 0; p < flow.alive; p++) {
      const flowHere = age[p] ? field.at(x[p], y[p]) : null;
      if (!flowHere) {
        this.place(flow, p, bounds);
        continue;
      }
      age[p]--;
      const speed = Math.hypot(flowHere[0], flowHere[1]);
      const toX = x[p] + flowHere[0] * stride;
      const toY = y[p] + flowHere[1] * stride;
      const level = Math.min(LEVELS.length - 1, Math.floor(speed * LEVELS.length * 0.8));
      const tone = FlowField.getShade(field.toneAt(x[p], y[p]), tones);
      const path = paths[tone * LEVELS.length + level];
      path.moveTo(x[p], y[p]);
      path.lineTo(toX, toY);
      x[p] = toX;
      y[p] = toY;
    }

    paths.forEach((path, index) => {
      context.strokeStyle = look.colors[Math.floor(index / LEVELS.length)];
      context.globalAlpha = look.opacity * LEVELS[index % LEVELS.length];
      context.stroke(path);
    });
    context.globalAlpha = 1;

    if (!flow.cover) return;
    const shown = canvas.getContext("2d")!;
    shown.globalCompositeOperation = "copy";
    shown.drawImage(trails, 0, 0);
    shown.globalCompositeOperation = "destination-out";
    shown.drawImage(flow.cover, 0, 0);
  }

  /** as many particles as the Map shown on screen has room for, each at a new place */
  private seed(flow: LiveFlow): void {
    this.clear(flow);
    this.cover(flow);
    const bounds = this.getBounds(flow.field);
    const area = (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0) * viewport.scale ** 2;
    const count = Math.min(MAX_PARTICLES, Math.round((Math.max(0, area) / PARTICLE_AREA) * flow.look.density));
    if (flow.x.length < count) {
      flow.x = new Float32Array(count);
      flow.y = new Float32Array(count);
      flow.age = new Uint16Array(count);
    }
    flow.alive = count;
    for (let p = 0; p < count; p++) this.place(flow, p, bounds);
  }

  private place(flow: LiveFlow, p: number, bounds: Bounds): void {
    flow.x[p] = bounds.x0 + Math.random() * (bounds.x1 - bounds.x0);
    flow.y[p] = bounds.y0 + Math.random() * (bounds.y1 - bounds.y0);
    flow.age[p] = LIFE[0] + Math.random() * (LIFE[1] - LIFE[0]);
  }

  /** the part of the Map on screen */
  private getBounds({ width, height }: FlowField): Bounds {
    const { scale, x, y } = viewport;
    return {
      x0: Math.max(0, -x / scale),
      y0: Math.max(0, -y / scale),
      x1: Math.min(width, (viewport.width - x) / scale),
      y1: Math.min(height, (viewport.height - y) / scale)
    };
  }

  private fit(flow: LiveFlow): void {
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    const { canvas } = flow;
    for (const sized of new Set([canvas, flow.context.canvas])) {
      sized.width = Math.round(viewport.width * ratio); // setting the size clears the canvas
      sized.height = Math.round(viewport.height * ratio);
    }
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
  }

  /** draw the land as the view shows it; its shadow on the sea is where the trails fade */
  private cover(flow: LiveFlow): void {
    if (!flow.land) return;
    const { scale } = viewport;
    flow.cover ??= document.createElement("canvas");
    const { cover } = flow;
    cover.width = flow.canvas.width; // setting the size clears the canvas
    cover.height = flow.canvas.height;
    const ratio = cover.width / viewport.width;
    const context = cover.getContext("2d")!;
    context.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * viewport.x, ratio * viewport.y);
    context.shadowColor = "#000";
    context.shadowBlur = SHORE * Math.sqrt(scale) * ratio; // as the trails, it grows slower than the scale
    for (let fill = 0; fill < FADE; fill++) context.fill(flow.land, "evenodd");
  }

  private clear({ canvas, context }: LiveFlow): void {
    for (const cleared of new Set([canvas.getContext("2d")!, context])) {
      cleared.setTransform(1, 0, 0, 1, 0, 0);
      cleared.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  private addCanvas(id: string): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.id = `${id}Flow`;
    canvas.className = "flow";
    ensureEl("map").after(canvas);
    return canvas;
  }
}

export const FlowAnimation = new FlowAnimationModule();
