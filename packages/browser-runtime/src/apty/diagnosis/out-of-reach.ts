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

/** What readers get is an old version: the page can be checked. */
const DRAFT_SHOWN =
  /\b(?:shows?|showing|sees?|seeing|gets?|getting|serves?|displays?|displaying|is|has) (?:us |me |them |people |users )?(?:still )?(?:the |a |an |my |our )?(?:old |older |previous |first |unfinished )?drafts?\b(?! (?:won|can|gets?|keeps?|is|was|does))/g;

/** The item as the reader meets it on the page. */
const ON_PAGE =
  "(?:workflows?|flows?|tool-?tips?|hints?|launchers?|beacons?|balloons?|bubbles?|announcements?|validations?|checklists?|walk-?throughs?|tours?|guides?|steps?|widget|pop-?ups?|knowledge)";
const NEGATED =
  "(?:\\b(?:not|never|no longer|cannot|(?:does|did|is|are|was|were|ca|wo|do)nt|stopped|stops|fails? to|failed to|refuses? to|nobody|no one|none|nowhere)|n't)";
const DISPLAYED =
  "(?:there\\b|show|appear|display|visible|open|start|launch|fire|firing|trigger|pop|render|com(?:e|ing) up|see|play|run|advance|load|work)\\w*";
const GONE_WRONG =
  "(?:missing|disappear\\w*|gone|hidden|invisible|overlap\\w*|misplaced|cut off|covered|stuck|skips?|closes|stops|restarts|jumps|does nothing|(?:in|on|at) the wrong \\w+|wrong (?:place|spot|element|field|button|page))";
const PAGE_PROBLEM = new RegExp(
  `\\b${ON_PAGE}\\b[^.?!]{0,60}?(?:${NEGATED}\\b[^.?!]{0,20}?\\b${DISPLAYED}|\\b${GONE_WRONG})\\b|` +
    `${NEGATED}\\b[^.?!]{0,20}?\\b${DISPLAYED}\\b(?:(?!\\b(?:for|of|from)\\b)[^.?!]){0,40}?\\b${ON_PAGE}\\b`,
);
const APTY_NOT_SEEN =
  /\bapty (?:does|is|did|was)(?: not|n't|nt) (?:load|loading|show|showing|appear|appearing|visible|there)\b(?![^.?!]{0,20}\b(?:in|on) (?:the )?(?:studio|admin|desktop))/;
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
  /(?<!\b(?:add|insert|attach|embed|put|places?|paste)\w*\b[^.?!]*)\b(?:in|on|inside) (?:the |our |a |an |my )?(?:\w+ )?(?:widget|panel|balloons?|tool-?tips?|announcements?|steps? \d+|knowledge content)\b(?! (?:editor|text field|settings?|report))/;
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
      "cuts?|cropped|garbled|ends?|old version|ignor\\w+|skips?|skipped|dropped|dropping",
      "disabled|gr[ae]yed|locked|expired|invalid|another user|someone else|permissions?|access|says|changed|kick\\w*|full|down|unreachable|unhealthy|restart\\w*|[45]\\d\\d",
      "issues?|problems?|troubles?|warn\\w*",
      "stops?|stopped|closes?|minutes|ages|longer|read[- ]only|blocked|no effect|asked for|asks? for|asking|grey|gray|add up",
    ) +
    "|n't)\\b",
);
/** "A small js that sets the user role": the role is the page's, not Admin's. */
export const isAboutOwnScript = (lower: string): boolean =>
  /\b(?:java ?script|js|scripts?|custom code|snippet)\b/.test(lower);

const PERSON =
  "(?:them|him|her|users?|persons?|people|someone|somebody|colleagues?|employees?|members?|leavers?|starters?|authors?|editors?|viewers?|admins?|administrators?|contractors?|accounts?|licen[cs]es?|seats?)";
const RIGHTS =
  "(?:administrators?|admins?|(?:admin|author|editor|viewer|publisher|edit|editing|studio|authoring|publishing) (?:rights?|access|roles?|permissions?))";
