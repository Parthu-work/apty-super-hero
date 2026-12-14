/**
 * What may be kept on the device with a capture (D-DR8): a state URL only
 * when it holds no withheld value, a selector only when every value in it
 * is identifier-shaped, and a click path only when its start URL and its
 * frame keys may be kept. A path the SE recorded keeps only its start's
 * origin and path: the rest of its URL often carries record values.
 */
import { isIdentifierShaped, toUrlShape } from "@apty/dom-snapshot";
import type { ClickPath } from "../application-crawl.js";
import type { RecordedPath } from "../dom-config/types.js";

const QUOTED = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
const ID_OR_CLASS = /[#.]((?:[^\s#.[\]:>+~,()"'\\]|\\.)+)/g;

function cssUnescape(value: string): string {
  return value.replace(/\\(.)/g, "$1");
}

/** Every value a selector carries: quoted attribute values, ids and classes. */
export function selectorValues(selector: string): string[] {
  const values: string[] = [];
  const unquoted = selector.replace(QUOTED, (_match, double, single) => {
    values.push(cssUnescape(double ?? single ?? ""));
    return '""';
  });
  for (const match of unquoted.matchAll(ID_OR_CLASS)) {
    values.push(cssUnescape(match[1]!));
  }
  return values.filter((value) => value !== "");
}

export function isCheckableSelector(selector: string): boolean {
  return selectorValues(selector).every(isIdentifierShaped);
}

/** The URL as is when nothing in it would be withheld, else null (that state cannot be revisited from the kept data). */
export function keepableUrl(url: string | null): string | null {
  if (!url) return null;
  const hashAt = url.indexOf("#");
  const base = hashAt < 0 ? url : url.slice(0, hashAt);
  const fragment = hashAt < 0 ? "" : url.slice(hashAt + 1);
  if (base.includes("?") || toUrlShape(base) !== base) return null;
  const parts = fragment.split(/[/?&=]/).filter(Boolean);
  return parts.every(isIdentifierShaped) ? url : null;
}

export function isKeepableFrameKey(frameKey: string): boolean {
  return frameKey === "top" || isIdentifierShaped(frameKey);
}

/**
 * The URL's origin and path, when they may be kept; the query and fragment are dropped.
 * @internal
 */
export function keepableStartUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return keepableUrl(`${parsed.origin}${parsed.pathname}`);
  } catch {
    return null;
  }
}

function stepsKeepable(
  steps: ReadonlyArray<{ frameKey: string; domPath: string }>,
): boolean {
  return steps.every(
    (step) =>
      isKeepableFrameKey(step.frameKey) && isCheckableSelector(step.domPath),
  );
}

/** The path when its start URL, frame keys and DOM paths may be kept (a recorded path's start cut to origin and path), else null. */
export function keepableClickPath(
  path: ClickPath | null | undefined,
): ClickPath | null {
  if (!path) return null;
  const startUrl = path.recorded
    ? keepableStartUrl(path.startUrl)
    : keepableUrl(path.startUrl);
  if (startUrl === null || !stepsKeepable(path.steps)) return null;
  return startUrl === path.startUrl ? path : { ...path, startUrl };
}

/**
 * A recorded path as it may be kept: its start cut to origin and path (or
 * null, after which the SE points it at the start again), and nothing at
 * all when a step's frame key or DOM path may not be kept.
 */
export function keepableRecordedPath(
  path: RecordedPath | undefined,
): RecordedPath | null {
  if (!path || !stepsKeepable(path.steps)) return null;
  return { ...path, startUrl: keepableStartUrl(path.startUrl) };
}
