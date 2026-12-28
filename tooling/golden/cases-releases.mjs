import { itemId, RULE, STEPS_FILE } from "./worlds.mjs";

/**
 * Defects an older player has and a newer one does not: each fault is asked
 * on the last release that has it and on the first that does not, where the
 * same content is fine.
 */
const item = (world, file, index = 0) => world.files[file][index];
const LEAD = "Create a lead";
const visible = "content-not-visible";
const element = "element-not-found";
const stated =
  (status) =>
  (ruleId, route = visible, more = {}) => ({ route, ruleId, status, ...more });
const issue = stated("issue");
const candidate = stated("candidate");

const amountRule = (operator, value) => (world) => {
  const rule = item(world, "rule.json");
  rule.definition = {
    type: "group",
    operator: "AND",
    children: [
      {
        type: "condition",
        operator,
        left: { kind: "var", source: "localStorage", key: "amount" },
        ...(value ? { right: { kind: "literal", value } } : {}),
      },
    ],
  };
  item(world, "tooltip.json").visibilityRuleId = RULE;
  item(world, "tooltip.json").visibilityRuleAction = "SHOW";
};

const DEFECTS = [
  {
    id: "every-time-frequency",
    last: "5.2.1",
    fixed: "5.2.2",
    wordings: [
      `the workflow "${LEAD}" is not in the widget`,
      `the workflow "${LEAD}" does not show in the list`,
    ],
    world: (w) => {
      Object.assign(item(w, "workflow.json", 1), {
        autoTriggerRuleId: RULE,
        autoTriggerFrequency: "EVERY_TIME",
        autoTriggerDelay: 0,
      });
    },
    expect: issue("LD5-C-1"),
  },
  {
    id: "script-launcher",
    last: "5.2.1",
    fixed: "5.2.2",
    wordings: [
      'the "Start the tour" launcher is missing',
      'launcher "Start the tour" does not appear',
    ],
    world: (w) => {
      const [launcher] = w.files["launcher.json"];
      w.files["launcher.json"].push({
        ...launcher,
        id: itemId(20),
        sourceId: itemId(20),
        name: "Fill the form",
        launcherAction: { launcherType: "CUSTOM_SCRIPT", script: "return 1" },
      });
    },
    expect: issue("LD5-C-1"),
  },
  {
    id: "unset-page-variable",
    last: "5.2.3",
    fixed: "5.2.4",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" does not appear',
    ],
    world: (w) => {
      amountRule("isEmpty")(w);
      item(w, "rule.json").definition.children[0].left.source = "window";
      w.storage = {};
      w.window = { amount: { known: true, value: undefined } };
    },
    expect: issue("REL5-01", visible, { also: ["CNV-12"] }),
  },
  {
    id: "numbers-as-dates",
    last: "5.2.4",
    fixed: "5.2.5",
    wordings: [
      'the "Owner help" tooltip is not showing',
      'tooltip "Owner help" does not appear',
    ],
    world: (w) => {
      amountRule("gt", "5")(w);
      w.storage = { amount: "50" };
    },
    // The rule is false in this player, which the rule's own row says too.
    expect: issue("REL5-01", visible, { also: ["CNV-12"] }),
  },
  {
    id: "numbers-as-dates-shown",
    last: "5.2.4",
    fixed: "5.2.5",
    wordings: [
      'everyone can see the "Owner help" tooltip',
      'the "Owner help" tooltip shows for users who should not have it',
    ],
    world: (w) => {
      amountRule("gt", "13")(w);
      w.storage = { amount: "5" };
    },
    expect: issue("REL5-01"),
  },
  {
    id: "flipped-balloon",
    last: "5.2.4",
    fixed: "5.2.5",
    wordings: [
      `in workflow "${LEAD}" the arrow of step 1 is not next to the button`,
      `in workflow "${LEAD}" the balloon of step 1 jumps away from the field`,
    ],
    world: (w) => {
      Object.assign(item(w, STEPS_FILE), { autoPosition: true, position: 175 });
    },
    expect: candidate("REL5-02", element),
  },
  {
    id: "highlight-over-dialog",
    last: "5.2.4",
    fixed: "5.2.5",
    wordings: [
      `the highlight of step 1 in workflow "${LEAD}" stays on top of our dialog`,
      `red box of step 1 in the workflow "${LEAD}" is still over our popup`,
    ],
    world: (w) => {
      Object.assign(item(w, STEPS_FILE), {
        highlightType: "HIGHLIGHT_ELEMENT",
        showWhenOutsideViewPort: false,
      });
    },
    expect: issue("REL5-03", element),
  },
  {
    id: "field-message",
    last: "5.2.1",
    fixed: "5.2.2",
    wordings: [
      'the message of the "Email check" validation is in the wrong place',
      'the message of the "Email check" validation is shifted',
    ],
    world: (w) => {
      item(w, "validation.json").displayMode = "field_highlight";
    },
    expect: issue("REL5-04", element),
  },
  {
    id: "disabled-language",
    last: "5.2.1",
    fixed: "5.2.2",
    wordings: [
      "the widget is in the wrong language",
      "the widget shows French although we removed it",
    ],
    world: (w) => {
      const [english] = w.files["application-locales.json"];
      w.files["application-locales.json"].push({
        ...english,
        id: itemId(21),
        name: "French",
        localeCode: "fr",
        enabled: false,
        isDefault: false,
      });
    },
    expect: candidate("REL5-05"),
  },
  {
    id: "done-in-english",
    last: "5.2.4",
    fixed: "5.2.5",
    wordings: [
      `the workflow "${LEAD}" is not translated`,
      `the last button of workflow "${LEAD}" is in English, not in our language`,
    ],
    world: (w) => {
      item(w, STEPS_FILE, 1).advanceOn = ["CLICK_NEXT"];
    },
    expect: candidate("REL5-06"),
  },
  {
    id: "layout-video",
    last: "5.2.3",
    fixed: "5.2.4",
    wordings: [
      'the video in the "Quarter close" announcement does not play',
      'announcement "Quarter close" has a video that stays black',
    ],
    world: (w) => {
      item(w, "announcement.json").popupSourceId = itemId(22);
      w.files["popup.json"] = [
        {
          ...item(w, "announcement.json"),
          id: itemId(22),
          sourceId: itemId(22),
          isTemplate: false,
          templateName: null,
          locales: [
            { ...item(w, "announcement.json").locales[0], translations: {} },
          ],
          definition: {
            slides: [
              {
                id: "s1",
                sections: [
                  {
                    id: "x1",
                    columns: [
                      {
                        id: "c1",
                        ratio: 100,
                        blocks: [
                          {
                            id: "b1",
                            type: "VIDEO",
                            url: "https://www.youtube.com/watch?v=abcdefgh",
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ];
    },
    expect: candidate("REL5-07"),
  },
  {
    id: "youtube-short",
    last: "5.2.3",
    fixed: "5.2.4",
    wordings: [
      'the knowledge content "Sales playbook" does not open',
      'clicking the knowledge content "Sales playbook" does nothing',
    ],
    world: (w) => {
      Object.assign(item(w, "knowledge-content.json"), {
        type: "VIDEO",
        contentURL: "https://www.youtube.com/shorts/abcdefgh",
      });
    },
    expect: issue("REL5-08"),
  },
];

const flowStep = (world, index = 0) => item(world, "flow-1001.json", index);
const inFrame = (world, target, sameOriginAsTop, probe = target.id) => {
  target.iFramePath = "iframe#form";
  Object.assign(world.page4x, {
    mode: sameOriginAsTop ? "injected" : "extension",
    elements: { [probe]: "absent" },
    frames: [
      {
        depth: 1,
        url: "https://crm.example.com/form",
        sameOriginAsTop,
        sameOriginAsParent: sameOriginAsTop,
        answered: true,
        scriptless: false,
        owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
        crossOriginAbove: false,
        skippedAbove: false,
        built: { covered: true },
        elements: { [probe]: "present" },
        onPath: { [probe]: true },
      },
    ],
  });
};
const STEP_GONE = [
  `step 1 of the workflow "${LEAD}" is not showing`,
  `workflow "${LEAD}" is stuck on step 1`,
];

const DEFECTS_4X = [
  {
    id: "relaunch",
    last: "4.29.18",
    fixed: "4.29.19",
    wordings: [
      'when I click the "Start the tour" launcher again the step disappears',
      'the "Start the tour" launcher does not work when I click it a second time',
    ],
    world: (w) => {
      flowStep(w).stepType = "Floating";
    },
    expect: candidate("REL4-01"),
  },
  {
    id: "segments-stop",
    last: "4.29.10",
    fixed: "4.29.11",
    wordings: [
      'everyone can see the "Owner help" tooltip',
      'the "Owner help" tooltip shows for users who should not have it',
    ],
    world: (w) => {
      const [segment] = w.files["segments.json"];
      segment.tooltips = [5101];
      segment.conditions = [
        [
          {
            category: "LOCAL_STORAGE",
            key: "LOCAL_STORAGE.user.role",
            operator: "equals",
            value: "sales",
          },
        ],
      ];
    },
    expect: candidate("REL4-02"),
  },
  {
    id: "shadow-changes",
    last: "4.29.13",
    fixed: "4.29.14",
    wordings: STEP_GONE,
    world: (w) => {
      w.files["app-data.json"].config.customConfig.isShadowDOMSupportEnabled =
        true;
      Object.assign(flowStep(w), {
        elementIdentificationType: 1,
        attachTo: "#new",
        shadowRoots: ["x-form"],
      });
    },
    expect: candidate("REL4-03", element),
  },
  {
    id: "frame-not-entered",
    last: "4.29.18",
    fixed: "4.29.19",
    wordings: STEP_GONE,
    world: (w) => inFrame(w, flowStep(w), true),
    expect: candidate("REL4-04", element),
  },
  {
    id: "step-passed-over",
    last: "4.29.8",
    fixed: "4.29.9",
    wordings: [
      `the workflow "${LEAD}" skips a step`,
      `workflow "${LEAD}" skips step 2`,
    ],
    world: (w) => {
      flowStep(w).multipleAdvanceOn = ["INPUT_ELEMENT", "CHANGE_ELEMENT"];
      inFrame(w, flowStep(w), false);
    },
    expect: candidate("REL4-05", element),
  },
  {
    id: "frame-scrolled-sideways",
    last: "4.29.19",
    fixed: "4.29.20",
    wordings: [
      'the "Owner help" tooltip is in the wrong place',
      'the "Owner help" tooltip is shifted to the right',
    ],
    world: (w) => inFrame(w, item(w, "tooltip.json"), false, "tooltip-5101"),
    expect: candidate("REL4-06", element),
  },
];

const onRelease = {
  "5.x": (world, release) => {
    world.playerRelease = release;
  },
  "4.x": (world, clientVersion) => {
    world.page4x.snippet = { selfHosted: null, regExpUrl: null, clientVersion };
  },
};

const pairs = (version, defects) =>
  defects.flatMap(({ id, last, fixed, world, expect, ...more }) => {
    const base = { ...more, version, family: "Player release" };
    const at = (release) => (w) => {
      world(w);
      onRelease[version](w, release);
    };
    const name = `${version[0]}x-release-${id}`;
    return [
      { ...base, id: name, world: at(last), expect },
      {
        ...base,
        id: `${name}-fixed`,
        trap: "the same content on the first release with the fix",
        world: at(fixed),
        expect: { route: expect.route, not: [expect.ruleId] },
      },
    ];
  });

export const CASES_RELEASES = [
  ...pairs("5.x", DEFECTS),
  ...pairs("4.x", DEFECTS_4X),
];
