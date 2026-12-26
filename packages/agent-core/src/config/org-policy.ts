/**
 * The organization policy (KB-RAG K22, D-SEC2): what Apty IT sets in
 * Chrome's managed storage for this extension, and what it means. Pure
 * logic only; reading `chrome.storage.managed` lives in the browser code.
 *
 * Fail closed (hard rule 1): a policy that cannot be read or does not parse
 * is `invalid`, and an invalid policy acts as `RESTRICTIVE_ORG_POLICY`.
 */
import { AI_PROVIDERS, type AIProviderKey } from "./ai-providers.js";
import type { RedactionModeSetting } from "./settings.js";

/** Settings a policy writes into the effective settings and locks. */
export interface OrgPolicyPreset {
  aiProvider?: AIProviderKey;
  aiHost?: string;
  aiModel?: string;
  aiToken?: string;
  aiWorkspaceId?: string;
}

export interface OrgPolicy {
  allowedProviders?: AIProviderKey[];
  /** Normalized origins: lower-case host, no default port, no path. */
  allowedOrigins?: string[];
  allowedModels?: string[];
  /** Apty content hosts the Agent may read published files from besides the page's own content URL (replay); normalized origins. */
  aptyContentOrigins?: string[];
  /**
   * SE flow WP3 (D-CLIENT): whether the Agent may read the Apty Client's
   * record. `off` (the default): the Client is never contacted and its ID
   * screens are hidden; `optional`: the record is read first, as before.
   */
  aptyClientRecord?: "off" | "optional";
  /** SE flow WP6 (D-ASKFIRST): sets the SE's `askFirst` setting and locks it. */
  aptyAskFirst?: boolean;
  /** SE flow WP12: Ask AI anyway's first model (slot A); absent, only the Agent's own model is asked. */
  modelA?: ModelAPolicy;
  preset?: OrgPolicyPreset;
  redactionFloor?: Exclude<RedactionModeSetting, "off">;
  allowCustomModels?: boolean;
  allowMcpBridge?: boolean;
  /** KB-RAG K25 (L1, D-CASE1): how many days a case record is kept on the device. */
  caseRetentionDays?: number;
  /** K26 (D-DOM1): how many days a held DOM Config capture is kept on the device. */
  domConfigRetentionDays?: number;
  /** DR1 S7 (D-DR10): the DOM Readiness score and DOM Config v2; off by default. */
  domReadinessV2?: boolean;
  /** Whether an SE may use an API key of their own; false leaves only the policy's keys (`preset.aiToken`, `modelA.token`). */
  allowPersonalKeys?: boolean;
  /** The kill switch: checks whose answer is withheld, by rule id. An id this version does not know changes nothing. */
  disabledRules?: string[];
  /** Whether the route classifier's one model request names the candidate items; true by default. */
  classifierSendsNames?: boolean;
}

/**
 * The ai-service application types (`ApplicationTypeCode`), mirrored from
 * apty-dap: libs/shared/core/src/types/application.ts:3-24@dc502c81.
 * The ai-service steers its web-search domains by this value
 * (web-search.service.ts), so it is the KB tenant's own type, never the
 * customer's (AUDIT-CORRECTIONS A11).
 */
export const ASK_DAPTY_APPLICATION_TYPES = [
  "SALESFORCE",
  "WORKDAY",
  "ORACLE",
  "GENERIC",
  "DYNAMICS365",
  "SERVICE_NOW",
  "INFOR_M3",
  "INFOR_CSI",
  "INFOR_ONR",
  "INFOR_LN",
  "INFOR_FSM",
  "INFOR_HRT",
  "INFOR_CSD",
] as const;
export type AskDaptyApplicationType =
  (typeof ASK_DAPTY_APPLICATION_TYPES)[number];

/** Where Ask Dapty's KB lives: one application per Apty version, in one KB tenant. */
export interface AskDaptyPolicy {
  /** The ai-service origin (https, or loopback http). */
  aiBackendURL: string;
  kbTenantId: string;
  kbApplicationIds: Partial<Record<"4.x" | "5.x", string>>;
  envId: string;
  applicationType: AskDaptyApplicationType;
}

/**
 * The only KB the Agent asks (owner U-2, 2026-12-05; D-KB-DEFAULT): fixed
 * here, never read from a policy, the page, the chat or a model, so the host
 * rule (A1, §1.6) holds. None of it is a secret: the route is public.
 */
