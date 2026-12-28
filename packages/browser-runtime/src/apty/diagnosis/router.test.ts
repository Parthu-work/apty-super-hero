import { describe, expect, it } from "vitest";
import {
  asksAboutRules,
  bareItemName,
  kindChoicesIn,
  namesGivenIn,
  reportsProblem,
  routeCheck,
  routeSymptom,
  routeSymptoms,
  withKindTyposFixed,
} from "./router";

describe("routeSymptom", () => {
  const routed: Array<[string, string, string | undefined]> = [
    ["My workflow is not visible in the widget", "workflow", undefined],
    ["my workflow isn't showing in the widget list", "workflow", undefined],
    [
      "My workflow 'Take a tour' is not visible in the widget",
      "workflow",
      "Take a tour",
    ],
    [
      'Tooltip "Lead source help" does not appear',
      "tooltip",
      "Lead source help",
    ],
    [
      "The launcher called Start: Create a lead isn't showing for my users",
      "launcher",
      "Start: Create a lead",
    ],
    [
      "the Create a lead workflow is missing from the widget",
      "workflow",
      "Create a lead",
    ],
    [
      "workflow Request a quote is not visible for sales users",
      "workflow",
      "Request a quote",
    ],
    ["announcement is missing in production", "announcement", undefined],
    [
      "users can't see the validation on the email field",
      "validation",
      undefined,
    ],
    ["the learning path disappeared from the widget", "checklist", undefined],
    [
      "help library item is not showing in the widget",
      "knowledgeContent",
      undefined,
    ],
    [
      "the resources tab is not showing in the widget",
      "knowledgeContent",
      undefined,
    ],
  ];
  for (const [message, kind, query] of routed) {
    it(`routes "${message}"`, () => {
      expect(routeSymptom(message)).toEqual({
        packId: "content-not-visible",
        kind,
        ...(query ? { query } : {}),
      });
    });
  }

  const leftToTheModel = [
    "How do I configure a workflow?",
    "what is a segment",
    "hi",
    "get segments.json",
    "the workflow stops at step 3",
    "explain why a tooltip is hidden",
    "how do I change the widget's colour?",
    "the widget is too big on my screen",
    "the widget opens slowly",
  ];
  for (const message of leftToTheModel) {
    it(`leaves "${message}" to the model`, () => {
      expect(routeSymptom(message)).toBeUndefined();
    });
  }

  const widget = [
    "why isn't my Apty widget showing",
    "The Apty widget is not appearing in the app",
    "widget is missing for every user",
    "the widget works in Test but not in Production",
    "Apty works in UAT but not in prod",
    "content only works on one page",
    "it shows on the main page but not on the others",
  ];
  for (const message of widget) {
    it(`routes "${message}" to the widget check`, () => {
      expect(routeSymptom(message)).toEqual({ packId: "widget-not-visible" });
    });
  }

  it("keeps a message naming a content kind on the content check", () => {
    expect(
      routeSymptom("my workflow is not showing in the widget")?.packId,
    ).toBe("content-not-visible");
  });

  it("reads the language a message names, as its code", () => {
    for (const [message, language] of [
      ["the Create a lead workflow is not showing for French users", "fr"],
      ["workflow 'Take a tour' is missing in German", "de"],
      ["my announcement isn't visible to spanish-speaking users", "es"],
    ]) {
      expect(routeSymptom(message as string)).toMatchObject({
        packId: "content-not-visible",
        language,
      });
    }
    for (const message of [
      "my workflow is not visible in the widget",
      "the Owner help tooltip is in Dutch for UK staff",
      "the Owner help tooltip comes up in German, a language I never picked",
    ])
      expect(routeSymptom(message) ?? {}).not.toHaveProperty("language");
    expect(
      routeSymptom("the Owner help tooltip is not showing in Dutch"),
    ).toHaveProperty("language", "nl");
  });

  const logs: Array<[string, boolean]> = [
    ["the console says No active application found", false],
    ["I see Error registering IoC in the logs", false],
    ["is a CSP rule blocking Apty?", false],
    ["the widget fails with a CORS error", false],
    [
      "my workflow doesn't load and the console shows Error parsing response",
      false,
    ],
    ["check the apty client logs", false],
    ["any errors in the console?", false],
    ["show me the failed requests", false],
    ["is Apty causing the 404 errors in our app?", true],
    ["we get 404s since Apty was installed", true],
  ];
  for (const [message, about404] of logs) {
    it(`routes "${message}" to the logs check`, () => {
      expect(routeSymptom(message)).toEqual({
        packId: "logs-and-errors",
        ...(about404 ? { about404 } : {}),
      });
    });
  }

  it("keeps a content or widget question ahead of a passing mention of errors", () => {
    expect(
      routeSymptom("my workflow is not visible in the widget")?.packId,
    ).toBe("content-not-visible");
    expect(routeSymptom("the widget is not showing")?.packId).toBe(
      "widget-not-visible",
    );
    for (const message of [
      "how do I read the service worker logs?",
      "run a console command and check the network request",
      "what is a CSP?",
      "investigate why the apty widget doesn't load: check the console error and the network request",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
    }
  });

  const selector: Array<[string, Record<string, unknown>]> = [
    [
      "Apty cannot find the element for the 'Lead source help' tooltip",
      { kind: "tooltip", query: "Lead source help" },
    ],
    [
      "the Save tooltip is on the wrong element",
      { kind: "tooltip", query: "Save" },
    ],
    [
      "the selector is green in Studio but the launcher does not appear",
      { kind: "launcher" },
    ],
    [
      "workflow 'Take a tour' step 2 fails, the element is not identified",
      { kind: "workflow", query: "Take a tour", step: 2 },
    ],
    [
      "the Email format validation's selector stopped working",
      { kind: "validation", query: "Email format" },
    ],
    ["my tooltip is missing after a page reload", { kind: "tooltip" }],
    [
      "the Take a tour  at step 2 workflow fails",
      { kind: "workflow", query: "Take a tour", step: 2 },
    ],
  ];
  for (const [message, expected] of selector) {
    it(`routes "${message}" to the selector check`, () => {
      expect(routeSymptom(message)).toEqual({
        packId: "element-not-found",
        ...expected,
      });
    });
  }

  it("routes a page where nothing can be selected to the page check, and keeps DOM Health requests with the model", () => {
    for (const message of [
      "Apty cannot select any elements on this page",
      "the element picker does not work here",
      "only the header and footer can be selected",
      "is this page Apty-ready?",
    ]) {
      expect(routeSymptom(message)).toEqual({ packId: "page-readiness" });
    }
    for (const message of [
      "check DOM health",
      "run a DOM health audit of this page",
      "how do I use the element picker?",
      "select the Save button",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
    }
  });

  it("keeps a visibility question on the content check when it does not say the element is not found", () => {
    expect(routeSymptom("the Save tooltip is not showing")?.packId).toBe(
      "content-not-visible",
    );
    expect(routeSymptom("the tooltip fails with a CSP error")?.packId).toBe(
      "logs-and-errors",
    );
  });

  it("keeps a stray quote mark out of a name", () => {
    expect(
      routeSymptom('the workflow called Take a tour" is not visible')?.query,
    ).toBe("Take a tour");
  });

  it("does not read an apostrophe as the start of a name", () => {
    expect(
      routeSymptom("the user's workflow isn't showing in the widget")?.query,
    ).toBeUndefined();
  });

  it("names the item nearest its kind, not the words after an earlier 'the' (N1)", () => {
    expect(
      routeSymptom("The selector for the Save tooltip is not working"),
    ).toEqual({ packId: "element-not-found", kind: "tooltip", query: "Save" });
  });

  it("reads 'missing', 'hidden' and 'gone' as not visible only when nothing follows them as an object (2)", () => {
    for (const message of [
      "the workflow is missing a step",
      "the tooltip has a hidden field",
      "the launcher has gone through review",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
    }
    expect(routeSymptom("the onboarding flow is gone")).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
      query: "onboarding",
    });
  });

  it("leaves a request to investigate to the model (2)", () => {
    for (const message of [
      "Investigate why the onboarding workflow is hidden from the widget",
      "investigate the tooltip that is not showing",
      "please investigate why the Save tooltip selector stopped working",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
    }
  });

  it("routes Studio capture wording about a named item or step to the selector check with the capture rows, ahead of the Studio-UI filter", () => {
    const routed: Array<[string, Record<string, unknown>]> = [
      [
        "Studio picks the whole container instead of the Save button on step 4 of Create lead workflow",
        { kind: "workflow", step: 4 },
      ],
      [
        "Studio generates nth-child for the Submit tooltip",
        { kind: "tooltip" },
      ],
      [
        "In Studio I can't pick the Status field inside the iframe for the Order validation",
        { kind: "validation" },
      ],
      [
        "the dropdown closes when I try to capture step 3",
        { kind: "workflow", step: 3 },
      ],
      [
        "Studio's highlight is behind the popup when I set up the Help launcher",
        { kind: "launcher" },
      ],
      [
        "the ignore rule is not applied for the Approve tooltip, it still uses the id",
        { kind: "tooltip" },
      ],
      [
        "xpath is empty for step 2 of the onboarding workflow",
        { kind: "workflow", step: 2 },
      ],
      [
        "the picker freezes in Studio when I capture step 5",
        { kind: "workflow", step: 5 },
      ],
      ["Studio says not visible for the Search tooltip", { kind: "tooltip" }],
      [
        "Studio can't select the Save button on step 2 of the onboarding workflow",
        { kind: "workflow", step: 2 },
      ],
      [
        "Studio won't pick the Save button for the Help tooltip",
        { kind: "tooltip" },
      ],
    ];
    for (const [message, expected] of routed) {
      expect(routeSymptom(message), message).toMatchObject({
        packId: "element-not-found",
        capture: true,
        ...expected,
      });
    }
    expect(routeSymptom("Studio picks the wrong element on this page")).toBe(
      undefined,
    );
    expect(routeSymptom("I can't pick any element on this page")).toEqual({
      packId: "page-readiness",
    });
    for (const message of [
      "the tooltip's selector matches 2 elements",
      "the launcher selector is not unique",
      "I can't select the dropdown in the Order validation",
      "the dropdown closes when I click it after the workflow starts",
      "I can't find the dropdown setting",
      "the date picker freezes on step 2 of the Expense workflow",
      "users cannot pick a value from the Country dropdown in step 3 of the Order workflow",
      "the dropdown closes when I pick an option in step 3 of the Order workflow",
      "I can't see the highlight on step 2 of the Expense workflow",
      "the step highlight is behind the modal on step 4 of the Order workflow",
      "Studio can't capture the screenshot for step 3 of the Order workflow",
      "the workflow can't highlight the Save button on step 2",
      "the export option is not available in Studio for the Help tooltip",
      "Studio got disconnected while editing the Help tooltip",
    ]) {
      const route = routeSymptom(message);
      expect(route && "capture" in route, message).toBeFalsy();
    }
  });

  it("leaves how-to and ordinary messages to the model (N6)", () => {
    for (const message of [
      "How would I make a validation green in Studio?",
      "should a launcher be on the wrong element?",
      "write a workflow step that fails gracefully",
      "is this page ready for the demo?",
      "I can't select anything in this dropdown",
      "I can't find the button to publish a workflow",
      "I can't find the field where I set the tooltip delay",
      "Can you show me how to build a workflow step that fails gracefully?",
      "I'm writing a workflow; the step should handle errors, any tips?",
      "Is there a way to make a workflow skip a step that errors?",
      "Apty failed to track the launcher button clicks in analytics",
      "we couldn't detect the field change in the validation rule",
      "the workflow step failed to save in Studio",
      "my workflow step is stuck in draft",
      "the launcher selector dropdown in Studio is broken",
      "can't select any of the dropdown options in the widget settings",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
    }
    expect(routeSymptom("I can't select any elements in Studio")).toEqual({
      packId: "page-readiness",
    });
    // Desktop Studio is a desktop program: no page check can answer for it.
    for (const message of [
      "I can't select any elements in Desktop Studio",
      "the tooltip is not showing in the Desktop Widget",
      "the widget is not visible in the iOS app",
    ]) {
      expect(routeSymptom(message)).toBeUndefined();
      expect(routeSymptoms(message)).toEqual([]);
    }
    expect(routeSymptom("I can't find the checklist in the widget")).toEqual({
      packId: "content-not-visible",
      kind: "checklist",
    });
    expect(
      routeSymptom(
        "the selector is green in Studio but the launcher doesn't show",
      ),
    ).toEqual({ packId: "element-not-found", kind: "launcher" });
    expect(
      routeSymptom("Apty can't find the element for the launcher"),
    ).toEqual({ packId: "element-not-found", kind: "launcher" });
  });

  it("routes a widget that does not load, and an item that fails at a step (16)", () => {
    for (const message of [
      "the widget doesn't load",
      "the widget isn't loading on the CRM",
    ]) {
      expect(routeSymptom(message)).toEqual({ packId: "widget-not-visible" });
    }
    expect(routeSymptom("the onboarding workflow fails at step 3")).toEqual({
      packId: "element-not-found",
      kind: "workflow",
      query: "onboarding",
      step: 3,
    });
    expect(routeSymptom("Create a lead fails at step 2")).toEqual({
      packId: "element-not-found",
      kind: "workflow",
      query: "Create a lead",
      step: 2,
    });
    expect(routeSymptom("the workflow fails at step 4")).toEqual({
      packId: "element-not-found",
      kind: "workflow",
      step: 4,
    });
  });

  it("routes a widget that is not showing, asked in Chinese (6)", () => {
    for (const message of [
      "为什么我的 Apty Widget 没有显示？",
      "小组件没有出现",
      "Apty 小组件不显示",
    ]) {
      expect(routeSymptom(message)).toEqual({ packId: "widget-not-visible" });
    }
    expect(routeSymptom("为什么这个工作流停止了？")).toBeUndefined();
  });
});

describe("routeSymptoms (SE flow WP6)", () => {
  const symptoms = (message: string) =>
    routeSymptoms(message).map((r) => r.symptom);

  it.each([
    ["S-LIST", "My workflow 'Create a lead' is not visible in the widget"],
    ["S-LIST", "the Create a lead workflow is missing from the widget list"],
    ["S-LIST", "users can't find the workflow Export a report"],
    ["S-AUTO", "the onboarding workflow doesn't start automatically anymore"],
    ["S-AUTO", "my workflow no longer auto-triggers on the lead page"],
    ["S-AUTO", "the workflow should pop up by itself but it never does"],
    ["S-LAUNCH", "clicking the workflow in the widget does nothing"],
    ["S-LAUNCH", "the workflow won't open from the launcher"],
    ["S-LAUNCH", "our workflow permalink doesn't open the workflow"],
    ["S-STEP", "the workflow is stuck on step 3"],
    [
      "S-STEP",
      "step 2 of the Create a lead workflow points to the wrong element",
    ],
    ["S-STEP", "the workflow ends early at step 4"],
    ["S-WIDGET", "the Apty widget is not appearing"],
  ])("%s from: %s", (symptom, message) => {
    expect(symptoms(message)[0]).toBe(symptom);
  });

  it("gives every symptom of a mixed message, each once", () => {
    expect(
      symptoms(
        "the Create a lead workflow is not in the widget list and doesn't start automatically either",
      ),
    ).toEqual(expect.arrayContaining(["S-AUTO", "S-LIST"]));
  });

  it("routes S-AUTO and S-LAUNCH to the workflow's content check, with its name", () => {
    expect(
      routeSymptoms(
        "the workflow 'Take a tour' won't open from the launcher",
      )[0],
    ).toEqual({
      symptom: "S-LAUNCH",
      route: {
        packId: "content-not-visible",
        kind: "workflow",
        query: "Take a tour",
      },
    });
  });

  it("gives no route for a bare how-to, nor for a request to investigate", () => {
    expect(
      routeSymptoms("How do I configure a workflow to start automatically?"),
    ).toEqual([]);
    expect(routeSymptoms("investigate why the workflow does nothing")).toEqual(
      [],
    );
  });

  it.each([
    // "is not playing" / "not playing"
    "the Create a lead workflow is not playing, what to do?",
    "workflow 'Create a lead' is not playing",
    "our onboarding workflow is not playing for users",
    "workflow Export a report not playing what to do",
    "help, my workflow not playing at all",
    // "not starting"
    "the Create a lead workflow is not starting",
    "workflow 'Export a report' not starting what to do?",
    // "won't play"
    "the Create a lead workflow won't play",
    "workflow 'Export a report' won't play, what to do",
    "our workflow won't play anymore",
    // "not opening"
    "the Create a lead workflow is not opening",
    "workflow 'Export a report' isn't opening",
  ])("an ambiguous negative runs S-LAUNCH and S-AUTO: %s (A-1b)", (message) => {
    const found = symptoms(message);
    expect(found).toEqual(expect.arrayContaining(["S-LAUNCH", "S-AUTO"]));
    expect(found).not.toContain("S-LIST");
  });

  it.each([
    "the workflow doesn't open when I click it",
    "the workflow not playing when I click it",
    "my workflow isn't starting from the widget",
    "the Create a lead workflow won't open",
    "clicking the workflow does nothing",
    "click on the Export a report workflow does nothing",
    // "nothing happens"
    "nothing happens with the Create a lead workflow",
    "workflow 'Export a report': nothing happens, what to do?",
    "I open the workflow and nothing happens",
  ])("a launch that fails is S-LAUNCH alone: %s (A-1, A-1b)", (message) => {
    const found = symptoms(message);
    expect(found).toContain("S-LAUNCH");
    expect(found).not.toContain("S-AUTO");
  });

  it.each([
    "the Create a lead workflow is not working, what to do?",
    "workflow 'Export a report' is not working",
    "our onboarding workflow is not working for users",
    "workflow Create a lead not working what to do",
    "the workflow not working since yesterday",
    "my workflow not working",
    "the Create a lead workflow isn't working",
    "workflow 'Export a report' isn't working, what to do?",
    "our workflow isn't working anymore",
    "the Create a lead workflow doesn't work",
    "workflow 'Export a report' doesn't work what to do",
    "our workflow doesn't work on the lead page",
    "the Create a lead workflow stopped working",
    "workflow 'Export a report' stopped working, what to do?",
    "our workflow stopped working yesterday",
    "the Create a lead workflow is broken",
    "workflow 'Export a report' fails",
    "our workflow no longer behaves",
  ])("a workflow with a negative and no specific symptom runs S-LAUNCH and S-AUTO: %s (A-1)", (message) => {
    const found = symptoms(message);
    expect(found).toEqual(expect.arrayContaining(["S-LAUNCH", "S-AUTO"]));
    expect(found).not.toContain("S-LIST");
  });

  it("keeps the item's name on the fallback route (A-1)", () => {
    expect(
      routeSymptoms("workflow 'Create a lead' is not working, what to do?")[0]
        ?.route,
    ).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
      query: "Create a lead",
    });
  });

  it("leaves a bare how-to alone (A-1)", () => {
    expect(
      routeSymptoms("How do I make a workflow start when the page loads?"),
    ).toEqual([]);
  });

  it("keeps routeSymptom's single route for the same messages", () => {
    expect(
      routeSymptoms(
        "My workflow 'Create a lead' is not visible in the widget",
      )[0]?.route,
    ).toEqual(
      routeSymptom("My workflow 'Create a lead' is not visible in the widget"),
    );
  });
});

describe("routeSymptoms: Phase 2 wording (ALL-FEATURES step 4)", () => {
  const symptoms = (message: string) =>
    routeSymptoms(message).map((r) => r.symptom);

  it.each([
    [["S-TOOLTIP"], "the 'Lead source help' tooltip isn't showing"],
    [["S-LAUNCHER"], "the Start tour launcher is not visible on the lead page"],
    [
      ["S-TOOLTIP", "S-LAUNCHER"],
      "the tooltip/launcher isn't showing on the lead page",
    ],
    [["S-VALIDATION"], "the email validation is not firing"],
    [["S-VALIDATION"], "my validation doesn't trigger when the field is empty"],
    [
      ["S-VALIDATION"],
      "the Save button is not disabled when the email is empty",
    ],
    [["S-VALIDATION"], "the field not disabled even though the check fails"],
    [
      ["S-VALIDATION"],
      "the Submit button stays disabled after I fix the email",
    ],
    [["S-LAUNCHER", "S-VALIDATION"], "the Save button does nothing"],
    [
      ["S-LAUNCHER", "S-VALIDATION"],
      "nothing happens when I click the Start button",
    ],
  ])("%j for %s", (expected, message) => {
    expect(symptoms(message)).toEqual(expected);
  });

  it("a button that does nothing runs the content check without a name, so no item is called unpublished", () => {
    const [first] = routeSymptoms("the 'Save' button does nothing");
    expect(first?.route).toEqual({
      packId: "content-not-visible",
      kind: "launcher",
    });
  });

  it("keeps how-tos, the widget and Studio wording out", () => {
    expect(symptoms("How do I make a validation fire on blur?")).toEqual([]);
    expect(symptoms("the Apty widget button does nothing")).not.toContain(
      "S-LAUNCHER",
    );
    expect(symptoms("the validation is not firing in studio")).toEqual([]);
    expect(symptoms("the email validation is not firing")).toContain(
      "S-VALIDATION",
    );
  });
});

describe("routeSymptoms: Phase 3 wording (ALL-FEATURES Phase 3 step 3)", () => {
  const symptoms = (message: string) =>
    routeSymptoms(message).map((r) => r.symptom);
  const routeOf = (message: string, symptom: string) =>
    routeSymptoms(message).find((r) => r.symptom === symptom)?.route;

  it.each([
    [["S-ANNOUNCE"], "the 'Holiday hours' announcement isn't showing"],
    [["S-ANNOUNCE"], "the announcement keeps showing after users dismiss it"],
    [["S-ANNOUNCE"], "our announcement is not working"],
    [["S-CHECKLIST"], "the Getting started checklist is not visible"],
    [["S-CHECKLIST"], "checklist items do not get ticked off when completed"],
    [["S-KC"], "the help library article is not showing"],
    [["S-KC"], "the KC article 'Expense policy' is missing"],
    [["S-LOCALE"], "the widget shows English instead of French"],
    [["S-LOCALE"], "the language picker does not list German"],
    [["S-ONBOARD"], "the onboarding tasks are not showing"],
    [["S-LINK"], "the Apty link we shared does not open the announcement"],
    [["S-SAVE"], "Save for later is not keeping anything"],
    [["S-REMIND"], "the reminder never fires"],
    [["S-SCRIPT"], "our custom script is not running on the page"],
    [["S-SCRIPT"], "the augmentation script doesn't run"],
  ])("%j for %s", (expected, message) => {
    expect(symptoms(message)).toEqual(expected);
  });

  it.each([
    [["S-ANNOUNCE", "S-AUTO"], "the popup keeps showing"],
    [["S-ANNOUNCE", "S-AUTO"], "the pop-up is not appearing for new users"],
    [["S-CHECKLIST", "S-ONBOARD"], "my progress is lost"],
    [["S-CHECKLIST", "S-ONBOARD"], "users lose their progress every day"],
    [["S-CHECKLIST"], "the checklist progress was reset"],
    [["S-LINK"], "the link does nothing"],
    [["S-LINK"], "the link to the announcement doesn't open"],
  ])("the union fallback for ambiguous wording: %j for %s", (expected, message) => {
    expect(symptoms(message)).toEqual(expected);
  });

  it("the union fallback adds nothing without a negative, for a kind no link opens, or to a how-to", () => {
    expect(symptoms("the popup looks great")).toEqual([]);
    expect(symptoms("my progress bar is green")).toEqual([]);
    expect(symptoms("the tooltip link does nothing")).not.toContain("S-LINK");
    expect(symptoms("How do I add a link to a popup?")).toEqual([]);
  });

  it("the item's own name is not wording: a 'reminder' or 'saved' in it adds no symptom", () => {
    expect(
      symptoms("the announcement 'Quarter close reminder' isn't showing"),
    ).toEqual(["S-ANNOUNCE"]);
    expect(
      symptoms("the knowledge content 'Saved searches guide' is missing"),
    ).toEqual(["S-KC"]);
    expect(
      symptoms("the reminder for 'Quarter close reminder' never showed"),
    ).toEqual(["S-REMIND"]);
  });

  it("a workflow permalink runs S-LAUNCH and S-LINK together", () => {
    expect(
      symptoms("the permalink for the Create a lead workflow does nothing"),
    ).toEqual(["S-LAUNCH", "S-LINK"]);
  });

  it("each Phase 3 symptom runs the check its items need", () => {
    expect(
      routeOf("the KC article 'Expense policy' is missing", "S-KC"),
    ).toEqual({
      packId: "content-not-visible",
      kind: "knowledgeContent",
      query: "Expense policy",
    });
    expect(
      routeOf("the widget shows English instead of French", "S-LOCALE"),
    ).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
      language: "fr",
    });
    expect(routeOf("the reminder never fires", "S-REMIND")).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
    });
    expect(
      routeOf("our custom script is not running on the page", "S-SCRIPT"),
    ).toEqual({ packId: "logs-and-errors" });
    const link = routeOf(
      "this link https://crm.example.test/lead?aptyref=AN:a1 does not open",
      "S-LINK",
    );
    expect(link).toMatchObject({
      packId: "content-not-visible",
      kind: "announcement",
      permalink: { type: "AN", sourceId: "a1" },
    });
  });

  it("keeps how-tos and Studio wording out", () => {
    expect(symptoms("How do I set a reminder for a workflow?")).toEqual([]);
    expect(symptoms("what is an onboarding task?")).toEqual([]);
    expect(
      symptoms("the announcement preview is not showing in studio"),
    ).toEqual([]);
    expect(symptoms("the reminder never fires")).not.toEqual([]);
  });
});

