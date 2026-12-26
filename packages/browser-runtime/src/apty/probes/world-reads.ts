/**
 * SCR-09: whether each window path, storage key and segment variable a
 * customer script, segment or rule reads exists in the world the player
 * reads it from. Presence only: no value leaves the page. In the page's own
 * world a getter is not called and a function is not run (O-4); in the
 * extension's isolated world no page code can run, so plain reads are safe.
 * Serialised on its own by `chrome.scripting`, so the in-page function uses
 * nothing from this module.
 */

export interface WorldRead {
  /**
   * `path5x`: the 5.x window channel's walk for `apty.getWindowVar`
   * (`readWindowPath`, window-ipc-handles.service.ts:41-46@3f3adba), which
   * calls a function it meets. `windowVar4x`: 4.x
   * `window.var.js` (window.var.js:5-14@bbb4cbc), which the rule sees only
   * when truthy. `text5x`: the `path5x` walk, present only when the value
   * is text (the Workday session's inputs, SCR-22/5x). `segment4x`: 4.x
   * `getValueFromWindowObject`
   * (localstorage.helper.ts:33-58@bbb4cbc, AUDIT-CORRECTIONS D6.8).
   * `windowPath4x`: `window.var.js`'s walk from WINDOW_VARIABLES_FROM
   * (rc-4.29.11:player3.0/window.var.js:19-28), which stops at null and
   * parses no text on the way.
   * `localStorage` / `sessionStorage`: `getItem(path)`.
   */
  kind:
    | "path5x"
    | "text5x"
    | "windowVar4x"
    | "segment4x"
    | "windowPath4x"
    | "localStorage"
    | "sessionStorage";
  path: string;
}

export type Presence =
  | { state: "present" }
  | { state: "absent" }
  /** Reading it would run page code, so it was not read. */
  | { state: "unread"; why: "getter" | "function" }
  /** The player's own read throws here. */
  | { state: "throws" };

export type WorldName = "isolated" | "main";

/** Each read's presence by `worldReadKey`; absent when the page was not read. */
export type WorldReads = Record<string, Presence>;

export const worldReadKey = (world: WorldName, read: WorldRead) =>
  `${world}\u0000${read.kind}\u0000${read.path}`;

const MAX_CASE_WORLD_READS = 100;

/** @internal */
export function worldReadsInPage(
  reads: WorldRead[],
  isolated: boolean,
): Presence[] {
  const GETTER = Symbol("getter");
  const get = (obj: unknown, key: string): unknown => {
    if (obj === null || obj === undefined) return undefined;
    if (isolated) return (obj as Record<string, unknown>)[key];
    let at: object | null = Object(obj);
    while (at) {
      const d = Object.getOwnPropertyDescriptor(at, key);
      if (d) return "value" in d ? d.value : GETTER;
      at = Object.getPrototypeOf(at);
    }
    return undefined;
  };
  const top = (): unknown => window.top;

  const path5x = (path: string, text: boolean): Presence => {
    let cur: unknown = window;
    for (const part of path.split(".")) {
      if (typeof cur === "function")
        return { state: "unread", why: "function" };
      if (!cur || typeof cur !== "object") return { state: "absent" };
      cur = get(cur, part);
      if (cur === GETTER) return { state: "unread", why: "getter" };
    }
    if (typeof cur === "function") return { state: "unread", why: "function" };
    const found = text ? typeof cur === "string" : cur !== undefined;
    return found ? { state: "present" } : { state: "absent" };
  };

  const windowVar4x = (path: string): Presence => {
    let value: unknown;
    for (const key of path.split(".")) {
      value = value ? get(value, key) : get(top(), key);
      if (value === GETTER) return { state: "unread", why: "getter" };
    }
    if (typeof value === "function") {
      return { state: "unread", why: "function" };
    }
    return value ? { state: "present" } : { state: "absent" };
  };

  const windowPath4x = (path: string): Presence => {
    let value: unknown = top();
    for (const key of path.split(".")) {
      if (value === null || value === undefined) break;
      value = get(value, key);
      if (value === GETTER) return { state: "unread", why: "getter" };
    }
    if (typeof value === "function") {
      return { state: "unread", why: "function" };
    }
    return value === undefined ? { state: "absent" } : { state: "present" };
  };

  const segment4x = (path: string): Presence => {
    const names = path.split(".");
    let value: unknown;
    for (const [index, name] of names.entries()) {
      let next: unknown;
      if (value) {
        const raw = get(value, name);
        if (raw === GETTER) return { state: "unread", why: "getter" };
        next =
          index !== names.length - 1 && typeof raw === "string"
            ? JSON.parse(raw)
            : raw;
      } else {
        next = get(top(), name);
        if (next === GETTER) return { state: "unread", why: "getter" };
      }
      value = next;
    }
    if (typeof value === "string" && value.indexOf('"') === 0) {
      value = JSON.parse(value);
    }
    return value === undefined ? { state: "absent" } : { state: "present" };
  };

  return reads.map((read): Presence => {
    try {
      switch (read.kind) {
        case "path5x":
        case "text5x":
          return path5x(read.path, read.kind === "text5x");
        case "windowVar4x":
          return windowVar4x(read.path);
        case "windowPath4x":
          return windowPath4x(read.path);
        case "segment4x":
          return segment4x(read.path);
        case "localStorage":
        case "sessionStorage":
          return window[read.kind].getItem(read.path) === null
            ? { state: "absent" }
            : { state: "present" };
        default:
          return { state: "throws" };
      }
    } catch {
      return { state: "throws" };
    }
  });
}

export interface WorldReadRequest {
  isolated: WorldRead[];
  main: WorldRead[];
}

export async function worldReadsOnTab(
  tabId: number | undefined,
  request: WorldReadRequest,
): Promise<WorldReads | undefined> {
  if (tabId === undefined) return undefined;
  const read = async (world: WorldName, reads: WorldRead[]) => {
    const asked = reads.slice(0, MAX_CASE_WORLD_READS);
    if (asked.length === 0) return [];
    const [first] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      ...(world === "main" ? { world: "MAIN" as const } : {}),
      func: worldReadsInPage,
      args: [asked, world === "isolated"],
    });
    const results = first?.result as Presence[] | undefined;
    return Array.isArray(results)
      ? asked.flatMap((r, i) => {
          const result = results[i];
          return result ? [[worldReadKey(world, r), result] as const] : [];
        })
      : [];
  };
  try {
    const [isolated, main] = await Promise.all([
      read("isolated", request.isolated),
      read("main", request.main).catch(() => []),
    ]);
    const entries = [...isolated, ...main];
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  } catch {
    return undefined;
  }
}
