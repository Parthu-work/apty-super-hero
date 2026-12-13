import type { DomHealthSnapshot } from "@apty/dom-snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockTabsGet = vi.hoisted(() => vi.fn());
const mockTabsUpdate = vi.hoisted(() => vi.fn());
const mockSendMessage = vi.hoisted(() => vi.fn());
const mockGetAllFrames = vi.hoisted(() => vi.fn());
const onUpdatedListeners = vi.hoisted(
  () => [] as Array<(id: number, info: { status?: string }) => void>,
);

let currentUrl = "https://app.example.com/home";
const linksByUrl = new Map<string, unknown[]>();
const candidatesByUrl = new Map<string, unknown[]>();

type TabMessage = { request?: string } & Record<string, unknown>;

(global as any).chrome = {
  tabs: {
    get: mockTabsGet,
    update: mockTabsUpdate,
    sendMessage: mockSendMessage,
    onUpdated: {
      addListener: (fn: (id: number, info: { status?: string }) => void) => {
        onUpdatedListeners.push(fn);
      },
      removeListener: (fn: (id: number, info: { status?: string }) => void) => {
        const i = onUpdatedListeners.indexOf(fn);
        if (i >= 0) onUpdatedListeners.splice(i, 1);
      },
    },
  },
  webNavigation: {
    getAllFrames: mockGetAllFrames,
  },
  runtime: { lastError: undefined as { message?: string } | undefined },
};

import { runApplicationDomHealthAudit } from "./application-audit";

const SEED_REF = {
  version: 1,
  hostChain: [],
  path: [],
  frameKey: "",
};

const TAB_ID = 7;

function snapshotFixture(url: string): DomHealthSnapshot {
  return {
    collectedAt: Date.now(),
    url,
    title: `Title for ${url}`,
    counts: {
      totalElements: 10,
      interactiveElements: 1,
      buttons: 1,
      inputs: 0,
      selects: 0,
      textareas: 0,
      links: 0,
      forms: 0,
      contentEditable: 0,
    },
    elementUniverse: {
      totalElements: 10,
      meaningfulElements: 10,
      interactiveElements: 1,
      hiddenElements: 0,
      inaccessibleElements: 0,
      iframeElements: 0,
      shadowDomElements: 0,
    },
    elementReports: [
      {
        tagName: "button",
        classification: "interactive",
        attributes: { dataAttributes: { testid: "go" } },
        outcome: "DIRECT_SUCCESS",
        strategy: "direct",
        bestSelector: '[data-testid="go"]',
        matchCount: 1,
        ancestorDepthUsed: 0,
        usesPositionalSelector: false,
        dynamicAttributeNames: [],
        stableAttributeNames: ["data-testid"],
        winningAttribute: "data-testid",
        hasAccessibleName: true,
        hitTest: { pointsPassed: 9, classification: "fully-targetable" },
        stability: "UNKNOWN",
      },
    ],
    analysisCoverage: {
      candidatesFound: 1,
      candidatesAnalyzed: 1,
      capped: false,
      capReason: null,
    },
    selectorAnalysis: {
      totalAnalyzed: 1,
      directSuccess: 1,
      recoveredByIgnore: 0,
      recoveredByPartial: 0,
      recoveredByContext: 0,
      positionalOnly: 0,
      ambiguous: 0,
      wrongTarget: 0,
      notResolved: 0,
      inaccessible: 0,
    },
    dynamicAttributes: {
      idsObserved: 0,
      idsDynamicByHeuristic: 0,
      idsChangedAcrossSnapshots: 0,
      classesObserved: 0,
      classesDynamicByHeuristic: 0,
      classesChangedAcrossSnapshots: 0,
      hasMultiSnapshotEvidence: false,
    },
    stability: {
      trackedFromPrevious: 0,
      directStable: 0,
      recoveredStable: 0,
      positionalStable: 0,
      wrongTarget: 0,
      notResolved: 0,
      detached: 0,
      new: 0,
      unknown: 1,
      nodeReplacedButLogicallyStable: 0,
      ambiguous: 0,
      inaccessible: 0,
    },
    hitTesting: {
      tested: 1,
      fullyTargetable: 1,
      partiallyTargetable: 0,
      mostlyOccluded: 0,
      fullyOccluded: 0,
      zeroSize: 0,
      outsideViewport: 0,
      hidden: 0,
    },
    ancestorTraversal: {
      contextualRecoveryCount: 0,
      deepTraversalCount: 0,
      maxAncestorDepthObserved: 0,
    },
    positionalDependency: {
      positionalCount: 0,
      stableAcrossSnapshots: 0,
      changedAcrossSnapshots: 0,
    },
    accessibility: { totalInteractive: 1, missingAccessibleName: 0 },
    iframes: {
      total: 0,
      accessible: 0,
      crossOrigin: 0,
      byTag: { iframe: 0, frame: 0 },
    },
    shadowDom: { roots: 0, elements: 0 },
    zIndex: { maxZIndex: 0, highZIndexElementCount: 0 },
  };
}

function stateSignatureFixture(url: string) {
  return {
    url,
    navTrail: [] as string[],
    primaryHeading: null as string | null,
    structureHash: "s0",
  };
}

function setupSendMessageMock() {
  mockSendMessage.mockImplementation(
    (
      _tabId: number,
      msg: { request: string },
      _options: unknown,
      callback: any,
    ) => {
      if (msg.request === "collect-dom-health-frame-bundle") {
        callback({
          success: true,
          data: {
            snapshot: snapshotFixture(currentUrl),
            stateSignature: stateSignatureFixture(currentUrl),
          },
        });
        return;
      }
      if (msg.request === "wait-for-dom-stable") {
        callback({ success: true, data: { settled: true, elapsedMs: 0 } });
        return;
      }
      if (msg.request === "collect-dom-health-links") {
        callback({ success: true, data: linksByUrl.get(currentUrl) ?? [] });
        return;
      }
      if (msg.request === "collect-dom-health-safe-navigation-candidates") {
        callback({
          success: true,
          data: candidatesByUrl.get(currentUrl) ?? [],
        });
        return;
      }
      if (msg.request === "get-dom-health-navigation-model") {
        callback({
          success: true,
          data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
        });
        return;
      }
      if (msg.request === "replay-dom-health-element-paths") {
        callback({ success: true, data: [] });
        return;
      }
      callback({ success: false, error: "unhandled message in test" });
    },
  );
}

