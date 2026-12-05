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

/**
 * A5-04 and G5-13: the host page's Later key and `<html lang>`. The player
 * reads the key from the top window's sessionStorage and keeps it when its
 * schema (an array of strings) accepts it, else it is no Later
 * (window-session-storage.service.ts:8-17,48-61@3f3adba); text that is not
 * JSON makes its read throw, so that is not known. Read only, never stored.
 * Serialised on its own by `chrome.scripting`.
 */
export function laterAndLangInPage(): {
  later: string[] | "unknown";
  htmlLang?: string;
} {
  let later: string[] | "unknown" = [];
  try {
    const raw = sessionStorage.getItem(
      "apty_player_session_storage_later_announcements",
    );
    const value = raw ? (JSON.parse(raw.slice(0, 200_000)) as unknown) : [];
    later =
      Array.isArray(value) && value.every((v) => typeof v === "string")
        ? value.slice(0, 500).map((v: string) => v.slice(0, 200))
        : [];
  } catch {
    later = "unknown";
  }
  const lang = document.documentElement.getAttribute("lang");
  return { later, ...(lang ? { htmlLang: lang.slice(0, 32) } : {}) };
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
  later?: string[] | "unknown";
  htmlLang?: string;
}> {
  if (tabId === undefined) return {};
  const [loaded, user, augmentation, presence, probe, laterAndLang] =
    await Promise.all([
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
      chrome.scripting
        .executeScript({ target: { tabId }, func: laterAndLangInPage })
        .then(
          ([first]) =>
            first?.result as ReturnType<typeof laterAndLangInPage> | undefined,
        )
        .catch(() => undefined),
    ]);
  const config =
    probe?.ok && probe.config.version === "5.x" ? probe.config : undefined;
  const mode = config?.mode;
  const configHosts =
    mode === "extension" && config ? configHostsOf(config) : [];
  return {
    later: laterAndLang?.later ?? "unknown",
    ...(laterAndLang?.htmlLang ? { htmlLang: laterAndLang.htmlLang } : {}),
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
