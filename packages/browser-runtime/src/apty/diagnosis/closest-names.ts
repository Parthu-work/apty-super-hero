/**
 * The published names nearest to one the SE asked for, when none matches:
 * a typo ("annoucement"), other word order or a word left out.
 */

const MIN_SCORE = 0.5;

function normalized(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function bigrams(text: string): string[] {
  const squashed = text.replace(/ /g, "");
  const out: string[] = [];
  for (let at = 0; at < squashed.length - 1; at += 1) {
    out.push(squashed.slice(at, at + 2));
  }
  return out;
}

/** Sørensen–Dice over character pairs: forgiving of typos and spacing. */
function dice(a: string, b: string): number {
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.length === 0 || right.length === 0) return a === b ? 1 : 0;
  const pool = new Map<string, number>();
  for (const pair of right) pool.set(pair, (pool.get(pair) ?? 0) + 1);
  let shared = 0;
  for (const pair of left) {
    const remaining = pool.get(pair) ?? 0;
    if (remaining > 0) {
      shared += 1;
      pool.set(pair, remaining - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

/** The share of the asked words found in the name, in any order. */
function wordsCovered(asked: string, name: string): number {
  const words = asked.split(" ").filter(Boolean);
  if (words.length === 0) return 0;
  const named = new Set(name.split(" "));
  return words.filter((word) => named.has(word)).length / words.length;
}

/** @internal */
export function closestNames(
  query: string,
  names: readonly string[],
  max = 3,
): string[] {
  const asked = normalized(query);
  if (!asked) return [];
  const scored = [...new Set(names)]
    .map((name) => {
      const plain = normalized(name);
      return {
        name,
        score: Math.max(dice(asked, plain), wordsCovered(asked, plain)),
      };
    })
    .filter((entry) => entry.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return scored.slice(0, max).map((entry) => entry.name);
}

/** The evidence line that names them, or none when nothing is close. */
export function closestNamesLine(
  file: string,
  query: string,
  names: readonly string[],
): string[] {
  const close = closestNames(query, names);
  return close.length > 0
    ? [`${file}: closest names: ${close.map((n) => `“${n}”`).join(", ")}`]
    : [];
}
