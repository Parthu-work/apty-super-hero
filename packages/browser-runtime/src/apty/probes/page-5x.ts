/**
 * The 5.x page facts the WP17 rows read: when the page loaded (C-5) and
 * whether it holds the external user ID app-data names (C-2). Runs no page
 * code; the load time is read in the extension's isolated world.
 */

import { pageUserOf } from "../case-run/case-intake.js";
import type { InjectedUrls5x } from "../diagnosis/csp-rows.js";
import { type ConfigHost, configHostsOf } from "../diagnosis/platform-5x.js";
import { crossOriginFramesOnTab } from "./frame-urls.js";
import { type PageBuiltIns, readBuiltInsInPage } from "./page-built-ins.js";
import { cspMetaPoliciesInPage, type PageCsp, pageCspOf } from "./page-csp.js";
import {
  type PlayerOnPage,
  playerConfigOf,
  playersOf,
} from "./page-players.js";
import { presenceOnTab, tabAptyPage } from "./tab-page.js";

function loadedAtInPage(): number {
  return performance.timeOrigin;
}

/**
 * SCR-10: the top-level keys of the page's `window.aptyAugmentation`, read
 * in the MAIN world. Keys only, never values; a getter is not called (the
 * property is "unreadable" instead). Serialised on its own by
 * `chrome.scripting`, so it uses nothing from this module.
 */
