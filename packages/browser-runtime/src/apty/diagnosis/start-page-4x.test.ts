import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom, withTestRegex } from "./diagnosis-test-utils";
import { runFlow4x } from "./flow-4x";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import { patternsOf } from "./regex-outcomes";

const PAGE = "https://crm.example.com/leads/42";
const NOW = Date.parse("2026-11-29T12:00:00Z");

const xpath = (id: number, extra: Rec = {}): Rec => ({
  id,
  elementIdentificationType: 4,
  XPath: `//button[@id='s${id}']`,
  stepType: "Attached",
  ...extra,
});

const LEADS = {
  id: 5,
  name: "Leads",
  frameIdentificationType: 3,
  URI: " /leads/",
};
const ACCOUNTS = {
  id: 6,
  name: "Accounts",
  frameIdentificationType: 3,
  URI: "/accounts",
};

function run(
  steps: Rec[],
  elements: PageFacts4x["elements"],
  {
    forms = [LEADS, ACCOUNTS],
    symptoms = ["S-LAUNCH"],
    regex = true,
    page = {},
    step,
  }: {
    forms?: Rec[];
    symptoms?: SymptomId[];
    regex?: boolean;
    page?: Partial<PageFacts4x>;
    step?: number;
  } = {},
): GroupOutput {
  const files = capture("content-4x");
  files["flow-18515.json"] = steps;
  files["form.json"] = forms;
  const evidence = evidenceFrom(files);
  return runFlow4x({
    evidence: regex ? withTestRegex(evidence, PAGE) : evidence,
    symptoms,
    query: "Create a lead",
    ...(step ? { step } : {}),
    page: { url: PAGE, elements, ...page },
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string, subject?: string) =>
  out.rows.find(
    (r) =>
      r.ruleId === ruleId &&
      (subject === undefined || r.id.endsWith(`:${subject}`)),
  );
const causeOf = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("4.x milestone pages decided on this page (R4-01, R4-02)", () => {
  it("runs the trimmed URI pattern of every page in form.json in the regex worker, as the player checks them all", () => {
    const files = capture("content-4x");
    files["flow-18515.json"] = [xpath(1, { isMilestone: true, formId: 5 })];
    files["form.json"] = [LEADS, ACCOUNTS];
    const patterns = patternsOf(evidenceFrom(files));
    expect(patterns).toContain("/leads/");
    expect(patterns).toContain("/accounts");
  });

  it("fails every page checked in the top window when another page's URI pattern throws, and picks no start by milestone", () => {
    const leadForm = {
      id: 9,
      name: "Lead form",
      frameIdentificationType: 1,
      formIdentification: [
        { elementIdentificationType: 4, XPath: "//form[@id='lead']" },
      ],
    };
    const broken = {
      id: 8,
      name: "Broken",
      frameIdentificationType: 3,
      URI: "/(",
    };
    const out = run(
      [
        xpath(1),
        xpath(2, { isMilestone: true, formId: 5 }),
        xpath(3, { isMilestone: true, formId: 9 }),
      ],
      { "1": "present", "2": "present", "3": "present", "form-9-0": "present" },
      { forms: [LEADS, broken, leadForm] },
    );
    for (const id of ["5", "9"]) {
      expect(row(out, "FR4-R4-02", id)?.status).toBe("fail");
      expect(row(out, "FR4-R4-01", id)).toBeUndefined();
    }
    expect(out.causes.find((c) => c.subject === "9")?.summary).toContain(
      'the URI pattern "/(" of Broken is not a valid regular expression',
    );
    expect(row(out, "FL4-F4-29")?.label).not.toContain("milestone whose page");
    expect(row(out, "FL4-F4-88")).toMatchObject({
      status: "pass",
      label: "Starts at step 1, whose element is on this page",
    });
  });

  it("keeps an anchor page whose anchors are all in a frame decidable when a URI pattern throws: another window's frame service checks it", () => {
    const inFrame = {
      id: 9,
      name: "Lead form",
      frameIdentificationType: 1,
      formIdentification: [
        {
          elementIdentificationType: 4,
          XPath: "//form[@id='lead']",
          frames: [{ attachIn: "iframe#main" }],
        },
      ],
    };
    const broken = {
      id: 8,
      name: "Broken",
      frameIdentificationType: 3,
      URI: "/(",
    };
    const out = run(
      [xpath(1, { isMilestone: true, formId: 9 })],
      { "1": "present", "form-9-0": "absent" },
      { forms: [broken, inFrame], page: { frames: [] } },
    );
    expect(row(out, "FR4-R4-02", "9")).toBeUndefined();
    expect(row(out, "FR4-R4-01", "9")?.label).toBe(
      "Lead form is not active on this page",
    );
  });

  it("leaves top-window pages open while another page's URI pattern was not run: it may be one that throws", () => {
    const files = capture("content-4x");
    files["flow-18515.json"] = [
      xpath(1, { isMilestone: true, formId: 5 }),
      xpath(2),
    ];
    files["form.json"] = [LEADS, ACCOUNTS];
    const ran = withTestRegex(evidenceFrom(files), PAGE);
    const outcomes = { ...ran.regex?.outcomes };
    delete outcomes["/accounts"];
    const out = runFlow4x({
      evidence: { ...ran, regex: { pageUrl: PAGE, outcomes } },
      symptoms: ["S-LAUNCH"],
      query: "Create a lead",
      page: { url: PAGE, elements: { "1": "present", "2": "present" } },
      now: NOW,
    });
    const page = row(out, "FR4-R4-01", "5");
    expect(page?.status).toBe("unknown");
    expect(page?.reason).toContain(
      'the URI pattern "/accounts" of Accounts could not be run',
    );
    expect(row(out, "FL4-F4-88")).toBeUndefined();
  });

  it("fails a milestone step attached to no page, and gives no start row for it", () => {
    const out = run([xpath(1, { isMilestone: true }), xpath(2)], {
      "1": "present",
      "2": "present",
    });
    expect(row(out, "FR4-R4-02")).toMatchObject({
      status: "fail",
      label: "Step 1 is a milestone attached to no page",
    });
    expect(row(out, "FL4-F4-88")).toBeUndefined();
  });

  it("passes a URI page whose pattern matches the address, showing the pattern and the page", () => {
    const out = run([xpath(1, { isMilestone: true, formId: 5 })], {
      "1": "present",
    });
    const page = row(out, "FR4-R4-01", "5");
    expect(page).toMatchObject({
      status: "pass",
      label: "Leads is active on this page",
    });
    expect(page?.evidence).toEqual([
      "form.json: frame 5, URI",
      "URI pattern: /leads/",
      `page: ${PAGE}`,
    ]);
  });

  it("makes a URI page that does not match a candidate: a later milestone's page is often another page of the flow", () => {
    const out = run([xpath(1), xpath(2, { isMilestone: true, formId: 6 })], {
      "1": "present",
      "2": "absent",
    });
    expect(row(out, "FR4-R4-01", "6")).toMatchObject({
      status: "unknown",
      label: "Accounts is not active on this page",
    });
    expect(out.causes.find((c) => c.ruleId === "FR4-R4-01")?.summary).toContain(
      `Step 2 is a milestone and shows only while Accounts is active, and its URI pattern "/accounts" does not match this page's address`,
    );
  });

  it("fails a URI page the player can never activate: no pattern, or one its RegExp throws on", () => {
    const out = run(
      [
        xpath(1, { isMilestone: true, formId: 7 }),
        xpath(2, { isMilestone: true, formId: 8 }),
      ],
      {},
      {
        forms: [
          { id: 7, name: "Blank", frameIdentificationType: 3, URI: "  " },
          { id: 8, name: "Broken", frameIdentificationType: 3, URI: "/(" },
        ],
      },
    );
    expect(row(out, "FR4-R4-02", "7")?.status).toBe("fail");
    expect(out.causes.find((c) => c.subject === "7")?.summary).toContain(
      "it has no URI pattern",
    );
    expect(row(out, "FR4-R4-02", "8")?.status).toBe("fail");
    expect(out.causes.find((c) => c.subject === "8")?.summary).toContain(
      'its URI pattern "/(" is not a valid regular expression',
    );
    expect(row(out, "FL4-F4-88")).toBeUndefined();
  });

  it("leaves a URI page open when its pattern was not run here, and the start with it", () => {
    const out = run(
      [xpath(1, { isMilestone: true, formId: 5 })],
      {
        "1": "absent",
      },
      { regex: false },
    );
    const page = row(out, "FR4-R4-01", "5");
    expect(page?.status).toBe("unknown");
    expect(page?.reason).toContain("could not be run on this page's address");
    expect(row(out, "FL4-F4-88")).toBeUndefined();
  });

  it("decides an anchor page from its XPath anchors, and leaves one with a CSS anchor a candidate", () => {
    const anchors = (type: 3 | 4) => [
      {
        id: 9,
        name: "Lead form",
        frameIdentificationType: 1,
        formIdentification: [
          { elementIdentificationType: 4, XPath: "//form[@id='lead']" },
          type === 4
            ? { elementIdentificationType: 4, XPath: "//h1" }
            : { elementIdentificationType: 3, CSS: "h1.title" },
        ],
      },
    ];
    const steps = [xpath(1, { isMilestone: true, formId: 9 })];
    const active = run(
      steps,
      { "1": "present", "form-9-0": "present", "form-9-1": "present" },
      { forms: anchors(4) },
    );
    expect(row(active, "FR4-R4-01", "9")?.status).toBe("pass");
    expect(row(active, "FL4-F4-29")?.label).toBe(
      "First step: step 1, the last milestone whose page is active here",
    );
    const cssMissing = run(
      steps,
      { "1": "present", "form-9-0": "present", "form-9-1": "absent" },
      { forms: anchors(3) },
    );
    expect(row(cssMissing, "FR4-R4-01", "9")?.label).toBe(
      "Lead form is likely not active on this page",
    );
    expect(causeOf(cssMissing, "FL4-F4-88")?.kind).toBe("candidate");
    const unprobed = run(steps, { "1": "present" }, { forms: anchors(4) });
    expect(row(unprobed, "FR4-R4-01", "9")?.label).toContain(
      "decided by the player's frame service",
    );
  });
});

describe("F4-88: a 4.x flow played away from its start page", () => {
  it("names step 1's page and its URI pattern when no milestone page is active here", () => {
    const out = run([xpath(1, { isMilestone: true, formId: 6 }), xpath(2)], {
      "1": "present",
      "2": "present",
    });
    const start = row(out, "FL4-F4-88");
    expect(start).toMatchObject({
      status: "fail",
      label: "Starts at step 1, on Accounts, which is not this page",
    });
    expect(start?.reason).toContain(
      `its URI pattern "/accounts" does not match this page's address`,
    );
    expect(start?.evidence).toEqual([
      "step 1 page: Accounts",
      "URI pattern: /accounts",
      `page: ${PAGE}`,
    ]);
    expect(causeOf(out, "FL4-F4-88")?.fix).toContain(
      'Open a page whose address matches "/accounts"',
    );
  });

  it("starts at the last milestone whose page is active, and says when its element is here", () => {
    const out = run(
      [
        xpath(1, { isMilestone: true, formId: 6 }),
        xpath(2, { isMilestone: true, formId: 5 }),
        xpath(3),
      ],
      { "1": "absent", "2": "present", "3": "absent" },
    );
    expect(row(out, "FL4-F4-29")?.label).toBe(
      "First step: step 2, the last milestone whose page is active here",
    );
    expect(row(out, "FL4-F4-88")).toMatchObject({
      status: "pass",
      label: "Starts at step 2, whose element is on this page",
    });
    expect(
      out.rows.some((r) => r.label.startsWith("The start step (step 2)")),
    ).toBe(true);
  });

  it("names the steps this page holds when the start step's element is on another page", () => {
    const out = run(
      [xpath(1), xpath(2), xpath(3, { isMilestone: true, formId: 6 })],
      { "1": "absent", "2": "present", "3": "present" },
    );
    const start = row(out, "FL4-F4-88");
    expect(start).toMatchObject({
      status: "fail",
      label:
        "Starts at step 1, whose element is on another page; this page holds step 2, 3",
    });
    expect(start?.reason).toContain("(no milestone page is active here)");
    expect(start?.evidence).toEqual([
      "steps with their element here: 2, 3",
      "entry point: step 3 on Accounts (URI pattern /accounts), not active here",
    ]);
  });

  it("says no step runs here when every step's element was looked for and none is here", () => {
    const out = run(
      [xpath(1), xpath(2)],
      { "1": "absent", "2": "absent" },
      {
        symptoms: ["S-STEP"],
      },
    );
    expect(row(out, "FL4-F4-88")).toMatchObject({
      status: "fail",
      label: 'No step of "Create a lead" has its element on this page',
    });
    expect(causeOf(out, "FL4-F4-88")?.kind).toBe("issue");
  });

  it("does not claim no step runs here when other steps could not be looked for", () => {
    const out = run(
      [xpath(1), { id: 2, elementIdentificationType: 1, attachTo: "#go" }],
      { "1": "absent" },
    );
    const start = row(out, "FL4-F4-88");
    expect(start?.label).toBe(
      "Starts at step 1, whose element is not on this page",
    );
    expect(start?.evidence).toEqual([
      "0 of 1 other step(s) checked; none has its element here",
    ]);
  });

  it("keeps a CSS start step a candidate, and says nothing when the start step's element was not looked for", () => {
    const css = run(
      [
        {
          id: 1,
          elementIdentificationType: 3,
          CSS: "#go",
          stepType: "Attached",
        },
        xpath(2),
      ],
      { "1": "absent", "2": "present" },
    );
    expect(row(css, "FL4-F4-88")?.status).toBe("unknown");
    expect(causeOf(css, "FL4-F4-88")?.kind).toBe("candidate");
    const unprobed = run(
      [{ id: 1, elementIdentificationType: 1, attachTo: "#go" }, xpath(2)],
      { "2": "present" },
    );
    expect(row(unprobed, "FL4-F4-88")).toBeUndefined();
  });

  it("counts a step whose frame is deeper than any frame on the page as not here", () => {
    const out = run(
      [xpath(1, { iFramePath: "iframe#main" }), xpath(2)],
      { "1": "absent", "2": "present" },
      { page: { frames: [] } },
    );
    expect(row(out, "FL4-F4-88")?.label).toBe(
      "Starts at step 1, whose element is on another page; this page holds step 2",
    );
  });

  it("follows the player past an optional start step whose element is missing", () => {
    const passes = run([xpath(1, { optional: true }), xpath(2)], {
      "1": "absent",
      "2": "present",
    });
    expect(row(passes, "FL4-F4-88")).toMatchObject({
      status: "pass",
      label:
        "Plays from step 2 after skipping optional step 1, whose element is on this page",
    });
    const fails = run([xpath(1, { optional: true }), xpath(2), xpath(3)], {
      "1": "absent",
      "2": "absent",
      "3": "present",
    });
    const start = row(fails, "FL4-F4-88");
    expect(start).toMatchObject({
      status: "fail",
      label:
        "Plays from step 2 after skipping optional step 1, whose element is on another page; this page holds step 3",
    });
    expect(start?.reason).toContain(
      "step 1 is optional with no element on this page, so the player skips to step 2",
    );
    const ends = run(
      [xpath(1, { optional: true }), xpath(2, { optional: true })],
      {
        "1": "absent",
        "2": "absent",
      },
    );
    expect(row(ends, "FL4-F4-88")).toBeUndefined();
  });

  it("skips an optional step 1 milestone whose page is not active when its element is missing, and waits for the page when it is here", () => {
    const steps = [
      xpath(1, { isMilestone: true, formId: 6, optional: true }),
      xpath(2),
    ];
    expect(
      row(run(steps, { "1": "absent", "2": "present" }), "FL4-F4-88"),
    ).toMatchObject({
      status: "pass",
      label:
        "Plays from step 2 after skipping optional step 1, whose element is on this page",
    });
    expect(
      row(run(steps, { "1": "present", "2": "present" }), "FL4-F4-88"),
    ).toMatchObject({
      status: "fail",
      label: "Starts at step 1, on Accounts, which is not this page",
    });
  });

  it("does not pass a start step whose element is in a frame no player runs in", () => {
    const crossOrigin: FrameRead4x = {
      depth: 1,
      sameOriginAsTop: false,
      answered: true,
      scriptless: false,
      owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
      sameOriginAsParent: false,
      crossOriginAbove: false,
      skippedAbove: false,
      elements: { "1": "present" },
      onPath: { "1": true },
    };
    const steps = [xpath(1, { iFramePath: "iframe#main" }), xpath(2)];
    const elements = { "1": "absent" as const, "2": "absent" as const };
    const injected = run(steps, elements, {
      page: { frames: [crossOrigin], mode: "injected" },
    });
    expect(row(injected, "FL4-F4-88")).toBeUndefined();
    const extension = (built?: FrameRead4x["built"]) =>
      run(steps, elements, {
        page: {
          frames: [{ ...crossOrigin, ...(built ? { built } : {}) }],
          mode: "extension",
        },
      });
    expect(row(extension({ covered: true }), "FL4-F4-88")?.status).toBe("pass");
    // downloads.service.ts:98-119@bbb4cbc: the Client runs only in the URLs it was built with.
    for (const built of [undefined, { covered: false as const, fix: "Add it" }])
      expect(row(extension(built), "FL4-F4-88")?.status).not.toBe("pass");
  });

  it("names the start step only when no step or step 1 is named: a run at a later step goes on at that step", () => {
    const steps = [xpath(1), xpath(2)];
    const elements = { "1": "absent" as const, "2": "present" as const };
    expect(
      row(run(steps, elements, { symptoms: ["S-STEP"], step: 2 }), "FL4-F4-88"),
    ).toBeUndefined();
    expect(
      row(run(steps, elements, { symptoms: ["S-STEP"], step: 1 }), "FL4-F4-88")
        ?.status,
    ).toBe("fail");
    expect(
      row(run(steps, elements, { symptoms: ["S-STEP"] }), "FL4-F4-88")?.status,
    ).toBe("fail");
  });
});
