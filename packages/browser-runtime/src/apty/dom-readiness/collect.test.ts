// @vitest-environment jsdom
import {
  captureReadinessFrame,
  domConfigSchema,
  type RuleNode,
  readReadinessFrameFacts,
  replayReadinessFrame,
  toReadinessFrameConfigs,
} from "@apty/dom-snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameInventoryEntry } from "../frame-audit";
import type { AuditFrame } from "../frame-tree";

const URL_ = "https://app.example.test/accounts";
type UpdateListener = (id: number, info: { status?: string }) => void;
const listeners = new Set<UpdateListener>();
let loads = 0;
let freshOnReload = true;
let headerPolicies: string[] | undefined;
let failCapture = false;

function render() {
  document.body.innerHTML = `<main><h1>Accounts</h1>
    <input id="input-${loads}" aria-label="Account name">
    <input id="phone" aria-label="Phone">
    <button data-testid="save">Save</button></main>`;
}

type FrameContext = Parameters<typeof captureReadinessFrame>[2];

interface FrameRequest extends FrameContext {
  request: string;
  configs: Parameters<typeof toReadinessFrameConfigs>[0];
  stored: Parameters<typeof replayReadinessFrame>[1];
}

function respond(message: FrameRequest) {
  const context = {
    salt: message.salt,
    frameKey: message.frameKey,
    ignoredRoots: message.ignoredRoots,
  };
  const navigationFacts = {
    timeOrigin: freshOnReload ? 1000 + loads : 1000,
    navigationType: loads > 0 && freshOnReload ? "reload" : "navigate",
  };
  switch (message.request) {
    case "dom-verify-capture":
      if (failCapture) return { success: false, error: "boom" };
      return {
        success: true,
        data: {
          ...captureReadinessFrame(
            document,
            toReadinessFrameConfigs(message.configs),
            context,
          ),
          navigationFacts,
        },
      };
    case "dom-readiness-frame-facts":
      return {
        success: true,
        data: readReadinessFrameFacts(document, context),
      };
    case "dom-verify-replay":
      return {
        success: true,
        data: {
          ...replayReadinessFrame(document, message.stored, context),
          navigationFacts,
        },
      };
    case "wait-for-dom-stable":
      return { success: true, data: { settled: true, elapsedMs: 0 } };
    default:
      return { success: true, data: [] };
  }
}

const chromeMock = {
  tabs: {
    get: vi.fn(async (id: number) => ({ id, url: URL_ })),
    sendMessage: vi.fn(
      (
        _tab: number,
        message: FrameRequest,
        _options: unknown,
        callback: (response: unknown) => void,
      ) => callback(respond(message)),
    ),
    reload: vi.fn(async (tabId: number) => {
      loads++;
      render();
      for (const listener of listeners) listener(tabId, { status: "complete" });
    }),
    onUpdated: {
      addListener: (fn: UpdateListener) => listeners.add(fn),
      removeListener: (fn: UpdateListener) => listeners.delete(fn),
    },
  },
  webNavigation: {
    getAllFrames: vi.fn(async () => [
      { frameId: 0, parentFrameId: -1, url: URL_, errorOccurred: false },
    ]),
  },
  runtime: {
    lastError: undefined,
    sendMessage: vi.fn(async () => ({ policies: headerPolicies })),
  },
};
Object.assign(globalThis, { chrome: chromeMock });

import {
  framesFromInventory,
  readinessConfigs,
  readinessForOutput,
  runDomReadinessAudit,
  thresholdsInEffect,
} from "./collect";

const IGNORE_INPUT_IDS: RuleNode = {
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key: "id" },
  right: { kind: "literal", value: "^input-\\d+$" },
};

let clock = 0;
const now = () => {
  clock += 100;
  return clock;
};

beforeEach(() => {
  loads = 0;
  freshOnReload = true;
  headerPolicies = undefined;
  failCapture = false;
  render();
  vi.clearAllMocks();
});

afterEach(() => {
  listeners.clear();
});