describe("an item's name does not decide its type (owner C15)", () => {
  it.each([
    ["the checklist 'Sales workflow basics' isn't showing", "checklist"],
    ["the 'Month-end checklist' workflow doesn't start", "workflow"],
    ["the workflow 'New hire checklist' is not visible", "workflow"],
    ["'New hire checklist' is not showing in the widget", "checklist"],
  ])("%s → %s", (message, kind) => {
    // As the responder picks it: the single route, else the first symptom's.
    const route = routeSymptom(message) ?? routeSymptoms(message)[0]?.route;
    expect(route && "kind" in route ? route.kind : undefined).toBe(kind);
  });
});

describe("an unquoted message naming two kinds asks which (owner 3b)", () => {
  const AMBIGUOUS = "the Sales workflow basics checklist isn't showing";

  it.each([
    [AMBIGUOUS, ["workflow", "checklist"]],
    [
      "the onboarding checklist tooltip isn't showing",
      ["tooltip", "checklist"],
    ],
    // Owner C15-R2: a quoted name keeps its rule.
    ["the checklist 'Sales workflow basics' isn't showing", []],
    ["the 'Sales workflow basics' checklist isn't showing", []],
    // "onboarding" names no kind (KIND_WORDS has no onboarding entry).
    ["Employee onboarding workflow doesn't start", []],
    // The same kind twice is one kind.
    ["the workflow, the flow I built, isn't showing", []],
    ["my checklist, a learning path, isn't showing", []],
    // A step belongs to its workflow: the other kind word names the step.
    ["the tooltip on the workflow step isn't showing", []],
    ["the tooltip on the workflow step", []],
  ])("%s → %j", (message, kinds) => {
    expect(kindChoicesIn(message)).toEqual(kinds);
  });

  it("the chosen kind decides the symptom and the item's name", () => {
    expect(routeSymptoms(AMBIGUOUS, "checklist")).toEqual([
      {
        symptom: "S-CHECKLIST",
        route: {
          packId: "content-not-visible",
          kind: "checklist",
          query: "Sales workflow basics",
        },
      },
    ]);
    expect(routeSymptom(AMBIGUOUS, "workflow")).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
      query: "Sales",
    });
    expect(
      routeCheck(AMBIGUOUS, {
        packId: "content-not-visible",
        kind: "checklist",
      }),
    ).toEqual({
      packId: "content-not-visible",
      kind: "checklist",
      query: "Sales workflow basics",
    });
  });

  it("the chosen kind runs that kind's symptom only", () => {
    const message = "the onboarding checklist tooltip isn't showing";
    expect(routeSymptoms(message, "checklist").map((s) => s.symptom)).toEqual([
      "S-CHECKLIST",
    ]);
    expect(routeSymptoms(message, "tooltip").map((s) => s.symptom)).toEqual([
      "S-TOOLTIP",
    ]);
  });

  it("a kind the message does not name leaves the name as before", () => {
    expect(
      routeCheck("the Create a lead workflow is missing", {
        packId: "content-not-visible",
        kind: "tooltip",
      }),
    ).toMatchObject({ kind: "tooltip", query: "Create a lead" });
  });
});

