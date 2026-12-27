/**
 * Topics no page shows, read from where the message puts the problem and
 * what it says goes wrong there: "studio" + "is stuck on the logo". The
 * place alone is not a topic, and where an item was made is not a place:
 * "the launcher we made in Studio does not show" is about the page.
 */
import type { HandoffId } from "@apty/agent-core";

const any = (...parts: string[]): string => `(?:${parts.join("|")})`;
const word = (...parts: string[]): RegExp => new RegExp(`\\b${any(...parts)}`);

const STUDIO =
  "(?:the |our |my |apty )*studio(?: (?:extension|editor|app))?\\b";
const ADMIN =
  "(?:the |our |my |apty )*(?:(?:web|apty|management) (?:console|portal)|admin(?:istration|istrator)? (?:console|portal|panel|site|app|dashboard|page|screen|area|section|settings?|ui)|admin(?:istration)?|console)\\b";

const MADE =
  "(?:made|created?|built|build|added?|authored|designed|configured?|set(?: up)?|turned (?:on|off)|enabled|disabled|assigned|changed|edited|updated|wrote|recorded|captured|published|saved|copied|renamed|deployed|pushed|moved)";
const FINE =
  "(?:fine|ok(?:ay)?|good|right|correct(?:ly)?|perfect(?:ly)?|green|valid|there|live|active|on|enabled|published|public)";
/** Said of the item, not of the place: "we made in Studio", "looks fine in Studio", "Studio says it is published". */
const PROVENANCE = new RegExp(
  [
    `\\b${MADE}(?: (?:it|this|that|them|one|today|yesterday|again))*(?: \\S+){0,3}? (?:in|with|from|using|on|via|through) ${any(STUDIO, ADMIN)}`,
    `\\b(?:works?|worked|working|shows?|showing|appears?|visible|previews?|looks?|is|are|was|seems?|valid(?:ates)?)(?: (?:all|just|up|perfectly|completely|it))?(?: ${FINE})? (?:in|on|from) ${any(STUDIO, ADMIN)}(?: preview)?`,
    `\\b${any(STUDIO, ADMIN)} (?:says?|shows?|has|marks?|lists?) (?:(?:it|it's|its|is|them|that|as|the \\w+)\\s?){0,3}${FINE}\\b`,
    `\\b(?:in|on) ${any(STUDIO, ADMIN)},? (?:it|everything|all|they)(?:'s| is| are| looks?| works?| seems?)(?: ${FINE})?\\b`,
  ].join("|"),
  "g",
);

/** The item as the reader meets it on the page. */
const ON_PAGE =
  "(?:workflows?|flows?|tool-?tips?|hints?|launchers?|beacons?|balloons?|bubbles?|announcements?|validations?|checklists?|walk-?throughs?|tours?|guides?|steps?|widget|pop-?ups?|knowledge)";
const NEGATED =
  "(?:\\b(?:not|never|no longer|cannot|(?:does|did|is|are|was|were|ca|wo|do)nt|stopped|stops|fails? to|failed to|refuses? to|nobody|no one|none|nowhere)|n't)";
const DISPLAYED =
  "(?:show|appear|display|visible|open|start|launch|fire|firing|trigger|pop|render|com(?:e|ing) up|see|play|run|advance|load|work)\\w*";
const GONE_WRONG =
  "(?:missing|disappear\\w*|gone|hidden|invisible|overlap\\w*|misplaced|cut off|covered|stuck|skips?|closes|stops|restarts|jumps|(?:in|on|at) the wrong \\w+|wrong (?:place|spot|element|field|button|page))";
const PAGE_PROBLEM = new RegExp(
  `\\b${ON_PAGE}\\b[^.?!]{0,60}?(?:${NEGATED}\\b[^.?!]{0,20}?\\b${DISPLAYED}|\\b${GONE_WRONG})\\b|` +
    `${NEGATED}\\b[^.?!]{0,20}?\\b${DISPLAYED}\\b(?:(?!\\b(?:for|of|from)\\b)[^.?!]){0,40}?\\b${ON_PAGE}\\b`,
);
/** Work done with an item in Studio or Admin, whatever the item is. */
const AUTHOR_WORK =
  "(?:sav(?:e|es|ed|ing)|draft|edit(?:s|ed|ing)?|creat(?:e|es|ing)|delet(?:e|es|ed|ing)|duplicat\\w+|renam\\w+|import(?:s|ed|ing)?|upload\\w*|export\\w*|publish(?:ing)?|record(?:s|ing)?|pick(?:s|ing)?|select(?:s|ing)?|highlight\\w*|captur\\w+|log(?:s|ged|ging)? ?(?:in|out)|sign(?:s|ed|ing)? ?(?:in|out)|re-?open(?:ed|ing)?)";
