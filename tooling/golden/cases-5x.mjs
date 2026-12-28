import { MISSING } from "./engine.mjs";
import {
  APP_ID,
  itemId,
  RULE,
  roleRule,
  SEGMENT,
  STEPS_FILE,
  segment5x,
  workflowId,
} from "./worlds.mjs";

const V = "5.x";
const BROKEN_RULE = "01000000-0000-7000-8000-000000000002";
const item = (world, file, index = 0) => world.files[file][index];
const env = (world) => world.files["app-urls.json"][0].environments[0];
const dataEnv = (world) => world.files["app-data.json"].environments[0];

const LEAD = "Create a lead";
const NOT_LISTED = [
  `workflow '${LEAD}' is not in the widget`,
  `the workflow "${LEAD}" is missing from the widget list`,
];
const NOT_STARTING = [
  `workflow '${LEAD}' doesn't start automatically`,
  `the '${LEAD}' workflow is not auto triggering`,
];
const NOT_OPENING = [
  `the '${LEAD}' workflow doesn't open when I click it`,
  `clicking the workflow "${LEAD}" does nothing`,
];
const STEP_STUCK = [
  `workflow '${LEAD}' step 1 is stuck`,
  `step 1 of the workflow "${LEAD}" says step broken`,
];
const TOOLTIP = [
  "tooltip 'Owner help' isn't showing",
  'the "Owner help" tooltip is not visible on the page',
];
const LAUNCHER = [
  "the 'Start the tour' launcher is not visible",
  'launcher "Start the tour" isn\'t showing',
];
const VALIDATION = [
  "the 'Email check' validation is not firing",
  'validation "Email check" does not work on the form',
];
const ANNOUNCEMENT = [
  "the announcement 'Quarter close' isn't showing",
  'users don\'t see the "Quarter close" announcement',
];
const CHECKLIST = [
  "the 'Getting started' checklist isn't showing",
  'checklist "Getting started" is missing for new users',
];
const CONTENT = [
  "knowledge content 'Sales playbook' isn't showing",
  'the "Sales playbook" knowledge content is not visible',
];
const WIDGET = [
  "the Apty widget is not appearing",
  "why is the widget not showing on this page?",
];
const CONSOLE = [
  "any errors in the console?",
  "check the Apty logs for errors",
];
const DAPTY = [
  "Ask Dapty is not answering",
  "why did Ask Dapty give an error instead of an answer?",
];

/** The fixed text ai-service answers with when it fails; spelled out here so a change to the Agent's copy is caught. */
const ASK_DAPTY_ERROR_REPLY =
  "Sorry, I was unable to generate a response. Please try again.";

const chat = (over = {}) => ({
  source: "page",
  kind: "chat",
  url: `https://api.app.apty.ai/ai-service/api/v1/ai/t-1/widget/chat?applicationId=${APP_ID}`,
  method: "POST",
  status: 200,
  requestBody: JSON.stringify({
    message: "How do I add a lead?",
    context: [],
    envId: "e",
    applicationType: "GENERIC",
  }),
  timestamp: 1,
  ...over,
});

const visible = "content-not-visible";
const issue = (ruleId, route = visible, more = {}) => ({
  route,
  ruleId,
  status: "issue",
  ...more,
});
const candidate = (ruleId, route = visible, more = {}) => ({
  route,
  ruleId,
  status: "candidate",
  ...more,
});
const shows = (ruleId, status, route = visible, more = {}) => ({
  route,
  ruleId,
  status,
  ...more,
});

const PLAYER_HERE = {
  widgetHosts: 1,
  windowScript: true,
  injected: false,
  resourceBufferFull: false,
};
/** The page's 5.x Injected player, and its policy. */
const injectedWith =
  (policy, page = {}) =>
  (world) => {
    env(world).clientVersion = "5.2.5";
    world.presence = { ...PLAYER_HERE, windowScript: false, injected: true };
    world.page5x = {
      mode: "injected",
      url: "https://crm.example.com/leads/new",
      csp: { policies: [policy], headerRead: true },
      injectedUrls: {
        contentURL: "https://content.example.com",
        tenantId: "tenant-1",
        widgetScript: "https://content.example.com/player/widget-script.js",
      },
      ...page,
    };
  };

