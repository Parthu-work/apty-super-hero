/**
 * Problems as people type them without the words the main patterns need (a
 * kind of item and "not visible"), each mapped to a fixed route. Two sets:
 * `leadingRoute` for wording the main patterns would send to the wrong
 * check, `wordedRoutes` for wording they do not know. Pure text, no names.
 */
import type { RouteId } from "./route-ids.js";
import type { ContentKind } from "./types.js";

const NEG =
  "(?:\\bnot|n't|\\bnever|\\bno longer|\\bcannot|\\bstops?|\\bstopped|\\bfails?|\\bfailed|\\bfailing|\\bbroken)";

const SCRIPT_NOUN =
  "(?:segment(?:ation)?|application|application[- ]level|app[- ]level|dom[- ]?change|(?:page |(?:app|application) )?load|window|custom)[- ](?:java ?script|js|scripts?)";
const SCRIPT_WRONG = `(?:${NEG}|\\balways\\b|\\bonly\\b|\\bsome\\b|\\btwice\\b|\\btwo times\\b|\\bagain and again\\b|\\berrors?\\b|\\bdoes nothing\\b|\\bwrong\\b)`;
const near = (a: string, b: string, gap = 80) =>
  new RegExp(`${a}[^.?!]{0,${gap}}?${b}|${b}[^.?!]{0,${gap}}?${a}`);

const VALIDATOR = near(
  "\\b(?:custom )?(?:validators?|validation (?:custom )?scripts?|validation (?:custom )?(?:js|javascript|code))\\b",
  "(?:\\balways\\b|\\bnever\\b|\\bwrong\\b|\\bfails?\\b|\\bpass(?:es)?\\b|n't\\b|\\bnot\\b|\\berrors?\\b|\\bignored\\b)",
);
const RULE_SCRIPT = near(
  "\\brules?(?:'s|’s)? (?:custom |own )?(?:scripts?|js|javascript|code)\\b|\\b(?:custom )?scripts? (?:rule|condition)s?\\b",
  "(?:\\balways\\b|\\bnever\\b|\\bwrong\\b|\\bfails?\\b|\\bfalse\\b|\\btrue\\b|n't\\b|\\bnot\\b|\\berrors?\\b)",
);
const SCRIPT_FAILS = near(`\\b${SCRIPT_NOUN}\\b`, SCRIPT_WRONG);

const CLIENT = "(?:clients?|widget|extension|player|loader|snippet)";
const CLIENT_OLD = new RegExp(
  [
    `\\b(?:old|older|outdated|out[- ]of[- ]date|previous|stale|wrong)\\b(?: apty)?(?: ${CLIENT})?(?: version)?(?: of)?(?: the)?(?: apty)? ${CLIENT}\\b`,
    `\\b(?:apty|${CLIENT})\\b[^.?!]{0,50}\\b(?:old|older|outdated|out[- ]of[- ]date|previous|stale) (?:version|build|release)\\b`,
    `\\b(?:apty|${CLIENT})\\b[^.?!]{0,30}\\b(?:did not|didn't|does not|doesn't|has not|hasn't|won't|not|never)\\s+(?:auto[- ]?)?(?:update[ds]?|upgrade[ds]?|updating)\\b`,
  ].join("|"),
);
const TWO_WIDGETS =
  /\b(?:two|2|double|duplicate|multiple|second)\b[^.?!]{0,20}\b(?:apty )?(?:widgets?|clients?|players?|apty icons?)\b|\bwidgets?\b[^.?!]{0,30}\b(?:twice|two times|duplicated)\b|\b(?:both )?(?:apty )?4(?:\.x)? and (?:apty )?5(?:\.x)?\b[^.?!]{0,40}\b(?:same|one|together|both|load|run)/;
const ENV_NAME =
  "(?:test|testing|qa|uat|dev|development|staging|stage|sandbox|prod|production|pre-?prod|live)";
