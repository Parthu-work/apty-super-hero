const STORE = "records";

/**
 * A key-value database. `putAll` and `moveAll` write all or nothing, in one
 * read-write transaction (K21 F8).
 */
export interface KeyValueRecords {
  get<T>(key: string): Promise<T | undefined>;
  putAll(entries: ReadonlyArray<readonly [string, unknown]>): Promise<void>;
  moveAll(
    puts: ReadonlyArray<readonly [string, unknown]>,
    deletes: readonly string[],
  ): Promise<void>;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** `KeyValueRecords` on an IndexedDB database with one object store, opened on first use. */
export function indexedDbRecords(
  dbName: string,
  factory?: IDBFactory,
): KeyValueRecords {
  let opened: Promise<IDBDatabase> | undefined;
  const db = () => {
    opened ??= new Promise((resolve, reject) => {
      const open = (factory ?? indexedDB).open(dbName, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) {
          open.result.createObjectStore(STORE);
        }
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => {
        opened = undefined;
        reject(open.error);
      };
    });
    return opened;
  };
  /** Every put and delete in one read-write transaction: resolves on complete, rejects on error or abort. */
  const writeAll = async (
    puts: ReadonlyArray<readonly [string, unknown]>,
    deletes: readonly string[],
  ) => {
    const transaction = (await db()).transaction(STORE, "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () =>
        reject(transaction.error ?? new Error("The write was aborted."));
    });
    const store = transaction.objectStore(STORE);
    try {
      for (const [key, value] of puts) store.put(value, key);
      for (const key of deletes) store.delete(key);
    } catch (error) {
      transaction.abort();
      await done.catch(() => undefined);
      throw error;
    }
    await done;
  };
  return {
    get: async <T>(key: string) =>
      (await request(
        (await db()).transaction(STORE, "readonly").objectStore(STORE).get(key),
      )) as T | undefined,
    putAll: (entries) => writeAll(entries, []),
    moveAll: (puts, deletes) => writeAll(puts, deletes),
  };
}
