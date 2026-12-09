import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "agent", onMessage: { addListener() {} } },
  storage: {
    local: { get: vi.fn(async (key: string) => ({ [key]: settings.value })) },
    session: { get: async () => ({}), set: async () => {} },
    onChanged: { addListener() {} },
  },
  tabs: { onRemoved: { addListener() {} } },
};

import { noteSaid } from "../apty/case-run/said-ids";
import appUrls from "../apty/diagnosis/fixtures/content-5x/app-urls.json";
import { queryEvidenceJson } from "../apty/evidence-json-query";
import {
  forgetCase,
  pinContext,
  pinnedContext,
  pinnedFromIds,
  pinnedPlayerRelease,
  setReplaySourceFactoryForTests,
} from "../apty/replay/case-replay";
import { createReplaySource } from "../apty/replay/content-source";
import { resetRedactionModeForTests } from "../runtime/redaction-mode";
import {
  fetchAptyFileTool,
  listAptyFilesTool,
  resolveAptyContextTool,
} from "./apty-content";

const CDN = "https://content.apty.ai";
const T = `${CDN}/tenant-0f000000-0000-7000-8000-000000000000`;
const E = `${T}/app-0a000000-0000-7000-8000-000000000001/env-0e000000-0000-7000-8000-000000000002`;
const SEGMENTS = [
  { id: "g1", isActive: true, name: "Sales team" },
  { id: "g2", isActive: false, name: "Old" },
];
const files: Record<string, unknown> = {
  [`${T}/content-config.json`]: {
    latest: 1,
    "app-0a000000-0000-7000-8000-000000000001": {
      "env-0e000000-0000-7000-8000-000000000002": { "segment.json": 2 },
    },
  },
  [`${E}/segment.json`]: SEGMENTS,
};
const requested: string[] = [];

type Invocable = { invoke: (ctx: unknown, input: string) => Promise<unknown> };
const call = async (tool: unknown, args: object, conversationId = "case-1") =>
  (await (tool as Invocable).invoke(
    { context: { conversationId, tabId: 3 } },
    JSON.stringify(args),
  )) as Record<string, unknown>;

beforeEach(() => {
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
  requested.length = 0;
  setReplaySourceFactoryForTests((deps) =>
    createReplaySource({
      ...deps,
      page: {
        probe: async () => ({ ok: false, reason: "no-apty" }),
        userValue: async () => undefined,
      },
      policyOrigins: async () => [CDN],
      fetchImpl: (async (input: RequestInfo | URL) => {
        const path = String(input).replace(/\?.*$/, "");
        requested.push(path);
        return path in files
          ? new Response(JSON.stringify(files[path]), { status: 200 })
          : new Response("{}", { status: 404 });
      }) as unknown as typeof fetch,
    }),
  );
  forgetCase("case-1");
});

const IDS = {
  tenantId: "0f000000-0000-7000-8000-000000000000",
  applicationId: "0a000000-0000-7000-8000-000000000001",
  environmentId: "0e000000-0000-7000-8000-000000000002",
};

describe("resolve_apty_context", () => {
  it("pins the IDs the SE gave for the case, and shows the host only as an origin", async () => {
    const result = await call(resolveAptyContextTool, IDS);
    expect(result).toMatchObject({
      ok: true,
      pinned: true,
      tenantId: "0f000000-0000-7000-8000-000000000000",
      applicationId: "0a000000-0000-7000-8000-000000000001",
      environmentId: "0e000000-0000-7000-8000-000000000002",
      contentHost: CDN,
      idsFrom: { tenant: "given", environment: "given" },
    });
    expect(pinnedContext("case-1")?.environmentId).toBe(
      "0e000000-0000-7000-8000-000000000002",
    );
    expect(pinnedContext("case-2")).toBeUndefined();
  });

  it("marks the case as pinned from all three IDs only when all three are given (WP15)", async () => {
    await call(resolveAptyContextTool, IDS);
    expect(pinnedFromIds("case-1")).toBe(true);

    files[`${T}/app-urls.json`] = appUrls;
    try {
      await call(resolveAptyContextTool, {
        tenantId: IDS.tenantId,
        environmentId: IDS.environmentId,
      });
    } finally {
      delete files[`${T}/app-urls.json`];
    }
    expect(pinnedContext("case-1")?.applicationId).toBe(IDS.applicationId);
    expect(pinnedFromIds("case-1")).toBe(false);
  });

  it("cannot point the Agent at a host the policy does not name", async () => {
    const result = await call(resolveAptyContextTool, {
      ...IDS,
      contentOrigin: "https://attacker.example",
    });
    expect(result).toMatchObject({ ok: false, failure: "host_not_allowed" });
    expect(pinnedContext("case-1")).toBeUndefined();
  });

  it("refuses an ID that is not a plain path segment before anything runs", async () => {
    await expect(
      call(resolveAptyContextTool, { ...IDS, environmentId: "e1/../../x" }),
    ).resolves.not.toMatchObject({ ok: true });
    expect(requested).toEqual([]);
  });
});

