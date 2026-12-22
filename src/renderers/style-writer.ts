// The SVG projection of the style store: attrs written onto [data-layer] / [data-group] elements
import { NODE_KEYS, type StyleElement } from "@/types/styles";

class StyleWriterRenderer {
  /** Put the attrs of the named style elements onto their DOM elements */
  write(...ids: StyleElement[]): void {
    for (const id of ids) {
      const root = document.querySelector(`[data-layer="${id}"]`);
      if (!root) continue;
      this.writeNode(root, styles[id]);
    }
  }

  /** Write every element, the preset-apply and load path */
  writeAll(): void {
    this.write(...(Object.keys(styles) as StyleElement[]));
  }

  /** Set or remove the one attribute at a store path (`[layer, ..., "attrs", name]`) on its element */
  writeAttr(path: string[]): void {
    const [id, ...rest] = path;
    const name = rest.at(-1);
    const keys = rest.slice(0, -1); // the attrs bag with the groups above it
    let element = document.querySelector(`[data-layer="${id}"]`);
    let node: unknown = styles[id as StyleElement];

    for (const [index, key] of keys.entries()) {
      node = node == null ? undefined : (node as Record<string, unknown>)[key];
      // the attrs bag and the structural `groups` key address no element of their own; a group name does
      if (index === keys.length - 1 || key === "groups") continue;
      element = this.groupElement(element, key);
    }

    if (!element || !name) return;
    const value = node == null ? undefined : (node as Record<string, unknown>)[name];
    this.setAttr(element, name, value);
  }

  /** Write a node's attrs onto an element, and recurse into its groups */
  private writeNode(el: Element, node: object): void {
    for (const [key, value] of Object.entries(node)) {
      if (key === "options") continue;
      if (key === "attrs") {
        for (const [name, v] of Object.entries(value as object)) this.setAttr(el, name, v);
        continue;
      }
      if (key !== "groups") continue; // the tree holds nothing else
      for (const [group, groupNode] of Object.entries(value as object)) {
        if (NODE_KEYS.has(group)) continue; // reserved, never a group name
        const child = this.groupElement(el, group);
        if (child) this.writeNode(child, groupNode as object);
      }
    }
  }

  /** The map itself is a container of svg roots, where an svg attribute has to be a css property */
  private setAttr(el: Element, name: string, value: unknown): void {
    if (el instanceof HTMLElement) el.style.setProperty(name, value == null ? null : String(value));
    else if (value === null || value === undefined) el.removeAttribute(name);
    else el.setAttribute(name, String(value));
  }

  /** The element a `groups` entry addresses */
  private groupElement(parent: Element | null, name: string): Element | null {
    const child = parent?.querySelector(`:scope > [data-group="${CSS.escape(name)}"]`);
    return child ?? parent?.querySelector(`[data-group="${CSS.escape(name)}"]`) ?? null;
  }
}

export const StyleWriter = new StyleWriterRenderer();
