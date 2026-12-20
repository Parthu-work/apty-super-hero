/**
 * What a stored selector reads that a translated page changes: the
 * element's visible text (jQuery `:contains`, XPath `text()` or the node's
 * own string) and the localized attributes `aria-label`, `title`,
 * `placeholder` and `alt`. Both players run the stored selector as written
 * (apty-dap `libs/client/element-identification/src/select.ts`; apty-assist
 * `player3.0/src/shared/helpers/element-identification.helpers.ts:254-287`),
 * and 5.x Studio builds its jQuery selection from the text only, with
 * `useTextOnly` (apty-dap `libs/client/element-identification/src/match.ts:39-41`).
 * Only an attribute compared with a value counts: `[title]` alone holds in
 * every language.
 */
import { type Rec, records, text } from "./pack-kit.js";

export type SelectorFormat = "css" | "jquery" | "xpath";

/** @internal */
export const VISIBLE_TEXT = "visible text";

const LOCALIZED = "aria-label|title|placeholder|alt";
const QUOTED = /(["'])(?:\\.|(?!\1)[^\\])*\1/g;
const CSS_ATTRIBUTE = new RegExp(`\\[\\s*(${LOCALIZED})\\s*[~|^$*]?=`, "gi");
const XPATH_ATTRIBUTE = new RegExp(`@(${LOCALIZED})\\s*(?:!?=|,)`, "gi");
const CONTAINS = /:contains\s*\(/i;
const XPATH_TEXT = [
  /\btext\s*\(\s*\)/,
  /\b(?:contains|starts-with|normalize-space|string)\s*\(\s*(?:\.\s*[,)]|\))/,
  /\[\s*\.\s*!?=/,
];

/** What the selector reads that changes with the page's language, in reading order; empty when nothing does. */
export function languageBound(
  selector: string,
  format: SelectorFormat,
): string[] {
  const bare = selector.replace(QUOTED, '""');
  const found: string[] = [];
  const add = (what: string) => {
    const name = what.toLowerCase();
    if (!found.includes(name)) found.push(name);
  };
  if (format === "xpath") {
    if (XPATH_TEXT.some((re) => re.test(bare))) add(VISIBLE_TEXT);
    for (const m of bare.matchAll(XPATH_ATTRIBUTE)) add(m[1] ?? "");
  } else {
    if (CONTAINS.test(bare)) add(VISIBLE_TEXT);
    for (const m of bare.matchAll(CSS_ATTRIBUTE)) add(m[1] ?? "");
  }
  return found;
}

/** "visible text and aria-label", for a row. */
export function boundText(bound: readonly string[]): string {
  if (bound.length <= 1) return bound[0] ?? "";
  return `${bound.slice(0, -1).join(", ")} and ${bound[bound.length - 1]}`;
}

/** The 5.x item's languages: its own text rows, and the enabled languages when application-locales.json was read. */
export function contentLanguages5x(item: Rec, appLocales?: unknown): string[] {
  const own = records(item.locales).flatMap((r) => text(r.locale) ?? []);
  const enabled = records(appLocales)
    .filter((r) => r.enabled === true)
    .flatMap((r) => text(r.localeCode) ?? []);
  return [...new Set([...own, ...enabled])];
}

/** The 4.x flow's languages: the locale IDs its name has text in (`flow.name[localeId]`), and langs.json when read. */
export function contentLanguages4x(flow: Rec, langs?: unknown): string[] {
  const name = flow.name;
  const own =
    name && typeof name === "object"
      ? Object.entries(name as Rec)
          .filter(([, v]) => typeof v === "string" && v.trim() !== "")
          .map(([id]) => id)
      : [];
  const listed = records(langs).flatMap((l) =>
    l.id == null ? [] : [String(l.id)],
  );
  return [...new Set([...own, ...listed])];
}
