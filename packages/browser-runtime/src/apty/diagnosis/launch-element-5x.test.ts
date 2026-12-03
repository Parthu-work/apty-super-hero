import { describe, expect, it, vi } from "vitest";
import type { ElementProbe } from "../element-probe.js";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import tourSteps from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import { withStartStepElement5x } from "./launch-element-5x.js";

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
            shadowMatches: 0,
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
