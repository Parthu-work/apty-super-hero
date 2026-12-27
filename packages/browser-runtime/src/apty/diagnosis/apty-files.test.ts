import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "agent" },
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: settings.value })),
    },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
};

import { setOrgPolicySource } from "../../runtime/org-policy";
import { resetRedactionModeForTests } from "../../runtime/redaction-mode";
import type { CdnResourceSource } from "../apty-cdn-source";
import { policyClientRecord } from "../client-record";
import { createAptyFiles } from "./apty-files";
import { createDaptyTrace } from "./dapty-evidence";
import { playerVersionOf } from "./pack-kit";
import type { ClientEvidence } from "./types";

const WORKFLOWS =
  "https://client.apty.example/tenant-t/app-a/env-e/workflow.json";

const answered: ClientEvidence = {
  connection: { ok: true },
  observedNames: ["workflow.json", "flow.json"],
  files: {
    "workflow.json": { name: "workflow.json", status: "ok", json: [] },
    "flow.json": { name: "flow.json", status: "ok", json: [] },
  },
};
/** A connected Client whose content script does not run on the tab's site. */
const answeredEmpty: ClientEvidence = {
  connection: { ok: true },
  observedNames: [],
  files: {
    "workflow.json": { name: "workflow.json", status: "not_observed" },
  },
};
const silent: ClientEvidence = {
  connection: { ok: false, failure: "no_receiver", message: "no Client" },
  observedNames: [],
  files: {},
};

function cdnWith(json: unknown): CdnResourceSource {
  return {
    listResources: async () => ({
      ok: true,
      resources: [
        {
          requestId: "w",
          url: WORKFLOWS,
          method: "GET",
          status: 200,
          timestamp: 1,
          hasBody: true,
        },
      ],
    }),
    getResourceBody: async () => ({
      found: true,
      body: JSON.stringify(json),
      base64Encoded: false,
    }),
    probe: async () => ({ ok: false, reason: "no-apty" }),
    storedChat: async () => "not-requested",
    fetchForApplication: async () => undefined,
  };
}

