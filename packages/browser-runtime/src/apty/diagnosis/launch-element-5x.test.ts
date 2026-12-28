import { describe, expect, it, vi } from "vitest";
import type { ElementProbe } from "../element-probe.js";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import tourFile from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import { withStartStepElement5x } from "./launch-element-5x.js";

/** The file's order is not the steps' order: its second row is step 1. */
const tourSteps = tourFile.map((step, i) => ({
  ...step,
  order: [3, 1, 2][i],
}));
const TOUR_FILE = "workflow-0c000000-0000-7000-8000-000000000002.json";
const withTourSteps = () =>
  evidenceFrom({ ...capture(), [TOUR_FILE]: tourSteps });

const START_SELECTOR = "nav a.reports";

function probeMatching(count: number) {
  return vi.fn(
    async ({ selector }: { selector: string }): Promise<ElementProbe> => ({
      ok: true,
      frames: [
        {
          depth: 0,
          sameOriginAsTop: true,
          answered: true,
          test: {
            invalid: false,
            matchCount: selector === START_SELECTOR ? count : 1,
            renderedCount: selector === START_SELECTOR ? count : 1,
            brokenHostIndex: null,
            brokenHostCause: null,
            shadowMatches: 0,
            closedShadowMatches: 0,
            chosen:
              selector === START_SELECTOR && count === 0
                ? null
                : { rendered: true, inViewport: true },
          },
        },
      ],
    }),
  );
}

async function launched(count: number) {
  const evidence = withTourSteps();
  const checked = diagnoseContentNotVisible(
    evidence,
    "workflow",
    "Take a tour",
    undefined,
    {
      symptom: "S-LAUNCH",
    },
  );
  const probe = probeMatching(count);
  const result = await withStartStepElement5x(
    checked,
    evidence,
    "Take a tour",
    probe,
  );
  return { result, probe };
}

describe("the start step's element for a workflow that does not open (A-5)", () => {
  it("probes only the start step (step 1, the second in the file) and says it is found", async () => {
    const { result, probe } = await launched(1);
    expect(probe.mock.calls.map(([t]) => t.selector)).toEqual([START_SELECTOR]);
    const lookup = result.gates.find((g) => g.id === "lookup");
    expect(lookup?.status).toBe("pass");
    expect(lookup?.detail).toMatch(/^The start step \(step 1\): /);
    expect(lookup?.evidence).toContain(`selector: ${START_SELECTOR}`);
  });

  it("makes a start-step element the player cannot find the cause", async () => {
    const { result } = await launched(0);
    expect(result.gates.find((g) => g.id === "lookup")?.status).toBe("fail");
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.at(-1)?.summary).toMatch(
      /^The start step \(step 1\): /,
    );
  });

  it("names the start step by its order, not its place in the file, for the card to show (D-3)", async () => {
    const { result } = await launched(0);
    const lookup = result.gates.find((g) => g.id === "lookup");
    const cause = result.verdict.causes.at(-1);
    expect(lookup?.detail).toBe(
      "The start step (step 1): the stored selector matches nothing on this page.",
    );
    expect(cause?.summary).toBe(lookup?.detail);
    for (const params of [lookup?.params, cause?.params]) {
      expect(params).toMatchObject({ part: "start", n: 1 });
    }
    expect(
      [...(lookup?.evidence ?? []), ...(cause?.evidence ?? [])].some((line) =>
        line.startsWith("Step 2"),
      ),
    ).toBe(false);
  });

  it("says when the selector is ambiguous", async () => {
    const { result } = await launched(3);
    const lookup = result.gates.find((g) => g.id === "lookup");
    expect(lookup?.status).not.toBe("pass");
    expect(lookup?.evidence.join(" ")).toContain("matches = 3");
  });

  it("probes every possible start step when an entry point's rule is not decided", async () => {
    const steps = structuredClone(tourSteps) as Array<Record<string, unknown>>;
    Object.assign(steps[2] as Record<string, unknown>, {
      enableEntryPoint: true,
      entryPointRuleId: "0b000000-0000-7000-8000-0000000000e1",
    });
    const evidence = evidenceFrom({ ...capture(), [TOUR_FILE]: steps });
    const checked = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Take a tour",
      undefined,
      { symptom: "S-LAUNCH" },
    );
    const probe = probeMatching(0);

    const result = await withStartStepElement5x(
      checked,
      evidence,
      "Take a tour",
      probe,
    );

    expect(probe.mock.calls.map(([t]) => t.selector)).toEqual([
      "#panel-4711 button",
      START_SELECTOR,
    ]);
    const lookups = result.gates.filter((g) => g.id === "lookup");
    expect(lookups.map((g) => g.detail.split(":")[0])).toEqual([
      "A possible start step (step 2)",
      "A possible start step (step 1)",
    ]);
    // Step 2's element is found, so which step starts decides: no cause.
    expect(
      result.verdict.causes.some((c) => /start step/.test(c.summary)),
    ).toBe(false);
  });

  it("looks again before calling the start step's element missing, as the player waits for it", async () => {
    const evidence = withTourSteps();
    const checked = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Take a tour",
      undefined,
      { symptom: "S-LAUNCH" },
    );
    let calls = 0;
    const late = vi.fn(async (target: { selector: string }) => {
      calls += 1;
      return probeMatching(calls === 1 ? 0 : 1)(target);
    });
    const sleep = vi.fn(async () => undefined);

    const result = await withStartStepElement5x(
      checked,
      evidence,
      "Take a tour",
      late,
      { retryDelaysMs: [1000, 2000], sleep },
    );

    expect(sleep).toHaveBeenCalledWith(1000);
    const lookup = result.gates.find((g) => g.id === "lookup");
    expect(lookup?.status).toBe("pass");
    expect(lookup?.evidence).toContain("found 1000 ms after the first look");
    expect(
      result.verdict.causes.some((c) => /start step/.test(c.summary)),
    ).toBe(false);
  });

  it("does nothing for a workflow it cannot resolve", async () => {
    const evidence = withTourSteps();
    const checked = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "No such",
      undefined,
      {
        symptom: "S-LAUNCH",
      },
    );
    const probe = probeMatching(1);
    expect(
      await withStartStepElement5x(checked, evidence, "No such", probe),
    ).toBe(checked);
    expect(probe).not.toHaveBeenCalled();
  });
});
