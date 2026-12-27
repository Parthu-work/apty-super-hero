/**
 * What Apty support needs to act on each rule's finding (KB-RAG K25, L2),
 * declared in code as structured keys, never derived from card text. A
 * rule with no list of its own gets the default set.
 */
import type { AptyVersion } from "@apty/agent-core";
import type { RuleId } from "./types.js";

export type SupportField =
  | "aptyVersion"
  | "clientVersion"
  | "mode"
  | "environment"
  | "browser"
  | "pageOrigin"
  | "workflowId"
  | "itemId"
  | "segmentIds"
  | "consoleErrors"
  | "aptyConsoleLines"
  | `fileEntry:${string}`
  | `statusCode:${string}`;

/** Every finding's bundle has these, and the finding and the files the check read. */
const DEFAULT_SUPPORT_FIELDS: readonly SupportField[] = [
  "aptyVersion",
  "mode",
  "environment",
  "browser",
  "pageOrigin",
];

const CONTENT: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "workflowId",
  "segmentIds",
  "fileEntry:workflow.json",
  "fileEntry:segment.json",
  "statusCode:workflow.json",
];

const CONTENT_4X: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "workflowId",
  "segmentIds",
  "fileEntry:flow.json",
  "fileEntry:segments.json",
  "statusCode:flow.json",
];

const WIDGET: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "fileEntry:app-data.json",
  "fileEntry:app-urls.json",
  "statusCode:app-data.json",
  "consoleErrors",
];

const LOGS: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "consoleErrors",
];

const SELECTOR: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "workflowId",
  "consoleErrors",
];

const DAPTY: readonly SupportField[] = [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "consoleErrors",
];

/** What a finding about one item needs: the item, its own files' entry and status, and Apty's console lines. */
const itemIn = (...files: string[]): readonly SupportField[] => [
  ...DEFAULT_SUPPORT_FIELDS,
  "clientVersion",
  "itemId",
  ...files.map((file) => `fileEntry:${file}` as const),
  ...files.map((file) => `statusCode:${file}` as const),
  "aptyConsoleLines",
];

const STEPS_4X = "flow-{workflowId}.json";
const STEPS_5X = "workflow-{workflowId}.json";
const APPLICATION = itemIn("app-urls.json", "app-data.json");
/** The item can be of any kind, so its file is the one the check read. */
const ANY_ITEM = itemIn();

type Family =
  | readonly SupportField[]
  | Record<AptyVersion, readonly SupportField[]>;

/** By rule family, the rule id's first part. `DOM` is about the page, not Apty. */
const BY_FAMILY: Record<string, Family> = {
  CNV: CONTENT,
  C4X: CONTENT_4X,
  WNV: WIDGET,
  W4X: WIDGET,
  LOG: LOGS,
  SEL: SELECTOR,
  DOM: DEFAULT_SUPPORT_FIELDS,
  DAP: DAPTY,
  AC4: itemIn("activities.json"),
  AN4: itemIn("announcement.json"),
  AN5: itemIn("announcement.json"),
  AT4: itemIn("flow.json", STEPS_4X),
  AT5: itemIn("workflow.json", STEPS_5X),
  CAP: ANY_ITEM,
  CL5: itemIn("checklist.json"),
  CTX4: APPLICATION,
  CTX5: APPLICATION,
  DV4: itemIn("tooltip.json", "launcher.json", "validation.json", STEPS_4X),
  DV5: itemIn("segment.json", "rule.json"),
  ENV4: itemIn("announcement.json", "segment-js.js"),
  ENV5: itemIn("segment.json", "rule.json", "announcement.json"),
  FL4: itemIn("flow.json", STEPS_4X, "segments.json"),
  FR4: itemIn("form.json"),
  KC4: itemIn("knowledge-content.json"),
  KC5: itemIn("knowledge-content.json"),
  LAY4: itemIn("tenant-config.json"),
  LAY5: ANY_ITEM,
  LC5: itemIn("workflow.json", STEPS_5X),
  LD4: APPLICATION,
  LD5: APPLICATION,
  LI5: itemIn("workflow.json", "segment.json"),
  LN4: itemIn("launcher.json"),
  LN5: itemIn("launcher.json"),
  LO4: itemIn("langs.json"),
  LO5: itemIn("application-locales.json"),
  LOAD: APPLICATION,
  ON4: itemIn("onboarding.json"),
  OVR: {
    "4.x": itemIn("segments.json", "rules.json", "flow.json"),
    "5.x": itemIn("segment.json", "rule.json", "workflow.json"),
  },
  REL4: itemIn("segments.json", "launcher.json", STEPS_4X),
  REL5: itemIn("rule.json", "application-locales.json", STEPS_5X),
  SB4: itemIn(STEPS_4X, "flow.json", "segments.json"),
  SB5: itemIn(STEPS_5X, "workflow.json", "segment.json"),
  SCH: ANY_ITEM,
  SCR: {
    "4.x": itemIn(
      "rules.json",
      "segment-js.js",
      "custom-js.js",
      "activities.json",
      STEPS_4X,
    ),
    "5.x": itemIn("rule.json", "application-script.json", STEPS_5X),
  },
  SPA4: ANY_ITEM,
  SPA5: ANY_ITEM,
  ST5: itemIn(STEPS_5X, "workflow.json"),
  TH4: itemIn("themes.json", "custom-css.css"),
  TH5: itemIn("theme.json"),
  TP4: itemIn("tooltip.json"),
  TP5: itemIn("tooltip.json"),
  UH4: itemIn("users/{userId}.json"),
  UH5: itemIn("users/{userId}.json"),
  VD4: itemIn("validation.json"),
  VD5: itemIn("validation.json"),
  WL5: itemIn("app-data.json"),
};

