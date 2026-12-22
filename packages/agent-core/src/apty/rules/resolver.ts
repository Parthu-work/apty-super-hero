/**
 * `resolveOperand` (rules-engine `rule/resolver.ts@3f3adba`), over what the
 * Agent read of the page. A source it did not read resolves to "unknown"
 * with the reason, never to a value the player would not see.
 */
import { constantScriptResult } from "../scripts/constant.js";
import type {
  Operand,
  Resolved,
  VariableOperand,
  VariableSource,
} from "./types.js";

type Rec = Record<string, unknown>;

export interface RuleInputs {
  /** `page.*` from the top frame: url, origin, host, path, search, hash, referrer, title, language, params. */
  page?: Rec;
  os?: Rec;
  browser?: Rec;
  device?: Rec;
  /** null when the timezone maps to no country the Agent knows. */
  country?: string | null;
  /** By dotted path, as the reader found it (a path through a function is unknown). */
  window?: Record<string, Resolved>;
  localStorage?: Record<string, string | null>;
  sessionStorage?: Record<string, string | null>;
  cookie?: Record<string, string | undefined>;
  /** `window.aptyAugmentation`'s values by path, while the player runs. */
  augmentation?: Record<string, Resolved>;
  /** By element pool key: `{ exists, visible, text }`, or why it was not decided. */
  elements?: Record<string, Resolved>;
  /** `toolProgress` and the rest of the user's activity, from `users/{id}.json`. */
  userActivity?: Rec;
  /** Custom script results, when they were run (O-4); otherwise unknown. */
  customScript?: Record<string, boolean>;
  now?: Date;
  /** Why a source was not read, for its conditions' "?". */
  unread?: Partial<Record<VariableSource, string>>;
}

const known = (value: unknown): Resolved => ({ known: true, value });
const unknown = (why: string): Resolved => ({ known: false, why });

/** `getByPath` (resolver.ts:137-157): dotted, a numeric segment needs an array. */
export function getByPath(obj: unknown, path: string): unknown {
  if (!obj || !path) return undefined;
  let cur: unknown = obj;
  for (const part of path.split(".").filter(Boolean)) {
    if (cur === null || cur === undefined) return undefined;
    if (/^\d+$/.test(part)) {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[Number(part)];
      continue;
    }
    if (
      (typeof cur !== "object" && typeof cur !== "function") ||
      cur === null
    ) {
      return undefined;
    }
    cur = (cur as Rec)[part];
  }
  return cur;
}

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** `resolveDateTimeVariable` (resolver.ts:91-127). */
function dateTime(key: string, now: Date): unknown {
  switch (key.trim().toLowerCase()) {
    case "date":
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case "dayofmonth":
      return now.getDate();
    case "dayofweek":
      return DAYS[now.getDay()];
    case "month":
      return now.getMonth() + 1;
    case "year":
      return now.getFullYear();
    case "hour":
      return now.getHours();
    case "minute":
      return now.getMinutes();
    case "weekday":
      return now.getDay() !== 0 && now.getDay() !== 6;
    case "weekend":
      return now.getDay() === 0 || now.getDay() === 6;
    default:
      return now;
  }
}

const NOT_READ: Partial<Record<VariableSource, string>> = {
  window: "the page's window was not read",
  localStorage: "the page's localStorage was not read",
  sessionStorage: "the page's sessionStorage was not read",
  cookie: "the page's cookies were not read",
  augmentation:
    "window.aptyAugmentation is set only while the player runs, and was not read",
  element: "the element was not checked on this page",
  userActivity:
    "the user's progress file was not read (it needs the user's ID)",
  page: "the page was not read",
  os: "the operating system could not be told from the browser",
  browser: "the browser could not be told",
  device: "the device could not be told",
  country: "the country could not be told from the timezone",
  customScript: "the rule runs a custom script, which the Agent does not run",
};

const reasonFor = (source: VariableSource, inputs: RuleInputs) =>
  inputs.unread?.[source] ?? NOT_READ[source] ?? `${source} was not read`;

function pooled(
  pool: Record<string, unknown> | undefined,
  key: string,
  source: VariableSource,
  inputs: RuleInputs,
): Resolved {
  if (!pool || !Object.hasOwn(pool, key))
    return unknown(reasonFor(source, inputs));
  return known(pool[key]);
}