describe("an ID the SE never gave (hand test 2026-12-08)", () => {
  it("is refused and pins nothing; the IDs the SE typed are used", async () => {
    noteSaid("case-1", "why is the tooltip missing on this page?");
    const invented = await call(resolveAptyContextTool, IDS);
    expect(invented).toMatchObject({ ok: false, failure: "id_not_given" });
    expect(String(invented.detail)).toContain("applicationId");
    expect(pinnedContext("case-1")).toBeUndefined();
    expect(requested).toEqual([]);

    noteSaid(
      "case-1",
      `tenant ${IDS.tenantId}, app ${IDS.applicationId} and env ${IDS.environmentId}`,
    );
    expect(await call(resolveAptyContextTool, IDS)).toMatchObject({
      ok: true,
      pinned: true,
    });
  });

  it("is accepted from a content file's URL the SE pasted, with that URL as the host (A-29)", async () => {
    const pasted =
      "https://client.app.apty.io/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1791448739425&token=";
    noteSaid(
      "case-1",
      `why isn't my widget showing? the player asks for ${pasted}`,
    );
    expect(
      await call(resolveAptyContextTool, {
        version: "4.x",
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
        contentOrigin: pasted,
      }),
    ).toMatchObject({
      ok: true,
      pinned: true,
      version: "4.x",
      contentHost: "https://client.app.apty.io",
    });
    expect(pinnedContext("case-1")?.contentURL).toBe(
      "https://client.app.apty.io",
    );
  });

  it("is accepted when the page gave it: an ID a call read back from the page's context", async () => {
    files[`${T}/app-urls.json`] = appUrls;
    setReplaySourceFactoryForTests((deps) =>
      createReplaySource({
        ...deps,
        page: {
          probe: async () => ({
            ok: true,
            config: {
              mode: "extension",
              contentURL: CDN,
              tenantId: IDS.tenantId,
              pageUrl: "https://uat.crm.example.com/leads/42",
            },
          }),
          userValue: async () => undefined,
        },
        policyOrigins: async () => [CDN],
        fetchImpl: (async (input: RequestInfo | URL) => {
          const path = String(input).replace(/\?.*$/, "");
          return path in files
            ? new Response(JSON.stringify(files[path]), { status: 200 })
            : new Response("{}", { status: 404 });
        }) as unknown as typeof fetch,
      }),
    );
    noteSaid("case-1", "why is the tooltip missing on this page?");
    const fromPage = await call(resolveAptyContextTool, {});
    expect(fromPage).toMatchObject({ ok: true, pinned: false, ...IDS });
    expect(await call(resolveAptyContextTool, IDS)).toMatchObject({
      ok: true,
      pinned: true,
    });
    delete files[`${T}/app-urls.json`];
  });

  it("is accepted when it is the case's pinned one (the intake card pinned it)", async () => {
    noteSaid("case-1", "why is the tooltip missing on this page?");
    pinContext("case-1", {
      version: "5.x",
      contentURL: CDN,
      ...IDS,
      idsFrom: { tenant: "given", environment: "given" },
    });
    expect(await call(resolveAptyContextTool, IDS)).toMatchObject({
      ok: true,
      pinned: true,
    });
  });
});

