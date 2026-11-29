/**
 * The case as Copy for support adds it (SE flow WP10 item 5): the status,
 * each issue and candidate with its rule ID, KB card citation and evidence,
 * every row's rule ID and status, and what was not checked. As the Ask
 * Dapty evidence bundle does (`dapty-evidence.ts`), no URL and no tenant,
 * application, environment, user or chat ID goes out, and every string is
 * redacted in the current mode (AUDIT-CORRECTIONS A8: user IDs inside paths
 * are masked too).
 */
import type { CaseRunResult } from "@apty/agent-core";
import { redactText } from "../../runtime/redaction-mode.js";

const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s)"']+/gi;
const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SCOPED_ID = /\b(tenant|app|env)-[\w-]+/g;
const USER_PATH = /\busers\/[^/\s:]+/g;
const CHAT_FILE = /\bwidget-chat\/[^/\s]+\.json/g;

const clean = (text: string) =>
  redactText(text)
    .replace(URL_IN_TEXT, "[url]")
    .replace(SCOPED_ID, "$1-[id]")
    .replace(USER_PATH, "users/[id]")
    .replace(CHAT_FILE, "widget-chat/[id].json")
    .replace(UUID, "[id]");

export function caseSupportText(caseRun: CaseRunResult): string {
  const causes = [...caseRun.issues, ...caseRun.candidates].flatMap((cause) => [
    `${cause.kind === "issue" ? "Issue" : "Candidate"} ${cause.ruleId}${
      cause.cardPageId ? ` (kb://${cause.cardPageId})` : ""
    }: ${clean(cause.summary)}`,
    ...cause.evidence.map((line) => `  Evidence: ${clean(line)}`),
    `  Fix: ${clean(cause.fix)}`,
  ]);
  const rows = caseRun.rows.flatMap((row) =>
    row.ruleId ? [`${row.ruleId} ${row.status}`] : [],
  );
  return [
    `Case: ${caseRun.status} · Apty ${caseRun.version} · ${caseRun.headline}`,
    ...(caseRun.noDataReason ? [`Why: ${clean(caseRun.noDataReason)}`] : []),
    ...causes,
    ...(rows.length > 0 ? [`Checks: ${[...new Set(rows)].join("; ")}`] : []),
    ...(caseRun.notChecked.length > 0
      ? [`Not checked: ${caseRun.notChecked.map(clean).join("; ")}`]
      : []),
  ].join("\n");
}
