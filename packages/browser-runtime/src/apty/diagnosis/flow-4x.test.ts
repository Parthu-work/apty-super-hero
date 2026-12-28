import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom, snippet4x } from "./diagnosis-test-utils";
import { flow4x, runFlow4x } from "./flow-4x";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";

const PAGE = "https://crm.example.com/leads/42";
const NOW = Date.parse("2026-11-29T12:00:00Z");
const DAY = 86_400_000;

type Files = Record<string, unknown>;

const LANGS = [
  { id: 1, code: "en", default: true },
  { id: 3, code: "fr" },
];

const basePage: PageFacts4x = {
  url: PAGE,
  storedLocale: null,
  htmlLang: "en",
  sessionFractions: null,
  persistentFractions: null,
};

function run(
  query: string | undefined,
  symptoms: SymptomId[],
  change?: (f: Files) => void,
  page: PageFacts4x = basePage,
): GroupOutput {
  const files = capture("content-4x");
  files["langs.json"] = LANGS;
  change?.(files);
  return runFlow4x({
    evidence: evidenceFrom(files),
    symptoms,
    query,
    page,
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const rowsOf = (out: GroupOutput, ruleId: string) =>
  out.rows.filter((r) => r.ruleId === ruleId);
const flows = (f: Files) => f["flow.json"] as Rec[];
const flowOf = (f: Files, id: number) =>
  flows(f).find((x) => x.id === id) as Rec;
const flag = (f: Files, name: string, status: unknown) => {
  f["feature-flag.json"] = {
    ...(f["feature-flag.json"] as Rec),
    [name]: { key: name, status },
  };
};
const sales = (
  key: string,
): { known: true; value: unknown } | { known: false; why: string } =>
  key === "role"
    ? { known: true, value: "sales" }
    : { known: false, why: "unread" };

/** A-3/A-4: rule 77 with every kind of input the player resolves. */
const RULE_77_POOL = {
  customScriptPool: {
    a: { script: "return true", metaData: { customScriptResult: false } },
    b: { script: "return window.FIXTURE_flag", metaData: {} },
  },
  elementPool: {
    save: {
      elementIdentificationType: 4,
      XPath: "//button[@id='save']",
      label: { text: "FIXTURE Save", type: 1 },
    },
    cancel: {
      elementIdentificationType: 3,
      CSS: "#cancel",
      label: { text: "FIXTURE Cancel", type: 1 },
    },
    picked: { label: { text: "FIXTURE Picked", type: 1 } },
    framed: {
      elementIdentificationType: 4,
      XPath: "//a",
      IFramePath: "frame-1",
      label: { text: "FIXTURE Framed", type: 1 },
    },
  },
  windowPool: { "FIXTURE.role": "FIXTURE.role" },
  timeOutPool: [30],
};
const withRule77Pool = (f: Files) => {
  f["rules.json"] = [
    {
      id: 77,
      name: "FIXTURE sales role",
      rule: {},
      ruleContextPool: RULE_77_POOL,
      executeOn: "pageLoad",
      attachedTools: [],
    },
  ];
};
const RULE_77_PAGE: PageFacts4x = {
  ...basePage,
  elements: { "rule:77:save": "absent", "rule:77:cancel": "present" },
};

function expectRule77Inputs(reason: string | undefined) {
  expect(reason).toContain(
    "a custom script always returns true (decided by reading the script)",
  );
  expect(reason).toContain(
    'element "FIXTURE Save" (XPath) is not on this page',
  );
  expect(reason).toContain(
    'element "FIXTURE Cancel" (CSS, the page\'s own lookup; likely) is on the page and visible',
  );
  expect(reason).toContain("a custom script (code the Agent does not run)");
  expect(reason).toContain(
    'element "FIXTURE Picked" (found by element selection',
  );
  expect(reason).toContain('element "FIXTURE Framed" (in a frame');
  expect(reason).toContain("window variable FIXTURE.role");
  expect(reason).toContain("an inactivity timer");
  // A8: a script's text never reaches a row.
  expect(reason).not.toContain("return true");
  expect(reason).not.toContain("FIXTURE_flag");
}

describe("4.x flow groups: the list (WP9)", () => {
  it("F4-01: a flow not in flow.json fails; a found one passes; several ask which", () => {
    expect(row(run("Nope", ["S-LIST"]), "FL4-F4-01")?.status).toBe("fail");
    expect(row(run("Create a lead", ["S-LIST"]), "FL4-F4-01")?.status).toBe(
      "pass",
    );
    expect(row(run("a", ["S-LIST"]), "FL4-F4-01")?.status).toBe("unknown");
  });

  it.each([
    "S-LAUNCHER",
    "S-TOOLTIP",
    "S-KC",
  ] as const)("F4-01: %s names an item flow.json never holds, so no flow row", (symptom) => {
    expect(run("Start the tour", [symptom]).rows).toEqual([]);
    expect(row(run("Nope", [symptom, "S-LAUNCH"]), "FL4-F4-01")?.status).toBe(
      "fail",
    );
  });

  it("F4-01 shows in the first group the symptom runs, so S-STEP still names a missing flow", () => {
    expect(row(run("Nope", ["S-STEP"]), "FL4-F4-01")?.group).toBe("Steps");
  });

  it("F4-03: no name in the page's locale fails the list; a name passes; an unread language is ?", () => {
    expect(
      row(
        run("Create a lead", ["S-LIST"], undefined, {
          ...basePage,
          htmlLang: "fr",
        }),
        "FL4-F4-03",
      )?.status,
    ).toBe("fail");
    expect(row(run("Create a lead", ["S-LIST"]), "FL4-F4-03")?.status).toBe(
      "pass",
    );
    expect(
      row(
        run("Create a lead", ["S-LIST"], undefined, { url: PAGE }),
        "FL4-F4-03",
      )?.status,
    ).toBe("unknown");
  });

  it("F4-04 / F4-79: schedules hide outside the window, with no time zone, or an invalid one", () => {
    const sched = (extra: Rec) => (f: Files) =>
      Object.assign(flowOf(f, 18515), { scheduleEnabled: true, ...extra });
    const past = {
      fromDate: new Date(NOW - 10 * DAY).toISOString(),
      toDate: new Date(NOW - 5 * DAY).toISOString(),
      timeZone: "Local",
    };
    expect(
      row(run("Create a lead", ["S-LIST"], sched(past)), "FL4-F4-04")?.status,
    ).toBe("fail");
    const inside = { ...past, toDate: new Date(NOW + 5 * DAY).toISOString() };
    expect(
      row(run("Create a lead", ["S-LIST"], sched(inside)), "FL4-F4-04")?.status,
    ).toBe("pass");
    expect(
      row(
        run("Create a lead", ["S-LIST"], sched({ ...inside, timeZone: "" })),
        "FL4-F4-79",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run(
          "Create a lead",
          ["S-LIST"],
          sched({ ...inside, timeZone: "Mars/Base" }),
        ),
        "FL4-F4-79",
      )?.status,
    ).toBe("fail");
    const edge = { ...inside, toDate: new Date(NOW + DAY / 2).toISOString() };
    expect(
      row(run("Create a lead", ["S-LIST"], sched(edge)), "FL4-F4-04")?.status,
    ).toBe("unknown");
    const noDates = { timeZone: "Asia/Kolkata" };
    expect(
      row(run("Create a lead", ["S-LIST"], sched(noDates)), "FL4-F4-04")
        ?.status,
    ).toBe("pass");
  });

  it("F4-05: hideInWidget fails; not hidden passes", () => {
    expect(row(run("Close a deal", ["S-LIST"]), "FL4-F4-05")?.status).toBe(
      "fail",
    );
    expect(row(run("Create a lead", ["S-LIST"]), "FL4-F4-05")?.status).toBe(
      "pass",
    );
  });

  it("F4-08 / D-29: an untranslated tag hides the flow only with group content on", () => {
    const tagged = (on: boolean, name: unknown) => (f: Files) => {
      flag(f, "clientGroupContent", on);
      f["tags.json"] = [{ id: 9, name, flows: [18515] }];
    };
    expect(
      row(
        run("Create a lead", ["S-LIST"], tagged(true, { "3": "Ventes" })),
        "FL4-F4-08",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run("Create a lead", ["S-LIST"], tagged(true, { "1": "Sales" })),
        "FL4-F4-08",
      ),
    ).toMatchObject({
      status: "unknown",
      label: expect.stringContaining("under the tag Sales"),
    });
    expect(
      row(
        run("Create a lead", ["S-LIST"], tagged(false, { "3": "Ventes" })),
        "FL4-F4-08",
      )?.label,
    ).toContain("do not apply");
  });

  it("F4-02: decided on the page with the segment evaluator, labelled for this browser session", () => {
    const pageSales = { ...basePage, metadata: sales };
    const inSegment = run(
      "Create a lead",
      ["S-LIST"],
      (f) => {
        ((f["segments.json"] as Rec[])[1] as Rec).conditions = [];
      },
      pageSales,
    );
    expect(row(inSegment, "FL4-F4-02")?.status).toBe("pass");
    expect(row(inSegment, "FL4-F4-02")?.label).toContain(
      "for this browser session",
    );
    const notListed = run(
      "Log a call",
      ["S-LIST"],
      (f) => {
        ((f["segments.json"] as Rec[])[1] as Rec).conditions = [];
      },
      pageSales,
    );
    expect(row(notListed, "FL4-F4-02")?.status).toBe("fail");
    const open = run("Log a call", ["S-LIST"]);
    expect(row(open, "FL4-F4-02")?.status).toBe("unknown");
    expect(open.causes.find((c) => c.ruleId === "FL4-F4-02")?.kind).toBe(
      "candidate",
    );
  });

  it("F4-06: a visibility rule is a candidate with its action; a rule missing from rules.json never hides", () => {
    const out = run("Log a call", ["S-LIST"]);
    expect(row(out, "FL4-F4-06")?.status).toBe("unknown");
    expect(row(out, "FL4-F4-06")?.reason).toContain("action Show");
    expect(row(run("Book a meeting", ["S-LIST"]), "FL4-F4-06")?.status).toBe(
      "pass",
    );
    expect(row(run("Create a lead", ["S-LIST"]), "FL4-F4-06")).toBeUndefined();
  });

  it("A-3/A-4 (4.x): the visibility rule's inputs are decided without running anything; its truth stays the player's (D6.7)", () => {
    const out = run("Log a call", ["S-LIST"], withRule77Pool, RULE_77_PAGE);
    expect(row(out, "FL4-F4-06")?.status).toBe("unknown");
    expectRule77Inputs(row(out, "FL4-F4-06")?.reason);
    const injected = run("Log a call", ["S-LIST"], withRule77Pool, {
      ...RULE_77_PAGE,
      mode: "injected",
    });
    expect(row(injected, "FL4-F4-06")?.reason).toContain(
      "a custom script always returns true",
    );
    // No pool, no inputs sentence.
    expect(
      row(run("Log a call", ["S-LIST"]), "FL4-F4-06")?.reason,
    ).not.toContain("Its inputs");
  });
});

const TRIGGER = (rule: number, frequency?: string, extra: Rec = {}) => ({
  id: 1,
  isDecisionStep: false,
  attachedRule: {
    id: rule,
    ruleAction: {
      type: "AutoTrigger",
      toolDetails: { toolId: 18515, stepId: 1 },
      metaData: { action: "Activate", frequency, ...extra },
    },
  },
});

const fractions = (time: number, userId = "u1") =>
  JSON.stringify({
    fractions: [
      {
        path: "userDetailsState.userData",
        state: { type: "letznavId", id: userId },
      },
      {
        path: "userDetailsState.userPreferences",
        state: {
          [userId]: {
            toolsCompletionProgress: {
              autoTriggerData: { flows: { 18515: { 1: time } } },
            },
          },
        },
      },
    ],
  });

const withTrigger =
  (frequency?: string, extra: Rec = {}) =>
  (f: Files) => {
    flowOf(f, 18515).stepsAttachedRules = [TRIGGER(77, frequency, extra)];
    (f["app-data.json"] as Rec).userIdentification = { type: "letznavId" };
  };

describe("4.x flow groups: auto-trigger and its history (WP9)", () => {
  it("F4-20: no auto-trigger rule fails; one is a candidate decided by the rule engine; a missing rule fails", () => {
    expect(row(run("Create a lead", ["S-AUTO"]), "AT4-F4-20")?.status).toBe(
      "fail",
    );
    expect(
      row(run("Create a lead", ["S-AUTO"], withTrigger("Once")), "AT4-F4-20")
        ?.status,
    ).toBe("unknown");
    const missing = run("Create a lead", ["S-AUTO"], (f) => {
      withTrigger("Once")(f);
      f["rules.json"] = [];
    });
    expect(row(missing, "AT4-F4-20")?.status).toBe("fail");
  });

  it("the auto-trigger may start another flow than the one it is on, or one that is gone", () => {
    const starts = (toolId: number) =>
      row(
        run("Create a lead", ["S-AUTO"], (f) => {
          withTrigger("Once")(f);
          const [trigger] = flowOf(f, 18515).stepsAttachedRules as Rec[];
          const attached = (trigger as Rec).attachedRule as Rec;
          attached.ruleAction = {
            ...(attached.ruleAction as Rec),
            toolDetails: { toolType: "workflow", toolId },
          };
        }),
        "AT4-01",
      );
    expect(starts(18515)?.status ?? "pass").toBe("pass");
    expect(starts(987654)).toMatchObject({
      status: "fail",
      reason: expect.stringMatching(/987654, which is not published/),
    });
  });

  it("A-3/A-4 (4.x): the auto-trigger rule's inputs are named on its row", () => {
    const out = run(
      "Create a lead",
      ["S-AUTO"],
      (f) => {
        withTrigger("Once")(f);
        withRule77Pool(f);
      },
      RULE_77_PAGE,
    );
    expect(row(out, "AT4-F4-20")?.status).toBe("unknown");
    expectRule77Inputs(row(out, "AT4-F4-20")?.reason);
  });

  it("F4-21 / F4-68: a stored trigger means never again, daily included; no record passes", () => {
    const daily = run("Create a lead", ["S-AUTO"], withTrigger("Once A Day"), {
      ...basePage,
      persistentFractions: fractions(NOW - 3 * DAY),
    });
    expect(row(daily, "AT4-F4-21")?.status).toBe("fail");
    expect(row(daily, "AT4-F4-21")?.reason).toContain(
      "will not auto-start again",
    );
    const fix = daily.causes.find((c) => c.ruleId === "AT4-F4-21")?.fix;
    expect(fix).toContain("private window or a fresh browser profile");
    expect(fix).not.toMatch(/clear/i);
    const once = run("Create a lead", ["S-AUTO"], withTrigger(undefined), {
      ...basePage,
      persistentFractions: fractions(NOW - DAY),
    });
    expect(row(once, "AT4-F4-68")?.status).toBe("fail");
    const fresh = run("Create a lead", ["S-AUTO"], withTrigger("Once A Day"));
    expect(row(fresh, "AT4-F4-68")?.status).toBe("pass");
  });

  it("F4-67: the history is this browser's local storage; unreadable storage is ?", () => {
    const out = run("Create a lead", ["S-AUTO"], withTrigger("Once"), {
      ...basePage,
      persistentFractions: "{bad",
    });
    expect(row(out, "AT4-F4-67")?.status).toBe("unknown");
    expect(
      row(run("Create a lead", ["S-AUTO"], withTrigger("Once")), "AT4-F4-67")
        ?.group,
    ).toBe("User history");
  });

  it("F4-66: no user identification means no auto-trigger; a custom key is ?", () => {
    const none = run("Create a lead", ["S-AUTO"], (f) => {
      flowOf(f, 18515).stepsAttachedRules = [TRIGGER(77, "Once")];
    });
    expect(row(none, "AT4-F4-66")?.status).toBe("fail");
    const custom = run("Create a lead", ["S-AUTO"], (f) => {
      withTrigger("Once")(f);
      (f["app-data.json"] as Rec).userIdentification = {
        type: "Custom",
        value: "email",
      };
    });
    expect(row(custom, "AT4-F4-66")?.status).toBe("unknown");
    expect(
      row(run("Create a lead", ["S-AUTO"], withTrigger("Once")), "AT4-F4-66")
        ?.status,
    ).toBe("pass");
  });

  it("F4-69: an earlier auto-triggering flow can fire first; an untranslated target errors and is recorded", () => {
    const earlier = run("Log a call", ["S-AUTO"], (f) => {
      withTrigger("Once")(f);
      flowOf(f, 18517).stepsAttachedRules = [TRIGGER(77, "Once")];
    });
    expect(
      rowsOf(earlier, "AT4-F4-69").some((r) => r.status === "unknown"),
    ).toBe(true);
    const untranslated = run("Create a lead", ["S-AUTO"], withTrigger("Once"), {
      ...basePage,
      htmlLang: "fr",
    });
    expect(
      rowsOf(untranslated, "AT4-F4-69").some((r) => r.status === "fail"),
    ).toBe(true);
    expect(
      rowsOf(
        run("Create a lead", ["S-AUTO"], withTrigger("Once")),
        "AT4-F4-69",
      ),
    ).toEqual([]);
  });

  it("F4-70 / F4-22: a running flow in this tab blocks; a delay is a candidate", () => {
    const session = JSON.stringify({
      fractions: [
        { path: "playFlowState.currentFlowId", state: 18516 },
        { path: "playFlowState.currentStepId", state: 4 },
      ],
    });
    expect(
      row(
        run("Create a lead", ["S-AUTO"], withTrigger("Once"), {
          ...basePage,
          sessionFractions: session,
        }),
        "AT4-F4-70",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run("Create a lead", ["S-AUTO"], withTrigger("Once", { delay: 5 })),
        "AT4-F4-70",
      )?.status,
    ).toBe("unknown");
    expect(
      row(run("Create a lead", ["S-AUTO"], withTrigger("Once")), "AT4-F4-70")
        ?.status,
    ).toBe("info");
  });

  it("F4-76: an auto-trigger naming a step the flow no longer has fails", () => {
    const stale = run("Create a lead", ["S-AUTO"], (f) => {
      withTrigger("Once")(f);
      (
        (flowOf(f, 18515).stepsAttachedRules as Rec[])[0]?.attachedRule as Rec
      ).ruleAction = {
        type: "AutoTrigger",
        toolDetails: { toolId: 18515, stepId: 99 },
        metaData: {},
      };
    });
    expect(row(stale, "FL4-F4-76")?.status).toBe("fail");
    expect(
      row(run("Create a lead", ["S-AUTO"], withTrigger("Once")), "FL4-F4-76"),
    ).toBeUndefined();
  });
});

const STEPS = (over: Rec[] = []) =>
  [
    { id: 1, elementIdentificationType: 3, CSS: "#name", stepType: "Attached" },
    {
      id: 2,
      elementIdentificationType: 4,
      XPath: "//button",
      stepType: "Attached",
    },
  ].map((s, i) => ({ ...s, ...(over[i] ?? {}) }));

describe("4.x flow groups: launch and steps (WP9)", () => {
  it("F4-23: an empty steps file cancels silently; a list passes; publishing off uses the legacy API", () => {
    const empty = run("Create a lead", ["S-LAUNCH"], (f) => {
      f["flow-18515.json"] = [];
    });
    expect(row(empty, "FL4-F4-23")?.status).toBe("fail");
    expect(row(run("Create a lead", ["S-LAUNCH"]), "FL4-F4-23")?.status).toBe(
      "pass",
    );
    const legacy = run("Create a lead", ["S-STEP"], (f) =>
      flag(f, "publishingSystem", false),
    );
    expect(row(legacy, "FL4-F4-23")?.label).toContain("legacy server");
  });

  it("F4-23: an untranslated name shows the error, which broken-workflow recovery silences", () => {
    const fr = { ...basePage, htmlLang: "fr" };
    const rowsFr = rowsOf(
      run("Create a lead", ["S-LAUNCH"], undefined, fr),
      "FL4-F4-23",
    );
    expect(
      rowsFr.some(
        (r) => r.status === "fail" && r.reason?.includes("flow-error"),
      ),
    ).toBe(true);
    const silent = rowsOf(
      run(
        "Create a lead",
        ["S-LAUNCH"],
        (f) => flag(f, "brokenWorkflowRecovery", true),
        fr,
      ),
      "FL4-F4-23",
    );
    expect(silent.some((r) => r.reason?.includes("suppressed"))).toBe(true);
  });

  it("F4-27: an unknown permalink fails silently; a known one passes; a malformed one is rejected", () => {
    const withExt = (f: Files) => {
      flowOf(f, 18515).externalUniqueId = "WF-abc123X";
    };
    const unknown = run("Create a lead", ["S-LAUNCH"], withExt, {
      ...basePage,
      url: `${PAGE}?aptyref=WF-zzz999Y`,
    });
    expect(row(unknown, "FL4-F4-27")?.status).toBe("fail");
    const known = run("Create a lead", ["S-LAUNCH"], withExt, {
      ...basePage,
      url: `${PAGE}?aptyref=WF-abc123X`,
    });
    expect(row(known, "FL4-F4-27")?.status).toBe("pass");
    expect(row(known, "FL4-F4-83")?.status).toBe("unknown");
    const bad = run("Create a lead", ["S-LAUNCH"], withExt, {
      ...basePage,
      url: `${PAGE}?aptyref=WF-ab`,
    });
    expect(row(bad, "FL4-F4-27")?.status).toBe("fail");
    expect(
      row(run("Create a lead", ["S-LAUNCH"], withExt), "FL4-F4-27"),
    ).toBeUndefined();
  });

  it("D-32 (workflows only): a letznavref key in the last ? part opens the flow; a KC or AN link is not a workflow row", () => {
    const withExt = (f: Files) => {
      flowOf(f, 18515).externalUniqueId = "WF-abc123X";
    };
    const legacy = run("Create a lead", ["S-LAUNCH"], withExt, {
      ...basePage,
      url: `${PAGE}?a=1?x_letznavref=WF-abc123X`,
    });
    expect(row(legacy, "FL4-F4-27")?.status).toBe("pass");
    for (const kind of ["KC", "AN"]) {
      expect(
        row(
          run("Create a lead", ["S-LAUNCH"], withExt, {
            ...basePage,
            url: `${PAGE}?aptyref=${kind}-abc123X`,
          }),
          "FL4-F4-27",
        ),
      ).toBeUndefined();
    }
  });

  it("D-33: on autopilot each step acts by its first advance type; the rest wait for the user", () => {
    const autopilot = (f: Files) => {
      flowOf(f, 18515).enableAutopilot = true;
      f["flow-18515.json"] = [
        { id: 1, title: "Open", multipleAdvanceOn: ["CLICK_ELEMENT"] },
        {
          id: 2,
          title: "Name",
          multipleAdvanceOn: ["INPUT_ELEMENT"],
          autoPilotInputType: "Fill and Continue",
        },
        {
          id: 3,
          title: "Note",
          multipleAdvanceOn: ["INPUT_ELEMENT"],
          autoPilotInputType: "No auto-fill",
        },
        {
          id: 4,
          title: "Type",
          multipleAdvanceOn: ["CHANGE_ELEMENT"],
          isAutoPilotDropdownEnabled: true,
        },
        { id: 5, title: "Next", multipleAdvanceOn: ["CLICK_NEXT"] },
      ];
    };
    const out = run("Create a lead", ["S-STEP"], autopilot);
    const d33 = row(out, "FL4-D-33");
    expect(d33?.status).toBe("info");
    expect(d33?.label).toBe(
      "On autopilot: steps 1, 2 act by themselves; step 4 tries its dropdown value; steps 3, 5 wait for the user",
    );
    const off = run("Create a lead", ["S-STEP"], (f) => {
      autopilot(f);
      flowOf(f, 18515).enableAutopilot = false;
    });
    expect(row(off, "FL4-D-33")).toBeUndefined();
    // url-helpers.ts:38-47: autopilot=true on the page's link turns it on whatever the flow's setting.
    const byLink = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        autopilot(f);
        flowOf(f, 18515).enableAutopilot = false;
      },
      { ...basePage, url: `${PAGE}?aptyref=WF-abc123X&autopilot=true` },
    );
    expect(row(byLink, "FL4-D-33")?.status).toBe("info");
  });

  it("F4-31 / F4-32 / F4-71: CSS and XPath steps are decided by the page probe", () => {
    const setSteps = (f: Files) => {
      f["flow-18515.json"] = STEPS();
    };
    const page = (
      elements: Record<string, "present" | "not_visible" | "absent">,
    ) => ({ ...basePage, elements });
    const absent = run(
      "Create a lead",
      ["S-STEP"],
      setSteps,
      page({ "1": "present", "2": "absent" }),
    );
    // AUDIT-CORRECTIONS D6.3: a CSS match on the page is a candidate (A-5 4.x).
    expect(rowsOf(absent, "FL4-F4-32").map((r) => r.status)).toEqual([
      "unknown",
      "fail",
    ]);
    expect(
      absent.rows.find((r) => r.ruleId === "FL4-F4-32" && r.status === "fail")
        ?.reason,
    ).toContain("WorkFlow Error");
    const covered = run(
      "Create a lead",
      ["S-STEP"],
      setSteps,
      page({ "1": "not_visible", "2": "present" }),
    );
    expect(row(covered, "FL4-F4-71")?.status).toBe("unknown");
    expect(covered.causes.find((c) => c.ruleId === "FL4-F4-71")?.kind).toBe(
      "candidate",
    );
    const coveredXPath = run(
      "Create a lead",
      ["S-STEP"],
      setSteps,
      page({ "1": "present", "2": "not_visible" }),
    );
    expect(row(coveredXPath, "FL4-F4-71")?.status).toBe("fail");
    const unprobed = run("Create a lead", ["S-STEP"], setSteps);
    expect(
      rowsOf(unprobed, "FL4-F4-31").every((r) => r.status === "unknown"),
    ).toBe(true);
  });

  it("F4-93: a step selector on text or a localized attribute is a language risk when the flow has several languages", () => {
    const setSteps = (f: Files) => {
      f["flow-18515.json"] = STEPS([
        { CSS: 'button[title="Save"]' },
        { elementIdentificationType: 5, jQuerySelector: 'a:contains("Next")' },
      ]);
    };
    const out = run("Create a lead", ["S-STEP"], setSteps, {
      ...basePage,
      elements: { "1": "present" },
    });
    const [css, jquery] = rowsOf(out, "FL4-F4-93");
    expect(css).toMatchObject({ status: "info", group: "Element" });
    expect(css?.label).toContain("reads title");
    expect(css?.reason).toContain("2 languages (en, fr)");
    expect(jquery).toMatchObject({ status: "unknown" });
    expect(jquery?.label).toContain("reads visible text");
    expect(out.causes.find((c) => c.ruleId === "FL4-F4-93")?.kind).toBe(
      "candidate",
    );
    expect(JSON.stringify(out)).not.toContain("Next");

    const oneLanguage = run("Create a lead", ["S-STEP"], (f) => {
      setSteps(f);
      f["langs.json"] = [{ id: 1, code: "en" }];
    });
    expect(rowsOf(oneLanguage, "FL4-F4-93")).toEqual([]);
  });

  it("ADM4-03 on the step's element: a condition on the element above it is a candidate, read where the player looks", () => {
    const setSteps = (f: Files) => {
      f["flow-18515.json"] = STEPS([{ CSS: "button.save" }]);
      const appData = f["app-data.json"] as Record<string, unknown>;
      appData.config = {
        ...(appData.config as Record<string, unknown>),
        customConfig: {
          ignoreDOMConditions: [
            { key: "class", relation: "is_in_list", value: ["live-row"] },
          ],
        },
      };
    };
    const out = run("Create a lead", ["S-STEP"], setSteps, {
      ...basePage,
      elements: { "1": "present" },
      chains: {
        "1": {
          elements: [
            { tag: "button", id: "", className: "save" },
            { tag: "div", id: "", className: "form live-row" },
            { tag: "body", id: "", className: "" },
          ],
        },
      },
    });
    const [row] = rowsOf(out, "LD4-ADM4-03");
    expect(row).toMatchObject({
      status: "unknown",
      group: "Element",
      label:
        "Step 1: an Ignore DOM events condition matches the element above it",
    });
    expect(out.causes.find((c) => c.ruleId === "LD4-ADM4-03")?.kind).toBe(
      "candidate",
    );
  });

  it("F4-89 / F4-90 / F4-91: shadow roots replace a CSS step's absent row, check a picked step's hosts, and name the support flag once", () => {
    const setSteps = (f: Files) => {
      f["flow-18515.json"] = STEPS([
        {},
        {
          elementIdentificationType: 1,
          attachTo: "button.go",
          shadowRoots: ["x-form"],
        },
      ]);
    };
    const page = (
      shadow: PageFacts4x["shadow"],
      mode: PageFacts4x["mode"] = "injected",
    ): PageFacts4x => ({
      ...basePage,
      mode,
      elements: { "1": "absent" },
      shadow,
    });
    const both = {
      "1": {
        brokenHost: null,
        state: "absent" as const,
        openMatches: 1,
        closedMatches: 0,
      },
      "2": {
        brokenHost: null,
        state: "present" as const,
        openMatches: 0,
        closedMatches: 0,
      },
    };
    const off = run("Create a lead", ["S-STEP"], setSteps, page(both));
    expect(row(off, "FL4-F4-90")).toMatchObject({ status: "unknown" });
    expect(rowsOf(off, "FL4-F4-32")).toEqual([]);
    expect(row(off, "FL4-F4-89")?.status).toBe("pass");
    expect(rowsOf(off, "FL4-F4-91")).toHaveLength(1);
    expect(row(off, "FL4-F4-91")).toMatchObject({ status: "unknown" });
    expect(row(off, "FL4-F4-91")?.label).toMatch(/^Step 2:/);

    const on = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        setSteps(f);
        flag(f, "shadowRootsPlayer", true);
        (f["app-data.json"] as Rec).config = {
          customConfig: { baseTag: "FIXTURE", isShadowDOMSupportEnabled: true },
        };
      },
      page(both),
    );
    expect(row(on, "FL4-F4-90")?.status).toBe("info");
    expect(row(on, "FL4-F4-91")?.status).toBe("pass");
    expect(row(on, "FL4-F4-91")?.label).toMatch(/^Step 1, Step 2:/);

    const plain = run(
      "Create a lead",
      ["S-STEP"],
      setSteps,
      page({ "1": { ...both["1"], openMatches: 0 } }),
    );
    expect(row(plain, "FL4-F4-32")).toMatchObject({ status: "unknown" });
    expect(row(plain, "FL4-F4-90")).toBeUndefined();
    expect(row(plain, "FL4-F4-91")).toBeUndefined();
  });

  it("F4-31: a step with no selector fails; element selection and custom script stay ?", () => {
    const out = run("Create a lead", ["S-STEP"], (f) => {
      f["flow-18515.json"] = STEPS([
        { CSS: "" },
        { elementIdentificationType: 2, customScript: "return x" },
      ]);
    });
    const r = rowsOf(out, "FL4-F4-31");
    expect(r[0]?.status).toBe("fail");
    expect(r[1]?.reason).toContain("does not run");
  });

  describe("A-5 (4.x): S-LAUNCH checks the start step's element", () => {
    const launch = (
      first: Rec,
      elements: PageFacts4x["elements"] = {},
      more: (f: Files) => void = () => undefined,
    ) =>
      run(
        "Create a lead",
        ["S-LAUNCH"],
        (f) => {
          f["flow-18515.json"] = STEPS([first]);
          more(f);
        },
        { ...basePage, elements },
      );
    const startRows = (out: GroupOutput) =>
      out.rows.filter((r) => r.label.startsWith("The start step (step 1)"));

    it("decides an XPath start step: not on the page fails", () => {
      const out = launch(
        { elementIdentificationType: 4, XPath: "//a[@id='go']" },
        { "1": "absent", "2": "present" },
      );
      const [element] = startRows(out).filter((r) => r.ruleId === "FL4-F4-32");
      expect(element?.status).toBe("fail");
      expect(element?.label).toBe(
        "The start step (step 1): element not on this page",
      );
      expect(element?.evidence).toEqual(["XPath: //a[@id='go']"]);
    });

    it("leaves a CSS start step a candidate: the player selects CSS with extension-core (AUDIT D6.3)", () => {
      const absent = startRows(launch({}, { "1": "absent" })).find(
        (r) => r.ruleId === "FL4-F4-32",
      );
      expect(absent).toMatchObject({
        status: "unknown",
        label:
          "The start step (step 1): CSS selector matches nothing on this page",
      });
      expect(absent?.reason).toContain("selection library");
      const causeOf = (out: GroupOutput, ruleId: string) =>
        out.causes.find((c) => c.ruleId === ruleId && c.subject === "1");
      expect(causeOf(launch({}, { "1": "absent" }), "FL4-F4-32")?.kind).toBe(
        "candidate",
      );
      const coveredRun = launch({}, { "1": "not_visible" });
      expect(
        startRows(coveredRun).find((r) => r.ruleId === "FL4-F4-71")?.status,
      ).toBe("unknown");
      expect(causeOf(coveredRun, "FL4-F4-71")?.kind).toBe("candidate");
      const foundRun = launch({}, { "1": "present" });
      expect(
        startRows(foundRun).find((r) => r.ruleId === "FL4-F4-32")?.status,
      ).toBe("unknown");
      expect(causeOf(foundRun, "FL4-F4-32")).toBeUndefined();
    });

    it("decides a custom script start step only when the script returns a literal (A-3)", () => {
      const constant = startRows(
        launch({ elementIdentificationType: 2, customScript: "return null" }),
      ).find((r) => r.ruleId === "FL4-F4-32");
      expect(constant?.status).toBe("fail");
      expect(constant?.reason).toContain("decided by reading the script");
      expect(JSON.stringify(constant)).not.toContain("return null");
      const open = startRows(
        launch({
          elementIdentificationType: 2,
          customScript: "return document.querySelector('#go')",
        }),
      ).find((r) => r.ruleId === "FL4-F4-31");
      expect(open?.status).toBe("unknown");
    });

    it("starts at step 1 when no milestone page can be active, else says step 1 is the start only without one (F4-29)", () => {
      const frames = (formIdentification: unknown[]) => (f: Files) => {
        f["flow-18515.json"] = STEPS([{}, { isMilestone: true, formId: 6 }]);
        f["form.json"] = [
          {
            id: 6,
            name: "Leads",
            frameIdentificationType: 1,
            formIdentification,
          },
        ];
      };
      const never = run("Create a lead", ["S-LAUNCH"], frames([]), {
        ...basePage,
        elements: { "1": "absent" },
      });
      expect(row(never, "FL4-F4-29")?.label).toBe("First step: step 1");
      expect(startRows(never).length).toBeGreaterThan(0);
      const open = run("Create a lead", ["S-LAUNCH"], frames([{ id: 1 }]), {
        ...basePage,
        elements: { "1": "absent" },
      });
      expect(row(open, "FL4-F4-29")?.label).toBe(
        "First step: the last milestone whose page is active, else step 1",
      );
      expect(startRows(open)).toEqual([]);
      expect(
        open.rows.some((r) =>
          r.label.startsWith(
            "Step 1 (the start step when no milestone page is active)",
          ),
        ),
      ).toBe(true);
    });

    it("keeps 'Step 1' outside S-LAUNCH", () => {
      const out = run(
        "Create a lead",
        ["S-STEP"],
        (f) => {
          f["flow-18515.json"] = STEPS();
        },
        { ...basePage, elements: { "1": "absent", "2": "present" } },
      );
      expect(startRows(out)).toEqual([]);
    });
  });

  it("F4-72 / F4-34: a required step whose URL-parameter condition is false stalls; optional is skipped", () => {
    const cond = {
      type: "AND",
      operands: [{ type: "QUERY_MATCHES", name: "mode", value: "edit" }],
    };
    const required = run("Create a lead", ["S-STEP"], (f) => {
      f["flow-18515.json"] = STEPS([{ condition: cond }]);
    });
    expect(row(required, "FL4-F4-72")?.status).toBe("fail");
    const optional = run("Create a lead", ["S-STEP"], (f) => {
      f["flow-18515.json"] = STEPS([{ condition: cond, optional: true }]);
    });
    expect(row(optional, "FL4-F4-34")?.status).toBe("info");
    const present = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        f["flow-18515.json"] = STEPS([{ condition: cond }]);
      },
      { ...basePage, url: `${PAGE}?mode=view` },
    );
    expect(row(present, "FL4-F4-72")?.status).toBe("unknown");
    const negated = run("Create a lead", ["S-STEP"], (f) => {
      f["flow-18515.json"] = STEPS([
        {
          condition: { operands: [{ type: "NOT", operand: cond.operands[0] }] },
        },
      ]);
    });
    expect(row(negated, "FL4-F4-72")?.status).toBe("pass");
  });

  it("F4-74 / F4-75: a decision point with a missing rule or two actions never branches; a long timeout races the error", () => {
    const decision =
      (rule: number, actions: number, timeOut = 2) =>
      (f: Files) => {
        f["flow-18515.json"] = STEPS([
          {
            isDecisionPoint: true,
            attachedRule: { id: rule },
            decisionPoint: {
              timeOut,
              actions: Array(actions).fill({ bounceToStep: { stepId: 2 } }),
            },
          },
        ]);
      };
    expect(
      row(run("Create a lead", ["S-STEP"], decision(999, 1)), "FL4-F4-74")
        ?.status,
    ).toBe("fail");
    expect(
      row(run("Create a lead", ["S-STEP"], decision(77, 2)), "FL4-F4-74")
        ?.status,
    ).toBe("fail");
    expect(
      row(run("Create a lead", ["S-STEP"], decision(77, 1)), "FL4-F4-74")
        ?.status,
    ).toBe("unknown");
    expect(
      row(run("Create a lead", ["S-STEP"], decision(77, 1, 30)), "FL4-F4-75")
        ?.status,
    ).toBe("unknown");
    expect(
      row(run("Create a lead", ["S-STEP"], decision(77, 1, 3)), "FL4-F4-75"),
    ).toBeUndefined();
  });

  it.each([
    ["4.29.4", false],
    ["4.29.6", true],
    ["4.29.17", true],
    ["4.30.0", true],
  ])("F4-74: on injected Client %s a legacy script condition may be taken as true unrun: %s", (release, always) => {
    const reason = row(
      run(
        "Create a lead",
        ["S-STEP"],
        (f) => {
          f["flow-18515.json"] = STEPS([
            {
              isDecisionPoint: true,
              decisionPoint: {
                conditions: [{ type: 3, script: "return false" }],
                actions: [{}],
              },
            },
          ]);
        },
        { ...basePage, mode: "injected", snippet: snippet4x(release) },
      ),
      "FL4-F4-74",
    )?.reason;
    expect(reason?.includes("as true without running it")).toBe(always);
  });

  it.each([
    ["4.29.4", /^On Client 4\.29\.4, .*still ends the run/],
    ["4.29.6", /^On Client 4\.29\.6, .*still ends the run/],
    ["4.29.16", /^On Client 4\.29\.16, .*still ends the run/],
    ["4.29.17", /^On Client 4\.29\.17, a step's wait/],
    [
      "4.30.0",
      /^New tabs depend on the Client version, and this page runs 4\.30\.0/,
    ],
  ])("F4-82 (CS-3092): a step that opens a new tab, on Client %s", (release, words) => {
    expect(
      row(
        run("Create a lead", ["S-STEP"], undefined, {
          ...basePage,
          snippet: snippet4x(release),
        }),
        "FL4-F4-82",
      )?.reason,
    ).toMatch(words);
  });

  it("D-08: a decision's custom script inside a frame is said to run in the top page only, never decided", () => {
    const reason = (step: Rec, rules?: Rec[]) =>
      row(
        run("Create a lead", ["S-STEP"], (f) => {
          f["flow-18515.json"] = STEPS([{ isDecisionPoint: true, ...step }]);
          if (rules) f["rules.json"] = rules;
        }),
        "FL4-F4-74",
      );
    const legacy = (type: number, frames: unknown[]) => ({
      frames,
      decisionPoint: {
        conditions: [{ type, script: "return true" }],
        actions: [{}],
      },
    });
    const TOP_ONLY =
      /runs in the top page only, and this step is inside a frame/;
    const framed = reason(legacy(3, [{ id: 4 }]));
    expect(framed?.status).toBe("unknown");
    expect(framed?.reason).toMatch(TOP_ONLY);
    expect(framed?.reason).toMatch(/goes to the next step\.$/);
    expect(reason(legacy(3, []))?.reason).not.toMatch(TOP_ONLY);
    expect(reason(legacy(0, [{ id: 4 }]))?.reason).not.toMatch(TOP_ONLY);
    const ruled = (pool: Rec | null) =>
      reason(
        {
          frames: [{ id: 4 }],
          attachedRule: { id: 88 },
          decisionPoint: { actions: [{}] },
        },
        [{ id: 88, ruleContextPool: { customScriptPool: pool } }],
      )?.reason;
    expect(ruled({ a: { script: "return true" } })).toMatch(TOP_ONLY);
    expect(ruled(null)).not.toMatch(TOP_ONLY);
  });

  it("A-3/A-4 (4.x): a decision point's rule names its inputs", () => {
    const out = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        withRule77Pool(f);
        f["flow-18515.json"] = STEPS([
          {
            isDecisionPoint: true,
            attachedRule: { id: 77 },
            decisionPoint: { actions: [{ bounceToStep: { stepId: 2 } }] },
          },
        ]);
      },
      RULE_77_PAGE,
    );
    expect(row(out, "FL4-F4-74")?.status).toBe("unknown");
    expectRule77Inputs(row(out, "FL4-F4-74")?.reason);
  });

  it("R4-01 / R4-02 / F4-73: milestone frames come from form.json", () => {
    const milestone = (f: Files) => {
      f["flow-18515.json"] = STEPS([
        { isMilestone: true, formId: 5 },
        { isMilestone: true, formId: 6 },
      ]);
      f["form.json"] = [
        { id: 5, name: "Lead page", frameIdentificationType: 3, URI: "/leads" },
        {
          id: 6,
          name: "Broken",
          frameIdentificationType: 1,
          formIdentification: [],
        },
      ];
    };
    const out = run("Create a lead", ["S-STEP"], milestone);
    expect(row(out, "FR4-R4-01")?.status).toBe("unknown");
    expect(row(out, "FR4-R4-02")?.status).toBe("fail");
    expect(row(out, "FL4-F4-73")?.status).toBe("unknown");
    const flagged = run("Create a lead", ["S-STEP"], (f) => {
      milestone(f);
      flag(f, "invokeStepAfterFramesUpdate", true);
    });
    expect(row(flagged, "FL4-F4-73")).toBeUndefined();
  });

  it("F4-82: names the run this tab would resume", () => {
    const session = JSON.stringify({
      fractions: [
        { path: "playFlowState.currentFlowId", state: 18515 },
        { path: "playFlowState.currentStepId", state: 2 },
      ],
    });
    expect(
      row(
        run("Create a lead", ["S-STEP"], undefined, {
          ...basePage,
          sessionFractions: session,
        }),
        "FL4-F4-82",
      )?.label,
    ).toContain("at step 2");
  });

  it("D-34: with broken-workflow recovery a missing step still ends the run, with the broken-step card instead of the error", () => {
    const setSteps = (f: Files) => {
      f["flow-18515.json"] = STEPS();
    };
    const page = { ...basePage, elements: { "1": "present", "2": "absent" } };
    const failReason = (out: GroupOutput) =>
      out.rows.find((r) => r.ruleId === "FL4-F4-32" && r.status === "fail")
        ?.reason;
    const off = run("Create a lead", ["S-STEP"], setSteps, page as PageFacts4x);
    expect(row(off, "FL4-D-34")).toBeUndefined();
    const on = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        setSteps(f);
        flag(f, "brokenWorkflowRecovery", true);
      },
      page as PageFacts4x,
    );
    expect(row(on, "FL4-D-34")?.reason).toMatch(
      /still ends the run\. The player shows no "WorkFlow Error" message and sends no flow error/,
    );
    expect(failReason(on)).toMatch(
      /the run ends and, with broken-workflow recovery on, the player shows its broken-step card instead of "WorkFlow Error"/,
    );
    expect(failReason(off)).toMatch(/the player shows "WorkFlow Error"\.$/);
  });

  it("D-35: a run is not resumed after the browser closes only with the flag, the flow's setting and Extension mode", () => {
    const reason = (
      flagOn: boolean,
      field: boolean,
      mode: PageFacts4x["mode"],
    ) =>
      row(
        run(
          "Create a lead",
          ["S-STEP"],
          (f) => {
            if (flagOn) flag(f, "endWorkflowOnBrowserClose", true);
            flowOf(f, 18515).endWorkflowOnBrowserClose = field;
          },
          { ...basePage, mode },
        ),
        "FL4-F4-82",
      )?.reason;
    expect(reason(true, true, "extension")).toMatch(
      /closing the browser's last tab marks it removed/,
    );
    for (const other of [
      reason(true, false, "extension"),
      reason(false, true, "extension"),
      reason(true, true, "injected"),
    ]) {
      expect(other).not.toContain("last tab");
    }
  });

  it("lists the files per symptom, the steps file once the flow is known", () => {
    expect(flow4x.files("4.x", "S-LIST")).toContain("tags.json");
    expect(flow4x.files("4.x", "S-STEP", { itemId: "18515" })).toEqual(
      expect.arrayContaining(["flow-18515.json", "form.json"]),
    );
    expect(flow4x.files("4.x", "S-AUTO")).not.toContain("form.json");
    expect(flow4x.files("5.x", "S-LIST")).toEqual([]);
  });
});

