import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "agent" },
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: settings.value })),
    },
    onChanged: { addListener: vi.fn() },
  },
};

import type { AptyContentContext } from "@apty/agent-core";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import { runCase } from "../case-run/orchestrator";
import { createAptyFiles } from "../diagnosis/apty-files";
import { loadEvidenceFrom } from "../diagnosis/loader";
import { playerVersionOf } from "../diagnosis/pack-kit";
import { runPack } from "../diagnosis/responder";
import type { ClientEvidence } from "../diagnosis/types";
import {
  caseReplay,
  caseSignal,
  forgetCase,
  pinContext,
  pinnedContext,
  replayResourceSource,
  setReplaySourceFactoryForTests,
  watchCaseFetches,
} from "./case-replay";
import { createReplaySource } from "./content-source";

const FIXTURES = join(__dirname, "../diagnosis/fixtures/content-5x");
const CDN = "https://content.apty.ai";
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const ENV_PATH = `${CDN}/tenant-${TENANT}/app-${APP}/env-${ENV}`;

const fixtureFiles = () =>
  Object.fromEntries(
    readdirSync(FIXTURES).map((name) => [
      name,
      readFileSync(join(FIXTURES, name), "utf8"),
    ]),
  );

/** Every section the player's own check asks of a language's strings (apty-dap @7136bd44 `locale.schema.ts:231-249`). */
const PLAYER_STRINGS = Object.fromEntries(
  [
    "widgetWheelOptions",
    "aiAssistant",
    "reminders",
    "configurations",
    "helpLibrary",
    "buttons",
    "validations",
    "workflows",
    "emptyWidget",
    "toolNames",
    "needHelp",
    "checklists",
  ].map((section) => [section, {}]),
);

/** A content host serving the synthetic 5.x files; `override` replaces or removes (undefined) one. */
function contentHost(override: Record<string, string | undefined> = {}) {
  const files = { ...fixtureFiles(), ...override };
  const routes: Record<string, string | undefined> = {
    [`${CDN}/tenant-${TENANT}/app-urls.json`]: files["app-urls.json"],
    [`${CDN}/tenant-${TENANT}/app-${APP}/app-data.json`]:
      files["app-data.json"],
    // The default language's player strings, a root file (AUDIT-CORRECTIONS B2).
    [`${CDN}/locales/en.json`]: JSON.stringify(PLAYER_STRINGS),
    // A published application has its languages (SE flow WP8 reads them).
    [`${CDN}/tenant-${TENANT}/app-${APP}/application-locales.json`]:
      JSON.stringify([
        {
          id: "1a000000-0000-7000-8000-000000000001",
          localeCode: "en",
          name: "English",
          enabled: true,
          isDefault: true,
          rtl: false,
        },
      ]),
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        `${ENV_PATH}/${name}`,
        text,
      ]),
    ),
  };
  const requested: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input).replace(/\?.*$/, "");
    requested.push(path);
    const body = routes[path];
    // Like CloudFront: a missing file is a 200 not-found page.
    return new Response(
      body ?? JSON.stringify({ message: "No data found", status: 404 }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  }) as unknown as typeof fetch;
  return { fetchImpl, requested };
}

const silent: ClientEvidence = {
  connection: { ok: false, failure: "no_receiver", message: "no Client" },
  observedNames: [],
  files: {},
};

async function pinnedSource(
  override?: Record<string, string | undefined>,
  denyList: readonly string[] = [],
) {
  const host = contentHost(override);
  const source = createReplaySource({
    fetchImpl: host.fetchImpl,
    policyOrigins: async () => [CDN],
    denyList: async () => denyList,
  });
  const resolved = await source.resolveContext({
    tenantId: TENANT,
    applicationId: APP,
    environmentId: ENV,
  });
  if (!resolved.ok) throw new Error(resolved.detail);
  return { source, context: resolved.context, host };
}

const noPage = {
  pageUrl: async () => undefined,
  pageConsole: async () => undefined,
  probeElement: async () => ({
    ok: false as const,
    code: "no_page",
    message: "",
  }),
  domHealth: async () => undefined,
};

