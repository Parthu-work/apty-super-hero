/**
 * DOM events between the MAIN-world page hooks (`page-hooks.ts`) and the
 * isolated-world frame responder, both on `window`. Only a string `detail`
 * crosses from the page's world to the content script's, so totals travel
 * as JSON text.
 */
export const HISTORY_API_EVENT = "apty:dom-health:history-api";

/** Dispatched by the responder when it installs; the hooks answer with a `HISTORY_API_EVENT` carrying the totals so far. */
export const HISTORY_SYNC_REQUEST_EVENT = "apty:dom-health:history-sync";

/**
 * Dispatched by the MAIN-world hooks after `Element.prototype.attachShadow`
 * returns, so a stability wait already running can start observing the new
 * root (re-audit finding N-5: Infor IDS components and athenaOne's
 * micro-frontend attach their roots after load).
 */
export const SHADOW_ATTACHED_EVENT = "apty:dom-health:shadow-attached";

/** Counts since the document started, kept by the MAIN-world hooks. */
export interface HistoryApiTotals {
  pushState: number;
  replaceState: number;
  popstate: number;
  hashchange: number;
}

export type HistoryApiMethod = keyof HistoryApiTotals;

export const ZERO_HISTORY_TOTALS: HistoryApiTotals = {
  pushState: 0,
  replaceState: 0,
  popstate: 0,
  hashchange: 0,
};

/** The totals in an event's `detail`, or null when it is not a well-formed totals message. */
export function parseHistoryTotals(detail: unknown): HistoryApiTotals | null {
  if (typeof detail !== "string") return null;
  try {
    const parsed = JSON.parse(detail) as Partial<HistoryApiTotals>;
    const totals = { ...ZERO_HISTORY_TOTALS };
    for (const key of Object.keys(ZERO_HISTORY_TOTALS) as HistoryApiMethod[]) {
      const value = parsed[key];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        return null;
      }
      totals[key] = value;
    }
    return totals;
  } catch {
    return null;
  }
}

/**
 * Dispatched by the isolated world on an element (`hasClickListener`); the
 * MAIN-world hooks answer with `CLICK_LISTENER_REPLY_EVENT` on the same
 * element when the page added a click, mousedown or pointerdown listener to
 * it. Dispatch is synchronous in both worlds, so the answer is in before
 * `dispatchEvent` returns, and nothing is written to the DOM.
 */
export const CLICK_LISTENER_PROBE_EVENT = "apty:dom-evidence:click-probe";

export const CLICK_LISTENER_REPLY_EVENT = "apty:dom-evidence:click-reply";

export const CLICK_LISTENER_TYPES: ReadonlySet<string> = new Set([
  "click",
  "mousedown",
  "pointerdown",
]);

/** Whether the page's own scripts added a click-type listener to `element`; false when the MAIN-world hooks are not installed. */
export function hasClickListener(element: Element): boolean {
  let answered = false;
  const onReply = (event: Event) => {
    answered = true;
    event.stopImmediatePropagation();
  };
  element.addEventListener(CLICK_LISTENER_REPLY_EVENT, onReply);
  try {
    element.dispatchEvent(
      new CustomEvent(CLICK_LISTENER_PROBE_EVENT, { composed: true }),
    );
  } finally {
    element.removeEventListener(CLICK_LISTENER_REPLY_EVENT, onReply);
  }
  return answered;
}
