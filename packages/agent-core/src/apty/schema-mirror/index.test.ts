import { describe, expect, it } from "vitest";
import { mirrorFile } from "./index.js";

const U = (n: number) =>
  `0${n.toString(16).padStart(7, "0")}-0000-7000-8000-000000000000`;
const AUDIT = {
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
  createdBy: "author",
  updatedBy: "author",
};

const workflow = (extra: Record<string, unknown> = {}) => ({
  id: U(1),
  sourceId: U(2),
  themeId: null,
  enableAutoPilot: false,
  autoPilotDelay: null,
  enablePreviousButton: true,
  order: 1,
  enableVoiceOver: false,
  contentRunExpiryTime: null,
  segmentIds: [],
  tagIds: [],
  processIds: [],
  hideFromWidget: false,
  locales: [{ locale: "en", name: "Create a lead" }],
  isAiRecommended: false,
  enableSuccess: false,
  popupSourceId: null,
  enableFeedback: false,
  versionNumber: 1,
  baseVersionNumber: null,
  visibilityRuleId: null,
  visibilityRuleAction: null,
  autoTriggerRuleId: null,
  autoTriggerFrequency: null,
  autoTriggerDelay: null,
  ...AUDIT,
  ...extra,
});

const step = (extra: Record<string, unknown> = {}) => ({
  id: U(10),
  sourceId: U(11),
  stepType: "FLOATING",
  order: 0,
  enableEntryPoint: false,
  focusLock: false,
  locales: [{ locale: "en", name: "Start", contentHTML: "<p>Click New</p>" }],
  workflowId: U(1),
  scrollToElement: true,
  autoPosition: true,
  showWhenOutsideViewPort: false,
  enableOptional: false,
  optionalTimeOut: null,
  distance: 0,
  position: 0,
  highlightType: "NONE",
  highlightColor: "COLOR_1",
  advanceOn: ["CLICK_NEXT"],
  entryPointRuleId: null,
  toolPosition: "CENTER",
  ctas: [],
  screenshotConfig: null,
  ...AUDIT,
  ...extra,
});

const dropOf = (json: unknown[]) =>
  mirrorFile("5.x", "workflow.json", json)?.dropped[0];
const stepsRejected = (steps: unknown) =>
  mirrorFile("5.x", "workflow-x.json", steps)?.wholeFileRejected;

