// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type IsolatedWorldFacts,
  type MainWorldFacts,
  readIsolatedWorldInPage,
  readMainWorldInPage,
} from "./page-readers";
import {
  asRelease,
  clientReleaseByManagement,
  releaseFromPage,
} from "./player-release";
import { probeFromFacts } from "./tab-page";

const PAGE = "https://crm.example.com/leads/42";
const TENANT = "0f000000-0000-7000-8000-000000000000";
const ID5 = "a".repeat(32);
const ID4 = "b".repeat(32);

const noMain: MainWorldFacts = {
  five: null,
  four: null,
  widgetScript: null,
};

describe("the page readers (run in the tab, nothing else in scope)", () => {
  const resources = vi.fn(() => [] as Array<{ name: string }>);
  beforeEach(() => {
    vi.stubGlobal("performance", {
      getEntriesByType: resources,
      now: () => 60_000,
    });
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    delete (window as unknown as Record<string, unknown>)
      .__APTY_PLAYER_CONFIG__;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resources.mockReset();
    resources.mockReturnValue([]);
  });

  it("reads the 5.x injected config, the hosts its page CSP governs and its widget script, and no resource entries", () => {
    (window as unknown as Record<string, unknown>).__APTY_PLAYER_CONFIG__ = {
      tenantId: TENANT,
      contentURL: "https://content.apty.ai",
      iframeLocalStorageURL:
        "https://content.apty.ai/assets/5.4.1/widget/widget-injected/iframe-local-storage/index.html",
      isSelfHosted: false,
      aiBackendURL: "https://ai.apty.ai",
      eventGatewayURL: "https://events.apty.ai",
      fontsURL: "https://fonts.apty.ai",
      authToken: "not-read",
    };
    document.head.innerHTML =
      '<script id="apty-player-injected-widget-script" src="https://content.apty.ai/assets/5.4.1/widget/widget-injected/widget-script.js"></script>';
    const facts = readMainWorldInPage();
    expect(facts.five).toEqual({
      contentURL: "https://content.apty.ai",
      tenantId: TENANT,
      iframeLocalStorageURL:
        "https://content.apty.ai/assets/5.4.1/widget/widget-injected/iframe-local-storage/index.html",
      isSelfHosted: false,
      aiBackendURL: "https://ai.apty.ai",
      eventGatewayURL: "https://events.apty.ai",
      fontsURL: "https://fonts.apty.ai",
    });
    expect(facts.five).not.toHaveProperty("authToken");
    expect(facts.widgetScript).toContain("/assets/5.4.1/");
    expect("localeRequests" in facts).toBe(false);
    expect(facts.four).toBeNull();
  });

  it("reads the 4.x #letznav-script attributes as written", () => {
    document.body.innerHTML = `<script id="letznav-script" data-instanceid="yA87eWGa" data-content-url="https://cdn.apty.io/" data-reg-exp-url="false" data-self-hosted="" data-client-version="4.16.0" data-app-urls='[{"id":7,"environments":{"1":{"url":"https://crm.example.com/*"}}}]'></script>`;
    expect(readMainWorldInPage().four).toEqual({
      instanceId: "yA87eWGa",
      contentURL: "https://cdn.apty.io/",
      appUrls:
        '[{"id":7,"environments":{"1":{"url":"https://crm.example.com/*"}}}]',
      appUrlsValid: true,
      regExpUrl: "false",
      selfHosted: "",
      clientVersion: "4.16.0",
    });
  });

  it("finds each Client by its injected script and keeps only the named config keys", async () => {
    resources.mockReturnValue([
      { name: `chrome-extension://${ID5}/window-script.js` },
      { name: `chrome-extension://${ID4}/window.var.js?x=1` },
    ]);
    const fetchMock = vi.fn(async (url: string) => ({
      text: async () =>
        JSON.stringify(
          url.endsWith("/player-config.json")
            ? {
                contentURL: "https://content.apty.ai",
                tenantId: TENANT,
                storageURL: "secret",
              }
            : {
                contentURL: "https://cdn.apty.io",
                tenantKey: "yA87eWGa",
                regExpUrlFlag: "false",
                isSelfHosted: false,
                apiKey: "secret",
              },
        ),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const facts = await readIsolatedWorldInPage();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(facts).toMatchObject({
      five: [
        {
          id: ID5,
          from: "page",
          config: {
            contentURL: "https://content.apty.ai",
            tenantId: TENANT,
            isSelfHosted: false,
          },
        },
      ],
      four: [
        {
          id: ID4,
          from: "page",
          config: {
            contentURL: "https://cdn.apty.io",
            tenantKey: "yA87eWGa",
            regExpUrlFlag: "false",
            isSelfHosted: false,
          },
        },
      ],
      rendered: { four: false, five: false },
      configCache4x: null,
    });
    expect(JSON.stringify(facts)).not.toContain("secret");
  });

  it("C-7: keeps only the origins of the 5.x Client's storage and AI hosts", async () => {
    resources.mockReturnValue([
      { name: `chrome-extension://${ID5}/window-script.js` },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        text: async () =>
          JSON.stringify({
            contentURL: "https://content.apty.ai",
            tenantId: TENANT,
            storageURL: "https://store.customer-zq8.test/upload?token=abc",
            aiBackendURL: "https://ai.apty.ai/base/",
          }),
      })),
    );
    const facts = await readIsolatedWorldInPage();
    expect(facts.five[0]?.config).toMatchObject({
      storageURL: "https://store.customer-zq8.test",
      aiBackendURL: "https://ai.apty.ai",
    });
    expect(JSON.stringify(facts)).not.toMatch(/token|upload|base/);
  });

  it("gives up on a Client config file that does not answer in 3 s, and sends no credentials", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      resources.mockReturnValue([
        { name: `chrome-extension://${ID5}/window-script.js` },
      ]);
      const inits: RequestInit[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
              inits.push(init);
              init.signal?.addEventListener("abort", () =>
                reject(new Error("aborted")),
              );
            }),
        ),
      );
      const facts = readIsolatedWorldInPage();
      await vi.advanceTimersByTimeAsync(3_000);
      // The Client is still found by its script; only its config is unread.
      expect((await facts).five).toEqual([
        { id: ID5, from: "page", unreadable: "timeout" },
      ]);
      expect(inits[0]).toMatchObject({ credentials: "omit" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a Client config file over 256 KB", async () => {
    resources.mockReturnValue([
      { name: `chrome-extension://${ID5}/window-script.js` },
    ]);
    const big = JSON.stringify({
      contentURL: "https://content.apty.ai",
      tenantId: TENANT,
      padding: "x".repeat(256 * 1024),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        text: async () => big,
        json: async () => JSON.parse(big),
      })),
    );
    expect((await readIsolatedWorldInPage()).five).toEqual([
      { id: ID5, from: "page", unreadable: "too-large" },
    ]);
  });

  it("finds no Client when the page has no extension script, and fetches nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await readIsolatedWorldInPage()).toMatchObject({
      five: [],
      four: [],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the readers without the page's late markers (A-13, A-17, A-22)", () => {
  const resources = vi.fn(() => [] as Array<{ name: string }>);
  beforeEach(() => {
    vi.stubGlobal("performance", {
      getEntriesByType: resources,
      now: () => 60_000,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resources.mockReset();
    resources.mockReturnValue([]);
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("reads a known 4.x Client's config.json with no window.var.js on the page, and says why another's is unreadable", async () => {
    document.body.innerHTML = '<letznav-app-player id="apty-player-root">';
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith(`chrome-extension://${ID5}/`)) {
        throw new TypeError("Failed to fetch");
      }
      return {
        text: async () =>
          JSON.stringify({
            contentURL: "https://client.app.apty.io",
            tenantKey: "yA87eWGa",
            isSelfHosted: "yes",
          }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const facts = await readIsolatedWorldInPage([
      { id: ID4, version: "4.x", from: "management" },
      { id: ID5, version: "5.x", from: "configured" },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      `chrome-extension://${ID4}/config.json`,
      expect.anything(),
    );
    expect(facts.four).toEqual([
      {
        id: ID4,
        from: "management",
        config: expect.objectContaining({
          contentURL: "https://client.app.apty.io",
          tenantKey: "yA87eWGa",
          isSelfHosted: true,
        }),
      },
    ]);
    expect(facts.five).toEqual([
      { id: ID5, from: "configured", unreadable: "unreachable" },
    ]);
    expect(facts.rendered).toEqual({ four: true, five: false });
  });

  it("tries both Clients' files for a Client of unknown version, and drops it when neither reads", async () => {
    const other = "c".repeat(32);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === `chrome-extension://${ID4}/config.json`) {
          return {
            text: async () =>
              JSON.stringify({
                contentURL: "https://x.apty.io",
                tenantKey: "k",
              }),
          };
        }
        throw new TypeError("Failed to fetch");
      }),
    );
    const facts = await readIsolatedWorldInPage([
      { id: ID4, from: "management" },
      { id: other, from: "management" },
    ]);
    expect(facts.four.map((r) => r.id)).toEqual([ID4]);
    expect(facts.five).toEqual([]);
  });

  it("names the snippets' tenant files and the 4.x cached config", () => {
    document.head.innerHTML = `<script src="https://client.app.apty.ai/tenant-${TENANT}/widget-snippet.js"></script>`;
    resources.mockReturnValue([
      {
        name: "https://client.app.apty.io/tenant-yA87eWGa/injected-hook.js?token=",
      },
      { name: "https://other.example/tenant-x/flow.json" },
    ]);
    expect(readMainWorldInPage().snippetFiles).toEqual([
      {
        contentURL: "https://client.app.apty.ai",
        tenant: TENANT,
        file: "widget-snippet.js",
      },
      {
        contentURL: "https://client.app.apty.io",
        tenant: "yA87eWGa",
        file: "injected-hook.js",
      },
    ]);
  });

  it("reads the 4.x cached config and whether the player still uses it", async () => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.setItem(
      "letznav_config",
      JSON.stringify({
        tenantKey: "yA87eWGa",
        contentURL: "https://client.app.apty.io",
        validTill: String(new Date(Date.now() + 60_000)),
        featureFlags: { secret: true },
      }),
    );
    expect((await readIsolatedWorldInPage()).configCache4x).toEqual({
      tenantKey: "yA87eWGa",
      contentURL: "https://client.app.apty.io",
      isSelfHosted: false,
      live: true,
    });
  });
});

