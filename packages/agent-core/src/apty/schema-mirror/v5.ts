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

/** `z.number().int()`. */
const int: Check = (v, f) =>
  Number.isInteger(v)
    ? undefined
    : { field: f, reason: v === undefined ? "missing" : "not a whole number" };

/** `z.string().trim().min(1)`. */
const nonBlank: Check = (v, f) => {
  const bad = str(v, f);
  if (bad) return bad;
  return (v as string).trim() === ""
    ? { field: f, reason: "blank" }
    : undefined;
};

const literal =
  (expected: string): Check =>
  (v, f) =>
    v === expected
      ? undefined
      : { field: f, reason: v === undefined ? "missing" : `not ${expected}` };

/** `EntityAuditSchema.partial()`. */
const AUDIT_PARTIAL: Record<string, Check> = Object.fromEntries(
  Object.entries(AUDIT).map(([key, check]) => [key, optional(check)]),
);

/** `RectSchema` (shared/core/src/types/shapes.ts:3-8). */
const RECT = object({ top: num, left: num, width: num, height: num });

const optionalTexts = (keys: string[]): Record<string, Check> =>
  Object.fromEntries(keys.map((key) => [key, optional(str)]));

/**
 * `CreateElementSchema` (dap/element-identification/element.schema.ts:9-60).
 * `identificationType` falls back to ELEMENT_PICKER, so any value passes;
 * the desktop and mobile descriptors' inner shapes are not mirrored.
 */
const ELEMENT: Record<string, Check> = {
  pickedSelector: str,
  cssSelector: str,
  xPath: str,
  jquerySelector: str,
  customScript: str,
  iframesPath: listOf(str),
  shadowRootSelectors: listOf(str),
  screenToken: optional(nullable(str)),
  elementDefinition: object({
    tagName: str,
    nodeType: num,
    rect: RECT,
    ...optionalTexts([
      "id",
      "text",
      "role",
      "ariaLabel",
      "title",
      "elementType",
      "name",
      "placeholder",
      "value",
      "href",
      "src",
      "alt",
      "type",
      "labelText",
    ]),
    checked: optional(bool),
  }),
};

/** A tool's element: `CreateElementSchema.and(EntityIdSchema.partial())`. */
const toolElement = object({ ...ELEMENT, id: optional(uuid) });

/** `ScreenshotSchema` (dap/common.schema.ts:146-159). */
const SCREENSHOT = object({
  pixelRatio: num,
  screenDimension: object({ screenWidth: num, screenHeight: num }),
  elementRect: RECT,
  pathName: optional(nullable(str)),
});

/** `ToolPublishStatusSchema` (dap/tool/tool.schema.ts:74-85); the status falls back, so any value passes. */
const PUBLISH = listOf(
  object({
    id: optional(nullable(uuid)),
    environmentId: uuid,
    versionId: optional(nullable(uuid)),
    versionNumber: optional(nullable(num)),
    publishedAt: optional(nullable(date)),
  }),
);

/** The version fields every published tool carries. */
const TOOL_VERSION: Record<string, Check> = {
  versionNumber: nullable(num),
  checkoutVersionId: nullable(uuid),
  checkoutVersionNumber: nullable(num),
  baseVersionNumber: optional(nullable(num)),
};

/** The placement fields; `toolPosition` falls back to RIGHT, so any value passes (dap/common.schema.ts:29). */
const PLACEMENT: Record<string, Check> = {
  themeId: nullable(uuid),
  autoPosition: bool,
  distance: num,
  position: num,
};

