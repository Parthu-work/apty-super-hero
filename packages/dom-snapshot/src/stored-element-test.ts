/**
 * Runs an Apty item's stored selector in one document the way the 5.x
 * player does and reports what it found as counts and booleans only: no
 * text, attribute value or URL leaves the page. CSS goes through
 * `playSelection` (the shadow hosts first, then the first rendered match,
 * else the first match); XPath takes the first HTML element it matches,
 * rendered or not, as the player's `document.evaluate` lookup does.
 */
import {
  type BrokenHostCause,
  closedShadowHost,
  playSelection,
} from "./apty-selector.js";
import {
  type CaptureFacts,
  type CaptureRequest,
  captureFacts,
} from "./capture-facts.js";
import { querySelectorAllDeep } from "./composed-tree.js";
import { isElementRendered, resetDesPerformanceCaches } from "./des-engine.js";

export interface StoredElementTarget {
  /** "css" for the picker's and hand-written CSS selectors, "xpath" for XPath. */
  language: "css" | "xpath";
  selector: string;
  /** One selector per shadow host, outermost first (`shadowRootSelectors`). */
  shadowRoots: string[];
  /** One selector per frame level, outermost first (`iframesPath`). */
  framePath?: string[];
  /** Also read what Studio's picker makes of the element the player takes. */
  capture?: CaptureRequest;
}

export interface StoredElementTest {
  /** The selector does not parse, so the lookup finds nothing. */
  invalid: boolean;
  matchCount: number;
  renderedCount: number;
  /** The first shadow host selector that found no open root; the lookup then ran against the document. */
  brokenHostIndex: number | null;
  /** Why that host opened no root. */
  brokenHostCause: BrokenHostCause | null;
  /** Matches inside shadow roots whose hosts are all open, which a lookup in the document never reaches; counted only when the lookup found nothing. */
  shadowMatches: number;
  /** Matches behind at least one closed shadow root, which the player can never reach; counted only when the lookup found nothing. */
  closedShadowMatches: number;
  /** The element the player would take. */
  chosen: { rendered: boolean; inViewport: boolean } | null;
  /**
   * With a frame path: whether this frame is the one it leads to, each
   * level's selector taking the first match as the player's lookup does;
   * null when a level cannot be read from here (a cross-origin parent).
   */
  onFramePath?: boolean | null;
  /** With `capture`, for the element the player takes. */
  capture?: CaptureFacts;
}

const MAX_SHADOW_MATCHES = 50;

function cssParses(doc: Document, selector: string): boolean {
  try {
    doc.createDocumentFragment().querySelector(selector);
    return true;
  } catch {
    return false;
  }
}

const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

function xpathMatches(doc: Document, selector: string): Element[] | null {
  try {
    const result = doc.evaluate(
      selector,
      doc,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null,
    );
    const elements: Element[] = [];
    for (let i = 0; i < result.snapshotLength; i++) {
      const node = result.snapshotItem(i);
      if (
        node?.nodeType === 1 &&
        (node as Element).namespaceURI === XHTML_NAMESPACE
      ) {
        elements.push(node as Element);
      }
    }
    return elements;
  } catch {
    return null;
  }
}

function inViewport(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  const rect = el.getBoundingClientRect();
  return (
    (rect.width > 0 || rect.height > 0) &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < view.innerHeight &&
    rect.left < view.innerWidth
  );
}

function describeChosen(el: Element | null): StoredElementTest["chosen"] {
  return el
    ? { rendered: isElementRendered(el), inViewport: inViewport(el) }
    : null;
}

function withCapture(
  test: StoredElementTest,
  element: Element | null,
  request: CaptureRequest | undefined,
): StoredElementTest {
  if (!element || !request) return test;
  try {
    return { ...test, capture: captureFacts(element, request) };
  } catch {
    return test;
  }
}

function onFramePath(
  doc: Document,
  framePath: readonly string[],
): boolean | null {
  const chain: Element[] = [];
  let view: Window | null = doc.defaultView;
  while (view && view.parent !== view) {
    let frame: Element | null;
    try {
      frame = view.frameElement;
    } catch {
      return null;
    }
    if (!frame) return null;
    chain.unshift(frame);
    view = view.parent;
  }
  if (chain.length !== framePath.length) return false;
  return chain.every((frame, level) => {
    try {
      return (
        frame.ownerDocument.querySelector(framePath[level] ?? "") === frame
      );
    } catch {
      return false;
    }
  });
}

export function testStoredElement(
  doc: Document,
  target: StoredElementTarget,
): StoredElementTest {
  resetDesPerformanceCaches();
  const empty: StoredElementTest = {
    invalid: true,
    matchCount: 0,
    renderedCount: 0,
    brokenHostIndex: null,
    brokenHostCause: null,
    shadowMatches: 0,
    closedShadowMatches: 0,
    chosen: null,
    ...(target.framePath
      ? { onFramePath: onFramePath(doc, target.framePath) }
      : {}),
  };

  if (target.language === "xpath") {
    const matches = xpathMatches(doc, target.selector);
    if (!matches) return empty;
    return withCapture(
      {
        ...empty,
        invalid: false,
        matchCount: matches.length,
        renderedCount: matches.filter(isElementRendered).length,
        chosen: describeChosen(matches[0] ?? null),
      },
      matches[0] ?? null,
      target.capture,
    );
  }

  if (!cssParses(doc, target.selector)) return empty;
  const played = playSelection(
    { selector: target.selector, shadowRoots: target.shadowRoots },
    doc,
  );
  const inShadow =
    played.matchCount === 0
      ? querySelectorAllDeep(doc, target.selector, MAX_SHADOW_MATCHES).filter(
          (el) => el.getRootNode() !== doc,
        )
      : [];
  const closed = inShadow.filter((el) => closedShadowHost(el) !== null);
  return withCapture(
    {
      ...empty,
      invalid: false,
      matchCount: played.matchCount,
      renderedCount: played.renderedCount,
      brokenHostIndex: played.brokenHostIndex,
      brokenHostCause: played.brokenHostCause,
      shadowMatches: inShadow.length - closed.length,
      closedShadowMatches: closed.length,
      chosen: describeChosen(played.element),
    },
    played.element,
    target.capture,
  );
}
