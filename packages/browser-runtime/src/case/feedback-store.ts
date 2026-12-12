/**
 * Case outcomes for the KB owner (K25, L3): each row holds ids, numbers and
 * codes, and the SE's note Strict-redacted, with none of the case's IDs. Kept in apty-cases-db on this
 * device; the export is a file the SE reviews, then copies or downloads.
 * Nothing is sent.
 */
import type { CaseRecord } from "@apty/agent-core";
import { withoutKnownIds } from "../apty/case-run/known-ids.js";
import { redactTextStrict } from "../runtime/redaction-mode.js";
import type { CaseStore, FeedbackRow } from "../storage/case-store.js";

/** A closed case's answer: whether the finding was right, and which card was. */
export async function recordOutcome(
  store: CaseStore,
  record: CaseRecord,
  now = new Date(),
): Promise<FeedbackRow> {
  const row: FeedbackRow = {
    at: now.toISOString(),
    caseId: record.id,
    ...(record.aptyVersion ? { aptyVersion: record.aptyVersion } : {}),
    ...(record.finding?.cardPageId
      ? { shownCardId: record.finding.cardPageId }
      : {}),
    ...(record.rightCardId ? { rightCardId: record.rightCardId } : {}),
    outcome: record.outcome,
    ...(record.note
      ? { note: withoutKnownIds(redactTextStrict(record.note)).slice(0, 1000) }
      : {}),
  };
  await store.addFeedback(row);
  return row;
}

const CSV_COLUMNS = [
  "date",
  "case id",
  "Apty version",
  "card shown",
  "right card",
  "outcome",
  "note",
] as const;

function csvCell(value: string | number | undefined): string {
  const text = value === undefined ? "" : String(value);
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * The tracking sheet: one row per closed case, in time order. Wrong-card
 * and "This helped" marks an earlier version kept on KB pack cards carry a
 * `mark` and are left out (owner U-3).
 */
export function feedbackCsv(rows: readonly FeedbackRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) {
    if ("mark" in row) continue;
    lines.push(
      [
        row.at.slice(0, 10),
        row.caseId,
        row.aptyVersion,
        row.shownCardId,
        row.rightCardId,
        row.outcome,
        row.note,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
