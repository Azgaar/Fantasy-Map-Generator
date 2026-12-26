// A map layer of icons: on a canvas for the screen, as svg for the pointer and for exports
import type { IconSetId } from "@/model/icon-sets";
import { CustomIcons, Icons } from "@/model/icons";
import type { CanvasDrawing, Layer } from "@/renderers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import {
  type Box,
  boundsIntersect,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { type IconLook, IconPainter, type Sprite } from "./icon-painter";
import { StandIns } from "./stand-ins";

interface LayerStyle {
  opacity?: number | null;
  filter?: string | null;
  mask?: string | null;
}

// These filters look beyond a pixel, so they need the whole layer; any other goes into the pictures, as a screen is slow to filter
const NEIGHBOURLY = /url|blur|shadow/;

export abstract class IconLayer<Icon extends Sprite = Sprite> implements CanvasDrawing {
  private layer: Layer | null = null; // null while it is off
  private icons: Icon[] = []; // as of the last draw
  private painter: IconPainter | null = null;
  private standIns: StandIns | null = null;
  private standing: readonly Icon["id"][] = [];
  private turn = 0; // a draw waiting for its icon sets gives way to a later one
  private frameId: number | null = null;

  protected get isOn(): boolean {
    return this.layer !== null;
  }

  constructor(readonly id: "relief" | "burgIcons" | "markers") {
    ViewportLayers.register({ id, render: context => this.exportTo(context) });
    CustomIcons.subscribe(symbol => {
      if (this.icons.some(({ art }) => art.symbol === symbol)) this.redraw();
    });
  }

  /** The icon sets the layer draws with */
  abstract getIconSets(): IconSetId[];

  /** Every icon of the layer, the lowest first */
  protected abstract collect(): Icon[];

  /** The same icons as svg, in the order given */
  protected abstract toSvg(icons: Icon[]): string;

  /** How large the icons are at a zoom scale, of their own size */
  protected getSize(_scale: number): number {
    return 1;
  }

  /** What the style asks of the layer as a whole */
  protected getStyle(): LayerStyle {
    return {};
  }

  async draw(layer: Layer): Promise<void> {
    this.layer = layer;
    const turn = ++this.turn;
    const sets = this.getIconSets();
    if (!Icons.areSettled(sets)) await Icons.loadAll(sets); // settled icons draw at once, within the caller's log group
    if (turn !== this.turn) return;

    log.time(`draw ${this.id}`);
    this.icons = this.collect();
    this.painter ??= this.createPainter(layer.getCanvas());
    void this.painter.show(this.icons, this.applyStyle(layer));
    this.standIns ??= new StandIns(layer.getEl());
    this.standIns.prune();
    this.stand(this.icons.filter(({ id }) => this.standing.includes(id))); // they follow their icons
    log.timeEnd(`draw ${this.id}`);
  }

  /** Draw again on the next frame, however many times it is asked for until then */
  redraw(): void {
    this.frameId ??= requestAnimationFrame(() => {
      this.frameId = null;
      if (this.layer) void this.draw(this.layer);
    });
  }

  clear(): void {
    this.turn++;
    this.layer?.getEl().replaceChildren();
    this.layer = null;
    this.icons = [];
    this.standing = [];
    this.standIns = null;
    this.painter?.clear();
  }

  paint(): void {
    this.painter?.paint();
  }

  getPicture(width: number, height: number): string {
    return this.painter?.getPicture(width, height) ?? "";
  }

  /** Put the icons at a map point, or the one of an element id, into the layer's group, unseen: a hit on one follows its art, as if the map were svg */
  standIn(place: Point | string): boolean {
    const icons = this.icons.filter(icon => {
      if (typeof place === "string") return icon.id === place;
      const [x, y] = place;
      return boundsIntersect(this.getBox(icon), { x0: x, y0: y, x1: x, y1: y });
    });
    if (icons.map(({ id }) => id).join() === this.standing.join()) return false;
    this.stand(icons);
    return true;
  }

  /** The part of the map an icon takes */
  protected getBox({ x, y, scale, art }: Icon, zoom = viewport.scale): Box {
    const size = scale * this.getSize(zoom);
    const [x0, y0] = [x + art.left * size, y + art.top * size];
    return { x0, y0, x1: x0 + art.side * size, y1: y0 + art.side * size };
  }

  private createPainter(canvas: HTMLCanvasElement): IconPainter {
    canvas.addEventListener("webglcontextrestored", () => this.redraw());
    return new IconPainter(canvas, zoom => this.getSize(zoom));
  }

  /** The canvas takes the style of the layer as a whole, the painter what goes into the pictures */
  private applyStyle(layer: Layer): IconLook {
    const { opacity, filter, mask } = this.getStyle();
    const { stroke, color, fontFamily } = getComputedStyle(layer.getEl());
    const isPaint = filter && !NEIGHBOURLY.test(filter);
    const canvas = layer.getCanvas();
    canvas.style.opacity = String(opacity ?? 1);
    canvas.style.filter = isPaint ? "" : (filter ?? "");
    return {
      ink: `stroke:${stroke};color:${color};font-family:${fontFamily}${isPaint ? `;filter:${filter}` : ""}`,
      clip: mask === "url(#land)" ? "land" : mask === "url(#water)" ? "water" : null
    };
  }

  private stand(icons: Icon[]): void {
    this.standing = icons.map(({ id }) => id);
    this.standIns?.show(this.toSvg(icons));
  }

  /** The icons as vectors, for a copy of the map */
  private exportTo({ root, bounds }: ViewportRenderContext): void {
    if (root === document) return;
    const group = root.querySelector(`[data-layer="${this.id}"]`);
    if (!group) return;
    const shown = this.collect().filter(icon => boundsIntersect(this.getBox(icon, bounds.scale), bounds));
    group.innerHTML = this.toSvg(shown);
  }
}
