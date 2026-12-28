/**
 * Finds the Apty player on the tab's page, for both versions and modes
 * (SE flow WP2): 5.x Injected (`window.__APTY_PLAYER_CONFIG__`), 5.x
 * Extension (`window-script.js`, then `player-config.json`), 4.x Injected
 * (the `#letznav-script` attributes, apty-assist
 * player3.0/src/shared/helpers/injected.helpers.ts:344-375@bbb4cbc) and 4.x
 * Extension (`window.var.js`, react.element.helper.ts:7-19, then the
 * web-accessible `config.json`, manifests/manifest.json:17-21; only
 * `contentURL`, `tenantKey`, `regExpUrlFlag`, `isSelfHosted` and `appUrls`
 * are kept).
 *
 * The page's markers come late or never: a 4.x Client adds `window.var.js`
 * only after its config, content-config, app match (main.bootstrap.ts:158-170),
 * tenant-config and SSO (:186-197), and not at all for a self-hosted test
 * extension (:126-128) or after an error; a 5.x Injected snippet sets its
 * config only after its own URL match (widget-snippet.service.ts:74-81@42f03ec6);
 * a 5.x Client build runs only on the hosts it was built for
 * (asset-downloads.service.ts:300-303). So the Clients' known IDs are read
 * too (A-13, A-23), and a page that is still loading is read again once.
 *
 * Firefox Clients (`moz-extension://`, MV2) are out of scope (A-21): Hero is
 * a Chrome extension and probes only `chrome-extension://` IDs.
 */
import { type AptyVersion, clientRelease4x } from "@apty/agent-core";
import { clientCandidates } from "./apty-clients.js";
import {
  type ClientFrom,
  type ClientRead,
  type ConfigUnreadable,
  type FiveClientConfig,
  type FourClientConfig,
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
  /** 5.x: `storageURL` and `aiBackendURL` from the Client's player-config.json (C-7) or the injected config. */
  storageURL?: string;
  aiBackendURL?: string;
  /**
   * 5.x Injected: the URLs the player loads from the page itself, which the
   * page's CSP governs: its scripts, its storage frame, and the storage,
   * analytics and AI hosts it fetches from (`storageURL` and `aiBackendURL` above).
   */
  widgetScript?: string;
  iframeLocalStorageURL?: string;
  eventGatewayURL?: string;
  fontsURL?: string;
  /** 4.x: the app-urls the player matches before app-urls.json (`data-app-urls`, or config.json `appUrls`). */
  appUrls?: unknown;
  /** 4.x: config.json's app-urls were longer than the probe keeps, so a match on them may differ from the player's (A-18). */
  appUrlsCut?: boolean;
  /** The player's release, when the page shows it (5.x URLs, or 4.x `data-client-version`). */
  playerRelease?: PlayerRelease;
  /** Every player found when there is more than one (A12): the SE says which, or the IDs' shape decides. */
  players?: AptyPageConfig[];
  /** The Client was found by its known ID (the `management` permission or the configured ID), not by a script on the page (A-13). */
  clientFoundBy?: Exclude<ClientFrom, "page">;
  /**
   * Nothing on the page shows this player: the Client is installed, but its
   * scripts did not run here. A 5.x Client build runs only on the hosts it
   * was built with, so a host added since needs a republished build (A-23).
   */
  notOnPage?: boolean;
  /**
   * Injected mode with no player config: where the tenant and content host
   * were read instead (A-17, A-22). `snippet`: the snippet's own
   * `widget-snippet.js`, `injected-hook.js` or `app-urls.json` URL. For 5.x
   * the snippet sets its config only after its own URL match, so none of its
   * environments matched this page, or its app-urls.json read failed.
   * `config-cache`: the 4.x player's live cached config (`apty_config`).
   */
  configFrom?: "snippet" | "config-cache";
  /** 4.x Injected: the player's live cached config names another tenant or content host than `#letznav-script`, and the player uses the cache for up to an hour (A-17). */
  configCacheDiffers?: boolean;
  /** 5.x Injected config found only in a child frame: the snippet loads the widget only in the top window (A-26). */
  inFrame?: boolean;
}

/** Why Chrome let the extension read nothing of the page. */
export type PageRefusal =
  | "not-readable"
  | "restricted-page"
  | "page-blocked"
  | "page-error"
  | "tab-closed"
  | "loading";

