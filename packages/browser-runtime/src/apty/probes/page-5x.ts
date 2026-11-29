/**
 * The 5.x page facts the WP17 rows read: when the page loaded (C-5) and
 * whether it holds the external user ID app-data names (C-2). Runs no page
 * code; the load time is read in the extension's isolated world.
 */
import { pageUserOf } from "../case-run/case-intake.js";
import { presenceOnTab } from "./tab-page.js";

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
  loadedAt?: number;
  pageUser?: "found" | "absent";
  augmentation?: ReturnType<typeof augmentationKeysInPage>;
  widgetPresent?: boolean;
}> {
  if (tabId === undefined) return {};
  const [loaded, user, augmentation, presence] = await Promise.all([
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
  ]);
  return {
    ...(augmentation ? { augmentation } : {}),
    ...(presence ? { widgetPresent: presence.widgetHosts > 0 } : {}),
    ...(typeof loaded === "number" && loaded > 0
      ? { loadedAt: Math.round(loaded) }
      : {}),
    ...(user === "absent"
      ? { pageUser: "absent" as const }
      : typeof user === "object"
        ? { pageUser: "found" as const }
        : {}),
  };
}
