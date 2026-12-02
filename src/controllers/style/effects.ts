// What happens after a style value changes: the schema names the effect, this runs it

import { Relief } from "@/model/physical/relief-generator";
import { styleMeta, stylesSchema } from "@/model/styles/styles-schema";
import { Layers } from "@/renderers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import type { StyleEffect, StyleSelection } from "@/types/styles";
import { invokeActiveZooming } from "@/ui/map/zoom";
import { SchemaForm } from "./schema-form";

const writeAttr = (path: string[]): void => {
  if (path.includes("attrs")) StyleWriter.writeAttr(path);
};

/** The effect declared nearest to a store path, else the store convention: attrs write, options draw */
export function effectAt(path: string[]): StyleEffect {
  const declared = SchemaForm.metaAlong(stylesSchema, path, styleMeta).find(meta => meta.effect);
  return declared?.effect ?? (path.includes("attrs") ? "write" : "draw");
}

/** Run what the value at `path` declares, or what the store convention gives it */
export function runEffect(sel: StyleSelection, path: string[]): void {
  const effect = effectAt(path);
  writeAttr(path);
  if (effect === "zoom") invokeActiveZooming();
  if (effect === "regenerateRelief") Relief.generate();
  if ((effect === "draw" || effect === "regenerateRelief") && sel.layer) Layers.draw(sel.layer);
}