export function resolveVariable(
  op: VariableOperand,
  inputs: RuleInputs,
): Resolved {
  const { source, key } = op;
  switch (source) {
    case "window": {
      const entry = inputs.window?.[key];
      if (!entry) return unknown(reasonFor(source, inputs));
      if (!entry.known) return entry;
      // The player keeps a nullish value unset and String()s the rest (rule-evaluation-context.service.ts:192-204).
      const v = entry.value;
      const value = v === null || v === undefined ? undefined : String(v);
      const literal = literalWindowParts(key);
      return literal.length > 0 && value === undefined
        ? {
            known: true,
            value,
            note: `the player splits the path at each "." and looks up ${literal.map((p) => `"${p}"`).join(", ")} as a name, so it is never set: write ${plainWindowPath(key)}`,
          }
        : known(value);
    }
    case "localStorage":
      return pooled(inputs.localStorage, key, source, inputs);
    case "sessionStorage":
      return pooled(inputs.sessionStorage, key, source, inputs);
    case "cookie":
      return pooled(inputs.cookie, key, source, inputs);
    case "augmentation": {
      const entry = inputs.augmentation?.[key];
      if (!entry) return unknown(reasonFor(source, inputs));
      return entry;
    }
    case "country":
      return inputs.country === undefined
        ? unknown(reasonFor(source, inputs))
        : inputs.country === null
          ? unknown(reasonFor(source, inputs))
          : known(inputs.country);
    case "element": {
      // resolveElementVariable (resolver.ts:85-89): `<pool key>.<exists|visible|text>`.
      const dot = key.indexOf(".");
      if (dot < 0) return known(undefined);
      const entry = inputs.elements?.[key.slice(0, dot)];
      if (!entry) return unknown(reasonFor(source, inputs));
      if (!entry.known) return entry;
      const field = key.slice(dot + 1);
      if (
        typeof entry.value === "object" &&
        entry.value !== null &&
        !Object.hasOwn(entry.value, field.split(".")[0] ?? field)
      ) {
        return unknown(`the element's ${field} is not read on the page`);
      }
      return known(getByPath(entry.value, field));
    }
    case "page":
    case "os":
    case "browser":
    case "device": {
      const from = inputs[source];
      if (!from) return unknown(reasonFor(source, inputs));
      const value = getByPath(from, key);
      return value === undefined && source !== "page"
        ? unknown(reasonFor(source, inputs))
        : known(value);
    }
    case "userActivity":
      if (key.trim() === "lastActivityTime") {
        return unknown(
          "the last activity time is kept in the Client's own storage",
        );
      }
      return inputs.userActivity
        ? known(getByPath(inputs.userActivity, key))
        : unknown(reasonFor(source, inputs));
    case "dateTime":
      return known(dateTime(key, inputs.now ?? new Date()));
    case "customScript": {
      if (inputs.customScript && Object.hasOwn(inputs.customScript, key)) {
        return known(inputs.customScript[key]);
      }
      // 5.x keys the condition by the script itself, run as an async rule script.
      const constant = constantScriptResult(key, "async-5x");
      return constant === undefined
        ? unknown(reasonFor(source, inputs))
        : {
            known: true,
            value: constant,
            note: `decided by reading the script: it always returns ${constant}`,
          };
    }
    case "screen":
    case "attribute":
      return known(undefined);
  }
}

export function resolveOperand(op: Operand, inputs: RuleInputs): Resolved {
  return op.kind === "literal" ? known(op.value) : resolveVariable(op, inputs);
}

/** Optional chaining, brackets, calls and spaces are JavaScript, which `readWindowPath` (window-ipc-handles.service.ts:41-46@3f3adba) does not run. */
const NOT_A_NAME = /[?()[\]\s]/;

function literalWindowParts(path: string): string[] {
  return path.split(".").filter((part) => NOT_A_NAME.test(part));
}

function plainWindowPath(path: string): string {
  return path
    .replace(/\?\./g, ".")
    .replace(/\[["']?([\w$]+)["']?\]/g, ".$1")
    .replace(/\(\)/g, "");
}
