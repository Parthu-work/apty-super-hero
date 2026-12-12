/**
 * The 4.x (apty-assist, player3.0) request rules at bbb4cbc.
 * - Query: `?timestamp={ts}&token=` on every content GET
 *   (src/shared/helpers/common-helpers.ts:90-95).
 * - Timestamp: `getFileTimeStamp` over the tenant content-config merged
 *   with the application's: `cc[app][env][file] || cc.latest || now`, where
 *   the merged `latest` is the larger of the two
 *   (src/shared/content-config.helper.ts:5-29; src/main.bootstrap.ts:172-178).
 *   Tenant files read before the application is known, and app-data.json,
 *   use the tenant content-config alone (main.bootstrap.ts:152-156,159,311);
 *   app-urls.json is asked for with an ISO date (main.bootstrap.ts:276-285),
 *   most-used-content.json with local midnight (src/api/backend.ts:373-377),
 *   the user file and the content-configs with now (backend.ts:385;
 *   main.bootstrap.ts:133-136).
 * - Matching: applications in file order; environment keys sorted with
 *   `Object.keys(o).map(Number).sort()`, which sorts as strings ("10"
 *   before "2"); a pattern matches as a wildcard, or as a raw RegExp too when
 *   the flag is on; one invalid RegExp aborts the whole loop
 *   (src/shared/helpers/injected.helpers.ts:18-49; src/shared/helpers/app.helper.ts:81-88).
 *   The flag is `boolean | string`, so "false" turns it on (AUDIT-CORRECTIONS D5, P4-07).
 */
import { idShapeIssue } from "../ids.js";
import type { RegexOutcomes } from "../regex.js";
import type {
  AptyIds,
  AptyVersionAdapter,
  EnvironmentMatch,
  TimestampInput,
} from "./types.js";
import { wildcardMatches } from "./wildcard.js";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const truthy = (v: unknown) => (v ? v : undefined);

/** `getFileTimeStamp` (content-config.helper.ts:5-29): `||` throughout, so 0 and "" fall through. */
export function fileTimestamp4x(
  contentConfig: unknown,
  file: string,
  now: number,
  applicationId?: string,
  environmentId?: string,
): string {
  const fallback = String(now);
  if (!isRec(contentConfig)) return fallback;
  const app = contentConfig[`app-${applicationId}`];
  const found =
    environmentId && applicationId
      ? isRec(app) && isRec(app[`env-${environmentId}`])
        ? (app[`env-${environmentId}`] as Rec)[file]
        : undefined
      : applicationId
        ? isRec(app)
          ? app[file]
          : undefined
        : contentConfig[file];
  const value = truthy(found) ?? truthy(contentConfig.latest) ?? fallback;
  return String(value);
}