/** Asks for a change to people and their rights, which is made in Admin. */
const PEOPLE_WORK = new RegExp(
  [
    `\\b(?:add|remov\\w+|delet\\w+|tak(?:e|es|ing)|deactivat\\w+|reactivat\\w+|disabl\\w+|invit\\w+|creat\\w+|onboard|offboard|assign|transfer|register)\\b(?: (?!(?:for|to|when|if|that|so|which|only|in|on)\\b)[^\\s.?!,]+){0,3} ${PERSON}\\b(?! (?:group|segment|field|list on|name field))[^.?!]*\\b(?:apty|admins?|studio|tenant|console|portal|left|leaves|leaving|joined|joins|joining|company|team|account|licen[cs]es?|roles?|access)\\b`,
    `\\b(?:make|making|promot\\w+|turn(?:ing)? (?!on|off)|give|giving|grant\\w*|get|needs?|wants?|become|becoming|upgrade|assign\\w*|set up)\\b(?: (?!(?:who|whom|which|what|whether|if|why|how|the)\\b)[^\\s.?!,]+){0,6}? ${RIGHTS}\\b`,
    `\\b(?:remov\\w+|revok\\w+|tak\\w+ away|withdraw\\w*|end|cancel\\w*)\\b[^.?!]{0,50}?\\b(?:${RIGHTS}|access to (?:apty|studio|admin))\\b`,
    "\\b(?:raise|increas\\w+|lower|reduc\\w+|buy|order|extend|renew|need more|out of) (?:\\w+ ){0,3}?(?:licen[cs]es?|seats)\\b",
    "\\b(?:i am|i'm|as) (?:the |a |an )?(?:new )?administrator\\b",
    "\\b(?:give|giving|grant\\w*|get|has|have|needs?|wants?|lost|no|without)\\b[^.?!]{0,30}?\\baccess to (?:the |our )?(?:apty|studio|admin|console|portal|tenant)\\b",
    `\\b(?:chang\\w+|updat\\w+|correct\\w*|renam\\w+|edit\\w*|reset\\w*)\\b(?: \\S+){0,3}? (?:e-?mails?(?: address(?:es)?)?|names?|roles?|passwords?|rights|permissions?) (?:of|for) (?:\\S+ ){0,3}?${PERSON}\\b`,
  ].join("|"),
);
/** "Who completed it in March?": a question to the reports. */
const ASKS_FOR_NUMBERS = new RegExp(
  [
    "\\b(?:lists?|names?|report|export|overview|count|number) of (?:\\w+ ){0,3}?(?:who|people|users?|everyone|employees|staff)(?: (?:who|that|have|has|had|already|not|yet|did))* (?:complete|completing|finish|start|view|click|open|use|using|launch|take|taking|took|read|seen|saw|play)\\w*",
    "\\b(?:who|how many (?:\\w+ ){0,2}(?:users?|people|employees|times|of (?:us|them|our \\w+)))(?: (?:have|has|had|already|did|not|yet))* (?:completed?|finished?|started?|viewed?|clicked?|opened|used?|launched|took|taken|read|seen|played)\\b[^.?!]*\\b(?:last|this|in|since|during|per|each|so far|by) (?:week|month|quarter|year|day|q[1-4]|january|february|march|april|may|june|july|august|september|october|november|december|20\\d\\d|team|department)?",
    "\\b(?:needs?|wants?|get|give|show|send|make|create|have)\\b[^.?!]{0,20}\\b(?:overview|report|list|numbers?|statistics|breakdown|summary)\\b[^.?!]{0,40}\\b(?:per|by|for each|of (?:all )?(?:finished|completed|started|opened)) \\w+",
    "\\b(?:usage|adoption|activity|completion|event|analytics) (?:data|events?|figures?|numbers?|logs?|records?)\\b[^.?!]{0,60}\\b(?:warehouse|power ?bi|tableau|snowflake|bigquery|excel|csv|api|export\\w*|download\\w*|report\\w*)\\b",
  ].join("|"),
);
/** "Can we see who has read it": proof that people did something with Apty. */
const PROOF =
  /\b(?:proof|evidence|prove|know|see|check|tell|show|find out)\b[^.?!]{0,30}\b(?:that |if |whether |who |how many |which )(?:\w+ ){0,4}?(?:has |have |had |actually |really |already )*(?:read|seen|completed|finished|opened|clicked|used|viewed|watched|started|done)\b(?! (?:it )?(?:not|n't))|\b(?:who|which (?:teams?|users?|departments?|people)|how (?:many|often|much)) (?:\w+ ){0,3}?(?:uses?|used|using) (?:apty|it|the (?:widget|tool))\b/;
const WORK: ReadonlyArray<[HandoffId, RegExp]> = [
  ["ADMIN_ACCESS", PEOPLE_WORK],
  [
    "PDF_EXPORT",
    /\b(?:word|pdf|docx?|powerpoint|video) (?:documents?|files?|cop(?:y|ies)|versions?|exports?) of (?:the |a |our |my |this )?(?:\w+ )?(?:workflow|flow|guide|walk-?through|steps)\b/,
  ],
  ["ANALYTICS_BACKEND", ASKS_FOR_NUMBERS],
  ["ANALYTICS_BACKEND", PROOF],
];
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
  "(?:numbers?|figures?|counts?|data|events?|records?|stats|statistics|metrics?|totals?|percentages?|rates?|charts?|graphs?|trends?|reports?|dashboards?|exports?|results?|answers?|responses?|overviews?|summar(?:y|ies)|pages?|heat ?maps?)";
const COUNTED =
  "(?:usage|engagement|completions?|adoption|activity|user activity|active users?|views?|clicks|goals?|funnels?|survey|nps|feedback|session|user|weekly|monthly|daily|scheduled)";

const CHANGED =
  "(?:changed|edited|deleted|published|unpublished|removed|modified|created|touched|renamed|moved|archived|replaced|paused|disabled|enabled|activated|deactivated|approved|switched (?:it )?(?:on|off)|turned (?:it )?(?:on|off))";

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
      "(?:we|they|customers?|clients?) (?:self-?)?(?:host|run|installed|operate)s? (?:apty|it|the \\w+) (?:our|them|in|on|our own|internally|locally)",
      "(?:ssl|tls|https|wildcard|server) certificates?\\b",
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
      "(?:sign[- ]?in|log[- ]?in|login) (?:page|screen|portal) of (?:our|the|their) (?:company|organi[sz]ation|customer)",
      "ad ?fs\\b",
      "azure (?:certificate|app|tenant|login|setup|config\\w*)",
      "(?:log[- ]?in|sign[- ]?in|logged in|signed in) (?:with|via|through|using|by) (?:our|the|their) (?:company|corporate|microsoft|google|windows)",
      "onelogin",
      "ping ?(?:id|federate|one)",
      "(?:corporate|company|microsoft|google) (?:login|log[- ]?in|sign[- ]?in|account)",
    ),
  },
  {
    id: "AUDIT_TRAIL",
    about: word(
      `who (?:has |have |was it that )?${CHANGED}`,
      "(?:audit|change) (?:trail|logs?|history)",
      "(?:log|list|record|history|overview) (?:with|of|for) (?:\\w+ ){0,3}?(?:changes|edits|modifications)\\b",
      `which (?:\\w+ )?(?:author|admin|administrator|user|person|colleague|editor|one of us) (?:has |had |last )?${CHANGED}`,
      "(?:log|list|record|history) of (?:all |the |every )*(?:changes|edits)\\b",
      "(?:changed|edited|deleted|published|unpublished|removed|modified|created)\\b[^.?!]{0,50}\\b(?:find out|see|know|tell|check) (?:by )?who(?:m)?\\b(?! (?:can|sees|gets))",
      `who (?:has |have )?(?:switched|turned)(?: \\S+){1,6}? (?:on|off)\\b`,
      "(?:somebody|someone|anyone|anybody) (?:has |have )?(?:changed|edited|deleted|published|unpublished|removed|modified|renamed|replaced|disabled|switched off|turned off)\\b[^.?!]{0,60}\\bwho\\b",
      "(?:see|know|list|overview|history|record|show)\\b[^.?!]{0,30}\\bwhat (?:was|has been|got|have been) (?:changed|edited|deleted|removed|modified)\\b",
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
      "(?:my|our|the|a|an|this) (?:png|jpe?g|gif|svg|mp4|video file|image file|picture file)\\b(?=[^.?!]*\\b(?:refused|rejected|accepted|editor|studio)\\b)",
    ),
  },
  {
    id: "PDF_EXPORT",
    about: word(
      "export\\w*(?: \\S+){0,4}? (?:pdfs?|word|docx?|pptx?|powerpoint|slides|scorm|videos?|mp4|documents?)\\b",
      "(?:pdfs?|word|docx?|pptx?|powerpoint|scorm|video) (?:exports?|downloads?|versions?|cop(?:y|ies)|files?|documents?)\\b",
      "(?:download|print|sav\\w)\\w*(?: \\S+){0,4}? (?:as|to) (?:a )?(?:pdf|word|docx?|pptx?|powerpoint|scorm|video|document)\\b",
      "scorm\\b",
      "(?:pdfs?|word|docx?|powerpoint|video) (?:documents?|files?|cop(?:y|ies)|versions?|exports?) of\\b",
      "print(?:s|ed|ing)?(?: \\S+){0,3}? (?:workflows?|guides?|flows?|steps)\\b",
      "(?:word|pdf|powerpoint) (?:document|file) (?:that |which )?(?:apty|it|studio) (?:creates|makes|generates)",
    ),
  },
  {
    id: "PUBLISH_ERRORS",
    about: word(
      "(?:hit|press\\w*|click\\w*|try\\w*|tried|unable|cannot|cant|can't|wont|won't|fail\\w*)(?: (?:on|the|to|our|my))* (?:re-?)?publish\\b",
      "publish(?:ing)?(?: \\S+){0,3} (?:is|has been|keeps?|takes?|seems?|stays?|sits?|just)(?: \\w+)? (?:stuck|hang\\w*|pending|forever|spinning|loading|in progress|queued|failing|running)",
      "publishing (?:\\w+ ){1,3}(?:publishes|unpublishes|removes|deletes|overwrites|takes|also)\\b",
      "publish(?:ing)? (?:button|queue|job|status|dialog|error|progress|bar|process|fail\\w*)",
      "stuck (?:on|in|at) publish\\w*",
      "publish(?:ing)? (?:keeps?|never|does not|doesn't|did not|didn't|won't|takes?|stops?|spins?|runs?|gives?|returns?|ends?)\\b",
      "(?:errors?|[45]\\d\\d)\\b[^.?!]{0,30}\\b(?:push|publish|deploy|promote|promoting|release|releasing)\\w*\\b[^.?!]{0,40}\\b(?:to|on|in) (?:live|prod(?:uction)?|staging)\\b",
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
      "(?:the |our |my )?(?:numbers?|figures?|totals?) (?:for|of|from|in) (?:the |this |last )?(?:\\w+ )?(?:month|week|year|quarter|excel|export|csv|january|february|march|april|may|june|july|august|september|october|november|december|q[1-4])\\b",
      "(?:clicks?|views?|events?|usage) (?:data|logs?|events?)\\b",
      "(?:reports?|dashboards?) (?:e-?mails?|mails?|section|tab|subscriptions?)\\b",
      "power ?bi\\b|tableau\\b|data warehouse",
      "drop[- ]?offs?\\b",
      "(?:licen[cs]e|seat) (?:usage|count|consumption)\\b",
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
      "settings? (?:for|of|in|on)\\b[^.?!]{0,40}\\b(?:portal|console|tenant|application)\\b",
      "(?:the )?console says (?:i|we|you|access|permission|not)",
      "(?:user|content|members?) (?:list|management|import)\\b",
      "(?:bulk|csv) (?:user )?import",
      "(?:user|author|editor|viewer|my|her|his|their|the|new) roles?\\b",
      "(?:a|which|what|another) roles? (?:that|which|can|with|for|to|do|does)\\b",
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
  /\b(?:content|items?|list|workflows?|flows?|rules?|segments?|scripts?) (?:\w+ )?(?:that |which )?(?:could not|couldn't|cannot|can't|were not|weren't|was not|did not|didn't) (?:be |get )?(?:converted|migrated|carried over|brought over|moved over)\b|\b(?:not|n't) (?:come|came|make it|made it|get|carried|brought|moved?|migrated?|converted?|survive) (?:over|across|along)?\b[^.?!]{0,20}\b(?:from|to|with) (?:apty )?(?:v|version )?[45]\b|\bmigration (?:left|skipped|dropped|lost|missed|omitted|forgot)\b|\b(?:which|what|list)\b[^.?!]{0,80}\b(?:skipp\w+|left (?:out|behind)|lost|dropped|missed|not (?:converted|migrated|moved|carried|brought))\b[^.?!]{0,60}\b(?:convert\w*|migrat\w*|mov(?:e|ed|ing)|upgrad\w*|switch\w*|conversion)\b|\bmigration (?:finished|ended|completed|ran|run) with\b|\b(?:everything|items?|content|all) (?:came|come|made it) (?:over|across)\b|\b(?:carried over|migrated|moved|come across|came across|brought over|converted)\b[^.?!]{0,40}\bmigration\b|\bmigration (?:tool|report|job|run|log)\b[^.?!]{0,60}\b(?:which|what|do|does|did|carr\w+|mov\w+|convert\w*|handle\w*)\b/;

/** A topic that says so itself, whatever content it is said of. */
const OWN_WORDS: ReadonlySet<HandoffId> = new Set([
  "AUDIT_TRAIL",
  "MIGRATION_SKIPS",
  "PUBLISH_ERRORS",
]);

export const saysItself = (id: HandoffId): boolean => OWN_WORDS.has(id);

/** What an item is for, and the part of the page it sits on: "the guide for uploading an image", "on the file upload screen". */
const ITEM_PLACE =
  /\b(?:for|about|of) \w+ing (?:\w+ ){0,3}?(?=(?:is|are|was|does|doesn't|doesnt|skips?|stops?|never|will|won't|wont)\b)|\b(?:on|in|at|from|inside|next to|behind|under|over) (?:the |our |a |an |my )(?!(?:apty |web )?(?:studio|admin(?! (?:forms?|menu|team|module)\b)|console)\b)(?:[\w-]+ ){1,3}(?:tabs?|pop-?ups?|dialogs?|modals?|screens?|sections?|buttons?|fields?|forms?|box(?:es)?|drop-?downs?|pages?|menus?|tables?|dashboards?|charts?|library)\b/g;

/** The item fails where readers meet it, so the page can be checked. */
export function failsOnPage(lower: string): boolean {
  const wording = withoutProvenance(lower).replace(ITEM_PLACE, " ");
  return (
    (PAGE_PROBLEM.test(wording) ||
      APTY_NOT_SEEN.test(wording) ||
      INSIDE_CONTENT.test(wording)) &&
    !PLACED.test(wording) &&
    (!AUTHORING.test(wording) || IN_THEIR_APP.test(wording))
  );
}

/** Without what only says where an item was made or looks right. */
const withoutProvenance = (lower: string): string =>
  lower
    .replace(PROVENANCE, " ")
    .replace(DRAFT_SHOWN, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A word for something a page shows, or for no more than an interest in the topic. */
const MAY_BE_THE_PAGE = new RegExp(
  `\\b(?:${ON_PAGE}|icons?|panel|buttons?|badges?|content|items?|scripts?|js|javascript|elements?|selectors?|segments?|rules?|themes?|colou?rs?|language|fields?|forms?|screens?|(?:this|the|our) page|questions?|checks?)\\b`,
);

export interface OutOfReach {
  id: HandoffId;
  /** The words name the topic's place only: the picker opens on it. */
  hint?: true;
}

/** "Show Apty Studio's service worker logs": the Agent has tools for that. */
const ASKS_TO_READ_LOGS =
  /^\s*(?:please |can you |could you |i (?:want|need) to )*(?:show|get|read|check|list|fetch|pull|see|look (?:at|in|into|through)|open|display)\b[^.?!]{0,60}\b(?:logs?|console(?: \w+)?|service[- ]worker(?: \w+)?|diagnostics?)\s*[.?!]*$/;

/** The topic of a message in lower case with its item names left out, or undefined when a page can be checked. */
export function outOfReach(lower: string): OutOfReach | undefined {
  const wording = withoutProvenance(lower);
  if (MIGRATED.test(wording)) return { id: "MIGRATION_SKIPS" };
  const onPage = failsOnPage(lower);
  const [work] = onPage
    ? []
    : (WORK.find(([, asked]) => asked.test(wording)) ?? []);
  if (work) return { id: work };
  let hint: HandoffId | undefined;
  for (const { id, about, fails = FAILURE } of TOPICS) {
    const said = about.exec(wording);
    if (!said || (onPage && !saysItself(id))) continue;
    if (id === "ADMIN_ACCESS" && isAboutOwnScript(wording)) continue;
    const rest = `${wording.slice(0, said.index)} ${wording.slice(said.index + said[0].length)}`;
    if (id === "STUDIO_SESSION" && ASKS_TO_READ_LOGS.test(wording)) {
      return { id, hint: true };
    }
    if (fails.test(rest) || fails.test(said[0])) return { id };
    hint ??= id;
  }
  if (!hint) return undefined;
  // "We host it in our own data centre and the certificate runs out": no word of the page.
  return hint === "ADMIN_ACCESS" || MAY_BE_THE_PAGE.test(wording)
    ? { id: hint, hint: true }
    : { id: hint };
}
