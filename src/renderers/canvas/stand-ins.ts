/** Svg copies of what a canvas shows, in the group of its layer. An item keeps its element for as long as it is on the map:
 * a touch ends when its target is removed, and a menu may hold one the pointer has left */
export class StandIns {
  private readonly elements = new Map<string, Element>(); // by id, or by their place in the markup

  /** Make the group hold this markup, from the elements it had where they are the same items */
  show(group: Element, markup: string): void {
    const next = document.createElementNS("http://www.w3.org/2000/svg", "g");
    next.innerHTML = markup;
    this.sync(group, next, "");
  }

  /** Let go of the items that are not standing */
  prune(): void {
    for (const [key, element] of this.elements) if (!element.isConnected) this.elements.delete(key);
  }

  clear(): void {
    this.elements.clear();
  }

  private sync(parent: Element, next: Element, path: string): void {
    const children = Array.from(next.children, (child, i) => {
      const { id, group } = (child as SVGElement).dataset;
      const key = child.id ? `#${child.id}` : `${path}/${child.localName} ${id ?? group ?? i}`;
      const element = this.elements.get(key) ?? (child.cloneNode(false) as Element);
      this.elements.set(key, element);
      this.copyAttributes(child, element);
      this.sync(element, child, key);
      return element;
    });
    for (const node of Array.from(parent.childNodes)) if (!children.includes(node as Element)) node.remove();
    if (!children.length) parent.textContent = next.textContent;
    children.forEach((child, i) => {
      if (parent.children[i] !== child) parent.insertBefore(child, parent.children[i] ?? null);
    });
  }

  /** The class is left as it is: an editor marks the element it holds with one */
  private copyAttributes(from: Element, to: Element): void {
    for (const { name } of Array.from(to.attributes))
      if (name !== "class" && !from.hasAttribute(name)) to.removeAttribute(name);
    for (const { name, value } of Array.from(from.attributes)) {
      if (to.getAttribute(name) !== value) to.setAttribute(name, value); // the same href again makes a <use> anew, and a touch on it ends
    }
  }
}
