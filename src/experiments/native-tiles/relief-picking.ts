import { Icons } from "@/model/icons";
import { Relief, type ReliefIcon } from "@/model/physical/relief-generator";
import { viewport } from "@/renderers/viewport/viewport";

/** Resolve painted artwork in its real layer slot; remove temporary targets before yielding. */
export function withReliefTarget(
  terrain: SVGGElement,
  clientX: number,
  clientY: number,
  visit: (icon: ReliefIcon, target: SVGUseElement) => void
): void {
  const { x, y, scale } = viewport;
  const px = (clientX - x) / scale;
  const py = (clientY - y) / scale;
  const pad = 4 / scale;
  const { size, set } = styles.relief.options;
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.dataset.reliefPicking = "";
  for (let i = 0; i < pack.relief.length; i++) {
    const icon = pack.relief[i];
    const drawn = icon.s * size;
    const shift = (drawn - icon.s) / 2;
    const left = icon.x - shift;
    const top = icon.y - shift;
    if (left > px + pad || top > py + pad || left + drawn < px - pad || top + drawn < py - pad) continue;
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", Icons.href(Relief.symbolId(icon, set)));
    use.dataset.id = String(i);
    use.setAttribute("x", String(left));
    use.setAttribute("y", String(top));
    use.setAttribute("width", String(drawn));
    use.setAttribute("height", String(drawn));
    group.append(use);
  }
  try {
    terrain.append(group);
    const target = document.elementFromPoint(clientX, clientY);
    if (target?.parentNode !== group || !(target instanceof SVGUseElement)) return;
    const icon = pack.relief[Number(target.dataset.id)];
    if (icon) visit(icon, target);
  } finally {
    group.remove();
  }
}
