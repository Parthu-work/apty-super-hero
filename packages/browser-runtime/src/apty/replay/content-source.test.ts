import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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
import { forgetCaseIds, withoutKnownIds } from "../case-run/known-ids";
import type {
  AptyPage,
  AptyPageConfig,
  AptyPageProbe,
} from "../probes/tab-page";
import { CATASTROPHIC, nodeRegexWorker } from "../regex/regex-test-utils";
import { createRegexRunner } from "../regex/runner";
import {
  createReplaySource,
  fileTimestamp,
  MAX_REPLAY_FILE_BYTES,
  type ReplayDeps,
} from "./content-source";

const CDN = "https://content.apty.ai";
/** A 4.x host: the policy never lends a *.apty.ai host to a 4.x case (A-6). */
const CDN_4X = "https://content.apty.io";
const OTHER = "https://other-content.example";
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const T = `${CDN}/tenant-${TENANT}`;
const E = `${T}/app-${APP}/env-${ENV}`;
const PAGE = "https://uat.crm.example.com/leads/42";

const APP_URLS = [
  {
    id: APP,
    environments: [
      { id: "prod", order: 1, urls: ["https://crm.example.com/*"] },
      { id: ENV, order: 2, urls: ["https://uat.crm.example.com/*"] },
    ],
  },
];
const TOOLTIPS = [{ id: "i1", sourceId: "s1", name: "Lead source help" }];

type Served =
  | unknown
  | Error
  | { status: number; body?: string; headers?: Record<string, string> };

function host(files: Record<string, Served>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const served = files[url.replace(/\?.*$/, "")];
      if (served === undefined) return new Response("{}", { status: 404 });
      if (served instanceof Error) throw served;
      if (
        typeof served === "object" &&
        served !== null &&
        "status" in served &&
        typeof (served as { status: unknown }).status === "number" &&
        !Array.isArray(served) &&
        "body" in served
      ) {
        const s = served as {
          status: number;
          body?: string;
          headers?: Record<string, string>;
        };
        return new Response(s.status === 304 ? null : (s.body ?? ""), {
          status: s.status,
          headers: s.headers,
        });
      }
      return new Response(
        typeof served === "string" ? served : JSON.stringify(served),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    },
  ) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const onPage = (
  probe?: Partial<AptyPageProbe & { ok: true }>["config"],
): AptyPage => ({
  probe: async () => ({
    ok: true,
    config: {
      mode: "extension",
      contentURL: CDN,
      tenantId: TENANT,
      pageUrl: PAGE,
      ...probe,
    },
  }),
  userValue: async () => undefined,
});

const noApty: AptyPage = {
  probe: async () => ({ ok: false, reason: "no-apty" }),
  userValue: async () => undefined,
};

/** One worker for the file: 4.x patterns run as RegExps only in a worker (owner decision, 2026-11-28). */
const REGEX = createRegexRunner({ spawn: nodeRegexWorker });
afterAll(() => REGEX.close());

function source(files: Record<string, Served>, deps: Partial<ReplayDeps> = {}) {
  const { fetchImpl, calls } = host(files);
  return {
    calls,
    replay: createReplaySource({
      page: onPage(),
      fetchImpl,
      now: () => 1_000,
      regex: REGEX,
      ...deps,
    }),
  };
}

async function resolved(
  replay: ReturnType<typeof createReplaySource>,
  input = {},
) {
  const result = await replay.resolveContext(input);
  if (!result.ok) throw new Error(result.detail);
  return result.context;
}

const GIVEN = { tenantId: TENANT, applicationId: APP, environmentId: ENV };