describe("the 5.x workflow.json mirror: one item dropped, the rest kept", () => {
  it("keeps a valid workflow", () => {
    expect(mirrorFile("5.x", "workflow.json", [workflow()])).toEqual({
      dropped: [],
    });
  });

  it.each([
    ["id", { id: "42" }, "not a UUID"],
    ["sourceId", { sourceId: "not-a-uuid" }, "not a UUID"],
    ["enableSuccess", { enableSuccess: undefined }, "missing"],
    ["hideFromWidget", { hideFromWidget: "no" }, "not true or false"],
    ["order", { order: 0 }, "outside 1 to 9999"],
    ["order", { order: 10_000 }, "outside 1 to 9999"],
    ["locales.0.name", { locales: [{ locale: "en", name: "  " }] }, "blank"],
    [
      "locales.0.successMessage",
      { locales: [{ locale: "en", successMessage: "<p> </p>" }] },
      "empty HTML",
    ],
    [
      "locales.0.feedbackMessage",
      { locales: [{ locale: "en", feedbackMessage: "<br>" }] },
      "empty HTML",
    ],
    ["themeId", { themeId: "default" }, "not a UUID"],
    ["popupSourceId", { popupSourceId: "layout-1" }, "not a UUID"],
    ["createdBy", { createdBy: undefined }, "missing"],
  ])("names %s", (field, extra, reason) => {
    expect(dropOf([workflow(), workflow(extra)])).toMatchObject({
      index: 1,
      field,
      reason,
    });
  });

  it("keeps a success message that is only an image", () => {
    expect(
      dropOf([
        workflow({
          locales: [{ locale: "en", successMessage: '<img src="x">' }],
        }),
      ]),
    ).toBeUndefined();
  });

  it("names a visibility pair with one half set, either way", () => {
    expect(
      dropOf([
        workflow({ visibilityRuleId: U(5), visibilityRuleAction: null }),
      ]),
    ).toMatchObject({
      field: "visibilityRuleAction",
      reason: expect.stringContaining("missing while visibilityRuleId is set"),
      id: U(1),
      name: "Create a lead",
    });
    expect(
      dropOf([
        workflow({ visibilityRuleId: undefined, visibilityRuleAction: "SHOW" }),
      ]),
    ).toMatchObject({
      field: "visibilityRuleAction",
      reason: expect.stringContaining("set without visibilityRuleId"),
    });
    expect(
      dropOf([
        workflow({ visibilityRuleId: U(5), visibilityRuleAction: "SHOW" }),
      ]),
    ).toBeUndefined();
    expect(
      dropOf([
        workflow({
          visibilityRuleId: undefined,
          visibilityRuleAction: undefined,
        }),
      ]),
    ).toBeUndefined();
  });

  it("names an auto-trigger trio that does not go together, and lets any frequency pass", () => {
    expect(
      dropOf([workflow({ autoTriggerRuleId: U(6), autoTriggerDelay: null })]),
    ).toMatchObject({ field: "autoTriggerDelay" });
    expect(dropOf([workflow({ autoTriggerFrequency: "ONCE" })])).toMatchObject({
      field: "autoTriggerFrequency",
      reason: expect.stringContaining("set without autoTriggerRuleId"),
    });
    expect(
      dropOf([
        workflow({
          autoTriggerRuleId: U(6),
          autoTriggerFrequency: "SOMETIMES",
          autoTriggerDelay: 0,
        }),
      ]),
    ).toBeUndefined();
  });

  it("names a bad stepsAutoTrigger item", () => {
    expect(
      dropOf([workflow({ stepsAutoTrigger: [{ id: "s", attachedRule: {} }] })]),
    ).toMatchObject({ field: "stepsAutoTrigger.0.attachedRule.id" });
  });

  it("drops nothing more when the file is not a list, but rejects it whole", () => {
    expect(mirrorFile("5.x", "workflow.json", { status: "x" })).toEqual({
      dropped: [],
      wholeFileRejected: { field: "(file)", reason: "not a list" },
    });
  });
});

describe("the 5.x step file mirror: one bad step and the file is []", () => {
  it("keeps valid steps of each type", () => {
    expect(
      stepsRejected([
        step(),
        step({
          stepType: "ATTACHED",
          order: 1,
          element: { id: U(20) },
          toolPosition: "TOP",
        }),
        step({
          stepType: "SPLIT",
          order: 2,
          splitStep: {
            endWorkflow: true,
            waitForSplit: 3,
            ruleId: U(7),
            stepId: "",
            flowId: "",
          },
        }),
      ]),
    ).toBeUndefined();
  });

  it.each([
    ["order", { order: -1 }, "below 0"],
    ["optionalTimeOut", { optionalTimeOut: 0 }, "below 1"],
    [
      "advanceOn",
      { advanceOn: [] },
      "empty (at least one option must be selected)",
    ],
    [
      "locales.0.contentHTML",
      { locales: [{ locale: "en", name: "Start", contentHTML: "<p></p>" }] },
      "empty HTML",
    ],
    ["screenshotConfig", { screenshotConfig: undefined }, "missing"],
    ["stepType", { stepType: "MODAL" }, "not ATTACHED, FLOATING or SPLIT"],
    [
      "splitStep.stepId",
      {
        stepType: "SPLIT",
        splitStep: { waitForSplit: 1, ruleId: U(7), stepId: "x", flowId: U(1) },
      },
      "not a UUID",
    ],
    [
      "splitStep.flowId",
      {
        stepType: "SPLIT",
        splitStep: {
          endWorkflow: true,
          waitForSplit: 1,
          ruleId: U(7),
          stepId: "",
          flowId: U(1),
        },
      },
      "not blank, though the split ends the workflow",
    ],
  ])("rejects the whole file for %s, naming the step", (field, extra, reason) => {
    expect(stepsRejected([step(), step(extra)])).toEqual({
      index: 1,
      field,
      reason,
    });
  });

  it("rejects a step file that is not a list", () => {
    expect(stepsRejected({ steps: [] })).toEqual({
      field: "(file)",
      reason: "not a list",
    });
  });
});