beforeEach(() => {
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("createAptyFiles", () => {
  it("keeps the Client's files when it answers, and never reads the CDN", async () => {
    const cdn = vi.fn(() => cdnWith([]));
    const apty = createAptyFiles({ clientFiles: async () => answered, cdn });

    expect(await apty.files({ tabId: 1 }, "ext", ["workflow.json"])).toBe(
      answered,
    );
    expect(cdn).not.toHaveBeenCalled();
  });

  it("reads the named files from the CDN when the Client does not answer, once per file set", async () => {
    const cdn = vi.fn(() => cdnWith([{ name: "Export" }]));
    const apty = createAptyFiles({ clientFiles: async () => silent, cdn });

    const first = await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);
    await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);
    await apty.files({ tabId: 1 }, "ext", ["workflow-0c05.json"]);

    expect(first.fromCdn).toBe(true);
    expect(first.files["workflow.json"]?.status).toBe("ok");
    expect(cdn).toHaveBeenCalledTimes(2);
    expect(cdn).toHaveBeenLastCalledWith(1, ["workflow-0c05.json"], {
      storedChats: false,
    });
  });

  it("asks the Client the page shows only when it answers the ping", async () => {
    const clientFiles = vi.fn(async () => silent);
    const quiet = createAptyFiles({
      clientFiles,
      detectClient: async () => "p".repeat(32),
      clientAnswers: async () => false,
    });
    const talking = createAptyFiles({
      clientFiles,
      detectClient: async () => "q".repeat(32),
      clientAnswers: async () => true,
    });

    await quiet.files({ tabId: 1 }, undefined, ["rule.json"]);
    await talking.files({ tabId: 1 }, undefined, ["rule.json"]);

    expect(clientFiles).toHaveBeenNthCalledWith(1, undefined, ["rule.json"]);
    expect(clientFiles).toHaveBeenNthCalledWith(2, "q".repeat(32), [
      "rule.json",
    ]);
  });

  it("keeps the Client's reason and adds that the CDN could not be read either", async () => {
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      cdn: () => ({
        ...cdnWith([]),
        listResources: async () => ({
          ok: false,
          resources: [],
          failure: "no_receiver" as const,
        }),
      }),
    });

    const read = await apty.files({ tabId: 1 }, undefined, ["rule.json"]);

    expect(read.connection).toMatchObject({
      ok: false,
      failure: "no_receiver",
    });
    expect(read.connection.ok || read.connection.message).toMatch(
      /^no Client Apty's content CDN could not be read either/,
    );
  });

  it("with the content CDN setting off, never reads the CDN and keeps the Client's own reason", async () => {
    const cdn = vi.fn(() => cdnWith([{ name: "Export" }]));
    const cdnFallback = vi.fn(async () => false);
    const clientAnswers = vi.fn(async () => false);
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      detectClient: async () => "p".repeat(32),
      clientAnswers,
      cdn,
      cdnFallback,
    });

    const read = await apty.files({ tabId: 1 }, undefined, ["rule.json"]);

    expect(read).toBe(silent);
    expect(cdn).not.toHaveBeenCalled();
    expect(clientAnswers).toHaveBeenCalledWith("p".repeat(32));
    expect(await apty.cdnFor(1, ["rule.json"])).toBeUndefined();
  });

  it("reads again for Re-check inside the reuse window, and the reads after it share that read (D-3)", async () => {
    const cdn = vi.fn(() => cdnWith([{ name: "Export" }]));
    const apty = createAptyFiles({ clientFiles: async () => silent, cdn });

    await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);
    await apty.files({ tabId: 1 }, "ext", ["workflow.json"], { fresh: true });
    await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);

    expect(cdn).toHaveBeenCalledTimes(2);
    expect(cdn).toHaveBeenNthCalledWith(1, 1, ["workflow.json"], {
      storedChats: false,
    });
    expect(cdn).toHaveBeenNthCalledWith(2, 1, ["workflow.json"], {
      storedChats: false,
      fresh: true,
    });
  });

  it("reads the setting each time, so turning it back on takes effect without a reload", async () => {
    let on = false;
    const cdn = vi.fn(() => cdnWith([{ name: "Export" }]));
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      cdn,
      cdnFallback: async () => on,
    });

    await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);
    on = true;
    const read = await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);

    expect(read.fromCdn).toBe(true);
    expect(cdn).toHaveBeenCalledTimes(1);
  });

  it("reads the CDN when the connected Client has no record of the named files for this tab", async () => {
    const cdn = vi.fn(() => cdnWith([{ name: "Export" }]));
    const apty = createAptyFiles({
      clientFiles: async () => answeredEmpty,
      cdn,
    });

    const read = await apty.files({ tabId: 3 }, "ext", ["workflow.json"]);

    expect(cdn).toHaveBeenCalledWith(3, ["workflow.json"], {
      storedChats: false,
    });
    expect(read.fromCdn).toBe(true);
    expect(read.files["workflow.json"]?.status).toBe("ok");
  });

  it("keeps the empty Client's answer when the CDN has nothing either", async () => {
    const apty = createAptyFiles({
      clientFiles: async () => answeredEmpty,
      cdn: () => ({
        ...cdnWith([]),
        listResources: async () => ({ ok: true, resources: [] }),
      }),
    });

    expect(await apty.files({ tabId: 3 }, "ext", ["workflow.json"])).toBe(
      answeredEmpty,
    );
  });

  it("does not read the 5.x-only CDN when the Client's record shows a 4.x tenant", async () => {
    const cdn = vi.fn(() => cdnWith([]));
    const fourX: ClientEvidence = {
      ...answeredEmpty,
      observedNames: ["flow.json", "app-urls.json"],
    };
    const apty = createAptyFiles({ clientFiles: async () => fourX, cdn });

    expect(await apty.files({ tabId: 3 }, "ext", ["workflow.json"])).toBe(
      fourX,
    );
    expect(cdn).not.toHaveBeenCalled();
  });

  it("reads only the Client without a tab", async () => {
    const cdn = vi.fn(() => cdnWith([]));
    const apty = createAptyFiles({ clientFiles: async () => silent, cdn });

    expect(await apty.files({}, "ext", ["rule.json"])).toBe(silent);
    expect(cdn).not.toHaveBeenCalled();
  });
});

