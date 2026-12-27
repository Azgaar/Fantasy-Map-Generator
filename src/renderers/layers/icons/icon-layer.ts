// A map layer of icons, all of them drawn with every frame
import type { IconSetId } from "@/model/icon-sets";
import { CustomIcons, Icons } from "@/model/icons";
import { CanvasLayer } from "@/renderers/canvas/canvas-layer";
import type { Layer } from "@/renderers/layers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import { type Box, boundsIntersect, type ViewportBounds } from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { type IconLook, IconPainter, type Sprite } from "./icon-painter";

interface LayerStyle {
  opacity?: number | null;
  filter?: string | null;
  mask?: string | null;
}

// These filters look beyond a pixel, so they need the whole layer; any other goes into the pictures, as a screen is slow to filter
const NEIGHBOURLY = /url|blur|shadow/;

export abstract class IconLayer<Icon extends Sprite = Sprite> extends CanvasLayer<Icon> {
  private painter: IconPainter | null = null;
  private turn = 0; // a draw waiting for its icon sets gives way to a later one
  private frameId: number | null = null;

  constructor(id: "relief" | "burgIcons" | "markers") {
    super(id);
    CustomIcons.subscribe(symbol => {
      if (this.items.some(({ art }) => art.symbol === symbol)) this.redraw();
    });
  }

  /** The icon sets the layer draws with */
  abstract getIconSets(): IconSetId[];

  /** Every icon of the layer, the lowest first */
  protected abstract collect(): Icon[];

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
    this.items = this.collect();
    this.painter ??= new IconPainter(
      layer.getCanvas(),
      () => this.redraw(),
      scale => this.getSize(scale)
    );
    void this.painter.show(this.items, this.applyStyle(layer));
    this.updateStandIns();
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
    super.clear();
    this.painter?.clear();
  }

  paint(): void {
    this.painter?.paint();
  }

  getPicture(width: number, height: number): string {
    return this.painter?.getPicture(width, height) ?? "";
  }

  protected getItemsAt([x, y]: Point): Icon[] {
    return this.items.filter(icon => boundsIntersect(this.getBox(icon), { x0: x, y0: y, x1: x, y1: y }));
  }

  protected getItemsIn(bounds: ViewportBounds): Icon[] {
    return this.collect().filter(icon => boundsIntersect(this.getBox(icon, bounds.scale), bounds));
  }

  /** The part of the map an icon takes */
  protected getBox({ x, y, scale, art }: Icon, zoom = viewport.scale): Box {
    const size = scale * this.getSize(zoom);
    const [x0, y0] = [x + art.left * size, y + art.top * size];
    return { x0, y0, x1: x0 + art.side * size, y1: y0 + art.side * size };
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
}
