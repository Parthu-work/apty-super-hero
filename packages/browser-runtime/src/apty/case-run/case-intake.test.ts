import type {
  AptyContentContext,
  AptyContextResult,
  AptyFileResult,
} from "@apty/agent-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { chrome?: unknown }).chrome = {
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
};

const T = "0f000000-0000-7000-8000-000000000000";
const A = "0a000000-0000-7000-8000-000000000001";
const E = "0e000000-0000-7000-8000-000000000002";

const devModeUserOnTab = vi.hoisted(() =>
  vi.fn(
    async (): Promise<{ devMode: boolean; userId?: string } | undefined> =>
      undefined,
  ),
);
vi.mock("../probes/tab-page.js", () => ({
  devModeUserOnTab,
  tabAptyPage: () => ({
    probe: async () => ({
      ok: true,
      config: {
        mode: "injected",
        contentURL: "https://content.example.test",
        tenantId: T,
        pageUrl: "https://app.example.test/home",
      },
    }),
    userValue: async () => "u-0001",
  }),
}));
vi.mock("../../runtime/effective-settings.js", () => ({
  loadSettings: async () => ({}),
}));
vi.mock("../client-record.js", () => ({
  policyClientRecord: async () => "off",
}));

import {
  pinContext,
  pinnedContext,
  setReplaySourceFactoryForTests,
} from "../replay/case-replay";
import { createReplaySource } from "../replay/content-source";
import { caseIntake, pageUserOf } from "./case-intake";

const GIVEN: AptyContentContext = {
  version: "5.x",
  contentURL: "https://content.example.test",
  tenantId: T,
  applicationId: A,
  environmentId: E,
  idsFrom: { tenant: "given", environment: "given" },
};
const APP_DATA: AptyFileResult = {
  ok: true,
  path: "p",
  httpStatus: 200,
  text: "{}",
  json: {
    config: {
      userIdentificationConfig: { type: "WindowStorage", value: "user.id" },
    },
  },
} as AptyFileResult;

const resolveContext = vi.fn(
  async (input: { applicationId?: string }): Promise<AptyContextResult> =>
    input.applicationId
      ? { ok: true, context: GIVEN }
      : { ok: true, context: { ...GIVEN, idsFrom: { tenant: "page" } } },
);
const fetchFile = vi.fn(async () => APP_DATA);

beforeEach(() => {
  resolveContext.mockClear();
  fetchFile.mockClear();
  setReplaySourceFactoryForTests((deps) => ({
    ...createReplaySource(deps),
    resolveContext,
    fetchFile,
  }));
});

describe("the page's user for a pinned case (WP15)", () => {
  it("reads app-data.json of the pinned context, not of the one the page's address picks", async () => {
    pinContext("pinned-1", GIVEN, { idsGiven: true });
    expect(await pageUserOf("pinned-1", 7)).toEqual({ value: "u-0001" });
    expect(resolveContext).not.toHaveBeenCalled();
    expect(fetchFile).toHaveBeenCalledWith(GIVEN, "app-data.json");
  });

  it("C-16: with the player's own Apty ID, the dev-mode User Id is read before the SE is asked", async () => {
    pinContext("pinned-c16", GIVEN, { idsGiven: true });
    const aptyId = {
      ...APP_DATA,
      json: { config: { userIdentificationConfig: { type: "AptyId" } } },
    } as AptyFileResult;
    fetchFile.mockResolvedValueOnce(aptyId);
    devModeUserOnTab.mockResolvedValueOnce({ devMode: true, userId: "ap-77" });
    expect(await pageUserOf("pinned-c16", 7)).toEqual({
      value: "ap-77",
      devMode: true,
    });
    fetchFile.mockResolvedValueOnce(aptyId);
    devModeUserOnTab.mockResolvedValueOnce({ devMode: false });
    expect(await pageUserOf("pinned-c16", 7)).toBe("absent");
  });

  it("with all three IDs in the message, the intake never resolves the context from the page's address", async () => {
    const intake = await caseIntake({
      conversationId: "intake-1",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message: `workflow 'Create a lead' doesn't start automatically, tenant ${T} application ${A} environment ${E}`,
    });
    expect(intake.ready).toBe(true);
    expect(resolveContext).toHaveBeenCalled();
    for (const [input] of resolveContext.mock.calls) {
      expect(input).toMatchObject({
        tenantId: T,
        applicationId: A,
        environmentId: E,
      });
    }
    expect(pinnedContext("intake-1")).toEqual(GIVEN);
  });
});
