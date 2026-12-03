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

export type KbToModel = "off" | "approved";

/** Settings a policy writes into the effective settings and locks. */
export interface OrgPolicyPreset {
  aiProvider?: AIProviderKey;
  aiHost?: string;
  aiModel?: string;
  aiToken?: string;
  aiWorkspaceId?: string;
}

export interface OrgPolicy {
  kbToModel?: KbToModel;
  kbToMcp?: boolean;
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
  /**
   * SE flow WP11 (D-KB): the Ask Dapty KB tenant. Absent: the built-in KB
   * (D-KB-DEFAULT); `{ enabled: false }`: Ask Dapty is never called.
   */
  askDapty?: AskDaptyPolicy | AskDaptyOff;
  /** SE flow WP11 (D-DAPTY-WHEN): locks when a case run asks Ask Dapty. */
  askDaptyWhen?: AskDaptyWhen;
  /** SE flow WP12: Ask AI anyway's first model (slot A); absent, only the Agent's own model is asked. */
  modelA?: ModelAPolicy;
  preset?: OrgPolicyPreset;
  redactionFloor?: Exclude<RedactionModeSetting, "off">;
  allowCustomModels?: boolean;
  allowMcpBridge?: boolean;
  auditRetentionDays?: number;
  /** KB-RAG K23 (D-SEC9): keys trusted for packs besides the built-in ones. An entry whose keyId does not match its spki trusts nothing. */
  trustedPackKeys?: Array<{ keyId: string; spki: string; name: string }>;
  /** Key ids never trusted, built-in ones included. */
  revokedPackKeyIds?: string[];
  /** Use unsigned packs (schema 1 and 2, or built with --unsigned), for a transition. */
  allowUnsignedPacks?: boolean;
  /** No pack is used more than this many days after it was built (D-SEC11). */
  maxPackAgeDays?: number;
  /** KB-RAG K25 (L1, D-CASE1): how many days a case record is kept on the device. */
  caseRetentionDays?: number;
  /** KB-RAG K26 (D-DEL1): where each version's pack is fetched from; absent means manual import only. */
  kbPackSources?: Partial<Record<KbPackSourceVersion, string>>;
  /** K26 (D-DEL7): hours between checks of each source, 1 to 168. */
  kbPackCheckHours?: number;
  /** K26 (D-DEL5): whether an SE may import by hand a version the policy sources. */
  allowManualPackImport?: boolean;
  /** K26 (D-DOM1): how many days a held DOM Config capture is kept on the device. */
  domConfigRetentionDays?: number;
}

export type AskDaptyWhen = "parallel" | "nothing-found";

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

/** A policy that turns Ask Dapty off (D-KB-DEFAULT). */
export interface AskDaptyOff {
  enabled: false;
}

/**
 * The KB every SE's Agent asks when no policy names one (owner decision
 * D-KB-DEFAULT): fixed here, never read from the page, the chat or a model,
 * so the host rule (A1, §1.6) holds. None of it is a secret: the route is
 * public.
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENV_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ASK_DAPTY_KEYS = [
  "aiBackendURL",
  "kbTenantId",
  "kbApplicationIds",
  "envId",
  "applicationType",
  "enabled",
] as const;

/** SE flow WP12: an OpenAI or Azure OpenAI model the organization pays for, asked first. */
export interface ModelAPolicy {
  provider: "openai" | "azure";
  /** The origin; required for Azure (its OpenAI-compatible v1 endpoint). */
  host?: string;
  model: string;
  token: string;
}

export const MODEL_A_DEFAULT = "gpt-6-luna";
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

/**
 * The `askDapty` entry, or why it is refused. The UUIDs are checked here
 * because the stream route does not check them (AUDIT-CORRECTIONS A11): a
 * typo would otherwise read as Ask Dapty giving up.
 */