export const BUILT_IN_ASK_DAPTY: Readonly<AskDaptyPolicy> = Object.freeze({
  aiBackendURL: "https://api.app.apty.ai",
  kbTenantId: "019d6cf3-17f2-7455-826e-2d7eec6dbec7",
  kbApplicationIds: Object.freeze({
    "4.x": "019d6cf4-ad14-74b9-987d-8516bbe8b5e9",
    "5.x": "019d6cf4-ad14-74b9-987d-8516bbe8b5e9",
  }),
  envId: "019d6cf4-ad1a-757d-8079-b84b8921662b",
  applicationType: "GENERIC",
});

/** SE flow WP12: an OpenAI or Azure OpenAI model the organization pays for, asked first. */
interface ModelAPolicy {
  provider: "openai" | "azure";
  /** The origin; required for Azure (its OpenAI-compatible v1 endpoint). */
  host?: string;
  model: string;
  token: string;
}

const MODEL_A_DEFAULT = "gpt-6-luna";
const MODEL_A_KEYS = ["provider", "host", "model", "token"] as const;
const MODEL_NAME = /^[A-Za-z0-9._:/-]{1,128}$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The `modelA` entry, or why it is refused. */
function parseModelA(
  raw: unknown,
): { modelA: ModelAPolicy } | { error: string } {
  if (!isPlainObject(raw)) return { error: "modelA must be an object" };
  for (const key of Object.keys(raw)) {
    if (!(MODEL_A_KEYS as readonly string[]).includes(key)) {
      return { error: `modelA.${key} is not a known key` };
    }
  }
  const { provider, host, model = MODEL_A_DEFAULT, token } = raw;
  if (provider !== "openai" && provider !== "azure") {
    return { error: 'modelA.provider must be "openai" or "azure"' };
  }
  let origin: string | undefined;
  if (host !== undefined) {
    if (typeof host !== "string")
      return { error: "modelA.host must be a string" };
    const parsed = parseOrigin(host);
    if ("error" in parsed) return { error: `modelA.host: ${parsed.error}` };
    origin = parsed.origin;
  }
  if (provider === "azure" && !origin) {
    return { error: "modelA.host is required for Azure" };
  }
  if (typeof model !== "string" || !MODEL_NAME.test(model)) {
    return { error: "modelA.model must be a model name" };
  }
  if (typeof token !== "string" || token.trim() === "" || token.length > 4096) {
    return { error: "modelA.token must be a non-empty string" };
  }
  return {
    modelA: { provider, ...(origin ? { host: origin } : {}), model, token },
  };
}

/** What the extension knows of the policy: none set, one in force, or one it could not use. */
export type OrgPolicyState =
  | { kind: "none" }
  | { kind: "active"; policy: OrgPolicy }
  | { kind: "invalid"; reason: string };

export const ORG_POLICY_DEFAULTS = {
  allowMcpBridge: true,
  allowPersonalKeys: true,
} as const satisfies Partial<OrgPolicy>;

/** What an invalid or unread policy means: no model destination, the strictest masking. */
export const RESTRICTIVE_ORG_POLICY: Readonly<OrgPolicy> = Object.freeze({
  allowedProviders: [],
  allowedOrigins: [],
  allowedModels: [],
  redactionFloor: "strict",
  allowCustomModels: false,
  allowMcpBridge: false,
});

const PRESET_KEYS = [
  "aiProvider",
  "aiHost",
  "aiModel",
  "aiToken",
  "aiWorkspaceId",
] as const satisfies readonly (keyof OrgPolicyPreset)[];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Whether `hostname` (as `URL.hostname` gives it) is this machine. */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    LOOPBACK_HOSTS.has(host) ||
    host.endsWith(".localhost") ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

/**
 * A base URL's origin as the allow-list compares it: scheme, lower-case
 * host and a non-default port. Undefined when it is not an http(s) URL.
 */
export function originOf(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

/** A policy origin entry, normalized, or the reason it is not one. */
function parseOrigin(value: string): { origin: string } | { error: string } {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { error: `"${value}" is not a URL` };
  }
  if (parsed.username || parsed.password) {
    return { error: `"${value}" carries user info` };
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    return { error: `"${value}" has a path; give the origin only` };
  }
  if (parsed.protocol === "https:") return { origin: parsed.origin };
  if (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname)) {
    return { origin: parsed.origin };
  }
  return { error: `"${value}" is not https (only loopback may use http)` };
}

/** A rule id's shape ("AN4-A4-11", "LOG-03a"): a policy may name one that an older or newer Agent does not have. */
const RULE_ID = /^[A-Z][A-Z0-9]{1,4}(?:-[A-Za-z0-9]{1,8}){1,3}$/;
const MAX_DISABLED_RULES = 100;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isProviderKey = (value: unknown): value is AIProviderKey =>
  typeof value === "string" && Object.hasOwn(AI_PROVIDERS, value);

