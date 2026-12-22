/**
 * DOM snapshot and DOM Health responder, one per frame.
 *
 * Declared at document_start in every frame (see the manifest) and free of
 * React, so it registers as soon as its small chunk loads, and a frame
 * answers even when it has no <body>, never mounts UI, or is still parsing. The side panel can also
 * inject this file into a frame whose declared script never ran or belongs
 * to a previous extension instance (see frame-tree.ts in browser-runtime).
 */
import {
  armBehaviorProbe,
  type BehaviorProbeHandle,
  type CapturedElementSelections,
  captureReadinessFrame,
  closestComposed,
  collectDiscoverableLinks,
  collectDomHealthSnapshot,
  collectDomProfile,
  collectDomSnapshot,
  collectFrameOwners,
  collectRouteProbeFrameSignals,
  collectSafeNavigationCandidates,
  composedText,
  computeFrameStateSignature,
  discoverableLinkFor,
  frameOwnerOf,
  ignoredRootPolicy,
  isSafeNavigationCandidate,
  isSafeToDiscover,
  locateDomPath,
  READINESS_FRAME_LIMITS,
  readReadinessFrameFacts,
  replayElementRefs,
  replayReadinessFrame,
  type StoredElementTarget,
  safeNavigationCandidateFor,
  shadowRootOf,
  testStoredElement,
  toDomConfigSchema,
  toReadinessFrameConfigs,
} from "@apty/dom-snapshot";
import { handleDomVerifyMessage } from "./dom-verify-responder";
import { startCapture, stopCapture } from "./element-capture";
import {
  HISTORY_API_EVENT,
  HISTORY_SYNC_REQUEST_EVENT,
  type HistoryApiTotals,
  hasClickListener,
  parseHistoryTotals,
  SHADOW_ATTACHED_EVENT,
  ZERO_HISTORY_TOTALS,
} from "./page-events";

type SendResponse = (response: unknown) => void;

interface FrameResponderMarker {
  isAlive: () => boolean;
}

const MARKER_KEY = "__aptyFrameResponder";

let historyTotals: HistoryApiTotals = { ...ZERO_HISTORY_TOTALS };
/** The DOM Config behavior probe armed in this frame, if any. */
let domConfigProbe: BehaviorProbeHandle | null = null;
let listeningForHistoryApi = false;
/** Set once the page-world hooks announce themselves; false where they don't run (turned off, or the site excluded in Settings → Troubleshooting). */
let historyHooksSeen = false;

function historyApiCallCount(): number {
  return (
    historyTotals.pushState +
    historyTotals.replaceState +
    historyTotals.popstate +
    historyTotals.hashchange
  );
}

/**
 * Client-side routing evidence, counted in the page's world by the
 * MAIN-world hooks (`page-hooks.ts`): this isolated world has its own
 * `history` wrappers and cannot see the page's `pushState` calls itself
 * (re-audit finding N-3). The hooks announce running totals since the
 * document started; asking once on install picks up navigation that
 * happened while this script was still loading. Totals only ever grow, so
 * an out-of-order announcement never lowers them.
 */
function listenForHistoryApi(): void {
  if (listeningForHistoryApi) return;
  listeningForHistoryApi = true;
  window.addEventListener(HISTORY_API_EVENT, (event) => {
    const totals = parseHistoryTotals((event as CustomEvent).detail);
    if (!totals) return;
    historyHooksSeen = true;
    historyTotals = {
      pushState: Math.max(historyTotals.pushState, totals.pushState),
      replaceState: Math.max(historyTotals.replaceState, totals.replaceState),
      popstate: Math.max(historyTotals.popstate, totals.popstate),
      hashchange: Math.max(historyTotals.hashchange, totals.hashchange),
    };
  });
  window.dispatchEvent(new CustomEvent(HISTORY_SYNC_REQUEST_EVENT));
}

export interface RouteProbeRequest {
  origin: string;
  path: string;
  initiatorType: string;
  msAfterClick: number;
}

interface RouteProbeState {
  lastClickAt: number | null;
  firstRequest: RouteProbeRequest | null;
  observer: PerformanceObserver | null;
}

let routeProbe: RouteProbeState | null = null;

/** Resource timings that can mean "the screen changed": API calls and frame loads, not images or fonts. */
const PROBE_REQUEST_INITIATORS = new Set([
  "fetch",
  "xmlhttprequest",
  "iframe",
  "frame",
  "beacon",
]);