beforeEach(() => {
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("replayResourceSource", () => {
  it("hands the loader each file with the status the check packs read", async () => {
    const { source, context } = await pinnedSource({
      "tooltip.json": undefined,
    });
    const evidence = await loadEvidenceFrom(
      replayResourceSource(source, context, [
        "segment.json",
        "tooltip.json",
        "flow.json",
      ]),
      ["segment.json", "tooltip.json", "flow.json"],
    );
    expect(evidence.files["segment.json"]).toMatchObject({
      status: "ok",
      httpStatus: 200,
    });
    expect(evidence.files["tooltip.json"]).toMatchObject({
      status: "http_error",
      httpStatus: 404,
    });
    expect(evidence.files["flow.json"]?.status).toBe("not_observed");
    expect(evidence.envId).toBe(`env-${ENV}`);
  });

  it("asks the host once per file, content-config.json included, when a check names it after files it stamps (WP17 C-5)", async () => {
    const { source, context, host } = await pinnedSource();
    const names = ["workflow.json", "segment.json", "content-config.json"];
    host.requested.length = 0;
    await loadEvidenceFrom(replayResourceSource(source, context, names), names);
    const perFile: Record<string, number> = {};
    for (const path of host.requested) perFile[path] = (perFile[path] ?? 0) + 1;
    expect(Object.values(perFile).every((n) => n === 1)).toBe(true);
    expect(perFile[`${CDN}/tenant-${TENANT}/content-config.json`]).toBe(1);
    expect(Object.keys(perFile)).toHaveLength(names.length);
  });

  it("asks the host once per file in a case run read in batches, content-config.json named last (WP10, WP17 C-5)", async () => {
    const { source, context, host } = await pinnedSource();
    const env = [
      "workflow.json",
      "segment.json",
      "rule.json",
      "labels.json",
      "theme.json",
      "tooltip.json",
      "launcher.json",
    ];
    host.requested.length = 0;
    await runCase({
      version: "5.x",
      symptoms: ["S-LIST"],
      groups: [
        { id: "env", files: () => env, run: () => ({ rows: [], causes: [] }) },
        {
          id: "publish",
          files: () => ["content-config.json"],
          run: () => ({ rows: [], causes: [] }),
        },
      ],
      load: (names) =>
        loadEvidenceFrom(replayResourceSource(source, context, names), names),
      pageOf: () => ({}),
      now: 0,
    });
    const perFile: Record<string, number> = {};
    for (const path of host.requested) perFile[path] = (perFile[path] ?? 0) + 1;
    expect(perFile[`${CDN}/tenant-${TENANT}/content-config.json`]).toBe(1);
    expect(Object.entries(perFile).filter(([, n]) => n > 1)).toEqual([]);
    expect(Object.keys(perFile)).toHaveLength(env.length + 1);
  });

  it("reports a request that failed as failed, with the named reason", async () => {
    const source = createReplaySource({
      fetchImpl: (async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
      policyOrigins: async () => [CDN],
    });
    const resolved = await source.resolveContext({
      tenantId: TENANT,
      applicationId: APP,
      environmentId: ENV,
    });
    if (!resolved.ok) throw new Error(resolved.detail);
    const evidence = await loadEvidenceFrom(
      replayResourceSource(source, resolved.context, ["segment.json"]),
      ["segment.json"],
    );
    expect(evidence.files["segment.json"]).toMatchObject({ status: "failed" });
    expect(evidence.files["segment.json"]?.detail).toContain("network");
  });

  it("says why a file was not read in words, without the failure's code (owner C14)", async () => {
    const source = createReplaySource({
      fetchImpl: (async () =>
        new Response("[1,2,3,4,5]", {
          headers: { "content-type": "application/json" },
        })) as unknown as typeof fetch,
      policyOrigins: async () => [CDN],
      maxFileBytes: 4,
    });
    const resolved = await source.resolveContext({
      tenantId: TENANT,
      applicationId: APP,
      environmentId: ENV,
    });
    if (!resolved.ok) throw new Error(resolved.detail);
    const evidence = await loadEvidenceFrom(
      replayResourceSource(source, resolved.context, ["segment.json"]),
      ["segment.json"],
    );
    const detail = evidence.files["segment.json"]?.detail ?? "";
    expect(detail).toMatch(/^The file is over 4 bytes/);
    expect(detail).not.toMatch(/too_large/);
  });

  it("keeps a denied file's body out, through the loader's own deny-list check", async () => {
    settings.value = {
      redactionMode: "strict",
      networkBodyCaptureDenyList: ["/segment.json"],
    };
    resetRedactionModeForTests();
    const { source, context, host } = await pinnedSource({}, ["/segment.json"]);
    const evidence = await loadEvidenceFrom(
      replayResourceSource(source, context, ["segment.json"]),
      ["segment.json"],
    );
    expect(evidence.files["segment.json"]?.status).toBe("body_denied");
    expect(host.requested.some((p) => p.endsWith("segment.json"))).toBe(false);
  });
});

describe("check packs on replayed files, with no Client record", () => {
  async function run(
    route: Parameters<typeof runPack>[0],
    override?: Record<string, string | undefined>,
  ) {
    const { source, context } = await pinnedSource(override);
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context }),
    });
    return runPack(route, undefined, {
      ...noPage,
      files: (names) =>
        apty.files({ tabId: 1, conversationId: "c" }, undefined, names),
    });
  }

  it("finds a workflow hidden from the widget, each file gate naming the Agent's fetch", async () => {
    const result = await run({
      packId: "content-not-visible",
      kind: "workflow",
      query: "Take a tour",
    });
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "CNV-03",
      evidence: ["workflow.json: hideFromWidget = true"],
    });
    expect(result.filesFromCdn).toBe(true);
    expect(result.filesFromReplay).toBe(true);
    const published = result.gates.find((g) => g.id === "published");
    expect(published?.source).toBe("agent");
  });

  it("finds a workflow a segment lists but this environment does not publish", async () => {
    const archived = "0c000000-0000-7000-8000-000000000009";
    const result = await run({
      packId: "content-not-visible",
      kind: "workflow",
      query: archived,
    });
    expect(result.verdict.causes[0]?.ruleId).toBe("CNV-02");
  });

  it("says the tooltip file is not published when the host serves its not-found page", async () => {
    const result = await run(
      {
        packId: "content-not-visible",
        kind: "tooltip",
        query: "Lead source help",
      },
      { "tooltip.json": undefined },
    );
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "CNV-02",
      params: { variant: "notThere" },
    });
    expect(result.files.find((f) => f.name === "tooltip.json")).toMatchObject({
      status: "http_error",
      httpStatus: 404,
    });
  });

  it("finds the tooltip when it is published, and leaves the user's segment to the browser", async () => {
    const result = await run({
      packId: "content-not-visible",
      kind: "tooltip",
      query: "Lead source help",
    });
    expect(result.subject.matched).toHaveLength(1);
    expect(result.gates.find((g) => g.id === "published")).toMatchObject({
      status: "pass",
      source: "agent",
    });
    expect(result.notChecked).toContain("membership");
  });
});

