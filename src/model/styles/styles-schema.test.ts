// A field cannot exist without UI: every leaf of the styles schema either resolves to a control the
// editor can build or is marked hidden. Fails in the PR that adds the field
import { describe, expect, test } from "vitest";
import type { z } from "zod";
import { SchemaForm } from "@/controllers/style/schema-form";
import type { StandardControl, StyleControl } from "@/types/styles";
import { styleMeta, stylesSchema } from "./styles-schema";

const STANDARD: StandardControl[] = ["checkbox", "select", "slider", "number", "text", "color", "percent", "px"];
// the kinds the style editor registers (src/controllers/style/controls.ts)
const CUSTOM: Exclude<StyleControl, StandardControl>[] = [
  "filter",
  "font",
  "blur",
  "dash",
  "transform",
  "labelStyle",
  "scheme",
  "texture",
  "icon"
];
const KNOWN = new Set<string>([...STANDARD, ...CUSTOM]);

const fields = SchemaForm.walk(stylesSchema, styleMeta);

/** The rule the record follows at every level: a node holds attrs, options and groups, and nothing else */
const NODE_KEYS = new Set(["attrs", "options", "groups"]);
function checkNode(schema: z.ZodType, path: string): void {
  const { leaf } = SchemaForm.unwrap(schema, styleMeta);
  const internals = leaf as unknown as { def?: { type?: string; valueType?: z.ZodType } };
  if (internals.def?.type !== "object") return;

  for (const [key, child] of Object.entries((leaf as z.ZodObject).shape as Record<string, z.ZodType>)) {
    expect(NODE_KEYS.has(key), `${path}.${key} is not attrs, options or groups`).toBe(true);
    if (key !== "groups") continue;

    const { leaf: groups } = SchemaForm.unwrap(child, styleMeta);
    const groupDef = (groups as unknown as { def?: { type?: string; valueType?: z.ZodType }; shape?: object }).def;
    if (groupDef?.type === "record" && groupDef.valueType) {
      checkNode(groupDef.valueType, `${path}.groups.*`);
      continue;
    }
    for (const [name, entry] of Object.entries((groups as z.ZodObject).shape as Record<string, z.ZodType>)) {
      checkNode(entry, `${path}.groups.${name}`);
    }
  }
}

/** The sections the editor titles under `path` that have no label: a fixed group entry, or an object
 * inside attrs or options. A user group (a record entry) is titled by its own name */
function unlabeledSections(schema: z.ZodType, path: string[], titled = false): string[] {
  const { leaf, meta } = SchemaForm.unwrap(schema, styleMeta);
  const def = (leaf as unknown as { def?: { type?: string; valueType?: z.ZodType } }).def;
  if (def?.type === "record") return def.valueType ? unlabeledSections(def.valueType, [...path, "*"]) : [];
  if (def?.type !== "object") return [];
  const own = titled && !meta.label ? [path.join(".")] : [];
  const children = Object.entries((leaf as z.ZodObject).shape as Record<string, z.ZodType>).flatMap(([key, child]) => {
    const flattened = key === "groups" || (FLATTENED.has(key) && !SchemaForm.unwrap(child, styleMeta).meta.gate);
    return unlabeledSections(child, [...path, key], !flattened);
  });
  return [...own, ...children];
}
const FLATTENED = new Set(["attrs", "options"]);

describe("styles schema metadata", () => {
  test("the record is only ever attrs, options and groups, recursively", () => {
    for (const [element, schema] of Object.entries(stylesSchema.shape as Record<string, z.ZodType>)) {
      checkNode(schema, element);
    }
  });

  test("every leaf resolves to a known control kind or is hidden", () => {
    const unknown = fields.filter(({ spec, hidden }) => !hidden && !KNOWN.has(spec.kind));
    expect(unknown.map(({ spec }) => `${spec.path.join(".")}: ${spec.kind}`)).toEqual([]);
  });

  test("every field and section the editor shows has a label", () => {
    const fieldsWithout = fields
      .filter(({ spec, hidden, gate }) => !hidden && !gate && spec.label === spec.path.at(-1))
      .map(({ spec }) => spec.path.join("."));
    const sectionsWithout = Object.entries(stylesSchema.shape as Record<string, z.ZodType>).flatMap(
      ([element, schema]) => unlabeledSections(schema, [element])
    );
    expect([...fieldsWithout, ...sectionsWithout]).toEqual([]);
  });

  test("no label needs a second line: the column holds 13 characters", () => {
    const long = fields.filter(({ spec, hidden, gate }) => !hidden && !gate && spec.label.length > 13);
    expect(long.map(({ spec }) => `${spec.path.join(".")}: ${spec.label}`)).toEqual([]);
  });
});