function link(
  overrides: Partial<{
    href: string;
    absoluteUrl: string;
    sameOrigin: boolean;
    text: string;
    looksDestructive: boolean;
    domPath: string;
  }>,
) {
  return {
    href: overrides.absoluteUrl ?? "/",
    absoluteUrl: "https://app.example.com/",
    sameOrigin: true,
    text: "",
    looksDestructive: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  onUpdatedListeners.length = 0;
  linksByUrl.clear();
  candidatesByUrl.clear();
  currentUrl = "https://app.example.com/home";
  (global as any).chrome.runtime.lastError = undefined;
  mockTabsGet.mockImplementation(async () => ({ id: TAB_ID, url: currentUrl }));
  mockTabsUpdate.mockImplementation(
    async (_tabId: number, updateInfo: { url?: string }) => {
      if (updateInfo.url) currentUrl = updateInfo.url;
      queueMicrotask(() => {
        for (const listener of [...onUpdatedListeners]) {
          listener(TAB_ID, { status: "complete" });
        }
      });
      return {};
    },
  );
  mockGetAllFrames.mockImplementation(async () => [
    { frameId: 0, parentFrameId: -1, url: currentUrl, errorOccurred: false },
  ]);
  setupSendMessageMock();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("runApplicationDomHealthAudit", () => {
  it("audits only the seed page and reports scope 'page' when it has no discoverable links", async () => {
    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.scope).toBe("page");
      expect(result.coverage.pagesDiscovered).toBe(1);
      expect(result.coverage.pagesAudited).toBe(1);
      expect(result.pages[0]?.status).toBe("completed");
      expect(result.coverage.coverageLabel).toBe("OBSERVED_COVERAGE");
    }
  });

  it("audits one record of a screen once, whatever its id (D-2)", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/patients/4242424/chart" }),
      link({ absoluteUrl: "https://app.example.com/patients/1234567/chart" }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(result.coverage.pagesAudited).toBe(2);
    expect(
      result.pages.filter((p) => p.url.includes("/patients/")),
    ).toHaveLength(1);
  });

  it("audits each hash route of a hash-routed application (D-2)", async () => {
    currentUrl = "https://app.example.com/#/home";
    linksByUrl.set("https://app.example.com/#/home", [
      link({ absoluteUrl: "https://app.example.com/#/orders" }),
      link({ absoluteUrl: "https://app.example.com/#/customers" }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(result.coverage.pagesAudited).toBe(3);
    expect(
      result.pages.filter((p) => p.status === "completed").map((p) => p.url),
    ).toEqual([
      "https://app.example.com/#/home",
      "https://app.example.com/#/orders",
      "https://app.example.com/#/customers",
    ]);
  });

  it("reports how each state was identified, and how confidently", async () => {
    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(result.stateGraph?.nodes[0]?.route).toEqual({
      appFrameKey: "top",
      urlTemplate: "https://app.example.com/home",
      contributingSignals: ["frame", "urlTemplate", "structure"],
      confidence: "low",
    });
    expect(result.stateGraph?.routeConfidence).toEqual({
      high: 0,
      medium: 0,
      low: 1,
    });
  });

  it("discovers and navigates to a same-origin link, reporting scope 'application'", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/orders" }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.scope).toBe("application");
      expect(result.coverage.pagesAudited).toBe(2);
      expect(mockTabsUpdate).toHaveBeenCalledWith(
        TAB_ID,
        expect.objectContaining({ url: "https://app.example.com/orders" }),
      );
    }
  });

  it.each([
    {
      name: "a recovered element",
      answer: { verdict: "RECOVERED_STABLE" },
      evidence: { recoveredStable: 1 },
    },
    {
      // B9: the other state simply has no such element; not a broken
      // selector, so it stays out of the stability numerator and
      // denominator.
      name: "an element absent from the other state",
      answer: { verdict: "ABSENT" },
      evidence: { attempted: 0, absent: 1, statesTested: 0 },
    },
    {
      name: "a shadow host that broke on the way down",
      answer: {
        verdict: "HOST_NOT_RESOLVED",
        brokenAtHop: 1,
        hostSelector: 'ids-menu-button[id="ids-theme-switcher"]',
      },
      evidence: {
        notResolved: 1,
        hostChainBroken: 1,
        hostChainBreaks: [
          {
            frameId: 0,
            hop: 1,
            hostSelector: 'ids-menu-button[id="ids-theme-switcher"]',
          },
        ],
      },
    },
  ])("replays the seed state's ElementRef samples against every other discovered state (spec section 7) and aggregates $name as crossStateEvidence", async ({
    answer,
    evidence,
  }) => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/orders" }),
    ]);

    let replayCallCount = 0;
    const replayedSamples: unknown[] = [];
    const originalImpl = mockSendMessage.getMockImplementation()!;
    mockSendMessage.mockImplementation((tabId, msg: any, options, callback) => {
      if (msg.request === "collect-dom-health-frame-bundle") {
        // Only the SEED snapshot carries a captured path sample — a
        // realistic shape, since only the seed's samples get replayed.
        const snapshot = {
          ...snapshotFixture(currentUrl),
          elementPathSamples:
            currentUrl === "https://app.example.com/home"
              ? [
                  {
                    fingerprint: "fp-save-button",
                    presenceKey: "fp-save-button",
                    importance: 0,
                    ref: SEED_REF,
                    tagName: "button",
                    selector: "#save",
                    outcome: "DIRECT_SUCCESS",
                  },
                ]
              : [],
        };
        callback({
          success: true,
          data: {
            snapshot,
            stateSignature: stateSignatureFixture(currentUrl),
          },
        });
        return;
      }
      if (msg.request === "replay-dom-health-element-paths") {
        replayCallCount++;
        replayedSamples.push(...msg.samples);
        callback({
          success: true,
          data: msg.samples.map((s: { fingerprint: string }) => ({
            fingerprint: s.fingerprint,
            ...answer,
          })),
        });
        return;
      }
      originalImpl(tabId, msg, options, callback);
    });

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;

    expect(result.coverage.pagesAudited).toBe(2);
    // Replayed once against the second (non-seed) state, never against the
    // seed state itself.
    expect(replayCallCount).toBe(1);
    expect(replayedSamples).toEqual([
      {
        fingerprint: "fp-save-button",
        presenceKey: "fp-save-button",
        ref: SEED_REF,
      },
    ]);
    expect(result.crossStateEvidence).toEqual({
      attempted: 1,
      absent: 0,
      directStable: 0,
      recoveredStable: 0,
      positionalStable: 0,
      wrongTarget: 0,
      notResolved: 0,
      hostChainBroken: 0,
      hostChainBreaks: [],
      legacySamples: 0,
      statesTested: 1,
      replayErrors: { frameNotFound: 0, frameAmbiguous: 0, failed: 0 },
      ...evidence,
    });
  });

  it('discoveryMode "page" never navigates away or discovers further links/candidates, even when some exist', async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/orders" }),
    ]);
    candidatesByUrl.set("https://app.example.com/home", [
      {
        domPath: "nav:nth-of-type(1) > div:nth-of-type(1)",
        role: "menuitem",
        tagName: "div",
        text: "Customers",
        looksDestructive: false,
      },
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "page",
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.scope).toBe("page");
      expect(result.coverage.pagesDiscovered).toBe(1);
      expect(result.coverage.pagesAudited).toBe(1);
      expect(result.coverage.discoveryMethod).toBe("single-page-only");
    }
    expect(mockTabsUpdate).not.toHaveBeenCalled();
  });

  it("never navigates to a cross-origin link and records it as skipped", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({
        absoluteUrl: "https://evil.example.com/phish",
        sameOrigin: false,
      }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesAudited).toBe(1);
      const skipped = result.pages.find(
        (p) => p.url === "https://evil.example.com/phish",
      );
      expect(skipped?.status).toBe("skipped-cross-origin");
      expect(skipped?.discoverySource).toBe("cross-origin-link");
    }
    expect(mockTabsUpdate).not.toHaveBeenCalledWith(
      TAB_ID,
      expect.objectContaining({ url: "https://evil.example.com/phish" }),
    );
  });

  it("never navigates to a link that looks destructive, even if same-origin", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({
        absoluteUrl: "https://app.example.com/orders/1/delete",
        looksDestructive: true,
      }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      const skipped = result.pages.find((p) => p.url.includes("delete"));
      expect(skipped?.status).toBe("skipped-unsafe");
    }
    expect(mockTabsUpdate).not.toHaveBeenCalledWith(
      TAB_ID,
      expect.objectContaining({
        url: "https://app.example.com/orders/1/delete",
      }),
    );
  });

  it("does not re-visit the same URL twice when a page links back to itself", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/home" }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesAudited).toBe(1);
      expect(result.pages).toHaveLength(1);
      expect(mockTabsUpdate).not.toHaveBeenCalled();
    }
  });

  it("respects the maxPages hard limit", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/a" }),
      link({ absoluteUrl: "https://app.example.com/b" }),
      link({ absoluteUrl: "https://app.example.com/c" }),
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID, { maxPages: 2 });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesAudited).toBe(2);
    }
  });

  it("stops between pages when aborted and scores the pages it reached, marked stopped", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/a" }),
      link({ absoluteUrl: "https://app.example.com/b" }),
      link({ absoluteUrl: "https://app.example.com/c" }),
    ]);
    const controller = new AbortController();

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      signal: controller.signal,
      onProgress: (progress) => {
        if (progress.phase === "auditing" && progress.pageIndex === 1) {
          controller.abort();
        }
      },
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.stopped).toBe(true);
      expect(result.coverage.pagesAudited).toBe(2);
    }
    expect(mockTabsUpdate).not.toHaveBeenCalledWith(
      TAB_ID,
      expect.objectContaining({ url: "https://app.example.com/b" }),
    );
  });

  it("does not mark a run that finished as stopped", async () => {
    const promise = runApplicationDomHealthAudit(TAB_ID, {
      signal: new AbortController().signal,
    });
    await vi.runAllTimersAsync();
    const result = await promise;
    expect(result.available && result.stopped).toBeFalsy();
  });

  it("rejects unsupported browser-internal pages without attempting to audit", async () => {
    currentUrl = "chrome://extensions";
    mockTabsGet.mockResolvedValue({ id: TAB_ID, url: "chrome://extensions" });

    const result = await runApplicationDomHealthAudit(TAB_ID);

    expect(result.available).toBe(false);
    expect(mockTabsUpdate).not.toHaveBeenCalled();
  });

  it("records a failed page without aborting the whole audit", async () => {
    linksByUrl.set("https://app.example.com/home", [
      link({ absoluteUrl: "https://app.example.com/broken" }),
    ]);
    mockTabsUpdate.mockImplementation(
      async (_tabId: number, updateInfo: { url?: string }) => {
        if (updateInfo.url === "https://app.example.com/broken") {
          throw new Error("Navigation failed");
        }
        if (updateInfo.url) currentUrl = updateInfo.url;
        queueMicrotask(() => {
          for (const listener of [...onUpdatedListeners]) {
            listener(TAB_ID, { status: "complete" });
          }
        });
        return {};
      },
    );

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesFailed).toBe(1);
      expect(result.coverage.pagesAudited).toBe(1);
    }
  });
});

