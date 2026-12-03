/**
 * The 5.x page facts the WP17 rows read: when the page loaded (C-5) and
 * whether it holds the external user ID app-data names (C-2). Runs no page
 * code; the load time is read in the extension's isolated world.
 */
import { pageUserOf } from "../case-run/case-intake.js";
import { type ConfigHost, configHostsOf } from "../diagnosis/platform-5x.js";
import { presenceOnTab, tabAptyPage } from "./tab-page.js";

function loadedAtInPage(): number {
  return performance.timeOrigin;
}

/**
 * SCR-10: the top-level keys of the page's `window.aptyAugmentation`, read
 * in the MAIN world. Keys only, never values; a getter is not called (the
 * property is "unreadable" instead). Serialised on its own by
 * `chrome.scripting`, so it uses nothing from this module.
 */
export function augmentationKeysInPage():
  | { state: "absent" }
  | { state: "unreadable" }
  | { state: "keys"; keys: string[] } {
  const own = Object.getOwnPropertyDescriptor(window, "aptyAugmentation");
  if (!own) return { state: "absent" };
  if (!("value" in own)) return { state: "unreadable" };
  const value = own.value as unknown;
  if (!value || typeof value !== "object") return { state: "absent" };
  try {
    return {
      state: "keys",
      keys: Object.keys(value)
        .filter((k) => k.length <= 200)
        .slice(0, 500),
    };
  } catch {
    return { state: "unreadable" };
  }
}

export async function pageFacts5xOnTab(
  conversationId: string | undefined,
  tabId: number | undefined,
): Promise<{
  mode?: "extension" | "injected";
  loadedAt?: number;
  pageUser?: "found" | "absent";
  augmentation?: ReturnType<typeof augmentationKeysInPage>;
  widgetPresent?: boolean;
  selfHosted?: boolean;
  configHosts?: ConfigHost[];
}> {
  if (tabId === undefined) return {};
  const [loaded, user, augmentation, presence, probe] = await Promise.all([
    chrome.scripting
      .executeScript({ target: { tabId }, func: loadedAtInPage })
      .then(([first]) => first?.result as number | undefined)
      .catch(() => undefined),
    pageUserOf(conversationId, tabId).catch(() => undefined),
    chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: augmentationKeysInPage,
      })
      .then(
        ([first]) =>
          first?.result as
            | ReturnType<typeof augmentationKeysInPage>
            | undefined,
      )
      .catch(() => undefined),
    presenceOnTab(tabId),
    // The 5.x rows need the mode (W5-02, C-17: the storage frame is injected only).
    tabAptyPage(tabId)
      .probe()
      .catch(() => undefined),
  ]);
  const config =
    probe?.ok && probe.config.version === "5.x" ? probe.config : undefined;
  const mode = config?.mode;
  const configHosts =
    mode === "extension" && config ? configHostsOf(config) : [];
  return {
    ...(mode ? { mode } : {}),
    ...(config?.isSelfHosted === true ? { selfHosted: true } : {}),
    ...(configHosts.length > 0 ? { configHosts } : {}),
    ...(augmentation ? { augmentation } : {}),
    ...(presence ? { widgetPresent: presence.widgetHosts > 0 } : {}),
    ...(typeof loaded === "number" && loaded > 0
      ? { loadedAt: Math.round(loaded) }
      : {}),
    // A dev-mode ID is the player's own, so the page still lacks the user's (C-16).
    ...(user === "absent" || (typeof user === "object" && user.devMode)
      ? { pageUser: "absent" as const }
      : typeof user === "object"
        ? { pageUser: "found" as const }
        : {}),
  };
}