const PLACED = new RegExp(
  `\\b(?:in|inside|into|from|on|to|by|using) ${any(STUDIO, ADMIN)}`,
);
/** Saving, uploading or signing in there is the reader's own work. */
const IN_THEIR_APP =
  /\b(?:in|on|of|inside) (?:the |our |my |their |its )(?:\w+ )?(?:crm|erp|app|application|system|portal|website|web ?site|intranet|form|sap|salesforce|workday|servicenow|dynamics|oracle)\b|\b(?:users?|people|customers?|they|employees?|someone|the user) (?:click|press|upload|sav\w|export|submit|log|sign|open|typ|select)\w*/;
/** "The link in the widget", "the image in step 2": seen inside what Apty shows. */
const INSIDE_CONTENT =
  /(?<!\b(?:add|insert|attach|embed|put|places?|paste)\w*\b[^.?!]*)\b(?:in|on|inside) (?:the |our |a |an |my )?(?:\w+ )?(?:widget|balloons?|tool-?tips?|announcements?|steps? \d+|knowledge content)\b(?! (?:editor|text field|settings?|report))/;
const AUTHORING = new RegExp(`\\b${AUTHOR_WORK}\\b`);

const FAILURE = new RegExp(
  "(?:\\b" +
    any(
      "not|never|no longer|cannot|cant|unable|(?:does|did|is|are|was|were|ca|wo|do|has|have|could)nt",
      "(?:two|three|four|several|many|\\d+) times|the same",
      "nobody|no one|none of",
      "fails?|failed|failing|failures?|errors?|crash\\w*|broken|breaks?|broke|throws?|rejects?|rejected|refus\\w+|denied",
      "stuck|spins?|spinning|spinner|hangs?|hanging|freez\\w+|frozen|loading|loops?|looping|slow|times? ?out|timed ?out|timeouts?|forever|for ever|in progress|pending",
      "empty|blank|white|missing|gone|lost|loses?|losing|disappear\\w*|vanish\\w*|left out|leaves? (?:out|off)|cut off",
      "revert\\w*|undo(?:es|ne)?|overwrit\\w+|overwrote|resets?|goes? back|went back|back to|keeps?|kept",
      "wrong|incorrect|differs?|different|mismatch\\w*|discrepan\\w+|inconsistent|lower|higher|less|fewer|more than|too (?:high|low|many|few)|twice|doubled?|duplicates?|gaps?|zero|at 0|0",
      "anonymous|unknown|outdated|stale|old|late|delay(?:s|ed)?|behind|since|still|only|no data|nothing|no (?:\\w+ )?(?:rows?|results?|records?|numbers?)",
      "disabled|gr[ae]yed|locked|expired|invalid|another user|someone else|permissions?|access|says|changed|kick\\w*|full|down|unreachable|unhealthy|restart\\w*|[45]\\d\\d",
      "issues?|problems?|troubles?|warn\\w*",
      "stops?|stopped|closes?|minutes|ages|longer|read[- ]only|blocked|no effect|asked for|asks? for|asking|grey|gray|add up",
    ) +
    "|n't)\\b",
);
/** Asked of a server nobody can see from a page, it is one of these whatever is wrong. */
const RUNNING_A_SERVER =
  /\b(?:upgrad\w+|updat\w+|install\w*|deploy\w*|migrat\w+|mov(?:e|ed|ing)|swap|replac\w+|renew\w*|rotat\w+|backups?|back up|restor\w+|scal(?:e|ing)|siz(?:e|ing)|specs?|requirements?|cpu|ram|memory|disk|ports?|firewall|proxy|procedure|files?|versions?|logs?)\b/;

interface Topic {
  id: HandoffId;
  /** Words that belong to the topic alone. */
  about: RegExp;
  /** What must be said of it; by default any failure. */
  fails?: RegExp;
}

const SAVED_WORK =
  "(?:draft|changes|edits|work|workflow|flow|steps?|tool-?tips?|launchers?|announcements?|validations?|balloon|content|text)";
const NUMBERS =
  "(?:numbers?|figures?|counts?|data|stats|statistics|metrics?|totals?|percentages?|rates?|charts?|graphs?|trends?|reports?|exports?|results?|answers?|responses?|overviews?|summar(?:y|ies)|pages?|heat ?maps?)";
