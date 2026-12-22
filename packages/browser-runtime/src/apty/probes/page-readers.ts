/**
 * Functions `chrome.scripting.executeScript` runs in the customer's tab to
 * find the Apty player: fixed readers that return only the named values,
 * with a length cap, and never run customer code. Each is serialised on
 * its own, so it may use nothing from this module.
 *
 * Resource-timing entries are a hint only (A-16): Fetch may not report a
 * `chrome-extension://` load, and the page can clear or fill the buffer
 * (250 entries by default). The Clients' known IDs are the reliable path.
 */

/** What the page's main world shows of either player. */
export interface MainWorldFacts {
  /** 5.x Injected mode: `window.__APTY_PLAYER_CONFIG__`. */
  five: {
    contentURL?: unknown;
    tenantId?: unknown;
    iframeLocalStorageURL?: unknown;
    isSelfHosted?: unknown;
    /** The hosts the injected player fetches from the page itself. */
    storageURL?: unknown;
    aiBackendURL?: unknown;
    eventGatewayURL?: unknown;
    /** The fonts' `@font-face` host, which the page's font-src governs. */
    fontsURL?: unknown;
  } | null;
  /** 4.x Injected mode: the `#letznav-script` attributes (injected.helpers.ts:344-375). */
  four: {
    instanceId: string | null;
    contentURL: string | null;
    appUrls: string | null;
    /** Whether the whole attribute parses: the player loads nothing when it does not (injected.helpers.ts:351-382). */
    appUrlsValid: boolean;
    regExpUrl: string | null;
    selfHosted: string | null;
    clientVersion: string | null;
  } | null;
  /** The 5.x injected widget script's URL, which names the player release. */
  widgetScript: string | null;
  /**
   * The tenant files the Injected snippets load from the content host before
   * any player config exists: 5.x `widget-snippet.js` and the `app-urls.json`
   * it fetches (widget-snippet.service.ts:28@42f03ec6), 4.x
   * `injected-hook.js` and its `app-urls.json` (player3.0/src/inject-template.js).
   */
  snippetFiles?: SnippetFile[];
}

export interface SnippetFile {
  /** The URL's part before `/tenant-`: the snippet's content URL. */
  contentURL: string;
  tenant: string;
  file: "widget-snippet.js" | "app-urls.json" | "injected-hook.js";
}

