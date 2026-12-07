/**
 * The IDs the panel's cases used (tenant, application, environment, user,
 * chat), held in memory only, so every string that leaves the panel can
 * drop them by value. Shape rules alone miss a 4.x tenant key, an
 * 8-character code (apty-assist player3.0/src/inject-template.js:17@bbb4cbc5).
 */

/** A shorter ID (a 4.x environment "1") would match any count; it goes only in its scoped form (`env-1`). */
const MIN_LENGTH = 3;
const MAX_KEPT = 200;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const known = new Set<string>();
let pattern: RegExp | undefined;

export function rememberCaseIds(...ids: ReadonlyArray<string | undefined>) {
  for (const raw of ids) {
    const id = raw?.trim();
    if (!id || id.length < MIN_LENGTH || known.has(id)) continue;
    known.add(id);
    if (known.size > MAX_KEPT) {
      known.delete(known.values().next().value as string);
    }
    pattern = undefined;
  }
}

/** The text with every remembered ID, as a whole token, read as `[id]`. */
export function withoutKnownIds(text: string): string {
  if (known.size === 0) return text;
  pattern ??= new RegExp(
    `(?<![A-Za-z0-9])(?:${[...known]
      .sort((a, b) => b.length - a.length)
      .map((id) => id.replace(ESCAPE, "\\$&"))
      .join("|")})(?![A-Za-z0-9])`,
    "g",
  );
  return text.replace(pattern, "[id]");
}

/** @internal */
export function forgetCaseIds() {
  known.clear();
  pattern = undefined;
}