const COUNTED =
  "(?:usage|engagement|completions?|adoption|activity|user activity|active users?|views?|clicks|goals?|funnels?|survey|nps|feedback|session|user|weekly|monthly|daily|scheduled)";

const TOPICS: readonly Topic[] = [
  {
    id: "ONPREM_INFRA",
    about: word(
      "on[- ]?prem\\w*",
      "self[- ]?host\\w*",
      "(?:internally|locally|privately) hosted",
      "hosted (?:internally|locally|by (?:us|the (?:customer|client))|on our)",
      "(?:our|their|its|the (?:customer|client)'?s?|customer'?s|client'?s|customers|clients) own (?:\\w+ )?(?:cluster|servers?|data ?cent(?:er|re)s?|infrastructure|environment|cloud|network|hardware|vms?)",
      "(?:air[- ]?gapped|private cloud)",
      "(?:containers?|pods?|docker|kubernetes|k8s|openshift|helm|nginx|redis|clickhouse|postgres\\w*|keycloak|minio|kafka|ingress)\\b",
      "(?:our|their|its|the (?:customer|client)'?s?) (?:data ?cent(?:er|re)s?|vms?|installation|private network)\\b",
      "apty (?:servers?|services?|backend|database|installation)\\b",
    ),
    fails: new RegExp(`${FAILURE.source}|${RUNNING_A_SERVER.source}`),
  },
  {
    id: "SSO",
    about: word(
      "sso\\b",
      "single[- ]?sign[- ]?on",
      "saml",
      "oidc",
      "identity provider",
      "idp\\b",
      "okta",
      "entra\\b",
      "(?:log[- ]?in|sign[- ]?in|logging in|signing in) (?:with|via|through|using) (?:microsoft|google|azure|a company)",
      "azure (?:ad|active directory)",
      "active directory",
      "ad ?fs\\b",
      "onelogin",
      "ping ?(?:id|federate|one)",
      "(?:corporate|company|microsoft|google) (?:login|log[- ]?in|sign[- ]?in|account)",
    ),
  },
  {
    id: "AUDIT_TRAIL",
    about: word(
      "who (?:has |have |was it that )?(?:changed|edited|deleted|published|unpublished|removed|modified|created|touched|turned (?:it )?off|disabled)",
      "(?:audit|change) (?:trail|logs?|history)",
      "which (?:\\w+ )?(?:author|admin|user|person|colleague|editor) (?:has |last )?(?:changed|edited|deleted|published|unpublished|removed|modified|created)",
      "(?:log|list|record|history) of (?:all |the |every )*(?:changes|edits)\\b",
      "(?:changed|edited|deleted|published|unpublished|removed|modified|created)\\b[^.?!]{0,50}\\b(?:find out|see|know|tell|check) (?:by )?who(?:m)?\\b(?! (?:can|sees|gets))",
      "last (?:edited|changed|modified|updated|touched)\\b[^.?!]{0,20}\\bby\\b",
      "by whom\\b",
    ),
    fails: /./,
  },
  {
    id: "MEDIA_UPLOAD",
    about: word(
      "(?:images?|media|videos?|gifs?|files?|logos?|icons?|pictures?|pngs?|jpe?gs?|svgs?|mp4s?|screenshots?)(?: [^\\s.?!]+){0,8}? (?:too (?:big|large|heavy)|(?:wrong |file |unsupported )+(?:format|type)|(?:not |un)supported)\\b",
      "upload\\w*(?: \\S+){0,4}? (?:images?|media|videos?|gifs?|files?|logos?|icons?|pictures?|pngs?|jpe?gs?|svgs?|mp4s?|screenshots?|recordings?)\\b",
      "(?:images?|media|videos?|gifs?|logos?|icons?|pictures?|pngs?|jpe?gs?|svgs?|mp4s?|screenshots?) uploads?\\b",
      "(?:images?|media|videos?|gifs?|files?|logos?|icons?|pictures?|pngs?|jpe?gs?|svgs?|mp4s?|screenshots?|recordings?)(?: \\S+){0,3}? upload\\w*",
      "media library",
    ),
  },
  {
    id: "PDF_EXPORT",
    about: word(
      "export\\w*(?: \\S+){0,4}? (?:pdfs?|word|docx?|pptx?|powerpoint|slides|scorm|videos?|mp4|documents?)\\b",
      "(?:pdfs?|word|docx?|pptx?|powerpoint|scorm|video) (?:exports?|downloads?|versions?|cop(?:y|ies)|files?|documents?)\\b",
      "(?:download|print|sav\\w)\\w*(?: \\S+){0,4}? (?:as|to) (?:a )?(?:pdf|word|docx?|pptx?|powerpoint|scorm|video|document)\\b",
      "scorm\\b",
      "print(?:s|ed|ing)?(?: \\S+){0,3}? (?:workflows?|guides?|flows?|steps)\\b",
      "(?:word|pdf|powerpoint) (?:document|file) (?:that |which )?(?:apty|it|studio) (?:creates|makes|generates)",
    ),
  },
  {
    id: "PUBLISH_ERRORS",
    about: word(
      "(?:hit|press\\w*|click\\w*|try\\w*|tried|unable|cannot|cant|can't|wont|won't|fail\\w*)(?: (?:on|the|to|our|my))* (?:re-?)?publish\\b",
      "publish(?:ing)?(?: \\S+){0,3} (?:is|has been|keeps?|takes?|seems?|stays?|sits?|just)(?: \\w+)? (?:stuck|hang\\w*|pending|forever|spinning|loading|in progress|queued|failing|running)",
      "publish(?:ing)? (?:button|queue|job|status|dialog|error|progress|bar|process|fail\\w*)",
      "stuck (?:on|in|at) publish\\w*",
      "publish(?:ed|ing)\\b(?=[^.?!]*\\b(?:error|fail\\w*)\\b)",
      "promot(?:e|ing)(?: \\S+){0,4} to (?:prod(?:uction)?|staging|live)",
    ),
  },
  {
    id: "ANALYTICS_BACKEND",
    about: word(
      "analytics",
      "insights?\\b",
      `${COUNTED}(?: \\w+)? ${NUMBERS}\\b`,
      "(?:number|count|percentage|amount) of (?:\\w+ )?(?:users?|people|completions?|views?|sessions?|clicks?)\\b",
      "active users?\\b",
      "completion rate",
      "(?:csv|excel|xlsx?) (?:exports?|downloads?|files?|reports?)\\b",
      "(?:reports?|dashboards?)\\b(?= [^.?!]*\\b(?:numbers?|figures?|counts?|data|users?|people|days?|week|month|completions?|inbox|e-?mail|customers?|filters?|licen[cs]es?|yesterday|updat\\w+|refresh\\w*)\\b)",
      "(?:numbers?|figures?|counts?|data|days?|completions?|users?) (?:in|on|from) (?:the |our |my |apty )*(?:\\w+ )?(?:reports?|dashboards?)\\b",
      "funnels?\\b",
      "heat ?maps?\\b",
      "statistics\\b",
      "(?:people|users) (?:have )?used apty",
      "\\d+ (?:users?|people|starts?|completions?|views?)\\b[^.?!]{0,30}\\b\\d+ (?:users?|people|starts?|completions?|views?)",
      "(?:names?|ids?|e-?mails?|rows?|columns?|dates?) (?:\\w+ ){0,3}?in the (?:export|download|csv|excel)\\b",
      "(?:views?|clicks?|completions?|starts?|plays?|usage|visits?)\\b[^.?!]{0,40}\\b(?:counted|tracked|measured|recorded|logged)\\b",
    ),
  },
  {
    id: "STUDIO_SESSION",
    about: word(
      // The preview plays the item, so what fails there is the item's own.
      `${STUDIO}(?! preview\\b[^.?!]*\\b${ON_PAGE}\\b)`,
      "(?:the|my|apty) (?:workflow |step |balloon |apty )?editor\\b(?! role| rights)",
      "authoring (?:extension|tool|plugin|mode|app)\\b",
      "(?:select|pick)[- ]?(?:an? |the )?element (?:button|tool|mode|option)",
      "element picker",
      "(?:my|our|a|the|her|his|their|autosaved?) drafts?\\b",
      "drafts? (?:wont|won't|can't|cant|cannot|does|is|not|save|gets?|keeps?|disappear|was|were)",
      `(?:sav(?:e|es|ing)|(?:i|we|he|she|they) saved)(?: (?:a|an|the|my|our|any|her|his|their|new|this))* ${SAVED_WORK}\\b(?=[^.?!]*\\b(?:lost|gone|error|fail\\w*|spin\\w*|stuck|revert\\w*)\\b)`,
      "authors? (?:cannot|cant|can't|get|gets|is|are|says?|keeps?)\\b",
    ),
  },
  {
    id: "ADMIN_ACCESS",
    about: word(
      "admin(?:istration)?\\b(?! (?:rights|user can see|role on))",
      "(?:web|apty|management) (?:console|portal|dashboard)\\b",
      "(?:the )?console says (?:i|we|you|access|permission|not)",
      "(?:user|content|members?) (?:list|management|import)\\b",
      "(?:bulk|csv) (?:user )?import",
      "(?:user|author|editor|viewer|my|her|his|their|the|new) roles?\\b",
      "(?:from|to) (?:author|editor|viewer|admin)\\b",
      "(?:my|our|her|his|their|reset\\w*|forgot\\w*|chang\\w+|new|wrong) (?:\\w+ )?password",
      "password (?:reset|e-?mail|mail|link|is not accepted)",
      "locked out",
      "invit(?:e|es|ed|ation|ations|ing)\\b",
      "(?:add|remov\\w|delet\\w|deactivat\\w|invit\\w)\\w* (?:a |an |the |new |old |some )*(?:users?|authors?|admins?|members?|colleagues?|employees?)\\b",
      "my account\\b",
      "(?:activation|verification|reset|invitation|confirmation) (?:links?|codes?|e-?mails?|mails?)\\b",
      "(?:viewer|author|editor|admin) (?:rights|access|permissions?)\\b",
      "(?:e-?mail(?: address)?|name|role|account) of (?:a|an|the|one|my|our) (?:users?|authors?|colleagues?)\\b",
    ),
  },
];