const enableLog = (message) => (world) => {
  world.client = {
    logs: [{ level: "error", message, timestamp: 1 }],
    calls: [],
  };
};

export const CASES_5X = [
  {
    id: "5x-hidden-item",
    family: "Workflow list",
    wordings: NOT_LISTED,
    world: (w) => {
      item(w, "workflow.json").hideFromWidget = true;
    },
    expect: issue("CNV-03"),
  },
  {
    id: "5x-not-published",
    family: "Workflow list",
    wordings: [
      "workflow 'Close the year' is not in the widget",
      'the workflow "Close the year" is missing from the widget list',
    ],
    expect: issue("CNV-02"),
  },
  {
    id: "5x-segment-off",
    family: "Audience",
    wordings: NOT_LISTED,
    world: (w) => {
      item(w, "workflow.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [
        segment5x("workflowIds", workflowId(1), { isActive: false }),
      ];
    },
    expect: issue("CNV-07"),
  },
  {
    id: "5x-segment-rule-missing",
    family: "Audience",
    wordings: NOT_LISTED,
    world: (w) => {
      item(w, "workflow.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [segment5x("workflowIds", workflowId(1))];
      w.files["rule.json"] = [];
    },
    expect: issue("CNV-08"),
  },
  {
    id: "5x-user-not-in-segment",
    family: "Audience",
    wordings: NOT_LISTED,
    world: (w) => {
      item(w, "workflow.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [segment5x("workflowIds", workflowId(1))];
      w.storage = { role: "support" };
    },
    expect: issue("CNV-09"),
  },
  {
    id: "5x-visibility-rule-false",
    family: "Audience",
    wordings: NOT_LISTED,
    world: (w) => {
      Object.assign(item(w, "workflow.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      w.storage = { role: "support" };
    },
    expect: issue("CNV-12"),
  },
  {
    id: "5x-name-only-in-english",
    family: "Language",
    trap: "CNV-13: the player falls back to English",
    wordings: [
      `workflow '${LEAD}' is not in the widget for French users`,
      `the workflow "${LEAD}" is missing from the widget in French`,
    ],
    expect: shows("CNV-13", "info"),
    pageIds: ["1496678461"],
  },
  {
    id: "5x-no-name-in-language-nor-english",
    family: "Language",
    trap: "CNV-13: neither the user's language nor English",
    wordings: [
      `workflow '${LEAD}' is not in the widget for French users`,
      `the workflow "${LEAD}" is missing from the widget in French`,
    ],
    world: (w) => {
      item(w, "workflow.json").locales[0].locale = "he";
      item(w, "workflow.json").locales[0].name = LEAD;
    },
    expect: issue("CNV-13", visible, { also: ["LI5-01"] }),
    pageIds: ["1496678461"],
  },
  {
    id: "5x-no-auto-trigger",
    family: "Auto-start",
    wordings: NOT_STARTING,
    expect: issue("AT5-01"),
  },
  {
    id: "5x-auto-trigger-rule-false",
    family: "Auto-start",
    wordings: NOT_STARTING,
    world: (w) => {
      item(w, "workflow.json").stepsAutoTrigger = [
        {
          id: w.files[STEPS_FILE][0].id,
          stepType: "ATTACHED",
          attachedRule: {
            id: RULE,
            ruleAction: {
              type: "AUTO_TRIGGER",
              toolDetails: {
                toolType: "WORKFLOW",
                toolId: workflowId(1),
                stepId: w.files[STEPS_FILE][0].sourceId,
              },
              metaData: {
                action: "AUTO_TRIGGER",
                frequency: "EVERY_TIME",
                delay: 0,
              },
            },
          },
        },
      ];
      w.storage = { role: "support" };
    },
    expect: issue("AT5-02"),
  },
  {
    id: "5x-click-blocked-by-visibility",
    family: "Launch",
    wordings: NOT_OPENING,
    world: (w) => {
      Object.assign(item(w, "workflow.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      w.storage = { role: "support" };
    },
    expect: issue("CNV-12", visible, { also: ["LC5-04"] }),
  },
  {
    id: "5x-start-step-not-here",
    family: "Launch",
    trap: "LC5-05: the workflow is played from another page",
    wordings: NOT_OPENING,
    world: (w) => {
      w.elements = { "#new": MISSING };
    },
    expect: issue("LC5-05", visible, { also: ["SEL-07"] }),
    pageIds: ["1496875009"],
  },
  {
    id: "5x-step-selector-stale",
    family: "Steps",
    wordings: STEP_STUCK,
    world: (w) => {
      w.elements = { "#new": MISSING };
    },
    expect: issue("SEL-07", "element-not-found", { also: ["LC5-05"] }),
    pageIds: ["1546059864", "1496842259"],
  },
  {
    id: "5x-step-selector-hidden",
    family: "Steps",
    wordings: STEP_STUCK,
    world: (w) => {
      w.elements = {
        "#new": {
          matchCount: 1,
          renderedCount: 0,
          chosen: { rendered: false, inViewport: false },
        },
      };
    },
    expect: issue("SEL-09", "element-not-found"),
  },
  {
    id: "5x-step-selector-invalid",
    family: "Steps",
    wordings: STEP_STUCK,
    world: (w) => {
      w.files[STEPS_FILE][0].element.cssSelector = "#new >> div[";
      w.elements = { "#new": { ...MISSING, invalid: true } };
    },
    expect: shows("SEL-03", "unknown", "element-not-found"),
  },
  {
    id: "5x-tooltip-hidden-segment",
    family: "Tooltip",
    wordings: TOOLTIP,
    world: (w) => {
      item(w, "tooltip.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [
        segment5x("tooltipIds", itemId(1), { isActive: false }),
      ];
    },
    expect: issue("CNV-07"),
  },
  {
    id: "5x-tooltip-element-gone",
    family: "Tooltip",
    wordings: TOOLTIP,
    world: (w) => {
      w.elements = { "#owner": MISSING };
    },
    expect: issue("TP5-T5-04", visible, { also: ["SEL-07"] }),
  },
  {
    id: "5x-launcher-target-gone",
    family: "Launcher",
    wordings: LAUNCHER,
    world: (w) => {
      item(w, "launcher.json").launcherAction.toolId = workflowId(99);
    },
    expect: issue("LN5-L5-02"),
  },
  {
    id: "5x-launcher-element-gone",
    family: "Launcher",
    wordings: LAUNCHER,
    world: (w) => {
      w.elements = { "#start": MISSING };
    },
    expect: issue("LN5-L5-05", visible, { also: ["SEL-07"] }),
  },
  {
    id: "5x-validation-no-validator",
    family: "Validation",
    wordings: VALIDATION,
    world: (w) => {
      Object.assign(item(w, "validation.json"), {
        isRequiredValidator: false,
        isRegexValidatorEnabled: false,
        regexValidator: null,
      });
    },
    expect: candidate("VD5-V5-08"),
  },
  {
    id: "5x-validation-element-gone",
    family: "Validation",
    wordings: VALIDATION,
    world: (w) => {
      w.elements = { "#email": MISSING };
    },
    expect: issue("VD5-V5-03", visible, { also: ["SEL-07"] }),
  },
  {
    id: "5x-validator-uses-4x-api",
    family: "Scripts",
    trap: "SCR-25: a 4.x scripting call in a 5.x validator",
    wordings: VALIDATION,
    world: (w) => {
      Object.assign(item(w, "validation.json"), {
        isCustomScriptValidatorEnabled: true,
        customScriptValidator:
          "return letzNavApi.getValue('#email').length > 3;",
      });
    },
    expect: issue("SCR-25", visible, { also: ["VD5-V5-07"] }),
    pageIds: ["1536491565", "1497006093", "1536426029"],
  },
  {
    id: "5x-validator-guards-4x-api",
    family: "Scripts",
    trap: "SCR-25: a guarded 4.x call is only a candidate",
    wordings: VALIDATION,
    world: (w) => {
      Object.assign(item(w, "validation.json"), {
        isCustomScriptValidatorEnabled: true,
        customScriptValidator:
          "if (window.letzNavApi) { return true; } return true;",
      });
    },
    expect: candidate("SCR-25"),
    pageIds: ["1536491565"],
  },
  {
    id: "5x-validator-uses-context",
    family: "Scripts",
    trap: "VD5-V5-07: 4.x passes context, 5.x does not",
    wordings: VALIDATION,
    world: (w) => {
      Object.assign(item(w, "validation.json"), {
        isCustomScriptValidatorEnabled: true,
        customScriptValidator: "return context.value.length > 3;",
      });
    },
    expect: issue("VD5-V5-07"),
    pageIds: ["1536491565"],
  },
  {
    id: "5x-invalid-regex-5.2.5",
    family: "Rules",
    trap: "invalid regex: isolated to its own rule from 5.2.5",
    wordings: NOT_LISTED,
    world: (w) => {
      const broken = { ...roleRule("(", "regex"), id: BROKEN_RULE };
      w.files["rule.json"] = [roleRule("sales"), broken];
      item(w, "workflow.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [segment5x("workflowIds", workflowId(1))];
    },
    expect: shows("CNV-09", "pass"),
  },
  {
    id: "5x-invalid-regex-5.2.4",
    family: "Rules",
    trap: "invalid regex: before 5.2.5 it can stop every rule",
    wordings: NOT_LISTED,
    world: (w) => {
      w.playerRelease = "5.2.4";
      const broken = { ...roleRule("(", "regex"), id: BROKEN_RULE };
      w.files["rule.json"] = [roleRule("sales"), broken];
      item(w, "workflow.json").segmentIds = [SEGMENT];
      w.files["segment.json"] = [segment5x("workflowIds", workflowId(1))];
    },
    expect: shows("CNV-09", "unknown"),
  },
  {
    id: "5x-announcement-ended",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      const box = { x: 0, y: 0, width: 0, height: 0 };
      item(w, "announcement.json").locales[0].contentJSON = {
        ...box,
        rows: [
          {
            ...box,
            columns: [
              {
                ...box,
                contentHTML: "<p>Help</p>",
                ctas: {
                  actions: [
                    { id: itemId(40), actionType: "DONE", label: "Done" },
                  ],
                },
              },
            ],
          },
        ],
      };
      w.user = {
        toolsCompletionProgress: {
          announcements: [
            {
              id: itemId(4),
              actionID: itemId(40),
              completionTime: "2026-10-01T10:00:00.000Z",
            },
          ],
        },
      };
    },
    expect: issue("AN5-A5-05"),
    pageIds: ["1496711204"],
  },
  {
    id: "5x-announcement-no-button-ends-it",
    family: "Announcement",
    wordings: [
      "the 'Quarter close' announcement keeps showing on every page load",
      'announcement "Quarter close" comes back every time users log in',
    ],
    expect: candidate("AN5-A5-05"),
  },
  {
    id: "5x-announcement-no-english-text",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      item(w, "announcement.json").locales = [
        {
          ...item(w, "announcement.json").locales[0],
          locale: "fr",
          contentHTML: "<p>Bonjour</p>",
        },
      ];
    },
    expect: candidate("AN5-A5-02"),
    pageIds: ["1496678461"],
  },
  {
    id: "5x-checklist-no-targets",
    family: "Checklist",
    wordings: CHECKLIST,
    world: (w) => {
      item(w, "checklist.json").items = [
        { targetId: workflowId(99), type: "WORKFLOW", order: 1 },
      ];
    },
    expect: issue("CL5-W5-72", visible, { also: ["CL5-C-13"] }),
  },
  {
    id: "5x-content-hidden",
    family: "Knowledge content",
    wordings: CONTENT,
    world: (w) => {
      item(w, "knowledge-content.json").hideFromWidget = true;
    },
    expect: issue("CNV-03", visible, { also: ["KC5-K5-04"] }),
  },
  {
    id: "5x-widget-no-environment",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      env(w).urls = ["https://billing.example.com/"];
    },
    expect: issue("WNV-02", "widget-not-visible", {
      mentions: ["apty_player_log_level"],
    }),
    pageIds: ["1496973452"],
  },
  {
    id: "5x-widget-page-specific-url",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      env(w).urls = ["https://crm.example.com/accounts"];
    },
    expect: issue("WNV-03", "widget-not-visible"),
    pageIds: ["1545994276"],
  },
  {
    id: "5x-widget-restricted-page",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      w.files["app-data.json"].config.widgetConfig.restrictionPatterns = [
        "/leads",
      ];
    },
    expect: issue("WNV-10", "widget-not-visible"),
  },
  {
    id: "5x-widget-player-on-the-page",
    family: "Widget",
    trap: "a healthy page: its player, its policy and its Client are no cause",
    wordings: WIDGET,
    world: (w) => {
      injectedWith("default-src 'self' https: 'unsafe-inline'")(w);
      w.clientUpdate = {
        state: "read",
        installed: "5.2.5",
        published: "5.2.5",
      };
    },
    expect: shows("WNV-06", "pass", "widget-not-visible"),
  },
  {
    id: "5x-widget-no-player",
    family: "Widget",
    trap: "the files are fine: the headline is what the page shows",
    wordings: WIDGET,
    world: (w) => {
      w.presence = { ...PLAYER_HERE, widgetHosts: 0, windowScript: false };
    },
    expect: issue("LD5-C-8", "widget-not-visible"),
  },
  {
    id: "5x-widget-site-not-in-the-build",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      w.presence = {
        ...PLAYER_HERE,
        widgetHosts: 0,
        windowScript: false,
        clientInstalled: true,
      };
    },
    expect: issue("LD5-C-8", "widget-not-visible", { variant: "notListed" }),
  },
  {
    id: "5x-widget-no-environment-no-player",
    family: "Widget",
    trap: "no player runs because no environment covers the page: one cause, not two",
    wordings: WIDGET,
    world: (w) => {
      env(w).urls = ["https://billing.example.com/"];
      w.presence = { ...PLAYER_HERE, widgetHosts: 0, windowScript: false };
    },
    expect: issue("WNV-02", "widget-not-visible"),
  },
  {
    id: "5x-widget-twice",
    family: "Widget",
    wordings: [
      "there are two Apty widgets on the page",
      "the Apty icon shows twice",
    ],
    world: (w) => {
      w.presence = { ...PLAYER_HERE, widgetHosts: 2 };
    },
    expect: issue("LD5-C-8", "widget-not-visible", { variant: "two" }),
  },
  {
    id: "5x-widget-policy-blocks-the-script",
    family: "Widget",
    trap: "Injected mode only: the site's own policy stops the player",
    wordings: WIDGET,
    world: injectedWith("script-src 'self'", { widgetPresent: false }),
    expect: issue("LD5-CSP-01", "widget-not-visible"),
  },
  {
    id: "5x-widget-policy-in-extension-mode",
    family: "Widget",
    trap: "the Client's scripts are not under the page's policy",
    wordings: WIDGET,
    world: (w) => {
      injectedWith("script-src 'self'")(w);
      w.presence = PLAYER_HERE;
      w.page5x.mode = "extension";
    },
    expect: shows("WNV-06", "pass", "widget-not-visible"),
  },
  {
    id: "5x-widget-old-client-build",
    family: "Widget",
    trap: "an older build may still carry this site: possible, never stated",
    wordings: WIDGET,
    world: (w) => {
      w.presence = PLAYER_HERE;
      w.clientUpdate = {
        state: "read",
        installed: "5.2.3",
        published: "5.2.5",
      };
    },
    expect: candidate("LD5-ADM5-02", "widget-not-visible"),
  },
  {
    id: "5x-widget-display-none-5.2.4",
    family: "Widget",
    trap: "5.2.4: the environment's display setting decides",
    wordings: WIDGET,
    world: (w) => {
      w.playerRelease = "5.2.4";
      dataEnv(w).widgetDisplayConfig = null;
    },
    expect: issue("WNV-07", "widget-not-visible"),
  },
  {
    id: "5x-widget-app-level-none-5.2.5",
    family: "Widget",
    trap: "5.2.4 and later ignore the application-level display setting",
    wordings: WIDGET,
    world: (w) => {
      w.files["app-data.json"].config.widgetConfig.display = "None";
    },
    expect: shows("WNV-06", "pass", "widget-not-visible"),
  },
  {
    id: "5x-widget-app-level-none-5.2.3",
    family: "Widget",
    trap: "before 5.2.4 the application-level display setting decides",
    wordings: WIDGET,
    world: (w) => {
      w.playerRelease = "5.2.3";
      w.files["app-data.json"].config.widgetConfig.display = "None";
    },
    expect: issue("WNV-07", "widget-not-visible"),
  },
  {
    id: "5x-no-language",
    family: "Load",
    wordings: NOT_LISTED,
    world: (w) => {
      w.files["application-locales.json"] = [];
    },
    expect: issue("LD5-03"),
  },
  {
    id: "5x-app-data-not-published",
    family: "Load",
    wordings: NOT_LISTED,
    world: (w) => {
      w.files["app-data.json"] = undefined;
    },
    expect: issue("LD5-01"),
    pageIds: ["1545961635"],
  },
  {
    id: "5x-log-no-matching-version",
    family: "Logs",
    trap: "LOG-03a: no environment matches the URL",
    wordings: CONSOLE,
    world: enableLog("No matching version found for the current URL"),
    expect: issue("LOG-03a", "logs-and-errors"),
  },
  {
    id: "5x-log-snippet-failed",
    family: "Logs",
    trap: "LOG-03b: app-urls.json was never read",
    wordings: CONSOLE,
    world: enableLog("Failed to load widget snippet: TypeError"),
    expect: issue("LOG-03b", "logs-and-errors"),
  },
  {
    id: "5x-log-question-names-console",
    family: "Logs",
    wordings: [
      "what do the Apty logs in the console say?",
      "read me the Apty messages from the console",
    ],
    world: enableLog("No matching version found for the current URL"),
    expect: issue("LOG-03a", "logs-and-errors"),
  },
  {
    id: "5x-log-page-console-without-the-client",
    family: "Logs",
    trap: "with the Apty Client not connected, as by default, the page's console still names the cause",
    wordings: CONSOLE,
    world: (w) => {
      w.console = [
        { level: "error", message: "Failed to load widget snippet: TypeError" },
      ];
    },
    expect: issue("LOG-03b", "logs-and-errors"),
  },
  {
    id: "5x-log-other-error",
    family: "Logs",
    wordings: CONSOLE,
    world: enableLog("Cannot read properties of undefined (reading 'grid')"),
    expect: shows("LOG-00", "info", "logs-and-errors"),
  },
  {
    id: "5x-link-to-another-workflow",
    family: "Links",
    wordings: [
      `the link https://crm.example.com/leads?aptyref=WF:${workflowId(99)} doesn't open the workflow '${LEAD}'`,
      `workflow '${LEAD}' does not start from https://crm.example.com/leads?aptyref=WF:${workflowId(99)}`,
    ],
    expect: issue("LC5-02"),
  },
  {
    id: "5x-widget-language",
    family: "Language",
    wordings: [
      "the widget shows English instead of French",
      "the Apty widget is in English instead of French",
    ],
    expect: { route: visible },
  },
  {
    id: "5x-saved-item",
    family: "Saved and reminders",
    wordings: [
      `workflow '${LEAD}' saved for later is missing`,
      `the bookmark for the workflow "${LEAD}" is gone`,
    ],
    expect: { route: visible },
  },
  {
    id: "5x-reminder",
    family: "Saved and reminders",
    wordings: [
      `the reminder for '${LEAD}' never shows`,
      `no reminder came up for the workflow "${LEAD}", it's not working`,
    ],
    // The player has no reminders from 5.2.5 on (UH5-C-11).
    expect: issue("UH5-C-11"),
  },
  {
    id: "5x-application-script-syntax",
    family: "Scripts",
    wordings: [
      "our custom script is not working on this page",
      "is any custom script running on this page?",
    ],
    world: (w) => {
      w.files["application-script.json"] = [
        {
          id: itemId(60),
          name: "Team name",
          executeOn: "DOM_CHANGE",
          scriptContent: "return { team: ;",
        },
      ];
    },
    expect: issue("SCR-02", "logs-and-errors"),
    pageIds: ["1536622659"],
  },
  {
    id: "5x-dapty-error-reply",
    family: "Ask Dapty",
    trap: "DAP-03: the fixed error reply is not an answer",
    wordings: DAPTY,
    world: (w) => {
      w.daptyCalls = [
        chat({
          responseBody: JSON.stringify({
            reply: ASK_DAPTY_ERROR_REPLY,
            suggestions: [],
          }),
        }),
      ];
    },
    expect: issue("DAP-03", "dapty-conversation", { variant: "genericError" }),
  },
  {
    id: "5x-dapty-self-hosted",
    family: "Ask Dapty",
    trap: "DAP-01: self-hosted has no Ask Dapty",
    wordings: DAPTY,
    world: (w) => {
      w.page5x.selfHosted = true;
    },
    expect: issue("DAP-01", "dapty-conversation", { variant: "selfHosted" }),
  },
  {
    id: "5x-dapty-http-origin-allowed",
    family: "Ask Dapty",
    trap: "DAP-04: an http page is allowed when an http URL is listed",
    wordings: DAPTY,
    world: (w) => {
      w.pageUrl = "http://crm.example.com:8080/leads";
      env(w).urls = ["http://crm.example.com:8080/"];
      w.daptyCalls = [chat({ status: undefined, failed: true })];
    },
    expect: shows("DAP-04", "pass", "dapty-conversation", {
      also: ["DAP-02"],
    }),
    pageIds: ["1547206904"],
  },
  {
    id: "5x-dapty-http-origin-refused",
    family: "Ask Dapty",
    trap: "DAP-04: an https URL does not cover the http page",
    wordings: DAPTY,
    world: (w) => {
      w.pageUrl = "http://crm.example.com:8080/leads";
      env(w).urls = ["https://crm.example.com:8080/"];
      w.daptyCalls = [chat({ status: undefined, failed: true })];
    },
    expect: issue("DAP-04", "dapty-conversation", { also: ["DAP-02"] }),
    pageIds: ["1547206904"],
  },
  {
    id: "5x-tooltip-not-published-after-migration",
    family: "Migration",
    trap: "the migration words hand the question off, though the page has the cause",
    wordings: [
      'after migrating to 5.x the tooltip "Tax code help" is not showing',
      'since the 4.x to 5.x migration, tooltip "Tax code help" does not show up',
      'tooltip "Tax code help" is not visible. It worked before we migrated.',
    ],
    world: () => {},
    expect: issue("CNV-02"),
  },
  {
    id: "5x-shows-too-widely-not-published",
    family: "Shows or starts too much",
    trap: "an item nobody published cannot be the one that shows",
    wordings: [
      'everyone can see the "Tax code help" tooltip',
      'the "Tax code help" tooltip shows on every page',
    ],
    world: () => {},
    expect: issue("CNV-02"),
  },
  {
    id: "5x-shows-too-widely",
    family: "Shows or starts too much",
    trap: "a missing rule is what shows it to everyone, not a healthy row",
    wordings: [
      'everyone can see the "Owner help" tooltip, it is only for managers',
      'the "Owner help" tooltip shows on every page',
    ],
    world: () => {},
    expect: issue("OVR-01"),
  },
  {
    id: "5x-shows-too-widely-in-a-segment",
    family: "Shows or starts too much",
    trap: "what the segment is meant to match is not in the files: possible, not stated",
    wordings: [
      'the "Owner help" tooltip shows to the wrong people',
      'users who are not in sales see the "Owner help" tooltip',
    ],
    world: (w) => {
      Object.assign(item(w, "tooltip.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      w.files["segment.json"] = [segment5x("tooltipIds", itemId(1))];
    },
    expect: candidate("OVR-04"),
  },
  {
    id: "5x-starts-every-time",
    family: "Shows or starts too much",
    trap: "the auto-trigger works as set; the setting is the cause",
    wordings: [
      `workflow "${LEAD}" starts by itself on every login`,
      `the "${LEAD}" workflow auto starts every time, it should be once only`,
    ],
    world: (w) => {
      item(w, "workflow.json").stepsAutoTrigger = [
        {
          id: w.files[STEPS_FILE][0].id,
          stepType: "ATTACHED",
          sourceId: w.files[STEPS_FILE][0].sourceId,
          attachedRule: {
            id: RULE,
            ruleAction: {
              type: "AUTO_TRIGGER",
              metaData: {
                action: "AUTO_TRIGGER",
                frequency: "EVERY_TIME",
                delay: 0,
              },
              toolDetails: {
                toolType: "WORKFLOW",
                toolId: workflowId(1),
                stepId: w.files[STEPS_FILE][0].sourceId,
              },
            },
          },
        },
      ];
    },
    expect: issue("OVR-06"),
  },
  {
    id: "5x-starts-with-no-auto-trigger",
    family: "Shows or starts too much",
    trap: "no auto-trigger is not why it starts: never stated as the cause",
    wordings: [
      `workflow "${LEAD}" opens by itself each time someone logs in`,
      `"${LEAD}" workflow keeps starting automatically`,
    ],
    world: () => {},
    expect: candidate("OVR-07"),
  },
  {
    id: "5x-script-runs-again",
    family: "Shows or starts too much",
    wordings: [
      "our script runs again on every page change",
      "the segment script runs many times",
    ],
    world: (w) => {
      w.files["application-script.json"] = [
        {
          id: "0a000000-0000-7000-8000-000000000001",
          executeOn: "DOM_CHANGE",
          scriptContent: "return {}",
        },
      ];
    },
    expect: issue("OVR-09", "logs-and-errors"),
  },
  {
    id: "5x-generic-noun",
    family: "Names",
    trap: "a generic noun is not an item's name: with several published, it asks which one",
    wordings: [
      "my workflow is missing from the widget",
      "a workflow is not visible in the widget",
    ],
    expect: { route: "which_item" },
  },
  {
    id: "5x-generic-noun-one-published",
    family: "Names",
    trap: "a generic noun is not an item's name: the only one published is checked",
    wordings: [
      "the tooltip is not showing on the page",
      "our tooltip isn't visible",
    ],
    expect: { route: visible },
  },
  {
    id: "5x-similar-name",
    family: "Names",
    trap: "a longer name that starts the same is another item",
    wordings: [
      `workflow '${LEAD} report' is not in the widget`,
      `the workflow "${LEAD} report" is missing from the widget list`,
    ],
    world: (w) => {
      item(w, "workflow.json").hideFromWidget = true;
    },
    expect: shows("CNV-03", "pass"),
  },
  {
    id: "5x-host-unreachable",
    family: "Load",
    trap: "files that were not read are not a finding",
    wordings: NOT_LISTED,
    world: (w) => {
      w.hostUnreachable = true;
    },
    expect: { route: visible },
  },
].map((c) => ({ version: V, ...c }));