/** `TooltipResponseSchema` (dap/tooltip/tooltip.schema.ts:35-66,80-98); `type` falls back to ICON. */
function tooltipItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      name,
      ...PLACEMENT,
      element: toolElement,
      segmentIds: uuids,
      processIds: optional(uuids),
      locales: listOf(
        object({ contentHTML: html, locale: str, ...AUDIT_PARTIAL }),
      ),
      isAiRecommended: bool,
      enableAutoPilot: bool,
      autoPilotDelay: nullable(num),
      tagIds: uuids,
      sourceId: uuid,
      ...TOOL_VERSION,
      screenshotConfig: SCREENSHOT,
      publish: PUBLISH,
      toolType: literal("TOOLTIP"),
      applicationId: uuid,
      ...AUDIT,
    }) ??
    visibilityPair(item as Rec) ??
    autoTriggerTrio(item as Rec)
  );
}

/** A launch target ID: blank reads "Launcher action is required", anything else must be a UUID. */
const targetId: Check = (v, f) =>
  v === "" ? { field: f, reason: "blank" } : uuid(v, f);

const CONTENT_LAUNCH = new Set(["URL", "VIDEO", "IMAGE", "DOCUMENT", "POPUP"]);

/** `LauncherActionSchema` (dap/launcher/launcher.schema.ts:43-47; shared/core/src/types/launcher.ts:5-59). */
const launcherAction: Check = (v, f) => {
  if (!isRec(v)) {
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  }
  const type = v.launcherType;
  if (type === "WORKFLOW_STEP") {
    return fields(v, { toolId: targetId, stepId: targetId }, f);
  }
  if (typeof type === "string" && CONTENT_LAUNCH.has(type)) {
    return fields(v, { toolId: targetId }, f);
  }
  if (type === "CUSTOM_SCRIPT") return fields(v, { script: nonBlank }, f);
  return {
    field: `${f}.launcherType`,
    reason:
      type === undefined ? "missing" : "not a launcher action the player knows",
  };
};

/** `LauncherResponseSchema` (launcher.schema.ts:33-73,140-158); `type` falls back to ICON and `name` is any text. */
function launcherItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      name: str,
      ...PLACEMENT,
      segmentIds: uuids,
      element: toolElement,
      processIds: optional(uuids),
      locales: listOf(
        object({
          contentHTML: optional(str),
          buttonLabel: optional(str),
          locale: str,
          ...AUDIT_PARTIAL,
        }),
      ),
      isAiRecommended: bool,
      tagIds: uuids,
      screenshotConfig: SCREENSHOT,
      launcherAction,
      knowledgeContentId: nullable(uuid),
      workflowStepId: nullable(uuid),
      sourceId: uuid,
      ...TOOL_VERSION,
      publish: PUBLISH,
      toolType: literal("LAUNCHER"),
      applicationId: uuid,
      ...AUDIT,
    }) ??
    visibilityPair(item as Rec) ??
    autoTriggerTrio(item as Rec)
  );
}

/** A disable group's fields (validation-disable-element.schema.ts:7-13): elements carry their own ID. */
const DISABLE_GROUP: Record<string, Check> = {
  name: nonBlank,
  elements: (v, f) =>
    Array.isArray(v) && v.length === 0
      ? { field: f, reason: "empty (at least one element is required)" }
      : listOf(object({ ...ELEMENT, id: uuid }))(v, f),
};

/** `ValidationDisableElementResponseSchema` (validation-disable-element.schema.ts:17-19). */
function disableGroupItem(item: unknown): Fault | undefined {
  return fields(item, { id: uuid, ...DISABLE_GROUP, ...AUDIT });
}

const VALIDATOR_LOCALE: Record<string, Check> = {
  locale: str,
  requiredValidatorMessage: optional(nullable(str)),
  lengthValidatorMessage: optional(nullable(str)),
  regexValidatorMessage: optional(nullable(str)),
  customScriptValidatorMessage: optional(nullable(str)),
  ...AUDIT_PARTIAL,
};

/**
 * `ValidationResponseSchema` (dap/validation/validation.schema.ts:26-75,177-206).
 * `displayMode` and `messageTrigger` fall back, so any value passes; a
 * defaulted field may be absent but not null.
 */
function validationItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      name: str,
      ...PLACEMENT,
      showUntouchedIcon: bool,
      isRequiredValidator: nullable(bool),
      isLengthValidatorEnabled: optional(bool),
      maxLengthValidator: optional(nullable(int)),
      minLengthValidator: optional(nullable(int)),
      isRegexValidatorEnabled: optional(bool),
      regexValidator: optional(nullable(str)),
      isCustomScriptValidatorEnabled: optional(bool),
      customScriptValidator: optional(nullable(str)),
      locales: optional(listOf(object(VALIDATOR_LOCALE))),
      segmentIds: optional(uuids),
      processIds: optional(uuids),
      tagIds: optional(uuids),
      element: toolElement,
      screenshotConfig: SCREENSHOT,
      disableElementId: optional(nullable(uuid)),
      disableElement: optional(
        nullable(object({ ...DISABLE_GROUP, id: optional(uuid) })),
      ),
      isAiRecommended: optional(bool),
      sourceId: uuid,
      ...TOOL_VERSION,
      applicationId: uuid,
      toolType: literal("VALIDATION"),
      publish: PUBLISH,
      ...AUDIT,
    }) ?? visibilityPair(item as Rec)
  );
}

/** `PopupVersionResponseSchema` (dap/popup/popup.schema.ts:18-23,46-58); the definition and translations are not mirrored inside. */
function popupItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    sourceId: uuid,
    name,
    definition: present,
    locales: listOf(
      object({ locale: str, translations: present, ...AUDIT_PARTIAL }),
    ),
    isTemplate: bool,
    templateName: nullable(str),
    ...AUDIT,
  });
}

/** `SmartCanvasPositionSchema` (shared/core/src/types/smart-canvas.ts:12-17). */
const CANVAS_POSITION: Record<string, Check> = {
  x: num,
  y: num,
  width: num,
  height: num,
};

/** `ImageConfigSchema` (smart-canvas.ts:19-25). */
const IMAGE_CONFIG = optional(
  object({
    pathName: str,
    croppedPathName: optional(str),
    crop: optional(object(CANVAS_POSITION)),
    scale: num,
    alt: str,
  }),
);

const CANVAS_BOX: Record<string, Check> = {
  imageConfig: IMAGE_CONFIG,
  width: num,
  height: num,
};

const INTERNAL_CTA = new Set(["DONE", "DISMISS", "LATER"]);
const NAVIGATION_CTA = new Set(["PREVIOUS", "NEXT"]);

/**
 * `SmartCanvasCTASchema` (smart-canvas.ts:33-80). Button style, alignment
 * and `displayAs` fall back, so any value passes; a launch CTA's `toolId`
 * is a plain UUID, unlike a launcher's.
 */
const canvasCta: Check = (v, f) => {
  if (!isRec(v)) {
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  }
  const type = v.actionType;
  if (typeof type === "string" && INTERNAL_CTA.has(type)) {
    return fields(v, { id: uuid, label: nonBlank }, f);
  }
  if (typeof type === "string" && NAVIGATION_CTA.has(type)) {
    return fields(v, { id: uuid }, f);
  }
  if (type !== "LAUNCH_CONTENT") {
    return {
      field: `${f}.actionType`,
      reason:
        type === undefined ? "missing" : "not a button action the player knows",
    };
  }
  const base = fields(v, { id: uuid, label: nonBlank }, f);
  if (base) return base;
  const launch = v.type;
  if (launch === "WORKFLOW_STEP") {
    return fields(v, { toolId: uuid, stepId: uuid }, f);
  }
  if (typeof launch === "string" && CONTENT_LAUNCH.has(launch)) {
    return fields(v, { toolId: uuid }, f);
  }
  if (launch === "CUSTOM_SCRIPT") return fields(v, { script: nonBlank }, f);
  return {
    field: `${f}.type`,
    reason:
      launch === undefined ? "missing" : "not content the player can launch",
  };
};

