// A map layer shown on a canvas. The pointer, the editors and a copy of the map get its items as svg
import type { CanvasDrawing, Layer } from "@/renderers/layers/layer";
import {
  type ViewportBounds,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { StandIns } from "./stand-ins";

interface CanvasItem {
  id: string | number;
}

const HELD = ".draggable, .drag"; // an editor drags or highlights it

export abstract class CanvasLayer<Item extends CanvasItem> implements CanvasDrawing {
  protected layer: Layer | null = null; // null while it is off
  protected items: Item[] = []; // as of the last draw, the lowest first
  private readonly standIns = new StandIns();
  private standing: Item["id"][] = [];

  constructor(readonly id: "relief" | "burgIcons" | "labels" | "markers") {
    ViewportLayers.register({ id, render: context => this.render(context) });
  }

  abstract paint(): void;

  /** The items that may be at a map point */
  protected abstract getItemsAt(point: Point): Item[];

  /** The items a map shows of its part */
  protected abstract getItemsIn(bounds: ViewportBounds): Item[];

  /** Items as svg, in the order given */
  protected abstract toSvg(items: Item[]): string;

  /** Another part of the map is on screen: for a canvas that does not have all the items */
  protected show(_bounds: ViewportBounds): void {}

  clear(): void {
    this.layer?.getEl().replaceChildren();
    this.layer = null;
    this.items = [];
    this.standing = [];
    this.standIns.clear();
  }

  /** Put the items at a map point, or the one of an element id, into the group of the layer, unseen: a hit on one follows its art, as if the map were svg */
  standIn(place: Point | string): boolean {
    const found = typeof place === "string" ? this.items.filter(({ id }) => id === place) : this.getItemsAt(place);
    const held = this.layer?.getEl().querySelectorAll(HELD) ?? [];
    const ids = new Set([...found, ...held].map(({ id }) => id));
    const items = this.items.filter(({ id }) => ids.has(id));
    if (items.map(({ id }) => id).join() === this.standing.join()) return false;
    this.stand(items);
    return true;
  }

  /** The stand-ins follow their items as they are now */
  protected updateStandIns(): void {
    this.standIns.prune();
    this.stand(this.items.filter(({ id }) => this.standing.includes(id)));
  }

  private stand(items: Item[]): void {
    this.standing = items.map(({ id }) => id);
    if (this.layer) this.standIns.show(this.layer.getEl(), this.toSvg(items));
  }

  private render({ root, bounds }: ViewportRenderContext): void {
    if (root === document) return void (this.layer && this.show(bounds));
    const group = root.querySelector(`[data-layer="${this.id}"]`);
    if (group) group.innerHTML = this.toSvg(this.getItemsIn(bounds));
  }
}