describe("the other 5.x files", () => {
  const segment = (extra: Record<string, unknown> = {}) => ({
    id: U(30),
    name: "Sales",
    description: null,
    isActive: true,
    ruleId: U(31),
    groupIds: [],
    tooltipIds: [],
    validationIds: [],
    checklistIds: [],
    workflowIds: [U(1)],
    announcementIds: [],
    launcherIds: [],
    knowledgeContentIds: [],
    ...AUDIT,
    ...extra,
  });

  it("drops a segment with no conditions or a bad workflow ID", () => {
    const outcome = mirrorFile("5.x", "segment.json", [
      segment(),
      segment({ ruleId: " " }),
      segment({ workflowIds: ["7"] }),
    ]);
    expect(outcome?.dropped).toMatchObject([
      {
        index: 1,
        field: "ruleId",
        reason: expect.stringContaining("blank"),
        name: "Sales",
      },
      { index: 2, field: "workflowIds.0", reason: "not a UUID" },
    ]);
  });

  it("drops a rule without its element pool, or with a definition the player cannot read", () => {
    const rule = {
      id: U(40),
      name: "On a lead page",
      definition: {
        type: "condition",
        operator: "contains",
        left: { kind: "var", source: "page", key: "path" },
        right: { kind: "literal", value: "/leads" },
      },
      summary: null,
      ruleContextPool: { elementPool: {} },
      ...AUDIT,
    };
    const unknownSource = {
      ...rule,
      definition: {
        ...rule.definition,
        left: { kind: "var", source: "storage", key: "role" },
      },
    };
    expect(
      mirrorFile("5.x", "rule.json", [
        rule,
        { ...rule, ruleContextPool: {} },
        unknownSource,
      ])?.dropped,
    ).toMatchObject([
      { index: 1, field: "ruleContextPool.elementPool" },
      {
        index: 2,
        field: "definition",
        reason: "not a rule the player can read",
      },
    ]);
  });

  it("rejects app-urls.json whole for one environment, since another app could then match", () => {
    const env = {
      id: U(50),
      order: 1,
      name: "Production",
      urls: ["https://crm.example.com/*"],
      enableUserProfile: false,
      userProfileURL: null,
      selfHostedDeploymentURL: null,
      clientVersion: null,
      enableWidget: true,
      visibilityRuleId: null,
      visibilityRuleAction: null,
    };
    expect(
      mirrorFile("5.x", "app-urls.json", [{ id: U(51), environments: [env] }]),
    ).toEqual({ dropped: [] });
    expect(
      mirrorFile("5.x", "app-urls.json", [
        {
          id: U(51),
          environments: [env, { ...env, urls: ["crm.example.com/*"] }],
        },
      ])?.wholeFileRejected,
    ).toEqual({ field: "(file).0.environments.1.urls.0", reason: "not a URL" });
  });

  it("rejects a content-config with an app tree that is not timestamps", () => {
    expect(
      mirrorFile("5.x", "content-config.json", {
        latest: 1,
        "app-x": { "app-data.json": 1, "env-y": { "workflow.json": 2 } },
      }),
    ).toEqual({ dropped: [] });
    expect(
      mirrorFile("5.x", "content-config.json", { "app-x": { "env-y": "2" } })
        ?.wholeFileRejected,
    ).toEqual({ field: "app-x.env-y", reason: "not a timestamp" });
  });

  it("rejects a user's file without its reminders", () => {
    expect(
      mirrorFile("5.x", "users/u-7.json", {
        favorites: {},
        toolsCompletionProgress: {},
      })?.wholeFileRejected,
    ).toEqual({ field: "reminders", reason: "missing" });
  });

  it("mirrors no file it has no rule for", () => {
    expect(mirrorFile("5.x", "announcement.json", [])).toBeUndefined();
  });
});