describe("runDomReadinessAudit", () => {
  it("is a Quick scan without reload: no grade, no reload, counters reported", async () => {
    const result = await runDomReadinessAudit(1, { allowReload: false, now });
    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(chromeMock.tabs.reload).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      scoreModel: "dr1",
      quickScan: true,
      score: null,
      grade: "Not assessed",
      reload: null,
      deploymentMode: "extension",
      baselineSource: "apty-default",
      proposalScored: false,
      frames: { captured: 1, failed: 0 },
      csp: { status: "unverified" },
      calibration: { source: "synthetic", corpusVersion: "dr1-corpus-1" },
    });
    expect(result.counters).toEqual([
      expect.objectContaining({
        selectorComputations: 3,
        configsChecked: 3,
      }),
    ]);
    expect(result.counters[0]!.elementsWalked).toBeGreaterThan(3);
    expect(result.runTypesMeasured[0]?.measured).toMatchObject({
      initial: true,
      "fresh-document": false,
    });
    expect(result.timings.reloadMs).toBeNull();
    expect(result.thresholds.length).toBe(thresholdsInEffect().length);
  });

  it("reloads, proves a fresh document, replays and scores Baseline and Configured", async () => {
    headerPolicies = ["script-src 'self'"];
    const result = await runDomReadinessAudit(1, {
      allowReload: true,
      proposal: domConfigSchema({
        ignoreElementSelectionConditions: IGNORE_INPUT_IDS,
      }),
      deploymentMode: "injected",
      now,
    });
    expect(chromeMock.tabs.reload).toHaveBeenCalledTimes(1);
    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(result.reload).toMatchObject({
      runType: "fresh-document",
      replayErrors: { frameNotFound: 0, frameAmbiguous: 0, failed: 0 },
    });
    expect(result.reload!.readyMs).toBeGreaterThan(0);
    expect(result.quickScan).toBe(false);
    expect(result.baseline.dimensions.D1.value).not.toBeNull();
    expect(result.configured?.dimensions.D1.value).toBe(100);
    expect(result.baseline.dimensions.D1.value).toBeLessThan(100);
    expect(result.uplift).toBe(
      (result.configured?.score ?? 0) - (result.baseline.score ?? 0),
    );
    expect(result.csp).toEqual({ status: "blocks", source: "network" });
    expect(result.grade).toBe("Blocked");
    expect(result.deploymentMode).toBe("injected");
    expect(result.proposalScored).toBe(true);
  });

  it("labels a reload that kept the document a repeat, so it stays a Quick scan", async () => {
    freshOnReload = false;
    const result = await runDomReadinessAudit(1, { allowReload: true, now });
    if (!result.available) throw new Error(result.error);
    expect(result.reload).toMatchObject({
      runType: "repeat",
      reason: "same-document",
    });
    expect(result.quickScan).toBe(true);
    expect(result.grade).toBe("Not assessed");
  });

  it("counts a frame whose key no longer resolves after the reload", async () => {
    const result = await runDomReadinessAudit(1, {
      allowReload: true,
      frames: [{ frameId: 0, frameKey: "frame:gone", url: URL_ }],
      now,
    });
    if (!result.available) throw new Error(result.error);
    expect(result.reload?.replayErrors.frameNotFound).toBe(1);
    expect(result.reload?.runType).toBe("repeat");
  });

  it("is unavailable when the tab is gone or no frame answers", async () => {
    chromeMock.tabs.get.mockRejectedValueOnce(new Error("no tab"));
    expect(await runDomReadinessAudit(1, { allowReload: false })).toEqual({
      available: false,
      error: "The target tab could not be found.",
    });
    failCapture = true;
    expect(await runDomReadinessAudit(1, { allowReload: false })).toEqual({
      available: false,
      error: "No application frame answered the DOM Readiness capture.",
    });
  });

  it("scores the tenant's imported config as the Baseline", async () => {
    const result = await runDomReadinessAudit(1, {
      allowReload: false,
      baseline: domConfigSchema({ attributePriority: ["data-testid"] }),
    });
    if (!result.available) throw new Error(result.error);
    expect(result.baselineSource).toBe("tenant");
  });
});

describe("helpers", () => {
  it("merges the proposal over the Baseline for Configured", () => {
    const proposal = domConfigSchema({ attributePriority: ["data-qa"] });
    const configs = readinessConfigs(undefined, proposal);
    expect(configs.map((c) => c.id)).toEqual(["baseline", "configured"]);
    expect(configs[1]?.schema.attributePriority).toEqual(["data-qa"]);
    expect(configs[1]?.overrides).toBe(proposal);
    expect(readinessConfigs(undefined, undefined)).toHaveLength(1);
  });

  it("keeps the captured application frames of an inventory", () => {
    const inventory = [
      { frameId: 0, key: "top", role: "chrome", status: "captured" },
      { frameId: 3, key: "id:main", role: "application", status: "captured" },
      { frameId: 4, key: "id:x", role: "application", status: "failed" },
    ] as unknown as FrameInventoryEntry[];
    expect(
      framesFromInventory(inventory, [
        { frameId: 3, url: "https://other.test/app" },
      ] as unknown as AuditFrame[]),
    ).toEqual([
      { frameId: 3, frameKey: "id:main", url: "https://other.test/app" },
    ]);
  });

  it("hashes element keys before the result leaves", async () => {
    const result = await runDomReadinessAudit(1, { allowReload: false });
    if (!result.available) throw new Error(result.error);
    const raw = ["frame:Patient chart\u0000k#0", "top\u0000k2#1"];
    const baseline = {
      ...result.baseline,
      effort: {
        ...result.baseline.effort,
        perState: [{ stateKey: "/a", residualElements: raw, gated: false }],
      },
    };
    const out = readinessForOutput({
      ...result,
      baseline,
      configured: baseline,
    });
    const keys = out.baseline.effort.perState.flatMap(
      (s) => s.residualElements,
    );
    expect(keys).toHaveLength(2);
    expect(JSON.stringify(out)).not.toContain("Patient chart");
    for (const key of keys) expect(raw).not.toContain(key);
    expect(out.configured?.effort.perState).toEqual(
      out.baseline.effort.perState,
    );
  });
});
