import { id, STEPS_FILE, segment5x } from "./worlds.mjs";

/** A step's own button that opens something which is not published, or not open to this user. */
const ROUTE = "content-not-visible";
const wordings = [
  'the button in step 2 of the "Create a lead" workflow does nothing',
  "clicking the custom button on a step of Create a lead does nothing",
  "the link in the Create a lead workflow step does not open anything",
];
const OTHER = { "5.x": id("c", 2), "4.x": 1002 };
const GONE = { "5.x": id("c", 77), "4.x": 9077 };

const button = (w, target, type) => {
  if (w.version === "5.x") {
    w.files[STEPS_FILE][1].ctas = [
      {
        id: id("9", 1),
        actionType: "OKAY",
        buttonStyle: "PRIMARY",
        buttonAlignment: "RIGHT",
        displayAs: "LINK",
        launcherType: type ?? "WORKFLOW_STEP",
        target: { toolId: target, stepId: id("3", 1) },
        locales: [{ locale: "en", label: "See the report" }],
      },
    ];
    return;
  }
  w.files["flow-1001.json"][1].CTA = [
    {
      id: "cta-1",
      actionType: "External",
      label: "See the report",
      isDismiss: false,
      isHide: false,
      tool: { toolType: type ?? 0, toolId: target, stepId: 1 },
    },
  ];
};

const cases = (version) => {
  const v = version[0];
  const of = (name, world, expect, more = {}) => ({
    id: `${v}x-step-button-${name}`,
    version,
    family: "Steps",
    wordings,
    trap: "the button looks right; the player says nothing on the page",
    world,
    expect: { route: ROUTE, ...expect },
    ...more,
  });
  return [
    of("target-unpublished", (w) => button(w, GONE[version]), {
      ruleId: `SB${v}-01`,
      status: "issue",
      mentions: ["See the report", "Step 2"],
    }),
    of(
      "content-unpublished",
      (w) => button(w, GONE[version], version === "5.x" ? "URL" : 1),
      { ruleId: `SB${v}-01`, status: "issue", mentions: ["content"] },
    ),
    of(
      "healthy",
      (w) => {
        button(w, OTHER[version]);
        if (w.version === "4.x")
          w.files["segments.json"][0].flows = [1001, 1002];
      },
      {
        not: [`SB${v}-01`, `SB${v}-02`],
      },
    ),
    of(
      "not-said",
      (w) => button(w, GONE[version]),
      { not: [`SB${v}-01`] },
      {
        wordings: [
          "the Create a lead workflow does not start",
          "the Next button in step 2 of Create a lead does nothing",
        ],
        trap: "a broken button is not why the workflow does not start",
      },
    ),
  ];
};

export const CASES_STEP_BUTTONS = [
  ...cases("5.x"),
  ...cases("4.x"),
  {
    id: "5x-step-button-target-in-a-segment",
    version: "5.x",
    family: "Steps",
    wordings,
    trap: "published, but only for some users",
    world: (w) => {
      button(w, OTHER["5.x"]);
      w.files["segment.json"] = [segment5x("workflowIds", OTHER["5.x"])];
      w.storage = { role: "support" };
    },
    expect: {
      route: ROUTE,
      ruleId: "SB5-02",
      status: "issue",
      mentions: ["Create a lead report"],
    },
  },
  {
    id: "4x-step-button-target-not-translated",
    version: "4.x",
    family: "Steps",
    wordings,
    trap: "published, but the flow has no name in the reader's language",
    world: (w) => {
      button(w, OTHER["4.x"]);
      w.files["flow.json"][1].name = { 7: "Rapport" };
      w.files["langs.json"] = [{ id: 1, code: "en", name: "English" }];
    },
    expect: {
      route: ROUTE,
      ruleId: "SB4-01",
      status: "issue",
      mentions: ["Rapport"],
    },
  },
];
