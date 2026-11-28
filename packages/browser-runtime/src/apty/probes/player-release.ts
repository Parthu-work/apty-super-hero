/**
 * The 5.x player's release (WP17 C-1), from what the page shows:
 * - Injected mode: the snippet puts the release in the injected base URL,
 *   `{contentURL}/assets/{version}/widget/widget-injected`, used for
 *   `iframeLocalStorageURL` and the widget script
 *   (apty-dap:packages/apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:52-70@3f3adba);
 *   it picks `{version}` from the matched environment's `clientVersion` in
 *   app-urls.json (same file, :32-42).
 * - Either mode: `locales/{code}.json` is requested with the release as its
 *   timestamp (apty-dap:packages/apps/player/src/main-content-script/cdn/cdn.service.ts:336-342@3f3adba).
 *   In Extension mode the Client's background script makes that request, so
 *   the page does not see it.
 * - Extension mode otherwise shows no release (the dev-mode panel lists the
 *   user ID, segments and rules, not the version), so the SE is asked once.
 */
import { wildcardMatches } from "@apty/agent-core";

export type PlayerReleaseSource =
  | "injected-config"
  | "widget-script"
  | "locale-request"
  | "app-urls"
  | "given";

export interface PlayerRelease {
  release: string;
  source: PlayerReleaseSource;
}

const RELEASE = String.raw`(\d{1,4}\.\d{1,4}\.\d{1,6}(?:[-+][0-9A-Za-z.-]{1,24})?)`;
const ASSETS = new RegExp(String.raw`/assets/${RELEASE}/widget/`);
const LOCALE = new RegExp(
  String.raw`/locales/[^/?#]+\.json\?(?:[^#]*&)?timestamp=${RELEASE}(?:[&#]|$)`,
);

/** A release number as the SE or the page gives it, or undefined. */
export function asRelease(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = new RegExp(`^v?${RELEASE}$`).exec(value.trim());
  return match?.[1];
}

/** The release the page shows, in order of how directly it names the running player. */
export function releaseFromPage(facts: {
  iframeLocalStorageURL?: unknown;
  widgetScript?: string | null;
  localeRequests?: readonly string[];
}): PlayerRelease | undefined {
  const fromConfig =
    typeof facts.iframeLocalStorageURL === "string"
      ? ASSETS.exec(facts.iframeLocalStorageURL)?.[1]
      : undefined;
  if (fromConfig) return { release: fromConfig, source: "injected-config" };
  const fromScript = facts.widgetScript
    ? ASSETS.exec(facts.widgetScript)?.[1]
    : undefined;
  if (fromScript) return { release: fromScript, source: "widget-script" };
  for (const url of facts.localeRequests ?? []) {
    const fromLocale = LOCALE.exec(url)?.[1];
    if (fromLocale) return { release: fromLocale, source: "locale-request" };
  }
  return undefined;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Injected mode only: the `clientVersion` the snippet loads for this page,
 * from the first environment (in file order, as `findMatchingVersion`
 * walks) whose pattern matches. This is what is configured, not proof of
 * what ran; the page's own clues come first.
 */
export function releaseFromAppUrls(
  appUrls: unknown,
  pageUrl: string,
): PlayerRelease | undefined {
  if (!Array.isArray(appUrls)) return undefined;
  for (const app of appUrls) {
    if (!isRec(app) || !Array.isArray(app.environments)) continue;
    for (const env of app.environments) {
      if (!isRec(env) || !Array.isArray(env.urls)) continue;
      const hit = env.urls.some(
        (u: unknown) => typeof u === "string" && wildcardMatches(u, pageUrl),
      );
      if (!hit) continue;
      const release = asRelease(env.clientVersion);
      return release ? { release, source: "app-urls" } : undefined;
    }
  }
  return undefined;
}