describe("probeFromFacts", () => {
  it("names the version and mode of each player", () => {
    const four: MainWorldFacts = {
      ...noMain,
      four: {
        instanceId: "yA87eWGa",
        contentURL: "https://cdn.apty.io/",
        appUrls: '[{"id":7,"environments":{}}]',
        appUrlsValid: true,
        regExpUrl: "false",
        selfHosted: null,
        clientVersion: null,
      },
    };
    expect(probeFromFacts(four, undefined, PAGE)).toEqual({
      ok: true,
      config: {
        version: "4.x",
        mode: "injected",
        contentURL: "https://cdn.apty.io",
        tenantId: "yA87eWGa",
        pageUrl: PAGE,
        // The injected config has no regExpUrlFlag; data-reg-exp-url is not it.
        regExpUrlFlag: false,
        isSelfHosted: false,
        appUrls: [{ id: 7, environments: {} }],
      },
    });
    // The script tag's data-client-version, without a fourth part.
    expect(
      probeFromFacts(
        {
          ...four,
          four: { ...four.four, clientVersion: "4.29.17.2" },
        } as never,
        undefined,
        PAGE,
      ),
    ).toMatchObject({
      config: {
        playerRelease: { release: "4.29.17", source: "client-attribute" },
      },
    });

    const ext4: IsolatedWorldFacts = {
      five: [],
      four: [
        {
          id: ID4,
          from: "page",
          config: {
            contentURL: "https://cdn.apty.io",
            tenantKey: "k",
            regExpUrlFlag: false,
          },
        },
      ],
    };
    expect(probeFromFacts(undefined, ext4, PAGE)).toMatchObject({
      ok: true,
      config: {
        version: "4.x",
        mode: "extension",
        clientExtensionId: ID4,
        regExpUrlFlag: false,
      },
    });
  });

  it("carries the 5.x release the page shows, and none in Extension mode without a locale request", () => {
    const injected: MainWorldFacts = {
      ...noMain,
      five: {
        contentURL: "https://content.apty.ai",
        tenantId: TENANT,
        iframeLocalStorageURL:
          "https://content.apty.ai/assets/5.2.3/widget/widget-injected/iframe-local-storage/index.html",
        fontsURL: "https://fonts.apty.ai",
      },
    };
    expect(probeFromFacts(injected, undefined, PAGE)).toMatchObject({
      ok: true,
      config: {
        version: "5.x",
        mode: "injected",
        playerRelease: { release: "5.2.3", source: "injected-config" },
        fontsURL: "https://fonts.apty.ai",
      },
    });
    const extension: IsolatedWorldFacts = {
      five: [
        {
          id: ID5,
          from: "page",
          config: { contentURL: "https://content.apty.ai", tenantId: TENANT },
        },
      ],
      four: [],
    };
    const probe = probeFromFacts(noMain, extension, PAGE);
    expect(probe.ok && probe.config.playerRelease).toBeFalsy();
  });

  it("C-7: carries the 5.x Client's storage and AI origins in Extension mode", () => {
    const extension: IsolatedWorldFacts = {
      five: [
        {
          id: ID5,
          from: "page",
          config: {
            contentURL: "https://content.apty.ai",
            tenantId: TENANT,
            storageURL: "https://store.apty.ai",
            aiBackendURL: "https://ai.apty.ai",
          },
        },
      ],
      four: [],
    };
    expect(probeFromFacts(noMain, extension, PAGE)).toMatchObject({
      ok: true,
      config: {
        mode: "extension",
        storageURL: "https://store.apty.ai",
        aiBackendURL: "https://ai.apty.ai",
      },
    });
  });

  it("lists every player when there are several, and uses the first", () => {
    const main: MainWorldFacts = {
      ...noMain,
      five: { contentURL: "https://content.apty.ai", tenantId: TENANT },
      four: {
        instanceId: "k",
        contentURL: "https://cdn.apty.io",
        appUrls: null,
        appUrlsValid: true,
        regExpUrl: null,
        selfHosted: null,
        clientVersion: null,
      },
    };
    expect(probeFromFacts(main, undefined, PAGE)).toMatchObject({
      ok: true,
      config: {
        version: "5.x",
        players: [
          { version: "5.x", mode: "injected" },
          { version: "4.x", mode: "injected" },
        ],
      },
    });
  });

  it("says Apty is there with no config, or not there at all", () => {
    expect(
      probeFromFacts(
        { ...noMain, five: { tenantId: TENANT } },
        { five: [], four: [] },
        PAGE,
      ),
    ).toEqual({ ok: false, reason: "no-config" });
    expect(probeFromFacts(noMain, { five: [], four: [] }, PAGE)).toEqual({
      ok: false,
      reason: "no-apty",
    });
  });
});

