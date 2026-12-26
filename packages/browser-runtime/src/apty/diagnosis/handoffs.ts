/**
 * What the Agent cannot check from a web page: each topic with why, what to
 * collect and the KB pages (ids only) that cover it. Picked from the
 * message by plain patterns; no check runs and nothing is requested.
 */
import type { HandoffId } from "@apty/agent-core";

export interface Handoff {
  id: HandoffId;
  title: string;
  matchers: readonly RegExp[];
  /** The Apty versions the topic exists on. */
  version: "4.x" | "5.x" | "both";
  /** Another product than the web Client, so no check applies whatever else the message says. */
  platform?: true;
  whyNotChecked: string;
  whatToCollect: readonly string[];
  kbPageIds: readonly string[];
}

/** A problem said of the topic: the topic alone is not a report. */
const FAILS =
  "(?:not|n't|never|no longer|cannot|unable|fails?|failed|failing|failure|errors?|broken|breaks?|stuck|spins?|crash(?:es|ed|ing)?|crashloop|throws?|rejects?|(?:does|did|is|are|was|were|ca|wo|do)nt|full|[45]\\d\\d|at 0|shows? 0|missing|empty|blank|wrong|gone|slow|freezes?|hangs?|skip(?:s|ped)?|lost|stopped|denied|refused|rejected|expired|loop(?:s|ing)?|zero|differs?|mismatch|kick(?:s|ed)|removed|logged out|locked|disappear(?:s|ed)?|timed? ?out|times out|issues?|problems?|(?:has|have|had|shows?|with) no|left (?:\\w+ ){0,3}(?:out|behind))";
/** Within a sentence; the dot of "4.x" ends none. */
const GAP = "(?:[^.?!]|\\.(?=\\S))";
/** The topic and a problem in one sentence, in either order. */
const withProblem = (topic: string): RegExp =>
  new RegExp(
    `\\b(?:${topic})\\b${GAP}{0,80}?(?:\\b|n)${FAILS}\\b|(?:\\b${FAILS}|n't)\\b${GAP}{0,60}?\\b(?:${topic})\\b|\\bno (?:\\w+ )?(?:${topic})\\b`,
  );

