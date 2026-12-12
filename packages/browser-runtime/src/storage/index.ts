/**
 * Browser Storage Implementations
 * Provides storage adapters for browser extensions
 */

export {
  indexedDbRecords,
  type KeyValueRecords,
} from "./indexed-db-records.js";
export { type IndexedDBConfig, IndexedDBStorage } from "./indexeddb-storage.js";
export {
  deleteRemovedDatabases,
  REMOVED_DATABASES,
} from "./removed-databases.js";

export {
  ChromeStorageAdapter,
  chromeStorageAdapter,
  type WatchCallback,
} from "./storage-adapter.js";