/** `SmartCanvasColumnSchema` / `SmartCanvasRowSchema` (smart-canvas.ts:82-98). */
const CANVAS_ROW = object({
  columns: listOf(
    object({
      contentHTML: str,
      ctas: object({ actions: listOf(canvasCta) }),
      ...CANVAS_BOX,
    }),
  ),
  ...CANVAS_BOX,
});

/** `SmartCanvasDescriptionSchema` (dap/announcement/announcement.schema.ts:22-27). */
const CANVAS = object({
  imageConfig: IMAGE_CONFIG,
  rows: listOf(CANVAS_ROW),
  ...CANVAS_POSITION,
});

const hhmm: Check = (v, f) =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
    ? undefined
    : { field: f, reason: v === undefined ? "missing" : "not HH:MM" };

/** The schedule range (announcement.schema.ts:53-89); `withEnd` false is the start-only form. */
function scheduleRange(v: unknown, f: string, withEnd: boolean) {
  if (!isRec(v)) {
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  }
  const timed = v.displayBetweenTimeEnabled;
  if (typeof timed !== "boolean") {
    return {
      field: `${f}.displayBetweenTimeEnabled`,
      reason: timed === undefined ? "missing" : "not true or false",
    };
  }
  return fields(
    v,
    {
      startDate: str,
      ...(withEnd ? { endDate: str } : {}),
      timeZone: str,
      ...(timed ? { fromTime: hhmm, toTime: hhmm } : {}),
    },
    f,
  );
}

const MONTH_OPTION: Record<string, Record<string, Check>> = {
  DATE: { date: num },
  WEEK: { day: num, week: num },
  FIRST_VISIT: {},
};

const repeatOption =
  (withMonth: boolean): Check =>
  (v, f) => {
    if (!isRec(v)) {
      return {
        field: f,
        reason: v === undefined ? "missing" : "not an object",
      };
    }
    const checks = MONTH_OPTION[v.type as string];
    if (!checks) {
      return {
        field: `${f}.type`,
        reason:
          v.type === undefined
            ? "missing"
            : "not a repeat option the player knows",
      };
    }
    return fields(
      v,
      withMonth && v.type !== "FIRST_VISIT"
        ? { ...checks, month: num }
        : checks,
      f,
    );
  };

const REPEAT_TYPE: Record<string, Record<string, Check>> = {
  DAILY: {},
  WEEKLY: { selectedWeekDays: listOf(num) },
  MONTHLY: { selectedRepeatOption: repeatOption(false) },
  YEARLY: { selectedRepeatOption: repeatOption(true) },
};

/**
 * `AnnouncementRecurrenceConfigSchema` (announcement.schema.ts:91-198): a
 * summary, then NONE, ONCE with a full range, or REPEAT whose range has an
 * end date only when it ends on a date.
 */
const recurrenceConfig: Check = (v, f) => {
  if (!isRec(v)) {
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  }
  const summary = str(v.summary, `${f}.summary`);
  if (summary) return summary;
  if (v.type === "NONE") return undefined;
  if (v.type === "ONCE") {
    return scheduleRange(v.scheduleRange, `${f}.scheduleRange`, true);
  }
  if (v.type !== "REPEAT") {
    return {
      field: `${f}.type`,
      reason: v.type === undefined ? "missing" : "not NONE, ONCE or REPEAT",
    };
  }
  const props = v.repeatProperties;
  const at = `${f}.repeatProperties`;
  if (!isRec(props)) {
    return {
      field: at,
      reason: props === undefined ? "missing" : "not an object",
    };
  }
  const repeat = REPEAT_TYPE[props.repeatType as string];
  if (!repeat) {
    return {
      field: `${at}.repeatType`,
      reason:
        props.repeatType === undefined
          ? "missing"
          : "not DAILY, WEEKLY, MONTHLY or YEARLY",
    };
  }
  const shape = fields(props, { repeatFrequency: num, ...repeat }, at);
  if (shape) return shape;
  if (props.endType === "DATE") {
    return scheduleRange(v.scheduleRange, `${f}.scheduleRange`, true);
  }
  if (props.endType === "OCCURRENCES") {
    return (
      num(props.occurrences, `${at}.occurrences`) ??
      scheduleRange(v.scheduleRange, `${f}.scheduleRange`, false)
    );
  }
  return {
    field: `${at}.endType`,
    reason: props.endType === undefined ? "missing" : "not DATE or OCCURRENCES",
  };
};

