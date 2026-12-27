import { log } from "./logger";
import { rn } from "./number-utils";

/**
 * Round all numbers in a string to d decimal places
 * @param {string} inputString - The input string
 * @param {number} decimals - Number of decimal places (default is 1)
 * @returns {string} - The string with rounded numbers
 */
export const round = (inputString: string = "", decimals: number = 1) => {
  return inputString.replace(/[\d.-][\d.e-]*/g, (n: string) => {
    return rn(parseFloat(n), decimals).toString();
  });
};

/**
 * Capitalize the first letter of a string
 * @param {string} inputString - The input string
 * @returns {string} - The capitalized string
 */
export const capitalize = (inputString: string) => {
  return inputString.charAt(0).toUpperCase() + inputString.slice(1);
};

/** The message of anything thrown */
export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Escape a string for interpolation into generated HTML, in text and attribute positions alike
 * @param {string} inputString - The input string
 * @returns {string} - The escaped string
 */
export const escapeHtml = (inputString: string): string =>
  String(inputString ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Attributes as markup, a space before each; the ones without a value are left out */
export const toAttributes = (attributes: object): string =>
  Object.entries(attributes)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
    .join("");

/**
 * Parse an SVG transform string into an array of numbers
 * @param {string} string - The SVG transform string
 * @returns {[number, number, number, number, number, number]} - The parsed transform as an array
 *
 * @example
 * parseTransform("matrix(1, 0, 0, 1, 100, 200)") // returns [1, 0, 0, 1, 100, 200]
 * parseTransform("translate(50, 75)") // returns [50, 75, 0, 0, 0, 1]
 */
export const parseTransform = (string: string | null | undefined) => {
  if (!string) return [0, 0, 0, 0, 0, 1];

  const a = string
    .replace(/[a-z()]/g, "")
    .replace(/[ ]/g, ",")
    .split(",");
  return [
    Number(a[0] || 0),
    Number(a[1] || 0),
    Number(a[2] || 0),
    Number(a[3] || 0),
    Number(a[4] || 0),
    Number(a[5] || 1)
  ];
};

/**
 * Check if a string is valid JSON
 * @param {string} str - The string to check
 * @returns {boolean} - True if the string is valid JSON, false otherwise
 */
export const isValidJSON = (str: string): boolean => {
  try {
    JSON.parse(str);
    return true;
  } catch (_e) {
    return false;
  }
};

/**
 * Safely parse a JSON string
 * @param {string} str - The JSON string to parse
 * @returns {any|null} - The parsed object, or null if parsing failed
 */
export const safeParseJSON = (str: string) => {
  try {
    return JSON.parse(str);
  } catch (_e) {
    return null;
  }
};

/**
 * Sanitize a string to be used as an ID
 * @param {string} inputString - The input string
 * @returns {string} - The sanitized ID string
 */
export const sanitizeId = (inputString: string) => {
  if (!inputString) throw new Error("No string provided");

  let sanitized = inputString
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/gu, "-") // ids cannot contain spaces
    .replace(/[^\p{L}\p{M}\p{N}_-]/gu, ""); // allow unicode letters, marks and numbers

  // remove leading numbers
  if (/^\p{N}/u.test(sanitized)) sanitized = `_${sanitized}`;

  return sanitized;
};

const compiled: Record<"u" | "gu", Map<string, RegExp | null>> = { u: new Map(), gu: new Map() };

/** A regex of a source the user may have written, compiled once; null when it is no valid one */
export function compileRegex(source: string, flags: "u" | "gu" = "u"): RegExp | null {
  const known = compiled[flags].get(source);
  if (known !== undefined) return known;
  let regex: RegExp | null = null;
  try {
    regex = new RegExp(source, flags);
  } catch (error) {
    log.error(`${source} is not a valid pattern`, error);
  }
  compiled[flags].set(source, regex);
  return regex;
}
