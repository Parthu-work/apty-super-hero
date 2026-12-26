/**
 * The kill switch: a rule the organization policy lists in `disabledRules`
 * gives no answer. Its row says it is paused and what to collect instead,
 * and none of its causes reaches the result, whatever the check found.
 */
import {
  CASE_HEADLINES,
  type CaseRunResult,
  type CaseStatus,
} from "../../case-run/aggregate.js";
import type { ChecklistRow } from "../../case-run/rows.js";

const ELEMENT =
  "the element's HTML, the item and step name, and a screenshot of the page";
const LOAD =
  "a HAR of the page load, the Apty version and the environment's name";
const USER =
  "the user's ID, what the user did, and when the item last showed for them";
const ITEM =
  "the item's name, its settings in Studio, and the affected user's segments";

const COLLECT: Readonly<Record<string, string>> = {
  SEL: ELEMENT,
  CAP: ELEMENT,
  DOM: ELEMENT,
  ST5: ELEMENT,
  FR4: ELEMENT,
  SPA4: ELEMENT,
  SPA5: ELEMENT,
  LD4: LOAD,
  LD5: LOAD,
  LOAD: LOAD,
  LOG: LOAD,
  WNV: LOAD,
  W4X: LOAD,
  CTX4: LOAD,
  CTX5: LOAD,
  UH4: USER,
  UH5: USER,
  AT4: USER,
  AT5: USER,
  SCR: "the script's name and the errors in the page's console",
  DAP: "the question asked, the time, and the answer the chat showed",
};

/** What the SE collects for a paused rule, by its family. */
export function collectFor(ruleId: string): string {
  return COLLECT[ruleId.split("-")[0] ?? ""] ?? ITEM;
}

export function pausedReason(ruleId: string): string {
  return `This check is paused; collect: ${collectFor(ruleId)}.`;
}

export function pausedRow(
  row: ChecklistRow,
  disabled: ReadonlySet<string>,
): ChecklistRow {
  if (!row.ruleId || !disabled.has(row.ruleId)) return row;
  const { evidence: _evidence, needsClientVersion: _asks, ...kept } = row;
  const reason = pausedReason(row.ruleId);
  return {
    ...kept,
    status: "unknown",
    ...(row.label === reason ? {} : { reason }),
  };
}

/** The case without the paused rules' answers; its status is what the other checks found. */
export function pausedCaseRun(
  caseRun: CaseRunResult,
  disabled: ReadonlySet<string>,
): CaseRunResult {
  const paused = caseRun.rows.filter(
    (row) => row.ruleId !== undefined && disabled.has(row.ruleId),
  );
  const allowed = (cause: { ruleId: string }) => !disabled.has(cause.ruleId);
  const issues = caseRun.issues.filter(allowed);
  const candidates = caseRun.candidates.filter(allowed);
  const dropped =
    issues.length < caseRun.issues.length ||
    candidates.length < caseRun.candidates.length;
  if (paused.length === 0 && !dropped) return caseRun;
  const status: CaseStatus =
    caseRun.status === "no_data"
      ? "no_data"
      : issues.length > 0
        ? "issues"
        : candidates.length > 0
          ? "candidates"
          : "clear";
  return {
    ...caseRun,
    status,
    headline: CASE_HEADLINES[status],
    issues,
    candidates,
    rows: caseRun.rows.map((row) => pausedRow(row, disabled)),
    notChecked: [
      ...new Set([...caseRun.notChecked, ...paused.map((row) => row.label)]),
    ],
  };
}
