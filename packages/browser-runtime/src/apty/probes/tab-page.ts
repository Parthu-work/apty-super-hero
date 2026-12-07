/**
 * Finds the Apty player on the tab's page, for both versions and modes
 * (SE flow WP2): 5.x Injected (`window.__APTY_PLAYER_CONFIG__`), 5.x
 * Extension (`window-script.js`, then `player-config.json`), 4.x Injected
 * (the `#letznav-script` attributes, apty-assist
 * player3.0/src/shared/helpers/injected.helpers.ts:344-375@bbb4cbc) and 4.x
 * Extension (`window.var.js`, react.element.helper.ts:7-19, then the
 * web-accessible `config.json`, manifests/manifest.json:17-21; only
 * `contentURL`, `tenantKey`, `regExpUrlFlag` and `isSelfHosted` are kept).
 *
 * A 4.x Client on a page no application matches stops before it injects
 * `window.var.js` (main.bootstrap.ts:162-170), so it is not found here and
 * the Agent asks for the IDs.
 */
import type { AptyVersion } from "@apty/agent-core";
import {
  type IsolatedWorldFacts,
  type MainWorldFacts,
  type PagePresence,
  readIsolatedWorldInPage,
  readMainWorldInPage,
  readPresenceInPage,
} from "./page-readers.js";
import { type PlayerRelease, releaseFromPage } from "./player-release.js";

export interface AptyPageConfig {
  /** Absent means 5.x (the probes before WP2 found only 5.x). */
  version?: AptyVersion;
  mode: "injected" | "extension";
  contentURL: string;
  tenantId: string;
  pageUrl: string;
  /** The Apty Client's extension ID, in Extension mode. */
  clientExtensionId?: string;
  /**
   * 4.x: the flag a self-hosted player matches its application with before
   * it reads any feature flag (`config.regExpUrlFlag`, main.bootstrap.ts:139-141).
   * Only the Extension-mode config.json has it; the injected config does not.
   */
  regExpUrlFlag?: boolean;
  isSelfHosted?: boolean;
  /** 5.x Extension mode: the origins of `storageURL` and `aiBackendURL` in the Client's player-config.json (C-7). */
  storageURL?: string;
  aiBackendURL?: string;
  /** 4.x: the app-urls the player matches before app-urls.json (`data-app-urls`, or config.json `appUrls`). */
  appUrls?: unknown;
  /** The 5.x player's release, when the page shows it. */
  playerRelease?: PlayerRelease;
  /** Every player found when there is more than one (A12): the SE says which, or the IDs' shape decides. */
  players?: AptyPageConfig[];
}

export type AptyPageProbe =
  | { ok: true; config: AptyPageConfig }
  | { ok: false; reason: "no-apty" | "no-config" | "not-readable" };

export type PageUserSource =
  | "WindowStorage"
  | "SessionStorage"
  | "LocalStorage"
  | "Augmentation";

/** What the replay and the check packs read from the tab; `chrome.scripting` by default. */
export interface AptyPage {
  probe(): Promise<AptyPageProbe>;
  /** The value the application identifies its user by, as the page holds it. */
  userValue(source: PageUserSource, key: string): Promise<string | undefined>;
}

/**
 * Page values are bounded again here: the readers run in the page's own
 * realm, where the page can replace the built-ins they cap with.
 */
const str = (v: unknown, max = 2048) =>
  typeof v === "string" && v && v.length <= max ? v : undefined;

/** `trimURL` (injected.helpers.ts:338-341): one trailing slash off. */
const trimURL = (url: string) => (url.endsWith("/") ? url.slice(0, -1) : url);

function parseAppUrls(text: unknown): unknown[] | undefined {
  const json = str(text, 200_000);
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : undefined;
  } catch {
    return undefined;
  }
}

type Found = AptyPageConfig | "no-config";

/**
 * The players the page facts show, 5.x before 4.x and Injected before
 * Extension. A player whose config cannot be read counts as found with
 * no config.
 */
