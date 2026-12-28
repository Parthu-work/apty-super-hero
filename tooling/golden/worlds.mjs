import { PLAYER_STRINGS } from "./player-strings.mjs";

/**
 * Two synthetic tenants, one per Apty version, in which every item shows as
 * it should. A golden case changes one thing and asks why. Nothing here is
 * a customer's: every name, id and host is made up.
 */
const DAY = 86_400_000;
const day = (offset) =>
  new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
export const LAST_WEEK = day(-7);
export const LAST_MONTH = day(-30);
export const NEXT_MONTH = day(30);

const role = (value) => [
  [
    {
      type: "string",
      key: "role",
      value: [value],
      relation: "equals",
      category: "user",
    },
  ],
];

const element4x = {
  formId: 11,
  elementIdentificationType: 3,
  CSS: "#field",
  attachedRule: null,
  scheduleEnabled: false,
};

export function world4x() {
  return {
    version: "4.x",
    pageUrl: "https://crm.example.com/leads",
    envId: "1",
    page4x: {},
    files: {
      "app-urls.json": [
        {
          id: 301,
          name: "Golden CRM",
          environments: {
            1: { name: "Production", url: "https://crm.example.com/*" },
          },
        },
      ],
      "app-data.json": {
        id: 301,
        name: "Golden CRM",
        config: { customConfig: {} },
        locales: [{ id: 1, code: "en", name: "English", isDefault: true }],
        environments: {
          1: {
            name: "Production",
            url: "https://crm.example.com/*",
            enablePlayer: true,
            widgetConfig: {
              display: "All",
              selectedSegments: [],
              enabledForOtherUser: false,
            },
          },
        },
      },
      "feature-flag.json": {
        regExpUrl: { key: "RegExpURL", status: false },
        publishingSystem: { key: "PublishingSystem", status: true },
        segmentOnTool: { key: "SegmentOnTool", status: true },
      },
      "themes.json": {
        themes: [theme4x(71, "Golden", { isDefault: true })],
        defaultStyle: "",
      },
      "form.json": [
        {
          id: 11,
          name: "Lead page",
          frameIdentificationType: 3,
          URI: "/leads",
          formIdentification: [],
        },
      ],
      "segments.json": [
        { id: 4219, name: "Sales team", conditions: role("sales") },
      ],
      "rules.json": [],
      "flow.json": [
        { id: 1001, name: { 1: "Create a lead" }, hideInWidget: false },
        { id: 1002, name: { 1: "Create a lead report" }, hideInWidget: false },
      ],
      "flow-1001.json": [
        {
          id: 1,
          title: "Open the form",
          stepType: "Attached",
          formId: 11,
          elementIdentificationType: 3,
          CSS: "#new",
        },
        {
          id: 2,
          title: "Save it",
          stepType: "Attached",
          formId: 11,
          elementIdentificationType: 3,
          CSS: "#save",
        },
      ],
      "tooltip.json": [
        {
          ...element4x,
          id: 5101,
          name: "Owner help",
          type: 1,
          hoverMessage: { 1: "<p>Help</p>" },
          tooltipAppearance: "Icon",
        },
      ],
      "launcher.json": [
        {
          ...element4x,
          id: 5201,
          name: "Start the tour",
          type: 0,
          launcherType: 0,
          flowId: 1001,
          stepId: 1,
          showButton: true,
          buttonLabelMessage: "Start",
          hoverMessage: { 1: "<p>Start</p>" },
        },
      ],
      "validation.json": [
        {
          ...element4x,
          id: 5301,
          name: "Email check",
          triggers: [],
          validators: [
            { id: 1, type: 0, errorMessage: { 1: "Enter an email." } },
          ],
        },
      ],
      "announcement.json": [
        {
          id: 7001,
          name: "Quarter close",
          priority: 2,
          formId: 11,
          isAlert: false,
          conditions: [],
          properties: { 1: { title: "Quarter close" } },
        },
      ],
      "knowledge-content.json": [],
      "onboarding.json": [],
    },
  };
}

