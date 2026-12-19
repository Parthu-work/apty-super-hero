import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("pageFacts5xOnTab: the page's user and mode (C-16, C-17)", () => {
  afterEach(() => {
    vi.doUnmock("../case-run/case-intake.js");
    vi.resetModules();
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  const factsFor = async (
    user: unknown,
    mode?: "extension" | "injected",
    config: Record<string, unknown> = {},
  ) => {
    vi.resetModules();
    vi.doMock("../case-run/case-intake.js", () => ({
      pageUserOf: async () => user,
    }));
    vi.doMock("./tab-page.js", () => ({
      presenceOnTab: async () => undefined,
      tabAptyPage: () => ({
        probe: async () =>
          mode
            ? { ok: true, config: { version: "5.x", mode, ...config } }
            : { ok: false, reason: "no-apty" },
      }),
    }));
    (globalThis as { chrome?: unknown }).chrome = {
      scripting: { executeScript: async () => [] },
    };
    const { pageFacts5xOnTab } = await import("./page-5x");
    return pageFacts5xOnTab("c", 1);
  };
  const facts = async (user: unknown) => (await factsFor(user)).pageUser;

  it("an ID read from dev mode is the player's own, so the user's ID is still not on the page", async () => {
    expect(await facts({ value: "u-1" })).toBe("found");
    expect(await facts({ value: "ap-1", devMode: true })).toBe("absent");
    expect(await facts("absent")).toBe("absent");
  });

  it("C-17: carries the page's 5.x mode, so the injected-only rows can show", async () => {
    expect((await factsFor("absent", "injected")).mode).toBe("injected");
    expect((await factsFor("absent", "extension")).mode).toBe("extension");
    expect((await factsFor("absent")).mode).toBeUndefined();
  });

  it("C-6, C-7: carries self-hosting, and in Extension mode the origins of the hosts the Client's background fetches", async () => {
    const config = {
      isSelfHosted: true,
      contentURL: "https://cdn.customer-zq8.test/content/",
      storageURL: "https://store.apty.ai",
      aiBackendURL: "not a url",
    };
    const extension = await factsFor("absent", "extension", config);
    expect(extension.selfHosted).toBe(true);
    expect(extension.configHosts).toEqual([
      { field: "contentURL", origin: "https://cdn.customer-zq8.test" },
      { field: "storageURL", origin: "https://store.apty.ai" },
    ]);
    const injected = await factsFor("absent", "injected", config);
    expect(injected.selfHosted).toBe(true);
    expect(injected.configHosts).toBeUndefined();
    expect((await factsFor("absent", "extension")).selfHosted).toBeUndefined();
  });

  it("LD5-CSP: in Injected mode carries the URLs the player loads from the page, never in Extension mode", async () => {
    const config = {
      contentURL: "https://content.apty.ai",
      tenantId: "t-1",
      widgetScript: "https://content.apty.ai/assets/5.4.1/widget-script.js",
      iframeLocalStorageURL: "https://content.apty.ai/assets/5.4.1/ls.html",
      storageURL: "https://store.apty.ai",
      eventGatewayURL: "https://events.apty.ai",
      fontsURL: "https://fonts.apty.ai",
    };
    expect((await factsFor("absent", "injected", config)).injectedUrls).toEqual(
      config,
    );
    expect(
      (
        await factsFor("absent", "injected", {
          contentURL: "https://cdn.customer.test/apty",
          tenantId: "t-1",
          configFrom: "snippet",
        })
      ).injectedUrls,
    ).toEqual({
      contentURL: "https://cdn.customer.test/apty",
      tenantId: "t-1",
      fromSnippet: true,
    });
    expect(
      (await factsFor("absent", "extension", config)).injectedUrls,
    ).toBeUndefined();
  });
});
