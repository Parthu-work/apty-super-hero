/**
 * A wider reading of a problem, for a message no exact wording answered:
 * what it is about, and which kind of failure it describes. It is a guess
 * from words alone, so the answer always says what the message was read as
 * and offers to change it. Pure text, no names.
 */
import {
  kindOfRoute,
  type RouteId,
  type RouteSubject,
  routeSpec,
} from "./route-ids.js";
import type { ContentKind } from "./types.js";

export interface WideReading {
  routeId: RouteId;
  kind?: ContentKind;
}

const words = (...list: string[]) => new RegExp(`\\b(?:${list.join("|")})\\b`);

/** What people call each thing, in the order that wins when two start at the same place. */
const SUBJECTS: ReadonlyArray<[RouteSubject, RegExp]> = [
  [
    "knowledgeContent",
    words(
      "knowledge(?: (?:content|cent(?:re|er)|base|links?|articles?|items?|pages?))?",
      "help (?:articles?|docs?|documents?|pages?|links?|library|topics?)",
      "(?:links?|shortcuts?) to (?:the |our |some |all )*(?:\\w+ )?(?:documents?|docs?|files?|articles?|manuals?|polic\\w+|playbooks?|pdfs?)",
      "articles?",
      "faqs?",
      "(?:pdf|document|file|external|intranet) links?",
      "links? (?:in|on|inside) (?:the |our )?(?:\\w+ )?(?:widget|panel)",
      "links? to (?:the |our |a )(?:\\w+ ){0,2}(?:handbooks?|guidelines?|site|page|intranet|sharepoint|wiki|portal)",
      "resources?",
    ),
  ],
  [
    "validation",
    words(
      "validations?",
      "field checks?",
      "(?:error|warning) (?:texts?|messages?) (?:under|next to|on|for|beside|below|around|at) (?:the |a |our |every )?\\w+",
      "no (?:warnings?|errors?|error messages?|red text) (?:when|if|although|even)",
      "checks? (?:on|for|of|under) (?:the |our |a |every )*(?:[\\w-]+ ){0,3}fields?",
      "form checks?",
      "(?:red|error|warning) (?:text|message|line|border|outline|hint)s? (?:under|next to|on|for|beside|below|around|at) (?:the |a |our |every )?(?:\\w+ ){0,2}(?:field|box|input)s?",
      "(?:lets?|allows?|accepts?|blocks?|stops?) (?:\\w+ ){0,2}(?:save|saving|submit|submitting|continue)\\b[^.?!]{0,60}\\b(?:check|rule|empty|invalid|wrong|valid|correct)",
      "(?:validation|error|warning) (?:message|text|bubble) (?:under|next to|on|for|beside) (?:the |a )?(?:\\w+ )?field",
    ),
  ],
  [
    "checklist",
    words(
      "check-?lists?",
      "learning paths?",
      "to-?do lists?",
      "task lists?",
      "onboarding (?:tasks?|list|items?)",
      "tasks? (?:of|in|on) (?:the |our |my )?(?:\\w+ )?(?:list|onboarding|panel)",
    ),
  ],
  [
    "announcement",
    words(
      "announcements?",
      "pop-?ups?",
      "pop up (?:message|window|box|notice)s?",
      "(?:message|info|information|welcome|notice|news) (?:box|window|popup|screen)(?:es|s)?",
      "(?:welcome|login|maintenance|holiday) (?:messages?|notices?|texts?)",
      "banners?",
      "news",
      "what's new",
    ),
  ],
  [
    "launcher",
    words(
      "launchers?",
      "beacons?",
      "hot-?spots?",
      "(?:floating|round|help) buttons? (?:on|in|at) the page",
      "floating buttons?",
      "start buttons?",
      "buttons? (?:that |which )?(?:we|i|they|you) (?:\\w+ )?(?:placed|put|added|made|created|built|set up)(?! (?:to|in) (?:studio|the (?:workflow|step|balloon)))",
      "buttons? (?:that |which )?(?:opens?|starts?|launch(?:es)?) (?:the |our |a )(?:\\w+ ){0,3}(?:tours?|guides?|walk-?throughs?|workflows?)",
      "(?:pulsing|flashing|blinking|glowing|pulsating) (?:dot|icon|circle|point|ring|button)s?",
      "(?:round|coloured|colored|little|small|green|blue|red|orange|yellow) (?:start )?(?:buttons?|dots?|circles?)(?: (?:in|on|at) the (?:corner|page|screen|bottom|top))?",
    ),
  ],
  [
    "tooltip",
    words(
      "tool-?tips?",
      "hints?",
      "(?:info|information|question[- ]mark) (?:icons?|bubbles?|marks?)",
      "help (?:icons?|bubbles?|marks?) (?:on|beside|next to|at|by|near|for|of|behind) (?:the |every |each |all |our |some )*(?:\\w+ )?fields?",
      "help texts?",
      "(?:help|info|hint) (?:bubbles?|balloons?|box(?:es)?)",
      "hover (?:texts?|help|bubbles?|messages?)",
      "field help",
      "(?:little |small |tiny )*(?:\\(?i\\)?|\\?|question|info|information) (?:icons?|marks?|signs?|symbols?|bubbles?|circles?)",
      "(?:help |hover |hint )(?:text|bubble|balloon|box|message)s?",
    ),
  ],
  [
    "workflow",
    words(
      "(?:work)?flows?",
      "walk-?throughs?",
      "guides?",
      "guided tours?",
      "tours?",
      "ballo+ns?",
      "steps?",
      "next button",
    ),
  ],
  [
    "widget",
    words(
      "widget",
      "(?:side|help|apty|assistant) (?:panel|bar|menu|drawer)",
      "panel",
      "sidebar",
      "need help (?:pill|button|icon)",
      "(?:the|side|no|any|our|floating) icon",
      "(?:apty|help) (?:icon|button|bubble|star|logo|player|client|extension)",
      "apty",
    ),
  ],
];

