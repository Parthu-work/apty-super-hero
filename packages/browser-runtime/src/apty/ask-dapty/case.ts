/**
 * Ask Dapty inside a case run (SE flow WP11 item 1, D-DAPTY-WHEN): asked
 * beside the checks, or only once they find nothing. Its outcome never
 * changes the checks' rows, causes or requests; it adds one Knowledge row
 * and the guidance.
 */
import type {
  AptyVersion,
  AskDaptyOutcome,
  AskDaptyWhen,
  ChecklistRow,
  SymptomId,
} from "@apty/agent-core";
import type { KbToolResult } from "../../kb/kb-index.js";
import {
  type AskDaptyGuidance,
  askDaptyGuidance,
  askDaptyPendingRow,
  askDaptyRow,
  cardsGateOpen,
} from "./rows.js";

/** Phase 1 asks Ask Dapty for the workflow symptoms only; every other symptom keeps today's answer. */
const ASK_DAPTY_SYMPTOMS: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
]);

export const asksDaptyFor = (symptoms: readonly SymptomId[]): boolean =>
  symptoms.some((symptom) => ASK_DAPTY_SYMPTOMS.has(symptom));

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
}

/** The question as Ask Dapty gets it: prefixed with the case's version (D-KB). */
export const versionedQuestion = (version: AptyVersion, question: string) =>
  `Apty ${version}: ${question}`;

export async function runCaseAskDapty({
  question,
  version,
  when,
  checks,
  ask,
  push,
}: CaseAskDaptyInput): Promise<AskDaptySummary | undefined> {
  if (when === "nothing-found" && (await checks) === "issue") return undefined;
  let outcome: AskDaptyOutcome;
  if (version) {
    push(askDaptyPendingRow(version));
    // D-KB: one KB application holds both versions' documents, so retrieval
    // cannot pick the version; the question names it instead.
    outcome = await ask(version, versionedQuestion(version, question)).catch(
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
  };
}