describe("probeFromFacts without the page's late markers", () => {
  const read4 = (
    id: string,
    from: "page" | "management" | "configured",
    tenantKey = "yA87eWGa",
  ) => ({
    id,
    from,
    config: { contentURL: "https://client.app.apty.io", tenantKey },
  });

  it("A-13: a 4.x Client found by management runs here when its player root is rendered", () => {
    expect(
      probeFromFacts(
        noMain,
        {
          five: [],
          four: [read4(ID4, "management")],
          rendered: { four: true, five: false },
        },
        PAGE,
      ),
    ).toEqual({
      ok: true,
      config: expect.objectContaining({
        version: "4.x",
        mode: "extension",
        tenantId: "yA87eWGa",
        contentURL: "https://client.app.apty.io",
        clientExtensionId: ID4,
        clientFoundBy: "management",
      }),
    });
  });

  it("A-23: a Client found by its ID that nothing on the page shows is installed, not on the page", () => {
    const probe = probeFromFacts(
      noMain,
      {
        five: [
          {
            id: ID5,
            from: "configured",
            config: { contentURL: "https://content.apty.ai", tenantId: TENANT },
          },
        ],
        four: [],
      },
      PAGE,
    );
    expect(probe).toMatchObject({
      ok: true,
      config: { version: "5.x", clientFoundBy: "configured", notOnPage: true },
    });
  });

  it("A-14: a Client the page runs with an unreadable config keeps its ID and version", () => {
    expect(
      probeFromFacts(
        noMain,
        {
          five: [],
          four: [{ id: ID4, from: "page", unreadable: "timeout" }],
        },
        PAGE,
      ),
    ).toEqual({
      ok: false,
      reason: "client-config-unreadable",
      version: "4.x",
      mode: "extension",
      clientExtensionId: ID4,
      unreadable: "timeout",
    });
  });

  it("A-19: lists every 4.x Client the page shows", () => {
    const other = "c".repeat(32);
    expect(
      probeFromFacts(
        undefined,
        { five: [], four: [read4(ID4, "page"), read4(other, "page", "t2")] },
        PAGE,
      ),
    ).toMatchObject({
      ok: true,
      config: {
        clientExtensionId: ID4,
        players: [{ clientExtensionId: ID4 }, { clientExtensionId: other }],
      },
    });
  });

  it("A-22: a 5.x snippet with no player config is 5.x Injected from the snippet's own URL", () => {
    expect(
      probeFromFacts(
        {
          ...noMain,
          snippetFiles: [
            {
              contentURL: "https://client.app.apty.ai/",
              tenant: TENANT,
              file: "app-urls.json",
            },
          ],
        },
        { five: [], four: [] },
        PAGE,
      ),
    ).toEqual({
      ok: true,
      config: {
        version: "5.x",
        mode: "injected",
        contentURL: "https://client.app.apty.ai",
        tenantId: TENANT,
        pageUrl: PAGE,
        configFrom: "snippet",
      },
    });
  });

  it("A-26: a 5.x Injected config only in a child frame is reported as such", () => {
    expect(
      probeFromFacts(noMain, { five: [], four: [] }, PAGE, [
        {
          ...noMain,
          five: { contentURL: "https://content.apty.ai", tenantId: TENANT },
        },
      ]),
    ).toMatchObject({
      ok: true,
      config: { version: "5.x", mode: "injected", inFrame: true },
    });
  });

  it("A-17: falls back to the 4.x player's live cached config, and flags a snippet the cache disagrees with", () => {
    const cache = {
      tenantKey: "oldKey1",
      contentURL: "https://client.app.apty.io",
      live: true,
    };
    expect(
      probeFromFacts(
        noMain,
        { five: [], four: [], configCache4x: cache },
        PAGE,
      ),
    ).toMatchObject({
      ok: true,
      config: {
        version: "4.x",
        mode: "injected",
        tenantId: "oldKey1",
        configFrom: "config-cache",
      },
    });
    expect(
      probeFromFacts(
        noMain,
        { five: [], four: [], configCache4x: { ...cache, live: false } },
        PAGE,
      ),
    ).toEqual({ ok: false, reason: "no-apty" });
    const snippet: MainWorldFacts = {
      ...noMain,
      four: {
        instanceId: "yA87eWGa",
        contentURL: "https://client.app.apty.io/",
        appUrls: null,
        appUrlsValid: true,
        regExpUrl: null,
        selfHosted: null,
        clientVersion: null,
      },
    };
    expect(
      probeFromFacts(
        snippet,
        { five: [], four: [], configCache4x: cache },
        PAGE,
      ),
    ).toMatchObject({ ok: true, config: { configCacheDiffers: true } });
  });
});