beforeEach(() => {
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("fileTimestamp (the player's getFileTimestamp)", () => {
  const config = {
    latest: 10,
    "app-urls.json": 11,
    [`app-${APP}`]: {
      latest: 20,
      "app-data.json": 21,
      [`env-${ENV}`]: { "tooltip.json": 31 },
    },
  };
  const now = () => 99;
  it.each([
    [["app-urls.json"], 11],
    [[`app-${APP}`, "app-data.json"], 21],
    [[`app-${APP}`, `env-${ENV}`, "tooltip.json"], 31],
    [[`app-${APP}`, `env-${ENV}`, "workflow.json"], 20],
    [[`app-${APP}`, "env-other", "tooltip.json"], 20],
    [["app-other", "app-data.json"], 10],
  ])("finds %j at %i", (path, expected) => {
    expect(fileTimestamp(config, path, now)).toBe(expected);
  });
  it("falls back to now with no config or no latest", () => {
    expect(fileTimestamp(undefined, ["x"], now)).toBe(99);
    expect(fileTimestamp({}, ["x"], now)).toBe(99);
  });
});

describe("resolveContext", () => {
  it("takes the tenant and host from the page and the environment from its URL", async () => {
    const { replay, calls } = source({ [`${T}/app-urls.json`]: APP_URLS });
    expect(await replay.resolveContext()).toEqual({
      ok: true,
      context: {
        version: "5.x",
        contentURL: CDN,
        tenantId: TENANT,
        applicationId: APP,
        environmentId: ENV,
        mode: "extension",
        idsFrom: { tenant: "page", environment: "url-match" },
      },
    });
    expect(calls.map((c) => c.url.replace(/\?.*/, ""))).toEqual([
      `${T}/content-config.json`,
      `${T}/app-urls.json`,
    ]);
  });

  it("makes no request when every ID is given", async () => {
    const { replay, calls } = source({});
    const context = await resolved(replay, GIVEN);
    expect(context.idsFrom).toEqual({ tenant: "given", environment: "given" });
    expect(calls).toHaveLength(0);
  });

  it("finds the application of a given environment in app-urls.json", async () => {
    const { replay } = source({ [`${T}/app-urls.json`]: APP_URLS });
    const context = await resolved(replay, {
      tenantId: TENANT,
      environmentId: ENV,
    });
    expect(context).toMatchObject({ applicationId: APP, environmentId: ENV });
    expect(
      await replay.resolveContext({
        tenantId: TENANT,
        environmentId: "0e000000-0000-7000-8000-0000000000ff",
      }),
    ).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
  });

  describe("a given environment on a page where Apty runs", () => {
    const OTHER_APP = "0a000000-0000-7000-8000-0000000000b1";
    const OTHER_ENV = "0e000000-0000-7000-8000-0000000000b2";
    const withOther = (environmentId: string) => [
      ...APP_URLS,
      {
        id: OTHER_APP,
        environments: [
          { id: environmentId, order: 1, urls: ["https://hr.example.com/*"] },
        ],
      },
    ];

    it("keeps the page's application rather than one that only lists the environment", async () => {
      const { replay } = source({
        [`${T}/app-urls.json`]: withOther(OTHER_ENV),
      });
      const result = await replay.resolveContext({ environmentId: OTHER_ENV });
      expect(result).toMatchObject({
        ok: false,
        failure: "no_environment_match",
      });
      expect(result.ok ? "" : result.detail).toMatch(
        /not one of the environments of the application this page runs/,
      );
    });

    it("still finds the application of the environment with no page to match", async () => {
      const { replay } = source(
        { [`${T}/app-urls.json`]: withOther(OTHER_ENV) },
        { page: noApty },
      );
      expect(
        await resolved(replay, {
          tenantId: TENANT,
          environmentId: OTHER_ENV,
          contentURL: CDN,
        }),
      ).toMatchObject({ applicationId: OTHER_APP, environmentId: OTHER_ENV });
    });

    it("picks the page's application when several list the environment", async () => {
      const { replay } = source({
        [`${T}/app-urls.json`]: withOther(ENV),
      });
      expect(await resolved(replay, { environmentId: ENV })).toMatchObject({
        applicationId: APP,
        environmentId: ENV,
      });
    });
  });

  it("names a page no environment matches", async () => {
    const { replay } = source(
      { [`${T}/app-urls.json`]: APP_URLS },
      { page: onPage({ pageUrl: "https://elsewhere.example.com/" }) },
    );
    expect(await replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
  });

  it("says no_apty on a page without Apty and nothing given, ids_missing for an unsafe ID", async () => {
    const { replay } = source({}, { page: noApty });
    expect(await replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_apty",
    });
    const { replay: onApty } = source({});
    expect(
      await onApty.resolveContext({ ...GIVEN, environmentId: "../x" }),
    ).toMatchObject({
      ok: false,
      failure: "ids_missing",
    });
  });

  it("uses a host from the page, the SE or the organization policy, and asks for one when none is known", async () => {
    const policy = { policyOrigins: async () => [OTHER] };
    const noPage = { page: noApty, ...policy };
    expect(await resolved(source({}, noPage).replay, GIVEN)).toMatchObject({
      contentURL: OTHER,
    });
    expect(
      await source({}, noPage).replay.resolveContext({
        ...GIVEN,
        contentURL: "https://evil.example",
      }),
    ).toMatchObject({ ok: false, failure: "host_not_allowed" });
    expect(
      await source({}, { page: noApty }).replay.resolveContext(GIVEN),
    ).toMatchObject({
      ok: false,
      failure: "host_missing",
      detail: expect.stringContaining("https://client.app.apty.ai"),
    });
    expect(
      await source(
        {},
        { page: noApty, policyOrigins: async () => [OTHER, CDN] },
      ).replay.resolveContext(GIVEN),
    ).toMatchObject({ ok: false, failure: "host_missing" });
    expect(
      await resolved(
        source({}, { page: noApty, policyOrigins: async () => [OTHER, CDN] })
          .replay,
        {
          ...GIVEN,
          contentURL: CDN,
        },
      ),
    ).toMatchObject({ contentURL: CDN });
    expect(
      await source({}).replay.resolveContext({
        ...GIVEN,
        contentURL: "http://content.apty.ai",
      }),
    ).toMatchObject({ ok: false, failure: "host_not_allowed" });
  });

  it("refuses a page-named content URL on a private network address unless the policy lists it", async () => {
    for (const contentURL of [
      "https://10.0.0.5",
      "https://192.168.1.10/apty",
      "https://172.20.0.1",
      "https://169.254.169.254",
      "https://[fd00::1]",
      "https://[::ffff:10.0.0.5]",
      "https://[64:ff9b::a00:5]",
      "https://[fec0::1]",
      "https://[::1]",
      "https://0xa000005",
      "https://167772165",
    ]) {
      const { replay, calls } = source({}, { page: onPage({ contentURL }) });
      expect(await replay.resolveContext(GIVEN)).toMatchObject({
        ok: false,
        failure: "host_not_allowed",
      });
      expect(calls).toHaveLength(0);
    }
    const listed = source(
      {},
      {
        page: onPage({ contentURL: "https://10.0.0.5" }),
        policyOrigins: async () => ["https://10.0.0.5"],
      },
    );
    expect(await resolved(listed.replay, GIVEN)).toMatchObject({
      contentURL: "https://10.0.0.5",
    });
    // Migrated by AUDIT-CORRECTIONS A1: a public IP literal the page names
    // was accepted; no IP literal is an Apty content host, so it is refused.
    expect(
      await source(
        {},
        { page: onPage({ contentURL: "https://172.32.0.1" }) },
      ).replay.resolveContext(GIVEN),
    ).toMatchObject({ ok: false, failure: "host_not_allowed" });
  });

  it("takes the base of a pasted content-file URL as the host", async () => {
    const pasted = `${CDN_4X}/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1791448739425&token=`;
    expect(
      await resolved(source({}, { page: noApty }).replay, {
        version: "4.x",
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
        contentURL: pasted,
      }),
    ).toMatchObject({ contentURL: CDN_4X, environmentId: "2" });
  });

  it("never lends the policy's only host to a case of the other version", async () => {
    const replay = source(
      {},
      { page: noApty, policyOrigins: async () => [CDN] },
    ).replay;
    expect(
      await replay.resolveContext({
        version: "4.x",
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
      }),
    ).toMatchObject({
      ok: false,
      failure: "host_missing",
      detail: expect.stringContaining("https://client.app.apty.io"),
    });
  });

  it("does not use a 5.x page's config for 4.x IDs, which are another tenant's", async () => {
    expect(
      await source({}).replay.resolveContext({
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
      }),
    ).toMatchObject({ ok: false, failure: "host_missing" });
    expect(
      await resolved(source({}).replay, {
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
        contentURL: CDN_4X,
      }),
    ).toMatchObject({ version: "4.x", contentURL: CDN_4X });
  });

  it("asks for both IDs on 4.x", async () => {
    // A 4.x content host off *.apty.io needs the policy (A1).
    const { replay } = source({}, { policyOrigins: async () => [CDN_4X] });
    expect(
      await replay.resolveContext({ version: "4.x", tenantId: "k" }),
    ).toMatchObject({
      ok: false,
      failure: "ids_missing",
    });
    expect(
      await resolved(replay, {
        version: "4.x",
        tenantId: "k",
        applicationId: "7",
        environmentId: "1",
      }),
    ).toMatchObject({ version: "4.x", environmentId: "1" });
  });

  it("asks for a 4.x file the way player3.0 does, with its empty token", async () => {
    const { replay, calls } = source(
      { [`${CDN_4X}/tenant-k/app-7/env-1/flow.json`]: [] },
      { policyOrigins: async () => [CDN_4X] },
    );
    const context = await resolved(replay, {
      version: "4.x",
      tenantId: "k",
      applicationId: "7",
      environmentId: "1",
    });
    expect(await replay.fetchFile(context, "flow.json")).toMatchObject({
      ok: true,
    });
    // Migrated in WP2: the content-config requests now come first, as in the player.
    expect(calls.find((c) => c.url.includes("/flow.json"))?.url).toBe(
      `${CDN_4X}/tenant-k/app-7/env-1/flow.json?timestamp=1000&token=`,
    );
  });
});

describe("4.x script and style files (D-01, WP16)", () => {
  async function four(files: Record<string, Served>) {
    const s = source(files, { policyOrigins: async () => [CDN_4X] });
    return {
      ...s,
      context: await resolved(s.replay, {
        version: "4.x",
        tenantId: "k",
        applicationId: "7",
        environmentId: "1",
      }),
    };
  }
  const SCRIPT = "window.__ran = true; // {not json";

  it("keeps a script's raw text, with no JSON parse", async () => {
    const { replay, context } = await four({
      [`${CDN_4X}/tenant-k/app-7/env-1/segment-js.js`]: {
        status: 200,
        body: SCRIPT,
      },
      [`${CDN_4X}/tenant-k/app-7/env-1/custom-css.css`]: {
        status: 200,
        body: "a{color:red}",
      },
    });
    expect(await replay.fetchFile(context, "segment-js.js")).toMatchObject({
      ok: true,
      text: SCRIPT,
      json: undefined,
    });
    expect(await replay.fetchFile(context, "custom-css.css")).toMatchObject({
      ok: true,
      text: "a{color:red}",
    });
  });

  it("sends the 4.x Client's header, and says why a 401 or 403 may not be what the player gets", async () => {
    const E4 = `${CDN_4X}/tenant-k/app-7/env-1`;
    const { replay, context, calls } = await four({
      [`${E4}/flow.json`]: {
        status: 401,
        body: '{"message":"Missing client-token cookie","status":"401"}',
      },
      [`${E4}/tooltip.json`]: { status: 403, body: "" },
    });
    expect(await replay.fetchFile(context, "flow.json")).toMatchObject({
      ok: false,
      failure: "http_401",
      httpStatus: 401,
      detail: expect.stringContaining("sends no cookies (apty_client_token)"),
    });
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      failure: "http_403",
      detail: expect.stringContaining("never published"),
    });
    expect(
      new Headers(calls.at(-1)?.init?.headers).get("AptyCustomHeaderKey"),
    ).toBe("AptyCustomHeaderValue");
  });

  it("reads the host's not-found page as not published", async () => {
    const { replay, context } = await four({
      [`${CDN_4X}/tenant-k/app-7/env-1/custom-js.js`]: {
        status: 200,
        body: JSON.stringify({ message: "No data found", status: 404 }),
      },
    });
    expect(await replay.fetchFile(context, "custom-js.js")).toMatchObject({
      ok: false,
      failure: "not_published",
    });
  });
});

// Owner review of 42b4cd6c: a read's IDs are what every export drops by value.
describe("the IDs a read used", () => {
  afterAll(() => forgetCaseIds());

  it("are remembered, so an export drops a 4.x tenant key by value", async () => {
    const { replay } = source(
      { [`${CDN_4X}/tenant-yA87eWGa/app-301/env-1/flow.json`]: [] },
      { policyOrigins: async () => [CDN_4X] },
    );
    const context = await resolved(replay, {
      version: "4.x",
      tenantId: "yA87eWGa",
      applicationId: "301",
      environmentId: "1",
    });
    await replay.fetchFile(context, "flow.json");

    expect(withoutKnownIds("yA87eWGa 301 1")).toBe("[id] [id] 1");
  });
});

