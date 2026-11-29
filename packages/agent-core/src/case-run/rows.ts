/**
 * One line of the live checklist (SE flow WP7): what a check found, from
 * where, streamed while the checks run. Only the final result reaches the
 * model and the case record; rows are for the SE.
 */
import type { AptyVersion } from "../apty/content-source.js";
import { type CheckGroup, GROUP_ORDER } from "../apty/coverage/symptoms.js";

export type RowStatus = "pass" | "fail" | "unknown" | "info";

export type RowSource =
  | "page"
  | "agent"
  | "client"
  | "capture"
  | "dapty"
  | "cards"
  | "not-checked";

export interface ChecklistRow {
  /** Stable per check: a later row with the same id replaces the earlier one. */
  id: string;
  group: CheckGroup;
  label: string;
  status: RowStatus;
  source: RowSource;
  /** Still running: the summary counts it as not done. */
  pending?: boolean;
  evidence?: string[];
  ruleId?: string;
  cardPageId?: string;
  reason?: string;
  version: AptyVersion | "unknown";
}

/**
 * `rows` with `row` added: replacing the row with its id where there is one,
 * ordered by group (C6), and by first appearance within a group.
 */
export function withRow(
  rows: readonly ChecklistRow[],
  row: ChecklistRow,
): ChecklistRow[] {
  const at = rows.findIndex((existing) => existing.id === row.id);
  const next =
    at === -1 ? [...rows, row] : rows.map((r, i) => (i === at ? row : r));
  const rank = (r: ChecklistRow) => GROUP_ORDER.indexOf(r.group);
  return next
    .map((r, index) => ({ r, index }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.index - b.index)
    .map(({ r }) => r);
}

/** "4 of 9 checks done, 1 issue": the numbers the live summary reads. */
export function rowSummary(rows: readonly ChecklistRow[]): {
  done: number;
  total: number;
  issues: number;
} {
  return {
    done: rows.filter((row) => !row.pending).length,
    total: rows.length,
    issues: rows.filter((row) => !row.pending && row.status === "fail").length,
  };
}
