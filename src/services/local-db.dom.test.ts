// Browser-mode test (vitest.browser.config.ts): needs a real IndexedDB
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BrowserSaves } from "./io/browser-saves";
import { LocalDB } from "./local-db";

const request = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

beforeEach(async () => {
  await request(indexedDB.deleteDatabase("d2"));
});

afterEach(() => vi.restoreAllMocks());

test("autosave reopens a closed connection once for all parallel slot reads", async () => {
  const open = vi.spyOn(indexedDB, "open");
  const snapshot = { name: "Angria", mapId: 1, version: "1.0.0", data: "map" };
  await BrowserSaves.writeQuick(snapshot);
  const db: IDBDatabase = open.mock.results[0].value.result;
  db.close();

  open.mockClear();
  await BrowserSaves.writeAuto(snapshot);
  db.dispatchEvent(new Event("close")); // a late event must not discard the replacement
  const saves = await BrowserSaves.list();
  expect(saves.map(save => save.kind).sort()).toEqual(["auto", "quick"]);
  expect(open).toHaveBeenCalledTimes(1);
});

test("a write retries only once and leaves a later save free to reconnect", async () => {
  const transaction = IDBDatabase.prototype.transaction;
  let writes = 0;
  vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
    if (args[1] === "readwrite" && ++writes <= 2) this.close();
    return transaction.apply(this, args);
  });

  await expect(LocalDB.set("lastMap", "first")).rejects.toMatchObject({ name: "InvalidStateError" });
  expect(writes).toBe(2);
  await LocalDB.set("lastMap", "second");
  expect(await LocalDB.get("lastMap")).toBe("second");
});

test("a store made before July 2023, keyed by `k`, is replaced by one that takes writes", async () => {
  const opening = indexedDB.open("d2");
  opening.onupgradeneeded = () => opening.result.createObjectStore("s", { keyPath: "k" });
  const old = await request(opening);
  await request(old.transaction("s", "readwrite").objectStore("s").put({ k: "lastMap", v: "old map" }));
  old.close();

  await LocalDB.set("fmg-namebases", [{ id: "base" }]);
  expect(await LocalDB.get("fmg-namebases")).toEqual([{ id: "base" }]);
  expect(await LocalDB.get("lastMap")).toBeNull();
});
