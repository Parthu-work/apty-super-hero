/**
 * The report's proposals in the shape Apty stores them: the `domConfig`
 * of an application's configuration (`DOMConfigSchema` in Apty's shared
 * contracts), overrides only. The ignore lists are rules-engine trees
 * (`RuleNode`), Partial Selector conditions are the editor's rows, from
 * which Apty's server compiles the partial function when they are saved.
 */
import {
  type DomConfigSchema,
  domConfigSchema,
  mergeDomConfig,
} from "@apty/dom-snapshot";
import { NAME_TEST_KEYS } from "./generate-rules.js";
import type {
  BaselineSource,
  DomConfigReport,
  EffectiveConfig,
  InexpressibleItem,
  PartialSelectorRule,
  RuleCondition,
  RuleOperator,
  RuleVerificationSummary,
} from "./types.js";

/** 5.x's server builds the partial function from the rows on save; only its presence matters to the merge and the compiler. */
export const PARTIAL_ROWS_FUNCTION =
  "/* compiled from partialSelectorsConditions */";

type AptyOperator =
  | "eq"
  | "neq"
  | "contains"
  | "notContains"
  | "in"
  | "notIn"
  | "regex";

const OPERATORS: Record<RuleOperator, AptyOperator> = {
  Equals: "eq",
  "Not equals": "neq",
  Contains: "contains",
  "Does not contain": "notContains",
  In: "in",
  "Not in": "notIn",
  Regex: "regex",
};

interface AptyRuleCondition {
  type: "condition";
  operator: AptyOperator;
  left: { kind: "var"; source: "attribute"; key: string };
  right: { kind: "literal"; value: string | string[] };
}

interface AptyRuleGroup {
  type: "group";
  operator: "AND" | "OR";
  children: AptyRuleNode[];
}

export type AptyRuleNode = AptyRuleCondition | AptyRuleGroup;

export interface AptyPartialSelectorCondition {
  type: "IF" | "OR_IF";
  category: "ATTRIBUTE";
  key: string;
  relation: "pattern";
  value: [string];
}

/**
 * The fields DOM Config proposes; Apty fills the others with its defaults.
 * `maxZIndex` is left out: 5.x stores it but nothing reads it (D-DR6,
 * docs/development/dom-config.md).
 */
export interface AptyDomConfig {
  attributePriority: string[];
  ignoreElementSelectionConditions: AptyRuleNode | null;
  ignoreDomChangeConditions: AptyRuleNode | null;
  partialSelectorsConditions: AptyPartialSelectorCondition[];
  enableShadowDOMSupport: boolean | null;
  domDebounceTime: number | null;
}

/**
 * "Attribute Name" rows are stored under the key `selection`. An
 * "Attribute Value" row on `name` or `selection` cannot be stored: 5.x
 * reads those keys as an attribute-name test, and the engine sends such
 * values to manual review instead.
 * @internal
 */
export function toAptyCondition(condition: RuleCondition): AptyRuleCondition {
  if (
    condition.category === "Attribute Value" &&
    NAME_TEST_KEYS.has(condition.attribute ?? "")
  ) {
    throw new Error(
      `An Attribute Value row on "${condition.attribute}" would be an attribute-name test in 5.x.`,
    );
  }
  const key =
    condition.category === "Attribute Name"
      ? "selection"
      : (condition.attribute ?? "selection");
  return {
    type: "condition",
    operator: OPERATORS[condition.operator],
    left: { kind: "var", source: "attribute", key },
    right: { kind: "literal", value: condition.items ?? condition.value },
  };
}

/** One condition as itself, several as an OR group, none as `null` (Apty's "no conditions"). */
export function toRuleNode(
  conditions: readonly RuleCondition[],
): AptyRuleNode | null {
  if (conditions.length === 0) return null;
  if (conditions.length === 1) return toAptyCondition(conditions[0]!);
  return {
    type: "group",
    operator: "OR",
    children: conditions.map(toAptyCondition),
  };
}

function toPartialSelectorRows(
  rules: readonly PartialSelectorRule[],
): AptyPartialSelectorCondition[] {
  return rules.map((rule, i) => ({
    type: i === 0 ? "IF" : "OR_IF",
    category: "ATTRIBUTE",
    key: rule.attribute,
    relation: "pattern",
    value: [rule.pattern],
  }));
}

/**
 * The report as Apty's `domConfig` overrides. A setting this tool did not
 * measure is `null`, so Apty keeps its own value; the attribute priority
 * is always written, since DOM Config derives it.
 */
export function toAptyDomConfig(report: DomConfigReport): AptyDomConfig {
  return {
    attributePriority: report.attributePriority.value
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
    ignoreElementSelectionConditions: toRuleNode(
      report.rules.flatMap((rule) => rule.conditions),
    ),
    ignoreDomChangeConditions: toRuleNode(report.ignoreEvents.value),
    partialSelectorsConditions: toPartialSelectorRows(report.partialSelectors),
    enableShadowDOMSupport:
      report.shadowDom.basis === "default" ? null : report.shadowDom.value,
    domDebounceTime:
      report.debounce.basis === "default" ? null : report.debounce.value,
  };
}