describe("runApplicationDomHealthAudit with domReadinessV2 (DR1 S7)", () => {
  async function audit(
    options: Parameters<typeof runApplicationDomHealthAudit>[1],
  ) {
    const promise = runApplicationDomHealthAudit(TAB_ID, options);
    await vi.runAllTimersAsync();
    return promise;
  }

  it("adds no readiness and sends no DOM Readiness message with the flag off", async () => {
    const result = await audit({ readiness: { allowReload: true } });

    expect(result.available && "readiness" in result).toBe(false);
    const requests = mockSendMessage.mock.calls.map(([, msg]) => msg.request);
    expect(requests).not.toContain("dom-verify-capture");
  });

  it("keeps the legacy result and says so when no state answers the DOM Readiness capture", async () => {
    const legacy = await audit({});
    const result = await audit({ domReadinessV2: true });

    expect(result.available && legacy.available).toBe(true);
    if (!result.available || !legacy.available) return;
    expect(result.score).toBe(legacy.score);
    expect(result.scoreModel).toBe(legacy.scoreModel);
    expect(result.readiness).toEqual({
      available: false,
      error: "No audited state answered the DOM Readiness capture.",
    });
    const requests = mockSendMessage.mock.calls.map(([, msg]) => msg.request);
    expect(requests).toContain("dom-verify-capture");
  });
});

describe("runApplicationDomHealthAudit — frame-addressed discovery (RC-1/RC-4)", () => {
  it("discovers same-origin links from a NON-top frame (a menu frame separate from the content frame)", async () => {
    mockGetAllFrames.mockResolvedValue([
      {
        frameId: 0,
        parentFrameId: -1,
        url: "https://app.example.com/home",
        errorOccurred: false,
      },
      {
        frameId: 3,
        parentFrameId: 0,
        url: "https://app.example.com/menu",
        errorOccurred: false,
      },
    ]);
    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: { request: string },
        options: { frameId: number },
        callback: any,
      ) => {
        if (msg.request === "collect-dom-health-frame-bundle") {
          callback({
            success: true,
            data: {
              snapshot: snapshotFixture(currentUrl),
              stateSignature: stateSignatureFixture(currentUrl),
            },
          });
          return;
        }
        if (msg.request === "wait-for-dom-stable") {
          callback({ success: true, data: { settled: true, elapsedMs: 0 } });
          return;
        }
        if (msg.request === "collect-dom-health-links") {
          // Only the MENU frame (3) has the navigation link — the top
          // frame (0) is a bare shell with none, exactly the shape that
          // defeated top-frame-only discovery before this fix.
          if (options.frameId === 3) {
            callback({
              success: true,
              data: [link({ absoluteUrl: "https://app.example.com/orders" })],
            });
          } else {
            callback({ success: true, data: [] });
          }
          return;
        }
        if (msg.request === "collect-dom-health-safe-navigation-candidates") {
          callback({ success: true, data: [] });
          return;
        }
        if (msg.request === "get-dom-health-navigation-model") {
          callback({
            success: true,
            data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
          });
          return;
        }
        callback({ success: false, error: "unhandled message in test" });
      },
    );

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.scope).toBe("application");
      expect(mockTabsUpdate).toHaveBeenCalledWith(
        TAB_ID,
        expect.objectContaining({ url: "https://app.example.com/orders" }),
      );
    }
  });
});

