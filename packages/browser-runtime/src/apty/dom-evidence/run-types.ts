/**
 * Run types (DOM Readiness design, section 3). Only an independent run
 * gives persistence evidence; a re-navigation that did not produce a new
 * document is a `repeat`. A same-URL `tabs.update` on a hash-routed
 * application keeps the document, which is why freshness is proven from the
 * frame's own `performance.timeOrigin`, not assumed from the navigation.
 */
import type { NavigationFacts } from "@apty/dom-snapshot";

export type { NavigationFacts, NavigationType } from "@apty/dom-snapshot";

export type RunType =
  | "initial"
  | "fresh-document"
  | "sibling-record"
  | "new-session"
  | "next-build"
  | "second-locale"
  | "repeat";

/**
 * - `same-document`: `timeOrigin` did not change, so no new document loaded.
 * - `navigation-type`: a new document, but restored (`back_forward`) or
 *   prerendered, which can reuse state from the earlier one.
 * - `no-baseline`: nothing was read before the navigation to compare with.
 */
export type RepeatReason = "same-document" | "navigation-type" | "no-baseline";

export interface RunClassification {
  runType: RunType;
  reason?: RepeatReason;
}

const FRESH_NAVIGATION_TYPES: ReadonlySet<string> = new Set([
  "navigate",
  "reload",
]);

/**
 * The run type a run actually earned. `fresh-document` must be proven by
 * the facts read before and after the navigation; the other types are
 * proven by their source (another record's URL, an imported capture, the
 * SE's locale switch) and pass through.
 */
export function classifyRun(
  requested: RunType,
  before: NavigationFacts | null,
  after: NavigationFacts,
): RunClassification {
  if (requested !== "fresh-document") return { runType: requested };
  if (before === null) return { runType: "repeat", reason: "no-baseline" };
  if (before.timeOrigin === after.timeOrigin) {
    return { runType: "repeat", reason: "same-document" };
  }
  if (!FRESH_NAVIGATION_TYPES.has(after.navigationType)) {
    return { runType: "repeat", reason: "navigation-type" };
  }
  return { runType: "fresh-document" };
}

/** Whether a run is evidence of persistence: anything but the baseline and a repeat. */
export function isIndependentRun(runType: RunType): boolean {
  return runType !== "initial" && runType !== "repeat";
}