export const HANDOFFS: readonly Handoff[] = [
  {
    id: "DESKTOP_STUDIO",
    title: "Apty Desktop Studio",
    matchers: [
      /\bdesktop[ -]studio\b/,
      /\bstudio for desktop\b/,
      /\b(?:studio|authoring tool|recorder)\b[^.?!]{0,40}\b(?:desktop|native|windows)[- ](?:apps?|applications?|programs?)\b/,
      /\b(?:desktop|native|windows)[- ](?:apps?|applications?|programs?)\b[^.?!]{0,30}\b(?:studio|authoring tool|recorder)\b/,
    ],
    version: "5.x",
    platform: true,
    whyNotChecked:
      "Desktop Studio is a separate program on the computer. This Agent runs in Chrome and sees web pages only.",
    whatToCollect: [
      "The Desktop Studio version and the operating system version",
      "The desktop application being captured and its version",
      "Whether the operating system permissions Desktop Studio asked for were given",
      "A screen recording of the attempt, and Desktop Studio's own logs",
    ],
    kbPageIds: ["1547207246", "1547207272"],
  },
  {
    id: "DESKTOP_WIDGET",
    title: "Apty Desktop Widget",
    matchers: [
      /\bdesktop (?:widget|client|(?:apps?|applications?)|player|sdk)\b/,
      /\b(?:system )?tray\b/,
      /\bwidget\b[^.?!]{0,30}\bdesktop (?:app|application|program)\b/,
      /\bnative (?:(?:windows|desktop|mac) )?(?:apps?|applications?)\b/,
      /\b(?:thick|fat) client\b/,
      /\binstalled (?:exe|program)\b/,
      /\bwindows (?:\w+ )?(?:programs?|applications?)\b/,
    ],
    version: "5.x",
    platform: true,
    whyNotChecked:
      "The Desktop Widget is a separate program on the computer. This Agent runs in Chrome and sees web pages only.",
    whatToCollect: [
      "The Desktop Widget version and the operating system version",
      "The desktop application the content should show on, and its version",
      "Whether the program is running and signed in",
      "A screen recording, and the Desktop Widget's own logs",
    ],
    kbPageIds: ["1546454017", "1547043331"],
  },
  {
    id: "MOBILE",
    title: "Apty on mobile",
    matchers: [
      /\bios\b/,
      /\bandroid\b/,
      /\biphones?\b/,
      /\bipads?\b/,
      /\bmobile (?:(?:apps?|applications?)|sdks?|device|phone|widget|users?|version|player)\b/,
      /\bon mobile\b/,
      /\b(?:on|in|inside|rotating) (?:the |a |an |our |my |their )?(?:phones?|tablets?|handhelds?)\b(?! (?:number|field|list|book))/,
      /\b(?:app|play|google play) store\b/,
      /\b(?:apty|native|react native|flutter) sdks?\b/,
      /\bsdks?\b[^.?!]{0,30}\b(?:app|integration|initiali[sz]\w*|version)\b/,
    ],
    version: "5.x",
    platform: true,
    whyNotChecked:
      "Apty on mobile runs from an SDK inside the phone's app. This Agent runs in Chrome and sees web pages only.",
    whatToCollect: [
      "The mobile SDK version, the app version and build, and the device and OS version",
      "The tenant, application and environment the app is set up with",
      "The app's log from its start until the problem shows",
      "Whether it happens on every device or on one",
    ],
    kbPageIds: ["1547141791", "1547207564", "1547207464"],
  },
  {
    id: "SSO",
    title: "Sign-in with SSO",
    matchers: [
      withProblem(
        "sso|single[- ]?sign[- ]?on|saml|oidc|identity providers?|idp|okta|entra|(?:corporate|company) (?:login|sign[- ]in)",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Sign-in happens between Apty's servers and the identity provider. This Agent never signs in, sends a cookie or reads a login.",
    whatToCollect: [
      "The exact error text, and which side shows it: Apty or the identity provider",
      "Whether one person or everyone is affected, and since when",
      "The time of one failed attempt, with its time zone",
      "What changed in the identity provider lately, such as a certificate",
    ],
    kbPageIds: ["1547075775", "1547075799"],
  },
  {
    id: "POLICY_ROLLOUT",
    title: "Rolling out the Apty extension",
    matchers: [
      /\b(?:gpo|group polic(?:y|ies)|sccm|intune|jamf|mdm|force[- ]?install(?:ed)?|extensioninstallforcelist)\b/,
      withProblem(
        "(?:extension|plugin|add-on) (?:rollout|roll-out|deployment|install(?:ation)?)|company-wide (?:install(?:ation)?|rollout)|(?:rolling out|roll out|rolled out|deploying|deployed|pushed) (?:the )?(?:apty )?(?:extension|client|plugin|add-on)",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Extension rollout is set by the company's own device management. This Agent cannot read browser policies or other computers.",
    whatToCollect: [
      "From an affected computer: chrome://policy, with Show policies with no value set",
      "From the same computer: the Apty entry on chrome://extensions, with its version and ID",
      "The tool the policy is sent with, and the groups it is assigned to",
      "Whether a computer in the same group works",
    ],
    kbPageIds: ["1496286212", "1497169921", "1547206826"],
  },
  {
    id: "PDF_EXPORT",
    title: "Exporting a workflow",
    matchers: [
      withProblem(
        "pdfs?|scorm|docx|mp4 (?:generation|export|file)|printable (?:copy|version)|(?:downloaded|exported) (?:(?:guide|workflow|flow) )?(?:documents?|files?|copy)|(?:workflow|flow|content|document|word|ppt|powerpoint|scorm|video) exports?(?! (?:a|an|the|my|our)\\b)|export(?:ing|ed)?(?: (?:it|this|a|the|to|as|workflow|flow|content))* (?:pdfs?|word|docx?|pptx?|powerpoint|scorm|video|documents?)",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Exports are made by Apty's servers from Studio or Admin. Nothing about them is in the files the player reads.",
    whatToCollect: [
      "The workflow's name or ID, and the export format",
      "Whether other workflows export, and whether steps have screenshots",
      "The time of one failed export, with its time zone",
      "The exact error text, or the faulty file",
    ],
    kbPageIds: ["1509622545", "1496776847"],
  },
  {
    id: "MEDIA_UPLOAD",
    title: "Uploading media",
    matchers: [
      withProblem(
        "(?:add|insert|attach)(?:ing|ed)?(?: (?:a|an|the|any|short|new|mp4))* (?:images?|pictures?|photos?|(?:video )?clips?|videos?|gifs?|pngs?)|(?:image|media|video|gif|file|logo|icon|picture) uploads?|upload(?:ing|s|ed)?(?: (?:it|this|a|an|the|my|our|new|large))* (?:images?|media|videos?|gifs?|files?|logos?|icons?|pictures?)",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Uploads go from Studio or Admin to Apty's servers after a login. This Agent never calls those.",
    whatToCollect: [
      "The file's type, size and, for an image, its width and height",
      "Whether a small file of the same type uploads",
      "The exact error text and the time of one failed upload",
      "Whether it also fails from another network",
    ],
    kbPageIds: ["1496776807", "1514373488"],
  },
  {
    id: "ANALYTICS_BACKEND",
    title: "Analytics numbers",
    matchers: [
      withProblem(
        "analytics|completions|(?:user )?activity reports?|insights dashboards?|(?:usage|engagement|completion|adoption) (?:reports?|numbers?|data|stats|statistics|metrics)|(?:dashboard|report)s? (?:numbers?|data|counts?)",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Analytics are counted on Apty's servers. The published files hold no usage numbers.",
    whatToCollect: [
      "The report or dashboard, its filters and its date range with the time zone",
      "One item, one user and one day whose number is wrong, and the number expected",
      "Whether that user's page sends Apty's analytics requests (the Network tab, no contents needed)",
      "When the numbers were last right",
    ],
    kbPageIds: ["1542717442", "1478197417"],
  },
  {
    id: "PUBLISH_ERRORS",
    title: "Errors while publishing",
    matchers: [
      /(?<!\b(?:roles?|permis\w+)\b.*)\b(?:publish(?:ing)?|unpublish(?:ing)?|rebuild|push)\b[^.?!]{0,30}\b(?:fails?|failed|failing|errors?|stuck|hangs?|times? ?out|greyed out|grayed out)\b/,
      /\bpublish button\b[^.?!]{0,30}\bthrows?\b/,
      /(?<!\bafter )\b(?:push(?:ing)?|deploy(?:ing)?|releasing|(?:promote|promoting))\b[^.?!]{0,40}\bto (?:live|prod(?:uction)?)\b[^.?!]{0,60}\b(?:fails?|failed|errors?|rejected|refused|denied|stuck|[45]\d\d)\b/,
      /\b(?:errors?|[45]\d\d)\b[^.?!]{0,20}\b(?:pushing|deploying|releasing|promoting)\b[^.?!]{0,40}\bto (?:live|prod(?:uction)?)\b/,
      /\b(?:can't|cannot|can not|couldn't|unable to|won't|doesn't|not able to|fails? to|failed to|won't let me|errors? (?:when|while|on)|errors?(?: messages?)?(?: when)?(?: i| we)?(?: try to)?) (?:re-?)?publish(?:ing)?\b/,
    ],
    version: "both",
    whyNotChecked:
      "Publishing runs on Apty's servers after a login. This Agent only reads what was published in the end.",
    whatToCollect: [
      "The exact error text, and the item and environment being published",
      "Whether one item or every item fails, and for which people",
      "The time of one failed publish, with its time zone",
      "After it: whether the item is in the published files (ask this Agent about the item by name)",
    ],
    kbPageIds: ["1496612976", "1514307827", "1514176683"],
  },
  {
    id: "MIGRATION_SKIPS",
    title: "Content left out by a migration",
    matchers: [
      withProblem(
        "conversion report|(?:carried|carry) over|(?:came|come) across|(?:moved|moving) to (?:v|version )?5(?:\\.x)?|migrat(?:ion|e|es|ed|ing)(?: from)?(?: apty)?(?: 4(?:\\.x)?)?(?: to)?(?: 5(?:\\.x)?)?(?: tool| report| job| run)?",
      ),
    ],
    version: "5.x",
    whyNotChecked:
      "What a 4.x to 5.x migration skipped is in its own report on Apty's servers, not in the published files.",
    whatToCollect: [
      "The migration report, or the date and tenant of the migration",
      "The names of the items that are missing or changed, and their kind",
      "One of them as it was on 4.x: a screenshot of its settings",
      "For an item that is on 5.x but does not work: ask this Agent about it by name",
    ],
    kbPageIds: ["1547042978", "1547042904"],
  },
  {
    id: "AUDIT_TRAIL",
    title: "Who changed what",
    matchers: [
      /\baudit (?:trail|logs?|history)\b/,
      /\bwho (?:changed|edited|deleted|published|unpublished|removed|modified|created)\b/,
      /\b(?:change|version|edit) history\b/,
      /\brecord of who\b/,
      /\bwhich (?:admin|author|user|person) (?:did|changed|edited|deleted|published|removed)\b/,
      /\bactivity log\b/,
    ],
    version: "both",
    whyNotChecked:
      "Who changed an item is recorded on Apty's servers. The published files hold no names and no history.",
    whatToCollect: [
      "The item's name or ID and its environment",
      "The last time it was known to be right, and the first time it was wrong",
      "An Admin user who can open the audit records",
    ],
    kbPageIds: ["1547075851"],
  },
  {
    id: "ONPREM_INFRA",
    title: "Self-hosted servers",
    matchers: [
      withProblem(
        "on[- ]?(?:prem|premises?)(?: (?:server|install(?:ation)?|deployment|environment|cluster))?|self[- ]hosted|host (?:it|apty) ourselves|our own (?:cluster|servers?)|private install(?:ation)?|redis|clickhouse|kubernetes|helm|pods?|docker|keycloak|minio|postgres(?:ql)?",
      ),
    ],
    version: "both",
    whyNotChecked:
      "Servers, containers and databases are not visible from a web page.",
    whatToCollect: [
      "The Apty release installed and how it was installed",
      "Which service fails, its status and its log around one failure",
      "What changed before it started: an upgrade, a certificate, a proxy",
      "Whether the content host answers from a user's computer",
    ],
    kbPageIds: [],
  },
  {
    id: "ADMIN_ACCESS",
    title: "Getting into Apty Admin",
    matchers: [
      /\b(?:can't|cannot|can not|couldn't|unable to|won't|doesn't|not able to|fails? to|no longer)\b[^.?!]{0,20}\b(?:log ?in|login|sign ?in|get in|access|open|reach|load)\b[^.?!]{0,30}\b(?:apty )?admin\b(?! (?:console )?settings?\b)/,
      /\badmin (?:portal|console|site|page|login|ui|panel|access|dashboard|settings page)\b[^.?!]{0,50}?(?:\b|n)(?:not|n't|never|cannot|fails?|errors?|blank|broken|slow|denied|down|expired|white)\b/,
      withProblem(
        "invit(?:e|ation) (?:e-?mails?|mails?|links?)|(?:management|admin) portal",
      ),
      /\b(?:roles?|permis\w+)\b[^.?!]{0,60}\bgr[ea]yed out\b/,
      /\binvitation\b[^.?!]{0,40}\b(?:expired|never (?:came|arrived))\b/,
      /\b(?:invit(?:e|ation)s?|password reset|reset (?:my |the |their )?password|activation (?:mail|email|link)|user roles?|permissions? denied|access denied)\b[^.?!]{0,60}\b(?:apty|admin|studio)\b/,
      /\b(?:apty|admin|studio)\b[^.?!]{0,60}\b(?:invit(?:e|ation)s?|password reset|reset (?:my |the |their )?password|activation (?:mail|email|link)|permissions? denied|access denied)\b/,
      /\b(?:lost|loses?|losing|without|no|needs?|revoked) (?:\w+ )?access\b[^.?!]{0,50}\badmin\b/,
    ],
    version: "both",
    whyNotChecked:
      "Admin is behind a login. This Agent never signs in and never calls Admin.",
    whatToCollect: [
      "The Admin address, the exact error text and a screenshot",
      "Whether one person or everyone is affected, and their role",
      "The time of one failed attempt, with its time zone",
      "Whether it also fails in a private window",
    ],
    kbPageIds: ["1547206802", "1547043038"],
  },
  {
    id: "STUDIO_SESSION",
    title: "Working in Apty Studio",
    matchers: [
      /\bstudio\b[^.?!]{0,50}\b(?:logs? (?:me|us|them) out|logged out|kicked out|session|sign(?:ed|s|ing)? (?:(?:me|us|them) )?out|expired|login|log in|sign in|keeps? (?:closing|logging|asking))\b/,
      /\b(?:logged out|log ?in|login|sign ?in|session)\b[^.?!]{0,40}\bstudio\b/,
      /\bstudio\b[^.?!]{0,30}\b(?:kicks?|crash(?:es|ed)?|spins?|blank|does nothing)\b/,
      /\bauthors? (?:is|are|gets?|keeps?) (?:being )?(?:signed|logged|kicked) out\b/,
      /\bauthoring extension\b[^.?!]{0,60}\b(?:spins?|blank|crash(?:es|ed)?|never|won't|doesn't)\b/,
      /\bstudio\b(?: extension)?\s+(?:is\s+|does\s+|will\s+|can\s+)?(?:not |never |won't |doesn't |isn't |can't |cannot |fails to )(?:open(?:ing)?|load(?:ing)?|start(?:ing)?|launch(?:ing)?|connect(?:ing)?|appear(?:ing)?|save|saving|show(?:ing)? (?:up|my|the application|applications))\b/,
      /\b(?:can't|cannot|couldn't|unable to|won't|fails? to|failed to|not able to)\s+(?:open|load|start|launch|save (?:anything |it |the \w+ |my \w+ )?(?:in|from))\b[^.?!]{0,20}\bstudio\b/,
    ],
    version: "both",
    whyNotChecked:
      "Studio's own window and login are not on the page's content. This Agent never signs in or calls Studio's servers.",
    whatToCollect: [
      "The Studio version, from its entry on chrome://extensions",
      "The exact error text and a screenshot",
      "Whether one author or every author is affected",
      "Whether it also fails with other extensions turned off",
    ],
    kbPageIds: ["1547043012", "1546453492"],
  },
  {
    id: "PERF",
    title: "Speed",
    matchers: [
      /\b(?:apty|digital adoption|snippet|extension)\b[^.?!]{0,40}\b(?:crawls?|slow(?:s|er|ing|ness)?|lag(?:s|gy|ging)?|sluggish|performance|cpu|memory|freezes|freezing)\b/,
      /\b(?:crawls?|slow(?:s|er|ing|ness)?|lag(?:s|gy|ging)?|sluggish|performance|cpu|memory|freezes|freezing)\b[^.?!]{0,50}\b(?:apty|widget|digital adoption|snippet|extension)\b/,
      /\b(?:widget|page|site|application|app)\b[^.?!]{0,30}\b(?:is|gets?|became|becomes|feels|runs?) (?:very |really |so |too |much )?(?:slow(?:er)?|laggy|sluggish)\b/,
    ],
    version: "both",
    whyNotChecked:
      "How long a page takes, and what share of it is Apty, needs a recording of that page. No check here measures it.",
    whatToCollect: [
      "A Performance recording of the slow action from DevTools, once with Apty on and once with it off",
      "DOM Health's counts of page observers and shadow roots, from this Agent's side panel",
      "The number of published items for the page, and which of them use a script",
      "The Apty Client version, the browser version and the computer's memory",
    ],
    kbPageIds: ["1509622183", "1496613016"],
  },
];

export const handoffOf = (id: string): Handoff | undefined =>
  HANDOFFS.find((h) => h.id === id);

/** The hand-off whose pattern the wording meets; `platform` tests only the other products. */
export function handoffMatching(
  lower: string,
  platform = false,
): Handoff | undefined {
  return HANDOFFS.find(
    (h) => (!platform || h.platform) && h.matchers.some((m) => m.test(lower)),
  );
}

/** Words that only name a platform: an item called by nothing else is no item. */
export const PLATFORM_WORDS =
  /^(?:(?:the|our|apty|web|ios|android|iphone|ipad|mobile|desktop|native|app|application|sdk|studio|widget|client|tray|system|phone|device|store|play)\s*)+$/;
