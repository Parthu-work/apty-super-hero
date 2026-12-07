import { describe, expect, it, vi } from "vitest";
import {
  REMOVED_ALARM,
  REMOVED_STORAGE_KEYS,
  removeKbPackLeftovers,
} from "./removed-kb-packs";

describe("the KB packs' leftovers at start-up (owner U-3, C11-3)", () => {
  const chromeWith = (fail = false) => {
    const clear = vi.fn(async () =>
      fail ? Promise.reject(new Error("x")) : true,
    );
    const remove = vi.fn(async () => undefined);
    return {
      api: { alarms: { clear }, storage: { local: { remove } } } as never,
      clear,
      remove,
    };
  };

  it("deletes the databases, clears the pack-sync alarm and removes the packs-changed key", async () => {
    const { api, clear, remove } = chromeWith();
    const deleteDatabases = vi.fn(async () => {});
    await removeKbPackLeftovers(api, deleteDatabases);
    expect(deleteDatabases).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith(REMOVED_ALARM);
    expect(remove).toHaveBeenCalledWith([...REMOVED_STORAGE_KEYS]);
  });

  it("finishes the other steps when one fails", async () => {
    const { api, remove } = chromeWith(true);
    await expect(
      removeKbPackLeftovers(api, async () => {
        throw new Error("blocked");
      }),
    ).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalled();
  });
});
