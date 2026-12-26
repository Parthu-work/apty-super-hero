/**
 * What the 4.x check groups read from the customer's tab (SE flow WP10),
 * as the 4.x player reads it (apty-assist `player3.0/src/` at `bbb4cbc`):
 * the player's own storage keys, the page language, whether app-data's
 * base tag exists, and each CSS or XPath step element with the player's
 * nine-point hit test. Runs no page code. Serialised on its own by
 * `chrome.scripting`, so it may use nothing from this module.
 */

import type { SelectorRef } from "@apty/agent-core";
import {
  type FrameRead4x,
  type FrameStep4x,
  frameElements4xOnTab,
  type IgnoreChain4x,
} from "./frame-elements-4x.js";
import { crossOriginFramesOnTab } from "./frame-urls.js";
import {
  type CspAllows,
  type PageCsp,
  pageCspAllows,
  pageCspBlocksEval,
  pageCspOf,
} from "./page-csp.js";
import {
  type PlayerOnPage,
  playerConfigOf,
  playersOf,
} from "./page-players.js";
import { type ScriptLookups, scriptLookupsOnTab } from "./script-lookups.js";
import {
  type ShadowRead4x,
  type ShadowStep4x,
  shadowElements4xOnTab,
} from "./shadow-4x.js";
import { tabAptyPage } from "./tab-page.js";
import {
  type WorldReadRequest,
  type WorldReads,
  worldReadsOnTab,
} from "./world-reads.js";

export interface Page4xRequest {
  baseTag?: string;
  /** stepId → CSS (type 3) or XPath (type 4) selector, and the frame it is looked for in. */
  steps: FrameStep4x[];
  /** SCR-08: the scripts' element lookups, counted on the top frame. */
  lookups?: SelectorRef[];
  /** SCR-09: the window paths, storage keys and segment variables to look for. */
  worldReads?: WorldReadRequest;
  /** F4-89/F4-90: the top page's picked steps that name shadow hosts, and its CSS steps. */
  shadowSteps?: ShadowStep4x[];
  /** ADM4-03: also read each found element's ignore chain. */
  ignoreChain?: true;
}

export interface Page4xRead {
  url: string;
  /** The parts of the address that changed since the document loaded (its navigation entry); absent when unknown. */
  routeMoved?: ("path" | "search" | "hash")[];
  htmlLang?: string;
  browserLanguage?: string;
  storedLocale: string | null;
  persistentFractions: string | null;
  sessionFractions: string | null;
  baseTagPresent?: boolean;
  elements: Record<string, "present" | "not_visible" | "absent" | "unknown">;
  /** ADM4-03: each found element's ignore chain, by step ID. */
  chains?: Record<string, IgnoreChain4x>;
  /** The same lookups in each child frame; absent when the frame tree was not read. */
  frames?: FrameRead4x[];
  /** F4-89/F4-90: each shadow step's lookup, by step ID. */
  shadow?: Record<string, ShadowRead4x>;
  storageBlocked?: boolean;
  /**
   * `<letznav-app-player>` (`index.tsx:167-179`): absent, rendered, or an
   * isolation build's, told by its `about:blank` script frame
   * `#letznav-frame-script` (inject/elements.ts:31-53): the player's
   * `letznav-isolated-player` class is overwritten at once (`index.tsx:174,178`, A-20).
   */
  playerRoot?: "none" | "rendered" | "isolated";
  /** The 4.x Client's `window.var.js` loaded. */
  windowVarJs?: boolean;
  /**
   * The page's CSP blocks both `unsafe-eval` and inline scripts: from the
   * document's response header (the service worker's `webRequest` read) and
   * its `<meta>` policy; absent with neither (AUDIT-CORRECTIONS B3).
   */
  cspBlocksEval?: boolean;
  /** The `<meta>` policy text, read in the page and combined with the header outside it. */
  cspMeta?: string;
  /** What the page CSP allows (SCR-12); empty when no policy is known. */
  cspAllows?: CspAllows;
  /** The page's CSP policies (LD4-CSP-01); absent when none was read. */
  csp?: PageCsp;
  /** The 4.x player's mode, from the page probe. */
  mode?: "extension" | "injected";
  /** SCR-11: the keys of the injected player's segment-script result. */
  segmentData?: SegmentDataKeys;
  /** SCR-08: each script element lookup's count and visibility. */
  lookups?: ScriptLookups;
  /** SCR-09: each read's presence. */
  worldReads?: WorldReads;
  /** D-18: `navigator.userAgent` names Firefox. */
  firefox?: boolean;
  /** D-20: the Client's config says self-hosted (`isSelfHosted`). */
  selfHosted?: boolean;
  /** ADM4-01: the page's cross-origin frames, origin and path. */
  frameUrls?: string[];
  /**
   * DV4-01: the elements of the top page the player itself marked, as
   * `tooltip-<id>`, `launcher-<id>`, `validation-<id>` or `step-<id>`.
   */
  markers?: string[];
  /** COEX4-01: the players on the page. */
  players?: PlayerOnPage[];
  /** ADM4-02: the app-urls the page's config carries, which the player matches before app-urls.json. */
  embeddedAppUrls?: unknown;
  embeddedAppUrlsCut?: true;
  /** D-24, D-25: `#letznav-script`'s attributes. */
  snippet?: SnippetAttributes;
  /** D-23: `localStorage.apty_config.validTill` (inject/config.ts:29-34,113-121@bbb4cbc); null when there is none. */
  configValidTill?: string | null;
  /** A4-08: the numeric ids in sessionStorage `apty-user-session-data`.announcements; absent when unreadable. */
  dismissedAnnouncements?: string[];
}