const WRONG_ENVIRONMENT = new RegExp(
  [
    `\\b${ENV_NAME}\\b[^.?!]{0,40}\\b(?:shows?|showing|loads?|loading|gets?|getting|serves?|uses?|using|has|have|with|displays?)\\b[^.?!]{0,20}\\b${ENV_NAME}\\b(?: content| items?| workflows?| data| version| environment)?`,
    `\\bcontent (?:from|of) (?:the )?(?:wrong|other|another) environment\\b`,
    `\\b(?:wrong|another|different) environment\\b`,
    `\\b${ENV_NAME} content\\b[^.?!]{0,30}\\b(?:on|in) (?:the |our )?${ENV_NAME}\\b`,
  ].join("|"),
);
const APTY_DEAD = new RegExp(
  [
    "\\bapty\\b(?: \\w+){0,2}? (?:does|did|do|is|will|can)?\\s?(?:not|n't|never|no longer)\\s+(?:load|loading|show|showing|start|starting|appear|appearing|open|opening|work|working|run|running|there|come|coming|visible|available)\\b",
    "\\bapty (?:doesn't|didn't|won't|isn't|can't|stopped|fails to|failed to)(?: \\w+)? ?(?:load|loading|show|showing|start|starting|appear|appearing|open|opening|work|working|run|running|come|visible)\\b",
    "\\bapty (?:is|seems|looks|went) (?:down|dead|broken|gone|missing|completely gone)\\b",
    "\\b(?:no|without) (?:apty|widget|apty widget|apty icon)\\b(?! (?:key|studio|admin))",
    "\\bnothing (?:from|of) apty\\b",
    "\\bwidget\\b[^.?!]{0,25}(?:\\b(?:not|never|no longer|stopped|broken|blank|empty|crash(?:es|ed)?|dead)\\b|n't\\b)",
    "\\bwidget\\b[^.?!]{0,20}\\b(?:disappeared|missing|gone|vanished|hidden)\\b",
    "\\bapty icon\\b[^.?!]{0,30}(?:\\b(?:not|never|missing|gone)\\b|n't\\b)",
  ].join("|"),
);