export const id = (kind, n) =>
  `0${kind}000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
export const SEGMENT = id("5", 1);
export const RULE = id("1", 1);
const ENV = id("e", 1);
const APP = id("a", 1);
export const APP_ID = APP;

const stamp = {
  createdAt: "2026-09-01T10:00:00.000Z",
  updatedAt: "2026-09-15T10:00:00.000Z",
  createdBy: "Author",
  updatedBy: "Author",
};
const element5x = (n, cssSelector) => ({
  identificationType: "CSS",
  pickedSelector: "",
  cssSelector,
  xPath: "",
  jquerySelector: "",
  customScript: "",
  iframesPath: [],
  shadowRootSelectors: [],
  elementDefinition: {
    tagName: "INPUT",
    nodeType: 1,
    rect: { top: 40, left: 40, width: 120, height: 32 },
  },
  id: id("d", n),
});
const SCREENSHOT = {
  pixelRatio: 1,
  screenDimension: { screenWidth: 1280, screenHeight: 720 },
  elementRect: { top: 40, left: 40, width: 120, height: 32 },
};
/** What the player's schema requires of every tool: without one of these it drops the item. */
const tool = (n, name, toolType, extra = {}) => ({
  ...stamp,
  toolType,
  applicationId: APP,
  themeId: null,
  order: null,
  publish: [],
  checkoutVersionId: null,
  checkoutVersionNumber: null,
  id: id("9", n),
  sourceId: id("f", n),
  segmentIds: [],
  tagIds: [],
  processIds: [],
  visibilityRuleId: null,
  visibilityRuleAction: null,
  versionNumber: 1,
  isAiRecommended: false,
  name,
  locales: [{ locale: "en", contentHTML: "<p>Help</p>" }],
  ...extra,
});
const workflow5x = (n, name) => ({
  ...stamp,
  sourceId: id("c", n),
  id: id("b", n),
  themeId: null,
  enableAutoPilot: false,
  autoPilotDelay: 0,
  enablePreviousButton: false,
  order: null,
  enableVoiceOver: false,
  contentRunExpiryTime: null,
  segmentIds: [],
  tagIds: [],
  processIds: [],
  hideFromWidget: false,
  locales: [
    {
      locale: "en",
      name,
      description: "",
      successMessage: "<p>Done</p>",
      feedbackMessage: "<p>Useful?</p>",
    },
  ],
  isAiRecommended: false,
  enableSuccess: true,
  popupSourceId: null,
  enableFeedback: false,
  versionNumber: 1,
  visibilityRuleId: null,
  visibilityRuleAction: null,
  autoTriggerRuleId: null,
  autoTriggerFrequency: null,
  autoTriggerDelay: null,
  stepsAutoTrigger: [],
  baseVersionNumber: 1,
});
const step5x = (n, order, cssSelector) => ({
  ...stamp,
  id: id("2", n),
  sourceId: id("3", n),
  stepType: "ATTACHED",
  order,
  enableEntryPoint: false,
  focusLock: false,
  locales: [
    {
      locale: "en",
      name: `Step ${order}`,
      contentHTML: "<p>Do this</p>",
      contentJSON: null,
      additionalDescription: "",
    },
  ],
  workflowId: id("c", 1),
  scrollToElement: true,
  autoPosition: true,
  showWhenOutsideViewPort: false,
  enableOptional: false,
  optionalTimeOut: null,
  distance: 8,
  position: 0,
  highlightType: "HIGHLIGHT_ELEMENT",
  highlightColor: "COLOR_1",
  advanceOn: ["CLICK_ELEMENT"],
  entryPointRuleId: null,
  element: element5x(n, cssSelector),
  toolPosition: "BOTTOM",
  ctas: [],
  screenshotConfig: null,
  visibilityRuleId: null,
  visibilityRuleAction: null,
  autoTriggerRuleId: null,
  autoTriggerFrequency: null,
  autoTriggerDelay: null,
});

export const STEPS_FILE = `workflow-${id("c", 1)}.json`;

const environment = () => ({
  id: ENV,
  order: 1,
  name: "Production",
  urls: ["https://crm.example.com/"],
  enableUserProfile: false,
  userProfileURL: null,
  selfHostedDeploymentURL: null,
  clientVersion: null,
  enableWidget: true,
  visibilityRuleId: null,
  visibilityRuleAction: null,
});

/** A rule on `localStorage.role`, which the world's `storage` answers. */
export const roleRule = (value, operator = "eq") => ({
  ...stamp,
  name: "Sales users",
  definition: {
    type: "group",
    operator: "AND",
    children: [
      {
        type: "condition",
        operator,
        left: { kind: "var", source: "localStorage", key: "role" },
        right: { kind: "literal", value },
      },
    ],
  },
  summary: "The user is in sales.",
  id: RULE,
  ruleContextPool: { elementPool: {} },
});

/** A segment that lists the item under `field`. */
export const segment5x = (field, sourceId, change = {}) => ({
  ...stamp,
  name: "Sales team",
  description: null,
  isActive: true,
  ruleId: RULE,
  groupIds: [],
  tooltipIds: [],
  validationIds: [],
  checklistIds: [],
  workflowIds: [],
  announcementIds: [],
  launcherIds: [],
  knowledgeContentIds: [],
  id: SEGMENT,
  [field]: [sourceId],
  ...change,
});

export function world5x() {
  return {
    version: "5.x",
    pageUrl: "https://crm.example.com/leads",
    envId: `env-${ENV}`,
    playerRelease: "5.2.5",
    storage: { role: "sales" },
    page5x: {},
    files: {
      "app-urls.json": [{ id: APP, environments: [environment()] }],
      "app-data.json": {
        ...stamp,
        id: APP,
        name: "Golden CRM",
        code: "GENERIC",
        applicationLaunchURL: "https://crm.example.com/",
        environments: [
          {
            ...environment(),
            widgetDisplayConfig: { display: "All", selectedSegments: [] },
          },
        ],
        config: {
          widgetConfig: {
            ssoConfig: null,
            baseTag: "body",
            display: "All",
            selectedSegments: [],
            enabledForOtherUser: false,
            restrictionPatterns: [],
          },
        },
        logoUrl: null,
        crossOriginURLs: null,
        extensionManifestURLs: null,
        processGroups: [],
        baselineJourneys: [],
        defaultThemeId: id("7", 1),
      },
      "segment.json": [],
      "rule.json": [roleRule("sales")],
      "workflow.json": [
        workflow5x(1, "Create a lead"),
        workflow5x(2, "Create a lead report"),
      ],
      [STEPS_FILE]: [step5x(1, 1, "#new"), step5x(2, 2, "#save")],
      "tooltip.json": [
        {
          ...tool(1, "Owner help", "TOOLTIP"),
          screenshotConfig: SCREENSHOT,
          type: "ICON",
          autoPosition: true,
          distance: 8,
          position: 0,
          enableAutoPilot: false,
          autoPilotDelay: null,
          element: element5x(11, "#owner"),
        },
      ],
      "launcher.json": [
        {
          ...tool(2, "Start the tour", "LAUNCHER"),
          screenshotConfig: SCREENSHOT,
          type: "ICON",
          launcherAction: {
            launcherType: "WORKFLOW_STEP",
            toolId: id("c", 1),
            stepId: id("3", 1),
          },
          knowledgeContentId: null,
          workflowStepId: null,
          autoPosition: true,
          distance: 8,
          position: 0,
          element: element5x(12, "#start"),
        },
      ],
      "validation.json": [
        {
          ...tool(3, "Email check", "VALIDATION"),
          screenshotConfig: SCREENSHOT,
          locales: [
            {
              locale: "en",
              contentHTML: "<p>Help</p>",
              requiredValidatorMessage: "Enter an email",
              regexValidatorMessage: "Enter a valid email",
            },
          ],
          autoPosition: true,
          distance: 8,
          position: 0,
          showUntouchedIcon: false,
          isRequiredValidator: true,
          isLengthValidatorEnabled: false,
          minLengthValidator: null,
          maxLengthValidator: null,
          isRegexValidatorEnabled: true,
          regexValidator: "^[^@\\s]+@[^@\\s]+$",
          isCustomScriptValidatorEnabled: false,
          customScriptValidator: null,
          disableElementId: null,
          element: element5x(13, "#email"),
        },
      ],
      "announcement.json": [
        tool(4, "Quarter close", "ANNOUNCEMENT", {
          popupSourceId: null,
          recurrenceConfig: { summary: "", type: "NONE" },
          locales: [
            {
              locale: "en",
              name: "Quarter close",
              contentHTML: "<p>Help</p>",
              contentJSON: { rows: [], x: 0, y: 0, width: 0, height: 0 },
            },
          ],
        }),
      ],
      "checklist.json": [
        {
          ...tool(5, undefined, "CHECKLIST"),
          enableSuccessMessage: false,
          locales: [
            { locale: "en", name: "Getting started", successMessage: "" },
          ],
          items: [{ targetId: id("c", 1), type: "WORKFLOW", order: 1 }],
        },
      ],
      "knowledge-content.json": [
        {
          ...tool(6, undefined, "KNOWLEDGE_CONTENT"),
          contentURL: "",
          description: null,
          altText: null,
          locales: [{ locale: "en", name: "Sales playbook" }],
          hideFromWidget: false,
          type: "LINK",
        },
      ],
      "locales/en.json": structuredClone(PLAYER_STRINGS),
      "themes/default-themes.json": [
        theme5x(9, "Apty Light", { id: APTY_LIGHT, isSystem: true }),
      ],
      "theme.json": [
        {
          ...stamp,
          id: id("7", 1),
          name: "Default",
          ...themeLook,
        },
      ],
      "application-locales.json": [
        {
          ...stamp,
          id: id("8", 1),
          name: "English",
          localeCode: "en",
          resources: {},
          isRTL: false,
          enabled: true,
          isDefault: true,
        },
      ],
    },
  };
}

/** A theme's sections, as the ones the checks read are published. */
export const themeLook = {
  mode: "LIGHT",
  isSystem: false,
  ...Object.fromEntries(
    ["workflow", "validation", "tooltip", "launcher", "widget", "button"].map(
      (part) => [part, {}],
    ),
  ),
  dialog: { backgroundColor: "#FFFFFF" },
  palette: { primary: "#0B5FFF", secondary: "#0B5FFF" },
  typography: {
    fontFamily: "Inter",
    textPrimaryColor: "#1A1A1A",
    textSecondaryColor: "#555555",
  },
  customCSS: null,
};
/** The theme a migration, and a new application, start on; it is in default-themes.json. */
export const APTY_LIGHT = "019c90db-c1e8-718d-b98c-7da5f77ac837";
export const theme5x = (n, name, extra = {}) => ({
  ...stamp,
  ...themeLook,
  id: id("7", n),
  name,
  ...extra,
});
export const theme4x = (n, name, extra = {}) => ({
  id: n,
  name,
  isDefault: false,
  isOTB: false,
  style: "",
  customCSS: "",
  options: {
    buttons: { primary: { fillColor: "#0B5FFF", fontColor: "#FFFFFF" } },
    dialogs: { dialogShape: { fillColor: "#FFFFFF" } },
    typography: { body: { fontColor: "#1A1A1A", fontFamily: "Inter" } },
    tooltip: { icon: { iconType: "Help" } },
    launcher: { icon: { iconType: "Help" } },
  },
  ...extra,
});
export const itemId = (n) => id("f", n);
export const workflowId = (n) => id("c", n);
