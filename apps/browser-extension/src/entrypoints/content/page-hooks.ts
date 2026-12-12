/**
 * DOM Health hooks that must run in the page's own world.
 *
 * `history.pushState` / `replaceState` are JavaScript methods, and a content
 * script's isolated world has its own JavaScript wrappers for `history`:
 * replacing the method there (as the frame responder used to) never sees
 * the page's calls, so a pushState-routed application such as athenaOne
 * read as "no client-side routing" (re-audit finding N-3). Wrapping the
 * `History.prototype` methods here, at document_start, before the page's
 * scripts run, sees every call. `popstate` and `hashchange` are counted here
 * too, so a navigation that happens while the frame responder is still
 * loading (it loads asynchronously) is not lost: the totals since the
 * document started are announced after each event and whenever the
 * responder asks (`HISTORY_SYNC_REQUEST_EVENT`).
 *
 * The hooks also remember which elements the page gave a `click`,
 * `mousedown` or `pointerdown` listener (DOM Readiness element evidence):
 * frameworks that attach handlers with `addEventListener` make a plain
 * `<div>` clickable, and only this world sees the call. The isolated world
 * asks about one element at a time (`hasClickListener` in `page-events.ts`).
 *
 * Installed by the console bridge, the existing MAIN-world script, and
 * held to the same rules: never throw into the page, never change what the
 * wrapped method returns or throws, install once per frame. A page can
 * dispatch the same events itself; the counts are routing evidence, never
 * identity or a security decision, so a forged event only inflates them.
 */
import {
  CLICK_LISTENER_PROBE_EVENT,
  CLICK_LISTENER_REPLY_EVENT,
  CLICK_LISTENER_TYPES,
  HISTORY_API_EVENT,
  HISTORY_SYNC_REQUEST_EVENT,
  type HistoryApiMethod,
  type HistoryApiTotals,
  SHADOW_ATTACHED_EVENT,
  ZERO_HISTORY_TOTALS,
} from "./page-events";

const INSTALLED_KEY = "__aptyDomHealthPageHooks";

/** `window` with the `History` interface object, which the DOM typings leave off `Window`. */
type PageWindow = Window & { History?: typeof History };

function announce(win: Window, totals: HistoryApiTotals): void {
  try {
    win.dispatchEvent(
      new CustomEvent(HISTORY_API_EVENT, { detail: JSON.stringify(totals) }),
    );
  } catch {
    // Announcing is best effort; the page's navigation already happened.
  }
}

function wrapHistoryMethod(
  win: Window,
  method: "pushState" | "replaceState",
  totals: HistoryApiTotals,
): void {
  const proto = (win as PageWindow).History?.prototype;
  const original = proto?.[method];
  if (!proto || typeof original !== "function") return;
  proto[method] = function wrappedHistoryMethod(
    this: History,
    ...args: Parameters<History["pushState"]>
  ) {
    const result = original.apply(this, args);
    totals[method]++;
    announce(win, totals);
    return result;
  };
}

/** Announce every `attachShadow` once it has returned; the page gets exactly the root (or exception) it would have got. */
function wrapAttachShadow(win: Window): void {
  const proto = (win as Window & { Element?: typeof Element }).Element
    ?.prototype;
  const original = proto?.attachShadow;
  if (!proto || typeof original !== "function") return;
  proto.attachShadow = function wrappedAttachShadow(
    this: Element,
    init: ShadowRootInit,
  ) {
    const root = original.call(this, init);
    try {
      win.dispatchEvent(new CustomEvent(SHADOW_ATTACHED_EVENT));
    } catch {
      // Best effort: the root is attached either way.
    }
    return root;
  };
}

function isElement(target: unknown): target is Element {
  return (target as Partial<Node> | null)?.nodeType === 1;
}

/**
 * Remember, as a boolean per element, that the page added a click-type
 * listener to it, and answer the isolated world's probe for one element.
 * Only membership is kept: never the listener or its source.
 */
function trackClickListeners(win: Window): void {
  const proto = (win as Window & { EventTarget?: typeof EventTarget })
    .EventTarget?.prototype;
  const original = proto?.addEventListener;
  if (!proto || typeof original !== "function") return;
  const withClickListener = new WeakSet<Element>();
  proto.addEventListener = function wrappedAddEventListener(
    this: EventTarget,
    ...args: Parameters<EventTarget["addEventListener"]>
  ) {
    const result = original.apply(this, args);
    try {
      if (CLICK_LISTENER_TYPES.has(args[0]) && args[1] && isElement(this)) {
        withClickListener.add(this);
      }
    } catch {
      // Bookkeeping only; the listener is added either way.
    }
    return result;
  };
  win.addEventListener(
    CLICK_LISTENER_PROBE_EVENT,
    (event) => {
      try {
        event.stopImmediatePropagation();
        const target = event.composedPath()[0];
        if (isElement(target) && withClickListener.has(target)) {
          target.dispatchEvent(new CustomEvent(CLICK_LISTENER_REPLY_EVENT));
        }
      } catch {
        // An unanswered probe reads as "no listener".
      }
    },
    true,
  );
}

/** Install the page-world hooks once in `win`. Returns false when they were already installed. */
export function installPageHooks(win: Window = window): boolean {
  try {
    if (Object.hasOwn(win, INSTALLED_KEY)) return false;
    Object.defineProperty(win, INSTALLED_KEY, {
      value: true,
      writable: false,
      enumerable: false,
      configurable: false,
    });
    const totals: HistoryApiTotals = { ...ZERO_HISTORY_TOTALS };
    wrapHistoryMethod(win, "pushState", totals);
    wrapHistoryMethod(win, "replaceState", totals);
    wrapAttachShadow(win);
    trackClickListeners(win);
    for (const event of [
      "popstate",
      "hashchange",
    ] as const satisfies HistoryApiMethod[]) {
      win.addEventListener(event, () => {
        totals[event]++;
        announce(win, totals);
      });
    }
    win.addEventListener(HISTORY_SYNC_REQUEST_EVENT, () =>
      announce(win, totals),
    );
    // Say the hooks are here even if the responder asked before they were.
    announce(win, totals);
    return true;
  } catch {
    return false;
  }
}
