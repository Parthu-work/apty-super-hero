import { describe, expect, it } from "vitest";
import { RULE_LABELS } from "../apty/coverage/rule-labels.js";
import {
  askDaptyPolicy,
  BUILT_IN_ASK_DAPTY,
  classifierSendsNames,
  customModelsAllowed,
  disabledRules,
  domConfigRetentionDays,
  domReadinessV2Enabled,
  mcpBridgeAllowed,
  orgPolicyStateOf,
  parseOrgPolicy,
  personalKeysAllowed,
  policyOf,
  RESTRICTIVE_ORG_POLICY,
} from "./org-policy.js";

const FULL = {
  allowedProviders: ["azure", "openai"],
  allowedOrigins: [
    "https://AI-Gateway.example.com:443/",
    "http://localhost:11434",
  ],
  allowedModels: ["gpt-5"],
  aptyContentOrigins: ["https://Content.Example.com/"],
  aptyClientRecord: "optional",
  preset: {
    aiProvider: "azure",
    aiHost: "https://tenant.openai.azure.com/openai/v1",
    aiModel: "gpt-5",
    aiToken: "policy-token",
    aiWorkspaceId: "wrkspc_1",
  },
  redactionFloor: "strict",
  allowCustomModels: false,
  allowMcpBridge: false,
  allowPersonalKeys: false,
  disabledRules: ["AN4-A4-11", "LOG-03a"],
};

describe("parseOrgPolicy", () => {
  it("parses every key, normalizing origins", () => {
    const parsed = parseOrgPolicy(FULL);
    expect(parsed).toEqual({
      ok: true,
      policy: {
        ...FULL,
        allowedOrigins: [
          "https://ai-gateway.example.com",
          "http://localhost:11434",
        ],
        aptyContentOrigins: ["https://content.example.com"],
      },
    });
  });

  it.each([
    [{ allowedProviders: "openai" }, /string list/],
    [{ allowedProviders: ["skynet"] }, /not a provider/],
    [{ allowedOrigins: ["http://ai.example.com"] }, /not https/],
    [{ allowedOrigins: ["https://ai.example.com/v1"] }, /has a path/],
    [{ allowedOrigins: ["https://u:p@ai.example.com"] }, /user info/],
    [{ allowedOrigins: ["not a url"] }, /not a URL/],
    [{ allowedModels: [1] }, /string list/],
    [
      { aptyContentOrigins: ["http://content.example.com"] },
      /aptyContentOrigins: .*not https/,
    ],
    [
      { aptyContentOrigins: ["https://content.example.com/tenant-1"] },
      /has a path/,
    ],
    [
      { aptyClientRecord: "on" },
      /aptyClientRecord must be "off" or "optional"/,
    ],
    [{ aptyAskFirst: "yes" }, /aptyAskFirst must be a boolean/],
    [{ preset: [] }, /preset must be an object/],
    [{ preset: { aiColour: "red" } }, /preset.aiColour/],
    [{ preset: { aiHost: "http://ai.example.com" } }, /https/],
    [{ preset: { aiModel: 5 } }, /must be a string/],
    [{ redactionFloor: "off" }, /redactionFloor/],
    [{ allowPersonalKeys: "no" }, /allowPersonalKeys must be a boolean/],
    [{ disabledRules: "AN4-A4-11" }, /disabledRules must be a string list/],
    [{ disabledRules: ["every rule"] }, /"every rule" is not a rule id/],
    [
      { disabledRules: Array.from({ length: 101 }, () => "CNV-03") },
      /more than 100/,
    ],
    [{ kbtomodel: "off" }, /not a policy key/],
  ])("refuses %j", (raw, reason) => {
    const parsed = parseOrgPolicy(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.reason).toMatch(reason);
  });

  it("accepts loopback over http for a local model", () => {
    expect(
      parseOrgPolicy({
        allowedOrigins: ["http://127.0.0.1:1234", "http://[::1]:8080"],
      }),
    ).toMatchObject({ ok: true });
  });
});

describe("orgPolicyStateOf", () => {
  it("is none for empty managed storage", () => {
    expect(orgPolicyStateOf({})).toEqual({ kind: "none" });
  });

  it("is invalid, with the reason, for a policy that does not parse", () => {
    expect(orgPolicyStateOf({ extra: 1 })).toEqual({
      kind: "invalid",
      reason: '"extra" is not a policy key',
    });
    expect(orgPolicyStateOf(null)).toMatchObject({ kind: "invalid" });
  });

  it("is active for a policy that parses", () => {
    expect(orgPolicyStateOf({ aptyAskFirst: true })).toEqual({
      kind: "active",
      policy: { aptyAskFirst: true },
    });
  });
});

