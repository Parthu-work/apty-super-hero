/**
 * Safe same-origin page discovery for the application-wide DOM Health audit
 * (spec sections 2-4, 23, 25). Runs in-page — it only ever reads `<a href>`
 * elements already present in the DOM; it never simulates a click, never
 * submits a form, and never executes an onclick handler. That is a
 * deliberate, documented boundary: a real click on an unknown control in an
 * enterprise application (a menu item, a button) cannot be proven safe by
 * any keyword heuristic, so this module only ever proposes navigation
 * targets that are literal `href` values a user could already see and
 * middle-click open themselves.
 *
 * Consequence (an honest limitation, not hidden): a pure single-page
 * application whose navigation is entirely `onclick`-driven (no real
 * `href` attributes) will not have its other routes discovered this way.
 * `application-audit.ts` reports discovery coverage explicitly rather than
 * pretending full application coverage was achieved.
 */

import {
  closestComposed,
  composedText,
  isRenderedInComposedTree,
  querySelectorAllDeep,
  walkComposedTree,
} from "./composed-tree.js";
import { SHADOW_BOUNDARY, shadowHostChain } from "./element-ref.js";
import { capturedText } from "./health-privacy.js";
import { fnv1a } from "./health-state-signature.js";
import { shadowRootOf } from "./shadow-roots.js";

export interface DiscoverableLink {
  /** Raw `href` attribute value, as authored. */
  href: string;
  /** Resolved against the document's base URI. */
  absoluteUrl: string;
  sameOrigin: boolean;
  /** Trimmed, length-bounded link text — for reporting only. */
  text: string;
  /** Judged on the raw text in the frame, so a privacy-masked "Delete" is still caught; which keyword matched is never reported (B5). */
  looksDestructive: boolean;
  /** Where the anchor is, across shadow boundaries (`buildComposedDomPath`), so a click replay can find it again. */
  domPath: string;
  /** Salted hash of what the anchor is (`computeTargetId`): a click re-checks it on the element it resolves. */
  targetId: string;
}

export interface TargetIdOptions {
  /** Mixed into every `targetId`, so the hash of a control's raw text cannot be looked up outside the run that chose the salt. */
  salt?: string;
}

/**
 * Identity of a control a click may land on: tag, role, raw in-frame text,
 * `href` and `aria-label`, salted and hashed. The raw text never leaves the
 * frame; only this hash does. A path resolving to a different control (a
 * rerender, a reused slot) no longer carries the same id (B2).
 */
export function computeTargetId(el: Element, salt = ""): string {
  return fnv1a(
    [
      salt,
      el.tagName.toLowerCase(),
      el.getAttribute("role") ?? "",
      composedText(el),
      el.getAttribute("href")?.trim() ?? "",
      el.getAttribute("aria-label") ?? "",
    ].join("\u0001"),
  );
}

/**
 * Keywords whose presence in a link's href/text/aria-label/class/id/title
 * suggests it triggers a state-mutating action rather than pure
 * navigation. Intentionally broad/conservative — a false positive here
 * only means a page is skipped for discovery, never that a destructive
 * action gets executed.
 */
const DESTRUCTIVE_KEYWORDS = [
  "delete",
  "remove",
  "logout",
  "log-out",
  "log_out",
  "log out",
  "signout",
  "sign-out",
  "sign_out",
  "sign out",
  "cancel",
  "reject",
  "approve",
  "submit",
  "save",
  "pay",
  "purchase",
  "checkout",
  "unsubscribe",
  "deactivate",
  "terminate",
  "destroy",
  "discard",
  "void",
  "reverse",
  "confirm",
  "finalize",
];

const SKIP_HREF_PATTERN = /^\s*(javascript|mailto|tel|data|sms|whatsapp):/i;

/**
 * Whether any field holds a destructive keyword. Callers pass the raw
 * composed text, never `capturedText`: inside a privacy-masked container
 * the reported text is redacted, and a check on it let "Delete record"
 * through. Only the verdict leaves the frame; it tells that masked
 * content holds some keyword, never which (B5).
 */
function hasDestructiveKeyword(
  ...fields: Array<string | null | undefined>
): boolean {
  const joined = fields.filter(Boolean).join(" ").toLowerCase();
  return DESTRUCTIVE_KEYWORDS.some((keyword) => joined.includes(keyword));
}

/** The href of an anchor `collectDiscoverableLinks` returns (its URL is visited directly), or null. */
function discoverableTarget(
  a: Element,
  doc: Document,
): { trimmed: string; absoluteUrl: string } | null {
  const trimmed = a.getAttribute("href")?.trim();
  if (!trimmed || trimmed.startsWith("#") || SKIP_HREF_PATTERN.test(trimmed)) {
    return null;
  }
  try {
    return { trimmed, absoluteUrl: new URL(trimmed, doc.baseURI).toString() };
  } catch {
    return null;
  }
}

