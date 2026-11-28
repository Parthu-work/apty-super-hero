/**
 * The 5.x (apty-dap) request rules at 3f3adba.
 * - Path and query: `{contentURL}/tenant-{t}[/app-{a}[/env-{e}]]/{file}?timestamp={ts}`
 *   (packages/libs/shared/cdn-api/src/cdn-path.builder.ts:26-31).
 * - Timestamp: the number at the file's path in content-config.json, else the
 *   nearest `latest` on the way, else now
 *   (packages/apps/player/src/main-content-script/cdn/file-timestamp.ts:4-27);
 *   content-config.json itself is asked for with now (cdn.service.ts:147).
 * - Matching: environments by `order`, first application with a match, the
 *   wildcard reading only: the player never fetches feature flags, so the
 *   regex flag is always off (cdn.service.ts:937-939; W5-77).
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

/** content-config.json can wrap its keys in `payload` (cdn.service.ts `getContentConfig`). */
function flatten(json: unknown): unknown {
  if (!isRec(json) || !isRec(json.payload)) return json;
  const { payload, error: _error, ...rest } = json;
  return { ...rest, ...payload };
}

/** The player's `getFileTimestamp` (file-timestamp.ts:4-27). */
export function fileTimestamp5x(
  contentConfig: unknown,
  path: readonly string[],
  now: number,
): number {
  if (!isRec(contentConfig)) return now;
  let current: unknown = contentConfig;
  let latest =
    typeof contentConfig.latest === "number" ? contentConfig.latest : undefined;
  for (const key of path) {
    if (!isRec(current)) return latest ?? now;
    if ("latest" in current) {
      latest = typeof current.latest === "number" ? current.latest : undefined;
    }
    if (!(key in current)) return latest ?? now;
    current = current[key];
  }
  return typeof current === "number" ? current : (latest ?? now);
}

function idIssue(ids: AptyIds): string | undefined {
  return (
    (ids.tenantId === undefined
      ? undefined
      : idShapeIssue("5.x", "tenant", ids.tenantId)) ??
    (ids.applicationId === undefined
      ? undefined
      : idShapeIssue("5.x", "application", ids.applicationId)) ??
    (ids.environmentId === undefined
      ? undefined
      : idShapeIssue("5.x", "environment", ids.environmentId))
  );
}

function timestamp(input: TimestampInput): string {
  const { file, scope, configs, now } = input;
  if (scope === "user" || file === "content-config.json") return String(now);
  const app = `app-${input.applicationId}`;
  const keys =
    scope === "tenant"
      ? [file]
      : scope === "application"
        ? [app, file]
        : [app, `env-${input.environmentId}`, file];
  return String(fileTimestamp5x(flatten(configs.tenant), keys, now));
}

const orderOf = (env: Rec) =>
  typeof env.order === "number" ? env.order : Number.MAX_VALUE;

/** `getActiveApplicationFromAppUrls` (active-application.helpers.ts:21-45). */
function matchEnvironment(appUrls: unknown, pageUrl: string): EnvironmentMatch {
  if (!Array.isArray(appUrls)) return { ok: false, reason: "no_match" };
  for (const app of appUrls) {
    if (!isRec(app) || typeof app.id !== "string") continue;
    if (!Array.isArray(app.environments)) continue;
    const env = app.environments
      .filter(isRec)
      .sort((a, b) => orderOf(a) - orderOf(b))
      .find(
        (e) =>
          typeof e.id === "string" &&
          Array.isArray(e.urls) &&
          e.urls.some(
            (p: unknown) =>
              typeof p === "string" && wildcardMatches(p, pageUrl),
          ),
      );
    if (env) {
      return {
        ok: true,
        applicationId: app.id,
        environmentId: env.id as string,
        how: "wildcard",
      };
    }
  }
  return { ok: false, reason: "no_match" };
}

export const adapter5x: AptyVersionAdapter = {
  version: "5.x",
  idIssue,
  contentConfigFiles: ["content-config.json"],
  stampReadsConfigs: (file, scope) =>
    scope !== "user" && file !== "content-config.json",
  timestamp,
  urlSuffix: (ts) => `?timestamp=${ts}`,
  regexFlag: () => false,
  matchEnvironment: (appUrls, pageUrl) => matchEnvironment(appUrls, pageUrl),
};
