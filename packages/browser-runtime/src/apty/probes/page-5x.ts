/**
 * The 5.x page facts the WP17 rows read: when the page loaded (C-5) and
 * whether it holds the external user ID app-data names (C-2). Runs no page
 * code; the load time is read in the extension's isolated world.
 */
import { pageUserOf } from "../case-run/case-intake.js";

function loadedAtInPage(): number {
  return performance.timeOrigin;
}

export async function pageFacts5xOnTab(
  conversationId: string | undefined,
  tabId: number | undefined,
): Promise<{ loadedAt?: number; pageUser?: "found" | "absent" }> {
  if (tabId === undefined) return {};
  const [loaded, user] = await Promise.all([
    chrome.scripting
      .executeScript({ target: { tabId }, func: loadedAtInPage })
      .then(([first]) => first?.result as number | undefined)
      .catch(() => undefined),
    pageUserOf(conversationId, tabId).catch(() => undefined),
  ]);
  return {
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
