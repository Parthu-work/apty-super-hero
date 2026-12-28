/**
 * The same problem said in the ways customers and SEs write: quotes or none,
 * lower case, slips, missing apostrophes, a polite opening, a long message,
 * and item names that hold kind words, digits, negations or other letters.
 */

/** `[kind, sentence, the symptom it must start]`; `%` is the item's name. */
export const PROBLEMS = [
  ["tooltip", "the % tooltip does not show", "S-TOOLTIP"],
  ["tooltip", "the % tooltip isn't visible to our users", "S-TOOLTIP"],
  ["launcher", "the % launcher does not appear", "S-LAUNCHER"],
  ["launcher", "users can't see the % launcher", "S-LAUNCHER"],
  ["validation", "the % validation does not work", "S-VALIDATION"],
  ["validation", "the % validation isn't showing its message", "S-VALIDATION"],
  ["announcement", "the % announcement does not show", "S-ANNOUNCE"],
  ["announcement", "the % announcement doesn't pop up", "S-ANNOUNCE"],
  ["workflow", "the % workflow is missing from the widget", "S-LIST"],
  ["workflow", "the % workflow isn't in the list", "S-LIST"],
  ["workflow", "the % workflow does not start by itself", "S-AUTO"],
  ["workflow", "the % workflow doesn't open when I click it", "S-LAUNCH"],
  ["workflow", "step 2 of the % workflow does not show", "S-STEP"],
  ["workflow", "the % workflow is stuck at step 2", "S-STEP"],
];

const quoted = (name) => `"${name}"`;
const bare = (name) => name;
const swapTwo = (word) =>
  word.length > 5
    ? `${word.slice(0, 3)}${word[4]}${word[3]}${word.slice(5)}`
    : word;

const say = (sentence, name) => sentence.replace("%", name);
const NOUN = /\b(tooltip|launcher|validation|announcement|workflow)\b/;

export const WAYS = {
  quoted: (s, n) => say(s, quoted(n)),
  "single quotes": (s, n) => say(s, `'${n}'`),
  "curly quotes": (s, n) => say(s, `“${n}”`),
  "no quotes": (s, n) => say(s, bare(n)),
  "lower case": (s, n) => say(s, bare(n)).toLowerCase(),
  "upper case": (s, n) => say(s, bare(n)).toUpperCase(),
  "no apostrophes": (s, n) => say(s.replaceAll("'", ""), quoted(n)),
  "curly apostrophes": (s, n) => say(s.replaceAll("'", "’"), quoted(n)),
  "a slip in the noun": (s, n) => say(s.replace(NOUN, swapTwo), quoted(n)),
  "polite opening": (s, n) =>
    `Hi team, hope you are well. Could you please check why ${say(s, quoted(n))}? Thanks!`,
  "no punctuation": (s, n) => `hi team need help ${say(s, bare(n))} pls check`,
  "customer paragraph": (s, n) =>
    `Hello,\n\nWe went live last week and most of it works. Since this morning, though, ${say(s, quoted(n))}. It happens for several people in our finance department, in Chrome and in Edge. We already cleared the cache.\n\nPlease advise.\n\nKind regards`,
};

/** Names that read like something else; each must be taken whole. */
export const AWKWARD_NAMES = [
  "Widget tour",
  "New launcher guide",
  "Workflow for tooltips",
  "Do not close the period",
  "Q4 2026 close",
  "401(k) enrolment",
  "Créer une opportunité",
  "Überstunden erfassen",
  "請求書の作成",
  "Save & submit",
  "Step 2 approval",
  "Why it fails",
];
