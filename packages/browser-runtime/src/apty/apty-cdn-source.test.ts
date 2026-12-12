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

import { resetRedactionModeForTests } from "../runtime/redaction-mode";
import { createCdnResourceSource, newestChatId } from "./apty-cdn-source";
import { DAPTY_FILES } from "./diagnosis/dapty-conversation";
import { loadDaptyFrom } from "./diagnosis/dapty-loader";
import { loadEvidenceFrom } from "./diagnosis/loader";
import type { AptyPage, AptyPageProbe } from "./probes/tab-page";
import {
  createReplaySource,
  MAX_REPLAY_FILE_BYTES,
} from "./replay/content-source";

const CDN = "https://client.apty.ai";
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const T = `${CDN}/tenant-${TENANT}`;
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

const appData = (ident?: Record<string, unknown>) => ({
  id: APP,
  config: {
    widgetConfig: { features: { aiAssistant: true } },
    ...(ident ? { userIdentificationConfig: ident } : {}),
  },
});

const STORED = {
  id: "0197aaaa-0000-7000-8000-000000000002",
  name: "Reports",
  messages: [
    {
      id: "m1",
      role: "user",
      content: "Where are reports? jane.doe@example.com",
    },
    {
      id: "m2",
      role: "assistant",
      content: "Try this.",
      suggestions: [{ id: "0c05", name: "Export a report", type: "workflow" }],
    },
  ],
};

/**
 * The CDN files, served to the case's replay source (SE flow WP3). The
 * replay also reads content-config.json for each request's `?timestamp=`;
 * those reads are answered here and kept out of `requested` and `fetchImpl`,
 * so the assertions below name the files the check asked for.
 */
function cdn(files: Record<string, unknown>) {
  const requested: string[] = [];
  const counted = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(init?.credentials).toBe("omit");
      requested.push(url.replace(/\?timestamp=\d+$/, ""));
      const path = url.replace(/\?timestamp=\d+$/, "");
      if (!(path in files)) return new Response("missing", { status: 404 });
      const body = files[path];
      if (body instanceof Error) throw body;
      return new Response(
        typeof body === "string" ? body : JSON.stringify(body),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    },
  );
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) =>
    /\/content-config\.json(\?|$)/.test(String(input))
      ? new Response("{}", { status: 200 })
      : counted(input, init)) as unknown as typeof fetch;
  const counter = counted as unknown as typeof fetch;
  servedBy.set(counter, fetchImpl);
  return { fetchImpl: counter, requested };
}
const servedBy = new WeakMap<typeof fetch, typeof fetch>();

/** The source as WP3 builds it: the page, and the case's replay over the same page. */
function cdnSource(options: {
  page: AptyPage;
  files: readonly string[];
  storedChats?: boolean;
  fetchImpl: typeof fetch;
  policyOrigins?: () => Promise<readonly string[]>;
}) {
  return createCdnResourceSource({
    page: options.page,
    files: options.files,
    storedChats: options.storedChats,
    replay: createReplaySource({
      page: options.page,
      fetchImpl: servedBy.get(options.fetchImpl) ?? options.fetchImpl,
      policyOrigins: options.policyOrigins,
    }),
  });
}

function page(
  probe: AptyPageProbe = {
    ok: true,
    config: {
      mode: "extension",
      contentURL: CDN,
      tenantId: TENANT,
      pageUrl: PAGE,
      clientExtensionId: "a".repeat(32),
    },
  },
  user?: string,
): AptyPage & { userValue: ReturnType<typeof vi.fn> } {
  return {
    probe: async () => probe,
    userValue: vi.fn(async () => user),
  };
}

const ENV_FILES = (extra: Record<string, unknown> = {}) => ({
  [`${T}/app-urls.json`]: APP_URLS,
  [`${T}/app-${APP}/app-data.json`]: appData(),
  [`${T}/app-${APP}/env-${ENV}/workflow.json`]: [
    { id: "0c05", sourceId: "0c05", name: "Export a report" },
  ],
  [`${T}/app-${APP}/env-${ENV}/knowledge-content.json`]: [],
  [`${T}/app-${APP}/env-${ENV}/rule.json`]: [],
  ...extra,
});

beforeEach(() => {
  settings.value = { redactionMode: "strict", networkBodyCaptureDenyList: [] };
  resetRedactionModeForTests();
});

