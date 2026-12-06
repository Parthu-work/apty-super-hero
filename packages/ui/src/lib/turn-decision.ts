/**
 * The decision record of a chat turn in plain words (KB-RAG K25, A2). It
 * holds ids, numbers and codes; nothing here shows the question.
 */
import type { TurnDecision } from "@apty/agent-core";
import type { I18nContextValue } from "../i18n/types";

type Translate = I18nContextValue["t"];

/** The record, one fact per line, for the "Why this answer" disclosure. */
export function decisionDetails(
  decision: TurnDecision,
  t: Translate,
): string[] {
  const route =
    decision.route === "check"
      ? t("turnDecision.route.check", { pack: decision.checkPackId ?? "-" })
      : t(`turnDecision.route.${decision.route}`);
  const lines = [
    t("turnDecision.routeLine", { route }),
    t("turnDecision.versionLine", {
      version: decision.version,
      source: t(`turnDecision.source.${decision.versionSource}`),
    }),
  ];
  if (decision.howTo) lines.push(t("turnDecision.howToLine"));
  if (decision.grounding === "conversation") {
    lines.push(t("turnDecision.explainsLine"));
  }
  return lines;
}