describe("the Client record setting (SE flow WP3)", () => {
  const listFails = (error: string): CdnResourceSource => ({
    ...cdnWith([]),
    listResources: async () => ({
      ok: false,
      resources: [],
      failure: "no_receiver",
      error,
    }),
  });

  it("off: reads Apty's files itself and never finds, pings or asks the Client", async () => {
    const clientFiles = vi.fn(async () => answered);
    const detectClient = vi.fn(async () => "p".repeat(32));
    const clientAnswers = vi.fn(async () => true);
    const cdn = vi.fn(() => cdnWith([]));
    const trace = createDaptyTrace();
    const apty = createAptyFiles({
      clientRecord: async () => "off",
      clientFiles,
      detectClient,
      clientAnswers,
      cdn,
    });

    const evidence = await apty.files({ tabId: 1 }, "ext", ["workflow.json"], {
      trace,
    });

    expect(evidence.fromCdn).toBe(true);
    expect(evidence.files["workflow.json"]?.status).toBe("empty");
    expect(clientFiles).not.toHaveBeenCalled();
    expect(detectClient).not.toHaveBeenCalled();
    expect(clientAnswers).not.toHaveBeenCalled();
    expect(trace.clientPing).toBe("record-off");
    expect(trace.filesConnection).toBeUndefined();
  });

  it("optional: asks the Client first and keeps its answer", async () => {
    const cdn = vi.fn(() => cdnWith([]));
    const apty = createAptyFiles({
      clientRecord: async () => "optional",
      clientFiles: async () => answered,
      cdn,
    });

    expect(await apty.files({ tabId: 1 }, "ext", ["workflow.json"])).toBe(
      answered,
    );
    expect(cdn).not.toHaveBeenCalled();
  });

  it("off: says in the SE's terms why the files were not read", async () => {
    const failureOf = async (
      runContext: unknown,
      readers: Parameters<typeof createAptyFiles>[0],
    ) =>
      (
        await createAptyFiles({
          clientRecord: async () => "off",
          ...readers,
        }).files(runContext, undefined, ["workflow.json"])
      ).connection;

    expect(await failureOf({}, { cdn: () => cdnWith([]) })).toMatchObject({
      ok: false,
      failure: "no_tab",
    });
    for (const [reason, failure, says] of [
      ["restricted-page", "page_restricted", "Open the application's page"],
      ["page-blocked", "page_blocked", "policy keeps extensions off"],
      ["page-error", "page_error", "the site itself did not load"],
      ["not-readable", "page_unreadable", "site access"],
      ["tab-closed", "no_tab", "is closed. Open it and ask again"],
    ] as const) {
      expect(
        await failureOf({ tabId: 1 }, { cdn: () => listFails(reason) }),
      ).toMatchObject({
        ok: false,
        failure,
        message: expect.stringContaining(says),
      });
    }
    expect(
      await failureOf({ tabId: 1 }, { cdn: () => listFails("no-apty") }),
    ).toMatchObject({ ok: false, failure: "no_apty_on_page" });
    expect(
      await failureOf(
        { tabId: 1 },
        { cdn: () => listFails("host-not-allowed") },
      ),
    ).toMatchObject({ ok: false, failure: "content_host_not_allowed" });
    expect(
      await failureOf({ tabId: 1 }, { cdn: () => listFails("timeout") }),
    ).toMatchObject({ ok: false, failure: "apty_files_unread" });
    expect(
      await failureOf(
        { tabId: 1 },
        { cdn: () => cdnWith([]), cdnFallback: async () => false },
      ),
    ).toMatchObject({
      ok: false,
      failure: "apty_files_unread",
      message: expect.stringContaining("turned off"),
    });
  });

  it("off: names a page no environment's URL matches, as the widget check's WNV-02 does (owner C14)", async () => {
    const { connection } = await createAptyFiles({
      clientRecord: async () => "off",
      cdn: () => listFails("no_environment_match"),
    }).files({ tabId: 1 }, undefined, ["workflow.json"]);
    expect(connection).toMatchObject({
      ok: false,
      failure: "apty_files_unread",
      message: expect.stringMatching(
        /^no environment's URL pattern in app-urls\.json matches this page, so nothing from Apty loads here\./,
      ),
    });
  });

  it("off: keeps the version the page shows when the files cannot be read", async () => {
    const evidence = await createAptyFiles({
      clientRecord: async () => "off",
      cdn: () => ({
        ...listFails("timeout"),
        probe: async () => ({
          ok: true,
          config: {
            version: "5.x",
            mode: "extension",
            contentURL: "https://content.apty.ai",
            tenantId: "t",
            pageUrl: "https://crm.example.com/",
          },
        }),
      }),
    }).files({ tabId: 1 }, undefined, ["workflow.json"]);

    expect(evidence.pageVersion).toBe("5.x");
    expect(playerVersionOf(evidence)).toBe("5.x");
  });

  it("counts a setting that cannot be read as off", async () => {
    const clientFiles = vi.fn(async () => answered);
    await createAptyFiles({
      clientRecord: async () => {
        throw new Error("policy unreadable");
      },
      clientFiles,
      cdn: () => cdnWith([]),
    }).files({ tabId: 1 }, "ext", ["workflow.json"]);

    expect(clientFiles).not.toHaveBeenCalled();
  });

  it("is off by default, unless the organization policy says optional", async () => {
    setOrgPolicySource({ read: async () => ({}), watch: () => () => {} });
    expect(await policyClientRecord()).toBe("off");
    setOrgPolicySource({
      read: async () => ({ aptyClientRecord: "optional" }),
      watch: () => () => {},
    });
    expect(await policyClientRecord()).toBe("optional");
  });
});

