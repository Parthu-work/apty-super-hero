/**
 * SCR-08: the element lookups a customer script names (a CSS selector, an
 * ID, a class, a tag, a name or an XPath), counted on the tab's top frame
 * with a visibility test. The DOM is the page's in either world, so the read
 * runs in the extension's isolated world. It runs no page code, and only the
 * counts leave the page. Serialised on its own by `chrome.scripting`, so the
 * in-page function uses nothing from this module.
 */
import type { SelectorRef } from "@apty/agent-core";

export type LookupResult =
  | { state: "invalid" }
  | { state: "found"; count: number; visible: boolean };

/** Each lookup's result by `lookupKey`; absent when the page was not read. */
export type ScriptLookups = Record<string, LookupResult>;

export const lookupKey = (ref: SelectorRef) => `${ref.how}\u0000${ref.value}`;

/** At most this many distinct lookups per case. */
export const MAX_CASE_LOOKUPS = 50;

/** @internal */
export function scriptLookupsInPage(refs: SelectorRef[]): LookupResult[] {
  const CAP = 1000;
  const shown = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  };
  const of = (elements: ArrayLike<Element>): LookupResult => {
    const count = Math.min(elements.length, CAP);
    let visible = false;
    for (let i = 0; i < count && !visible; i++) {
      const el = elements[i];
      if (el && shown(el)) visible = true;
    }
    return { state: "found", count, visible };
  };
  return refs.map((ref): LookupResult => {
    try {
      switch (ref.how) {
        case "css":
          return of(document.querySelectorAll(ref.value));
        case "id": {
          const el = document.getElementById(ref.value);
          return of(el ? [el] : []);
        }
        case "class":
          return of(document.getElementsByClassName(ref.value));
        case "tag":
          return of(document.getElementsByTagName(ref.value));
        case "name":
          return of(document.getElementsByName(ref.value));
        case "xpath": {
          const snapshot = document.evaluate(
            ref.value,
            document,
            null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
            null,
          );
          const nodes: Element[] = [];
          for (let i = 0; i < Math.min(snapshot.snapshotLength, CAP); i++) {
            const node = snapshot.snapshotItem(i);
            if (node instanceof Element) nodes.push(node);
          }
          return of(nodes);
        }
        default:
          return { state: "invalid" };
      }
    } catch {
      return { state: "invalid" };
    }
  });
}

export async function scriptLookupsOnTab(
  tabId: number | undefined,
  refs: readonly SelectorRef[],
): Promise<ScriptLookups | undefined> {
  if (tabId === undefined || refs.length === 0) return undefined;
  const asked = refs.slice(0, MAX_CASE_LOOKUPS);
  try {
    const [first] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: scriptLookupsInPage,
      args: [asked],
    });
    const results = first?.result as LookupResult[] | undefined;
    if (!Array.isArray(results)) return undefined;
    return Object.fromEntries(
      asked.flatMap((ref, i) => {
        const result = results[i];
        return result ? [[lookupKey(ref), result] as const] : [];
      }),
    );
  } catch {
    return undefined;
  }
}
