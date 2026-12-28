import { describe, expect, it, vi } from "vitest";
import type { ElementProbe } from "../element-probe.js";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import tourFile from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import { withStepPages5x } from "./step-pages-5x.js";
import type { ClientEvidence } from "./types.js";

/** The file's order is not the steps' order: its second row is step 1. */
const tourSteps = tourFile.map((step, i) => ({
  ...step,
  order: [3, 1, 2][i],
}));
const TOUR_FILE = "workflow-0c000000-0000-7000-8000-000000000002.json";
const START = "nav a.reports";
const LATER = "#panel-4711 button";
const ENTRY_RULE = "0b000000-0000-7000-8000-0000000000e1";

function probeFinding(here: readonly string[]) {
  return vi.fn(async ({ selector }: { selector: string }) => {
    const count = here.includes(selector) ? 1 : 0;
    const probe: ElementProbe = {
      ok: true,
      frames: [
        {
          depth: 0,
          sameOriginAsTop: true,
          answered: true,
          test: {
            invalid: false,
            matchCount: count,
            renderedCount: count,
            brokenHostIndex: null,
            brokenHostCause: null,
            shadowMatches: 0,
            closedShadowMatches: 0,
            chosen: count ? { rendered: true, inViewport: true } : null,
          },
        },
      ],
    };
    return probe;
  });
}

function stepsWithLaterEntry(): Array<Record<string, unknown>> {
  const steps = structuredClone(tourSteps) as Array<Record<string, unknown>>;
  Object.assign(steps[2] as Record<string, unknown>, {
    enableEntryPoint: true,
    entryPointRuleId: ENTRY_RULE,
  });
  return steps;
}

async function paged(here: readonly string[], evidence: ClientEvidence) {
  const checked = diagnoseContentNotVisible(
    evidence,
    "workflow",
    "Take a tour",
    undefined,
    { symptom: "S-STEP" },
  );
  return withStepPages5x(checked, evidence, "Take a tour", probeFinding(here));
}

describe("a workflow played from a page that is not where it starts (A-5)", () => {
  it("names the later step whose element is on this page", async () => {
    const result = await paged(
      [LATER],
      evidenceFrom({ ...capture(), [TOUR_FILE]: tourSteps }),
    );
    const gate = result.gates.find((g) => g.ruleId === "LC5-05");
    expect(gate).toMatchObject({ status: "fail", reason: "startOnOtherPage" });
    expect(gate?.detail).toContain(
      "starts at step 1, whose element is not on this page; this page holds the element of step 2",
    );
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]?.fix).toContain(
      "make step 2 an entry point",
    );
  });

  it("blames the entry rule when that later step is an entry point whose rule is false here", async () => {
    const evidence: ClientEvidence = {
      ...evidenceFrom({ ...capture(), [TOUR_FILE]: stepsWithLaterEntry() }),
      ruleEval: {
        pageUrl: "https://app.example.com/home",
        results: { [ENTRY_RULE]: false },
        traces: {
          [ENTRY_RULE]: [
            {
              source: "page",
              key: "path",
              operator: "contains",
              value: "/home",
              right: "/reports",
              result: false,
            },
          ],
        },
        names: { [ENTRY_RULE]: "On the reports page" },
      },
    };
    const result = await paged([LATER], evidence);
    const cause = result.verdict.causes[0];
    expect(cause?.summary).toContain(
      'its entry rule "On the reports page" is false here, so the run starts at step 1',
    );
    expect(cause?.evidence[0]).toContain('rule "On the reports page":');
  });

  it("says the run does not start on this page when no step's element is here", async () => {
    const result = await paged(
      [],
      evidenceFrom({ ...capture(), [TOUR_FILE]: tourSteps }),
    );
    expect(result.gates.find((g) => g.ruleId === "LC5-05")?.reason).toBe(
      "noStepHere",
    );
    expect(result.verdict.headline).toContain(
      "none of its steps' elements are on this page",
    );
  });

  it("adds nothing when the start step's element is here", async () => {
    const evidence = evidenceFrom({ ...capture(), [TOUR_FILE]: tourSteps });
    const result = await paged([START, LATER], evidence);
    expect(result.gates.some((g) => g.ruleId === "LC5-05")).toBe(false);
  });

  it("adds nothing while an entry rule leaves the start step undecided", async () => {
    const evidence = evidenceFrom({
      ...capture(),
      [TOUR_FILE]: stepsWithLaterEntry(),
    });
    const result = await paged([], evidence);
    expect(result.gates.some((g) => g.ruleId === "LC5-05")).toBe(false);
  });
});