const POLITE =
  "(?:hi|hello|hey|dear|team|all|please|pls|plz|urgent|asap|kindly|thanks?|thank you|we|i|you|me|us|have|has|having|had|got|get|facing|there|is|are|be|seems?|an?|some|the|our|my|this|customer|client|users?|something|wrong|with|in|on|about|for|of|to|and|can|could|would|someone|need|check|look|see|into|fix|solve|advise|support|again|today|now|it)";
const APTY_TROUBLE = new RegExp(
  `^(?:\\W*${POLITE}\\b)*\\W*(?:apty\\b)?(?:\\W*${POLITE}\\b)*\\W*(?:issues?|problems?|trouble|help|something(?: is|'s)? wrong)\\b(?:\\W*(?:${POLITE}|apty|help)\\b)*\\W*$`,
);
/** "Issue with Apty, please check": says that something is wrong, and not what. */
export const isVague = (lower: string): boolean =>
  lower.length <= 160 && APTY_TROUBLE.test(lower);

const LANGUAGE_NAME =
  "(?:english|german|french|spanish|italian|dutch|portuguese|polish|japanese|chinese|korean|arabic|hebrew|turkish|russian|swedish|danish|norwegian|finnish|czech|hungarian|greek|hindi|thai|vietnamese)";
const READER =
  "(?:users?|people|team|teams|staff|office|site|region|colleagues?)";

const LOOK = new RegExp(
  [
    "\\b(?:colou?r(?:s|ed|ing)?|fonts?|theme[sd]?|branding|stylesheet|styling|custom css|css|contrast|dark mode|light mode)\\b",
    "\\bbrand(?:ing)?\\b",
    "\\b(?:became|turned|went|is now|are now|gone|changed to|instead of) (?:all |completely )?(?:purple|blue|green|red|orange|yellow|gr[ae]y|black|white|pink|brown)\\b",
    "\\b(?:wrong|old|missing|no) logo\\b",
    "\\blogo\\b[^.?!]{0,30}\\b(?:missing|gone|wrong|old|not|never|default)\\b",
    "\\bgone (?:\\w+ and )?(?:square|round|plain|gr[ea]y|white|black)\\b",
    "\\b(?:text|words|content)\\b[^.?!]{0,20}\\b(?:spills?|overflows?|runs? (?:out|over)|sticks? out)\\b",
    "\\b(?:white|black|grey|gray|dark|light|blue|green|red|orange) (?:text )?on (?:a )?(?:white|black|grey|gray|dark|light|blue|green|red|orange)\\b",
    "\\b(?:squashed|stretched|squished|pixelated|blurry|illegible|unreadable|ugly|cut off|truncated|tiny|huge)\\b",
    "\\b(?:too|very|really) (?:small|big|large|narrow|wide)\\b",
    "\\blooks? (?:\\w+ )?(?:wrong|ugly|off|different|broken|weird|odd|tiny|huge)\\b",
  ].join("|"),
);
/** Of the theme, not of one item's picture. */
const THEME =
  /\b(?:colou?r\w*|fonts?|theme[sd]?|brand\w*|styl\w+|css|contrast|(?:dark|light) mode)\b/;
