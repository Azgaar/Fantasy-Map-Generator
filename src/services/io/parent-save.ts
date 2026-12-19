// Tell the embedding Lore N' Roll page that an editable .map is ready to store.

export const PARENT_SAVE_TYPE = "lore-n-roll:azgaar-save";
export const PARENT_SAVE_REQUEST_TYPE = "lore-n-roll:azgaar-save-request";

/** The parent origin from the iframe URL, when it is exactly an http(s) origin. */
export function parentOrigin(href = window.location.href): string | undefined {
  let raw: string | null;
  try {
    raw = new URL(href).searchParams.get("parentOrigin");
  } catch {
    return undefined;
  }
  if (!raw) return undefined;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.origin !== raw) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

/** Post `map` to the parent. A view-only map, a missing parent, or a blocked post does nothing. */
export function publishEditableMap(map: string): void {
  if (options.map.viewOnly) return;
  const origin = parentOrigin();
  if (!origin || !window.parent) return;

  try {
    window.parent.postMessage({ type: PARENT_SAVE_TYPE, map }, origin);
  } catch {
    // The file is already written. A refused post must not become a save error.
  }
}

/** The Lore page asks for the current editable map, then stores the posted text. */
export function listenForParentSaveRequest(readMap: () => string | Promise<string>): void {
  const origin = parentOrigin();
  if (!origin) return;

  window.addEventListener("message", event => {
    if (event.origin !== origin) return;
    if (event.source !== window.parent) return;
    const data = event.data as { type?: unknown } | null;
    if (!data || data.type !== PARENT_SAVE_REQUEST_TYPE) return;
    void Promise.resolve(readMap())
      .then(publishEditableMap)
      .catch(() => {
        // A failed serialize must not throw out of the message listener.
      });
  });
}
