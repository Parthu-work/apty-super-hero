/**
 * What may be kept on the device with a capture (D-DR8): a state URL only
 * when it holds no withheld value, a selector only when every value in it
 * is identifier-shaped, and a click path only when its start URL and its
 * frame keys may be kept.
 */
import { isIdentifierShaped, toUrlShape } from "@apty/dom-snapshot";
import type { ClickPath } from "../application-crawl.js";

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

/** The path as is when its start URL, frame keys and DOM paths may be kept, else null. */
export function keepableClickPath(
  path: ClickPath | null | undefined,
): ClickPath | null {
  if (!path || keepableUrl(path.startUrl) === null) return null;
  const keepable = path.steps.every(
    (step) =>
      isKeepableFrameKey(step.frameKey) && isCheckableSelector(step.domPath),
  );
  return keepable ? path : null;
}
