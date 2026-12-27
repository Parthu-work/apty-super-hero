/**
 * `evaluateRule` (rules-engine `rule/rule-evaluator.ts@3f3adba`) as the
 * Agent can decide it: true, false, or unknown when an input it needs was
 * not read. Groups short-circuit as the player's do: an AND is false at
 * its first false child, an OR true at its first true one, whatever is
 * unknown before it.
 */
import type { RegexOutcome } from "../regex.js";
import { compare } from "./compare.js";
import { evaluatePredicate, isPredicate } from "./predicate.js";
import {
  type RuleInputs,
  resolveOperand,
  resolveVariable,
} from "./resolver.js";
import type {
  ConditionNode,
  Operand,
  RuleNode,
  Tri,
  VariableOperand,
} from "./types.js";

type Outcome = Tri | "invalid";

/** One condition as decided, for the row that says why. */
export interface ConditionTrace {
  source: string;
  key: string;
  operator: string;
  /** The left value, when read; `why` when not. */
  value?: unknown;
  why?: string;
  right?: unknown;
  result: Outcome;
  /** How the value was found without the page (A-3: a constant script). */
  note?: string;
  /** The result an old release's defect gives; a newer one decides the other way. */
  defect?: PlayerDefect;
}

/**
 * What a player release gets wrong in a condition: "numbers" reads two
 * plain numbers as dates (fixed in 5.2.5), "unset" reads a page variable
 * that is not there as the text "undefined" (fixed in 5.2.4).
 */
export type PlayerDefect = "numbers" | "unset";

/** Whether the player has each defect; without it, the player at 3f3adba is meant. */
export type PlayerDefects = Readonly<Record<PlayerDefect, Tri>>;

const AT_PINNED_COMMIT: PlayerDefects = { numbers: true, unset: false };

export type RegexLookup = (pattern: string, input: string) => RegexOutcome;

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const SOURCES = new Set([
  "device",
  "os",
  "browser",
  "window",
  "page",
  "element",
  "country",
  "dateTime",
  "localStorage",
  "sessionStorage",
  "cookie",
  "userActivity",
  "customScript",
  "attribute",
  "augmentation",
  "screen",
]);
const OPERATORS = new Set([
  "eq",
  "neq",
  "contains",
  "notContains",
  "startsWith",
  "endsWith",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "notIn",
  "regex",
  "isValidEmail",
  "isNumber",
  "isNotNumber",
  "isEmpty",
  "isNotEmpty",
]);

const isOperand = (op: unknown): boolean =>
  isRec(op) &&
  ((op.kind === "var" &&
    typeof op.source === "string" &&
    SOURCES.has(op.source) &&
    typeof op.key === "string" &&
    op.key.length > 0) ||
    (op.kind === "literal" && "value" in op));

/** Whether a stored definition has the rule grammar's shape (the player's `RuleNodeSchema`, types.ts:67-218). */
export function isRuleNode(node: unknown): node is RuleNode {
  if (!isRec(node)) return false;
  if (node.type === "group") {
    return (
      (node.operator === "AND" || node.operator === "OR") &&
      Array.isArray(node.children) &&
      node.children.length > 0 &&
      node.children.every(isRuleNode)
    );
  }
  return (
    node.type === "condition" &&
    typeof node.operator === "string" &&
    OPERATORS.has(node.operator) &&
    isRec(node.left) &&
    node.left.kind === "var" &&
    isOperand(node.left) &&
    (node.right === null || node.right === undefined || isOperand(node.right))
  );
}

function rightOf(cond: ConditionNode, inputs: RuleInputs) {
  const right = cond.right as Operand | null | undefined;
  if (!right) return { known: true as const, value: undefined };
  if (
    (cond.operator === "in" || cond.operator === "notIn") &&
    right.kind === "literal"
  ) {
    return { known: true as const, value: right.value };
  }
  return resolveOperand(right, inputs);
}

function condition(
  cond: ConditionNode,
  inputs: RuleInputs,
  regex: RegexLookup,
  traces: ConditionTrace[],
  defects: PlayerDefects,
): Outcome {
  const left = resolveVariable(cond.left as VariableOperand, inputs);
  const base = {
    source: cond.left.source,
    key: cond.left.key,
    operator: cond.operator,
    ...(left.known && left.note ? { note: left.note } : {}),
  };
  if (!left.known) {
    traces.push({ ...base, why: left.why, result: "unknown" });
    return "unknown";
  }
  // Before 5.2.4 String() makes text of a window value that is not set
  // (rc-5.2.3:packages/libs/client/rules-evaluation/src/context/rule-evaluation-context.service.ts:193).
  const entry =
    base.source === "window" && left.value === undefined
      ? inputs.window?.[base.key]
      : undefined;
  const unsetText = entry?.known ? String(entry.value) : undefined;
  if (isPredicate(cond.operator)) {
    const { operator } = cond;
    const decided = byRelease(
      evaluatePredicate(operator, left.value),
      evaluatePredicate(operator, unsetText ?? left.value),
      "unset",
      defects,
    );
    traces.push({ ...base, value: left.value, ...decided });
    return decided.result;
  }
  const right = rightOf(cond, inputs);
  if (!right.known) {
    traces.push({
      ...base,
      value: left.value,
      why: right.why,
      result: "unknown",
    });
    return "unknown";
  }
  const { operator } = cond;
  const decided = byRelease(
    compare(operator, left.value, right.value, regex, true),
    compare(operator, unsetText ?? left.value, right.value, regex),
    unsetText ? "unset" : "numbers",
    defects,
  );
  traces.push({ ...base, value: left.value, right: right.value, ...decided });
  return decided.result;
}