describe("fetchFile", () => {
  async function ready(
    files: Record<string, Served>,
    deps: Partial<ReplayDeps> = {},
  ) {
    const s = source(files, deps);
    return { ...s, context: await resolved(s.replay, GIVEN) };
  }

  it("asks for the file with the player's timestamp, no credentials and no redirects", async () => {
    const { replay, context, calls } = await ready({
      [`${T}/content-config.json`]: {
        latest: 5,
        [`app-${APP}`]: { [`env-${ENV}`]: { "tooltip.json": 1234 } },
      },
      [`${E}/tooltip.json`]: TOOLTIPS,
    });
    const result = await replay.fetchFile(context, "tooltip.json");
    expect(result).toMatchObject({
      ok: true,
      httpStatus: 200,
      json: TOOLTIPS,
      fromCache: false,
    });
    expect(calls.map((c) => c.url)).toEqual([
      `${T}/content-config.json?timestamp=1000`,
      `${E}/tooltip.json?timestamp=1234`,
    ]);
    for (const { init } of calls) {
      expect(init).toMatchObject({
        method: "GET",
        credentials: "omit",
        redirect: "error",
      });
      expect(new Headers(init?.headers).has("AptyCustomHeaderKey")).toBe(false);
    }
  });

  it("asks the host once per file in a case, whichever check names it and with which IDs", async () => {
    const { replay, context, calls } = await ready({
      [`${T}/content-config.json`]: {
        [`app-${APP}`]: { [`env-${ENV}`]: { "tooltip.json": 1234 } },
      },
      [`${E}/tooltip.json`]: TOOLTIPS,
    });
    const tenantOnly = { ...context, environmentId: undefined };
    await Promise.all([
      replay.fetchFile(context, "tooltip.json"),
      replay.fetchFile(context, "content-config.json"),
      replay.fetchFile(tenantOnly, "content-config.json"),
    ]);
    await replay.fetchFile(tenantOnly, "content-config.json");
    const perFile: Record<string, number> = {};
    for (const { url } of calls) {
      const path = url.replace(/\?.*$/, "");
      perFile[path] = (perFile[path] ?? 0) + 1;
    }
    expect(perFile).toEqual({
      [`${T}/content-config.json`]: 1,
      [`${E}/tooltip.json`]: 1,
    });
  });

  it("reads a content-config wrapped in payload, as the player does", async () => {
    const { replay, context, calls } = await ready({
      [`${T}/content-config.json`]: {
        payload: { [`app-${APP}`]: { [`env-${ENV}`]: { "segment.json": 77 } } },
      },
      [`${E}/segment.json`]: [{ id: "g", isActive: true }],
    });
    await replay.fetchFile(context, "segment.json");
    expect(calls[1]?.url).toBe(`${E}/segment.json?timestamp=77`);
  });

  it.each([
    ["a 404", { status: 404, body: "{}" }, "not_published", 404],
    [
      "CloudFront's 200 not-found page",
      { message: "No data found", status: 404 },
      "not_published",
      200,
    ],
    [
      "the 5.x host's not-found page as served live (owner, 2026-12-05)",
      { status: 200, body: '{"status":404,"message":"Not Found"}' },
      "not_published",
      200,
    ],
    ["a 500", { status: 500, body: "oops" }, "http_500", 500],
    ["a 403", { status: 403, body: "" }, "http_403", 403],
    ["a body that is not JSON", "<html>", "unparsable", 200],
    ["a body of the wrong shape", [{ name: "no id" }], "schema_mismatch", 200],
  ])("names %s", async (_label, served, failure, httpStatus) => {
    const { replay, context } = await ready({ [`${E}/tooltip.json`]: served });
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure,
      httpStatus,
      path: `tenant-${TENANT}/app-${APP}/env-${ENV}/tooltip.json`,
    });
  });

  it("names a network failure and a body too large to keep", async () => {
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: new TypeError("Failed to fetch"),
      [`${E}/rule.json`]: "x".repeat(MAX_REPLAY_FILE_BYTES + 1),
    });
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure: "network",
      detail: "Failed to fetch",
    });
    expect(await replay.fetchFile(context, "rule.json")).toMatchObject({
      ok: false,
      failure: "too_large",
    });
  });

  it("reads a tooltip.json over 2 MB of rich text with the rich text withheld, and says so (live case 2)", async () => {
    const tooltips = Array.from({ length: 600 }, (_, i) => ({
      id: `i${i}`,
      sourceId: `s${i}`,
      name: i === 0 ? "Code Hint" : `Hint ${i}`,
      ...(i === 0 ? { note: "password=Hunter2Secret" } : {}),
      contentHTML: `<p>HTML-MARKER-${i} ${"lorem ".repeat(700)}</p>`,
    }));
    expect(JSON.stringify(tooltips).length).toBeGreaterThan(2_000_000);
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: tooltips,
    });
    const result = await replay.fetchFile(context, "tooltip.json");
    expect(result).toMatchObject({
      ok: true,
      withheld: { values: 600 },
    });
    if (!result.ok) return;
    const [first] = result.json as Array<Record<string, string>>;
    expect(first).toMatchObject({ sourceId: "s0", name: "Code Hint" });
    expect(first?.contentHTML).toMatch(/^\[withheld: \d+ characters\]$/);
    expect(result.text).not.toContain("HTML-MARKER");
    expect(result.text).not.toContain("Hunter2Secret");
  });

  it("withholds one value too long to redact and keeps the rest", async () => {
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: [
        {
          id: "i1",
          sourceId: "s1",
          name: "Code Hint",
          contentHTML: "x".repeat(150_000),
        },
      ],
    });
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: true,
      json: [
        {
          name: "Code Hint",
          contentHTML: "[withheld: 150000 characters]",
        },
      ],
      withheld: { values: 1, characters: 150_000 },
    });
  });

  it("names the size and the reason when a body still cannot be redacted", async () => {
    const crossing = JSON.stringify([
      "see http://x",
      "user:pw@host",
      "x".repeat(120_000),
    ]);
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: crossing,
    });
    const result = await replay.fetchFile(context, "tooltip.json");
    expect(result).toMatchObject({ ok: false, failure: "too_large" });
    expect(!result.ok && result.detail).toMatch(
      /^The file \([\d,]+ characters\) was not read because a secret-like value could run from one field into the next/,
    );
  });

  it("names a host that does not answer in time", async () => {
    const fetchImpl = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    ) as unknown as typeof fetch;
    const replay = createReplaySource({
      page: onPage(),
      fetchImpl,
      timeoutMs: 5,
    });
    const context = await resolved(replay, GIVEN);
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      ok: false,
      failure: "timeout",
    });
  });

  it("requests nothing on the body deny list", async () => {
    const { replay, context, calls } = await ready(
      { [`${E}/tooltip.json`]: TOOLTIPS },
      { denyList: async () => ["content.apty.ai"] },
    );
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure: "body_denied",
    });
    expect(calls).toHaveLength(0);
  });

  it("redacts the body before anyone reads it", async () => {
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: [
        { id: "i", sourceId: "s", name: "Ask jane.doe@example.com" },
      ],
    });
    const result = await replay.fetchFile(context, "tooltip.json");
    expect(result.ok && result.text).not.toContain("jane.doe@example.com");
  });

  it.each([
    [
      "the user file",
      "users/{userId}.json",
      "../users/u-0001.json",
      {
        favorites: [],
        note: "Ask jane.doe@example.com",
        sessionToken: "tok-zq81",
      },
    ],
    [
      "5.x themes",
      "theme.json",
      "theme.json",
      [{ id: "t", name: "Ask jane.doe@example.com", sessionToken: "tok-zq81" }],
    ],
  ])("redacts %s (Phase 4: the new evidence files) before anyone reads it", async (_kind, file, path, body) => {
    const { replay, context, calls } = await ready({
      [new URL(path, `${E}/`).href]: body,
    });
    const result = await replay.fetchFile(context, file, { userId: "u-0001" });
    // A row the schema mirror drops must not carry the value either.
    const seen = JSON.stringify(result);
    expect(seen).not.toContain("jane.doe@example.com");
    expect(seen).not.toContain("tok-zq81");
    expect(calls.some((c) => c.url.includes(path.replaceAll("../", "")))).toBe(
      true,
    );
    expect(result.ok || result.failure).not.toBe("not_published");
  });

  it("keeps a screen token beside the redacted body, not in its text or JSON (owner Q2)", async () => {
    const { replay, context } = await ready({
      [`${E}/tooltip.json`]: [
        {
          id: "i",
          sourceId: "s",
          name: "Help",
          element: { screenToken: "screen-zq8a" },
        },
      ],
    });
    const result = await replay.fetchFile(context, "tooltip.json");
    if (!result.ok) throw new Error(result.failure);
    expect(JSON.stringify([result.text, result.json])).not.toContain(
      "screen-zq8a",
    );
    expect(result.localOnly).toEqual([
      { path: [0, "element", "screenToken"], value: "screen-zq8a" },
    ]);
  });

  it("names a file outside the catalogue, missing IDs and an unresolved host, with no request", async () => {
    const { replay, context, calls } = await ready({});
    expect(await replay.fetchFile(context, "../../admin.json")).toMatchObject({
      failure: "unknown_file",
    });
    expect(
      await replay.fetchFile(context, "workflow-{workflowId}.json"),
    ).toMatchObject({
      failure: "ids_missing",
    });
    const forged: AptyContentContext = {
      ...context,
      contentURL: "https://evil.example",
    };
    expect(await replay.fetchFile(forged, "app-urls.json")).toMatchObject({
      failure: "host_not_allowed",
    });
    expect(calls).toHaveLength(0);
  });

  it("asks once for a file several checks need at the same moment, content-config.json included", async () => {
    const { replay, context, calls } = await ready({
      [`${T}/content-config.json`]: { latest: 5 },
      [`${E}/segment.json`]: [{ id: "g", isActive: true }],
      [`${E}/rule.json`]: [],
    });
    const results = await Promise.all([
      replay.fetchFile(context, "segment.json"),
      replay.fetchFile(context, "segment.json"),
      replay.fetchFile(context, "rule.json"),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    const paths = calls.map((c) => c.url.replace(/\?.*$/, ""));
    expect(
      paths.filter((p) => p.endsWith("/content-config.json")),
    ).toHaveLength(1);
    expect(paths.filter((p) => p.endsWith("/segment.json"))).toHaveLength(1);
    expect(paths).toHaveLength(3);
  });

  it("times its own request for a file, and a copy it already held carries no time", async () => {
    let clock = 1_000;
    const served = host({ [`${T}/app-urls.json`]: APP_URLS });
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      clock += 4_200;
      return served.fetchImpl(input, init);
    }) as typeof fetch;
    const { replay, context } = await ready(
      {},
      { now: () => clock, fetchImpl },
    );
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      ok: true,
      durationMs: 4_200,
    });
    const again = await replay.fetchFile(context, "app-urls.json");
    expect(again).toMatchObject({ ok: true, fromCache: true });
    expect(again).not.toHaveProperty("durationMs");
  });

  it("keeps the case's copy, and asks again conditionally when told to", async () => {
    const files: Record<string, Served> = {
      [`${T}/app-urls.json`]: {
        status: 200,
        body: JSON.stringify(APP_URLS),
        headers: { etag: '"v1"' },
      },
    };
    const { replay, context, calls } = await ready(files);
    await replay.fetchFile(context, "app-urls.json");
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      ok: true,
      fromCache: true,
    });
    expect(calls.map((c) => c.url.replace(/\?.*/, ""))).toEqual([
      `${T}/content-config.json`,
      `${T}/app-urls.json`,
    ]);

    files[`${T}/app-urls.json`] = { status: 304, body: "" };
    expect(
      await replay.fetchFile(context, "app-urls.json", {}, { fresh: true }),
    ).toMatchObject({
      ok: true,
      json: APP_URLS,
      fromCache: true,
    });
    expect(calls).toHaveLength(3);
    expect(new Headers(calls[2]?.init?.headers).get("if-none-match")).toBe(
      '"v1"',
    );

    replay.clear();
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      failure: "host_not_allowed",
    });
  });

  it("a later question in the same case sees a publish made since: a copy, or a not-published answer, older than a minute is asked for again (live 4.x check)", async () => {
    let clock = 1_000;
    const files: Record<string, Served> = {
      [`${T}/app-urls.json`]: { status: 200, body: "[]" },
    };
    const { replay, context } = await ready(files, { now: () => clock });
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      ok: true,
      json: [],
    });
    const before = await replay.fetchFile(context, "workflow.json");
    expect(before).toMatchObject({ ok: false });
    // Published in Studio: both files change on the host.
    files[`${T}/app-urls.json`] = {
      status: 200,
      body: JSON.stringify(APP_URLS),
    };
    files[`${CDN}/${before.path}`] = { status: 200, body: "[]" };
    clock += 30_000;
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      json: [],
      fromCache: true,
    });
    clock += 90_000;
    expect(await replay.fetchFile(context, "app-urls.json")).toMatchObject({
      ok: true,
      json: APP_URLS,
    });
    expect(await replay.fetchFile(context, "workflow.json")).toMatchObject({
      ok: true,
      json: [],
    });
  });

  it("a fresh read with reuseWithinMs reuses a copy fetched that recently, and asks again once it is older", async () => {
    let clock = 1_000;
    const { replay, context, calls } = await ready(
      { [`${T}/app-urls.json`]: APP_URLS },
      { now: () => clock },
    );
    await replay.fetchFile(context, "app-urls.json");
    clock += 5_000;
    expect(
      await replay.fetchFile(
        context,
        "app-urls.json",
        {},
        { fresh: true, reuseWithinMs: 15_000 },
      ),
    ).toMatchObject({ ok: true, fromCache: true });
    const asked = () =>
      calls.filter((c) => c.url.startsWith(`${T}/app-urls.json`)).length;
    expect(asked()).toBe(1);

    clock += 15_000;
    await replay.fetchFile(
      context,
      "app-urls.json",
      {},
      { fresh: true, reuseWithinMs: 15_000 },
    );
    expect(asked()).toBe(2);
    await replay.fetchFile(context, "app-urls.json", {}, { fresh: true });
    expect(asked()).toBe(3);
  });
});

