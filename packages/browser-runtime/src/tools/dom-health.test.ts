import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRunDomHealthAudit = vi.hoisted(() => vi.fn());
const mockRunApplicationDomHealthAudit = vi.hoisted(() => vi.fn());
const mockRecordToolCall = vi.hoisted(() => vi.fn());
const mockLoadOrgPolicy = vi.hoisted(() =>
  vi.fn(async (): Promise<unknown> => ({ kind: "none" })),
);

vi.mock("../runtime/org-policy.js", () => ({
  loadOrgPolicy: mockLoadOrgPolicy,
}));

vi.mock("../apty/index.js", () => ({
  DEFAULT_APPLICATION_MAX_PAGES: 15,
  runDomHealthAudit: mockRunDomHealthAudit,
  runApplicationDomHealthAudit: mockRunApplicationDomHealthAudit,
  recordToolCall: mockRecordToolCall,
}));

(global as any).chrome = {
  tabs: {
    get: vi.fn(async (tabId: number) => ({ id: tabId })),
    query: vi.fn(async () => [{ id: 7 }]),
  },
};

import { orgPolicyStateOf } from "@apty/agent-core";
import type { DomReadinessOutcome } from "../apty/dom-readiness/collect.js";
import { resetApprovalStateForTests } from "./approval";
import { answerApprovals } from "./approval-test-utils";
import {
  readinessForTool,
  runApplicationDomHealthAuditTool,
  runDomHealthAuditTool,
} from "./dom-health";

describe("runDomHealthAuditTool", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (global as any).chrome.tabs.get = vi.fn(async (tabId: number) => ({
      id: tabId,
    }));
    (global as any).chrome.tabs.query = vi.fn(async () => [{ id: 7 }]);
  });

  it("delegates to runDomHealthAudit for the tab bound to the conversation, and adds a tab meta block", async () => {
    mockRunDomHealthAudit.mockResolvedValue({ available: true, score: 88 });

    const runContext = { context: { conversationId: "conv-1", tabId: 9 } };
    const result = await runDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(mockRunDomHealthAudit).toHaveBeenCalledWith(9, { ignoredRoots: [] });
    expect(result).toEqual({
      available: true,
      score: 88,
      meta: { tab: { id: 9, origin: null, title: null } },
    });
    expect(mockRecordToolCall).toHaveBeenCalledWith(
      "conv-1",
      "run_dom_health_audit",
      {},
    );
  });

  it("never silently uses the active tab when no tab is bound to the conversation — returns no_bound_tab instead", async () => {
    const runContext = { context: { conversationId: "conv-2", tabId: null } };

    const result = await runDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(mockRunDomHealthAudit).not.toHaveBeenCalled();
    expect((global as any).chrome.tabs.query).not.toHaveBeenCalled();
    expect(result).toEqual({
      available: false,
      status: expect.objectContaining({ code: "no_bound_tab" }),
    });
  });

  it("returns bound_tab_closed (never the active tab) when the bound tab has been closed", async () => {
    (global as any).chrome.tabs.get = vi.fn(async () => {
      throw new Error("No tab with id: 9");
    });
    const runContext = { context: { conversationId: "conv-4", tabId: 9 } };

    const result = await runDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(mockRunDomHealthAudit).not.toHaveBeenCalled();
    expect(result).toEqual({
      available: false,
      status: expect.objectContaining({ code: "bound_tab_closed" }),
    });
  });

  it("returns the audit outcome exactly as computed — never a different score", async () => {
    const outcome = {
      available: true,
      score: 42,
      grade: "NEEDS_ATTENTION",
      risks: [{ id: "x", severity: "high", title: "t", evidence: "e" }],
    };
    mockRunDomHealthAudit.mockResolvedValue(outcome);

    const runContext = { context: { conversationId: "conv-3", tabId: 1 } };
    const result = await runDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(result).toEqual({
      ...outcome,
      meta: { tab: { id: 1, origin: null, title: null } },
    });
  });
});

