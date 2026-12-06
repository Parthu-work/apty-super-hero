import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  deleteRemovedDatabases,
  REMOVED_DATABASES,
} from "./removed-databases.js";

const create = (factory: IDBFactory, name: string) =>
  new Promise<void>((resolve, reject) => {
    const open = factory.open(name, 1);
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
    open.onerror = () => reject(open.error);
  });

const names = async (factory: IDBFactory) =>
  (await factory.databases()).map((db) => db.name);

describe("deleteRemovedDatabases (owner U-3)", () => {
  it("deletes the old KB pack and KB send-record databases and keeps every other", async () => {
    const factory = new IDBFactory();
    for (const name of [...REMOVED_DATABASES, "apty-cases-db"]) {
      await create(factory, name);
    }
    await deleteRemovedDatabases(factory);
    expect(await names(factory)).toEqual(["apty-cases-db"]);
  });

  it("resolves when there is nothing to delete", async () => {
    await expect(deleteRemovedDatabases(new IDBFactory())).resolves.toBe(
      undefined,
    );
  });
});