const familyOf = (rule: string) => rule.split("-")[0] ?? "";
const isPerVersion = (
  family: Family,
): family is Record<AptyVersion, readonly SupportField[]> =>
  !Array.isArray(family);

/** The families of one player: those its own prefix names, and these. */
const ONE_PLAYER: Record<string, AptyVersion> = {
  CNV: "5.x",
  WNV: "5.x",
  DAP: "5.x",
  C4X: "4.x",
  W4X: "4.x",
};
const versionsOf = (rule: string): readonly AptyVersion[] => {
  const family = familyOf(rule);
  const own = ONE_PLAYER[family] ?? /[45]$/.exec(family)?.[0];
  if (!own) return ["4.x", "5.x"];
  return [own.startsWith("4") ? "4.x" : "5.x"];
};

/** Rules whose finding needs more than their family's set. */
const BY_RULE: Partial<Record<RuleId, readonly SupportField[]>> = {
  "CNV-03": [...CONTENT, "fileEntry:rule.json"],
  "WNV-02": [...WIDGET, "fileEntry:app-data.json"],
  "LOG-01": [...LOGS, "statusCode:app-urls.json"],
};

/**
 * Every declared set, with the Apty version whose files it names; a test
 * holds each name to the catalogue.
 * @internal
 */
export const SUPPORT_FIELD_SETS: ReadonlyArray<{
  rule: string;
  versions: readonly AptyVersion[];
  fields: readonly SupportField[];
}> = [
  ...Object.entries(BY_FAMILY),
  ...Object.entries(BY_RULE as Record<string, readonly SupportField[]>),
].flatMap(([rule, family]) =>
  isPerVersion(family)
    ? (["4.x", "5.x"] as const).map((version) => ({
        rule,
        versions: [version],
        fields: family[version],
      }))
    : [{ rule, versions: versionsOf(rule), fields: family }],
);

/** The support fields of a rule, without duplicates, in declaration order; those of both players when a shared rule's version is not known. */
export function supportFieldsFor(
  ruleId: RuleId | string,
  version?: AptyVersion | "unknown",
): SupportField[] {
  const own =
    BY_RULE[ruleId as RuleId] ??
    BY_FAMILY[familyOf(String(ruleId))] ??
    DEFAULT_SUPPORT_FIELDS;
  if (!isPerVersion(own)) return [...new Set(own)];
  return version === "4.x" || version === "5.x"
    ? [...own[version]]
    : [...new Set([...own["4.x"], ...own["5.x"]])];
}
