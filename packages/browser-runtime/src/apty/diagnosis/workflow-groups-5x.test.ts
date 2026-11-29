import { describe, expect, it } from "vitest";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import { withWorkflowSymptom } from "./router.js";
import type { ClientEvidence } from "./types.js";

// The player asks for `workflow-{sourceId}.json` (workflow.mapper.ts:45).
const STEPS = "workflow-0c000000-0000-7000-8000-000000000001.json";

function withGappedSteps(): ClientEvidence {
  const evidence = evidenceFrom(capture());
  return {
    ...evidence,
    files: {
      ...evidence.files,
      [STEPS]: {
        name: STEPS,
        status: "ok",
        json: [1, 2, 4].map((order) => ({ id: `s${order}`, order })),
      },
    },
  };
}

describe("the 5.x workflow groups in the content check (SE flow WP8)", () => {
  it("adds the Launch and Steps rows for a workflow that does not open", () => {
    const result = diagnoseContentNotVisible(
      withGappedSteps(),
      "workflow",
      "Create a lead",
      undefined,
      { symptom: "S-LAUNCH" },
    );
    expect(result.gates.map((g) => g.id)).toEqual(
      expect.arrayContaining(["steps", "start-step"]),
    );
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("ST5-01");
  });

  it("names a workflow with no auto-trigger step as the cause when it does not start by itself", () => {
    const result = diagnoseContentNotVisible(
      evidenceFrom(capture()),
      "workflow",
      "Create a lead",
      undefined,
      { symptom: "S-AUTO" },
    );
    expect(result.gates.find((g) => g.id === "auto-trigger")).toMatchObject({
      status: "fail",
      ruleId: "AT5-01",
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("AT5-01");
    expect(result.gates.some((g) => g.id === "steps")).toBe(false);
  });

  it("leaves the list check as it was", () => {
    const plain = diagnoseContentNotVisible(
      withGappedSteps(),
      "workflow",
      "Create a lead",
    );
    expect(
      plain.gates.some((g) =>
        ["steps", "start-step", "auto-trigger"].includes(g.id),
      ),
    ).toBe(false);
  });
});

describe("withWorkflowSymptom", () => {
  const content = {
    packId: "content-not-visible" as const,
    kind: "workflow" as const,
    query: "Create a lead",
  };

  it("marks a workflow route with the symptom the message reports", () => {
    expect(
      withWorkflowSymptom(
        content,
        "workflow 'Create a lead' does not start automatically anymore",
      ),
    ).toMatchObject({ symptom: "S-AUTO" });
    expect(
      withWorkflowSymptom(
        content,
        "clicking workflow 'Create a lead' does not open it",
      ),
    ).toMatchObject({ symptom: "S-LAUNCH" });
    expect(
      withWorkflowSymptom(
        content,
        "workflow 'Create a lead' is missing from the widget",
      ),
    ).toEqual(content);
    expect(
      withWorkflowSymptom(
        { packId: "widget-not-visible" },
        "workflow does not open",
      ),
    ).toEqual({ packId: "widget-not-visible" });
  });
});
