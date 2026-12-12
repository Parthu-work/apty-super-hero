import type { KeyValueRecords } from "./indexed-db-records.js";

/** `KeyValueRecords` in memory, for tests: values are cloned in and out, as IndexedDB does. */
export function memoryRecords(): KeyValueRecords {
  const data = new Map<string, unknown>();
  return {
    get: async (key) => structuredClone(data.get(key)) as never,
    putAll: async (entries) => {
      for (const [key, value] of entries) data.set(key, structuredClone(value));
    },
    moveAll: async (puts, deletes) => {
      for (const [key, value] of puts) data.set(key, structuredClone(value));
      for (const key of deletes) data.delete(key);
    },
  };
}
