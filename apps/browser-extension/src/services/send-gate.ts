import type { AppSettings } from "@apty/agent-core";
import { asksAboutDapty } from "@apty/browser-runtime/apty/diagnosis/dapty-route";
import { routeLookup } from "@apty/browser-runtime/apty/diagnosis/lookup";
import {
  asksAboutRules,
  namesAptySubject,
  reportsProblem,
  routesToCheck,
} from "@apty/browser-runtime/apty/diagnosis/router";
import type { AuthCheckResult } from "@apty/ui/types";
import { isProviderConfigured } from "./ai-provider";

/** The turn a let-through message gets when nothing answers it and no AI key is set. */
export const NO_AI_KEY_TOOL = "no_ai_key";

/**
 * Whether the responder may answer the message from the published content
 * with no model call: an Ask Dapty problem, a check the words route, a
 * lookup ("which segments list …"), or an Apty item the content may name
 * with a problem or a rule question ("what is the entry point rule for …").
 */
export function answeredWithoutModel(text: string): boolean {
  return (
    asksAboutDapty(text) ||
    routesToCheck(text) ||
    routeLookup(text) !== undefined ||
    (namesAptySubject(text) && (reportsProblem(text) || asksAboutRules(text)))
  );
}

/**
 * Whether a message may be sent. Apty's agent is BYOK-only, with no login or
 * proxy fallback: a message the model answers needs a provider and key, but
 * one a check or lookup answers from Apty's files, with no model call, can
 * go without them. If the responder then answers nothing, the chat says a
 * key is needed (`withNoKeyAnswer`), never nothing at all.
 */
export function checkAuth(
  settings: AppSettings,
  text: string,
): AuthCheckResult {
  if (isProviderConfigured(settings)) {
    return { needsAuth: false, hasCustomConfig: true };
  }
  return {
    needsAuth: !answeredWithoutModel(text),
    hasCustomConfig: false,
  };
}