/** D-24, D-25: the injected snippet's own attributes, as text (null when absent). */
export interface SnippetAttributes {
  selfHosted: string | null;
  regExpUrl: string | null;
  clientVersion: string | null;
}

export type SegmentDataKeys =
  | { state: "absent" }
  | { state: "unreadable" }
  | { state: "keys"; keys: string[] };

/**
 * SCR-11/4x: the keys of `window.__APTY_ADVANCED_JS_DATA__`, where the
 * injected 4.x player keeps the segment script's result
 * (common-store-utils.ts:56-63@bbb4cbc). MAIN world; keys only, never
 * values; a getter is not called. Serialised on its own by
 * `chrome.scripting`.
 * @internal
 */
export function segmentDataKeysInPage(): SegmentDataKeys {
  const own = Object.getOwnPropertyDescriptor(
    window,
    "__APTY_ADVANCED_JS_DATA__",
  );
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

/** @internal */
export function readPage4xInPage(request: Page4xRequest): Page4xRead {
  const MAX = 200_000;
  const get = (store: () => Storage, key: string, old?: string) => {
    const value = store().getItem(key) ?? (old ? store().getItem(old) : null);
    return value === null ? null : value.slice(0, MAX);
  };
  let storedLocale: string | null = null;
  let persistentFractions: string | null = null;
  let sessionFractions: string | null = null;
  let storageBlocked = false;
  try {
    // storage.effects.ts:41-72,330-340: the prefixes, with the old ones as fallback.
    storedLocale = get(
      () => localStorage,
      "apty_player_local_storage_locale",
      "letznav_player_local_storage_locale",
    );
    persistentFractions = get(
      () => localStorage,
      "apty_player_local_storage_persistent_fractions",
      "letznav_player_local_storage_persistent_fractions",
    );
    sessionFractions = get(
      () => sessionStorage,
      "apty_player_session_storage_persistent_fractions",
      "letznav_player_session_storage_persistent_fractions",
    );
  } catch {
    storageBlocked = true;
  }
  // A4-08: the top window's session data, read as the player does
  // (announcement.helpers.ts:191-194, localstorage.helper.ts:13-15@bbb4cbc);
  // its indexOf matches the numeric ids only. Only the ids leave the page.
  let dismissedAnnouncements: string[] | undefined;
  try {
    const raw = sessionStorage.getItem("apty-user-session-data");
    const data = raw ? (JSON.parse(raw.slice(0, MAX)) as unknown) : null;
    const ids =
      data && typeof data === "object"
        ? (data as { announcements?: unknown }).announcements
        : undefined;
    dismissedAnnouncements = Array.isArray(ids)
      ? ids
          .filter((id): id is number => typeof id === "number")
          .slice(0, 500)
          .map(String)
      : [];
  } catch {
    dismissedAnnouncements = undefined;
  }
  // Only the time stamp: the cached flags and paths stay in the page.
  let configValidTill: string | null | undefined;
  try {
    const raw = localStorage.getItem("apty_config");
    const cached = raw ? (JSON.parse(raw.slice(0, MAX)) as unknown) : null;
    const till =
      cached && typeof cached === "object"
        ? (cached as { validTill?: unknown }).validTill
        : undefined;
    configValidTill = typeof till === "string" ? till.slice(0, 64) : null;
  } catch {
    configValidTill = undefined;
  }
  const snippetScript = document.getElementById("letznav-script");
  const attr = (name: string) =>
    snippetScript?.getAttribute(name)?.slice(0, 64) ?? null;
  const elementOf = (type: 3 | 4, selector: string): Element | null => {
    if (type === 3) return document.querySelector(selector);
    return document.evaluate(
      selector,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null,
    ).singleNodeValue as Element | null;
  };
  // element-identification.utils.ts:99-188: a non-zero rect is found; six of
  // nine points that hit the element make it Present, else NotVisible.
  const stateOf = (el: Element | null): Page4xRead["elements"][string] => {
    if (!el) return "absent";
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return "absent";
    let hits = 0;
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const at = document.elementFromPoint(
          rect.left + rect.width * fx,
          rect.top + rect.height * fy,
        );
        if (at && (at === el || el.contains(at))) hits++;
      }
    }
    return hits >= 6 ? "present" : "not_visible";
  };
  // ADM4-03 on the target: the element and those above it within its root,
  // as the 4.x player's Ignore DOM events test reads each change's target
  // (dom-tracking.service.ts:55-71). A shadow root ends the walk: a change
  // made directly in it has no class, id or tag.
  const chainOf = (el: Element | null): IgnoreChain4x | undefined => {
    if (!el) return undefined;
    const chain: IgnoreChain4x["elements"] = [];
    let cut = false;
    let at: Element | null = el;
    while (at && chain.length < 200) {
      const className = (at as HTMLElement).className;
      const cls = typeof className === "string" ? className : "";
      if (cls.length > 2000 || at.id.length > 2000) cut = true;
      chain.push({
        tag: at.tagName.toLowerCase(),
        id: at.id.slice(0, 2000),
        className: cls.slice(0, 2000),
      });
      at = at.parentElement;
    }
    if (at) cut = true;
    return cut ? { elements: chain, cut: true } : { elements: chain };
  };
  // Step IDs are Apty content's: no prototype, so any ID is an own key.
  const elements: Page4xRead["elements"] = Object.create(null);
  const chains: Record<string, IgnoreChain4x> = Object.create(null);
  for (const step of request.steps.slice(0, 200)) {
    try {
      const el = elementOf(step.type, step.selector.slice(0, 2048));
      elements[step.id] = stateOf(el);
      const chain = request.ignoreChain ? chainOf(el) : undefined;
      if (chain) chains[step.id] = chain;
    } catch {
      elements[step.id] = "unknown";
    }
  }
  // Names only: the attributes' values repeat the ids.
  let markers: string[] | undefined;
  try {
    const marked = document.evaluate(
      "//@*[starts-with(name(), 'data-apty-')]",
      document,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null,
    );
    const found = new Set<string>();
    for (let i = 0; i < marked.snapshotLength && found.size < 500; i++) {
      const at = marked.snapshotItem(i) as Attr;
      const tool = /^data-apty-(tooltip|launcher|validation)-(\d{1,15})$/.exec(
        at.name,
      );
      const step =
        at.name === "data-apty-workflow-step-id"
          ? /^(\d{1,15})-/.exec(at.value)
          : null;
      if (tool) found.add(`${tool[1]}-${tool[2]}`);
      if (step) found.add(`step-${step[1]}`);
    }
    markers = [...found];
  } catch {
    markers = undefined;
  }
  const root = document.querySelector("letznav-app-player");
  const urls = [
    ...performance.getEntriesByType("resource").map((e) => e.name),
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (el) => el.getAttribute("src") ?? "",
    ),
  ];
  const cspMeta = Array.from(
    document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]'),
    (m) => m.getAttribute("content") ?? "",
  ).join(";");
  const scriptDirective = (() => {
    const parts = cspMeta.split(";").map((d) => d.trim().toLowerCase());
    return (
      parts.find((d) => d.startsWith("script-src ")) ??
      parts.find((d) => d.startsWith("default-src "))
    );
  })();
  const inlineAllowed =
    scriptDirective !== undefined &&
    scriptDirective.includes("'unsafe-inline'") &&
    !/'nonce-|'sha(256|384|512)-|'strict-dynamic'/.test(scriptDirective);
  const lang = document.documentElement.getAttribute("lang");
  let routeMoved: ("path" | "search" | "hash")[] | undefined;
  try {
    const entry = performance.getEntriesByType("navigation")[0];
    const loaded = entry?.name ? new URL(entry.name) : undefined;
    const now = new URL(location.href);
    if (loaded && loaded.origin === now.origin) {
      routeMoved = [];
      if (loaded.pathname !== now.pathname) routeMoved.push("path");
      if (loaded.search !== now.search) routeMoved.push("search");
      if (loaded.hash !== now.hash) routeMoved.push("hash");
    }
  } catch {
    routeMoved = undefined;
  }
  return {
    url: location.href.slice(0, 4096),
    ...(routeMoved ? { routeMoved } : {}),
    ...(lang ? { htmlLang: lang.slice(0, 32) } : {}),
    ...(navigator.language
      ? { browserLanguage: navigator.language.slice(0, 32) }
      : {}),
    storedLocale,
    persistentFractions,
    sessionFractions,
    ...(dismissedAnnouncements ? { dismissedAnnouncements } : {}),
    ...(request.baseTag
      ? {
          baseTagPresent:
            document.getElementsByTagName(request.baseTag.slice(0, 64))[0] !==
            undefined,
        }
      : {}),
    elements,
    ...(markers ? { markers } : {}),
    ...(request.ignoreChain ? { chains } : {}),
    ...(storageBlocked ? { storageBlocked } : {}),
    ...(configValidTill !== undefined ? { configValidTill } : {}),
    ...(snippetScript
      ? {
          snippet: {
            selfHosted: attr("data-self-hosted"),
            regExpUrl: attr("data-reg-exp-url"),
            clientVersion: attr("data-client-version"),
          },
        }
      : {}),
    ...(/\bFirefox\//.test(navigator.userAgent) ? { firefox: true } : {}),
    playerRoot: document.getElementById("letznav-frame-script")
      ? "isolated"
      : root
        ? "rendered"
        : "none",
    windowVarJs: urls.some((u) =>
      /^chrome-extension:\/\/[a-p]{32}\/window\.var\.js(?:[?#]|$)/.test(u),
    ),
    ...(scriptDirective
      ? {
          cspBlocksEval:
            !scriptDirective.includes("'unsafe-eval'") && !inlineAllowed,
        }
      : {}),
    ...(cspMeta ? { cspMeta: cspMeta.slice(0, 8192) } : {}),
  };
}

/** Reads the 4.x facts in the tab's isolated world: storage and the DOM are the page's, and no page script can see the read. */
export async function readPage4xOnTab(
  tabId: number | undefined,
  request: Page4xRequest,
): Promise<Page4xRead | undefined> {
  if (tabId === undefined) return undefined;
  try {
    const [first] = await chrome.scripting.executeScript({
      target: { tabId },
      func: readPage4xInPage,
      args: [request],
    });
    const read = first?.result as Page4xRead | undefined;
    if (!read) return undefined;
    const { cspMeta, cspBlocksEval: _metaOnly, ...rest } = read;
    const [
      blocks,
      allows,
      csp,
      probe,
      lookups,
      worldReads,
      frames,
      shadow,
      frameUrls,
    ] = await Promise.all([
      pageCspBlocksEval(tabId, cspMeta),
      pageCspAllows(tabId, cspMeta),
      pageCspOf(tabId, cspMeta ? [cspMeta] : []),
      tabAptyPage(tabId)
        .probe()
        .catch(() => undefined),
      scriptLookupsOnTab(tabId, request.lookups ?? []),
      request.worldReads
        ? worldReadsOnTab(tabId, request.worldReads)
        : Promise.resolve(undefined),
      frameElements4xOnTab(
        tabId,
        request.steps ?? [],
        request.ignoreChain === true,
      ).catch(() => undefined),
      shadowElements4xOnTab(tabId, request.shadowSteps ?? []).catch(
        () => undefined,
      ),
      crossOriginFramesOnTab(tabId).catch(() => undefined),
    ]);
    const config = playerConfigOf(probe, "4.x");
    const mode = config?.mode;
    const players = playersOf(probe);
    const segmentData =
      mode === "injected"
        ? await chrome.scripting
            .executeScript({
              target: { tabId, frameIds: [0] },
              world: "MAIN",
              func: segmentDataKeysInPage,
            })
            .then(([first]) => first?.result as SegmentDataKeys | undefined)
            .catch(() => undefined)
        : undefined;
    const withAllows = {
      ...rest,
      cspAllows: allows,
      ...(csp ? { csp } : {}),
      ...(mode ? { mode } : {}),
      ...(players.length > 0 ? { players } : {}),
      ...(config?.mode === "extension"
        ? { selfHosted: config.isSelfHosted === true }
        : {}),
      ...(config?.appUrls !== undefined
        ? {
            embeddedAppUrls: config.appUrls,
            ...(config.appUrlsCut ? { embeddedAppUrlsCut: true as const } : {}),
          }
        : {}),
      ...(segmentData ? { segmentData } : {}),
      ...(lookups ? { lookups } : {}),
      ...(worldReads ? { worldReads } : {}),
      ...(frames ? { frames } : {}),
      ...(frameUrls ? { frameUrls } : {}),
      ...(shadow ? { shadow } : {}),
    };
    return blocks === undefined
      ? withAllows
      : { ...withAllows, cspBlocksEval: blocks };
  } catch {
    return undefined;
  }
}