describe("wording the live cases used", () => {
  it.each([
    "why am I not able to see the Error Review workflow",
    "I could not see the Error Review workflow in the list",
  ])('"%s" is a workflow that is not visible', (message) => {
    expect(routeSymptom(message)).toMatchObject({
      packId: "content-not-visible",
      kind: "workflow",
    });
  });

  it.each([
    ["worklfow", "workflow"],
    ["workfow", "workflow"],
    ["tootlip", "tooltip"],
    ["annoucement", "announcement"],
  ] as const)('reads the slip "%s" as %s', (slip, kind) => {
    expect(
      routeSymptom(`the ${slip} Error Review is not showing`),
    ).toMatchObject({ packId: "content-not-visible", kind });
  });

  it('never reads a real word one letter off a kind ("launches") as that kind', () => {
    expect(withKindTyposFixed("the step launches but nothing shows")).toBe(
      "the step launches but nothing shows",
    );
  });

  it("a how-to question or a file request reports no problem", () => {
    expect(reportsProblem("How do I add a rule to a launcher?")).toBe(false);
    expect(reportsProblem("get segments.json")).toBe(false);
    expect(reportsProblem("why is Error Review in the wrong segment")).toBe(
      true,
    );
  });
});

describe("wording the 2026-12-08 hand test used", () => {
  it.each([
    [
      "Create quarterly reports workflow is not visible in widget",
      "Create quarterly reports",
    ],
    [
      "How to plan quarterly reports workflow is not visible in widget",
      "How to plan quarterly reports",
    ],
    [
      "why Set up team defaults workflow is not showing",
      "Set up team defaults",
    ],
  ])('"%s" checks the workflow it names', (message, name) => {
    // The name is looked up in the published content first (named-item.ts).
    expect(routeSymptom(message)).toEqual({
      packId: "content-not-visible",
      kind: "workflow",
    });
    expect(namesGivenIn(message)).toEqual([name]);
    expect(bareItemName(message)).toBe(name);
  });

  it.each([
    [
      "why set up team defaults workflow ballon is coming as broken step",
      "set up team defaults",
    ],
    [
      "set up team defaults workflow balloon shows a broken step",
      "set up team defaults",
    ],
    ["the Onboard a hire workflow has a broken step", "Onboard a hire"],
  ])('"%s" is a step problem of the workflow it names', (message, name) => {
    expect(routeSymptoms(message).map((s) => s.symptom)).toEqual(["S-STEP"]);
    expect(routeSymptoms(message)[0]?.route).toMatchObject({
      packId: "element-not-found",
      kind: "workflow",
    });
    expect(namesGivenIn(message)).toEqual([name]);
  });

  it.each([
    ["is there any visibility rule for code tooltip ?", "code"],
    ["is there a rule for the Region tooltip", "Region"],
    ["what is the visibility rule for code tooltip", "code"],
    ["does the Region tooltip have a visibility rule", "Region"],
  ])('"%s" asks about the rules of the item it names', (message, name) => {
    expect(asksAboutRules(message)).toBe(true);
    expect(reportsProblem(message)).toBe(true);
    expect(namesGivenIn(message)).toEqual([name]);
  });

  it.each([
    "could you check if any custom script is being applied",
    "can you check whether a custom script runs on this page",
    "is any custom javascript injected here",
  ])('"%s" runs the script check', (message) => {
    expect(routeSymptoms(message).map((s) => s.symptom)).toContain("S-SCRIPT");
  });

  // Guards: these passed before the fix and must still pass.
  it.each([
    "how to make a workflow not visible to some users",
    "how do I create a workflow",
    "How do I add a rule to a launcher?",
  ])('"%s" stays a how-to question', (message) => {
    expect(routeSymptom(message)).toBeUndefined();
    expect(routeSymptoms(message)).toEqual([]);
  });

  it.each([
    ["Some workflows are not visible in the widget", undefined],
    ["Users can't see workflow in the widget", undefined],
    ["My workflow is not visible in the widget", undefined],
    ["workflow is not visible in the widget", undefined],
  ])('"%s" names no workflow', (message, query) => {
    expect(routeSymptom(message)?.query).toBe(query);
  });

  it("a step word is never the item's name", () => {
    expect(namesGivenIn("the workflow balloon is broken")).toEqual([]);
  });
});