const SOME_PAGES =
  /\b(?:only )?(?:(?:shows?|works?|appears?|loads?|visible|comes?|runs?|opens?|displays?|plays?|there|is)\s+)(?:up\s+)?(?:only\s+)?(?:on|in|for) (?:only )?(?:one|some|certain|a few|the first|the main|the home|other|this) (?:page|url|screen|site|tab|module)s?\b[^.?!]{0,30}\b(?:not|n't|only|never)\b|\bone (?:page|url|screen) (?:but|and) not (?:on )?(?:another|the other|others)\b|\b(?:only|just) (?:shows?|works?|appears?|loads?|visible|comes?) (?:up )?(?:on|in) (?:one|some|certain|a few|the main|the home|the first)\b|\b(?:only|just) (?:on|in) (?:one|some|certain|a few) (?:page|url|screen|site|module)s?\b|\bsome (?:page|url|screen)s?\b[^.?!]{0,30}\b(?:but )?(?:not|n't)\b[^.?!]{0,20}\b(?:others?|all|every)\b|\bmissing (?:on|from) (?:one|some|certain|a few|another|other) (?:page|url|screen)s?\b|\b(?:not|n't)\b[^.?!]{0,20}\bon (?:every|all|the other|other|another|some|certain) (?:page|url|screen)s?\b/;
const GONE_WORD =
  "(?:\\b(?:not|never|no longer|gone|missing|disappear(?:s|ed)?|vanish(?:es|ed)?|stops?|stopped|only)\\b|n't\\b)";
const MOVES_ON = `\\b(?:${[
  "navigat(?:e|es|ed|ing|ion)",
  "(?:url|address|route|page|screen|view) changes?",
  "chang(?:e|es|ed|ing) (?:the )?(?:pages?|url|screens?|views?|route)",
  "(?:go|goes|going|move|moves|moving|switch|switches|switching|through) to (?:another|the next|a different|the other) (?:page|screen|view|tab)",
  "switch(?:es|ing)? (?:pages|screens|views|tabs)",
].join("|")})\\b`;
/** Content that shows on the first page of a visit and not after an in-page navigation. */
const AFTER_MOVE = new RegExp(
  [
    `\\b(?:first|initial) (?:page |full )?(?:load|page|visit)\\b[^.?!]{0,60}${GONE_WORD}`,
    `${GONE_WORD}[^.?!]{0,60}${MOVES_ON}`,
    `${MOVES_ON}[^.?!]{0,60}${GONE_WORD}`,
  ].join("|"),
);
const OVER_VISIBLE =
  /\b(?:visible|shown|showing|shows?(?: up)?|appears?|displayed|seen|pops up|available)\b[^.?!]{0,20}\b(?:to|for|by) (?:the )?(?:wrong|all|every|everyone|everybody|other|people who|users? who|users? that|anyone|too many|unintended|people outside)\b|\b(?:everyone|everybody|all users|wrong (?:users?|people|audience|group|role|department)|other (?:users?|teams?|departments?|roles?))\b[^.?!]{0,20}\b(?:can )?(?:sees?|gets?|receives?)\b|\bshould(?: not|n't) (?:see|be (?:visible|shown|seen|showing)|show|get|appear)\b|\bnot (?:supposed|meant|allowed) to (?:see|be|show|get)\b|\bwrong (?:audience|users?|people)\b/;
/** On pages it does not belong on, or to people it is not for. */
const TOO_WIDE =
  /\b(?:on|across|in|over) (?:every|each|all(?: of)?|too many|far too many|other|unrelated) (?:single )?(?:the |our )?(?:other )?(?:pages?|screens?|tabs?|sites?|applications?|apps?)\b|\beverywhere\b|\b(?:people|users?|colleagues?|staff|someone|anyone|everyone) (?:who are |from )?(?:outside|not in|not part of)\b/;
const NOT_ANYWHERE =
  /\b(?:not|never|no longer|cannot|missing|gone|stopped)\b|n't\b/;
const SHOWN =
  /\b(?:shows?|shown|showing|appears?|appearing|sees?|seeing|visible|gets?|getting|displays?|displayed|pops? up|there|is|are)\b/;
/** It came back after it was closed, rather than being on many pages. */
const CAME_BACK =
  /\b(?:again|back|repeat\w*|re-?appear\w*|each time|every time|keeps?|closed|closing|dismiss\w*)\b/;
const REPEATS =
  /\b(?:repeats?|repeating|repeated(?:ly)?|re-?appears?|re-?appearing)\b|\bkeeps? (?:on )?(?:showing|appearing|coming|popping|displaying|returning)\b|\b(?:comes?|pops?|shows?|appears?|showing|coming|appearing|there)(?: up)?(?: back)? (?:again|every (?:time|day|login|page|visit)|each time|on every)\b|\bcomes? back\b|\bshown (?:again|twice|every)\b|\bagain (?:and again|after (?:it|i|they|we|being|closing|dismissing))\b/;
const LATE =
  /\b(?:appears?|shows?|loads?|comes?|opens?|displays?|starts?|triggers?|fires?|pops?)(?: up)?\b[^.?!]{0,25}\b(?:late|too late|slowly|after (?:a )?(?:few|several|long|many|\d+)(?: \w+)? ?(?:seconds?|secs?|minutes?|delay|while|time)?)\b|\b(?:takes?|took|needs?) (?:too long|a long time|ages|forever|\d+ seconds?|several seconds|a while|so long)\b|\b(?:long )?delay(?:ed)?\b[^.?!]{0,30}\b(?:before|appears?|shows?|showing|appearing)\b|\bis delayed\b/;

const BALLOON =
  /\b(?:no|without(?: a| any)?|missing)\s+(?:step |the )?(?:balloons?|bubbles?|highlights?|step highlights?|pop-?ups? (?:on|for) the step)\b|\b(?:balloons?|bubbles?|step highlights?|highlights?)\b[^.?!]{0,40}?(?:\b(?:not|never|no longer|missing|gone|invisible)\b|n't\b)|\b(?:starts?|opens?|plays?|runs?|launches|launched)\b[^.?!]{0,30}\b(?:but|and|then|yet)\b[^.?!]{0,15}\bnothing\b[^.?!]{0,20}\b(?:shows?|appears?|happens|displayed|on (?:the )?(?:screen|page))\b/;
const SKIPS =
  /\bskips?\b|\bskipp(?:ed|ing)\b|\bjumps? (?:ahead|over|to|straight|past|directly|from)\b|\bjumping\b|\bwrong (?:branch|path|split|way|direction)\b|\bother branch\b|\bstarts? (?:at|from|on|with|in) (?:the )?(?:wrong|second|third|fourth|middle|later|last|step [2-9])\b|\bstarts? late\b|\bsteps? (?:are )?(?:missing|out of order|in the wrong order)\b|\bmisses (?:a |some |the )?(?:\w+ )?steps?\b/;
const NAVIGATION = new RegExp(
  [
    "\\b(?:stops?|stopped|ends?|ended|closes?|closed|disappears?|vanish(?:es)?|quits?|exits?|lost|dies|breaks?|gone|cancel(?:s|led)|restarts?)\\b[^.?!]{0,40}\\b(?:reload(?:s|ed|ing)?|refresh(?:es|ed|ing)?|new tab|new window|another tab|url (?:changes?|changed)|page (?:changes?|loads?|navigat\\w+|refresh\\w*|reload\\w*)|next page|navigat\\w+|redirect\\w*|(?:mid|half|part)[- ]?way|in the middle|(?:first|second|third|last) (?:step|page|click)|leav\\w+ the page|chang\\w+ (?:the )?(?:page|url))\\b",
    "\\b(?:reload|refresh|new tab|new window|navigat\\w+|redirect\\w*)\\b[^.?!]{0,40}\\b(?:stops?|stopped|ends?|closes?|disappears?|vanish(?:es)?|quits?|breaks?|lost|gone|never continues|not continue|n't continue|not resume|n't resume)\\b",
    "(?:\\bnot|n't|\\bnever|\\bno longer|\\bfails? to|\\bcannot)\\s+(?:advance|advancing|move (?:on|forward|to|past)|moving (?:on|forward)|go (?:to|past|on|forward|further)|going (?:to|past|on|forward)|continue|continuing|proceed|proceeding|progress(?:ing)?|resume|resuming)\\b",
    "\\b(?:stuck|hangs?|freezes?|frozen)\\b",
    "\\bstops? (?:at|after|on|in|there|and|when|by itself)\\b",
    "\\b(?:mid|half|part)[- ]?way\\b",
    "\\bnext (?:button )?(?:does nothing|(?:does not|doesn't|is not|isn't) (?:work|working|respond|clickable))\\b",
  ].join("|"),
);
const NOT_COMPLETED =
  /(?:\bnot|n't|\bnever|\bno longer)\s+(?:(?:get|gets|getting|be|being)\s+)?(?:marked|recorded|counted|tracked|shown|set|registered|flagged)?\s*(?:as\s+)?(?:completed?|completing|completes|done|finished)\b|\bcompletion\b[^.?!]{0,30}(?:\b(?:not|never|missing)\b|n't\b)|\b(?:stays?|remains?|still)\b[^.?!]{0,12}\b(?:in progress|incomplete|not started|unfinished)\b/;
const FLOATING =
  /\bfloat(?:s|ing)?\b|\bwrong (?:element|place|position|spot|field|button)\b|\btop[- ]left (?:corner)?\b|\bcorner of the (?:page|screen)\b|\bmisplaced\b|\bwrongly (?:placed|positioned)\b|\bnot (?:attached|anchored|next to)\b|\boff[- ]?screen\b|\boff the (?:edge|side|top|bottom|right|left)\b/;
const AFTER_UPDATE =
  /\b(?:after|since)\b[^.?!]{0,40}\b(?:update[ds]?|upgrade[ds]?|release|new version|patch|redesign(?:ed)?|go-live)\b|\b(?:application|app|site|page|vendor|ui) (?:was |got |has been |is )?(?:update[ds]?|upgraded|changed|redesigned)\b/;
const AUTO_PLAY =
  /\bauto[- ]?(?:play|start|launch|trigger|open|show)(?:s|ed|ing)?\b|\bautomatically\b|\bby itself\b|\bon its own\b/;
const CLICK_NOTHING =
  /\bnothing (?:happens|opens|starts)\b|\bdoes nothing\b|\bdid nothing\b|\bno (?:reaction|response|effect)\b|\bdoes(?:n't| not) (?:react|respond|do anything)\b|\bdead (?:button|icon|click)\b/;
const CANNOT_PLAY =
  /\b(?:can't|cannot|can not|could not|couldn't|won't|unable to)\s+(?:be )?(?:play(?:ed)?|open(?:ed)?|launch(?:ed)?|start(?:ed)?|run)\b/;
const URLS_CHANGED =
  /\b(?:urls?|domain|address|host ?name|sub-?domain)\b[^.?!]{0,30}\b(?:chang(?:e[ds]?|ing)|moved|new|switched|updated|renamed)\b|\b(?:chang(?:e[ds]?|ing)|moved|switched|updated|new)\b[^.?!]{0,30}\b(?:urls?|domain|address|host ?name|sub-?domain)\b/;
const NOT_REACHING =
  /\b(?:published|publish|pushed|approved|live)\b[^.?!]{0,50}(?:\b(?:never|not|nowhere|no longer|old|missing)\b|n't\b)|(?:\b(?:never|not)\b|n't\b)[^.?!]{0,30}\b(?:reach(?:es|ed|ing)?|arriv(?:es?|ed|ing)|get(?:s|ting)? to|(?:updates?|updated|updating) (?:on|in|for))\b[^.?!]{0,20}\b(?:player|users?|page|widget|client|site)\b|\bstill (?:shows?|showing|see|seeing|sees|get|getting|has|have)\b[^.?!]{0,20}\b(?:old|previous|outdated|earlier)\b/;
const CONTENT_GONE =
  /\b(?:content|items?|everything|all of it|guides?|walk-?throughs?|help)\b[^.?!]{0,40}(?:\b(?:disappeared|missing|gone|vanished|not (?:show|visible|there|load|appear)\w*|never (?:shows?|appears?|loads?))\b|n't (?:show|visible|there|load|appear)\w*\b)/;
const FRAME =
  /\b(?:cross[- ]origin |third[- ]party |embedded |nested )?(?:iframes?|frames?|frameset)\b/;
const FRAME_PROBLEM = new RegExp(
  `${NEG}|\\bmissing\\b|\\bcan't\\b|\\bunable\\b|\\bnothing\\b`,
);
const NOTHING_OF_APTY =
  /\b(?:nothing|none|no part) (?:from|of) apty\b|\bno apty\b|\bapty\b[^.?!]{0,20}(?:\bnot|n't|\bnever) (?:show|appear|load)/;
/** With no kind named, a flow's wording counts only when the subject can be one: "the page is stuck" is the site's. */
const FLOW_SUBJECT =
  /^\W*(?:(?:sometimes|now|today|hi|hello|help|why|when i \w+)\W+)*it\b|\bsteps?\b|\bballo?ons?\b|\bbranch\b|\bcontent\b|\bnext button\b/;
const SITE_SUBJECT =
  /\b(?:page|site|browser|computer|laptop|form|screen|tab|app|application) (?:is|gets?|keeps?|seems?|hangs?|freezes?)\b/;

const LOOK_NOUN =
  "(?:theme|colou?rs?|fonts?|font sizes?|branding|(?:custom )?css|stylesheet)";
/** The icon is drawn with nothing in it, not absent. */
export const BLANK_ICON =
  /\bicons?\b[^.?!]{0,15}\b(?:blank|empty|invisible)\b|\b(?:blank|empty) (?:\w+ )?(?:icons?|circle|badge)\b/;
/** The theme, colours or fonts are what is wrong, not a word of the page's own. */
const LOOK = new RegExp(
  [
    `\\b${LOOK_NOUN}\\b[^.?!]{0,20}\\b(?:gone|lost|missing|wrong|off|different|broken|not|never|no longer|still|changed|has no|have no|ignored|too|tiny|huge)\\b|\\b${LOOK_NOUN} (?:\\w+ )?\\w+n't\\b`,
    `\\b(?:wrong|lost|lose|loses|different|bad|no|old|default|missing)\\s+(?:\\w+ ){0,3}${LOOK_NOUN}\\b`,
    "\\b(?:wrong|old|default|missing|no) logo\\b|\\blogo\\b[^.?!]{0,30}\\b(?:missing|gone|wrong|old|not|never|default)\\b",
    BLANK_ICON.source,
    "\\b(?:rounded corners?|shadows?|borders?|spacing|padding)\\b[^.?!]{0,40}\\b(?:lost|gone|missing|wrong|different|not|never|no longer|disappeared)\\b",
    "\\blooks? (?:(?:all|so|very|really|quite|completely|totally|just) )?(?:flat|square|plain|awful|ugly|terrible|horrible|cheap|cramped|squashed|stretched|unprofessional)\\b",
    "\\b(?:text|words?|letters?|writing|wording)\\b[^.?!]{0,30}\\b(?:spills?|overflow(?:s|ing)?|clipped|truncated|cut off|sticks? out|runs? (?:off|out of|over))\\b",
    "\\b(?:gone|turned|went) (?:\\w+ and )?(?:square|round|gr[ea]y|white|black|blue|dark)\\b",
    "\\bunstyled\\b|\\b(?:no|without|lost (?:its|their|all)) styl(?:es?|ing)\\b",
    "\\b(white|black|gr[ea]y|blue|dark|light) (?:text |letters |writing )?on (?:a |an )?\\1\\b",
  ].join("|"),
);

const APTY_THING =
  "(?:apty(?:'s)?|widget|players?|(?:need )?help|assistant|content|items?|tool-?tips?|launchers?|validations?|announcements?|pop-?ups?|(?:work)?flows?|guides?|tours?|walk-?throughs?|checklists?|steps?(?: \\w+)?|ballo+ns?|bubbles?|icons?|badges?|beacons?|hot-?spots?|highlights?|it)";
const PAGE_THING =
  "(?:modals?|dialogs?|header|menus?|nav\\w*|banner|pop-?ups?|pop-?over|tool ?bar|ribbon|footer|side ?bar|overlay|drawer|iframe|frame|windows?|panel|lightbox|spinner|loader|mask|page|site|screen|app|application|form|grid|table|map|video|image|chat|chat ?bot)";
const UNDER =
  "(?:(?:behind|beneath|underneath)|(?:covered|overlapped|obscured|blocked|hidden|overlaid) (?:up )?(?:by|with|behind|under)|\\bunder(?= (?:\\w+ ){0,3}(?:modal|dialog|pop-?up|overlay|menu|header|banner|drawer|lightbox)))";
/** Apty is under something of the page, not over it. */
const UNDER_PAGE = new RegExp(
  [
    `\\b${APTY_THING}\\b(?!'s)[^.?!]{0,40}\\b${UNDER} (?:\\w+ ){0,3}${PAGE_THING}\\b`,
    `\\b${PAGE_THING} (?:\\w+ ){0,3}(?:covers?|hides?|blocks?|overlaps?|obscures?|sits? (?:over|on top of)|goes over|is (?:over|on top of|in front of|above|covering|hiding|overlapping)) (?:up )?(?:the |our |all |part of |half of |apty(?:'s)? |my )*(?:\\w+ ){0,3}?(?:apty|widget|tool-?tips?|launchers?|validations?|announcements?|ballo+ns?|steps?|bubbles?|walk-?throughs?|(?:apty|help) \\w+)\\b`,
    `\\bz-?index\\b`,
  ].join("|"),
);
/** "The element is behind a tab", "behind a login": not what is drawn over Apty. */
const NOT_LAYERS =
  /\b(?:element|field|button|input|selector|link)\b[^.?!]{0,30}\b(?:behind|under|hidden)\b|\b(?:behind|under) (?:\w+ ){0,2}(?:log-?in|sso|vpn|proxy|firewall|schedule|the (?:my )?\w+ (?:tab|section|category|folder))\b/;

/** The message says something of the page lies over Apty. */
export const isUnderPage = (wording: string): boolean =>
  UNDER_PAGE.test(wording) && !NOT_LAYERS.test(wording);

/** Wording a main pattern takes for another problem: read before them. */
export function leadingRoute(
  wording: string,
  kind: ContentKind | undefined,
): RouteId | undefined {
  if (VALIDATOR.test(wording)) return "VALIDATOR_WRONG";
  if (RULE_SCRIPT.test(wording)) return "RULE_SCRIPT_WRONG";
  if (SCRIPT_FAILS.test(wording) && !kind) return "SCRIPT_FAILS";
  if (isUnderPage(wording)) return "UNDER_PAGE";
  if (LOOK.test(wording)) return "LOOK";
  if (CLIENT_OLD.test(wording)) return "CLIENT_OLD";
  if (TWO_WIDGETS.test(wording)) return "TWO_WIDGETS";
  if (WRONG_ENVIRONMENT.test(wording) && !kind) return "WRONG_ENVIRONMENT";
  if (kind && isTooWide(wording)) return "OVER_VISIBLE";
  return undefined;
}

const isTooWide = (wording: string) =>
  OVER_VISIBLE.test(wording) ||
  (TOO_WIDE.test(wording) &&
    SHOWN.test(wording) &&
    !CAME_BACK.test(wording) &&
    !NOT_ANYWHERE.test(wording.replace(/\bnot (?:in|part of)\b/g, "")));

const TOOL: ReadonlySet<ContentKind | undefined> = new Set([
  "tooltip",
  "launcher",
  "announcement",
  "validation",
]);

/** The problem the wording reports, for a kind or for none, or undefined. */
export function wordedRoute(
  wording: string,
  kind: ContentKind | undefined,
): RouteId | undefined {
  const flow =
    kind === "workflow" ||
    (kind === undefined &&
      FLOW_SUBJECT.test(wording) &&
      !SITE_SUBJECT.test(wording));
  if (TOOL.has(kind) && LATE.test(wording)) return "LATE";
  if (kind === "announcement" && REPEATS.test(wording)) return "REPEATS";
  if (kind && isTooWide(wording)) return "OVER_VISIBLE";
  if (kind && SOME_PAGES.test(wording)) return "SOME_PAGES";
  if (TOOL.has(kind) && AFTER_MOVE.test(wording)) return "SOME_PAGES";
  if (kind === "launcher" && CLICK_NOTHING.test(wording)) return "DOES_NOTHING";
  if (flow) {
    if (NOT_COMPLETED.test(wording)) return "NOT_COMPLETED";
    if (BALLOON.test(wording)) return "BALLOON_NOT_SHOWN";
    if (SKIPS.test(wording)) return "SKIPS";
  }
  if (FRAME.test(wording) && NOTHING_OF_APTY.test(wording))
    return "WIDGET_MISSING";
  if (FRAME.test(wording) && FRAME_PROBLEM.test(wording))
    return kind ? "WRONG_ELEMENT" : "PAGE_SELECTION";
  if (
    (kind === "workflow" || TOOL.has(kind)) &&
    kind !== "announcement" &&
    FLOATING.test(wording)
  )
    return "WRONG_ELEMENT";
  if (kind === "workflow" && AFTER_UPDATE.test(wording)) return "WRONG_ELEMENT";
  if (flow && NAVIGATION.test(wording)) return "NAVIGATION";
  if (kind === "workflow" && CANNOT_PLAY.test(wording)) return "NOT_OPENING";
  if (kind === "workflow" && CLICK_NOTHING.test(wording)) return "NOT_OPENING";
  if (kind && kind !== "workflow" && AUTO_PLAY.test(wording))
    return "NOT_SHOWN";
  if (kind && NOT_REACHING.test(wording)) return "NOT_SHOWN";
  if (kind) return undefined;
  if (FLOATING.test(wording)) return "WRONG_ELEMENT";
  if (SOME_PAGES.test(wording)) return "WIDGET_SOME_PAGES";
  if (APTY_DEAD.test(wording)) return "WIDGET_MISSING";
  if (REPEATS.test(wording)) return "REPEATS";
  if (URLS_CHANGED.test(wording) && CONTENT_GONE.test(wording))
    return "WIDGET_MISSING";
  if (NOT_REACHING.test(wording)) return "NOT_SHOWN";
  if (CONTENT_GONE.test(wording)) return "WIDGET_MISSING";
  return undefined;
}

/** A problem that says how but not of what: the picker asks what, with this answered. */
export function problemOnly(wording: string): RouteId | undefined {
  if (OVER_VISIBLE.test(wording)) return "OVER_VISIBLE";
  if (LATE.test(wording)) return "LATE";
  if (AFTER_MOVE.test(wording) && !SITE_SUBJECT.test(wording))
    return "SOME_PAGES";
  return undefined;
}

/** Any sign that the message reports a problem, wider than a negation. */
const TROUBLE =
  /\b(?:problems?|issues?|trouble|wrong|weird|strange|odd|slow|late|broken|breaks?|broke|errors?|stuck|twice|again|missing|gone|lost|stops?|stopped|skips?|jumps?|disappear\w*|vanish\w*|fail\w*|bugs?|help with|not|never|no longer|nothing|cannot|unable|repeats?|keeps?|complain\w*|always|instead of|only|old|outdated|spills?|overflow\w*|clipped|truncated|cut off|off the (?:edge|side)|off-?screen|nowhere|awful|terrible|was fine|used to|refus\w+|blank|empty)\b|n't\b/;
export const reportsTrouble = (lower: string): boolean => TROUBLE.test(lower);
