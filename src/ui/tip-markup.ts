// tips carry names from loaded maps, and a data-tip attribute is decoded once: only formatting gets through
const TIP_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "small",
  "span",
  "br",
  "sup",
  "sub",
  "kbd",
  "code",
  "div",
  "p",
  "svg",
  "circle",
  "use"
]);
// svg badges, e.g. a good's icon: paint and geometry only, `<use>` points into the page's own defs
const TIP_ATTRIBUTES = new Set(["class", "style", "width", "height", "viewBox", "x", "y", "cx", "cy", "r"]);
const SVG_PAINT = new Set(["fill", "stroke", "stroke-width"]);
const UNSAFE_CONTENT =
  "script, style, template, iframe, object, embed, foreignObject, math, noscript, textarea, select";

/** Show a tip's html in an element with its formatting only */
export function renderTip(element: HTMLElement, message: string): void {
  if (!/[<&]/.test(message)) {
    element.textContent = message;
    return;
  }
  const { body } = new DOMParser().parseFromString(message, "text/html"); // inert: nothing loads or runs
  for (const node of body.querySelectorAll(UNSAFE_CONTENT)) node.remove();
  for (const node of [...body.querySelectorAll("*")].reverse()) {
    if (!TIP_TAGS.has(node.localName)) {
      node.replaceWith(...node.childNodes);
      continue;
    }
    for (const name of node.getAttributeNames()) {
      if (!isTipAttribute(node, name, node.getAttribute(name)!)) node.removeAttribute(name);
    }
  }
  element.replaceChildren(...body.childNodes);
}

function isTipAttribute(element: Element, name: string, value: string): boolean {
  if (/url\(|expression\(/i.test(value)) return false;
  if (TIP_ATTRIBUTES.has(name)) return true;
  if (!(element instanceof SVGElement)) return false;
  return SVG_PAINT.has(name) || (name === "href" && /^#[\w-]+$/.test(value));
}
