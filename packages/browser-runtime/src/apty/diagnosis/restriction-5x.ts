/**
 * The 5.x widget's URL restriction (apty-dap @3f3adba
 * `widget/widget-restriction.service.ts:10-67`): each
 * `config.widgetConfig.restrictionPatterns` entry is `new RegExp(pattern)`,
 * unanchored, tested on the top frame's `location.href`; an invalid one is
 * dropped without a word. On a match the widget, balloons and auto-trigger
 * render nothing, while a running workflow keeps timing out unseen. The
 * patterns run in the regex worker (`withRegexOutcomes`), never here, on the
 * page and on the application's environment URLs (`restrictionReach`).
 */
import { isRec, jsonOf, type Rec, texts } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

export type Restriction5x =
  | { state: "none" }
  | {
      state: "restricted";
      pattern: string;
      pageUrl: string;
      wholeApp: boolean;
      invalid: string[];
    }
  | { state: "clear"; count: number; invalid: string[] }
  | {
      state: "open";
      count: number;
      why: "no-page" | "not-run";
      wholeApp: string[];
      invalid: string[];
    };

/** WNV-10, AT5-04: where Admin keeps the patterns; saving republishes app-data.json. */
export const RESTRICTION_FIX = (pattern: string) =>
  `In Admin, Application settings → Widget → Preferences → Restriction patterns, remove or narrow "${pattern}" (it is a regular expression tested anywhere in the address). Saving republishes the settings; reload the page.`;

export function restrictionPatterns5x(evidence: ClientEvidence): string[] {
  const appData = jsonOf(evidence, "app-data.json");
  const config = isRec(appData)
    ? (appData.config as Rec | undefined)
    : undefined;
  const widgetConfig = isRec(config?.widgetConfig)
    ? config.widgetConfig
    : undefined;
  // widget-restriction.service.ts:32-34: the player skips a blank pattern.
  return texts(widgetConfig?.restrictionPatterns).filter((p) => p !== "");
}

export function restriction5x(
  evidence: ClientEvidence,
  pageUrl = evidence.regex?.pageUrl,
): Restriction5x {
  const patterns = restrictionPatterns5x(evidence);
  if (patterns.length === 0) return { state: "none" };
  const reach = evidence.restrictionReach ?? {};
  const outcomes = patterns.map((pattern) => ({
    pattern,
    outcome:
      pageUrl && evidence.regex?.pageUrl === pageUrl
        ? (evidence.regex.outcomes[pattern] ?? "unavailable")
        : "unavailable",
  }));
  const invalid = outcomes
    .filter((o) => o.outcome === "invalid" || reach[o.pattern] === "invalid")
    .map((o) => o.pattern);
  const wholeApp = patterns.filter((p) => reach[p] === "every");
  const hit = outcomes.find((o) => o.outcome === "match");
  if (hit && pageUrl) {
    return {
      state: "restricted",
      pattern: hit.pattern,
      pageUrl,
      wholeApp: wholeApp.includes(hit.pattern),
      invalid,
    };
  }
  if (!pageUrl) {
    return {
      state: "open",
      count: patterns.length,
      why: "no-page",
      wholeApp,
      invalid,
    };
  }
  if (
    outcomes.some((o) => o.outcome === "timeout" || o.outcome === "unavailable")
  ) {
    return {
      state: "open",
      count: patterns.length,
      why: "not-run",
      wholeApp,
      invalid,
    };
  }
  return { state: "clear", count: patterns.length, invalid };
}
