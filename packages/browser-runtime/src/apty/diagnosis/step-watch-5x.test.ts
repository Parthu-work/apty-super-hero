import { beforeEach, describe, expect, it, vi } from "vitest";

const diagnose = vi.hoisted(() => vi.fn());
vi.mock("./element-not-found.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./element-not-found.js")>()),
  diagnoseElementNotFound: diagnose,
}));

import type { Probe } from "./element-not-found.js";
import { withStepWatch5x } from "./step-watch-5x.js";
import type { ClientEvidence, DiagnosisResult, GateResult } from "./types.js";

const WORKFLOW = {
  id: "wf-1",
  sourceId: "src-1",
  locales: [{ locale: "en", name: "Create a lead" }],
};
const evidence = (
  steps: unknown[],
  extra: Partial<ClientEvidence> = {},
): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: {
    "workflow.json": { name: "workflow.json", status: "ok", json: [WORKFLOW] },
    "workflow-src-1.json": {
      name: "workflow-src-1.json",
      status: "ok",
      json: steps,
    },
    "app-data.json": { name: "app-data.json", status: "ok", json: {} },
  },
  ...extra,
});

const step = (order: number, extra: Record<string, unknown> = {}) => ({
  id: `s${order}`,
  order,
  stepType: "ATTACHED",
  ...extra,
});

const lookup = (missing: boolean): GateResult => ({
  id: "lookup",
  status: missing ? "fail" : "pass",
  ruleId: "SEL-07",
  reason: missing ? "noMatch" : "oneMatch",
  params: {},
  detail: missing ? "missing" : "found",
  evidence: [],
  cardPageId: "card",
});

const diagnosis = (missing: boolean): DiagnosisResult =>
  ({
    packId: "element-not-found",
    cardPageId: "card",
    verifiedOn: "",
    subject: { kind: "workflow", matched: [] },
    gates: [lookup(missing)],
    verdict: missing
      ? {
          status: "cause_found",
          headline: "The element is missing",
          causes: [
            {
              ruleId: "SEL-07",
              cardPageId: "card",
              params: { part: "step", n: 1 },
              summary: "The element is missing",
              fix: "Re-select it",
              evidence: [],
            },
            {
              ruleId: "SEL-09",
              cardPageId: "card",
              params: { part: "step", n: 2 },
              summary: "Step 2's element is generated",
              fix: "Re-select it",
              evidence: [],
            },
          ],
        }
      : { status: "no_cause_in_data", headline: "Found", causes: [] },
    confidence: "likely",
    files: [],
    notChecked: [],
  }) as DiagnosisResult;

/** The element is missing for the first `missingLooks` element checks, then found. */
const appearsAfter = (missingLooks: number) => {
  let looks = 0;
  diagnose.mockImplementation(async () => diagnosis(looks++ < missingLooks));
};

const probe = (async () => ({})) as unknown as Probe;
const clock = { sleep: async () => {}, now: () => 0 };
const timingGate = (result: DiagnosisResult) =>
  result.gates.find((g) => g.ruleId === "ST5-11");