export interface CollectDiscoverableLinksOptions extends TargetIdOptions {
  /** Caps how many links are returned (perf/message-size bound). Defaults to 300. */
  maxLinks?: number;
}

/** The record `collectDiscoverableLinks` gives `a`, or null when it is not a discoverable link. Also what a click re-checks the element it resolved against. */
export function discoverableLinkFor(
  a: Element,
  doc: Document,
  options: TargetIdOptions = {},
): DiscoverableLink | null {
  if (!a.matches("a[href]")) return null;
  const target = discoverableTarget(a, doc);
  if (!target) return null;
  const { trimmed, absoluteUrl } = target;

  let sameOrigin = false;
  try {
    sameOrigin = new URL(absoluteUrl).origin === (doc.location?.origin ?? "");
  } catch {
    sameOrigin = false;
  }

  return {
    href: trimmed,
    absoluteUrl,
    sameOrigin,
    text: capturedText(a),
    looksDestructive: hasDestructiveKeyword(
      trimmed,
      composedText(a),
      a.getAttribute("aria-label"),
      a.getAttribute("class"),
      a.getAttribute("id"),
      a.getAttribute("title"),
    ),
    domPath: buildComposedDomPath(a),
    targetId: computeTargetId(a, options.salt),
  };
}

export function collectDiscoverableLinks(
  doc: Document,
  options: CollectDiscoverableLinksOptions = {},
): DiscoverableLink[] {
  const maxLinks = options.maxLinks ?? 300;
  const seen = new Set<string>();
  const out: DiscoverableLink[] = [];

  for (const a of querySelectorAllDeep(doc, "a[href]")) {
    if (out.length >= maxLinks) break;
    const link = discoverableLinkFor(a, doc, options);
    if (!link || seen.has(link.absoluteUrl)) continue;
    seen.add(link.absoluteUrl);
    out.push(link);
  }

  return out;
}

/**
 * Defense-in-depth re-check performed again by the orchestrator
 * immediately before navigating (`application-audit.ts`) — a link is only
 * ever queued for discovery when it passes this same check twice.
 */
export function isSafeToDiscover(link: DiscoverableLink): boolean {
  return link.sameOrigin && !link.looksDestructive;
}

/**
 * A candidate for triggering an in-place application-state transition that
 * is NOT a literal `<a href>` — a menu item, tab, or tree node an enterprise
 * app's navigation is built from. Read-only detection only: finding this
 * candidate never clicks anything by itself (see
 * `@apty/browser-runtime`'s `application-audit.ts` for the explicit,
 * off-by-default gate that decides whether any of these are ever actually
 * clicked).
 */
export interface SafeNavigationCandidate {
  /** Where this element is: a full nth-of-type path from the root of each shadow hop (`buildComposedDomPath`), used only to re-find it for a click, never persisted as a selector claim. */
  domPath: string;
  /** Salted hash of what the control is (`computeTargetId`): a click re-checks it on the element it resolves. */
  targetId: string;
  role: string | null;
  tagName: string;
  text: string;
  /** Judged on the raw text in the frame; which keyword matched is never reported (B5). */
  looksDestructive: boolean;
}

/**
 * Containers whose descendants are conservatively assumed to be pure
 * navigation controls, never data-mutating actions — a real-world nav
 * menu, tab strip, or tree view. Deliberately narrow: this is an allowlist
 * of CONTAINERS, not a general "anything clickable" heuristic.
 */
const SAFE_NAV_CONTAINER_SELECTOR =
  'nav, [role="navigation"], [role="tablist"], [role="menu"], [role="menubar"], [role="tree"]';

/**
 * Candidate item roles/tags inside a safe nav container — never a bare
 * `<button>`/`<input>` outside this allowlist, and never anything inside a
 * `<form>`. A bare `<li>` is only a layout wrapper unless it carries an
 * inline click handler; one with a navigation role matches by its role.
 */
const SAFE_NAV_ITEM_SELECTOR = [
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="treeitem"]',
  "a",
  "li[onclick]",
].join(", ");

/**
 * Whether `item` is, wraps, or sits inside an anchor whose URL
 * `collectDiscoverableLinks` returns. That link is visited by loading its
 * URL; proposing the same control for a click as well doubled every nav
 * item in safe mode's inventory (B1).
 */
function nestsDiscoverableLink(item: Element, doc: Document): boolean {
  const enclosing = closestComposed(item, "a[href]");
  if (enclosing && discoverableTarget(enclosing, doc)) return true;
  return querySelectorAllDeep(item, "a[href]").some(
    (a) => discoverableTarget(a, doc) !== null,
  );
}