const element = (extra: Record<string, unknown> = {}) => ({
  identificationType: "CSS",
  pickedSelector: "",
  cssSelector: "#save",
  xPath: "",
  jquerySelector: "",
  customScript: "",
  iframesPath: [],
  shadowRootSelectors: [],
  elementDefinition: {
    tagName: "BUTTON",
    nodeType: 1,
    rect: { top: 0, left: 0, width: 10, height: 10 },
  },
  ...extra,
});

const tool = (toolType: string, extra: Record<string, unknown> = {}) => ({
  id: U(20),
  sourceId: U(21),
  name: "Save help",
  themeId: null,
  toolPosition: "RIGHT",
  autoPosition: true,
  distance: 0,
  position: 0,
  element: element(),
  segmentIds: [],
  tagIds: [],
  isAiRecommended: false,
  versionNumber: 1,
  checkoutVersionId: null,
  checkoutVersionNumber: null,
  screenshotConfig: {
    pixelRatio: 1,
    screenDimension: { screenWidth: 1280, screenHeight: 800 },
    elementRect: { top: 0, left: 0, width: 10, height: 10 },
  },
  publish: [{ environmentId: U(30), status: "PUBLISHED" }],
  toolType,
  applicationId: U(31),
  visibilityRuleId: null,
  visibilityRuleAction: null,
  ...AUDIT,
  ...extra,
});

const tooltip = (extra: Record<string, unknown> = {}) =>
  tool("TOOLTIP", {
    type: "ICON",
    locales: [{ locale: "en", contentHTML: "<p>Saves the lead</p>" }],
    enableAutoPilot: false,
    autoPilotDelay: null,
    autoTriggerRuleId: null,
    autoTriggerFrequency: null,
    autoTriggerDelay: null,
    ...extra,
  });

const launcher = (extra: Record<string, unknown> = {}) =>
  tool("LAUNCHER", {
    type: "BUTTON",
    locales: [{ locale: "en", buttonLabel: "Help" }],
    launcherAction: {
      launcherType: "WORKFLOW_STEP",
      toolId: U(1),
      stepId: U(10),
    },
    knowledgeContentId: null,
    workflowStepId: null,
    ...extra,
  });

const validation = (extra: Record<string, unknown> = {}) =>
  tool("VALIDATION", {
    showUntouchedIcon: false,
    isRequiredValidator: true,
    locales: [{ locale: "en", requiredValidatorMessage: "Required" }],
    ...extra,
  });

const group = (extra: Record<string, unknown> = {}) => ({
  id: U(40),
  name: "Submit buttons",
  elements: [element({ id: U(41) })],
  ...AUDIT,
  ...extra,
});

const dropIn = (file: string, item: unknown) =>
  mirrorFile("5.x", file, [item])?.dropped[0];