const PROBE_CLICK_TARGET =
  'a, button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="treeitem"], [role="option"], input, select, label, summary';

/** Keep the first API call or frame load that started after the last probe click. */
export function recordFirstRequest(entries: PerformanceEntryList): void {
  const probe = routeProbe;
  if (!probe || probe.lastClickAt === null || probe.firstRequest) return;
  for (const entry of entries as PerformanceResourceTiming[]) {
    if (entry.startTime < probe.lastClickAt) continue;
    if (!PROBE_REQUEST_INITIATORS.has(entry.initiatorType)) continue;
    try {
      const url = new URL(entry.name);
      probe.firstRequest = {
        origin: url.origin,
        path: url.pathname,
        initiatorType: entry.initiatorType,
        msAfterClick: Math.round(entry.startTime - probe.lastClickAt),
      };
      return;
    } catch {
      // A resource name that is not a URL carries no path to report.
    }
  }
}

/** Record a user click on `target` (the innermost element, inside any shadow root) and tell the probe which control it was. */
export function noteProbeClick(target: EventTarget | null, at: number): void {
  if (!routeProbe) return;
  routeProbe.lastClickAt = at;
  routeProbe.firstRequest = null;
  const control =
    target instanceof Element
      ? (closestComposed(target, PROBE_CLICK_TARGET) ?? target)
      : null;
  try {
    void chrome.runtime
      .sendMessage({
        request: "dom-health-probe-click",
        label: control ? composedText(control, 80) : "",
      })
      .catch(() => {});
  } catch {
    // The probe's listener may be gone (side panel closed); the click itself is unaffected.
  }
}

function onProbeClick(event: MouseEvent): void {
  if (!event.isTrusted) return;
  noteProbeClick(event.composedPath()[0] ?? null, performance.now());
}

/**
 * Start recording for the route probe: user clicks (trusted only, so the
 * audit's own `click()` calls never count) and the first API call or frame
 * load after each one, from the page's own resource timing. Reads timings
 * only; no request is intercepted and network capture stays off.
 */
function armRouteProbe(): { armed: true } {
  if (!routeProbe) {
    routeProbe = { lastClickAt: null, firstRequest: null, observer: null };
    document.addEventListener("click", onProbeClick, true);
    if (typeof PerformanceObserver === "function") {
      try {
        const observer = new PerformanceObserver((list) =>
          recordFirstRequest(list.getEntries()),
        );
        observer.observe({ type: "resource", buffered: false });
        routeProbe.observer = observer;
      } catch {
        routeProbe.observer = null;
      }
    }
  }
  return { armed: true };
}

function disarmRouteProbe(): { armed: false } {
  if (routeProbe) {
    document.removeEventListener("click", onProbeClick, true);
    routeProbe.observer?.disconnect();
    routeProbe = null;
  }
  return { armed: false };
}

/**
 * Called on `chrome.runtime` itself: taken off the object, Chrome's binding
 * throws "Illegal invocation", and every frame element came back without a
 * frame id, so no owner attribute ever reached the frame key.
 */
