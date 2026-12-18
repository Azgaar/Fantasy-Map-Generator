// The interface language at startup. Kept light: it runs before the app modules are loaded
import { isLanguage, LANGUAGE_CODES, type Language } from "@/data/languages";

/** A shipped `lang` query value. Anything else is left to `resolveLanguage`. */
export function languageFromSearch(search: string): Language | undefined {
  const code = new URLSearchParams(search).get("lang");
  return isLanguage(code) ? code : undefined;
}

/** The stored choice when it is a shipped language, else the browser's first language the app ships, else English */
export function resolveLanguage(stored: unknown): Language {
  if (isLanguage(stored)) return stored;

  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  return preferred.map(tag => matchLanguage(tag ?? "")).find(Boolean) ?? "en";
}

/** A shipped language for a browser tag: its exact tag (pt-BR), else its base language (pt-PT → pt) */
function matchLanguage(tag: string): Language | undefined {
  const lower = tag.toLowerCase();
  const sameTag = LANGUAGE_CODES.find(code => code.toLowerCase() === lower);
  return sameTag ?? LANGUAGE_CODES.find(code => code.toLowerCase() === lower.split("-")[0]);
}