describe("a word in an item's or a page's name is not the wording (pilot review)", () => {
  it("routes a tooltip on a page whose name has such a word", () => {
    expect(
      routeSymptom("The tooltip on the Settings page is not showing"),
    ).toEqual({ packId: "content-not-visible", kind: "tooltip" });
  });

  it("routes an item whose name has such a word", () => {
    expect(routeSymptom('Tooltip "Clicks report" is not showing')).toEqual({
      packId: "content-not-visible",
      kind: "tooltip",
      query: "Clicks report",
    });
  });

  it("gives a workflow whose name has such a word the symptoms any other name gets", () => {
    const symptoms = (name: string) =>
      routeSymptoms(
        `Why is the "${name}" workflow not visible in the widget?`,
      ).map((s) => s.symptom);

    expect(symptoms("Edit settings")).toEqual(symptoms("Create invoice"));
  });
});

describe("a step that does not show, as an SE types it (on-call report, 4.x Infor)", () => {
  const message =
    "first step of testing workflow is not coming and i am getting workflow error";

  it("names the workflow, not the step phrase before it", () => {
    expect(namesGivenIn(message)).toEqual(["testing"]);
    expect(bareItemName(message)).toBe("testing");
  });

  it("checks step 1 of the workflow, not whether it opens or starts", () => {
    expect(routeSymptom(message)).toEqual({
      packId: "element-not-found",
      kind: "workflow",
      step: 1,
    });
    expect(routeSymptoms(message).map((s) => s.symptom)).toEqual(["S-STEP"]);
  });

  it.each([
    ["step 2 of the Create lead workflow is not showing", "Create lead", 2],
    ["the 3rd step of Create lead workflow is stuck", "Create lead", 3],
    ["second step in onboarding workflow isn't appearing", "onboarding", 2],
    [
      'step 2 of the "New launcher guide" workflow does not show',
      "New launcher guide",
      2,
    ],
  ])("%s", (said, name, step) => {
    expect(namesGivenIn(said)).toEqual([name]);
    expect(routeSymptom(said)).toMatchObject({
      packId: "element-not-found",
      kind: "workflow",
      step,
    });
  });

  it("is not misled by a kind's word in the workflow's name, quoted or not", () => {
    for (const said of [
      "step 2 of the Widget tour workflow does not show",
      "step 2 of the workflow for tooltips workflow does not show",
      'step 2 of the "Announcement of the week" workflow is missing',
    ]) {
      expect(routeSymptoms(said, "workflow").map((s) => s.symptom)).toContain(
        "S-STEP",
      );
    }
    expect(
      routeSymptoms(
        'the "Step 2 approval" workflow is not showing in the widget',
      ),
    ).toEqual([expect.objectContaining({ symptom: "S-LIST" })]);
  });

  it("reads the WorkFlow Error modal as a step that failed while playing", () => {
    expect(
      routeSymptoms("i am getting workflow error on testing workflow").map(
        (s) => s.symptom,
      ),
    ).toEqual(["S-STEP"]);
  });

  it("keeps a workflow that is not listed, and a tooltip on a step, as they were", () => {
    expect(
      routeSymptoms("testing workflow is not showing in the widget"),
    ).toEqual([expect.objectContaining({ symptom: "S-LIST" })]);
    expect(
      routeSymptom("the tooltip on the workflow step isn't showing"),
    ).not.toMatchObject({ packId: "element-not-found" });
  });
});

