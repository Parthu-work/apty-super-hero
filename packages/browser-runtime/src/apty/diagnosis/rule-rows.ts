/**
 * The words for a rule's decision on the page (SE flow WP5): which
 * conditions decided it, each value masked by the redaction mode before
 * it reaches the card or a model.
 */
import {
  NUMBERS_COMPARED_FROM,
  type rules,
  UNSET_WINDOW_FROM,
} from "@apty/agent-core";
import {
  currentRedactionMode,
  redactJsonTextInMode,
} from "../../runtime/redaction-mode.js";
import type { RuleEvaluation } from "./types.js";

const PHRASE: Record<string, [string, string]> = {
  eq: ["is", "is not"],
  neq: ["is not", "is"],
  contains: ["contains", "does not contain"],
  notContains: ["does not contain", "contains"],
  startsWith: ["starts with", "does not start with"],
  endsWith: ["ends with", "does not end with"],
  gt: ["is greater than", "is not greater than"],
  gte: ["is at least", "is less than"],
  lt: ["is less than", "is not less than"],
  lte: ["is at most", "is more than"],
  in: ["is in", "is not in"],
  notIn: ["is not in", "is in"],
  regex: ["matches", "does not match"],
  isEmpty: ["is empty", "is not empty"],
  isNotEmpty: ["is not empty", "is empty"],
  isNumber: ["is a number", "is not a number"],
  isNotNumber: ["is not a number", "is a number"],
  isValidEmail: ["is a valid email", "is not a valid email"],
};

/**
 * A value as a row shows it: redacted with its key, so a value under a key
 * such as `token` or `session` is masked whatever it looks like; a cookie's
 * value is never shown unless redaction is off.
 */
export function shown(value: unknown, source: string, key: string): string {
  if (value === undefined) return "(not set)";
  if (value === null) return "(null)";
  const raw = String(
    value instanceof Date
      ? value.toISOString()
      : typeof value === "string"
        ? value
        : JSON.stringify(value),
  );
  const mode = currentRedactionMode();
  if (source === "cookie" && mode !== "off") {
    return `(${raw.length} characters, masked)`;
  }
  const leaf = key.split(".").pop() || key;
  let masked: unknown;
  try {
    const redacted = redactJsonTextInMode(
      JSON.stringify({ [leaf]: raw }),
      mode,
    );
    masked = (JSON.parse(redacted) as Record<string, unknown>)[leaf];
  } catch {
    masked = undefined;
  }
  return `"${String(masked ?? "(masked)").slice(0, 80)}"`;
}

const DEFECT: Readonly<Record<rules.PlayerDefect, string>> = {
  numbers: "it reads the numbers as dates",
  unset: "it reads a value that is not set as text",
};

export const DEFECT_FIXED_IN: Readonly<Record<rules.PlayerDefect, string>> = {
  numbers: NUMBERS_COMPARED_FROM,
  unset: UNSET_WINDOW_FROM,
};

/** The release that decides this rule the right way, when the installed one does not. */
export function fixedInRelease(
  evaluation: RuleEvaluation | undefined,
  ruleId: string,
): string | undefined {
  const [by] = evaluation?.defects?.[ruleId] ?? [];
  return by && DEFECT_FIXED_IN[by];
}

/** `page.path "/accounts/7" does not contain "/leads"`. */
function traceText(trace: rules.ConditionTrace): string {
  // A custom script's key is its code, which never reaches a row or a model (A8).
  const name =
    trace.source === "customScript"
      ? "custom script"
      : `${trace.source}.${trace.key}`;
  if (trace.result === "unknown" && trace.why) return `${name}: ${trace.why}`;
  if (trace.note) return `${name}: ${trace.note}`;
  const [yes, no] = PHRASE[trace.operator] ?? [
    trace.operator,
    `not ${trace.operator}`,
  ];
  const phrase = trace.result === true ? yes : no;
  const predicate =
    trace.right === undefined && trace.operator.startsWith("is");
  if (trace.defect) {
    const other = trace.result === true ? no : yes;
    return `${name} ${shown(trace.value, trace.source, trace.key)} ${other}${predicate ? "" : ` ${shown(trace.right, trace.source, trace.key)}`}, but this Client decides it the other way (${DEFECT[trace.defect]})`;
  }
  return predicate
    ? `${name} ${shown(trace.value, trace.source, trace.key)} ${phrase}`
    : `${name} ${shown(trace.value, trace.source, trace.key)} ${phrase} ${shown(trace.right, trace.source, trace.key)}`;
}

/** The conditions that decided a rule: its true ones, false ones, or the unknown ones. */
export function decidingText(
  evaluation: RuleEvaluation,
  ruleId: string,
): string {
  const player = evaluation.player?.[ruleId];
  if (player) {
    const { player: _said, ...own } = evaluation;
    const why = decidingText(
      { ...own, results: { ...own.results, [ruleId]: player.agent } },
      ruleId,
    );
    const found =
      player.agent === "unknown"
        ? "the Agent could not decide it"
        : `the Agent finds it ${player.agent}`;
    return `the player's dev-mode panel says ${player.says}; ${found}${why ? ` (${why})` : ""}`;
  }
  const result = evaluation.results[ruleId];
  const traces = evaluation.traces[ruleId] ?? [];
  if (evaluation.invalid) {
    const name = evaluation.invalid.name ?? evaluation.invalid.id;
    return `the pattern in rule "${name}" is invalid, so ${evaluation.invalid.releaseUnknown ? "a player before 5.2.5" : "the player"} fails every rule in this pass${evaluation.invalid.releaseUnknown ? " (5.2.5 and later fail only that rule)" : ""}`;
  }
  if (evaluation.invalidRules?.includes(ruleId)) {
    return "its regular expression is invalid, so the player counts this rule as not met";
  }
  const deciding = traces.filter((t) =>
    result === "unknown" ? t.result === "unknown" : t.result === result,
  );
  return (deciding.length > 0 ? deciding : traces)
    .slice(0, 3)
    .map(traceText)
    .join("; ");
}
