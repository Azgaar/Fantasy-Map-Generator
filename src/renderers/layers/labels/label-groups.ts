import type { LabelType } from "@/model/annotations/labels-generator";
import type { StylesData } from "@/types/styles";
import { log } from "@/utils/logger";

type LabelGroupStyle = StylesData["labels"]["groups"][string];

const BASE_ATTRS: LabelGroupStyle["attrs"] = {
  opacity: 1,
  fill: "#3e3e4b",
  "fill-opacity": null,
  stroke: "#3a3a3a",
  "stroke-opacity": null,
  "stroke-width": 0,
  "stroke-dasharray": null,
  "stroke-linecap": null,
  "stroke-linejoin": null,
  "letter-spacing": 0,
  "font-size": "18%",
  "font-family": "Almendra SC",
  "font-style": null,
  "font-weight": null,
  "text-decoration": null,
  style: null
};

const FALLBACK_FONT_SIZES: Record<LabelType, string> = {
  state: "22%",
  burg: "4%",
  province: "10%",
  river: "3%",
  route: "3%",
  added: "18%"
};

export function getGroupStyle(group: { name: string; type: LabelType }): LabelGroupStyle {
  const stored = styles.labels.groups[group.name];
  if (stored) return stored;

  const fontSize = FALLBACK_FONT_SIZES[group.type];
  if (!fontSize) log.error(`No fallback style for label group ${group.name} of type ${group.type}`);
  return {
    attrs: { ...BASE_ATTRS, "font-size": fontSize ?? BASE_ATTRS["font-size"] }
  };
}