describe("one host gate on every path (AUDIT-CORRECTIONS A1)", () => {
  it("refuses a page-named host off Apty's content domain, with no request, naming the policy key", async () => {
    for (const contentURL of [
      "https://intranet.example",
      "https://cdn.apty.io",
      "https://content.apty.ai:8443",
      "http://127.0.0.1:4100",
      "http://localhost",
    ]) {
      const { replay, calls } = source({}, { page: onPage({ contentURL }) });
      expect(await replay.resolveContext(GIVEN)).toMatchObject({
        ok: false,
        failure: "host_not_allowed",
        detail: expect.stringContaining("aptyContentOrigins"),
      });
      expect(calls).toHaveLength(0);
    }
  });

  it("refuses a given host that equals a private page host", async () => {
    const { replay, calls } = source(
      {},
      { page: onPage({ contentURL: "https://10.0.0.5" }) },
    );
    expect(
      await replay.resolveContext({ ...GIVEN, contentURL: "https://10.0.0.5" }),
    ).toMatchObject({ ok: false, failure: "host_not_allowed" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a given host that equals any page host off Apty's domain", async () => {
    const { replay } = source(
      {},
      { page: onPage({ contentURL: "https://intranet.example" }) },
    );
    expect(
      await replay.resolveContext({
        ...GIVEN,
        contentURL: "https://intranet.example",
      }),
    ).toMatchObject({ ok: false, failure: "host_not_allowed" });
  });

  it("takes a given host on Apty's domain, or one the policy lists, loopback included", async () => {
    expect(
      await resolved(source({}, { page: noApty }).replay, {
        ...GIVEN,
        contentURL: "https://eu.content.apty.ai/",
      }),
    ).toMatchObject({ contentURL: "https://eu.content.apty.ai" });
    expect(
      await resolved(
        source(
          {},
          {
            page: onPage({ contentURL: "http://127.0.0.1:4100" }),
            policyOrigins: async () => ["http://127.0.0.1:4100"],
          },
        ).replay,
        GIVEN,
      ),
    ).toMatchObject({ contentURL: "http://127.0.0.1:4100" });
  });

  it("refuses an off-domain host however it arrives (D-2, WP14)", async () => {
    const PRIVATE = "https://10.0.0.5";
    const FOUR = {
      version: "4.x" as const,
      tenantId: "yA87eWGa",
      applicationId: "301",
      environmentId: "1",
    };
    // Every page form reaches the replay as the probe's config.contentURL.
    const arrivals: Array<[string, Partial<AptyPageConfig>, object]> = [
      [
        "5.x window.__APTY_PLAYER_CONFIG__ (injected)",
        { mode: "injected" },
        GIVEN,
      ],
      ["5.x player-config.json (Extension)", { mode: "extension" }, GIVEN],
      [
        "4.x #letznav-script (injected)",
        { version: "4.x", mode: "injected", tenantId: "yA87eWGa" },
        FOUR,
      ],
      [
        "4.x window.var.js config.json (Extension)",
        { version: "4.x", mode: "extension", tenantId: "yA87eWGa" },
        FOUR,
      ],
    ];
    for (const [where, page, ids] of arrivals) {
      for (const contentURL of [PRIVATE, "https://intranet.example"]) {
        const { replay, calls } = source(
          {},
          { page: onPage({ ...page, contentURL }) },
        );
        expect(
          await replay.resolveContext(ids),
          `${where} ${contentURL}`,
        ).toMatchObject({
          ok: false,
          failure: "host_not_allowed",
        });
        // The SE or resolve_apty_context naming the page's own host gets the same answer.
        expect(
          await replay.resolveContext({ ...ids, contentURL }),
          `${where}, given ${contentURL}`,
        ).toMatchObject({ ok: false, failure: "host_not_allowed" });
        expect(calls, where).toHaveLength(0);
      }
    }
  });

  it("reads nothing from a context whose host never passed the gate: pinned, Re-check, A-10, the user file", async () => {
    const { replay, calls } = source({});
    const forged = {
      version: "5.x" as const,
      contentURL: "https://10.0.0.5",
      tenantId: TENANT,
      applicationId: APP,
      environmentId: ENV,
      idsFrom: { tenant: "given" as const, environment: "given" as const },
    };
    for (const read of [
      () => replay.fetchFile(forged, "workflow.json"),
      () => replay.fetchFile(forged, "workflow.json", {}, { fresh: true }),
      () =>
        replay.fetchFile(
          { ...forged, applicationId: "0a000000-0000-7000-8000-0000000000ff" },
          "workflow.json",
        ),
      () =>
        replay.fetchFile(forged, "users/{userId}.json", { userId: "u-0001" }),
    ]) {
      expect(await read()).toMatchObject({
        ok: false,
        failure: "host_not_allowed",
      });
    }
    expect(calls).toHaveLength(0);
  });

  it("checks each version's ID shapes before any request", async () => {
    const { replay, calls } = source({});
    for (const input of [
      { ...GIVEN, tenantId: "t1" },
      { ...GIVEN, applicationId: "7" },
      { ...GIVEN, environmentId: "%2e%2e" },
      {
        version: "4.x" as const,
        tenantId: "k",
        applicationId: APP,
        environmentId: "1",
      },
    ]) {
      expect(await replay.resolveContext(input)).toMatchObject({
        ok: false,
        failure: "ids_missing",
      });
    }
    expect(calls).toHaveLength(0);
  });
});

describe("fetch time and byte limits, and abort (AUDIT-CORRECTIONS A2)", () => {
  const streamed = (
    chunks: string[],
    { end = true, headers = {} as Record<string, string> } = {},
  ) => {
    const encoder = new TextEncoder();
    const state = { pulled: 0, cancelled: false };
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const chunk = chunks[state.pulled++];
          if (chunk !== undefined) controller.enqueue(encoder.encode(chunk));
          else if (end) controller.close();
          else return new Promise<void>(() => undefined);
          return undefined;
        },
        cancel() {
          state.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    return { response: new Response(body, { status: 200, headers }), state };
  };

  function sourceServing(
    serve: (url: string) => Response,
    deps: Partial<ReplayDeps> = {},
  ) {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
      serve(String(input).replace(/\?.*$/, "")),
    ) as unknown as typeof fetch;
    return createReplaySource({
      page: onPage(),
      fetchImpl,
      now: () => 1_000,
      ...deps,
    });
  }

  it("keeps the time limit running while a body drips in, and caches nothing", async () => {
    const drip = streamed(['[{"id":'], { end: false });
    const replay = sourceServing(
      (url) =>
        url.endsWith("content-config.json")
          ? new Response("{}", { status: 200 })
          : drip.response,
      { timeoutMs: 20 },
    );
    const context = await resolved(replay, GIVEN);
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure: "timeout",
    });
    expect(drip.state.cancelled).toBe(true);
  });

  it("stops reading a body past the per-file byte cap, without Content-Length", async () => {
    const big = streamed(["x".repeat(60), "x".repeat(60), "x".repeat(60)]);
    const replay = sourceServing(
      (url) =>
        url.endsWith("content-config.json")
          ? new Response("{}", { status: 200 })
          : big.response,
      { maxFileBytes: 100 },
    );
    const context = await resolved(replay, GIVEN);
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure: "too_large",
      detail: expect.stringContaining("100 bytes"),
    });
    expect(big.state.pulled).toBeLessThan(3);
    expect(big.state.cancelled).toBe(true);
  });

  it("refuses a body whose Content-Length is over the cap before reading it", async () => {
    const declared = streamed(["[]"], { headers: { "content-length": "101" } });
    const replay = sourceServing(
      (url) =>
        url.endsWith("content-config.json")
          ? new Response("{}", { status: 200 })
          : declared.response,
      { maxFileBytes: 100 },
    );
    const context = await resolved(replay, GIVEN);
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: false,
      failure: "too_large",
    });
    expect(declared.state.pulled).toBe(0);
  });

  it("counts bytes across the case and stops past the per-case cap", async () => {
    const replay = sourceServing(
      (url) =>
        new Response(
          url.endsWith("content-config.json") ? "{}" : `[${" ".repeat(70)}]`,
          { status: 200 },
        ),
      { maxCaseBytes: 120 },
    );
    const context = await resolved(replay, GIVEN);
    expect(await replay.fetchFile(context, "tooltip.json")).toMatchObject({
      ok: true,
    });
    expect(await replay.fetchFile(context, "rule.json")).toMatchObject({
      ok: false,
      failure: "case_too_large",
      detail: expect.stringContaining("limit for one case"),
    });
  });

  it("aborts what is under way when the case closes", async () => {
    let seen: AbortSignal | undefined;
    const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("content-config.json")
        ? Promise.resolve(new Response("{}", { status: 200 }))
        : new Promise<Response>((_resolve, reject) => {
            seen = init?.signal ?? undefined;
            init?.signal?.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
          }),
    ) as unknown as typeof fetch;
    const replay = createReplaySource({ page: onPage(), fetchImpl });
    const context = await resolved(replay, GIVEN);
    const pending = replay.fetchFile(context, "tooltip.json");
    await vi.waitFor(() => expect(seen).toBeDefined());
    replay.clear();
    expect(await pending).toMatchObject({ ok: false, failure: "aborted" });
  });

  it("aborts on the caller's signal too", async () => {
    const closed = new AbortController();
    const drip = streamed(["["], { end: false });
    const replay = sourceServing(
      (url) =>
        url.endsWith("content-config.json")
          ? new Response("{}", { status: 200 })
          : drip.response,
      { signal: closed.signal },
    );
    const context = await resolved(replay, GIVEN);
    const pending = replay.fetchFile(context, "tooltip.json");
    await vi.waitFor(() => expect(drip.state.pulled).toBeGreaterThan(0));
    closed.abort();
    expect(await pending).toMatchObject({ ok: false, failure: "aborted" });
  });
});