describe("runApplicationDomHealthAudit — non-anchor navigation controls (RC-4/RC-5)", () => {
  it("reports a detected menu/tab control as not explored by the mode by default — never clicks it", async () => {
    candidatesByUrl.set("https://app.example.com/home", [
      {
        domPath: "nav:nth-of-type(1) > div:nth-of-type(1)",
        role: "menuitem",
        tagName: "div",
        text: "Customers",
        looksDestructive: false,
      },
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesNotExploredByMode).toBe(1);
      expect(
        result.pages.some((p) => p.status === "not-explored-by-mode"),
      ).toBe(true);
      expect(result.coverage.discoveryMethod).toBe("anchor-links");
    }
    // The click-dispatch message is never sent unless discoveryMode "application-deep" is set.
    expect(mockSendMessage).not.toHaveBeenCalledWith(
      TAB_ID,
      expect.objectContaining({ request: "click-safe-navigation-candidate" }),
      expect.anything(),
      expect.anything(),
    );
  });

  it('discovers a same-URL state via a click when discoveryMode "application-deep" is explicitly requested', async () => {
    candidatesByUrl.set("https://app.example.com/home", [
      {
        domPath: "nav:nth-of-type(1) > div:nth-of-type(1)",
        role: "menuitem",
        tagName: "div",
        text: "Customers",
        looksDestructive: false,
      },
    ]);
    let clicked = false;
    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: { request: string },
        _options: unknown,
        callback: any,
      ) => {
        if (msg.request === "click-safe-navigation-candidate") {
          clicked = true;
          callback({ success: true, data: { clicked: true } });
          return;
        }
        if (msg.request === "collect-dom-health-frame-bundle") {
          // After the click, the "page" (menu item selected + heading)
          // changes even though the URL never does.
          const snapshot = snapshotFixture(currentUrl);
          const signature = clicked
            ? {
                ...stateSignatureFixture(currentUrl),
                navTrail: ["Customers"],
                primaryHeading: "Customer Overview",
              }
            : stateSignatureFixture(currentUrl);
          callback({
            success: true,
            data: { snapshot, stateSignature: signature },
          });
          return;
        }
        if (msg.request === "wait-for-dom-stable") {
          callback({ success: true, data: { settled: true, elapsedMs: 0 } });
          return;
        }
        if (msg.request === "collect-dom-health-links") {
          callback({ success: true, data: [] });
          return;
        }
        if (msg.request === "collect-dom-health-safe-navigation-candidates") {
          callback({
            success: true,
            data: clicked ? [] : (candidatesByUrl.get(currentUrl) ?? []),
          });
          return;
        }
        if (msg.request === "get-dom-health-navigation-model") {
          callback({
            success: true,
            data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
          });
          return;
        }
        callback({ success: false, error: "unhandled message in test" });
      },
    );

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.coverage.pagesAudited).toBe(2);
      expect(result.coverage.discoveryMethod).toBe(
        "anchor-links+navigation-controls",
      );
      const clickState = result.pages.find(
        (p) =>
          p.discoverySource === "safe-navigation-control" &&
          p.status === "completed",
      );
      expect(clickState).toBeDefined();
      expect(clickState?.transitionReason).toContain("Customers");
      // The URL never changed — this state was only distinguishable by its
      // structural fingerprint, exactly the LN-shaped case RC-5 targets.
      expect(clickState?.url).toBe("https://app.example.com/home");
    }
  });

  it("reports a click that changed nothing as explored with no new state, never a fabricated state, and does not let it block the score", async () => {
    candidatesByUrl.set("https://app.example.com/home", [
      {
        domPath: "nav:nth-of-type(1) > div:nth-of-type(1)",
        role: "menuitem",
        tagName: "div",
        text: "Dead End",
        looksDestructive: false,
      },
    ]);
    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: { request: string },
        _options: unknown,
        callback: any,
      ) => {
        if (msg.request === "click-safe-navigation-candidate") {
          callback({ success: true, data: { clicked: true } });
          return;
        }
        if (msg.request === "collect-dom-health-frame-bundle") {
          callback({
            success: true,
            data: {
              snapshot: snapshotFixture(currentUrl),
              stateSignature: stateSignatureFixture(currentUrl),
            },
          });
          return;
        }
        if (msg.request === "wait-for-dom-stable") {
          callback({ success: true, data: { settled: true, elapsedMs: 0 } });
          return;
        }
        if (msg.request === "collect-dom-health-links") {
          callback({ success: true, data: [] });
          return;
        }
        if (msg.request === "collect-dom-health-safe-navigation-candidates") {
          callback({
            success: true,
            data: candidatesByUrl.get(currentUrl) ?? [],
          });
          return;
        }
        if (msg.request === "get-dom-health-navigation-model") {
          callback({
            success: true,
            data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
          });
          return;
        }
        callback({ success: false, error: "unhandled message in test" });
      },
    );

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
      maxPages: 3,
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (result.available) {
      // Only the seed page audited — the click never produced a different
      // fingerprint, so it is never audited as if it were a real second
      // state. It was explored, though, so it neither counts as a
      // discovered state nor as an unexplored one (owner decision, after
      // the Infor LN bundle's "Open tab menu" clicks).
      expect(result.coverage.pagesAudited).toBe(1);
      expect(result.coverage.pagesDiscovered).toBe(1);
      expect(result.coverage.pagesNotDiscovered).toBe(0);
      expect(result.coverage.pagesExploredNoNewState).toBe(1);
      expect(
        result.pages.find(
          (p) => p.discoverySource === "safe-navigation-control",
        ),
      ).toMatchObject({
        status: "explored-no-new-state",
        title: "Dead End",
        failureReason:
          "Clicking this control did not produce a new application state.",
      });
      expect(result.evidenceState).not.toBe("INCOMPLETE_EVIDENCE");
    }
  });

  it('never sends a click message for a candidate flagged destructive, even with discoveryMode "application-deep"', async () => {
    candidatesByUrl.set("https://app.example.com/home", [
      {
        domPath: "nav:nth-of-type(1) > div:nth-of-type(1)",
        role: "menuitem",
        tagName: "div",
        text: "Delete account",
        looksDestructive: true,
      },
    ]);

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalledWith(
      TAB_ID,
      expect.objectContaining({ request: "click-safe-navigation-candidate" }),
      expect.anything(),
      expect.anything(),
    );
    if (result.available) {
      const skipped = result.pages.find((p) => p.title === "Delete account");
      expect(skipped?.status).toBe("skipped-unsafe");
    }
  });
});

describe("runApplicationDomHealthAudit — state graph + backtracking (RC-6, the Infor-LN-shaped critical fixture)", () => {
  /**
   * A same-URL, menu-driven application: the URL NEVER changes, but four
   * distinct application states exist, reachable only via clicks:
   *
   *   A (seed)
   *    +-- click "Menu 1" --> B
   *    |                       +-- click "Submenu 1" --> D
   *    +-- click "Menu 2" --> C
   *
   * Exploring B (and D beneath it) must not lose C — the exact failure
   * mode a flat FIFO queue with no backtracking produces (by the time
   * "Menu 2" is dequeued, the live tab would already be sitting in B or D's
   * DOM, so clicking "menu-2" there must fail rather than silently
   * clicking the wrong element or fabricating state C).
   */
  type AppState = "A" | "B" | "C" | "D";
  const TRANSITIONS: Record<string, AppState> = {
    "A:menu-1": "B",
    "A:menu-2": "C",
    "B:submenu-1": "D",
  };
  const CANDIDATES_BY_STATE: Record<
    AppState,
    Array<{ domPath: string; text: string }>
  > = {
    A: [
      { domPath: "menu-1", text: "Menu 1" },
      { domPath: "menu-2", text: "Menu 2" },
    ],
    B: [{ domPath: "submenu-1", text: "Submenu 1" }],
    C: [],
    D: [],
  };

  function setupLnLikeMock() {
    let appState: AppState = "A";
    const visitCounts: Record<AppState, number> = { A: 0, B: 0, C: 0, D: 0 };

    mockTabsUpdate.mockImplementation(
      async (_tabId: number, updateInfo: { url?: string }) => {
        if (updateInfo.url) {
          currentUrl = updateInfo.url;
          // A real navigation reloads the SPA back to its initial state —
          // this is exactly why restoring a same-URL click-driven state
          // requires a full reset-then-replay, not just re-navigating.
          appState = "A";
        }
        queueMicrotask(() => {
          for (const listener of [...onUpdatedListeners]) {
            listener(TAB_ID, { status: "complete" });
          }
        });
        return {};
      },
    );

    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: { request: string; domPath?: string },
        _options: unknown,
        callback: any,
      ) => {
        if (msg.request === "click-safe-navigation-candidate") {
          const key = `${appState}:${msg.domPath}`;
          const target = TRANSITIONS[key];
          if (!target) {
            callback({
              success: true,
              data: {
                clicked: false,
                reason: `no element matches "${msg.domPath}" in the current state`,
              },
            });
            return;
          }
          appState = target;
          callback({ success: true, data: { clicked: true } });
          return;
        }
        if (msg.request === "collect-dom-health-frame-bundle") {
          visitCounts[appState]++;
          callback({
            success: true,
            data: {
              snapshot: snapshotFixture(currentUrl),
              stateSignature: {
                ...stateSignatureFixture(currentUrl),
                navTrail: [appState],
                primaryHeading: `Screen ${appState}`,
              },
            },
          });
          return;
        }
        if (msg.request === "wait-for-dom-stable") {
          callback({ success: true, data: { settled: true, elapsedMs: 0 } });
          return;
        }
        if (msg.request === "collect-dom-health-links") {
          callback({ success: true, data: [] });
          return;
        }
        if (msg.request === "collect-dom-health-safe-navigation-candidates") {
          callback({
            success: true,
            data: CANDIDATES_BY_STATE[appState].map((c) => ({
              domPath: c.domPath,
              role: "menuitem",
              tagName: "div",
              text: c.text,
              looksDestructive: false,
            })),
          });
          return;
        }
        if (msg.request === "get-dom-health-navigation-model") {
          callback({
            success: true,
            data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
          });
          return;
        }
        callback({ success: false, error: "unhandled message in test" });
      },
    );

    return { visitCounts, getAppState: () => appState };
  }

  it("discovers all four same-URL states (A, B, C, D) and does not lose sibling C after descending into B", async () => {
    const { visitCounts } = setupLnLikeMock();

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;

    expect(result.coverage.pagesAudited).toBe(4);
    const completedHeadings = result.pages
      .filter((p) => p.status === "completed")
      .map((p) => p.transitionReason);
    // All four states were genuinely visited and audited — not merely
    // discovered as candidates.
    expect(visitCounts.A).toBeGreaterThan(0);
    expect(visitCounts.B).toBeGreaterThan(0);
    expect(visitCounts.C).toBeGreaterThan(0);
    expect(visitCounts.D).toBeGreaterThan(0);
    expect(completedHeadings.some((r) => r?.includes("Menu 2"))).toBe(true);
    expect(completedHeadings.some((r) => r?.includes("Submenu 1"))).toBe(true);

    // The state graph reflects a real tree: 4 nodes, 3 edges (A->B, A->C, B->D).
    expect(result.stateGraph?.nodes).toHaveLength(4);
    expect(result.stateGraph?.edges).toHaveLength(3);
    expect(result.stateGraph?.edges.every((e) => e.sameUrl)).toBe(true);

    // Backtracking evidence: restoring to A (before Menu 2) and to B
    // (before Submenu 1) were both attempted and both succeeded.
    expect(result.restorations.length).toBeGreaterThanOrEqual(2);
    expect(result.restorations.every((r) => r.success)).toBe(true);
  });

  it("records restoration failure honestly rather than fabricating a state when replay diverges", async () => {
    setupLnLikeMock();
    // Sabotage the replay: once the FIRST click into B has happened once
    // (state B reached and audited), any FURTHER click on "menu-1" fails —
    // simulating an application whose same-URL state is not deterministically
    // re-enterable via the same click sequence.
    let menu1ClickCount = 0;
    const originalImpl = mockSendMessage.getMockImplementation()!;
    mockSendMessage.mockImplementation((tabId, msg: any, options, callback) => {
      if (
        msg.request === "click-safe-navigation-candidate" &&
        msg.domPath === "menu-1"
      ) {
        menu1ClickCount++;
        if (menu1ClickCount > 1) {
          callback({
            success: true,
            data: { clicked: false, reason: "element became stale" },
          });
          return;
        }
      }
      originalImpl(tabId, msg, options, callback);
    });

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.available).toBe(true);
    if (!result.available) return;

    // Restoring to B (to explore Submenu 1) requires replaying "menu-1" a
    // second time — which this sabotage makes fail. The branch must be
    // reported as failed, never silently skipped or fabricated as success.
    expect(result.restorations.some((r) => !r.success)).toBe(true);
    const failedSubmenu = result.pages.find(
      (p) => p.title === "Submenu 1" && p.status === "not-discovered",
    );
    expect(failedSubmenu).toBeDefined();
    expect(failedSubmenu?.failureReason).toMatch(/restor/i);
  });
});