describe("flow4x: Block B-2", () => {
  it("SCR-16/4x: a launcher's smart-canvas template starts the flow only from a well-formed button", () => {
    const withTemplate =
      (html: string, launcherType = 5) =>
      (f: Files) => {
        f["launcher.json"] = [{ id: 1, launcherType, templateId: 7 }];
        f["smart-canvas-templates.json"] = [
          { id: 7, name: "FIXTURE welcome", templateHTML: html },
        ];
      };
    const scr16 = (html: string, launcherType?: number) =>
      rowsOf(
        run("Create a lead", ["S-LAUNCH"], withTemplate(html, launcherType)),
        "FL4-SCR-16",
      ).map((r) => [r.status, r.label]);
    const good =
      '<p>Hi</p><button data-launch-content="workflow" data-flow-id="18515" data-step-id="1">Start</button>';
    expect(scr16(good)).toEqual([
      ["pass", 'Template "FIXTURE welcome" has a button that starts this flow'],
    ]);
    expect(
      scr16(
        '<a data-launch-content="workflow" data-flow-id="18515" data-step-id="1">Start</a>',
      ),
    ).toEqual([
      [
        "fail",
        'Template "FIXTURE welcome": the element for this flow is a <a>, not a <button>',
      ],
    ]);
    expect(
      scr16('<button data-flow-id="18515" data-step-id="1">Start</button>')[0],
    ).toEqual([
      "fail",
      'Template "FIXTURE welcome": the element for this flow has no data-launch-content="workflow"',
    ]);
    expect(
      scr16(
        "<button data-launch-content='workflow' data-flow-id='18515'>Start</button>",
      )[0]?.[1],
    ).toMatch(/has no step ID$/);
    expect(
      scr16(
        '<button data-launch-content="workflow" data-flow-id="18515" data-step-id="1"><span>Start</span></button>',
      )[0]?.[1],
    ).toMatch(/holds other elements$/);
    expect(scr16(good.replace("18515", "999"))).toEqual([]);
    expect(scr16(good, 0)).toEqual([]);
    expect(
      rowsOf(
        run("Create a lead", ["S-STEP"], withTemplate(good)),
        "FL4-SCR-16",
      ),
    ).toEqual([]);
    expect(flow4x.files("4.x", "S-LAUNCH")).toEqual(
      expect.arrayContaining(["launcher.json", "smart-canvas-templates.json"]),
    );
  });

  it("SCR-21/4x: a decision point with no matching branch goes to the next step after its wait", () => {
    const decision = (step: Rec) => (f: Files) => {
      f["flow-18515.json"] = STEPS([{ isDecisionPoint: true, ...step }]);
    };
    const reason = (step: Rec) =>
      row(run("Create a lead", ["S-STEP"], decision(step)), "FL4-F4-74")
        ?.reason;
    expect(
      reason({
        attachedRule: { id: 77 },
        decisionPoint: { timeOut: 5, actions: [{}] },
      }),
    ).toMatch(
      /If no branch matches within 5 s, the flow goes to the next step\.$/,
    );
    expect(
      reason({ attachedRule: { id: 77 }, decisionPoint: { actions: [{}] } }),
    ).toMatch(/within 2 s/);
    expect(
      reason({ decisionPoint: { timeOut: 9, rules: [], actions: [{}] } }),
    ).toBe(
      "The player's legacy decision conditions decide the branch. If no branch matches within 2 s, the flow goes to the next step.",
    );
  });
});