describe("both versions through their adapters (WP2)", () => {
  const CDN4 = "https://cdn.apty.io";
  const T4 = `${CDN4}/tenant-yA87eWGa`;
  const page4 = (extra: Partial<AptyPageProbe & { ok: true }>["config"] = {}) =>
    onPage({
      version: "4.x",
      mode: "extension",
      contentURL: CDN4,
      tenantId: "yA87eWGa",
      pageUrl: "https://crm.example.com/leads/42",
      ...extra,
    });
  const APP_URLS_4X = [
    {
      id: 7,
      environments: {
        1: { url: "https://other.example.com/*" },
        2: { url: "https://crm.example.com/*" },
        10: { url: "https://crm.example.com/leads/*" },
      },
    },
  ];

  it("matches a 4.x page the way player3.0 does: keys sorted as strings, so env 10 wins over 2", async () => {
    const { replay, calls } = source(
      { [`${T4}/app-urls.json`]: APP_URLS_4X },
      { page: page4() },
    );
    expect(await resolved(replay)).toMatchObject({
      version: "4.x",
      applicationId: "7",
      environmentId: "10",
      idsFrom: { tenant: "page", environment: "url-match" },
    });
    // app-urls.json is stamped with an ISO date, so no content-config is asked for it.
    expect(calls.map((c) => c.url.replace(/\?.*/, ""))).toEqual([
      `${T4}/app-urls.json`,
      `${T4}/content-config.json`,
      `${T4}/feature-flag.json`,
    ]);
    expect(calls[0]?.url).toMatch(
      /\?timestamp=1970-01-01T00:00:01\.000Z&token=$/,
    );
  });

  it("with feature-flag.json's regExpUrl on, runs each pattern as a RegExp in the worker: a match, an invalid pattern, a pattern that takes too long", async () => {
    const regexApps = [
      {
        id: 7,
        environments: {
          1: { url: "^https://crm\\.example\\.com/leads/\\d+$" },
        },
      },
    ];
    const off = source(
      { [`${T4}/app-urls.json`]: regexApps },
      { page: page4() },
    );
    expect(await off.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
    const on = source(
      {
        [`${T4}/app-urls.json`]: regexApps,
        [`${T4}/feature-flag.json`]: { regExpUrl: { status: "false" } },
      },
      { page: page4() },
    );
    expect(await on.replay.resolveContext()).toMatchObject({
      ok: true,
      context: { applicationId: "7", environmentId: "1" },
    });
    const invalid = source(
      {
        [`${T4}/app-urls.json`]: [
          { id: 7, environments: { 1: { url: "https://crm.example.com/(" } } },
        ],
        [`${T4}/feature-flag.json`]: { regExpUrl: { status: true } },
      },
      { page: page4() },
    );
    expect(await invalid.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_environment_match",
      detail: expect.stringContaining("pattern is invalid"),
    });
    const slow = source(
      {
        [`${T4}/app-urls.json`]: [
          { id: 7, environments: { 1: { url: CATASTROPHIC.pattern } } },
        ],
        [`${T4}/feature-flag.json`]: { regExpUrl: { status: true } },
      },
      {
        page: page4({
          pageUrl: `https://crm.example.com/${CATASTROPHIC.input}`,
        }),
      },
    );
    expect(await slow.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "ids_missing",
      detail: expect.stringContaining("took too long to evaluate"),
    });
  });

  it("uses the 4.x injected snippet's own app-urls before the file", async () => {
    const { replay, calls } = source(
      {},
      { page: page4({ mode: "injected", appUrls: APP_URLS_4X }) },
    );
    expect(await resolved(replay)).toMatchObject({ environmentId: "10" });
    expect(calls.some((c) => c.url.includes("app-urls.json"))).toBe(false);
  });

  it("stamps 4.x files from the merged tenant and application content-config, with the empty token", async () => {
    const { replay, calls } = source(
      {
        [`${T4}/content-config.json`]: { latest: 100 },
        [`${T4}/app-7/content-config.json`]: {
          latest: 300,
          "env-1": { "flow.json": 31 },
        },
        [`${T4}/app-7/env-1/flow.json`]: [],
        [`${T4}/app-7/env-1/tooltip.json`]: [],
      },
      { page: page4() },
    );
    const context = await resolved(replay, {
      tenantId: "yA87eWGa",
      applicationId: "7",
      environmentId: "1",
    });
    await replay.fetchFile(context, "flow.json");
    await replay.fetchFile(context, "tooltip.json");
    const urlOf = (file: string) =>
      calls.find((c) => c.url.includes(`/env-1/${file}`))?.url;
    expect(urlOf("flow.json")).toBe(
      `${T4}/app-7/env-1/flow.json?timestamp=31&token=`,
    );
    expect(urlOf("tooltip.json")).toBe(
      `${T4}/app-7/env-1/tooltip.json?timestamp=300&token=`,
    );
    expect(
      calls.filter((c) => c.url.includes("content-config.json")),
    ).toHaveLength(2);
  });

  it("reads a 4.x self-hosted environment's own host only when the policy lists it", async () => {
    const apps = [
      {
        id: 7,
        environments: {
          1: {
            url: "https://crm.example.com/*",
            hostedContentUrl: "https://apty.customer.example/",
          },
        },
      },
    ];
    const refused = source(
      { [`${T4}/app-urls.json`]: apps },
      { page: page4({ isSelfHosted: true }) },
    );
    expect(await refused.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "host_not_allowed",
      detail: expect.stringContaining("https://apty.customer.example"),
    });
    const allowed = source(
      { [`${T4}/app-urls.json`]: apps },
      {
        page: page4({ isSelfHosted: true }),
        policyOrigins: async () => ["https://apty.customer.example"],
      },
    );
    expect(await resolved(allowed.replay)).toMatchObject({
      contentURL: "https://apty.customer.example/contents",
    });
  });

  it("tells IT to name a self-hosted Client's own host, and still refuses it until then (A-25)", async () => {
    const onPrem = "https://apty.customer.example/contents";
    const selfHosted = source(
      {},
      { page: page4({ contentURL: onPrem, isSelfHosted: true }) },
    );
    expect(await selfHosted.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "host_not_allowed",
      detail: expect.stringContaining(
        "self-hosted at https://apty.customer.example",
      ),
    });
    expect(selfHosted.calls).toEqual([]);
    const plain = source({}, { page: page4({ contentURL: onPrem }) });
    const refused = await plain.replay.resolveContext();
    expect(refused).toMatchObject({ failure: "host_not_allowed" });
    expect(refused.ok ? "" : refused.detail).not.toContain("self-hosted");
  });

  it("asks for the IDs, with no request, when there is no page to match", async () => {
    const { replay, calls } = source(
      {},
      { page: noApty, policyOrigins: async () => [CDN4] },
    );
    expect(
      await replay.resolveContext({ tenantId: "yA87eWGa", version: "4.x" }),
    ).toMatchObject({ ok: false, failure: "ids_missing" });
    expect(calls).toHaveLength(0);
  });

  it("chooses the version from the SE, then the page, then the IDs' shape, else asks", async () => {
    expect(
      await resolved(
        source({}, { page: noApty, policyOrigins: async () => [CDN4] }).replay,
        {
          tenantId: "yA87eWGa",
          applicationId: "7",
          environmentId: "1",
        },
      ),
    ).toMatchObject({ version: "4.x" });
    expect(
      await resolved(source({}, { page: page4() }).replay, {
        applicationId: "7",
        environmentId: "1",
      }),
    ).toMatchObject({
      version: "4.x",
    });
    expect(
      await source({}, { page: noApty }).replay.resolveContext({
        tenantId: TENANT,
        applicationId: "7",
        environmentId: "1",
      }),
    ).toMatchObject({
      ok: false,
      failure: "ids_missing",
      detail: expect.stringMatching(/4\.x or 5\.x/),
    });
    // The page's 5.x player is not used for a case the SE says is 4.x.
    expect(
      await source({}).replay.resolveContext({ version: "4.x" }),
    ).toMatchObject({ ok: false, failure: "ids_missing" });
  });

  it("carries the player's release: the SE's, else the injected page's, else the installed Client's by management", async () => {
    const given = await resolved(source({}).replay, {
      ...GIVEN,
      playerRelease: "5.2.4",
    });
    expect(given.playerRelease).toEqual({ release: "5.2.4", from: "given" });

    const fromPage = await resolved(
      source(
        {},
        {
          page: onPage({
            playerRelease: { release: "5.4.1", source: "injected-config" },
          }),
        },
      ).replay,
      GIVEN,
    );
    expect(fromPage.playerRelease).toEqual({
      release: "5.4.1",
      from: "injected-config",
    });

    const clientRelease = vi.fn(async (id: string) =>
      id === "c".repeat(32)
        ? { release: "5.2.3", source: "management" as const }
        : undefined,
    );
    const extension = await resolved(
      source(
        {},
        {
          page: onPage({
            mode: "extension",
            clientExtensionId: "c".repeat(32),
          }),
          clientRelease,
        },
      ).replay,
      GIVEN,
    );
    expect(extension.playerRelease).toEqual({
      release: "5.2.3",
      from: "management",
    });

    clientRelease.mockClear();
    const injected = await resolved(
      source({}, { page: onPage({ mode: "injected" }), clientRelease }).replay,
      GIVEN,
    );
    expect(injected.playerRelease).toBeUndefined();
    expect(clientRelease).not.toHaveBeenCalled();
  });
});

