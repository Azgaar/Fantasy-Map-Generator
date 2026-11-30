// The style store: the record every layer reads; renderers/style-writer projects it onto the SVG
import type { StyleElement, StylesData } from "@/types/styles";
import { getPath } from "@/utils/object-utils";
import { parseSections, type TemplateLookup } from "@/utils/schema-utils";
import defaultStyles from "./default-styles.json";
import { stylesSchema } from "./styles-schema";

class StylesStore {
  /** the parsed default preset (src/model/styles/default-styles.json) */
  private static readonly defaults: DeepReadonly<StylesData> = stylesSchema.parse(defaultStyles);
  /** the live record; `styles` holds this same object */
  private data: StylesData;

  constructor() {
    this.data = structuredClone(StylesStore.defaults);
    globalThis.styles = this.data;
  }

  /** The parsed default preset, the repair source of every parse */
  get defaults(): DeepReadonly<StylesData> {
    return StylesStore.defaults;
  }

  /** Adopt an unknown record: per-section validation, repair from the defaults, one warning per section */
  parse(json: unknown): StylesData {
    return parseSections<StylesData>(
      stylesSchema,
      StylesStore.defaults,
      json,
      "Styles.parse",
      StylesStore.sourceValueFor
    );
  }

  /** Replace the record wholesale; the preset-apply and load path */
  set(data: StylesData): void {
    this.data = data;
    globalThis.styles = data;
  }

  /** Set one value of `styles` by its path, such as "ocean.groups.base.attrs.fill"; null unsets an attr. Draws nothing */
  setValue(path: string, value: unknown): void {
    const keys = String(path).split(".");
    const [element, name] = [keys[0] as StyleElement, keys.at(-1)!];
    const schema = stylesSchema.shape[element];
    if (!schema) throw new Error(`No style element "${element}". Elements: ${Object.keys(this.data).join(", ")}`);
    if (!keys.includes("attrs") && !keys.includes("options"))
      throw new Error(
        'A style path names one value in an attrs or options bag, such as "ocean.groups.base.attrs.fill"'
      );
    if (value === undefined) throw new Error("Pass a value; null unsets an attr");
    const parent = getPath(this.data, keys.slice(0, -1));
    if (typeof parent !== "object" || parent === null || Array.isArray(parent))
      throw new Error(`The style has no ${keys.slice(0, -1).join(".")}; read \`styles\` for its paths`);

    const copy = structuredClone(this.data[element]);
    (getPath(copy, keys.slice(1, -1)) as Record<string, unknown>)[name] = value;
    const result = schema.safeParse(copy);
    if (!result.success)
      throw new Error(
        result.error.issues.map(issue => `${[element, ...issue.path].join(".")}: ${issue.message}`).join("; ")
      );
    (parent as Record<string, unknown>)[name] = value;
  }

  /** custom group names don't exist in the defaults, so any stock group of the same record stands in */
  private static readonly sourceValueFor: TemplateLookup = (source, key, parentKey) => {
    if (typeof source !== "object" || source === null) return undefined;
    const record = source as Record<PropertyKey, unknown>;
    const value = record[key];
    if (value !== undefined || parentKey !== "groups") return value;
    return Object.values(record)[0];
  };
}

export const Styles = new StylesStore();

type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

declare global {
  /** the live style record, read bare across every layer and replaced wholesale on load */
  var styles: StylesData;
}
