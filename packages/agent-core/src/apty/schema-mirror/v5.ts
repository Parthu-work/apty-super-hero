/**
 * Why the 5.x player drops a content item or a whole file (SE flow WP4).
 * A list file is parsed item by item and an item that fails its schema is
 * dropped (`axios-client.ts:116-140`, `cdn-reader-api.ts:48-56`); a step
 * file, `app-urls.json`, `app-data.json`, `content-config.json` and
 * `users/{id}.json` are parsed whole and fall back to empty when any part
 * fails (`cdn-reader-api.ts:50-56,73-134`). The schemas are mirrored from
 * apty-dap `libs/shared/contracts` at the pinned commit, field by field;
 * docs/development/schema-mirror-parity.md lists each check with its line.
 */
import { isRuleNode } from "../rules/evaluate.js";
import {
  AUDIT,
  autoTriggerTrio,
  bool,
  type Check,
  date,
  type Fault,
  fields,
  html,
  isRec,
  listOf,
  name,
  nullable,
  num,
  object,
  optional,
  orderingRank,
  type Rec,
  str,
  url,
  uuid,
  visibilityPair,
} from "./checks.js";

const uuids = listOf(uuid);

const WORKFLOW_LOCALE: Record<string, Check> = {
  locale: str,
  name: optional(name),
  description: optional(str),
  successMessage: optional(html),
  feedbackMessage: optional(html),
  createdAt: optional(date),
  updatedAt: optional(date),
  createdBy: optional(str),
  updatedBy: optional(str),
};

const STEP_AUTO_TRIGGER = object({
  id: str,
  attachedRule: object({
    id: str,
    ruleAction: object({
      type: (v, f) =>
        v === "AUTO_TRIGGER"
          ? undefined
          : { field: f, reason: "not AUTO_TRIGGER" },
      toolDetails: object({
        toolType: (v, f) =>
          v === "WORKFLOW" ? undefined : { field: f, reason: "not WORKFLOW" },
        toolId: str,
        stepId: str,
      }),
      metaData: object({
        action: (v, f) =>
          v === "AUTO_TRIGGER"
            ? undefined
            : { field: f, reason: "not AUTO_TRIGGER" },
        delay: num,
      }),
    }),
  }),
});

/** `WorkflowSchema` (workflow.schema.ts:48-76,171-183). */
function workflowItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      sourceId: uuid,
      themeId: nullable(uuid),
      enableAutoPilot: bool,
      autoPilotDelay: nullable(num),
      enablePreviousButton: bool,
      order: orderingRank,
      enableVoiceOver: bool,
      contentRunExpiryTime: nullable(num),
      segmentIds: uuids,
      tagIds: uuids,
      processIds: optional(uuids),
      hideFromWidget: bool,
      locales: listOf(object(WORKFLOW_LOCALE)),
      isAiRecommended: bool,
      enableSuccess: bool,
      popupSourceId: optional(nullable(uuid)),
      enableFeedback: bool,
      versionNumber: nullable(num),
      baseVersionNumber: optional(nullable(num)),
      stepsAutoTrigger: optional(listOf(STEP_AUTO_TRIGGER)),
      ...AUDIT,
    }) ??
    visibilityPair(item as Rec) ??
    autoTriggerTrio(item as Rec)
  );
}

/** A step locale passes one of the four locale shapes (workflow-step.schema.ts:60-115). */
const stepLocale: Check = (v, f) => {
  const shape = fields(v, { locale: str }, f);
  if (shape) return shape;
  const locale = v as Rec;
  if (locale.name !== undefined) {
    const bad = name(locale.name, `${f}.name`);
    if (bad) return bad;
  }
  // Every shape that allows contentHTML refines it the same way; null is allowed.
  if (locale.contentHTML !== undefined && locale.contentHTML !== null) {
    return html(locale.contentHTML, `${f}.contentHTML`);
  }
  return undefined;
};

const SPLIT_RULE: Record<string, Check> = { waitForSplit: num, ruleId: uuid };

/** `SplitStepSchema`: a jump to a step and workflow, or the end of the workflow with both blank. */
const splitStep: Check = (v, f) => {
  if (!isRec(v))
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  if (v.endWorkflow === true) {
    return (
      fields(v, SPLIT_RULE, f) ??
      fields(
        v,
        {
          stepId: (x, g) =>
            x === ""
              ? undefined
              : {
                  field: g,
                  reason: "not blank, though the split ends the workflow",
                },
          flowId: (x, g) =>
            x === ""
              ? undefined
              : {
                  field: g,
                  reason: "not blank, though the split ends the workflow",
                },
        },
        f,
      )
    );
  }
  if (v.endWorkflow !== false && v.endWorkflow !== undefined) {
    return { field: `${f}.endWorkflow`, reason: "not true or false" };
  }
  return fields(v, { ...SPLIT_RULE, stepId: uuid, flowId: uuid }, f);
};

