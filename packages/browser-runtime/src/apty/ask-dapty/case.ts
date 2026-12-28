/**
 * Ask Dapty inside a case run (SE flow WP11 item 1, D-DAPTY-WHEN): asked
 * beside the checks, or only once they find nothing. Its outcome never
 * changes the checks' rows, causes or requests; it adds one Knowledge row
 * and the guidance.
 */
import {
  type AptyVersion,
  type AskDaptyOutcome,
  CASE_SYMPTOMS,
  type ChecklistRow,
  type SymptomId,
} from "@apty/agent-core";
import {
  type AskDaptyGuidance,
  askDaptyGuidance,
  askDaptyPendingRow,
  askDaptyRow,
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
  "S-LOOK": "theme",
  "S-LAYER": "z-index",
  "S-LOGS": "console errors",
  "S-PAGE": "element selection",
};

/** What the result carries of Ask Dapty: for the SE only, never in the model's transcript. */
export interface AskDaptySummary {
  kind: AskDaptyOutcome["kind"];
  label: string;
  guidance?: AskDaptyGuidance;
  /** Owner A4: no answer in time; the card offers Retry. */
  retry?: true;
}

export interface CaseAskDaptyInput {
  question: string;
  version: AptyVersion | undefined;
  ask: (version: AptyVersion, question: string) => Promise<AskDaptyOutcome>;
  push: (row: ChecklistRow) => void;
  /** The case's symptoms: a tool item's kind joins the prefix. */
  symptoms?: readonly SymptomId[];
  /** The version is not known: neither the question nor the guidance names one. */
  unversioned?: true;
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
  ask,
  push,
  symptoms = [],
  unversioned,
}: CaseAskDaptyInput): Promise<AskDaptySummary | undefined> {
  let outcome: AskDaptyOutcome;
  if (version) {
    push(askDaptyPendingRow(version));
    // D-KB: one KB application holds both versions' documents, so retrieval
    // cannot pick the version; the question names it instead.
    outcome = await ask(
      version,
      unversioned
        ? `Apty: ${question}`
        : versionedQuestion(version, question, symptoms),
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
    found && version && !unversioned
      ? { ...found, title: `${found.title} · Apty ${version}` }
      : found;
  return {
    kind: outcome.kind,
    label: row.label,
    ...(guidance ? { guidance } : {}),
    ...(offersAskDaptyRetry(outcome) ? { retry: true as const } : {}),
  };
}