export function augmentationKeysInPage():
  | { state: "absent" }
  | { state: "unreadable" }
  | { state: "keys"; keys: string[] } {
  const own = Object.getOwnPropertyDescriptor(window, "aptyAugmentation");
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

/**
 * A5-04 and G5-13: the host page's Later key and `<html lang>`. The player
 * reads the key from the top window's sessionStorage and keeps it when its
 * schema (an array of strings) accepts it, else it is no Later
 * (window-session-storage.service.ts:8-17,48-61@3f3adba); text that is not
 * JSON makes its read throw, so that is not known. Read only, never stored.
 * Serialised on its own by `chrome.scripting`.
 */
export function laterAndLangInPage(): {
  later: string[] | "unknown";
  htmlLang?: string;
} {
  let later: string[] | "unknown" = [];
  try {
    const raw = sessionStorage.getItem(
      "apty_player_session_storage_later_announcements",
    );
    const value = raw ? (JSON.parse(raw.slice(0, 200_000)) as unknown) : [];
    later =
      Array.isArray(value) && value.every((v) => typeof v === "string")
        ? value.slice(0, 500).map((v: string) => v.slice(0, 200))
        : [];
  } catch {
    later = "unknown";
  }
  const lang = document.documentElement.getAttribute("lang");
  return { later, ...(lang ? { htmlLang: lang.slice(0, 32) } : {}) };
}

/**
 * SPA5-01: which parts of the top page's address changed since its document
 * loaded, comparing the navigation entry's address with the current one.
 * Read in the isolated world; no address leaves the page. Null when the
 * entry is missing or on another origin. Serialised on its own by
 * `chrome.scripting`.
 */
export function routeMovedInPage(): ("path" | "search" | "hash")[] | null {
  try {
    const entry = performance.getEntriesByType("navigation")[0];
    if (!entry?.name) return null;
    const loaded = new URL(entry.name);
    const now = new URL(location.href);
    if (loaded.origin !== now.origin) return null;
    const moved: ("path" | "search" | "hash")[] = [];
    if (loaded.pathname !== now.pathname) moved.push("path");
    if (loaded.search !== now.search) moved.push("search");
    if (loaded.hash !== now.hash) moved.push("hash");
    return moved;
  } catch {
    return null;
  }
}

export type OpenDialog =
  | { kind: "announcement"; key: string }
  | { kind: "knowledgeContent" | "checklistSuccess" | "workflowStep" };

/**
 * A5-07: the markers the 5.x player renders for each dialog
 * `active-dialog.service.ts:23-29@3f3adba` counts, found inside Apty's open
 * shadow roots (`shadow-dom.ts:20`; `apty-root.ts:10` marks each root):
 * an announcement's `data-qa` (`SmartCanvasPreview.tsx:108`,
 * `Announcement.tsx:38`), knowledge content's preview (`MediaPreview.tsx:245`),
 * the checklist success dialog (`SuccessMessage.tsx:49-55,113`) and a
 * workflow step (`AttachedWorkflowStep.tsx:183`, `FloatingStep.tsx:157,177`).
 * Read only; only the kinds and an announcement's test-id suffix leave the
 * page. Serialised on its own by `chrome.scripting`.
 * @internal
 */
export function openDialogsInPage(): OpenDialog[] {
  const ANNOUNCEMENT = "studio-extension-announcement-";
  const roots: ShadowRoot[] = [];
  const visit = (root: ShadowRoot, depth: number) => {
    if (roots.length >= 50 || depth > 4) return;
    roots.push(root);
    for (const el of Array.from(root.querySelectorAll("*")).slice(0, 5000)) {
      if (el.shadowRoot) visit(el.shadowRoot, depth + 1);
    }
  };
  for (const host of Array.from(
    document.querySelectorAll("[data-apty-root]"),
  )) {
    if (host.shadowRoot) visit(host.shadowRoot, 0);
  }
  const keys = new Set<string>();
  let kc = false;
  let checklist = false;
  let step = false;
  for (const root of roots) {
    for (const el of Array.from(
      root.querySelectorAll(`[data-qa^="${ANNOUNCEMENT}"]`),
    ).slice(0, 20)) {
      keys.add(
        (el.getAttribute("data-qa") ?? "").slice(ANNOUNCEMENT.length, 200),
      );
    }
    kc ||= root.querySelector('[data-qa^="studio-media-preview-"]') !== null;
    checklist ||=
      root.querySelector('[role="dialog"] #success-message-body') !== null;
    step ||= root.querySelector("[data-apty-workflow-step]") !== null;
  }
  return [
    ...[...keys].map((key) => ({ kind: "announcement" as const, key })),
    ...(kc ? [{ kind: "knowledgeContent" as const }] : []),
    ...(checklist ? [{ kind: "checklistSuccess" as const }] : []),
    ...(step ? [{ kind: "workflowStep" as const }] : []),
  ];
}

export async function pageFacts5xOnTab(
  conversationId: string | undefined,
  tabId: number | undefined,
): Promise<{
  mode?: "extension" | "injected";
  loadedAt?: number;
  pageUser?: "found" | "absent";
  augmentation?: ReturnType<typeof augmentationKeysInPage>;
  widgetPresent?: boolean;
  selfHosted?: boolean;
  configHosts?: ConfigHost[];
  later?: string[] | "unknown";
  htmlLang?: string;
  openDialogs?: OpenDialog[];
  builtIns?: PageBuiltIns;
  csp?: PageCsp;
  injectedUrls?: InjectedUrls5x;
  routeMoved?: ("path" | "search" | "hash")[];
  frameUrls?: string[];
  players?: PlayerOnPage[];
}> {
  if (tabId === undefined) return {};
  const [
    loaded,
    user,
    augmentation,
    presence,
    probe,
    laterAndLang,
    dialogs,
    builtIns,
    csp,
    routeMoved,
    frameUrls,
  ] = await Promise.all([
    chrome.scripting
      .executeScript({ target: { tabId }, func: loadedAtInPage })
      .then(([first]) => first?.result as number | undefined)
      .catch(() => undefined),
    pageUserOf(conversationId, tabId).catch(() => undefined),
    chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: augmentationKeysInPage,
      })
      .then(
        ([first]) =>
          first?.result as
            | ReturnType<typeof augmentationKeysInPage>
            | undefined,
      )
      .catch(() => undefined),
    presenceOnTab(tabId),
    // The 5.x rows need the mode (W5-02, C-17: the storage frame is injected only).
    tabAptyPage(tabId)
      .probe()
      .catch(() => undefined),
    chrome.scripting
      .executeScript({ target: { tabId }, func: laterAndLangInPage })
      .then(
        ([first]) =>
          first?.result as ReturnType<typeof laterAndLangInPage> | undefined,
      )
      .catch(() => undefined),
    chrome.scripting
      .executeScript({ target: { tabId }, func: openDialogsInPage })
      .then(([first]) => first?.result as OpenDialog[] | undefined)
      .catch(() => undefined),
    chrome.scripting
      .executeScript({
        target: { tabId, frameIds: [0] },
        world: "MAIN",
        func: readBuiltInsInPage,
      })
      .then(([first]) => first?.result as PageBuiltIns | undefined)
      .catch(() => undefined),
    chrome.scripting
      .executeScript({
        target: { tabId, frameIds: [0] },
        func: cspMetaPoliciesInPage,
      })
      .then(([first]) => (first?.result as string[] | undefined) ?? [])
      .catch(() => [])
      .then((meta) => pageCspOf(tabId, meta))
      .catch(() => undefined),
    chrome.scripting
      .executeScript({
        target: { tabId, frameIds: [0] },
        func: routeMovedInPage,
      })
      .then(
        ([first]) =>
          first?.result as ReturnType<typeof routeMovedInPage> | undefined,
      )
      .catch(() => undefined),
    crossOriginFramesOnTab(tabId).catch(() => undefined),
  ]);
  const config = playerConfigOf(probe, "5.x");
  const players = playersOf(probe);
  const mode = config?.mode;
  const configHosts =
    mode === "extension" && config ? configHostsOf(config) : [];
  const injectedUrls: InjectedUrls5x | undefined =
    mode === "injected" && config
      ? {
          contentURL: config.contentURL,
          tenantId: config.tenantId,
          ...(config.widgetScript ? { widgetScript: config.widgetScript } : {}),
          ...(config.iframeLocalStorageURL
            ? { iframeLocalStorageURL: config.iframeLocalStorageURL }
            : {}),
          ...(config.storageURL ? { storageURL: config.storageURL } : {}),
          ...(config.aiBackendURL ? { aiBackendURL: config.aiBackendURL } : {}),
          ...(config.eventGatewayURL
            ? { eventGatewayURL: config.eventGatewayURL }
            : {}),
          ...(config.fontsURL ? { fontsURL: config.fontsURL } : {}),
          ...(config.configFrom === "snippet" ? { fromSnippet: true } : {}),
        }
      : undefined;
  return {
    ...(frameUrls ? { frameUrls } : {}),
    ...(players.length > 0 ? { players } : {}),
    ...(routeMoved ? { routeMoved } : {}),
    ...(csp ? { csp } : {}),
    ...(injectedUrls ? { injectedUrls } : {}),
    later: laterAndLang?.later ?? "unknown",
    ...(builtIns ? { builtIns } : {}),
    ...(dialogs ? { openDialogs: dialogs } : {}),
    ...(laterAndLang?.htmlLang ? { htmlLang: laterAndLang.htmlLang } : {}),
    ...(mode ? { mode } : {}),
    ...(config?.isSelfHosted === true ? { selfHosted: true } : {}),
    ...(configHosts.length > 0 ? { configHosts } : {}),
    ...(augmentation ? { augmentation } : {}),
    ...(presence ? { widgetPresent: presence.widgetHosts > 0 } : {}),
    ...(typeof loaded === "number" && loaded > 0
      ? { loadedAt: Math.round(loaded) }
      : {}),
    // A dev-mode ID is the player's own, so the page still lacks the user's (C-16).
    ...(user === "absent" || (typeof user === "object" && user.devMode)
      ? { pageUser: "absent" as const }
      : typeof user === "object"
        ? { pageUser: "found" as const }
        : {}),
  };
}
