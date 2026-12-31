// The labels layer: only the letters in view are on the canvas
import { group as groupBy } from "d3";
import type { LabelGroup, LabelType } from "@/model/annotations/labels-generator";
import { CanvasLayer } from "@/renderers/canvas/canvas-layer";
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { type ViewportBounds, ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { getLabelsData } from "./label-data";
import { getGroupMarkup } from "./label-markup";
import type { LabelData } from "./labels";
import { LabelCanvas } from "./sprites/label-canvas";

class LabelsLayer extends CanvasLayer<LabelData> {
  private canvas: LabelCanvas | null = null; // null until the first draw

  draw(layer: Layer): void {
    log.time("draw labels");
    this.layer = layer;
    this.canvas ??= new LabelCanvas(layer.getCanvas());
    this.setItems(getLabelsData());
    this.canvas.watch(this.getGroups());
    log.timeEnd("draw labels");
  }

  /** Show a label as it is edited, the others stay */
  replace(label: LabelData): void {
    this.setItems(this.items.map(item => (item.id === label.id ? { ...label } : item)));
  }

  clear(): void {
    super.clear();
    this.canvas?.show(new Map());
  }

  paint(): void {
    this.canvas?.paint();
  }

  get(type: LabelType, id: number): LabelData | undefined {
    return this.items.find(label => label.type === type && label.entityId === id);
  }

  /** The labels on the screen */
  getVisible(): LabelData[] {
    return this.getItemsIn(ViewportLayers.getVisibleBounds());
  }

  protected show(bounds: ViewportBounds): void {
    const labels = groupBy(this.getItemsIn(bounds), ({ group }) => group);
    this.canvas?.show(new Map(this.getGroups().map(group => [group, labels.get(group.dataset.group!) ?? []])));
  }

  protected getItemsAt(point: Point): LabelData[] {
    return this.canvas?.getLabelsAt(point) ?? [];
  }

  protected getItemsIn(bounds: ViewportBounds): LabelData[] {
    const groups = options.map.labels.groups.filter(group => isGroupShown(group, bounds));
    const names = new Set(groups.map(({ name }) => name));
    return this.items.filter(label => names.has(label.group) && isWithin(label, bounds));
  }

  /** All the groups are there: the canvas takes the style of the letters from them */
  protected toSvg(labels: LabelData[]): string {
    const byGroup = groupBy(labels, ({ group }) => group);
    return options.map.labels.groups.map(group => getGroupMarkup(group, byGroup.get(group.name) ?? [])).join("");
  }

  private setItems(labels: LabelData[]): void {
    this.items = labels;
    this.updateStandIns();
    this.show(ViewportLayers.getContext().bounds);
  }

  private getGroups(): SVGGElement[] {
    return Array.from(this.layer?.getEl().children ?? []) as SVGGElement[];
  }
}

export const MapLabels = new LabelsLayer("labels");

function isGroupShown(group: LabelGroup, { scale }: ViewportBounds): boolean {
  if (group.active === false) return false;
  if (!options.app.labels.showAll) {
    const share = 1 - (viewport.inset * 2) / Math.min(viewport.width, viewport.height); // a framed map is whole below 1
    if (group.zoom.min !== null && scale < group.zoom.min * share) return false;
    if (group.zoom.max !== null && scale > group.zoom.max) return false;
  }
  const dependency = group.layerDependency;
  return !dependency || !Layers.has(dependency) || Layers.isOn(dependency);
}

function isWithin({ hidden, anchor: [x, y], dx = 0, dy = 0 }: LabelData, { x0, y0, x1, y1 }: ViewportBounds): boolean {
  return !hidden && x + dx >= x0 && x + dx <= x1 && y + dy >= y0 && y + dy <= y1;
}
