/**
 * Maps an SE's message to a check pack with plain patterns, the same way
 * `tool-relevance.ts` picks tool groups: a message that names a content kind
 * and says it is not visible is a content check; one that says the widget
 * itself is missing, or works in one environment or on some pages only, is a
 * widget check; one that quotes a message the KB cards name, or asks about
 * CSP, CORS, Apty's 404s or the errors in the logs, is a logs check; one
 * that names an item and says Apty cannot find its element, or that it sits
 * on the wrong one, is a selector check; one that says nothing can be
 * selected on the page is a page check; a how-to question, a request to
 * investigate that only mentions the console or the network, or anything
 * else is left to the model.
 */

import type { HandoffId, SymptomId } from "@apty/agent-core";
import type { Excess, Look, Reported } from "./check-group.js";
import {
  type Handoff,
  handoffMatching,
  handoffOf,
  PLATFORM_WORDS,
} from "./handoffs.js";
import { LANGUAGE_CODES } from "./languages.js";
import { type Permalink, permalinkIn } from "./launch-5x.js";
import {
  failsOnPage,
  isAboutOwnScript,
  outOfReach,
  saysItself,
} from "./out-of-reach.js";
import { kindOfRoute, type RouteId, routeSpec } from "./route-ids.js";
import type { ContentKind } from "./types.js";
import { isVague, kindSaid, widelyRead } from "./wide-wording.js";
import {
  BLANK_ICON,
  isUnderPage,
  leadingRoute,
  reportsTrouble,
  wordedRoute,
} from "./wording.js";

export type Route =
  | {
      packId: "content-not-visible";
      kind: ContentKind;
      /** The item's name or sourceId, when the message gives one. */
      query?: string;
      /** The language the message names, as a code ("fr"). */
      language?: string;
      /** SE flow WP8: a workflow that does not start by itself, or does not open. */
      symptom?: "S-AUTO" | "S-LAUNCH";
      /** The name is a 4.x onboarding task's, which flow.json never holds. */
      onboarding?: true;
      /** SE flow WP8: the Apty link the SE pasted, as the player parses it. */
      permalink?: Permalink;
      /** The message asks about the item's rules: the result lists them (`item-rules.ts`). */
      rules?: true;
      /** It only asks what they are, reporting no problem: the result is not framed as a failure. */
      rulesOnly?: true;
      excess?: RouteExcess;
      /** The name as typed, when `query` is the only published name that contains it. */
      typed?: string;
      /** `query` is the only published item of the kind; the message names none. */
      onlyOne?: true;
      /** The kind the message calls the item, when only another kind has it. */
      saidKind?: ContentKind;
    }
  | { packId: "widget-not-visible" }
  | {
      packId: "element-not-found";
      kind: ContentKind;
      query?: string;
      /** The workflow step the message names, 1-based. */
      step?: number;
      /** The name as typed, when `query` is the only published name that contains it. */
      typed?: string;
      /** `query` is the only published item of the kind; the message names none. */
      onlyOne?: true;
      /** The kind the message calls the item, when only another kind has it. */
      saidKind?: ContentKind;
      /** The message is about Studio capturing the element (CAP rows). */
      capture?: true;
    }
  | { packId: "page-readiness" }
  | {
      packId: "logs-and-errors";
      /** The message suspects Apty of the application's 404s (JA 1496645781). */
      about404?: boolean;
      excess?: RouteExcess;
    };

/** The message complains of too much of the item, not of its absence. */
type RouteExcess = NonNullable<ReturnType<typeof routeSpec>["excess"]>;

const KIND_WORDS: Array<[ContentKind, RegExp]> = [
  ["workflow", /\b(work)?flows?\b/],
  ["tooltip", /\btool-?tips?\b/],
  ["launcher", /\blaunchers?\b/],
  ["announcement", /\bannouncements?\b/],
  ["validation", /\bvalidations?\b/],
  ["checklist", /\b(checklists?|learning paths?)\b/],
  // From NEW_PANEL_FROM the help library is the panel's Resources page, a tab
  // of its own only with the AI assistant off (G5-11 says so).
  [
    "knowledgeContent",
    /\b(knowledge (content|centre|center|base|links?|articles?|pages?)|help (?:articles?|docs|documents)|help library|resource library|resources? (?:tab|page|section)|kc)\b/,
  ],
];

export const KIND_NOUN =
  "(?:work)?flows?|tool-?tips?|launchers?|announcements?|validations?|checklists?";

const NOT_VISIBLE = new RegExp(
  [
    "(?:\\bnot|n't|\\bnever|\\bno longer)\\b[^.?!]{0,40}\\b(?:visible|showing|show(?:n)?|appear(?:ing)?|displayed?|listed|load(?:ing|ed)?|in the widget|in the list)\\b",
    "\\b(?:can't|cannot|can not|could not|couldn't|unable to|not able to)\\s+(?:see|find|view)\\b",
    // As a state, not a verb with an object: "is missing", "hidden from the
    // widget", not "is missing a step" or "a hidden field".
    "\\b(?:missing|hidden|disappeared|gone)(?=\\s*(?:$|[.,!?;:)]|(?:from|in|on|for|after|since|again|now|today|when|until)\\b))",
  ].join("|"),
);

const HOW_TO_WORDING =
  /^\s*(?:how (?:do|does|can|could|would|will|to|should|is|are)|what (?:is|are|does|do|should|would)|where (?:do|does|can|is|are)|explain|tell me (?:how|about)|(?:can|could) you explain|(?:should|would|could|can) (?:i|we|a|an|the)\b|is it possible|is there a way|(?:can|could) you (?:show|tell|help)|write|draft(?= (?:a|an|the|me|us|some)\b)|give me)\b/;
/**
 * "How to plan reports workflow is not visible": an item whose name opens
 * like a question, then a state of it. "How to make a workflow not
 * visible" has no "is", so it stays a how-to.
 */
const STATED_PROBLEM = new RegExp(
  `\\b(?:${KIND_NOUN})\\s+(?:(?:is|are|was|were|does|do|did|will)\\s+(?:not|never|no longer)\\b|(?:isn't|aren't|wasn't|weren't|doesn't|won't)\\b)`,
);
/** "What is wrong with Close Books" reports a problem. */
const WHAT_IS_WRONG =
  /^\s*what(?:'s| is| has| went| happened| could be| can be)? (?:wrong|happening|going (?:on|wrong)|the (?:problem|issue)|gone wrong|to)\s+(?:with|to|on)\b|^\s*what happened to\b/;
/** "Can you tell me why X is not visible" reports it too. */
const ASKS_WHY =
  /^\s*(?:please )?(?:can|could) (?:you|someone|anyone|we|i) (?:tell|help|show|explain|find out|see|check|know)(?: (?:me|us|to me|to us))?(?: (?:understand|see|work out|figure out))? why\b/;
/** "Can the icon be on the left, we set it and it stays on the right": asked, then reported. */
const THEN_FAILS =
  /[,;.] ?(?:[^.?!]{0,60}\b)?(?:but|and|yet|still) (?:it|they|that|this) (?:still |always |just |only )?(?:stays?|remains?|keeps?|never|won't|fails?|(?:does|is|are|do|did)(?:n't| not))\b/;
/** "What do the logs say" asks to read them, not how they work. */
const ASKS_WHAT_LOGS_SAY =
  /^\s*what (?:is|are|does|do)\b[^.?!]{0,30}\b(?:logs?|console)\b[^.?!]{0,30}\b(?:say|show|tell)\b/;
const HOW_TO = {
  test: (lower: string) =>
    HOW_TO_WORDING.test(lower) &&
    !STATED_PROBLEM.test(lower) &&
    !ASKS_WHAT_LOGS_SAY.test(lower) &&
    !ASKS_WHY.test(lower) &&
    !WHAT_IS_WRONG.test(lower) &&
    !THEN_FAILS.test(lower),
};

const QUOTED = /(?:^|[\s(])["“'‘]([^"”'’\n]{2,80})["”'’](?=$|[\s.,!?;:)])/;
const CALLED =
  /\b(?:called|named|titled)\s+(.{2,60}?)(?=\s+(?:is|isn't|was|does|doesn't|did|didn't|has|not|won't|in|on|for)\b|[.,!?]|$)/i;
/** Where the first kind noun starts, after the whitespace before it. */
const KIND_AFTER_NAME = new RegExp(`(?<=\\s)(?:${KIND_NOUN})\\b`, "i");
/** Where an item's name starts: after "the", "our", or "rule(s) for/of/on". */
const DETERMINER = /\b(?:the|our)\s+|\brules?\s+(?:for|of|on)\s+(?:the\s+)?/gi;
/** Words that open a message before a name with no determiner: "why Set up team defaults workflow…". */
const OPENER =
  /^(?:\s*(?:why|hi|hey|hello|please|so|also|now|and|but)\b[\s,]*)+/i;
/** A name with no determiner is taken only if none of its words reads as a sentence or a pronoun. */
const NOT_IN_BARE_NAME = new Set(
  "not never no nothing see sees find view show shows showing shown open click get have has had do does did done can cant could will wont would should is isnt are arent was wasnt were i we they you he she it my our their your user users customer customers apty widget page this that these those some all any every each why when where what which who".split(
    " ",
  ),
);

