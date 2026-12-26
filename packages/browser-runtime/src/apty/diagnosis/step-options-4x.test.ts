import { describe, expect, it } from "vitest";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import { stepOptionFindings4x } from "./step-options-4x";

const rowsFor = (steps: Rec[], asked?: number, clickOn?: string) =>
  stepOptionFindings4x(
    evidenceFrom({
      "app-data.json": {
        config: {
          customConfig: clickOn ? { workflowClickAdvanceOn: clickOn } : {},
        },
      },
    }),
    "7",
    steps,
    asked,
  );
const of = (rows: ReturnType<typeof rowsFor>, condition: string) =>
  rows.filter((r) => r.condition === condition);

describe("stepOptionFindings4x", () => {
  it("F4-94: a click listens for the application's setting, mousedown when unset", () => {
    const steps = [{ id: 1, multipleAdvanceOn: ["CLICK_ELEMENT"] }];
    expect(of(rowsFor(steps, 1), "F4-94")[0]).toMatchObject({
      status: "info",
      label:
        "Step 1 moves on at a click on the element (at its mousedown, or the click)",
    });
    expect(of(rowsFor(steps, 1, "mouseup"), "F4-94")[0]?.reason).toContain(
      "is mouseup",
    );
    expect(of(rowsFor(steps, 1, "click"), "F4-94")[0]?.label).toBe(
      "Step 1 moves on at a click on the element",
    );
  });

  it("F4-94: names every value of multipleAdvanceOn, else the single advanceOn", () => {
    expect(
      of(
        rowsFor(
          [{ id: 1, multipleAdvanceOn: ["CLICK_NEXT", "INPUT_ELEMENT"] }],
          1,
        ),
        "F4-94",
      )[0]?.label,
    ).toBe(
      "Step 1 moves on at the balloon's Next button, or typing in the element",
    );
    expect(
      of(rowsFor([{ id: 1, advanceOn: "CHANGE_ELEMENT" }], 1), "F4-94")[0]
        ?.label,
    ).toContain("a change of the element's value");
  });

  it("F4-94: a step nothing moves on fails, unless a button of its own can", () => {
    const steps = [
      { id: 1, multipleAdvanceOn: ["CLICK_NEXT"] },
      { id: 2, multipleAdvanceOn: [] },
      { id: 3, stepType: "Floating", multipleAdvanceOn: ["CLICK_ELEMENT"] },
      { id: 4, multipleAdvanceOn: [], customButton: { label: "Go" } },
      { id: 5, isDecisionPoint: true },
    ];
    const rows = of(rowsFor(steps), "F4-94");
    expect(rows.map((r) => [r.subject, r.status])).toEqual([
      ["2", "fail"],
      ["3", "fail"],
    ]);
    expect(rows[1]?.reason).toContain("floating step");
    expect(of(rowsFor(steps, 4), "F4-94")[0]?.status).toBe("info");
  });

  it("F4-95: reads Highlight Options for the step asked about, else lists the steps that draw nothing", () => {
    const steps = [
      { id: 1, spotlight: 3 },
      { id: 2, spotlight: 1 },
      { id: 3 },
      { id: 4, stepType: "Floating", spotlight: 1 },
    ];
    expect(of(rowsFor(steps, 1), "F4-95")[0]?.label).toBe(
      "Step 1's Highlight Options: a blinking border",
    );
    expect(of(rowsFor(steps, 2), "F4-95")[0]?.label).toContain(
      "nothing is drawn",
    );
    expect(of(rowsFor(steps), "F4-95").map((r) => r.label)).toEqual([
      "Steps 2, 3 draw no highlight around their element (Highlight Options)",
    ]);
  });
});
