// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readPage4xInPage } from "./page-4x";

describe("readPage4xInPage: the injected snippet and its cached config (D-18, D-23, D-24, D-25)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("reads the snippet's raw attributes and only the cache's time stamp", () => {
    document.body.innerHTML =
      '<script id="letznav-script" data-self-hosted="false" data-client-version="4.21.3"></script>';
    localStorage.setItem(
      "apty_config",
      JSON.stringify({
        validTill: "Sun Nov 29 2026 13:00:00 GMT+0000",
        featureFlags: { selfHosted: { status: true } },
        staticFilesPath: "https://static.example.test/",
      }),
    );
    const read = readPage4xInPage({ steps: [] });
    expect(read.snippet).toEqual({
      selfHosted: "false",
      regExpUrl: null,
      clientVersion: "4.21.3",
    });
    expect(read.configValidTill).toBe("Sun Nov 29 2026 13:00:00 GMT+0000");
    expect(JSON.stringify(read)).not.toContain("static.example.test");
    expect(read.firefox).toBeUndefined();
  });

  it("A-20: tells an isolation build's player by its script frame, not the class the player overwrites", () => {
    document.body.innerHTML =
      '<letznav-app-player id="apty-player-root" class="letznav-theme-default"></letznav-app-player>';
    expect(readPage4xInPage({ steps: [] }).playerRoot).toBe("rendered");
    document.body.insertAdjacentHTML(
      "beforeend",
      '<iframe id="letznav-frame-script" src="about:blank"></iframe>',
    );
    expect(readPage4xInPage({ steps: [] }).playerRoot).toBe("isolated");
  });

  it("says when there is no snippet or no cache, and names Firefox", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
    );
    const read = readPage4xInPage({ steps: [] });
    expect(read.snippet).toBeUndefined();
    expect(read.configValidTill).toBeNull();
    expect(read.firefox).toBe(true);
    localStorage.setItem("apty_config", "{not json");
    expect(readPage4xInPage({ steps: [] }).configValidTill).toBeUndefined();
  });
});

describe("readPage4xInPage: announcements dismissed this session (A4-08)", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it("reads the numeric ids in apty-user-session-data.announcements, as the player compares them", () => {
    sessionStorage.setItem(
      "apty-user-session-data",
      JSON.stringify({ announcements: [12, "13", 14], flows: [3] }),
    );
    expect(readPage4xInPage({ steps: [] }).dismissedAnnouncements).toEqual([
      "12",
      "14",
    ]);
  });

  it("keeps only the dismissed ids: the user's name beside them and other keys stay in the page", () => {
    sessionStorage.setItem(
      "apty-user-session-data",
      JSON.stringify({
        announcements: [12],
        userName: "jane.doe@example.com",
      }),
    );
    sessionStorage.setItem("auth_token", "tok-zq81");
    const read = JSON.stringify(readPage4xInPage({ steps: [] }));
    expect(read).not.toContain("jane.doe@example.com");
    expect(read).not.toContain("tok-zq81");
  });

  it("no key is none dismissed; an unreadable value is not known", () => {
    expect(readPage4xInPage({ steps: [] }).dismissedAnnouncements).toEqual([]);
    sessionStorage.setItem("apty-user-session-data", "{not json");
    expect(
      readPage4xInPage({ steps: [] }).dismissedAnnouncements,
    ).toBeUndefined();
  });
});

describe("readPage4xInPage: step IDs are Apty content's", () => {
  it("keeps a step ID such as __proto__ as an own key (CodeQL js/prototype-polluting-assignment)", () => {
    const read = readPage4xInPage({
      steps: ["__proto__", "constructor"].map((id) => ({
        id,
        type: 3 as const,
        selector: "#absent",
      })),
    });
    expect(Object.entries(read.elements)).toEqual([
      ["__proto__", "absent"],
      ["constructor", "absent"],
    ]);
  });
});

describe("readPage4xInPage: in-page navigation since load (SPA4-01)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    history.replaceState(null, "", "/");
  });

  it("names the parts of the address that moved, and leaves them out when the load is unknown", () => {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { name: `${location.origin}/leads` },
    ] as unknown as PerformanceEntry[]);
    history.replaceState(null, "", "/leads?view=all");
    expect(readPage4xInPage({ steps: [] }).routeMoved).toEqual(["search"]);
    vi.restoreAllMocks();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
    expect(readPage4xInPage({ steps: [] })).not.toHaveProperty("routeMoved");
  });
});

describe("readPage4xInPage: the player's own marks (DV4-01)", () => {
  it("lists each marked item and the running step, once", () => {
    document.body.innerHTML = `
      <input data-apty-tooltip-5101="5101-1" data-apty-validation-7="7-2">
      <b data-apty-tooltip-5101="5101-1"></b>
      <button data-apty-workflow-step-id="42-3" data-apty-other="x"></button>`;
    const { markers } = readPage4xInPage({ steps: [] });
    expect([...(markers ?? [])].sort()).toEqual([
      "step-42",
      "tooltip-5101",
      "validation-7",
    ]);
    document.body.innerHTML = "";
    expect(readPage4xInPage({ steps: [] }).markers).toEqual([]);
  });
});