describe("runApplicationDomHealthAudit — traversal strategy (WP-6)", () => {
  /**
   * A small application as a state machine: each screen has a heading,
   * links and navigation controls, and every click or URL load moves
   * between screens. `deepLinkWorksOnce` makes a URL work the first time
   * it is loaded and land on the home screen afterwards, the way a
   * session-scoped deep link does.
   */
  interface Screen {
    links?: Array<{ url: string; domPath: string }>;
    controls?: Array<{ domPath: string; text: string; to: string }>;
  }

  function setupApp(params: {
    screens: Record<string, Screen>;
    start: string;
    urlFor: Record<string, string>;
    deepLinkWorksOnce?: string[];
    historyCallsOnClick?: Record<string, number>;
    unreadableAfter?: string[];
    /** The first frame read after each URL load fails, as a frame that has not answered yet. */
    firstReadAfterLoadFails?: boolean;
  }) {
    let screen = params.start;
    let failNextRead = false;
    let historyCalls = 0;
    const loads = new Map<string, number>();
    const linkClicks: string[] = [];
    const screenForUrl = (url: string) =>
      Object.entries(params.urlFor).find(([, u]) => u === url)?.[0];

    mockTabsUpdate.mockImplementation(
      async (_tabId: number, updateInfo: { url?: string }) => {
        if (updateInfo.url) {
          failNextRead = Boolean(params.firstReadAfterLoadFails);
          currentUrl = updateInfo.url;
          const target = screenForUrl(updateInfo.url) ?? params.start;
          const count = (loads.get(target) ?? 0) + 1;
          loads.set(target, count);
          screen =
            params.deepLinkWorksOnce?.includes(target) && count > 1
              ? params.start
              : target;
        }
        queueMicrotask(() => {
          for (const listener of [...onUpdatedListeners]) {
            listener(TAB_ID, { status: "complete" });
          }
        });
        return {};
      },
    );

    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: TabMessage,
        _options: unknown,
        callback: (response: unknown) => void,
      ) => {
        const current = params.screens[screen]!;
        switch (msg.request) {
          case "collect-dom-health-frame-bundle":
            if (failNextRead) {
              failNextRead = false;
              callback({ success: false, error: "frame did not respond" });
              return;
            }
            if (params.unreadableAfter?.includes(screen)) {
              callback({ success: false, error: "frame did not respond" });
              return;
            }
            callback({
              success: true,
              data: {
                snapshot: snapshotFixture(currentUrl),
                stateSignature: {
                  ...stateSignatureFixture(currentUrl),
                  primaryHeading: params.unreadableAfter ? null : screen,
                },
              },
            });
            return;
          case "collect-dom-health-links":
            callback({
              success: true,
              data: (current.links ?? []).map((l) =>
                link({ absoluteUrl: l.url, domPath: l.domPath }),
              ),
            });
            return;
          case "collect-dom-health-safe-navigation-candidates":
            callback({
              success: true,
              data: (current.controls ?? []).map((c) => ({
                domPath: c.domPath,
                role: "menuitem",
                tagName: "div",
                text: c.text,
                looksDestructive: false,
              })),
            });
            return;
          case "click-safe-navigation-candidate": {
            const control = current.controls?.find(
              (c) => c.domPath === msg.domPath,
            );
            if (!control) {
              callback({ success: true, data: { clicked: false } });
              return;
            }
            historyCalls += params.historyCallsOnClick?.[control.to] ?? 0;
            screen = control.to;
            callback({ success: true, data: { clicked: true } });
            return;
          }
          case "click-dom-health-link": {
            const target = current.links?.find(
              (l) => l.domPath === msg.domPath,
            );
            if (!target) {
              callback({ success: true, data: { clicked: false } });
              return;
            }
            linkClicks.push(msg.domPath);
            currentUrl = target.url;
            screen = screenForUrl(target.url)!;
            callback({ success: true, data: { clicked: true } });
            return;
          }
          case "wait-for-dom-stable":
            callback({ success: true, data: { settled: true, elapsedMs: 0 } });
            return;
          case "get-dom-health-navigation-model":
            callback({
              success: true,
              data: {
                usesHistoryApiRouting: historyCalls > 0,
                historyApiCallCount: historyCalls,
              },
            });
            return;
          case "replay-dom-health-element-paths":
            callback({ success: true, data: [] });
            return;
          default:
            callback({ success: false, error: "unhandled message in test" });
        }
      },
    );
    return { linkClicks };
  }

  async function run(discoveryMode: "application-safe" | "application-deep") {
    const promise = runApplicationDomHealthAudit(TAB_ID, { discoveryMode });
    await vi.runAllTimersAsync();
    const result = await promise;
    if (!result.available) throw new Error(result.error);
    return result;
  }

  const CLICK_ONLY = {
    start: "Home",
    urlFor: { Home: "https://app.example.com/home" },
    screens: {
      Home: {
        controls: [
          { domPath: "menu-orders", text: "Orders", to: "Orders" },
          { domPath: "menu-customers", text: "Customers", to: "Customers" },
        ],
      },
      Orders: {},
      Customers: {},
    },
  };

  it("traverses an application with no links by clicks, restores between branches, and reports click-first with its reason", async () => {
    currentUrl = "https://app.example.com/home";
    setupApp(CLICK_ONLY);

    const result = await run("application-deep");

    expect(result.coverage.pagesAudited).toBe(3);
    expect(result.restorations).toEqual([
      expect.objectContaining({ success: true, method: "replay" }),
    ]);
    expect(result.traversal).toMatchObject({
      mode: "click-first",
      clicksAllowed: true,
      evidence: { seedLinkTemplates: 0, seedNavigationCandidates: 2 },
    });
    expect(result.traversal?.reason).toContain(
      "0 distinct link target(s) and 2 navigation control(s)",
    );
  });

  it("reads the state again when a frame does not answer right after the seed is reloaded, instead of failing the restoration", async () => {
    currentUrl = "https://app.example.com/home";
    setupApp({
      ...CLICK_ONLY,
      screens: {
        ...CLICK_ONLY.screens,
        Orders: {
          controls: [{ domPath: "order-detail", text: "Detail", to: "Detail" }],
        },
        Detail: {},
      },
      firstReadAfterLoadFails: true,
    });

    const result = await run("application-deep");

    expect(result.coverage.pagesAudited).toBe(4);
    expect(result.restorations).toHaveLength(2);
    expect(result.restorations.every((r) => r.success)).toBe(true);
  });

  it("says when click-first is indicated but clicks are off", async () => {
    currentUrl = "https://app.example.com/home";
    setupApp(CLICK_ONLY);

    const result = await run("application-safe");

    expect(result.coverage.pagesAudited).toBe(1);
    expect(result.traversal?.mode).toBe("click-first");
    expect(result.traversal?.clicksAllowed).toBe(false);
    expect(result.traversal?.reason).toContain(
      'Click-based discovery is off (discoveryMode "application-safe")',
    );
  });

  it("falls back to click replay when loading a recorded URL no longer reproduces its screen", async () => {
    currentUrl = "https://app.example.com/home";
    const { linkClicks } = setupApp({
      start: "Home",
      urlFor: {
        Home: "https://app.example.com/home",
        Orders: "https://app.example.com/orders",
      },
      deepLinkWorksOnce: ["Orders"],
      screens: {
        Home: {
          links: [
            { url: "https://app.example.com/orders", domPath: "a-orders" },
          ],
        },
        Orders: {
          controls: [
            { domPath: "tab-lines", text: "Lines", to: "Lines" },
            { domPath: "tab-history", text: "History", to: "History" },
          ],
        },
        Lines: {},
        History: {},
      },
    });

    const result = await run("application-deep");

    const restoration = result.restorations.find(
      (r) => r.fellBackFromDirectUrl,
    );
    expect(restoration).toMatchObject({ success: true, method: "replay" });
    expect(linkClicks).toEqual(["a-orders"]);
    expect(
      result.pages.some(
        (p) =>
          p.title === null &&
          p.status === "completed" &&
          p.transitionReason?.includes("History"),
      ),
    ).toBe(true);
    expect(result.traversal?.history.map((h) => h.mode)).toEqual([
      "url-first",
      "click-first",
    ]);
    expect(result.traversal?.history[1]?.reason).toContain(
      "Loading a recorded URL did not reproduce its screen (1 of 1 direct loads)",
    );
  });

  it("does not audit a URL again when it lands on a state already recorded", async () => {
    currentUrl = "https://app.example.com/home";
    setupApp({
      start: "Home",
      urlFor: { Home: "https://app.example.com/home" },
      screens: {
        Home: {
          links: [
            { url: "https://app.example.com/old-home", domPath: "a-old" },
          ],
        },
      },
    });
    mockTabsGet.mockImplementation(async () => ({
      id: TAB_ID,
      url: "https://app.example.com/home",
    }));
    const navigate = mockTabsUpdate.getMockImplementation()!;
    mockTabsUpdate.mockImplementation(async (tabId, info: { url?: string }) =>
      navigate(
        tabId,
        info.url === "https://app.example.com/old-home"
          ? { url: "https://app.example.com/home" }
          : info,
      ),
    );

    const result = await run("application-safe");

    expect(result.coverage.pagesAudited).toBe(1);
    expect(
      result.pages.find((p) => p.url === "https://app.example.com/old-home"),
    ).toMatchObject({
      status: "skipped-duplicate",
      failureReason: expect.stringContaining("already recorded"),
    });
  });

  it("uses history, frame URLs or network activity only to break a tie the DOM cannot", async () => {
    currentUrl = "https://app.example.com/home";
    const screens = {
      Home: {
        controls: [{ domPath: "menu-report", text: "Report", to: "Report" }],
      },
      Report: {},
    };
    setupApp({
      start: "Home",
      urlFor: { Home: "https://app.example.com/home" },
      screens,
      unreadableAfter: ["Report"],
    });
    const uncorroborated = await run("application-deep");

    setupApp({
      start: "Home",
      urlFor: { Home: "https://app.example.com/home" },
      screens,
      unreadableAfter: ["Report"],
      historyCallsOnClick: { Report: 1 },
    });
    const corroborated = await run("application-deep");

    expect(
      uncorroborated.pages.find((p) => p.title === "Report")?.failureReason,
    ).toContain("nothing else (history, frame URLs, network) corroborated");
    const reached = corroborated.pages.find(
      (p) =>
        p.discoverySource === "safe-navigation-control" &&
        p.status !== "not-discovered",
    );
    expect(reached?.transitionReason).toContain("ambiguous");
    expect(reached?.transitionReason).toContain("1 history API call(s)");
    expect(corroborated.stateGraph?.edges[0]).toMatchObject({
      corroboratedBy: ["history"],
      networkObserved: false,
    });
  });

  it("never makes a new state from a click whose screen identity did not change, even with history API calls (B19)", async () => {
    currentUrl = "https://app.example.com/home";
    setupApp({
      start: "Home",
      urlFor: { Home: "https://app.example.com/home" },
      screens: {
        Home: {
          controls: [{ domPath: "menu-filter", text: "Filter", to: "Home" }],
        },
      },
      historyCallsOnClick: { Home: 2 },
    });

    const result = await run("application-deep");

    expect(result.pages.find((p) => p.title === "Filter")).toMatchObject({
      status: "explored-no-new-state",
      failureReason: expect.stringContaining(
        "kept as evidence, not as a new state",
      ),
    });
    expect(result.stateGraph?.nodes).toHaveLength(1);
    expect(result.coverage.pagesAudited).toBe(1);
  });
});

