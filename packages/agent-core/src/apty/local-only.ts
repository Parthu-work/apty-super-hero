/**
 * Values the checks need on the device that the redaction blanks: a picked
 * element's `screenToken` and the application's `screenTokenFunction` (owner
 * Q2, 2026-12-04). They are read from a body before redaction, kept beside
 * its redacted JSON, and put back only for the screen checks (ST5-08,
 * SEL-14) and the scripts' parse (SCR-15). The JSON every other reader gets,
 * a model and Copy for support among them, stays redacted.
 *
 * Owner A3 (2026-12-05) adds one more: the 4.x `widgetSessionTracker` flag,
 * a top-level key of `feature-flag.json` whose name the redaction masks, kept
 * whole (as JSON) for D-41 alone.
 */
export const LOCAL_ONLY_KEYS: ReadonlySet<string> = new Set([
  "screenToken",
  "screenTokenFunction",
]);

/** Top-level keys kept whole, whatever their type (owner A3). */
const LOCAL_ONLY_TOP_KEYS: ReadonlySet<string> = new Set([
  "widgetSessionTracker",
]);

export interface LocalOnlyValue {
  path: ReadonlyArray<string | number>;
  value: string;
  /** `value` is the JSON text of a value of any type. */
  json?: true;
}

const MAX_DEPTH = 32;

export function localOnlyValues(json: unknown): LocalOnlyValue[] {
  const found: LocalOnlyValue[] = [];
  const walk = (node: unknown, path: Array<string | number>) => {
    if (path.length > MAX_DEPTH || node === null || typeof node !== "object")
      return;
    if (Array.isArray(node)) {
      for (const [index, child] of node.entries())
        walk(child, [...path, index]);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (path.length === 0 && LOCAL_ONLY_TOP_KEYS.has(key)) {
        const text = JSON.stringify(child);
        if (text !== undefined) {
          found.push({ path: [key], value: text, json: true });
        }
      } else if (LOCAL_ONLY_KEYS.has(key) && typeof child === "string") {
        found.push({ path: [...path, key], value: child });
      } else {
        walk(child, [...path, key]);
      }
    }
  };
  walk(json, []);
  return found;
}

/** The local-only values in a JSON text; none when it holds no such key or is not JSON. */
export function localOnlyValuesOfText(text: string): LocalOnlyValue[] {
  if (!text.includes("screenToken") && !text.includes("widgetSessionTracker"))
    return [];
  try {
    return localOnlyValues(JSON.parse(text));
  } catch {
    return [];
  }
}

/**
 * A copy of the redacted JSON with each local-only value back where the
 * redaction left a string at its path; the JSON given is not changed.
 */
export function withLocalOnly(
  json: unknown,
  values: readonly LocalOnlyValue[],
): unknown {
  if (values.length === 0) return json;
  const copy: unknown = JSON.parse(JSON.stringify(json));
  for (const { path, value, json } of values) {
    // JSON.parse makes these own keys, so a path can name them; no value is
    // put back through one. The checks stay inline: CodeQL
    // (js/prototype-polluting-assignment) reads only a comparison guarding
    // the access as a sanitizer.
    const key = path[path.length - 1];
    let node: unknown = copy;
    for (const step of path.slice(0, -1)) {
      if (
        step === "__proto__" ||
        step === "constructor" ||
        step === "prototype" ||
        node === null ||
        typeof node !== "object"
      ) {
        node = undefined;
        break;
      }
      node = (node as Record<string | number, unknown>)[step];
    }
    if (
      key === undefined ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype" ||
      node === null ||
      typeof node !== "object"
    )
      continue;
    const holder = node as Record<string | number, unknown>;
    if (Object.hasOwn(holder, key) && typeof holder[key] === "string")
      holder[key] = json ? JSON.parse(value) : value;
  }
  return copy;
}
