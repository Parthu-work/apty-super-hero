import { LAST_MONTH, LAST_WEEK, NEXT_MONTH } from "./worlds.mjs";

const V = "4.x";
const item = (world, file, index = 0) => world.files[file][index];
const release = (world, clientVersion) => {
  world.page4x.snippet = { selfHosted: null, regExpUrl: null, clientVersion };
};
const publishingOff = (world) => {
  world.files["feature-flag.json"].publishingSystem.status = false;
};
const listedBySegment = (world, field, id) => {
  world.files["segments.json"][0][field] = [id];
};
const env = (world) => world.files["app-urls.json"][0].environments[1];
const dataEnv = (world) => world.files["app-data.json"].environments[1];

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
  `step 1 of the workflow "${LEAD}" is not showing its balloon`,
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
const CONTENT = [
  "knowledge content 'Expense policy' isn't showing",
  'the "Expense policy" knowledge content is not visible',
];
const ONBOARDING = [
  "the onboarding task 'New starter' isn't showing",
  'onboarding "New starter" is missing for new users',
];
const WIDGET = [
  "the Apty widget is not appearing",
  "why is the widget not showing on this page?",
];

const visible = "content-not-visible";
const stated =
  (status) =>
  (ruleId, route = visible, more = {}) => ({
    route,
    ruleId,
    status,
    ...more,
  });
const issue = stated("issue");
const candidate = stated("candidate");
const passes = stated("pass");
const unknown = stated("unknown");

const content = (change = {}) => ({
  id: 9101,
  name: "Expense policy",
  type: 3,
  keywords: [],
  locales: { 1: { message: "Expense policy" } },
  ...change,
});
const onboarding = (change = {}) => ({
  id: 77,
  name: { 1: "New starter" },
  deployment: 2,
  segments: [],
  items: [{ id: 1001, type: 4, itemDeployment: 2 }],
  ...change,
});
const past = {
  scheduleEnabled: true,
  timeZone: "UTC",
  fromDate: LAST_MONTH,
  toDate: LAST_WEEK,
};
const frameOf = (over = {}) => ({
  depth: 1,
  url: "https://forms.example.net/embed",
  sameOriginAsTop: false,
  sameOriginAsParent: false,
  answered: true,
  scriptless: false,
  owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
  crossOriginAbove: false,
  skippedAbove: false,
  elements: { 1: "present" },
  onPath: { 1: true },
  ...over,
});
const inFrame = (mode, frame) => (world) => {
  item(world, "flow-1001.json").iFramePath = "iframe#form";
  Object.assign(world.page4x, {
    mode,
    elements: { 1: "absent" },
    frames: [frameOf(frame)],
  });
};
const atRisk = (world) => {
  Object.assign(item(world, "announcement.json"), {
    isAlert: true,
    krDetails: { targetAudience: "at_risk", correctness: 80, segmentIds: [] },
  });
};

