/**
 * One result for a case (SE flow WP10): every group's causes collected,
 * de-duplicated by rule and subject, ordered by gate, and the case's status.
 * Pure: the orchestrator in browser-runtime runs the groups.
 */
import type { AptyVersion } from "../apty/content-source.js";
import { isInferredFinding } from "../apty/coverage/inferred.js";
import {
  RULE_REGISTRY,
  type RuleRegistry,
  ruleStatus,
} from "../apty/coverage/registry.js";
import type { CheckGroup, SymptomId } from "../apty/coverage/symptoms.js";
import { GROUP_ORDER } from "../apty/coverage/symptoms.js";
import type { VersionNote } from "../apty/coverage/version-names.js";
import type { ChecklistRow } from "./rows.js";

export interface CaseCause {
  ruleId: string;
  /** The coverage-manifest condition the rule implements. */
  condition?: string;
  group: CheckGroup;
  /** An issue to fix, or a candidate to check (inferred, or decided on the page). */
  kind: "issue" | "candidate";
  summary: string;
  fix: string;
  evidence: string[];
  subject: string;
  /** Which of the rule's causes it is, when the rule has several texts. */
  variant?: string;
  cardPageId?: string;
}

export type CaseStatus = "issues" | "candidates" | "clear" | "no_data";

export interface CaseRunResult {
  status: CaseStatus;
  headline: string;
  version: AptyVersion | "unknown";
  symptoms: SymptomId[];
  issues: CaseCause[];
  candidates: CaseCause[];
  /** Rows left "?" that are not candidates: what the checks could not decide. */
  notChecked: string[];
  rows: ChecklistRow[];
  /** Why Apty's data could not be read, for `no_data`. */
  noDataReason?: string;
  /** The cause that hides the others: with it, nothing of Apty shows here. */
  hidesTheRest?: string;
  /** With no cause found: the step most likely to show it. */
  leftToDo?: string;
  /** Row ids whose status differs from the previous run of the case (Re-check). */
  changed?: string[];
  /** The SE's question as the chat shows it (masked), so Re-check can ask it again. */
  question?: string;
  /** Owner C15: a feature this version calls by another name, shown with the version. */
  versionNotes?: VersionNote[];
}

export const CASE_HEADLINES: Record<CaseStatus, string> = {
  issues: "Issues found, please fix all of these",
  clear: "No issue found in Apty's data",
  no_data: "Could not read Apty's data",
  candidates: "Possible causes to check",
};

/**
 * The gate order a cause is listed in (WP10 item 2): platform, load,
 * scripts that block every flow (SCR-13), widget, item, audience, rules,
 * launch and steps, element, user history.
 */
function rank(cause: CaseCause): number {
  if (/SCR-13/.test(cause.ruleId)) return GROUP_ORDER.indexOf("Load") + 0.5;
  return GROUP_ORDER.indexOf(cause.group);
}

function dedupe(causes: readonly CaseCause[]): CaseCause[] {
  const seen = new Map<string, CaseCause>();
  for (const cause of causes) {
    const key = `${cause.ruleId}\u0000${cause.subject}`;
    const had = seen.get(key);
    // An issue outranks a candidate for the same rule and subject.
    if (!had || (had.kind === "candidate" && cause.kind === "issue")) {
      seen.set(key, cause);
    }
  }
  return [...seen.values()]
    .map((cause, index) => ({ cause, index }))
    .sort((a, b) => rank(a.cause) - rank(b.cause) || a.index - b.index)
    .map(({ cause }) => cause);
}

export interface AggregateInput {
  version: AptyVersion | "unknown";
  symptoms: readonly SymptomId[];
  rows: readonly ChecklistRow[];
  causes: readonly CaseCause[];
  /** Set when the files the checks need could not be read at all. */
  noData?: string;
  previous?: readonly ChecklistRow[];
  /** WP13: a rule demoted to candidate is never an issue, nor is an inferred condition (owner Q5). */
  registry?: RuleRegistry;
}

export function aggregate(input: AggregateInput): CaseRunResult {
  const registry = input.registry ?? RULE_REGISTRY;
  const causes = dedupe(
    input.causes.map((cause) =>
      cause.kind === "issue" &&
      (ruleStatus(cause.ruleId, registry) === "candidate" ||
        isInferredFinding(cause.condition))
        ? { ...cause, kind: "candidate" as const }
        : cause,
    ),
  );
  const issues = causes.filter((c) => c.kind === "issue");
  const candidates = causes.filter((c) => c.kind === "candidate");
  const notChecked = input.rows
    .filter((row) => row.status === "unknown" && !row.pending)
    .filter(
      (row) =>
        !candidates.some(
          (c) => row.ruleId === c.ruleId && row.id.endsWith(`:${c.subject}`),
        ),
    )
    .map((row) => row.label);
  // With no data the only "issues" are the files that failed to load.
  const status: CaseStatus = input.noData
    ? "no_data"
    : issues.length > 0
      ? "issues"
      : candidates.length > 0
        ? "candidates"
        : "clear";
  return {
    status,
    headline: CASE_HEADLINES[status],
    version: input.version,
    symptoms: [...input.symptoms],
    issues,
    candidates,
    notChecked: [...new Set(notChecked)],
    rows: [...input.rows],
    ...(input.noData && status === "no_data"
      ? { noDataReason: input.noData }
      : {}),
    ...(input.previous
      ? { changed: changedRows(input.previous, input.rows) }
      : {}),
  };
}

/** The rows whose status changed since the last run ("Changed since last check"). */
export function changedRows(
  previous: readonly ChecklistRow[],
  next: readonly ChecklistRow[],
): string[] {
  const before = new Map(previous.map((r) => [r.id, r.status]));
  return next
    .filter((r) => before.has(r.id) && before.get(r.id) !== r.status)
    .map((r) => r.id);
}
