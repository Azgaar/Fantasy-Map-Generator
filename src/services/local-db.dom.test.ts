// Browser-mode test (vitest.browser.config.ts): needs a real IndexedDB
import { expect, test } from "vitest";
import { LocalDB } from "./local-db";

const request = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

test("a store made before July 2023, keyed by `k`, is replaced by one that takes writes", async () => {
  await request(indexedDB.deleteDatabase("d2"));
  const opening = indexedDB.open("d2");
  opening.onupgradeneeded = () => opening.result.createObjectStore("s", { keyPath: "k" });
  const old = await request(opening);
  await request(old.transaction("s", "readwrite").objectStore("s").put({ k: "lastMap", v: "old map" }));
  old.close();

  await LocalDB.set("fmg-namebases", [{ id: "base" }]);
  expect(await LocalDB.get("fmg-namebases")).toEqual([{ id: "base" }]);
  expect(await LocalDB.get("lastMap")).toBeNull();
});
