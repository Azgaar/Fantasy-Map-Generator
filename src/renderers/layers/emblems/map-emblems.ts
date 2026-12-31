// The emblems layer: the shields in view are pictures on the canvas, their drawings are svg in #coas
import { forceCollide, forceSimulation, group as groupBy, type SimulationNodeDatum } from "d3";
import { CustomIcons } from "@/model/icons";
import type { Province } from "@/model/political/provinces-generator";
import type { State } from "@/model/political/states-generator";
import { CanvasLayer } from "@/renderers/canvas/canvas-layer";
import { SvgPictures } from "@/renderers/canvas/svg-pictures";
import { announceDrawn, FrameTask, RestTask } from "@/renderers/canvas/timing";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import type { Layer } from "@/renderers/layers/layer";
import { fitCanvas, type View, viewport } from "@/renderers/viewport/viewport";
import { type ViewportBounds, ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import type { Burg } from "@/types/burg";
import type { Emblem } from "@/types/emblems";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";

export type EmblemType = "state" | "province" | "burg";
type Owner = Burg | Province | State;

interface EmblemItem extends SimulationNodeDatum {
  id: string; // of its element
  drawing: string; // the id of its svg in #coas
  type: EmblemType;
  i: number;
  coa: Emblem;
  size: number;
  shift: number; // half of its side
  x: number;
  y: number;
  poleX: number;
  poleY: number;
}

const TYPES: EmblemType[] = ["burg", "province", "state"]; // the lowest first

// tuned for a 1536x754 map: ~50px for 15 states, ~20px for 115 provinces, ~8.5px for 450 burgs
const SIZING = {
  state: { extent: 40, min: 10, max: 100, expected: 15, countDivisor: 100, deficitDivisor: 200 },
  province: { extent: 100, min: 5, max: 70, expected: 115, countDivisor: 1000, deficitDivisor: 1000 },
  burg: { extent: 185, min: 2, max: 50, expected: 450, countDivisor: 1000, deficitDivisor: 1000 }
};
const [MIN_SHOWN, MAX_SHOWN] = [25, 300]; // px on the screen

const REST_MS = 100;
const SPARE_DRAWINGS = 200; // out of view, before it is worth a scan of the document to free them

class EmblemsLayer extends CanvasLayer<EmblemItem> {
  private readonly pictures = new SvgPictures(() => this.refresh());
  private readonly sizes = { burg: 0, province: 0, state: 0 };
  private visible: EmblemItem[] = [];
  private raised = ""; // the id of the emblem over the others
  private ink = "";
  private readonly placing = new FrameTask(() => this.place());
  private readonly painting = new FrameTask(() => this.paintAnew());
  private readonly resting = new RestTask(() => this.rest(), REST_MS);

  constructor() {
    super("emblems");
    EmblemRenderer.subscribe(() => this.refresh());
    CustomIcons.subscribe(icon => {
      this.pictures.expire(icon);
      this.refresh();
    });
  }

  /** Give all the emblems their places. It is heavy, so it takes a frame of its own */
  draw(layer: Layer): void {
    this.layer = layer;
    this.placing.request();
  }

  /** Put an emblem over the others */
  raise(type: EmblemType, i: number): void {
    if (this.raised === getId(type, i)) return;
    this.raised = getId(type, i);
    if (this.layer) this.follow();
  }

  getPlace(type: EmblemType, i: number): Point | null {
    const item = this.find(type, i);
    return item ? [item.x, item.y] : null;
  }

  /** Show an emblem at a point while it is dragged */
  move(type: EmblemType, i: number, [x, y]: Point): void {
    Object.assign(this.find(type, i) ?? {}, { x, y });
    this.updateStandIns();
    this.paint();
  }

  clear(): void {
    this.placing.cancel();
    this.visible = [];
    this.raised = "";
    this.paint();
    this.resting.cancel();
    super.clear();
    this.pictures.clear();
    freeDrawings([]);
  }

  paint(): void {
    if (!this.layer) return;
    const canvas = this.layer.getCanvas();
    fitCanvas(canvas);
    this.paintOn(canvas, viewport, viewport.ratio);
    this.resting.request();
  }

  getPicture(width: number, height: number): string {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    this.paintOn(canvas, { x: 0, y: 0, scale: width / options.map.graph.width, width, height }, 1);
    return canvas.toDataURL();
  }

  /** Put the drawings a copy of the map shows into its defs. The page keeps only those it had */
  async copyDrawings(copy: SVGSVGElement, defs: Element): Promise<void> {
    const shown = new Set(Array.from(copy.querySelectorAll('[data-layer="emblems"] use'), ({ id }) => id));
    await Promise.allSettled(
      this.items
        .filter(({ id }) => shown.has(id))
        .map(async ({ drawing, coa }) => {
          const isKept = findEl(drawing);
          await EmblemRenderer.trigger(drawing, coa);
          copy.getElementById(drawing)?.remove();
          defs.append(findEl(drawing)!.cloneNode(true));
          if (!isKept && !this.visible.some(item => item.drawing === drawing)) EmblemRenderer.remove(drawing);
        })
    );
  }

  /** The emblems that have not changed keep their places */
  protected follow(): void {
    this.show(ViewportLayers.getContext().bounds);
  }

  protected show(bounds: ViewportBounds): void {
    this.visible = this.getItemsIn(bounds);
    this.updateStandIns();
    for (const { drawing, coa } of this.visible) void EmblemRenderer.trigger(drawing, coa);

    const drawings = this.visible.map(({ drawing }) => drawing);
    this.pictures.trim(new Set(drawings));
    const spare = (findEl("coas")?.childElementCount ?? 0) - drawings.length;
    if (spare > Math.max(SPARE_DRAWINGS, drawings.length)) freeDrawings(drawings);
    this.paintAnew();
  }

  protected getItemsAt([x, y]: Point): EmblemItem[] {
    return this.visible.filter(item => Math.abs(item.x - x) <= item.shift && Math.abs(item.y - y) <= item.shift);
  }

  protected getItemsIn({ scale, x0, y0, x1, y1 }: ViewportBounds): EmblemItem[] {
    this.syncItems();
    const types = TYPES.filter(type => {
      const side = this.sizes[type] * scale;
      return side && (options.app.emblems.showAll || (side >= MIN_SHOWN && side <= MAX_SHOWN));
    });
    return this.items.filter(
      ({ type, x, y, shift }) =>
        types.includes(type) && x + shift >= x0 && x - shift <= x1 && y + shift >= y0 && y - shift <= y1
    );
  }

  protected toSvg(items: EmblemItem[]): string {
    const groups = Array.from(
      groupBy(items, ({ type }) => type),
      ([type, items]) => {
        const uses = items.map(({ id, drawing, i, x, y, size, shift }) => {
          const place = `x="${rn(x - shift, 2)}" y="${rn(y - shift, 2)}" width="${size}em" height="${size}em"`;
          return `<use id="${id}" data-i="${i}" href="#${drawing}" ${place}/>`;
        });
        return `<g id="${type}Emblems" data-group="${type}Emblems" font-size="${this.sizes[type]}">${uses.join("")}</g>`;
      }
    );
    return groups.join("");
  }

  private place(): void {
    if (!this.layer) return;
    log.time("drawEmblems");
    for (const type of TYPES) this.sizes[type] = getSize(type);
    this.items = [];
    this.syncItems();
    spread(this.items);

    const { "stroke-width": strokeWidth, ...style } = styles.emblems.attrs;
    this.ink = `stroke-width:${strokeWidth ?? 1}${this.styleCanvas(this.layer, style)}`;
    this.follow();
    log.timeEnd("drawEmblems");
  }

  /** The items of the map as it is now, the raised one and its type last */
  private syncItems(): void {
    const known = new Map(this.items.map(item => [item.id, item]));
    const items = TYPES.flatMap(type => getOwners(type).map(owner => this.getItem(type, owner)));
    const getRank = ({ id, type }: EmblemItem) => Number(id === this.raised) + Number(this.raised.startsWith(type));
    this.items = items
      .map(item => {
        const old = known.get(item.id);
        return old && isSame(old, item) ? old : item;
      })
      .sort((a, b) => getRank(a) - getRank(b));
  }

  private getItem(type: EmblemType, owner: Owner): EmblemItem {
    const { i } = owner;
    const coa = owner.coa!;
    const size = coa.size ?? 1;
    const [poleX, poleY] = getPole(owner);
    return {
      id: getId(type, i),
      drawing: `${type}COA${i}`,
      type,
      i,
      coa,
      size,
      shift: (this.sizes[type] * size) / 2,
      x: coa.x ?? poleX,
      y: coa.y ?? poleY,
      fx: coa.x,
      fy: coa.y,
      poleX,
      poleY
    };
  }

  private find(type: EmblemType, i: number): EmblemItem | undefined {
    return this.items.find(({ id }) => id === getId(type, i));
  }

  private refresh(): void {
    if (this.layer) this.painting.request();
  }

  private paintAnew(): void {
    this.requestPictures(false);
    this.paint();
  }

  private rest(): void {
    this.requestPictures(true);
    if (this.layer) announceDrawn(this.layer.getCanvas());
  }

  private requestPictures(atRest: boolean): void {
    const scale = viewport.scale * viewport.ratio;
    for (const { drawing, shift } of this.visible)
      this.pictures.request(drawing, { side: shift * 2 * scale, ink: this.ink, atRest });
  }

  private paintOn(canvas: HTMLCanvasElement, view: View, ratio: number): void {
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "medium";
    context.setTransform(view.scale * ratio, 0, 0, view.scale * ratio, view.x * ratio, view.y * ratio);
    for (const { drawing, x, y, shift } of this.visible) {
      const picture = this.pictures.get(drawing);
      if (picture) context.drawImage(picture, x - shift, y - shift, shift * 2, shift * 2);
    }
    context.resetTransform();
  }
}

export const MapEmblems = new EmblemsLayer();

const getId = (type: EmblemType, i: number) => `${type}Emblem${i}`;

/** Who has an emblem on the map: a zero size hides it there */
function getOwners(type: EmblemType): Owner[] {
  const owners: Owner[] = { burg: pack.burgs, province: pack.provinces, state: pack.states }[type];
  return owners.filter(({ i, removed, coa }) => i && !removed && coa && coa.size !== 0);
}

function getPole(owner: Owner): Point {
  if ("center" in owner) return owner.pole ?? pack.cells.p[owner.center];
  return [(owner as Burg).x, (owner as Burg).y];
}

// emblems shrink as their number grows, so that a crowded map does not turn into a wall of shields
function getSize(type: EmblemType): number {
  const { extent, min, max, expected, countDivisor, deficitDivisor } = SIZING[type];
  const { width, height } = options.map.graph;
  const count = getOwners(type).length;
  const crowding = 1 + count / countDivisor - (expected - count) / deficitDivisor;
  return rn(
    (minmax((height + width) / extent, min, max) / crowding) * styles.emblems.groups[`${type}Emblems`].options.size
  );
}

function isSame(a: EmblemItem, b: EmblemItem): boolean {
  return (["coa", "size", "fx", "fy", "poleX", "poleY"] as const).every(key => a[key] === b[key]);
}

/** Move the emblems apart */
function spread(items: EmblemItem[]): void {
  forceSimulation(items)
    .alphaDecay(0.2)
    .velocityDecay(0.6)
    .force(
      "collision",
      forceCollide<EmblemItem>().radius(({ shift }) => shift)
    )
    .stop()
    .tick(3);
}

/** Drop the drawings that neither the map nor a dialog shows */
function freeDrawings(shown: string[]): void {
  const used = new Set(shown);
  for (const use of document.querySelectorAll("use")) used.add(use.getAttribute("href")?.slice(1) ?? "");
  for (const { id } of Array.from(findEl("coas")?.children ?? [])) if (!used.has(id)) EmblemRenderer.remove(id);
}
