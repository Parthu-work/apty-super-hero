import type { KbPackUsability } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { type PreflightDeps, preflightJson, runPreflight } from "./preflight";

const AGENT_ID = "bpiondflhhdplemamgggcdajclmoeple";
const CLIENT_ID = "abcdefghijklmnopabcdefghijklmnop";

function deps(overrides: Partial<PreflightDeps> = {}): PreflightDeps {
  return {
    loadSettings: async () => ({
      aiProvider: "openai",
      aiToken: "sk-test",
      aiModel: "model-x",
      redactionMode: "strict",
      networkBodyCaptureDenyList: ["/users/"],
    }),
    testConnection: async () => ({ latencyMs: 120, toolCalling: "yes" }),
    clientId: async () => CLIENT_ID,
    clientInstalled: async () => true,
    clientStatus: async () => ({ status: "ok", running: true }),
    clientResources: async () => ({ ok: true, count: 3 }),
    agentId: () => AGENT_ID,
    pageTab: async () => ({
      id: 7,
      url: "https://app.example.com/orders?id=4",
    }),
    frames: async () => [
      {
        frameId: 0,
        url: "https://app.example.com/",
        answered: true,
        bridgeSeen: true,
      },
      {
        frameId: 3,
        url: "https://cdn.example.net/x",
        answered: true,
        bridgeSeen: true,
      },
    ],
    bridgeRegistered: async () => true,
    bridgeAllowedOn: () => true,
    clipboardPermission: async () => "granted",
    contentScriptStorage: async () => "blocked",
    knowledgeBase: async () => [PACK_INFO],
    orgPolicy: async () => ({
      kind: "active",
      // The Client checks below need the record allowed (SE flow WP3).
      policy: {
        kbToModel: "approved",
        allowedProviders: ["openai"],
        aptyClientRecord: "optional",
      },
    }),
    kbEgress: async () => ({
      decision: { allowed: true, reason: "approved" },
      destination: {
        provider: "openai",
        origin: "https://api.openai.com",
        model: "model-x",
      },
    }),
    now: () => new Date("2026-03-10T00:00:00.000Z"),
    ...overrides,
  };
}

const PACK_INFO = {
  aptyVersion: "5.x" as const,
  site: "fixture.atlassian.net",
  space: "FX",
  label: "rag-card",
  cardCount: 12,
  stubCount: 0,
  chunkCount: 48,
  builtAt: "2026-03-01T00:00:00.000Z",
  importedAt: "2026-03-02T00:00:00.000Z",
  mode: "bm25" as const,
  calibrated: true,
  sha256: "a".repeat(64),
  classifierRevision: 2,
};