function frameIdOf(element: Element): number | null {
  const runtime = chrome.runtime as unknown as {
    getFrameId?: (target: Element) => number;
  };
  try {
    const id = runtime.getFrameId?.(element);
    return typeof id === "number" && id >= 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * Attributes of every `<iframe>` / `<frame>` this document owns, in
 * document order, each with the `frameId` it hosts when the browser can
 * say (`frameId` null otherwise) and its `src` resolved against this
 * document, so the service worker can join the rest (`frame-audit.ts`).
 */
export function frameOwnersWithIds(owners = collectFrameOwners(document)) {
  return owners.map(({ element, ...attributes }) => ({
    ...attributes,
    frameId: frameIdOf(element),
    resolvedSrc: resolveAgainstDocument(attributes.srcAttribute),
  }));
}

function resolveAgainstDocument(src: string | null): string | null {
  if (!src) return null;
  try {
    return new URL(src, document.baseURI).href;
  } catch {
    return null;
  }
}

/**
 * How this frame sees itself: its `window.name` (which a parent's frame
 * `name` sets, cross-origin included), and, when the parent is
 * same-origin, its own frame element's attributes. Lets the service worker
 * join a frame to its owner where `chrome.runtime.getFrameId` is missing.
 */
export function describeFrameSelf(ignoredRoots: string[] = []) {
  let owner: Omit<ReturnType<typeof frameOwnerOf>, "element"> | null = null;
  try {
    const element = window.frameElement;
    if (element?.tagName === "IFRAME" || element?.tagName === "FRAME") {
      const { element: _element, ...attributes } = frameOwnerOf(
        element as HTMLIFrameElement,
        ignoredRootPolicy(ignoredRoots),
      );
      owner = attributes;
    }
  } catch {
    owner = null;
  }
  return { windowName: window.name || null, owner };
}

/** One probe step for this frame: what identifies the screen, plus each child frame's owner attributes mapped to its `frameId`. */
/** `value` when it is a finite positive number, else undefined (the collector's default applies). */
function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/** The listed finite, non-negative numbers of `value`; anything else is dropped. */
function numberFields<K extends string>(
  value: unknown,
  keys: readonly K[],
): Partial<Record<K, number>> {
  if (!value || typeof value !== "object") return {};
  const out: Partial<Record<K, number>> = {};
  for (const key of keys) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[key] = v;
  }
  return out;
}

export function captureRouteProbeFrame() {
  const { owners, ...signals } = collectRouteProbeFrameSignals(document);
  return {
    ...signals,
    owners: frameOwnersWithIds(owners),
    historyApiCallCount: historyApiCallCount(),
    pushStateCount: historyTotals.pushState,
    historyHooksSeen,
    firstRequest: routeProbe?.firstRequest ?? null,
    armed: routeProbe !== null,
  };
}

/** Every shadow root (open or closed) under `root`, including nested ones. */
export function collectShadowRoots(root: ParentNode): ShadowRoot[] {
  const found: ShadowRoot[] = [];
  const visit = (node: ParentNode) => {
    for (const element of Array.from(node.querySelectorAll("*"))) {
      const shadow = shadowRootOf(element);
      if (shadow) {
        found.push(shadow);
        visit(shadow);
      }
    }
  };
  visit(root);
  return found;
}

/**
 * Resolves once the DOM, including every shadow tree, has been quiet for
 * `quietMs`, or `timeoutMs` has elapsed, whichever comes first.
 */
export function waitForDomToStabilize(
  quietMs: number,
  timeoutMs: number,
): Promise<{ settled: boolean; elapsedMs: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let resolved = false;
    let quietTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (settled: boolean) => {
      if (resolved) return;
      resolved = true;
      observer.disconnect();
      window.removeEventListener(SHADOW_ATTACHED_EVENT, onShadowAttached);
      if (quietTimer) clearTimeout(quietTimer);
      clearTimeout(timeoutTimer);
      resolve({ settled, elapsedMs: Date.now() - start });
    };

    const options: MutationObserverInit = {
      childList: true,
      subtree: true,
      attributes: true,
    };
    const target = document.body ?? document.documentElement;
    const observed = new WeakSet<Node>();
    const observeNewRoots = () => {
      if (!target) return;
      for (const shadow of collectShadowRoots(target)) {
        if (observed.has(shadow)) continue;
        observed.add(shadow);
        observer.observe(shadow, options);
      }
    };
    const activity = () => {
      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = setTimeout(() => finish(true), quietMs);
    };
    // Roots attached after the wait began are observed too (re-audit
    // finding N-5): an added subtree may bring hosts with roots, and the
    // MAIN-world hooks announce every later `attachShadow`.
    const observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          Array.from(record.addedNodes).some(
            (node) => node.nodeType === Node.ELEMENT_NODE,
          ),
        )
      ) {
        observeNewRoots();
      }
      activity();
    });
    const onShadowAttached = () => {
      observeNewRoots();
      activity();
    };
    window.addEventListener(SHADOW_ATTACHED_EVENT, onShadowAttached);

    if (target) {
      observer.observe(target, options);
      observeNewRoots();
    }
    quietTimer = setTimeout(() => finish(true), quietMs);
    const timeoutTimer = setTimeout(() => finish(false), timeoutMs);
  });
}

function isLoaded(): boolean {
  return document.readyState === "complete";
}

