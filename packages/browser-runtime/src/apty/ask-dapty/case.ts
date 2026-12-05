/**
 * Ask Dapty inside a case run (SE flow WP11 item 1, D-DAPTY-WHEN): asked
 * beside the checks, or only once they find nothing. Its outcome never
 * changes the checks' rows, causes or requests; it adds one Knowledge row
 * and the guidance.
 */
import {
  type AptyVersion,
  type AskDaptyOutcome,
  type AskDaptyWhen,
  CASE_SYMPTOMS,
  type ChecklistRow,
  type SymptomId,
} from "@apty/agent-core";
import type { KbToolResult } from "../../kb/kb-index.js";
import {
  type AskDaptyGuidance,
  askDaptyGuidance,
  askDaptyPendingRow,
  askDaptyRow,
  cardsGateOpen,
  offersAskDaptyRetry,
} from "./rows.js";

/** The SE's Retry after a timeout (owner A4): `runCheck.packId`, and the tool its answer shows as. */
export const ASK_DAPTY_RETRY_PACK = "ask-dapty";
export const ASK_DAPTY_RETRY_TOOL = "ask_dapty_retry";

/** Ask Dapty is asked for the symptoms a case answers; every other symptom keeps today's answer. */
export const asksDaptyFor = (symptoms: readonly SymptomId[]): boolean =>
  symptoms.some((symptom) => CASE_SYMPTOMS.has(symptom));

const TOPIC: Partial<Record<SymptomId, string>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
  "S-ANNOUNCE": "announcement",
  "S-CHECKLIST": "checklist",
  "S-KC": "knowledge content",
  "S-LOCALE": "language",
  "S-ONBOARD": "onboarding",
  "S-LINK": "permalink",
  "S-SAVE": "save for later",
  "S-REMIND": "reminder",
  "S-SCRIPT": "script",
  "S-LOGS": "console errors",
  "S-PAGE": "element selection",
};

/** What the result carries of Ask Dapty: for the SE only, never in the model's transcript. */
export interface AskDaptySummary {
  kind: AskDaptyOutcome["kind"];
  label: string;
  guidance?: AskDaptyGuidance;
  /** Whether the KB cards may answer (WP11 item 5). */
  cardsGateOpen: boolean;
  /** The KB card matching the SE's question, looked up only with the gate open. */
  card?: { query: string; result: KbToolResult };
  /** A-7: the gate was open but no KB pack is loaded, so no card could answer. */
  cardsUnavailable?: "no_pack";
  /** Owner A4: no answer in time; the card offers Retry. */
  retry?: true;
}

/** "Nothing found": the checks finished with no cause in the data, or no data. */
export type ChecksFinding = "issue" | "nothing";

export interface CaseAskDaptyInput {
  question: string;
  version: AptyVersion | undefined;
  when: AskDaptyWhen;
  /** Settles when the checks do; read only in `nothing-found` mode. */
  checks: Promise<ChecksFinding>;
  ask: (version: AptyVersion, question: string) => Promise<AskDaptyOutcome>;
  push: (row: ChecklistRow) => void;
  /** The case's symptoms: a tool item's kind joins the prefix. */
  symptoms?: readonly SymptomId[];
}

/**
 * The question as Ask Dapty gets it: prefixed with the case's version
 * (D-KB) and, for every symptom but the workflow ones and Ask Dapty's own,
 * the item's kind or feature, so retrieval finds its documents rather than
 * a workflow's.
 */
function versionedQuestion(
  version: AptyVersion,
  question: string,
  symptoms: readonly SymptomId[],
) {
  const topics = [
    ...new Set(symptoms.flatMap((s) => (TOPIC[s] ? [TOPIC[s]] : []))),
  ];
  const topic = topics.length > 0 ? ` ${topics.join(" or ")}` : "";
  return `Apty ${version}${topic}: ${question}`;
}

export async function runCaseAskDapty({
  question,
  version,
  when,
  checks,
  ask,
  push,
  symptoms = [],
}: CaseAskDaptyInput): Promise<AskDaptySummary | undefined> {
  if (when === "nothing-found" && (await checks) === "issue") return undefined;
  let outcome: AskDaptyOutcome;
  if (version) {
    push(askDaptyPendingRow(version));
    // D-KB: one KB application holds both versions' documents, so retrieval
    // cannot pick the version; the question names it instead.
    outcome = await ask(
      version,
      versionedQuestion(version, question, symptoms),
    ).catch(
      (): AskDaptyOutcome => ({
        kind: "error",
        route: "stream",
        reason: "network",
      }),
    );
  } else {
    outcome = { kind: "not_set_up", reason: "no_application_for_version" };
  }
  const row = askDaptyRow(outcome, version ?? "unknown");
  push(row);
  const found = askDaptyGuidance(outcome);
  const guidance =
    found && version
      ? { ...found, title: `${found.title} · Apty ${version}` }
      : found;
  return {
    kind: outcome.kind,
    label: row.label,
    ...(guidance ? { guidance } : {}),
    cardsGateOpen: cardsGateOpen(outcome),
    ...(offersAskDaptyRetry(outcome) ? { retry: true as const } : {}),
  };
}