const STEP_BASE: Record<string, Check> = {
  id: uuid,
  sourceId: uuid,
  order: (v, f) =>
    typeof v === "number" && v >= 0
      ? undefined
      : { field: f, reason: v === undefined ? "missing" : "below 0" },
  enableEntryPoint: bool,
  focusLock: bool,
  locales: listOf(stepLocale),
  workflowId: uuid,
  scrollToElement: bool,
  autoPosition: bool,
  showWhenOutsideViewPort: bool,
  enableOptional: bool,
  optionalTimeOut: (v, f) =>
    v === null || (typeof v === "number" && v >= 1)
      ? undefined
      : { field: f, reason: v === undefined ? "missing" : "below 1" },
  distance: num,
  position: num,
  advanceOn: (v, f) =>
    Array.isArray(v) && v.length > 0
      ? undefined
      : {
          field: f,
          reason: Array.isArray(v)
            ? "empty (at least one option must be selected)"
            : "missing",
        },
  entryPointRuleId: nullable(uuid),
  ctas: (v, f) =>
    Array.isArray(v) ? undefined : { field: f, reason: "missing" },
  screenshotConfig: (v, f) =>
    v === null || isRec(v) ? undefined : { field: f, reason: "missing" },
  ...AUDIT,
};

const present: Check = (v, f) =>
  v === undefined || v === null ? { field: f, reason: "missing" } : undefined;

/** `WorkflowStepResponseSchema` (workflow-step.schema.ts:117-256). */
function stepItem(step: unknown): Fault | undefined {
  if (!isRec(step)) return { field: "(step)", reason: "not an object" };
  const byType: Record<string, Record<string, Check>> = {
    ATTACHED: { element: present, toolPosition: present },
    FLOATING: {
      toolPosition: present,
      popupSourceId: optional(nullable(uuid)),
    },
    SPLIT: { splitStep },
  };
  const typed = byType[String(step.stepType)];
  if (!typed) {
    return {
      field: "stepType",
      reason:
        step.stepType === undefined
          ? "missing"
          : "not ATTACHED, FLOATING or SPLIT",
    };
  }
  return (
    fields(step, { ...STEP_BASE, ...typed }) ??
    visibilityPair(step) ??
    autoTriggerTrio(step)
  );
}

/** `SegmentResponseSchema` (segment.schema.ts:55-74). */
function segmentItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    name,
    description: nullable(str),
    isActive: bool,
    ruleId: (v, f) =>
      typeof v === "string" && v.trim() === ""
        ? { field: f, reason: "blank (the segment has no conditions)" }
        : uuid(v, f),
    groupIds: uuids,
    tooltipIds: uuids,
    validationIds: uuids,
    checklistIds: uuids,
    workflowIds: uuids,
    announcementIds: uuids,
    launcherIds: uuids,
    knowledgeContentIds: uuids,
    ...AUDIT,
  });
}

/** `RuleWithContextPoolResponseSchema` (rule.schema.ts:16-20,44-48,140-146), with the rule grammar (`RuleNodeSchema`). */
function ruleItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    name,
    definition: (v, f) =>
      isRuleNode(v)
        ? undefined
        : {
            field: f,
            reason:
              v === undefined ? "missing" : "not a rule the player can read",
          },
    summary: nullable(str),
    ruleContextPool: object({
      elementPool: (v, f) =>
        isRec(v)
          ? undefined
          : { field: f, reason: v === undefined ? "missing" : "not an object" },
    }),
    ...AUDIT,
  });
}

/** `ApplicationLocaleResponseSchema` (application-locale.schema.ts:17-30). */
function applicationLocaleItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    resources: (v, f) =>
      v === null || isRec(v) ? undefined : { field: f, reason: "missing" },
    localeCode: str,
    isDefault: bool,
    enabled: bool,
    name: str,
    isRTL: bool,
    ...AUDIT,
  });
}

/** `AppUrlEnvironmentSchema` (application.schema.ts:81-92,111-114). */
const APP_URL_ENVIRONMENT: Record<string, Check> = {
  id: uuid,
  order: num,
  name,
  urls: listOf(url),
  enableUserProfile: bool,
  userProfileURL: nullable(str),
  selfHostedDeploymentURL: nullable(url),
  clientVersion: nullable(str),
  enableWidget: bool,
};

const appUrlEnvironment: Check = (v, f) => {
  const found = fields(v, APP_URL_ENVIRONMENT, f);
  if (found) return found;
  const pair = visibilityPair(v as Rec);
  return pair ? { ...pair, field: `${f}.${pair.field}` } : undefined;
};

/** `AppUrlSchema.array()` (application.schema.ts:279-282). */
function appUrlsFile(json: unknown): Fault | undefined {
  return listOf(object({ id: str, environments: listOf(appUrlEnvironment) }))(
    json,
    "(file)",
  );
}