/** Runs in the page's main world. */
export function readMainWorldInPage(): MainWorldFacts {
  const cap = (v: unknown, max = 2048) =>
    typeof v === "string" ? v.slice(0, max) : undefined;
  // A data property only: a page getter would be customer code (O-4).
  const own = (obj: object, key: string): unknown => {
    const descriptor = Object.getOwnPropertyDescriptor(obj, key);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  };
  const raw = own(window, "__APTY_PLAYER_CONFIG__");
  const config =
    typeof raw === "object" && raw !== null
      ? (raw as Record<string, unknown>)
      : null;
  const script = document.getElementById("letznav-script");
  const attr = (name: string) => {
    const value = script?.getAttribute(name);
    return typeof value === "string" ? value.slice(0, 2048) : null;
  };
  const snippetFile =
    /^(https?:\/\/[^?#]{1,2000}?)\/tenant-([A-Za-z0-9_-]{1,64})\/(widget-snippet\.js|app-urls\.json|injected-hook\.js)(?:[?#]|$)/;
  const snippetFiles = [
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (s) => s.getAttribute("src") ?? "",
    ),
    ...performance.getEntriesByType("resource").map((e) => e.name),
  ]
    .map((url) => snippetFile.exec(url))
    .filter((m): m is RegExpExecArray => m !== null)
    .slice(0, 10)
    .map((m) => ({
      contentURL: m[1] ?? "",
      tenant: m[2] ?? "",
      file: m[3] as SnippetFile["file"],
    }));
  return {
    five: config
      ? {
          contentURL: cap(own(config, "contentURL")),
          tenantId: cap(own(config, "tenantId")),
          iframeLocalStorageURL: cap(own(config, "iframeLocalStorageURL")),
          isSelfHosted: own(config, "isSelfHosted") === true,
          storageURL: cap(own(config, "storageURL")),
          aiBackendURL: cap(own(config, "aiBackendURL")),
          eventGatewayURL: cap(own(config, "eventGatewayURL")),
          fontsURL: cap(own(config, "fontsURL")),
        }
      : null,
    four: script
      ? {
          instanceId: attr("data-instanceid"),
          contentURL: attr("data-content-url"),
          appUrls:
            script.getAttribute("data-app-urls")?.slice(0, 200_000) ?? null,
          appUrlsValid: (() => {
            const text = script.getAttribute("data-app-urls");
            if (!text) return true;
            try {
              JSON.parse(text);
              return true;
            } catch {
              return false;
            }
          })(),
          regExpUrl: attr("data-reg-exp-url"),
          selfHosted: attr("data-self-hosted"),
          clientVersion: attr("data-client-version"),
        }
      : null,
    widgetScript:
      document
        .getElementById("apty-player-injected-widget-script")
        ?.getAttribute("src")
        ?.slice(0, 2048) ?? null,
    snippetFiles,
  };
}

/** How a Client was found: its script on the page, or an ID known before the page was read. */
export type ClientFrom = "page" | "management" | "configured";

/** A Client ID whose config is read though the page shows no script of it (A-13, A-23). */
export interface ClientCandidate {
  id: string;
  /** From its host permissions; undefined: both Clients' files are tried. */
  version?: "4.x" | "5.x";
  from: Exclude<ClientFrom, "page">;
}

/** Why a Client's web-accessible config file gave no config (A-14). */
export type ConfigUnreadable =
  | "unreachable"
  | "timeout"
  | "too-large"
  | "not-json";

export interface ClientRead<C> {
  id: string;
  from: ClientFrom;
  config?: C;
  unreadable?: ConfigUnreadable;
}

export interface FiveClientConfig {
  contentURL?: unknown;
  tenantId?: unknown;
  isSelfHosted?: unknown;
  /** C-7: the origins only, never a path. */
  storageURL?: unknown;
  aiBackendURL?: unknown;
}

export interface FourClientConfig {
  contentURL?: unknown;
  tenantKey?: unknown;
  regExpUrlFlag?: unknown;
  isSelfHosted?: unknown;
  /** The app-urls config.json carries, which the player matches before app-urls.json (main.bootstrap.ts:276-285); only IDs, URLs and hosted hosts. */
  appUrls?: unknown;
  /** The list was longer than the reader keeps, so a match on it may differ from the player's (A-18). */
  appUrlsCut?: boolean;
}

/** What the page shows of the Apty Clients, read in an isolated world. */
export interface IsolatedWorldFacts {
  /** 5.x Extension mode: each Client's `window-script.js` or known ID, then its `player-config.json`. */
  five: ClientRead<FiveClientConfig>[];
  /** 4.x Extension mode: each Client's `window.var.js` or known ID, then its `config.json` (only these keys). */
  four: ClientRead<FourClientConfig>[];
  /** A player rendered its root: 4.x `#apty-player-root` (`<letznav-app-player>`, index.tsx:169,179), 5.x `<apty-widget>`. */
  rendered?: { four: boolean; five: boolean };
  /** 4.x Injected: the snippet config the player caches for an hour (`apty_config`, legacy `letznav_config`; inject/config.ts:113-121). */
  configCache4x?: {
    tenantKey?: string;
    contentURL?: string;
    isSelfHosted?: boolean;
    /** `validTill` is still ahead, so the player uses the cache in place of the snippet (`isCacheLive`, inject/config.ts:29-38). */
    live: boolean;
  } | null;
  /** The document has not finished loading: a player may not have started yet (A-27). */
  loading?: boolean;
  /** The document started loading under 30 s ago. */
  recent?: boolean;
}

/**
 * Runs in the tab's isolated world; fetches only the Clients' web-accessible
 * config files: those of the Clients whose script the page holds, and the
 * candidates'. Both are web-accessible to `<all_urls>` with no dynamic URL
 * (4.x manifests/manifest.json:17-21, 5.x wxt.config.ts:87-96), so they read
 * at any bootstrap stage, but only from a page, never the service worker.
 */
export async function readIsolatedWorldInPage(
  candidates: ClientCandidate[] = [],
): Promise<IsolatedWorldFacts> {
  const urls = [
    ...performance.getEntriesByType("resource").map((e) => e.name),
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (s) => s.getAttribute("src") ?? "",
    ),
  ];
  const idsOf = (file: RegExp) => [
    ...new Set(
      urls.flatMap((u) => {
        const match = /^chrome-extension:\/\/([a-p]{32})\/([^?#]+)/.exec(u);
        return match?.[1] && file.test(match[2] ?? "") ? [match[1]] : [];
      }),
    ),
  ];
  type Read =
    | { json: Record<string, unknown> }
    | { error: "unreachable" | "timeout" | "too-large" | "not-json" };
  const readJson = async (id: string, file: string): Promise<Read> => {
    // The page names the extension id, so a silent or oversized file must not hold the probe.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    try {
      let text: string;
      try {
        const response = await fetch(`chrome-extension://${id}/${file}`, {
          credentials: "omit",
          signal: controller.signal,
        });
        text = await response.text();
      } catch {
        return {
          error: controller.signal.aborted ? "timeout" : "unreachable",
        };
      }
      if (text.length > 256 * 1024) return { error: "too-large" };
      try {
        const json = JSON.parse(text) as unknown;
        return typeof json === "object" && json !== null
          ? { json: json as Record<string, unknown> }
          : { error: "not-json" };
      } catch {
        return { error: "not-json" };
      }
    } finally {
      clearTimeout(timer);
    }
  };
  const cap = (v: unknown) =>
    typeof v === "string" ? v.slice(0, 2048) : undefined;
  const originOf = (v: unknown) => {
    if (typeof v !== "string" || !v) return undefined;
    try {
      return new URL(v).origin.slice(0, 2048);
    } catch {
      return undefined;
    }
  };
  const MAX_APPS = 2000;
  const MAX_ENVS = 200;
  const recordOf = (v: unknown) =>
    typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const appUrlsOf = (v: unknown) => {
    if (!Array.isArray(v)) return undefined;
    return v.slice(0, MAX_APPS).map((app) => {
      const a = recordOf(app);
      return {
        id: typeof a.id === "number" || typeof a.id === "string" ? a.id : null,
        environments: Object.fromEntries(
          Object.entries(recordOf(a.environments))
            .slice(0, MAX_ENVS)
            .map(([key, env]) => {
              const e = recordOf(env);
              return [
                key.slice(0, 16),
                { url: cap(e.url), hostedContentUrl: cap(e.hostedContentUrl) },
              ];
            }),
        ),
      };
    });
  };
  const appUrlsCut = (v: unknown) =>
    Array.isArray(v) &&
    (v.length > MAX_APPS ||
      v.some(
        (app) =>
          Object.keys(recordOf(recordOf(app).environments)).length > MAX_ENVS,
      ));
  const fiveConfig = (json: Record<string, unknown>): FiveClientConfig => ({
    contentURL: cap(json.contentURL),
    tenantId: cap(json.tenantId),
    isSelfHosted: json.isSelfHosted === true,
    storageURL: originOf(json.storageURL),
    aiBackendURL: originOf(json.aiBackendURL),
  });
  const fourConfig = (json: Record<string, unknown>): FourClientConfig => ({
    contentURL: cap(json.contentURL),
    tenantKey: cap(json.tenantKey),
    regExpUrlFlag:
      typeof json.regExpUrlFlag === "string"
        ? json.regExpUrlFlag.slice(0, 16)
        : json.regExpUrlFlag === true,
    // The player tests it for truthiness (main.bootstrap.ts:139).
    isSelfHosted: Boolean(json.isSelfHosted),
    appUrls: appUrlsOf(json.appUrls),
    ...(appUrlsCut(json.appUrls) ? { appUrlsCut: true } : {}),
  });
  const reader =
    <C>(file: string, configOf: (json: Record<string, unknown>) => C) =>
    async (id: string, from: ClientFrom): Promise<ClientRead<C>> => {
      const read = await readJson(id, file);
      return "json" in read
        ? { id, from, config: configOf(read.json) }
        : { id, from, unreadable: read.error };
    };
  const readFive = reader("player-config.json", fiveConfig);
  const readFour = reader("config.json", fourConfig);
  const fiveSeen = idsOf(/^window-script\.js$/).slice(0, 5);
  const fourSeen = idsOf(/^window\.var\.js$/).slice(0, 5);
  const others = candidates
    .filter(
      (c) =>
        /^[a-p]{32}$/.test(c.id) &&
        !fiveSeen.includes(c.id) &&
        !fourSeen.includes(c.id),
    )
    .slice(0, 8);
  const ofVersion = (version: "4.x" | "5.x") =>
    others.filter((c) => c.version === version);
  const [five, four, either] = await Promise.all([
    Promise.all([
      ...fiveSeen.map((id) => readFive(id, "page")),
      ...ofVersion("5.x").map((c) => readFive(c.id, c.from)),
    ]),
    Promise.all([
      ...fourSeen.map((id) => readFour(id, "page")),
      ...ofVersion("4.x").map((c) => readFour(c.id, c.from)),
    ]),
    Promise.all(
      others
        .filter((c) => c.version === undefined)
        .map(async (c) => {
          const asFive = await readFive(c.id, c.from);
          if (asFive.config) return { five: asFive };
          const asFour = await readFour(c.id, c.from);
          return asFour.config ? { four: asFour } : {};
        }),
    ),
  ]);
  let configCache4x: IsolatedWorldFacts["configCache4x"] = null;
  try {
    const raw =
      localStorage.getItem("apty_config") ??
      localStorage.getItem("letznav_config");
    const cached = recordOf(raw ? JSON.parse(raw.slice(0, 200_000)) : null);
    const tenantKey = cap(cached.tenantKey);
    const contentURL = cap(cached.contentURL);
    const validTill =
      typeof cached.validTill === "string"
        ? new Date(cached.validTill).getTime()
        : Number.NaN;
    configCache4x =
      tenantKey || contentURL
        ? {
            ...(tenantKey ? { tenantKey } : {}),
            ...(contentURL ? { contentURL } : {}),
            isSelfHosted: Boolean(cached.isSelfHosted),
            live: validTill > Date.now(),
          }
        : null;
  } catch {
    configCache4x = null;
  }
  return {
    five: [...five, ...either.flatMap((r) => (r.five ? [r.five] : []))],
    four: [...four, ...either.flatMap((r) => (r.four ? [r.four] : []))],
    rendered: {
      four:
        document.querySelector("#apty-player-root, letznav-app-player") !==
        null,
      five: document.querySelector("apty-widget") !== null,
    },
    configCache4x,
    loading: document.readyState !== "complete",
    recent: performance.now() < 30_000,
  };
}

/**
 * Whether the 5.x player is on the page and talking to it (WP17 C-8, C-9):
 * its widget hosts (`<apty-widget>`, `createShadowDom(APTY_WIDGET_TAG)` in
 * the player's `define-widget-content-script.tsx`), whether the Client's
 * `window-script.js` loaded (the extension content script injects it first,
 * `main-content-script/index.tsx:12-24`), and whether the page is in
 * Injected mode, which needs no window-script. A full resource-timing
 * buffer can hide the script, so it is reported.
 */
export interface PagePresence {
  widgetHosts: number;
  windowScript: boolean;
  injected: boolean;
  resourceBufferFull: boolean;
  /**
   * With no window-script and no injected config: the `management`
   * permission shows a 5.x Client installed and enabled, so its build does
   * not run on this host (A-23). Absent when that cannot be told.
   */
  clientInstalled?: boolean;
  /** The attributes of `<html>` and `<body>`, for the Ignore DOM events check (ADM5-03). */
  pageAttributes?: PageAttributes;
}

export interface PageAttributes {
  html: [string, string][];
  body: [string, string][];
  /** The elements with a value longer than the read keeps. */
  cut?: ("html" | "body")[];
}

/** Runs in the page's main world. */
export function readPresenceInPage(): PagePresence {
  const entries = performance.getEntriesByType("resource");
  const urls = [
    ...entries.map((e) => e.name),
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (s) => s.getAttribute("src") ?? "",
    ),
  ];
  return {
    widgetHosts: document.querySelectorAll("apty-widget").length,
    windowScript: urls.some((u) =>
      /^chrome-extension:\/\/[a-p]{32}\/window-script\.js(?:[?#]|$)/.test(u),
    ),
    injected:
      typeof (window as unknown as Record<string, unknown>)
        .__APTY_PLAYER_CONFIG__ === "object",
    resourceBufferFull: entries.length >= 250,
    pageAttributes: (() => {
      const read = (el: Element | null): [string, string][] =>
        Array.from(el?.attributes ?? [], (a): [string, string] => [
          a.name,
          a.value.slice(0, 2000),
        ]);
      const long = (el: Element | null) =>
        Array.from(el?.attributes ?? []).some((a) => a.value.length > 2000);
      const cut: ("html" | "body")[] = [
        ...(long(document.documentElement) ? (["html"] as const) : []),
        ...(long(document.body) ? (["body"] as const) : []),
      ];
      return {
        html: read(document.documentElement),
        body: read(document.body),
        ...(cut.length > 0 ? { cut } : {}),
      };
    })(),
  };
}
