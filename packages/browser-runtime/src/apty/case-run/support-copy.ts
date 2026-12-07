/**
 * The case as Copy for support adds it (SE flow WP10 item 5): the status,
 * each issue and candidate with its rule ID, KB card citation and evidence,
 * every row's rule ID and status, and what was not checked. As the Ask
 * Dapty evidence bundle does (`dapty-evidence.ts`), no URL and no tenant,
 * application, environment, user or chat ID goes out, and every string is
 * redacted in the current mode (AUDIT-CORRECTIONS A8: user IDs inside paths
 * are masked too). The case's own IDs go by value as well as by shape
 * (`known-ids.ts`): a 4.x tenant key has no shape to catch.
 */
import {
  type CaseRunResult,
  type ChecklistRow,
  type RowStatus,
  rowAreas,
  versionNoteText,
} from "@apty/agent-core";
import { redactText } from "../../runtime/redaction-mode.js";
import { withoutKnownIds } from "./known-ids.js";

const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s)"']+/gi;
const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SCOPED_ID = /\b(tenant|app|env)-[\w-]+/g;
const USER_PATH = /\busers\/[^/\s:]+/g;
const CHAT_FILE = /\bwidget-chat\/[^/\s]+\.json/g;

/** A string as it may leave the panel or be stored: redacted, and no URL or tenant, application, environment, user, chat or item ID. */
export const supportClean = (text: string) =>
  withoutKnownIds(redactText(text))
    .replace(URL_IN_TEXT, "[url]")
    .replace(SCOPED_ID, "$1-[id]")
    .replace(USER_PATH, "users/[id]")
    .replace(CHAT_FILE, "widget-chat/[id].json")
    .replace(UUID, "[id]");

const MARK: Record<RowStatus, string> = {
  pass: "✓",
  fail: "✗",
  unknown: "?",
  info: "i",
};

/** Owner U-1: the checklist under its areas, as the panel keeps it. */
export function checklistSupportText(rows: readonly ChecklistRow[]): string[] {
  const { areas, pass, fail, unknown } = rowAreas(rows);
  if (areas.length === 0) return [];
  return [
    `Checklist: Checked ${areas.length === 1 ? "1 area" : `${areas.length} areas`}: ${pass} ✓, ${fail} ✗, ${unknown} ?`,
    ...areas.flatMap((area) => [
      `  ${area.group} ${MARK[area.status]}`,
      ...area.rows.map(
        (row) =>
          `    ${row.pending ? "?" : MARK[row.status]} ${
            row.group === "Context"
              ? `Apty ${row.version}`
              : supportClean(row.label)
          }${row.reason ? `: ${supportClean(row.reason)}` : ""}`,
      ),
    ]),
  ];
}

export function caseSupportText(
  caseRun: CaseRunResult,
  checklist: readonly ChecklistRow[] = [],
): string {
  const causes = [...caseRun.issues, ...caseRun.candidates].flatMap((cause) => [
    `${cause.kind === "issue" ? "Issue" : "Candidate"} ${cause.ruleId}${
      cause.cardPageId ? ` (kb://${cause.cardPageId})` : ""
    }: ${supportClean(cause.summary)}`,
    ...cause.evidence.map((line) => `  Evidence: ${supportClean(line)}`),
    `  Fix: ${supportClean(cause.fix)}`,
  ]);
  const rows = caseRun.rows.flatMap((row) =>
    row.ruleId ? [`${row.ruleId} ${row.status}`] : [],
  );
  return [
    `Case: ${caseRun.status} · Apty ${caseRun.version} · ${caseRun.headline}`,
    ...(caseRun.versionNotes ?? []).map(versionNoteText),
    ...(caseRun.noDataReason
      ? [`Why: ${supportClean(caseRun.noDataReason)}`]
      : []),
    ...causes,
    ...(rows.length > 0 ? [`Checks: ${[...new Set(rows)].join("; ")}`] : []),
    ...(caseRun.notChecked.length > 0
      ? [`Not checked: ${caseRun.notChecked.map(supportClean).join("; ")}`]
      : []),
    ...checklistSupportText(checklist),
  ].join("\n");
}