describe("runApplicationDomHealthAudit — safe mode on ordinary <nav> sites (B1)", () => {
  const ORIGIN = "https://app.example.com";

  /** Every page carries the same `nav > ul > li > a[href]` menu; the candidates are what the frame reported before B1: each `li` and each `a`. */
  function navSite(pageNames: string[], extraControls = 0) {
    const navPath =
      "html:nth-of-type(1) > body:nth-of-type(1) > nav:nth-of-type(1) > ul:nth-of-type(1)";
    const itemPath = (i: number) => `${navPath} > li:nth-of-type(${i + 1})`;
    const links = pageNames.map((name, i) =>
      link({
        absoluteUrl: `${ORIGIN}/${name}`,
        text: name,
        domPath: `${itemPath(i)} > a:nth-of-type(1)`,
      }),
    );
    const candidates = [
      ...pageNames.flatMap((name, i) => [
        {
          domPath: itemPath(i),
          role: null,
          tagName: "li",
          text: name,
          looksDestructive: false,
        },
        {
          domPath: `${itemPath(i)} > a:nth-of-type(1)`,
          role: null,
          tagName: "a",
          text: name,
          looksDestructive: false,
        },
      ]),
      ...Array.from({ length: extraControls }, (_, i) => ({
        domPath: `html:nth-of-type(1) > body:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(${i + 1})`,
        role: "menuitem",
        tagName: "div",
        text: `Menu ${i}`,
        looksDestructive: false,
      })),
    ];
    for (const name of pageNames) {
      linksByUrl.set(`${ORIGIN}/${name}`, links);
      candidatesByUrl.set(`${ORIGIN}/${name}`, candidates);
    }
    currentUrl = `${ORIGIN}/${pageNames[0]}`;
  }

  async function runSafe() {
    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-safe",
      // Fake timers run every pending load timeout, so each page costs
      // 20 s of virtual time; the default 3-minute ceiling would stop at 10.
      maxTotalAuditMs: 3_600_000,
    });
    await vi.runAllTimersAsync();
    const result = await promise;
    if (!result.available) throw new Error(result.error);
    return result;
  }

  it("scores a 15-page link-only site in safe mode", async () => {
    navSite(Array.from({ length: 15 }, (_, i) => `page-${i}`));

    const result = await runSafe();

    expect(result.coverage.pagesAudited).toBe(15);
    expect(result.evidenceState).not.toBe("INCOMPLETE_EVIDENCE");
    expect(typeof result.score).toBe("number");
    expect(result.pages.some((p) => p.status === "not-discovered")).toBe(false);
  });

  it("scores a 2-page site with a nav", async () => {
    navSite(["home", "orders"]);

    const result = await runSafe();

    expect(result.coverage.pagesAudited).toBe(2);
    expect(typeof result.score).toBe("number");
  });

  it("scores a single page whose nav only links to itself", async () => {
    navSite(["home"]);

    const result = await runSafe();

    expect(result.coverage.pagesAudited).toBe(1);
    expect(typeof result.score).toBe("number");
  });

  it("reports controls safe mode never clicks as not-explored-by-mode, capped for the whole crawl, without gating the score", async () => {
    navSite(["home", "orders", "customers"], 30);

    const result = await runSafe();

    const byMode = result.pages.filter(
      (p) => p.status === "not-explored-by-mode",
    );
    expect(byMode).toHaveLength(50);
    expect(result.coverage.pagesNotExploredByMode).toBe(50);
    expect(result.coverage.pagesNotDiscovered).toBe(0);
    expect(result.coverage.pagesDiscovered).toBe(3);
    expect(typeof result.score).toBe("number");
    expect(result.risks.map((r) => r.id)).toContain(
      "navigation-candidates-not-explored",
    );
  });
});