describe("runApplicationDomHealthAuditTool", () => {
  // Application runs now ask first; these tests are about what runs after.
  let stopApprovals: () => void;
  beforeEach(() => {
    vi.clearAllMocks();
    (global as any).chrome.tabs.get = vi.fn(async (tabId: number) => ({
      id: tabId,
    }));
    (global as any).chrome.tabs.query = vi.fn(async () => [{ id: 7 }]);
    stopApprovals = answerApprovals({ approved: true }).stop;
  });
  afterEach(() => stopApprovals());

  it("delegates to runApplicationDomHealthAudit for the tab bound to the conversation, forwarding maxPages", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({
      available: true,
      scope: "application",
      score: 70,
    });

    const runContext = { context: { conversationId: "conv-1", tabId: 9 } };
    const result = await runApplicationDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({ maxPages: 5 }),
    );

    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledWith(9, {
      maxPages: 5,
      ignoredRoots: [],
    });
    expect(result).toEqual({
      available: true,
      scope: "application",
      score: 70,
      meta: { tab: { id: 9, origin: null, title: null } },
    });
    expect(mockRecordToolCall).toHaveBeenCalledWith(
      "conv-1",
      "run_application_dom_health_audit",
      { maxPages: 5 },
    );
  });

  it("forwards an explicit discoveryMode through to runApplicationDomHealthAudit, never silently defaulting to a deeper scope than requested", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({
      available: true,
      scope: "page",
      score: 80,
    });

    const runContext = { context: { conversationId: "conv-3", tabId: 11 } };
    await runApplicationDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({ discoveryMode: "page" }),
    );

    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledWith(11, {
      maxPages: undefined,
      discoveryMode: "page",
      ignoredRoots: [],
    });
  });

  it("leaves out the overlays the user added in Settings", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({ available: true });
    (global as any).chrome.storage = {
      local: {
        get: vi.fn(async (key: string) => ({
          [key]: { domHealthIgnoredRoots: ["tag:support-widget"] },
        })),
      },
    };

    try {
      await runApplicationDomHealthAuditTool.invoke(
        { context: { conversationId: "conv-4", tabId: 11 } } as any,
        JSON.stringify({}),
      );
    } finally {
      delete (global as any).chrome.storage;
    }

    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ ignoredRoots: ["tag:support-widget"] }),
    );
  });

  it.each([
    [true, { sameUrlRatioForClickFirst: 0.4 }],
    [false, undefined],
  ])("applies the threshold overrides only with Developer tools on (%s)", async (developerTools, expected) => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({ available: true });
    (global as any).chrome.storage = {
      local: {
        get: vi.fn(async (key: string) => ({
          [key]: {
            developerTools,
            domHealthThresholdOverrides: { sameUrlRatioForClickFirst: 0.4 },
          },
        })),
      },
    };

    try {
      await runApplicationDomHealthAuditTool.invoke(
        { context: { conversationId: "conv-6", tabId: 11 } } as any,
        JSON.stringify({}),
      );
    } finally {
      delete (global as any).chrome.storage;
    }

    expect(mockRunApplicationDomHealthAudit.mock.calls[0]?.[1]).toMatchObject({
      thresholdOverrides: expected,
    });
  });

  it("never silently uses the active tab when no tab is bound to the conversation", async () => {
    const runContext = { context: { conversationId: "conv-5", tabId: null } };

    const result = await runApplicationDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(mockRunApplicationDomHealthAudit).not.toHaveBeenCalled();
    expect(result).toEqual({
      available: false,
      status: expect.objectContaining({ code: "no_bound_tab" }),
    });
  });

  it("returns the application audit outcome exactly as computed", async () => {
    const outcome = {
      available: true,
      scope: "page",
      score: 55,
      coverage: { pagesDiscovered: 1, pagesAudited: 1 },
    };
    mockRunApplicationDomHealthAudit.mockResolvedValue(outcome);

    const runContext = { context: { conversationId: "conv-2", tabId: 3 } };
    const result = await runApplicationDomHealthAuditTool.invoke(
      runContext as any,
      JSON.stringify({}),
    );

    expect(result).toEqual({
      ...outcome,
      meta: { tab: { id: 3, origin: null, title: null } },
    });
  });
});

