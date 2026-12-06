import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { indexedDbRecords } from "./indexed-db-records.js";

describe("indexedDbRecords", () => {
  const unstorable = { fn: () => undefined };

  it("writes all of a putAll or none of it", async () => {
    const db = indexedDbRecords("records-test", new IDBFactory());
    await db.putAll([
      ["a", { v: "old" }],
      ["b", { v: "old" }],
    ]);
    await expect(
      db.putAll([
        ["a", { v: "new" }],
        ["b", unstorable],
      ]),
    ).rejects.toThrow();
    expect(await db.get("a")).toEqual({ v: "old" });
    expect(await db.get("b")).toEqual({ v: "old" });
  });

  it("moves values and deletes keys in one write", async () => {
    const db = indexedDbRecords("records-test", new IDBFactory());
    await db.putAll([["a", 1]]);
    await db.moveAll([["c", 3]], ["a"]);
    expect(await db.get("a")).toBeUndefined();
    expect(await db.get("c")).toBe(3);
  });
});
