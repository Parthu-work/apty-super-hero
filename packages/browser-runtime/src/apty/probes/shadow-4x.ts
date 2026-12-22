/**
 * The 4.x steps' elements in and behind shadow roots, read in the top page
 * the way the 4.x player looks for them (apty-assist `player3.0/src/`). A
 * picked step's host chain is opened as the bundled `selectRoot` does
 * (react-components/workflows/static-4.24.3/workflows.js): each host
 * selector runs in the previous host's open root, or in the host itself
 * when it has none, and the lookup falls back to the document unless the
 * last host has an open root. A content script can also see closed roots
 * (`chrome.dom.openOrClosedShadowRoot`), which the player cannot, so a
 * closed root is told apart from a missing host. Runs no page code; only
 * states and counts leave the page.
 */
export type ShadowHostCause4x = "missing" | "closed" | "notUpgraded" | "noRoot";

export interface ShadowStep4x {
  id: string;
  /** A picked step's `attachTo`, or a CSS step's `CSS`. */
  selector: string;
  /** The step's shadow host selectors, outermost first; empty for a CSS step, which the player looks up in the document. */
  shadowRoots: string[];
}

export interface ShadowRead4x {
  /** The host the chain stopped at; null when the chain opens a root or the step names none. */
  brokenHost: { index: number; cause: ShadowHostCause4x } | null;
  /** The player's lookup: the selector in the root the chain opens, else in the document, with its hit test. */
  state: "present" | "not_visible" | "absent" | "unknown";
  /** With nothing found there: matches in shadow roots whose hosts are all open, which the injected player's shadow-DOM fallback searches. */
  openMatches: number;
  /** With nothing found there: matches behind a closed root, which no 4.x lookup reaches. */
  closedMatches: number;
}

/**
 * Serialised on its own by `chrome.scripting`, so it may use nothing from
 * this module.
 * @internal
 */
export function shadowElements4xInPage(
  steps: ShadowStep4x[],
): Record<string, ShadowRead4x> {
  const anyRoot = (el: Element): ShadowRoot | null => {
    if (el.shadowRoot) return el.shadowRoot;
    try {
      return typeof chrome === "undefined"
        ? null
        : (chrome.dom?.openOrClosedShadowRoot?.(el as HTMLElement) ?? null);
    } catch {
      return null;
    }
  };
  // Walked only once a step's lookup finds nothing, and capped, so a large
  // page is not scanned for flows whose elements are all found.
  let roots: Array<{ root: ShadowRoot; closed: boolean }> | undefined;
  const shadowRoots = () => {
    if (roots) return roots;
    const found: Array<{ root: ShadowRoot; closed: boolean }> = [];
    const pending: Array<{ root: Document | ShadowRoot; closed: boolean }> = [
      { root: document, closed: false },
    ];
    let visited = 0;
    for (
      let i = 0;
      i < pending.length && found.length < 500 && visited < 50_000;
      i++
    ) {
      const { root, closed } = pending[i]!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      for (
        let node = walker.nextNode();
        node && visited < 50_000;
        node = walker.nextNode()
      ) {
        visited++;
        const el = node as Element;
        const shadow = anyRoot(el);
        if (!shadow) continue;
        const entry = { root: shadow, closed: closed || !el.shadowRoot };
        found.push(entry);
        pending.push(entry);
      }
    }
    roots = found;
    return roots;
  };
  const all = (root: ParentNode, selector: string): Element[] =>
    Array.from(root.querySelectorAll(selector));
  const causeOf = (host: Element): ShadowHostCause4x => {
    if (anyRoot(host)) return "closed";
    try {
      if (host.matches(":not(:defined)")) return "notUpgraded";
    } catch {
      // Without `:defined` the host reads as one with no root.
    }
    return "noRoot";
  };
  // element-identification.helpers.ts:335-368: the hit test runs in the
  // chain's open root, or in the document when it opens none.
  const stateOf = (
    el: Element | null,
    hitRoot: Document | ShadowRoot,
  ): ShadowRead4x["state"] => {
    if (!el) return "absent";
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return "absent";
    let hits = 0;
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const at = hitRoot.elementFromPoint(
          rect.left + rect.width * fx,
          rect.top + rect.height * fy,
        );
        if (!at) continue;
        const parent: ParentNode | null = el.parentNode;
        if (
          at === el ||
          el.contains(at) ||
          parent === at ||
          parent === at.shadowRoot ||
          at.shadowRoot?.contains(el) ||
          (hitRoot !== document &&
            parent instanceof ShadowRoot &&
            parent.host.contains(at))
        ) {
          hits++;
        }
      }
    }
    return hits >= 6 ? "present" : "not_visible";
  };
  const out: Record<string, ShadowRead4x> = Object.create(null);
  for (const step of steps.slice(0, 200)) {
    try {
      const selector = step.selector.slice(0, 2048);
      let at: Element | Document | undefined = document;
      let broken: ShadowRead4x["brokenHost"] = null;
      const hosts = step.shadowRoots.slice(0, 20);
      for (let index = 0; index < hosts.length && at; index++) {
        const scope: ParentNode =
          at instanceof Element ? (at.shadowRoot ?? at) : at;
        const host: Element | undefined = all(scope, hosts[index]!)[0];
        if (!broken && !host) broken = { index, cause: "missing" };
        else if (!broken && host && !host.shadowRoot) {
          broken = { index, cause: causeOf(host) };
        }
        at = host;
      }
      const opened =
        hosts.length > 0 && at instanceof Element ? at.shadowRoot : null;
      if (opened) broken = null;
      const found = all(opened ?? document, selector)[0] ?? null;
      const state = stateOf(found, opened ?? document);
      let openMatches = 0;
      let closedMatches = 0;
      if (!found) {
        for (const { root, closed } of shadowRoots()) {
          const count = all(root, selector).length;
          if (closed) closedMatches += count;
          else openMatches += count;
        }
      }
      out[step.id] = { brokenHost: broken, state, openMatches, closedMatches };
    } catch {
      out[step.id] = {
        brokenHost: null,
        state: "unknown",
        openMatches: 0,
        closedMatches: 0,
      };
    }
  }
  return out;
}

/** Runs the read in the top page; undefined when there is nothing to read or the page did not answer. */
export async function shadowElements4xOnTab(
  tabId: number,
  steps: ShadowStep4x[],
): Promise<Record<string, ShadowRead4x> | undefined> {
  if (steps.length === 0) return undefined;
  const [first] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: shadowElements4xInPage,
    args: [steps],
  });
  return first?.result as Record<string, ShadowRead4x> | undefined;
}
