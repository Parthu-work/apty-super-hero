/**
 * Tenant and page RegExps for the checks (owner decision, 2026-11-28): the
 * environment URL patterns a check may read as regular expressions are run
 * in the regex worker before the check, against the page's URL, and the
 * checks read the outcomes. Nothing here runs a pattern itself.
 */
import type { RegexOutcome } from "@apty/agent-core";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import { uriPatterns4x } from "./frames-4x.js";
import { isRec, type Rec, records, text, texts } from "./pack-kit.js";
import { restrictionPatterns5x } from "./restriction-5x.js";
import type { ClientEvidence, RestrictionReach } from "./types.js";

/** At most this many patterns per check, and this long for all of them: a file of thousands of slow patterns cannot hold the worker. */
const MAX_PATTERNS = 200;
const BUDGET_MS = 3_000;

/**
 * Every environment URL pattern in app-urls.json (both versions) and the 4.x app-data.json, the 4.x restricted URLs, the 5.x restriction patterns and the URI patterns of the 4.x pages, in file order.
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
  found.push(...restrictionPatterns5x(evidence));
  found.push(...uriPatterns4x(evidence));
  return [...new Set(found)];
}

/** The 4.x version-control snippet's RegExp for an environment URL (inject-template.js:142@bbb4cbc). */
export const snippetPattern = (url: string) =>
  url.replaceAll("*", ".*").replaceAll("..", ".");

/** Two fillers, so a pattern matching only the filler's own text is not read as matching the URL. */
const STAR_FILLERS = ["aptyfill", "q0z9"];

/** The application's environment URLs (5.x app-data.json), each star filled both ways. */
function environmentSamples(evidence: ClientEvidence): string[] {
  const appData = evidence.files["app-data.json"]?.json;
  const urls = isRec(appData)
    ? records(appData.environments).flatMap((env) => texts(env.urls))
    : [];
  // The player matches an environment URL anywhere in the address, so any
  // longer address is in the environment too: a path, a query, and text
  // straight after the URL with no separator (R1-m5, R2-m12).
  const longer = (url: string) => [
    `${url}${url.endsWith("/") ? "" : "/"}${STAR_FILLERS[0]}`,
    `${url}${url.includes("?") ? "&" : "?"}${STAR_FILLERS[0]}`,
    `${url}${STAR_FILLERS[1]}`,
  ];
  return [
    ...new Set(
      urls.flatMap((url) =>
        STAR_FILLERS.map((filler) => url.replaceAll("*", filler)).flatMap(
          (filled) => [filled, ...longer(filled)],
        ),
      ),
    ),
  ];
}

async function restrictionReach(
  evidence: ClientEvidence,
  runner: RegexRunner,
  now: () => number,
): Promise<Record<string, RestrictionReach> | undefined> {
  const patterns = restrictionPatterns5x(evidence);
  const samples = environmentSamples(evidence);
  if (patterns.length === 0 || samples.length === 0) return undefined;
  const reach: Record<string, RestrictionReach> = {};
  const started = now();
  for (const [index, pattern] of patterns.entries()) {
    const outcomes: RegexOutcome[] = [];
    for (const sample of samples) {
      const outcome =
        index >= MAX_PATTERNS || now() - started > BUDGET_MS
          ? "timeout"
          : await runner.test(pattern, sample);
      outcomes.push(outcome);
      if (outcome === "invalid" || outcome === "no_match") break;
    }
    const result: RestrictionReach = outcomes.includes("invalid")
      ? "invalid"
      : outcomes.includes("no_match")
        ? "not-every"
        : outcomes.every((o) => o === "match")
          ? "every"
          : "unknown";
    reach[pattern] = result;
  }
  return reach;
}

export async function withRegexOutcomes(
  evidence: ClientEvidence,
  pageUrl: string | undefined,
  runner: RegexRunner = regexRunner(),
  now: () => number = Date.now,
): Promise<ClientEvidence> {
  const reach = await restrictionReach(evidence, runner, now);
  if (reach) evidence = { ...evidence, restrictionReach: reach };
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

/** Each validation's enabled format: 5.x `regexValidator`, 4.x `validators[].regex` (V5-09, D-12). */
function validatorPatternsOf(evidence: ClientEvidence): string[] {
  const found: string[] = [];
  for (const item of records(evidence.files["validation.json"]?.json)) {
    const own = text(item.regexValidator);
    if (item.isRegexValidatorEnabled === true && own) found.push(own);
    for (const validator of records(item.validators)) {
      const regex = text(validator.regex);
      if (regex) found.push(regex);
    }
  }
  return [...new Set(found)];
}

/**
 * Compiles each validation's format in the regex worker, as the players
 * build it (`new RegExp(regex)`, no flags): `invalid` is a syntax error,
 * which stops the players' check (V5-09, D-12). The input is empty: only
 * whether it compiles is read, never a value of the page.
 */
export async function withValidatorRegex(
  evidence: ClientEvidence,
  runner: RegexRunner = regexRunner(),
  now: () => number = Date.now,
): Promise<ClientEvidence> {
  const patterns = validatorPatternsOf(evidence);
  if (patterns.length === 0) return evidence;
  const outcomes: Record<string, RegexOutcome> = {};
  const started = now();
  for (const [index, pattern] of patterns.entries()) {
    outcomes[pattern] =
      index >= MAX_PATTERNS || now() - started > BUDGET_MS
        ? "timeout"
        : await runner.test(pattern, "");
  }
  return { ...evidence, validatorRegex: outcomes };
}