describe("newestChatId", () => {
  it("takes the chat updated last, and skips an id that is not a plain path segment", () => {
    expect(
      newestChatId({
        chats: [
          { id: "old", lastUpdate: "2026-10-01T00:00:00Z" },
          { id: "../evil", lastUpdate: "2026-12-01T00:00:00Z" },
          { id: "new", lastUpdate: "2026-10-31T00:00:00Z" },
        ],
      }),
    ).toBe("new");
    expect(newestChatId({ chats: [] })).toBeUndefined();
    expect(
      newestChatId({
        chats: [{ id: "..", lastUpdate: "2026-12-01T00:00:00Z" }],
      }),
    ).toBeUndefined();
  });
});

describe("createCdnResourceSource", () => {
  it("reads the content files at the tenant, application and environment paths the Client uses", async () => {
    const { fetchImpl, requested } = cdn(ENV_FILES());
    const source = cdnSource({
      page: page(),
      files: DAPTY_FILES,
      fetchImpl,
    });

    const evidence = await loadEvidenceFrom(source, DAPTY_FILES);

    expect(requested).toEqual([
      `${T}/app-urls.json`,
      `${T}/app-${APP}/app-data.json`,
      `${T}/app-${APP}/env-${ENV}/workflow.json`,
      `${T}/app-${APP}/env-${ENV}/knowledge-content.json`,
      `${T}/app-${APP}/env-${ENV}/rule.json`,
    ]);
    expect(evidence.connection).toEqual({ ok: true });
    expect(evidence.envId).toBe(`env-${ENV}`);
    expect(evidence.files["workflow.json"]?.status).toBe("ok");
    expect(evidence.files["knowledge-content.json"]?.status).toBe("empty");
  });

  it("reads the newest stored chat, with its suggestions' ids, when the page holds the user's ID", async () => {
    const chats = `${T}/app-${APP}/users/u-7/widget-chat`;
    const { fetchImpl, requested } = cdn(
      ENV_FILES({
        [`${T}/app-${APP}/app-data.json`]: appData({
          type: "WindowStorage",
          value: "user.id",
        }),
        [`${chats}/chat-list.json`]: {
          chats: [{ id: STORED.id, lastUpdate: "2026-10-31T00:00:00Z" }],
        },
        [`${chats}/${STORED.id}.json`]: STORED,
      }),
    );
    const tab = page(undefined, "u-7");
    const source = cdnSource({
      page: tab,
      files: DAPTY_FILES,
      storedChats: true,
      fetchImpl,
    });

    const evidence = await loadDaptyFrom(source, "cdn");

    expect(tab.userValue).toHaveBeenCalledWith("WindowStorage", "user.id");
    expect(requested).toContain(`${chats}/${STORED.id}.json`);
    expect(await source.storedChat()).toBe("read");
    expect(evidence.source).toBe("cdn");
    expect(evidence.turns.map((t) => t.role)).toEqual(["user", "assistant"]);
    expect(evidence.turns[0]?.text).not.toContain("jane.doe@example.com");
    expect(evidence.turns[1]?.suggestions).toEqual([
      { id: "0c05", name: "Export a report", type: "workflow" },
    ]);
  });

  it("asks nothing of the page and fetches no chat when users are known by an Apty ID only the Client holds", async () => {
    const { fetchImpl, requested } = cdn(ENV_FILES());
    const tab = page();
    const source = cdnSource({
      page: tab,
      files: DAPTY_FILES,
      storedChats: true,
      fetchImpl,
    });

    await source.listResources();

    expect(await source.storedChat()).toBe("apty-id");
    expect(tab.userValue).not.toHaveBeenCalled();
    expect(requested.some((u) => u.includes("/widget-chat/"))).toBe(false);
  });

  it("fetches no chat for a user value that is missing or would change the path", async () => {
    const files = ENV_FILES({
      [`${T}/app-${APP}/app-data.json`]: appData({
        type: "LocalStorage",
        value: "uid",
      }),
    });
    for (const user of [undefined, "../../other-tenant"]) {
      const { fetchImpl, requested } = cdn(files);
      const source = cdnSource({
        page: page(undefined, user),
        files: DAPTY_FILES,
        storedChats: true,
        fetchImpl,
      });
      await source.listResources();
      expect(await source.storedChat()).toBe("no-user-value");
      expect(requested.some((u) => u.includes("/widget-chat/"))).toBe(false);
    }
  });

  it("withholds the stored chat's body when /widget-chat/ is on the body deny list", async () => {
    settings.value = {
      redactionMode: "strict",
      networkBodyCaptureDenyList: ["/widget-chat/"],
    };
    resetRedactionModeForTests();
    const chats = `${T}/app-${APP}/users/u-7/widget-chat`;
    const { fetchImpl } = cdn(
      ENV_FILES({
        [`${T}/app-${APP}/app-data.json`]: appData({
          type: "SessionStorage",
          value: "uid",
        }),
        [`${chats}/chat-list.json`]: { chats: [{ id: STORED.id }] },
        [`${chats}/${STORED.id}.json`]: STORED,
      }),
    );

    const evidence = await loadDaptyFrom(
      cdnSource({
        page: page(undefined, "u-7"),
        files: DAPTY_FILES,
        storedChats: true,
        fetchImpl,
      }),
      "cdn",
    );

    expect(evidence.turns).toEqual([]);
  });

  it("reads a workflow's steps file at the environment, and never a name that would change the path", async () => {
    const { fetchImpl, requested } = cdn(
      ENV_FILES({ [`${T}/app-${APP}/env-${ENV}/workflow-0c05.json`]: [] }),
    );
    const source = cdnSource({
      page: page(),
      files: ["workflow-0c05.json", "../../other-tenant/rule.json"],
      fetchImpl,
    });

    await source.listResources();

    expect(requested).toEqual([
      `${T}/app-urls.json`,
      `${T}/app-${APP}/env-${ENV}/workflow-0c05.json`,
    ]);
  });

  it("reports Apty as not found, and calls nothing, without a usable config", async () => {
    for (const probe of [
      { ok: false, reason: "no-apty" } as const,
      {
        ok: true,
        config: {
          mode: "injected",
          contentURL: "http://client.apty.ai",
          tenantId: TENANT,
          pageUrl: PAGE,
        },
      } as const,
    ]) {
      const { fetchImpl } = cdn({});
      const source = cdnSource({
        page: page(probe),
        files: DAPTY_FILES,
        fetchImpl,
      });
      const evidence = await loadEvidenceFrom(source, DAPTY_FILES);
      expect(evidence.connection.ok).toBe(false);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("names a file whose request failed or whose body is too large, and fetches once for both readers", async () => {
    const { fetchImpl } = cdn(
      ENV_FILES({
        [`${T}/app-${APP}/env-${ENV}/workflow.json`]: new Error(
          "net::ERR_FAILED",
        ),
        [`${T}/app-${APP}/env-${ENV}/rule.json`]: "x".repeat(
          MAX_REPLAY_FILE_BYTES + 1,
        ),
      }),
    );
    const source = cdnSource({
      page: page(),
      files: DAPTY_FILES,
      fetchImpl,
    });

    const evidence = await loadEvidenceFrom(source, DAPTY_FILES);
    await loadDaptyFrom(source, "cdn");

    expect(evidence.files["workflow.json"]?.status).toBe("failed");
    expect(evidence.files["rule.json"]?.status).not.toBe("ok");
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
});

describe("createCdnResourceSource host gate (AUDIT-CORRECTIONS A1)", () => {
  it("calls no host the page names off Apty's content domain unless the policy lists it", async () => {
    const config = {
      mode: "extension" as const,
      contentURL: "https://intranet.example",
      tenantId: TENANT,
      pageUrl: PAGE,
    };
    const blocked = cdn({});
    const refusedSource = cdnSource({
      page: page({ ok: true, config }),
      files: ["workflow.json"],
      fetchImpl: blocked.fetchImpl,
    });
    const refused = await refusedSource.listResources();
    // Apty is still reported on the page: only its files are withheld.
    expect(await refusedSource.probe()).toMatchObject({
      ok: true,
      config: { mode: "extension" },
    });
    expect(refused).toMatchObject({ ok: false, error: "host-not-allowed" });
    expect(blocked.requested).toHaveLength(0);

    const listed = cdn({});
    await cdnSource({
      page: page({ ok: true, config }),
      files: ["workflow.json"],
      policyOrigins: async () => ["https://intranet.example"],
      fetchImpl: listed.fetchImpl,
    }).listResources();
    expect(listed.requested.length).toBeGreaterThan(0);
  });
});

describe("createCdnResourceSource and a 4.x player (WP3)", () => {
  it("reads a 4.x player's files through the replay, at the environment the page's app-urls match", async () => {
    const T4 = "https://cdn.apty.io/tenant-yA87eWGa";
    const requests = cdn({ [`${T4}/app-9/env-1/flow.json`]: [] });
    const source = cdnSource({
      page: page({
        ok: true,
        config: {
          version: "4.x",
          mode: "extension",
          contentURL: "https://cdn.apty.io",
          tenantId: "yA87eWGa",
          pageUrl: PAGE,
          appUrls: [
            {
              id: 9,
              environments: { 1: { url: "https://uat.crm.example.com/*" } },
            },
          ],
        },
      }),
      files: ["flow.json"],
      fetchImpl: requests.fetchImpl,
    });
    expect(await source.listResources()).toMatchObject({ ok: true });
    expect(requests.requested.map((u) => u.replace(/\?.*$/, ""))).toContain(
      `${T4}/app-9/env-1/flow.json`,
    );
    expect(await source.probe()).toMatchObject({
      ok: true,
      config: { version: "4.x" },
    });
  });
});

describe("Re-check through the CDN source (D-3)", () => {
  it("asks the host again for a file the case already read, only when the source is fresh", async () => {
    const { fetchImpl, requested } = cdn(ENV_FILES());
    const replay = createReplaySource({
      page: page(),
      fetchImpl: servedBy.get(fetchImpl) ?? fetchImpl,
    });
    const read = (fresh?: boolean) =>
      createCdnResourceSource({
        page: page(),
        files: ["workflow.json"],
        replay,
        ...(fresh === undefined ? {} : { fresh }),
      }).listResources();
    const workflow = `${T}/app-${APP}/env-${ENV}/workflow.json`;

    await read();
    await read();
    expect(requested.filter((u) => u === workflow)).toHaveLength(1);

    await read(true);
    expect(requested.filter((u) => u === workflow)).toHaveLength(2);
  });
});

describe("another application's list through the CDN source (A-10b)", () => {
  const APP_Y = "0b000000-0000-7000-8000-00000000000b";
  const ENV_Y = "0e000000-0000-7000-8000-00000000000b";

  it("reads it for the page's tenant and host with the other IDs, once per case", async () => {
    const { fetchImpl, requested } = cdn(
      ENV_FILES({
        [`${T}/app-${APP_Y}/env-${ENV_Y}/workflow.json`]: [
          { id: "y1", sourceId: "y1", name: "Take a tour" },
        ],
      }),
    );
    const source = cdnSource({
      page: page(),
      files: ["workflow.json"],
      fetchImpl,
    });
    await source.listResources();
    const ids = { applicationId: APP_Y, environmentId: ENV_Y };
    const read = await source.fetchForApplication(ids, "workflow.json");
    await source.fetchForApplication(ids, "workflow.json");
    expect(read).toMatchObject({
      ok: true,
      json: [{ id: "y1", sourceId: "y1", name: "Take a tour" }],
    });
    expect(requested.filter((u) => u.includes(`app-${APP_Y}`))).toEqual([
      `${T}/app-${APP_Y}/env-${ENV_Y}/workflow.json`,
    ]);
  });

  it("refuses a file outside the catalogue, and reads nothing when the page shows no context", async () => {
    const { fetchImpl, requested } = cdn(ENV_FILES());
    const source = cdnSource({
      page: page(),
      files: ["workflow.json"],
      fetchImpl,
    });
    const ids = { applicationId: APP, environmentId: ENV };
    expect(await source.fetchForApplication(ids, "secret.json")).toMatchObject({
      ok: false,
      failure: "unknown_file",
    });
    const before = requested.length;
    const none = cdnSource({
      page: page({ ok: false, reason: "no-apty" }),
      files: ["workflow.json"],
      fetchImpl,
    });
    expect(
      await none.fetchForApplication(ids, "workflow.json"),
    ).toBeUndefined();
    expect(requested.length).toBe(before);
  });
});