/** `AnnouncementResponseSchema` (announcement.schema.ts:200-245); a bad button or schedule drops the announcement in every language. */
function announcementItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      themeId: nullable(uuid),
      name,
      order: orderingRank,
      segmentIds: uuids,
      processIds: optional(uuids),
      isAiRecommended: bool,
      locales: listOf(
        object({
          contentHTML: optional(nullable(str)),
          contentJSON: CANVAS,
          locale: str,
          ...AUDIT_PARTIAL,
        }),
      ),
      tagIds: uuids,
      versionNumber: nullable(num),
      sourceId: uuid,
      recurrenceConfig,
      popupSourceId: optional(nullable(uuid)),
      position: optional(nullable(object({ x: num, y: num }))),
      publish: PUBLISH,
      toolType: literal("ANNOUNCEMENT"),
      applicationId: uuid,
      checkoutVersionId: nullable(uuid),
      checkoutVersionNumber: nullable(num),
      baseVersionNumber: optional(nullable(num)),
      ...AUDIT,
    }) ??
    visibilityPair(item as Rec) ??
    autoTriggerTrio(item as Rec)
  );
}

/** `commonSchemas.order` (dap/common.schema.ts:91): a number from 1 to 9999. */
const order: Check = (v, f) =>
  typeof v === "number" && v >= 1 && v <= 9999
    ? undefined
    : { field: f, reason: v === undefined ? "missing" : "outside 1 to 9999" };

const nonEmptyListOf =
  (check: Check): Check =>
  (v, f) =>
    listOf(check)(v, f) ??
    ((v as unknown[]).length === 0 ? { field: f, reason: "empty" } : undefined);

/** `ChecklistResponseSchema` (dap/checklist/checklist.schemas.ts:16-100); an item's `type` falls back to WORKFLOW. */
function checklistItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      sourceId: uuid,
      themeId: nullable(uuid),
      locales: nonEmptyListOf(
        object({ name, successMessage: str, locale: str, ...AUDIT_PARTIAL }),
      ),
      segmentIds: uuids,
      items: nonEmptyListOf(
        object({
          targetId: uuid,
          order,
          id: optional(uuid),
          ...AUDIT_PARTIAL,
        }),
      ),
      order: nullable(order),
      enableSuccessMessage: bool,
      popupSourceId: optional(nullable(uuid)),
      isAiRecommended: bool,
      tagIds: uuids,
      versionNumber: nullable(num),
      publish: PUBLISH,
      toolType: literal("CHECKLIST"),
      applicationId: uuid,
      checkoutVersionId: nullable(uuid),
      checkoutVersionNumber: nullable(num),
      baseVersionNumber: optional(nullable(num)),
      ...AUDIT,
    }) ??
    visibilityPair(item as Rec) ??
    autoTriggerTrio(item as Rec)
  );
}

/** `KnowledgeContentResponseSchema` (dap/knowledge-content/knowledge-content.schema.ts:32-56,159-172); `type` falls back to URL. */
function knowledgeContentItem(item: unknown): Fault | undefined {
  return (
    fields(item, {
      id: uuid,
      order: orderingRank,
      themeId: nullable(uuid),
      tagIds: uuids,
      segmentIds: uuids,
      locales: listOf(object({ name, locale: str, ...AUDIT_PARTIAL })),
      versionNumber: nullable(num),
      sourceId: uuid,
      contentURL: str,
      description: nullable(str),
      hideFromWidget: optional(bool),
      altText: nullable(str),
      isAiRecommended: optional(bool),
      publish: PUBLISH,
      toolType: literal("KNOWLEDGE_CONTENT"),
      applicationId: uuid,
      checkoutVersionId: nullable(uuid),
      checkoutVersionNumber: nullable(num),
      baseVersionNumber: optional(nullable(num)),
      ...AUDIT,
    }) ?? visibilityPair(item as Rec)
  );
}