describe("a pasted 5.x player log", () => {
  it("checks the step of the workflow the log names by ID", () => {
    expect(
      routeSymptom(
        "[ya] Flow Step Broken: Error: Step 019ff0ca-fac8 in flow 019fc1e0-81e0-7215 is broken",
      ),
    ).toEqual({
      packId: "element-not-found",
      kind: "workflow",
      query: "019fc1e0-81e0-7215",
    });
  });

  it("reads an activation error as a log to explain, not a step not found", () => {
    expect(
      routeSymptom(
        "[Qs] Workflow step activation failed: Error: Error activating attached step 01a1 in workflow 01a2",
      ),
    ).toEqual({ packId: "logs-and-errors" });
  });
});

describe("Admin configuration asks", () => {
  const symptoms = (message: string) =>
    routeSymptoms(message).map((found) => found.symptom);

  it.each([
    "check the admin config",
    "audit the application settings",
    "is the widget configured right?",
    "config issue on this page",
    "can you review the app setup for this tenant",
  ])("routes %j to the Admin audit", (message) => {
    expect(symptoms(message)).toEqual(["S-ADMIN"]);
    expect(routeSymptom(message)).toEqual({ packId: "widget-not-visible" });
  });

  it.each([
    "where is the restriction setting in Admin",
    "settings dropdown in Studio",
    "check the setup",
    "check the tooltip settings",
    "the admin settings page is blank",
    "is the SSO configured correctly?",
    "the misconfigured segment hides the tooltip",
  ])("does not route %j to the Admin audit", (message) => {
    expect(symptoms(message)).not.toContain("S-ADMIN");
  });

  it("leaves a config error in the logs to the logs check", () => {
    expect(
      symptoms("there are configuration errors in the console logs"),
    ).toEqual(["S-LOGS"]);
  });

  it("runs the Admin audit beside a content symptom when the ask names the app", () => {
    expect(
      symptoms("the workflow is not showing, is the app configured correctly?"),
    ).toContain("S-ADMIN");
  });

  it("runs the reported symptom and the Admin audit for a combined ask", () => {
    expect(symptoms("the widget is missing, check the admin settings")).toEqual(
      ["S-WIDGET", "S-ADMIN"],
    );
  });
});

