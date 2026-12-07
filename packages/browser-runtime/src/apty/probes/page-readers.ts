/**
 * Functions `chrome.scripting.executeScript` runs in the customer's tab to
 * find the Apty player: fixed readers that return only the named values,
 * with a length cap, and never run customer code. Each is serialised on
 * its own, so it may use nothing from this module.
 */

/** What the page's main world shows of either player. */
export interface MainWorldFacts {
  /** 5.x Injected mode: `window.__APTY_PLAYER_CONFIG__`. */
  five: {
    contentURL?: unknown;
    tenantId?: unknown;
    iframeLocalStorageURL?: unknown;
    isSelfHosted?: unknown;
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
  return {
    five: config
      ? {
          contentURL: cap(own(config, "contentURL")),
          tenantId: cap(own(config, "tenantId")),
          iframeLocalStorageURL: cap(own(config, "iframeLocalStorageURL")),
          isSelfHosted: own(config, "isSelfHosted") === true,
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
  };
}

/** What the page shows of an Apty Client extension, read in an isolated world. */
export interface IsolatedWorldFacts {
  /** 5.x Extension mode: the Client's `window-script.js`, then its `player-config.json`. */
  five: {
    id: string;
    config?: {
      contentURL?: unknown;
      tenantId?: unknown;
      isSelfHosted?: unknown;
      /** C-7: the origins only, never a path. */
      storageURL?: unknown;
      aiBackendURL?: unknown;
    };
  } | null;
  /** 4.x Extension mode: the Client's `window.var.js`, then its `config.json` (only four keys). */
  four: {
    id: string;
    config?: {
      contentURL?: unknown;
      tenantKey?: unknown;
      regExpUrlFlag?: unknown;
      isSelfHosted?: unknown;
      /** The app-urls config.json carries, which the player matches before app-urls.json (main.bootstrap.ts:276-285); only IDs, URLs and hosted hosts. */
      appUrls?: unknown;
    };
  } | null;
}

/** Runs in the tab's isolated world; fetches only the Clients' web-accessible config files. */
export async function readIsolatedWorldInPage(): Promise<IsolatedWorldFacts> {
  const urls = [
    ...performance.getEntriesByType("resource").map((e) => e.name),
    ...Array.from(
      document.querySelectorAll("script[src]"),
      (s) => s.getAttribute("src") ?? "",
    ),
  ];
  const idOf = (file: RegExp) =>
    urls
      .map((u) => {
        const match = /^chrome-extension:\/\/([a-p]{32})\/([^?#]+)/.exec(u);
        return match && file.test(match[2] ?? "") ? match[1] : undefined;
      })
      .find(Boolean);
  const readJson = async (
    id: string,
    file: string,
  ): Promise<Record<string, unknown> | undefined> => {
    // The page names the extension id, so a silent or oversized file must not hold the probe.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    try {
      const response = await fetch(`chrome-extension://${id}/${file}`, {
        credentials: "omit",
        signal: controller.signal,
      });
      const text = await response.text();
      if (text.length > 256 * 1024) return undefined;
      const json = JSON.parse(text) as unknown;
      return typeof json === "object" && json !== null
        ? (json as Record<string, unknown>)
        : undefined;
    } catch {
      return undefined;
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
  const appUrlsOf = (v: unknown) => {
    if (!Array.isArray(v)) return undefined;
    return v.slice(0, 200).map((app) => {
      const a =
        typeof app === "object" && app !== null
          ? (app as Record<string, unknown>)
          : {};
      const envs =
        typeof a.environments === "object" && a.environments !== null
          ? (a.environments as Record<string, unknown>)
          : {};
      return {
        id: typeof a.id === "number" || typeof a.id === "string" ? a.id : null,
        environments: Object.fromEntries(
          Object.entries(envs)
            .slice(0, 50)
            .map(([key, env]) => {
              const e =
                typeof env === "object" && env !== null
                  ? (env as Record<string, unknown>)
                  : {};
              return [
                key.slice(0, 16),
                { url: cap(e.url), hostedContentUrl: cap(e.hostedContentUrl) },
              ];
            }),
        ),
      };
    });
  };
  const fiveId = idOf(/^window-script\.js$/);
  const fourId = idOf(/^window\.var\.js$/);
  const fiveConfig = fiveId
    ? await readJson(fiveId, "player-config.json")
    : undefined;
  const fourConfig = fourId ? await readJson(fourId, "config.json") : undefined;
  return {
    five: fiveId
      ? {
          id: fiveId,
          ...(fiveConfig
            ? {
                config: {
                  contentURL: cap(fiveConfig.contentURL),
                  tenantId: cap(fiveConfig.tenantId),
                  isSelfHosted: fiveConfig.isSelfHosted === true,
                  storageURL: originOf(fiveConfig.storageURL),
                  aiBackendURL: originOf(fiveConfig.aiBackendURL),
                },
              }
            : {}),
        }
      : null,
    four: fourId
      ? {
          id: fourId,
          ...(fourConfig
            ? {
                config: {
                  contentURL: cap(fourConfig.contentURL),
                  tenantKey: cap(fourConfig.tenantKey),
                  regExpUrlFlag:
                    typeof fourConfig.regExpUrlFlag === "string"
                      ? fourConfig.regExpUrlFlag.slice(0, 16)
                      : fourConfig.regExpUrlFlag === true,
                  isSelfHosted: fourConfig.isSelfHosted === true,
                  appUrls: appUrlsOf(fourConfig.appUrls),
                },
              }
            : {}),
        }
      : null,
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
  };
}