describe("runApplicationDomHealthAudit — click target identity (B2)", () => {
  it("asks the frame to click the control discovery saw, with its targetId and the salt it was computed with", async () => {
    const sent: Array<Record<string, unknown>> = [];
    let clicked = false;
    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: TabMessage,
        _options: unknown,
        callback: (response: unknown) => void,
      ) => {
        sent.push(msg);
        switch (msg.request) {
          case "collect-dom-health-safe-navigation-candidates":
            callback({
              success: true,
              data: clicked
                ? []
                : [
                    {
                      domPath:
                        "html:nth-of-type(1) > body:nth-of-type(1) > nav:nth-of-type(1) > div:nth-of-type(1)",
                      targetId: "t-orders",
                      role: "menuitem",
                      tagName: "div",
                      text: "Orders",
                      looksDestructive: false,
                    },
                  ],
            });
            return;
          case "click-safe-navigation-candidate":
            clicked = true;
            callback({ success: true, data: { clicked: true } });
            return;
          case "collect-dom-health-frame-bundle":
            callback({
              success: true,
              data: {
                snapshot: snapshotFixture(currentUrl),
                stateSignature: {
                  ...stateSignatureFixture(currentUrl),
                  primaryHeading: clicked ? "Orders" : "Home",
                },
              },
            });
            return;
          case "collect-dom-health-links":
          case "replay-dom-health-element-paths":
            callback({ success: true, data: [] });
            return;
          case "wait-for-dom-stable":
            callback({ success: true, data: { settled: true, elapsedMs: 0 } });
            return;
          case "get-dom-health-navigation-model":
            callback({
              success: true,
              data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
            });
            return;
          default:
            callback({ success: false, error: "unhandled message in test" });
        }
      },
    );

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
    });
    await vi.runAllTimersAsync();
    await promise;

    const collect = sent.find(
      (m) => m.request === "collect-dom-health-safe-navigation-candidates",
    );
    const click = sent.find(
      (m) => m.request === "click-safe-navigation-candidate",
    );
    expect(typeof collect?.salt).toBe("string");
    expect((collect?.salt as string).length).toBeGreaterThan(0);
    expect(click).toMatchObject({
      domPath:
        "html:nth-of-type(1) > body:nth-of-type(1) > nav:nth-of-type(1) > div:nth-of-type(1)",
      targetId: "t-orders",
      salt: collect?.salt,
    });
  });
});

describe("runApplicationDomHealthAudit — crawl limits in coverage (B3)", () => {
  it("reports the links a page limit left unvisited as not-explored, in coverage, with confidence capped", async () => {
    linksByUrl.set(
      "https://app.example.com/home",
      Array.from({ length: 100 }, (_, i) =>
        link({ absoluteUrl: `https://app.example.com/page-${i}` }),
      ),
    );

    const promise = runApplicationDomHealthAudit(TAB_ID, {
      maxPages: 15,
      maxTotalAuditMs: 3_600_000,
    });
    await vi.runAllTimersAsync();
    const result = await promise;
    if (!result.available) throw new Error(result.error);

    const notExplored = result.pages.filter((p) => p.status === "not-explored");
    expect(result.coverage.pagesAudited).toBe(15);
    expect(notExplored.length).toBeGreaterThanOrEqual(85);
    expect(notExplored[0]?.failureReason).toContain("maxPages 15");
    expect(result.coverage.pagesNotExplored).toBe(notExplored.length);
    expect(result.coverage.coveragePercent).toBeLessThanOrEqual(15);
    expect(result.confidence).not.toBe("HIGH");
    expect(result.confidenceCaps.join(" ")).toContain("maxPages 15");
    expect(result.risks.map((r) => r.id)).toContain("crawl-limit-reached");
  });
});

