import type { AppSettings } from "@apty/agent-core";
import type { AuthCheckResult } from "@apty/ui/types";
import { isProviderConfigured } from "./ai-provider";

/** The turn the SE left to the model when no AI key is set. */
export const NO_AI_KEY_TOOL = "no_ai_key";

/**
 * Whether a message may be sent. Apty's agent is BYOK-only, with no login or
 * proxy fallback, but no message needs a key to be answered: a check, a
 * lookup, a hand-off, Ask Dapty or the guided picker takes it with no model
 * call. The key is asked for only when the SE picks "Ask in my own words
 * with AI" there (`withNoKeyAnswer`), or sends no words at all.
 */
export function checkAuth(
  settings: AppSettings,
  text: string,
): AuthCheckResult {
  if (isProviderConfigured(settings)) {
    return { needsAuth: false, hasCustomConfig: true };
  }
  return { needsAuth: text.trim() === "", hasCustomConfig: false };
}