const SUBMIT_LIKE_SELECTOR =
  'button[type="submit"], input[type="submit"], input[type="button"]';

/**
 * Items that change a setting rather than navigate. Measured: Infor LN's
 * theme and locale menus are `<a role="menuitemradio">` items ("Light",
 * "English") inside IDS shadow roots, and clicking one would change the
 * user's theme or language. The other roles are the remaining ARIA
 * toggle/selection roles, from the ARIA specification, not observed in the
 * exports.
 */
const SETTING_ITEM_SELECTOR =
  '[role="menuitemradio"], [role="menuitemcheckbox"], [role="switch"], [role="checkbox"], [role="radio"], [role="option"]';

const PATH_STEP = " > ";

/** The element's nth-of-type chain from the top of its own root (the document or a shadow root), with no depth cap: the first step is a direct child of that root. */
function buildDomPath(el: Element): string {
  const parts: string[] = [];
  for (
    let current: Element | null = el;
    current;
    current = current.parentElement
  ) {
    const tag = current.tagName.toLowerCase();
    let index = 1;
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (sibling.tagName === current.tagName) index++;
      sibling = sibling.previousElementSibling;
    }
    parts.unshift(`${tag}:nth-of-type(${index})`);
  }
  return parts.join(PATH_STEP);
}

/**
 * `buildDomPath` for the element and for each shadow host above it,
 * outermost first, joined with `SHADOW_BOUNDARY`: one hop per shadow host.
 * Each hop is anchored at the root its host (or the element) lives in;
 * `locateDomPath` walks them in order.
 */
export function buildComposedDomPath(el: Element): string {
  return [...shadowHostChain(el), el]
    .map((hop) => buildDomPath(hop))
    .join(SHADOW_BOUNDARY);
}

/** The ancestor `steps` levels above `el`, or null when the chain is shorter. */
function ancestorAt(el: Element, steps: number): Element | null {
  let current: Element | null = el;
  for (let i = 0; i < steps && current; i++) current = current.parentElement;
  return current;
}

/**
 * Elements in `scope` matching one hop whose chain starts at a direct child
 * of `scope`. `:scope >` cannot anchor on a Document or a ShadowRoot, and a
 * shadow root's own selector would otherwise match the same chain at any
 * depth, so the anchor is checked on each match.
 */
function anchoredMatches(scope: Document | ShadowRoot, hop: string): Element[] {
  const steps = hop.split(PATH_STEP).length - 1;
  return Array.from(scope.querySelectorAll(hop)).filter(
    (match) => ancestorAt(match, steps)?.parentNode === scope,
  );
}

export type DomPathLocation =
  | { element: Element }
  | { element: null; reason: "not-found" | "ambiguous" };

/**
 * The single element a `buildComposedDomPath` path points to, entering each
 * host's shadow root (closed roots too, through `shadowRootOf`). A hop that
 * matches no anchored element, or more than one, fails: a click never goes
 * to the first of several.
 */
export function locateDomPath(doc: Document, domPath: string): DomPathLocation {
  const hops = domPath.split(SHADOW_BOUNDARY);
  let scope: Document | ShadowRoot = doc;
  for (let i = 0; i < hops.length; i++) {
    let matches: Element[];
    try {
      matches = anchoredMatches(scope, hops[i]!);
    } catch {
      return { element: null, reason: "not-found" };
    }
    if (matches.length === 0) return { element: null, reason: "not-found" };
    if (matches.length > 1) return { element: null, reason: "ambiguous" };
    if (i === hops.length - 1) return { element: matches[0]! };
    const shadow = shadowRootOf(matches[0]!);
    if (!shadow) return { element: null, reason: "not-found" };
    scope = shadow;
  }
  return { element: null, reason: "not-found" };
}

/** `locateDomPath`'s element, or null. */
export function resolveDomPath(doc: Document, domPath: string): Element | null {
  return locateDomPath(doc, domPath).element;
}

/**
 * Read-only detection of safe-looking, non-anchor navigation controls
 * (menu items, tabs, tree nodes) inside a conservative container allowlist
 * — see the module doc comment for why `<a href>` alone misses these on a
 * menu-driven enterprise application. Excludes anything inside a `<form>`,
 * anything that looks like a submit/destructive control, settings toggles,
 * and anything not rendered (LN keeps its closed menus in the DOM).
 * Searches the composed tree: an item and its container may sit in
 * different shadow roots, joined by slot assignment, as in Infor's IDS
 * menus.
 */