describe("what a policy state means", () => {
  const invalid = { kind: "invalid", reason: "x" } as const;
  const none = { kind: "none" } as const;

  it("maps invalid to the restrictive policy", () => {
    expect(policyOf(invalid)).toBe(RESTRICTIVE_ORG_POLICY);
    expect(mcpBridgeAllowed(invalid)).toBe(false);
    expect(customModelsAllowed(invalid)).toBe(false);
    expect(RESTRICTIVE_ORG_POLICY.redactionFloor).toBe("strict");
  });

  it("restricts nothing with no policy", () => {
    expect(policyOf(none)).toBeNull();
    expect(mcpBridgeAllowed(none)).toBe(true);
    expect(customModelsAllowed(none)).toBe(true);
  });

  it("forbids custom models by default once an allow-list is set", () => {
    const active = (policy: object) => ({ kind: "active" as const, policy });
    expect(customModelsAllowed(active({ aptyAskFirst: true }))).toBe(true);
    expect(customModelsAllowed(active({ allowedModels: ["m"] }))).toBe(false);
    expect(
      customModelsAllowed(
        active({ allowedModels: ["m"], allowCustomModels: true }),
      ),
    ).toBe(true);
  });
});

describe("the local KB pack keys, removed (owner U-3)", () => {
  it.each([
    ["trustedPackKeys", []],
    ["revokedPackKeyIds", []],
    ["allowUnsignedPacks", false],
    ["maxPackAgeDays", 90],
    ["kbPackSources", {}],
    ["kbPackCheckHours", 6],
    ["allowManualPackImport", false],
    ["kbToMcp", false],
    ["auditRetentionDays", 30],
  ])("makes a policy that still sets %s invalid, naming the removal", (key, value) => {
    expect(orgPolicyStateOf({ [key]: value })).toEqual({
      kind: "invalid",
      reason: `"${key}" was removed with the local KB packs: Ask Dapty is the only KB`,
    });
  });

  it.each([
    "off",
    "approved",
    "on",
  ])("makes a policy that still sets kbToModel (%s) invalid, naming the removal (owner C11-1)", (value) => {
    expect(orgPolicyStateOf({ kbToModel: value })).toEqual({
      kind: "invalid",
      reason: `"kbToModel" was removed: Ask Dapty's text is never sent to a model`,
    });
  });
});

describe("domConfigRetentionDays (KB-RAG K26 D-DOM1)", () => {
  it("is 30 by default and the policy's when set, 1 to 365", () => {
    expect(domConfigRetentionDays({ kind: "none" })).toBe(30);
    const state = orgPolicyStateOf({ domConfigRetentionDays: 7 });
    expect(domConfigRetentionDays(state)).toBe(7);
    for (const bad of [0, 366, 2.5, "7"]) {
      expect(parseOrgPolicy({ domConfigRetentionDays: bad }).ok).toBe(false);
    }
  });
});

describe("domReadinessV2 (DR1 S7, D-DR10)", () => {
  it("is off without a policy, off under an invalid one, and the policy's boolean when set", () => {
    expect(domReadinessV2Enabled({ kind: "none" })).toBe(false);
    expect(
      domReadinessV2Enabled(orgPolicyStateOf({ domReadinessV2: true })),
    ).toBe(true);
    expect(
      domReadinessV2Enabled(orgPolicyStateOf({ domReadinessV2: false })),
    ).toBe(false);
    const invalid = orgPolicyStateOf({ domReadinessV2: "yes" });
    expect(invalid.kind).toBe("invalid");
    expect(domReadinessV2Enabled(invalid)).toBe(false);
  });
});

describe("classifierSendsNames", () => {
  it("is on by default, off when set so, and off under an invalid policy", () => {
    expect(classifierSendsNames({ kind: "none" })).toBe(true);
    expect(
      classifierSendsNames(orgPolicyStateOf({ classifierSendsNames: false })),
    ).toBe(false);
    const invalid = orgPolicyStateOf({ classifierSendsNames: "no" });
    expect(invalid.kind).toBe("invalid");
    expect(classifierSendsNames(invalid)).toBe(false);
  });
});