describe("4.x steps inside frames (F4-30, F4-86, F4-87)", () => {
  const framed =
    (over: Rec = {}) =>
    (f: Files) => {
      f["flow-18515.json"] = STEPS([{}, { iFramePath: "iframe#app", ...over }]);
    };
  const app = (over: Partial<FrameRead4x> = {}): FrameRead4x => ({
    depth: 1,
    sameOriginAsTop: true,
    sameOriginAsParent: true,
    answered: true,
    scriptless: false,
    owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
    crossOriginAbove: false,
    skippedAbove: false,
    elements: { "2": "present" },
    onPath: { "2": true },
    ...over,
  });
  const pageWith = (
    frames: FrameRead4x[] | undefined,
    more: Partial<PageFacts4x> = {},
  ): PageFacts4x => ({
    ...basePage,
    elements: { "1": "present", "2": "absent" },
    ...(frames ? { frames } : {}),
    ...more,
  });
  const ofStep2 = (out: GroupOutput) =>
    out.rows.filter((r) => r.label.startsWith("Step 2"));
  const stepRows = (out: GroupOutput, ruleId: string) =>
    ofStep2(out).filter((r) => r.ruleId === ruleId);

  it("finds a step's element in the frame it names instead of calling it missing from the top page", () => {
    const out = run("Create a lead", ["S-STEP"], framed(), pageWith([app()]));
    expect(stepRows(out, "FL4-F4-30")[0]?.status).toBe("pass");
    expect(stepRows(out, "FL4-F4-32").map((r) => r.status)).toEqual(["pass"]);
    expect(stepRows(out, "FL4-F4-32")[0]?.label).toBe(
      "Step 2: element found (XPath)",
    );
    expect(ofStep2(out).filter((r) => r.status === "fail")).toEqual([]);
    const missing = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app({ elements: { "2": "absent" } })]),
    );
    expect(stepRows(missing, "FL4-F4-32")[0]).toMatchObject({
      status: "fail",
      label:
        "Step 2: element not in its frame (a same-origin frame 1 level deep)",
    });
  });

  it("CS-2626: a cross-origin frame fails for an injected player and passes for the Extension", () => {
    const crossOrigin = [
      app({
        sameOriginAsTop: false,
        sameOriginAsParent: false,
        built: { covered: true },
      }),
    ];
    const injected = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(crossOrigin, { mode: "injected" }),
    );
    expect(stepRows(injected, "FL4-F4-87")[0]?.status).toBe("fail");
    expect(stepRows(injected, "FL4-F4-87")[0]?.reason).toContain(
      "a cross-origin frame 1 level deep",
    );
    expect(stepRows(injected, "FL4-F4-32")).toEqual([]);
    const extension = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(crossOrigin, { mode: "extension" }),
    );
    expect(stepRows(extension, "FL4-F4-87")[0]?.status).toBe("pass");
    expect(stepRows(extension, "FL4-F4-32")[0]?.status).toBe("pass");
    const outside = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(
        [
          app({
            sameOriginAsTop: false,
            built: { covered: false, fix: "Cross Origin IFrame URLs" },
          }),
        ],
        { mode: "extension" },
      ),
    );
    expect(stepRows(outside, "FL4-F4-87")[0]).toMatchObject({
      reason: expect.stringContaining("no published one covers"),
    });
    expect(outside.causes.find((c) => c.ruleId === "FL4-F4-87")).toMatchObject({
      kind: "candidate",
      fix: "Cross Origin IFrame URLs",
    });
    const unread = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(crossOrigin),
    );
    expect(stepRows(unread, "FL4-F4-87")[0]?.status).toBe("unknown");
    const ownSnippet = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app({ sameOriginAsTop: false, snippet: true })], {
        mode: "injected",
      }),
    );
    expect(stepRows(ownSnippet, "FL4-F4-87")[0]).toMatchObject({
      status: "unknown",
      reason: expect.stringContaining("loads the Apty snippet"),
    });
    const sameOrigin = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app()], { mode: "injected" }),
    );
    expect(stepRows(sameOrigin, "FL4-F4-87")).toEqual([]);
  });

  it("fails a step in a frame the player never runs in: about:blank for the Extension, a rich-text editor for the injected player", () => {
    const blank = [app({ scriptless: true })];
    const extension = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(blank, { mode: "extension" }),
    );
    expect(stepRows(extension, "FL4-F4-87")[0]).toMatchObject({
      status: "fail",
      label: "Step 2's frame is out of the player's reach",
      reason: expect.stringContaining("match_about_blank"),
    });
    expect(stepRows(extension, "FL4-F4-32")).toEqual([]);
    expect(
      stepRows(
        run(
          "Create a lead",
          ["S-STEP"],
          framed(),
          pageWith(blank, { mode: "injected" }),
        ),
        "FL4-F4-87",
      ),
    ).toEqual([]);
    const editor = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith(
        [
          app({
            owner: {
              ignoredId: false,
              rte: true,
              hidden: false,
              inShadow: false,
            },
          }),
        ],
        { mode: "injected" },
      ),
    );
    expect(stepRows(editor, "FL4-F4-87")[0]).toMatchObject({
      status: "fail",
      reason: expect.stringContaining("cke_wysiwyg_frame"),
    });
  });

  it("leaves the frame unknown, never absent, when a frame that deep did not answer", () => {
    for (const frames of [
      [app({ answered: false, elements: undefined, onPath: undefined })],
      [app({ onPath: { "2": null } })],
    ]) {
      const out = run("Create a lead", ["S-STEP"], framed(), pageWith(frames));
      expect(stepRows(out, "FL4-F4-30")[0]?.status).toBe("unknown");
      expect(stepRows(out, "FL4-F4-30")[0]?.reason).toContain(
        "1 frame 1 level deep",
      );
      expect(ofStep2(out).filter((r) => r.status === "fail")).toEqual([]);
    }
    const deeper = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app({ depth: 2, answered: false, onPath: undefined })]),
    );
    expect(stepRows(deeper, "FL4-F4-30")[0]?.status).toBe("fail");
  });

  it("fails a frame path deeper than any frame here and makes a frame failing its selectors a candidate", () => {
    const none = run("Create a lead", ["S-STEP"], framed(), pageWith([]));
    expect(stepRows(none, "FL4-F4-30")[0]).toMatchObject({
      status: "fail",
      label: "Step 2's frame is not on this page",
    });
    expect(stepRows(none, "FL4-F4-30")[0]?.reason).toContain("WorkFlow Error");
    const renamed = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app({ onPath: { "2": false } })]),
    );
    const kindOf = (out: GroupOutput, ruleId: string) =>
      out.causes.filter((c) => c.ruleId === ruleId).map((c) => c.kind);
    expect(stepRows(renamed, "FL4-F4-30")[0]?.status).toBe("unknown");
    expect(kindOf(renamed, "FL4-F4-30")).toEqual(["candidate"]);
    // CS-2921: the frame's id changed, so the element is in a frame the path no longer names.
    expect(stepRows(renamed, "FL4-F4-86")[0]).toMatchObject({
      status: "unknown",
      label:
        "Step 2: element found in a same-origin frame 1 level deep, not in the step's frame",
    });
    expect(kindOf(renamed, "FL4-F4-86")).toEqual(["candidate"]);
    const inTop = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([], { elements: { "1": "present", "2": "present" } }),
    );
    expect(stepRows(inTop, "FL4-F4-86")[0]).toMatchObject({
      status: "fail",
      label: "Step 2: element found in the top page, not in the step's frame",
    });
  });

  it("fails a step whose frame has no size, as its player stays idle", () => {
    const out = run(
      "Create a lead",
      ["S-STEP"],
      framed(),
      pageWith([app({ zeroSize: true, elements: { "2": "absent" } })]),
    );
    expect(stepRows(out, "FL4-F4-30")[0]).toMatchObject({
      status: "fail",
      label: "Step 2's frame has no size",
    });
    expect(stepRows(out, "FL4-F4-32")).toEqual([]);
  });

  it("names the frame of a step that names none and is only inside a frame (XPath fails, CSS is a candidate)", () => {
    const inFrame = [
      app({ onPath: {}, elements: { "1": "present", "2": "present" } }),
    ];
    const out = run(
      "Create a lead",
      ["S-STEP"],
      (f) => {
        f["flow-18515.json"] = STEPS();
      },
      pageWith(inFrame, { elements: { "1": "absent", "2": "absent" } }),
    );
    expect(
      rowsOf(out, "FL4-F4-86").map((r) => [r.label.slice(0, 6), r.status]),
    ).toEqual([
      ["Step 1", "unknown"],
      ["Step 2", "fail"],
    ]);
    expect(
      out.causes.filter((c) => c.ruleId === "FL4-F4-86").map((c) => c.kind),
    ).toContain("candidate");
    expect(row(out, "FL4-F4-32")).toBeUndefined();
    expect(rowsOf(out, "FL4-F4-86")[1]?.reason).toContain(
      "not in the top page, where the player looks for a step that names no frame, but in a same-origin frame 1 level deep",
    );
  });

  it("keeps the frame '?' and the element unprobed when the frames were not read", () => {
    const out = run("Create a lead", ["S-STEP"], framed(), pageWith(undefined));
    expect(stepRows(out, "FL4-F4-30")[0]?.status).toBe("unknown");
    expect(stepRows(out, "FL4-F4-31")[0]).toMatchObject({
      status: "unknown",
      label: "Step 2: XPath element not probed",
    });
  });
});