describe("runApplicationDomHealthAudit — frame identity across reloads (B4)", () => {
  /**
   * A frameset stand-in: a top frame and a menu frame (`<frame name="menu">`)
   * that holds every navigation control and link. Each page load gives the
   * menu frame a new frameId, as Chrome does.
   */
  interface FramesetScreen {
    controls?: Array<{ domPath: string; text: string; to: string }>;
    links?: Array<{ url: string; domPath: string }>;
  }
  const HOME = "https://app.example.com/home";
  const MENU_URL = "https://app.example.com/menu.html";

  function setupFrameset(params: {
    screens: Record<string, FramesetScreen>;
    urlFor: Record<string, string>;
    /** The menu frames' ids after the n-th load (0 = the page as found). */
    menuFrames?: (load: number) => number[];
    deepLinkWorksOnce?: string[];
    seedSample?: boolean;
  }) {
    let screen = "Home";
    let load = 0;
    const loads = new Map<string, number>();
    const menuFrames = () =>
      (params.menuFrames ?? ((n: number) => [3 + 2 * n]))(load);
    const replayFrames: number[] = [];
    const screenForUrl = (url: string) =>
      Object.entries(params.urlFor).find(([, u]) => u === url)?.[0];
    currentUrl = HOME;

    mockGetAllFrames.mockImplementation(async () => [
      { frameId: 0, parentFrameId: -1, url: currentUrl, errorOccurred: false },
      ...menuFrames().map((frameId) => ({
        frameId,
        parentFrameId: 0,
        url: MENU_URL,
        errorOccurred: false,
      })),
    ]);
    mockTabsUpdate.mockImplementation(
      async (_tabId: number, updateInfo: { url?: string }) => {
        if (updateInfo.url) {
          load++;
          currentUrl = updateInfo.url;
          const target = screenForUrl(updateInfo.url) ?? "Home";
          const count = (loads.get(target) ?? 0) + 1;
          loads.set(target, count);
          screen =
            params.deepLinkWorksOnce?.includes(target) && count > 1
              ? "Home"
              : target;
        }
        queueMicrotask(() => {
          for (const listener of [...onUpdatedListeners]) {
            listener(TAB_ID, { status: "complete" });
          }
        });
        return {};
      },
    );
    mockSendMessage.mockImplementation(
      (
        _tabId: number,
        msg: any,
        options: { frameId: number },
        callback: any,
      ) => {
        const frameId = options.frameId;
        const isMenu = menuFrames().includes(frameId);
        if (frameId !== 0 && !isMenu) {
          callback({ success: false, error: "No frame with this id." });
          return;
        }
        const current = params.screens[screen] ?? {};
        switch (msg.request) {
          case "collect-dom-health-frame-owners":
            callback({
              success: true,
              data:
                frameId === 0
                  ? menuFrames().map((id) => ({
                      frameId: id,
                      tagName: "frame",
                      name: "menu",
                      id: null,
                      title: null,
                      ospId: null,
                      srcAttribute: "menu.html",
                      className: null,
                      rendered: true,
                    }))
                  : [],
            });
            return;
          case "collect-dom-health-frame-bundle":
            callback({
              success: true,
              data: {
                snapshot: {
                  ...snapshotFixture(isMenu ? MENU_URL : currentUrl),
                  elementPathSamples:
                    params.seedSample && isMenu && load === 0
                      ? [
                          {
                            fingerprint: "fp-menu-item",
                            ref: { ...SEED_REF, frameKey: "menu" },
                            tagName: "div",
                            selector: "#orders",
                            outcome: "DIRECT_SUCCESS",
                          },
                        ]
                      : [],
                },
                stateSignature: {
                  ...stateSignatureFixture(isMenu ? MENU_URL : currentUrl),
                  primaryHeading: screen,
                },
              },
            });
            return;
          case "collect-dom-health-links":
            callback({
              success: true,
              data: isMenu
                ? (current.links ?? []).map((l) =>
                    link({ absoluteUrl: l.url, domPath: l.domPath }),
                  )
                : [],
            });
            return;
          case "collect-dom-health-safe-navigation-candidates":
            callback({
              success: true,
              data: isMenu
                ? (current.controls ?? []).map((c) => ({
                    domPath: c.domPath,
                    targetId: c.domPath,
                    role: "menuitem",
                    tagName: "div",
                    text: c.text,
                    looksDestructive: false,
                  }))
                : [],
            });
            return;
          case "click-safe-navigation-candidate": {
            const control = isMenu
              ? current.controls?.find((c) => c.domPath === msg.domPath)
              : undefined;
            if (control) screen = control.to;
            callback({ success: true, data: { clicked: Boolean(control) } });
            return;
          }
          case "click-dom-health-link": {
            const target = isMenu
              ? current.links?.find((l) => l.domPath === msg.domPath)
              : undefined;
            if (target) {
              currentUrl = target.url;
              screen = screenForUrl(target.url)!;
            }
            callback({ success: true, data: { clicked: Boolean(target) } });
            return;
          }
          case "replay-dom-health-element-paths":
            replayFrames.push(frameId);
            callback({
              success: true,
              data: msg.samples.map((s: { fingerprint: string }) => ({
                fingerprint: s.fingerprint,
                verdict: "DIRECT_STABLE",
              })),
            });
            return;
          case "wait-for-dom-stable":
            callback({ success: true, data: { settled: true, elapsedMs: 0 } });
            return;
          case "get-dom-health-navigation-model":
            callback({
              success: true,
              data: { usesHistoryApiRouting: false, historyApiCallCount: 0 },
            });
            return;
          default:
            callback({ success: false, error: "unhandled message in test" });
        }
      },
    );
    return { replayFrames };
  }

  async function runDeep() {
    const promise = runApplicationDomHealthAudit(TAB_ID, {
      discoveryMode: "application-deep",
      maxTotalAuditMs: 3_600_000,
    });
    await vi.runAllTimersAsync();
    const result = await promise;
    if (!result.available) throw new Error(result.error);
    return result;
  }

  const SIBLINGS = {
    Home: {
      controls: [
        { domPath: "menu-orders", text: "Orders", to: "Orders" },
        { domPath: "menu-customers", text: "Customers", to: "Customers" },
      ],
    },
    Orders: {},
    Customers: {},
  };

  it("clicks a sibling control in the menu frame after the reload gave that frame a new frameId", async () => {
    const { replayFrames } = setupFrameset({
      screens: SIBLINGS,
      urlFor: { Home: HOME },
      seedSample: true,
    });

    const result = await runDeep();

    expect(result.coverage.pagesAudited).toBe(3);
    expect(result.restorations.every((r) => r.success)).toBe(true);
    expect(result.crossStateEvidence.statesTested).toBe(2);
    expect(replayFrames).toEqual([3, 5]);
    expect(result.crossStateEvidence.replayErrors).toEqual({
      frameNotFound: 0,
      frameAmbiguous: 0,
      failed: 0,
    });
  });

  it("replays a recorded click in the menu frame from the reloaded seed", async () => {
    setupFrameset({
      screens: {
        Home: { controls: [{ domPath: "menu-a", text: "A", to: "A" }] },
        A: {
          controls: [
            { domPath: "menu-a1", text: "A1", to: "A1" },
            { domPath: "menu-a2", text: "A2", to: "A2" },
          ],
        },
        A1: {},
        A2: {},
      },
      urlFor: { Home: HOME },
    });

    const result = await runDeep();

    expect(result.coverage.pagesAudited).toBe(4);
    expect(result.restorations.some((r) => r.method === "replay")).toBe(true);
    expect(result.restorations.every((r) => r.success)).toBe(true);
  });

  it("replays a recorded link click in the menu frame when its URL no longer loads the page", async () => {
    setupFrameset({
      screens: {
        Home: {
          links: [
            {
              url: "https://app.example.com/orders",
              domPath: "menu-link-orders",
            },
          ],
        },
        Orders: {
          controls: [
            { domPath: "menu-x", text: "X", to: "X" },
            { domPath: "menu-y", text: "Y", to: "Y" },
          ],
        },
        X: {},
        Y: {},
      },
      urlFor: { Home: HOME, Orders: "https://app.example.com/orders" },
      deepLinkWorksOnce: ["Orders"],
    });

    const result = await runDeep();

    expect(result.coverage.pagesAudited).toBe(4);
    expect(
      result.restorations.find((r) => r.fellBackFromDirectUrl),
    ).toMatchObject({ success: true, method: "replay" });
  });

  it("fails the click with frame-not-found when the menu frame is gone", async () => {
    setupFrameset({
      screens: SIBLINGS,
      urlFor: { Home: HOME },
      menuFrames: (load) => (load === 0 ? [3] : []),
      seedSample: true,
    });

    const result = await runDeep();

    expect(
      result.pages.find((p) => p.title === "Customers")?.failureReason,
    ).toContain("frame-not-found");
    expect(result.coverage.pagesAudited).toBe(2);
  });

  it("counts a seed sample whose frame is gone as a replay error, not a silent success", async () => {
    setupFrameset({
      screens: {
        Home: {
          links: [
            { url: "https://app.example.com/orders", domPath: "menu-link" },
          ],
        },
        Orders: {},
      },
      urlFor: { Home: HOME, Orders: "https://app.example.com/orders" },
      menuFrames: (load) => (load === 0 ? [3] : []),
      seedSample: true,
    });

    const result = await runDeep();

    expect(result.coverage.pagesAudited).toBe(2);
    expect(result.crossStateEvidence.attempted).toBe(0);
    expect(result.crossStateEvidence.replayErrors).toEqual({
      frameNotFound: 1,
      frameAmbiguous: 0,
      failed: 0,
    });
  });

  it("reports frame-ambiguous when two frames now carry the menu frame's key", async () => {
    setupFrameset({
      screens: SIBLINGS,
      urlFor: { Home: HOME },
      menuFrames: (load) => (load === 0 ? [3] : [5, 6]),
      seedSample: true,
    });

    const result = await runDeep();

    expect(
      result.pages.find((p) => p.title === "Customers")?.failureReason,
    ).toContain("frame-ambiguous");
  });
});