/** `ApplicationResponseSchema`, the parts the player reads to run (application.schema.ts:160-190); its config's inner shape is not mirrored. */
function appDataFile(json: unknown): Fault | undefined {
  return fields(json, {
    id: uuid,
    name,
    applicationLaunchURL: str,
    logoUrl: nullable(str),
    crossOriginURLs: nullable(listOf(str)),
    extensionManifestURLs: nullable(listOf(str)),
    environments: listOf(appUrlEnvironment),
    config: (v, f) => (isRec(v) ? undefined : { field: f, reason: "missing" }),
    processGroups: uuids,
    baselineJourneys: uuids,
    defaultThemeId: uuid,
    ...AUDIT,
  });
}

/** `ContentConfigSchema` (cdn-api types/content-config.ts): every app tree holds only timestamps. */
function contentConfigFile(json: unknown): Fault | undefined {
  if (!isRec(json)) return { field: "(file)", reason: "not an object" };
  const reserved = new Set([
    "latest",
    "app-urls.json",
    "app-targets.json",
    "error",
  ]);
  for (const [key, value] of Object.entries(json)) {
    if (key === "payload" || reserved.has(key)) continue;
    if (!isRec(value)) return { field: key, reason: "not a set of timestamps" };
    for (const [inner, stamp] of Object.entries(value)) {
      if (typeof stamp === "number") continue;
      if (
        !isRec(stamp) ||
        Object.values(stamp).some((n) => typeof n !== "number")
      ) {
        return { field: `${key}.${inner}`, reason: "not a timestamp" };
      }
    }
  }
  return undefined;
}

/** `UserPreferenceSchema` (user-preference.schema.ts:106-110), its three parts. */
function userPreferenceFile(json: unknown): Fault | undefined {
  return fields(json, {
    favorites: present,
    toolsCompletionProgress: present,
    reminders: (v, f) =>
      Array.isArray(v) ? undefined : { field: f, reason: "missing" },
  });
}

/** Files parsed item by item: an item that fails is dropped, the rest are kept. */
const PER_ITEM: Record<string, (item: unknown) => Fault | undefined> = {
  "workflow.json": workflowItem,
  "segment.json": segmentItem,
  "rule.json": ruleItem,
  "application-locales.json": applicationLocaleItem,
};

/** Files parsed whole: any fault and the player uses the empty default. */
const WHOLE: Record<string, (json: unknown) => Fault | undefined> = {
  "app-urls.json": appUrlsFile,
  "app-data.json": appDataFile,
  "content-config.json": contentConfigFile,
};

export interface ItemDrop {
  index: number;
  id?: string;
  /** The item's name in the first locale, when it has one, for the SE. */
  name?: string;
  field: string;
  reason: string;
}

export interface MirrorOutcome {
  /** Items the player drops, the rest of the file kept. */
  dropped: ItemDrop[];
  /** The player reads the whole file as empty. */
  wholeFileRejected?: Fault & { index?: number };
  /** The file is used, but this part of it falls back to the player's defaults. */
  defaulted?: Fault;
}

const itemName = (item: unknown): string | undefined => {
  if (!isRec(item)) return undefined;
  if (typeof item.name === "string") return item.name;
  const locales = Array.isArray(item.locales) ? item.locales : [];
  const first = locales.find((l) => isRec(l) && typeof l.name === "string");
  return isRec(first) ? (first.name as string) : undefined;
};

const STEP_FILE = /^workflow-[^/]+\.json$/;
const USER_FILE = /^users\/[^/]+\.json$/;

/** What the 5.x player keeps of `file`, or undefined for a file not mirrored. */
export function mirror5x(
  file: string,
  json: unknown,
): MirrorOutcome | undefined {
  const perItem = PER_ITEM[file];
  if (perItem) {
    if (!Array.isArray(json)) {
      return {
        dropped: [],
        wholeFileRejected: { field: "(file)", reason: "not a list" },
      };
    }
    const dropped: ItemDrop[] = [];
    for (const [index, item] of json.entries()) {
      const found = perItem(item);
      if (!found) continue;
      const id =
        isRec(item) && typeof item.id === "string" ? item.id : undefined;
      const label = itemName(item);
      dropped.push({
        index,
        ...(id ? { id } : {}),
        ...(label ? { name: label } : {}),
        ...found,
      });
    }
    return { dropped };
  }
  const whole =
    WHOLE[file] ??
    (STEP_FILE.test(file)
      ? stepsFile
      : USER_FILE.test(file)
        ? userPreferenceFile
        : undefined);
  if (!whole) return undefined;
  const rejected = whole(json);
  return { dropped: [], ...(rejected ? { wholeFileRejected: rejected } : {}) };
}

/** A step file is parsed whole: one bad step and the workflow has no steps (cdn-reader-api.ts:73-84). */
function stepsFile(json: unknown): (Fault & { index?: number }) | undefined {
  if (!Array.isArray(json)) return { field: "(file)", reason: "not a list" };
  for (const [index, step] of json.entries()) {
    const found = stepItem(step);
    if (found) return { ...found, index };
  }
  return undefined;
}
