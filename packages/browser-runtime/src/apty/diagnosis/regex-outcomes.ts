/**
 * Tenant and page RegExps for the checks (owner decision, 2026-11-28): the
 * environment URL patterns a check may read as regular expressions are run
 * in the regex worker before the check, against the page's URL, and the
 * checks read the outcomes. Nothing here runs a pattern itself.
 */
import type { RegexOutcome } from "@apty/agent-core";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import { isRec, type Rec, records, text, texts } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

/** At most this many patterns per check, and this long for all of them: a file of thousands of slow patterns cannot hold the worker. */
const MAX_PATTERNS = 200;
const BUDGET_MS = 3_000;

/**
 * Every environment URL pattern in app-urls.json (both versions) and the 4.x app-data.json, and the 4.x restricted URLs, in file order.
 * @internal
 */
export function patternsOf(evidence: ClientEvidence): string[] {
  const found: string[] = [];
  const environmentsOf = (value: unknown): Rec[] =>
    Array.isArray(value)
      ? records(value)
      : isRec(value)
        ? records(Object.values(value))
        : [];
  for (const app of records(evidence.files["app-urls.json"]?.json)) {
    for (const env of environmentsOf(app.environments)) {
      found.push(...texts(env.urls));
      const url = text(env.url);
      if (url) found.push(url);
      // D-25: the 4.x version-control snippet tests its own form of the pattern.
      if (url && isRec(app.environments)) found.push(snippetPattern(url));
    }
  }
  const appData = evidence.files["app-data.json"]?.json;
  if (isRec(appData)) {
    for (const env of environmentsOf(appData.environments)) {
      const url = text(env.url);
      if (url) found.push(url);
    }
    // index.tsx:143-153: the 4.x restricted URLs are RegExps on the top URL.
    found.push(...texts(appData.restrictURLs));
  }
  return [...new Set(found)];
}

/** The 4.x version-control snippet's RegExp for an environment URL (inject-template.js:142@bbb4cbc). */
export const snippetPattern = (url: string) =>
  url.replaceAll("*", ".*").replaceAll("..", ".");

export async function withRegexOutcomes(
  evidence: ClientEvidence,
  pageUrl: string | undefined,
  runner: RegexRunner = regexRunner(),
  now: () => number = Date.now,
): Promise<ClientEvidence> {
  if (!pageUrl) return evidence;
  const outcomes: Record<string, RegexOutcome> = {};
  const started = now();
  for (const [index, pattern] of patternsOf(evidence).entries()) {
    outcomes[pattern] =
      index >= MAX_PATTERNS || now() - started > BUDGET_MS
        ? "timeout"
        : await runner.test(pattern, pageUrl);
  }
  return { ...evidence, regex: { pageUrl, outcomes } };
}

/** The worker's outcome for a pattern on this page; `unavailable` when it was not run for it. */
export function regexOutcomeOf(
  evidence: ClientEvidence,
  pattern: string,
  pageUrl: string,
): RegexOutcome {
  return evidence.regex?.pageUrl === pageUrl
    ? (evidence.regex.outcomes[pattern] ?? "unavailable")
    : "unavailable";
}
