/**
 * Checks an answer against the KB chunks its turn's search_kb calls
 * returned (KB-RAG K18): the setting-like phrases it names (quoted, or two
 * or more Title Case words) that no returned chunk holds. Deterministic,
 * no model call, and it never changes the answer's text: the side panel
 * underlines the phrases and lists them under the answer.
 */
import {
  containsPhrase as kbContainsPhrase,
  analyze as kbTerms,
  namedPhrases,
} from "../text/terms.js";

const CODE = /```[\s\S]*?(?:```|$)|`[^`\n]*`/g;
const MARKDOWN_LINK = /\[([^\]\n]*)\]\([^)\n]*\)/g;
const CITATION = /kb:\/\/\d+(?:#L[1-4])?/g;
const HEADING_MARK = /^#{1,6}\s+/gm;

/** Product and role names an answer may name; never a setting (K29, B6). */
const PRODUCT_NAMES = new Set([
  "apty",
  "apty studio",
  "apty admin",
  "apty support",
  "apty kb",
  "apty client",
  "kb owner",
  "confluence",
  "chrome",
  "edge",
]);

const isProductName = (phrase: string) =>
  PRODUCT_NAMES.has(phrase.toLowerCase().replace(/^the\s+/, ""));

const TITLE_WORDS = "[A-Z][\\w-]*(?: [A-Z][\\w-]*)*";
/** A menu path such as "Admin Portal → Applications → Settings" (K27, F2). */
const MENU_PATH = new RegExp(
  `${TITLE_WORDS}(?:\\s*(?:→|->|›|>|»)\\s*${TITLE_WORDS})+`,
  "g",
);
const PATH_SEPARATOR = /\s*(?:→|->|›|>|»)\s*/g;

/**
 * The menu paths and setting-like phrases an answer names (quoted, or two
 * or more Title Case words) that no chunk holds. With no chunks, as on a
 * model turn the KB returned no card for, every one is named.
 */
export function ungroundedPhrases(
  answer: string,
  chunks: readonly string[],
): string[] {
  if (!answer.trim()) return [];
  const prose = answer
    .replace(CODE, " . ")
    .replace(MARKDOWN_LINK, "$1")
    .replace(CITATION, " ")
    .replace(HEADING_MARK, "");
  const chunkTerms = chunks.map(kbTerms);
  const held = (phrase: string) =>
    chunkTerms.some((terms) => kbContainsPhrase(terms, phrase));
  // A path is grounded when a chunk holds each step; a step's first word
  // may be the sentence's verb ("Open Studio").
  const stepHeld = (step: string) =>
    held(step) || held(step.split(" ").slice(1).join(" "));
  const allPaths = [...prose.matchAll(MENU_PATH)].map((match) => match[0]);
  const paths = allPaths.filter(
    (path) => !path.split(PATH_SEPARATOR).every(stepHeld),
  );
  const pathWords = allPaths.map((path) =>
    path.replace(PATH_SEPARATOR, " ").toLowerCase(),
  );
  const phrases = namedPhrases(prose, { everyRun: true }).filter(
    (phrase) =>
      !isProductName(phrase) &&
      !held(phrase) &&
      !pathWords.some((words) => words.includes(phrase.toLowerCase())),
  );
  return [...new Set([...paths, ...phrases])];
}

const SENTENCE = /[^.!?\n]+[.!?]?/g;
const HEDGED_PLACE =
  /\b(?:may|might|could|should|would|probably|likely|usually|typically|often)\b(?:\s+\w+){0,3}?\s+(?:in|under|within|inside)\s+the\b/i;
const PLACE_NOUN =
  /\b(?:settings?|menu|tab|page|section|area|panel|configuration|portal|screen|dashboard)\b/i;

/**
 * K29, B6: on a model turn with no KB card, the sentences that guess where
 * a setting might be ("the toggle may be in the application settings"). A
 * turn whose cards were returned is left to `ungroundedPhrases`.
 */
export function ungroundedLocations(
  answer: string,
  chunks: readonly string[],
): string[] {
  if (chunks.length > 0) return [];
  const prose = answer.replace(CODE, " . ").replace(MARKDOWN_LINK, "$1");
  return [
    ...new Set(
      (prose.match(SENTENCE) ?? [])
        .map((sentence) => sentence.trim())
        .filter(
          (sentence) =>
            HEDGED_PLACE.test(sentence) && PLACE_NOUN.test(sentence),
        ),
    ),
  ];
}
