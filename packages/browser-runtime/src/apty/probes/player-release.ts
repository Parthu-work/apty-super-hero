/**
 * The Apty player's release (WP17 C-1), in this order (owner, 2026-11-28):
 * - Injected mode: the snippet puts the release in the injected base URL,
 *   `{contentURL}/assets/{version}/widget/widget-injected`, used for
 *   `iframeLocalStorageURL` and the widget script
 *   (apty-dap:packages/apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:52-70@3f3adba).
 * - Extension mode: the installed Client's own version, through the
 *   optional `management` permission (granted once by the SE), matched by
 *   the extension ID of the probed `window-script.js` (5.x) or
 *   `window.var.js` (4.x). `player-config.json`'s `iframeLocalStorageURL`
 *   is deployment config, not the installed version, and is never read.
 * - Otherwise: the SE gives the version shown on chrome://extensions.
 * The dev-mode panel shows no version (DevModeSection.tsx@3f3adba).
 */

export type PlayerReleaseSource =
  | "injected-config"
  | "widget-script"
  | "management"
  | "given";

export interface PlayerRelease {
  release: string;
  source: PlayerReleaseSource;
}

const RELEASE = String.raw`(\d{1,4}\.\d{1,4}\.\d{1,6}(?:[-+][0-9A-Za-z.-]{1,24})?)`;
const ASSETS = new RegExp(String.raw`/assets/${RELEASE}/widget/`);

/** A release number as the SE or the page gives it, or undefined. */
export function asRelease(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = new RegExp(`^v?${RELEASE}$`).exec(value.trim());
  return match?.[1];
}

/** The release an injected page shows in its Apty URLs, in order of how directly they name the running player. */
export function releaseFromPage(facts: {
  iframeLocalStorageURL?: unknown;
  widgetScript?: string | null;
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
  return undefined;
}

/**
 * The installed Client's version, read with the `management` permission
 * when the SE has granted it; Chrome versions can have a fourth part,
 * which the player's release rules do not use.
 */
export async function clientReleaseByManagement(
  extensionId: string,
): Promise<PlayerRelease | undefined> {
  try {
    if (!(await chrome.permissions.contains({ permissions: ["management"] }))) {
      return undefined;
    }
    const all = await chrome.management.getAll();
    const client = all.find((e) => e.id === extensionId);
    const release = asRelease(
      /^\d+\.\d+\.\d+/.exec(client?.version ?? "")?.[0],
    );
    return release ? { release, source: "management" } : undefined;
  } catch {
    return undefined;
  }
}
