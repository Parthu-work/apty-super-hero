/**
 * The values a rule pass reads from the page (SE flow WP5), read in the
 * page's main world as the 5.x player reads them
 * (`window-ipc-handles.service.ts:10-107@3f3adba`): only the keys the rules
 * name, each capped at 2 KB. The player calls a function it meets on a
 * window path; the Agent runs no page code (D-WIN), so a function or a
 * getter on the path is "?" instead. Serialised on its own by
 * `chrome.scripting`, so it may use nothing from this module.
 */

export interface PageInputRequest {
  window: string[];
  localStorage: string[];
  sessionStorage: string[];
  cookie: string[];
  augmentation: string[];
}

export type ReadValue =
  | { known: true; value: string | number | boolean | null | undefined }
  | { known: false; why: string };

export interface PageInputFacts {
  page: {
    url: string;
    origin: string;
    host: string;
    path: string;
    search: string;
    hash: string;
    referrer?: string;
    title?: string;
    language?: string;
    params: Record<string, string | string[]>;
  };
  userAgent: string;
  timezone?: string;
  window: Record<string, ReadValue>;
  localStorage: Record<string, string | null>;
  sessionStorage: Record<string, string | null>;
  cookie: Record<string, string | undefined>;
  /** Only the requested paths; null when the player has set no `window.aptyAugmentation`. */
  augmentation: Record<string, ReadValue> | null;
  /** Storage the page blocks (a sandboxed frame): its keys are not read. */
  storageBlocked?: boolean;
}

