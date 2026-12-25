// An svg as a picture. A picture sees nothing of the page, so what the svg refers to goes in with it
import { getBase64 } from "@/utils/file-utils";
import { createEl, findEl } from "@/utils/node-utils";

/** Rejects when the browser cannot draw it */
export async function loadSvgPicture(svg: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  addDefinitions(svg);
  await Promise.all(Array.from(svg.querySelectorAll('image[href]:not([href=""], [href^="data:"])'), embedImage));

  const picture = new Image(width, height);
  picture.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await picture.decode();
  return picture;
}

/** Copy in what the svg, or the `scope` it is in, refers to, and what that refers to in turn */
export function addDefinitions(svg: SVGSVGElement, scope: Element = svg): void {
  const defs = svg.appendChild(createEl("defs", ""));
  const seen = new Set(Array.from(scope.querySelectorAll("[id]"), ({ id }) => id));
  const collect = (root: Element) => {
    for (const [, id] of root.outerHTML.matchAll(/(?:href="|url\((?:&quot;|["'])?)#([\w-]+)/g)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const definition = findEl(id);
      if (definition) collect(defs.appendChild(definition.cloneNode(true)) as Element);
    }
  };
  collect(scope);
}

const images = new Map<string, string>(); // by address: the ocean takes a picture each time the zoom rests

async function embedImage(image: Element): Promise<void> {
  const href = image.getAttribute("href")!;
  const data = images.get(href) ?? (await new Promise<unknown>(resolve => getBase64(href, resolve)));
  if (typeof data !== "string") return;
  images.set(href, data);
  image.setAttribute("href", data);
}