/** Sentences that ask what the migration did, not what a page does. */
const MIGRATED =
  /\bmigration (?:finished|ended|completed|ran|run) with\b|\b(?:everything|items?|content|all) (?:came|come|made it) (?:over|across)\b|\b(?:carried over|migrated|moved|come across|came across|brought over|converted)\b[^.?!]{0,40}\bmigration\b|\bmigration (?:tool|report|job|run|log)\b[^.?!]{0,60}\b(?:which|what|do|does|did|carr\w+|mov\w+|convert\w*|handle\w*)\b/;

/** A topic that says so itself, whatever content it is said of. */
const OWN_WORDS: ReadonlySet<HandoffId> = new Set([
  "AUDIT_TRAIL",
  "MIGRATION_SKIPS",
  "PUBLISH_ERRORS",
]);

export const saysItself = (id: HandoffId): boolean => OWN_WORDS.has(id);

/** What an item is for, and the part of the page it sits on: "the guide for uploading an image", "on the file upload screen". */
const ITEM_PLACE =
  /\b(?:for|about|of) \w+ing (?:\w+ ){0,3}?(?=(?:is|are|was|does|doesn't|doesnt|skips?|stops?|never|will|won't|wont)\b)|\b(?:on|in|at|from|inside|next to|behind|under|over) (?:the |our |a |an |my )(?!(?:apty |web )?(?:studio|admin|console)\b)(?:[\w-]+ ){1,3}(?:tabs?|pop-?ups?|dialogs?|modals?|screens?|sections?|buttons?|fields?|drop-?downs?|pages?|menus?|tables?|dashboards?|charts?|library)\b/g;