describe("the tab probe while the page is new (A-27)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reads once more after a short wait, then says the page is still loading", async () => {
    vi.useFakeTimers();
    const { tabAptyPage } = await import("./tab-page");
    const isolated: IsolatedWorldFacts = {
      five: [],
      four: [],
      loading: true,
      recent: true,
    };
    const executeScript = vi.fn(
      async (injection: { target: { allFrames?: boolean } }) =>
        injection.target.allFrames
          ? [{ frameId: 0, result: noMain }]
          : [{ frameId: 0, result: isolated }],
    );
    vi.stubGlobal("chrome", {
      runtime: { id: "self" },
      tabs: { get: async () => ({ url: PAGE }) },
      scripting: { executeScript },
      storage: { local: { get: async () => ({}) } },
      permissions: { contains: async () => false },
    });
    const probe = tabAptyPage(7).probe();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await probe).toEqual({ ok: false, reason: "loading" });
    expect(executeScript).toHaveBeenCalledTimes(4);

    executeScript.mockClear();
    isolated.loading = false;
    isolated.recent = false;
    expect(await tabAptyPage(7).probe()).toEqual({
      ok: false,
      reason: "no-apty",
    });
    expect(executeScript).toHaveBeenCalledTimes(2);
  });
});

describe("a page Chrome lets the extension read nothing of", () => {
  const probing = async (url: string, message: string) => {
    vi.stubGlobal("chrome", {
      runtime: { id: "self" },
      tabs: { get: async () => ({ url }) },
      scripting: {
        executeScript: async () => {
          throw new Error(message);
        },
      },
      storage: { local: { get: async () => ({}) } },
      permissions: { contains: async () => false },
    });
    const { tabAptyPage } = await import("./tab-page");
    return tabAptyPage(7).probe();
  };

  it.each([
    [
      "chrome://extensions/",
      "Cannot access a chrome:// URL",
      "restricted-page",
    ],
    [
      "https://chromewebstore.google.com/detail/x",
      "The extensions gallery cannot be scripted.",
      "restricted-page",
    ],
    [
      PAGE,
      "This page cannot be scripted due to an ExtensionsSettings policy.",
      "page-blocked",
    ],
    [PAGE, "Frame with ID 0 is showing error page", "page-error"],
    [PAGE, "No tab with id: 7.", "tab-closed"],
    [PAGE, "Frame with ID 0 was removed.", "loading"],
    [
      PAGE,
      "Cannot access contents of the page. Extension manifest must request permission to access the respective host.",
      "not-readable",
    ],
  ])("%s: %s → %s", async (url, message, reason) => {
    expect(await probing(url, message)).toEqual({ ok: false, reason });
  });
});