function parseAskDapty(
  raw: unknown,
): { askDapty: AskDaptyPolicy | AskDaptyOff } | { error: string } {
  if (!isPlainObject(raw)) return { error: "askDapty must be an object" };
  for (const key of Object.keys(raw)) {
    if (!(ASK_DAPTY_KEYS as readonly string[]).includes(key)) {
      return { error: `askDapty.${key} is not a known key` };
    }
  }
  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
    return { error: "askDapty.enabled must be true or false" };
  }
  if (raw.enabled === false) {
    return Object.keys(raw).length === 1
      ? { askDapty: { enabled: false } }
      : { error: "askDapty: enabled false takes no other keys" };
  }
  const { aiBackendURL, kbTenantId, kbApplicationIds, envId, applicationType } =
    raw;
  if (typeof aiBackendURL !== "string") {
    return { error: "askDapty.aiBackendURL must be a string" };
  }
  const origin = parseOrigin(aiBackendURL);
  if ("error" in origin)
    return { error: `askDapty.aiBackendURL: ${origin.error}` };
  if (typeof kbTenantId !== "string" || !UUID.test(kbTenantId)) {
    return { error: "askDapty.kbTenantId must be a UUID" };
  }
  if (!isPlainObject(kbApplicationIds)) {
    return { error: "askDapty.kbApplicationIds must be an object" };
  }
  const applicationIds: AskDaptyPolicy["kbApplicationIds"] = {};
  for (const [version, id] of Object.entries(kbApplicationIds)) {
    if (version !== "4.x" && version !== "5.x") {
      return {
        error: `askDapty.kbApplicationIds: "${version}" is not "4.x" or "5.x"`,
      };
    }
    if (typeof id !== "string" || !UUID.test(id)) {
      return { error: `askDapty.kbApplicationIds.${version} must be a UUID` };
    }
    applicationIds[version] = id.toLowerCase();
  }
  if (Object.keys(applicationIds).length === 0) {
    return { error: "askDapty.kbApplicationIds must name 4.x or 5.x" };
  }
  if (typeof envId !== "string" || !ENV_ID.test(envId)) {
    return { error: "askDapty.envId must be 1 to 64 letters, digits, _ or -" };
  }
  if (
    typeof applicationType !== "string" ||
    !(ASK_DAPTY_APPLICATION_TYPES as readonly string[]).includes(
      applicationType,
    )
  ) {
    return { error: "askDapty.applicationType is not an application type" };
  }
  return {
    askDapty: {
      aiBackendURL: origin.origin,
      kbTenantId: kbTenantId.toLowerCase(),
      kbApplicationIds: applicationIds,
      envId,
      applicationType: applicationType as AskDaptyApplicationType,
    },
  };
}

/** The versions a pack source may name (K26, D1). */
export const KB_PACK_SOURCE_VERSIONS = ["4.x", "5.x", "common"] as const;
export type KbPackSourceVersion = (typeof KB_PACK_SOURCE_VERSIONS)[number];
export const KB_PACK_CHECK_HOURS = { min: 1, max: 168, default: 6 } as const;
const KB_PACK_SOURCE_MAX_CHARS = 2048;

/** How a policy is parsed; only the E2E policy build changes it. */
export interface OrgPolicyParseOptions {
  /** Accept `http://127.0.0.1` pack sources: set by the E2E policy seam only (K26, D7). */
  allowLoopbackPackSources?: boolean;
}

/** What the extension knows of the policy: none set, one in force, or one it could not use. */
export type OrgPolicyState =
  | { kind: "none" }
  | { kind: "active"; policy: OrgPolicy }
  | { kind: "invalid"; reason: string };

export const ORG_POLICY_DEFAULTS = {
  kbToModel: "off",
  kbToMcp: false,
  allowMcpBridge: true,
  auditRetentionDays: 30,
} as const satisfies Partial<OrgPolicy>;