describe("the page's network capture (KB-RAG K15)", () => {
  const FLOWS = "https://cdn.apty.example/tenant-t/app-a/env-e/flow.json";
  const captured = () => ({
    resources: [
      {
        requestId: "p1",
        url: FLOWS,
        method: "GET",
        status: 200,
        timestamp: 1,
        hasBody: true,
      },
    ],
    bodies: new Map([["p1", JSON.stringify([{ id: 1, name: { 1: "x" } }])]]),
  });

  it("reads the files from the tab's capture when the Client does not answer, before the CDN, and says so", async () => {
    const cdn = vi.fn(() => cdnWith([]));
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      capture: (tab) => (tab === 7 ? captured() : undefined),
      cdn,
    });
    const evidence = await apty.files({ tabId: 7 }, undefined, ["flow.json"]);
    expect(evidence.fromCapture).toBe(true);
    expect(evidence.files["flow.json"]).toMatchObject({ status: "ok" });
    expect(cdn).not.toHaveBeenCalled();
  });

  it("goes on to the CDN when the capture holds no Apty call, and keeps the Client's files when it answers", async () => {
    const empty = createAptyFiles({
      clientFiles: async () => silent,
      capture: () => ({ resources: [], bodies: new Map() }),
      cdn: () => cdnWith([]),
    });
    const evidence = await empty.files({ tabId: 7 }, undefined, [
      "workflow.json",
    ]);
    expect(evidence.fromCapture).toBeUndefined();
    expect(evidence.fromCdn).toBe(true);
    const client = createAptyFiles({
      clientFiles: async () => answered,
      capture: () => captured(),
    });
    expect(await client.files({ tabId: 7 }, "ext", ["flow.json"])).toBe(
      answered,
    );
  });
});

describe("the 5.x player's release on the evidence (WP17 C-1)", () => {
  const fiveX: ClientEvidence = {
    connection: { ok: true },
    observedNames: ["workflow.json", "app-data.json"],
    files: {
      "workflow.json": { name: "workflow.json", status: "ok", json: [] },
    },
  };
  const fourX: ClientEvidence = {
    connection: { ok: true },
    observedNames: ["flow.json", "segments.json"],
    files: { "flow.json": { name: "flow.json", status: "ok", json: [] } },
  };

  it("stamps the release the case or the page gives on the files, whatever their source", async () => {
    const playerRelease = vi.fn(async () => "5.2.4");
    const apty = createAptyFiles({
      clientFiles: async () => fiveX,
      playerRelease,
    });
    expect(
      await apty.files({ tabId: 1 }, "ext", ["workflow.json"]),
    ).toMatchObject({ playerRelease: "5.2.4" });
    expect(playerRelease).toHaveBeenCalledWith({ tabId: 1 });
  });

  it("asks nothing for 4.x files, a failed read, or when no release is known", async () => {
    const playerRelease = vi.fn(async () => "5.2.4");
    const four = createAptyFiles({
      clientFiles: async () => fourX,
      playerRelease,
    });
    expect(
      (await four.files({ tabId: 1 }, "ext", ["flow.json"])).playerRelease,
    ).toBeUndefined();
    const failed = createAptyFiles({
      clientFiles: async () => silent,
      playerRelease,
    });
    expect(
      (await failed.files({ tabId: 1 }, "ext", ["workflow.json"]))
        .playerRelease,
    ).toBeUndefined();
    expect(playerRelease).not.toHaveBeenCalled();
    const none = createAptyFiles({
      clientFiles: async () => fiveX,
      playerRelease: async () => undefined,
    });
    expect(await none.files({ tabId: 1 }, "ext", ["workflow.json"])).toBe(
      fiveX,
    );
  });
});