describe("the 5.x player release (C-1)", () => {
  it("reads it from the injected base URL, then the widget script", () => {
    expect(
      releaseFromPage({
        iframeLocalStorageURL:
          "https://c.apty.ai/assets/5.4.1-rc.2/widget/widget-injected/iframe-local-storage/index.html",
      }),
    ).toEqual({ release: "5.4.1-rc.2", source: "injected-config" });
    expect(
      releaseFromPage({
        iframeLocalStorageURL:
          "https://self.example/js/iframe-local-storage/index.html",
        widgetScript:
          "https://c.apty.ai/assets/5.2.3/widget/widget-injected/widget-script.js",
      }),
    ).toEqual({ release: "5.2.3", source: "widget-script" });
    expect(releaseFromPage({})).toBeUndefined();
  });

  it("reads the installed Client's version through management, only once it is granted", async () => {
    const contains = vi.fn(async () => true);
    const getAll = vi.fn(async () => [
      { id: "x".repeat(32), version: "9.9.9" },
      { id: ID5, version: "5.2.4.1" },
      { id: ID4, version: "4.29.17.3" },
    ]);
    vi.stubGlobal("chrome", {
      permissions: { contains },
      management: { getAll },
    });
    try {
      expect(await clientReleaseByManagement(ID5)).toEqual({
        release: "5.2.4",
        source: "management",
      });
      expect(await clientReleaseByManagement(ID4)).toEqual({
        release: "4.29.17",
        source: "management",
      });
      expect(await clientReleaseByManagement("z".repeat(32))).toBeUndefined();
      contains.mockResolvedValue(false);
      getAll.mockClear();
      expect(await clientReleaseByManagement(ID5)).toBeUndefined();
      expect(getAll).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("takes a release the SE types, and nothing else", () => {
    expect(asRelease(" v5.2.4 ")).toBe("5.2.4");
    expect(asRelease("5.2")).toBeUndefined();
    expect(asRelease("latest")).toBeUndefined();
    expect(asRelease(5)).toBeUndefined();
  });
});

describe("the probe's own bounds (WP2 review)", () => {
  it("drops values the page made too long, and a malformed data-app-urls", () => {
    expect(
      probeFromFacts(
        {
          ...noMain,
          five: {
            contentURL: `https://c.apty.ai/${"x".repeat(3000)}`,
            tenantId: TENANT,
          },
        },
        undefined,
        PAGE,
      ),
    ).toEqual({ ok: false, reason: "no-config" });
    expect(
      probeFromFacts(
        {
          ...noMain,
          four: {
            instanceId: "k",
            contentURL: "https://cdn.apty.io",
            appUrls: "[{",
            appUrlsValid: false,
            regExpUrl: null,
            selfHosted: null,
            clientVersion: null,
          },
        },
        undefined,
        PAGE,
      ),
    ).toEqual({ ok: false, reason: "no-config" });
  });

  it("keeps the 4.x Extension config.json app-urls", () => {
    const appUrls = [
      { id: 7, environments: { 1: { url: "https://crm.example.com/*" } } },
    ];
    expect(
      probeFromFacts(
        undefined,
        {
          five: [],
          four: [
            {
              id: ID4,
              from: "page",
              config: {
                contentURL: "https://cdn.apty.io",
                tenantKey: "k",
                appUrls,
              },
            },
          ],
        },
        PAGE,
      ),
    ).toMatchObject({ ok: true, config: { appUrls } });
  });

  it("ignores a release with an overlong suffix", () => {
    expect(
      releaseFromPage({
        iframeLocalStorageURL: `https://c.apty.ai/assets/5.2.4-${"a".repeat(40)}/widget/x`,
      }),
    ).toBeUndefined();
  });
});
