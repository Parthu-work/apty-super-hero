import { MISSING } from "./engine.mjs";
import { itemId, RULE, STEPS_FILE, segment5x, workflowId } from "./worlds.mjs";

/**
 * Faults a move from 4.x to 5.x leaves behind, one synthetic tenant each.
 * Every wording is asked twice, as it is and as something the migration
 * brought, and both must get the same answer.
 */
const item = (world, file, index = 0) => world.files[file][index];
const env = (world) => world.files["app-urls.json"][0].environments[0];
const LEAD = "Create a lead";
const visible = "content-not-visible";
const element = "element-not-found";
const scripts = "logs-and-errors";
const stated =
  (status) =>
  (ruleId, route = visible, more = {}) => ({ route, ruleId, status, ...more });
const issue = stated("issue");
const candidate = stated("candidate");
const handoff = { route: "handoff", handoffId: "MIGRATION_SKIPS" };
const asMigrated = (wording) => [wording, `after migrating to 5.x, ${wording}`];
const publishedNowhere = (world) => {
  world.presence = { widgetHosts: 0 };
  for (const name of Object.keys(world.files)) delete world.files[name];
};
const noSelector = (file) => (world) => {
  item(world, file).element.cssSelector = "";
};
const hideWhere = (entity) => (world) => {
  Object.assign(item(world, "tooltip.json"), {
    visibilityRuleId: RULE,
    visibilityRuleAction: "HIDE",
  });
  item(world, "rule.json").definition.children[0].right.value = entity;
};
const PLAYER_HERE = {
  widgetHosts: 1,
  windowScript: true,
  injected: false,
  resourceBufferFull: false,
};