async function check(id: string, overrides: Partial<PreflightDeps> = {}) {
  const checks = await runPreflight(deps(overrides));
  const found = checks.find((c) => c.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

describe("runPreflight: the organization policy rows (KB-RAG K22)", () => {
  it("names an invalid policy's reason, and refuses every destination", async () => {
    const policy = {
      orgPolicy: async () => ({
        kind: "invalid" as const,
        reason: '"typo" is not a policy key',
      }),
      kbEgress: async () => ({
        decision: { allowed: false, reason: "invalid-policy" as const },
      }),
    };
    const org = await check("org-policy", policy);
    expect(org.status).toBe("fail");
    expect(org.detail).toBe(
      'Invalid: "typo" is not a policy key. No AI request is made and KB text is withheld until it is fixed.',
    );
    const destination = await check("ai-destination", policy);
    expect(destination.status).toBe("fail");
    expect(destination.detail).toMatch(/cannot be used/);
    expect((await check("kb-to-ai", policy)).detail).toMatch(/^Withheld/);
  });

  it("says when there is no policy, and that the destination is not restricted", async () => {
    const none = {
      orgPolicy: async () => ({ kind: "none" as const }),
      kbEgress: async () => ({
        decision: { allowed: false, reason: "policy-off" as const },
      }),
    };
    expect((await check("org-policy", none)).status).toBe("info");
    expect((await check("ai-destination", none)).detail).toBe(
      "openai, https://api.openai.com, model-x: no policy restricts it.",
    );
    expect((await check("kb-to-ai", none)).detail).toBe(
      "Withheld: card text is shown in the panel only; the model gets the card ids.",
    );
  });

  it("names a destination off the allow-lists, and where KB text may go", async () => {
    const refused = await check("ai-destination", {
      orgPolicy: async () => ({
        kind: "active" as const,
        policy: { allowedProviders: ["azure" as const] },
      }),
    });
    expect(refused.status).toBe("fail");
    expect(refused.detail).toBe(
      "openai, https://api.openai.com, model-x: This AI provider is not allowed by your organization. Allowed: azure.",
    );
    expect((await check("kb-to-ai")).detail).toBe(
      "Allowed to openai, https://api.openai.com, model-x by your organization's policy, and recorded in Data handling.",
    );
    expect(
      (
        await check("kb-to-ai", {
          kbEgress: async () => ({
            decision: { allowed: true, reason: "demo" as const },
          }),
        })
      ).detail,
    ).toMatch(/^Demo packs only/);
  });
});

describe("runPreflight: the Apty Client with its record off (SE flow WP3)", () => {
  it("says the Client is not used, and asks it nothing", async () => {
    const clientId = vi.fn(async () => "a".repeat(32));
    const clientStatus = vi.fn();
    const checks = await runPreflight(
      deps({
        orgPolicy: async () => ({ kind: "active", policy: {} }),
        clientId,
        clientStatus,
      }),
    );

    expect(checks.find((c) => c.id === "apty-client")).toMatchObject({
      status: "info",
      detail: "Not used: the Agent reads Apty's published files itself.",
    });
    expect(clientId).not.toHaveBeenCalled();
    expect(clientStatus).not.toHaveBeenCalled();
  });
});

describe("runPreflight", () => {
  it("passes everything when every dependency is healthy", async () => {
    const checks = await runPreflight(deps());
    expect(checks.map((c) => [c.id, c.status])).toEqual([
      ["org-policy", "pass"],
      ["ai-destination", "pass"],
      ["kb-to-ai", "pass"],
      ["ai-provider", "pass"],
      ["apty-client", "pass"],
      ["agent-id", "pass"],
      ["bound-tab", "pass"],
      ["console-bridge", "pass"],
      ["clipboard", "pass"],
      ["storage-access", "pass"],
      ["data-handling", "pass"],
      ["knowledge-base", "pass"],
    ]);
    expect(checks[3]?.detail).toBe(
      "model-x answered in 120 ms and calls tools.",
    );
    expect(checks[5]?.fix).toBe(AGENT_ID);
  });

  it("fails without an API key, before calling the provider", async () => {
    const testConnection = vi.fn();
    const result = await check("ai-provider", {
      loadSettings: async () => ({ aiModel: "m" }),
      testConnection,
    });
    expect(result).toMatchObject({ status: "fail", section: "ai-provider" });
    expect(result.fix).toMatch(/enter the API key and a model/);
    expect(testConnection).not.toHaveBeenCalled();
  });

  it.each([
    ["no", "fail", /supports function \(tool\) calling/],
    ["unknown", "warn", /Run Test Connection/],
  ] as const)("reports tool calling %s as %s", async (toolCalling, status, fix) => {
    const result = await check("ai-provider", {
      testConnection: async () => ({ latencyMs: 5, toolCalling }),
    });
    expect(result.status).toBe(status);
    expect(result.fix).toMatch(fix);
  });

  it("names a provider that does not answer", async () => {
    const result = await check("ai-provider", {
      testConnection: async () => {
        throw new Error("401: Incorrect API key provided");
      },
    });
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("401: Incorrect API key provided");
  });

  it.each([
    [
      "no_receiver",
      new RegExp(`Add "${AGENT_ID}" to externally_connectable.ids`),
    ],
    ["no_response", /Install the Agent bridge module/],
    ["timeout", /never answered/],
  ] as const)("gives the specific fix for a Client failure: %s", async (peerFailure, fix) => {
    const result = await check("apty-client", {
      clientStatus: async () => ({
        status: "unavailable",
        peerFailure,
        error: "Chrome said no.",
      }),
    });
    expect(result).toMatchObject({ status: "fail", detail: "Chrome said no." });
    expect(result.fix).toMatch(fix);
  });

  it("fails without a Client ID and with an uninstalled Client", async () => {
    expect(
      (await check("apty-client", { clientId: async () => undefined })).fix,
    ).toMatch(/click Detect/);
    const missing = await check("apty-client", {
      clientInstalled: async () => false,
    });
    expect(missing.detail).toBe(
      `No enabled extension has the ID ${CLIENT_ID}.`,
    );
  });

  it("warns when the Client answers but cannot list requests", async () => {
    expect(
      (
        await check("apty-client", {
          clientResources: async () => ({ ok: false, count: 0 }),
        })
      ).status,
    ).toBe("warn");
  });

  it("fails without an open web page, and skips the per-frame checks", async () => {
    const frames = vi.fn();
    const checks = await runPreflight(
      deps({ pageTab: async () => null, frames }),
    );
    expect(checks.find((c) => c.id === "bound-tab")).toMatchObject({
      status: "fail",
      detail: "No web page is open.",
    });
    expect(checks.find((c) => c.id === "storage-access")?.status).toBe("warn");
    expect(frames).not.toHaveBeenCalled();
  });

  it("names the frames that do not answer or lack the page script", async () => {
    const overrides: Partial<PreflightDeps> = {
      frames: async () => [
        {
          frameId: 0,
          url: "https://app.example.com/",
          answered: true,
          bridgeSeen: true,
        },
        {
          frameId: 4,
          url: "https://pay.example.org/f",
          answered: false,
          bridgeSeen: false,
        },
      ],
    };
    expect(await check("bound-tab", overrides)).toMatchObject({
      status: "warn",
      detail:
        "app.example.com: 1 of 2 frame(s) answer; not answering: frame 4 (pay.example.org).",
    });
    expect((await check("console-bridge", overrides)).detail).toBe(
      "Running in 1 of 2 frame(s); missing in frame 4 (pay.example.org).",
    );
  });

  it("explains a page script that is off, unregistered or excluded", async () => {
    expect(
      (
        await check("console-bridge", {
          loadSettings: async () => ({ pageHooksEnabled: false }),
        })
      ).status,
    ).toBe("warn");
    expect(
      (await check("console-bridge", { bridgeRegistered: async () => false }))
        .status,
    ).toBe("fail");
    expect(
      (await check("console-bridge", { bridgeAllowedOn: () => false })).fix,
    ).toMatch(/Remove app.example.com/);
  });

  it("fails when a content script can read the extension's storage", async () => {
    expect(
      await check("storage-access", {
        contentScriptStorage: async () => "readable",
      }),
    ).toMatchObject({ status: "fail" });
  });

  it("maps clipboard permission states", async () => {
    expect(
      (await check("clipboard", { clipboardPermission: async () => "prompt" }))
        .status,
    ).toBe("warn");
    expect(
      (await check("clipboard", { clipboardPermission: async () => "denied" }))
        .status,
    ).toBe("fail");
  });

  it("warns when redaction is off and describes data handling", async () => {
    const result = await check("data-handling", {
      loadSettings: async () => ({
        redactionMode: "off",
        networkBodyCaptureEnabled: true,
      }),
    });
    expect(result).toMatchObject({
      status: "warn",
      detail:
        "Response bodies: captured · deny list: 0 entries · redaction: off.",
    });
  });
});

describe("the knowledge base check", () => {
  it("names the loaded pack, with its version, card count, space and build date", async () => {
    expect(await check("knowledge-base")).toMatchObject({
      status: "pass",
      label: "Knowledge base (5.x)",
      detail: "Loaded: 12 cards from space FX, built 2026-03-01.",
      section: "knowledge-base",
    });
  });

  it("gives each loaded version its own row", async () => {
    const checks = await runPreflight(
      deps({
        knowledgeBase: async () => [
          { ...PACK_INFO, aptyVersion: "4.x", space: "A4PKH", stubCount: 3 },
          PACK_INFO,
        ],
      }),
    );
    expect(
      checks
        .filter((c) => c.id === "knowledge-base")
        .map((c) => [c.label, c.status, c.detail]),
    ).toEqual([
      [
        "Knowledge base (4.x)",
        "pass",
        "Loaded: 12 cards from space A4PKH, built 2026-03-01.",
      ],
      [
        "Knowledge base (5.x)",
        "pass",
        "Loaded: 12 cards from space FX, built 2026-03-01.",
      ],
    ]);
  });

  it("reports no pack as information, not a fault, with where to import one", async () => {
    for (const knowledgeBase of [
      async () => [],
      async () => {
        throw new Error("IndexedDB blocked");
      },
    ]) {
      const result = await check("knowledge-base", { knowledgeBase });
      expect(result.status).toBe("info");
      expect(result.detail).toMatch(/^Not loaded\./);
      expect(result.fix).toMatch(/Settings → General → Knowledge base/);
    }
  });

  it("says a pack built before the latest card rules needs a rebuild, and still uses it (KB-RAG K29, P3)", async () => {
    const { classifierRevision: _current, ...old } = PACK_INFO;
    for (const info of [old, { ...PACK_INFO, classifierRevision: 1 }]) {
      const result = await check("knowledge-base", {
        knowledgeBase: async () => [info],
      });
      expect(result).toMatchObject({
        status: "warn",
        detail:
          "Loaded: 12 cards from space FX, built 2026-03-01. Built before the latest card rules: rebuild this pack for the best answers.",
      });
      expect(result.fix).toMatch(/rebuild/);
    }
  });

  it("warns when the pack is older than 30 days", async () => {
    const result = await check("knowledge-base", {
      now: () => new Date("2026-04-01T00:00:00.000Z"),
    });
    expect(result).toMatchObject({
      status: "warn",
      detail: "Loaded: 12 cards from space FX, built 2026-03-01, 31 days ago.",
    });
    expect(result.fix).toMatch(/newer pack/);
    expect(
      (
        await check("knowledge-base", {
          now: () => new Date("2026-03-31T00:00:00.000Z"),
        })
      ).status,
    ).toBe("pass");
  });
});

describe("preflightJson", () => {
  describe("files the visibility checks read (C5)", () => {
    const CONTENT = "https://client.apty.example/tenant-1/app-2/env-3";
    const resources = async () => ({
      ok: true,
      count: 4,
      urls: [
        `${CONTENT}/workflow.json?timestamp=1`,
        `${CONTENT}/segment.json?timestamp=1`,
        "https://client.apty.example/tenant-1/app-urls.json",
        "https://cdn.example.net/theme.css",
      ],
    });
    const withDenyList = (networkBodyCaptureDenyList: string[]) => ({
      clientResources: resources,
      loadSettings: async () => ({
        aiProvider: "openai" as const,
        aiToken: "sk-test",
        aiModel: "model-x",
        networkBodyCaptureDenyList,
      }),
    });

    it("names a host entry that hides every content file", async () => {
      const result = await check(
        "check-files",
        withDenyList(["apty.example", "/users/"]),
      );

      expect(result).toMatchObject({
        status: "warn",
        section: "data-handling",
        detail:
          "The body deny list entry “apty.example” hides app-urls.json, segment.json, workflow.json, so the visibility checks cannot read them.",
        fix: "In Settings → Data handling, remove “apty.example” from the body deny list, or narrow it to the paths you mean.",
      });
    });

    it("passes when no entry covers a content file", async () => {
      const result = await check(
        "check-files",
        withDenyList(["/users/", "theme.css"]),
      );

      expect(result.status).toBe("pass");
    });

    it("is left out when the Client gave no list of calls", async () => {
      const checks = await runPreflight(
        deps({
          clientResources: async () => ({ ok: false, count: 0 }),
        }),
      );

      expect(checks.some((c) => c.id === "check-files")).toBe(false);
    });
  });

  it("redacts every free-text field and keeps ids and statuses", async () => {
    const checks = await runPreflight(deps());
    const json = JSON.parse(
      preflightJson(
        checks,
        (text) => text.replaceAll("example.com", "<host>"),
        new Date(0),
      ),
    );
    expect(json.schema).toBe("apty-preflight/1");
    expect(json.generatedAt).toBe("1970-01-01T00:00:00.000Z");
    expect(JSON.stringify(json)).not.toContain("example.com");
    expect(json.checks[0]).toMatchObject({ id: "org-policy", status: "pass" });
    expect(json.checks[3]).toMatchObject({ id: "ai-provider", status: "pass" });
  });
});

describe("the Knowledge base row with signed packs (KB-RAG K23 P5)", () => {
  const trusted = {
    status: "trusted" as const,
    keyId: "0123456789abcdef",
    name: "Apty KB owner",
    demo: false,
  };

  it("fails for a pack that is not used, with the reason", async () => {
    const result = await check("knowledge-base", {
      knowledgeBase: async () => [
        {
          ...PACK_INFO,
          expiresAt: "2026-03-05T00:00:00.000Z",
          usability: {
            trust: trusted,
            validity: { state: "expired", date: "2026-03-05T00:00:00.000Z" },
            usable: false,
            reason: "expired",
          },
        },
      ],
    });
    expect(result).toMatchObject({
      status: "fail",
      detail: "Not used: the 5.x pack expired on 2026-03-05.",
    });
    expect(result.fix).toMatch(/new, signed pack/);
  });

  it("warns when a pack expires within 7 days, and drops the 30-day warning for a pack with an expiry date", async () => {
    const expiring = await check("knowledge-base", {
      knowledgeBase: async () => [
        {
          ...PACK_INFO,
          expiresAt: "2026-04-05T00:00:00.000Z",
          usability: {
            trust: trusted,
            validity: {
              state: "expiring",
              date: "2026-04-05T00:00:00.000Z",
              daysLeft: 4,
            },
            usable: true,
          },
        },
      ],
      now: () => new Date("2026-04-01T00:00:00.000Z"),
    });
    expect(expiring).toMatchObject({
      status: "warn",
      detail:
        "Loaded: 12 cards from space FX, built 2026-03-01; it expires in 4 days.",
    });
    const current = await check("knowledge-base", {
      knowledgeBase: async () => [
        {
          ...PACK_INFO,
          expiresAt: "2026-06-01T00:00:00.000Z",
          usability: {
            trust: trusted,
            validity: { state: "current", date: "2026-06-01T00:00:00.000Z" },
            usable: true,
          },
        },
      ],
      now: () => new Date("2026-04-15T00:00:00.000Z"),
    });
    expect(current.status).toBe("pass");
  });
});

describe("KB packs up to date (KB-RAG K26 D4)", () => {
  const NOW = new Date("2026-03-10T00:00:00.000Z");
  const sourced =
    (extra = {}) =>
    async () =>
      ({
        kind: "active",
        policy: {
          kbPackSources: { "5.x": "https://packs.example.com/5x.json" },
          ...extra,
        },
      }) as const;
  const usable: KbPackUsability = {
    usable: true,
    trust: {
      status: "trusted",
      keyId: "0123456789abcdef",
      name: "CI",
      demo: false,
    },
    validity: { state: "current", date: null, daysLeft: 50 },
  };
  const record = (outcome: string, at = "2026-03-09T20:00:00.000Z") => ({
    "5.x": {
      version: "5.x" as const,
      host: "packs.example.com",
      lastCheckAt: at,
      lastSuccessAt: "2026-03-09T20:00:00.000Z",
      outcome: outcome as never,
      failures: 0,
    },
  });

  it("is absent with no delivered version", async () => {
    const checks = await runPreflight(
      deps({ kbSyncRecords: async () => ({}) }),
    );
    expect(checks.find((c) => c.id === "kb-delivery")).toBeUndefined();
  });

  it("passes when the delivered pack is current and was checked recently", async () => {
    const result = await check("kb-delivery", {
      orgPolicy: sourced(),
      knowledgeBase: async () => [{ ...PACK_INFO, usability: usable }],
      kbSyncRecords: async () => record("not_modified"),
      now: () => NOW,
    });
    expect(result).toMatchObject({
      label: "KB packs up to date",
      status: "pass",
      detail: "5.x: current, checked 2026-03-09 20:00 (UTC).",
    });
    expect(result.fix).toBeUndefined();
  });

  it("warns when the last check failed while the stored pack works, naming why", async () => {
    const result = await check("kb-delivery", {
      orgPolicy: sourced(),
      knowledgeBase: async () => [{ ...PACK_INFO, usability: usable }],
      kbSyncRecords: async () => record("http_403"),
      now: () => NOW,
    });
    expect(result.status).toBe("warn");
    expect(result.detail).toBe(
      "5.x: the last check failed (HTTP 403: sign in to the pack host); the stored pack still works.",
    );
    expect(result.fix).toMatch(/Check now/);
  });

  it("warns when the pack is expiring, or no check succeeded in twice the interval", async () => {
    expect(
      (
        await check("kb-delivery", {
          orgPolicy: sourced(),
          knowledgeBase: async () => [
            {
              ...PACK_INFO,
              usability: {
                ...usable,
                validity: { state: "expiring", date: null, daysLeft: 4 },
              },
            },
          ],
          kbSyncRecords: async () => record("not_modified"),
          now: () => NOW,
        })
      ).detail,
    ).toBe("5.x: the pack expires in 4 days.");
    const stale = await check("kb-delivery", {
      orgPolicy: sourced({ kbPackCheckHours: 1 }),
      knowledgeBase: async () => [{ ...PACK_INFO, usability: usable }],
      kbSyncRecords: async () => record("unchanged"),
      now: () => NOW,
    });
    expect(stale).toMatchObject({
      status: "warn",
      detail: "5.x: no successful check since 2026-03-09 20:00 (UTC).",
    });
  });

  it("fails when a delivered version has no usable pack, with the pack's and the check's reasons", async () => {
    expect(
      (
        await check("kb-delivery", {
          orgPolicy: sourced(),
          knowledgeBase: async () => [],
          kbSyncRecords: async () => record("timeout"),
          now: () => NOW,
        })
      ).detail,
    ).toBe(
      "5.x: no usable pack (The pack host did not answer within 60 seconds).",
    );
    const expired = await check("kb-delivery", {
      orgPolicy: sourced(),
      knowledgeBase: async () => [
        {
          ...PACK_INFO,
          usability: {
            ...usable,
            usable: false,
            reason: "expired",
            validity: {
              state: "expired",
              date: "2026-03-01T00:00:00.000Z",
              daysLeft: 0,
            },
          },
        },
      ],
      kbSyncRecords: async () => record("http_403"),
      now: () => NOW,
    });
    expect(expired).toMatchObject({
      status: "fail",
      detail:
        "5.x: no usable pack (Expired on 2026-03-01; HTTP 403: sign in to the pack host).",
    });
    expect(
      (
        await check("kb-delivery", {
          orgPolicy: sourced(),
          knowledgeBase: async () => [],
          kbSyncRecords: async () => ({}),
          now: () => NOW,
        })
      ).detail,
    ).toBe("5.x: no usable pack (nothing delivered yet).");
  });
});