export const AUDIT_RETENTION_RANGE = { min: 1, max: 365 } as const;
export const MAX_PACK_AGE_RANGE = { min: 1, max: 365 } as const;
const PACK_KEY_ID = /^[0-9a-f]{16}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** What an invalid or unread policy means: no KB text anywhere, no model destination, the strictest masking. */
export const RESTRICTIVE_ORG_POLICY: Readonly<OrgPolicy> = Object.freeze({
  kbToModel: "off",
  kbToMcp: false,
  allowedProviders: [],
  allowedOrigins: [],
  allowedModels: [],
  redactionFloor: "strict",
  allowCustomModels: false,
  allowMcpBridge: false,
  auditRetentionDays: ORG_POLICY_DEFAULTS.auditRetentionDays,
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

/** A pack source URL, or why it is refused: https only, no user info or fragment, at most 2,048 characters. */
function parsePackSource(
  value: unknown,
  { allowLoopbackPackSources = false }: OrgPolicyParseOptions,
): { url: string } | { error: string } {
  if (typeof value !== "string") return { error: "must be a string" };
  if (value.length > KB_PACK_SOURCE_MAX_CHARS) {
    return { error: "is longer than 2,048 characters" };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { error: "is not a URL" };
  }
  if (parsed.username || parsed.password) {
    return { error: "carries user info" };
  }
  if (value.includes("#")) return { error: "has a fragment" };
  if (parsed.protocol === "https:") return { url: parsed.href };
  if (
    allowLoopbackPackSources &&
    parsed.protocol === "http:" &&
    parsed.hostname === "127.0.0.1"
  ) {
    return { url: parsed.href };
  }
  return { error: "is not https" };
}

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
export function parseOrgPolicy(
  raw: unknown,
  options: OrgPolicyParseOptions = {},
): Parsed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "the policy is not an object" };
  }
  const policy: OrgPolicy = {};
  const fail = (reason: string): Parsed => ({ ok: false, reason });
  for (const [key, value] of Object.entries(raw)) {
    switch (key) {
      case "kbToModel":
        if (value !== "off" && value !== "approved") {
          return fail('kbToModel must be "off" or "approved"');
        }
        policy.kbToModel = value;
        break;
      case "kbToMcp":
      case "aptyAskFirst":
      case "allowCustomModels":
      case "allowMcpBridge":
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
      case "auditRetentionDays":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < AUDIT_RETENTION_RANGE.min ||
          value > AUDIT_RETENTION_RANGE.max
        ) {
          return fail("auditRetentionDays must be a whole number, 1 to 365");
        }
        policy.auditRetentionDays = value;
        break;
      case "trustedPackKeys": {
        if (!Array.isArray(value))
          return fail("trustedPackKeys must be a list");
        const keys: NonNullable<OrgPolicy["trustedPackKeys"]> = [];
        for (const entry of value) {
          if (typeof entry !== "object" || entry === null) {
            return fail("trustedPackKeys entries must be objects");
          }
          const { keyId, spki, name, ...extra } = entry as Record<
            string,
            unknown
          >;
          if (Object.keys(extra).length > 0) {
            return fail(
              `trustedPackKeys: "${Object.keys(extra)[0]}" is not a key field`,
            );
          }
          if (typeof keyId !== "string" || !PACK_KEY_ID.test(keyId)) {
            return fail("trustedPackKeys: keyId must be 16 hex characters");
          }
          if (
            typeof spki !== "string" ||
            spki.length < 40 ||
            spki.length > 400 ||
            !BASE64.test(spki)
          ) {
            return fail("trustedPackKeys: spki must be a base64 public key");
          }
          if (typeof name !== "string" || !name.trim() || name.length > 100) {
            return fail("trustedPackKeys: name must be 1 to 100 characters");
          }
          keys.push({ keyId, spki, name });
        }
        policy.trustedPackKeys = keys;
        break;
      }
      case "revokedPackKeyIds":
        if (
          !isStringArray(value) ||
          !value.every((id) => PACK_KEY_ID.test(id))
        ) {
          return fail("revokedPackKeyIds must be a list of 16-hex key ids");
        }
        policy.revokedPackKeyIds = value;
        break;
      case "allowUnsignedPacks":
        if (typeof value !== "boolean") return fail(`${key} must be a boolean`);
        policy.allowUnsignedPacks = value;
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
      case "kbPackSources": {
        if (
          typeof value !== "object" ||
          value === null ||
          Array.isArray(value)
        ) {
          return fail("kbPackSources must be an object");
        }
        const sources: NonNullable<OrgPolicy["kbPackSources"]> = {};
        for (const [version, url] of Object.entries(value)) {
          if (
            !(KB_PACK_SOURCE_VERSIONS as readonly string[]).includes(version)
          ) {
            return fail(
              `kbPackSources: "${version}" is not "4.x", "5.x" or "common"`,
            );
          }
          const parsed = parsePackSource(url, options);
          if ("error" in parsed) {
            return fail(`kbPackSources.${version} ${parsed.error}`);
          }
          sources[version as KbPackSourceVersion] = parsed.url;
        }
        policy.kbPackSources = sources;
        break;
      }
      case "kbPackCheckHours":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < KB_PACK_CHECK_HOURS.min ||
          value > KB_PACK_CHECK_HOURS.max
        ) {
          return fail("kbPackCheckHours must be a whole number, 1 to 168");
        }
        policy.kbPackCheckHours = value;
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
      case "allowManualPackImport":
        if (typeof value !== "boolean") return fail(`${key} must be a boolean`);
        policy.allowManualPackImport = value;
        break;
      case "aptyClientRecord":
        if (value !== "off" && value !== "optional") {
          return fail('aptyClientRecord must be "off" or "optional"');
        }
        policy.aptyClientRecord = value;
        break;
      case "askDapty": {
        const parsed = parseAskDapty(value);
        if ("error" in parsed) return fail(parsed.error);
        policy.askDapty = parsed.askDapty;
        break;
      }
      case "modelA": {
        const parsed = parseModelA(value);
        if ("error" in parsed) return fail(parsed.error);
        policy.modelA = parsed.modelA;
        break;
      }
      case "askDaptyWhen":
        if (value !== "parallel" && value !== "nothing-found") {
          return fail('askDaptyWhen must be "parallel" or "nothing-found"');
        }
        policy.askDaptyWhen = value;
        break;
      case "maxPackAgeDays":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < MAX_PACK_AGE_RANGE.min ||
          value > MAX_PACK_AGE_RANGE.max
        ) {
          return fail("maxPackAgeDays must be a whole number, 1 to 365");
        }
        policy.maxPackAgeDays = value;
        break;
      default:
        return fail(`"${key}" is not a policy key`);
    }
  }
  return { ok: true, policy };
}

