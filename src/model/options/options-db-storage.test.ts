// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "./options-model";
import { LocalDB } from "@/services/local-db";
import { onNotice } from "@/utils/notices";
import { ICONS_STORAGE_KEY, NAME_BASES_STORAGE_KEY, Options } from "./options-model";
import { OPTIONS_STORAGE_KEY as STORAGE_KEY } from "./options-storage";

const icon = {
  id: "custom-1a2b3c4d",
  kind: "image" as const,
  content: "data:image/png;base64,AA",
  viewBox: "0 0 100 100"
};
const base = { id: "own", name: "Own", length: [5, 12] as [number, number], places: { names: ["Ana"] } };
let stored: Map<string, unknown>;

beforeEach(() => {
  localStorage.clear();
  stored = new Map();
  vi.spyOn(LocalDB, "isSupported").mockReturnValue(true);
  vi.spyOn(LocalDB, "get").mockImplementation(async <T>(key: string) => (stored.get(key) ?? null) as T);
  vi.spyOn(LocalDB, "set").mockImplementation(async (key: string, value: unknown) => {
    stored.set(key, structuredClone(value));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

it("keeps custom icons in IndexedDB and never in localStorage", async () => {
  stored.set(ICONS_STORAGE_KEY, [icon, { id: "broken" }]);
  Options.restore();
  await Options.fromIndexedDB();

  expect(options.map.customIcons).toEqual([icon]); // the broken one is dropped on its own
  expect(saved().map.customIcons).toBeUndefined();

  options.map.customIcons.push({ ...icon, id: "custom-5e6f7a8b" });
  Options.iconsChanged();
  Options.persist();
  expect(stored.get(ICONS_STORAGE_KEY)).toHaveLength(2);
  expect(saved().map.customIcons).toBeUndefined();
});

it("moves icons an earlier version kept in localStorage to IndexedDB", async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ map: { customIcons: [icon] } }));
  Options.restore();
  expect(stored.has(ICONS_STORAGE_KEY)).toBe(false); // restore writes nothing before the stored icons are read
  await Options.fromIndexedDB();

  expect(stored.get(ICONS_STORAGE_KEY)).toEqual([icon]);
  expect(saved().map.customIcons).toBeUndefined();
});

it("writes no icons in a session whose IndexedDB never answers, so none there are lost", async () => {
  vi.useFakeTimers();
  vi.spyOn(LocalDB, "get").mockImplementation(() => new Promise(() => {}));
  Options.restore();
  const restoring = Options.fromIndexedDB();
  await vi.advanceTimersByTimeAsync(5000);
  await restoring;

  Options.iconsChanged();
  Options.persist();
  expect(LocalDB.set).not.toHaveBeenCalled();
});

it("keeps name bases in IndexedDB, written again when one is changed in place", async () => {
  stored.set(NAME_BASES_STORAGE_KEY, [base, { id: "broken" }]);
  Options.restore();
  await Options.fromIndexedDB();
  expect(options.map.nameBases).toEqual([base]);
  expect(saved().map.nameBases).toBeUndefined();

  Options.persist();
  expect(LocalDB.set).not.toHaveBeenCalledWith(NAME_BASES_STORAGE_KEY, expect.anything()); // unchanged
  options.map.nameBases[0].name = "Changed";
  Options.persist();
  expect(stored.get(NAME_BASES_STORAGE_KEY)).toEqual([{ ...base, name: "Changed" }]);
});

it("tells once that storage is full and keeps the session going", async () => {
  Options.restore();
  await Options.fromIndexedDB();
  const notices = vi.fn();
  onNotice(notices);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });

  expect(() => Options.persist()).not.toThrow();
  expect(() => Options.persist()).not.toThrow();
  expect(notices).toHaveBeenCalledOnce();
});

it("names what failed when saving breaks for another reason", async () => {
  Options.restore();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  expect(() => Options.persist()).toThrow("Options: options cannot be saved in this browser");
});
