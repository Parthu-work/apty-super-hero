/**
 * The 5.x cards the packs cite, by page id, in one place for the KB owner to
 * check against `docs/development/kb-cards.json`
 * (`tooling/scripts/check-kb-cards.mjs`). `PAGE_5X` holds the pages a pack
 * picks per row; `CARD_5X` is the one card written for a rule's own subject,
 * and wins over whatever its pack cites.
 */
import type { RuleId } from "./types.js";

export const PAGE_5X = {
  workflow: "1496842241",
  widget: "1496645690",
  appUrls: "1496253321",
  testProd: "1496645709",
  urlTooSpecific: "1497104451",
  widgetAudience: "1496645745",
  segmentFile: "1496940545",
  segments: "1496645671",
  segmentOff: "1496612886",
  language: "1496678461",
  cdn: "1496678479",
  csp: "1496612958",
  notReaching: "1496351651",
  notFound: "1496645781",
  selector: "1496286045",
  step: "1496351578",
  duplicateMatch: "1496907796",
  wrongElement: "1496580223",
  reload: "1496875045",
  shadow: "1496973357",
  frame: "1496612922",
  scroll: "1496253303",
  page: "1496875202",
  pageFrames: "1496973375",
  frameSelectors: "1496286117",
  virtualized: "1496678537",
  covered: "1496351596",
};

const CLIENT_FRAMES = "1545994308";
const OLD_CLIENT = "1545961635";
const IGNORE_DOM = "1545961595";
const CLIENT_URLS = "1546027180";
const REPLACED_REGEX_URL = "1547042928";
const STEP_WAIT = "1546059864";
const SPLIT = "1496580205";
const STARTS_LATER = "1496580169";
const NO_BALLOON = "1496875009";
const STOPS_ON_RELOAD = "1496253267";
const STOPS_MIDWAY = "1496580187";
const HAND_OFF_COMPLETION = "1496286027";
const WIDGET_IN_ONE_ENVIRONMENT = "1545994276";
const ANNOUNCEMENT_REPEATS = "1496842297";
const ANNOUNCEMENT_REPEATS_FOR_SOME = "1496711204";
const SCRIPT_CONSOLE_ONLY = "1536524289";
const NO_4X_API = "1536491565";

export const CARD_5X: Readonly<Record<string, string>> = {
  "LD5-ADM5-01": CLIENT_FRAMES,
  "LD5-ADM5-02": OLD_CLIENT,
  "ST5-ADM5-03": IGNORE_DOM,
  "LD5-ADM5-04": CLIENT_URLS,
  "LD5-W5-77": REPLACED_REGEX_URL,
  "LD5-CSP-01": PAGE_5X.csp,
  "LD5-CSP-02": PAGE_5X.csp,
  "LD5-CSP-03": PAGE_5X.csp,
  "LD5-CSP-04": PAGE_5X.csp,
  "LD5-CSP-05": PAGE_5X.csp,
  "LD5-CSP-06": PAGE_5X.csp,
  "CAP-02": "1546027125",
  "CAP-03": "1546027147",
  "WNV-07": WIDGET_IN_ONE_ENVIRONMENT,
  "LC5-01": STARTS_LATER,
  "LC5-05": NO_BALLOON,
  "ST5-W5-48": NO_BALLOON,
  "ST5-W5-56": NO_BALLOON,
  "ST5-03": STEP_WAIT,
  "ST5-11": STEP_WAIT,
  "ST5-04": STOPS_MIDWAY,
  "ST5-06": SPLIT,
  "ST5-W5-53": STOPS_ON_RELOAD,
  "ST5-W5-73": STOPS_ON_RELOAD,
  "UH5-W5-68": HAND_OFF_COMPLETION,
  "AN5-A5-05": ANNOUNCEMENT_REPEATS_FOR_SOME,
  "AN5-A5-06": ANNOUNCEMENT_REPEATS,
  "AN5-A5-02": PAGE_5X.language,
  "CL5-C5-04": PAGE_5X.language,
  "KC5-K5-02": PAGE_5X.language,
  "LI5-01": PAGE_5X.language,
  "LN5-L5-03": PAGE_5X.language,
  "LO5-G5-14": PAGE_5X.language,
  "LO5-G5-24": PAGE_5X.language,
  "TP5-T5-02": PAGE_5X.language,
  "SCR-05": "1536655383",
  "SCR-06": SCRIPT_CONSOLE_ONLY,
  "SCR-07": SCRIPT_CONSOLE_ONLY,
  "SCR-09": "1536753665",
  "SCR-12": PAGE_5X.csp,
  "SCR-24": "1526988805",
  "SCR-25": NO_4X_API,
  "SEL-19": PAGE_5X.frame,
  "OVR-01": PAGE_5X.segments,
  "OVR-04": PAGE_5X.segments,
  "LOG-09": ANNOUNCEMENT_REPEATS,
  "LOG-13": NO_4X_API,
};

/** The card a 5.x rule cites: its own, or the workflow card. */
export const card5x = (ruleId: RuleId): string =>
  CARD_5X[ruleId] ?? PAGE_5X.workflow;
