// One map layer: its identity, its svg group and the code that draws it. The registry (./layers) orders them
import type { IconSetId } from "@/model/icon-sets";
import { ensureEl, findEl } from "@/utils/node-utils";

interface LayerParams<Id extends string = string> {
  id: Id; // canonical identity, persisted in the .map file; also the id of the svg group
  parent: "viewbox" | "map"; // id of the svg element the layer group is appended to
  children?: ChildParams[]; // permament elements created inside the group
  attrs?: Record<string, string>; // static attributes applied to the layer group
  permanent?: boolean; // structural layer: on from the start, never turned off and never saved as state
  keepContent?: boolean; // keep the content in the DOM when the layer is turned off
  icons?: () => IconSetId[]; // icon sets the renderer draws with
  draw?: (layer: Layer) => void; // renderer function
  erase?: (layer: Layer) => void; // custom teardown, defaults to erasing the content down to the declared children
}

type ChildParams = { id: string; tag: string; attrs?: Record<string, string> };

export class Layer<Id extends string = string> {
  readonly id: Id;
  readonly parent: "viewbox" | "map";
  readonly children: ChildParams[] = [];

  /** the registry reads `params`; consumers use the fields above and the lookups */
  constructor(readonly params: LayerParams<Id>) {
    this.id = params.id;
    this.parent = params.parent;
    this.children = params.children ?? [];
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
