/**
 * The 5.x widget's URL restriction (apty-dap @3f3adba
 * `widget/widget-restriction.service.ts:10-67`): each
 * `config.widgetConfig.restrictionPatterns` entry is `new RegExp(pattern)`,
 * unanchored, tested on the top frame's `location.href`; an invalid one is
 * dropped without a word. On a match the widget, balloons and auto-trigger
 * render nothing, while a running workflow keeps timing out unseen. The
 * patterns run in the regex worker (`withRegexOutcomes`), never here.
 */
import { isRec, jsonOf, type Rec, texts } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

export type Restriction5x =
  | { state: "none" }
  | { state: "restricted"; pattern: string; pageUrl: string }
  | { state: "clear"; count: number; invalid: string[] }
  | { state: "open"; count: number; why: "no-page" | "not-run" };

export function restrictionPatterns5x(evidence: ClientEvidence): string[] {
  const appData = jsonOf(evidence, "app-data.json");
  const config = isRec(appData)
    ? (appData.config as Rec | undefined)
    : undefined;
  const widgetConfig = isRec(config?.widgetConfig)
    ? config.widgetConfig
    : undefined;
  return texts(widgetConfig?.restrictionPatterns);
}

export function restriction5x(
  evidence: ClientEvidence,
  pageUrl = evidence.regex?.pageUrl,
): Restriction5x {
  const patterns = restrictionPatterns5x(evidence);
  if (patterns.length === 0) return { state: "none" };
  if (!pageUrl)
    return { state: "open", count: patterns.length, why: "no-page" };
  const outcomes = patterns.map((pattern) => ({
    pattern,
    outcome:
      evidence.regex?.pageUrl === pageUrl
        ? (evidence.regex.outcomes[pattern] ?? "unavailable")
        : "unavailable",
  }));
  const hit = outcomes.find((o) => o.outcome === "match");
  if (hit) return { state: "restricted", pattern: hit.pattern, pageUrl };
  if (
    outcomes.some((o) => o.outcome === "timeout" || o.outcome === "unavailable")
  ) {
    return { state: "open", count: patterns.length, why: "not-run" };
  }
  return {
    state: "clear",
    count: patterns.length,
    invalid: outcomes
      .filter((o) => o.outcome === "invalid")
      .map((o) => o.pattern),
  };
}