/**
 * `waitForDomToStabilize`, or — with `onlyWhileLoading` — return at once
 * when this document has already loaded, and otherwise wait for it to load
 * and then go quiet (for a few quiet windows at most). Used for child
 * frames, so a loaded embed that never goes quiet does not hold up the
 * audit.
 */
export async function waitForFrameToSettle(
  quietMs: number,
  timeoutMs: number,
  onlyWhileLoading: boolean,
): Promise<{ settled: boolean; elapsedMs: number }> {
  if (!onlyWhileLoading) return waitForDomToStabilize(quietMs, timeoutMs);
  if (isLoaded()) {
    return { settled: true, elapsedMs: 0 };
  }
  const start = Date.now();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    window.addEventListener(
      "load",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
  const loadedAfter = Date.now() - start;
  // Once loaded, a frame that keeps changing gets a few quiet windows only.
  const quiet = await waitForDomToStabilize(
    quietMs,
    Math.max(0, Math.min(timeoutMs - loadedAfter, quietMs * 3)),
  );
  return {
    settled: quiet.settled && isLoaded(),
    elapsedMs: loadedAfter + quiet.elapsedMs,
  };
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function respondAsync(
  sendResponse: SendResponse,
  fallbackError: string,
  work: () => Promise<unknown> | unknown,
): true {
  Promise.resolve()
    .then(work)
    .then(
      (data) => sendResponse({ success: true, data }),
      (error) =>
        sendResponse({
          success: false,
          error: errorMessage(error, fallbackError),
        }),
    );
  return true;
}

/** The user's extra ignored-root entries from a request; anything that is not a list of strings counts as none. */
function settingsEntries(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

const MAX_STORED_SELECTOR_CHARS = 4000;
const MAX_STORED_SHADOW_HOSTS = 20;

/** A stored selector from a check pack, or null when the message does not carry a well-formed one. */
function storedElementTarget(value: unknown): StoredElementTarget | null {
  const target = value as Partial<StoredElementTarget> | null;
  if (
    !target ||
    (target.language !== "css" && target.language !== "xpath") ||
    typeof target.selector !== "string" ||
    target.selector.length === 0 ||
    target.selector.length > MAX_STORED_SELECTOR_CHARS
  ) {
    return null;
  }
  const shadowRoots = settingsEntries(target.shadowRoots);
  if (shadowRoots.length > MAX_STORED_SHADOW_HOSTS) return null;
  const framePath =
    target.framePath === undefined
      ? undefined
      : settingsEntries(target.framePath);
  if (framePath && framePath.length > MAX_STORED_SHADOW_HOSTS) return null;
  const capture = captureRequest(target.capture);
  const ancestors = ancestorAsk(target.ancestors);
  return {
    language: target.language,
    selector: target.selector,
    shadowRoots,
    ...(framePath ? { framePath } : {}),
    ...(capture ? { capture } : {}),
    ...(ancestors ? { ancestors } : {}),
  };
}

const MAX_ANCESTOR_ATTRIBUTES = 50;
const MAX_ATTRIBUTE_NAME = 200;

/** ADM5-03's ask: the attribute names the Ignore DOM events conditions read; null when malformed. */
function ancestorAsk(value: unknown): StoredElementTarget["ancestors"] | null {
  const ask = value as { attributes?: unknown; names?: unknown } | null;
  if (!ask || !Array.isArray(ask.attributes)) return null;
  const attributes = ask.attributes.filter(
    (name): name is string =>
      typeof name === "string" &&
      name.length > 0 &&
      name.length <= MAX_ATTRIBUTE_NAME,
  );
  if (
    attributes.length !== ask.attributes.length ||
    attributes.length > MAX_ANCESTOR_ATTRIBUTES
  ) {
    return null;
  }
  return { attributes, ...(ask.names === true ? { names: true } : {}) };
}

/** A check pack's ask to read what Studio's picker makes of the element; null when malformed. */
function captureRequest(value: unknown): StoredElementTarget["capture"] | null {
  const request = value as
    | { schema?: unknown; inputOnly?: unknown; stored?: unknown }
    | null
    | undefined;
  const schema = toDomConfigSchema(request?.schema);
  if (!schema) return null;
  const stored =
    typeof request?.stored === "string" &&
    request.stored.length <= MAX_STORED_SELECTOR_CHARS
      ? request.stored
      : undefined;
  return {
    schema,
    ...(request?.inputOnly === true ? { inputOnly: true } : {}),
    ...(stored !== undefined ? { stored } : {}),
  };
}

interface ClickRequest {
  domPath?: unknown;
  targetId?: unknown;
  salt?: unknown;
}

type ClickOutcome = { clicked: true } | { clicked: false; reason: string };

/**
 * Resolve the path to exactly one element (hop by hop, across shadow
 * boundaries), recompute its record on that element, and click only when it
 * still verifies and is the same control (`targetId`) discovery saw (B2).
 */
function clickVerified<R extends { targetId: string }>(
  request: ClickRequest,
  what: string,
  recordFor: (element: Element, salt: string) => R | null,
  isSafe: (record: R) => boolean,
  unsafeReason: string,
): ClickOutcome {
  const path = typeof request.domPath === "string" ? request.domPath : "";
  const salt = typeof request.salt === "string" ? request.salt : "";
  if (!path || typeof request.targetId !== "string") {
    return {
      clicked: false,
      reason: `No ${what} path and identity were given.`,
    };
  }
  const located = locateDomPath(document, path);
  if (!located.element) {
    return {
      clicked: false,
      reason:
        located.reason === "ambiguous"
          ? `The ${what} path matches more than one element, so none is clicked.`
          : `This ${what} could no longer be found.`,
    };
  }
  const record = recordFor(located.element, salt);
  if (!record || !isSafe(record)) {
    return { clicked: false, reason: unsafeReason };
  }
  if (record.targetId !== request.targetId) {
    return {
      clicked: false,
      reason: `The element at this path is a different control than the ${what} discovered.`,
    };
  }
  (located.element as HTMLElement).click();
  return { clicked: true };
}

export function clickSafeNavigationCandidate(request: ClickRequest) {
  return clickVerified(
    request,
    "control",
    (element, salt) => safeNavigationCandidateFor(element, document, { salt }),
    isSafeNavigationCandidate,
    "This control no longer verifies as a safe navigation candidate.",
  );
}

/**
 * Click a link the audit discovered, to reach its page by in-app
 * navigation when loading its URL directly does not reproduce the page.
 * Re-verified first on the resolved anchor, exactly as
 * `collectDiscoverableLinks` filtered it: same-origin and not
 * destructive-looking.
 */
export function clickDiscoveredLink(request: ClickRequest) {
  return clickVerified(
    request,
    "link",
    (element, salt) => discoverableLinkFor(element, document, { salt }),
    isSafeToDiscover,
    "This link no longer verifies as a safe same-origin link.",
  );
}

const MAX_STORED_SELECTIONS = READINESS_FRAME_LIMITS.maxElements;

/** The salt and frame key every DOM Readiness message must carry; null when either is missing. */
function readinessContext(
  message: Record<string, unknown>,
): { salt: string; frameKey: string; ignoredRoots: string[] } | null {
  if (typeof message.salt !== "string" || typeof message.frameKey !== "string")
    return null;
  return {
    salt: message.salt,
    frameKey: message.frameKey,
    ignoredRoots: settingsEntries(message.ignoredRoots),
  };
}

function isStoredSelection(value: unknown): value is CapturedElementSelections {
  const stored = value as Partial<CapturedElementSelections> | null;
  if (
    !stored ||
    typeof stored.key !== "string" ||
    typeof stored.ordinal !== "number" ||
    !stored.byConfig ||
    typeof stored.byConfig !== "object"
  ) {
    return false;
  }
  return Object.values(stored.byConfig).every(
    (selection) =>
      typeof selection?.selector === "string" &&
      selection.selector.length <= MAX_STORED_SELECTOR_CHARS &&
      typeof selection.shape === "object" &&
      selection.shape !== null &&
      (selection.hostChain === undefined ||
        (Array.isArray(selection.hostChain) &&
          selection.hostChain.length <= MAX_STORED_SHADOW_HOSTS &&
          selection.hostChain.every((h) => typeof h === "string"))),
  );
}

/** DR1 S4: R0 in this frame under each config the message carries (compiled here, F3). */
export function verifyCapture(message: Record<string, unknown>) {
  const context = readinessContext(message);
  if (!context) throw new Error("A salt and a frame key are required.");
  return captureReadinessFrame(
    document,
    toReadinessFrameConfigs(message.configs),
    {
      ...context,
      maxElements: positiveNumber(message.maxElements),
      clickListenerProbe: hasClickListener,
    },
  );
}

/** DR1 S4: a later run in this frame: replay the selections R0 stored. */
export function verifyReplay(message: Record<string, unknown>) {
  const context = readinessContext(message);
  if (!context) throw new Error("A salt and a frame key are required.");
  const stored = Array.isArray(message.stored)
    ? message.stored.slice(0, MAX_STORED_SELECTIONS).filter(isStoredSelection)
    : [];
  return replayReadinessFrame(document, stored, {
    ...context,
    clickListenerProbe: hasClickListener,
  });
}

/** DR1 S4: freshness, CSP meta, canvases and bounded hit tests of this frame. */
export function readinessFrameFacts(message: Record<string, unknown>) {
  const context = readinessContext(message);
  if (!context) throw new Error("A salt and a frame key are required.");
  return readReadinessFrameFacts(document, {
    ...context,
    maxHitTests: positiveNumber(message.maxHitTests),
    clickListenerProbe: hasClickListener,
  });
}

/**
 * Handle one message addressed to this frame. Returns true when it will
 * answer (asynchronously), false when the message is not for this
 * responder.
 */
export function handleFrameMessage(
  message: any,
  sendResponse: SendResponse,
): boolean {
  if (
    message?.type === "apty:collect-dom-snapshot" ||
    message?.request === "collect-dom-snapshot"
  ) {
    return respondAsync(sendResponse, "Failed to collect DOM snapshot", () =>
      collectDomSnapshot(document, message.options),
    );
  }

  switch (message?.request) {
    case "start-capture":
    case "stop-capture":
      try {
        if (message.request === "start-capture") startCapture();
        else stopCapture();
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({
          success: false,
          error: errorMessage(error, String(error)),
        });
      }
      return true;
    case "dom-health-ping":
      sendResponse({ success: true, data: { pong: true } });
      return true;
    case "collect-dom-health-frame-bundle":
      return respondAsync(
        sendResponse,
        "Failed to collect a DOM Health frame bundle",
        async () => {
          const ignoredRoots = settingsEntries(message.ignoredRoots);
          const snapshot = await collectDomHealthSnapshot(document, {
            freshAudit: (message.sequenceIndex ?? 0) === 0,
            ...(message.selectionProfile === "apty-default" ||
            message.selectionProfile === "assumed-configured"
              ? { selectionProfile: message.selectionProfile }
              : {}),
            maxInteractiveElements:
              typeof message.maxInteractiveElements === "number"
                ? message.maxInteractiveElements
                : undefined,
            frameContext: message.frameContext ?? null,
            ignoredRoots,
            timeBudgetMs: positiveNumber(message.timeBudgetMs),
            virtualizationThresholds: numberFields(
              message.virtualizationThresholds,
              ["spacerMinPx", "scrollHeightRatio", "scrollHeightExcessPx"],
            ),
          });
          return {
            snapshot,
            stateSignature: computeFrameStateSignature(document, {
              ignoredRoots,
            }),
          };
        },
      );
    case "collect-dom-health-links":
      return respondAsync(
        sendResponse,
        "Failed to collect discoverable links",
        () =>
          collectDiscoverableLinks(document, {
            salt: typeof message.salt === "string" ? message.salt : "",
          }),
      );
    case "collect-dom-health-safe-navigation-candidates":
      return respondAsync(
        sendResponse,
        "Failed to collect safe navigation candidates",
        () =>
          collectSafeNavigationCandidates(document, {
            salt: typeof message.salt === "string" ? message.salt : "",
          }),
      );
    case "click-safe-navigation-candidate":
      return respondAsync(
        sendResponse,
        "Failed to click this navigation candidate",
        () => clickSafeNavigationCandidate(message),
      );
    case "click-dom-health-link":
      return respondAsync(sendResponse, "Failed to click this link", () =>
        clickDiscoveredLink(message),
      );
    case "wait-for-dom-stable":
      return respondAsync(sendResponse, "Failed to wait for the DOM", () =>
        waitForFrameToSettle(
          typeof message.quietMs === "number" ? message.quietMs : 400,
          typeof message.timeoutMs === "number" ? message.timeoutMs : 8000,
          message.onlyWhileLoading === true,
        ),
      );
    case "get-dom-health-navigation-model":
      sendResponse({
        success: true,
        data: {
          usesHistoryApiRouting: historyApiCallCount() > 0,
          historyApiCallCount: historyApiCallCount(),
          pushStateCount: historyTotals.pushState,
          historyHooksSeen,
        },
      });
      return true;
    case "replay-dom-health-element-paths":
      return respondAsync(
        sendResponse,
        "Failed to replay stored element paths",
        () =>
          replayElementRefs(
            document,
            Array.isArray(message.samples) ? message.samples : [],
          ),
      );
    case "test-apty-element":
      return respondAsync(
        sendResponse,
        "Failed to test the stored selector",
        () => {
          const target = storedElementTarget(message.target);
          if (!target) throw new Error("No stored selector to test.");
          return testStoredElement(document, target);
        },
      );
    case "describe-dom-health-frame-self":
      return respondAsync(sendResponse, "Failed to describe this frame", () =>
        describeFrameSelf(settingsEntries(message.ignoredRoots)),
      );
    case "collect-dom-health-frame-owners":
      return respondAsync(
        sendResponse,
        "Failed to read this document's frame elements",
        () =>
          frameOwnersWithIds(
            collectFrameOwners(
              document,
              ignoredRootPolicy(settingsEntries(message.ignoredRoots)),
            ),
          ),
      );
    case "dom-verify-capture":
      return respondAsync(sendResponse, "Failed to capture selections", () =>
        verifyCapture(message),
      );
    case "dom-verify-replay":
      return respondAsync(sendResponse, "Failed to replay selections", () =>
        verifyReplay(message),
      );
    case "dom-readiness-frame-facts":
      return respondAsync(
        sendResponse,
        "Failed to read DOM Readiness frame facts",
        () => readinessFrameFacts(message),
      );
    case "dom-health-probe-arm":
      sendResponse({ success: true, data: armRouteProbe() });
      return true;
    case "dom-health-probe-disarm":
      sendResponse({ success: true, data: disarmRouteProbe() });
      return true;
    case "dom-health-probe-capture":
      return respondAsync(
        sendResponse,
        "Failed to capture route probe signals",
        captureRouteProbeFrame,
      );
    case "collect-dom-profile":
      return respondAsync(sendResponse, "Failed to collect a DOM profile", () =>
        collectDomProfile(document, {
          ignoredRoots: settingsEntries(message.ignoredRoots),
          timeBudgetMs: positiveNumber(message.timeBudgetMs),
          frameIdOf,
        }),
      );
    case "dom-config-probe-arm":
      domConfigProbe?.disarm();
      domConfigProbe = armBehaviorProbe(document, {
        windowMs: positiveNumber(message.windowMs),
        ignoredRoots: settingsEntries(message.ignoredRoots),
      });
      sendResponse({ success: true, data: { armed: true } });
      return true;
    case "dom-config-probe-capture":
      if (!domConfigProbe) {
        sendResponse({
          success: false,
          error: "The behavior probe is not armed in this frame.",
        });
        return true;
      }
      return respondAsync(
        sendResponse,
        "Failed to capture the behavior probe",
        () => domConfigProbe!.capture(),
      );
    case "dom-config-probe-disarm":
      domConfigProbe?.disarm();
      domConfigProbe = null;
      sendResponse({ success: true, data: { armed: false } });
      return true;
    default:
      return handleDomVerifyMessage(message, sendResponse);
  }
}

function runtimeAliveCheck(runtime: typeof chrome.runtime): () => boolean {
  return () => {
    try {
      return chrome.runtime === runtime && Boolean(runtime.id);
    } catch {
      return false;
    }
  };
}

/**
 * Install once per live extension instance. A marker left by a previous
 * instance (after an extension reload) is bound to a dead runtime, so a
 * fresh responder replaces it.
 */
export function installFrameResponder(): boolean {
  const scope = globalThis as unknown as Record<string, FrameResponderMarker>;
  if (scope[MARKER_KEY]?.isAlive()) return false;
  if (!chrome.runtime?.onMessage) return false;

  listenForHistoryApi();
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) =>
    handleFrameMessage(message, sendResponse),
  );
  scope[MARKER_KEY] = { isAlive: runtimeAliveCheck(chrome.runtime) };
  return true;
}

installFrameResponder();
