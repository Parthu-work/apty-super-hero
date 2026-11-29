/**
 * The quality check on a model's answer (SE flow WP12 item 4): pure, no
 * model. The answer is split into claims (sentences naming an Apty setting,
 * file, field, item, rule or menu); each needs a citation that resolves in
 * this case, its phrases must be held by the cards it was given, it must
 * not contradict a decided check, and it must not rest only on the other
 * version's cards.
 */
import type { ChecklistRow } from "../case-run/rows.js";
import { ungroundedLocations, ungroundedPhrases } from "./grounding.js";

export interface Claim {
  text: string;
  kb: string[];
  checks: string[];
  code: string[];
}

const KB_CITE = /kb:\/\/(\d+)(?:#L([1-4]))?/g;
const CHECK_CITE = /check:\/\/([A-Za-z0-9/_-]+)/g;
const CODE_CITE = /code:\/\/([\w-]+):([\w./@-]+):(\d+)/g;
/** A sentence ends at . ! ? followed by space or the end, so a citation's "a.ts:12" stays whole. */
const SENTENCE = /[^\n]+?(?:[.!?]+(?=\s|$)|$)/g;
const ANY_CITE = /\b(?:kb|check|code):\/\//;

/** What makes a sentence a claim about Apty: a file, a quoted name, a menu path, or a setting word. */
const APTY_TERMS =
  /\.json\b|["“][^"”]{2,}["”]|(?:→|->|›)|\b(?:setting|toggle|option|rule|segment|field|file|menu|tab|publish(?:ed|ing)?|studio|admin|widget|workflow|flow|step|launcher|tooltip|environment|locale|language|frequency|trigger)s?\b/i;

const all = (re: RegExp, text: string, group = 0) =>
  [...text.matchAll(re)].map((m) => m[group] ?? m[0]);

/** The answer's claims, each with the citations written in it. */
export function claimsOf(answer: string): Claim[] {
  return (answer.match(SENTENCE) ?? [])
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && (APTY_TERMS.test(s) || ANY_CITE.test(s)))
    .map((text) => ({
      text,
      kb: all(KB_CITE, text, 1),
      checks: all(CHECK_CITE, text, 1),
      code: all(CODE_CITE, text).map((c) => c.replace(/^code:\/\//, "")),
    }));
}

/** A `code://repo:path:line` the allow-list holds: its repo and path start with an allowed prefix. */
export function codeCiteAllowed(
  cite: string,
  allowlist: readonly string[],
): boolean {
  const [repo, path] = cite.split(":");
  return allowlist.some((prefix) => `${repo}:${path}`.startsWith(prefix));
}

const SAYS_FINE =
  /\b(?:no (?:issue|problem)|is (?:fine|ok|correct|published|visible|shown|in (?:the|its) segment)|passes|works|is not hidden)\b/i;
const SAYS_BROKEN =
  /\b(?:fails?|is (?:missing|broken|hidden|not published|not visible|wrong)|cannot|does not (?:show|start|open))\b/i;

export interface QualityInput {
  answer: string;
  /** Page IDs of the cards returned this turn, and their text. */
  kbCards: ReadonlyMap<
    string,
    { text: string; version: "4.x" | "5.x" | "unknown" }
  >;
  /** The case's rule IDs and their rows. */
  rows: readonly ChecklistRow[];
  codeAllowlist: readonly string[];
  version: "4.x" | "5.x" | "unknown";
}

export interface QualityResult {
  passed: boolean;
  unsupported: Array<{
    claim: string;
    why:
      | "uncited"
      | "unresolved"
      | "ungrounded"
      | "contradicts"
      | "other_version";
  }>;
}

export function qualityCheck(input: QualityInput): QualityResult {
  const unsupported: QualityResult["unsupported"] = [];
  const caseRules = new Map<string, ChecklistRow>();
  for (const row of input.rows) if (row.ruleId) caseRules.set(row.ruleId, row);
  const chunks = [...input.kbCards.values()].map((c) => c.text);
  for (const claim of claimsOf(input.answer)) {
    const cites = claim.kb.length + claim.checks.length + claim.code.length;
    if (cites === 0) {
      unsupported.push({ claim: claim.text, why: "uncited" });
      continue;
    }
    const resolves =
      claim.kb.some((id) => input.kbCards.has(id)) ||
      claim.checks.some((id) => caseRules.has(id)) ||
      claim.code.some((c) => codeCiteAllowed(c, input.codeAllowlist));
    if (!resolves) {
      unsupported.push({ claim: claim.text, why: "unresolved" });
      continue;
    }
    const contradicted = claim.checks.some((id) => {
      const row = caseRules.get(id);
      if (!row) return false;
      return (
        (row.status === "fail" &&
          SAYS_FINE.test(claim.text) &&
          !SAYS_BROKEN.test(claim.text)) ||
        (row.status === "pass" &&
          SAYS_BROKEN.test(claim.text) &&
          !SAYS_FINE.test(claim.text))
      );
    });
    if (contradicted) {
      unsupported.push({ claim: claim.text, why: "contradicts" });
      continue;
    }
    const onlyKb = claim.checks.length === 0 && claim.code.length === 0;
    if (
      onlyKb &&
      input.version !== "unknown" &&
      claim.kb.every((id) => {
        const v = input.kbCards.get(id)?.version;
        return v !== undefined && v !== "unknown" && v !== input.version;
      })
    ) {
      unsupported.push({ claim: claim.text, why: "other_version" });
      continue;
    }
    if (claim.kb.length > 0 && onlyKb) {
      const ungrounded = [
        ...ungroundedPhrases(claim.text, chunks),
        ...ungroundedLocations(claim.text, chunks),
      ];
      if (ungrounded.length > 0)
        unsupported.push({ claim: claim.text, why: "ungrounded" });
    }
  }
  return { passed: unsupported.length === 0, unsupported };
}
