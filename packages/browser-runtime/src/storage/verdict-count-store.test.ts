import { STORAGE_KEYS, type VerdictKey } from "@apty/agent-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadOrgPolicy = vi.hoisted(() => vi.fn());
vi.mock("../runtime/org-policy.js", () => ({ loadOrgPolicy }));

import {
  clearVerdictCounts,
  countVerdict,
  verdictCounts,
} from "./verdict-count-store.js";

const KEY: VerdictKey = {
  id: "CNV-03",
  status: "issue",
  aptyMajor: "5.x",
  agentVersion: "0.2.3",
  clientVersion: "5.2.5",
};
const NOW = new Date("2026-03-10T09:00:00Z");
const daysLater = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

let data: Record<string, unknown>;
const send = vi.fn();

beforeEach(() => {
  data = {};
  send.mockReset();
  loadOrgPolicy.mockResolvedValue({ kind: "none" });
  vi.stubGlobal("fetch", send);
  vi.stubGlobal("XMLHttpRequest", send);
  vi.stubGlobal("WebSocket", send);
  vi.stubGlobal("navigator", { sendBeacon: send });
  vi.stubGlobal("chrome", {
    runtime: { sendMessage: send, connect: send },
    storage: {
      local: {
        get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
        set: async (items: Record<string, unknown>) => {
          Object.assign(data, items);
        },
        remove: async (key: string) => {
          delete data[key];
        },
      },
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("the verdict counters", () => {
  it("count two votes given at once, under one storage key, and send nothing", async () => {
    await Promise.all([
      countVerdict([KEY], "up", NOW),
      countVerdict([KEY], "down", NOW),
    ]);

    expect(await verdictCounts(NOW)).toEqual([
      { ...KEY, day: "2026-03-10", up: 1, down: 1 },
    ]);
    expect(Object.keys(data)).toEqual([STORAGE_KEYS.VERDICT_COUNTS]);
    expect(send).not.toHaveBeenCalled();
  });

  it("are deleted from storage after the policy's caseRetentionDays", async () => {
    loadOrgPolicy.mockResolvedValue({
      kind: "active",
      policy: { caseRetentionDays: 7 },
    });
    await countVerdict([KEY], "up", NOW);

    expect(await verdictCounts(daysLater(6))).toHaveLength(1);
    expect(await verdictCounts(daysLater(7))).toEqual([]);
    expect(data[STORAGE_KEYS.VERDICT_COUNTS]).toEqual([]);
  });

  it("start again after a clear, and read a damaged value as none", async () => {
    await countVerdict([KEY], "up", NOW);
    await clearVerdictCounts();
    expect(data).toEqual({});

    data[STORAGE_KEYS.VERDICT_COUNTS] = { id: "CNV-03", note: "free text" };
    expect(await verdictCounts(NOW)).toEqual([]);
  });
});
