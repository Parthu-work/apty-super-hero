/**
 * Ask AI anyway (SE flow WP12): when it is offered, and why one model slot
 * gives way to the next. Pure; the runner in browser-runtime makes the
 * calls.
 */
import type { CaseStatus } from "../case-run/aggregate.js";

/** Why a slot was left for the next one (WP12 item 2). */
export type FallbackReason =
  | "no_key"
  | "model_unavailable"
  | "auth"
  | "rate_limited"
  | "server"
  | "timeout"
  | "quality_failed";

export type SlotId = "A" | "B";

/** What a failed model call tells: the agent's error code, the HTTP status, its message. */
export interface CallFailure {
  code?: string;
  statusCode?: number;
  message?: string;
  name?: string;
}

const NAMES_MODEL = /\bmodel\b/i;

/**
 * The slot's failure as a fallback reason. The same-provider retries (429,
 * 5xx, timeout) have already run inside the slot, so a rate limit here
 * means they were exhausted.
 */
export function fallbackReasonOf(failure: CallFailure): FallbackReason {
  const status = failure.statusCode;
  if (failure.code === "NO_KEY" || failure.code === "AI_NOT_CONFIGURED") {
    return "no_key";
  }
  if (status === 401 || status === 403) return "auth";
  if (
    (status === 400 || status === 404) &&
    NAMES_MODEL.test(failure.message ?? "")
  ) {
    return "model_unavailable";
  }
  if (status === 429 || failure.code === "LLM_RATE_LIMIT")
    return "rate_limited";
  if (
    failure.code === "LLM_TIMEOUT" ||
    failure.name === "AbortError" ||
    failure.name === "TimeoutError"
  ) {
    return "timeout";
  }
  if (failure.code === "DESTINATION_REFUSED") return "auth";
  return "server";
}

/** Ask Dapty's outcomes after which the SE may ask a model (WP12 item 1). */
const OFFER_AFTER: ReadonlySet<string> = new Set([
  "gave_up",
  "error",
  "not_set_up",
]);

/**
 * WP12 item 1: offered only when the case found nothing (clear, or no
 * data), Ask Dapty gave up, errored or is not set up, and no KB card covers
 * the question. It is then the only question put to the SE.
 */
export function offersAskAi(input: {
  status: CaseStatus;
  askDaptyKind?: string;
  hasCard: boolean;
}): boolean {
  return (
    (input.status === "clear" || input.status === "no_data") &&
    // Not before Ask Dapty has answered (C7: it arrives after the result).
    OFFER_AFTER.has(input.askDaptyKind ?? "") &&
    !input.hasCard
  );
}