describe("R1-M5: capture routing leaves end-user, preview and Studio-UI wording alone", () => {
  // What the router at 25a6e63 returned for these: the model, or the item's own symptoms.
  it.each([
    ["Users can't select the element because the Save tooltip covers it", []],
    [
      "In Studio preview the Order workflow doesn't highlight the Submit button",
      ["S-LAUNCH", "S-AUTO"],
    ],
    ["Studio is slow when loading the Help tooltip list", []],
  ])("does not route %j to the capture check", (message, symptoms) => {
    expect(routeSymptom(message)).toBeUndefined();
    expect(routeSymptoms(message).map((found) => found.symptom)).toEqual(
      symptoms,
    );
  });

  it.each([
    "Studio can't pick the Save button for the Order workflow",
    "Studio won't pick the Save button for the Help tooltip",
    "Studio's highlight is behind the popup for the Help tooltip",
    "Studio hangs when I capture step 3 of the Order workflow",
    "the picker selects the parent instead of the button for the Help tooltip",
    "Studio generates nth-child selectors for the Order workflow",
    // R2 nit: preview beside a real capture ask.
    "After the preview, Studio can't capture the Save button for the Order workflow",
    // R2 nit: "won't let me" and the passive.
    "Studio won't let me pick the Save button for the Order workflow",
    "the Save button can't be captured in Studio for the Help tooltip",
  ])("still routes %j to the capture check", (message) => {
    expect(routeSymptom(message)).toMatchObject({
      packId: "element-not-found",
      capture: true,
    });
  });
});