describe("the 5.x Phase 2 mirrors: tooltip, launcher, validation, disable group, popup", () => {
  it("keeps valid items of each file", () => {
    expect(dropIn("tooltip.json", tooltip())).toBeUndefined();
    expect(dropIn("launcher.json", launcher())).toBeUndefined();
    expect(dropIn("validation.json", validation())).toBeUndefined();
    expect(dropIn("validation-disable-element.json", group())).toBeUndefined();
  });

  it("T5-01: drops a tooltip with one blank locale, in every language", () => {
    const blank = tooltip({
      locales: [
        { locale: "en", contentHTML: "<p>Saves the lead</p>" },
        { locale: "de", contentHTML: "<p><br></p>" },
      ],
    });
    expect(dropIn("tooltip.json", blank)).toMatchObject({
      index: 0,
      field: "locales.1.contentHTML",
      reason: "empty HTML",
    });
  });

  it("lets an unknown tooltip type, position or element type pass, as the player falls back", () => {
    const odd = tooltip({
      type: "SPARKLE",
      toolPosition: "NOWHERE",
      element: element({ identificationType: "TELEPATHY" }),
    });
    expect(dropIn("tooltip.json", odd)).toBeUndefined();
  });

  it("drops a tool whose element, screenshot or publish entry is malformed", () => {
    expect(
      dropIn(
        "tooltip.json",
        tooltip({ element: element({ iframesPath: "x" }) }),
      ),
    ).toMatchObject({ field: "element.iframesPath", reason: "not a list" });
    expect(
      dropIn("launcher.json", launcher({ screenshotConfig: null })),
    ).toMatchObject({ field: "screenshotConfig", reason: "not an object" });
    expect(
      dropIn(
        "validation.json",
        validation({ publish: [{ status: "PUBLISHED" }] }),
      ),
    ).toMatchObject({ field: "publish.0.environmentId", reason: "missing" });
  });

  it("L5-06: drops a launcher whose action the player cannot read, and lets an unknown type pass", () => {
    expect(
      dropIn(
        "launcher.json",
        launcher({ launcherAction: { launcherType: "FAX", toolId: U(1) } }),
      ),
    ).toMatchObject({
      field: "launcherAction.launcherType",
      reason: "not a launcher action the player knows",
    });
    expect(
      dropIn(
        "launcher.json",
        launcher({
          launcherAction: {
            launcherType: "WORKFLOW_STEP",
            toolId: U(1),
            stepId: "",
          },
        }),
      ),
    ).toMatchObject({ field: "launcherAction.stepId", reason: "blank" });
    expect(
      dropIn(
        "launcher.json",
        launcher({
          launcherAction: { launcherType: "CUSTOM_SCRIPT", script: "  " },
        }),
      ),
    ).toMatchObject({ field: "launcherAction.script", reason: "blank" });
    expect(
      dropIn(
        "launcher.json",
        launcher({ launcherAction: { launcherType: "POPUP", toolId: U(50) } }),
      ),
    ).toBeUndefined();
    expect(
      dropIn("launcher.json", launcher({ type: "CAROUSEL" })),
    ).toBeUndefined();
  });

  it("keeps a launcher with a long name, as the read schema takes any text", () => {
    expect(
      dropIn("launcher.json", launcher({ name: "x".repeat(300) })),
    ).toBeUndefined();
    expect(
      dropIn("tooltip.json", tooltip({ name: "x".repeat(300) })),
    ).toMatchObject({
      field: "name",
      reason: "longer than 255 characters",
    });
  });

  it("names a tooltip or launcher whose auto-trigger trio does not go together", () => {
    expect(
      dropIn(
        "tooltip.json",
        tooltip({ autoTriggerRuleId: U(60), autoTriggerDelay: null }),
      ),
    ).toMatchObject({ field: "autoTriggerDelay" });
  });

  it("drops a validation whose required flag is missing or a defaulted field is null", () => {
    const noRequired = validation();
    delete (noRequired as Record<string, unknown>).isRequiredValidator;
    expect(dropIn("validation.json", noRequired)).toMatchObject({
      field: "isRequiredValidator",
      reason: "missing",
    });
    expect(
      dropIn("validation.json", validation({ isRegexValidatorEnabled: null })),
    ).toMatchObject({
      field: "isRegexValidatorEnabled",
      reason: "not true or false",
    });
    expect(
      dropIn("validation.json", validation({ minLengthValidator: 2.5 })),
    ).toMatchObject({
      field: "minLengthValidator",
      reason: "not a whole number",
    });
    expect(
      dropIn(
        "validation.json",
        validation({ isRequiredValidator: null, locales: undefined }),
      ),
    ).toBeUndefined();
  });

  it("drops a validation whose inline disable group has no elements", () => {
    expect(
      dropIn(
        "validation.json",
        validation({ disableElement: group({ elements: [] }) }),
      ),
    ).toMatchObject({
      field: "disableElement.elements",
      reason: "empty (at least one element is required)",
    });
    expect(
      dropIn(
        "validation.json",
        validation({ disableElementId: U(40), disableElement: null }),
      ),
    ).toBeUndefined();
  });

  it("drops a disable group with a blank name or an element without its ID", () => {
    expect(
      dropIn("validation-disable-element.json", group({ name: "  " })),
    ).toMatchObject({
      field: "name",
      reason: "blank",
    });
    expect(
      dropIn(
        "validation-disable-element.json",
        group({ elements: [element()] }),
      ),
    ).toMatchObject({ field: "elements.0.id", reason: "missing" });
  });

  it("drops a popup without its definition, and keeps one with it", () => {
    const popup = (extra: Record<string, unknown> = {}) => ({
      id: U(70),
      sourceId: U(50),
      name: "Welcome",
      definition: { blocks: [] },
      locales: [{ locale: "en", translations: {} }],
      isTemplate: false,
      templateName: null,
      ...AUDIT,
      ...extra,
    });
    expect(dropIn("popup.json", popup())).toBeUndefined();
    expect(
      dropIn("popup.json", popup({ definition: undefined })),
    ).toMatchObject({
      field: "definition",
      reason: "missing",
    });
  });
});

