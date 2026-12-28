export type Fixer = "author" | "admin" | "apty" | "appOwner" | "client";

const OF_FIX: readonly [RegExp, Fixer][] = [
  [/\b(?:ask|report .* to|send .* to) Apty\b|\bfeature flags?\b/i, "apty"],
  [/\bCSP\b|\bCORS\b|Have the application|without authentication/, "appOwner"],
  [/\bIn (?:4\.x )?Admin\b/, "admin"],
  [/\bStudio\b/, "author"],
  [/\bAdmin\b/, "admin"],
  [/\bupdate the Client\b|\brepublish the Apty Client\b/i, "client"],
  [/\bpublish\b/i, "author"],
];

/** Who can do a fix, from the fix's own words; undefined when they name nobody. */
export function whoFixes(fix: string): Fixer | undefined {
  return OF_FIX.find(([said]) => said.test(fix))?.[1];
}
