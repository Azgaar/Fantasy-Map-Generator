import { pointer } from "d3";
import { log } from "./logger";

/**
 * @param id - The ID of the element to retrieve
 * @typeParam T - The type of the element to retrieve, HTMLElement unless a SVG element is requested
 * @returns The element with the specified ID, cast to the specified type
 */
export const ensureEl = <T extends Element = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) {
    // TODO: throw an error instead of logging it, and handle it properly in the caller
    log.error(`Element with id "${id}" not found.`);
    // TOBE: throw new Error(`Element with id "${id}" not found.`);
  }
  return el as unknown as T;
};

/**
 * @param id - The ID of the element to retrieve
 * @typeParam T - The type of the element to retrieve, HTMLElement unless a SVG element is requested
 * @returns The element with the specified ID, cast to the specified type, or null if not found
 */
export const findEl = <T extends Element = HTMLElement>(id: string): T | null => {
  return document.getElementById(id) as unknown as T | null;
};

/** Add a stylesheet to the document once, for rules inline styles can't express; see docs/architecture/ui-style-guide.md */
export const addStyle = (name: string, css: string): void => {
  const id = `${name}-style`;
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = css;
  document.head.append(style);
};

type HtmlProps<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], "style">> & {
  style?: string;
};

/** Create an html element with properties; `style` is css text */
export const htmlEl = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: HtmlProps<K> = {}
): HTMLElementTagNameMap[K] => {
  const { style, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (style) node.style.cssText = style;
  return node;
};

/**
 * Create an svg element
 * @param tag - The svg element name, e.g. "g" or "use"
 * @param id - The id to assign
 * @param attrs - Attributes to set on the element
 */
export const createEl = <T extends Element = SVGElement>(
  tag: string,
  id: string,
  attrs: Record<string, string> = {}
): T => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  el.id = id;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el as unknown as T;
};

/**
 * Get pointer coordinates relative to a node, supporting both mouse and touch events.
 * d3 v7 pointer() unwraps to the source event and reads clientX from it, which TouchEvents lack.
 * d3 v5 mouse() read changedTouches[0]; this helper restores that behavior.
 * @param event - A native event or d3 event wrapper (e.g. a drag event)
 * @param {Element} node - The node to compute coordinates relative to
 * @returns {[number, number]} - The [x, y] coordinates relative to the node
 */
type PointerInput = Event | { sourceEvent: PointerInput };

export const getPointer = (event: PointerInput, node?: Element | null): [number, number] => {
  let source = event;
  while ("sourceEvent" in source && source.sourceEvent) source = source.sourceEvent;
  const { changedTouches, touches, currentTarget } = source as Partial<TouchEvent>;
  const touch = changedTouches?.[0] ?? touches?.[0];
  return pointer(touch ?? source, node ?? currentTarget);
};

/**
 * Generate a unique ID for a given core string
 * @deprecated Unwanted DOM dependency
 * @param {string} core - The core string for the ID
 * @param {number} [i=1] - The starting index
 * @returns {string} - The unique ID
 */
export const getNextId = (core: string, i: number = 1): string => {
  while (document.getElementById(core + i)) i++;
  return core + i;
};

/**
 * Select a drop-down option by value, adding the option if it is not there yet
 * @param {HTMLSelectElement} select - The select element
 * @param {string} value - The value to select
 * @param {string} name - The label to use if the option has to be added
 */
export const applyOption = (element: HTMLElement, value: string, name = value): void => {
  const select = element as HTMLSelectElement;
  const isExisting = Array.from(select.options).some(option => option.value === value);
  if (!isExisting) select.options.add(new Option(name, value));
  select.value = value;
};