/** The item fails where readers meet it, so the page can be checked. */
export function failsOnPage(lower: string): boolean {
  const wording = withoutProvenance(lower).replace(ITEM_PLACE, " ");
  return (
    (PAGE_PROBLEM.test(wording) || INSIDE_CONTENT.test(wording)) &&
    !PLACED.test(wording) &&
    (!AUTHORING.test(wording) || IN_THEIR_APP.test(wording))
  );
}

/** Without what only says where an item was made or looks right. */
const withoutProvenance = (lower: string): string =>
  lower.replace(PROVENANCE, " ").replace(/\s+/g, " ").trim();

export interface OutOfReach {
  id: HandoffId;
  /** The words name the topic's place only: the picker opens on it. */
  hint?: true;
}

/** The topic of a message in lower case with its item names left out, or undefined when a page can be checked. */
export function outOfReach(lower: string): OutOfReach | undefined {
  const wording = withoutProvenance(lower);
  if (MIGRATED.test(wording)) return { id: "MIGRATION_SKIPS" };
  const onPage = failsOnPage(lower);
  let hint: HandoffId | undefined;
  for (const { id, about, fails = FAILURE } of TOPICS) {
    const said = about.exec(wording);
    if (!said || (onPage && !saysItself(id))) continue;
    const rest = `${wording.slice(0, said.index)} ${wording.slice(said.index + said[0].length)}`;
    if (fails.test(rest) || fails.test(said[0])) return { id };
    hint ??= id;
  }
  return hint && { id: hint, hint: true };
}
