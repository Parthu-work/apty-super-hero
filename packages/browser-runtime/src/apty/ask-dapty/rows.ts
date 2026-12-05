/**
 * How Ask Dapty's outcome shows in a case (SE flow WP11 items 4-6): one
 * Knowledge row, the guidance panel, and whether the KB cards run. Ask
 * Dapty is guidance only: nothing here is ever a cause.
 */
import type {
  AptyVersion,
  AskDaptyErrorReason,
  AskDaptyOutcome,
  ChecklistRow,
} from "@apty/agent-core";
import { redactText } from "../../runtime/redaction-mode.js";

const ASK_DAPTY_ROW_ID = "ask-dapty";

const ERROR_TEXT: Record<AskDaptyErrorReason, string> = {
  timeout: "no answer in time",
  http: "the ai-service refused the request",
  error_event: "the ai-service reported an error",
  error_reply: "the ai-service could not generate a reply",
  no_done: "the reply ended before it was complete",
  network: "the ai-service could not be reached",
  too_large: "the reply was too large to read",
};

/** The row while Ask Dapty is being asked. */
export function askDaptyPendingRow(version: AptyVersion): ChecklistRow {
  return {
    id: ASK_DAPTY_ROW_ID,
    group: "Knowledge",
    label: "Ask Dapty: asking…",
    status: "info",
    source: "dapty",
    pending: true,
    version,
  };
}

export interface AskDaptyRowOptions {
  /** True on the first call since the policy was set: a give-up then more likely means a wrong KB setup (A11). */
  firstCallSinceSetup?: boolean;
}

export function askDaptyRow(
  outcome: AskDaptyOutcome,
  version: AptyVersion | "unknown",
  { firstCallSinceSetup = false }: AskDaptyRowOptions = {},
): ChecklistRow {
  const row = {
    id: ASK_DAPTY_ROW_ID,
    group: "Knowledge",
    status: "info",
    source: "dapty",
    version,
  } as const;
  switch (outcome.kind) {
    case "not_set_up":
      if (outcome.reason === "off") {
        return {
          ...row,
          label: "Ask Dapty: turned off by your organization's policy",
          source: "not-checked",
        };
      }
      return outcome.reason === "no_policy"
        ? {
            ...row,
            label: "Ask Dapty: not set up (no KB tenant)",
            source: "not-checked",
          }
        : {
            ...row,
            label:
              version === "unknown"
                ? "Ask Dapty: not asked (the Apty version is not known)"
                : `Ask Dapty: not asked (the KB tenant has no ${version} application)`,
            source: "not-checked",
          };
    case "kb_answer":
      return { ...row, label: "Ask Dapty asked: answered from the KB" };
    case "web_or_unknown":
      return { ...row, label: "Ask Dapty asked: may include web results" };
    case "gave_up":
      return {
        ...row,
        label: "Ask Dapty asked: gave up",
        ...(firstCallSinceSetup
          ? { reason: "Check the Ask Dapty KB configuration." }
          : {}),
      };
    case "error": {
      if (outcome.reason === "timeout") {
        return { ...row, label: "Ask Dapty didn't answer in time" };
      }
      const reason = outcome.reason ?? "no_done";
      const status = outcome.status ? ` (${outcome.status})` : "";
      return {
        ...row,
        label: `Ask Dapty asked: error: ${ERROR_TEXT[reason]}${status}`,
      };
    }
  }
}

/** Owner A4: after a timeout the SE may ask once more; nothing asks again on its own. */
export function offersAskDaptyRetry(outcome: AskDaptyOutcome): boolean {
  return outcome.kind === "error" && outcome.reason === "timeout";
}

/** Whether the KB cards run: only when Ask Dapty did not answer from the KB (WP11 item 5). */
export function cardsGateOpen(outcome: AskDaptyOutcome): boolean {
  return outcome.kind !== "kb_answer";
}

export interface AskDaptyGuidance {
  /** "Ask Dapty guidance · KB" or "… · may include web results", then the case's version (D-KB). */
  title: string;
  text: string;
}

/** The guidance panel, shown beside the result and never in the issues list (WP11 item 6). */
export function askDaptyGuidance(
  outcome: AskDaptyOutcome,
  redact: (text: string) => string = redactText,
): AskDaptyGuidance | null {
  if (outcome.kind !== "kb_answer" && outcome.kind !== "web_or_unknown") {
    return null;
  }
  if (!outcome.reply) return null;
  return {
    title:
      outcome.kind === "kb_answer"
        ? "Ask Dapty guidance · KB"
        : "Ask Dapty guidance · may include web results",
    text: redact(outcome.reply),
  };
}