describe("createAptyFiles with a pinned context", () => {
  it("keeps the Client's record first, and replays only when it has none", async () => {
    const { source, context } = await pinnedSource();
    const answered: ClientEvidence = {
      connection: { ok: true },
      observedNames: ["segment.json"],
      files: {
        "segment.json": { name: "segment.json", status: "ok", json: [] },
      },
    };
    const replay = vi.fn(() => ({ source, context }));
    const talking = createAptyFiles({
      clientFiles: async () => answered,
      replay,
    });
    expect(await talking.files({ tabId: 1 }, "ext", ["segment.json"])).toBe(
      answered,
    );
    expect(replay).not.toHaveBeenCalled();

    const cdn = vi.fn();
    const quiet = createAptyFiles({
      clientFiles: async () => silent,
      replay,
      cdn,
    });
    const evidence = await quiet.files({ tabId: 1 }, "ext", ["segment.json"]);
    expect(evidence).toMatchObject({ fromCdn: true, fromReplay: true });
    expect(cdn).not.toHaveBeenCalled();
  });

  it("serves the case run's later read from the cache: one request per file, content-config.json included (WP17 C-5)", async () => {
    const { source, context, host } = await pinnedSource();
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context }),
    });
    host.requested.length = 0;
    // The check pack's read stamps its files from content-config.json, then the case run names it.
    await apty.files({ tabId: 1 }, undefined, [
      "workflow.json",
      "segment.json",
    ]);
    const later = await apty.files(
      { tabId: 1 },
      undefined,
      ["content-config.json", "workflow.json"],
      { fresh: false },
    );
    expect(later.files["workflow.json"]?.status).toBe("ok");
    const perFile: Record<string, number> = {};
    for (const path of host.requested) perFile[path] = (perFile[path] ?? 0) + 1;
    expect(perFile).toEqual({
      [`${CDN}/tenant-${TENANT}/content-config.json`]: 1,
      [`${ENV_PATH}/workflow.json`]: 1,
      [`${ENV_PATH}/segment.json`]: 1,
    });
  });
});

