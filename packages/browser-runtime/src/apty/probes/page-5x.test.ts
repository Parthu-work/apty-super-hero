import { afterEach, describe, expect, it } from "vitest";
import { augmentationKeysInPage } from "./page-5x";

const g = globalThis as { window?: unknown };

describe("augmentationKeysInPage (SCR-10)", () => {
  afterEach(() => {
    delete g.window;
  });

  it("reads the top-level keys only, and says when the augmentation is absent", () => {
    g.window = { aptyAugmentation: { tier: { level: 2 }, employee: "e-1" } };
    expect(augmentationKeysInPage()).toEqual({
      state: "keys",
      keys: ["tier", "employee"],
    });
    g.window = {};
    expect(augmentationKeysInPage()).toEqual({ state: "absent" });
  });

  it("never calls a getter", () => {
    let called = false;
    const page = {};
    Object.defineProperty(page, "aptyAugmentation", {
      get() {
        called = true;
        return { x: 1 };
      },
    });
    g.window = page;
    expect(augmentationKeysInPage()).toEqual({ state: "unreadable" });
    expect(called).toBe(false);
  });
});