describe("the release a pinned replay context carries (WP2 review)", () => {
  it("puts it on the replayed evidence without asking the page", async () => {
    const playerRelease = vi.fn(async () => "9.9.9");
    const context = {
      version: "5.x" as const,
      contentURL: "https://content.apty.ai",
      tenantId: "0f000000-0000-7000-8000-000000000000",
      applicationId: "0a000000-0000-7000-8000-000000000001",
      environmentId: "0e000000-0000-7000-8000-000000000002",
      idsFrom: { tenant: "given" as const, environment: "given" as const },
      playerRelease: { release: "5.2.3", from: "given" as const },
    };
    const source = {
      resolveContext: vi.fn(),
      listFiles: vi.fn(() => []),
      fetchFile: vi.fn(async () => ({
        ok: true as const,
        file: "workflow.json",
        path: "x/workflow.json",
        httpStatus: 200,
        text: "[]",
        json: [],
        fetchedAt: 1,
        fromCache: false,
      })),
      clear: vi.fn(),
    };
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context }),
      playerRelease,
    });
    expect(
      await apty.files({ tabId: 1 }, undefined, ["workflow.json"]),
    ).toMatchObject({ fromReplay: true, playerRelease: "5.2.3" });
    expect(playerRelease).not.toHaveBeenCalled();
  });
});

describe("a case pinned with all three IDs (WP15)", () => {
  const context = {
    version: "5.x" as const,
    contentURL: "https://content.apty.ai",
    tenantId: "0f000000-0000-7000-8000-000000000000",
    applicationId: "0a000000-0000-7000-8000-000000000001",
    environmentId: "0e000000-0000-7000-8000-000000000002",
    idsFrom: { tenant: "given" as const, environment: "given" as const },
  };
  const pinnedReads = (idsGiven: boolean) => {
    const fetchFile = vi.fn(async (_context: unknown, file: string) => ({
      ok: true as const,
      file,
      path: `x/${file}`,
      httpStatus: 200,
      text: '[{"id":"x"}]',
      json: [{ id: "x" }],
      fetchedAt: 1,
      fromCache: false,
    }));
    const source = {
      resolveContext: vi.fn(),
      listFiles: vi.fn(() => []),
      fetchFile,
      clear: vi.fn(),
    };
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context, ...(idsGiven ? { idsGiven } : {}) }),
    });
    return { apty, fetchFile };
  };
  const NAMES = ["app-urls.json", "workflow.json"];

  it("does not ask for app-urls.json, and says which IDs the checks use", async () => {
    const { apty, fetchFile } = pinnedReads(true);
    const read = await apty.files({ tabId: 1 }, undefined, NAMES);
    expect(fetchFile.mock.calls.map(([, file]) => file)).not.toContain(
      "app-urls.json",
    );
    expect(read.files["workflow.json"]?.status).toBe("ok");
    expect(read.idsGiven).toEqual({
      applicationId: context.applicationId,
      environmentId: context.environmentId,
    });
  });

  it("still asks for it when the context was pinned from fewer IDs", async () => {
    const { apty, fetchFile } = pinnedReads(false);
    const read = await apty.files({ tabId: 1 }, undefined, NAMES);
    expect(fetchFile.mock.calls.map(([, file]) => file)).toContain(
      "app-urls.json",
    );
    expect(read.idsGiven).toBeUndefined();
  });
});