const OPEN: Readonly<Record<PlayerDefect, string>> = {
  numbers:
    "Clients before 5.2.5 read these numbers as dates and decide it the other way, and the installed release is not known",
  unset:
    "Clients before 5.2.4 read a variable that is not set as text and decide it the other way, and the installed release is not known",
};

/** The two ways a condition is decided, and the one this release takes. */
function byRelease(
  fixed: Outcome,
  before: Outcome,
  defect: PlayerDefect,
  defects: PlayerDefects,
): Pick<ConditionTrace, "result" | "why" | "defect"> {
  if (fixed === before || defects[defect] === false) return { result: fixed };
  return defects[defect] === true
    ? { result: before, defect }
    : { result: "unknown", why: OPEN[defect] };
}

function node(
  rule: RuleNode,
  inputs: RuleInputs,
  regex: RegexLookup,
  traces: ConditionTrace[],
  defects: PlayerDefects,
): Outcome {
  if (rule.type === "condition")
    return condition(rule, inputs, regex, traces, defects);
  const decisive = rule.operator === "AND" ? false : true;
  let open = false;
  for (const child of rule.children) {
    const result = node(child, inputs, regex, traces, defects);
    if (result === decisive) return decisive;
    // The player throws at an invalid pattern only if it reaches it; after an
    // undecided child, whether it does is not known.
    if (result === "invalid") return open ? "unknown" : "invalid";
    if (result === "unknown") open = true;
  }
  return open ? "unknown" : !decisive;
}

export interface RuleToEvaluate {
  id: string;
  name?: string;
  definition: unknown;
}

export interface PassResult {
  results: Record<string, Tri>;
  traces: Record<string, ConditionTrace[]>;
  /** The rule whose pattern the player's `new RegExp` throws on, when that fails the whole pass: every rule is unknown. */
  invalid?: { id: string; name?: string };
  /** `isolateInvalid`: the rules whose pattern throws; each is false on its own. */
  invalidRules?: string[];
  /** Rules whose definition does not have the grammar's shape. */
  malformed: string[];
}

/**
 * One evaluation pass, as `RuleEvaluationService` runs it: a rule that
 * throws fails them all (rule-evaluation.service.ts:109-114@3f3adba), or
 * with `isolateInvalid` only itself (:115-128 in rc-5.2.5).
 */
export function evaluatePass(
  rules: readonly RuleToEvaluate[],
  inputs: RuleInputs,
  regex: RegexLookup,
  {
    isolateInvalid = false,
    defects = AT_PINNED_COMMIT,
  }: { isolateInvalid?: boolean; defects?: PlayerDefects } = {},
): PassResult {
  const results: Record<string, Tri> = {};
  const traces: Record<string, ConditionTrace[]> = {};
  const malformed: string[] = [];
  const invalidRules: string[] = [];
  let invalid: PassResult["invalid"];
  for (const rule of rules) {
    const trace: ConditionTrace[] = [];
    traces[rule.id] = trace;
    if (!isRuleNode(rule.definition)) {
      malformed.push(rule.id);
      results[rule.id] = "unknown";
      continue;
    }
    const outcome = node(rule.definition, inputs, regex, trace, defects);
    if (outcome === "invalid" && isolateInvalid) {
      invalidRules.push(rule.id);
      results[rule.id] = false;
      continue;
    }
    if (outcome === "invalid") {
      invalid ??= { id: rule.id, ...(rule.name ? { name: rule.name } : {}) };
      results[rule.id] = "unknown";
      continue;
    }
    results[rule.id] = outcome;
  }
  if (invalid) {
    for (const id of Object.keys(results)) results[id] = "unknown";
  }
  return {
    results,
    traces,
    malformed,
    ...(invalid ? { invalid } : {}),
    ...(invalidRules.length > 0 ? { invalidRules } : {}),
  };
}

/** The (pattern, input) pairs the pass will ask the regex worker about, run beforehand. */
export function regexPairsOf(
  rules: readonly RuleToEvaluate[],
  inputs: RuleInputs,
): Array<{ pattern: string; input: string }> {
  const pairs: Array<{ pattern: string; input: string }> = [];
  const visit = (rule: RuleNode) => {
    if (rule.type === "group") {
      rule.children.forEach(visit);
      return;
    }
    if (rule.operator !== "regex") return;
    const left = resolveVariable(rule.left, inputs);
    const right = rightOf(rule, inputs);
    if (
      left.known &&
      right.known &&
      typeof left.value === "string" &&
      typeof right.value === "string"
    ) {
      pairs.push({ pattern: right.value, input: left.value });
    }
  };
  for (const rule of rules)
    if (isRuleNode(rule.definition)) visit(rule.definition);
  return pairs;
}

/** The keys a pass reads per source: the reader asks the page for these only. */
export function keysOf(
  rules: readonly RuleToEvaluate[],
): Record<string, string[]> {
  const keys: Record<string, Set<string>> = {};
  const add = (op: unknown) => {
    if (
      !isRec(op) ||
      op.kind !== "var" ||
      typeof op.source !== "string" ||
      typeof op.key !== "string"
    )
      return;
    const set = keys[op.source] ?? new Set<string>();
    set.add(op.key);
    keys[op.source] = set;
  };
  const visit = (rule: RuleNode) => {
    if (rule.type === "group") return rule.children.forEach(visit);
    add(rule.left);
    add(rule.right);
  };
  for (const rule of rules)
    if (isRuleNode(rule.definition)) visit(rule.definition);
  return Object.fromEntries(Object.entries(keys).map(([s, k]) => [s, [...k]]));
}
