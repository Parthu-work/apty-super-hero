/**
 * Ask AI anyway's runner (SE flow WP12 item 2): slot A (the organization's
 * `modelA`, when set and allowed), then slot B (the Agent's configured
 * model). A slot gives way on a key it lacks, a refused or unknown model,
 * an auth failure, exhausted retries, a timeout, or an answer that fails the
 * quality check. Both failing is "Not enough evidence". The model calls are
 * injected, so the runner holds no provider or key.
 */
import {
  type AskAiPrompt,
  type CallFailure,
  type FallbackReason,
  fallbackReasonOf,
  type QualityResult,
  type SlotId,
} from "@apty/agent-core";

export interface AskAiSlot {
  id: SlotId;
  /** "gpt-6-luna", "Anthropic": what the card and the progress name. */
  label: string;
  /** Why the slot cannot be used before any call (no key, refused by the policy). */
  unavailable?: FallbackReason;
  /** The policy lets KB-derived text (cards, Ask Dapty's reply) go to this slot's destination (D-SEC1). */
  kbToModel: boolean;
  complete(prompt: AskAiPrompt, signal?: AbortSignal): Promise<string>;
}

export interface AskAiAttempt {
  slot: SlotId;
  label: string;
  reason?: FallbackReason;
  unsupported?: QualityResult["unsupported"];
}

export type AskAiResult =
  | {
      status: "answered";
      slot: SlotId;
      label: string;
      answer: string;
      attempts: AskAiAttempt[];
    }
  | {
      status: "not_enough_evidence";
      attempts: AskAiAttempt[];
      /** The claims the last answer could not support, as things to check. */
      unsupported: QualityResult["unsupported"];
    };

export async function runAskAi(input: {
  slots: readonly AskAiSlot[];
  /** Per slot: what a slot may receive depends on its destination. */
  promptFor(slot: AskAiSlot): AskAiPrompt;
  quality(answer: string): QualityResult;
  onAsking?(slot: AskAiSlot): void;
  signal?: AbortSignal;
}): Promise<AskAiResult> {
  const attempts: AskAiAttempt[] = [];
  let unsupported: QualityResult["unsupported"] = [];
  for (const slot of input.slots) {
    if (slot.unavailable) {
      attempts.push({
        slot: slot.id,
        label: slot.label,
        reason: slot.unavailable,
      });
      continue;
    }
    input.signal?.throwIfAborted();
    input.onAsking?.(slot);
    let answer: string;
    try {
      answer = await slot.complete(input.promptFor(slot), input.signal);
    } catch (error) {
      if (input.signal?.aborted) throw error;
      attempts.push({
        slot: slot.id,
        label: slot.label,
        reason: fallbackReasonOf(error as CallFailure),
      });
      continue;
    }
    const checked = input.quality(answer);
    if (checked.passed) {
      attempts.push({ slot: slot.id, label: slot.label });
      return {
        status: "answered",
        slot: slot.id,
        label: slot.label,
        answer,
        attempts,
      };
    }
    unsupported = checked.unsupported;
    attempts.push({
      slot: slot.id,
      label: slot.label,
      reason: "quality_failed",
      unsupported: checked.unsupported,
    });
  }
  return { status: "not_enough_evidence", attempts, unsupported };
}