function playersFromFacts(
  main: MainWorldFacts | undefined,
  isolated: IsolatedWorldFacts | undefined,
  pageUrl: string,
): Found[] {
  const found: Found[] = [];
  if (main?.five) {
    const contentURL = str(main.five.contentURL);
    const tenantId = str(main.five.tenantId);
    const release = releaseFromPage({
      iframeLocalStorageURL: str(main.five.iframeLocalStorageURL),
      widgetScript: str(main.widgetScript) ?? null,
    });
    found.push(
      contentURL && tenantId
        ? {
            version: "5.x",
            mode: "injected",
            contentURL,
            tenantId,
            pageUrl,
            isSelfHosted: main.five.isSelfHosted === true,
            ...(release ? { playerRelease: release } : {}),
          }
        : "no-config",
    );
  }
  if (isolated?.five) {
    const contentURL = str(isolated.five.config?.contentURL);
    const tenantId = str(isolated.five.config?.tenantId);
    const storageURL = str(isolated.five.config?.storageURL);
    const aiBackendURL = str(isolated.five.config?.aiBackendURL);
    found.push(
      contentURL && tenantId
        ? {
            version: "5.x",
            mode: "extension",
            contentURL,
            tenantId,
            pageUrl,
            clientExtensionId: isolated.five.id,
            isSelfHosted: isolated.five.config?.isSelfHosted === true,
            ...(storageURL ? { storageURL } : {}),
            ...(aiBackendURL ? { aiBackendURL } : {}),
          }
        : "no-config",
    );
  }
  if (main?.four) {
    const contentURL = str(main.four.contentURL);
    const tenantId = str(main.four.instanceId);
    // A malformed data-app-urls leaves the player with no config at all (injected.helpers.ts:351-382).
    const usable = main.four.appUrlsValid !== false;
    const appUrls = parseAppUrls(main.four.appUrls);
    found.push(
      contentURL && tenantId && usable
        ? {
            version: "4.x",
            mode: "injected",
            contentURL: trimURL(contentURL),
            tenantId,
            pageUrl,
            regExpUrlFlag: false,
            // Boolean(attribute), so "false" turns it on (D-24, injected.helpers.ts:352-354).
            isSelfHosted: Boolean(main.four.selfHosted),
            ...(appUrls ? { appUrls } : {}),
          }
        : "no-config",
    );
  }
  if (isolated?.four) {
    const contentURL = str(isolated.four.config?.contentURL);
    const tenantId = str(isolated.four.config?.tenantKey);
    const appUrls = isolated.four.config?.appUrls;
    found.push(
      contentURL && tenantId
        ? {
            version: "4.x",
            mode: "extension",
            contentURL,
            tenantId,
            pageUrl,
            clientExtensionId: isolated.four.id,
            regExpUrlFlag: Boolean(isolated.four.config?.regExpUrlFlag),
            isSelfHosted: isolated.four.config?.isSelfHosted === true,
            ...(Array.isArray(appUrls) && appUrls.length > 0
              ? { appUrls }
              : {}),
          }
        : "no-config",
    );
  }
  return found;
}

/**
 * The probe result for the page facts: the first player with a config, and
 * every player when there are several.
 * @internal
 */
export function probeFromFacts(
  main: MainWorldFacts | undefined,
  isolated: IsolatedWorldFacts | undefined,
  pageUrl: string,
): AptyPageProbe {
  const found = playersFromFacts(main, isolated, pageUrl);
  const configs = found.filter((f): f is AptyPageConfig => f !== "no-config");
  const first = configs[0];
  if (!first) {
    return { ok: false, reason: found.length > 0 ? "no-config" : "no-apty" };
  }
  return {
    ok: true,
    config: configs.length > 1 ? { ...first, players: configs } : first,
  };
}

/**
 * Runs in the page's main world: the value the Client reads for the user
 * (`window-ipc-handles.service.ts`: a dotted window path, a storage key, or
 * a key of `window.aptyAugmentation`). Strings only. Data properties only:
 * a getter on the path would be customer code (O-4), so it reads nothing.
 * @internal
 */
export function readUserValueInPage(
  source: string,
  key: string,
): string | undefined {
  const own = (obj: unknown, name: string): unknown => {
    if (typeof obj !== "object" || obj === null) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(obj, name);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  };
  let value: unknown;
  if (source === "SessionStorage") value = sessionStorage.getItem(key);
  else if (source === "LocalStorage") value = localStorage.getItem(key);
  else if (source === "Augmentation") {
    value = own(own(window, "aptyAugmentation"), key);
  } else {
    value = key
      .split(".")
      .reduce<unknown>((acc, part) => own(acc, part), window);
  }
  return typeof value === "string" && value.length <= 256 ? value : undefined;
}

/**
 * 5.x dev mode (C-16): with `localStorage.apty_player_dev_mode` set to
 * the literal "true", the widget's Settings shows the User Id in its open
 * shadow root (dev-mode.ts:3-31, DevModeSection.tsx:136-145@3f3adba). Runs
 * in the isolated world: the page's storage and open shadow roots are the
 * same there, without the page's patched built-ins. Reads one text node;
 * "—" is the panel before the ID has loaded.
 * @internal
 */