/** What managed storage held, as a state: empty is `none`. */
export function orgPolicyStateOf(
  raw: unknown,
  options: OrgPolicyParseOptions = {},
): OrgPolicyState {
  if (
    typeof raw === "object" &&
    raw !== null &&
    !Array.isArray(raw) &&
    Object.keys(raw).length === 0
  ) {
    return { kind: "none" };
  }
  const parsed = parseOrgPolicy(raw, options);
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

/** Whether KB text may reach the MCP bridge. */
export function kbToMcpAllowed(state: OrgPolicyState): boolean {
  return policyOf(state)?.kbToMcp ?? ORG_POLICY_DEFAULTS.kbToMcp;
}

/** How many days the KB send record is kept. */
export function auditRetentionDays(state: OrgPolicyState): number {
  return (
    policyOf(state)?.auditRetentionDays ??
    ORG_POLICY_DEFAULTS.auditRetentionDays
  );
}

/** How many days a case record is kept (KB-RAG K25, L1): the policy's, or 90. */
export function caseRetentionDays(state: OrgPolicyState): number {
  return policyOf(state)?.caseRetentionDays ?? 90;
}

/** The pack sources the policy names (K26, D-DEL1): none without an active policy. */
export function kbPackSources(
  state: OrgPolicyState,
): Partial<Record<KbPackSourceVersion, string>> {
  return state.kind === "active" ? (state.policy.kbPackSources ?? {}) : {};
}

/** Hours between pack checks (K26, D-DEL7): the policy's, or 6. */
export function kbPackCheckHours(state: OrgPolicyState): number {
  return policyOf(state)?.kbPackCheckHours ?? KB_PACK_CHECK_HOURS.default;
}

/** Whether a version's pack is policy-managed, so manual import is off for it (K26, D-DEL5). */
export function kbPackManaged(state: OrgPolicyState, version: string): boolean {
  const sources = kbPackSources(state);
  if (!Object.hasOwn(sources, version)) return false;
  return !(policyOf(state)?.allowManualPackImport ?? false);
}

/** Days a held DOM Config capture is kept on the device (K26, D-DOM1): the policy's, or 30. */
export function domConfigRetentionDays(state: OrgPolicyState): number {
  return policyOf(state)?.domConfigRetentionDays ?? 30;
}

/** Where Ask Dapty's settings come from (D-KB-DEFAULT), for Options. */
export type AskDaptySource = "built-in" | "policy" | "off";

export function askDaptySource(state: OrgPolicyState): AskDaptySource {
  if (state.kind === "invalid") return "off";
  const entry = state.kind === "active" ? state.policy.askDapty : undefined;
  if (!entry) return "built-in";
  return "enabled" in entry && entry.enabled === false ? "off" : "policy";
}

/**
 * The Ask Dapty KB tenant: the policy's, else the built-in one
 * (D-KB-DEFAULT); null when a policy turns it off or is invalid (an invalid
 * policy calls nothing).
 */
export function askDaptyPolicy(
  state: OrgPolicyState,
): Readonly<AskDaptyPolicy> | null {
  const source = askDaptySource(state);
  if (source === "off") return null;
  if (source === "built-in") return BUILT_IN_ASK_DAPTY;
  return state.kind === "active"
    ? (state.policy.askDapty as AskDaptyPolicy)
    : null;
}

/** When a case run asks Ask Dapty (D-DAPTY-WHEN): the policy's lock, else the SE's choice, else in parallel. */
export function askDaptyWhen(
  state: OrgPolicyState,
  local?: AskDaptyWhen,
): { when: AskDaptyWhen; locked: boolean } {
  const locked = policyOf(state)?.askDaptyWhen;
  if (locked) return { when: locked, locked: true };
  return { when: local ?? "parallel", locked: false };
}
