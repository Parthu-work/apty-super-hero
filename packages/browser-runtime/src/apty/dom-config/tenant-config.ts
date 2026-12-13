/**
 * The Baseline for planning, verification, the merge preview and DOM
 * Readiness: the application type's preset with the tenant's own config
 * merged over it, as 5.x does when it publishes APP_DATA. The tenant config
 * is pasted by the SE and checked against the `DOMConfigSchema` shape;
 * errors name the field, never the input.
 */
import {
  compileDomConfig,
  type DomConfigSchema,
  domConfigSchema,
  mergeDomConfig,
  type PartialSelectorCondition,
  type RuleNode,
} from "@apty/dom-snapshot";
import {
  APPLICATION_PRESETS,
  type ApplicationPreset,
} from "./application-presets.js";
import type { BaselineSource } from "./types.js";

export const TENANT_CONFIG_MAX_CHARS = 1_000_000;

export type TenantConfigResult =
  | { ok: true; config: DomConfigSchema }
  | { ok: false; error: string };

const STRING_LISTS = [
  "attributePriority",
  "partialSelectorAttributes",
  "scopeRootSelectors",
] as const;
const NULLABLE_BOOLEANS = ["enableShadowDOMSupport"] as const;
const NULLABLE_NUMBERS = ["domDebounceTime", "maxZIndex"] as const;
const NULLABLE_STRINGS = [
  "partialSelectorsFunction",
  "screenTokenFunction",
  "ignoreSelectorIdFunction",
  "ignoreSelectorClassFunction",
] as const;
const RULE_TREES = [
  "ignoreDomChangeConditions",
  "ignoreElementSelectionConditions",
] as const;
const MAX_TREE_DEPTH = 32;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRuleNode(value: unknown, depth = 0): value is RuleNode {
  if (!isRecord(value) || depth > MAX_TREE_DEPTH) return false;
  if (value.type === "group") {
    return (
      (value.operator === "AND" || value.operator === "OR") &&
      Array.isArray(value.children) &&
      value.children.every((child) => isRuleNode(child, depth + 1))
    );
  }
  return (
    value.type === "condition" &&
    typeof value.operator === "string" &&
    isRecord(value.left) &&
    value.left.kind === "var" &&
    typeof value.left.key === "string" &&
    (value.right === null || isRecord(value.right))
  );
}

function isPartialRow(value: unknown): value is PartialSelectorCondition {
  return (
    isRecord(value) &&
    (value.type === "IF" || value.type === "OR_IF") &&
    value.category === "ATTRIBUTE" &&
    typeof value.key === "string" &&
    value.relation === "pattern" &&
    Array.isArray(value.value) &&
    value.value.every((item) => typeof item === "string")
  );
}

type FieldCheck = (value: unknown) => boolean;

const isStringList: FieldCheck = (value) =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

const FIELD_CHECKS: Array<[readonly string[], FieldCheck, string]> = [
  [STRING_LISTS, isStringList, "must be a list of strings"],
  [
    NULLABLE_BOOLEANS,
    (value) => value === null || typeof value === "boolean",
    "must be true, false or null",
  ],
  [
    NULLABLE_NUMBERS,
    (value) =>
      value === null || (typeof value === "number" && Number.isFinite(value)),
    "must be a number or null",
  ],
  [
    NULLABLE_STRINGS,
    (value) => value === null || typeof value === "string",
    "must be a string or null",
  ],
  [
    RULE_TREES,
    (value) => value === null || isRuleNode(value),
    "must be a rule tree or null",
  ],
  [
    ["partialSelectorsConditions"],
    (value) => Array.isArray(value) && value.every(isPartialRow),
    "must be a list of Partial Selector rows",
  ],
  [
    ["frameSelectorTagOnly"],
    (value) => typeof value === "boolean",
    "must be true or false",
  ],
];

function read(
  input: Record<string, unknown>,
): { fields: Partial<DomConfigSchema> } | { error: string } {
  const fields: Record<string, unknown> = {};
  for (const [keys, check, rule] of FIELD_CHECKS) {
    for (const key of keys) {
      if (input[key] === undefined) continue;
      if (!check(input[key])) return { error: `${key} ${rule}.` };
      fields[key] = input[key];
    }
  }
  return { fields: fields as Partial<DomConfigSchema> };
}

/** Accepts the `domConfig` object itself, or an application configuration that holds one. */
export function parseTenantDomConfig(text: string): TenantConfigResult {
  if (text.length > TENANT_CONFIG_MAX_CHARS) {
    return { ok: false, error: "The pasted config is too large." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "The pasted text is not JSON." };
  }
  const input =
    isRecord(parsed) && isRecord(parsed.domConfig) ? parsed.domConfig : parsed;
  if (!isRecord(input)) {
    return { ok: false, error: "A DOM config is a JSON object." };
  }
  const result = read(input);
  return "error" in result
    ? { ok: false, error: result.error }
    : { ok: true, config: domConfigSchema(result.fields) };
}

export function applicationPreset(
  code: string | null | undefined,
): ApplicationPreset | undefined {
  return code ? APPLICATION_PRESETS.find((p) => p.code === code) : undefined;
}

/** The application type's preset as 5.x stores it (`application_type.dom_config`); 5.x's defaults when the type has none. */
export function presetConfig(code: string): DomConfigSchema {
  return domConfigSchema(applicationPreset(code)?.domConfig ?? {});
}

export interface DomConfigBaselineChoice {
  source: BaselineSource;
  schema: DomConfigSchema;
  /** The application type whose preset is under the Baseline, when one is. */
  applicationType?: string;
}

/**
 * The Baseline: the application type's preset, with the tenant's config
 * merged over it when both are known (`mergeDomConfig`, as APP_DATA is
 * published). Merging the preset again under a config already published
 * with it changes nothing: rule trees OR together, lists and scalars keep
 * the tenant's value.
 */
export function baselineConfig(input: {
  tenant?: DomConfigSchema | null;
  applicationType?: string | null;
}): DomConfigBaselineChoice {
  const preset = applicationPreset(input.applicationType);
  const type = preset ? { applicationType: preset.code } : {};
  if (input.tenant && preset) {
    return {
      source: "preset+tenant",
      schema: mergeDomConfig(presetConfig(preset.code), input.tenant),
      ...type,
    };
  }
  if (input.tenant) return { source: "tenant", schema: input.tenant };
  if (preset) {
    return { source: "preset", schema: presetConfig(preset.code), ...type };
  }
  return { source: "defaults", schema: domConfigSchema() };
}

/** The Baseline's JavaScript fields the Agent does not run, so its verdicts and scores leave them out. */
export function uninterpretedBaselineFields(schema: DomConfigSchema): string[] {
  return compileDomConfig(schema)
    .issues.filter((issue) => issue.code === "uninterpretable-function")
    .map((issue) => issue.field);
}