function parsePreset(
  raw: unknown,
): { preset: OrgPolicyPreset } | { error: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { error: "preset must be an object" };
  }
  const preset: OrgPolicyPreset = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!(PRESET_KEYS as readonly string[]).includes(key)) {
      return { error: `preset.${key} is not a known key` };
    }
    if (typeof value !== "string") {
      return { error: `preset.${key} must be a string` };
    }
    if (key === "aiProvider") {
      if (!isProviderKey(value)) {
        return { error: `preset.aiProvider "${value}" is not a provider` };
      }
      preset.aiProvider = value;
    } else if (key === "aiHost") {
      const origin = originOf(value);
      if (!origin) return { error: "preset.aiHost must be an http(s) URL" };
      const host = new URL(value).hostname;
      if (!value.startsWith("https:") && !isLoopbackHost(host)) {
        return { error: "preset.aiHost must be https (or loopback)" };
      }
      preset.aiHost = value;
    } else {
      preset[key as Exclude<keyof OrgPolicyPreset, "aiProvider">] = value;
    }
  }
  return { preset };
}

type Parsed = { ok: true; policy: OrgPolicy } | { ok: false; reason: string };

/**
 * A managed-storage object as an `OrgPolicy`. Strict: an unknown key, a
 * wrong type or a value out of range makes the whole policy invalid.
 */
export function parseOrgPolicy(raw: unknown): Parsed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "the policy is not an object" };
  }
  const policy: OrgPolicy = {};
  const fail = (reason: string): Parsed => ({ ok: false, reason });
  for (const [key, value] of Object.entries(raw)) {
    switch (key) {
      case "aptyAskFirst":
      case "allowCustomModels":
      case "allowMcpBridge":
      case "allowPersonalKeys":
        if (typeof value !== "boolean") return fail(`${key} must be a boolean`);
        policy[key] = value;
        break;
      case "allowedProviders":
        if (!isStringArray(value)) return fail(`${key} must be a string list`);
        for (const provider of value) {
          if (!isProviderKey(provider)) {
            return fail(`allowedProviders: "${provider}" is not a provider`);
          }
        }
        policy.allowedProviders = value as AIProviderKey[];
        break;
      case "allowedOrigins":
      case "aptyContentOrigins": {
        if (!isStringArray(value)) return fail(`${key} must be a string list`);
        const origins: string[] = [];
        for (const entry of value) {
          const parsed = parseOrigin(entry);
          if ("error" in parsed) return fail(`${key}: ${parsed.error}`);
          origins.push(parsed.origin);
        }
        policy[key] = origins;
        break;
      }
      case "allowedModels":
        if (!isStringArray(value)) return fail(`${key} must be a string list`);
        policy.allowedModels = value;
        break;
      case "disabledRules": {
        if (!isStringArray(value)) return fail(`${key} must be a string list`);
        if (value.length > MAX_DISABLED_RULES) {
          return fail(`disabledRules lists more than ${MAX_DISABLED_RULES}`);
        }
        const bad = value.find((id) => !RULE_ID.test(id));
        if (bad !== undefined) {
          return fail(`disabledRules: "${bad.slice(0, 40)}" is not a rule id`);
        }
        policy.disabledRules = [...new Set(value)];
        break;
      }
      case "preset": {
        const parsed = parsePreset(value);
        if ("error" in parsed) return fail(parsed.error);
        policy.preset = parsed.preset;
        break;
      }
      case "redactionFloor":
        if (value !== "strict" && value !== "standard") {
          return fail('redactionFloor must be "strict" or "standard"');
        }
        policy.redactionFloor = value;
        break;
      case "caseRetentionDays":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > 365
        ) {
          return fail("caseRetentionDays must be a whole number, 1 to 365");
        }
        policy.caseRetentionDays = value;
        break;
      case "domConfigRetentionDays":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > 365
        ) {
          return fail(
            "domConfigRetentionDays must be a whole number, 1 to 365",
          );
        }
        policy.domConfigRetentionDays = value;
        break;
      case "domReadinessV2":
        if (typeof value !== "boolean") {
          return fail("domReadinessV2 must be true or false");
        }
        policy.domReadinessV2 = value;
        break;
      case "classifierSendsNames":
        if (typeof value !== "boolean") {
          return fail("classifierSendsNames must be true or false");
        }
        policy.classifierSendsNames = value;
        break;
      case "aptyClientRecord":
        if (value !== "off" && value !== "optional") {
          return fail('aptyClientRecord must be "off" or "optional"');
        }
        policy.aptyClientRecord = value;
        break;
      case "kbToModel":
        return fail(
          `"kbToModel" was removed: Ask Dapty's text is never sent to a model`,
        );
      case "askDapty":
      case "askDaptyWhen":
        return fail(
          `"${key}" was removed: Ask Dapty always asks Apty's built-in KB`,
        );
      case "trustedPackKeys":
      case "revokedPackKeyIds":
      case "allowUnsignedPacks":
      case "maxPackAgeDays":
      case "kbPackSources":
      case "kbPackCheckHours":
      case "allowManualPackImport":
      case "kbToMcp":
      case "auditRetentionDays":
        return fail(
          `"${key}" was removed with the local KB packs: Ask Dapty is the only KB`,
        );
      case "modelA": {
        const parsed = parseModelA(value);
        if ("error" in parsed) return fail(parsed.error);
        policy.modelA = parsed.modelA;
        break;
      }
      default:
        return fail(`"${key}" is not a policy key`);
    }
  }
  return { ok: true, policy };
}

