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
  /** The answer turns on the installed Client's version, which was not read: the card offers to read it. */
  needsClientVersion?: boolean;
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

/** "info": every row only informs (Ask Dapty gave up, a language read), so the area proved nothing. */
export type AreaStatus = "pass" | "fail" | "unknown" | "info";

export interface RowArea {
  group: CheckGroup;
  /** The worst row: any issue fails the area; a row still undecided or running leaves it "?"; info counts as checked. */
  status: AreaStatus;
  rows: ChecklistRow[];
}

/** Owner U-1: the rows grouped by area, for "Checked N areas: x ✓, y ✗, z ?". */
export function rowAreas(rows: readonly ChecklistRow[]): {
  areas: RowArea[];
  pass: number;
  fail: number;
  unknown: number;
} {
  const byGroup = new Map<CheckGroup, ChecklistRow[]>();
  for (const r of rows)
    byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r]);
  const areas = [...byGroup]
    .sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b))
    .map(([group, members]): RowArea => {
      const done = members.filter((r) => !r.pending);
      const status: AreaStatus = done.some((r) => r.status === "fail")
        ? "fail"
        : members.some((r) => r.pending || r.status === "unknown")
          ? "unknown"
          : members.every((r) => r.status === "info")
            ? "info"
            : "pass";
      return { group, status, rows: members };
    });
  const count = (status: AreaStatus) =>
    areas.filter((a) => a.status === status).length;
  return {
    areas,
    pass: count("pass"),
    fail: count("fail"),
    unknown: count("unknown"),
  };
}
