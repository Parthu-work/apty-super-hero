import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import tooltips from "./fixtures/content-4x/tooltip.json";
import { elementRow } from "./item-gates-4x.js";
import { runMarks4x } from "./player-marks-4x.js";

const TOOLTIP = "Account owner help";
const run = (
  symptom: SymptomId,
  query: string | undefined,
  markers?: string[],
) =>
  runMarks4x({
    evidence: evidenceFrom({
      ...capture("content-4x"),
      "tooltip.json": tooltips,
    }),
    symptoms: [symptom],
    ...(query ? { query } : {}),
    page: markers ? { markers } : {},
    now: 0,
  }).rows[0];

describe("DV4-01: the elements the 4.x player marked", () => {
  it("names the item whose element the player is on", () => {
    expect(run("S-TOOLTIP", TOOLTIP, ["tooltip-5101"])).toMatchObject({
      ruleId: "DV4-01",
      status: "pass",
      label: `The 4.x player says it is on the element of: ${TOOLTIP}`,
      evidence: ["data-apty-tooltip-5101"],
    });
  });

  it("no mark is said, and is no fault by itself", () => {
    expect(run("S-TOOLTIP", TOOLTIP, ["launcher-5101"])?.status).toBe("info");
    expect(run("S-TOOLTIP", TOOLTIP)).toBeUndefined();
  });

  it("finds the running step of the named workflow", () => {
    const steps = capture("content-4x")["flow-18515.json"] as { id: number }[];
    const row = run("S-STEP", "Create a lead", [`step-${steps[0]?.id}`]);
    expect(row?.status).toBe("pass");
    expect(row?.evidence).toEqual([
      `data-apty-workflow-step-id = ${steps[0]?.id}`,
    ]);
  });

  it("settles an element row the Agent's own lookup cannot decide", () => {
    const item = { id: 7, elementIdentificationType: 1 };
    const at = {
      family: "TP4" as const,
      noun: "tooltip" as const,
      item,
      name: "Help",
      subject: "7",
    };
    expect(elementRow(at, "T4-03", { elements: {} }).status).toBe("unknown");
    expect(
      elementRow(at, "T4-03", { elements: {}, markers: ["tooltip-7"] }).status,
    ).toBe("pass");
  });
});
