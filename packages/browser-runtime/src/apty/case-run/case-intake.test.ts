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

const devModePanelOnTab = vi.hoisted(() =>
  vi.fn(
    async (): Promise<{ devMode: boolean; userId?: string } | undefined> =>
      undefined,
  ),
);
const page = vi.hoisted(() => ({
  mode: "injected" as "injected" | "extension",
  config: undefined as Record<string, unknown> | undefined,
  userValue: vi.fn(
    async (_source: string, _key: string): Promise<string | undefined> =>
      "u-0001",
  ),
}));
vi.mock("../probes/tab-page.js", () => ({
  devModePanelOnTab,
  tabAptyPage: () => ({
    probe: async () => ({
      ok: true,
      config: page.config ?? {
        mode: page.mode,
        contentURL: "https://content.example.test",
        tenantId: T,
        pageUrl: "https://app.example.test/home",
      },
    }),
    userValue: page.userValue,
  }),
}));
const settings = vi.hoisted(() => ({ askFirst: false }));
vi.mock("../../runtime/effective-settings.js", () => ({
  loadSettings: async () => ({ ...settings }),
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
  settings.askFirst = false;
  resolveContext.mockClear();
  fetchFile.mockReset();
  fetchFile.mockImplementation(async () => APP_DATA);
  page.mode = "injected";
  page.config = undefined;
  page.userValue.mockReset();
  page.userValue.mockResolvedValue("u-0001");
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
    devModePanelOnTab.mockResolvedValueOnce({ devMode: true, userId: "ap-77" });
    expect(await pageUserOf("pinned-c16", 7)).toEqual({
      value: "ap-77",
      devMode: true,
    });
    fetchFile.mockResolvedValueOnce(aptyId);
    devModePanelOnTab.mockResolvedValueOnce({ devMode: false });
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

describe("a content host for the case", () => {
  it("is sent with the IDs and pinned, so Run checks resolves against it", async () => {
    await caseIntake({
      conversationId: "host-1",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message: `tenant ${T} application ${A} environment ${E}, content host https://client.app.apty.ai`,
    });
    expect(resolveContext).toHaveBeenCalledWith(
      expect.objectContaining({ contentURL: "https://client.app.apty.ai" }),
    );
  });

  it("missing: the card words the failure and points at the host field", async () => {
    resolveContext.mockResolvedValueOnce({
      ok: false,
      failure: "host_missing",
      detail: "No content host: the page shows no Apty config.",
    });
    const intake = await caseIntake({
      conversationId: "host-2",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message: `tenant ${T} application ${A} environment ${E}`,
    });
    expect(intake).toMatchObject({
      ready: false,
      problemCode: "host_missing",
      problemField: "contentURL",
    });
    expect(pinnedContext("host-2")).toBeUndefined();
  });
});

describe("the 4.x page's user, as the 4.x player identifies it (owner A2)", () => {
  const GIVEN_4X: AptyContentContext = { ...GIVEN, version: "4.x" };
  const appData4x = (userIdentification: unknown) =>
    ({ ...APP_DATA, json: { userIdentification } }) as AptyFileResult;

  it("letznavId: the player's own ID, JSON in the top page's localStorage apty-user-id", async () => {
    pinContext("p4-letz", GIVEN_4X, { idsGiven: true });
    fetchFile.mockResolvedValueOnce(appData4x({ type: "letznavId" }));
    page.userValue.mockResolvedValueOnce('"4u-0042"');
    expect(await pageUserOf("p4-letz", 7)).toEqual({ value: "4u-0042" });
    expect(page.userValue).toHaveBeenCalledWith("LocalStorage", "apty-user-id");
  });

  // localstorage.helper.ts:5-7 and storage.helpers.ts:70-72@bbb4cbc: the
  // player reads and writes window.top.localStorage from every frame, the
  // isolation iframe of Injected mode included (inject/elements.ts:31-55).
  it("letznavId: the same top page key in Injected and Extension mode", async () => {
    for (const mode of ["injected", "extension"] as const) {
      page.mode = mode;
      pinContext(`p4-letz-${mode}`, GIVEN_4X, { idsGiven: true });
      fetchFile.mockResolvedValueOnce(appData4x({ type: "letznavId" }));
      page.userValue.mockResolvedValueOnce('"4u-0043"');
      expect(await pageUserOf(`p4-letz-${mode}`, 7)).toEqual({
        value: "4u-0043",
      });
      expect(page.userValue).toHaveBeenLastCalledWith(
        "LocalStorage",
        "apty-user-id",
      );
    }
    page.mode = "injected";
  });

  it("Custom, Injected mode: the key of the segment script's data in the player's window", async () => {
    pinContext("p4-custom", GIVEN_4X, { idsGiven: true });
    fetchFile.mockResolvedValueOnce(
      appData4x({ type: "Custom", value: "employeeId" }),
    );
    page.userValue.mockResolvedValueOnce("E-17");
    expect(await pageUserOf("p4-custom", 7)).toEqual({ value: "E-17" });
    expect(page.userValue).toHaveBeenCalledWith(
      "WindowStorage",
      "__APTY_ADVANCED_JS_DATA__.employeeId",
    );
  });

  it("asks the SE when the page cannot show it: Custom in Extension mode, ApplicationID, no identification, nothing stored", async () => {
    page.mode = "extension";
    pinContext("p4-ext", GIVEN_4X, { idsGiven: true });
    fetchFile.mockResolvedValueOnce(
      appData4x({ type: "Custom", value: "employeeId" }),
    );
    expect(await pageUserOf("p4-ext", 7)).toBe("absent");
    page.mode = "injected";
    fetchFile.mockResolvedValueOnce(appData4x({ type: "ApplicationID" }));
    expect(await pageUserOf("p4-ext", 7)).toBe("absent");
    fetchFile.mockResolvedValueOnce(appData4x(undefined));
    expect(await pageUserOf("p4-ext", 7)).toBe("absent");
    fetchFile.mockResolvedValueOnce(appData4x({ type: "letznavId" }));
    page.userValue.mockResolvedValueOnce(undefined);
    expect(await pageUserOf("p4-ext", 7)).toBe("absent");
    expect(page.userValue).toHaveBeenCalledTimes(1);
  });
});

describe("Re-check under ask-first (owner A6)", () => {
  const message = "workflow 'Create a lead' doesn't start automatically";
  const confirmed = {
    tenantId: T,
    applicationId: A,
    environmentId: E,
    userId: "u-0042",
  };

  it("skips the intake and reuses the IDs the SE confirmed with Run checks", async () => {
    settings.askFirst = true;
    const first = await caseIntake({
      conversationId: "ask-first-1",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
    });
    expect(first).toMatchObject({ askFirst: true, ready: false });

    const run = await caseIntake({
      conversationId: "ask-first-1",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
      given: confirmed,
    });
    expect(run.ready).toBe(true);

    page.userValue.mockClear();
    const recheck = await caseIntake({
      conversationId: "ask-first-1",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
      recheck: true,
    });
    expect(recheck.ready).toBe(true);
    expect(
      Object.fromEntries(recheck.fields.map((f) => [f.field, f.value])),
    ).toMatchObject(confirmed);
    expect(page.userValue).not.toHaveBeenCalled();
  });

  it("skips it on Re-check even when the case ran before ask-first was on", async () => {
    const first = await caseIntake({
      conversationId: "ask-first-2",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
    });
    expect(first.ready).toBe(true);
    settings.askFirst = true;
    const recheck = await caseIntake({
      conversationId: "ask-first-2",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
      recheck: true,
    });
    expect(recheck).toMatchObject({ askFirst: true, ready: true });
    const asked = await caseIntake({
      conversationId: "ask-first-2",
      tabId: 7,
      symptoms: ["S-AUTO"],
      message,
    });
    expect(asked.ready).toBe(false);
  });
});

describe("a page with a 4.x and a 5.x Client (both installed)", () => {
  const five = {
    version: "5.x",
    mode: "extension",
    contentURL: "https://content.example.test",
    tenantId: T,
    pageUrl: "https://app.example.test/home",
  };
  const four = {
    version: "4.x",
    mode: "extension",
    contentURL: "https://cdn.example.test",
    tenantId: "yA87eWGa",
    pageUrl: "https://app.example.test/home",
  };
  const FOUR: AptyContentContext = {
    version: "4.x",
    contentURL: "https://cdn.example.test",
    tenantId: "yA87eWGa",
    applicationId: "301",
    environmentId: "1",
    idsFrom: { tenant: "page", environment: "url-match" },
  };

  it("takes the version and tenant from the Client whose application is this page, so the checks run without asking; still asks when the address picks neither, and reads nothing in ask-first mode", async () => {
    page.config = { ...five, players: [five, four] };
    resolveContext.mockResolvedValueOnce({ ok: true, context: FOUR });
    const intake = await caseIntake({
      conversationId: "mixed-1",
      tabId: 7,
      symptoms: ["S-LIST"],
      message: "Close a deal not visible in widget",
    });
    expect(intake.ready).toBe(true);
    expect(intake.fields.find((f) => f.field === "version")).toMatchObject({
      value: "4.x",
      from: "page",
    });
    expect(intake.fields.find((f) => f.field === "tenantId")).toMatchObject({
      value: "yA87eWGa",
      from: "page",
    });
    resolveContext.mockResolvedValueOnce({
      ok: false,
      failure: "ids_missing",
      detail: "both match",
    });
    const both = await caseIntake({
      conversationId: "mixed-2",
      tabId: 7,
      symptoms: ["S-LIST"],
      message: "Close a deal not visible in widget",
    });
    expect(both.missing).toContain("version");
    settings.askFirst = true;
    resolveContext.mockClear();
    await caseIntake({
      conversationId: "mixed-3",
      tabId: 7,
      symptoms: ["S-LIST"],
      message: "Close a deal not visible in widget",
    });
    expect(resolveContext).not.toHaveBeenCalled();
  });
});