export function readDevModeUserInPage(): {
  devMode: boolean;
  userId?: string;
} {
  let devMode = false;
  try {
    devMode = localStorage.getItem("apty_player_dev_mode") === "true";
  } catch {
    return { devMode };
  }
  if (!devMode) return { devMode };
  const selector = '[data-qa="apty-widget-dev-mode-user-id"]';
  const roots: Array<Document | ShadowRoot> = [document];
  let visited = 0;
  while (roots.length > 0 && visited < 20_000) {
    const root = roots.shift() as Document | ShadowRoot;
    const text = root.querySelector(selector)?.textContent?.trim();
    if (text) {
      return text === "—" || text.length > 256
        ? { devMode }
        : { devMode, userId: text };
    }
    for (const element of Array.from(root.querySelectorAll("*"))) {
      visited += 1;
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }
  return { devMode };
}

/** The dev-mode User Id the widget shows, or whether dev mode is on at all. */
export async function devModeUserOnTab(
  tabId: number,
): Promise<{ devMode: boolean; userId?: string } | undefined> {
  try {
    return await run(tabId, "ISOLATED", readDevModeUserInPage);
  } catch {
    return undefined;
  }
}

/**
 * Runs in the tab's isolated world: only the 5.x Client's extension ID,
 * from the script it injects, so finding the Client to ping it costs no
 * request.
 * @internal
 */
function clientIdInPage(): string | undefined {
  const pattern =
    /^chrome-extension:\/\/([a-p]{32})\/window-script\.js(?:[?#]|$)/;
  return [
    ...performance.getEntriesByType("resource").map((e) => e.name),
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (s) => s.getAttribute("src") ?? "",
    ),
  ]
    .map((u) => pattern.exec(u)?.[1])
    .find(Boolean);
}

async function run<T>(
  tabId: number,
  world: "MAIN" | "ISOLATED",
  func: (...args: string[]) => T | Promise<T>,
  args: string[] = [],
): Promise<T | undefined> {
  const [first] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    world,
    func,
    args,
  });
  return first?.result as T | undefined;
}

/** The 5.x player's presence on the tab's top frame (C-8, C-9); undefined when the page cannot be read. */
export async function presenceOnTab(
  tabId: number,
): Promise<PagePresence | undefined> {
  return run(tabId, "MAIN", readPresenceInPage).catch(() => undefined);
}

/** The tab's top frame through `chrome.scripting`: one read per world. */
export function tabAptyPage(tabId: number): AptyPage {
  return {
    async probe() {
      try {
        const tab = await chrome.tabs.get(tabId);
        const pageUrl = tab.url ?? "";
        const [main, isolated] = await Promise.all([
          run(tabId, "MAIN", readMainWorldInPage).catch(() => undefined),
          run(tabId, "ISOLATED", readIsolatedWorldInPage).catch(
            () => undefined,
          ),
        ]);
        if (!main && !isolated) return { ok: false, reason: "not-readable" };
        return probeFromFacts(main, isolated, pageUrl);
      } catch {
        return { ok: false, reason: "not-readable" };
      }
    },
    async userValue(source, key) {
      try {
        // Storage is the origin's in either world; the isolated one has no page-patched getItem.
        const world =
          source === "SessionStorage" || source === "LocalStorage"
            ? "ISOLATED"
            : "MAIN";
        return await run(tabId, world, readUserValueInPage, [source, key]);
      } catch {
        return undefined;
      }
    },
  };
}

/**
 * The 5.x player's release and the tenant it serves, as an injected page's
 * main world shows them: no request, so no Client config file is fetched.
 */
export async function pageReleaseOnTab(
  tabId: number,
): Promise<{ release?: string; tenantId?: string } | undefined> {
  try {
    const main = await run(tabId, "MAIN", readMainWorldInPage);
    if (!main) return undefined;
    const release = releaseFromPage({
      iframeLocalStorageURL: str(main.five?.iframeLocalStorageURL),
      widgetScript: str(main.widgetScript) ?? null,
    });
    const tenantId = str(main.five?.tenantId);
    return {
      ...(release ? { release: release.release } : {}),
      ...(tenantId ? { tenantId } : {}),
    };
  } catch {
    return undefined;
  }
}

/** The 5.x Apty Client's extension ID as the page shows it, for a Client nobody configured. */
export async function detectClientExtensionId(
  tabId: number,
): Promise<string | undefined> {
  try {
    return await run(tabId, "ISOLATED", clientIdInPage);
  } catch {
    return undefined;
  }
}