describe("fetch_apty_file", () => {
  it("returns a structural summary and an evidence id that get_evidence_json pages", async () => {
    await call(resolveAptyContextTool, IDS);
    const result = await call(fetchAptyFileTool, { file: "segment.json" });
    expect(result).toMatchObject({
      ok: true,
      source: "published file, fetched by the Agent",
      httpStatus: 200,
      fromCache: false,
    });
    const response = result.response as {
      evidenceId: string;
      json: { kind: string };
    };
    expect(response.json).toMatchObject({ kind: "array", itemCount: 2 });
    expect(
      queryEvidenceJson("case-1", response.evidenceId, "[1].name", 20, 0),
    ).toMatchObject({ found: true, value: "Old" });

    const again = await call(fetchAptyFileTool, { file: "segment.json" });
    expect(again.fromCache).toBe(true);
    expect(requested.filter((p) => p.endsWith("segment.json"))).toHaveLength(1);
  });

  it("returns and keeps the screen-token function only redacted, while the checks read it on the device (owner Q2)", async () => {
    const appData = `${E.replace(/\/env-[^/]+$/, "")}/app-data.json`;
    files[appData] = {
      id: "0a000000-0000-7000-8000-000000000001",
      config: { domConfig: { screenTokenFunction: "(doc) => 'screen-zq8b'" } },
    };
    try {
      await call(resolveAptyContextTool, IDS, "case-q2");
      const result = await call(
        fetchAptyFileTool,
        { file: "app-data.json" },
        "case-q2",
      );
      expect(result).toMatchObject({ ok: true, httpStatus: 200 });
      const { evidenceId } = result.response as { evidenceId: string };
      const kept = queryEvidenceJson(
        "case-q2",
        evidenceId,
        "config.domConfig.screenTokenFunction",
        200,
        0,
      );
      expect(kept).toMatchObject({ found: true });
      expect(JSON.stringify([result, kept])).not.toContain("screen-zq8");
    } finally {
      delete files[appData];
    }
  });

  it("never returns or keeps a customer script's text (A8)", async () => {
    const SECRET = "var apiToken = 'tok_live_123'; window.__ran = true;";
    setReplaySourceFactoryForTests((deps) => {
      const real = createReplaySource({
        ...deps,
        page: {
          probe: async () => ({ ok: false, reason: "no-apty" }),
          userValue: async () => undefined,
        },
        policyOrigins: async () => [CDN],
        fetchImpl: (async () =>
          new Response("{}", { status: 404 })) as unknown as typeof fetch,
      });
      return {
        ...real,
        fetchFile: async (context, file, ...rest) =>
          file === "segment-js.js"
            ? {
                ok: true,
                file,
                path: "tenant-k/app-7/env-1/segment-js.js",
                httpStatus: 200,
                text: SECRET,
                json: undefined,
                fetchedAt: 1_000,
                fromCache: false,
              }
            : real.fetchFile(context, file, ...rest),
      };
    });
    await call(resolveAptyContextTool, IDS, "case-js");
    const result = await call(
      fetchAptyFileTool,
      { file: "segment-js.js" },
      "case-js",
    );
    expect(result).toMatchObject({
      ok: true,
      response: { characters: SECRET.length, empty: false },
    });
    expect(JSON.stringify(result)).not.toContain("tok_live_123");
    expect(JSON.stringify(result)).not.toContain("evidenceId");
  });

  it("names the failure: not published, unknown file, or no context", async () => {
    expect(
      await call(fetchAptyFileTool, { file: "tooltip.json" }),
    ).toMatchObject({
      ok: false,
      failure: "no_apty",
    });
    await call(resolveAptyContextTool, IDS);
    expect(
      await call(fetchAptyFileTool, { file: "tooltip.json" }),
    ).toMatchObject({
      ok: false,
      failure: "not_published",
      httpStatus: 404,
    });
    const before = requested.length;
    expect(
      await call(fetchAptyFileTool, { file: "../../admin/users.json" }),
    ).toMatchObject({ ok: false, failure: "unknown_file" });
    expect(requested).toHaveLength(before);
  });
});

describe("list_apty_files", () => {
  it("lists the player's files and which content-config.json names", async () => {
    await call(resolveAptyContextTool, IDS);
    const result = await call(listAptyFilesTool, {});
    const rows = result.files as Array<{
      name: string;
      inContentConfig?: boolean;
    }>;
    expect(rows.find((f) => f.name === "segment.json")?.inContentConfig).toBe(
      true,
    );
    expect(rows.find((f) => f.name === "tooltip.json")?.inContentConfig).toBe(
      false,
    );
    expect(
      rows.find((f) => f.name === "workflow-{workflowId}.json"),
    ).not.toHaveProperty("inContentConfig");
  });
});

describe("the tools' inputs", () => {
  it("take no URL: only IDs, a catalogue file name and a policy-checked origin", () => {
    for (const tool of [
      resolveAptyContextTool,
      listAptyFilesTool,
      fetchAptyFileTool,
    ]) {
      const params = (tool as unknown as { parameters: { properties: object } })
        .parameters.properties;
      expect(Object.keys(params)).not.toContain("url");
    }
  });
});

describe("the player's version the SE gives (WP17 C-1)", () => {
  it("keeps it for the case, alone or with the IDs, and refuses anything that is not a release", async () => {
    expect(
      await call(resolveAptyContextTool, { ...IDS, playerVersion: "v5.2.3" }),
    ).toMatchObject({
      ok: true,
      pinned: true,
      playerRelease: { release: "5.2.3", from: "given" },
    });
    expect(
      await call(resolveAptyContextTool, { playerVersion: "5.4.0" }),
    ).toMatchObject({
      ok: true,
      pinned: true,
      playerRelease: { release: "5.4.0", from: "given" },
    });
    expect(pinnedPlayerRelease("case-1")).toBe("5.4.0");
    expect(
      await call(resolveAptyContextTool, { playerVersion: "latest" }),
    ).toMatchObject({ ok: false, failure: "ids_missing" });
    expect(pinnedPlayerRelease("case-1")).toBe("5.4.0");
  });
});