describe("another application's list (A-10, A-10b)", () => {
  const context = {
    version: "5.x" as const,
    contentURL: "https://content.apty.ai",
    tenantId: "0f000000-0000-7000-8000-000000000000",
    applicationId: "0a000000-0000-7000-8000-000000000001",
    environmentId: "0e000000-0000-7000-8000-000000000002",
    idsFrom: { tenant: "page" as const, environment: "url-match" as const },
  };
  const listed = (json: unknown) => ({
    ok: true as const,
    file: "workflow.json",
    path: "x/workflow.json",
    httpStatus: 200,
    text: "[]",
    json,
    fetchedAt: 1,
    fromCache: false,
  });

  it("reads it through the case's pinned replay with the other application's IDs", async () => {
    const fetchFile = vi.fn(async () => listed([{ name: "Take a tour" }]));
    const source = {
      resolveContext: vi.fn(),
      listFiles: vi.fn(() => []),
      fetchFile,
      clear: vi.fn(),
    };
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context }),
    });
    await apty.files({ tabId: 1 }, undefined, ["workflow.json"]);
    fetchFile.mockClear();
    expect(
      await apty.otherApplicationList(
        { tabId: 1 },
        "app-y",
        "env-y",
        "workflow.json",
      ),
    ).toEqual([{ name: "Take a tour" }]);
    expect(fetchFile).toHaveBeenCalledTimes(1);
    expect(fetchFile).toHaveBeenCalledWith(
      { ...context, applicationId: "app-y", environmentId: "env-y" },
      "workflow.json",
      {},
      { fresh: false },
    );
  });

  it("reads a first pass through the pinned replay reusing what the case read in the last 15 s; Re-check asks again", async () => {
    const fetchFile = vi.fn(async () => listed([]));
    const source = {
      resolveContext: vi.fn(),
      listFiles: vi.fn(() => []),
      fetchFile,
      clear: vi.fn(),
    };
    const apty = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({ source, context, idsGiven: true }),
    });
    await apty.files({ tabId: 1 }, undefined, ["app-data.json"]);
    expect(fetchFile).toHaveBeenLastCalledWith(
      context,
      "app-data.json",
      {},
      { fresh: true, reuseWithinMs: 15_000 },
    );
    await apty.files({ tabId: 1 }, undefined, ["app-data.json"], {
      fresh: true,
    });
    expect(fetchFile).toHaveBeenLastCalledWith(
      context,
      "app-data.json",
      {},
      { fresh: true },
    );
  });

  it("reads it through the CDN source the files came from when the case is not pinned (A-10b)", async () => {
    const fetchForApplication = vi.fn(async () =>
      listed([{ name: "Take a tour" }]),
    );
    const cdn = vi.fn(() => ({
      ...cdnWith([{ name: "Other" }]),
      fetchForApplication,
    }));
    const apty = createAptyFiles({ clientFiles: async () => silent, cdn });
    await apty.files({ tabId: 1 }, undefined, ["workflow.json"]);
    expect(
      await apty.otherApplicationList(
        { tabId: 1 },
        "app-y",
        "env-y",
        "workflow.json",
      ),
    ).toEqual([{ name: "Take a tour" }]);
    expect(fetchForApplication).toHaveBeenCalledTimes(1);
    expect(fetchForApplication).toHaveBeenCalledWith(
      { applicationId: "app-y", environmentId: "env-y" },
      "workflow.json",
    );
  });

  it("reads nothing when the files came from the Client's record, or none were read", async () => {
    const fetchForApplication = vi.fn(async () => listed([]));
    const cdn = vi.fn(() => ({ ...cdnWith([]), fetchForApplication }));
    const apty = createAptyFiles({ clientFiles: async () => answered, cdn });
    expect(
      await apty.otherApplicationList({ tabId: 1 }, "a", "e", "workflow.json"),
    ).toBeUndefined();
    await apty.files({ tabId: 1 }, "ext", ["workflow.json"]);
    expect(
      await apty.otherApplicationList({ tabId: 1 }, "a", "e", "workflow.json"),
    ).toBeUndefined();
    expect(fetchForApplication).not.toHaveBeenCalled();
  });

  it("is undefined when the file is not read", async () => {
    const failing = createAptyFiles({
      clientFiles: async () => silent,
      replay: () => ({
        source: {
          resolveContext: vi.fn(),
          listFiles: vi.fn(() => []),
          fetchFile: vi.fn(async () => ({
            ok: false as const,
            file: "workflow.json",
            failure: "not_published" as const,
            detail: "x",
          })),
          clear: vi.fn(),
        },
        context,
      }),
    });
    await failing.files({ tabId: 1 }, undefined, ["workflow.json"]);
    expect(
      await failing.otherApplicationList(
        { tabId: 1 },
        "a",
        "e",
        "workflow.json",
      ),
    ).toBeUndefined();
  });
});