export const CASES_4X = [
  {
    id: "4x-hidden-item",
    family: "Workflow list",
    wordings: NOT_LISTED,
    world: (w) => {
      item(w, "flow.json").hideInWidget = true;
    },
    expect: issue("FL4-F4-05", visible, { also: ["C4X-03"] }),
  },
  {
    id: "4x-not-published",
    family: "Workflow list",
    wordings: [
      "workflow 'Close the year' is not in the widget",
      'the workflow "Close the year" is missing from the widget list',
    ],
    expect: issue("FL4-F4-01", visible, { also: ["C4X-02"] }),
  },
  {
    id: "4x-not-published-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: [
      "workflow 'Close the year' is not in the widget",
      'the workflow "Close the year" is missing from the widget list',
    ],
    world: publishingOff,
    expect: candidate("FL4-F4-01", visible, { also: ["LD4-G4-01"] }),
  },
  {
    id: "4x-schedule-ended",
    family: "Workflow list",
    wordings: NOT_LISTED,
    world: (w) => Object.assign(item(w, "flow.json"), past),
    expect: issue("FL4-F4-04"),
  },
  {
    id: "4x-segment-open",
    family: "Audience",
    wordings: NOT_LISTED,
    world: (w) => listedBySegment(w, "flows", 1001),
    expect: unknown("FL4-F4-02"),
  },
  {
    id: "4x-no-auto-trigger",
    family: "Auto-start",
    wordings: NOT_STARTING,
    expect: issue("AT4-F4-20"),
  },
  {
    id: "4x-flow-without-steps",
    family: "Launch",
    wordings: NOT_OPENING,
    world: (w) => {
      w.files["flow-1001.json"] = [];
    },
    expect: issue("FL4-F4-23", visible, { also: ["C4X-06"] }),
  },
  {
    id: "4x-start-step-not-here",
    family: "Launch",
    trap: "FL4-F4-88: the flow is played from another page",
    wordings: NOT_OPENING,
    world: (w) => {
      w.page4x.elements = { 1: "absent" };
    },
    expect: candidate("FL4-F4-88"),
    pageIds: ["1496875009"],
  },
  {
    id: "4x-step-element-gone",
    family: "Steps",
    wordings: STEP_STUCK,
    world: (w) => {
      w.page4x.elements = { 1: "absent" };
    },
    expect: candidate("FL4-F4-32", "element-not-found", {
      also: ["FL4-F4-88"],
    }),
    pageIds: ["1546059864", "1496842259"],
  },
  {
    id: "4x-step-in-frame-outside-build",
    family: "Frames",
    trap: "FL4-F4-87: a cross-origin frame the Client build does not list",
    wordings: STEP_STUCK,
    world: inFrame("extension", {}),
    expect: candidate("FL4-F4-87", "element-not-found", {
      mentions: ["Rebuild & Push"],
    }),
    pageIds: ["1545994308"],
  },
  {
    id: "4x-step-in-frame-injected",
    family: "Frames",
    trap: "Injected mode never runs in a cross-origin frame",
    wordings: STEP_STUCK,
    world: inFrame("injected", {}),
    expect: issue("FL4-F4-87", "element-not-found"),
    pageIds: ["1545994308"],
  },
  {
    id: "4x-tooltip-schedule-no-zone",
    family: "Tooltip",
    wordings: TOOLTIP,
    world: (w) =>
      Object.assign(item(w, "tooltip.json"), {
        scheduleEnabled: true,
        timeZone: "",
      }),
    expect: issue("TP4-T4-01"),
  },
  {
    id: "4x-tooltip-page-gone",
    family: "Tooltip",
    wordings: TOOLTIP,
    world: (w) => {
      item(w, "tooltip.json").formId = 99;
    },
    expect: issue("TP4-T4-02"),
  },
  {
    id: "4x-tooltip-none-published",
    family: "Tooltip",
    trap: "an empty list is the cause, not a check that found nothing",
    wordings: [
      "a tooltip is not showing",
      "the Region help tooltip does not show up",
    ],
    world: (w) => {
      w.files["tooltip.json"] = [];
    },
    expect: issue("TP4-D-42", "content-not-visible", {
      mentions: ["No tooltip is published in this environment"],
    }),
  },
  {
    id: "4x-tooltip-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: [
      "tooltip 'Region help' isn't showing",
      'the "Region help" tooltip is not visible on the page',
    ],
    world: publishingOff,
    expect: candidate("TP4-D-42"),
  },
  {
    id: "4x-launcher-flow-gone",
    family: "Launcher",
    wordings: LAUNCHER,
    world: (w) => {
      item(w, "launcher.json").flowId = 9999;
    },
    expect: issue("LN4-L4-01"),
  },
  {
    id: "4x-launcher-name-is-no-flow",
    family: "Launcher",
    trap: "a launcher's name is not looked up in flow.json",
    wordings: LAUNCHER,
    expect: candidate("LN4-L4-06"),
  },
  {
    id: "4x-launcher-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: [
      "the 'Help button' launcher is not visible",
      'launcher "Help button" isn\'t showing',
    ],
    world: publishingOff,
    expect: candidate("LN4-D-42"),
  },
  {
    id: "4x-validation-invalid-format",
    family: "Validation",
    wordings: VALIDATION,
    world: (w) => {
      item(w, "validation.json").validators = [
        { id: 1, type: 2, regex: "(", errorMessage: { 1: "Check it." } },
      ];
    },
    expect: issue("VD4-D-12", visible, { also: ["VD4-V4-08"] }),
  },
  {
    id: "4x-validation-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: [
      "the 'Phone check' validation is not firing",
      'validation "Phone check" does not work on the form',
    ],
    world: publishingOff,
    expect: candidate("VD4-D-42"),
  },
  {
    id: "4x-announcement-schedule-ended",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) =>
      Object.assign(item(w, "announcement.json"), {
        scheduleConfig: {
          type: "One Time",
          scheduleRange: { startDate: LAST_MONTH, endDate: LAST_WEEK },
        },
      }),
    expect: issue("AN4-A4-03"),
    pageIds: ["1514274905"],
  },
  {
    id: "4x-announcement-not-started",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) =>
      Object.assign(item(w, "announcement.json"), {
        scheduleConfig: {
          type: "One Time",
          scheduleRange: { startDate: NEXT_MONTH, endDate: NEXT_MONTH },
        },
      }),
    expect: issue("AN4-A4-03"),
    pageIds: ["1496973393"],
  },
  {
    id: "4x-announcement-dismissed",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      w.page4x.dismissedAnnouncements = ["7001"];
    },
    expect: issue("AN4-A4-08"),
    pageIds: ["1496711204"],
  },
  {
    id: "4x-announcement-accepted",
    family: "Announcement",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      w.user = {
        toolsCompletionProgress: {
          announcements: [{ id: 7001, completionTime: LAST_MONTH }],
        },
      };
    },
    expect: issue("AN4-A4-05"),
    pageIds: ["1496711204"],
  },
  {
    id: "4x-announcement-segment-4.29.16",
    family: "Announcement",
    trap: "AN4-A4-11: up to 4.29.16 it shows when no segment is active",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      listedBySegment(w, "announcements", 7001);
      release(w, "4.29.16");
    },
    expect: unknown("AN4-A4-11"),
    pageIds: ["1513980264"],
  },
  {
    id: "4x-announcement-segment-4.29.17",
    family: "Announcement",
    trap: "AN4-A4-11: from 4.29.17 it is hidden when no segment is active",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      listedBySegment(w, "announcements", 7001);
      release(w, "4.29.17");
    },
    expect: candidate("AN4-A4-11"),
    pageIds: ["1513980264"],
  },
  {
    id: "4x-announcement-at-risk-4.29.9",
    family: "Announcement",
    trap: "AN4-A4-07: before 4.29.10 only users at risk see it",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      atRisk(w);
      release(w, "4.29.9");
    },
    expect: candidate("AN4-A4-07"),
    pageIds: ["1509622709"],
  },
  {
    id: "4x-announcement-at-risk-4.29.10",
    family: "Announcement",
    trap: "AN4-A4-07: from 4.29.10 the goal audience does not limit it",
    wordings: ANNOUNCEMENT,
    world: (w) => {
      atRisk(w);
      release(w, "4.29.10");
    },
    expect: passes("AN4-A4-07"),
    pageIds: ["1509622709"],
  },
  {
    id: "4x-content-hidden",
    family: "Knowledge content",
    wordings: CONTENT,
    world: (w) => {
      w.files["knowledge-content.json"] = [content({ hideInWidget: true })];
    },
    expect: issue("KC4-K4-04"),
  },
  {
    id: "4x-content-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: CONTENT,
    world: publishingOff,
    expect: candidate("KC4-D-42"),
  },
  {
    id: "4x-onboarding-no-items",
    family: "Onboarding",
    trap: "an onboarding task's name is not looked up in flow.json",
    wordings: ONBOARDING,
    world: (w) => {
      w.files["onboarding.json"] = [onboarding({ items: [] })];
    },
    expect: issue("ON4-O4-01"),
  },
  {
    id: "4x-onboarding-publishing-off",
    family: "Publishing",
    trap: "publishing off: the content can come from the server",
    wordings: ONBOARDING,
    world: publishingOff,
    expect: candidate("ON4-D-42"),
  },
  {
    id: "4x-widget-no-environment",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      env(w).url = "https://billing.example.com/*";
    },
    expect: issue("W4X-02", "widget-not-visible", {
      mentions: ["Rebuild & Push"],
    }),
    pageIds: ["1496973452"],
  },
  {
    id: "4x-widget-player-off",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      dataEnv(w).enablePlayer = false;
    },
    expect: issue("W4X-04", "widget-not-visible"),
    pageIds: ["1545994276"],
  },
  {
    id: "4x-widget-display-none",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      dataEnv(w).widgetConfig.display = "None";
    },
    expect: issue("W4X-05", "widget-not-visible"),
  },
  {
    id: "4x-widget-invalid-regex",
    family: "Widget",
    wordings: WIDGET,
    world: (w) => {
      w.files["feature-flag.json"].regExpUrl.status = true;
      env(w).url = "*.crm.example.com/*";
    },
    expect: issue("W4X-03", "widget-not-visible"),
    pageIds: ["1547042928"],
  },
  {
    id: "4x-saved-item-flag-off",
    family: "Saved and reminders",
    wordings: [
      `workflow '${LEAD}' saved for later is missing`,
      `the bookmark for the workflow "${LEAD}" is gone`,
    ],
    expect: issue("UH4-U4-01"),
  },
  {
    id: "4x-reminder",
    family: "Saved and reminders",
    trap: "4.x has no reminders",
    wordings: [
      `the reminder for '${LEAD}' never shows`,
      `no reminder came up for the workflow "${LEAD}", it's not working`,
    ],
    expect: { route: "not-in-version" },
  },
  {
    id: "4x-widget-language",
    family: "Language",
    wordings: [
      "the widget shows English instead of French",
      "the Apty widget is in English instead of French",
    ],
    expect: { route: visible },
  },
  {
    id: "4x-segment-script-syntax",
    family: "Scripts",
    wordings: [
      "our segment script is not working",
      "is any custom script running on this page?",
    ],
    world: (w) => {
      w.files["segment-js.js"] = "return { team: ;";
    },
    expect: issue("SCR-02", "logs-and-errors"),
    pageIds: ["1536720897"],
  },
  {
    id: "4x-log-no-matching-version",
    family: "Logs",
    trap: "LOG-03a: no environment matches the URL",
    wordings: ["any errors in the console?", "check the Apty logs for errors"],
    world: (w) => {
      w.client = {
        logs: [
          {
            level: "error",
            message: "No matching version found for the current URL",
            timestamp: 1,
          },
        ],
      };
    },
    expect: issue("LOG-03a", "logs-and-errors"),
  },
  {
    id: "4x-ask-dapty",
    family: "Ask Dapty",
    trap: "4.x has no Ask Dapty",
    wordings: [
      "Ask Dapty is not answering",
      "why did Ask Dapty give an error instead of an answer?",
    ],
    expect: { route: "not-in-version" },
  },
  {
    id: "4x-shows-too-widely-not-published",
    family: "Shows or starts too much",
    trap: "an item nobody published cannot be the one that shows",
    wordings: [
      'everyone can see the "Tax code help" tooltip',
      'the "Tax code help" tooltip shows on every page',
    ],
    world: () => {},
    expect: issue("TP4-D-42"),
  },
  {
    id: "4x-shows-too-widely",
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
    id: "4x-shows-outside-its-segment",
    family: "Shows or starts too much",
    trap: "the 4.x segments do not limit who is in none of them",
    wordings: [
      'the "Owner help" tooltip shows to the wrong people',
      'users who are not in sales see the "Owner help" tooltip',
    ],
    world: (w) => {
      w.files["segments.json"][0].tooltips = [5101];
    },
    expect: candidate("OVR-05"),
  },
  {
    id: "4x-generic-noun",
    family: "Names",
    trap: "a generic noun is not an item's name: with several published, it asks which one",
    wordings: [
      "my workflow is missing from the widget",
      "a workflow is not visible in the widget",
    ],
    expect: { route: "which_item" },
  },
  {
    id: "4x-generic-noun-one-published",
    family: "Names",
    trap: "a generic noun is not an item's name: the only one published is checked",
    wordings: [
      "the tooltip is not showing on the page",
      "our tooltip isn't visible",
    ],
    expect: { route: visible },
  },
  {
    id: "4x-similar-name",
    family: "Names",
    trap: "a longer name that starts the same is another item",
    wordings: [
      `workflow '${LEAD} report' is not in the widget`,
      `the workflow "${LEAD} report" is missing from the widget list`,
    ],
    world: (w) => {
      item(w, "flow.json").hideInWidget = true;
    },
    expect: passes("FL4-F4-05"),
  },
  {
    id: "4x-host-unreachable",
    family: "Load",
    trap: "files that were not read are not a finding",
    wordings: NOT_LISTED,
    world: (w) => {
      w.hostUnreachable = true;
    },
    expect: { route: visible },
  },
].map((c) => ({ version: V, ...c }));
