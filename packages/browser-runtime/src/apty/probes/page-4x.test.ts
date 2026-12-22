import { afterEach, describe, expect, it, vi } from "vitest";
import { segmentDataKeysInPage } from "./page-4x";

const g = globalThis as { window?: unknown };

describe("segmentDataKeysInPage (SCR-11/4x)", () => {
  afterEach(() => {
    delete g.window;
  });

  it("reads the top-level keys only, and says when the result is absent", () => {
    g.window = { __APTY_ADVANCED_JS_DATA__: { tier: { level: 2 }, empId: 7 } };
    expect(segmentDataKeysInPage()).toEqual({
      state: "keys",
      keys: ["tier", "empId"],
    });
    g.window = {};
    expect(segmentDataKeysInPage()).toEqual({ state: "absent" });
    g.window = { __APTY_ADVANCED_JS_DATA__: "gold" };
    expect(segmentDataKeysInPage()).toEqual({ state: "absent" });
  });

  it("never calls a getter", () => {
    let called = false;
    const page = {};
    Object.defineProperty(page, "__APTY_ADVANCED_JS_DATA__", {
      get() {
        called = true;
        return { x: 1 };
      },
    });
    g.window = page;
    expect(segmentDataKeysInPage()).toEqual({ state: "unreadable" });
    expect(called).toBe(false);
  });
});

describe("readPage4xOnTab: the page's mode and segment-script keys", () => {
  afterEach(() => {
    vi.doUnmock("./tab-page.js");
    vi.doUnmock("./page-csp.js");
    vi.resetModules();
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  const readFor = async (
    mode?: "extension" | "injected",
    config: Record<string, unknown> = {},
  ) => {
    vi.resetModules();
    vi.doMock("./tab-page.js", () => ({
      tabAptyPage: () => ({
        probe: async () =>
          mode
            ? { ok: true, config: { version: "4.x", mode, ...config } }
            : { ok: false, reason: "no-apty" },
      }),
    }));
    vi.doMock("./page-csp.js", () => ({
      pageCspBlocksEval: async () => undefined,
      pageCspAllows: async () => ({}),
      pageCspOf: async () => ({
        policies: ["require-trusted-types-for 'script'"],
        headerRead: true,
      }),
    }));
    const worlds: unknown[] = [];
    (globalThis as { chrome?: unknown }).chrome = {
      scripting: {
        executeScript: async (call: { world?: string }) => {
          worlds.push(call.world);
          return call.world === "MAIN"
            ? [{ result: { state: "keys", keys: ["tier"] } }]
            : [{ result: { url: "https://app.example.test/" } }];
        },
      },
    };
    const { readPage4xOnTab } = await import("./page-4x");
    return { read: await readPage4xOnTab(1, {}), worlds };
  };

  it("reads the keys in the page's main world only for an injected player", async () => {
    const injected = await readFor("injected");
    expect(injected.read).toMatchObject({
      mode: "injected",
      segmentData: { state: "keys", keys: ["tier"] },
    });
    expect(injected.worlds).toEqual([undefined, "MAIN"]);
    expect(injected.read?.csp?.headerRead).toBe(true);
    const extension = await readFor("extension");
    expect(extension.read?.mode).toBe("extension");
    expect(extension.read?.segmentData).toBeUndefined();
    expect(extension.worlds).toEqual([undefined]);
    expect((await readFor()).read?.mode).toBeUndefined();
  });

  it("D-20: says whether an Extension-mode Client is self-hosted, and nothing for an injected one", async () => {
    const own = await readFor("extension", { isSelfHosted: true });
    expect(own.read?.selfHosted).toBe(true);
    expect((await readFor("extension")).read?.selfHosted).toBe(false);
    const injected = await readFor("injected", { isSelfHosted: true });
    expect(injected.read?.selfHosted).toBeUndefined();
  });
});