describe("the 4.x mirror: only the faults that change what the player does", () => {
  it("hides a flow with no name in the SE's locale", () => {
    const flows = [
      { id: 7, name: { "1": "Create a lead" } },
      { id: 8, name: { "2": "Lead anlegen" } },
    ];
    expect(
      mirrorFile("4.x", "flow.json", flows, { locale: "1" })?.dropped,
    ).toEqual([
      {
        index: 1,
        id: "8",
        field: "name.1",
        reason:
          "no name in this locale, so the flow is hidden and cannot be played",
      },
    ]);
    expect(mirrorFile("4.x", "flow.json", flows)?.dropped).toEqual([]);
  });

  it("rejects an empty or non-list steps file", () => {
    expect(mirrorFile("4.x", "flow-7.json", [])?.wholeFileRejected).toEqual({
      field: "(file)",
      reason: "no steps",
    });
    expect(mirrorFile("4.x", "flow-7.json", {})?.wholeFileRejected).toEqual({
      field: "(file)",
      reason: "not a list",
    });
    expect(mirrorFile("4.x", "flow-7.json", [{ id: 1 }])).toEqual({
      dropped: [],
    });
  });

  it("rejects a non-list tooltip or validation file, and hides a tooltip with no hover message", () => {
    expect(mirrorFile("4.x", "tooltip.json", {})?.wholeFileRejected).toEqual({
      field: "(file)",
      reason: "not a list",
    });
    expect(mirrorFile("4.x", "validation.json", {})?.wholeFileRejected).toEqual(
      {
        field: "(file)",
        reason: "not a list",
      },
    );
    expect(
      mirrorFile("4.x", "tooltip.json", [
        { id: 3, hoverMessage: { "1": "Saves the lead" } },
        { id: 4, hoverMessage: "" },
      ])?.dropped,
    ).toEqual([
      {
        index: 1,
        id: "4",
        field: "hoverMessage",
        reason: "empty, so the tooltip's indicator never shows",
      },
    ]);
  });

  it("hides a launcher checkLocaleId fails, with no fallback to another locale", () => {
    const launchers = [
      { id: 5, hoverMessage: { "1": "Help" } },
      { id: 6, hoverMessage: { "2": "Hilfe" } },
      { id: 7, hoverMessage: "Help", localeId: 2 },
      { id: 8, hoverMessage: null, showButton: true },
    ];
    expect(
      mirrorFile("4.x", "launcher.json", launchers, {
        locale: "1",
      })?.dropped.map((d) => [d.id, d.field]),
    ).toEqual([
      ["6", "hoverMessage.1"],
      ["7", "localeId"],
      ["8", "hoverMessage"],
    ]);
    expect(
      mirrorFile("4.x", "launcher.json", launchers)?.dropped.map((d) => d.id),
    ).toEqual(["8"]);
  });

  it("says app-data.json without customConfig runs on defaults", () => {
    expect(
      mirrorFile("4.x", "app-data.json", { config: {} })?.defaulted,
    ).toEqual({
      field: "config.customConfig",
      reason: "missing, so every custom setting is at its default",
    });
    expect(
      mirrorFile("4.x", "app-data.json", { config: { customConfig: {} } })
        ?.defaulted,
    ).toBeUndefined();
  });
});