const FAULTS = [
  {
    id: "5x-migrated-floating-steps-centred",
    trap: "a centred step may be meant to be there: possible, not stated",
    wordings: [
      `the steps of the workflow "${LEAD}" are all in the middle of the screen`,
      `every balloon of workflow "${LEAD}" is centred`,
    ],
    world: (w) => {
      for (const step of w.files[STEPS_FILE]) {
        Object.assign(step, {
          stepType: "FLOATING",
          element: null,
          popupPosition: null,
        });
      }
    },
    expect: candidate("ST5-12", element),
  },
  {
    id: "5x-migrated-shows-on-every-page",
    wordings: [
      'the "Owner help" tooltip shows on every page',
      'tooltip "Owner help" appears on pages where it should not',
    ],
    expect: issue("OVR-01"),
  },
  {
    id: "5x-migrated-scripts-are-drafts",
    wordings: [
      "our application script does not run",
      "the application script is not working",
    ],
    expect: candidate("SCR-27", scripts),
  },
  {
    id: "5x-migrated-rule-needs-a-draft-script",
    trap: "the rule is false because the script that sets its value is not published",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" is not visible on the page',
    ],
    world: (w) => {
      Object.assign(item(w, "tooltip.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      item(w, "rule.json").definition.children[0].left = {
        kind: "var",
        source: "augmentation",
        key: "userRole",
      };
    },
    expect: candidate("SCR-27"),
  },
  {
    id: "5x-migrated-both-players",
    wordings: ["everything shows twice", "we see two widgets on the page"],
    world: (w) => {
      w.presence = { ...PLAYER_HERE };
      w.page5x = {
        players: [
          { version: "5.x", mode: "extension", tenantId: "five" },
          { version: "4.x", mode: "extension", tenantId: "four" },
        ],
      };
    },
    expect: candidate("LD5-COEX-01", "widget-not-visible"),
  },
  {
    id: "5x-migrated-nothing-published",
    wordings: [
      "the Apty widget is not appearing",
      "nothing from Apty shows on this page",
    ],
    world: publishedNowhere,
    expect: issue("WNV-00", "widget-not-visible"),
  },
  ...[
    ["tooltip", "Owner help", "tooltip.json"],
    ["launcher", "Start the tour", "launcher.json"],
    ["validation", "Email check", "validation.json"],
  ].map(([kind, name, file]) => ({
    id: `5x-migrated-${kind}-no-selector`,
    wordings: [
      `the "${name}" ${kind} is not showing`,
      `${kind} "${name}" does not appear on the page`,
    ],
    world: noSelector(file),
    expect: issue("SEL-02"),
  })),
  {
    id: "5x-migrated-steps-file-missing",
    wordings: [
      `the workflow "${LEAD}" does not open when I click it`,
      `clicking the "${LEAD}" workflow does nothing`,
    ],
    world: (w) => {
      delete w.files[STEPS_FILE];
    },
    expect: issue("ST5-02"),
  },
  {
    id: "5x-migrated-rule-missing-show",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" is not visible on the page',
    ],
    world: (w) => {
      Object.assign(item(w, "tooltip.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      w.files["rule.json"] = [];
    },
    expect: issue("CNV-12"),
  },
  {
    id: "5x-migrated-rule-missing-hide",
    trap: "5.x ignores Hide: without its rule the item never shows",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" is not visible on the page',
    ],
    world: (w) => {
      Object.assign(item(w, "tooltip.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "HIDE",
      });
      w.files["rule.json"] = [];
    },
    expect: issue("CNV-12"),
  },
  {
    id: "5x-migrated-hide-rule-hides-elsewhere",
    trap: "5.x reads Hide as Show, so the item is gone where the rule is false",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" is not visible on the page',
    ],
    world: hideWhere("contact"),
    expect: issue("CNV-12"),
  },
  {
    id: "5x-migrated-hide-rule-shows-there",
    trap: "5.x reads Hide as Show, so the item shows where it was hidden",
    wordings: [
      'the "Owner help" tooltip shows on pages where it should not',
      'tooltip "Owner help" appears on the wrong pages',
    ],
    world: hideWhere("lead"),
    expect: issue("OVR-03"),
  },
  {
    id: "5x-migrated-step-not-valid",
    wordings: [`step 1 of the workflow "${LEAD}" is not showing`],
    world: (w) => {
      w.files[STEPS_FILE][0].order = "1";
    },
    expect: issue("SCH-02", element),
  },
  {
    id: "5x-migrated-step-not-valid-on-launch",
    wordings: [
      `workflow "${LEAD}" does not open when I click it`,
      `clicking the "${LEAD}" workflow does nothing`,
    ],
    world: (w) => {
      w.files[STEPS_FILE][0].order = "1";
    },
    expect: issue("SCH-02"),
  },
  {
    id: "5x-migrated-element-script-parent-frame",
    trap: "the script may be meant for the frame it runs in: possible, not stated",
    wordings: [
      `step 1 of the workflow "${LEAD}" is not showing`,
      `workflow "${LEAD}" step 1 cannot find its element`,
    ],
    world: (w) => {
      Object.assign(w.files[STEPS_FILE][0].element, {
        identificationType: "CUSTOM_SCRIPT",
        customScript: "return window.parent.document.querySelector('#new')",
      });
    },
    expect: candidate("SEL-19", element),
  },
  {
    id: "5x-migrated-placeholder-address",
    wordings: [
      "the Apty widget is not appearing",
      "nothing from Apty shows on this page",
    ],
    world: (w) => {
      env(w).urls = ["https://replace-regex-url.invalid/42-7-0"];
    },
    expect: issue("WNV-02", "widget-not-visible"),
  },
  {
    id: "5x-migrated-widget-display-none",
    trap: "enableWidget is true: the player reads the display setting",
    wordings: [
      "the Apty widget is not appearing",
      "why is the widget not showing on this page?",
    ],
    world: (w) => {
      const [environment] = w.files["app-data.json"].environments;
      environment.widgetDisplayConfig = { display: "None" };
    },
    expect: issue("WNV-07", "widget-not-visible"),
  },
  {
    id: "5x-migrated-draft-content",
    wordings: [
      'the workflow "Close a case" is not in the widget',
      'workflow "Close a case" is not visible',
    ],
    expect: issue("CNV-02"),
  },
  {
    id: "5x-migrated-app-not-listed",
    wordings: [
      "the Apty widget is not appearing",
      "nothing from Apty shows on this page",
    ],
    world: (w) => {
      env(w).urls = ["https://billing.example.com/"];
    },
    expect: issue("WNV-02", "widget-not-visible"),
  },
  {
    id: "5x-migrated-step-no-selector",
    wordings: [
      `step 1 of the workflow "${LEAD}" is not showing`,
      `workflow "${LEAD}" step 1 cannot find its element`,
    ],
    world: (w) => {
      w.files[STEPS_FILE][0].element.cssSelector = "";
    },
    expect: issue("SEL-02", element),
  },
  {
    id: "5x-migrated-rule-value-empty",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" is not visible on the page',
    ],
    world: (w) => {
      Object.assign(item(w, "tooltip.json"), {
        visibilityRuleId: RULE,
        visibilityRuleAction: "SHOW",
      });
      item(w, "rule.json").definition.children[0].right.value = "";
    },
    expect: issue("CNV-12"),
  },
  {
    id: "5x-migrated-checklist-item-skipped",
    wordings: [
      'the "Getting started" checklist is not showing',
      'checklist "Getting started" is missing',
    ],
    world: (w) => {
      item(w, "checklist.json").items = [
        { targetId: workflowId(99), type: "WORKFLOW", order: 1 },
      ];
    },
    expect: issue("CL5-W5-72", visible, { also: ["CL5-C-13"] }),
  },
  {
    id: "5x-migrated-launcher-target-skipped",
    wordings: [
      'the "Start the tour" launcher is not showing',
      'launcher "Start the tour" does not appear on the page',
    ],
    world: (w) => {
      item(w, "launcher.json").launcherAction.toolId = workflowId(99);
    },
    expect: issue("LN5-L5-02"),
  },
  {
    id: "5x-migrated-script-uses-4x-api",
    wordings: [
      "our application script does not run",
      "the application script is not working",
    ],
    world: (w) => {
      w.files["application-script.json"] = [
        {
          id: itemId(8),
          name: "Page keys",
          executeOn: "DOM_CHANGE",
          scriptContent: "return { role: letzNavApi.getUserRole() }",
        },
      ];
    },
    expect: issue("SCR-25", scripts),
  },
  {
    id: "5x-migrated-validator-uses-4x-context",
    wordings: [
      'the "Email check" validation is not firing',
      'validation "Email check" does not work',
    ],
    world: (w) => {
      Object.assign(item(w, "validation.json"), {
        isCustomScriptValidatorEnabled: true,
        customScriptValidator: "return context.element.value !== ''",
      });
    },
    expect: issue("VD5-V5-07"),
  },
  {
    id: "5x-migrated-address-letter-case",
    wordings: [
      "the Apty widget is not appearing",
      "nothing from Apty shows on this page",
    ],
    world: (w) => {
      env(w).urls = ["https://crm.example.com/Leads"];
    },
    expect: issue("WNV-03", "widget-not-visible"),
  },
  ...[
    [
      "tags",
      "which tags were not carried over to 5.x?",
      "our labels did not come across to 5.x",
    ],
    [
      "templates",
      "announcements built from a template did not come across to 5.x",
      "the migration skipped our smart canvas templates",
    ],
    [
      "text-launchers",
      "our text launcher was not migrated",
      "text launchers did not come across to 5.x",
    ],
    [
      "text-content",
      "the migration left out our text knowledge content",
      "text knowledge content was not migrated",
    ],
    [
      "alerts",
      "announcements marked as alert were not migrated",
      "the migration skipped alert announcements",
    ],
    [
      "report",
      "which items did the migration skip?",
      "the migration report lists skipped workflows",
    ],
    [
      "rules",
      "some rules were not migrated to 5.x",
      "the migration report says a rule could not be converted",
    ],
  ].map(([what, ...wordings]) => ({
    id: `5x-migration-left-out-${what}`,
    wordings,
    asked: "as is",
    expect: handoff,
  })),
];

export const CASES_MIGRATION = FAULTS.map(({ asked, ...fault }) => ({
  version: "5.x",
  family: "Migration",
  ...fault,
  wordings: asked ? fault.wordings : fault.wordings.flatMap(asMigrated),
}));