describe("withStepWatch5x", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("fails a step whose element appears after the player's wait, and drops the missing-element cause", async () => {
    // Named step: the first look is the pack's own; 9 more missing looks.
    appearsAfter(9);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1), step(2)], { playerRelease: "5.3.0" }),
      "Create a lead",
      2,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "fail",
      reason: "stepAppearedLate",
      params: { step: 2, afterSeconds: 10, waitSeconds: 8 },
    });
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["ST5-11"]);
    expect(result.verdict.headline).toContain(
      'waits only 8 s for it and then shows "Step broken"',
    );
    expect(result.gates.find((g) => g.id === "lookup")?.status).toBe("pass");
  });

  it("passes a step whose element appears within the wait", async () => {
    appearsAfter(2);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1, { enableOptional: true, optionalTimeOut: 10 })]),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "pass",
      reason: "stepAppearedInTime",
      params: { afterSeconds: 3, waitSeconds: 10 },
    });
    expect(result.verdict.status).toBe("no_cause_in_data");
  });

  it("leaves the release to decide when the element appears between the older and the newer wait", async () => {
    appearsAfter(5);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)]),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "unknown",
      reason: "stepAppearedLateByRelease",
      params: { afterSeconds: 6, waitSeconds: 8, olderSeconds: 5 },
    });
    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.causes[0]?.ruleId).toBe("ST5-11");
  });

  it("keeps the missing-element cause, saying how long it was watched, when the element never appears", async () => {
    appearsAfter(Number.POSITIVE_INFINITY);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)], { playerRelease: "5.3.0" }),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "info",
      reason: "stepNotSeenInWatch",
      params: { watchedSeconds: 13, waitSeconds: 8 },
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual([
      "SEL-07",
      "SEL-09",
    ]);
    expect(result.verdict.causes[0]?.evidence).toContain(
      "step 1: missing at every look for 13000 ms",
    );
    expect(result.verdict.causes[1]?.evidence).toEqual([]);
  });

  it("keeps the missing-element cause when a look turns unreadable after the wait, and says so", async () => {
    let looks = 0;
    diagnose.mockImplementation(async () =>
      looks++ < 9
        ? diagnosis(true)
        : {
            ...diagnosis(false),
            gates: [
              {
                ...lookup(false),
                status: "unknown",
                reason: "noPageToProbe",
              },
            ],
          },
    );
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)], { playerRelease: "5.3.0" }),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "info",
      reason: "stepNotSeenInWatch",
      params: { watchedSeconds: 9, unreadSeconds: 10 },
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual([
      "SEL-07",
      "SEL-09",
    ]);
    expect(result.verdict.causes[0]?.evidence).toContain(
      "step 1: the page could not be read 10000 ms after the first look",
    );
  });

  it("cannot tell missing from late when a look turns unreadable within the wait", async () => {
    let looks = 0;
    diagnose.mockImplementation(async () =>
      looks++ < 3
        ? diagnosis(true)
        : {
            ...diagnosis(false),
            gates: [
              {
                ...lookup(false),
                status: "unknown",
                reason: "framesUnreadable",
              },
            ],
          },
    );
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)], { playerRelease: "5.3.0" }),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "unknown",
      reason: "stepUnreadInWatch",
    });
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]?.ruleId).toBe("SEL-07");
  });

  it("is late when found at the wait itself, as the player's last look is a second before it", async () => {
    // Named step: 7 more missing looks, found at the 8th (8 s).
    appearsAfter(7);
    const late = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)], { playerRelease: "5.3.0" }),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(late)).toMatchObject({
      status: "fail",
      params: { afterSeconds: 8 },
    });
    appearsAfter(6);
    const inTime = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1)], { playerRelease: "5.3.0" }),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(inTime)).toMatchObject({
      status: "pass",
      params: { afterSeconds: 7 },
    });
  });

  it("keeps the re-run check's candidate causes behind a late element", async () => {
    let looks = 0;
    diagnose.mockImplementation(async () => {
      if (looks++ < 2) return diagnosis(true);
      const found = diagnosis(false);
      return {
        ...found,
        verdict: {
          status: "candidates",
          headline: "Maybe",
          causes: [
            {
              ruleId: "SEL-09",
              cardPageId: "card",
              params: { part: "step", n: 2 },
              summary: "Step 2's element is generated",
              fix: "Re-select it",
              evidence: [],
            },
          ],
        },
      };
    });
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1, { enableOptional: true, optionalTimeOut: 1 })]),
      "Create a lead",
      undefined,
      probe,
      clock,
    );
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual([
      "ST5-11",
      "SEL-09",
    ]);
  });

  it("leaves the result alone when the watch is stopped", async () => {
    appearsAfter(Number.POSITIVE_INFINITY);
    const controller = new AbortController();
    controller.abort();
    const missing = diagnosis(true);
    expect(
      await withStepWatch5x(
        missing,
        evidence([step(1)]),
        "Create a lead",
        1,
        probe,
        { ...clock, signal: controller.signal },
      ),
    ).toBe(missing);
  });

  it("cannot rule out a late element when the wait is longer than the Agent watches", async () => {
    appearsAfter(Number.POSITIVE_INFINITY);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1, { enableOptional: true, optionalTimeOut: 30 })]),
      "Create a lead",
      1,
      probe,
      clock,
    );
    expect(timingGate(result)).toMatchObject({
      status: "unknown",
      params: { watchedSeconds: 15, waitSeconds: 30 },
    });
  });

  it("watches the start step when no step is named and the launch starts at one step", async () => {
    // First look at step 1, one missing re-look, then found; then the whole workflow again.
    appearsAfter(2);
    const result = await withStepWatch5x(
      diagnosis(true),
      evidence([step(1), step(2)], { playerRelease: "5.3.0" }),
      "Create a lead",
      undefined,
      probe,
      clock,
    );
    expect(diagnose).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      { kind: "workflow", query: "Create a lead", step: 1 },
      probe,
    );
    expect(diagnose).toHaveBeenLastCalledWith(
      expect.anything(),
      { kind: "workflow", query: "Create a lead" },
      probe,
    );
    expect(timingGate(result)).toMatchObject({
      status: "pass",
      params: { step: 1, afterSeconds: 2 },
    });
    expect(result.verdict.status).toBe("no_cause_in_data");
  });

  it("does not watch a step that was found, is floating, or cannot be told apart", async () => {
    const found = diagnosis(false);
    expect(
      await withStepWatch5x(
        found,
        evidence([step(1)]),
        "Create a lead",
        1,
        probe,
        clock,
      ),
    ).toBe(found);
    const missing = diagnosis(true);
    expect(
      await withStepWatch5x(
        missing,
        evidence([step(1, { stepType: "FLOATING" })]),
        "Create a lead",
        1,
        probe,
        clock,
      ),
    ).toBe(missing);
    expect(
      await withStepWatch5x(
        missing,
        evidence([step(1)]),
        "Create a lead",
        3,
        probe,
        clock,
      ),
    ).toBe(missing);
    expect(diagnose).not.toHaveBeenCalled();
  });
});