describe("the WP2 review fixes", () => {
  const CDN4 = "https://cdn.apty.io";
  const T4 = `${CDN4}/tenant-yA87eWGa`;
  const PAGE4 = "https://crm.example.com/leads/42";
  const four = (
    extra: Partial<AptyPageProbe & { ok: true }>["config"] = {},
  ) => ({
    version: "4.x" as const,
    mode: "extension" as const,
    contentURL: CDN4,
    tenantId: "yA87eWGa",
    pageUrl: PAGE4,
    ...extra,
  });
  const five = {
    version: "5.x" as const,
    mode: "injected" as const,
    contentURL: CDN,
    tenantId: TENANT,
    pageUrl: PAGE,
  };
  const both: AptyPage = {
    probe: async () => ({
      ok: true,
      config: { ...five, players: [five, four()] },
    }),
    userValue: async () => undefined,
  };

  it("reads an installed 4.x Client's version through management, and leaves it unknown without the permission", async () => {
    const id = "d".repeat(32);
    const page = {
      probe: async () => ({
        ok: true as const,
        config: four({ clientExtensionId: id }),
      }),
      userValue: async () => undefined,
    };
    const read = (granted: boolean) =>
      resolved(
        source(
          {},
          {
            page,
            policyOrigins: async () => [CDN4],
            clientRelease: async (asked: string) =>
              granted && asked === id
                ? { release: "4.29.17", source: "management" as const }
                : undefined,
          },
        ).replay,
        { version: "4.x", applicationId: "7", environmentId: "1" },
      );
    expect((await read(true)).playerRelease).toEqual({
      release: "4.29.17",
      from: "management",
    });
    expect((await read(false)).playerRelease).toBeUndefined();
  });

  it("tries each player against the page when nothing tells them apart, naming both tenants when neither matches, else picks by version or ID shape", async () => {
    const neither = await source({}, { page: both }).replay.resolveContext();
    expect(neither).toMatchObject({ ok: false });
    const detail = neither.ok ? "" : neither.detail;
    expect(detail).toContain(`5.x tenant ${TENANT}`);
    expect(detail).toContain("4.x tenant yA87eWGa");
    expect(detail).not.toContain("say which version");
    expect(
      await resolved(
        source({}, { page: both, policyOrigins: async () => [CDN4] }).replay,
        { version: "4.x", applicationId: "7", environmentId: "1" },
      ),
    ).toMatchObject({ version: "4.x", tenantId: "yA87eWGa" });
    expect(
      await resolved(source({}, { page: both }).replay, {
        applicationId: APP,
        environmentId: ENV,
      }),
    ).toMatchObject({ version: "5.x", tenantId: TENANT });
  });

  describe("a 4.x and a 5.x Apty Client on one page (both installed)", () => {
    const HERE = "https://uat.crm.example.com/leads/42";
    const fiveClient: AptyPageConfig = {
      ...five,
      mode: "extension",
      pageUrl: HERE,
      clientExtensionId: "e".repeat(32),
    };
    const fourClient = (url: string): AptyPageConfig => ({
      ...four({ pageUrl: HERE, clientExtensionId: "f".repeat(32) }),
      appUrls: [{ id: 7, environments: { 1: { url } } }],
    });
    const fiveApps = (url: string) => ({
      [`${CDN}/tenant-${TENANT}/app-urls.json`]: [
        {
          id: APP,
          environments: [{ id: ENV, order: 1, urls: [url] }],
        },
      ],
    });
    const onPage = (...players: AptyPageConfig[]): AptyPage => ({
      probe: async () => ({
        ok: true,
        config: { ...(players[0] as AptyPageConfig), players },
      }),
      userValue: async () => undefined,
    });
    const THIS = "https://uat.crm.example.com/*";
    const OTHER = "https://other-app.example.com/*";
    const policyOrigins = async () => [CDN4];

    it("checks the 4.x Client when only its application is this page, though the 5.x one was found first", async () => {
      expect(
        await resolved(
          source(fiveApps(OTHER), {
            page: onPage(fiveClient, fourClient(THIS)),
            policyOrigins,
          }).replay,
          {},
        ),
      ).toMatchObject({ version: "4.x", tenantId: "yA87eWGa" });
    });

    it("checks the 5.x Client when only its application is this page", async () => {
      expect(
        await resolved(
          source(fiveApps(THIS), {
            page: onPage(fourClient(OTHER), fiveClient),
            policyOrigins,
          }).replay,
          {},
        ),
      ).toMatchObject({ version: "5.x", tenantId: TENANT });
    });

    it("asks which tenant when both Clients' applications are this page, naming each with its version", async () => {
      const result = await source(fiveApps(THIS), {
        page: onPage(fiveClient, fourClient(THIS)),
        policyOrigins,
      }).replay.resolveContext();
      expect(result).toMatchObject({ ok: false, failure: "ids_missing" });
      const detail = result.ok ? "" : result.detail;
      expect(detail).toContain(`5.x tenant ${TENANT}`);
      expect(detail).toContain("4.x tenant yA87eWGa");
    });
  });

  describe("several Apty Clients of one version on the page", () => {
    const HOST_A = "https://content-a.apty.ai";
    const HOST_B = "https://content-b.apty.ai";
    const TA = "0f000000-0000-7000-8000-00000000000a";
    const TB = "0f000000-0000-7000-8000-00000000000b";
    const appUrls = (n: string, url: string) => [
      {
        id: `0a000000-0000-7000-8000-00000000000${n}`,
        environments: [
          {
            id: `0e000000-0000-7000-8000-00000000000${n}`,
            order: 1,
            urls: [url],
          },
        ],
      },
    ];
    const client = (
      tenantId: string,
      contentURL: string,
      id: string,
    ): AptyPageConfig => ({
      version: "5.x",
      mode: "extension",
      contentURL,
      tenantId,
      pageUrl: PAGE,
      clientExtensionId: id.repeat(32),
    });
    const a = client(TA, HOST_A, "a");
    const b = client(TB, HOST_B, "b");
    const page = (...players: AptyPageConfig[]): AptyPage => ({
      probe: async () => ({
        ok: true,
        config: { ...(players[0] as AptyPageConfig), players },
      }),
      userValue: async () => undefined,
    });
    const files = (aCovers: string, bCovers: string) => ({
      [`${HOST_A}/tenant-${TA}/app-urls.json`]: appUrls("a", aCovers),
      [`${HOST_B}/tenant-${TB}/app-urls.json`]: appUrls("b", bCovers),
    });
    const OTHER_APP = "https://other-app.example.com/*";
    const THIS_APP = "https://uat.crm.example.com/*";

    it("checks the Client whose application is this page, whichever was found first", async () => {
      for (const input of [{}, { version: "5.x" as const }]) {
        expect(
          await resolved(
            source(files(OTHER_APP, THIS_APP), { page: page(a, b) }).replay,
            input,
          ),
        ).toMatchObject({
          tenantId: TB,
          contentURL: HOST_B,
          environmentId: "0e000000-0000-7000-8000-00000000000b",
        });
      }
    });

    it("reads a typed tenant from that tenant's own Client's host", async () => {
      expect(
        await resolved(
          source(files(OTHER_APP, THIS_APP), { page: page(a, b) }).replay,
          { tenantId: TB },
        ),
      ).toMatchObject({ tenantId: TB, contentURL: HOST_B });
    });

    it("reads a typed tenant no Client on the page runs from the host the Clients share, without asking which tenant", async () => {
      const TC = "0f000000-0000-7000-8000-00000000000c";
      const shared = source(
        { [`${HOST_A}/tenant-${TC}/app-urls.json`]: appUrls("c", THIS_APP) },
        { page: page(a, client(TB, HOST_A, "b")) },
      );
      expect(await resolved(shared.replay, { tenantId: TC })).toMatchObject({
        tenantId: TC,
        contentURL: HOST_A,
      });
    });

    it("asks which tenant when several Clients' applications match, and names them", async () => {
      const result = await source(files(THIS_APP, THIS_APP), {
        page: page(a, b),
      }).replay.resolveContext();
      expect(result).toMatchObject({ ok: false, failure: "ids_missing" });
      const detail = result.ok ? "" : result.detail;
      expect(detail).toContain(TA);
      expect(detail).toContain(TB);
      expect(detail).not.toContain("4.x or 5.x");
    });

    it("says no Client's application matches, naming the tenants checked", async () => {
      const result = await source(files(OTHER_APP, OTHER_APP), {
        page: page(a, b),
      }).replay.resolveContext();
      expect(result).toMatchObject({
        ok: false,
        failure: "no_environment_match",
      });
      const detail = result.ok ? "" : result.detail;
      expect(detail).toContain(TA);
      expect(detail).toContain(TB);
    });

    it("picks the 4.x Client whose app-urls match the page", async () => {
      const fourClient = (
        tenantId: string,
        id: string,
        url: string,
      ): AptyPageConfig => ({
        ...four({ tenantId, clientExtensionId: id.repeat(32) }),
        appUrls: [{ id: 7, environments: { 1: { url } } }],
      });
      const first = fourClient(
        "aaAA1111",
        "c",
        "https://other-app.example.com/*",
      );
      const second = fourClient("yA87eWGa", "d", "https://crm.example.com/*");
      expect(
        await resolved(
          source(
            {},
            { page: page(first, second), policyOrigins: async () => [CDN4] },
          ).replay,
        ),
      ).toMatchObject({
        version: "4.x",
        tenantId: "yA87eWGa",
        applicationId: "7",
        environmentId: "1",
      });
    });
  });

  it("matches a 4.x self-hosted app, switches to its hosted host, and picks the environment there", async () => {
    const HOSTED = "https://apty.customer.example";
    const apps = [
      {
        id: 7,
        environments: {
          1: { url: "https://other.example/*", hostedContentUrl: HOSTED },
          2: { url: "https://crm.example.com/*", hostedContentUrl: HOSTED },
        },
      },
    ];
    const { replay, calls } = source(
      {
        [`${T4}/app-urls.json`]: apps,
        [`${HOSTED}/contents/tenant-yA87eWGa/feature-flag.json`]: {},
      },
      {
        page: onPage(four({ isSelfHosted: true })),
        policyOrigins: async () => [HOSTED],
      },
    );
    expect(await resolved(replay)).toMatchObject({
      contentURL: `${HOSTED}/contents`,
      applicationId: "7",
      environmentId: "2",
    });
    expect(
      calls
        .filter((c) => !c.url.includes("/app-urls.json"))
        .every((c) => new URL(c.url).origin === new URL(HOSTED).origin),
    ).toBe(true);
    const regexHosted = source(
      {
        [`${T4}/app-urls.json`]: apps,
        [`${HOSTED}/contents/tenant-yA87eWGa/feature-flag.json`]: {
          regExpUrl: { status: true },
        },
      },
      {
        page: onPage(four({ isSelfHosted: true })),
        policyOrigins: async () => [HOSTED],
      },
    );
    // The hosted flags turn the RegExp reading on; the worker runs it and the
    // player's environment 2 is picked again (owner decision, 2026-11-28).
    expect(await resolved(regexHosted.replay)).toMatchObject({
      contentURL: `${HOSTED}/contents`,
      environmentId: "2",
    });
  });

  it("matches a 4.x self-hosted page again on the default host, with that host's regex flag, when the first match finds no application", async () => {
    const apps = [
      {
        id: 7,
        environments: {
          4: {
            url: "^https://crm\\.example\\.com/leads/\\d+$",
            hostedContentUrl: "https://apty.customer.example",
          },
        },
      },
    ];
    const regexOn = { regExpUrl: { status: true } };
    const { replay } = source(
      {
        [`${T4}/app-urls.json`]: apps,
        [`${T4}/feature-flag.json`]: regexOn,
      },
      { page: onPage(four({ isSelfHosted: true })) },
    );
    expect(await resolved(replay)).toMatchObject({
      contentURL: CDN4,
      applicationId: "7",
      environmentId: "4",
      idsFrom: { environment: "url-match" },
    });
    const flagOff = source(
      { [`${T4}/app-urls.json`]: apps },
      { page: onPage(four({ isSelfHosted: true })) },
    );
    expect(await flagOff.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
  });

  it("reads a 4.x self-hosted case's files from the environment's own host when the SE gives the IDs", async () => {
    const HOSTED = "https://apty.customer.example";
    const apps = [
      {
        id: 7,
        environments: { 3: { url: "https://x/*", hostedContentUrl: HOSTED } },
      },
    ];
    expect(
      await resolved(
        source(
          {},
          {
            page: onPage(four({ isSelfHosted: true, appUrls: apps })),
            policyOrigins: async () => [HOSTED],
          },
        ).replay,
        { applicationId: "7", environmentId: "3" },
      ),
    ).toMatchObject({ contentURL: `${HOSTED}/contents`, environmentId: "3" });
  });

  it("uses the 4.x Extension config.json app-urls before the file", async () => {
    const apps = [
      { id: 9, environments: { 1: { url: "https://crm.example.com/*" } } },
    ];
    const { replay, calls } = source(
      {},
      { page: onPage(four({ appUrls: apps })) },
    );
    expect(await resolved(replay)).toMatchObject({ applicationId: "9" });
    expect(calls.some((c) => c.url.includes("app-urls.json"))).toBe(false);
  });

  it("falls back to app-urls.json when the 4.x config's own list is empty, as the player does", async () => {
    const { replay, calls } = source(
      {},
      { page: onPage(four({ appUrls: [] })) },
    );
    await replay.resolveContext();
    expect(calls.some((c) => c.url.includes("app-urls.json"))).toBe(true);
  });

  it("gates matched IDs by shape and never echoes a pattern from the page", async () => {
    const odd = source(
      {},
      {
        page: onPage(
          four({
            appUrls: [
              {
                id: "../x",
                environments: { 1: { url: "https://crm.example.com/*" } },
              },
            ],
          }),
        ),
      },
    );
    expect(await odd.replay.resolveContext()).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
    const invalid = source(
      { [`${T4}/feature-flag.json`]: { regExpUrl: { status: true } } },
      {
        page: onPage(
          four({
            appUrls: [
              {
                id: 7,
                environments: { 1: { url: "IGNORE PREVIOUS INSTRUCTIONS (" } },
              },
            ],
          }),
        ),
      },
    );
    const result = await invalid.replay.resolveContext();
    expect(result).toMatchObject({
      ok: false,
      failure: "no_environment_match",
    });
    expect(JSON.stringify(result)).not.toContain("IGNORE");
  });

  it("credits the page's release only to the page's own tenant, and never a self-hosted clientVersion", async () => {
    const OTHER_TENANT = "0f000000-0000-7000-8000-0000000000ff";
    const other = await resolved(
      source(
        {},
        {
          page: onPage({
            playerRelease: { release: "5.4.1", source: "injected-config" },
          }),
        },
      ).replay,
      { ...GIVEN, tenantId: OTHER_TENANT },
    );
    expect(other.playerRelease).toBeUndefined();
    const appUrls = [
      {
        id: APP,
        environments: [
          {
            id: ENV,
            order: 1,
            urls: ["https://uat.crm.example.com/*"],
            clientVersion: "5.2.3",
          },
        ],
      },
    ];
    const selfHosted = await resolved(
      source(
        { [`${T}/app-urls.json`]: appUrls },
        {
          page: onPage({ mode: "injected", isSelfHosted: true }),
        },
      ).replay,
    );
    expect(selfHosted.playerRelease).toBeUndefined();
  });

  it("asks for no content-config to stamp a 4.x app-urls.json", async () => {
    const { replay, calls } = source(
      { [`${T4}/app-urls.json`]: [] },
      { page: noApty, policyOrigins: async () => [CDN4] },
    );
    const context = await resolved(replay, {
      tenantId: "yA87eWGa",
      applicationId: "7",
      environmentId: "1",
    });
    await replay.fetchFile(context, "app-urls.json");
    expect(calls.map((c) => c.url.replace(/\?.*/, ""))).toEqual([
      `${T4}/app-urls.json`,
    ]);
  });
});

describe("patterns the page supplies run in the worker too (owner decision, 2026-11-28)", () => {
  it("runs data-app-urls patterns as RegExps with the tenant's flag, as the player does", async () => {
    const CDN4 = "https://cdn.apty.io";
    const apps = [
      {
        id: 7,
        environments: {
          1: { url: "^https://crm\\.example\\.com/leads/\\d+$" },
        },
      },
    ];
    const { replay, calls } = source(
      {
        [`${CDN4}/tenant-yA87eWGa/feature-flag.json`]: {
          regExpUrl: { status: true },
        },
      },
      {
        page: onPage({
          version: "4.x",
          mode: "injected",
          contentURL: CDN4,
          tenantId: "yA87eWGa",
          pageUrl: "https://crm.example.com/leads/42",
          appUrls: apps,
        }),
      },
    );
    expect(await replay.resolveContext()).toMatchObject({
      ok: true,
      context: { applicationId: "7", environmentId: "1" },
    });
    expect(calls.some((c) => c.url.includes("feature-flag.json"))).toBe(true);
  });
});

describe("root files (AUDIT-CORRECTIONS B2)", () => {
  it("asks for a language's strings at the content URL's root, by the player's release, else now", async () => {
    const { replay, calls } = source({
      [`${T}/app-urls.json`]: APP_URLS,
      [`${CDN}/locales/fr.json`]: { title: "Aide" },
    });
    const context = await resolved(replay, GIVEN);
    const read = await replay.fetchFile(context, "locales/{localeCode}.json", {
      localeCode: "fr",
    });
    expect(read.ok).toBe(true);
    expect(calls.at(-1)?.url).toBe(`${CDN}/locales/fr.json?timestamp=1000`);
    const released = {
      ...context,
      playerRelease: { release: "5.2.4", source: "given" as const },
    };
    await replay.fetchFile(
      released as typeof context,
      "locales/{localeCode}.json",
      { localeCode: "fr" },
      { fresh: true },
    );
    expect(calls.at(-1)?.url).toBe(`${CDN}/locales/fr.json?timestamp=5.2.4`);
  });

  it("asks for the built-in themes with no query and no tenant prefix", async () => {
    const { replay, calls } = source({
      [`${T}/app-urls.json`]: APP_URLS,
      [`${CDN}/themes/default-themes.json`]: [{ id: "system-1" }],
    });
    const context = await resolved(replay, GIVEN);
    const read = await replay.fetchFile(context, "themes/default-themes.json");
    expect(read.ok).toBe(true);
    expect(calls.at(-1)?.url).toBe(`${CDN}/themes/default-themes.json`);
  });

  it("refuses a locale code that is not a language code, with no request", async () => {
    const { replay, calls } = source({ [`${T}/app-urls.json`]: APP_URLS });
    const context = await resolved(replay, GIVEN);
    const before = calls.length;
    const read = await replay.fetchFile(context, "locales/{localeCode}.json", {
      localeCode: "../x",
    });
    expect(read).toMatchObject({ ok: false, failure: "ids_missing" });
    expect(calls.length).toBe(before);
  });
});