/** Ignore DOM events in 5.x reads only positive Equals and Regex rows on `id` and the tag (MASTER-DR1, section 7, Part V). */
const DOM_EVENT_KEYS: ReadonlySet<string> = new Set(["id", "tag"]);
const DOM_EVENT_OPERATORS: ReadonlySet<RuleOperator> = new Set([
  "Equals",
  "Regex",
]);

function domEventReason(condition: RuleCondition): string | null {
  if (condition.category !== "Attribute Value") {
    return "Ignore DOM events reads only attribute values.";
  }
  if (!DOM_EVENT_OPERATORS.has(condition.operator)) {
    return "Ignore DOM events reads only positive Equals and Regex rows; negations and lists are skipped by 5.x.";
  }
  if (!DOM_EVENT_KEYS.has(condition.attribute ?? "")) {
    return condition.attribute === "class"
      ? "Ignore DOM events cannot read the class: 5.x does not map className."
      : "Ignore DOM events reads only id and the tag.";
  }
  return null;
}

function ruleConditionReason(condition: RuleCondition): string | null {
  return condition.category === "Attribute Value" &&
    NAME_TEST_KEYS.has(condition.attribute ?? "")
    ? "5.x reads key `name` as an attribute-name test."
    : null;
}

/** The SE's explicit include (true) or exclude (false), by rule id. */
export type ExportChoices = Readonly<Record<string, boolean>>;

/** Whether DOM Config v2 exports an item: accepted unless unticked, review or not verified only when ticked, rejected never. */
export function isExportedV2(
  item: { id: string; verification?: RuleVerificationSummary },
  choices: ExportChoices,
): boolean {
  const status = item.verification?.status ?? "not-verified";
  if (status === "rejected") return false;
  return choices[item.id] ?? status === "accepted";
}

export interface AptyExportV2 {
  overrides: AptyDomConfig;
  inexpressible: InexpressibleItem[];
}

/**
 * DOM Config v2 (design 5.5): accepted rules and the review rules the SE
 * ticked, checked against what 5.x can express. A setting not measured is `null`
 * or empty, so the Baseline keeps its own; `maxZIndex` is never written.
 */
export function toAptyDomConfigV2(
  report: DomConfigReport,
  choices: ExportChoices,
): AptyExportV2 {
  const inexpressible: InexpressibleItem[] = [];
  const keep =
    (
      setting: InexpressibleItem["setting"],
      reasonOf: (condition: RuleCondition) => string | null,
    ) =>
    (condition: RuleCondition) => {
      const reason = reasonOf(condition);
      if (reason) inexpressible.push({ setting, condition, reason });
      return reason === null;
    };
  const ruleConditions = report.rules
    .filter((rule) => isExportedV2(rule, choices))
    .flatMap((rule) => rule.conditions)
    .filter(keep("ignoreElementSelectionConditions", ruleConditionReason));
  const eventConditions = report.ignoreEvents.value.filter(
    keep("ignoreDomChangeConditions", domEventReason),
  );
  return {
    overrides: {
      attributePriority:
        report.attributePriority.basis === "default"
          ? []
          : report.attributePriority.value
              .split(",")
              .map((name) => name.trim())
              .filter(Boolean),
      ignoreElementSelectionConditions: toRuleNode(ruleConditions),
      ignoreDomChangeConditions: toRuleNode(eventConditions),
      partialSelectorsConditions: toPartialSelectorRows(
        report.partialSelectors.filter((row) => isExportedV2(row, choices)),
      ),
      enableShadowDOMSupport:
        report.shadowDom.basis === "default" ? null : report.shadowDom.value,
      domDebounceTime:
        report.debounce.basis === "default" ? null : report.debounce.value,
    },
    inexpressible,
  };
}

/** The overrides as a full `DOMConfigSchema`, Apty's defaults under the fields DOM Config does not write. */
export function overridesSchema(overrides: AptyDomConfig): DomConfigSchema {
  return domConfigSchema({
    attributePriority: overrides.attributePriority,
    ignoreElementSelectionConditions:
      overrides.ignoreElementSelectionConditions,
    ignoreDomChangeConditions: overrides.ignoreDomChangeConditions,
    enableShadowDOMSupport: overrides.enableShadowDOMSupport,
    domDebounceTime: overrides.domDebounceTime,
    ...(overrides.partialSelectorsConditions.length
      ? {
          partialSelectorsFunction: PARTIAL_ROWS_FUNCTION,
          partialSelectorsConditions: overrides.partialSelectorsConditions,
        }
      : {}),
  });
}

/** What 5.x will run: the Baseline (preset or tenant config) merged with the overrides (F3 `mergeDomConfig`). */
export function effectiveConfig(
  baseline: { source: BaselineSource; schema: DomConfigSchema },
  exported: AptyExportV2,
): EffectiveConfig {
  const overrides = overridesSchema(exported.overrides);
  const { maxZIndex: _unread, ...effective } = mergeDomConfig(
    baseline.schema,
    overrides,
  );
  return {
    baseline: baseline.source,
    overrides: exported.overrides,
    effective,
    replacesBaselinePartial:
      baseline.schema.partialSelectorsFunction !== null &&
      overrides.partialSelectorsFunction !== null,
    inexpressible: exported.inexpressible,
  };
}
