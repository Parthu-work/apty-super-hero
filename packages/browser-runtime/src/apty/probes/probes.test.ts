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
    vi.stubGlobal("performance", { getEntriesByType: resources });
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

  it("reads the 5.x injected config and its widget script, and no resource entries", () => {
    (window as unknown as Record<string, unknown>).__APTY_PLAYER_CONFIG__ = {
      tenantId: TENANT,
      contentURL: "https://content.apty.ai",
      iframeLocalStorageURL:
        "https://content.apty.ai/assets/5.4.1/widget/widget-injected/iframe-local-storage/index.html",
      isSelfHosted: false,
      aiBackendURL: "https://not-read.example",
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
    });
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
    expect(facts).toEqual({
      five: {
        id: ID5,
        config: {
          contentURL: "https://content.apty.ai",
          tenantId: TENANT,
          isSelfHosted: false,
        },
      },
      four: {
        id: ID4,
        config: {
          contentURL: "https://cdn.apty.io",
          tenantKey: "yA87eWGa",
          regExpUrlFlag: "false",
          isSelfHosted: false,
        },
      },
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
    expect(facts.five?.config).toMatchObject({
      storageURL: "https://store.customer-zq8.test",
      aiBackendURL: "https://ai.apty.ai",
    });
    expect(JSON.stringify(facts)).not.toMatch(/token|upload|base/);
  });

  it("gives up on a Client config file that does not answer in 3 s, and sends no credentials", async () => {
    vi.useFakeTimers();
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
      expect(await facts).toEqual({ five: { id: ID5 }, four: null });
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
    expect(await readIsolatedWorldInPage()).toEqual({
      five: { id: ID5 },
      four: null,
    });
  });

  it("finds no Client when the page has no extension script, and fetches nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await readIsolatedWorldInPage()).toEqual({ five: null, four: null });
    expect(fetchMock).not.toHaveBeenCalled();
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

    const ext4: IsolatedWorldFacts = {
      five: null,
      four: {
        id: ID4,
        config: {
          contentURL: "https://cdn.apty.io",
          tenantKey: "k",
          regExpUrlFlag: false,
        },
      },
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
      },
    };
    expect(probeFromFacts(injected, undefined, PAGE)).toMatchObject({
      ok: true,
      config: {
        version: "5.x",
        mode: "injected",
        playerRelease: { release: "5.2.3", source: "injected-config" },
      },
    });
    const extension: IsolatedWorldFacts = {
      five: {
        id: ID5,
        config: { contentURL: "https://content.apty.ai", tenantId: TENANT },
      },
      four: null,
    };
    const probe = probeFromFacts(noMain, extension, PAGE);
    expect(probe.ok && probe.config.playerRelease).toBeFalsy();
  });

  it("C-7: carries the 5.x Client's storage and AI origins in Extension mode", () => {
    const extension: IsolatedWorldFacts = {
      five: {
        id: ID5,
        config: {
          contentURL: "https://content.apty.ai",
          tenantId: TENANT,
          storageURL: "https://store.apty.ai",
          aiBackendURL: "https://ai.apty.ai",
        },
      },
      four: null,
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
      probeFromFacts(undefined, { five: { id: ID5 }, four: null }, PAGE),
    ).toEqual({ ok: false, reason: "no-config" });
    expect(probeFromFacts(noMain, { five: null, four: null }, PAGE)).toEqual({
      ok: false,
      reason: "no-apty",
    });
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
          five: null,
          four: {
            id: ID4,
            config: {
              contentURL: "https://cdn.apty.io",
              tenantKey: "k",
              appUrls,
            },
          },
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
