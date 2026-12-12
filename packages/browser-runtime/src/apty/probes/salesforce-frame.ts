/**
 * SCR-22/5x: the state of the page's `iframe#aptyFrame`, from which the 5.x
 * player reads the Salesforce user session
 * (salesforce-user-data.service.ts:33-69@3f3adba). Only the state leaves the
 * page: the frame's text is parsed in the page and never returned.
 * Serialised on its own by `chrome.scripting`, so the in-page function uses
 * nothing from this module.
 */

export type SalesforceFrame =
  /** The top document has no `iframe#aptyFrame`. */
  | "none"
  /** Its document cannot be read from the page (another origin). */
  | "unreadable"
  /** Its document has not finished loading. */
  | "loading"
  /** Loaded, with no `[data-aura-class*="uiOutputText"]` holding text. */
  | "noData"
  /** That text is not JSON with the six text fields the player needs. */
  | "notUserData"
  | "ok";

/** @internal */
export function salesforceFrameInPage(): SalesforceFrame {
  const frame = document.querySelector("iframe#aptyFrame");
  if (!frame || frame.tagName !== "IFRAME") return "none";
  let doc: Document | null | undefined;
  try {
    const f = frame as HTMLIFrameElement;
    doc = f.contentDocument ?? f.contentWindow?.document;
  } catch {
    return "unreadable";
  }
  if (!doc) return "unreadable";
  const span = doc.querySelector('[data-aura-class*="uiOutputText"]');
  if (!span?.innerHTML) {
    return doc.readyState === "complete" ? "noData" : "loading";
  }
  try {
    const data: unknown = JSON.parse(span.innerHTML);
    const fields = [
      "createdDate",
      "lastLoginDate",
      "department",
      "division",
      "id",
      "profile",
    ];
    return data !== null &&
      typeof data === "object" &&
      fields.every(
        (k) => typeof (data as Record<string, unknown>)[k] === "string",
      )
      ? "ok"
      : "notUserData";
  } catch {
    return "notUserData";
  }
}

const STATES: ReadonlySet<string> = new Set([
  "none",
  "unreadable",
  "loading",
  "noData",
  "notUserData",
  "ok",
]);

export async function salesforceFrameOnTab(
  tabId: number | undefined,
): Promise<SalesforceFrame | undefined> {
  if (tabId === undefined) return undefined;
  try {
    const [first] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: salesforceFrameInPage,
    });
    const state = first?.result;
    return typeof state === "string" && STATES.has(state)
      ? (state as SalesforceFrame)
      : undefined;
  } catch {
    return undefined;
  }
}