describe("R1-m7: the capture flag survives de-duplication and Run checks", () => {
  const message = "Studio hangs when I capture step 3 of the Order workflow";

  it("keeps the capture-flagged S-STEP route in routeSymptoms", () => {
    expect(routeSymptoms(message)).toEqual([
      {
        symptom: "S-STEP",
        route: expect.objectContaining({ capture: true, step: 3 }),
      },
    ]);
  });

  it("keeps capture through routeCheck (Run checks, Re-check)", () => {
    expect(
      routeCheck(message, { packId: "element-not-found", kind: "workflow" }),
    ).toMatchObject({ packId: "element-not-found", capture: true });
    expect(
      routeCheck("the Save step of the Order workflow is not found", {
        packId: "element-not-found",
        kind: "workflow",
      }),
    ).not.toHaveProperty("capture");
  });
});

describe("R1-m8: page-wide picks, screenshots and date pickers", () => {
  it("sends a page-wide pick failure to the page check even when it names an item", () => {
    expect(
      routeSymptom(
        "Studio can't select any element on the page for the Lead tooltip",
      ),
    ).toEqual({ packId: "page-readiness" });
  });

  it("keeps a capture ask that mentions an attached screenshot or a date picker", () => {
    expect(
      routeSymptom(
        "Studio can't pick the Save button for the Order workflow, screenshot attached",
      ),
    ).toMatchObject({ packId: "element-not-found", capture: true });
    expect(
      routeSymptom(
        "Studio cannot capture the date picker for the Lead tooltip",
      ),
    ).toMatchObject({ packId: "element-not-found", capture: true });
  });

  it("still leaves capturing a screenshot and a user's own date picker alone", () => {
    expect(
      routeSymptom("Studio can't capture a screenshot of the Order workflow"),
    ).not.toMatchObject({ capture: true });
    expect(
      routeSymptom("the date picker won't select a date in the Lead tooltip"),
    ).not.toMatchObject({ capture: true });
  });
});