describe("Ask Dapty: the built-in KB only (owner U-2)", () => {
  it("asks the built-in KB with no policy or any valid policy; an invalid policy calls nothing", () => {
    for (const state of [
      { kind: "none" } as const,
      orgPolicyStateOf({ aptyClientRecord: "optional" }),
    ]) {
      expect(askDaptyPolicy(state)).toEqual({
        aiBackendURL: "https://api.app.apty.ai",
        kbTenantId: "019d6cf3-17f2-7455-826e-2d7eec6dbec7",
        kbApplicationIds: {
          "4.x": "019d6cf4-ad14-74b9-987d-8516bbe8b5e9",
          "5.x": "019d6cf4-ad14-74b9-987d-8516bbe8b5e9",
        },
        envId: "019d6cf4-ad1a-757d-8079-b84b8921662b",
        applicationType: "GENERIC",
      });
    }
    expect(askDaptyPolicy({ kind: "invalid", reason: "x" })).toBeNull();
  });

  it.each([
    ["askDapty", { aiBackendURL: "https://ai.example.com" }],
    ["askDapty", { enabled: false }],
    ["askDaptyWhen", "nothing-found"],
  ])("refuses a policy that still sets %s, saying it was removed", (key, value) => {
    const parsed = parseOrgPolicy({ [key]: value });
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.reason).toBe(
      `"${key}" was removed: Ask Dapty always asks Apty's built-in KB`,
    );
  });

  it("is frozen, so nothing can change it at run time", () => {
    expect(Object.isFrozen(BUILT_IN_ASK_DAPTY)).toBe(true);
    expect(Object.isFrozen(BUILT_IN_ASK_DAPTY.kbApplicationIds)).toBe(true);
  });
});

describe("modelA (SE flow WP12)", () => {
  it("parses an OpenAI model with the default name, and an Azure one with its origin", () => {
    expect(
      parseOrgPolicy({ modelA: { provider: "openai", token: "sk-x" } }),
    ).toEqual({
      ok: true,
      policy: {
        modelA: { provider: "openai", model: "gpt-6-luna", token: "sk-x" },
      },
    });
    expect(
      parseOrgPolicy({
        modelA: {
          provider: "azure",
          host: "https://acme.openai.azure.com/",
          model: "gpt-6-luna",
          token: "t",
        },
      }),
    ).toEqual({
      ok: true,
      policy: {
        modelA: {
          provider: "azure",
          host: "https://acme.openai.azure.com",
          model: "gpt-6-luna",
          token: "t",
        },
      },
    });
  });

  it.each([
    [
      { provider: "anthropic", token: "t" },
      /provider must be "openai" or "azure"/,
    ],
    [{ provider: "azure", token: "t" }, /host is required for Azure/],
    [
      { provider: "openai", host: "http://evil.example.com", token: "t" },
      /not https/,
    ],
    [{ provider: "openai", token: "" }, /token must be a non-empty string/],
    [
      { provider: "openai", token: "t", model: "a b" },
      /model must be a model name/,
    ],
    [
      { provider: "openai", token: "t", extra: 1 },
      /modelA.extra is not a known key/,
    ],
  ])("refuses %o", (modelA, error) => {
    const parsed = parseOrgPolicy({ modelA });
    expect(parsed.ok ? "" : parsed.reason).toMatch(error);
  });
});

describe("personalKeysAllowed", () => {
  it("is on unless a valid policy turns it off", () => {
    expect(personalKeysAllowed({ kind: "none" })).toBe(true);
    expect(personalKeysAllowed(orgPolicyStateOf({ aptyAskFirst: true }))).toBe(
      true,
    );
    expect(
      personalKeysAllowed(orgPolicyStateOf({ allowPersonalKeys: false })),
    ).toBe(false);
  });
});

describe("disabledRules", () => {
  it("takes a rule id this version does not have, so one policy fits every version", () => {
    const state = orgPolicyStateOf({
      disabledRules: ["CNV-03", "CNV-03", "ZZ9-Z-99"],
    });
    expect([...disabledRules(state)]).toEqual(["CNV-03", "ZZ9-Z-99"]);
  });

  it("pauses nothing without a valid policy", () => {
    expect(disabledRules({ kind: "none" }).size).toBe(0);
    expect(disabledRules({ kind: "invalid", reason: "x" }).size).toBe(0);
  });

  it("accepts the id of every rule the Agent has", () => {
    const ids = Object.keys(RULE_LABELS);
    for (let at = 0; at < ids.length; at += 100) {
      expect(
        orgPolicyStateOf({ disabledRules: ids.slice(at, at + 100) }).kind,
      ).toBe("active");
    }
  });
});