function bareName(before: string): string | undefined {
  const name = before.replace(OPENER, "").trim();
  const words = name.toLowerCase().replace(/['’]/g, "").split(/\s+/);
  if (words.length > 6 || words.some((w) => NOT_IN_BARE_NAME.has(w))) {
    return undefined;
  }
  return name;
}
const KIND_ONLY = new RegExp(`^(?:${KIND_NOUN})$`, "i");
/** "Create a lead fails at step 2": steps belong to workflows. */
const FAILS_AT_STEP =
  /\b(?:fails?|failing|failed|breaks?|broke)\s+(?:at|on|in)\s+step\s+\d{1,3}\b/;
const NAME_FAILING_AT_STEP =
  /^\s*(?=\S)(?:the\s+)?(.{2,60}?)\s+(?:fails?|failing|failed|breaks?|broke)\s+(?:at|on|in)\s+step\b/i;

/** One kind's own nouns, for a message that names two kinds and the SE chose one (owner 3b). */
const NOUN_OF: Partial<Record<ContentKind, RegExp>> = {
  workflow: /(?<=\s)(?:work)?flows?\b/i,
  tooltip: /(?<=\s)tool-?tips?\b/i,
  launcher: /(?<=\s)launchers?\b/i,
  announcement: /(?<=\s)announcements?\b/i,
  validation: /(?<=\s)validations?\b/i,
  checklist: /(?<=\s)(?:checklists?|learning paths?)\b/i,
};

/**
 * The words between the kind noun and the nearest "the" or "our" before it:
 * "the selector for the Save tooltip" names "Save", not "selector for the Save".
 * With a kind, that kind's noun when the message has one.
 */
function nameBeforeKind(
  message: string,
  kind?: ContentKind,
  bare = false,
): string | undefined {
  const own = kind ? NOUN_OF[kind]?.exec(message)?.index : undefined;
  const kindAt = own ?? KIND_AFTER_NAME.exec(message)?.index;
  if (kindAt === undefined) return undefined;
  const before = message.slice(0, kindAt);
  let start: number | undefined;
  for (const match of before.matchAll(DETERMINER)) {
    start = match.index + match[0].length;
  }
  if (start === undefined && !bare) return undefined;
  const name =
    start === undefined ? bareName(before) : before.slice(start).trim();
  if (name === undefined) return undefined;
  return name.length >= 2 && name.length <= 60 ? name : undefined;
}
/** What an item does, after its name: "the workflow Close the books skips steps". */
const DOES =
  "starts?|started|stops?|stopped|skips?|skipped|goes|went|opens?|opened|jumps?|jumped|never|keeps?|shows?|showed|runs?|ran|plays?|played|fails?|failed|breaks?|broke|gets?|got|repeats?|appears?|appeared|comes?|came|loads?|loaded|ends?|ended|closes?|closed|disappears?|disappeared|hangs?|freezes?|moves?|floats?|sits?|works?|worked|stays?|stayed|remains?|takes?|took|cannot|can't|can|could|couldn't|will|only|always|still|no longer|step|split|after|before|when|on|in|for|but|and|has|had|is|was";
const AFTER_KIND = new RegExp(
  `\\b(?:${KIND_NOUN})\\s+(?!(?:${DOES})\\b)(?!is\\b|isn't\\b|are\\b|was\\b|does\\b|doesn't\\b|not\\b|in\\b|on\\b|for\\b|that\\b|which\\b)(\\S.{1,59}?)\\s+(?:is|isn't|was|does|doesn't|did|didn't|won't|has|are)\\b`,
  "i",
);
/**
 * The title-case words right after the kind noun, up to what the item does.
 * Only a capital or a digit starts it, so "the workflow after the update
 * stops" names nothing.
 */
const TITLED_AFTER_KIND = new RegExp(
  `\\b(?:[Ww]ork)?(?:[Ff]low|[Tt]ool-?[Tt]ip|[Ll]auncher|[Aa]nnouncement|[Vv]alidation|[Cc]hecklist)s?\\s+([\\p{Lu}\\d][^.?!,;:\\n]{1,60}?)(?=\\s+(?:${DOES})\\b|\\s*(?:[.?!,;:\\n]|$))`,
  "u",
);
function titledAfterKind(message: string): string | undefined {
  return TITLED_AFTER_KIND.exec(message)?.[1];
}
const NOT_A_NAME =
  /^(?:my|our|the|a|an|this|that|new|published|apty|its|progress|ballo?on|bubble|steps?|pop-?up)$/i;
/**
 * Words for what an item shows or how often, never an item's name: "the
 * success message", "the survey", "monthly". Quoted, they are a name.
 */
const GENERIC_NOUN =
  /^(?:auto[- ]?(?:play|start|launch|trigger)|(?:(?:saved|the|a|an|my|our|this|that|same|step|success|error|completion|thank you|general|apty|end|final|last|first|next|every|some|all|other|another|one|two|both|main|custom|published|new|old|whole|entire|auto|help)\s+)*(?:messages?|surveys?|ballo?ons?|bubbles?|buttons?|highlights?|highlighting|monthly|weekly|daily|once|yearly|pop-?ups?|content|items?|elements?|fields?|icons?|images?|videos?|media|links?|steps?|texts?|titles?|guides?|users?|people|pages?|tabs?|screens?|urls?|segments?|rules?|scripts?|general|checklist|themes?|colou?rs?|fonts?|languages?|translations?|reports?|resources|modals?|banners?|tours?|walk-?throughs?|frames?|iframes?|selectors?|application|app|site|environment|feature|setting|option|config(?:uration)?|version|client|player|extension|condition|schedule|recurrence|priority|order|branch|split|wait|delay|saved))$/i;
const POSSESSIVE = /['’]s?$/;
/** A trailing "step 3" on a name; one leading whitespace, so the scan stays linear on free text. */
const TRAILING_STEP = /(?:^|\s)(?:at\s{1,5})?step\s{1,5}\d{1,3}$/i;
const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
const ORDINAL = `(?:${ORDINALS.join("|")}|\\d{1,3}(?:st|[nr]d|th))`;
/** "first step of", "step 2 in the": the step, not the item's name (a typed "first step of testing workflow"). */
const LEADING_STEP = new RegExp(
  `^(?:the\\s+)?(?:${ORDINAL}\\s+step|step\\s+\\d{1,3})\\s+(?:of|in|on|from)\\s+(?:the\\s+|our\\s+)?`,
  "i",
);

/** Double quote marks left at a name's ends; apostrophes stay for `POSSESSIVE`. */
const QUOTE_MARKS = new Set(['"', "“", "”"]);

/** Trims them by character, not by regex, so the scan stays linear. */
function withoutStrayQuotes(name: string): string {
  let start = 0;
  let end = name.length;
  while (start < end && QUOTE_MARKS.has(name.charAt(start))) start++;
  while (end > start && QUOTE_MARKS.has(name.charAt(end - 1))) end--;
  return name.slice(start, end);
}

/** A pasted 5.x step log names its workflow by ID: "Step … in workflow 019f… is broken". */
const LOGGED_FLOW_ID =
  /\bstep [\w-]{1,64} in (?:work)?flow ([0-9a-f][0-9a-f-]{7,63}) is broken\b/i;

/** Where an unquoted name ends and what is wrong with it begins: "Owner help | does not". */
const NAME_STOP =
  /\s+(?:(?:does|do|did|is|are|was|were|will|would|has|have|can|could)\s+(?:not|never|no longer)|(?:does|do|did|is|are|was|were|wo|would|has|have|ca|could)n't|cannot|not|never|no longer|anymore|keeps?)\b.*$/i;
/** A description of an item, not its name: "the first tooltip", "a published workflow". */
const DESCRIBED =
  /^(?:an?\s|(?:first|second|last|same|or|clicking|bulk|some|any|every|each|published|migrated|older|newer|new|old|another)\b)/i;

/** Words of a clause, not a name: "the selector is green in Studio but the launcher". */
const CLAUSE = /\b(?:is|are|was|were|but|when|if|because)\b/i;

/**
 * `bare`: also a name with no "the" before it ("Create reports workflow is
 * not visible"). Such a name is looked up in the published content
 * (`namesGivenIn`), and checked as typed only when the content has none
 * (`bareItemName`), so the check gets the published spelling.
 */
function itemName(
  given: string,
  kind?: ContentKind,
  bare = false,
): string | undefined {
  const message = withoutMigration(given);
  const beforeKind = (m: string) => nameBeforeKind(m, kind, bare);
  const quoted = (m: string) => QUOTED.exec(m)?.[1];
  const readers: Array<(m: string) => string | undefined> = [
    (m) => LOGGED_FLOW_ID.exec(m)?.[1],
    quoted,
    (m) => CALLED.exec(m)?.[1],
    beforeKind,
    (m) => AFTER_KIND.exec(m)?.[1],
    titledAfterKind,
    (m) => NAME_FAILING_AT_STEP.exec(m)?.[1],
  ];
  for (const read of readers) {
    const raw = read(message)
      ?.trim()
      .replace(TRAILING_STEP, "")
      .replace(LEADING_STEP, "");
    const whole =
      raw === undefined ? undefined : withoutStrayQuotes(raw).trim();
    const name = read === quoted ? whole : whole?.replace(NAME_STOP, "");
    if (read === beforeKind && name && CLAUSE.test(name)) continue;
    if (
      name &&
      (read === quoted || !DESCRIBED.test(name)) &&
      !NOT_A_NAME.test(name) &&
      !POSSESSIVE.test(name) &&
      !KIND_ONLY.test(name) &&
      (read === quoted || !GENERIC_NOUN.test(name))
    ) {
      return name;
    }
  }
  return undefined;
}

const WIDGET = /\bwidget\b/;
/** "The widget is not showing" typed in Chinese: the UI is English only (owner U-5), what the SE types is not. */
const WIDGET_NOT_SHOWING_ZH =
  /(?:小组件|widget)[^。？！?!]{0,12}(?:没有|没|未|不)(?:显示|出现|加载)/;
const ONE_ENVIRONMENT_ONLY =
  /\bworks? (?:in|on) (?:the )?[\w-]{2,20} but not (?:in|on) /;
const SOME_PAGES_ONLY =
  /\b(?:only (?:works|shows|appears|loads) on (?:one|some|certain|a few) pages?|(?:works|shows|appears) on (?:one|some|the main) pages? but not)\b/;

const LANGUAGE_NAMES = Object.keys(LANGUAGE_CODES).join("|");
const LANGUAGE_AT = new RegExp(`\\b(?:${LANGUAGE_NAMES})\\b`);
/** What comes before a language that is the wrong one shown: "the text is in …", "I never picked …". */
const SHOWN_LANGUAGE =
  /(?:\b(?:(?<!\blanguage )is|are|'s|stays?|still|only|comes? (?:up|out)|shows?(?: up)?|showing|appears?|appearing|gets?|getting|sees?|seeing|turns?|turned)\s+(?:only |all |still |always )?(?:in )?|\bnever (?:picked|chose|set|asked for|selected|wanted) )$/;
const WISHED =
  /(?:\b(?:not|never|should|want|wants|expect|needs?|supposed)\b|n't\b)[^.?!,;]{0,25}$/;

function isShownLanguage(lower: string, at: number): boolean {
  const before = lower.slice(Math.max(0, at - 60), at);
  return (
    SHOWN_LANGUAGE.test(before) &&
    (!WISHED.test(before) || /\bnever \w+(?: for)? $/.test(before))
  );
}
const LANGUAGE = new RegExp(
  `\\b(?:in|for) (?:the )?(${LANGUAGE_NAMES})\\b|\\b(${LANGUAGE_NAMES})[- ](?:users?|speakers?|speaking|translation|version|language)\\b`,
);

function languageOf(lower: string): string | undefined {
  const match = LANGUAGE.exec(lower);
  if (
    match &&
    isShownLanguage(lower, match.index + match[0].search(LANGUAGE_AT))
  )
    return undefined;
  const name = match?.[1] ?? match?.[2];
  return name ? LANGUAGE_CODES[name] : undefined;
}

const LOG_EVIDENCE =
  /\b(?:no active (?:application|environment) found|workflow step activation failed|error activating attached step|error registering ioc|error fetching data|error parsing response|no matching version found|failed to load widget snippet|csp|content security policy|cors|nonce)\b/;
const APTY_404 = /\b404s?\b[^.?!]*\bapty\b|\bapty\b[^.?!]*\b404s?\b/;
const INVESTIGATE = /\binvestigat(?:e|ion)\b/;
const LOGS_GENERIC =
  /\b(?:console|logs?|service worker)\b[^.?!]{0,30}\b(?:errors?|warnings?)\b|\b(?:errors?|warnings?)\b[^.?!]{0,20}\b(?:in|from) the (?:console|logs?|service worker)\b|\b(?:check|read|show) (?:me )?(?:the )?(?:apty )?(?:client )?(?:messages? (?:in|from) (?:the )?)?(?:logs?|console)\b|\b(?:failed|failing) (?:requests?|calls?)\b|\bnetwork errors?\b/;

function asksForLogs(lower: string): Route | undefined {
  return LOGS_GENERIC.test(lower) || ASKS_WHAT_LOGS_SAY.test(lower)
    ? { packId: "logs-and-errors" }
    : undefined;
}

/**
 * "first step of X is not coming": the step's balloon does not show, not the
 * workflow's listing. "The tooltip on the workflow step isn't showing" is the
 * tooltip's, so a step after another kind's noun is where it sits, not what fails.
 */
const OTHER_THAN_STEPS =
  "\\b(?:tool-?tips?|launchers?|announcements?|validations?|checklists?";
const STEP_NOT_SHOWN = new RegExp(
  `(?<!${OTHER_THAN_STEPS})\\b[^.?!]{0,40})\\bstep\\b(?:(?!${OTHER_THAN_STEPS}|widget)\\b)[^.?!]){0,60}?(?:(?:\\bnot|n't|\\bnever)\\s+(?:coming|showing|shows?|shown|appear(?:s|ing)?|display(?:s|ed)?|come up|visible|highlighted)|\\b(?:is |are |was )?(?:missing|invisible)(?! (?:from|in|on) the (?:widget|list)))\\b`,
);
/** "step 2 of the Widget tour workflow": what stands between is the workflow's name. */
const STEP_OF_WORKFLOW =
  /(\bstep(?: \d{1,3})?) (?:of|in) (?:the |a |my |our )?[^.?!]{1,60}? work ?flow\b/g;
/** A kind's noun or "step" inside a quoted name says nothing about what fails. */
const stepNotShown = (lower: string): boolean =>
  STEP_NOT_SHOWN.test(
    lower.replace(QUOTED_ALL, " ").replace(STEP_OF_WORKFLOW, "$1"),
  );
/**
 * The 4.x "WorkFlow Error" modal: a playing flow's step was not found or not
 * shown in time (`checkForStepFailure`). The 5.x player logs a step it did
 * not find in time as "Step … in workflow … is broken".
 */
const WORKFLOW_ERROR =
  "\\bwork ?flow errors?\\b(?!\\s+(?!(?:in|on|at|when|while|after|for|with|as|every|once|since|today|now|and|but|or|is|are|please|shows?|appears?|message)\\b)[a-z])|\\bflow step broken\\b|\\bin workflow [\\w-]{1,64} is broken\\b";

const ELEMENT_PROBLEM = new RegExp(
  [
    // "I can't find the button to…" is the SE's own search, not Apty's.
    "(?<!\\b(?:i|we)\\s)\\b(?:cannot|can't|can not|could not|couldn't|does not|doesn't|did not|didn't|unable to|fails? to|failed to|not able to)\\s+(?:find|identify|locate|track|detect)\\b[^.?!]{0,30}\\b(?:element|target|field|button)s?\\b",
    "\\b(?:element|target)s? (?:is |was )?(?:not|never) (?:found|identified|detected|tracked)\\b",
    "\\bselectors?\\b[^.?!]{0,30}\\b(?:not working|doesn't work|does not work|stopped working|fails?|failing|failed|broken|invalid|changed)\\b",
    "\\b(?:green|valid(?:ates)?) in studio\\b",
    "\\b(?:on|to|at) (?:the |a )?wrong element\\b",
    "\\bstep\\b(?!\\s+that\\b)[^.?!]{0,30}\\b(?:fails?|failing|failed|errors?|breaks?|broke|stuck)\\b",
    FAILS_AT_STEP.source,
    "\\bmissing after (?:a |the )?(?:page )?(?:reload|refresh)\\b",
    WORKFLOW_ERROR,
  ].join("|"),
);
const STEP_NUMBER = /\bstep\s+(\d{1,3})\b/;
const ORDINAL_STEP = new RegExp(`\\b(${ORDINAL})\\s+step\\b`);

/** The step a message names: "step 3", "3rd step", "first step". */
function stepNumberIn(lower: string): number {
  const digits = STEP_NUMBER.exec(lower)?.[1];
  if (digits) return Number(digits);
  const ordinal = ORDINAL_STEP.exec(lower)?.[1];
  if (!ordinal) return 0;
  const word = ORDINALS.indexOf(ordinal);
  return word >= 0 ? word + 1 : Number.parseInt(ordinal, 10);
}
const PAGE_SELECTION =
  /\b(?:cannot|can't|can not|unable to|not able to|could not|couldn't)\s+(?:select|pick|capture)\s+(?:the |any )?elements?\b|\bapty\b[^.?!]{0,30}\b(?:cannot|can't|can not|unable to|not able to|could not|couldn't)\s+(?:select|pick|capture)\s+any(?:thing)?\b|\belement picker\b[^.?!]{0,40}\b(?:doesn't|does not|can't|cannot|won't|not|fails?)\b|\bonly (?:the )?header and footer\b|\bis (?:this|the) page apty[- ]?(?:ready|supported)\b|\bis (?:this|the) page (?:ready|supported) for apty\b/;

function elementRoute(
  message: string,
  kind: ContentKind,
  chosen?: ContentKind,
): Extract<Route, { packId: "element-not-found" }> {
  const query = itemName(message, chosen);
  const step = stepNumberIn(message.toLowerCase());
  return {
    packId: "element-not-found",
    kind,
    ...(query ? { query } : {}),
    ...(step > 0 ? { step } : {}),
  };
}

/**
 * Wording about Studio capturing an element: the pick, the selector Studio
 * generates, the DOM Analysis settings it captures under, its highlight.
 * It needs a capture verb or Studio's own context, so a user's "can't
 * select the dropdown" or the player's "matches 2 elements" is not it.
 */
/** Capture vocabulary that names Studio's capture on its own. */
const CAPTURE_TERMS = new RegExp(
  [
    "\\b(?:generates?|uses|picks|gives|captures?)\\b[^.?!]{0,20}\\bnth(?:-child|-of-type)?\\b",
    "\\bpositional selector",
    "\\battribute priority (?:is )?(?:not|isn't|is not) (?:honou?red|applied|working)",
    "\\bignore (?:selector )?(?:rules?|conditions?) (?:is |are )?(?:not applied|isn't applied|aren't applied|doesn't work|does not work|ignored|removed)",
    "\\bxpath (?:is )?empty\\b",
    "\\bxpath required for \\d+ steps?",
    "\\bswitched to xpath\\b",
    "\\bcapture multiple (?:doesn't|does not|won't) (?:capture|record)",
    "\\bre-?select(?:ed|ing)? (?:overwrites|reverts)",
    "\\bselection method reverts",
    "\\bstudio (?:says|shows) (?:it'?s |it is )?not visible",
  ].join("|"),
);

/** Pick, capture and highlight wording that is about capture only with Studio in view (CAPTURE_CONTEXT). */
const CAPTURE_WORDS = new RegExp(
  [
    "\\b(?:can't|cannot|can not|unable to|not able to|could not|couldn't|won't|doesn't|does not|didn't)\\s+(?:pick|capture|highlight|select)\\b",
    "\\b(?:won't|will not|doesn't|does not|didn't|did not) let me\\s+(?:pick|capture|highlight|select)\\b",
    "\\b(?:can't|cannot|can not|couldn't|could not|won't) be (?:picked|captured|highlighted|selected)\\b",
    "\\b(?:picks?|selects?|highlights?|captures?)\\b[^.?!]{0,30}\\b(?:wrong|parent|whole|container)\\b",
    "\\bselects? the (?:container|parent|row|wrapper) instead of\\b",
    "\\b(?:yellow|highlight(?:ed)?) box (?:is )?on the wrong\\b",
    "\\bno highlight when (?:i )?hover",
    "\\bclicks? (?:do|does) nothing\\b",
    "\\b(?:pick|select|captur)(?:e|es|ing)? (?:anything )?inside (?:the |an? )?(?:iframe|frame|embedded|shadow|web component)",
    "\\bonly the whole (?:iframe|frame|component) (?:is |gets )?highlight",
    "\\b(?:dropdown|menu|popup|pop-up|list) (?:closes|disappears|vanishes) when (?:i )?(?:try to )?(?:pick|capture)",
    "\\bhighlight (?:is )?(?:behind|under|hidden by)\\b",
    // A freeze is capture's only next to a pick or capture verb in the same clause (R1-M5, R2-m4); selecting in Studio's own lists is not a pick (R2-m5).
    "\\b(?:freezes|hangs|is slow|unresponsive)\\b[^.?!;]{0,60}\\b(?:pick|captur|record)\\w*",
    "\\b(?:pick|captur|record)\\w*\\b[^.?!;]{0,60}\\b(?:freezes|hangs|is slow|unresponsive)\\b",
    "\\bstuck (?:on|in) capturing",
  ].join("|"),
);

/** Studio or its picker in view: a user's own "can't select the element" is not capture (R1-M5). */
const CAPTURE_CONTEXT =
  /\bstudio\b|(?<!\b(?:date|colou?r|time|file|emoji)[- ]?)\b(?:element )?picker\b|\bwhile (?:picking|capturing|recording)\b|\bcapture mode\b|\bcaptur(?:e|ing) (?:the |a )?step\b/;

/**
 * End-user and off-topic wording that shares capture's verbs. A date or
 * colour picker is not Studio's picker (CAPTURE_CONTEXT), but capturing one
 * is still a capture ask; only capturing a screenshot is excluded (R1-m8).
 */
const NOT_CAPTURE =
  /\b(?:pick|select)(?:s|ing)? (?:a |an |the )?(?:value|option|date(?![- ]?picker)|time(?![- ]?picker)|colou?r(?![- ]?picker)|file(?![- ]?picker)|entry)\b|\b(?:take|takes|taking|capture|captures|capturing|grab|grabbing) (?:a |the )?screenshot\b/;
/** Preview plays content: its highlight and selection are the player's, unless the message also asks to capture or pick. */
const PREVIEW = /\bpreview\b/;
const CAPTURE_VERB =
  /\b(?:captur(?:e|es|ed|ing)|pick(?:s|ed|ing)?(?! up\b)|record(?:s|ed|ing)?)\b/;
/** A date, colour, time, file or emoji picker is Studio's own control, unless it is what is being captured (R2-M9). */
const NAMED_PICKER = /\b(?:date|colou?r|time|file|emoji)[- ]?picker\b/;
const PICKER_AS_OBJECT =
  /\b(?:captur\w*|pick|select|highlight)\s+(?:the |a |an |this )?(?:date|colou?r|time|file|emoji)[- ]?picker\b/;
/** "Cannot select any element on the page": page-wide, whatever item the message names. */
const ANY_ELEMENT = /\b(?:select|pick|capture)\s+any(?:thing| elements?)\b/;

function isCaptureAsk(lower: string): boolean {
  if (NOT_CAPTURE.test(lower)) return false;
  if (PREVIEW.test(lower) && !CAPTURE_VERB.test(lower)) return false;
  if (NAMED_PICKER.test(lower) && !PICKER_AS_OBJECT.test(lower)) return false;
  return (
    CAPTURE_TERMS.test(lower) ||
    (CAPTURE_WORDS.test(lower) && CAPTURE_CONTEXT.test(lower))
  );
}

/**
 * Capture wording about a named item or step is the selector check with the
 * CAP rows; with none named, "cannot select any element" stays the page
 * check and the rest is left to the model.
 */
function captureRoute(
  message: string,
  lower: string,
  chosen?: ContentKind,
): Route | undefined {
  if (!isCaptureAsk(lower)) return undefined;
  // "Cannot pick anything": page-wide, wherever it is said (R2-m6).
  if (ANY_ELEMENT.test(lower)) return { packId: "page-readiness" };
  const kind =
    chosen ??
    kindIn(lower) ??
    (stepNumberIn(lower) > 0 ? "workflow" : undefined);
  if (!kind) {
    return PAGE_SELECTION.test(lower)
      ? { packId: "page-readiness" }
      : undefined;
  }
  return { ...elementRoute(message, kind, chosen), capture: true };
}

/**
 * Authoring and Studio-UI wording, not a symptom on the user's page: saving
 * or drafting content, Studio's own controls and settings, analytics.
 * "Green in Studio" stays a symptom.
 */
const NOT_A_SYMPTOM =
  /\b(?:(?:failed|fails?|unable) to (?:save|publish)|in draft|stuck in (?:draft|review)|(?:i'?m|i am|we'?re|we are) (?:writing|building|creating|authoring)|any tips|analytics|clicks|dropdown|settings|(?:find|see) (?:the |a |an )?(?:button|field|option|setting|menu|place|way|tab|link)s?)\b/;
const STUDIO_UI = /\bin studio\b|\bstudio (?:says|shows|editor)\b/;

/** A page the message names ("the Settings page"): its name is not the message's wording. */
const PAGE_NAME = /\b[\w-]+ (?:page|screen)\b/g;

/** The message without the names it quotes and the pages it names, so a word in a name never reads as wording. */
function wordingOf(lower: string): string {
  return lower.replace(QUOTED_ALL, " ").replace(PAGE_NAME, " ");
}
const GREEN_IN_STUDIO = /\b(?:green|valid(?:ates)?) in studio\b/;

/**
 * An ask to audit the Admin configuration: the published settings, not one
 * item. Every phrase but "config issue" names what is configured (the app,
 * widget, tenant, Apty, Admin), so "the tooltip settings", "is the SSO
 * configured correctly" or "a misconfigured segment" stay with their own
 * route, and Admin's own pages ("the admin settings page is blank") are
 * Admin UI, not its configuration. "Error" is left to the logs check.
 */
const SCOPE = String.raw`(?:application|app|widget|tenant|apty|admin|dom)`;
const ADMIN_ASK = new RegExp(
  [
    String.raw`\badmin (?:config(?:uration)?s?|settings?|side)\b(?! (?:page|screen|tab|ui)\b)`,
    String.raw`\b(?:check|audit|review|verify|validate|inspect|go through|look (?:at|over)|sanity[- ]check)\b[^.?!]{0,40}?\b${SCOPE}\s+(?:config(?:uration)?s?|settings?|set ?up)\b`,
    String.raw`\b(?:is|are) (?:the |our |this |my )?${SCOPE}\b[^.?!]{0,20}?\bconfigured (?:right|correctly|properly)\b`,
    String.raw`\b${SCOPE} (?:is |seems |looks )?(?:misconfigur\w*|m[i]s-configur\w*|wrong(?:ly)? configured)\b`,
  ].join("|"),
  "gi",
);
/** Unscoped, so only when the message names no content item. */
const CONFIG_ISSUE = /\bconfig(?:uration)? (?:issue|problem)s?\b/gi;

/**
 * Admin's own UI failing to save is an Admin bug, not its configuration
 * (R1-m6); "after saving the admin settings" is still an audit (R2-m13).
 */
const SAVE_FAILS = String.raw`(?:not saved|(?:isn't|aren't|wasn't|weren't|is not|are not) saved|(?:won't|doesn't|does not|didn't|can't|cannot|unable to|fails? to|failed to) save)`;
const ADMIN_UI_SAVE = new RegExp(
  String.raw`\badmin\b[^.?!]{0,40}\b${SAVE_FAILS}\b|\b${SAVE_FAILS}\b[^.?!]{0,40}\badmin\b`,
);

/** The message without its Admin-audit wording, or undefined when it has none. */
function withoutAdminAsk(message: string): string | undefined {
  const lower = message.toLowerCase();
  if (HOW_TO.test(lower) || STUDIO_UI.test(lower) || ADMIN_UI_SAVE.test(lower))
    return undefined;
  const pattern =
    kindIn(lower) === undefined
      ? new RegExp(`${ADMIN_ASK.source}|${CONFIG_ISSUE.source}`, "gi")
      : new RegExp(ADMIN_ASK.source, "gi");
  // Wording inside the item's own name ("the workflow called Admin settings
  // sync") is the name, not an ask: it stays, and only the rest is read (R1-m6).
  const name = itemName(message);
  const at = name ? message.indexOf(name) : -1;
  const outside = (text: string) => text.replace(pattern, " ");
  const rest =
    name && at >= 0
      ? `${outside(message.slice(0, at))}${name}${outside(message.slice(at + name.length))}`
      : outside(message);
  return rest === message ? undefined : rest;
}

const ADMIN_ROUTE: Route = { packId: "widget-not-visible" };

const NO_APOSTROPHE =
  /\b(is|are|was|were|does|do|did|has|have|had|could|would|should|ca|wo)nt\b/gi;
/** Words the patterns read; a slip in one is put right when typed in lower case. */
const READ_WORDS =
  "where which wrong widget widgets automatically analytics desktop mobile android validator validators migration migrating migrated response contain contains meaning knowledge content segment segments segmentation script scripts console client clients extension publishing published publish visible showing appears appear missing disappeared environment production balloon balloons export exporting upload uploading invitation language reminder permalink working loading opening automatic application browser cannot nothing resources outdated version rollout install repeats stops skips everyone everybody explain configuration disabled broken problem stopped failing".split(
    " ",
  );
const READ_WORD_SET = new Set(READ_WORDS);
/** Words to read however they are capitalised: no item is named with a slip of one alone. */
const PRODUCT_WORDS = [
  "admin",
  "studio",
  "audit",
  "production",
  "staging",
  "android",
];
const GREETING =
  /^\s*(?:hi|hello|hey|dear)(?:\s+(?:team|all|there|everyone|everybody|folks|guys))?\s*[,!.:-]+\s*(?=\S)/i;

/**
 * The message as the patterns read it: "doesnt", "doesn’t" and "doesn't"
 * are one, a slip in a word they look for is put right, and a greeting is
 * left out. Capitalised words, as names are written, stay as typed.
 */
export function tidied(message: string): string {
  const spelled = message
    .replace(/(\p{L})’(\p{L})/gu, "$1'$2")
    .replace(NO_APOSTROPHE, "$1n't")
    .replace(GREETING, "");
  const right = (word: string) =>
    READ_WORD_SET.has(word)
      ? word
      : (READ_WORDS.find((target) => isSlipOf(word, target)) ?? word);
  return withKindTyposFixed(spelled)
    .replace(
      /\b[A-Za-z][a-z]{3,10}\b/g,
      (word) =>
        PRODUCT_WORDS.find((target) => isSlipOf(word.toLowerCase(), target)) ??
        word,
    )
    .replace(/\b[a-z]{5,14}\b/g, right)
    .replace(
      /\b(Apty )([A-Z][a-z]{4,13})\b|\b([A-Z][a-z]{4,13})( Widget| Studio)\b/g,
      (_all, apty = "", after = "", before = "", product = "") =>
        `${apty}${right((after || before).toLowerCase())}${product}`,
    );
}

/** Straight apostrophes, so "doesn’t" reads as "doesn't". */
const plain = (message: string) => message.toLowerCase().replace(/[‘’]/g, "'");

/**
 * The wording without the item's name, so a word in the name ("Export PDF
 * basics") never reads as the problem. A name made of platform words only
 * ("the iOS app tooltip") is no name, and stays.
 */
function wordingWithoutName(message: string, chosen?: ContentKind): string {
  const lower = plain(message.replace(QUOTED_ALL, " "));
  const name = itemName(message, chosen)?.toLowerCase().replace(/[‘’]/g, "'");
  return !name || PLATFORM_WORDS.test(name)
    ? lower
    : lower.split(name).join(" ");
}

/** A quote after these is what a screen says, not a name. */
const SAID_BEFORE =
  /\b(?:says?|said|gets?|got|gives?|errors?|message|reads|(?:studio|admin|console|screen) shows?)[\s:,]*$/i;

/** For the hand-offs, only a name written as one is left out: "the workflow PDF export" is the topic itself. */
function wordingForHandoff(message: string): string {
  const unnamed = message.replace(TITLED_ITEM, " $<before> $<after> ");
  const name = itemName(unnamed);
  const wording =
    name && namesInTitleCase(name)
      ? wordingWithoutName(unnamed)
      : plain(
          unnamed.replace(QUOTED_ALL, (quoted, ...more) =>
            SAID_BEFORE.test(unnamed.slice(0, more.at(-2) as number))
              ? quoted
              : " ",
          ),
        );
  return PLACED_CONTENT.test(wording)
    ? wording.replace(PLACE_ON_PAGE, " ")
    : wording;
}

const ITEM_NOUN =
  "(?:[Ww]orkflows?|[Ff]lows?|[Gg]uides?|[Ww]alk-?throughs?|[Tt]ool-?tips?|[Ll]aunchers?|[Aa]nnouncements?|[Vv]alidations?|[Tt]asks?|[Cc]hecklists?)";
const TITLE_WORDS =
  "[A-Z][\\w&-]*(?: (?:(?:of|to|and|for|the|on) )?[A-Z][\\w&-]*)+";
/** A name in title case beside its kind: "Migration Checklist workflow", "workflow called Audit Trail Review". */
const TITLED_ITEM = new RegExp(
  `(?<before>\\b${ITEM_NOUN}(?: (?:called|named|titled))?) ${TITLE_WORDS}|(?<!^)\\b${TITLE_WORDS} (?<after>${ITEM_NOUN}\\b)|^${TITLE_WORDS} (?=${ITEM_NOUN}\\b)`,
  "g",
);

/** "The hint on the audit history tab": the topic word only says where the content sits. */
const PLACED_CONTENT =
  /\b(?:tool-?tips?|hints?|launchers?|balloons?|beacons?|validations?|content)\b/;
const PLACE_ON_PAGE =
  /\b(?:\w+ ){1,3}(?:tabs?|pop-?ups?|dialogs?|modals?|screens?|sections?|buttons?|fields?|drop-?downs?|pages?|menus?|tables?|dashboards?)\b/g;

const ABOUT_SCRIPT: ReadonlySet<RouteId> = new Set([
  "SCRIPT_FAILS",
  "VALIDATOR_WRONG",
  "RULE_SCRIPT_WRONG",
]);
const CLAUSE_END =
  /[.?!;,] | (?:and|but|also|plus) (?=(?:the|our|my|a|an|some|two|no) )/i;

/** "They revert when I come back": still about what the clause before it named. */
const GOES_ON = /^\s*(?:(?:and|but|then|so) )?(?:they|it|he|she|which)\b/i;

/** What a reader sees of the content itself; the page can be checked for it. */
const CONTENT_OR_STEP =
  "(?:workflows?|tool-?tips?|launchers?|balloons?|announcements?|steps?|tours?|widget)";
const SEEN =
  "(?:(?:still )?point(?:s|ing|ed)? (?:at|to)|not visible|disappeared|(?:does not|doesn't|doesnt|won't|wont) (?:auto-?)?start)";
const SEEN_ON_PAGE = new RegExp(
  `\\b${CONTENT_OR_STEP}\\b[^.?!]{0,40}\\b${SEEN}\\b`,
);

const APTY_VERSION = "(?:v|version )?[45](?:\\.[x\\d]+)?";
const MIGRATION_WORDS = new RegExp(
  "(?<![\\w-])(?:(?:ever since|since|after|when|because(?: of)?|now that|once|following|before|during|from|due to|with|post)[\\s-]+)?" +
    "(?:(?:we|the|our|it|they|i|was|were|has|have|been|got|just|recently|and|a)\\s+){0,4}" +
    `(?:${APTY_VERSION}\\s+(?:to\\s+${APTY_VERSION}\\s+)?)?` +
    `(?<word>migrat(?:ions?|es?|ed|ing)|(?:mov|upgrad|switch|convert)(?:ed?|es|ing)?(?=\\s+(?:(?:from|to|over|us|everything|apty)\\s+){0,4}${APTY_VERSION}\\b))\\b` +
    `(?:\\s+(?:(?:from|to|over|us|everything|apty|and now)\\b|${APTY_VERSION}(?![\\w.]))){0,6}`,
  "gi",
);
/** "Was not migrated", "did not migrate": what the migration left out, not when a problem began. */
const LEFT_OUT = /(?:\bnot|n't|\bnever)(?:\s+(?:been|get|got))?\s*$/i;
const CAPITAL_WORD = /^\s*[A-Z]/;
const AFTER_CAPITAL_WORD = /\b[A-Z][\w&-]*\s+$/;

/**
 * The message without the words that only say a migration came first; a name keeps them.
 * @internal
 */
export function withoutMigration(message: string): string {
  if (!/migrat|[45]/i.test(message)) return message;
  const quoted = [...message.matchAll(QUOTED_ALL)].map((m) => [
    m.index,
    m.index + m[0].length,
  ]);
  const inQuotes = (at: number) =>
    quoted.some(([from = 0, to = 0]) => at > from && at < to);
  const rest = message.replace(MIGRATION_WORDS, (words, ...more) => {
    const { word } = more.at(-1) as { word: string };
    const at = more.at(-3) as number;
    const before = message.slice(0, at + words.indexOf(word));
    const after = message.slice(at + words.length);
    const named =
      /^[A-Z]/.test(word) &&
      (CAPITAL_WORD.test(after) || AFTER_CAPITAL_WORD.test(before));
    return named || inQuotes(before.length) || LEFT_OUT.test(before)
      ? words
      : " ";
  });
  return rest === message
    ? message
    : rest.replace(/\s+/g, " ").replace(/^[\s,;:.-]+|\s+$|\s+(?=[,.;?!])/g, "");
}

export const isAboutMigration = (message: string): boolean =>
  withoutMigration(message) !== message;

const LOST =
  "(?:missing|gone|lost|skipped|left (?:out|behind)|disappeared|not (?:there|carried over))";
/** What the migration itself left out: "the migration skipped …", its report, "9 launchers are missing", "items are missing". */
const MIGRATION_LEFT_OUT = new RegExp(
  "\\bmigration (?:report|tool|job|run|log)s?\\b|" +
    "\\bmigration (?:\\w+ )?(?:skip|miss|drop|los[et]|left|leave|omit|exclud\\w|ignor\\w)|" +
    `\\b(?:\\d+|some|several|many|most|half|a few|dozens|all)(?: of)?(?: (?:the|our|my|these))?(?: \\w+)? (?:${KIND_NOUN}|items?)s?\\b[^.?!]{0,30}\\b${LOST}\\b|` +
    `\\bitems (?:are |were |went |have |got )?${LOST}\\b`,
);

export const asksWhatMigrationLeft = (message: string): boolean =>
  MIGRATION_LEFT_OUT.test(plain(message));

/** What Studio can pick on this page is checked, although Studio itself is not. */
const checksCapture = (message: string, lower: string): boolean =>
  PAGE_SELECTION.test(lower) || captureRoute(message, lower) !== undefined;

/** The topics whose advice goes below a check: a part of the problem is out of the page's reach. */
export function topicsBeside(message: string): HandoffId[] {
  const lower = plain(message);
  return [
    ...(isAboutMigration(message) ? (["MIGRATION_SKIPS"] as const) : []),
    ...(/\bstudio\b/.test(lower) && checksCapture(message, lower)
      ? (["STUDIO_SESSION"] as const)
      : []),
    ...clauseTopics(message),
  ];
}

/** What a clause of its own asks beside the problem that is checked: "…, and who deleted the other one?" */
function clauseTopics(message: string): HandoffId[] {
  const clauses = message.replace(/\s+/g, " ").split(CLAUSE_END);
  if (clauses.length < 2 || handoffIn(message)) return [];
  const topics = clauses.flatMap((clause) => {
    const id = handoffIn(clause)?.id;
    // "…, pictures too big" is about how the item looks.
    const looks = id === "MEDIA_UPLOAD" && !/\bupload/i.test(clause);
    return !id || looks || id === "MIGRATION_SKIPS" ? [] : [id];
  });
  return [...new Set(topics)];
}

/** The topic of a wording that no page can be checked for. */
function topicIn(wording: string, checked = false): Handoff | undefined {
  const known = handoffMatching(wording);
  if (
    known &&
    (saysItself(known.id) || !failsOnPage(wording)) &&
    !(known.id === "ADMIN_ACCESS" && isAboutOwnScript(wording))
  ) {
    return known;
  }
  if (checked) return undefined;
  const reach = outOfReach(wording);
  return reach && !reach.hint ? handoffOf(reach.id) : undefined;
}

/** The topic of a question about how something is done there, for when the KB has no answer. */
export function topicAskedIn(message: string): HandoffId | undefined {
  const wording = wordingForHandoff(message);
  return handoffMatching(wording)?.id ?? outOfReach(wording)?.id;
}

/** The topic the picker opens on: the message names its place and says nothing that fails there. */
export function topicHintedIn(message: string): HandoffId | undefined {
  const reach = outOfReach(wordingForHandoff(message));
  return reach?.hint ? reach.id : undefined;
}

/** What an item tells its readers about: "the notice about the Android app". */
const TOLD_ABOUT =
  /(?<=\b(?:notice|announcements?|news|pop-?ups?|message|tool-?tips?|guide|workflow|flow|walk-?through|article|banner|launcher|checklist) )(?:about|on|for|announcing|explaining) (?:the |our |a |an )?(?:[\w-]+ ){0,3}?(?:apps?|application|sdk|phones?|ios|android|mobile|store|program)\b/g;

/**
 * The hand-off a message is about, when no check can answer it. Another
 * product (mobile, desktop) always wins; for the rest, a message that also
 * reports a problem a check answers in a clause of its own gets the check.
 */
export function handoffIn(message: string): Handoff | undefined {
  const lower = plain(message);
  const wording = wordingForHandoff(message).replace(TOLD_ABOUT, " ");
  // "Can we see who changed it?" asks for a record, not for a how-to.
  if (HOW_TO.test(lower)) {
    return /\b(?:who|whom|which)\b/.test(lower) &&
      outOfReach(wording)?.id === "AUDIT_TRAIL"
      ? handoffOf("AUDIT_TRAIL")
      : undefined;
  }
  const platform = handoffMatching(wording, true);
  if (platform) return platform;
  const handoff = topicIn(wording, checksCapture(message, lower));
  if (SEEN_ON_PAGE.test(lower)) return undefined;
  // A migrated script that fails is on the page to check.
  const lead = leadingRoute(wording, undefined);
  if (lead && ABOUT_SCRIPT.has(lead)) return undefined;
  if (!handoff) return undefined;
  if (handoff.id === "MIGRATION_SKIPS") {
    const rest = withoutMigration(message);
    if (rest !== message) {
      const other = handoffIn(rest);
      if (other) return other;
      if (
        !asksWhatMigrationLeft(message) &&
        (checksFor(rest).length > 0 ||
          (hasKindWord(rest) && reportsProblem(rest)))
      ) {
        return undefined;
      }
    }
  }
  const others = message
    .replace(/\s+/g, " ")
    .split(CLAUSE_END)
    .filter(
      (clause) => !GOES_ON.test(clause) && !topicIn(wordingForHandoff(clause)),
    );
  return others.length > 0 && others.some((c) => checksFor(c).length > 0)
    ? undefined
    : handoff;
}

/** Other words for a kind, read only when the message names none. */
const WORKFLOW_SAID =
  /\b(?:walk-?throughs?|guided tours?|tours?|guides?|step-by-step)\b/;
/** The marks on the page: "the pulsing dot", "the button that opens the tour". */
const MARKS: ReadonlySet<string | undefined> = new Set(["launcher", "tooltip"]);
function synonymKind(lower: string): ContentKind | undefined {
  const said = kindSaid(lower);
  if (MARKS.has(said)) return said;
  return WORKFLOW_SAID.test(lower) ? "workflow" : undefined;
}

/** A fixed route (`route-ids.ts`) as the symptoms and packs that answer it. */
export function routesFor(
  id: RouteId,
  kind: ContentKind | undefined,
  query: string | undefined,
  message = "",
): SymptomRoute[] {
  const spec = routeSpec(id);
  const of = kindOfRoute(id, kind);
  const step = stepNumberIn(message.toLowerCase());
  const language = languageOf(message.toLowerCase());
  const item = (query ? { query } : {}) as { query?: string };
  const kindFor = of ?? "workflow";
  let route: Route;
  switch (spec.pack) {
    case "widget-not-visible":
    case "logs-and-errors":
    case "page-readiness":
      route = {
        packId: spec.pack,
        ...(spec.pack === "logs-and-errors" && spec.excess
          ? { excess: spec.excess }
          : {}),
      } as Route;
      break;
    case "element-not-found":
      route = {
        packId: "element-not-found",
        kind: kindFor,
        ...item,
        ...(step > 0 ? { step } : {}),
      };
      break;
    default:
      route = {
        packId: "content-not-visible",
        kind: kindFor,
        ...item,
        ...(spec.rules ? { rules: true as const } : {}),
        ...(spec.rulesOnly ? { rulesOnly: true as const } : {}),
        ...(spec.excess ? { excess: spec.excess } : {}),
        ...(spec.symptom && kindFor === "workflow"
          ? { symptom: spec.symptom }
          : {}),
        ...(id === "WRONG_LANGUAGE" && language ? { language } : {}),
      };
  }
  return spec.symptoms(of).map((symptom) => ({ symptom, route }));
}

const WHOLE_RUN: ReadonlySet<RouteId> = new Set([
  "SKIPS",
  "BALLOON_NOT_SHOWN",
  "NOT_COMPLETED",
]);
/** The message names one step by its number. */
const chosenStep = (lower: string) => stepNumberIn(lower) > 0;

/** Authoring in Studio, not a symptom on a page. */
const AUTHORING =
  /\b(?:(?:failed|fails?|unable) to (?:save|publish)|in draft|stuck in (?:draft|review)|(?:i'?m|i am|we'?re|we are) (?:writing|building|creating|authoring)|any tips)\b/;

/** The check a named item's message is read as from its wider wording, when no pattern reads it. */
export function widerRoute(
  message: string,
  kind: ContentKind,
  name: string,
): SymptomRoute[] {
  const said = widelyRead(
    plain(message).split(name.toLowerCase()).join(" "),
    kind,
  );
  return said && said.routeId !== "ITEM_OTHER"
    ? routesFor(said.routeId, said.kind, name, message)
    : [];
}

/** The route the wording vocabulary (`wording.ts`) gives, or undefined. */
function wordedId(
  message: string,
  kind: ContentKind | undefined,
  read: typeof leadingRoute,
  chosen?: ContentKind,
): RouteId | undefined {
  const lower = plain(message);
  if (STUDIO_UI.test(lower) || AUTHORING.test(lower)) return undefined;
  const worded = read(wordingWithoutName(message, chosen), kind);
  // "Our dialog covers the Owner help tooltip": the verb can go with an unquoted name.
  return (
    worded ??
    (read === leadingRoute && isUnderPage(lower.replace(QUOTED_ALL, " "))
      ? "UNDER_PAGE"
      : undefined)
  );
}

/**
 * The pack, kind and item a message asks about, or undefined to leave it to
 * the model. `chosen` is the kind the SE picked for a message that names two
 * (`kindChoicesIn`).
 */
export function routeSymptom(
  message: string,
  chosen?: ContentKind,
): Route | undefined {
  return handoffIn(message) ? undefined : checkFor(message, chosen);
}

/** `routeSymptom` for a message already known to be no hand-off, or checked anyway. */
export function checkFor(
  given: string,
  chosen?: ContentKind,
): Route | undefined {
  const message = withoutMigration(given);
  if (isVague(message.toLowerCase())) return undefined;
  const lower = message.toLowerCase();
  // A request to investigate wants the model's investigation, not a fixed check.
  if (HOW_TO.test(lower) || INVESTIGATE.test(lower)) return undefined;
  const rest = withoutAdminAsk(message);
  if (rest !== undefined) return checkFor(rest, chosen) ?? ADMIN_ROUTE;
  const capture = captureRoute(message, lower, chosen);
  if (capture) return capture;
  const lead = leadOf(message, chosen);
  if (lead) return lead[0]?.route;
  if (
    NOT_A_SYMPTOM.test(wordingOf(lower)) ||
    (STUDIO_UI.test(lower) &&
      !GREEN_IN_STUDIO.test(lower) &&
      !PAGE_SELECTION.test(lower))
  ) {
    return undefined;
  }
  if (APTY_404.test(lower))
    return { packId: "logs-and-errors", about404: true };
  if (LOG_EVIDENCE.test(lower)) return { packId: "logs-and-errors" };
  const kind =
    chosen ??
    kindIn(lower) ??
    (FAILS_AT_STEP.test(lower) ? "workflow" : undefined);
  if (kind && (ELEMENT_PROBLEM.test(lower) || stepNotShown(lower)))
    return elementRoute(message, kind, chosen);
  if (!kind) {
    if (PAGE_SELECTION.test(lower)) return { packId: "page-readiness" };
    const widgetMissing =
      (WIDGET.test(lower) && NOT_VISIBLE.test(lower)) ||
      WIDGET_NOT_SHOWING_ZH.test(lower);
    if (
      widgetMissing ||
      ONE_ENVIRONMENT_ONLY.test(lower) ||
      SOME_PAGES_ONLY.test(lower)
    ) {
      return { packId: "widget-not-visible" };
    }
    return asksForLogs(lower);
  }
  if (!NOT_VISIBLE.test(lower)) {
    return asksForLogs(lower);
  }
  const query = itemName(message, chosen);
  const language = languageOf(lower);
  return {
    packId: "content-not-visible",
    kind,
    ...(query ? { query } : {}),
    ...(language ? { language } : {}),
  };
}

/** The routes of wording a main pattern would take for another problem. */
function leadOf(
  message: string,
  chosen?: ContentKind,
): SymptomRoute[] | undefined {
  const kind = chosen ?? kindIn(message.toLowerCase());
  const id = wordedId(message, kind, leadingRoute, chosen);
  return id
    ? routesFor(id, kind, itemName(message, chosen), message)
    : undefined;
}

/** It starts by itself, only more than it should. */
const TOO_OFTEN =
  /\b(?:every|each) (?:time|login|visit|day|page|session|refresh|morning)\b|\bonly once\b|\bonce only\b|\bkeeps?\b|\bagain and again\b|\bshould(?: not|n't)\b/;
/** A workflow that should start by itself and does not (S-AUTO). */
const AUTO_START =
  /\bauto[- ]?(?:trigger|start|launch|play)(?:s|ed|ing)?\b|\bautomatically\b|\bby itself\b|\bon its own\b|\bpops? up\b/;
/** It stopped, or never did: a negation, inside a word too ("doesn't"). */
const NOT_HAPPENING =
  /\bnot\b|n't\b|\bnever\b|\bno longer\b|\bstopped\b|\banymore\b/;
/**
 * How far the message says the workflow should have started by itself:
 * undefined when it does, or when that is the only symptom checked;
 * `maybe` when it only says it does not work or start; `no` when it says
 * something else.
 */
export function autoStartSaid(
  message: string,
  symptoms: readonly SymptomId[],
): "maybe" | "no" | undefined {
  const lower = message.toLowerCase();
  const auto = AUTO_START.test(lower);
  const failing = NOT_HAPPENING.test(lower) || /\bshould\b/.test(lower);
  if (auto) return failing && !TOO_OFTEN.test(lower) ? undefined : "no";
  if (symptoms.every((symptom) => symptom === "S-AUTO")) return undefined;
  return MAY_NOT_START.test(lower) || BROKEN.test(lower) ? "maybe" : "no";
}

const SCRIPT_AGAIN =
  /\b(?:many|several|multiple|two|three|\d+) times\b|\b(?:twice|repeatedly|constantly|again and again|over and over)\b|\bagain (?:on|at|with|after) (?:every|each)\b|\b(?:on|at|with) (?:every|each)\b|\bkeeps? (?:on )?(?:running|firing|executing)\b|\bruns? too (?:often|many)\b/;
const PAST_ITS_END =
  /\b(?:expired?|ended(?! (?:up|in|with|at|on))|end date|out of date|is over|was over|(?:has|have|had) passed|(?:is|was|has|have) finished|last (?:week|month|year|quarter))\b/;
const PLACES = /\b(?:pages?|screens?|tabs?|sites?|forms?|urls?|everywhere)\b/;
const PERSONS =
  /\b(?:users?|people|persons?|teams?|groups?|staff|departments?|roles?|everyone|everybody|anyone|segments?|visible to|seen by|admins?|managers?|colleagues?)\b/;

/** What there is too much of, from the route or, where the patterns set none, the words. */
export function excessOf(
  message: string,
  asked: RouteExcess | undefined,
  symptoms: readonly SymptomId[],
): Excess | undefined {
  const lower = message.toLowerCase();
  if (asked === "shown") {
    if (PAST_ITS_END.test(lower)) return "ended";
    return PLACES.test(lower) && !PERSONS.test(lower) ? "pages" : "people";
  }
  if (asked) return asked;
  if (symptoms.includes("S-SCRIPT") && SCRIPT_AGAIN.test(lower)) {
    return "script";
  }
  return symptoms.includes("S-AUTO") &&
    AUTO_START.test(lower) &&
    TOO_OFTEN.test(lower) &&
    !NOT_HAPPENING.test(lower.replace(/\bshould(?: not|n't)\b/g, ""))
    ? "often"
    : undefined;
}

/** The wrong value gets through: nothing stops the save, or what should be disabled is not. */
const LETS_THROUGH =
  /(?:\bnot|n't|\bnever|\bno longer|\bstopped)\s+(?:being\s+)?(?:block(?:s|ed|ing)?|stop(?:s|ping)?|prevent(?:s|ing)?|hold(?:s|ing)?|disabl(?:e|es|ed|ing)|gr[ea]yed out)\b|\b(?:stays?|remains?|still)\s+enabled\b|\b(?:can(?!'t|not)|lets?|able to|still|manage to)\b[^.?!]{0,30}\b(?:sav(?:e|es|ed|ing)|submit(?:s|ted|ting)?|continue|proceed|through)\b/;
const CANNOT = /\b(?:can't|cannot|can not|unable|won't let)\b/;
const COMES_BACK =
  /\bcom(?:es|ing) back\b|\breappears?\b|\b(?:on|at|with|after) (?:every|each)\b|\bagain (?:on|at|with|after|every|each)\b/;
const IN_THE_MIDDLE =
  /\bcent(?:red|ered|re|er)\b|\bmiddle\b|\bmisplaced\b|\bwrong (?:place|position|spot)\b|\bwrongly (?:placed|positioned)\b/;
const AWAY =
  /\b(?:far(?: away)? from|away from|off to the (?:side|left|right)|not (?:next to|near|beside|at|on) (?:the|its|our)|nowhere near|offset|shifted|detached|off by|jumps?|arrow|misplaced|wrong (?:place|position|spot)|wrongly (?:placed|positioned))\b/;
const HIGHLIGHT_STAYS =
  /\b(?:highlight\w*|spotlight|outline|(?:red|blue|orange|yellow|coloured|colored) (?:box|frame|border)|focus overlay)\b[^.?!]{0,60}\b(?:over|on top|above|stays?|remains?|still|covers?|through)\b/;
const NOT_OPENING =
  /(?:\bnot|n't|\bnever)\s+(?:\w+\s+)?open(?:s|ing)?\b|\bclick(?:ing|ed|s)?\b[^.?!]{0,40}\bnothing\b|\bnothing happens\b/;

const RELAUNCHED =
  /\b(?:click|press|start|launch|open)\w*\b[^.?!]{0,40}\b(?:again|twice|(?:a |the )?second time)\b/;
const PASSED_OVER =
  /\b(?:skips?|skipped|skipping|passes over|jumps? over|jumped over|two steps)\b/;

/** A button or link of a step's own, not its Next, Back or Close. */
const STEP_BUTTON =
  /\b(?:buttons?|links?|cta|call[- ]to[- ]action|custom action)\b[^.?!]{0,40}\b(?:step|balloon|workflow|flow)\b|\b(?:step|balloon)\b(?:'s)?[^.?!]{0,30}\b(?:buttons?|links?|cta|call[- ]to[- ]action|custom action)\b/;
const PLAYER_BUTTON =
  /\b(?:next|done|back|previous|close|finish|skip|cancel|start|play)\b[^.?!]{0,8}\b(?:button|link|arrow)\b|\bperma?-?link\b/;
const OPENS_NOTHING =
  /\bnothing\b|(?:\bnot|n't|\bnever)\s+(?:\w+\s+)?(?:open|launch|start|work|go|do|respond|react|lead)\w*\b|\b(?:dead|broken|unresponsive)\b/;

const drawnWrong = (lower: string): Reported | undefined =>
  HIGHLIGHT_STAYS.test(lower)
    ? "highlight-stays"
    : AWAY.test(lower)
      ? "away"
      : undefined;

/** Which of a symptom's opposite complaints the message makes. */
export function reportedOf(
  message: string,
  symptoms: readonly SymptomId[],
): Reported | undefined {
  const lower = plain(message);
  if (symptoms.includes("S-VALIDATION")) {
    return LETS_THROUGH.test(lower) && !CANNOT.test(lower)
      ? "not-blocking"
      : drawnWrong(lower);
  }
  if (symptoms.includes("S-ANNOUNCE")) {
    const failing = NOT_HAPPENING.test(
      lower.replace(/\bshould(?: not|n't)\b/g, ""),
    );
    return !failing && (TOO_OFTEN.test(lower) || COMES_BACK.test(lower))
      ? "comes-back"
      : undefined;
  }
  if (
    RELAUNCHED.test(lower) &&
    symptoms.some(
      (s) => s === "S-LAUNCHER" || s === "S-LAUNCH" || s === "S-STEP",
    )
  ) {
    return "relaunched";
  }
  if (
    symptoms.some((s) => s === "S-LAUNCH" || s === "S-STEP") &&
    STEP_BUTTON.test(lower) &&
    !PLAYER_BUTTON.test(lower) &&
    OPENS_NOTHING.test(lower)
  ) {
    return "step-button";
  }
  if (symptoms.includes("S-STEP")) {
    if (PASSED_OVER.test(lower)) return "skips";
    return IN_THE_MIDDLE.test(lower) && !HIGHLIGHT_STAYS.test(lower)
      ? "misplaced"
      : drawnWrong(lower);
  }
  if (symptoms.includes("S-TOOLTIP") || symptoms.includes("S-LAUNCHER")) {
    return drawnWrong(lower);
  }
  return symptoms.includes("S-KC") && NOT_OPENING.test(lower)
    ? "not-opening"
    : undefined;
}

/** A workflow that does not open when launched: the widget, a launcher, a link, Ask Dapty (S-LAUNCH). */
const DOES_NOT_OPEN =
  /\b(?:does(?:n't| not)|won't|will not|did(?:n't| not)|can't|cannot|can not|fails? to|never)\s+(?:open|launch|run|begin)\b|\bclick(?:ing|ed|s)?\b[^.?!]{0,40}\bnothing\b|\bnothing happens\b|\bpermalink\b/;
/**
 * "Not playing", "not starting", "won't play", "not opening": it may not
 * open when launched or not start by itself, so the case runs S-LAUNCH and
 * S-AUTO together (A-1b), unless the message says how it was launched.
 */
const MAY_NOT_START =
  /(?:\bnot|n't)\s+(?:playing|starting|opening|launching|loading up)\b|\b(?:does(?:n't| not)|won't|will not|did(?:n't| not)|can't|cannot|can not|fails? to|never)\s+(?:play|start)\b/;
/** The SE says how the workflow was launched, so it is S-LAUNCH alone. */
const LAUNCHED =
  /\bclick(?:ing|ed|s)?\b|\btap(?:ping|ped|s)?\b|\bfrom the widget\b|\blauncher\b|\bpermalink\b|\blink\b/;
/**
 * A negative with no specific symptom ("is not working", "broken", "fails"):
 * the case runs S-LAUNCH and S-AUTO together rather than the KB cards (A-1).
 */
const BROKEN =
  /\bnot\b|n't\b|\bnever\b|\bno longer\b|\bstopped\b|\bbroken\b|\bfails?\b|\bfailing\b/;
/** A step that is stuck, broken, on the wrong element, ends early or takes the wrong branch (S-STEP). */
const STEP_PROBLEM = new RegExp(
  [
    "\\bstep\\s*\\d*\\b[^.?!]{0,40}\\b(?:stuck|broken|break|hangs?|freezes?|freezing|frozen|wrong (?:element|place|branch)|ends? (?:early|too soon)|skips?|jumps?|spinn)",
    "\\b(?:stuck|hangs?|ends? early|wrong branch|broken|breaking|failing|failed)\\b[^.?!]{0,30}\\bstep\\b",
    WORKFLOW_ERROR,
    HIGHLIGHT_STAYS.source,
  ].join("|"),
);

/** A validation that does not run (with "validation" in the message). */
const VALIDATION_IDLE =
  /(?:\bnot|n't|\bnever|\bno longer|\bstopped)\s+(?:being\s+)?(?:block(?:s|ing)?|stop(?:s|ping)?|prevent(?:s|ing)?|hold(?:s|ing)?|fir(?:e|es|ing)|trigger(?:s|ed|ing)?|run(?:s|ning)?|work(?:s|ing)?|check(?:s|ing)?|validates?|validating)\b/;
/** A field or button whose disabling is wrong: not disabled, or disabled for good (S-VALIDATION's disable group). */
const DISABLE_WRONG =
  /(?:\bnot|n't|\bnever|\bno longer)\s+(?:being\s+)?(?:disabled|blocked|greyed out|grayed out)\b|\b(?:stays?|remains?|still|always|stuck|keeps? being)\s+(?:disabled|greyed out|grayed out|blocked|enabled)\b/;
/** A field the SE says is not checked, with no kind named. */
const NOT_VALIDATED =
  /\bnot (?:being )?validated\b|\bno (?:error|validation) message\b/;
const BUTTON = /\bbuttons?\b/;
/** A click with no effect: a launcher that opens nothing, or a button a validation holds disabled. */
const DOES_NOTHING =
  /\bdoes nothing\b|\bdoes(?:n't| not) do anything\b|\bnothing happens\b|\b(?:does(?:n't| not)|won't|will not) (?:work|respond|click)\b|\bis(?:n't| not) (?:working|clickable|responding)\b|\bnot clickable\b/;
const TOOL_KINDS: readonly ContentKind[] = [
  "tooltip",
  "launcher",
  "validation",
];

/**
 * Phase 2 wording (ALL-FEATURES step 4): a validation that does not run or
 * does not hold its button, a button that does nothing, and a message
 * naming more than one kind of tool item. Ambiguous wording runs the union.
 */
function toolSymptoms(
  lower: string,
  kind: ContentKind | undefined,
  query: string | undefined,
  chosen?: ContentKind,
): SymptomRoute[] {
  if (
    HOW_TO.test(lower) ||
    NOT_A_SYMPTOM.test(wordingOf(lower)) ||
    STUDIO_UI.test(lower)
  )
    return [];
  const route = (k: ContentKind, named = true): Route => ({
    packId: "content-not-visible",
    kind: k,
    ...(named && query ? { query } : {}),
  });
  const found: SymptomRoute[] = [];
  if (
    (kind === "validation" && VALIDATION_IDLE.test(lower)) ||
    ((!kind || kind === "validation") &&
      (DISABLE_WRONG.test(lower) || NOT_VALIDATED.test(lower)))
  ) {
    found.push({ symptom: "S-VALIDATION", route: route("validation") });
  }
  if (
    !kind &&
    !WIDGET.test(lower) &&
    BUTTON.test(lower) &&
    DOES_NOTHING.test(lower)
  ) {
    // Which item the button is is not known, so no name is looked up: a
    // launcher check by a validation's button name would call it unpublished.
    found.push(
      { symptom: "S-LAUNCHER", route: route("launcher", false) },
      { symptom: "S-VALIDATION", route: route("validation", false) },
    );
  }
  if (NOT_VISIBLE.test(lower)) {
    for (const k of TOOL_KINDS) {
      if (chosen && k !== chosen) continue;
      const pattern = KIND_WORDS.find(([w]) => w === k)?.[1];
      if (pattern?.test(lower)) {
        found.push({ symptom: KIND_SYMPTOM[k], route: route(k) });
      }
    }
  }
  return found;
}

const SHOWS_AGAIN =
  /\b(?:keeps?|still) (?:showing|appearing|popping up|coming back)\b|\b(?:shows?|appears?|pops? up) again\b/;
const LANGUAGE_NAME = new RegExp(`\\b(${LANGUAGE_NAMES})\\b`, "g");
const LOCALE_PROBLEM = new RegExp(
  [
    "\\b(?:wrong|different) language\\b",
    `\\binstead of (?:the )?(?:${LANGUAGE_NAMES})\\b`,
    "\\blanguage (?:picker|selector|switcher|menu|list)\\b",
    "\\b(?:not|n't) (?:being )?translated\\b",
    `\\bin (?:${LANGUAGE_NAMES})\\b[^.?!]{0,20}\\bnot\\b`,
    "\\btranslations?\\b[^.?!]{0,30}\\b(?:missing|wrong|not)\\b",
  ].join("|"),
);
const ONBOARDING = /\bonboarding\b/;
const LINK =
  /\b(?:perma ?links?|apty links?|deep links?|share(?:d|able)? links?|aptyref)\b|\blinks? (?:we|i|they) (?:shared|sent)\b/;
/** A plain "link", for a kind a link opens (`PERMALINK_KIND`): the union fallback. */
const BARE_LINK = /\blinks?\b/;
const LINKABLE: ReadonlySet<ContentKind | undefined> = new Set([
  undefined,
  "workflow",
  "announcement",
  "knowledgeContent",
]);
/**
 * An announcement shows as a popup on both versions (5.x
 * `announcement.schema.ts:216-222`, 4.x `.letznav-overlay__popup`
 * `announcements.tsx:130,537`), and an auto-started workflow "pops up".
 */
const POPUP = /\bpop-?ups?\b/;
/** Lost progress: a checklist's or an onboarding task's, kept in the user's file. */
const PROGRESS_LOST =
  /\bprogress\b[^.?!]{0,40}\b(?:lost|gone|reset|wiped|disappear(?:ed|s)?|missing)\b|\b(?:lose|loses|losing|lost|resets?|wipes?)\b[^.?!]{0,30}\bprogress\b/;
const SAVED =
  /\bsaved? for later\b|\bsaved (?:workflows?|items?|list)\b|\bbookmark(?:s|ed)?\b/;
const REMINDER = /\breminders?\b|\bremind(?:ed|s)?\b/;
const SCRIPT =
  /\b(?:custom|augmentation|segment|advanced)\s+(?:js|javascript|scripts?|code)\b|\bactivit(?:y|ies)\b/;
/** "Check if any custom script is applied", "is any custom javascript injected": asks whether one runs. */
const SCRIPT_ASK =
  /\b(?:check|see|verify|confirm|find out|tell me)\b[^.?!]{0,30}\b(?:if|whether)\b|^\s*(?:is|are|does|do)\b[^.?!]{0,60}\b(?:applied|running|runs|run|injected|loaded|active|enabled|executing|executed)\b/;
const PERMALINK_KIND: Record<string, ContentKind> = {
  AN: "announcement",
  KC: "knowledgeContent",
};

/** The language the SE wants: the last one the message names ("English instead of French") that is not the wrong one shown. */
function wantedLanguage(lower: string): string | undefined {
  const names = [...lower.matchAll(LANGUAGE_NAME)]
    .filter(({ index }) => !isShownLanguage(lower, index))
    .map((m) => m[1] ?? "");
  const last = names.at(-1);
  return last ? LANGUAGE_CODES[last] : undefined;
}

/**
 * Phase 3 wording (ALL-FEATURES Phase 3 step 3): a link, a saved item, a
 * reminder, a script or activity, an onboarding task or the language, each
 * with a negative; else the union fallback for ambiguous wording: an
 * announcement, checklist or knowledge content named with any negative, one
 * that keeps showing or a checklist whose progress is lost; with no kind, a
 * popup (an announcement or an auto-started workflow) or lost progress (a
 * checklist or an onboarding task).
 */
function phase3Symptoms(
  message: string,
  lower: string,
  kind: ContentKind | undefined,
  query: string | undefined,
): SymptomRoute[] {
  // "Quarter close reminder" names an announcement, not a reminder problem.
  const wording = query ? lower.split(query.toLowerCase()).join(" ") : lower;
  if (NOT_A_SYMPTOM.test(wording) || STUDIO_UI.test(wording)) return [];
  const content = (k: ContentKind, extra: Partial<Route> = {}): Route =>
    ({
      packId: "content-not-visible",
      kind: k,
      ...(query ? { query } : {}),
      ...extra,
    }) as Route;
  const negative =
    BROKEN.test(wording) ||
    NOT_VISIBLE.test(wording) ||
    DOES_NOTHING.test(wording) ||
    DOES_NOT_OPEN.test(wording);
  const found: SymptomRoute[] = [];
  const permalink = permalinkIn(message);
  const linkWording =
    LINK.test(wording) || (BARE_LINK.test(wording) && LINKABLE.has(kind));
  if (permalink || (linkWording && negative)) {
    const linked = kind ?? PERMALINK_KIND[permalink?.type ?? ""] ?? "workflow";
    found.push({
      symptom: "S-LINK",
      route: content(linked, permalink ? { permalink } : {}),
    });
  }
  if (SAVED.test(wording) && negative)
    found.push({ symptom: "S-SAVE", route: content("workflow") });
  if (REMINDER.test(wording) && negative)
    found.push({ symptom: "S-REMIND", route: content("workflow") });
  if (SCRIPT.test(wording) && (negative || SCRIPT_ASK.test(wording)))
    found.push({ symptom: "S-SCRIPT", route: { packId: "logs-and-errors" } });
  if (ONBOARDING.test(wording) && negative && !kind)
    found.push({ symptom: "S-ONBOARD", route: content("workflow") });
  if (LOCALE_PROBLEM.test(wording)) {
    const language = wantedLanguage(wording);
    found.push({
      symptom: "S-LOCALE",
      route: content(kind ?? "workflow", language ? { language } : {}),
    });
  }
  if (found.length > 0) return found;
  const lost = PROGRESS_LOST.test(wording);
  const again = SHOWS_AGAIN.test(wording);
  if (
    (kind === "announcement" ||
      kind === "checklist" ||
      kind === "knowledgeContent") &&
    (negative || again || lost)
  ) {
    found.push({ symptom: KIND_SYMPTOM[kind], route: content(kind) });
  } else if (!kind && POPUP.test(wording) && (negative || again)) {
    found.push(
      { symptom: "S-ANNOUNCE", route: content("announcement") },
      { symptom: "S-AUTO", route: content("workflow") },
    );
  } else if (!kind && lost) {
    found.push(
      { symptom: "S-CHECKLIST", route: content("checklist") },
      { symptom: "S-ONBOARD", route: content("workflow") },
    );
  }
  return found;
}

/** The kind of item a route is about, as its symptom (WP6). */
const KIND_SYMPTOM: Record<ContentKind, SymptomId> = {
  workflow: "S-LIST",
  tooltip: "S-TOOLTIP",
  launcher: "S-LAUNCHER",
  announcement: "S-ANNOUNCE",
  validation: "S-VALIDATION",
  checklist: "S-CHECKLIST",
  knowledgeContent: "S-KC",
};

/** The symptom a check of one kind of item stands for. */
export const symptomOfKind = (kind: ContentKind): SymptomId =>
  KIND_SYMPTOM[kind];

export interface SymptomRoute {
  symptom: SymptomId;
  route: Route;
}

/**
 * Every symptom a message reports, ranked, each with the check it runs
 * (SE flow WP6): an ambiguous message gives several, and the case runs the
 * union of their groups. `routeSymptom` stays the single route the chat
 * runs today.
 * @internal
 */
export function routeSymptoms(
  message: string,
  chosen?: ContentKind,
): SymptomRoute[] {
  return handoffIn(message) ? [] : checksFor(message, chosen);
}

/** `routeSymptoms` for a message already known to be no hand-off, or checked anyway. */
export function checksFor(given: string, chosen?: ContentKind): SymptomRoute[] {
  const message = withoutMigration(given);
  const lower = message.toLowerCase();
  if (HOW_TO.test(lower) || INVESTIGATE.test(lower) || isVague(lower)) {
    return [];
  }
  const rest = withoutAdminAsk(message);
  if (rest !== undefined) {
    const others = checksFor(rest, chosen);
    return [...others, { symptom: "S-ADMIN", route: ADMIN_ROUTE }];
  }
  const lead = captureRoute(message, lower, chosen)
    ? undefined
    : leadOf(message, chosen);
  if (lead) return lead;
  const found: SymptomRoute[] = [];
  const add = (symptom: SymptomId, route: Route) => {
    const at = found.findIndex((f) => f.symptom === symptom);
    if (at < 0) found.push({ symptom, route });
    // The capture-flagged route wins the de-duplication (R1-m7).
    else if ("capture" in route && route.capture)
      found[at] = { symptom, route };
  };
  const kind = chosen ?? kindIn(lower);
  const workflow = kind === "workflow" || (!kind && FAILS_AT_STEP.test(lower));
  const query = itemName(message, chosen);
  const workflowRoute: Route = {
    packId: "content-not-visible",
    kind: "workflow",
    ...(query ? { query } : {}),
  };
  if (workflow && (STEP_PROBLEM.test(lower) || stepNotShown(lower)))
    add("S-STEP", elementRoute(message, "workflow", chosen));
  if (workflow && AUTO_START.test(lower) && NOT_HAPPENING.test(lower)) {
    add("S-AUTO", workflowRoute);
  }
  if (workflow && !AUTO_START.test(lower)) {
    if (
      DOES_NOT_OPEN.test(lower) ||
      (MAY_NOT_START.test(lower) && LAUNCHED.test(lower))
    ) {
      add("S-LAUNCH", workflowRoute);
    } else if (MAY_NOT_START.test(lower)) {
      add("S-LAUNCH", workflowRoute);
      add("S-AUTO", workflowRoute);
    }
  }
  const single = checkFor(message, chosen);
  if (single) {
    const symptom: SymptomId =
      single.packId === "widget-not-visible"
        ? "S-WIDGET"
        : single.packId === "logs-and-errors"
          ? "S-LOGS"
          : single.packId === "page-readiness"
            ? "S-PAGE"
            : single.packId === "element-not-found"
              ? single.kind === "workflow"
                ? "S-STEP"
                : KIND_SYMPTOM[single.kind]
              : KIND_SYMPTOM[single.kind];
    add(symptom, single);
  }
  if (!workflow) {
    for (const tool of toolSymptoms(lower, kind, query, chosen)) {
      add(tool.symptom, tool.route);
    }
  }
  for (const more of phase3Symptoms(message, lower, kind, query)) {
    add(more.symptom, more.route);
  }
  // "The split step goes down the wrong branch": the whole run, not one step.
  const stepOnly =
    found.length === 1 && found[0]?.symptom === "S-STEP" && !chosenStep(lower);
  if (stepOnly) {
    const id = wordedId(message, kind, wordedRoute, chosen);
    if (id && WHOLE_RUN.has(id)) return routesFor(id, kind, query, message);
  }
  if (found.length === 0) {
    const of = kind ?? synonymKind(plain(message));
    const id = wordedId(message, of, wordedRoute, chosen);
    if (id) return routesFor(id, of, query, message);
  }
  if (workflow && found.length === 0 && BROKEN.test(lower)) {
    add("S-LAUNCH", workflowRoute);
    add("S-AUTO", workflowRoute);
  }
  return found;
}

const QUOTED_ALL = new RegExp(QUOTED.source, "g");

const firstKind = (text: string): ContentKind | undefined =>
  KIND_WORDS.find(([, pattern]) => pattern.test(text))?.[0];

/** Whether the message says the kind's word outside a quoted name. */
export const saysKind = (message: string, kind: ContentKind): boolean =>
  KIND_WORDS.some(
    ([own, pattern]) =>
      own === kind &&
      pattern.test(message.replace(QUOTED_ALL, " ").toLowerCase()),
  );

const TYPO_TARGETS = [
  "workflow",
  "tooltip",
  "launcher",
  "announcement",
  "validation",
  "checklist",
].flatMap((noun) => [noun, `${noun}s`]);

/**
 * One letter swapped with its neighbour, missing or doubled: the slips
 * that turn "workflow" into "worklfow". A changed letter, or one missing
 * from the last two, is not one, so a real word ("launches") is never read
 * as a kind.
 */
function isSlipOf(word: string, target: string): boolean {
  if (word === target) return false;
  if (word.length === target.length) {
    const at = [...word].findIndex((c, i) => c !== target[i]);
    return (
      at >= 0 &&
      word[at] === target[at + 1] &&
      word[at + 1] === target[at] &&
      word.slice(at + 2) === target.slice(at + 2)
    );
  }
  const [short, long] =
    word.length < target.length ? [word, target] : [target, word];
  if (long.length - short.length !== 1) return false;
  const at = [...short].findIndex((c, i) => c !== long[i]);
  // A letter missing near the end is an inflection ("launches"), not a slip.
  if (at < 0 || at >= long.length - 2) return false;
  return short.slice(at) === long.slice(at + 1);
}

/** The message with a mistyped kind noun spelled right. */
export function withKindTyposFixed(lower: string): string {
  return lower.replace(/\b[a-z]{6,14}\b/g, (word) => {
    if (TYPO_TARGETS.includes(word)) return word;
    return TYPO_TARGETS.find((target) => isSlipOf(word, target)) ?? word;
  });
}

/** "The general checklist", "a troubleshooting checklist": a list of things to check. */
const NOT_THE_KIND =
  /\b(?:general|troubleshooting|debug(?:ging)?) checklist\b/g;

/**
 * Owner C15: a kind word in the SE's own words wins over one inside a quoted
 * item name ("the checklist 'Sales workflow basics'"); a name decides only
 * when nothing else names a kind ("'New hire checklist' is not showing").
 */
function kindIn(message: string): ContentKind | undefined {
  const lower = withKindTyposFixed(message).replace(NOT_THE_KIND, " ");
  return firstKind(lower.replace(QUOTED_ALL, " ")) ?? firstKind(lower);
}

/** "The tooltip on the workflow step": the step's workflow is the item, the other kind word names the step. */
const WORKFLOW_STEP = /\b(?:work)?flow steps?\b/;

/**
 * Owner 3b: the kinds an unquoted message names when it names two or more
 * ("the Sales workflow basics checklist"), in KIND_WORDS order, for the SE
 * to choose from; otherwise none. A quoted name keeps owner C15-R2's rule.
 */
export function kindChoicesIn(message: string): ContentKind[] {
  const lower = withKindTyposFixed(message.toLowerCase());
  if (QUOTED.test(lower) || WORKFLOW_STEP.test(lower)) return [];
  const kinds = KIND_WORDS.filter(([, pattern]) => pattern.test(lower)).map(
    ([kind]) => kind,
  );
  return kinds.length > 1 ? kinds : [];
}

const PAGE_LOOKS =
  /\b(?:our|my|their|the|host|whole) (?:\w+ )?(?:pages?|site|website|app|application|form|layout|header|menu|buttons?)\b[^.?!]{0,40}\b(?:looks?|broke|broken|changed|different|restyled|styl\w+|shifted|moved)\b[^.?!]*\b(?:apty|extension|player|widget)\b|\b(?:apty|extension|player|css)\b[^.?!]{0,30}\b(?:changes?|changed|breaks?|broke|affects?|restyles?|overrides?|leaks?)\b[^.?!]{0,20}\b(?:our|my|the|host) (?:\w+ )?(?:pages?|site|app|application|form|layout)\b/;
/** The page's own style sheet, named as what changes Apty. */
const PAGE_CSS =
  /\b(?:host|page|site|website|app|application|customer|client|salesforce|portal)(?:'s)? (?:\w+ )?(?:css|styles?|stylesheets?)\b|\b(?:css|styles?|stylesheets?) (?:of|from) (?:the|our|their|my) (?:\w+ )?(?:page|site|website|app|application|portal)\b/;
const LOOK_ABOUT: ReadonlyArray<[NonNullable<Look["about"]>, RegExp]> = [
  ["page", PAGE_LOOKS],
  ["page-css", PAGE_CSS],
  ["css", /\b(?:css|stylesheet|custom styl\w+)\b/],
  ["font", /\b(?:fonts?|typeface)\b/],
  ["icon", BLANK_ICON],
  ["button", /\bbuttons?\b/],
  [
    "text",
    /\b(?:text|words|letters|writing|readable|unreadable|illegible|contrast)\b/,
  ],
  [
    "colour",
    /\b(?:colou?r\w*|theme[sd]?|brand\w*|dark|light|unstyled|styling)\b/,
  ],
];
const THEME_CHANGED =
  /\b(?:changed|updated|edited|switched|replaced|modified|set|published|new|picked|chose)\b[^.?!]{0,40}\b(?:theme|colou?rs?|fonts?|branding|css)\b|\b(?:theme|colou?r|branding) (?:change|update)s?\b/;

/** What a message about how Apty looks complains of, and whose look it is. */
export function lookOf(message: string): Look {
  const lower = plain(message);
  const about = LOOK_ABOUT.find(([, pattern]) => pattern.test(lower))?.[0];
  const kind =
    kindIn(lower) ??
    (/\b(?:widget|launcher pill|side ?bar|need help)\b/.test(lower) &&
    about !== "page"
      ? ("widget" as const)
      : undefined);
  return {
    message,
    ...(kind ? { kind } : {}),
    ...(about ? { about } : {}),
    ...(THEME_CHANGED.test(lower) ? { changed: true as const } : {}),
  };
}

/** The kind of item a message names, if any. */
export const itemKindIn = (message: string): ContentKind | undefined =>
  kindIn(message.toLowerCase());

/** Whether the message names a kind of item. */
export const hasKindWord = (message: string): boolean =>
  kindIn(message.toLowerCase()) !== undefined;

const KINDS: ReadonlySet<string> = new Set(KIND_WORDS.map(([kind]) => kind));

/**
 * K27, E5: "Run the check" on a KB card asks for a pack by id; the route
 * takes the item's name, step and language from the SE's own message, as
 * `routeSymptom` would. An id or kind outside the router's own packs runs
 * nothing.
 */
export function routeCheck(
  message: string,
  request: { packId: string; kind?: string },
): Route | undefined {
  const lower = message.toLowerCase();
  if (request.kind !== undefined && !KINDS.has(request.kind)) return undefined;
  const kind = (request.kind as ContentKind | undefined) ?? kindIn(lower);
  switch (request.packId) {
    case "widget-not-visible":
    case "page-readiness":
      return { packId: request.packId };
    case "logs-and-errors":
      return APTY_404.test(lower)
        ? { packId: "logs-and-errors", about404: true }
        : { packId: "logs-and-errors" };
    case "element-not-found":
      // Run checks and Re-check keep the capture rows of a capture ask (R1-m7).
      return kind
        ? {
            ...elementRoute(message, kind, request.kind ? kind : undefined),
            ...(isCaptureAsk(lower) ? { capture: true as const } : {}),
          }
        : undefined;
    case "content-not-visible": {
      const query =
        itemName(message, request.kind ? kind : undefined) ??
        negativeSubject(message);
      const language = languageOf(lower);
      return {
        packId: "content-not-visible",
        kind: kind ?? "workflow",
        ...(query ? { query } : {}),
        ...(language ? { language } : {}),
      };
    }
    default:
      return undefined;
  }
}

/**
 * The route with the workflow symptom the message reports (S-AUTO, S-LAUNCH),
 * so the content check adds that symptom's groups (SE flow WP8).
 */
export function withWorkflowSymptom(
  route: Route,
  message: string,
  chosen?: ContentKind,
): Route {
  if (route.packId !== "content-not-visible" || route.kind !== "workflow") {
    return route;
  }
  const permalink = permalinkIn(message);
  // "Does not start" is both: opening it also looks for its start step here.
  const found = checksFor(message, chosen).map((s) => s.symptom);
  const symptom =
    permalink || found.includes("S-LAUNCH")
      ? ("S-LAUNCH" as const)
      : found.includes("S-AUTO")
        ? ("S-AUTO" as const)
        : undefined;
  const query = route.query ?? permalink?.sourceId;
  return {
    ...route,
    ...(symptom ? { symptom } : {}),
    ...(permalink ? { permalink } : {}),
    ...(query ? { query } : {}),
  };
}

/** The words before the negative: "Create a lead is not playing" names "Create a lead". */
const NEGATIVE_SUBJECT =
  /^\s*(?=\S)(?:the\s+|our\s+|my\s+)?(.{2,60}?)\s+(?:is\s+not|isn't|(?:is|are|was)\s+never|is\s+broken|not|doesn't|does\s+not|won't|will\s+not|stopped|never|no\s+longer|fails?)\b/i;
const NOT_A_SUBJECT =
  /^(?:it|this|that|nothing|everything|apty|i|we|they|he|she|the page|this page|page|widget|the widget|apty widget|the apty widget)$/i;

/**
 * A name the message puts before a negative and that names no kind of
 * item, for the responder to look up in the workflow list (A-1): "Create a
 * lead is not playing" with no "workflow" in it.
 */
function negativeSubject(given: string): string | undefined {
  const message = withoutMigration(given);
  const lower = message.toLowerCase();
  if (HOW_TO.test(lower) || INVESTIGATE.test(lower)) return undefined;
  if (kindIn(lower) || WIDGET.test(lower)) return undefined;
  const raw = NEGATIVE_SUBJECT.exec(message)?.[1];
  const name =
    raw === undefined
      ? undefined
      : withoutStrayQuotes(raw)
          .replace(/^['‘]|['’]$/g, "")
          .trim();
  if (
    !name ||
    name.length < 3 ||
    NOT_A_SUBJECT.test(name) ||
    GENERIC_NOUN.test(name) ||
    CLAUSE.test(name)
  ) {
    return undefined;
  }
  return name;
}

/** Words that ask about a rule, segment or audience rather than a symptom. */
const ABOUT_RULES =
  /\b(?:why|rules?|segments?|audiences?|visibility|entry points?|conditions?)\b(?!\.json)/;
/** ABOUT_RULES without "why": what decides an item's showing, asked even as a question. */
const RULE_TOPIC =
  /\b(?:rules?|segments?|audiences?|visibility|entry points?|conditions?)\b(?!\.json)/;

/** "What is the entry point rule for …": asks what an item's rules are, not how to write one. */
const WHAT_IS_RULE = /^\s*what (?:is|are)\b/;

/** Whether the message asks about the rules, segments or conditions that decide an item. */
export function asksAboutRules(message: string): boolean {
  return RULE_TOPIC.test(message.toLowerCase());
}

/**
 * Whether the message reports a problem with something it names, or asks
 * about what decides its showing, so a name found in the published content
 * can pick the check (see `named-item.ts`). A how-to question stays the
 * model's unless it asks what an item's rules are ("what is the entry
 * point rule for …"): then only a published name the message holds makes
 * it a check.
 * A request to investigate stays the model's.
 */
export function reportsProblem(message: string): boolean {
  const lower = message.toLowerCase();
  if (INVESTIGATE.test(lower)) return false;
  if (HOW_TO.test(lower))
    return WHAT_IS_RULE.test(lower) && RULE_TOPIC.test(lower);
  return (
    NOT_VISIBLE.test(lower) ||
    BROKEN.test(lower) ||
    DOES_NOTHING.test(lower) ||
    DOES_NOT_OPEN.test(lower) ||
    MAY_NOT_START.test(lower) ||
    ABOUT_RULES.test(lower) ||
    reportsTrouble(plain(message))
  );
}

const TITLE_WORD = /^\p{Lu}[\p{L}\p{N}'’-]+$/u;

/**
 * Whether the message gives an Apty item as its subject, so the published
 * content is worth looking it up in: a kind word (typos fixed), a quoted or
 * "called" name, a name its wording gives (`namesGivenIn`), two title-case
 * words in a row after the first word, or something missing from the Apty
 * widget. "Why is the page slow today" has none.
 */
export function namesAptySubject(message: string): boolean {
  const lower = message.toLowerCase();
  if (kindIn(lower)) return true;
  if (WIDGET.test(lower) && NOT_VISIBLE.test(lower)) return true;
  if (QUOTED.test(message) || CALLED.test(message)) return true;
  if (namesGivenIn(message).length > 0) return true;
  let run = 0;
  for (const word of message.split(/\s+/).slice(1)) {
    const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    run = TITLE_WORD.test(bare) ? run + 1 : 0;
    if (run >= 2) return true;
  }
  return false;
}

/** A name's small words, inside it only: "Close the Books". */
const NAME_GLUE = /^(?:a|an|the|of|to|for|and|in|on|with|&|-)$/;
const PRODUCT_NAME =
  /^(?:(?:apty|ask|dapty|client|widget|studio|admin|desktop|extension|chrome|edge|google|microsoft|network|tab|devtools|console|settings|page|qa|uat|english|french|german|spanish|the|my|our)\s*)+$/i;
/** Openers a sentence may start with a capital: never the start of a name. */
const SENTENCE_START =
  /^(?:the|our|my|why|what|when|where|how|is|are|can|could|please|users?|people|they|we|i|it|this|that|a|an|after|since|on|in|for|clicking|some|all|no|not|does|do|hi|hello|help|check|only|every|if|there|two|and|but|tooltips?|(?:work)?flows?|launchers?|announcements?|validations?|checklists?)$/i;

const namesInTitleCase = (name: string): boolean =>
  name
    .split(/\s+/)
    .every((w) => NAME_GLUE.test(w.toLowerCase()) || /^[\p{Lu}\d]/u.test(w));

/** Runs of two or more title-case words anywhere in the message: "can you check Close Books". */
function titledNames(message: string): string[] {
  const names: string[] = [];
  let run: string[] = [];
  const close = () => {
    while (run.length > 0 && NAME_GLUE.test(run.at(-1) ?? "")) run.pop();
    if (run.length >= 2) names.push(run.join(" "));
    run = [];
  };
  for (const raw of message.split(/\s+/)) {
    const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const capital = /^\p{Lu}[\p{L}\p{N}'’&-]*$/u.test(word);
    if (capital && !(run.length === 0 && SENTENCE_START.test(word))) {
      run.push(word);
    } else if (run.length > 0 && (NAME_GLUE.test(word) || /^\d+$/.test(word))) {
      run.push(word);
    } else {
      close();
    }
    if (/[.?!,;:]$/.test(raw)) close();
  }
  close();
  return names.filter(
    (name) => !PRODUCT_NAME.test(name) && !GENERIC_NOUN.test(name),
  );
}

/** The names the message's own wording gives an item: quoted, "called …", before or after a kind noun, or before a negative. */
export function namesGivenIn(message: string): string[] {
  const quoted = [...message.matchAll(QUOTED_ALL)].map((m) => m[1] ?? "");
  const named = [
    ...quoted,
    itemName(message, undefined, true),
    negativeSubject(message),
    ...(HOW_TO.test(message.toLowerCase()) ? [] : titledNames(message)),
  ];
  return [
    ...new Set(
      named.flatMap((name) => {
        const trimmed = name?.trim();
        return trimmed && trimmed.length >= 3 ? [trimmed] : [];
      }),
    ),
  ];
}

/** "Can you check Close Books", "Close Books?": asks about an item without naming a problem. */
const CHECK_ITEM =
  /^\s*(?:(?:hi|hello|hey|please|can you|could you|would you)[\s,]+)*(?:check|look (?:at|into)|test|debug|diagnose|troubleshoot|verify)\s+\S|^[^?\n]{3,60}\?\s*$/;
export function asksToCheck(message: string): boolean {
  const lower = plain(message);
  return (
    !HOW_TO.test(lower) && !INVESTIGATE.test(lower) && CHECK_ITEM.test(lower)
  );
}

/** Words of a report that never name an item on their own. */
const ORDINARY = new Set([
  ...NOT_IN_BARE_NAME,
  ..."a an and or but so of to in on at for with from by as if then than here there today now again always still only just very really too also please help hi hello hey thanks say says said tell told report reports reported working work works worked broken break breaks broke wrong slow late long take takes took problem problems issue issues error errors fail fails failed failing stuck stop stops stopped start starts started starting load loads loading loaded appear appears run runs running happen happens happening something someone everyone everything anything one two time times day week morning yesterday site browser screen button field form tab data record login save saving click clicking clicked app application system computer because since after before while during up down out off over good bad weird strange odd check look new old same different other".split(
    " ",
  ),
]);
/** Whether two or more words are left that could be an item's name, so the published names are worth reading. */
export function mayHoldName(message: string): boolean {
  const left = plain(message)
    .replace(/n't\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !ORDINARY.has(word));
  return left.length >= 2;
}

const NAMED_KIND =
  "(?:(?:work)?flows?|guides?|walk-?throughs?|tours?|tool-?tips?|hints?|launchers?|beacons?|announcements?|pop-?ups?|surveys?|validations?|checklists?|learning paths?|knowledge (?:content|article)|articles?|onboarding|tasks?|items?|content)";
const KIND_BEFORE_QUOTE = new RegExp(
  `\\b${NAMED_KIND}(?:\\s+(?:is\\s+)?(?:called|named|titled))?[\\s:(]*$`,
  "i",
);
const KIND_AFTER_QUOTE = new RegExp(
  `^[\\s),]*(?:\\w+\\s)?${NAMED_KIND}\\b`,
  "i",
);
const KIND_CALLED = new RegExp(
  `\\b${NAMED_KIND}\\s+(?:(?:is|that is|which is)\\s+)?(?:called|named|titled)\\s+$`,
  "i",
);
/** An id is never read out of a sentence by mistake. */
const ITEM_ID = /^(?:\d{2,}|[0-9a-f]{8}-[0-9a-f-]{4,})$/i;

/**
 * Whether the message itself says that `name` is an item's name: quoted
 * beside a kind word, "a tooltip called …", or an id. Any other name was
 * read out of a sentence and may be a phrase, or text on the page ("the
 * button "Save" stays disabled"), until the published content has it.
 */
export function saysItsName(message: string, name: string): boolean {
  if (ITEM_ID.test(name) || LOGGED_FLOW_ID.exec(message)?.[1] === name) {
    return true;
  }
  for (const match of message.matchAll(QUOTED_ALL)) {
    const inside = match[1] ?? "";
    if (!inside.includes(name)) continue;
    const opens = match.index + match[0].indexOf(inside) - 1;
    const closes = match.index + match[0].length;
    if (
      KIND_BEFORE_QUOTE.test(message.slice(0, opens)) ||
      KIND_AFTER_QUOTE.test(message.slice(closes))
    ) {
      return true;
    }
  }
  const at = message.indexOf(name);
  return at > 0 && KIND_CALLED.test(message.slice(0, at));
}

/** "The code tooltip", "tooltip Code": the words stand where an item's name does. */
export function isBesideKind(message: string, words: string): boolean {
  const lower = message.toLowerCase();
  const at = lower.indexOf(words.toLowerCase());
  if (at < 0) return false;
  return (
    new RegExp(`^\\s+(?:${KIND_NOUN})\\b`).test(
      lower.slice(at + words.length),
    ) || new RegExp(`\\b(?:${KIND_NOUN})\\s+$`).test(lower.slice(0, at))
  );
}

const PLURAL_KIND =
  /\b(?:(?:work)?flows|tool-?tips|launchers|announcements|validations|checklists|learning paths)\b/;
const ONE_KIND =
  /\b(?:(?:work)?flow|tool-?tip|launcher|announcement|validation|checklist|learning path)\b|\b(?:one|1|another|certain) of (?:the|our|my|these|those)\b/;
/** "Workflows are not visible": about all of a kind, so there is no item to ask for. */
export function isAboutAllOfKind(message: string): boolean {
  const lower = withKindTyposFixed(message.toLowerCase());
  return PLURAL_KIND.test(lower) && !ONE_KIND.test(lower);
}

/** A how-to question, which no check answers. */
export const asksHowTo = (message: string): boolean =>
  HOW_TO.test(plain(message));

/** A name the message gives with no "the" before it, when it gives no other (see `itemName`). */
export function bareItemName(message: string): string | undefined {
  return itemName(message) === undefined
    ? itemName(message, undefined, true)
    : undefined;
}

/**
 * The symptoms a workflow message with a negative but no specific symptom
 * stands for: whether it does not open, or does not start by itself (A-1).
 * A message that says the item is not visible is S-LIST, not this.
 */
export function workflowFallbackSymptoms(
  message: string,
): Array<"S-LAUNCH" | "S-AUTO"> {
  const lower = message.toLowerCase();
  if (HOW_TO.test(lower) || NOT_VISIBLE.test(lower) || !BROKEN.test(lower)) {
    return [];
  }
  return ["S-LAUNCH", "S-AUTO"];
}