const STORES =
  /^https:\/\/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)(?:[/?#]|$)/;

/** @internal Chrome's own message, and the address it is about, as one of the reasons an SE can act on. */
export function refusalOf(url: string, message = ""): PageRefusal {
  if (/showing error page/i.test(message)) return "page-error";
  if (/no tab with id|tab was closed/i.test(message)) return "tab-closed";
  // The page navigated while it was read.
  if (/frame .*was removed/i.test(message)) return "loading";
  if (/ExtensionsSettings policy|blocked by .*policy/i.test(message)) {
    return "page-blocked";
  }
  return (url && !/^(?:https?|file):/i.test(url)) ||
    STORES.test(url) ||
    /extensions gallery|(?:chrome|edge|about|devtools|chrome-extension):\/\//i.test(
      message,
    )
    ? "restricted-page"
    : "not-readable";
}

/** A Client the page runs, whose config file could not be read (A-14). */
export interface ClientConfigUnreadable {
  ok: false;
  reason: "client-config-unreadable";
  version: AptyVersion;
  mode: "extension";
  clientExtensionId: string;
  unreadable: ConfigUnreadable;
}

export type AptyPageProbe =
  | { ok: true; config: AptyPageConfig }
  | {
      ok: false;
      /** `loading`: nothing yet, and the document has not finished loading (A-27). */
      reason: "no-apty" | "no-config" | "loading" | PageRefusal;
    }
  | ClientConfigUnreadable;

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

type Found = AptyPageConfig | "no-config" | ClientConfigUnreadable;

const isConfig = (f: Found): f is AptyPageConfig =>
  typeof f === "object" && !("reason" in f);

const foundBy = (from: ClientFrom) =>
  from === "page" ? {} : { clientFoundBy: from };

function fiveInjected(
  main: MainWorldFacts | undefined,
  pageUrl: string,
): Found | undefined {
  if (main?.five) {
    const contentURL = str(main.five.contentURL);
    const tenantId = str(main.five.tenantId);
    const iframeLocalStorageURL = str(main.five.iframeLocalStorageURL);
    const widgetScript = str(main.widgetScript);
    const release = releaseFromPage({
      iframeLocalStorageURL,
      widgetScript: widgetScript ?? null,
    });
    const storageURL = str(main.five.storageURL);
    const aiBackendURL = str(main.five.aiBackendURL);
    const eventGatewayURL = str(main.five.eventGatewayURL);
    const fontsURL = str(main.five.fontsURL);
    return contentURL && tenantId
      ? {
          version: "5.x",
          mode: "injected",
          contentURL,
          tenantId,
          pageUrl,
          isSelfHosted: main.five.isSelfHosted === true,
          ...(release ? { playerRelease: release } : {}),
          ...(widgetScript ? { widgetScript } : {}),
          ...(iframeLocalStorageURL ? { iframeLocalStorageURL } : {}),
          ...(storageURL ? { storageURL } : {}),
          ...(aiBackendURL ? { aiBackendURL } : {}),
          ...(eventGatewayURL ? { eventGatewayURL } : {}),
          ...(fontsURL ? { fontsURL } : {}),
        }
      : "no-config";
  }
  const snippet = main?.snippetFiles?.find(
    (f) => UUID.test(f.tenant) && f.file !== "injected-hook.js",
  );
  const contentURL = str(snippet?.contentURL);
  return snippet && contentURL
    ? {
        version: "5.x",
        mode: "injected",
        contentURL: trimURL(contentURL),
        tenantId: snippet.tenant,
        pageUrl,
        configFrom: "snippet",
      }
    : undefined;
}

function fourInjected(
  main: MainWorldFacts | undefined,
  isolated: IsolatedWorldFacts | undefined,
  pageUrl: string,
): Found | undefined {
  const cache = isolated?.configCache4x;
  if (main?.four) {
    const contentURL = str(main.four.contentURL);
    const tenantId = str(main.four.instanceId);
    // A malformed data-app-urls leaves the player with no config at all (injected.helpers.ts:351-382).
    const usable = main.four.appUrlsValid !== false;
    const appUrls = parseAppUrls(main.four.appUrls);
    if (!contentURL || !tenantId || !usable) return "no-config";
    const release = clientRelease4x(main.four.clientVersion);
    const differs =
      cache?.live === true &&
      ((cache.tenantKey !== undefined && cache.tenantKey !== tenantId) ||
        (cache.contentURL !== undefined &&
          trimURL(cache.contentURL) !== trimURL(contentURL)));
    return {
      version: "4.x",
      mode: "injected",
      contentURL: trimURL(contentURL),
      tenantId,
      pageUrl,
      regExpUrlFlag: false,
      // Boolean(attribute), so "false" turns it on (D-24, injected.helpers.ts:352-354).
      isSelfHosted: Boolean(main.four.selfHosted),
      ...(release
        ? { playerRelease: { release, source: "client-attribute" as const } }
        : {}),
      ...(appUrls ? { appUrls } : {}),
      ...(differs ? { configCacheDiffers: true } : {}),
    };
  }
  const hook = main?.snippetFiles?.find(
    (f) =>
      !UUID.test(f.tenant) &&
      (f.file === "injected-hook.js" || f.file === "app-urls.json"),
  );
  const hookURL = str(hook?.contentURL);
  if (hook && hookURL) {
    return {
      version: "4.x",
      mode: "injected",
      contentURL: trimURL(hookURL),
      tenantId: hook.tenant,
      pageUrl,
      regExpUrlFlag: false,
      configFrom: "snippet",
    };
  }
  const cachedURL = str(cache?.contentURL);
  const cachedKey = str(cache?.tenantKey);
  if (cache?.live && cachedURL && cachedKey) {
    return {
      version: "4.x",
      mode: "injected",
      contentURL: trimURL(cachedURL),
      tenantId: cachedKey,
      pageUrl,
      regExpUrlFlag: false,
      isSelfHosted: cache.isSelfHosted === true,
      configFrom: "config-cache",
    };
  }
  return undefined;
}

function fiveClient(
  read: ClientRead<FiveClientConfig>,
  pageUrl: string,
): Found {
  if (!read.config) {
    return {
      ok: false,
      reason: "client-config-unreadable",
      version: "5.x",
      mode: "extension",
      clientExtensionId: read.id,
      unreadable: read.unreadable ?? "unreachable",
    };
  }
  const contentURL = str(read.config.contentURL);
  const tenantId = str(read.config.tenantId);
  const storageURL = str(read.config.storageURL);
  const aiBackendURL = str(read.config.aiBackendURL);
  return contentURL && tenantId
    ? {
        version: "5.x",
        mode: "extension",
        contentURL,
        tenantId,
        pageUrl,
        clientExtensionId: read.id,
        isSelfHosted: read.config.isSelfHosted === true,
        ...(storageURL ? { storageURL } : {}),
        ...(aiBackendURL ? { aiBackendURL } : {}),
        ...foundBy(read.from),
      }
    : "no-config";
}

function fourClient(
  read: ClientRead<FourClientConfig>,
  pageUrl: string,
): Found {
  if (!read.config) {
    return {
      ok: false,
      reason: "client-config-unreadable",
      version: "4.x",
      mode: "extension",
      clientExtensionId: read.id,
      unreadable: read.unreadable ?? "unreachable",
    };
  }
  const contentURL = str(read.config.contentURL);
  const tenantId = str(read.config.tenantKey);
  const appUrls = read.config.appUrls;
  return contentURL && tenantId
    ? {
        version: "4.x",
        mode: "extension",
        contentURL,
        tenantId,
        pageUrl,
        clientExtensionId: read.id,
        regExpUrlFlag: Boolean(read.config.regExpUrlFlag),
        isSelfHosted: Boolean(read.config.isSelfHosted),
        ...(Array.isArray(appUrls) && appUrls.length > 0 ? { appUrls } : {}),
        ...(read.config.appUrlsCut ? { appUrlsCut: true } : {}),
        ...foundBy(read.from),
      }
    : "no-config";
}

const withPlayers = (configs: AptyPageConfig[]): AptyPageProbe => {
  const [first, ...rest] = configs;
  return {
    ok: true,
    config:
      rest.length > 0
        ? { ...(first as AptyPageConfig), players: configs }
        : (first as AptyPageConfig),
  };
};

/**
 * The probe result for the page facts. The players the page itself shows
 * come first (5.x before 4.x, Injected before Extension); a Client found
 * by its known ID counts as on the page when the page shows a player of
 * its version with no script naming another Client. Then a child frame's
 * 5.x Injected config, then a Client the page runs whose config is
 * unreadable, then a Client that is installed but not on the page.
 * @internal
 */
export function probeFromFacts(
  main: MainWorldFacts | undefined,
  isolated: IsolatedWorldFacts | undefined,
  pageUrl: string,
  frames: MainWorldFacts[] = [],
): AptyPageProbe {
  const five = isolated?.five ?? [];
  const four = isolated?.four ?? [];
  const seen = (r: ClientRead<unknown>) => r.from === "page";
  const known = (r: ClientRead<unknown>) => r.config !== undefined;
  const running5 =
    isolated?.rendered?.five && !main?.five && !five.some(seen)
      ? five
      : five.filter(seen);
  const running4 =
    isolated?.rendered?.four && !main?.four && !four.some(seen)
      ? four
      : four.filter(seen);
  const onPage: Found[] = [
    fiveInjected(main, pageUrl),
    ...running5.map((r) => fiveClient(r, pageUrl)),
    fourInjected(main, isolated, pageUrl),
    ...running4.map((r) => fourClient(r, pageUrl)),
  ].filter((f): f is Found => f !== undefined);
  const configs = onPage.filter(isConfig);
  if (configs.length > 0) return withPlayers(configs);

  const framed = frames
    .map((f) => fiveInjected(f, pageUrl))
    .filter((f): f is Found => f !== undefined)
    .filter(isConfig)
    .map((c) => ({ ...c, inFrame: true }));
  if (framed.length > 0) return withPlayers(framed);

  const unreadable = onPage.find(
    (f): f is ClientConfigUnreadable => typeof f === "object" && !isConfig(f),
  );
  if (unreadable) return unreadable;
  if (onPage.length > 0) return { ok: false, reason: "no-config" };

  const installed = [
    ...five
      .filter((r) => !running5.includes(r) && known(r))
      .map((r) => fiveClient(r, pageUrl)),
    ...four
      .filter((r) => !running4.includes(r) && known(r))
      .map((r) => fourClient(r, pageUrl)),
  ]
    .filter(isConfig)
    .map((c) => ({ ...c, notOnPage: true }));
  if (installed.length > 0) return withPlayers(installed);
  return { ok: false, reason: "no-apty" };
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

/** What the 5.x widget's dev-mode panel shows. A list is absent when the panel is not open. */
export interface DevModePanel {
  devMode: boolean;
  userId?: string;
  /** The names of the segments that are active for this user, and of the rules that are true. */
  segments?: string[];
  rules?: string[];
}

/**
 * 5.x dev mode (C-16): with `localStorage.apty_player_dev_mode` set to
 * the literal "true", the widget's Settings shows the User Id and the
 * "Connected segments" and "Connected rules" in its open shadow root
 * (dev-mode.ts:3-31, DevModeSection.tsx:136-185@3f3adba: a line per name,
 * else "No segments connected"; AdvancedSettings.tsx:69-70 and
 * ConnectedNames.tsx@rc-5.2.5: a chip per name, else "None"). Runs in the
 * isolated world: the page's storage and open shadow roots are the same
 * there, without the page's patched built-ins. "—" is the panel before the
 * ID has loaded.
 * @internal
 */
export function readDevModePanelInPage(): DevModePanel {
  let devMode = false;
  try {
    devMode = localStorage.getItem("apty_player_dev_mode") === "true";
  } catch {
    return { devMode };
  }
  if (!devMode) return { devMode };
  const read: DevModePanel = { devMode };
  const namesUnder = (label: Element): string[] => {
    const shown: string[] = [];
    for (
      let next = label.nextElementSibling;
      next !== null;
      next = next.nextElementSibling
    ) {
      const parts =
        next.children.length > 0 ? Array.from(next.children) : [next];
      for (const part of parts) {
        const name = part.textContent?.trim();
        if (name && shown.length < 500) shown.push(name.slice(0, 256));
      }
    }
    const [only] = shown;
    const empty =
      shown.length === 1 &&
      (only === "None" ||
        only === "No segments connected" ||
        only === "No rules connected");
    return empty ? [] : shown;
  };
  const roots: Array<Document | ShadowRoot> = [document];
  let visited = 0;
  while (roots.length > 0 && visited < 20_000) {
    const root = roots.shift() as Document | ShadowRoot;
    const user = root.querySelector('[data-qa="apty-widget-dev-mode-user-id"]');
    const userId = user?.textContent?.trim();
    for (const element of Array.from(root.querySelectorAll("*"))) {
      visited += 1;
      if (element.shadowRoot) roots.push(element.shadowRoot);
      if (root === document || element.children.length > 0) continue;
      const label = element.textContent?.trim();
      if (label === "Connected segments") read.segments ??= namesUnder(element);
      if (label === "Connected rules") read.rules ??= namesUnder(element);
    }
    if (userId) {
      return userId === "—" || userId.length > 256 ? read : { ...read, userId };
    }
  }
  return read;
}

/** What the widget's dev-mode panel shows, or whether dev mode is on at all. */
export async function devModePanelOnTab(
  tabId: number,
): Promise<DevModePanel | undefined> {
  try {
    return await run(tabId, "ISOLATED", readDevModePanelInPage);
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

async function run<T, A extends unknown[] = []>(
  tabId: number,
  world: "MAIN" | "ISOLATED",
  func: (...args: A) => T | Promise<T>,
  args?: A,
): Promise<T | undefined> {
  const [first] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    world,
    func,
    ...(args ? { args } : {}),
  } as chrome.scripting.ScriptInjection<A, T>);
  return first?.result as T | undefined;
}

/** The main-world facts of the top frame and, separately, of every child frame the Agent may read (A-26). */
async function mainWorldFrames(
  tabId: number,
): Promise<{ top?: MainWorldFacts; children: MainWorldFacts[] }> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    world: "MAIN",
    func: readMainWorldInPage,
  });
  const facts = (r: { result?: unknown }) => r.result as MainWorldFacts;
  return {
    top: results.filter((r) => r.frameId === 0 && r.result).map(facts)[0],
    children: results.filter((r) => r.frameId !== 0 && r.result).map(facts),
  };
}

