// The map entity an SVG element under the pointer stands for
import { ENTITY_TYPES, type EntityRef, type EntityType, MapEntities } from "@/model/map-entities";

/** Layers whose elements carry their entity's id in a data attribute */
const DATA_TARGETS: [layer: string, attribute: string, type: EntityType][] = [
  ["[data-layer=burgIcons], [data-layer=goods] > [data-group=goodsBurgs]", "data-id", "burg"],
  ["[data-layer=emblems] > [data-group=burgEmblems]", "data-i", "burg"],
  ["[data-layer=emblems] > [data-group=provinceEmblems]", "data-i", "province"],
  ["[data-layer=emblems] > [data-group=stateEmblems]", "data-i", "state"],
  ["[data-layer=goods] > [data-group=goodsIcons]", "data-i", "good"],
  ["[data-layer=ice]", "data-id", "ice"],
  ["[data-layer=relief]", "data-id", "relief"],
  ["[data-layer=lakes], [data-layer=coastline]", "data-f", "feature"]
];

export function resolveTarget(target: Element | null): EntityRef | undefined {
  for (
    let element = target;
    element && element.id !== "viewbox" && element.id !== "map";
    element = element.parentElement
  ) {
    const labelType = element.getAttribute("data-label-type");
    const type = labelType === "added" ? "addedLabel" : labelType;
    const id = element.getAttribute("data-id");
    if (type && id !== null && (ENTITY_TYPES as readonly string[]).includes(type)) {
      const ref = MapEntities.parseKey(`${type}:${id}`);
      if (ref) return ref;
    }
    for (const [layer, attribute, type] of DATA_TARGETS) {
      const value = element.getAttribute(attribute);
      const ref = value !== null && element.closest(layer) ? MapEntities.parseKey(`${type}:${value}`) : undefined;
      if (ref) return ref;
    }
    const ruler = element.parentElement?.dataset.layer === "rulers" ? element.parentElement : null; // measurers are drawn in order
    if (ruler) return { type: "measurer", id: Array.from(ruler.children).indexOf(element) };
    const ref = MapEntities.resolveElement(element.id);
    if (ref) return ref;
  }
  return undefined;
}
