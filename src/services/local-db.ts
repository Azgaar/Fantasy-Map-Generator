// A key-value store over IndexedDB, for blobs too large for localStorage
const DATABASE_NAME = "d2";
const STORE_NAME = "s";
const KEY_PATH = "key";

let opening: Promise<IDBDatabase> | undefined;

const isSupported = (): boolean => typeof indexedDB !== "undefined";

function openDatabase(): Promise<IDBDatabase> {
  if (opening) return opening;
  const pending = openCurrent();
  opening = pending;
  const reset = () => invalidate(pending);
  pending.then(db => {
    db.onclose = reset;
    db.onversionchange = () => {
      reset();
      db.close();
    };
  }, reset);
  return pending;
}

function invalidate(pending: Promise<IDBDatabase>): void {
  if (opening === pending) opening = undefined;
}

async function openCurrent(): Promise<IDBDatabase> {
  const db = await open();
  if (isCurrent(db)) return db;
  db.close();
  return open(db.version + 1);
}

function open(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isSupported()) return reject(new Error("IndexedDB is not supported"));
    const request = indexedDB.open(DATABASE_NAME, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(STORE_NAME)) db.deleteObjectStore(STORE_NAME);
      db.createObjectStore(STORE_NAME, { keyPath: KEY_PATH });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request error"));
  });
}

// until July 2023 the store was keyed by "k": it reads as empty and refuses every write
function isCurrent(db: IDBDatabase): boolean {
  if (!db.objectStoreNames.contains(STORE_NAME)) return false;
  return db.transaction(STORE_NAME).objectStore(STORE_NAME).keyPath === KEY_PATH;
}

// A connection can start closing before its close event reaches us.
async function startTransaction(mode: "readonly" | "readwrite", retry = true): Promise<IDBTransaction> {
  const pending = openDatabase();
  const db = await pending;
  try {
    return db.transaction(STORE_NAME, mode);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "InvalidStateError")) throw error;
    invalidate(pending);
    if (!retry) throw error;
    return startTransaction(mode, false);
  }
}

/** Any value IndexedDB can clone; null when the key is missing */
async function get<T = Blob>(key: string): Promise<T | null> {
  const transaction = await startTransaction("readonly");
  return new Promise((resolve, reject) => {
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result?.value || null);
    request.onerror = () => reject(request.error);
  });
}

/** Settles once the write is committed: a full storage aborts the transaction after the request has passed */
async function set(key: string, value: unknown): Promise<void> {
  const transaction = await startTransaction("readwrite");
  return new Promise((resolve, reject) => {
    transaction.objectStore(STORE_NAME).put({ key, value });
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB write aborted"));
  });
}

async function remove(key: string): Promise<void> {
  const transaction = await startTransaction("readwrite");
  return new Promise((resolve, reject) => {
    const request = transaction.objectStore(STORE_NAME).delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export const LocalDB = { isSupported, get, set, remove };