const LANGUAGE = new RegExp(
  [
    `\\b(?:in|is|are|all|shows?|stays?|still|only|get|gets|see|sees)\\s+(?:only\\s+|all\\s+|still\\s+)?(?:in\\s+)?${LANGUAGE_NAME}\\b(?! (?:${READER}|version|page))`,
    "\\b(?:wrong|different|other|another|their|user'?s?|browser|own) language\\b",
    "\\blanguage\\b[^.?!]{0,40}\\b(?:not|never|wrong|ignored|stays?|keeps?|changes?|switch\\w*)\\b|\\b(?:not|never|isn't|aren't|wasn't) (?:being )?translated\\b|\\btranslations?\\b|\\buntranslated\\b",
  ].join("|"),
);
const SCRIPT =
  /\b(?:java ?script|scripts?|js|jquery|custom code|snippet of code)\b/;
const AGAIN =
  /\b(?:many times|again and again|over and over|every (?:time|page|click|change|second|few seconds)|each (?:time|page|click|change)|on every|repeatedly|constantly|(?:several|multiple|two|three|\d+) times|twice|loops?|looping|keeps? (?:running|firing|executing))\b/;
const ERROR_TEXT =
  /\b(?:typeerror|referenceerror|syntaxerror|uncaught|net::err\w*|cors|csp|content security policy|err_\w+|failed to (?:load|fetch)|network tab|(?:4|5)\d\ds|(?:status|error|http|a|got) (?:4|5)\d\d|(?:4|5)\d\d (?:errors?|not found|forbidden|unauthori[sz]ed)|dev ?tools|developer tools|console)\b/;
const TWO =
  /\b(?:twice|two times|two of|copies|double|doubled|duplicated?s?|side by side|two (?:\w+ ){0,3}(?:icons?|widgets?|panels?|bubbles?|copies|players?|buttons?|ballo+ns?|tool-?tips?|stacked)|both (?:the )?(?:old|versions?|widgets?|players?|icons?)|stacked)\b/;
const EVERYTHING =
  /\b(?:everything|all (?:of )?(?:the |our )?(?:content|tool-?tips?|(?:work)?flows?|launchers?|items?|announcements?|ballo+ns?|apty content)|apty content|each (?:tool-?tip|launcher|item|(?:work)?flow))\b/;
const COVERS =
  /\b(?:covers?|covering|covered|overlaps?|overlapping|on top of|behind|underneath|under (?:the |a )(?:modal|dialog|header|menu|banner|pop-?up)|in front of|obscur\w+|(?:hides|blocks|hiding|blocking) (?:the|our|a|an|my)|in the way(?: of)?|sits? over)\b/;