type ChromeMock = {
  tabs: { get: unknown };
  storage?: unknown;
};

describe("runApplicationDomHealthAuditTool — clicking discovery needs approval", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const chromeMock = (globalThis as unknown as { chrome: ChromeMock }).chrome;
    chromeMock.tabs.get = vi.fn(async (tabId: number) => ({
      id: tabId,
      url: "https://app.example.com/home",
    }));
    mockRunApplicationDomHealthAudit.mockResolvedValue({ available: true });
    const store: Record<string, unknown> = {};
    chromeMock.storage = {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (items: Record<string, unknown>) =>
          Object.assign(store, items),
      },
    };
    await resetApprovalStateForTests();
  });

  function deepRun(args: Record<string, unknown> = {}) {
    return runApplicationDomHealthAuditTool.invoke(
      { context: { conversationId: "conv-deep", tabId: 12 } } as never,
      JSON.stringify({ discoveryMode: "application-deep", ...args }),
    );
  }

  it("asks once per run, naming the mode and the page limit, and never remembers", async () => {
    const { requests, stop } = answerApprovals({
      approved: true,
      remember: true,
    });
    await deepRun({ maxPages: 20 });
    await deepRun();
    stop();

    expect(requests).toHaveLength(2);
    expect(requests[0]?.summary).toContain("application-deep");
    expect(requests[0]?.summary).toContain("20 pages");
    expect(requests[1]?.summary).toContain("15 pages");
    expect(requests[0]?.rememberable).toBe(false);
    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledTimes(2);
  });

  it("does not run when the user denies", async () => {
    const { stop } = answerApprovals({ approved: false });
    const result = await deepRun();
    stop();
    expect(result).toMatchObject({ status: "denied" });
    expect(mockRunApplicationDomHealthAudit).not.toHaveBeenCalled();
  });

  it("asks before link-only discovery too, which may be remembered for the site", async () => {
    const { requests, stop } = answerApprovals({
      approved: true,
      remember: true,
    });
    const safeRun = () =>
      runApplicationDomHealthAuditTool.invoke(
        { context: { conversationId: "conv-safe", tabId: 12 } } as never,
        JSON.stringify({ discoveryMode: "application-safe", maxPages: 4 }),
      );
    await safeRun();
    await safeRun();
    stop();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.summary).toContain("application-safe");
    expect(requests[0]?.summary).toContain("4 pages");
    expect(requests[0]?.summary).toMatch(/links/);
    expect(requests[0]?.rememberable).not.toBe(false);
    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledTimes(2);
  });

  it("runs page-only discovery, which navigates nowhere, without asking", async () => {
    const { requests, stop } = answerApprovals({ approved: false });
    await runApplicationDomHealthAuditTool.invoke(
      { context: { conversationId: "conv-page", tabId: 12 } } as never,
      JSON.stringify({ discoveryMode: "page" }),
    );
    stop();
    expect(requests).toHaveLength(0);
    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledOnce();
  });
});

function readinessScore(overrides: Record<string, unknown> = {}) {
  const metric = { value: 80, numerator: 8, denominator: 10, exclusions: {} };
  return {
    scoreModel: "dr1",
    configId: "baseline",
    score: null,
    grade: "Not assessed",
    quickScan: true,
    evidenceState: "PARTIAL_EVIDENCE",
    analysedElements: 12,
    chromeDuplicatesRemoved: 0,
    dimensions: {
      D1: { ...metric, value: null, notMeasured: "no fresh-document run" },
      D2: metric,
      D3: metric,
      D4: metric,
      D5: metric,
      D6: metric,
    },
    gates: [
      {
        id: "G1",
        triggered: true,
        status: "triggered",
        evidence: { count: 3 },
        affectedStates: ["/home"],
      },
    ],
    confidence: { level: "LOW", uncapped: "LOW", unmet: ["states"], caps: [] },
    effort: {
      hours: 2.5,
      residualElements: 3,
      gatedStates: 1,
      minutesPerElement: 10,
      minutesPerGate: 120,
      perState: [{ stateKey: "/home", residualElements: ["a"], gated: true }],
    },
    runTypesMeasured: [],
    ...overrides,
  };
}