/** What managed storage held, as a state: empty is `none`. */
export function orgPolicyStateOf(raw: unknown): OrgPolicyState {
  if (
    typeof raw === "object" &&
    raw !== null &&
    !Array.isArray(raw) &&
    Object.keys(raw).length === 0
  ) {
    return { kind: "none" };
  }
  const parsed = parseOrgPolicy(raw);
  return parsed.ok
    ? { kind: "active", policy: parsed.policy }
    : { kind: "invalid", reason: parsed.reason };
}

/** The policy that applies: none for `none`, the restrictive one for `invalid`. */
export function policyOf(state: OrgPolicyState): Readonly<OrgPolicy> | null {
  if (state.kind === "none") return null;
  return state.kind === "active" ? state.policy : RESTRICTIVE_ORG_POLICY;
}

/** Whether the policy sets any allow-list. */
export function hasAllowList(policy: Readonly<OrgPolicy>): boolean {
  return (
    policy.allowedProviders !== undefined ||
    policy.allowedOrigins !== undefined ||
    policy.allowedModels !== undefined
  );
}

/** Whether the SE may add BYOK custom models: absent means no once any allow-list is set. */
export function customModelsAllowed(state: OrgPolicyState): boolean {
  const policy = policyOf(state);
  if (!policy) return true;
  return policy.allowCustomModels ?? !hasAllowList(policy);
}

/** Whether the MCP bridge may connect at all. */
export function mcpBridgeAllowed(state: OrgPolicyState): boolean {
  return policyOf(state)?.allowMcpBridge ?? ORG_POLICY_DEFAULTS.allowMcpBridge;
}

/**
 * Whether a key the SE typed may be used. Under an invalid policy every
 * destination is already refused, so the SE's key is left as it is and the
 * reason shown stays the policy's.
 */
export function personalKeysAllowed(state: OrgPolicyState): boolean {
  if (state.kind !== "active") return true;
  return (
    state.policy.allowPersonalKeys ?? ORG_POLICY_DEFAULTS.allowPersonalKeys
  );
}

/** The rule ids whose answer the policy withholds; none without a valid policy. */
export function disabledRules(state: OrgPolicyState): ReadonlySet<string> {
  return new Set(state.kind === "active" ? state.policy.disabledRules : []);
}

/** How many days a case record is kept (KB-RAG K25, L1): the policy's, or 90. */
export function caseRetentionDays(state: OrgPolicyState): number {
  return policyOf(state)?.caseRetentionDays ?? 90;
}

/** Days a held DOM Config capture is kept on the device (K26, D-DOM1): the policy's, or 30. */
export function domConfigRetentionDays(state: OrgPolicyState): number {
  return policyOf(state)?.domConfigRetentionDays ?? 30;
}

/** DR1 S7 (D-DR10): whether the DR1 score and DOM Config v2 are on; off without a valid policy that sets it. */
export function domReadinessV2Enabled(state: OrgPolicyState): boolean {
  return policyOf(state)?.domReadinessV2 ?? false;
}

/** Whether item names go to the route classifier: not under an invalid policy. */
export function classifierSendsNames(state: OrgPolicyState): boolean {
  return state.kind === "invalid"
    ? false
    : (policyOf(state)?.classifierSendsNames ?? true);
}

/** The Ask Dapty KB: always the built-in one (owner U-2); null when the policy is invalid, which calls nothing. */
export function askDaptyPolicy(
  state: OrgPolicyState,
): Readonly<AskDaptyPolicy> | null {
  return state.kind === "invalid" ? null : BUILT_IN_ASK_DAPTY;
}
