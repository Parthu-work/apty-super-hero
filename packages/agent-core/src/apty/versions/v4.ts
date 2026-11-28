/**
 * The 4.x (apty-assist, player3.0) request rules at bbb4cbc.
 * - Query: `?timestamp={ts}&token=` on every content GET
 *   (src/shared/helpers/common-helpers.ts:90-95).
 * - Timestamp: `getFileTimeStamp` over the tenant content-config merged
 *   with the application's: `cc[app][env][file] || cc.latest || now`, where
 *   the merged `latest` is the larger of the two
 *   (src/shared/content-config.helper.ts:5-29; src/main.bootstrap.ts:172-178).
 *   Tenant files read before the application is known use the tenant
 *   content-config alone (main.bootstrap.ts:152-156); app-urls.json is asked
 *   for with an ISO date (main.bootstrap.ts:276-285), most-used-content.json
 *   with local midnight (src/api/backend.ts:373-377), the user file and the
 *   content-configs with now (backend.ts:385; main.bootstrap.ts:133-136).
 * - Matching: applications in file order; environment keys sorted with
 *   `Object.keys(o).map(Number).sort()`, which sorts as strings ("10"
 *   before "2"); a pattern matches as a wildcard, or as a raw RegExp too when
 *   the flag is on; one invalid RegExp aborts the whole loop
 *   (src/shared/helpers/injected.helpers.ts:18-49; src/shared/helpers/app.helper.ts:81-88).
 *   The flag is `boolean | string`, so "false" turns it on (AUDIT-CORRECTIONS D5, P4-07).
 */
import { idShapeIssue } from "../ids.js";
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

/** Local midnight as the 4.x `getTodayTimeStamp` makes it (src/shared/helpers/dates.helper.ts:21-27). */
const localMidnight = (now: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Tenant files the player stamps from the tenant content-config alone, before it knows the application. */
const TENANT_ONLY = new Set(["feature-flag.json", "properties.json"]);

function timestamp(input: TimestampInput): string {
  const { file, scope, configs, now } = input;
  if (file === "content-config.json" || scope === "user") return String(now);
  if (file === "app-urls.json") return new Date(now).toISOString();
  if (file === "most-used-content.json") return String(localMidnight(now));
  if (scope === "tenant" && TENANT_ONLY.has(file)) {
    return fileTimestamp4x(configs.tenant, file, now);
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

/**
 * With the regex URL flag on, the 4.x player tests each pattern as a raw
 * RegExp first (injected.helpers.ts:18-49). The Agent never runs a
 * tenant's or a page's pattern as a RegExp: no static check can prove one
 * cannot backtrack for seconds in the Agent's own context. So with the flag
 * on it does not pick an environment at all (`regex_unchecked`); the SE is
 * asked for the IDs. It still says where a pattern does not compile, which
 * makes the player match no application once its loop reaches it.
 */
function matchEnvironment(
  appUrls: unknown,
  pageUrl: string,
  regexOn: boolean,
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
      if (regexOn) {
        if (url && !invalid && !compiles(url)) {
          invalid = {
            applicationId: String(app.id),
            environmentId: String(env),
          };
        }
        continue;
      }
      if (wildcardMatches(url, pageUrl)) {
        return {
          ok: true,
          applicationId: String(app.id),
          environmentId: String(env),
          how: "wildcard",
          ...(typeof environment.hostedContentUrl === "string"
            ? { hostedContentUrl: environment.hostedContentUrl }
            : {}),
        };
      }
    }
  }
  return regexOn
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