/** The 5.x player's presence on the tab's top frame (C-8, C-9); undefined when the page cannot be read. */
export async function presenceOnTab(
  tabId: number,
): Promise<PagePresence | undefined> {
  const presence = await run(tabId, "MAIN", readPresenceInPage).catch(
    () => undefined,
  );
  if (!presence || presence.windowScript || presence.injected) return presence;
  const installed = (await clientCandidates()).some(
    (c) => c.from === "management" && c.version === "5.x",
  );
  return installed ? { ...presence, clientInstalled: true } : presence;
}

const REPROBE_MS = 1_500;

const nothingRuns = (probe: AptyPageProbe) =>
  probe.ok ? probe.config.notOnPage === true : probe.reason === "no-apty";

/** The tab through `chrome.scripting`: one read per world, and once more after a short wait while the page is new. */
export function tabAptyPage(tabId: number): AptyPage {
  return {
    async probe() {
      try {
        const tab = await chrome.tabs.get(tabId);
        const pageUrl = tab.url ?? "";
        const candidates = await clientCandidates().catch(() => []);
        const read = async () => {
          let refused: string | undefined;
          const noting = (error: unknown) => {
            refused ??= error instanceof Error ? error.message : String(error);
            return undefined;
          };
          const [frames, isolated] = await Promise.all([
            mainWorldFrames(tabId).catch(noting),
            run(tabId, "ISOLATED", readIsolatedWorldInPage, [candidates]).catch(
              noting,
            ),
          ]);
          const main = frames?.top;
          if (!main && !isolated) {
            return {
              probe: {
                ok: false,
                reason: refusalOf(pageUrl, refused),
              } as const,
            };
          }
          return {
            probe: probeFromFacts(main, isolated, pageUrl, frames?.children),
            isolated,
          };
        };
        const first = await read();
        const fresh = first.isolated?.loading || first.isolated?.recent;
        if (!fresh || !nothingRuns(first.probe)) return first.probe;
        await new Promise((resolve) => setTimeout(resolve, REPROBE_MS));
        const again = await read();
        const stillLoading =
          again.isolated?.loading === true &&
          !again.probe.ok &&
          again.probe.reason === "no-apty";
        return stillLoading ? { ok: false, reason: "loading" } : again.probe;
      } catch (error) {
        return { ok: false, reason: refusalOf("", String(error)) };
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