const OLD_CONTENT =
  /\b(?:old|previous|earlier|outdated|stale|last year'?s|last month'?s|former) (?:\w+ )?(?:text|version|content|one|title|wording|image|picture|video|pdf|document|copy|steps?|link)\b|\bstill (?:says?|reads?|on the (?:old|previous)|has the|the old)\b|\bchang(?:ed?|es) (?:\w+ ){0,8}(?:not|n't|never|still|nothing)\b|\b(?:not|n't|never) (?:been )?(?:updated?|updating|refreshed|picked up|come through)\b|\bupdates? (?:\w+ ){0,4}(?:not|n't|never)\b|\b(?:was|were|been) (?:changed|updated|edited)\b/;
const TOO_WIDE =
  /\b(?:every|all|any|each|too many|other|wrong|unrelated) (?:single )?(?:pages?|screens?|sites?|tabs?|forms?|users?|people|teams?|departments?|roles?|countr(?:y|ies))\b|\beverywhere\b|\b(?:everyone|everybody|anyone)\b|\bshould(?: only| just| never| not|n't)\b|\bsupposed to (?:only|be only)\b|\bmeant (?:only )?for\b|\bonly (?:meant|intended|supposed)\b|\b(?:outside|not in|not part of|who (?:are|is)(?:n't| not)|don't belong to|left) (?:of )?(?:the |our |that )?(?:\w+ )?(?:group|team|segment|department|role|region|audience|country|company)\b|\balso (?:reach|show|appear|go)\w*\b|\bstill (?:showing|there|up|visible|appears?|appearing|shows|coming up|live|on)\b|\b(?:expired|ended(?! (?:up|in|with|at|on))|is over|was over|end date|out of date|last (?:week|month|year))\b|\b(?:being )?(?:given|shown|served|displayed) (?:to )?\b[^.?!]{0,30}\b(?:who|that)\b|\bpeople who\b/;
const SHOWN =
  /\b(?:show(?:s|n|ing)?|appears?|appearing|see(?:s|n|ing)?|visible|displays?|displayed|gets?|getting|given|reach(?:es|ing)?|coming up|comes up|pops? up|there|up|(?:went|goes|going|sent|pushed)(?: out)?)\b/;
const PROGRESS =
  /\b(?:progress|percent(?:age)?|ticks?|ticked|unticked|check ?marks?|0 of \d+|0 ?%|reset(?:s|ting)?|went back to|starts? over|back to (?:zero|0|the start)|(?:not|n't|never) (?:marked|ticked|counted|recorded))\b/;
const STUCK =
  /\b(?:stuck|sits? there|gr[ea]yed out|disabled|never becomes?|hangs?|hanging|freezes?|frozen|dies|died|won't (?:go|move|advance|continue|progress|let)|(?:not|n't|never) (?:go|going|move|moving|advance|continue|progress|react|respond|proceed)|can't (?:go|get|move) (?:past|beyond|on|further)|nothing (?:happens|moves)|closes?|closed|quits?|exits?|ends?|vanish(?:es)?|stops?|half ?way|part ?way|abandon\w*|kicks? (?:me|us|you|them) out|restarts?|starts? (?:again|over)|loses? (?:its|the) place)\b/;
const SKIPPED =
  /\b(?:goes? down the wrong|skips?|skipped|skipping|jumps?|jumped|jumping|leaps?|straight (?:to|from)|goes? (?:straight|directly) to|passes over|out of order|wrong (?:order|branch|path)|missing (?:a )?steps?|misses|leaves? out|left out)\b/;
const LATE =
  /\b(?:late|slow|slowly|delay(?:ed|s)?|lag(?:s|gy)?|ages|forever|pauses?|seconds?|half a minute|minutes?|long (?:time|after|before|while)|too long|a while)\b/;
const REPEATED =
  /\b(?:every (?:time|day|morning|login|visit|session|page|refresh|hour)|each (?:time|day|login|visit|morning)|again|keeps?|over and over|repeat\w*|won't go away|can't (?:get rid|dismiss|close)|(?:not|n't) (?:stay (?:closed|away)|go away)|re-?appear\w*|comes? back|once only|only once|constantly|always)\b/;
const MISPLACED =
  /\b(?:point(?:s|ing|ed)? (?:at|to|towards|nowhere)|attached to|anchored|misaligned|misplaced|drift(?:s|ed|ing)?|shift(?:s|ed)?|wrong (?:\w+ )?(?:fields?|buttons?|places?|position|spot|elements?|side|location|rows?|columns?|menu|area|icon)|nowhere near|miles (?:away|off)|off the edge|next to the wrong|(?:above|below|under|off|outside) the (?:footer|header|page|screen|fold|viewport|window)|off[- ]?(?:screen|cent(?:re|er))|to the (?:left|right|side)|(?:top|bottom)(?:[- ](?:left|right))?(?: corner)?|(?:on|at) the (?:left|right)|corner|cent(?:re|er)(?:ed|d)?|middle of|float(?:s|ing)?|position(?:ed|ing)?|pixels? (?:away|off|too))\b/;
const CLICKED =
  /\b(?:click(?:s|ed|ing|able)?|press(?:es|ed|ing)?|tap(?:s|ped)?|opens?|opening|open|goes to|takes? (?:you|me|us|them) to|leads? to|launch(?:es)?|links?|loads? (?:a |an )?(?:blank|empty|error))\b/;
const PASSES_WRONGLY =
  /\b(?:complain(?:s|ing)?|optional|lets? (?:\w+ ){0,3}(?:through|anything|everything|past|save|submit)|accepts?|accepted|allows?|passes|always (?:fails|passes|red|green)|reject(?:s|ed|ing)?|refus(?:es|ed|ing)|blocks?|blocking|blocked|red|false (?:positive|alarm)s?|even (?:after|when|though|if)|although|though|(?:is|are|was) (?:ok|okay|fine|right|correct)|perfectly (?:good|valid)|valid|correct (?:value|entry|format)s?|won't let|no longer (?:blocks?|checks?|stops?))\b/;
const NOT_THERE =
  /\b(?:not|never|no longer|nothing|nobody|no one|gone|missing|disappear\w*|vanish\w*|empty|blank|stopped|stops|cannot|can't|unable|hidden|lost|without|went away|gone away|goes away|no sign|is there no|are there no|there (?:is|are) no|have no|has no|no (?:checklists?|tool-?tips?|launchers?|announcements?|content|items?|help|validations?))\b|n't\b/;
const OTHER_TROUBLE =
  /\b(?:problems?|issues?|trouble|wrong|weird|strange|odd|broken|breaks?|fail(?:s|ed|ing)?|errors?|bugs?|instead of|used to|supposed to|should|complain\w*|only|too|shuts?|closes?|collapses?|flickers?|behind)\b/;

/** "Nothing at all, no icon, no tooltips": the player, not any one item. */
const NO_APTY =
  /\bnothing (?:at all )?(?:shows|appears|loads|comes)\b[^.?!]*\bno (?:icon|widget|panel)\b|\bno (?:icon|widget|panel)\b[^.?!]*\bno (?:tool-?tips?|guides?|(?:work)?flows?|launchers?|content)\b/;
/** "Is this the newest published content?" */
const HOW_NEW =
  /\b(?:newest|latest|current|up[- ]to[- ]date) (?:published |live )?(?:content|version|apty)\b/;

const FLOW_KINDS: ReadonlySet<RouteSubject> = new Set(["workflow"]);
const TOOLS: ReadonlySet<RouteSubject> = new Set([
  "tooltip",
  "launcher",
  "announcement",
  "validation",
]);

/** The kind of content the message is about, by any word people use for it. */
export function kindSaid(wording: string): ContentKind | undefined {
  const subject = subjectIn(wording);
  return subject === "widget" || subject === "script" ? undefined : subject;
}

/** What the message is about: the thing named first. */
export function subjectIn(wording: string): RouteSubject | undefined {
  let best: { at: number; subject: RouteSubject } | undefined;
  for (const [subject, pattern] of SUBJECTS) {
    const at = pattern.exec(wording)?.index;
    // The widget is only where the content shows, when any content is named.
    if (at === undefined || (subject === "widget" && best)) continue;
    if (!best || at < best.at) best = { at, subject };
  }
  return best?.subject;
}

function failureOf(
  wording: string,
  about: RouteSubject | undefined,
): RouteId | undefined {
  const has = (pattern: RegExp) => pattern.test(wording);
  const flow = about !== undefined && FLOW_KINDS.has(about);
  if (has(NO_APTY)) return "WIDGET_MISSING";
  if (has(SCRIPT) && about !== "validation") {
    return has(AGAIN) ? "SCRIPT_REPEATS" : "SCRIPT_FAILS";
  }
  if (has(LOOK) && about !== "validation") {
    return about === undefined || about === "widget" || flow || has(THEME)
      ? "LOOK"
      : "ITEM_OTHER";
  }
  if (has(ERROR_TEXT) && (about === undefined || about === "widget"))
    return "CONSOLE_ERRORS";
  if (
    has(TWO) &&
    (about === undefined || about === "widget" || has(EVERYTHING))
  )
    return "TWO_WIDGETS";
  if (has(TWO) && about && TOOLS.has(about)) return "ITEM_OTHER";
  if (has(LANGUAGE)) return "WRONG_LANGUAGE";
  if (has(COVERS)) return about === "widget" ? "WIDGET_OTHER" : "COVERED";
  if (about === "checklist" && has(PROGRESS)) return "PROGRESS_LOST";
  if (about === "validation") {
    if (has(PASSES_WRONGLY)) return "WRONG_RESULT";
    if (has(MISPLACED)) return "WRONG_ELEMENT";
    if (has(TOO_WIDE) && has(SHOWN)) return "OVER_VISIBLE";
    return has(NOT_THERE) ? "NOT_FIRING" : undefined;
  }
  if (flow) {
    if (has(SKIPPED)) return "SKIPS";
    if (has(MISPLACED)) return "WRONG_ELEMENT";
    if (/\bauto|\bby itself\b|\bon its own\b|\bstarts?\b/.test(wording)) {
      if (has(REPEATED) || has(TOO_WIDE)) return "STARTS_TOO_OFTEN";
    }
  }
  if (about === undefined && has(HOW_NEW)) return "CLIENT_OLD";
  if (has(OLD_CONTENT))
    return about === "widget" ? "CLIENT_OLD" : "OLD_CONTENT";
  if (about !== "widget" && has(TOO_WIDE) && has(SHOWN)) return "OVER_VISIBLE";
  if (flow && has(STUCK)) return "NAVIGATION";
  if (about && has(MISPLACED) && about !== "widget" && about !== "announcement")
    return "WRONG_ELEMENT";
  if (about === "announcement" && has(REPEATED)) return "REPEATS";
  if (about && TOOLS.has(about) && has(LATE)) return "LATE";
  if (has(CLICKED)) {
    if (about === "launcher") return "DOES_NOTHING";
    if (flow || about === "knowledgeContent") return "NOT_OPENING";
    if (about === "announcement") return "ITEM_OTHER";
  }
  if (about === "widget") {
    if (has(NOT_THERE)) return "WIDGET_MISSING";
    return has(LATE) || has(MISPLACED) || has(OTHER_TROUBLE)
      ? "WIDGET_OTHER"
      : undefined;
  }
  if (about && has(NOT_THERE)) return flow ? "ITEM_OTHER" : "NOT_SHOWN";
  return about && (has(OTHER_TROUBLE) || has(LATE) || has(REPEATED))
    ? "ITEM_OTHER"
    : undefined;
}

/** Failures only one kind of thing has: they say what the message is about when nothing else does. */
const IMPLIED: Partial<Record<RouteId, ContentKind>> = {
  SKIPS: "workflow",
  NAVIGATION: "workflow",
  WRONG_RESULT: "validation",
};

/**
 * What the message most likely reports; `named` is the kind of the
 * published item it names, which then decides what it is about.
 */
export function widelyRead(
  wording: string,
  named?: ContentKind,
): WideReading | undefined {
  if (!named && isVague(wording)) return undefined;
  const about = named ?? subjectIn(wording);
  const routeId =
    failureOf(wording, about) ?? (named ? ("ITEM_OTHER" as const) : undefined);
  if (!routeId) return undefined;
  const asked =
    about && about !== "widget" && about !== "script"
      ? about
      : IMPLIED[routeId];
  const kind = asked ? kindOfRoute(routeId, asked) : undefined;
  if (asked && !kind && named) return { routeId: "ITEM_OTHER", kind: named };
  // "Visible to the wrong users" says how, not of what: the picker asks.
  if (
    !kind &&
    routeId !== "WRONG_LANGUAGE" &&
    routeSpec(routeId).pack === "content-not-visible"
  )
    return undefined;
  return { routeId, ...(kind ? { kind } : {}) };
}