describe("R1-m6: an Admin ask leaves the item's name alone, and Admin's own saving is not an audit", () => {
  it("keeps Admin wording that is part of the item's name", () => {
    const found = routeSymptoms(
      "the workflow called Admin settings sync is not visible",
    );
    expect(found.map((f) => f.symptom)).not.toContain("S-ADMIN");
    expect(found.map((f) => (f.route as { query?: string }).query)).toContain(
      "Admin settings sync",
    );
  });

  it("does not route Admin's own save failure to the audit", () => {
    expect(
      routeSymptoms(
        "the admin settings are not saved for the Help launcher",
      ).map((f) => f.symptom),
    ).not.toContain("S-ADMIN");
  });
});

describe("R2-M9: Studio's own date, colour, time and file pickers are not capture", () => {
  it.each([
    "Studio's colour picker won't select red for the Help tooltip",
    "In Studio the date picker won't select a date for the Help tooltip schedule",
    "Studio's date picker doesn't select the end date for the Lead tooltip",
    "the file picker in Studio can't select the image for the Help tooltip",
    "Studio's time picker won't select 10:00 for the Help tooltip",
  ])("%s", (message) => {
    expect(routeSymptom(message)).not.toMatchObject({ capture: true });
  });

  it.each([
    "Studio cannot capture the date picker for the Lead tooltip",
    "Studio can't pick the date picker input on step 2 of the Order workflow",
  ])("still capture: %s", (message) => {
    expect(routeSymptom(message)).toMatchObject({
      packId: "element-not-found",
      capture: true,
    });
  });
});

describe("R2-m4: a freeze is capture when a pick or capture verb is in the same clause", () => {
  it.each([
    "Studio freezes when I click the Save button to capture it for the Lead tooltip",
    "Studio freezes when I click the Save button to capture it on step 2 of the Order workflow",
  ])("%s", (message) => {
    expect(routeSymptom(message)).toMatchObject({ capture: true });
  });
});

describe("R2-m5: selecting in Studio's own lists is not a pick", () => {
  it.each([
    "Studio hangs when I select step 3 of the Order workflow in the list",
    "Studio freezes when I select the Help tooltip from the list",
  ])("%s", (message) => {
    expect(routeSymptom(message)).not.toMatchObject({ capture: true });
  });
});

describe("R2-m6: picking nothing at all is the page check, whatever else the message names", () => {
  it.each([
    "Studio cannot pick anything on the Accounts page",
    "Studio can't capture anything for the Lead tooltip",
  ])("%s", (message) => {
    expect(routeSymptom(message)).toEqual({ packId: "page-readiness" });
  });
});

describe("R2-m13: saving that worked is no reason to drop an Admin audit", () => {
  it.each([
    "after saving the admin settings the Help launcher disappeared",
    "the Help launcher is not visible after saving, check the admin config",
  ])("%s", (message) => {
    expect(routeSymptoms(message).map((f) => f.symptom)).toContain("S-ADMIN");
  });

  it("still leaves Admin's own save failure alone (guard)", () => {
    expect(
      routeSymptoms("Admin won't save the widget settings").map(
        (f) => f.symptom,
      ),
    ).not.toContain("S-ADMIN");
  });
});