const READINESS = {
  available: true,
  scoreModel: "dr1",
  score: null,
  grade: "Not assessed",
  quickScan: true,
  uplift: null,
  baseline: readinessScore(),
  deploymentMode: "injected",
  runTypesMeasured: [{ stateKey: "/home", measured: { initial: true } }],
  reload: null,
  calibration: { source: "synthetic", corpusVersion: "dr1-corpus-1" },
  thresholds: [{ id: "weightPersistence", value: 30 }],
  counters: [],
};

type ToolOutput = { score?: number; readiness?: unknown };
const TOOL_CONTEXT = {
  context: { conversationId: "c", tabId: 4 },
} as unknown as Parameters<typeof runDomHealthAuditTool.invoke>[0];
const globalChrome = (
  global as unknown as {
    chrome: { tabs: Record<string, unknown>; storage?: unknown };
  }
).chrome;

describe("DOM Readiness in the tools (DR1 S6)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    globalChrome.tabs.get = vi.fn(async (tabId: number) => ({
      id: tabId,
      url: "https://app.example.com/home",
    }));
    mockLoadOrgPolicy.mockResolvedValue(
      orgPolicyStateOf({ domReadinessV2: true }),
    );
    const store: Record<string, unknown> = {};
    globalChrome.storage = {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (items: Record<string, unknown>) =>
          Object.assign(store, items),
      },
    };
    await resetApprovalStateForTests();
  });
  afterEach(() => {
    mockLoadOrgPolicy.mockResolvedValue({ kind: "none" });
    delete globalChrome.storage;
  });

  it("passes the flag and the deployment mode, and reports the readiness summary only", async () => {
    mockRunDomHealthAudit.mockResolvedValue({
      available: true,
      score: 70,
      readiness: READINESS,
    });
    const result = (await runDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      JSON.stringify({ deploymentMode: "injected" }),
    )) as ToolOutput;

    expect(mockRunDomHealthAudit).toHaveBeenCalledWith(4, {
      ignoredRoots: [],
      domReadinessV2: true,
      readiness: { deploymentMode: "injected", allowReload: false },
    });
    expect(result.score).toBe(70);
    expect(result.readiness).toMatchObject({
      scoreModel: "dr1",
      quickScan: true,
      grade: "Not assessed",
      deploymentMode: "injected",
      calibration: { source: "synthetic", provisional: true },
      baseline: {
        dimensions: {
          D1: { value: null, notMeasured: "no fresh-document run" },
        },
        gates: [{ id: "G1", status: "triggered", count: 3, affectedStates: 1 }],
        effort: { hours: 2.5, residualElements: 3 },
      },
    });
    expect(result.readiness).not.toHaveProperty("thresholds");
    expect(JSON.stringify(result.readiness)).not.toContain("perState");
  });

  it("reports which Baseline the score was taken on", async () => {
    mockRunDomHealthAudit.mockResolvedValue({
      available: true,
      readiness: {
        ...READINESS,
        baselineSource: "preset+tenant",
        applicationType: "WORKDAY",
      },
    });
    const result = (await runDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      "{}",
    )) as ToolOutput;
    expect(result.readiness).toMatchObject({
      baselineSource: "preset+tenant",
      applicationType: "WORKDAY",
    });
  });

  it("asks before reloading the tab, and does not run when denied", async () => {
    mockRunDomHealthAudit.mockResolvedValue({ available: true });
    const denied = answerApprovals({ approved: false });
    const result = await runDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      JSON.stringify({ allowReload: true }),
    );
    denied.stop();
    expect(denied.requests[0]?.summary).toMatch(/reload this tab once/);
    expect(result).toMatchObject({ status: "denied" });
    expect(mockRunDomHealthAudit).not.toHaveBeenCalled();

    const approved = answerApprovals({ approved: true });
    await runDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      JSON.stringify({ allowReload: true }),
    );
    approved.stop();
    expect(mockRunDomHealthAudit.mock.calls[0]?.[1]).toMatchObject({
      readiness: { deploymentMode: "extension", allowReload: true },
    });
  });

  it("forwards readiness to the application audit; a page-only reload still asks", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({
      available: true,
      readiness: { available: false, error: "none answered" },
    });
    const { requests, stop } = answerApprovals({ approved: true });
    const result = (await runApplicationDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      JSON.stringify({ discoveryMode: "page", allowReload: true }),
    )) as ToolOutput;
    stop();
    expect(requests[0]?.summary).toMatch(/DOM Readiness: reload this page/);
    expect(mockRunApplicationDomHealthAudit.mock.calls[0]?.[1]).toMatchObject({
      domReadinessV2: true,
      readiness: { allowReload: true },
    });
    expect(result.readiness).toEqual({
      available: false,
      error: "none answered",
    });
  });

  it("never lets a remembered link-only approval approve a crawl that also reloads every state", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({ available: true });
    const invoke = (args: object) =>
      runApplicationDomHealthAuditTool.invoke(
        TOOL_CONTEXT,
        JSON.stringify({ discoveryMode: "application-safe", ...args }),
      );
    const first = answerApprovals({ approved: true, remember: true });
    await invoke({});
    await invoke({});
    first.stop();
    expect(first.requests).toHaveLength(1);

    const second = answerApprovals({ approved: false });
    const result = await invoke({ allowReload: true });
    second.stop();
    expect(second.requests).toHaveLength(1);
    expect(second.requests[0]?.summary).toMatch(/loaded a second time/);
    expect(result).toMatchObject({ status: "denied" });
    expect(mockRunApplicationDomHealthAudit).toHaveBeenCalledTimes(2);
  });

  it("keeps a remembered page reload and a remembered safe crawl with reload apart", async () => {
    mockRunApplicationDomHealthAudit.mockResolvedValue({ available: true });
    const invoke = (discoveryMode: string) =>
      runApplicationDomHealthAuditTool.invoke(
        TOOL_CONTEXT,
        JSON.stringify({ discoveryMode, allowReload: true }),
      );
    const remembered = answerApprovals({ approved: true, remember: true });
    await invoke("page");
    await invoke("page");
    remembered.stop();
    expect(remembered.requests).toHaveLength(1);

    const asked = answerApprovals({ approved: false });
    await invoke("application-safe");
    asked.stop();
    expect(asked.requests).toHaveLength(1);
    expect(asked.requests[0]?.summary).toMatch(/application-safe mode/);
  });

  it("leaves the legacy options untouched with the flag off", async () => {
    mockLoadOrgPolicy.mockResolvedValue({ kind: "none" });
    mockRunDomHealthAudit.mockResolvedValue({ available: true });
    await runDomHealthAuditTool.invoke(
      TOOL_CONTEXT,
      JSON.stringify({ deploymentMode: "injected", allowReload: true }),
    );
    expect(mockRunDomHealthAudit).toHaveBeenCalledWith(4, { ignoredRoots: [] });
  });

  it("summarises a Configured score when one was scored", () => {
    const summary = readinessForTool({
      ...READINESS,
      configured: readinessScore({ configId: "configured", score: 84 }),
      uplift: 10,
      reload: { runType: "fresh-document", readyMs: 900 },
    } as unknown as DomReadinessOutcome) as unknown as {
      configured: { score: number };
      uplift: number;
      reload: unknown;
    };
    expect(summary.configured.score).toBe(84);
    expect(summary.uplift).toBe(10);
    expect(summary.reload).toEqual({ runType: "fresh-document", readyMs: 900 });
  });
});