describe("with Settings' content file reads off", () => {
  it("a pinned case's files are not requested, and the switch is the reason", async () => {
    const { source, context, host } = await pinnedSource();
    host.requested.length = 0;
    const apty = createAptyFiles({
      clientRecord: async () => "off",
      cdnFallback: async () => false,
      replay: () => ({ source, context }),
    });
    const read = await apty.files({ tabId: 1 }, undefined, ["workflow.json"]);
    expect(read.connection).toMatchObject({
      ok: false,
      message: expect.stringContaining("turned off in Settings"),
    });
    expect(host.requested).toEqual([]);
  });

  it("the case's own source requests nothing, so neither the page's user nor named IDs read a file", async () => {
    const host = contentHost();
    vi.stubGlobal("fetch", host.fetchImpl);
    try {
      setReplaySourceFactoryForTests((deps) => createReplaySource(deps));
      const { source } = caseReplay("reads-off");
      const ids = { tenantId: TENANT, applicationId: APP, contentURL: CDN };
      const named = await source.resolveContext({ ...ids, environmentId: ENV });
      if (!named.ok) throw new Error(named.detail);
      host.requested.length = 0;

      settings.value = { ...settings.value, aptyCdnFallback: false };
      expect(await source.resolveContext(ids)).toMatchObject({ ok: false });
      expect(
        await source.fetchFile(named.context, "app-data.json"),
      ).toMatchObject({ ok: false, failure: "reads_off" });
      expect(host.requested).toEqual([]);

      settings.value = { ...settings.value, aptyCdnFallback: true };
      await source.fetchFile(named.context, "app-data.json");
      expect(host.requested).toContain(
        `${CDN}/tenant-${TENANT}/app-${APP}/app-data.json`,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a pinned 4.x context", () => {
  it("is judged by the 4.x packs, not taken for 5.x because the Agent fetched it", async () => {
    const source = createReplaySource({
      fetchImpl: (async () =>
        new Response("[]", { status: 200 })) as unknown as typeof fetch,
      policyOrigins: async () => ["https://content.apty.io"],
    });
    const resolved = await source.resolveContext({
      version: "4.x",
      tenantId: "k",
      applicationId: "7",
      environmentId: "1",
    });
    if (!resolved.ok) throw new Error(resolved.detail);
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context: resolved.context }),
    });
    const evidence = await apty.files({ tabId: 1 }, undefined, ["flow.json"]);
    expect(evidence.replayVersion).toBe("4.x");
    expect(playerVersionOf(evidence)).toBe("4.x");
  });
});

describe("the case registry", () => {
  const context: AptyContentContext = {
    version: "5.x",
    contentURL: CDN,
    tenantId: TENANT,
    applicationId: APP,
    environmentId: ENV,
    idsFrom: { tenant: "given", environment: "given" },
  };

  it("tells a case's watchers of each file read, until they stop (WP7)", async () => {
    const result = {
      ok: false as const,
      failure: "not_published" as const,
      detail: "404",
      path: "x",
    };
    setReplaySourceFactoryForTests((deps) => ({
      ...createReplaySource(deps),
      fetchFile: vi.fn(async () => result),
    }));
    const events: unknown[] = [];
    const stop = watchCaseFetches("case-w", (event) => events.push(event));
    const other = vi.fn();
    watchCaseFetches("case-other", other);
    await caseReplay("case-w").source.fetchFile(context, "workflow.json");
    stop();
    await caseReplay("case-w").source.fetchFile(context, "rule.json");

    expect(events).toEqual([
      { phase: "start", file: "workflow.json" },
      { phase: "done", file: "workflow.json", result },
    ]);
    expect(other).not.toHaveBeenCalled();
  });

  it("gives no Load row for a file this version's player never requests", async () => {
    const fetchFile = vi.fn(async () => ({
      ok: false as const,
      failure: "unknown_file" as const,
      detail: "segment.json is not a file the Apty 4.x player requests.",
    }));
    setReplaySourceFactoryForTests((deps) => ({
      ...createReplaySource(deps),
      fetchFile,
    }));
    const events: unknown[] = [];
    const stop = watchCaseFetches("case-4x", (event) => events.push(event));
    await caseReplay("case-4x").source.fetchFile(
      { ...context, version: "4.x" },
      "segment.json",
    );
    stop();

    expect(fetchFile).toHaveBeenCalledOnce();
    expect(events).toEqual([]);
  });

  it("pins a context per case and forgets it with the case's cache", () => {
    const clear = vi.fn();
    setReplaySourceFactoryForTests((deps) => ({
      ...createReplaySource(deps),
      clear,
    }));
    pinContext("case-1", context);
    expect(pinnedContext("case-1")).toBe(context);
    expect(pinnedContext("case-2")).toBeUndefined();
    expect(caseReplay("case-1").source).toBe(caseReplay("case-1").source);
    forgetCase("case-1");
    expect(pinnedContext("case-1")).toBeUndefined();
    expect(clear).toHaveBeenCalledOnce();
  });

  it("aborts the case's signal when the case is forgotten, and gives a new case a live one (D-2)", () => {
    setReplaySourceFactoryForTests((deps) => createReplaySource(deps));
    const signal = caseSignal("case-close");
    expect(caseSignal("case-close")).toBe(signal);
    expect(signal.aborted).toBe(false);
    forgetCase("case-close");
    expect(signal.aborted).toBe(true);
    expect(caseSignal("case-close").aborted).toBe(false);
  });

  it("keeps at most twenty open cases, forgetting the oldest", () => {
    setReplaySourceFactoryForTests((deps) => createReplaySource(deps));
    pinContext("first", context);
    for (let i = 0; i < 20; i++) caseReplay(`case-${i}`);
    expect(pinnedContext("first")).toBeUndefined();
    pinContext("case-19", context);
    expect(pinnedContext("case-19")).toBe(context);
  });
});
