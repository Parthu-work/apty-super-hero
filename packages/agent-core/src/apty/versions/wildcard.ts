/**
 * An environment URL pattern as both players read it: special characters
 * escaped, `*` as any text, matched anywhere in the URL (unanchored).
 * 5.x: apty-dap:packages/libs/client/tool-items-schema/src/helpers/active-application.helpers.ts:3-7@3f3adba;
 * 4.x: apty-assist:player3.0/src/shared/helpers/url-helpers.ts:82-105@bbb4cbc.
 *
 * The players build `new RegExp(escaped.replace(/\*\/g, ".*"))`. Patterns can
 * come from the page (4.x `data-app-urls`), and many `*` make that regex
 * backtrack for seconds in the Agent's own context, so this finds the
 * literal pieces between the stars in order instead: an unanchored
 * `a.*b.*c` matches exactly when `a`, `b` and `c` occur in that order,
 * and taking each piece's first occurrence after the previous one finds
 * such an order whenever one exists. URLs hold no line breaks, which `.`
 * would not cross.
 */
export function wildcardMatches(pattern: string, url: string): boolean {
  if (!pattern || !url) return false;
  let from = 0;
  for (const piece of pattern.split("*")) {
    if (piece === "") continue;
    const at = url.indexOf(piece, from);
    if (at < 0) return false;
    from = at + piece.length;
  }
  return true;
}

/**
 * `new RegExp("^" + escaped.replace(/\*\/g, ".*") + "$")`: the whole text,
 * not a part of it (a pattern's host, a CORS origin). The first piece must
 * start the text and the last must end it; the middle ones are found in
 * order between them, as `wildcardMatches` does, so it never backtracks.
 */
export function wildcardMatchesWhole(pattern: string, text: string): boolean {
  const pieces = pattern.split("*");
  if (pieces.length === 1) return pattern === text;
  const first = pieces[0] ?? "";
  const last = pieces[pieces.length - 1] ?? "";
  if (first.length + last.length > text.length) return false;
  if (!text.startsWith(first) || !text.endsWith(last)) return false;
  const end = text.length - last.length;
  let from = first.length;
  for (const piece of pieces.slice(1, -1)) {
    if (piece === "") continue;
    const at = text.indexOf(piece, from);
    if (at < 0 || at + piece.length > end) return false;
    from = at + piece.length;
  }
  return true;
}