export function readPageInputsInPage(
  request: PageInputRequest,
): PageInputFacts {
  const MAX = 2048;
  const cap = (s: string) => s.slice(0, MAX);
  const FUNCTION =
    "the player calls a function here; the Agent does not run page code";
  const GETTER = "the value is behind a getter, which would run page code";
  const OBJECT =
    "the value is an object the player would turn into text with its own code";

  /** The data property `key` on `obj` or its prototypes, never a getter. */
  const property = (
    obj: object,
    key: string,
  ): { found: false } | { found: true; value: unknown } | { getter: true } => {
    let at: object | null = obj;
    while (at) {
      const descriptor = Object.getOwnPropertyDescriptor(at, key);
      if (descriptor) {
        return "value" in descriptor
          ? { found: true, value: descriptor.value }
          : { getter: true };
      }
      at = Object.getPrototypeOf(at);
    }
    return { found: false };
  };

  /** `String(value)` as the player does, without running a page `toString`. */
  const text = (value: unknown): ReadValue => {
    if (value === null || value === undefined)
      return { known: true, value: undefined };
    if (typeof value === "string") return { known: true, value: cap(value) };
    if (
      typeof value === "number" ||
      typeof value === "boolean" ||
      typeof value === "bigint"
    ) {
      return { known: true, value: cap(String(value)) };
    }
    if (Array.isArray(value)) {
      const items = value.slice(0, 200);
      if (
        items.every(
          (v) =>
            v === null ||
            v === undefined ||
            ["string", "number", "boolean"].includes(typeof v),
        )
      ) {
        return {
          known: true,
          value: cap(
            items
              .map((v) => (v === null || v === undefined ? "" : String(v)))
              .join(","),
          ),
        };
      }
      return { known: false, why: OBJECT };
    }
    if (
      typeof value === "object" &&
      Object.getPrototypeOf(value) === Object.prototype &&
      !Object.hasOwn(value, "toString")
    ) {
      return { known: true, value: "[object Object]" };
    }
    return { known: false, why: OBJECT };
  };

  /** A data value for the reader's own use (augmentation paths), primitives only. */
  const raw = (value: unknown): ReadValue => {
    if (value === null) return { known: true, value: null };
    if (value === undefined) return { known: true, value: undefined };
    if (typeof value === "string") return { known: true, value: cap(value) };
    if (typeof value === "number" || typeof value === "boolean")
      return { known: true, value };
    return text(value);
  };

  const walk = (
    root: unknown,
    path: string,
    numericNeedsArray = false,
  ): { ok: true; value: unknown } | { ok: false; why: string } => {
    let cur: unknown = root;
    for (const part of path.split(".")) {
      if (typeof cur === "function") return { ok: false, why: FUNCTION };
      if (numericNeedsArray && /^\d+$/.test(part) && !Array.isArray(cur)) {
        return { ok: true, value: undefined };
      }
      if (!cur || typeof cur !== "object")
        return { ok: true, value: undefined };
      const found = property(cur, part);
      if ("getter" in found) return { ok: false, why: GETTER };
      if (!found.found) return { ok: true, value: undefined };
      cur = found.value;
    }
    if (typeof cur === "function") return { ok: false, why: FUNCTION };
    return { ok: true, value: cur };
  };

  // Keyed by names from Apty content or the page's URL: no prototype, so
  // "__proto__" or "constructor" is an own key like any other.
  const windowValues: Record<string, ReadValue> = Object.create(null);
  for (const path of request.window.slice(0, 200)) {
    const read = walk(window, path);
    windowValues[path] = read.ok
      ? text(read.value)
      : { known: false, why: read.why };
  }

  let storageBlocked = false;
  const storage = (kind: "localStorage" | "sessionStorage", keys: string[]) => {
    const out: Record<string, string | null> = Object.create(null);
    try {
      const area = window[kind];
      for (const key of keys.slice(0, 200)) {
        const value = area.getItem(key);
        out[key] = value === null ? null : cap(value);
      }
    } catch {
      storageBlocked = true;
    }
    return out;
  };

  const cookies: Record<string, string | undefined> = Object.create(null);
  const jar = (() => {
    try {
      return document.cookie.split("; ");
    } catch {
      return [];
    }
  })();
  for (const key of request.cookie.slice(0, 200)) {
    const found = jar.find((c) => c.startsWith(`${key}=`));
    if (found === undefined) {
      cookies[key] = undefined;
      continue;
    }
    const value = found.slice(key.length + 1);
    try {
      cookies[key] = cap(decodeURIComponent(value));
    } catch {
      cookies[key] = cap(value);
    }
  }

  const augmentationRoot = walk(window, "aptyAugmentation");
  const augmentation =
    augmentationRoot.ok &&
    augmentationRoot.value &&
    typeof augmentationRoot.value === "object"
      ? Object.fromEntries(
          request.augmentation.slice(0, 200).map((path) => {
            // getByPath (resolver.ts:137-157): a numeric segment needs an array.
            const read = walk(augmentationRoot.value, path, true);
            return [
              path,
              read.ok
                ? raw(read.value)
                : { known: false as const, why: read.why },
            ];
          }),
        )
      : null;

  // A Map, as the names come from the URL (CodeQL js/remote-property-injection).
  const paramsByName = new Map<string, string | string[]>();
  new URLSearchParams(location.search).forEach((value, key) => {
    const was = paramsByName.get(key);
    paramsByName.set(
      key,
      was === undefined
        ? cap(value)
        : Array.isArray(was)
          ? [...was, cap(value)]
          : [was, cap(value)],
    );
  });
  const params: Record<string, string | string[]> = Object.setPrototypeOf(
    Object.fromEntries(paramsByName),
    null,
  );

  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timezone = undefined;
  }

  return {
    page: {
      url: cap(location.href),
      origin: location.origin,
      host: location.host,
      path: cap(location.pathname),
      search: cap(location.search),
      hash: cap(location.hash),
      ...(document.referrer ? { referrer: cap(document.referrer) } : {}),
      ...(document.title ? { title: cap(document.title) } : {}),
      ...(document.documentElement.lang
        ? { language: cap(document.documentElement.lang) }
        : {}),
      params,
    },
    userAgent: cap(navigator.userAgent),
    ...(timezone ? { timezone } : {}),
    window: windowValues,
    localStorage: storage("localStorage", request.localStorage),
    sessionStorage: storage("sessionStorage", request.sessionStorage),
    cookie: cookies,
    augmentation,
    ...(storageBlocked ? { storageBlocked: true } : {}),
  };
}