/** `TagResponseSchema` (dap/tag/tag.schema.ts:6-13,26). */
function tagItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    locales: listOf(object({ name, locale: str, ...AUDIT_PARTIAL })),
    ...AUDIT,
  });
}

const textRecord: Check = (v, f) => {
  if (!isRec(v))
    return { field: f, reason: v === undefined ? "missing" : "not an object" };
  for (const [key, value] of Object.entries(v)) {
    const found = str(value, `${f}.${key}`);
    if (found) return found;
  }
  return undefined;
};

/** `LabelSchema` (dap/label/label.schema.ts:3-15). */
function labelItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: str,
    name: textRecord,
    locale: listOf(object({ code: str, name: str })),
    priority: nullable(num),
    workflows: listOf(str),
    knowledgeContents: listOf(str),
  });
}

const objectPresent: Check = (v, f) =>
  isRec(v)
    ? undefined
    : { field: f, reason: v === undefined ? "missing" : "not an object" };

/** `ThemeResponseSchema` (dap/theme/theme.schema.ts:224-255); the sections' inner fields are not mirrored. */
function themeItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    name,
    dialog: objectPresent,
    workflow: objectPresent,
    validation: objectPresent,
    tooltip: objectPresent,
    launcher: objectPresent,
    widget: objectPresent,
    palette: objectPresent,
    typography: objectPresent,
    button: objectPresent,
    customCSS: nullable(str),
    isSystem: optional(bool),
    ...AUDIT,
  });
}

/** `SmartCanvasTemplateResponseSchema` (dap/smart-canvas-template/smart-canvas-template.schema.ts:22-45; `ContentJSONSchema` common.schema.ts:45-51); `type` falls back. */
function smartCanvasTemplateItem(item: unknown): Fault | undefined {
  return fields(item, {
    id: uuid,
    name,
    isSystem: bool,
    contentHTML: str,
    contentCSS: str,
    contentJSON: object({
      assets: listOf(objectPresent),
      dataSources: listOf(objectPresent),
      pages: listOf(objectPresent),
      styles: listOf(objectPresent),
      symbols: listOf(objectPresent),
    }),
    ...AUDIT,
  });
}

/** `MostUsedContentSchema` (client/tool-items-schema/src/schemas/widget.schema.ts:15-18), parsed whole. */
function mostUsedContentFile(json: unknown): Fault | undefined {
  return fields(
    json,
    {
      workflows: optional(listOf(str)),
      knowledgeCenter: optional(listOf(str)),
    },
    "(file)",
  );
}

/** Files parsed item by item: an item that fails is dropped, the rest are kept. */
const PER_ITEM: Record<string, (item: unknown) => Fault | undefined> = {
  "workflow.json": workflowItem,
  "segment.json": segmentItem,
  "rule.json": ruleItem,
  "application-locales.json": applicationLocaleItem,
  "tooltip.json": tooltipItem,
  "launcher.json": launcherItem,
  "validation.json": validationItem,
  "validation-disable-element.json": disableGroupItem,
  "popup.json": popupItem,
  "announcement.json": announcementItem,
  "checklist.json": checklistItem,
  "knowledge-content.json": knowledgeContentItem,
  "tag.json": tagItem,
  "labels.json": labelItem,
  "theme.json": themeItem,
  "smart-canvas-template.json": smartCanvasTemplateItem,
};

/** Files parsed whole: any fault and the player uses the empty default. */
const WHOLE: Record<string, (json: unknown) => Fault | undefined> = {
  "app-urls.json": appUrlsFile,
  "app-data.json": appDataFile,
  "content-config.json": contentConfigFile,
  "most-used-content.json": mostUsedContentFile,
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
