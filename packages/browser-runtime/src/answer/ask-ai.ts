/**
 * Ask AI anyway as a turn (SE flow WP12): the SE's click asks again with
 * `runCheck.packId = "ask-ai"`; the conversation's last case (masked, as
 * shown) and Ask Dapty's outcome become the prompt, the runner asks slot A
 * then slot B, and the result is an AI answer that passed the quality
 * check, or "Not enough evidence" with the claims to check. The case's
 * own IDs go by value before the chat's outbound filters see the prompt.
 */
import {
  askAiPrompt,
  type ChecklistRow,
  CODE_ALLOWLIST,
  offersAskAi,
  qualityCheck,
} from "@apty/agent-core";
import type { LastCase } from "../apty/case-run/case-answer.js";
import { withoutKnownIds } from "../apty/case-run/known-ids.js";
import { type AskAiResult, type AskAiSlot, runAskAi } from "./runner.js";

export const ASK_AI_TOOL = "ask_ai_anyway";
export const ASK_AI_PACK = "ask-ai";

export type AskAiOutput =
  | (AskAiResult & { question: string; checksUsed: string[] })
  | { status: "not_offered"; question: string; checksUsed: string[] };

/** Whether the last case allows the question to go to a model (WP12 item 1). */
function askAiOffered(last: LastCase | undefined): boolean {
  return (
    last !== undefined &&
    offersAskAi({
      status: last.caseRun.status,
      ...(last.askDapty ? { askDaptyKind: last.askDapty.kind } : {}),
    })
  );
}

const asking = (label: string, pending: boolean): ChecklistRow => ({
  id: "ask-ai",
  group: "Knowledge",
  label: pending ? `Asking ${label}…` : label,
  status: "info",
  source: "agent",
  ...(pending ? { pending: true } : {}),
  version: "unknown",
});

export function askAiRun(input: {
  last: LastCase | undefined;
  slots: readonly AskAiSlot[];
  push(row: ChecklistRow): void;
  signal?: AbortSignal;
}): Promise<AskAiOutput> {
  const { last } = input;
  const question = last?.question ?? "";
  const checksUsed = [
    ...new Set(
      (last?.caseRun.rows ?? []).flatMap((r) => (r.ruleId ? [r.ruleId] : [])),
    ),
  ];
  if (!last || !askAiOffered(last)) {
    return Promise.resolve({ status: "not_offered", question, checksUsed });
  }
  return runAskAi({
    slots: input.slots,
    promptFor: () => {
      const prompt = askAiPrompt({
        question: last.question,
        caseRun: last.caseRun,
      });
      return {
        system: withoutKnownIds(prompt.system),
        user: withoutKnownIds(prompt.user),
      };
    },
    quality: (answer) =>
      qualityCheck({
        answer,
        kbCards: new Map(),
        rows: last.caseRun.rows,
        codeAllowlist: CODE_ALLOWLIST,
        version: last.caseRun.version,
      }),
    onAsking: (slot) => input.push(asking(slot.label, true)),
    ...(input.signal ? { signal: input.signal } : {}),
  }).then((result) => {
    input.push(
      asking(
        result.status === "answered"
          ? `AI answer · ${result.label}`
          : "Not enough evidence",
        false,
      ),
    );
    return { ...result, question, checksUsed };
  });
}

/** What the session keeps: the answer the SE saw, or why there is none. */
export function askAiTranscript(output: AskAiOutput): string {
  if (output.status === "answered") {
    return `AI answer (${output.label}), checked against the case's citations:\n${output.answer}`;
  }
  if (output.status === "not_offered") {
    return "Ask AI anyway is offered only after a case that found nothing, when Ask Dapty gave up, errored or is not set up.";
  }
  return `Not enough evidence: no model answer passed the citation check (${output.attempts
    .map((a) => `${a.label}: ${a.reason ?? "ok"}`)
    .join("; ")}).`;
}
