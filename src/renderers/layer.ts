// One map layer: its identity, its element in the stack and the code that draws it. The registry (./layers) orders them
import type { IconSetId } from "@/model/icon-sets";
import type { Point } from "@/types/global";
import { createEl, ensureEl, findEl } from "@/utils/node-utils";

interface LayerParams<Id extends string = string> {
  id: Id; // canonical identity, persisted in the .map file; also the id of the svg group
  parent: "viewbox" | "map"; // id of the container: the viewbox layers follow the camera, the map ones stay on screen
  children?: ChildParams[]; // permament elements created inside the group
  attrs?: Record<string, string>; // static attributes applied to the layer group
  permanent?: boolean; // structural layer: on from the start, never turned off and never saved as state
  keepContent?: boolean; // keep the content in the DOM when the layer is turned off
  icons?: () => IconSetId[]; // icon sets the renderer draws with
  canvas?: CanvasDrawing; // what a canvas draws of the layer
  draw?: (layer: Layer) => void; // renderer function
  erase?: (layer: Layer) => void; // custom teardown, defaults to erasing the content down to the declared children
}

export interface CanvasDrawing {
  /** draw one frame at the current camera */
  paint(): void;
  /** put svg copies of what is drawn at a map point, or under an element id, into the group; false when they are there already */
  standIn(place: Point | string): boolean;
  /** the whole map's drawing as an image url, where the group does not hold it as vectors */
  getPicture?(width: number, height: number): string;
}

type ChildParams = { id: string; tag: string; attrs?: Record<string, string> };

export class Layer<Id extends string = string> {
  readonly id: Id;
  readonly parent: "viewbox" | "map";
  readonly children: ChildParams[] = [];
  readonly canvas?: CanvasDrawing;

  /** the registry reads `params`; consumers use the fields above and the lookups */
  constructor(readonly params: LayerParams<Id>) {
    this.id = params.id;
    this.parent = params.parent;
    this.children = params.children ?? [];
    this.canvas = params.canvas;
  }

  /** The layer's element in the stack, created on the first call; the markup is in docs/architecture/architecture.md#map-layers */
  mount(): HTMLElement | SVGSVGElement {
    const rootId = `${this.id}Layer`;
    const mounted = findEl<HTMLElement | SVGSVGElement>(rootId);
    if (mounted) return mounted;

    const group = createEl<SVGGElement>("g", this.id, this.params.attrs);
    group.dataset.layer = this.id; // styles address layers by data-layer, not element id
    for (const { id, tag, attrs } of this.children) {
      const child = createEl(tag, id, attrs);
      child.dataset.group ??= id;
      group.append(child);
    }

    const svg = createEl<SVGSVGElement>("svg", this.canvas ? `${this.id}StandIns` : rootId);
    if (this.parent === "viewbox") {
      const camera = document.createElementNS(svg.namespaceURI, "g") as SVGGElement;
      camera.classList.add("camera");
      camera.append(group);
      svg.append(camera);
    } else svg.append(group);

    let root: HTMLElement | SVGSVGElement = svg;
    if (this.canvas) {
      const canvas = document.createElement("canvas");
      canvas.id = `${this.id}Canvas`;
      root = document.createElement("div");
      root.id = rootId;
      root.append(canvas, svg);
    }
    root.classList.add("layer");
    return root;
  }

  /** The canvas of a canvas layer; it says `drawn` when it shows something new, not when the camera moves */
  getCanvas(): HTMLCanvasElement {
    return ensureEl<HTMLCanvasElement>(`${this.id}Canvas`);
  }

  /** The live group, where a missing one is a bug */
  getEl(): SVGGElement {
    return ensureEl<SVGGElement>(this.id);
  }

  /** A declared child of the live group, where a missing one is a bug */
  getChild(id: string): SVGGElement {
    const child = this.childOf(this.getEl(), id);
    if (!child) throw new Error(`Layer "${this.id}" has no child "${id}"`);
    return child;
  }

  /** The group, or a declared child, in the live map or another root such as an export clone */
  find(root: ParentNode = document, child?: string): SVGGElement | null {
    const group =
      root === document
        ? findEl<SVGGElement>(this.id) // a hash lookup: an attribute query walks the whole map
        : root.querySelector<SVGGElement>(`[data-layer="${this.id}"]`);
    return child ? this.childOf(group, child) : group;
  }

  private childOf(group: Element | null, id: string): SVGGElement | null {
    for (const child of Array.from(group?.children ?? [])) {
      if ((child as SVGElement).dataset.group === id) return child as SVGGElement;
    }
    return null;
  }
}