/** The record `collectSafeNavigationCandidates` gives `item`, or null when it is not a candidate. Also what a click re-checks the element it resolved against. */
export function safeNavigationCandidateFor(
  item: Element,
  doc: Document,
  options: TargetIdOptions = {},
): SafeNavigationCandidate | null {
  if (
    !item.matches(SAFE_NAV_ITEM_SELECTOR) ||
    item.matches(SETTING_ITEM_SELECTOR) ||
    !closestComposed(item, SAFE_NAV_CONTAINER_SELECTOR) ||
    closestComposed(item, "form")
  ) {
    return null;
  }
  if (
    item.matches(SUBMIT_LIKE_SELECTOR) ||
    item.querySelector(SUBMIT_LIKE_SELECTOR)
  ) {
    return null;
  }
  if (!isRenderedInComposedTree(item)) return null;
  if (nestsDiscoverableLink(item, doc)) return null;
  const text = capturedText(item);
  if (!text) return null;

  return {
    domPath: buildComposedDomPath(item),
    targetId: computeTargetId(item, options.salt),
    role: item.getAttribute("role"),
    tagName: item.tagName.toLowerCase(),
    text,
    looksDestructive: hasDestructiveKeyword(
      composedText(item),
      item.getAttribute("aria-label"),
      item.getAttribute("class"),
      item.getAttribute("id"),
      item.getAttribute("title"),
    ),
  };
}

export function collectSafeNavigationCandidates(
  doc: Document,
  options: { maxCandidates?: number } & TargetIdOptions = {},
): SafeNavigationCandidate[] {
  const maxCandidates = options.maxCandidates ?? 100;
  const out: SafeNavigationCandidate[] = [];
  const seenPaths = new Set<string>();

  walkComposedTree(doc, (item) => {
    if (out.length >= maxCandidates) return false;
    const candidate = safeNavigationCandidateFor(item, doc, options);
    if (!candidate || seenPaths.has(candidate.domPath)) return true;
    seenPaths.add(candidate.domPath);
    out.push(candidate);
    return true;
  });

  return out;
}

/** Same defense-in-depth shape as `isSafeToDiscover`, for non-anchor candidates. */
export function isSafeNavigationCandidate(
  candidate: SafeNavigationCandidate,
): boolean {
  return !candidate.looksDestructive;
}

/**
 * The elements a person's click is taken to mean when DOM Config records a
 * path: the closest ancestor (across shadow boundaries) a click handler or
 * the platform treats as a control. Grid rows and cells are included: in
 * Infor-style shells a record opens by double-clicking one.
 */
const RECORDED_CONTROL_SELECTOR = [
  "a[href]",
  "button",
  "summary",
  'input[type="button"]',
  'input[type="submit"]',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="treeitem"]',
  '[role="row"]',
  '[role="gridcell"]',
  '[role="option"]',
  "tr",
  "td",
  "li",
  "[onclick]",
  "[tabindex]",
].join(", ");

/** One control a recorded click landed on, as DOM Config's path recorder keeps it. */
export interface RecordedControl {
  domPath: string;
  targetId: string;
  role: string | null;
  tagName: string;
  /** For the SE's step list only: never kept or exported. */
  label: string;
  looksDestructive: boolean;
  submitLike: boolean;
}

/**
 * The control a click event's composed path is taken to mean: the first
 * element on it that is a control (`RECORDED_CONTROL_SELECTOR`), else the
 * element clicked. Null when the click landed in no element (or in one the
 * caller excludes, such as the Agent's own UI).
 */
export function recordedTargetOf(
  path: readonly EventTarget[],
  exclude: (element: Element) => boolean = () => false,
): Element | null {
  const elements = path.filter(
    (node): node is Element =>
      typeof (node as Element).matches === "function" &&
      (node as Element).nodeType === 1,
  );
  if (elements.length === 0 || elements.some(exclude)) return null;
  return (
    elements.find((element) => element.matches(RECORDED_CONTROL_SELECTOR)) ??
    elements[0] ??
    null
  );
}

/**
 * What the path recorder keeps of a control, and whether a replay may
 * click it: never a destructive-looking control (the crawl's keyword list,
 * on the raw composed text, B5) and never a submit-like one.
 */
export function recordedControlFor(
  element: Element,
  options: TargetIdOptions = {},
): RecordedControl {
  return {
    domPath: buildComposedDomPath(element),
    targetId: computeTargetId(element, options.salt),
    role: element.getAttribute("role"),
    tagName: element.tagName.toLowerCase(),
    label: capturedText(element, 60),
    looksDestructive: hasDestructiveKeyword(
      composedText(element),
      element.getAttribute("aria-label"),
      element.getAttribute("class"),
      element.getAttribute("id"),
      element.getAttribute("title"),
    ),
    submitLike:
      element.matches(SUBMIT_LIKE_SELECTOR) ||
      element.querySelector(SUBMIT_LIKE_SELECTOR) !== null,
  };
}

/** Whether a replay may click a recorded control. */
export function isReplayableRecordedControl(control: RecordedControl): boolean {
  return !control.looksDestructive && !control.submitLike;
}
