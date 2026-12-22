/**
 * How the 5.x player picks the environment for a page, as the KB cards
 * describe it (JA 1496253321, 1496842241): environments are tried by order,
 * lowest first, and the first whose `urls` pattern matches wins; a star
 * matches anything, and a pattern can match anywhere inside the URL. From
 * 5.x code at 4c406d5, not runtime-verified. Matching is case-sensitive, as
 * the cards say nothing else, so a pattern whose host has capitals or the
 * default port never matches: a page's URL has neither. Such a pattern
 * still counts as one for the page's host, and is named as the reason.
 *
 * With the tenant's regex URL feature flags on (urlRegex for the
 * application, regExpUrl for the environment; both off by default), the
 * player first tries each of an environment's patterns as a raw regular
 * expression, then as a wildcard, and a pattern that is not a valid regex
 * throws there (active-application.helpers.ts in 5.x code). The flags are
 * the player's own settings, in no file the Client reports, so both picks
 * are worked out, unless the caller knows the flags are off: the 5.x player
 * never turns them on (`pack-kit.ts` `playerVersionOf`).
 */
import {
  type RegexOutcome,
  wildcardMatches,
  wildcardMatchesWhole,
} from "@apty/agent-core";
import { type Rec, records, text, texts } from "./pack-kit.js";

/**
 * The player's wildcard, matched without a RegExp (a pattern of many `*`
 * would backtrack); an empty pattern matches every URL, as the player's
 * `new RegExp("")` does.
 * @internal
 */
export function patternMatches(pattern: string, url: string): boolean {
  return pattern === "" || wildcardMatches(pattern, url);
}

/** The patterns as RegExps, from the regex worker's outcomes, then as wildcards: the player's order. */
function regexOutcome(
  patterns: string[],
  url: string,
  regex: (pattern: string) => RegexOutcome,
): EnvironmentMatch["regex"] {
  for (const pattern of patterns) {
    const outcome = regex(pattern);
    if (outcome === "invalid") return "invalid";
    if (outcome === "match") return "match";
    if (outcome !== "no_match") return "unchecked";
  }
  return patterns.some((p) => patternMatches(p, url)) ? "match" : "none";
}

export type UrlPitfall =
  | "upperCaseHost"
  | "defaultPort"
  | "letterCase"
  | "scheme"
  | "migrationPlaceholder";

/** The URL the 4.x-to-5.x migration writes for a 4.x regex URL (queue-worker-service application.mapper.ts:22-24). */
const MIGRATION_HOST = "replace-regex-url.invalid";

const DEFAULT_PORT = /:(?:443|80)$/;

/** The host part of a pattern such as `https://*.example.com/app/*`. */
function patternHost(pattern: string): string | undefined {
  const rest = pattern.replace(/^[a-z*]+:\/\//i, "");
  const host = rest.split("/")[0];
  return host ? host : undefined;
}

export interface EnvironmentMatch {
  env: Rec;
  name: string;
  order: number;
  /** One of its patterns matches the page. */
  matches: boolean;
  /**
   * The same with the regex URL flags on: a pattern matches as a regex or
   * as a wildcard, or one met before any match is not a valid regex, where
   * the player throws.
   */
  regex: "match" | "none" | "invalid" | "unchecked";
  /** One of its patterns is for the page's host, whether or not it matches. */
  sameHost: boolean;
  /** Why its patterns for the page's host can never match as written. */
  pitfalls: UrlPitfall[];
  /** It matches only through an empty pattern, which matches every URL. */
  onlyEmptyPatternMatches: boolean;
}

const hostMatches = (patternHost: string, host: string) =>
  wildcardMatchesWhole(patternHost, host);

function hostPitfallsOf(patternHost: string, host: string): UrlPitfall[] {
  const pitfalls: UrlPitfall[] = [];
  if (patternHost !== patternHost.toLowerCase()) pitfalls.push("upperCaseHost");
  if (DEFAULT_PORT.test(patternHost)) pitfalls.push("defaultPort");
  const normalized = patternHost.toLowerCase().replace(DEFAULT_PORT, "");
  return pitfalls.length > 0 && hostMatches(normalized, host) ? pitfalls : [];
}

const otherScheme = (pattern: string) =>
  pattern.startsWith("https://")
    ? `http://${pattern.slice(8)}`
    : pattern.startsWith("http://")
      ? `https://${pattern.slice(7)}`
      : undefined;

/** Why a pattern that misses the page would match it but for one detail the player compares exactly. */
function patternPitfallsOf(pattern: string, url: string): UrlPitfall[] {
  if (patternHost(pattern) === MIGRATION_HOST) return ["migrationPlaceholder"];
  if (patternMatches(pattern, url)) return [];
  const pitfalls: UrlPitfall[] = [];
  const host = patternHost(pattern);
  if (
    host === host?.toLowerCase() &&
    patternMatches(pattern.toLowerCase(), url.toLowerCase())
  ) {
    pitfalls.push("letterCase");
  }
  const swapped = otherScheme(pattern);
  if (swapped && patternMatches(swapped, url)) pitfalls.push("scheme");
  return pitfalls;
}

/**
 * Every environment of every application, by order, matched against the
 * page. With `regexFlags` false, `regex` is the wildcard result.
 */
export function matchEnvironments(
  appUrls: unknown,
  pageUrl: string,
  {
    regexFlags = true,
    regex = () => "unavailable",
  }: {
    regexFlags?: boolean;
    /** The regex worker's outcome per pattern for this page (`regex-outcomes.ts`). */
    regex?: (pattern: string) => RegexOutcome;
  } = {},
): EnvironmentMatch[] {
  const host = new URL(pageUrl).host;
  return records(appUrls)
    .flatMap((app) => records(app.environments))
    .map((env) => {
      const patterns = texts(env.urls);
      const matching = patterns.filter((p) => patternMatches(p, pageUrl));
      const hosts = patterns.flatMap((p) => patternHost(p) ?? []);
      const pitfalls = [
        ...new Set([
          ...hosts.flatMap((h) => hostPitfallsOf(h, host)),
          ...patterns.flatMap((p) => patternPitfallsOf(p, pageUrl)),
        ]),
      ];
      return {
        env,
        name: text(env.name) ?? "(unnamed)",
        order: typeof env.order === "number" ? env.order : Number.MAX_VALUE,
        matches: matching.length > 0,
        regex: regexFlags
          ? regexOutcome(patterns, pageUrl, regex)
          : matching.length > 0
            ? "match"
            : "none",
        sameHost:
          pitfalls.some((p) => p !== "migrationPlaceholder") ||
          hosts.some((h) => hostMatches(h, host)),
        pitfalls,
        onlyEmptyPatternMatches:
          matching.length > 0 && matching.every((p) => p === ""),
      };
    })
    .sort((a, b) => a.order - b.order);
}