/** The merged content-config the player stamps application files from (main.bootstrap.ts:172-178). */
export function mergedContentConfig4x(
  tenant: unknown,
  application: unknown,
  applicationId: string | undefined,
  now: number,
): Rec {
  const t = isRec(tenant) ? tenant : {};
  const a = isRec(application) ? application : {};
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  return {
    ...t,
    latest: Math.max(num(a.latest), num(t.latest)) || now,
    [`app-${applicationId}`]: application,
  };
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

function zoneFormat(timeZone: string): Intl.DateTimeFormat {
  const known = zoneFormats.get(timeZone);
  if (known) return known;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  zoneFormats.set(timeZone, format);
  return format;
}

/** The wall-clock date and time `t` shows in `timeZone`, as a UTC epoch of those fields. */
function wallClock(t: number, timeZone: string) {
  const parts = zoneFormat(timeZone).formatToParts(t);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const [y, m, d] = [part("year"), part("month"), part("day")];
  return {
    day: `${y}-${m}-${d}`,
    epoch: Date.UTC(y, m - 1, d, part("hour"), part("minute"), part("second")),
    midnight: Date.UTC(y, m - 1, d),
  };
}

/**
 * Local midnight as the 4.x `getTodayTimeStamp` makes it
 * (src/shared/helpers/dates.helper.ts:21-27): `new Date(y, m, d)` in the
 * browser's zone, which the extension shares with the player. `timeZone`
 * names another zone, so the rule is testable anywhere; a day whose
 * midnight a clock change skips starts at the first time it shows, as
 * `Date` does.
 * @internal
 */
export function localMidnight4x(now: number, timeZone?: string): number {
  if (timeZone === undefined) {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  const { day, midnight } = wallClock(now, timeZone);
  const offsetAt = (t: number) =>
    wallClock(t, timeZone).epoch - Math.floor(t / 1000) * 1000;
  const before = midnight - offsetAt(midnight);
  const after = midnight - offsetAt(before);
  const onDay = [before, after]
    .filter((t) => wallClock(t, timeZone).day === day)
    .sort((a, b) => a - b);
  return onDay[0] ?? before;
}

/** Tenant files the player stamps from the tenant content-config alone, before it knows the application. */
const TENANT_ONLY = new Set(["feature-flag.json", "properties.json"]);

function timestamp(input: TimestampInput): string {
  const { file, scope, configs, now } = input;
  if (file === "content-config.json" || scope === "user") return String(now);
  if (file === "app-urls.json") return new Date(now).toISOString();
  if (file === "most-used-content.json") return String(localMidnight4x(now));
  if (scope === "tenant" && TENANT_ONLY.has(file)) {
    return fileTimestamp4x(configs.tenant, file, now);
  }
  if (file === "app-data.json") {
    return fileTimestamp4x(configs.tenant, file, now, input.applicationId);
  }
  const merged = mergedContentConfig4x(
    configs.tenant,
    configs.application,
    input.applicationId,
    now,
  );
  if (scope === "tenant") return fileTimestamp4x(merged, file, now);
  if (scope === "application") {
    return fileTimestamp4x(merged, file, now, input.applicationId);
  }
  return fileTimestamp4x(
    merged,
    file,
    now,
    input.applicationId,
    input.environmentId,
  );
}

function idIssue(ids: AptyIds): string | undefined {
  return (
    (ids.tenantId === undefined
      ? undefined
      : idShapeIssue("4.x", "tenant", ids.tenantId)) ??
    (ids.applicationId === undefined
      ? undefined
      : idShapeIssue("4.x", "application", ids.applicationId)) ??
    (ids.environmentId === undefined
      ? undefined
      : idShapeIssue("4.x", "environment", ids.environmentId))
  );
}

/** `getEnvironments` (app.helper.ts:81-88): numbers sorted by the default, string, comparison. */
export function environmentOrder4x(environments: unknown): number[] {
  if (!isRec(environments)) return [];
  return Object.keys(environments).map(Number).sort();
}

/** Whether a pattern compiles as a RegExp; compiling matches nothing, so it cannot backtrack. */
function compiles(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/** The environment URL patterns in the order the player tests them, for a caller that runs them as RegExps first. */
export function regexPatterns4x(appUrls: unknown): string[] {
  if (!Array.isArray(appUrls)) return [];
  const patterns: string[] = [];
  for (const app of appUrls) {
    if (!isRec(app)) continue;
    for (const env of environmentOrder4x(app.environments)) {
      const environment = (app.environments as Rec)[env];
      if (
        isRec(environment) &&
        typeof environment.url === "string" &&
        environment.url
      ) {
        patterns.push(environment.url);
      }
    }
  }
  return [...new Set(patterns)];
}

/**
 * `getActiveApplication` (injected.helpers.ts:18-49): per environment in
 * order, with the regex URL flag on, the raw RegExp first, then the
 * wildcard; a pattern `new RegExp()` throws on ends the loop with no
 * application. The Agent never runs these RegExps in its own context: the
 * caller runs them in a worker with a time limit and passes the outcomes.
 * Without outcomes, or at the first pattern that timed out or could not be
 * run, the environment is not picked (`regex_unchecked`) and the SE is
 * asked for the IDs.
 */
function matchEnvironment(
  appUrls: unknown,
  pageUrl: string,
  regexOn: boolean,
  regex?: RegexOutcomes,
): EnvironmentMatch {
  if (!Array.isArray(appUrls)) return { ok: false, reason: "no_match" };
  let invalid: { applicationId: string; environmentId: string } | undefined;
  for (const app of appUrls) {
    if (!isRec(app)) continue;
    const environments = app.environments;
    for (const env of environmentOrder4x(environments)) {
      const environment = (environments as Rec)[env];
      if (!isRec(environment)) continue;
      const url = typeof environment.url === "string" ? environment.url : "";
      const at = { applicationId: String(app.id), environmentId: String(env) };
      const found = (how: "wildcard" | "regex"): EnvironmentMatch => ({
        ok: true,
        ...at,
        how,
        ...(typeof environment.hostedContentUrl === "string"
          ? { hostedContentUrl: environment.hostedContentUrl }
          : {}),
      });
      if (regexOn && !regex) {
        if (url && !invalid && !compiles(url)) invalid = at;
        continue;
      }
      if (regexOn && url) {
        const outcome = regex?.(url) ?? "unavailable";
        if (outcome === "match") return found("regex");
        if (outcome === "invalid") {
          return { ok: false, reason: "invalid_regex", at };
        }
        if (outcome !== "no_match") {
          return {
            ok: false,
            reason: "regex_unchecked",
            at,
            regexWhy: outcome,
          };
        }
      }
      if (wildcardMatches(url, pageUrl)) return found("wildcard");
    }
  }
  return regexOn && !regex
    ? {
        ok: false,
        reason: "regex_unchecked",
        ...(invalid ? { at: invalid } : {}),
      }
    : { ok: false, reason: "no_match" };
}

export const adapter4x: AptyVersionAdapter = {
  version: "4.x",
  idIssue,
  contentConfigFiles: ["content-config.json", "app/content-config.json"],
  stampReadsConfigs: (file, scope) =>
    scope !== "user" &&
    ![
      "content-config.json",
      "app-urls.json",
      "most-used-content.json",
    ].includes(file),
  timestamp,
  urlSuffix: (ts) => `?timestamp=${ts}&token=`,
  regexFlag: (featureFlags) =>
    isRec(featureFlags) && isRec(featureFlags.regExpUrl)
      ? Boolean(featureFlags.regExpUrl.status)
      : false,
  matchEnvironment,
};
